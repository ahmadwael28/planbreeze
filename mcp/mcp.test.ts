/**
 * The MCP server, with a real MCP client at one end and a stand-in for the app's page at the other; and its downloads.
 */
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { Client, InMemoryTransport } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'
import { serveStdio } from '@modelcontextprotocol/server/stdio'
import { strFromU8, unzipSync } from 'fflate'
import { afterEach, describe, expect, it } from 'vitest'
import { WebSocket } from 'ws'
import { CLOSED, CONNECTOR, HOME, inviteCode, PROTOCOL, readInvite } from '../src/agent/protocol.ts'
import type { FromApp, FromServer, Invite } from '../src/agent/protocol.ts'
import { toolList } from '../src/agent/tools.ts'
import type { ToolInfo } from '../src/agent/tools.ts'
import { Bridge } from './bridge.ts'
import type { BridgeOptions } from './bridge.ts'
import { downloads } from './build.ts'
import { agentCalled, allTools, OPEN, planbreezeServer } from './tools.ts'

const APP = 'https://planbreeze.test/app/'
const after: (() => unknown)[] = []
afterEach(async () => {
  for (const f of after.splice(0).reverse()) await f()
})

/** An agent's app, its server, and what the server opened in the browser. */
async function agent(opts: Partial<BridgeOptions> = {}) {
  const opened: string[] = []
  let tools = allTools()
  let changed = 0
  const bridge = new Bridge({
    app: APP,
    wait: 150,
    open: async (url) => {
      opened.push(url)
      return true
    },
    onTools: (own) => {
      tools = [OPEN, ...own]
      changed++
    },
    ...opts,
  })
  const [here, there] = InMemoryTransport.createLinkedPair()
  const served = serveStdio(() => planbreezeServer(bridge, () => tools), { transport: there })
  const client = new Client({ name: 'claude-ai', version: '1' }, { capabilities: {} })
  await client.connect(here)
  after.push(async () => {
    await client.close()
    await served.close()
    bridge.close()
  })
  const ask = async (name: string, args: Record<string, unknown> = {}, options = {}) => {
    const r = await client.callTool({ name, arguments: args }, options)
    const content = r.content as { type: string; text?: string; data?: string }[]
    return { text: content.find((c) => c.type === 'text')?.text ?? '', failed: !!r.isError, picture: content.find((c) => c.type === 'image') }
  }
  return { client, bridge, ask, opened, changes: () => changed }
}

