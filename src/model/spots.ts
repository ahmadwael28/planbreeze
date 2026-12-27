/**
 * Spotlights: the kinds and sizes they come in, and what one's made of. All of it's worked out here, once: the plan, the
 * 3D view, the holes in the ceiling (see `buildCeilings`), the size limits and the pictures they're picked by are all
 * built from `spotBuilt`.
 *
 * A spot goes by the hole it needs in the ceiling, as they're sold (7 cm, 9 cm…); its frame covers a little more round it.
 * What's saved is how big it is on the ceiling (`width`, `depth`), its kind (`style`) and what about it isn't as usual
 * (`spot`): the hole comes from those.
 *
 * (Nothing's imported here but types: the library's own list is made from this one as it loads.)
 */
import type { PlanSymbol, Point, SpotOptions } from './types'

export type SpotKind = 'fixed' | 'deep' | 'tilting' | 'washer' | 'pinhole' | 'panel' | 'linear' | 'surface'
/** Round; square; or a square frame with round lamps in it. */
export type SpotShape = 'round' | 'square' | 'framed'
/** The frame on the ceiling round the hole; none: it's plastered in, and only the hole shows. */
export type SpotRim = 'standard' | 'slim' | 'none'

interface KindRule {
  id: SpotKind
  name: string
  hint: string
  /** The holes they're usually sold for (cm), the smallest and largest it can have, and the usual one. */
  holes: number[]
  range: [min: number, max: number]
  usual: number
  /** What each of these can be: the first is the usual. (A linear one's `lamps` are its cells.) */
  lamps: number[]
  shapes: SpotShape[]
  rims: SpotRim[]
  /** How wide its light spreads (degrees). */
  beams: number[]
  /** It's black inside unless chosen; the others are like their frame. */
  black?: boolean
}

const SHAPES: SpotShape[] = ['round', 'square', 'framed']
const RIMS: SpotRim[] = ['standard', 'slim', 'none']
const HOLES = [5, 7, 8, 9, 12, 15]
const BEAMS = [60, 24, 38, 90]

/** The kinds, the usual one first. */
export const SPOT_KINDS: KindRule[] = [
  {
    id: 'fixed',
    name: 'Regular',
    hint: 'The plain downlight: its lamp just inside its frame, shining straight down.',
    holes: HOLES,
    range: [4, 28],
    usual: 7,
    lamps: [1, 2, 3, 4],
    shapes: SHAPES,
    rims: RIMS,
    beams: BEAMS,
  },
  {
    id: 'deep',
    name: 'Deep, no glare',
    hint: 'Its lamp is set well back in the ceiling: it lights the room, and you hardly see where from.',
    holes: HOLES,
    range: [4, 20],
    usual: 7,
    lamps: [1, 2, 3, 4],
    shapes: SHAPES,
    rims: RIMS,
    beams: [38, 24, 60],
    black: true,
  },
  {
    id: 'tilting',
    name: 'Adjustable',
    hint: 'Its lamp tilts, to light a picture, a niche or the front of a cabinet.',
    holes: HOLES,
    range: [5, 20],
    usual: 7,
    lamps: [1, 2, 3, 4],
    shapes: SHAPES,
    rims: RIMS,
    beams: [38, 24, 60],
  },
  {
    id: 'washer',
    name: 'Wall washer',
    hint: 'Spreads its light over the wall it faces. Put it 60 to 90 cm from the wall.',
    holes: HOLES,
    range: [5, 20],
    usual: 9,
    lamps: [1],
    shapes: ['round', 'square'],
    rims: RIMS,
    beams: [90],
  },
  {
    id: 'pinhole',
    name: 'Pinhole',
    hint: 'Its light comes out of a small opening: hardly anything to see on the ceiling.',
    holes: [5, 7, 9],
    range: [4, 12],
    usual: 7,
    lamps: [1, 2, 3],
    shapes: SHAPES,
    rims: RIMS,
    beams: [38, 24, 60],
    black: true,
  },
  {
    id: 'panel',
    name: 'Flat LED panel',
    hint: 'A flat, frosted face that glows all over: a wide, soft light.',
    holes: [7, 10, 15, 20],
    range: [6, 30],
    usual: 10,
    lamps: [1],
    shapes: ['round', 'square'],
    rims: RIMS,
    beams: [110],
  },
  {
    id: 'linear',
    name: 'Linear',
    hint: 'A row of tiny lamps in one narrow slot.',
    holes: [3, 4, 5],
    range: [2.5, 6],
    usual: 3,
    lamps: [5, 10, 15],
    shapes: ['square'],
    rims: RIMS,
    beams: [38, 24, 60],
    black: true,
  },
  {
    id: 'surface',
    name: 'Surface-mounted',
    hint: 'A can under the ceiling, with nothing set into it: for a ceiling with no gypsum.',
    holes: [6, 8, 10, 12],
    range: [5, 25],
    usual: 8,
    lamps: [1, 2],
    shapes: SHAPES,
    rims: ['none'],
    beams: BEAMS,
  },
]

