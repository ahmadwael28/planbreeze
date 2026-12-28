/**
 * What's wrong with a plan, for the agent designing it to put right: things standing in each other, out of their room,
 * in a door's way or before a window; too little room in front of what needs it; rooms overlapping, too close for the
 * wall between them, or with no way in.
 */
import { inside, local, overlaps } from '@/model/design/geom'
import type { Box } from '@/model/design/geom'
import { analyze } from '@/model/design/layout'
import type { Analysis } from '@/model/design/layout'
import { guessUses } from '@/model/design'
import { dot, overlapArea, pointInPolygon, sub } from '@/model/geometry'
import { isOutdoor } from '@/model/project'
import { SYMBOL_MAP } from '@/model/symbols'
import type { Floor, PlanSymbol, Room } from '@/model/types'
import { alongWall, boxAt, inWall, isOverhead, roomWalls } from './where'

/** Hung over things, laid on them or only marks: they're in nothing's way. */
const QUIET = new Set(['label', 'person', 'curtain', 'blind', 'wall-panel', 'outlet', 'switch'])
/** Built with the walls, so not only in a room. */
const BUILT = new Set(['column', 'wall-post', 'partition', 'stairs', 'ac-outdoor'])

const solid = (s: PlanSymbol) => !QUIET.has(s.type) && !isOverhead(s) && !SYMBOL_MAP.get(s.type)?.wall && !s.room

const TABLES = new Set(['dining-table', 'round-table', 'desk', 'desk-corner', 'dressing-table', 'dressing-corner', 'kitchen-island', 'tv-desk', 'coffee-table', 'sofa-table'])
const SEATS = new Set(['chair', 'armchair'])
const WET = new Set(['shower', 'shower-quadrant', 'shower-neo', 'bathtub'])
const IN_WET = new Set(['shower-bench', 'hand-spray', 'partition', 'bath-shelf', 'towel-rail'])
const UNDER_TOP = new Set(['kitchen-sink', 'stove', 'dishwasher', 'washing-machine'])
const SCREENED = new Set(['tv-unit', 'tv-stand', 'tv-desk', 'sideboard'])

/** Made to be in the same place: a chair pushed in, a hob in the counter, a bench in the shower. */
function together(a: PlanSymbol, b: PlanSymbol) {
  const pair = (x: Set<string>, y: Set<string>) => (x.has(a.type) && y.has(b.type)) || (x.has(b.type) && y.has(a.type))
  return pair(TABLES, SEATS) || pair(WET, IN_WET) || pair(new Set(['counter']), UNDER_TOP) || pair(new Set(['tv']), SCREENED) || pair(new Set(['partition']), new Set(['partition', 'column', 'wall-post', 'toilet']))
}

/** How deep each side of an L is (cm). */
const ARMS: Record<string, number> = { 'sofa-corner': 95, 'wardrobe-corner': 60, 'desk-corner': 60, 'dressing-corner': 50, 'wall-cabinet': 35 }

/** What an item takes up: a box; two, for one that goes round a corner (its corner's at the back, on the left unless it's flipped). */
function boxesOf(sym: PlanSymbol, floor: Floor): Box[] {
  const b = boxAt(sym, floor)
  const arm = sym.type === 'wall-cabinet' && !sym.corner ? undefined : ARMS[sym.type]
  if (!arm || arm >= Math.min(b.w, b.d) - 5) return [b]
  const side = sym.flipX ? 1 : -1
  return [
    { ...b, ...local(b, 0, -(b.d - arm) / 2), d: arm },
    { ...b, ...local(b, (side * (b.w - arm)) / 2, arm / 2), w: arm, d: b.d - arm },
  ]
}

const roomOf = (floor: Floor, p: { x: number; y: number }) => floor.rooms.find((r) => pointInPolygon(p, r.points))

export interface Hit {
  kind: 'overlap' | 'outside' | 'door' | 'window' | 'front'
  /** What it's in the way of. */
  with?: PlanSymbol
  /** How much room there is in front of it, and how much it needs (cm). */
  free?: number
  needs?: number
}