const inviteIn = (text: string): Invite => readInvite(/#agent=[^\s)]+/.exec(text)![0])!

/** Planbreeze's page, answering as `does` says. */
async function page(invite: Invite, does: (m: Extract<FromServer, { type: 'call' }>, say: (r: FromApp) => void) => void = () => {}, { origin = new URL(APP).origin, protocol = PROTOCOL, tools = toolList() } = {}) {
  const ws = new WebSocket(`ws://127.0.0.1:${invite.port}/`, { origin })
  after.push(() => ws.terminate())
  const say = (m: FromApp) => ws.send(JSON.stringify(m))
  const heard: FromServer[] = []
  const closed = new Promise<number>((ok) => ws.on('close', ok))
  const welcome = new Promise<Extract<FromServer, { type: 'welcome' }> | null>((ok) => {
    ws.on('message', (data) => {
      const m = JSON.parse(data.toString()) as FromServer
      heard.push(m)
      if (m.type === 'welcome') ok(m)
      if (m.type === 'call') does(m, say)
    })
    ws.on('close', () => ok(null))
    ws.on('error', () => ok(null))
  })
  ws.on('open', () => say({ type: 'hello', protocol, key: invite.key, tools }))
  return { ws, heard, closed, welcome: await welcome }
}

const answers = (text: string) => (m: { id: number }, say: (r: FromApp) => void) => say({ type: 'result', id: m.id, text })

describe('the MCP server', () => {
  it('lists the app’s tools before it’s open, and how to use them', async () => {
    const { client, opened } = await agent()
    const { tools } = await client.listTools()
    expect(tools.map((x) => x.name)).toEqual(['open_planbreeze', ...toolList().map((x) => x.name)])
    expect(client.getInstructions()).toContain('get_plan')
    // Nothing's opened, nor listened for, until it's needed.
    expect(opened).toEqual([])
  })

  it('opens Planbreeze the first time, and says to ask the user while they haven’t allowed it', async () => {
    const { ask, opened } = await agent()
    const first = await ask('get_plan')
    expect(first.failed).toBe(true)
    expect(first.text).toContain('press Allow')
    expect(opened).toHaveLength(1)
    expect(opened[0].startsWith(`${APP}#agent=`)).toBe(true)
    expect(inviteIn(opened[0]).name).toBe('Claude')
    // Asked again: the same question's still there, so no other tab.
    await ask('get_plan')
    expect(opened).toHaveLength(1)
    // Asked to open it, it does.
    await ask('open_planbreeze')
    expect(opened).toHaveLength(2)
  })

  it('gives the user the link where no browser can be opened', async () => {
    const { ask } = await agent({ open: async () => false })
    expect((await ask('get_plan')).text).toContain(`${APP}#agent=`)
  })

  it('passes calls on once the user allows it, the one that was waiting too', async () => {
    const { ask, opened } = await agent({ wait: 5000 })
    const waiting = ask('get_plan', { detail: 'full' })
    await expect.poll(() => opened.length).toBe(1)
    const { welcome, heard } = await page(inviteIn(opened[0]), (m, say) =>
      m.name === 'look' ? say({ type: 'result', id: m.id, text: 'Seen.', picture: { data: 'AAAA', mimeType: 'image/jpeg' } }) : say({ type: 'result', id: m.id, text: 'No.', failed: m.name === 'remove' }),
    )
    expect(welcome).toMatchObject({ version: CONNECTOR, agent: 'Claude' })
    expect(await waiting).toMatchObject({ text: 'No.', failed: false })
    expect(heard).toContainEqual({ type: 'call', id: expect.any(Number), name: 'get_plan', args: { detail: 'full' } })
    expect(await ask('look')).toMatchObject({ text: 'Seen.', picture: { type: 'image', data: 'AAAA', mimeType: 'image/jpeg' } })
    expect((await ask('remove', { ids: ['x'] })).failed).toBe(true)
    expect((await ask('format_disk')).text).toContain('no tool called')
  })

  it('lets in only the app’s own page, with the key, once', async () => {
    const { ask, opened } = await agent()
    await ask('get_plan')
    const invite = inviteIn(opened[0])
    expect((await page(invite, undefined, { origin: 'https://elsewhere.test' })).welcome).toBeNull()
    expect(await (await page({ ...invite, key: 'x'.repeat(32) })).closed).toBe(CLOSED.key)
    expect(await (await page(invite, undefined, { protocol: PROTOCOL + 1 })).closed).toBe(CLOSED.old)
    expect((await page(invite)).welcome).not.toBeNull()
    expect(await (await page(invite)).closed).toBe(CLOSED.key)
  })

  it('takes the page back after a reload, by the key it was given', async () => {
    const { ask, opened } = await agent()
    await ask('get_plan')
    const invite = inviteIn(opened[0])
    const first = await page(invite, answers('first'))
    expect((await ask('get_plan')).text).toBe('first')
    first.ws.close()
    await first.closed
    const waiting = ask('get_plan')
    const again = await page({ ...invite, key: first.welcome!.key }, answers('again'))
    expect(again.welcome).not.toBeNull()
    expect((await waiting).text).toBe('again')
    expect(opened).toHaveLength(1)
  })

  it('goes to another tab that’s let in, and tells the first', async () => {
    const { ask, bridge, opened } = await agent()
    await ask('get_plan')
    const first = await page(inviteIn(opened[0]), answers('first'))
    // (The first's still there: only a tab opened with a new link of its own gets in.)
    const url = await (bridge as unknown as { link: (fresh: boolean) => Promise<string> }).link(true)
    const second = await page(inviteIn(url), answers('second'))
    expect(second.welcome).not.toBeNull()
    expect(await first.closed).toBe(CLOSED.replaced)
    expect((await ask('get_plan')).text).toBe('second')
  })

  it('says so when the page goes in the middle of something', async () => {
    const { ask, opened } = await agent()
    await ask('get_plan')
    const { ws } = await page(inviteIn(opened[0]), () => ws.close())
    expect(await ask('add_rooms')).toMatchObject({ failed: true, text: expect.stringContaining('may or may not be done') })
  })

  it('stays away once the user has sent it away, until it’s asked for', async () => {
    const { ask, opened } = await agent()
    await ask('get_plan')
    const { ws, closed } = await page(inviteIn(opened[0]))
    ws.close(CLOSED.stopped)
    await closed
    await expect.poll(async () => (await ask('get_plan')).text).toContain('disconnected you')
    expect(opened).toHaveLength(1)
    await ask('open_planbreeze')
    expect(opened).toHaveLength(2)
  })

  it('gives up on a page that’s asleep', async () => {
    const { ask, opened } = await agent({ quiet: 100 })
    await ask('get_plan')
    const { heard } = await page(inviteIn(opened[0]))
    expect((await ask('measure')).text).toContain("isn't answering")
    await expect.poll(() => heard.some((m) => m.type === 'cancel')).toBe(true)
  })

  it('says how it’s going, and passes on that it’s cancelled', async () => {
    const { ask, opened } = await agent()
    await ask('get_plan')
    const { heard } = await page(inviteIn(opened[0]), (m, say) => {
      if (m.name !== 'look') return
      say({ type: 'busy', id: m.id, says: 'Look at it' })
      setTimeout(() => say({ type: 'result', id: m.id, text: 'Seen.' }), 60)
    })
    const progress: (string | undefined)[] = []
    expect((await ask('look', {}, { onprogress: (p: { message?: string }) => progress.push(p.message) })).text).toBe('Seen.')
    expect(progress).toEqual(['Look at it'])
    const stop = new AbortController()
    const asked = ask('floors', {}, { signal: stop.signal })
    await expect.poll(() => heard.some((m) => m.type === 'call' && m.name === 'floors')).toBe(true)
    stop.abort()
    await expect(asked).rejects.toThrow()
    await expect.poll(() => heard.some((m) => m.type === 'cancel')).toBe(true)
  })

  it('has the tools of a newer app', async () => {
    const { ask, client, opened, changes } = await agent()
    await ask('get_plan')
    const more: ToolInfo = { ...toolList()[0], name: 'paint_sky' }
    await page(inviteIn(opened[0]), answers('Blue.'), { tools: [...toolList(), more] })
    expect(changes()).toBe(1)
    expect((await client.listTools()).tools.map((x) => x.name)).toContain('paint_sky')
    expect((await ask('paint_sky')).text).toBe('Blue.')
  })

  it('calls agents by their names', () => {
    expect(agentCalled({ name: 'claude-code' })).toBe('Claude Code')
    expect(agentCalled({ name: 'some-agent' })).toBe('Some agent')
    expect(agentCalled({ name: 'x', title: 'X Studio' })).toBe('X Studio')
    expect(agentCalled(undefined)).toBeUndefined()
  })
})

describe('an invitation', () => {
  const key = 'k'.repeat(32)
  it('reads back as it was made', () => {
    const invite = { port: 47811, key, name: 'Claude Code' }
    expect(readInvite(inviteCode(invite))).toEqual(invite)
    expect(readInvite(` ${HOME}#agent=${inviteCode(invite)} `)).toEqual(invite)
    expect(readInvite(inviteCode({ port: 47811, key }))).toEqual({ port: 47811, key })
  })
  it('isn’t anything else', () => {
    for (const x of ['', 'hello', `80.${key}`, `99999.${key}`, '47811.short', `47811.${key}!`]) expect(readInvite(x)).toBeNull()
    // Its name's shown to the user: nothing but a name.
    expect(readInvite(`47811.${key}.${encodeURIComponent('<b>Evil</b>\n“agent”')}`)?.name).toBe('bEvilbagent')
  })
})

describe('the downloads', () => {
  it('are a bundle for Claude Desktop, a package for npx, and one file that runs', async () => {
    const files = await downloads()
    const server = strFromU8(files['planbreeze-mcp.mjs'])
    const bundle = unzipSync(files['planbreeze.mcpb'])
    const manifest = JSON.parse(strFromU8(bundle['manifest.json']))
    expect(strFromU8(bundle[manifest.server.entry_point])).toBe(server)
    expect(bundle[manifest.icon].length).toBeGreaterThan(1000)
    expect(manifest).toMatchObject({ manifest_version: '0.3', version: CONNECTOR, user_config: { address: { default: HOME } } })
    expect(manifest.tools.map((x: { name: string }) => x.name)).toEqual(allTools().map((x) => x.name))
    const tar = gunzipSync(files['planbreeze-mcp.tgz'])
    expect(tar.subarray(0, 20).toString()).toBe('package/package.json')
    expect(tar.length % 512).toBe(0)
    expect(tar.includes(server.slice(-500))).toBe(true)

    // As an agent's app would start it.
    const dir = await mkdtemp(join(tmpdir(), 'planbreeze-mcp-'))
    after.push(() => rm(dir, { recursive: true, force: true }))
    await writeFile(join(dir, 'planbreeze-mcp.mjs'), server)
    const client = new Client({ name: 'test', version: '1' }, { capabilities: {} })
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [join(dir, 'planbreeze-mcp.mjs')], env: { PLANBREEZE_OPEN: '0' } }))
    after.push(() => client.close())
    expect((await client.listTools()).tools).toHaveLength(allTools().length)
    const { content } = await client.callTool({ name: 'get_plan', arguments: {} })
    expect((content as { text: string }[])[0].text).toContain(`${HOME}#agent=`)
  }, 30_000)
})