/** What's inside a spot, round its lamp, where it's not like its frame. */
export const SPOT_INSIDES: { name: string; hex: string; metal?: boolean }[] = [
  { name: 'White', hex: '#fafafa' },
  { name: 'Black', hex: '#1c1c1f' },
  { name: 'Silver', hex: '#c4c7cc', metal: true },
  { name: 'Gold', hex: '#c9a45c', metal: true },
  { name: 'Bronze', hex: '#7a5a3a', metal: true },
]
const BLACK = SPOT_INSIDES[1].hex

/** Between two lamps' holes in one spot (cm). */
const GAP = 1.5
/** A linear spot's cells: how far apart, against how wide its slot is. */
const CELL = 0.92
/** How far an adjustable one tilts at most, and how far it's tilted at first; a wall washer's light always leans (degrees). */
export const TILT_MOST = 35
const TILT_USUAL = 20
const WASHES = 32
/** How far down a surface-mounted one comes (cm), and the least and most. Any other's housing is the library's height. */
const CAN = 10
export const CAN_RANGE: [number, number] = [4, 40]
export const HOUSING = 8

export const spotKind = (id: string | undefined): KindRule => SPOT_KINDS.find((k) => k.id === id) ?? SPOT_KINDS[0]

const oneOf = <T>(v: T | undefined, of: T[]): T => (v !== undefined && of.includes(v) ? v : of[0])
const clamp = (v: number, [lo, hi]: [number, number]) => Math.min(hi, Math.max(lo, v))
const cents = (v: number) => Math.round(v * 100) / 100

/** What a spot is, each choice kept to what its kind comes in. */
export interface SpotMake {
  kind: SpotKind
  lamps: number
  shape: SpotShape
  rim: SpotRim
  /** The hole it needs (cm): across a round one, a side of a square one, a linear one's slot; a surface-mounted one's can. */
  hole: number
  beam: number
  /** How far its light leans to its front (degrees). */
  tilt: number
}

/** How far the frame goes past the hole (cm). */
function rimOf(kind: SpotKind, rim: SpotRim) {
  if (kind === 'surface' || rim === 'none') return 0
  return rim === 'slim' ? 0.35 : kind === 'linear' ? 0.7 : 1
}

/** Its lamps' rows: how many across and how many deep. */
const rowsOf = (kind: SpotKind, lamps: number): [number, number] => (kind !== 'linear' && lamps === 4 ? [2, 2] : [lamps, 1])

/** How long the holes for `n` lamps in a row come to (a linear one's cells are along it; it's one slot deep). */
const spanOf = (kind: SpotKind, hole: number, n: number) => (kind === 'linear' && n > 1 ? n * hole * CELL : n * hole + (n - 1) * GAP)

/** How big one is on the ceiling, its frame and all. */
export function spotSize({ kind, lamps, rim, hole }: Pick<SpotMake, 'kind' | 'lamps' | 'rim' | 'hole'>): { width: number; depth: number } {
  const [across, deep] = rowsOf(kind, lamps)
  const edge = 2 * rimOf(kind, rim)
  return { width: cents(spanOf(kind, hole, across) + edge), depth: cents(spanOf(kind, hole, deep) + edge) }
}

type Spot = Pick<PlanSymbol, 'style' | 'spot' | 'depth'>

export function spotOf(sym: Spot): SpotMake {
  const k = spotKind(sym.style)
  const o = sym.spot ?? {}
  const lamps = oneOf(o.lamps, k.lamps)
  const rim = oneOf(o.rim, k.rims)
  const [, deep] = rowsOf(k.id, lamps)
  const across = sym.depth - 2 * rimOf(k.id, rim)
  return {
    kind: k.id,
    lamps,
    shape: oneOf(o.shape, k.shapes),
    rim,
    hole: cents(clamp((across - (deep - 1) * GAP) / deep, k.range)),
    beam: oneOf(o.beam, k.beams),
    tilt: k.id === 'washer' ? WASHES : k.id === 'tilting' ? clamp(o.tilt ?? TILT_USUAL, [0, TILT_MOST]) : 0,
  }
}