/** What an item, where it is, is in the way of. */
export function hits(sym: PlanSymbol, floor: Floor, an?: Analysis): Hit[] {
  if (!solid(sym)) return []
  const mine = boxesOf(sym, floor)
  const out: Hit[] = []
  for (const o of floor.symbols) {
    if (o.id === sym.id || !solid(o) || together(sym, o)) continue
    if (boxesOf(o, floor).some((b) => mine.some((m) => overlaps(m, b, 1.5)))) out.push({ kind: 'overlap', with: o })
  }
  const room = an?.room ?? roomOf(floor, sym)
  if (!BUILT.has(sym.type) && (!room || !mine.every((m) => inside(m, room.points, 2.5)))) out.push({ kind: 'outside' })
  if (an && !BUILT.has(sym.type)) {
    an.clear.forEach((c, i) => {
      if (mine.some((m) => overlaps(m, c, 3))) out.push({ kind: 'door', with: an.doors[i]?.sym })
    })
    if (!SYMBOL_MAP.get(sym.type)?.wallMount || sym.type === 'tv') {
      an.windows.forEach((w, i) => {
        // (A little over its sill's no matter.)
        if (mine.some((m) => m.z1 > w.sill + 15 && overlaps(m, an.glass[i], 3))) out.push({ kind: 'window', with: w.sym })
      })
    }
  }
  return out
}

/** How much floor has to be free in front of things to use them (cm). */
const IN_FRONT: Record<string, number> = {
  toilet: 50,
  washbasin: 50,
  'bath-vanity': 55,
  wardrobe: 60,
  'wardrobe-corner': 60,
  fridge: 60,
  stove: 75,
  counter: 75,
  'kitchen-sink': 75,
  'oven-tower': 75,
  dishwasher: 70,
  'washing-machine': 60,
  'washer-cabinet': 60,
  sofa: 30,
  'tv-unit': 50,
}

/** The free floor in front of an item, up to what it needs. */
export function inFront(sym: PlanSymbol, room: Room, floor: Floor): Hit | null {
  const needs = IN_FRONT[sym.type]
  if (!needs) return null
  const b = boxAt(sym, floor)
  const others = floor.symbols.filter((o) => o.id !== sym.id && solid(o) && !SEATS.has(o.type) && !together(o, sym)).flatMap((o) => boxesOf(o, floor))
  for (let free = needs; free >= 0; free -= 5) {
    if (free < 5) return { kind: 'front', free: 0, needs }
    const f = { ...b, ...local(b, 0, (b.d + free) / 2), w: Math.max(10, b.w - 10), d: free, z0: 5, z1: 200 }
    if (inside(f, room.points, 2.5) && !others.some((o) => overlaps(f, o, 1.5))) return free >= needs - 5 ? null : { kind: 'front', free, needs }
  }
  return null
}

export const nameOf = (s: PlanSymbol) => `${s.type} ${s.id}`

/** A hit, in words. */
export function said(sym: PlanSymbol, h: Hit): string {
  const it = nameOf(sym)
  if (h.kind === 'overlap') return `${it} overlaps ${nameOf(h.with!)}`
  if (h.kind === 'outside') return `${it} isn't all inside a room`
  if (h.kind === 'door') return h.with ? `${it} is in the way of ${nameOf(h.with)}` : `${it} is in the way between two rooms open to each other`
  if (h.kind === 'window') return `${it} covers part of ${nameOf(h.with!)}`
  return `only ${h.free} cm is free in front of ${it}: it needs about ${h.needs}`
}

export interface Report {
  problems: string[]
  /** Not wrong, but worth a thought. */
  notes: string[]
}

const DAYLIT = new Set(['living', 'reception', 'kitchen', 'dining', 'master', 'bedroom', 'kids', 'office'])

