/**
 * Extractor fans in windows: the two kinds they're sold in, and what one is where it is. All of it's worked out here,
 * once (`fanBuilt`): the plan, the window's picture, the 3D view and the settings are all made from it.
 *
 * A window's fan is in the pane at one end of it (its `fan`), which doesn't open. Round and as big as fits, up to 20 cm,
 * unless it says otherwise (its `fanOf`). Lengths are in cm: x from the window's middle, y up from its bottom, seen from
 * inside, and z into the room from the middle of the wall.
 */
import type { PlanSymbol } from './types'
import { BEAD, BEAD_BACK, BEAD_FACE, slidingSashes, SLIDING, windowPanes } from './windows'

export type FanKind = 'round' | 'square'
export type FanSize = 15 | 20 | 25 | 30

interface FanMake {
  /** What it's sold by: how big across its blades are. */
  size: FanSize
  /** How big its ring or its face is. */
  across: number
  /** How big what goes through the window is: the hole in the glass, or its body. */
  through: number
}

/**
 * The kinds and sizes there are, the usual kind first, the smallest size first. (Approximate, from fans of a few makers
 * that are alike: correct them here. The round 30 goes by a 12 inch one, and the 25 is between that and the 20.)
 */
export const FAN_KINDS: { id: FanKind; name: string; hint: string; /** How far it stands into the room, and out. */ inside: number; outside: number; sizes: FanMake[] }[] = [
  {
    id: 'round',
    name: 'Round, in the glass',
    hint: 'Two halves screwed together through a round hole in the glass',
    inside: 4.5,
    outside: 7.5,
    sizes: [
      { size: 15, across: 22.5, through: 18.6 },
      { size: 20, across: 29, through: 24 },
      { size: 25, across: 33.5, through: 28.8 },
      { size: 30, across: 38, through: 33.7 },
    ],
  },
  {
    id: 'square',
    name: 'Square, screwed on',
    hint: 'In place of the glass, held by a screw at each corner',
    inside: 4,
    outside: 6.5,
    sizes: [
      { size: 15, across: 25, through: 19 },
      { size: 20, across: 30, through: 24 },
      { size: 25, across: 35, through: 29 },
      { size: 30, across: 40, through: 34 },
    ],
  },
]
/** The biggest a fan is without being asked to be. */
const USUAL = 20
/** How thick a window's glass is. */
export const GLASS_T = 0.8
/** How far under the top of the glass a round one is in a tall pane, and from the end of the window in a sliding one; and how near the frame a square one is. */
const [UNDER, BESIDE, SNUG] = [8, 4, 0.5]
/** How much of the bar that holds a square one is seen past its face; and the least glass that's left beside one: with less, it's closed up to the frame. */
const SHOWS = 1
const LEAST_GLASS = 1.5
/** How far a sash that slides stays from it. */
const CLEAR = 0.5

export interface Rect {
  x0: number
  x1: number
  y0: number
  y1: number
}

/** The pane a fan's in: what's inside the frame round it (or its sash's own, if it slides), the glass that's seen in it, and where that is through the wall. */
export interface FanPane extends Rect {
  glass: Rect
  /** The middle of the glass; the face to the room of what holds it, and its back. */
  z: number
  face: number
  back: number
}

export type Fanned = Pick<PlanSymbol, 'type' | 'width' | 'height' | 'doors' | 'fan' | 'fanOf' | 'divided' | 'meet'>

/** The pane a window's fan is in, if it has one. */
export function fanPane(sym: Fanned): FanPane | null {
  if (!sym.fan) return null
  const pane = windowPanes(sym).find((p) => p.fan)
  if (pane) {
    const { x0, x1, y0, y1 } = pane
    return { x0, x1, y0, y1, glass: { x0: x0 + BEAD, x1: x1 - BEAD, y0: y0 + BEAD, y1: y1 - BEAD }, z: 0, face: BEAD_FACE, back: BEAD_BACK }
  }
  // In the sash that stays still, inside its own frame: the other slides right up to that.
  const sash = slidingSashes(sym).find((s) => s.fan)
  if (!sash) return null
  const { frame, sash: own, thick, track } = SLIDING
  const glass = { x0: sash.x0 + own, x1: sash.x1 - own, y0: frame + own, y1: sym.height - frame - own }
  return { ...glass, glass, z: -track, face: -track + thick / 2, back: -track - thick / 2 }
}

