/**
 * A cabinet on the wall over a wall-hung toilet (see PlanSymbol.toiletCabinet): where it hangs and how big it is, as the
 * plan draws it, the 3D view builds it (see furniture) and its light shines (see cabinetLeds).
 */
import { t } from '@/i18n'
import { LEDGE_SHELF, ledgeHeight, tankBoxDepth, VANITY_FINISHES } from './symbols'
import type { PlanSymbol, Units } from './types'
import { formatLength } from './units'

/**
 * A cabinet over a wall-hung toilet, usually (cm): how far over its box's shelf it starts (or how high, its tank in the
 * wall), how tall and wide (at most, as wide as its box) it is, how deep with its tank in the wall, and how high the
 * open shelf in its bottom is.
 */
export const TOILET_CABINET = { over: 30, inWall: 130, height: 60, width: 80, depth: 20, open: 24 }

/** Where a cabinet over a wall-hung toilet first goes (cm up from the floor): a little over its box's shelf, or its flush plate. */
export const toiletCabinetBottom = (sym: Pick<PlanSymbol, 'tankBox' | 'tankHeight'>) =>
  (sym.tankBox ?? 'ledge') === 'ledge' ? ledgeHeight(sym) + LEDGE_SHELF + TOILET_CABINET.over : TOILET_CABINET.inWall

/** A cabinet over a wall-hung toilet: as wide as chosen, or as its box (up to TOILET_CABINET.width; that, its tank in the wall). */
export const toiletCabinetWidth = (sym: PlanSymbol) =>
  sym.toiletCabinet?.width ?? (sym.tankBox === 'none' ? TOILET_CABINET.width : Math.min(sym.width, TOILET_CABINET.width))

/** Whether a toilet has a cabinet over it: one hung on the wall, its box not up to the ceiling. */
export const hasToiletCabinet = (sym: PlanSymbol) => !!sym.toiletCabinet && sym.type === 'toilet' && sym.mount === 'wall' && sym.tankBox !== 'full'

/**
 * A wall-hung toilet's cabinet over it, under a ceiling `ceilingH` high: from y0 to y1 up from the floor (clear of its
 * box's shelf, and under the ceiling), w wide over the toilet's middle and d deep from the wall; the open shelf in its
 * bottom `open` high (0, none); its finish. None if it has none, or there's no room for it under the ceiling.
 */
export function toiletCabinet(sym: PlanSymbol, ceilingH: number) {
  const c = sym.toiletCabinet
  if (!c || !hasToiletCabinet(sym)) return null
  const shelf = (sym.tankBox ?? 'ledge') === 'ledge' ? ledgeHeight(sym) + LEDGE_SHELF + 5 : 0
  const y0 = Math.max(c.bottom, shelf)
  const y1 = c.toCeiling ? ceilingH : Math.min(y0 + c.height, ceilingH)
  if (!(y1 - y0 >= 15)) return null
  return {
    y0,
    y1,
    w: toiletCabinetWidth(sym),
    d: c.depth ?? (tankBoxDepth(sym) || TOILET_CABINET.depth),
    open: c.shelf ? Math.min(TOILET_CABINET.open, (y1 - y0) / 2) : 0,
    mirror: !!c.mirror,
    color: c.color ?? VANITY_FINISHES[0].hex,
  }
}

/** A toilet's cabinet in a line (for its panel's summary): with a shelf or not, how tall, how high it hangs. */
export function toiletCabinetSummary(sym: PlanSymbol, ceilingH: number, units: Units) {
  const c = sym.toiletCabinet
  if (!c) return t('None')
  const built = toiletCabinet(sym, ceilingH)
  return [
    c.shelf ? (sym.led ? t('With a lit shelf') : t('With a shelf')) : t('Cabinet'),
    c.mirror ? t('mirror doors') : undefined,
    c.toCeiling ? t('up to the ceiling') : formatLength(c.height, units),
    built ? t('from {height}', { height: formatLength(built.y0, units) }) : t('no room for it'),
  ]
    .filter(Boolean)
    .join(' · ')
}
