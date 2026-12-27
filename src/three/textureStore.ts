/**
 * The textures that have been drawn (see drawTextures), kept for as long as the page is open. The 3D view asks for all
 * a plan needs before building it (`drawAhead`): they're drawn by workers, a few at once, and the page never stops for
 * them. One that wasn't asked for is drawn there and then.
 */
import { finishOf } from '@/model/finishes'
import type { Place } from '@/model/finishes'
import type { Project, Surface } from '@/model/types'
import { skirtingOf } from '@/model/skirting'
import { usualFloor } from '@/model/usualFloor'
import { drawJob } from './drawTextures'
import type { Drawing, Feel, Job } from './drawTextures'
import { knowMiddle } from './middles'

/** A drawing on canvases, for textures. */
export interface Canvases {
  map: HTMLCanvasElement | null
  normal: HTMLCanvasElement | null
  shine: HTMLCanvasElement | null
}

const FEELS: Record<Feel, true> = { wood: true, weave: true, knit: true, brushed: true, plaster: true, lacquer: true, leaf: true, stoneware: true }

const done = new Map<string, Canvases>()

/** What tells one finish's drawing from another's. */
export function finishKey(s: Surface, place: Place, photo: boolean) {
  const f = finishOf(s, place)
  return JSON.stringify([place, s.finish, f.color, f.size, f.pattern, f.design?.id, photo ? s.image : ''])
}

const keyOf = (job: Job) => ('feel' in job ? job.feel : finishKey(job.surface, job.place, !!job.photo))

export function canvases(d: Drawing): Canvases {
  const canvas = (data: Uint8ClampedArray<ArrayBuffer> | null) => {
    if (!data) return null
    const c = document.createElement('canvas')
    c.width = d.w
    c.height = d.h
    // (Kept in memory, not on the graphics chip, which gets it as a texture: quicker to fill, and to hand over.)
    c.getContext('2d', { willReadFrequently: true })!.putImageData(new ImageData(data, d.w, d.h), 0, 0)
    return c
  }
  const map = canvas(d.map)
  if (map) knowMiddle(map, d.map!)
  return { map, normal: canvas(d.normal), shine: canvas(d.shine) }
}

/** A drawing: as it was drawn before, or drawn now. */
export function drawn(job: Job): Canvases {
  const key = keyOf(job)
  let c = done.get(key)
  if (!c) done.set(key, (c = canvases(drawJob(job))))
  return c
}

// ---------- ahead of time, by workers

interface Lane {
  worker: Worker
  busy: boolean
}

let lanes: Lane[] = []
/** Asked for and not started, by key; and those being drawn. */
const queue = new Map<string, Job>()
const underway = new Set<string>()
let waiting: { keys: string[]; resolve: () => void }[] = []
let rest = 0
/** Workers don't work here: everything's drawn as it's needed. */
let without = typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined'

/**
 * Start drawing all the textures a plan needs that haven't been; null when there are none to wait for. (Only the last
 * plan asked for matters: what an earlier one was still waiting to have started isn't drawn.)
 */
export function drawAhead(project: Project, photo: (s: Surface) => HTMLImageElement | undefined): Promise<void> | null {
  if (without) return null
  const needed = new Map<string, Job>()
  const need = (job: Job) => needed.set(keyOf(job), job)
  for (const feel of Object.keys(FEELS) as Feel[]) need({ feel })
  const surface = (s: Surface | null | undefined, place: Place) => {
    // (Laid with several tiles, it's drawn for the stretch it covers: that's known once it's built.)
    if (s && finishOf(s, place).def.kind !== 'paint' && !s.mix?.length) need({ surface: s, place, photo: photo(s) })
  }
  for (const floor of project.floors) {
    for (const room of floor.rooms) {
      surface(room.floor ?? usualFloor(room, floor), 'floor')
      surface(skirtingOf(room, floor).surface, 'wall')
      for (const s of [room.walls, ...(room.wallFinishes ?? [])]) surface(s, 'wall')
    }
  }
  queue.clear()
  const keys: string[] = []
  for (const [key, job] of needed) {
    if (done.has(key)) continue
    keys.push(key)
    if (!underway.has(key)) queue.set(key, job)
  }
  // Nobody's waiting for the plan before any more.
  settle(true)
  if (!keys.length) return null
  const ready = new Promise<void>((resolve) => waiting.push({ keys, resolve }))
  clearTimeout(rest)
  const most = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1))
  while (lanes.length < Math.min(most, queue.size)) {
    try {
      lanes.push({ worker: new Worker(new URL('./textures.worker.ts', import.meta.url), { type: 'module' }), busy: false })
    } catch {
      giveUp()
      break
    }
  }
  for (const l of lanes) void next(l)
  return ready
}

/** Tell those waiting for what's all been drawn (or, `all`, everyone). */
function settle(all = false) {
  const now = waiting.filter((w) => all || w.keys.every((k) => done.has(k)))
  waiting = waiting.filter((w) => !now.includes(w))
  for (const w of now) w.resolve()
}

function giveUp() {
  without = true
  for (const l of lanes) l.worker.terminate()
  lanes = []
  queue.clear()
  underway.clear()
  settle(true)
}

async function next(lane: Lane) {
  if (lane.busy) return
  const first = queue.entries().next().value
  if (!first) {
    // Nothing more for a while: they take memory.
    clearTimeout(rest)
    rest = window.setTimeout(() => {
      if (underway.size || queue.size) return
      for (const l of lanes) l.worker.terminate()
      lanes = []
    }, 20_000)
    return
  }
  const [key, job] = first
  queue.delete(key)
  underway.add(key)
  lane.busy = true
  const { worker } = lane
  worker.onerror = giveUp
  worker.onmessage = ({ data }: MessageEvent<Drawing>) => {
    if (!done.has(key)) done.set(key, canvases(data))
    underway.delete(key)
    lane.busy = false
    settle()
    void next(lane)
  }
  // A picture on the page can't be handed over as it is; a copy of it can.
  const photo = 'photo' in job && job.photo ? await createImageBitmap(job.photo).catch(() => undefined) : undefined
  if ('photo' in job && job.photo && !photo) {
    done.set(key, canvases(drawJob(job)))
    underway.delete(key)
    lane.busy = false
    settle()
    return next(lane)
  }
  worker.postMessage('photo' in job ? { ...job, photo } : job, photo ? [photo] : [])
}
