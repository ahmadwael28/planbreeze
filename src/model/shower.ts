/**
 * Where a shower's head is: on one of its walls, some way along it, or from the ceiling (a rain shower), anywhere over
 * the shower.
 */
import { LEDGE_SHELF, ledgeHeight, partitionCrown, tankBoxDepth } from './symbols'
import type { PlanSymbol } from './types'

export type ShowerSide = 'front' | 'back' | 'left' | 'right'

/** A shower whose corner's cut off (neo-angle): two walls, a straight glass panel out from each, and a door across the cut. */
export const NEO = 'shower-neo'
/** Corner showers: a curved one, or one with its corner cut off. */
export const CORNER_SHOWERS = new Set(['shower-quadrant', NEO])
/** Their open sides in their own frame: their walls are at the back and on the left. */
const CORNER_GLASS: ShowerSide[] = ['front', 'right']

/** A side as seen on the plan, from the shower's own frame (or back: flipping twice is no flip). */
export function seen(sym: PlanSymbol, s: ShowerSide): ShowerSide {
  if (sym.flipX && (s === 'left' || s === 'right')) return s === 'left' ? 'right' : 'left'
  if (sym.flipY && (s === 'front' || s === 'back')) return s === 'front' ? 'back' : 'front'
  return s
}

/** A shower's glass sides as seen on the plan: chosen (or `auto`, the ones not against a wall); a corner one's are fixed. */
export function showerGlass(sym: PlanSymbol, auto: () => ShowerSide[]): ShowerSide[] {
  if (CORNER_SHOWERS.has(sym.type)) return CORNER_GLASS.map((s) => seen(sym, s))
  return sym.screens ?? auto()
}

/** The least that's cut off a side of a cut-corner shower, for a door to get through, and the least glass left beside it (cm). */
const CUT_LEAST = 35
const PANEL_LEAST = 15
/** How far a sliding door across a cut corner laps the fixed glass beside it, shut (cm). */
const CUT_LAP = 3

/**
 * How a shower's corner is cut off (cm): how much along its width and its depth, half its shorter side of each unless
 * it's been set; the glass that leaves along its `front` and its `side`; and the door across the cut.
 */
export function cutOf(sym: Pick<PlanSymbol, 'width' | 'depth' | 'cut'>) {
  const usual = Math.min(sym.width, sym.depth) / 2
  const keep = (v: number, len: number) => Math.max(CUT_LEAST, Math.min(len - PANEL_LEAST, v))
  const width = keep(sym.cut?.width ?? usual, sym.width)
  const depth = keep(sym.cut?.depth ?? usual, sym.depth)
  return { width, depth, front: sym.width - width, side: sym.depth - depth, door: Math.hypot(width, depth) }
}

/**
 * The line across a shower's cut corner in its own frame, `inset` in from its edge as the glass on its other sides is:
 * from `a`, at the end of the front's glass, to `b`, at the end of the side's; which way it runs, and out of the shower.
 */
export function cutLine(sym: Pick<PlanSymbol, 'width' | 'depth' | 'cut'>, inset = 0) {
  const { width, depth, door } = cutOf(sym)
  const out = { x: depth / door, y: width / door }
  const a = { x: sym.width / 2 - width - (inset * (1 - out.y)) / out.x, y: sym.depth / 2 - inset }
  const b = { x: sym.width / 2 - inset, y: sym.depth / 2 - depth - (inset * (1 - out.x)) / out.y }
  return { a, b, along: { x: out.y, y: -out.x }, out, len: Math.hypot(b.x - a.x, b.y - a.y) }
}

/**
 * The door across a cut corner `len` long, along it from its start: hinged, all of it, at one end; sliding, from the
 * middle (lapping the fixed glass before it a little) to the end, over that glass to open. `wayIn`: how wide that leaves it.
 */
export function cutDoor(len: number, doors: 'hinged' | 'sliding' = 'hinged') {
  return doors === 'hinged' ? { fixed: 0, from: 0, wayIn: len } : { fixed: len / 2, from: len / 2 - CUT_LAP, wayIn: len / 2 - CUT_LAP }
}

/** The order a head looks for a wall to go on, when it hasn't been placed. */
const ORDER: ShowerSide[] = ['back', 'left', 'right', 'front']

