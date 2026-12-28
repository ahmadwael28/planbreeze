/**
 * The link to an AI agent's app on this computer: its MCP server (mcp/server.ts) opens Planbreeze with an invitation in
 * the address; the user says yes, and what they let it work on; then the agent's calls come in here, one at a time, and
 * are done in the editor (see serve.ts). It ends when the user stops it, or the agent's app closes.
 *
 * Small, as it's there from the start: what does the work is loaded once an agent's let in.
 */
import { toast } from 'sonner'
import { create } from 'zustand'
import { t } from '@/i18n'
import { useEditor } from '@/store/editor'
import { CLOSED, readInvite } from './protocol'
import type { FromApp, FromServer, Invite } from './protocol'

/** What an agent's let work on: the plan that's open, a copy made for it, or all the user's plans. */
export type Scope = 'plan' | 'copy' | 'all'

interface LinkState {
  phase: 'off' | 'connecting' | 'on'
  /** The dialog: to connect one, or about the one that's connected. */
  open: boolean
  /** Waiting for the user to say yes. */
  invite: Invite | null
  /** What it's called ("Claude"), if it's said. */
  agent: string | null
  scope: Scope
  /** What it's doing now (a tool's title, in English: shown translated). */
  doing: string | null
  /** Why it couldn't be connected, and how to try once more. */
  problem: string | null
  retry: (() => void) | null
  openDialog: (open: boolean) => void
}

export const useAgent = create<LinkState>((set) => ({
  phase: 'off',
  open: false,
  invite: null,
  agent: null,
  scope: 'plan',
  doing: null,
  problem: null,
  retry: null,
  openDialog: (open) => set(open ? { open } : { open, invite: null, problem: null, retry: null }),
}))
const set = useAgent.setState

/** Kept for this tab, so reloading the page doesn't lose the agent. */
const KEY = 'planbreeze.agent'
interface Kept {
  invite: Invite
  scope: Scope
  plans: string[]
}
function keep(k: Kept | null) {
  try {
    if (k) sessionStorage.setItem(KEY, JSON.stringify(k))
    else sessionStorage.removeItem(KEY)
  } catch {
    // Private browsing: a reload ends it, then.
  }
}
function kept(): Kept | null {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Kept | null
  } catch {
    return null
  }
}

/** Taken out of the address as soon as it's seen, so it isn't kept in the history or copied with the link. */
function fromAddress(): Invite | null {
  if (typeof window === 'undefined' || !window.location.hash.startsWith('#agent=')) return null
  const invite = readInvite(window.location.hash)
  window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)
  return invite
}
const invited = fromAddress()
/** The page was opened by an agent's app: it's not a visit to be shown round on. */
export const openedByAgent = () => !!invited

/** Once the plans are open: ask about the invitation the page came with, or go on with the agent it had before a reload. */
export function startAgent() {
  window.addEventListener('hashchange', () => {
    const next = fromAddress()
    if (next) ask(next)
  })
  if (invited) return ask(invited)
  const was = kept()
  if (was) void connect(was, true)
}

/** An agent's app wants in: up to the user. */
export function ask(invite: Invite) {
  // (The one that's connected, asking again: nothing to ask.)
  if (useAgent.getState().phase === 'on' && current?.invite.key === invite.key) return
  set({ invite, open: true, problem: null, retry: null })
}

/** The user said yes, to this much. */
export async function allow(invite: Invite, scope: Scope) {
  set({ invite: null, scope })
  const { copyForAgent } = await import('./serve')
  if (scope === 'copy') copyForAgent()
  await connect({ invite, scope, plans: [useEditor.getState().project.id] })
}

let socket: WebSocket | null = null
let current: Kept | null = null

/** Which plans the agent may use. */
export const allowedPlan = (id: string) => !!current && (current.scope === 'all' || current.plans.includes(id))
export function allowPlan(id: string) {
  if (!current || current.plans.includes(id)) return
  current = { ...current, plans: [...current.plans, id] }
  keep(current)
}

/** Connect to it. `again`: after a reload, quietly given up if it isn't there any more. */
async function connect(to: Kept, again = false) {
  close()
  current = to
  set({ phase: 'connecting', problem: null, retry: null, agent: to.invite.name ?? null, scope: to.scope, doing: null })
  const { hello, serve } = await import('./serve')
  if (current !== to) return
  let ws: WebSocket
  try {
    ws = new WebSocket(`ws://127.0.0.1:${to.invite.port}/`)
  } catch {
    return failed(again)
  }
  socket = ws
  const send = (m: FromApp) => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify(m))
  let on = false
  ws.onopen = () => send(hello(to.invite.key))
  ws.onmessage = (e: MessageEvent<string>) => {
    const m = JSON.parse(e.data) as FromServer
    if (m.type === 'welcome') {
      on = true
      if (current) current = { ...current, invite: { ...to.invite, key: m.key } }
      keep(current)
      set({ phase: 'on', open: false, agent: m.agent ?? to.invite.name ?? null })
      if (!again) toast.success(t('{agent} is connected. Watch it work here; undo anything you don’t like.', { agent: agentName() }), { id: 'agent' })
    } else serve(m, send)
  }
  ws.onclose = (e) => {
    if (socket !== ws) return
    socket = null
    if (!on) return e.code === CLOSED.old ? failed(false, t('That connector is for another version of Planbreeze. Download the new one, below.')) : failed(again)
    current = null
    keep(null)
    set({ phase: 'off', doing: null })
    // (Another tab of Planbreeze has taken it over, or the agent's app has closed.)
    toast(e.code === CLOSED.replaced ? t('{agent} moved to another Planbreeze tab.', { agent: agentName() }) : t('{agent} has disconnected.', { agent: agentName() }), { id: 'agent' })
  }
}

function failed(quietly: boolean, why?: string) {
  const to = current
  current = null
  keep(null)
  if (quietly) return set({ phase: 'off' })
  set({
    phase: 'off',
    open: true,
    retry: why || !to ? null : () => void connect(to),
    problem: why ?? t('Couldn’t reach the agent’s app on this computer. If your browser asked whether Planbreeze may reach other apps on this device, it has to be allowed: if you said no, change it in this site’s settings, beside the address. If you use Safari, open Planbreeze in Chrome, Edge or Firefox.'),
  })
}

function close(why?: number) {
  const ws = socket
  socket = null
  ws?.close(why)
}

/** The user ends it. */
export function stopAgent() {
  close(CLOSED.stopped)
  current = null
  keep(null)
  set({ phase: 'off', open: false, doing: null })
}

export const agentName = () => useAgent.getState().agent ?? t('The AI agent')
