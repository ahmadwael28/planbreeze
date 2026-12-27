import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { newProject } from '@/model/project'
import type { Project } from '@/model/types'
import type { memoryBackend } from './backend'

// (Its styles need a page.)
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), warning: vi.fn(), dismiss: vi.fn() }) }))

/** One browser: what its tabs share (its storage), and the account they're signed in to. */
let account: ReturnType<typeof memoryBackend> | undefined
let shown: { visibilityState: 'visible' | 'hidden' } & EventTarget

const MARKS = 'fp.cloud.test-user'

beforeEach(() => {
  const items = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    get length() {
      return items.size
    },
    key: (i: number) => [...items.keys()][i] ?? null,
    getItem: (k: string) => items.get(k) ?? null,
    setItem: (k: string, v: string) => void items.set(k, String(v)),
    removeItem: (k: string) => void items.delete(k),
    clear: () => items.clear(),
  })
  vi.stubGlobal('indexedDB', new IDBFactory())
  // No account server, whatever this copy of the app is set up with.
  vi.stubEnv('VITE_SUPABASE_URL', '')
  shown = Object.assign(new EventTarget(), { visibilityState: 'visible' as const, documentElement: {} })
  vi.stubGlobal('document', shown)
  account = undefined
  vi.stubGlobal('navigator', { onLine: true })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

const settle = () => new Promise((r) => setTimeout(r, 40))

let clock = 1_000_000

/** A tab: the app loaded afresh, with this plan open (as this browser has it), signed in. */
async function tab(id: string) {
  vi.resetModules()
  const win = new EventTarget()
  vi.stubGlobal('window', win)
  const [sync, { useEditor }, storage, { useCloud }] = await Promise.all([import('./sync'), import('@/store/editor'), import('@/store/storage'), import('./store')])
  const plan = await storage.loadProject(id)
  if (!plan) throw new Error('No such plan here')
  useEditor.getState().loadProject(plan)
  await sync.initCloud()
  account = sync.connectMemoryCloudForTesting(account)
  await settle()
  const open = () => useEditor.getState().project
  return {
    sync,
    storage,
    open,
    question: () => useCloud.getState().conflict,
    state: () => useCloud.getState().saveState,
    /** Change the plan's name, saved in the browser as the app does; and in the account, unless `here`. */
    async rename(name: string, here = false) {
      vi.spyOn(Date, 'now').mockReturnValue((clock += 1000))
      useEditor.getState().commit((d) => void (d.name = name))
      vi.mocked(Date.now).mockRestore()
      await storage.saveProject(open())
      if (!here) await sync.saveNow()
    },
    async undo() {
      vi.spyOn(Date, 'now').mockReturnValue((clock += 1000))
      useEditor.getState().undo()
      vi.mocked(Date.now).mockRestore()
      await storage.saveProject(open())
      await sync.saveNow()
    },
    /** It hears that another tab changed what's noted of the plans. */
    async hears() {
      win.dispatchEvent(Object.assign(new Event('storage'), { key: MARKS }))
      await settle()
    },
  }
}

async function plans(...names: string[]): Promise<Project[]> {
  vi.resetModules()
  const { storeProject } = await import('@/store/storage')
  const made = names.map((name) => ({ ...newProject(name), updatedAt: (clock += 1000) }))
  for (const p of made) await storeProject(p)
  return made
}

const inAccount = (id: string) => account!.rows.get(id)

