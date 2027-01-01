/**
 * A balcony's railing, worked out once for all that reads it: the 3D view, the plan, its panel, the agents, the floor and
 * the skirting its posts stand on (see takeoff and skirting), and how far the light comes in under it. What's as usual for
 * its style is left out of the plan, so one from before there was a choice is as it was.
 *
 * It stands in the band just outside the balcony's edge, as thick as the room's `wallThickness`. A classic one is a moulded
 * base as thick as that, square balusters on it and a coping over them, as wide as it's set; maybe with wrought-iron
 * scrolls in the middle of its long runs, and posts at its corners and where it ends at the house, level with its outer
 * face and standing into the balcony by what they're wider than it is thick. Where there's a column at its end already, it
 * stops at that, with no post of its own there.
 */
import { finishOf } from './finishes'
import { add, dist, dot, inwardNormal, mul, normalize, pointInPolygon, signedArea, sub } from './geometry'
import { DEFAULT_RAILING, isOutdoor, outlineOf, RAILING_THICKNESS, railingRuns, roomOuter } from './project'
import type { Floor, PlanSymbol, Point, Railing, RailingStyle, Room } from './types'

/** The styles, as they're listed. */
export const RAILINGS: { id: RailingStyle; name: string }[] = [
  { id: 'glass', name: 'Glass panels' },
  { id: 'metal', name: 'Metal balusters' },
  { id: 'solid', name: 'Solid wall (parapet)' },
  { id: 'classic', name: 'Classic balusters' },
  { id: 'none', name: 'No railing' },
]

/** What a classic one is made of, unless another color's chosen. */
export const CREAM_STONE = '#e3d8c1'

/** The colors offered for one: stones and plasters, and the metals' paints. */
export const RAILING_COLORS: { name: string; hex: string }[] = [
  { name: 'Cream stone', hex: CREAM_STONE },
  { name: 'White', hex: '#f3f1ec' },
  { name: 'Beige', hex: '#d3c0a0' },
  { name: 'Sand', hex: '#c9ad82' },
  { name: 'Grey', hex: '#b9b6b0' },
  { name: 'Charcoal', hex: '#48494b' },
  { name: 'Black', hex: '#1f1f21' },
]

/** How wide a coping can be (cm), and posts. */
export const COPING = { min: 10, max: 40 }
export const POSTS = { min: 15, max: 40, usual: 25 }
/** How thick what's built of stone or plaster is to start with (cm). */
export const MASONRY_THICKNESS = 15

/** A classic one's parts (cm): how high its base is, how thick its coping, how wide its balusters and how far apart (middle to middle). */
export const CLASSIC = { base: 20, coping: 7, baluster: 12, pitch: 19 }
/** How many balusters are at each side of its scrolls, and the least there's to be between them for any. */
const BESIDE_SCROLLS = 3
const SCROLLS_FROM = 50
/** How far over the coping the posts come up, their caps included, and how far those stand out round them. */
export const POST_OVER = 8
export const POST_CAP = 3.5

/** Built of stone, or plastered: with a coping, and its color the building's wall's. */
export const isMasonry = (style: RailingStyle) => style === 'solid' || style === 'classic'

const within = (v: number, { min, max }: { min: number; max: number }) => Math.min(max, Math.max(min, v))

/** How wide its coping is as usual: a little past what it's on. */
const usualCoping = (style: RailingStyle, thick: number) => (style === 'solid' ? thick + 5 : within(thick + 10, COPING))

export interface RailingLook {
  style: RailingStyle
  height: number
  /** How thick it is: a classic one's base. */
  thick: number
  coping: number
  /** How wide its posts are (0: none). */
  posts: number
  scrolls: boolean
  /** What it's in: the color chosen; or a masonry one's as usual (none: a parapet plain as the walls, under stone; or its metal's own). */
  color?: string
}

/** The color of the building's wall as it's seen from a balcony, if it's been given a finish there. */
export const outerWallColor = (room: Pick<Room, 'outerWall'> | undefined) => (room?.outerWall ? finishOf(room.outerWall, 'wall').color : undefined)

