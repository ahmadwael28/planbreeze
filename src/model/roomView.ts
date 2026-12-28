/**
 * Where to stand to see a room in 3D: the spot, and the way to look, that take in the most of it and of what's in it.
 * On clear floor, never in or up against anything, and with nothing big close by across the picture (a cupboard's side,
 * someone standing there). And another, for what the first one doesn't show.
 *
 * It's worked out from the plan, as an item's is (see itemView): all over the room's floor is tried, looking every way.
 */
import { bbox, labelPoint, pointInPolygon, projectOnSegment } from './geometry'
import { between, blockOf, holds, whatsRound } from './itemView'
import type { Block, Reach, Spot } from './itemView'
import { ceilingHeightAt } from './lighting'
import { PANEL } from './panelling'
import { isCovered } from './project'
import { SYMBOL_MAP } from './symbols'
import type { Floor, PlanSymbol, Point, Room } from './types'

/** From where a room's seen, and what's looked at. */
export interface View {
  eye: Spot
  look: Spot
}

/** As high as someone's eyes (cm); lower under a low ceiling. */
const EYE = 155
/** Spots this far apart are tried (cm), and about this many at most. */
const STEP = 25
const MOST = 260
/** Looking round from a spot, in so many directions. */
const RAYS = 72
const TURN = (2 * Math.PI) / RAYS
/** Seeing farther than this is no better (cm). */
const FAR = 900
/** What's nearer than this fills the picture (cm): the nearer, the worse; and someone looks odd from farther still. */
const NEAR = 160
const NEAR_SOMEONE = 230
/** What's higher than this comes up into the middle of the picture (cm); and hides what's behind it, higher than this. */
const COMES_UP = 95
const HIDES = 135
/** What's hung higher than this is walked under (cm). */
const OVERHEAD = 185
/** What counts for how much: seeing all of its floor, seeing all that's in it, and something close by all across the picture. */
const FLOOR = 0.6
const THINGS = 1.4
const CLOSE = 2.4
/** What there is to see counts against at least this much: with only a door or two in it, a room goes by its floor. */
const PLENTY = 2.5
/** Clear floor round where one stands (cm): less, only where a room hasn't as much. */
const CLEAR = [35, 22, 10]

/** What's nothing to look at in itself. */
const PLAIN = new Set(['label', 'person', 'outlet', 'column', 'column-round', 'partition', 'wall-post', 'curtain', 'blind', 'rug'])

/** What a room's about, and what's big but only keeps things. */
const MAIN = /^(bed|sofa|dining-table|kitchen-island)/
const STORAGE = new Set(['wardrobe', 'wardrobe-corner', 'bookshelf', 'display-cabinet', 'oven-tower', 'fridge', 'washer-cabinet', 'water-heater'])

/** How much an item's worth seeing: by its size, and what it is; a window less than furniture, and a door hardly. */
function worth(s: PlanSymbol, block: Block): number {
  const def = SYMBOL_MAP.get(s.type)
  if (!def || PLAIN.has(s.type) || s.room || def.fixture || block.z0 >= OVERHEAD) return 0
  const size = Math.sqrt(s.width * Math.max(block.z1 - block.z0, s.depth)) / 100
  if (def.wall) return s.type.startsWith('window') ? Math.min(1, size * 0.7) : 0.2
  return Math.max(0.1, (Math.min(2, size) * (s.type === PANEL || STORAGE.has(s.type) ? 0.7 : MAIN.test(s.type) ? 1.25 : 1)) ** 1.5)
}

/** A place to stand, and what's seen from it each way. */
interface Stand {
  x: number
  y: number
  /** How much floor there is to see each way, of all of it; and how much is in the way close by (0 … 1). */
  floor: number[]
  close: number[]
  /** How far it is to the wall, or to what hides it. */
  far: number[]
  /** What's in sight: which way its middle and its corners are (but those under the picture), and how much it's worth. */
  sees: { way: number; corners: number[]; worth: number; id: string }[]
}

/** How far away a box is that way (a unit vector); infinitely, if it isn't there. */
function awayTo(b: Block, from: Point, dx: number, dy: number): number {
  const [ox, oy] = [from.x - b.x, from.y - b.y]
  const [px, py] = [ox * b.cos + oy * b.sin, oy * b.cos - ox * b.sin]
  const [qx, qy] = [dx * b.cos + dy * b.sin, dy * b.cos - dx * b.sin]
  let [t0, t1] = [0, Infinity]
  for (const [p, q, r] of [
    [px, qx, b.w],
    [py, qy, b.d],
  ]) {
    if (Math.abs(q) < 1e-9) {
      if (Math.abs(p) > r) return Infinity
      continue
    }
    const [u, v] = [(-r - p) / q, (r - p) / q]
    t0 = Math.max(t0, Math.min(u, v))
    t1 = Math.min(t1, Math.max(u, v))
  }
  return t0 <= t1 ? t0 : Infinity
}

