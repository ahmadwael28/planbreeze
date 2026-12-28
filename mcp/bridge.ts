/**
 * The way from an agent's app to Planbreeze in the browser: a WebSocket on this computer alone (127.0.0.1), which the
 * page connects to once the user allows it. Only the app's own page may (its origin's checked), and only with the key in
 * the link it's opened with, which works once; the page is then given another, to come back with after a reload.
 */
import { createServer } from 'node:http'
import type { IncomingMessage, Server } from 'node:http'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { WebSocketServer } from 'ws'
import type { WebSocket } from 'ws'
import { CLOSED, CONNECTOR, inviteCode, PORTS, PROTOCOL } from '../src/agent/protocol.ts'
import type { FromApp, FromServer } from '../src/agent/protocol.ts'
import type { ToolInfo } from '../src/agent/tools.ts'

export interface Result {
  text: string
  failed?: boolean
  picture?: { data: string; mimeType: string }
}

export interface BridgeOptions {
  /** Where the app is. */
  app: string
  /** Opens a link in the user's browser: whether it could. */
  open: (url: string) => Promise<boolean>
  /** What the app can do, as it says so itself (it may be newer than this). */
  onTools?: (tools: ToolInfo[]) => void
  /** How long the user's given to allow it, before the agent's told to ask them (its app gives up on a tool after a minute). */
  wait?: number
  /** How long a call may go without a word from the app. */
  quiet?: number
}

interface Pending {
  done: (r: Result) => void
  busy?: (says: string) => void
  timer: ReturnType<typeof setTimeout>
}

const newKey = () => randomBytes(24).toString('base64url')
function same(a: string, b: string | null) {
  if (!b) return false
  const [x, y] = [Buffer.from(a), Buffer.from(b)]
  return x.length === y.length && timingSafeEqual(x, y)
}

export class Bridge {
  private http: Server | null = null
  private listening: Promise<number> | null = null
  private port = 0
  /** The page that's connected. */
  private page: WebSocket | null = null
  /** The keys: in the link (once), and the connected page's own. */
  private invite: string | null = null
  private pass: string | null = null
  private invitedAt = 0
  /** When the page went, and whether the user sent the agent away. */
  private leftAt = 0
  private stopped = false
  private calls = new Map<number, Pending>()
  private nextId = 1
  private waiting = new Set<() => void>()
  /** The agent's name, for the user. */
  agent: string | undefined
  private opts: BridgeOptions

  constructor(opts: BridgeOptions) {
    this.opts = opts
  }

  get connected() {
    return this.page?.readyState === 1
  }

  /** Listen on this computer, on the first port that's free: only once it's needed. */
  private listen() {
    return (this.listening ??= (async () => {
      for (let port = PORTS.from; port <= PORTS.to; port++) {
        const http = createServer((_, res) => res.writeHead(404).end())
        const free = await new Promise<boolean>((ok) => {
          http.once('error', () => ok(false))
          http.listen(port, '127.0.0.1', () => ok(true))
        })
        if (!free) continue
        this.http = http
        this.port = port
        const wss = new WebSocketServer({ noServer: true, maxPayload: 8 * 1024 * 1024, perMessageDeflate: false })
        http.on('upgrade', (req, socket, head) => {
          if (!this.fromApp(req)) return void socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
          wss.handleUpgrade(req, socket, head, (ws) => this.greet(ws))
        })
        return port
      }
      this.listening = null
      throw new Error(`No free port between ${PORTS.from} and ${PORTS.to} on this computer.`)
    })())
  }

  /** Whether it's Planbreeze's own page asking: a browser says truly which page asks, and which address it asked for. */
  private fromApp(req: IncomingMessage) {
    const host = req.headers.host
    return (host === `127.0.0.1:${this.port}` || host === `localhost:${this.port}`) && req.headers.origin === new URL(this.opts.app).origin
  }

  /** A page has come: it has to say the key first, and soon. */
  private greet(ws: WebSocket) {
    const timer = setTimeout(() => ws.close(CLOSED.key), 5000)
    ws.on('error', () => ws.terminate())
    ws.once('message', (data) => {
      clearTimeout(timer)
      const m = read(data.toString())
      const key = m?.type === 'hello' && typeof m.key === 'string' ? m.key : ''
      const invited = same(key, this.invite)
      if (m?.type !== 'hello' || (!invited && !same(key, this.pass))) return ws.close(CLOSED.key)
      if (m.protocol !== PROTOCOL) return ws.close(CLOSED.old)
      if (invited) {
        this.invite = null
        this.pass = newKey()
      }
      this.welcome(ws, m.tools)
    })
  }