export const fanKind = (sym: Pick<PlanSymbol, 'fanOf'>): FanKind => (sym.fanOf?.kind === 'square' ? 'square' : 'round')
const kindOf = (kind: FanKind) => FAN_KINDS.find((k) => k.id === kind)!

/** How big a fan of a kind can be in a pane: a round one's ring is all on the glass; a square one's face is over the bead. */
const roomFor = (kind: FanKind, pane: FanPane) => {
  const r = kind === 'round' ? pane.glass : pane
  return Math.max(1, Math.min(r.x1 - r.x0, r.y1 - r.y0))
}

/** The sizes of a kind that fit a window's pane (none if it's too small for any). */
export function fanSizes(sym: Fanned, kind = fanKind(sym)): FanSize[] {
  const pane = fanPane(sym)
  if (!pane) return []
  const room = roomFor(kind, pane)
  return kindOf(kind).sizes.flatMap((s) => (s.across <= room + 1e-6 ? [s.size] : []))
}

/** The smallest size of its kind that's too big for a window's pane, if any is: how big that would have to be, each way, and how big it is. */
export function fanTooBig(sym: Fanned): { size: FanSize; need: number; wide: number; high: number } | null {
  const pane = fanPane(sym)
  if (!pane) return null
  const kind = fanKind(sym)
  const [wide, high] = [pane.x1 - pane.x0, pane.y1 - pane.y0]
  const fit = fanSizes(sym)
  const next = kindOf(kind).sizes.find((s) => !fit.includes(s.size))
  // (What's round a round one's glass, on both sides, is on top of its ring.)
  return next ? { size: next.size, need: next.across + Math.min(wide, high) - roomFor(kind, pane), wide, high } : null
}

/** The size it is: the biggest that fits, up to the one it's asked to be, or 20. The smallest there is if none fits. */
export function fanSize(sym: Fanned, asked = sym.fanOf?.size): FanSize {
  const kind = fanKind(sym)
  const most = asked && kindOf(kind).sizes.some((s) => s.size === asked) ? asked : USUAL
  return fanSizes(sym).findLast((s) => s <= most) ?? kindOf(kind).sizes[0].size
}

/** What a window's fan is kept as, changed to this: what's as usual in this window is left out. */
export function fanChanged(sym: Fanned, to: { kind?: FanKind; size?: FanSize }): PlanSymbol['fanOf'] {
  const kind = to.kind ?? fanKind(sym)
  const now = { ...sym, fanOf: kind === 'square' ? { kind } : undefined }
  const size = to.size ?? (sym.fanOf?.size && kindOf(kind).sizes.some((s) => s.size === sym.fanOf?.size) ? sym.fanOf.size : undefined)
  const out = { ...(kind === 'square' && { kind }), ...(size && size !== fanSize(now) && { size }) }
  return Object.keys(out).length ? out : undefined
}

/** A window's fan, as it's made: which, where, and all that holds it. */
export interface FanBuilt {
  kind: FanKind
  size: FanSize
  /** How big it's drawn, next to a real one: 1, or less where even the smallest doesn't fit. */
  scale: number
  /** Its middle. */
  x: number
  y: number
  /** How big it is across, and what goes through the window. */
  across: number
  through: number
  /** How far it reaches into the room, and out. */
  inside: number
  outside: number
  /** Where the two halves of a round one meet (the middle of the glass), or the back of a square one's face, on what it's screwed to. */
  z: number
  /** How long a round one's pull cord is, from the bottom of its ring. */
  cord: number
  pane: FanPane
  /** The glass left in its pane (a round one's has the hole in it), and what holds a square one: bars where there's glass past it, or closed up to the frame. */
  glass: Rect[]
  bars: Rect[]
}

export function fanBuilt(sym: Fanned): FanBuilt | null {
  const pane = fanPane(sym)
  if (!pane) return null
  const kind = fanKind(sym)
  const { inside, outside, sizes } = kindOf(kind)
  const size = fanSize(sym)
  const make = sizes.find((s) => s.size === size)!
  const scale = Math.min(1, roomFor(kind, pane) / make.across)
  const [across, through] = [make.across * scale, make.through * scale]
  const half = across / 2
  const r = kind === 'round' ? pane.glass : pane
  // In a tall pane it's up near the top; in a sash of a sliding window, at the end, so the other has the most of its way.
  const gap = (most: number, room: number) => Math.max(0, Math.min(most, (room - across) / 2))
  const y = r.y1 - half - gap(kind === 'round' ? UNDER : SNUG, r.y1 - r.y0)
  const slides = pane.z !== 0
  const end = gap(kind === 'round' ? BESIDE : SNUG, r.x1 - r.x0)
  const x = !slides ? (r.x0 + r.x1) / 2 : sym.fan === 'left' ? r.x0 + end + half : r.x1 - end - half
  const z = kind === 'round' ? pane.z : pane.face
  const at = { kind, size, scale, x, y, across, through, z, pane }
  if (kind === 'round') {
    return {
      ...at,
      inside: z + GLASS_T / 2 + inside * scale,
      outside: z - GLASS_T / 2 - outside * scale,
      // Not as far down as a sash that tilts in under the rail.
      cord: Math.max(1, Math.min(7 * scale, y - half - (pane.y0 - 3))),
      glass: [pane.glass],
      bars: [],
    }
  }
  return { ...at, inside: z + inside * scale, outside: z - outside * scale, cord: 0, ...held(x, y, half, through / 2, pane.glass) }
}