/** A balcony's railing: as chosen, or as usual. */
export function railingOf(room: Pick<Room, 'railing' | 'wallThickness' | 'outerWall'>): RailingLook {
  const r = room.railing ?? DEFAULT_RAILING
  const thick = room.wallThickness
  const classic = r.style === 'classic'
  const masonry = isMasonry(r.style)
  return {
    style: r.style,
    height: r.height,
    thick,
    coping: r.coping && masonry ? within(r.coping, COPING) : usualCoping(r.style, thick),
    // (Never slimmer than what they're at the ends of.)
    posts: !classic || r.posts === 0 ? 0 : Math.max(thick, within(r.posts ?? POSTS.usual, POSTS)),
    scrolls: classic && !!r.scrolls,
    color: r.style === 'glass' || r.style === 'none' ? undefined : (r.color ?? (masonry ? outerWallColor(room) : undefined) ?? (classic ? CREAM_STONE : undefined)),
  }
}

/** Change a balcony's railing (a draft's): in another style, as thick as that is; what's as usual for it left out. */
export function changeRailing(room: Room, change: Partial<Railing>) {
  const r: Railing = { ...(room.railing ?? DEFAULT_RAILING), ...change }
  if (change.style && change.style !== (room.railing?.style ?? DEFAULT_RAILING.style)) {
    // A parapet is a wall, a classic one's as heavy; the others are slim.
    if (isMasonry(r.style) && room.wallThickness < 10) room.wallThickness = MASONRY_THICKNESS
    if (!isMasonry(r.style) && room.wallThickness >= 10) room.wallThickness = RAILING_THICKNESS
  }
  const bare = { ...room, railing: { style: r.style, height: r.height } }
  const usual = railingOf(bare)
  const same = (a: number, b: number) => Math.abs(a - b) < 0.05
  if (r.coping !== undefined && same(within(r.coping, COPING), usual.coping)) delete r.coping
  if (r.posts !== undefined && same(r.posts, POSTS.usual)) delete r.posts
  if (r.color !== undefined && r.color.toLowerCase() === usual.color?.toLowerCase()) delete r.color
  if (!r.scrolls) delete r.scrolls
  for (const k of Object.keys(r) as (keyof Railing)[]) if (r[k] === undefined) delete r[k]
  room.railing = r
}

/** How much of a railing keeps the light out, up from the floor (cm): light comes through glass, bars and balusters. */
export const railingShuts = (room: Pick<Room, 'railing' | 'wallThickness' | 'outerWall'>) => {
  const { style, height } = railingOf(room)
  return style === 'solid' ? height : style === 'classic' ? classicHeights(height).base : 0
}

/** How high a classic one's base comes up, and where its coping starts. */
export function classicHeights(height: number) {
  const base = Math.min(CLASSIC.base, height * 0.25)
  return { base, under: height - Math.min(CLASSIC.coping, height * 0.1) }
}

/**
 * A stretch of a classic railing. It's measured `s` along it from `a`, a corner of the balcony, and `o` out from the
 * balcony's edge (0) to its outer face (as thick as it is).
 */
export interface ClassicRun {
  a: Point
  dir: Point
  out: Point
  /** Where its base and coping go from and to, at the edge; each end turns the corner by this much more for every cm out (0: cut straight). */
  from: number
  to: number
  turnFrom: number
  turnTo: number
  /** The middle of each baluster, along it. */
  balusters: number[]
  /** Where its iron scrolls are. */
  scrolls?: [number, number]
}

export interface ClassicPost {
  at: Point
  /** Which way one of its sides runs. */
  dir: Point
  width: number
  /** It's against the house, at the end of a run. */
  house: boolean
}

/** A column a run ends at, in place of a post at the house: a column, one in a wall, or a wall on its own. */
export interface EndColumn {
  sym: PlanSymbol
  outline: Point[]
}

export interface ClassicRailing {
  runs: ClassicRun[]
  posts: ClassicPost[]
  columns: EndColumn[]
  /** How wide its balusters are. */
  baluster: number
}

/** What goes all the way up, for a run to end at. */
const upright = (s: PlanSymbol) => s.type === 'wall-post' || s.type === 'column' || (s.type === 'partition' && !s.partial)