/**
 * Where a shower's mixer is, in its own frame: under its head, or under a ceiling head on its first wall (`ownGlass`:
 * its glass sides in that frame), in its middle; none with glass all round.
 */
export function mixerPlace(place: HeadPlace, ownGlass: ShowerSide[]): HeadPlace | undefined {
  if (place.side !== 'ceiling') return place
  const wall = ORDER.find((s) => !ownGlass.includes(s))
  return wall && { side: wall, at: 0.5 }
}

/** A point on a shower's wall, in its own frame, and the way into the shower from there. */
export interface WallPoint {
  x: number
  y: number
  nx: number
  ny: number
}

/** How high a shower's body jets are, up its wall (cm). */
export const JET_HEIGHTS = [60, 90, 120]

/** How far a shower's two columns of body jets are from their middle (cm), either side of it. */
const JET_SPREAD = 24

/**
 * A shower's body jets and hand shower, in a w × d shower's own frame: where they've been put on its walls (`placed`,
 * see fittingPlace), or else on the wall its mixer's on (`mixer`), the jets in a column beside it (two columns either
 * side, six of them), the hand shower past them. Kept clear of the corners, and on the face of a column standing on
 * the wall there (`columns`).
 */
export function fittingSpots(
  sym: Pick<PlanSymbol, 'jets' | 'handShower'>,
  mixer: WallPoint | undefined,
  w: number,
  d: number,
  placed: { jets?: HeadPlace; hand?: HeadPlace } = {},
  columns: ColumnBox[] = [],
): { jets: WallPoint[]; hand?: WallPoint } {
  // How far along its wall a point is, from the wall's middle; and how far it can be, clear of the wall's corners.
  const along = (p: WallPoint) => (p.ny !== 0 ? p.x : p.y)
  const reach = (p: WallPoint) => Math.max(0, (p.ny !== 0 ? w : d) / 2 - 8)
  // On the same wall as p, v along it: on the wall, or on the face of a column there.
  const on = (p: WallPoint, v: number): WallPoint => {
    const u = Math.max(-reach(p), Math.min(reach(p), v))
    return onColumns(p.ny !== 0 ? { ...p, x: u, y: p.ny > 0 ? -d / 2 : d / 2 } : { ...p, y: u, x: p.nx > 0 ? -w / 2 : w / 2 }, columns)
  }
  const n = sym.jets === 6 ? 2 : sym.jets === 3 ? 1 : 0
  let jets: WallPoint[] = []
  if (n && placed.jets) {
    // Where they've been put: the column there, or the two either side of it, both on the wall.
    const c = headPoint(placed.jets, w, d)
    const s = n === 2 ? Math.min(JET_SPREAD, reach(c)) : 0
    const mid = Math.max(-reach(c) + s, Math.min(reach(c) - s, along(c)))
    jets = (n === 2 ? [mid - s, mid + s] : [mid]).map((v) => on(c, v))
  } else if (n && mixer) jets = (n === 2 ? [-JET_SPREAD, JET_SPREAD] : [-JET_SPREAD]).map((o) => on(mixer, along(mixer) + o))
  let hand: WallPoint | undefined
  if (sym.handShower && placed.hand) {
    const c = headPoint(placed.hand, w, d)
    hand = on(c, along(c))
  } else if (sym.handShower && mixer) hand = on(mixer, along(mixer) + (n === 2 ? 38 : 26))
  return { jets, hand }
}

/** A spot on one of a shower's walls, as seen on the plan (as its head's): `at` along it, 0 … 1. */
export interface WallPlace {
  side: ShowerSide
  at: number
}

/**
 * Where a shower's mixer, body jets or hand shower have been put (`placed`, as seen on the plan), in its own frame: if
 * that's on one of its walls (`glass`: its glass sides as seen on the plan). Else nowhere, and they go where they would
 * be (the mixer under the head, the rest beside the mixer).
 */
export function fittingPlace(sym: PlanSymbol, placed: WallPlace | undefined, glass: ShowerSide[]): HeadPlace | undefined {
  if (!placed || glass.includes(placed.side)) return undefined
  return headInModel(sym, { side: placed.side, at: Math.min(1, Math.max(0, placed.at)) })
}

