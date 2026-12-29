/**
 * Water heaters hung on the wall, of two kinds (their `style`): an electric tank, unless said, or a gas one, which heats
 * the water as it runs and holds none.
 */
import type { PlanSymbol } from './types'

export const HEATER = 'water-heater'

type Heater = Pick<PlanSymbol, 'type' | 'style' | 'flue' | 'width' | 'depth' | 'height'>

export const isGas = (sym: Pick<PlanSymbol, 'type' | 'style'>) => sym.type === HEATER && sym.style === 'gas'

export interface HeaterSize {
  /** What it holds; a gas one, how much it heats a minute. */
  litres: number
  width: number
  depth: number
  height: number
}

/**
 * The sizes electric ones are sold in, upright. Up to 40 litres the slim tank (36 cm across), over that the usual one
 * (45 cm); each stands 2 cm off the wall on its bracket.
 */
export const HEATERS: HeaterSize[] = [
  { litres: 30, width: 36, depth: 38, height: 50 },
  { litres: 40, width: 36, depth: 38, height: 62 },
  { litres: 50, width: 45, depth: 47, height: 57 },
  { litres: 60, width: 45, depth: 47, height: 63 },
  { litres: 80, width: 45, depth: 47, height: 75 },
]

/**
 * And gas ones with a flue, by their flow, with their pipe's diameter: as their makers' manuals have them (Midea's 6 and
 * 10 litres, Bosch's 13, Ariston's 16), to the nearest cm.
 */
export const GAS_HEATERS: (HeaterSize & { flue: number })[] = [
  { litres: 6, width: 32, depth: 15, height: 49, flue: 10 },
  { litres: 10, width: 33, depth: 20, height: 59, flue: 11 },
  { litres: 13, width: 35, depth: 23, height: 66, flue: 13 },
  { litres: 16, width: 37, depth: 23, height: 58, flue: 13 },
]

/** The sizes a heater of this kind comes in. */
export const heaterSizes = (sym: Pick<PlanSymbol, 'type' | 'style'>): HeaterSize[] => (isGas(sym) ? GAS_HEATERS : HEATERS)

/** The size a heater is, or none of them: one made another size. */
export const heaterSize = (sym: Omit<Heater, 'flue'>) =>
  heaterSizes(sym).find((s) => Math.abs(s.width - sym.width) < 0.5 && Math.abs(s.depth - sym.depth) < 0.5 && Math.abs(s.height - sym.height) < 0.5)

/**
 * How far over it a heater needs to be from the ceiling (cm): an electric one, to be hung on its bracket; a gas one, for
 * its flue to go straight up a little before it turns, and to get at it.
 */
const OVER = 5
const OVER_GAS = 35

/** Where one goes: as high as it's been hung, its top kept clear of the ceiling (`ceilingH` high there). */
export const heaterBottom = (sym: Pick<Heater, 'type' | 'style' | 'height'>, bottom: number, ceilingH: number) => Math.max(0, Math.min(bottom, ceilingH - (isGas(sym) ? OVER_GAS : OVER) - sym.height))

/** How far up a flue goes before it turns to the wall, where there's room (cm); and how far under the ceiling it stays. */
const STRAIGHT = 50
const UNDER = 5

/** The furthest a flue may go along to a wall beside its heater (cm): what makers allow (Ariston's manual). */
export const FLUE_REACH = 300

/**
 * A gas heater's flue: up from the middle of its top, then back through the wall behind it, along to the wall on its left
 * or right and out through that, or on through the ceiling.
 */
export interface Flue {
  to: 'wall' | 'left' | 'right' | 'ceiling'
  /** Its diameter. */
  d: number
  /** How far over the heater's top it goes: to its middle where it turns to the wall, or to the ceiling. */
  up: number
  /** How far it goes along to the wall beside it. */
  run?: number
  /** How high off the floor it reaches. */
  top: number
}

/**
 * The flue of a heater whose bottom's hung at `bottom`, under a ceiling `ceilingH` high; none if it's electric. `run`: how
 * far the wall beside it is, if it goes to that (see flueRun); with no wall there, it goes out behind it as usual.
 */
export function flueOf(sym: Heater, bottom: number, ceilingH: number, run?: number): Flue | undefined {
  if (!isGas(sym)) return undefined
  // As the size it is, or is nearest to; never wider than it has room for.
  const off = (s: HeaterSize) => Math.abs(s.width - sym.width) + Math.abs(s.depth - sym.depth) + Math.abs(s.height - sym.height)
  const d = Math.min(GAS_HEATERS.reduce((a, b) => (off(b) < off(a) ? b : a)).flue, sym.depth - 3)
  const crown = bottom + sym.height
  const beside = sym.flue === 'left' || sym.flue === 'right'
  const to = !sym.flue || (beside && run === undefined) ? 'wall' : sym.flue
  const up = Math.max(d, to === 'ceiling' ? ceilingH - crown : Math.min(STRAIGHT, ceilingH - crown - UNDER - d / 2))
  return { to, d, up, top: crown + up + (to === 'ceiling' ? 0 : d / 2), ...(beside && run !== undefined && { run }) }
}
