/**
 * What's drawn over what in the plan. Seen from above, what reaches higher hides what's under it: a wall TV over the
 * TV unit below it, the upper of two switches over the lower one, a person over the sofa they sit on.
 */
import { washerCabinetHeight } from './cabinets'
import { ceilingHeightAt, ceilingOver } from './lighting'
import { fittedBuilt, FITTED } from './fitted'
import { castToWall } from './guides'
import { flueOf, HEATER, heaterBottom, isGas } from './heater'
import { PANEL } from './panelling'
import { personSupport } from './people'
import { isOutdoor, railingEdges } from './project'
import { CORNER_SHOWERS } from './shower'
import { alcoveSolids, CEILING_AC, LEDGE_SHELF, ledgeHeight, partitionCrown, styleOf, SYMBOL_MAP, vanityMirror, vanityMirrors } from './symbols'
import { toiletCabinet } from './toilet'
import type { Floor, PlanSymbol, Room } from './types'

/** Items hung from the ceiling wherever they're placed. */
const HUNG = new Set(['curtain', 'blind', ...CEILING_AC])

/** How high an item reaches above its floor, and how high its bottom is (cm). */
export function heightsOf(sym: PlanSymbol, floor: Floor): { top: number; bottom: number } {
  const def = SYMBOL_MAP.get(sym.type)
  const bottom = sym.elevation ?? (def?.wall ? def.sill : def?.elevation) ?? 0
  if (def?.fixture === 'switch') {
    // A switch's height is the middle of its plate.
    const mid = sym.height || 110
    return { top: mid + 6, bottom: mid - 6 }
  }
  if (def?.fixture === 'wall') return { top: bottom + sym.height, bottom }
  // Ceiling lights; pendants hang down to their height.
  if (def?.fixture) return { top: floor.height, bottom: def.elevation !== undefined ? bottom : floor.height - sym.height }
  // Seen from above, a shower is its tray (its glass only round its edges): what stands in it is over it.
  if (sym.type === 'shower' || CORNER_SHOWERS.has(sym.type)) return { top: 5, bottom }
  // Panelling is on the wall, behind all that hangs there or stands against it, however high it goes: drawn first.
  if (sym.type === PANEL) return { top: 0.5, bottom: 0 }
  // Labels are read over everything.
  if (sym.type === 'label') return { top: 1e6, bottom: 1e6 }
  if (HUNG.has(sym.type)) return { top: floor.height, bottom: floor.height - sym.height }
  // A wall-hung toilet: its box up to the ceiling, or up to its shelf; in the wall, its seat. A cabinet over it.
  if (sym.type === 'toilet' && sym.mount === 'wall') {
    const box = sym.tankBox ?? 'ledge'
    const top = box === 'full' ? floor.height : box === 'ledge' ? ledgeHeight(sym) + LEDGE_SHELF : 42
    return { top: Math.max(top, toiletCabinet(sym, ceilingHeightAt(floor, sym))?.y1 ?? 0), bottom: 0 }
  }
  // A wall standing on its own: up to the ceiling (or its glass is), or as high as it's made (with its shelf).
  if (sym.type === 'partition') return { top: sym.glassTop ? floor.height : partitionCrown(sym, floor.height), bottom: 0 }
  // Niches in an alcove: built up from the floor to the ceiling round them, or just round the niches.
  if (sym.type === 'alcove-niche') {
    const solids = alcoveSolids(sym, floor.height)
    return { top: solids.length ? solids[solids.length - 1][1] : floor.height, bottom: solids.length ? solids[0][0] : 0 }
  }
  // A range hood's chimney goes up to the ceiling.
  if (sym.type === 'range-hood' && styleOf(sym) !== 'built-in') return { top: floor.height, bottom }
  if (sym.type === 'person') {
    const on = personSupport(sym, floor.symbols)
    const seat = on?.height ?? 0
    const pose = sym.pose ?? 'stand'
    const top = seat + (pose === 'stand' ? sym.height : pose === 'sit' ? sym.height * 0.52 : sym.width * 0.45)
    // Always over what they sit or lie on (a bed's headboard may stand higher than someone lying in it).
    return { top: on ? Math.max(top, heightsOf(on.item, floor).top + 0.5) : top, bottom: seat }
  }
  // (A water heater's kept clear of the ceiling; a gas one goes up to the top of its flue.)
  if (sym.type === HEATER) {
    const hung = heaterHung(sym, floor)
    return { top: flueOf(sym, hung.bottom, hung.ceiling, flueRun(sym, floor.rooms))?.top ?? hung.bottom + sym.height, bottom: hung.bottom }
  }
  // Upper cabinets: from the lowest to the top of the highest (one at the ceiling).
  if (sym.type === 'wall-cabinet') {
    const run = upperCabinets(sym, floor)
    return { top: run[run.length - 1].y1, bottom: run[0].y0 }
  }
  // (A washer cabinet may go up to the ceiling.)
  let top = bottom + washerCabinetHeight(sym, floor)
  // What stands above a vanity or dressing table: its mirror cabinet or mirror.
  if (sym.type === 'bath-vanity') top = Math.max(top, ...vanityMirrors(sym, vanityCeiling(sym, floor)).map((m) => m.y + m.h))
  // Furniture built to fit: up to its top (its lower one), as what stands there is over it. Its back's by the wall.
  if (FITTED.has(sym.type)) top = Math.min(...fittedBuilt(sym, floor).tops.map((t) => t.y))
  if (sym.type === 'dressing-table') {
    const m = vanityMirror(sym)
    top += m.bottom + m.h
  }
  return { top, bottom }
}

