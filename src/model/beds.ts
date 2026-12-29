/**
 * Beds with padded sides: rails upholstered all round, standing up beside the mattress, which is set down in between them.
 * How they're made, from the bed's size and choices: the plan, the 3D view, its panel and its size limits read it here.
 */
import type { BedOptions, PlanSymbol } from './types'

export const BEDS = new Set(['bed-double', 'bed-single'])

/** The style of the ones with padded sides (one of BED_STYLES). */
export const PADDED = 'padded'

export const isPadded = (sym: Pick<PlanSymbol, 'type' | 'style'>) => BEDS.has(sym.type) && sym.style === PADDED

/** How thick its padded rails are, down its sides and across its foot; and how much its headboard, or a rail there, takes. */
export const PAD = 8
export const AT_HEAD = 10

/** How much wider and longer one is than its mattress. */
export const AROUND = { width: 2 * PAD, depth: AT_HEAD + PAD }

/** Its rails start this far off the floor, on feet out of sight under them. */
const FROM = 4
/** As usual they stop this far under the top of the mattress. */
const UNDER_TOP = 10

/**
 * How high its rails can come: up to the top of the mattress (`height`), so there's nothing to climb over, and down to
 * where they still hide what's under it.
 */
export const sidesRange = (height: number): [min: number, max: number] => [Math.max(20, height - 25), height]

export type SideLook = NonNullable<NonNullable<BedOptions['sides']>['look']> | 'plain'

/** About how wide a channel or a square of a rail's padding is. */
const PIECE: Record<SideLook, number> = { plain: Infinity, channels: 25, squares: 40 }

export interface PaddedSides {
  look: SideLook
  /** From how high to how high its rails are. */
  y0: number
  y1: number
  /** The mattress it takes. */
  mattress: { width: number; depth: number }
  /** How many pieces its padding's in, along each side and across its foot. */
  along: number
  across: number
}

/** A bed's padded sides, or undefined if it hasn't any. */
export function paddedSides(sym: Pick<PlanSymbol, 'type' | 'style' | 'bed' | 'width' | 'depth' | 'height'>): PaddedSides | undefined {
  if (!isPadded(sym)) return undefined
  const look = sym.bed?.sides?.look ?? 'plain'
  const [low, high] = sidesRange(sym.height)
  const pieces = (len: number) => Math.max(1, Math.round(len / PIECE[look]))
  return {
    look,
    y0: FROM,
    y1: Math.max(low, Math.min(high, sym.bed?.sides?.height ?? sym.height - UNDER_TOP)),
    mattress: { width: sym.width - AROUND.width, depth: sym.depth - AROUND.depth },
    along: pieces(sym.depth - AROUND.depth),
    across: pieces(sym.width),
  }
}

/** What a bed's frame can be made of, by its style. */
export const frameKinds = (style: string | undefined): ('wood' | 'paint' | 'fabric')[] => (style === 'upholstered' || style === PADDED ? ['fabric'] : ['wood', 'paint'])