/**
 * Where a shower's mixer is, in its own frame (`glass`: its glass sides as seen on the plan): where it's been put on one
 * of its walls; else under its head, or with its head from the ceiling, on its first wall in the middle (a corner
 * shower's on its back, near the corner). None with glass all round.
 */
export function mixerOf(sym: PlanSymbol, glass: ShowerSide[]): HeadPlace | undefined {
  const placed = fittingPlace(sym, sym.mixerAt, glass)
  if (placed) return placed
  const head = headInModel(sym, headOf(sym, glass))
  if (head.side !== 'ceiling') return head
  if (CORNER_SHOWERS.has(sym.type)) return { side: 'back', at: 0.32 }
  return mixerPlace(
    head,
    glass.map((s) => seen(sym, s)),
  )
}

/** A shower's mixer, body jets and hand shower, in its own frame (see mixerOf and fittingSpots); `columns` on its walls. */
export function showerFittings(sym: PlanSymbol, glass: ShowerSide[], columns: ColumnBox[] = []): { mixer?: WallPoint; jets: WallPoint[]; hand?: WallPoint } {
  const at = mixerOf(sym, glass)
  const mixer = at && headPoint(at, sym.width, sym.depth, columns)
  const placed = { jets: fittingPlace(sym, sym.jetsAt, glass), hand: fittingPlace(sym, sym.handAt, glass) }
  return { mixer, ...fittingSpots(sym, mixer, sym.width, sym.depth, placed, columns) }
}

export interface HeadPlace {
  side: ShowerSide | 'ceiling'
  /** How far along the side (0 … 1): left to right along the back or front, back to front along a side. */
  at: number
  /** From the ceiling: where over the shower (0 … 1), left to right and back to front. Over the middle if left out. */
  x?: number
  y?: number
}

/**
 * How far in from a shower's sides a head from the ceiling keeps its middle (cm), across and back to front: its face,
 * a size bigger than on a wall, clear of them.
 */
function ceilingClear(sym: Pick<PlanSymbol, 'headShape'>): [number, number] {
  if (sym.headShape === 'rectangle') return [25, 16]
  if (sym.headShape === 'classic') return [8, 8]
  return [17, 17]
}

/** A head from the ceiling where it's been put (over the middle if it hasn't), kept clear of the shower's sides. */
function ceilingPlace(sym: PlanSymbol, x = 0.5, y = 0.5): HeadPlace {
  const [cx, cy] = ceilingClear(sym)
  const keep = (v: number, clear: number, len: number) => {
    const m = Math.min(0.5, clear / Math.max(len, 1))
    return Math.min(1 - m, Math.max(m, v))
  }
  return { side: 'ceiling', at: 0.5, x: keep(x, cx, sym.width), y: keep(y, cy, sym.depth) }
}

/**
 * Where the head is, as seen on the plan (before the shower's own flips). `glass`: the sides with glass; the head goes
 * on a wall, the one picked or else the first there is, in its middle. With glass all round, it hangs from the middle.
 */
export function headPlace(sym: PlanSymbol, glass: ShowerSide[]): HeadPlace {
  const h = sym.showerHead
  if (h?.side === 'ceiling') return ceilingPlace(sym, h.x, h.y)
  if (h && !glass.includes(h.side)) return { side: h.side, at: Math.min(1, Math.max(0, h.at ?? 0.5)) }
  const wall = ORDER.find((s) => !glass.includes(s))
  return wall ? { side: wall, at: 0.5 } : ceilingPlace(sym)
}

/**
 * A shower's head as seen on the plan: a corner shower's sits near the corner unless it's been placed, and one from its
 * ceiling stays inside its curve, or its door across the cut corner.
 */
export function headOf(sym: PlanSymbol, glass: ShowerSide[]): HeadPlace {
  if (!CORNER_SHOWERS.has(sym.type)) return headPlace(sym, glass)
  if (!sym.showerHead) return headInModel(sym, { side: 'back', at: 0.32 })
  const place = headPlace(sym, glass)
  if (place.side !== 'ceiling') return place
  const own = headInModel(sym, place)
  return headInModel(sym, sym.type === NEO ? insideCut(sym, own) : inQuarter(sym, own))
}

