/**
 * Cabinets' and desks' shapes as they're built: an upper cabinet into a corner (an L, as the corner base unit is), an
 * L-shaped desk, and a washer cabinet up to the ceiling. The plan draws them, the 3D view builds them (see furniture)
 * and their lights shine (see cabinetLeds) from these.
 */
import { ceilingOver } from './lighting'
import type { Floor, PlanSymbol } from './types'

/** How deep each side of an upper cabinet into a corner is (cm), as a straight one usually is. */
export const UPPER_ARM = 35
/** How big an upper cabinet into a corner first is (cm): along each wall. */
export const UPPER_CORNER = 65

/** How deep each side of an upper cabinet into a corner, `w` × `d`, is: UPPER_ARM, or less where it's small. */
export const upperArm = (w: number, d: number) => Math.min(UPPER_ARM, w - 10, d - 10)

/**
 * Make an upper cabinet straight or into a corner: into a corner, UPPER_CORNER along each wall (or as wide as it was, if
 * wider); straight, as deep as one usually is, as wide as it was along the wall at its back.
 */
export function setCorner(s: PlanSymbol, corner: boolean, usualDepth: number) {
  if (corner === !!s.corner) return
  if (corner) {
    s.corner = true
    s.width = Math.max(s.width, UPPER_CORNER)
    s.depth = UPPER_CORNER
  } else {
    delete s.corner
    s.depth = usualDepth
  }
}

/** How deep each side of an L-shaped desk's top usually is (cm). */
export const DESK_ARM = 60

/**
 * How deep each side of an L-shaped desk, `w` × `d`, is: DESK_ARM, or less where it's small (each side leaves at least
 * 40 cm of the other's length free of it).
 */
export const deskArm = (w: number, d: number) => Math.max(30, Math.min(DESK_ARM, w - 40, d - 40))

/**
 * Where to sit at an L-shaped desk (cm across it, from its middle): in front of the main run, in the middle of the
 * stretch from the return to its drawers (`pedestal` wide, at the far end).
 */
export const deskSeat = (w: number, d: number, pedestal: number) => (-w / 2 + deskArm(w, d) + (w / 2 - pedestal)) / 2

/** The lowest a washer cabinet can be made up to the ceiling (cm): a washing machine and a shelf over it. */
const WASHER_LOWEST = 100

/**
 * How tall a washer cabinet is as it's built: as made; or up to the ceiling, the lowest a gypsum ceiling, box or beam
 * comes anywhere over it, 0.5 cm under that.
 */
export function washerCabinetHeight(sym: PlanSymbol, floor: Floor): number {
  if (sym.type !== 'washer-cabinet' || !sym.toCeiling) return sym.height
  return Math.max(WASHER_LOWEST, ceilingOver(floor, sym, sym.width, sym.depth) - 0.5)
}