/** How near the house (cm) a column has to be, for a run that ends there to end at it. */
const BY_HOUSE = 5

/**
 * Where a run meets a column standing at its end, if there's one: in line with it (across the middle of its thickness), and
 * by the house. `s0`: where the house's face is along it, and `way` on from there. `ring`: the column, `s` along the run and
 * `o` out. `from`: where the base and coping go to (into one that's turned, for no gap at any side); `clear`: past all of it.
 */
function stopAt(ring: { s: number; o: number }[], t: number, s0: number, way: 1 | -1): { from: number; clear: number } | null {
  /** From where to where it's along a line `o` out, on from the house. */
  const along = (o: number) => {
    const at = ring.flatMap((p, i) => {
      const q = ring[(i + 1) % ring.length]
      return p.o < o === q.o < o ? [] : [way * (p.s + ((q.s - p.s) * (o - p.o)) / (q.o - p.o) - s0)]
    })
    return at.length ? [Math.min(...at), Math.max(...at)] : null
  }
  const mid = along(t / 2)
  if (!mid || mid[0] > BY_HOUSE || mid[1] < 1) return null
  const ends = [0.01, 0.25, 0.5, 0.75, 0.99].flatMap((k) => along(k * t)?.[1] ?? [])
  return { from: s0 + way * Math.max(0, Math.min(...ends)), clear: s0 + way * Math.max(...ends) }
}

