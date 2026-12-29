/**
 * A window divided in height (its `divided`): one frame, and a rail across it. Under the rail one sash as wide as the
 * window, hinged at its bottom edge, that tilts into the room at its top (or is fixed); over it a row of panes with slim
 * posts between them, one with an extractor fan (the window's `fan`), which stays shut, the others hinged at a side. Or
 * what's over it is `fixed` too: one pane, as wide as the window, or beside the fan's.
 *
 * Any hinged window's panes are worked out here too: its sashes hinged at a side turn out of the room, or into it
 * (`swingIn`), and two hinged at opposite sides have a post between them, or close on each other with none (`meet`).
 *
 * Its panes are worked out here, for the plan, its picture and the 3D view. Lengths are in cm, x from the window's middle
 * and y up from its bottom, seen from inside.
 */
import { sizeRule } from './sizes'
import { windowSashes } from './symbols'
import type { PlanSymbol } from './types'

/** How wide a hinged window's frame is, and the slim rail and posts that divide one. */
export const WINDOW_FRAME = 6
export const WINDOW_BAR = 4
/**
 * A pane that doesn't open has no sash of its own: its glass is in the frame, in the middle of the wall, behind a slim
 * bead this wide. How far in from there the bead's face to the room is, and how far out its back.
 */
export const BEAD = 1.5
export const BEAD_FACE = 2.4
export const BEAD_BACK = -2
/** The least height left inside the frame under the rail, and over it. */
const LEAST_PANE = 15
/** How far a sash tilts: this much (degrees), or less for a tall one, its top never further into the room than this. */
const TILT = 15
const LEAN = 12

/** Whether a window's a size that can be divided. */
export const canDivide = (sym: Pick<PlanSymbol, 'width' | 'height'>) =>
  (['width', 'height'] as const).every((dim) => {
    const { min, max } = sizeRule('window-divided', dim)!
    return sym[dim] >= min && sym[dim] <= max
  })

/** The lowest and highest the middle of the rail can be in a window this high. */
export const railRange = (height: number): [number, number] => {
  const least = WINDOW_FRAME + LEAST_PANE + WINDOW_BAR / 2
  return least * 2 > height ? [height / 2, height / 2] : [least, height - least]
}

/** How high the middle of the rail is: where it's been put, or half way up. */
export function windowRail(sym: Pick<PlanSymbol, 'height' | 'divided'>): number {
  const [lo, hi] = railRange(sym.height)
  return Math.min(hi, Math.max(lo, sym.divided?.rail ?? sym.height / 2))
}

/** A pane of a hinged window, inside its frame. */
export interface WindowPane {
  x0: number
  x1: number
  y0: number
  y1: number
  /** Hinged at this side of it; or at its bottom, tilting in. It's fixed if left out. */
  hinge?: 'left' | 'right' | 'bottom'
  fan?: true
  /** One of two that close on each other, with no post between: over the other, with the handle, or under it. */
  meets?: 'over' | 'under'
}

type Hung = Pick<PlanSymbol, 'type' | 'width' | 'height' | 'doors' | 'fan' | 'divided' | 'meet'>

/** A row of panes from y0 up to y1, posts as wide as `bar` between them, but where two close on each other. */
function paneRow(sym: Hung, y0: number, y1: number, bar: number): WindowPane[] {
  const { n, fan } = windowSashes(sym)
  // (Hinged at the outer side of a pair.)
  const hinge = (i: number) => (i < 0 || i >= n || i === fan ? undefined : i % 2 || (n > 1 && i === n - 1) ? ('right' as const) : ('left' as const))
  /** Whether a pane and the one after it close on each other. */
  const pair = (i: number) => !!sym.meet && hinge(i) === 'left' && hinge(i + 1) === 'right'
  const half = sym.width / 2 - WINDOW_FRAME
  const posts = Array.from({ length: n - 1 }, (_, i) => (pair(i) ? 0 : bar))
  const wide = (2 * half - posts.reduce((a, b) => a + b, 0)) / n
  let x0 = -half
  return Array.from({ length: n }, (_, i): WindowPane => {
    const at = { x0, x1: x0 + wide, y0, y1 }
    x0 += wide + (posts[i] ?? 0)
    if (i === fan) return { ...at, fan: true }
    return { ...at, hinge: hinge(i), ...(pair(i) ? { meets: 'under' as const } : pair(i - 1) && { meets: 'over' as const }) }
  })
}

