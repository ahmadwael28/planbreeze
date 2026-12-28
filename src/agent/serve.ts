/**
 * An agent's calls, done one at a time in the order they come (see run.ts), and answered. Loaded once an agent's let in.
 */
import { t } from '@/i18n'
import { listCloud, openCloudProject } from '@/cloud/sync'
import { newProject } from '@/model/project'
import { useEditor } from '@/store/editor'
import { listProjects, loadProject, saveProject } from '@/store/storage'
import { pause } from '@/utils/later'
import { allowedPlan, allowPlan, useAgent } from './link'
import { breathe, look } from './look'
import { PROTOCOL } from './protocol'
import type { FromApp, FromServer } from './protocol'
import { run, Trouble } from './run'
import type { Host } from './run'
import { toolList } from './tools'

export const hello = (key: string): FromApp => ({ type: 'hello', protocol: PROTOCOL, key, tools: toolList() })

/** A copy of the open plan for the agent to work in, opened; the one it's of stays as it is. */
export function copyForAgent() {
  const { access: _, ...rest } = structuredClone(useEditor.getState().project)
  const now = Date.now()
  const copy = { ...rest, id: newProject().id, name: t('{name} (copy)', { name: rest.name }), createdAt: now, updatedAt: now }
  void saveProject(copy)
  useEditor.getState().loadProject(copy)
}

const host: Host = {
  look,
  breathe,
  allowed: allowedPlan,
  allow: allowPlan,
  plans: async () => {
    const [here, account] = await Promise.all([listProjects(), listCloud().catch(() => [])])
    const all = new Map([...account, ...here].map((p) => [p.id, { id: p.id, name: p.name, updatedAt: p.updatedAt }]))
    return [...all.values()].sort((a, b) => b.updatedAt - a.updatedAt)
  },
  open: async (id) => {
    const local = await loadProject(id)
    if (local) return useEditor.getState().loadProject(local)
    await openCloudProject(id).catch((e: Error) => {
      throw new Trouble(e.message)
    })
    if (useEditor.getState().project.id !== id) throw new Trouble('There’s no plan with that id. list_plans has them.')
  },
  start: async (p) => {
    await saveProject(p)
    useEditor.getState().loadProject(p)
  },
}

// ---------------------------------------------------------------------------

/** Whether the user's in the middle of something with the mouse or a finger: their drag goes by the plan as it was. */
let held = false
window.addEventListener('pointerdown', () => (held = true), true)
for (const e of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(e, () => (held = false), true)
async function handsOff() {
  for (let i = 0; held && i < 100; i++) await pause(50)
}

type Call = Extract<FromServer, { type: 'call' }>
type Send = (m: FromApp) => void

const cancelled = new Set<number>()
let last = Promise.resolve()

const titles = new Map(toolList().map((x) => [x.name, x.title]))

async function doCall({ id, name, args }: Call, send: Send) {
  if (cancelled.delete(id)) return
  useAgent.setState({ doing: titles.get(name) ?? name })
  send({ type: 'busy', id, says: titles.get(name) ?? name })
  // The agent's app gives up on a tool that says nothing for long.
  let done = false
  void (async () => {
    while (!done) {
      await pause(10_000)
      if (!done) send({ type: 'busy', id, says: titles.get(name) ?? name })
    }
  })()
  try {
    await handsOff()
    const { text, picture } = await run(name, args, host)
    send({ type: 'result', id, text, ...(picture && { picture: { data: picture.data, mimeType: picture.mimeType } }) })
  } catch (e) {
    if (!(e instanceof Trouble)) console.error(`Agent's ${name} failed`, e)
    send({ type: 'result', id, failed: true, text: e instanceof Trouble ? e.message : `Something went wrong in Planbreeze doing that (${(e as Error).message}). Nothing was changed by it.` })
  } finally {
    done = true
    useAgent.setState({ doing: null })
  }
}

export function serve(m: FromServer, send: Send) {
  if (m.type === 'cancel') cancelled.add(m.id)
  if (m.type === 'call') last = last.then(() => doCall(m, send))
}