/** A head from the ceiling of a cut-corner shower (in its own frame) kept inside its door, its face clear of the glass. */
function insideCut(sym: PlanSymbol, place: HeadPlace): HeadPlace {
  const [cx, cy] = ceilingClear(sym)
  const { a, out } = cutLine(sym)
  // How far its face reaches toward the glass: as far every way if it's round, to its corner if it isn't.
  const reach = sym.headShape === 'square' || sym.headShape === 'rectangle' ? cx * out.x + cy * out.y : cx
  const x = ((place.x ?? 0.5) - 0.5) * sym.width
  const y = ((place.y ?? 0.5) - 0.5) * sym.depth
  const over = (x - a.x) * out.x + (y - a.y) * out.y + reach
  return over <= 0 ? place : { ...place, x: (x - over * out.x) / sym.width + 0.5, y: (y - over * out.y) / sym.depth + 0.5 }
}

/**
 * A head from the ceiling of a curved corner shower (in its own frame: the corner its walls meet in at the back on the
 * left) kept inside the quarter round, clear of the glass.
 */
function inQuarter(sym: PlanSymbol, place: HeadPlace): HeadPlace {
  const [cx, cy] = ceilingClear(sym)
  const x = place.x ?? 0.5
  const y = place.y ?? 0.5
  // How far out from the corner, 1 at the glass.
  const out = Math.hypot(x, y)
  const most = Math.max(0, 1 - Math.max(cx / Math.max(sym.width, 1), cy / Math.max(sym.depth, 1)))
  return out <= most ? place : { ...place, x: (x * most) / out, y: (y * most) / out }
}

/** How low a head from the ceiling may hang: its face this high off the floor at least (cm). */
export const RAIN_LOWEST = 170

/** How thick a head's face is (cm), under its arm. */
export const HEAD_FACE = 1.6

/**
 * How far a shower's head from the ceiling hangs down from it (cm), on its arm to the top of its face, the ceiling over
 * it `ceilingH` high: as it's been set, or as usual, its face just under the top of the glass. Between flush with the
 * ceiling and its face RAIN_LOWEST off the floor.
 */
export function rainDrop(sym: Pick<PlanSymbol, 'headDrop' | 'height'>, ceilingH: number): number {
  const most = Math.max(0, ceilingH - RAIN_LOWEST - HEAD_FACE)
  const drop = sym.headDrop ?? ceilingH - (sym.height - 12 + HEAD_FACE)
  return Math.round(Math.min(most, Math.max(0, drop)) * 10) / 10
}

/** The same in the shower's own frame, which its flips then mirror (see the 3D model and the plan symbol). */
export function headInModel(sym: PlanSymbol, place: HeadPlace): HeadPlace {
  let { side, at } = place
  if (side === 'ceiling') {
    const x = place.x ?? 0.5
    const y = place.y ?? 0.5
    return { ...place, x: sym.flipX ? 1 - x : x, y: sym.flipY ? 1 - y : y }
  }
  if (sym.flipX) {
    if (side === 'left' || side === 'right') side = side === 'left' ? 'right' : 'left'
    else at = 1 - at
  }
  if (sym.flipY) {
    if (side === 'front' || side === 'back') side = side === 'front' ? 'back' : 'front'
    else at = 1 - at
  }
  return { side, at }
}

/**
 * The head's spot on its wall, in a w × d shower's frame (x right, y toward the front, from its middle), kept clear
 * of the corners, and the way into the shower from there. For a head from the ceiling, its spot over the shower.
 */
export function headPoint(place: HeadPlace, w: number, d: number, columns: ColumnBox[] = []): { x: number; y: number; nx: number; ny: number } {
  const clear = (len: number) => Math.min(0.5, 12 / Math.max(len, 1))
  const along = (len: number) => -len / 2 + len * Math.min(1 - clear(len), Math.max(clear(len), place.at))
  const p =
    place.side === 'back'
      ? { x: along(w), y: -d / 2, nx: 0, ny: 1 }
      : place.side === 'front'
        ? { x: along(w), y: d / 2, nx: 0, ny: -1 }
        : place.side === 'left'
          ? { x: -w / 2, y: along(d), nx: 1, ny: 0 }
          : place.side === 'right'
            ? { x: w / 2, y: along(d), nx: -1, ny: 0 }
            : null
  if (!p) return { x: ((place.x ?? 0.5) - 0.5) * w, y: ((place.y ?? 0.5) - 0.5) * d, nx: 0, ny: 0 }
  return onColumns(p, columns)
}