/** How far a room's walls are that way. */
function awayToWall(pts: Point[], from: Point, dx: number, dy: number): number {
  let best = Infinity
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]
    const b = pts[(i + 1) % pts.length]
    const [ex, ey] = [b.x - a.x, b.y - a.y]
    const cross = dx * ey - dy * ex
    if (Math.abs(cross) < 1e-9) continue
    const t = ((a.x - from.x) * ey - (a.y - from.y) * ex) / cross
    const u = ((a.x - from.x) * dy - (a.y - from.y) * dx) / cross
    if (t > 0 && t < best && u >= 0 && u <= 1) best = t
  }
  return best
}

const turnBetween = (a: number, b: number) => Math.abs(((a - b + 3 * Math.PI) % (2 * Math.PI)) - Math.PI)

/**
 * The best views of a room: the one that shows it best, then another that shows what that one doesn't (none, where there's
 * nowhere else to stand). `lens`: what the picture takes in; `closed`: the doors that are shut, by id (as toggled in 3D).
 */
export function roomViews(room: Room, floor: Floor, lens: Reach, closed: Record<string, boolean> = {}): View[] {
  const pts = room.points
  const b = bbox(pts)
  const near = (p: Point, by: number) => p.x > b.minX - by && p.x < b.maxX + by && p.y > b.minY - by && p.y < b.maxY + by
  const { others, glass, cloth, leaves } = whatsRound(floor, near, closed)
  const inRoom = (p: Point) => pointInPolygon(p, pts)

  // What's stood clear of; what comes up into the picture, and from how near that's too near; and what hides the rest.
  const standing = [...others.filter((o) => o.block.z0 < OVERHEAD && o.block.z1 > 12).map((o) => o.block), ...leaves.map((l) => l.block)]
  const rising = [
    ...others.filter((o) => o.block.z0 < OVERHEAD && o.block.z1 > COMES_UP).map((o) => ({ block: o.block, near: o.sym.type === 'person' ? NEAR_SOMEONE : NEAR })),
    ...[...leaves.map((l) => l.block), ...cloth].map((block) => ({ block, near: NEAR })),
  ]
  const hiding = [...others.filter((o) => o.block.z0 < HIDES && o.block.z1 > HIDES).map((o) => o.block), ...leaves.map((l) => l.block)]
  // What there is to see in it, and what may be in the way of each (not people, or what's on it).
  const hiders = others.filter((o) => o.sym.type !== 'person')
  const things = floor.symbols.flatMap((s) => {
    const block = blockOf(s, floor)
    const f = s.flipY && !SYMBOL_MAP.get(s.type)?.wall ? -1 : 1
    const front = { x: -block.sin * f, y: block.cos * f }
    const mine = s.wall ? s.wall.roomId === room.id : inRoom({ x: block.x, y: block.y }) || inRoom({ x: block.x + front.x * (block.d + 5), y: block.y + front.y * (block.d + 5) })
    const value = mine ? worth(s, block) : 0
    const at: Spot = { x: block.x, y: block.y, h: Math.min(EYE, (block.z0 + block.z1) / 2) }
    const corners = [-0.8, 0.8].flatMap((i) => [-0.8, 0.8].map((j) => ({ x: block.x + block.cos * block.w * i - block.sin * block.d * j, y: block.y + block.sin * block.w * i + block.cos * block.d * j })))
    return value ? [{ id: s.id, at, corners, front, value, blocks: hiders.filter((o) => o.sym.id !== s.id && !holds(o.block, at, 0.5) && !holds({ ...block, z0: 0, z1: 1000 }, { x: o.block.x, y: o.block.y, h: 1 })).map((o) => o.block) }] : []
  })
  const all = Math.max(PLENTY, things.reduce((n, x) => n + x.value, 0))

  const area = Math.max(1, Math.abs(pts.reduce((n, p, i) => n + p.x * pts[(i + 1) % pts.length].y - pts[(i + 1) % pts.length].x * p.y, 0)) / 2)
  const step = Math.max(STEP, Math.sqrt(area / MOST))
  const covered = isCovered(room)
  const eyeAt = (p: Point) => (covered ? Math.max(100, Math.min(EYE, ceilingHeightAt(floor, p) - 40)) : EYE)

  // What's low is cut off by the bottom of the picture from nearer than this many times how far down it is.
  const down = 1 / Math.tan(0.15 + Math.atan(lens.v))

  /** What's seen from a place, all round. */
  const standAt = (p: Point): Stand => {
    const eye: Spot = { ...p, h: eyeAt(p) }
    const s: Stand = { ...p, floor: [], close: [], far: [], sees: [] }
    for (let i = 0; i < RAYS; i++) {
      const [dx, dy] = [Math.cos(i * TURN), Math.sin(i * TURN)]
      let far = awayToWall(pts, p, dx, dy)
      for (const x of hiding) far = Math.min(far, awayTo(x, p, dx, dy))
      let close = Math.max(0, 1 - far / 70)
      for (const x of rising) close = Math.max(close, 1 - awayTo(x.block, p, dx, dy) / x.near)
      s.far.push(far)
      s.close.push(close)
      s.floor.push((Math.min(far, FAR) ** 2 * TURN) / 2 / area)
    }
    for (const x of things) {
      const to = { x: x.at.x - p.x, y: x.at.y - p.y }
      if (x.blocks.some((o) => between(o, eye, x.at)) || leaves.some((l) => l.id !== x.id && between(l.block, eye, x.at))) continue
      // From behind, or right over it, it's hardly shown.
      const away = Math.max(1, Math.hypot(to.x, to.y))
      const faced = 0.6 - (0.4 * (to.x * x.front.x + to.y * x.front.y)) / away
      const under = (eye.h - x.at.h) * down
      s.sees.push({
        id: x.id,
        way: Math.atan2(to.y, to.x),
        corners: x.corners.flatMap((c) => (Math.hypot(c.x - p.x, c.y - p.y) < under ? [] : [Math.atan2(c.y - p.y, c.x - p.x)])),
        worth: (x.value / all) * faced * Math.min(1, away / Math.max(110, under)),
      })
    }
    return s
  }

  // All the places one can stand, with as much clear floor round them as there is.
  let stands: Stand[] = []
  for (const clear of CLEAR) {
    const last = clear === CLEAR[CLEAR.length - 1]
    for (let x = b.minX + step / 2; x < b.maxX; x += step) {
      for (let y = b.minY + step / 2; y < b.maxY; y += step) {
        const p = { x, y }
        if (!inRoom(p) || pts.some((a, i) => projectOnSegment(p, a, pts[(i + 1) % pts.length]).dist < clear)) continue
        const eye = { ...p, h: eyeAt(p) }
        // (In a room full of things, over something low if need be; never in anything.)
        const inIt = (o: Block) => holds(last ? o : { ...o, z0: 0, z1: 1000 }, eye, clear)
        if (standing.some(inIt) || cloth.some((o) => holds({ ...o, z0: 0, z1: 1000 }, eye, clear)) || (!last && glass.some((o) => holds(o, eye, clear)))) continue
        stands.push(standAt(p))
      }
    }
    if (stands.length) break
  }
  if (!stands.length) stands = [standAt(labelPoint(pts))]

  // Half of what's across the picture, in rays.
  const half = Math.atan(lens.h)
  const reach = Math.max(1, Math.min(RAYS / 2 - 1, Math.round(half / TURN)))
  /** The best way to look from a place, and how good it is; with what's been shown already counting for little (`shown`). */
  const best = (s: Stand, shown?: { ids: Set<string>; way: number; from: Point }) => {
    let [way, score] = [0, -Infinity]
    for (let k = 0; k < RAYS; k++) {
      let [floorSeen, close] = [0, 0]
      for (let j = -reach; j <= reach; j++) {
        const i = (k + j + RAYS) % RAYS
        floorSeen += s.floor[i]
        // What's in the middle of the picture is worse than what's at its edge.
        close += s.close[i] * (1.25 - (0.5 * Math.abs(j)) / reach)
      }
      let bad = (close / (2 * reach + 1)) * CLOSE
      let good = floorSeen * FLOOR
      for (const x of s.sees) {
        const off = turnBetween(x.way, k * TURN) / half
        if (off >= 1.05) continue
        // All of it well inside the picture, less of it towards the edge, or with a corner of it cut off.
        const whole = x.corners.filter((c) => turnBetween(c, k * TURN) < half).length
        good += THINGS * x.worth * Math.min(1, (1.05 - off) / 0.3) * (0.3 + 0.175 * whole) * (shown?.ids.has(x.id) ? 0.3 : 1)
      }
      if (shown) {
        // The other way, from somewhere else.
        good += 0.35 * (turnBetween(shown.way, k * TURN) / Math.PI)
        bad += 0.35 * Math.max(0, 1 - Math.hypot(s.x - shown.from.x, s.y - shown.from.y) / (0.5 * Math.sqrt(area)))
      }
      if (good - bad > score) [way, score] = [k, good - bad]
    }
    return { way, score }
  }
  const pick = (shown?: Parameters<typeof best>[1]) => {
    let found: { s: Stand; way: number; score: number } | null = null
    for (const s of stands) {
      const at = best(s, shown)
      if (!found || at.score > found.score) found = { s, ...at }
    }
    return found!
  }
  const viewOf = ({ s, way }: { s: Stand; way: number }): View => {
    const eye: Spot = { x: s.x, y: s.y, h: eyeAt(s) }
    // Down a little, more so in a small room: at what stands across it.
    const ahead = Math.max(120, Math.min(500, s.far[way] * 0.75))
    return { eye, look: { x: s.x + Math.cos(way * TURN) * ahead, y: s.y + Math.sin(way * TURN) * ahead, h: Math.min(eye.h - 10, 108) } }
  }

  const first = pick()
  const views = [viewOf(first)]
  if (stands.length > 1) {
    const ids = new Set(first.s.sees.filter((x) => turnBetween(x.way, first.way * TURN) < half * 0.9).map((x) => x.id))
    const other = pick({ ids, way: first.way * TURN, from: first.s })
    if (other.s !== first.s || turnBetween(other.way * TURN, first.way * TURN) > half) views.push(viewOf(other))
  }
  return views
}