describe('two tabs of the same browser', () => {
  it('each with its own plan: neither forgets what the other saved, and nothing is asked', async () => {
    const [p, q] = await plans('P', 'Q')
    const a = await tab(p.id)
    await a.rename('P 1')
    const b = await tab(q.id)
    await a.rename('P 2')
    await b.rename('Q 1')
    // The first tab reloaded: its plan is as it left it, here and in the account.
    const again = await tab(p.id)
    expect(again.question()).toBeNull()
    expect(again.open().name).toBe('P 2')
    await again.rename('P 3')
    expect(again.question()).toBeNull()
    expect(inAccount(p.id)?.data.name).toBe('P 3')
    expect(inAccount(q.id)?.data.name).toBe('Q 1')
  })

  it('nothing is asked where the account has the very copy that’s here, whatever was noted of it', async () => {
    const [p] = await plans('P')
    const a = await tab(p.id)
    await a.rename('P 1')
    const before = localStorage.getItem(MARKS)!
    await a.rename('P 2')
    // (A tab of an older version put back what it knew.)
    localStorage.setItem(MARKS, before)
    const again = await tab(p.id)
    expect(again.question()).toBeNull()
    expect(again.state()).toBe('saved')
    await again.rename('P 3')
    expect(inAccount(p.id)?.data.name).toBe('P 3')
  })

  it('the same plan in both: one that’s behind takes the other’s changes before it’s worked on', async () => {
    const [p] = await plans('P')
    const a = await tab(p.id)
    await a.rename('P 1')
    const b = await tab(p.id)
    await a.rename('P 2')
    await b.hears()
    expect(b.open().name).toBe('P 2')
    await b.rename('P 3')
    expect(b.question()).toBeNull()
    await a.hears()
    expect(a.open().name).toBe('P 3')
    expect(inAccount(p.id)?.data.name).toBe('P 3')
  })

  it('a hidden tab waits until it’s looked at', async () => {
    const [p] = await plans('P')
    const a = await tab(p.id)
    await a.rename('P 1')
    const b = await tab(p.id)
    await a.rename('P 2')
    shown.visibilityState = 'hidden'
    await b.hears()
    expect(b.open().name).toBe('P 1')
    shown.visibilityState = 'visible'
    shown.dispatchEvent(new Event('visibilitychange'))
    await settle()
    expect(b.open().name).toBe('P 2')
  })

  it('changed in both at once: that’s asked, and neither copy is lost meanwhile', async () => {
    const [p] = await plans('P')
    const a = await tab(p.id)
    await a.rename('P 1')
    const b = await tab(p.id)
    await b.rename('from b', true)
    await a.rename('from a')
    await b.hears()
    expect(b.open().name).toBe('from b')
    await b.sync.saveNow()
    expect(b.question()?.remote.data.name).toBe('from a')
    expect(inAccount(p.id)?.data.name).toBe('from a')
    await b.sync.resolveConflict('mine')
    expect(inAccount(p.id)?.data.name).toBe('from b')
  })

  it('a plan deleted in one isn’t noted again by the other', async () => {
    const [p, q] = await plans('P', 'Q')
    const a = await tab(p.id)
    await a.rename('P 1')
    const b = await tab(q.id)
    await a.sync.deleteCloudProject(p.id)
    await b.rename('Q 1')
    expect(Object.keys(JSON.parse(localStorage.getItem(MARKS)!) as object)).toEqual([q.id])
  })
})

describe('one tab', () => {
  it('an undo is saved to the account too, and nothing is asked after a reload', async () => {
    const [p] = await plans('P')
    const a = await tab(p.id)
    await a.rename('P 1')
    await a.rename('P 2')
    await a.undo()
    expect(a.open().name).toBe('P 1')
    expect(inAccount(p.id)?.data.name).toBe('P 1')
    const again = await tab(p.id)
    expect(again.question()).toBeNull()
    expect(again.open().name).toBe('P 1')
  })

  it('a save that got there though its answer didn’t isn’t taken for another device’s', async () => {
    const [p] = await plans('P')
    const a = await tab(p.id)
    await a.rename('P 1')
    const update = account!.update
    account!.update = async (...args) => {
      await update(...args)
      throw new TypeError('Failed to fetch')
    }
    await a.rename('P 2')
    expect(a.state()).toBe('offline')
    account!.update = update
    await a.rename('P 3')
    await a.sync.saveNow()
    expect(a.question()).toBeNull()
    expect(inAccount(p.id)?.data.name).toBe('P 3')
  })

  it('a change made on another device is still asked about', async () => {
    const [p] = await plans('P')
    const a = await tab(p.id)
    await a.rename('P 1')
    const there = inAccount(p.id)!
    account!.rows.set(p.id, { ...there, version: there.version + 1, data: { ...there.data, name: 'elsewhere', updatedAt: (clock += 1000) } })
    await a.rename('P 2')
    expect(a.question()?.remote.data.name).toBe('elsewhere')
  })
})
