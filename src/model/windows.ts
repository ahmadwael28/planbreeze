/**
 * A window divided in height (its `divided`): one frame, and a rail across it. Under the rail one sash as wide as the
 * window, hinged at its bottom edge, that tilts into the room at its top (or is fixed); over it a row of panes with slim
 * posts between them, one with an extractor fan (the window's `fan`), which stays shut, the others hinged at a side.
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

/** A pane of a divided window, inside its frame. */
export interface WindowPane {
  x0: number
  x1: number
  y0: number
  y1: number
  /** Hinged at this side of it; or at its bottom, tilting in. It's fixed if left out. */
  hinge?: 'left' | 'right' | 'bottom'
  fan?: true
}

/** A divided window's panes: the one under the rail, then those over it from left to right. */
export function dividedPanes(sym: Pick<PlanSymbol, 'type' | 'width' | 'height' | 'doors' | 'fan' | 'divided'>): WindowPane[] {
  const rail = windowRail(sym)
  const half = sym.width / 2 - WINDOW_FRAME
  const { n, fan } = windowSashes(sym)
  const wide = (2 * half - (n - 1) * WINDOW_BAR) / n
  return [
    { x0: -half, x1: half, y0: WINDOW_FRAME, y1: rail - WINDOW_BAR / 2, ...(sym.divided?.lower !== 'fixed' && { hinge: 'bottom' as const }) },
    ...Array.from({ length: n }, (_, i): WindowPane => {
      const x0 = -half + i * (wide + WINDOW_BAR)
      const at = { x0, x1: x0 + wide, y0: rail + WINDOW_BAR / 2, y1: sym.height - WINDOW_FRAME }
      // (Hinged at the outer side of a pair.)
      return i === fan ? { ...at, fan: true } : { ...at, hinge: i % 2 || (n > 1 && i === n - 1) ? 'right' : 'left' }
    }),
  ]
}

/** How the lower sash stands open: how far it's tilted (radians), how far its top is into the room, and how high that is. None on a window it doesn't tilt in. */
export function tiltOf(sym: Pick<PlanSymbol, 'height' | 'divided'>): { angle: number; out: number; top: number } | null {
  if (!sym.divided || sym.divided.lower === 'fixed') return null
  const high = windowRail(sym) - WINDOW_BAR / 2 - WINDOW_FRAME
  const angle = Math.min((TILT * Math.PI) / 180, Math.asin(Math.min(1, LEAN / high)))
  return { angle, out: high * Math.sin(angle), top: WINDOW_FRAME + high * Math.cos(angle) }
}