/** A point on a shower's wall, where a column stands on that wall: on the column's face (out from the wall as far as it is). */
function onColumns(point: WallPoint, columns: ColumnBox[]): WallPoint {
  const p = { ...point }
  for (const c of columns) {
    if (c.top !== undefined) continue
    if (p.x < c.x0 || p.x > c.x1 || p.y < c.y0 || p.y > c.y1) continue
    if (p.ny > 0) p.y = Math.max(p.y, c.y1)
    else if (p.ny < 0) p.y = Math.min(p.y, c.y0)
    else if (p.nx > 0) p.x = Math.max(p.x, c.x1)
    else p.x = Math.min(p.x, c.x0)
  }
  return p
}

/** How a straight shower's way in closes: a hinged or a sliding door, or not at all (a walk-in, open beside its panel). */
export type ShowerDoors = 'hinged' | 'sliding' | 'walk-in'

export const doorsOf = (sym: Pick<PlanSymbol, 'walkIn' | 'doors'>): ShowerDoors => (sym.walkIn ? 'walk-in' : (sym.doors ?? 'hinged'))

/** The least room a shower's way in is left (cm), when the fixed part beside it is made longer. */
const WAY_IN = 40

/**
 * How long the fixed part of a shower's side with its way in is (that side `len` long): as it's been made (leaving
 * room to get in), or as usual: a walk-in's panel, the two fifths a hinged door hangs on, a little over half a sliding
 * door slides past.
 */
export function fixedPart(sym: Pick<PlanSymbol, 'fixedLength'>, len: number, doors: ShowerDoors): number {
  if (sym.fixedLength === undefined) return doors === 'walk-in' ? walkInPanel(len) : len * (doors === 'sliding' ? 0.55 : 0.4)
  return Math.min(Math.max(len - WAY_IN, len / 2), Math.max(15, sym.fixedLength))
}

/** The parts of a shower's side with its way in, along it from its start (cm). */
export interface WayIn {
  /** The fixed part (on the half wall, if there's one). */
  fixed: number
  /** The door, or the open way in. */
  door: number
  /** Fixed again past it, to the end of the side (on the half wall too); none if the door takes the rest. */
  rest: number
}

/** How a shower's side with its way in (`len` long) is shared: the fixed part, the door as wide as it's made, the rest. */
export function wayIn(sym: Pick<PlanSymbol, 'fixedLength' | 'doorWidth'>, len: number, doors: ShowerDoors): WayIn {
  const fixed = fixedPart(sym, len, doors)
  const room = len - fixed
  const door = sym.doorWidth === undefined ? room : Math.min(room, Math.max(Math.min(WAY_IN, room), sym.doorWidth))
  // Too little left past it for a pane: the door takes it.
  return room - door < 8 ? { fixed, door: room, rest: 0 } : { fixed, door, rest: room - door }
}

/**
 * Whether a straight shower's side starts (its u0) on the left, seen from outside the shower facing it: on the front
 * and the left in its own frame, the other way round once it's mirrored (by one flip, not both).
 */
export const startsLeft = (sym: Pick<PlanSymbol, 'flipX' | 'flipY'>, side: ShowerSide) => (side === 'front' || side === 'left') !== (!!sym.flipX !== !!sym.flipY)

/** How far a sliding door's pane overlaps the fixed glass either side of it (its side `len` long, `fixed` before it). */
export const slideOverlap = (len: number, fixed: number) => Math.min(len * 0.1, fixed / 2)

/** A walk-in shower's glass panel along its way in (`len` long): what's left beside it, 50 to 70 cm, is the way in. */
export function walkInPanel(len: number) {
  const open = Math.min(70, Math.max(50, len * 0.4))
  return len - open >= 25 ? len - open : len * 0.5
}

/**
 * A stretch of a straight shower's glass, in its own frame: along `side`, from u0 to u1 (from -len/2: left to right
 * along the back or front, back to front along the left or right).
 */
