/**
 * An electric water heater hung upright on the wall: the sizes they're sold in, by how much they hold. Up to 40 litres
 * the slim tank (36 cm across), over that the usual one (45 cm); each stands 2 cm off the wall on its bracket.
 */
import type { PlanSymbol } from './types'

export const HEATER = 'water-heater'

export interface HeaterSize {
  litres: number
  width: number
  depth: number
  height: number
}

export const HEATERS: HeaterSize[] = [
  { litres: 30, width: 36, depth: 38, height: 50 },
  { litres: 40, width: 36, depth: 38, height: 62 },
  { litres: 50, width: 45, depth: 47, height: 57 },
  { litres: 60, width: 45, depth: 47, height: 63 },
  { litres: 80, width: 45, depth: 47, height: 75 },
]

/** The size a heater is, or none of them: one made another size. */
export const heaterSize = (sym: Pick<PlanSymbol, 'width' | 'depth' | 'height'>) =>
  HEATERS.find((s) => Math.abs(s.width - sym.width) < 0.5 && Math.abs(s.depth - sym.depth) < 0.5 && Math.abs(s.height - sym.height) < 0.5)

/** How far over it a heater needs to be from the ceiling, to be hung on its bracket (cm). */
const OVER = 5

/** Where one goes: as high as it's been hung, its top kept clear of the ceiling (`ceilingH` high there). */
export const heaterBottom = (bottom: number, height: number, ceilingH: number) => Math.max(0, Math.min(bottom, ceilingH - OVER - height))