  private welcome(ws: WebSocket, tools: ToolInfo[]) {
    const old = this.page
    this.page = ws
    if (old) {
      this.drop()
      old.close(CLOSED.replaced)
    }
    this.stopped = false
    ws.on('message', (data) => this.hear(read(data.toString())))
    ws.on('close', (code) => {
      if (this.page !== ws) return
      this.page = null
      this.leftAt = Date.now()
      this.stopped = code === CLOSED.stopped
      this.drop()
      if (!this.stopped) return
      this.pass = null
      for (const go of this.waiting) go()
    })
    this.say({ type: 'welcome', protocol: PROTOCOL, version: CONNECTOR, key: this.pass!, ...(this.agent && { agent: this.agent }) })
    if (Array.isArray(tools)) this.opts.onTools?.(tools)
    for (const go of this.waiting) go()
  }

  private say(m: FromServer) {
    this.page?.send(JSON.stringify(m))
  }

  private hear(m: FromApp | null) {
    if (!m || m.type === 'hello') return
    const call = this.calls.get(m.id)
    if (!call) return
    if (m.type === 'busy') {
      call.timer.refresh()
      call.busy?.(m.says)
    } else {
      this.end(m.id)
      call.done({ text: m.text, failed: m.failed, picture: m.picture })
    }
  }

  private end(id: number) {
    clearTimeout(this.calls.get(id)?.timer)
    this.calls.delete(id)
  }

  /** The page has gone with calls unanswered. */
  private drop() {
    for (const [id, call] of this.calls) {
      this.end(id)
      call.done({
        failed: true,
        text: this.stopped ? STOPPED : 'Planbreeze was closed or reloaded before that was answered, so it may or may not be done: see get_plan before doing it again.',
      })
    }
  }

  /** The link that opens Planbreeze and asks the user to let the agent in. */
  private async link(fresh: boolean) {
    const port = await this.listen()
    if (fresh || !this.invite) {
      this.invite = newKey()
      this.invitedAt = Date.now()
    }
    return `${this.opts.app}#agent=${inviteCode({ port, key: this.invite, name: this.agent })}`
  }

  private arrival(ms: number, signal?: AbortSignal) {
    return new Promise<boolean>((ok) => {
      const go = () => {
        clearTimeout(timer)
        this.waiting.delete(go)
        signal?.removeEventListener('abort', go)
        ok(this.connected)
      }
      const timer = setTimeout(go, ms)
      this.waiting.add(go)
      signal?.addEventListener('abort', go)
    })
  }

  /**
   * Have Planbreeze open and the agent let in. `asked`: by the agent itself (open_planbreeze), so it's opened again even
   * if it was a moment ago, or the user had sent it away. What to tell the agent if it isn't, or null.
   */
  async ready(asked: boolean, signal?: AbortSignal): Promise<string | null> {
    if (this.connected) return null
    // The page is being reloaded (it may only just be going): it'll be back.
    if (!asked && this.pass && (this.page || Date.now() - this.leftAt < 10_000) && (await this.arrival(6000, signal))) return null
    if (this.stopped && !asked) return STOPPED
    const again = asked || !this.invite || Date.now() - this.invitedAt > 5 * 60_000
    const url = await this.link(again)
    const opened = !again || (await this.opts.open(url))
    if (opened && (await this.arrival(this.opts.wait ?? 45_000, signal))) return null
    return opened
      ? `Planbreeze is open in the user's browser, and is asking them to let you in. They haven't yet: ask them to press Allow there, then try again. (No question to be seen? This link asks it: ${url} )`
      : `Planbreeze has to be open in the user's browser. Give them this link to open on this computer, and have them press Allow; then try again: ${url}`
  }

  /** Have the app do one of its tools. */
  async call(name: string, args: unknown, { signal, busy }: { signal?: AbortSignal; busy?: (says: string) => void } = {}): Promise<Result> {
    const problem = await this.ready(false, signal)
    if (problem) return { failed: true, text: problem }
    return new Promise((done) => {
      const id = this.nextId++
      const give = (r: Result) => {
        signal?.removeEventListener('abort', cancel)
        done(r)
      }
      const cancel = () => {
        this.say({ type: 'cancel', id })
        this.end(id)
        give({ failed: true, text: 'Cancelled.' })
      }
      const timer = setTimeout(() => {
        this.say({ type: 'cancel', id })
        this.end(id)
        give({ failed: true, text: "Planbreeze isn't answering. Its tab may be asleep: ask the user to bring it to the front, then see get_plan before doing it again." })
      }, this.opts.quiet ?? 60_000)
      this.calls.set(id, { done: give, busy, timer })
      signal?.addEventListener('abort', cancel)
      this.say({ type: 'call', id, name, args })
    })
  }

  close() {
    this.page?.close()
    this.http?.close()
    this.http?.closeAllConnections()
  }
}

const STOPPED = 'The user has disconnected you from Planbreeze. If they want you to go on, open_planbreeze asks them again.'

function read(text: string): FromApp | null {
  try {
    return JSON.parse(text) as FromApp
  } catch {
    return null
  }
}