export interface GlassRun {
  side: ShowerSide
  u0: number
  u1: number
  /** On a half wall or a toilet's tank box: how high its bottom is (cm), sitting on it. On the floor if left out. */
  base?: number
  /** How far in from its side it stands (cm; less than 0: out of the shower): on a half wall, along its middle. 1 if left out. */
  inset?: number
  /** On the shower's own half wall (see its halfWall). */
  own?: boolean
}

/** How thick a shower's own half wall is (cm), its glass along its middle. */
export const HALF_WALL_THICKNESS = 10

/** Columns, free-standing or in a wall, that a shower's glass stops at. */
const COLUMNS = new Set(['column', 'wall-post'])

/**
 * What a shower's glass stops at or sits on: columns (free-standing or in a wall), walls standing on their own (full
 * height or half walls), and the boxes wall-hung toilets' tanks are concealed in.
 */
export const inShowersWay = (s: PlanSymbol) =>
  COLUMNS.has(s.type) || s.type === 'partition' || (s.type === 'toilet' && s.mount === 'wall' && s.tankBox !== 'none')

/**
 * Something in a shower's glass's way (see inShowersWay), as a box in the shower's own frame (x across, y from its
 * back to its front), a touch bigger.
 */
export interface ColumnBox {
  x0: number
  x1: number
  y0: number
  y1: number
  /** Lower than the glass (a half wall, a toilet's box with a shelf): how high it comes up (cm). Up to the ceiling if left out. */
  top?: number
}

/**
 * What's in a shower's glass's way on a floor (columns, walls on their own, toilets' tank boxes), as boxes in the
 * shower's own frame, before its flips.
 */
export function columnBoxes(sym: PlanSymbol, others: PlanSymbol[]): ColumnBox[] {
  // A plan point in the shower's frame: x across it, y from its back to its front, before its flips.
  const r = (-sym.rotation * Math.PI) / 180
  const local = (x: number, y: number) => {
    const dx = x - sym.x
    const dy = y - sym.y
    const lx = dx * Math.cos(r) - dy * Math.sin(r)
    const ly = dx * Math.sin(r) + dy * Math.cos(r)
    return { x: sym.flipX ? -lx : lx, y: sym.flipY ? -ly : ly }
  }
  const TOUCH = 1.5
  // A stretch of another piece, y0 to y1 from its back to its front (x across it, all of it), as a box in the shower's
  // frame: turned and mirrored as that piece is.
  const boxOf = (c: PlanSymbol, y0: number, y1: number, top?: number): ColumnBox => {
    const a = (c.rotation * Math.PI) / 180
    const pts = [
      [-c.width / 2, y0],
      [c.width / 2, y0],
      [c.width / 2, y1],
      [-c.width / 2, y1],
    ].map(([x, y]) => {
      const px = c.flipX ? -x : x
      const py = c.flipY ? -y : y
      return local(c.x + px * Math.cos(a) - py * Math.sin(a), c.y + px * Math.sin(a) + py * Math.cos(a))
    })
    const xs = pts.map((p) => p.x)
    const ys = pts.map((p) => p.y)
    const b: ColumnBox = { x0: Math.min(...xs) - TOUCH, x1: Math.max(...xs) + TOUCH, y0: Math.min(...ys) - TOUCH, y1: Math.max(...ys) + TOUCH }
    if (top !== undefined) b.top = top
    return b
  }
  return others
    .filter((c) => c.id !== sym.id && inShowersWay(c))
    .map((c) => {
      // A toilet's box along its back: as high as its shelf, or up to the ceiling.
      if (c.type === 'toilet') return boxOf(c, -c.depth / 2, -c.depth / 2 + tankBoxDepth(c), c.tankBox === 'full' ? undefined : ledgeHeight(c) + LEDGE_SHELF)
      // A half wall with nothing over it, as high as it comes; a wall up to the ceiling, or one with glass over it.
      const low = c.type === 'partition' && c.partial && !c.glassTop
      return boxOf(c, -c.depth / 2, c.depth / 2, low ? partitionCrown(c, Infinity) : undefined)
    })
}