/** Which way along the plan a heater's flue goes to the wall beside it (its left and right swap when it's mirrored). */
const flueWay = (sym: PlanSymbol) => {
  const s = (sym.flue === 'right' ? 1 : -1) * (sym.flipX ? -1 : 1)
  const r = (sym.rotation * Math.PI) / 180
  return { x: Math.cos(r) * s, y: Math.sin(r) * s }
}

/**
 * How far it is from the middle of a gas heater to the wall on the side its flue goes to: undefined if it goes to neither
 * side, or there's no wall there (a balcony's railing isn't one).
 */
export function flueRun(sym: PlanSymbol, rooms: Room[]): number | undefined {
  if (!isGas(sym) || (sym.flue !== 'left' && sym.flue !== 'right')) return undefined
  const walled = rooms.map((r) => (isOutdoor(r) ? { ...r, openEdges: [...(r.openEdges ?? []), ...railingEdges(r, rooms)] } : r))
  return castToWall({ x: sym.x, y: sym.y }, flueWay(sym), walled) ?? undefined
}

/**
 * A water heater as it's hung, clear of the ceiling over it: how high its bottom is, and the ceiling its flue goes up to,
 * if it's a gas one, or stays under (which goes by the lowest over any of it, and all along to the wall beside it if the
 * flue goes there).
 */
export function heaterHung(sym: PlanSymbol, floor: Floor): { bottom: number; ceiling: number } {
  const over = ceilingHeightAt(floor, sym)
  let low = isGas(sym) ? ceilingOver(floor, sym, sym.width, sym.depth) : over
  const run = flueRun(sym, floor.rooms)
  if (run !== undefined) {
    const way = flueWay(sym)
    low = Math.min(low, ceilingOver(floor, { x: sym.x + (way.x * run) / 2, y: sym.y + (way.y * run) / 2, rotation: sym.rotation }, run, sym.depth))
  }
  const at = sym.elevation ?? SYMBOL_MAP.get(sym.type)?.elevation ?? 0
  return { bottom: heaterBottom(sym, at, low), ceiling: sym.flue === 'ceiling' ? over : low }
}

/** How tall a cabinet up at the ceiling (over an upper cabinet, or on its own) is first made (cm). */
export const CEILING_CABINET = 40
/** How short a cabinet over an upper cabinet can be: any less room up to the ceiling, and there's none (cm). */
const SHORTEST = 15

/** A cabinet in an upper cabinet's run, from y0 to y1 up from the floor; `top`, the one up at the ceiling. */
export interface UpperCabinet {
  y0: number
  y1: number
  top: boolean
}

/**
 * An upper cabinet as it's built, under the lowest the ceiling comes over it (a gypsum ceiling, box or beam), 0.5 cm
 * under that: the upper cabinet as made, or up to the ceiling; or that and a cabinet over it, from its top up to the
 * ceiling (if there's room); or just a cabinet at the ceiling, as tall as it's made. Bottom up.
 */
export function upperCabinets(sym: PlanSymbol, floor: Floor): UpperCabinet[] {
  const bottom = sym.elevation ?? SYMBOL_MAP.get(sym.type)?.elevation ?? 0
  const upper = { y0: bottom, y1: bottom + sym.height, top: false }
  if (sym.type !== 'wall-cabinet' || (!sym.toCeiling && !sym.ceilingCabinet)) return [upper]
  const ceiling = ceilingOver(floor, sym, sym.width, sym.depth) - 0.5
  if (sym.ceilingCabinet === 'only') return [{ y0: Math.max(0, ceiling - sym.height), y1: ceiling, top: true }]
  if (sym.ceilingCabinet === 'over') return ceiling - upper.y1 >= SHORTEST ? [upper, { y0: upper.y1, y1: ceiling, top: true }] : [upper]
  return [{ ...upper, y1: Math.max(bottom + 10, ceiling) }]
}

/**
 * How high the ceiling is over a vanity's mirrors, on the wall behind it (`wallGap` behind its back, as it stands in the
 * plan): the lowest a gypsum ceiling, box or beam comes anywhere over them, across each one.
 */
export function vanityCeiling(sym: PlanSymbol, floor: Floor, wallGap = 0): number {
  const r = (sym.rotation * Math.PI) / 180
  const fx = sym.flipX ? -1 : 1
  // Just out from the wall, so a lowered band along it counts.
  const ly = (sym.flipY ? -1 : 1) * -Math.max(sym.depth / 2 + wallGap - 2, 0)
  const at = (x: number) => ({ x: sym.x + fx * x * Math.cos(r) - ly * Math.sin(r), y: sym.y + fx * x * Math.sin(r) + ly * Math.cos(r) })
  const xs = vanityMirrors(sym, floor.height).flatMap((m) => [m.x - m.w / 2 + 1, m.x, m.x + m.w / 2 - 1])
  return Math.min(floor.height, ...(xs.length ? xs : [0]).map((x) => ceilingHeightAt(floor, at(x))))
}

/** Items in the order to draw them in the plan: the lowest first, so the higher ones are drawn over them. */
export function bottomUp(symbols: PlanSymbol[], floor: Floor): PlanSymbol[] {
  const at = new Map(symbols.map((s) => [s.id, heightsOf(s, floor)]))
  return [...symbols].sort((a, b) => {
    const p = at.get(a.id)!
    const q = at.get(b.id)!
    return p.top - q.top || p.bottom - q.bottom
  })
}