/** A classic railing's parts, where they stand. */
export function classicRailing(room: Room, { rooms, symbols }: Pick<Floor, 'rooms' | 'symbols'>): ClassicRailing {
  const look = railingOf(room)
  const t = look.thick
  const w = look.posts
  const sa = signedArea(room.points)
  const house = rooms.filter((r) => r.id !== room.id && !isOutdoor(r) && r.points.length >= 3).map(roomOuter)
  const list = railingRuns(room, rooms).map(({ a, b }) => ({ a, b, L: dist(a, b), dir: normalize(sub(b, a)), out: mul(inwardNormal(a, b, sa), -1) }))
  const posts: ClassicPost[] = []
  const runs: ClassicRun[] = []
  const standing = symbols.filter(upright).map((sym): EndColumn => ({ sym, outline: outlineOf(sym, rooms) }))
  const columns = new Set<EndColumn>()
  // How far it turns from one run into the next: more than 0, away round the outside of a corner.
  const turn = (r: (typeof list)[number], n: (typeof list)[number]) => Math.atan2(-dot(n.dir, r.out), dot(n.dir, r.dir))
  const steep = (angle: number) => Math.max(-2.5, Math.min(2.5, Math.tan(angle / 2)))
  // The middle of a post, level with the outer face.
  const mid = t - w / 2
  for (const r of list) {
    const next = list.find((n) => n !== r && dist(n.a, r.b) < 1)
    const before = list.find((n) => n !== r && dist(n.b, r.a) < 1)
    const at = (s: number, o: number) => add(add(r.a, mul(r.dir, s)), mul(r.out, o))
    // Where it ends at the house, it's at the wall's face, however far into the wall the balcony's drawn.
    const inHouse = (s: number) => house.some((p) => pointInPolygon(at(s, t / 2), p))
    const clear = (s: number, way: 1 | -1) => {
      let n = 0
      while (n < 60 && inHouse(s + way * (n + 0.25))) n += 0.5
      return s + way * n
    }
    /** The column standing where it ends at the house (the one that comes out furthest). */
    const column = (s0: number, way: 1 | -1) => {
      let best: ReturnType<typeof stopAt> = null
      for (const c of standing) {
        const stop = stopAt(c.outline.map((p) => ({ s: dot(sub(p, r.a), r.dir), o: dot(sub(p, r.a), r.out) })), t, s0, way)
        if (!stop) continue
        columns.add(c)
        if (!best || way * (stop.from - best.from) > 0) best = stop
      }
      return best
    }
    const [tA, tB] = [before ? turn(before, r) : 0, next ? turn(r, next) : 0]
    const run: ClassicRun = {
      ...{ a: r.a, dir: r.dir, out: r.out },
      from: before ? 0 : clear(0, 1),
      to: next ? r.L : clear(r.L, -1),
      turnFrom: before ? -steep(tA) : 0,
      turnTo: next ? steep(tB) : 0,
      balusters: [],
    }
    const [stopA, stopB] = [before ? null : column(run.from, 1), next ? null : column(run.to, -1)]
    if (stopA) run.from = stopA.from
    if (stopB) run.to = stopB.from
    // (One with a column all along it still has its post at the corner, that the next one starts from.)
    if (run.to - run.from < 2 && !(stopA && next) && !(stopB && before)) continue
    // The clear stretch between its posts (or its corners, at the middle of its thickness).
    let [lo, hi] = [stopA?.clear ?? run.from + (run.turnFrom * t) / 2, stopB?.clear ?? run.to + (run.turnTo * t) / 2]
    const bent = (angle: number) => Math.abs(angle) > 0.2
    if (w) {
      const square = (angle: number) => Math.abs(Math.abs(angle) - Math.PI / 2) < 0.45
      const reach = (angle: number) => (square(angle) ? w / 2 : w * 0.58)
      if (!stopA && (!before || bent(tA))) {
        lo = before ? run.turnFrom * mid + reach(tA) : run.from + w
        if (!before) posts.push({ at: at(run.from + w / 2, mid), dir: r.dir, width: w, house: true })
        Object.assign(run, { from: lo - 0.6, turnFrom: 0 })
      }
      if (!stopB && (!next || bent(tB))) {
        const s = next ? run.turnTo * mid + run.to : run.to - w / 2
        hi = next ? s - reach(tB) : run.to - w
        const c = tB / 2
        // At a square corner it's in line with the runs; at another, facing straight out of it.
        const way = next && !square(tB) ? add(mul(r.dir, Math.cos(c)), mul(r.out, -Math.sin(c))) : r.dir
        posts.push({ at: at(s, mid), dir: way, width: w, house: !next })
        Object.assign(run, { to: hi + 0.6, turnTo: 0 })
      }
    }
    const free = hi - lo
    if (run.to - run.from < 1) continue
    const side = BESIDE_SCROLLS * CLASSIC.pitch
    if (look.scrolls && free - 2 * side >= SCROLLS_FROM) {
      run.scrolls = [lo + side, hi - side]
      for (let i = 0; i < BESIDE_SCROLLS; i++) run.balusters.push(lo + (i + 0.5) * CLASSIC.pitch, hi - (i + 0.5) * CLASSIC.pitch)
      run.balusters.sort((p, q) => p - q)
    } else {
      const n = free < CLASSIC.baluster ? 0 : Math.max(1, Math.round(free / CLASSIC.pitch))
      for (let i = 0; i < n; i++) run.balusters.push(lo + ((i + 0.5) * free) / n)
    }
    runs.push(run)
  }
  return { runs, posts, columns: [...columns], baluster: Math.min(CLASSIC.baluster, look.coping, Math.max(8, t)) }
}

/** A point of a run on the plan: `s` along it, `o` out from the balcony's edge. */
export const onRun = (r: Pick<ClassicRun, 'a' | 'dir' | 'out'>, s: number, o: number): Point => add(add(r.a, mul(r.dir, s)), mul(r.out, o))

/** A post's outline on the plan, `more` wider all round. */
export function postOutline(p: ClassicPost, more = 0): Point[] {
  const h = p.width / 2 + more
  const side = { x: -p.dir.y, y: p.dir.x }
  return [[-h, -h], [h, -h], [h, h], [-h, h]].map(([x, y]) => add(add(p.at, mul(p.dir, x)), mul(side, y)))
}

/** The outlines of what stands in the balcony itself: a classic railing's posts. */
export const railingPosts = (room: Room, floor: Pick<Floor, 'rooms' | 'symbols'>): Point[][] => (railingOf(room).posts ? classicRailing(room, floor).posts.map((p) => postOutline(p)) : [])

/** The columns a classic railing ends at, in place of posts. */
export const railingColumns = (room: Room, floor: Pick<Floor, 'rooms' | 'symbols'>): EndColumn[] => (railingOf(room).style === 'classic' ? classicRailing(room, floor).columns : [])