/** Something about a spot changed: another kind, more lamps, another hole… */
export interface SpotChange extends Partial<Omit<SpotMake, 'tilt'>> {
  tilt?: number
  /** What color it is inside (null: as usual). */
  inside?: string | null
}

/**
 * A spot with something about it changed (what's saved of it): its hole stays the same unless that's what changed, or its
 * new kind doesn't come in it; what the new kind doesn't have goes back to usual.
 */
export function remade(sym: Spot & Pick<PlanSymbol, 'height'>, change: SpotChange): Pick<PlanSymbol, 'style' | 'spot' | 'width' | 'depth' | 'height'> {
  const was = spotOf(sym)
  const k = spotKind(change.kind ?? was.kind)
  const old = sym.spot ?? {}
  const lamps = oneOf(change.lamps ?? was.lamps, k.lamps)
  const shape = oneOf(change.shape ?? was.shape, k.shapes)
  // (A surface-mounted one has no frame round a hole: made another kind again, it's framed as usual.)
  const rim = oneOf(change.rim ?? old.rim, k.rims)
  const beam = oneOf(change.beam ?? old.beam, k.beams)
  const tilt = k.id === 'tilting' ? clamp(change.tilt ?? old.tilt ?? TILT_USUAL, [0, TILT_MOST]) : TILT_USUAL
  const inside = change.inside === null ? undefined : (change.inside ?? old.inside)
  const fits = was.hole >= k.range[0] && was.hole <= k.range[1]
  const hole = clamp(change.hole ?? (fits ? was.hole : k.usual), k.range)
  const spot: SpotOptions = {
    ...(lamps !== k.lamps[0] && { lamps }),
    ...(shape !== k.shapes[0] && shape !== 'round' && { shape }),
    ...(rim !== k.rims[0] && rim !== 'standard' && { rim }),
    ...(beam !== k.beams[0] && { beam }),
    ...(tilt !== TILT_USUAL && { tilt }),
    ...(inside && { inside }),
  }
  return {
    style: k.id === SPOT_KINDS[0].id ? undefined : k.id,
    spot: Object.keys(spot).length ? spot : undefined,
    ...spotSize({ kind: k.id, lamps, rim, hole }),
    height: k.id !== 'surface' ? HOUSING : was.kind === 'surface' ? sym.height : CAN,
  }
}

/** The library's own: the usual one, with these set. */
export const spotLike = (change: SpotChange) => remade({ depth: spotSize({ kind: 'fixed', lamps: 1, rim: 'standard', hole: spotKind('fixed').usual }).depth, height: HOUSING }, change)

/** The least and most one of a spot's sizes can be (cm); `fixed`: it can't change. */
export function spotRule(sym: Partial<Spot>, dim: 'width' | 'depth' | 'height'): { min: number; max: number; fixed: boolean } {
  const m = spotOf({ depth: 0, ...sym })
  if (dim === 'height') return m.kind === 'surface' ? { min: CAN_RANGE[0], max: CAN_RANGE[1], fixed: false } : { min: HOUSING, max: HOUSING, fixed: true }
  const [lo, hi] = spotKind(m.kind).range.map((hole) => spotSize({ ...m, hole })[dim])
  return { min: lo, max: hi, fixed: false }
}

/** Stretched to a new size: its hole, to half a centimetre, is what changes (as whichever side changed more says). */
export function spotStretched(sym: Spot & Pick<PlanSymbol, 'width'>, width: number, depth: number): { width: number; depth: number } {
  const m = spotOf(sym)
  const now = spotSize(m)
  if (Math.abs(width - sym.width) < 0.01 && Math.abs(depth - sym.depth) < 0.01) return now
  const by = Math.abs(width / now.width - 1) >= Math.abs(depth / now.depth - 1) ? 'width' : 'depth'
  return spotSize({ ...m, hole: clamp(Math.round(holeFor(m, by, by === 'width' ? width : depth) * 2) / 2, spotKind(m.kind).range) })
}

/** The hole one has that's this big a way. (Each side grows evenly with it.) */
function holeFor(m: SpotMake, by: 'width' | 'depth', size: number) {
  const [a, b] = [1, 11].map((hole) => spotSize({ ...m, hole })[by])
  return 1 + ((size - a) * 10) / (b - a)
}

