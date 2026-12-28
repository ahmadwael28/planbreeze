/**
 * What a bathroom's fittings are made of: its faucets, shower heads and handles, towel rails, the paper holder… Chrome
 * unless chosen (`fittings` left out of the item); the others are the app's own metals.
 */
import { metalOf } from './metals'
import type { Metal } from './metals'
import type { Floor, PlanSymbol } from './types'

export const CHROME: Metal = { id: 'chrome', name: 'Chrome', hex: '#e4e4e7', look: 'chrome' }

export const FITTINGS: Metal[] = [CHROME, ...(['black', 'steel', 'brass'] as const).map((id) => metalOf(id))]

/** Items with fittings to choose the metal of. */
export const HAS_FITTINGS = new Set(['bath-vanity', 'washbasin', 'bathtub', 'shower', 'shower-quadrant', 'shower-neo', 'towel-rail', 'towel-radiator', 'hand-spray', 'paper-holder'])

/** The metal an item's fittings are. */
export const fittingOf = (sym: Pick<PlanSymbol, 'fittings'>): Metal => FITTINGS.find((m) => m.id === sym.fittings) ?? CHROME

/** Make an item's fittings of a metal (changing `sym`); chrome, as usual, is left out. */
export function setFittings(sym: PlanSymbol, id: string) {
  if (id === CHROME.id || !FITTINGS.some((m) => m.id === id)) delete sym.fittings
  else sym.fittings = id as PlanSymbol['fittings']
}

/** The other items on a floor whose fittings are of another metal than this one's. */
export const otherFittings = (sym: PlanSymbol, floor: Floor) => floor.symbols.filter((s) => s.id !== sym.id && HAS_FITTINGS.has(s.type) && fittingOf(s).id !== fittingOf(sym).id)