/** What's wrong on a floor; or only with these items. */
export function check(floor: Floor, only?: Set<string>): Report {
  const problems = new Set<string>()
  const notes = new Set<string>()
  const uses = guessUses(floor)
  const seen = new Set<string>()
  const look = (sym: PlanSymbol, an?: Analysis) => {
    if (only && !only.has(sym.id)) return
    for (const h of hits(sym, floor, an)) {
      // Two in each other's way: said once.
      const key = h.kind === 'overlap' ? [sym.id, h.with!.id].sort().join() : ''
      if (key && seen.has(key)) continue
      seen.add(key)
      problems.add(said(sym, h))
    }
    const front = an && inFront(sym, an.room, floor)
    if (front) problems.add(said(sym, front))
  }
  const housed = new Set<string>()
  for (const room of floor.rooms) {
    if (room.points.length < 3) continue
    const an = analyze(room, floor, [], uses)
    for (const s of floor.symbols) {
      if (s.wall || !pointInPolygon(s, room.points) || housed.has(s.id)) continue
      housed.add(s.id)
      look(s, an)
    }
    for (const w of roomWalls(room)) {
      const taken = inWall(room, w, floor)
      for (const [i, a] of taken.entries()) {
        for (const b of taken.slice(i + 1)) {
          const low = (s: PlanSymbol) => s.elevation ?? SYMBOL_MAP.get(s.type)?.sill ?? 0
          const across = Math.min(a.to, b.to) - Math.max(a.from, b.from)
          const up = Math.min(low(a.sym) + a.sym.height, low(b.sym) + b.sym.height) - Math.max(low(a.sym), low(b.sym))
          const key = [a.sym.id, b.sym.id].sort().join()
          if (across < 1 || up < 1 || seen.has(key) || (only && !only.has(a.sym.id) && !only.has(b.sym.id))) continue
          seen.add(key)
          problems.add(`${nameOf(a.sym)} and ${nameOf(b.sym)} overlap in the ${w.side} wall of ${room.name}`)
        }
      }
    }
    if (only) continue
    if (!an.doors.length && !an.passages.length) problems.add(`${room.name} has no way in: put a door or an opening in one of its walls`)
    if (!isOutdoor(room) && DAYLIT.has(uses.get(room.id) ?? '') && !an.openings.some((o) => o.glazed)) notes.add(`${room.name} has no window`)
  }
  for (const s of floor.symbols) if (!s.wall && !s.room && !housed.has(s.id)) look(s)
  if (!only) {
    for (const p of roomProblems(floor, floor.rooms)) problems.add(p)
    const indoor = floor.rooms.filter((r) => !isOutdoor(r))
    if (indoor.length && !floor.symbols.some((s) => s.type.startsWith('door') && s.wall && leadsOut(s, floor))) notes.add('No door leads outside: is there a front door?')
  }
  return { problems: [...problems], notes: [...notes] }
}

/** A door with a room on only one side of it. */
function leadsOut(sym: PlanSymbol, floor: Floor) {
  const b = boxAt(sym, floor)
  const at = (y: number) => roomOf(floor, local(b, 0, y))
  return !at(b.d / 2 + 15) !== !at(-b.d / 2 - 15)
}

/** Rooms drawn over one another, or too close for the wall between them. */
export function roomProblems(floor: Floor, of: Room[]): string[] {
  const out: string[] = []
  const done = new Set<string>()
  for (const a of of) {
    for (const b of floor.rooms) {
      const key = [a.id, b.id].sort().join()
      if (a.id === b.id || done.has(key)) continue
      done.add(key)
      const over = overlapArea(a.points, [b.points])
      if (over > 100) {
        out.push(`${a.name} and ${b.name} overlap by ${(over / 1e4).toFixed(2)} m²`)
        continue
      }
      if (isOutdoor(a) || isOutdoor(b)) continue
      const thick = Math.min(a.wallThickness, b.wallThickness)
      for (const w of roomWalls(a)) {
        const tight = roomWalls(b).find((o) => {
          if (w.open || o.open || dot(w.inward, o.inward) > -0.99) return false
          const gap = -dot(sub(o.from, w.from), w.inward)
          const ends = [dot(sub(o.from, w.from), w.dir), dot(sub(alongWall(o, o.length), w.from), w.dir)]
          return gap > -1 && gap < thick - 1.5 && Math.min(w.length, Math.max(...ends)) - Math.max(0, Math.min(...ends)) > 5
        })
        if (tight) {
          const gap = Math.max(0, -dot(sub(tight.from, w.from), w.inward))
          out.push(`${a.name} and ${b.name} are ${Math.round(gap)} cm apart: leave ${thick} cm between them for the wall (or make them one space with edit_rooms open_to)`)
          break
        }
      }
    }
  }
  return out
}