/** A saved one whose width and depth don't go together, or that's a size it doesn't come in: as its width says. Null if it's fine. */
export function spotFixed(sym: Spot & Pick<PlanSymbol, 'width'>): { width: number; depth: number } | null {
  const m = spotOf(sym)
  const now = spotSize(m)
  if (Math.abs(now.width - sym.width) < 0.02 && Math.abs(now.depth - sym.depth) < 0.02) return null
  return spotSize({ ...m, hole: clamp(holeFor(m, 'width', sym.width), spotKind(m.kind).range) })
}

/** The color inside it, round its lamp: as chosen, black for those that hide their light, else its frame's. */
export const insideOf = (sym: Spot, frame: string) => sym.spot?.inside ?? (spotKind(sym.style).black ? BLACK : frame)

/** Whether it's set into the ceiling (it needs a gypsum one). */
export const isRecessed = (sym: Spot) => spotKind(sym.style).id !== 'surface'

/** What's the same on spots that are alike, whatever way they point: how many of each there are to buy goes by it. */
export function sameSpot(a: PlanSymbol, b: PlanSymbol) {
  const key = (s: PlanSymbol) => {
    const { beam, ...m } = spotOf(s)
    return JSON.stringify([m, beam, m.kind === 'surface' ? s.height : 0, s.frame?.toLowerCase(), s.spot?.inside?.toLowerCase()].map((v) => (v && typeof v === 'object' ? { ...v, tilt: 0 } : (v ?? ''))))
  }
  return key(a) === key(b)
}

/** Made like another one, but for where it is, which way it points, and its light. */
export function likeSpot(sym: PlanSymbol, as: PlanSymbol): Partial<PlanSymbol> {
  const spot = { ...as.spot, tilt: sym.spot?.tilt }
  if (spot.tilt === undefined || spotKind(as.style).id !== 'tilting') delete spot.tilt
  return { style: as.style, width: as.width, depth: as.depth, height: as.height, frame: as.frame, spot: Object.keys(spot).length ? spot : undefined }
}

// ---------------------------------------------------------------------------
// What it's made of

/** A rounded rectangle on the ceiling: its middle, half its size each way, and its corners' radius (a circle's all three). */
export interface Outline {
  x: number
  y: number
  a: number
  b: number
  r: number
}

export interface SpotLamp {
  /** Its opening, and its glowing face, `up` above the opening. */
  mouth: Outline
  face: Outline
  up: number
}

/**
 * A spot's parts, in its own frame (x along it, y to its front), all heights up from its underside: the ceiling, or a
 * surface-mounted one's lower end.
 */
export interface SpotBuilt extends Omit<SpotMake, 'lamps'> {
  /** All of it, seen from below. */
  whole: Outline
  /** What's cut out of the ceiling for it. */
  cuts: Outline[]
  /** Its frame on the ceiling, open at `holes`; a surface-mounted one's underside. */
  frame: { outer: Outline; holes: Outline[] } | null
  /** A face set back in its hole, the lamps' openings in it. */
  plate: { outer: Outline; up: number } | null
  /** A wall washer's lid over the back of its opening: up to here from its back (y). */
  lid: number | null
  lamps: SpotLamp[]
  /** Where its light comes from: one place, or some along a linear one. Each gives `share` of a usual spot's light. */
  lights: { x: number; share: number }[]
}

/** The same outline, `by` bigger all round. */
export const grown = (o: Outline, by: number): Outline => ({ ...o, a: o.a + by, b: o.b + by, r: Math.max(0, o.r + by) })

/** How much light a lamp gives for its size, against the usual 7 cm one's: small ones less, big ones more. */
const giving = (hole: number) => (hole < 7 ? hole / 7 : hole <= 9 ? 1 : Math.min(1.8, hole / 9))

