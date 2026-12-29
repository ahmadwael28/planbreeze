/**
 * What can be chosen about the kitchen's units: a sink's two bowls, a gas hob and drawers under it, a water and ice
 * dispenser in a fridge's door, a narrow pull-out. Each is worked out here once: the plan draws them, the 3D view builds
 * them (see furniture), and the panel and the agents' tools offer only what fits, all from the same numbers.
 *
 * Lengths in cm. Across an item (x) from its middle, front to back (z) from its middle too, its front at +z. What's as
 * usual (one bowl, electric, an oven, no dispenser, cupboards) is left out of the item.
 */
import { sizeRule } from './sizes'
import type { PlanSymbol } from './types'

// ---------------------------------------------------------------------------
// Sinks

/** The hole cut in the worktop for a sink: one, however many bowls are under it. */
export const sinkOpening = (w: number, d: number) => ({ width: Math.min(w - 20, 72), depth: Math.min(d - 20, 42), z: 2 })

/** Between two bowls: how thick it is, and how far its top is under the worktop. */
export const DIVIDER = { width: 2.5, under: 1.5 }
/** The narrowest a bowl's worth having. */
const BOWL_LEAST = 28
/** The narrowest sink with two bowls. */
export const TWO_BOWLS_FROM = 20 + 2 * BOWL_LEAST + DIVIDER.width

export const twoBowlsFit = (w: number) => w >= TWO_BOWLS_FROM - 0.01

/** A sink's bowls, left to right: where each one's middle is, and how wide it is. Two only where they fit. */
export function bowlsOf(s: Pick<PlanSymbol, 'width' | 'depth' | 'bowls'>): { x: number; width: number }[] {
  const { width } = sinkOpening(s.width, s.depth)
  if (s.bowls !== 2 || !twoBowlsFit(s.width)) return [{ x: 0, width }]
  const each = (width - DIVIDER.width) / 2
  return [-1, 1].map((side) => ({ x: (side * (each + DIVIDER.width)) / 2, width: each }))
}

// ---------------------------------------------------------------------------
// Hobs

/** A gas hob has a fifth burner, in its middle, from this wide. */
export const FIVE_BURNERS_FROM = 75

/** A burner: where its middle is, and its flame ring's radius. */
export interface Burner {
  x: number
  z: number
  r: number
}

export interface GasHob {
  /** The steel it's all on. */
  width: number
  depth: number
  burners: Burner[]
  /** The cast-iron grates, side by side, each over its burners. */
  grates: { x: number; z: number; width: number; depth: number; over: Burner[] }[]
  /** Its knobs, along its front edge: none where they're on the front under it, over an oven. */
  knobs: { x: number; z: number }[]
}

/** A gas hob on a unit `w` × `d`, over an oven or (`drawers`) with its knobs on itself. */
export function gasHob(w: number, d: number, drawers: boolean): GasHob {
  const width = w - 4
  const depth = d - 9
  const five = w >= FIVE_BURNERS_FROM
  const front = drawers ? 8 : 0
  // The grates fill it, but for its edge and its knobs' strip.
  const deep = depth - 3 - front
  const z = -front / 2
  const n = five ? 3 : 2
  const each = (width - 3) / n
  // Medium ones at the back, a big and a small one in front, and the wok's in the middle.
  const pair = (x: number, back: number, fore: number): Burner[] => [
    { x, z: z - deep / 4, r: back },
    { x, z: z + deep / 4, r: fore },
  ]
  const out = ((n - 1) / 2) * each
  const over = [pair(-out, 3.6, 4.7), ...(five ? [[{ x: 0, z, r: 6.2 }]] : []), pair(out, 3.6, 2.7)]
  const burners = over.flat()
  const step = Math.min(8, (width - 6) / burners.length)
  return {
    width,
    depth,
    burners,
    grates: over.map((b, i) => ({ x: (i - (n - 1) / 2) * each, z, width: each - 0.6, depth: deep, over: b })),
    knobs: drawers ? burners.map((_, i) => ({ x: (i - (burners.length - 1) / 2) * step, z: depth / 2 - 1 - front / 2 })) : [],
  }
}

/** The knobs on the front of a cooker, over its oven's door: five for an electric one, a gas one's burners' and its oven's. */
export const frontKnobs = (s: Pick<PlanSymbol, 'width' | 'hob'>) => (s.hob === 'gas' ? (s.width >= FIVE_BURNERS_FROM ? 5 : 4) + 1 : 5)

/** The drawers under a hob, from the bottom up, in a front `h` high: two for pans, and a shallow one over them. */
export function hobDrawers(h: number): { y: number; height: number }[] {
  const shallow = Math.min(16, h / 4)
  const deep = (h - shallow) / 2
  return [0, 1, 2].map((i) => ({ y: i * deep, height: (i < 2 ? deep : shallow) - (i < 2 ? 0.6 : 0) }))
}

// ---------------------------------------------------------------------------
// Fridges

/** A fridge has two doors side by side, over its freezer's drawer, when it's wider than this; else one. */
const TWO_DOORS_OVER = 82

/** A fridge's doors: over its freezer (`split`: up to there), one or two, their handles upright at `handles`. */
export function fridgeDoors(w: number, h: number) {
  const two = w > TWO_DOORS_OVER
  const split = 7 + (h - 7) * 0.36
  return { two, split, bottom: split + 0.4, top: h, handles: two ? [-4, 4] : [w / 2 - 6] }
}

/** A water and ice dispenser: its recess, how high its middle is, and its display over that. */
export const DISPENSER = { width: 20, height: 35, middle: 115, display: { width: 20, height: 6, over: 1.4 } }
/** The lowest fridge with one: there's door over its display, and the maker's plate, clear of it. */
export const DISPENSER_FROM = 160

export const dispenserFits = (h: number) => h >= DISPENSER_FROM

/** Where a fridge's dispenser is (its recess's middle), in its left door, or its only one; or null: it has none. */
export function dispenserAt(s: Pick<PlanSymbol, 'width' | 'height' | 'dispenser'>): { x: number; y: number } | null {
  if (!s.dispenser || !dispenserFits(s.height)) return null
  return { x: fridgeDoors(s.width, s.height).two ? -s.width / 4 : 0, y: DISPENSER.middle }
}

// ---------------------------------------------------------------------------
// Pull-outs

/** Whether a base unit this wide can be a pull-out, and whether it can be cupboards. */
export const frontsFit = (w: number) => {
  const pull = sizeRule({ type: 'counter', pullOut: true }, 'width')!
  return { pullOut: w >= pull.min && w <= pull.max, cupboards: w >= sizeRule('counter', 'width')!.min }
}

/** How a pull-out's made, `w` × `d` × `h`. */
export function pullOutBuilt(w: number, d: number, h: number) {
  // Its front, from the plinth (10) to under the worktop (4), as the units beside it.
  const front = { y: 10.5, height: h - 15 }
  // Inside its box, and on wires clear of its sides.
  const inside = { width: w - 3.2, from: -d / 2 + 1, to: d / 2 - 4 }
  const n = front.height >= 70 ? 3 : 2
  const step = (front.height - 6) / n
  return {
    front,
    inside,
    basket: { width: inside.width - 2.4, from: inside.from + 3, to: inside.to - 1 },
    /** How high each of its wire shelves is. */
    shelves: Array.from({ length: n }, (_, i) => front.y + 4 + i * step),
    /** Upright on a narrow one, where a handle across it would be too short to hold. */
    handle: w < 30 ? ('upright' as const) : ('across' as const),
    /** How far it comes out. */
    out: Math.min(50, d - 14),
  }
}