/** A window's panes from left to right, if they're hinged (a divided one's under its rail first). None on one that slides. */
export function windowPanes(sym: Hung): WindowPane[] {
  if (sym.divided) return dividedPanes(sym)
  return windowSashes(sym).sliding ? [] : paneRow(sym, WINDOW_FRAME, sym.height - WINDOW_FRAME, WINDOW_FRAME)
}

/** A pane that's hinged at one of its sides. */
export const sideHung = (p: WindowPane): p is WindowPane & { hinge: 'left' | 'right' } => p.hinge === 'left' || p.hinge === 'right'

/** Whether a window has two sashes that could close on each other. */
export const hasPair = (sym: Hung) => windowPanes({ ...sym, meet: true }).some((p) => p.meets)

/** How thick a hinged sash is, and how far in from the middle of the wall its face to the room is, shut: one that opens in is hinged there. */
export const SASH_T = 4.5
export const SASH_FACE = 3.25

/** The sashes of a window that turn into the room, open: none on one whose sashes turn out, or slide. */
export const sashesIn = (sym: Hung & Pick<PlanSymbol, 'swingIn'>) => (sym.swingIn && (sym.type === 'window' || sym.type === 'window-wide') ? windowPanes(sym).filter(sideHung) : [])

/** A divided window's panes: the one under the rail, then those over it from left to right (or the one, if it's fixed). */
export function dividedPanes(sym: Hung): WindowPane[] {
  const rail = windowRail(sym)
  const half = sym.width / 2 - WINDOW_FRAME
  const [y0, y1] = [rail + WINDOW_BAR / 2, sym.height - WINDOW_FRAME]
  const over = (): WindowPane[] => {
    if (sym.divided?.upper !== 'fixed') return paneRow(sym, y0, y1, WINDOW_BAR)
    // Fixed: one pane, all of it; or the fan's, and what's beside it.
    if (!sym.fan) return [{ x0: -half, x1: half, y0, y1 }]
    return paneRow({ ...sym, meet: undefined }, y0, y1, WINDOW_BAR).map(({ hinge: _, ...p }) => p)
  }
  return [{ x0: -half, x1: half, y0: WINDOW_FRAME, y1: rail - WINDOW_BAR / 2, ...(sym.divided?.lower !== 'fixed' && { hinge: 'bottom' as const }) }, ...over()]
}

/** A sliding window's: how wide its frame is and its sashes' own, how thick they are, how far each laps the one beside it, and how far its two tracks are from the middle of the wall. */
export const SLIDING = { frame: 4.5, sash: 4.4, thick: 3, lap: 2.2, track: 1.9 }

/** A sash of a sliding window, shut: from end to end. One that `runs` is on the track nearer the room, and opens that `way`, over the one beside it. */
export interface SlidingSash {
  x0: number
  x1: number
  runs?: { way: 1 | -1; most: number }
  fan?: true
}

/** A sliding window's sashes, from left to right (none on one that's hinged). One with a fan in it stays still, whichever it is. */
export function slidingSashes(sym: Hung): SlidingSash[] {
  const { sliding, n, fan } = windowSashes(sym)
  if (!sliding) return []
  const { frame, lap } = SLIDING
  const wide = (sym.width - 2 * frame) / n
  return Array.from({ length: n }, (_, i): SlidingSash => {
    // Of two, the second runs over the first; of four, the middle two, apart.
    const first = n === 2 && fan === 1
    const runs = n === 2 ? i === (first ? 0 : 1) : i === 1 || i === 2
    const x0 = -sym.width / 2 + frame + i * wide
    return {
      x0: x0 - (i ? lap : 0),
      x1: x0 + wide + (i < n - 1 ? lap : 0),
      ...(runs && { runs: { way: first ? 1 : n === 2 || i === 1 ? -1 : 1, most: wide - lap } }),
      ...(i === fan && { fan: true as const }),
    }
  })
}

/** How the lower sash stands open: how far it's tilted (radians), how far its top is into the room, and how high that is. None on a window it doesn't tilt in. */
export function tiltOf(sym: Pick<PlanSymbol, 'height' | 'divided'>): { angle: number; out: number; top: number } | null {
  if (!sym.divided || sym.divided.lower === 'fixed') return null
  const high = windowRail(sym) - WINDOW_BAR / 2 - WINDOW_FRAME
  const angle = Math.min((TILT * Math.PI) / 180, Math.asin(Math.min(1, LEAN / high)))
  return { angle, out: high * Math.sin(angle), top: WINDOW_FRAME + high * Math.cos(angle) }
}