export function spotBuilt(sym: Spot): SpotBuilt {
  const m = spotOf(sym)
  const { kind, hole, shape } = m
  const size = spotSize(m)
  const edge = rimOf(kind, m.rim)
  const [across, deep] = rowsOf(kind, m.lamps)
  const round = shape === 'round'
  // A square one's corners are all but sharp.
  const sharp = 0.3
  const whole: Outline = { x: 0, y: 0, a: size.width / 2, b: size.depth / 2, r: round ? hole / 2 + edge : sharp }
  const slot: Outline = { ...grown(whole, -edge), r: round ? hole / 2 : sharp }

  const pitch = kind === 'linear' ? hole * CELL : hole + GAP
  const half =
    kind === 'linear'
      ? hole * 0.4
      : kind === 'pinhole'
        ? Math.min(1.6, Math.max(0.9, hole * 0.17))
        : kind === 'surface'
          ? hole / 2 - Math.min(0.8, hole * 0.08)
          : shape === 'framed'
            ? hole * 0.45
            : hole / 2
  const [glows, up] = {
    fixed: [0.74, 1.2],
    deep: [0.5, Math.min(7, Math.max(3, hole * 0.65))],
    tilting: [0.66, 0.7],
    washer: [0.55, hole * 0.4],
    pinhole: [0.92, 2],
    panel: [0.97, 0.25],
    linear: [0.6, 1.4],
    surface: [0.62, Math.min(4, hole * 0.35)],
  }[kind]
  const lamps: SpotLamp[] = []
  for (let j = 0; j < deep; j++) {
    for (let i = 0; i < across; i++) {
      const [x, y] = [(i - (across - 1) / 2) * pitch, (j - (deep - 1) / 2) * pitch]
      const o = (h: number, back = 0): Outline => ({ x, y: y - back, a: h, b: h, r: shape === 'square' ? Math.min(sharp, h * 0.2) : h })
      lamps.push({ mouth: o(half), face: o(half * glows, kind === 'washer' ? half * 0.25 : 0), up })
    }
  }

  // A plate set back in the slot: a linear one's, and round lamps' in a square hole with no frame.
  const setBack = kind === 'linear' || (m.rim === 'none' && shape === 'framed' && kind !== 'surface')
  const plate = setBack ? { outer: slot, up: kind === 'linear' ? 0.4 : 0.8 } : null
  const mouths = lamps.map((l) => l.mouth)
  const cuts = kind === 'surface' ? [] : plate ? [slot] : mouths
  const each = kind === 'linear' ? 5 : m.lamps
  const groups = kind === 'linear' ? m.lamps / each : 1
  return {
    ...m,
    whole,
    cuts,
    frame: kind === 'surface' ? { outer: whole, holes: mouths } : edge ? { outer: whole, holes: cuts } : null,
    plate,
    lid: kind === 'washer' ? -half * 0.2 : null,
    lamps,
    lights: Array.from({ length: groups }, (_, i) => ({ x: (i - (groups - 1) / 2) * each * pitch, share: kind === 'linear' ? hole / 3 : m.lamps * giving(hole) })),
  }
}

/** Points round an outline, and which way's out at each: the same number for all, so one can be joined to another. */
export function around(o: Outline): { x: number; y: number; nx: number; ny: number }[] {
  const out: { x: number; y: number; nx: number; ny: number }[] = []
  const r = Math.min(o.r, o.a, o.b)
  const steps = 6
  for (const [sx, sy, from] of [
    [1, 1, 0],
    [-1, 1, 1],
    [-1, -1, 2],
    [1, -1, 3],
  ]) {
    for (let i = 0; i <= steps; i++) {
      const t = ((from + i / steps) * Math.PI) / 2
      const [nx, ny] = [Math.cos(t), Math.sin(t)]
      out.push({ x: o.x + sx * (o.a - r) + nx * r, y: o.y + sy * (o.b - r) + ny * r, nx, ny })
    }
  }
  return out
}

/** An outline as a plain polygon: no point twice. */
export function polygonOf(o: Outline): Point[] {
  const pts = around(o)
  return pts.filter((p, i) => {
    const q = pts[(i + 1) % pts.length]
    return Math.hypot(p.x - q.x, p.y - q.y) > 1e-4
  }).map(({ x, y }) => ({ x, y }))
}

/** The holes a spot needs in the ceiling, where it stands on the plan. */
export function spotHoles(sym: PlanSymbol): Point[][] {
  const t = (sym.rotation * Math.PI) / 180
  const [cos, sin] = [Math.cos(t), Math.sin(t)]
  const [fx, fy] = [sym.flipX ? -1 : 1, sym.flipY ? -1 : 1]
  return spotBuilt(sym).cuts.map((c) =>
    polygonOf(c).map((p) => ({ x: sym.x + p.x * fx * cos - p.y * fy * sin, y: sym.y + p.x * fx * sin + p.y * fy * cos })),
  )
}