/** What holds a square one's face (`half` across from its middle) round its body (`b`), in glass: and the glass that's left. */
function held(x: number, y: number, half: number, b: number, g: Rect): Pick<FanBuilt, 'glass' | 'bars'> {
  const past = half + SHOWS
  // A side's open if there's glass worth having past the bar there.
  const [left, right, under, over] = [x - past - g.x0, g.x1 - x - past, y - past - g.y0, g.y1 - y - past].map((room) => room >= LEAST_GLASS)
  const [x0, x1] = [left ? x - past : g.x0, right ? x + past : g.x1]
  const [y0, y1] = [under ? y - past : g.y0, over ? y + past : g.y1]
  const [bottom, top] = [y - b, y + b]
  const rects: Rect[] = [
    // Over and under it, right across the pane if there's glass past them; and beside it, between those.
    { x0: under ? g.x0 : x0, x1: under ? g.x1 : x1, y0, y1: bottom },
    { x0: over ? g.x0 : x0, x1: over ? g.x1 : x1, y0: top, y1 },
    { x0, x1: x - b, y0: bottom, y1: top },
    { x0: x + b, x1, y0: bottom, y1: top },
  ]
  // (Beside one that's closed up to the frame over or under it, the glass goes on to there.)
  const [low, high] = [under ? bottom : g.y0, over ? top : g.y1]
  const glass: (Rect | false)[] = [
    under && { x0: g.x0, x1: g.x1, y0: g.y0, y1: y0 },
    over && { x0: g.x0, x1: g.x1, y0: y1, y1: g.y1 },
    left && { x0: g.x0, x1: x0, y0: low, y1: high },
    right && { x0: x1, x1: g.x1, y0: low, y1: high },
  ]
  const real = (r: Rect) => r.x1 - r.x0 > 0.01 && r.y1 - r.y0 > 0.01
  return { bars: rects.filter(real), glass: glass.filter((r): r is Rect => !!r && real(r)) }
}

/** How far each sash of a sliding window that runs goes, open: over the one beside it, but not past a fan in that. */
export function slidesBy(sym: Fanned): number[] {
  const sashes = slidingSashes(sym)
  const fan = fanBuilt(sym)
  return sashes.map((s, i) => {
    if (!s.runs) return 0
    const { way, most } = s.runs
    if (!fan || !sashes[i + way]?.fan) return way * most
    const room = way < 0 ? s.x0 - (fan.x + fan.across / 2) : fan.x - fan.across / 2 - s.x1
    return way * Math.max(0, Math.min(most, room - CLEAR))
  })
}

/** How many blades one has, how far from its middle its hub reaches, and the opening they turn in, next to its blades' reach (`size` / 2). */
export const BLADES = 5
export const hubOf = (kind: FanKind) => (kind === 'round' ? 0.38 : 0.42)
export const OPENING = 1.07

/**
 * A blade, seen from the room: `u` out from the hub (0) to its tip (1), `s` from one edge of it (-1) to the other (1).
 * How far out that is, next to its reach, and which way (radians). Wide, wider still toward its end, one edge fuller.
 */
export function bladeAt(kind: FanKind, u: number, s: number): { r: number; a: number } {
  const hub = hubOf(kind) * 0.8
  // Its corners rounded, the one behind more.
  const round = Math.max(0, (u - 0.72) / 0.28) ** 2.6 * (s < 0 ? 0.34 : 0.2)
  const half = (0.5 + 0.1 * Math.sin(Math.PI * Math.min(1, u * 1.15))) * (1 - round)
  return { r: hub + (1 - hub) * u, a: s * half + 0.3 * u * u }
}