/**
 * Where a straight shower's glass goes, in its own frame (`sides`: its glass sides, in that frame): along each side,
 * but not through a column or a wall standing on its line (or against it: there it's the wall), and sitting on a half
 * wall or a toilet's tank box there (along the middle of a half wall it runs along), each stretch at least a hand's
 * width.
 */

export function glassRuns(sym: PlanSymbol, sides: ShowerSide[], others: PlanSymbol[]): GlassRun[] {
  const w = sym.width
  const d = sym.depth
  const boxes = columnBoxes(sym, others)
  // What comes up nearly as high as the glass does is as good as a wall: no glass on it.
  const wallHigh = (b: ColumnBox) => b.top === undefined || b.top > sym.height - 20
  const out: GlassRun[] = []
  for (const side of sides) {
    const across = side === 'front' || side === 'back'
    const len = across ? w : d
    const at = side === 'front' ? d / 2 : side === 'back' ? -d / 2 : side === 'right' ? w / 2 : -w / 2
    // Which way is into the shower, across this side.
    const inward = side === 'front' || side === 'right' ? -1 : 1
    // What stands on its line, where along it.
    const on = boxes
      .filter((b) => (across ? b.y0 <= at && at <= b.y1 : b.x0 <= at && at <= b.x1))
      .map((b) => ({ b, lo: across ? b.x0 : b.y0, hi: across ? b.x1 : b.y1 }))
    // Between the ends of those: no glass where one's as high as it, on the highest lower one there, else on the floor.
    const cuts = [...new Set([-len / 2, len / 2, ...on.flatMap((o) => [o.lo, o.hi])])].filter((u) => u >= -len / 2 && u <= len / 2).sort((p, q) => p - q)
    for (let i = 0; i + 1 < cuts.length; i++) {
      const u0 = cuts[i]
      const u1 = cuts[i + 1]
      const here = on.filter((o) => o.lo <= (u0 + u1) / 2 && (u0 + u1) / 2 <= o.hi).map((o) => o.b)
      if (here.some(wallHigh)) continue
      const piece: GlassRun = { side, u0, u1 }
      const under = here.reduce<ColumnBox | undefined>((a, b) => (!a || b.top! > a.top! ? b : a), undefined)
      if (under) {
        piece.base = under.top
        // Along a half wall's middle, where it runs along the side (over the end of one across it, on the side's line).
        const [c0, c1] = across ? [under.y0, under.y1] : [under.x0, under.x1]
        if (c1 - c0 < 45) piece.inset = Math.round(((c0 + c1) / 2 - at) * inward * 10) / 10
      }
      const last = out[out.length - 1]
      if (last && last.side === side && last.u1 === u0 && last.base === piece.base && last.inset === piece.inset) last.u1 = u1
      else out.push(piece)
    }
  }
  const runs = out.filter((g) => g.u1 - g.u0 >= 8)
  // On a half wall of its own, if it has one: all of its fixed glass on the floor, but for its door's stretch (where
  // only its fixed part is: see ownWalls).
  if (sym.halfWall) {
    const door = doorRun(runs)
    for (const g of runs) {
      if (g !== door && g.base === undefined) Object.assign(g, { base: sym.halfWall + LEDGE_SHELF, inset: HALF_WALL_THICKNESS / 2, own: true })
    }
  }
  return runs
}

/**
 * The corners of a straight shower, by side and end (0: its start, 1: its end along it): the other side there, and
 * which of its ends.
 */
const CORNERS: Record<ShowerSide, [[ShowerSide, 0 | 1], [ShowerSide, 0 | 1]]> = {
  front: [
    ['left', 1],
    ['right', 1],
  ],
  back: [
    ['left', 0],
    ['right', 0],
  ],
  left: [
    ['back', 0],
    ['front', 0],
  ],
  right: [
    ['back', 1],
    ['front', 1],
  ],
}

/** The stretch on the side round the corner from one end of another (`end` 0: its start), if both reach that corner. */
function roundCorner<T extends Stretch>(s: Stretch, end: 0 | 1, all: T[], w: number, d: number): T | undefined {
  const half = (side: ShowerSide) => (side === 'front' || side === 'back' ? w : d) / 2
  const at = (g: Stretch, e: 0 | 1) => Math.abs((e ? g.u1 : g.u0) - (e ? half(g.side) : -half(g.side))) < 0.5
  if (!at(s, end)) return undefined
  const [side, e] = CORNERS[s.side][end]
  return all.find((g) => g.side === side && at(g, e))
}

/**
 * Where a straight shower's glass meets glass round a corner, how far in from that corner each end of a run stops: at
 * the other's line, where the two meet (with one post there). Undefined at an end that doesn't.
 */
export function cornerTrim(run: GlassRun, runs: GlassRun[], w: number, d: number): [number | undefined, number | undefined] {
  const by = (e: 0 | 1) => {
    const g = roundCorner(run, e, runs, w, d)
    return g && (g.inset ?? 1)
  }
  return [by(0), by(1)]
}

/** A stretch along one of a shower's sides, u0 to u1 (as a GlassRun's). */
export interface Stretch {
  side: ShowerSide
  u0: number
  u1: number
}

/**
 * A shower's own half walls, if its fixed glass stands on one (see its halfWall): under its fixed glass, a walk-in's
 * panel and a door's fixed pane. Where they are along its sides.
 */
export function ownWalls(sym: PlanSymbol, runs: GlassRun[]): Stretch[] {
  if (!sym.halfWall) return []
  const out: Stretch[] = runs.filter((g) => g.own).map(({ side, u0, u1 }) => ({ side, u0, u1 }))
  const door = doorRun(runs)
  // Under the fixed parts either side of the way in (a sliding door slides past outside them: see the 3D model).
  if (door) {
    const parts = wayIn(sym, door.u1 - door.u0, doorsOf(sym))
    // From the side's start, or its end.
    const from = (p0: number, p1: number) => (sym.fixedAtEnd ? { u0: door.u1 - p1, u1: door.u1 - p0 } : { u0: door.u0 + p0, u1: door.u0 + p1 })
    out.push({ side: door.side, ...from(0, parts.fixed) })
    if (parts.rest) out.push({ side: door.side, ...from(door.u1 - door.u0 - parts.rest, door.u1 - door.u0) })
  }
  // Where two meet round a corner, the one on the left or right stops at the other (the front's or back's) inside face.
  return out.map((s) => {
    if (s.side !== 'left' && s.side !== 'right') return s
    const t = HALF_WALL_THICKNESS
    const u0 = roundCorner(s, 0, out, sym.width, sym.depth) ? s.u0 + t : s.u0
    const u1 = roundCorner(s, 1, out, sym.width, sym.depth) ? s.u1 - t : s.u1
    return { ...s, u0, u1 }
  })
}

/**
 * A stretch along a w × d shower's side as a box in its own frame (x across, y from its back to its front): `t` thick,
 * in from that side.
 */
export function stretchBox(s: Stretch, w: number, d: number, t = HALF_WALL_THICKNESS): ColumnBox {
  if (s.side === 'front') return { x0: s.u0, x1: s.u1, y0: d / 2 - t, y1: d / 2 }
  if (s.side === 'back') return { x0: s.u0, x1: s.u1, y0: -d / 2, y1: -d / 2 + t }
  if (s.side === 'right') return { x0: w / 2 - t, x1: w / 2, y0: s.u0, y1: s.u1 }
  return { x0: -w / 2, x1: -w / 2 + t, y0: s.u0, y1: s.u1 }
}

/**
 * Where a straight shower's door is: the first side with room for one (front, right, left, back), its longest stretch
 * down to the floor (not glass sitting on a half wall).
 */
export function doorRun(runs: GlassRun[]): GlassRun | undefined {
  const long = (g: GlassRun) => g.u1 - g.u0
  for (const min of [50, 0]) {
    for (const side of ['front', 'right', 'left', 'back'] as const) {
      const on = runs.filter((g) => g.side === side && g.base === undefined && long(g) >= min)
      if (on.length) return on.reduce((a, b) => (long(b) > long(a) ? b : a))
    }
  }
  return undefined
}

/** A straight shower's glass, in its own frame: on its glass sides as seen on the plan (`seenSides`), round columns. */
export function showerRuns(sym: PlanSymbol, seenSides: ShowerSide[], others: PlanSymbol[]): GlassRun[] {
  return glassRuns(
    sym,
    seenSides.map((s) => seen(sym, s)),
    others,
  )
}
