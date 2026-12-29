/**
 * What else changes about an item with something chosen for it: a style comes in sizes of its own, a toilet hung on the
 * wall is another shape, a dryer over the washing machine makes its cabinet taller… Each is worked out here, once: the
 * properties panel and the tools an AI agent designs with (see src/agent) both choose things this way.
 *
 * (Each changes the item it's given: call them in a recipe, or on a copy.)
 */
import { AROUND, BEDS, frameKinds, isPadded } from './beds'
import { setCorner, UPPER_CORNER } from './cabinets'
import { DRESSING, keepCorner } from './fitted'
import { HEATER } from './heater'
import { TRACK_HANG } from './lighting'
import { BACK_TO_WALL } from './magnet'
import { keepBack } from './project'
import { resized } from './sizes'
import type { Dim } from './sizes'
import { CEILING_CABINET } from './stacking'
import { STYLES, SYMBOL_MAP, tankBoxDepth, WASHER_BAY } from './symbols'
import { LEDGE_HEIGHT, LEDGE_RANGE, TANK_BOX, TANK_BOX_RANGE } from './symbols'
import type { MirrorShape, PlanSymbol } from './types'

/** Items with a choice of hinged or sliding doors, and which they have unless chosen. */
export const DOOR_DEFAULT: Record<string, 'hinged' | 'sliding'> = {
  shower: 'hinged',
  'shower-quadrant': 'sliding',
  wardrobe: 'hinged',
  'wardrobe-corner': 'hinged',
  window: 'hinged',
  'window-wide': 'hinged',
}

const tenth = (v: number) => Math.round(v * 10) / 10
const within = (v: number, [min, max]: readonly number[]) => Math.min(max, Math.max(min, v))

/** Its size changed, kept to what it comes in; one that stands against a wall, or hangs on it, keeps its back there. */
export function resizeItem(s: PlanSymbol, size: Partial<Record<Dim, number>>) {
  const next = resized(s, size)
  if (s.type === DRESSING && size.width !== undefined) keepCorner(s, next.width)
  if (size.depth !== undefined && !s.wall && (SYMBOL_MAP.get(s.type)?.wallMount || BACK_TO_WALL.has(s.type))) keepBack(s, next.depth)
  Object.assign(s, next)
}

/** Its style (one of STYLES), made as big as it usually is in it (a slim hood, a tall mantel one). */
export function chooseStyle(s: PlanSymbol, id: string) {
  const padded = isPadded(s)
  s.style = id
  const { height, width, depth } = STYLES[s.type]?.find((p) => p.id === id) ?? {}
  if (width) s.width = width
  if (depth) {
    if (SYMBOL_MAP.get(s.type)?.wallMount) keepBack(s, depth)
    s.depth = depth
  }
  if (height) s.height = height
  // A track hung on wires, at the height one usually hangs.
  if (s.type === 'track' && id === 'suspended' && s.elevation === undefined) s.elevation = TRACK_HANG
  // A bed's as much bigger as its padded sides are thick, or that much smaller without them: its mattress stays the same.
  if (BEDS.has(s.type)) {
    const by = Number(isPadded(s)) - Number(padded)
    if (by) resizeItem(s, { width: s.width + by * AROUND.width, depth: s.depth + by * AROUND.depth })
    if (!isPadded(s)) delete s.bed?.sides
    // (A frame of wood isn't padded, nor one in fabric made of planks.)
    if (s.bed?.frame && !frameKinds(id).some((k) => s.bed!.frame!.startsWith(`${k}:`))) delete s.bed.frame
    if (s.bed && !Object.keys(s.bed).length) delete s.bed
  }
  // An electric heater's as usual, and has no flue.
  if (s.type === HEATER && id === 'electric') {
    delete s.style
    delete s.flue
  }
}

// ---------------------------------------------------------------------------
// Toilets

/** A toilet's usual width and depth: with its own tank; its box and the bowl hung on it; hung, its tank in the wall. */
export const TOILET_SIZES = { floor: [40, 65], box: [60, 74], wall: [38, 54] }

/** As it's made now (and mounted), its back kept where it was. */
function reshape(s: PlanSymbol, [w, d]: number[]) {
  keepBack(s, d)
  s.width = w
  s.depth = d
}

const boxed = (s: PlanSymbol) => (s.tankBox === 'none' ? TOILET_SIZES.wall : [TOILET_SIZES.box[0], TOILET_SIZES.wall[1] + tankBoxDepth(s)])

/** With its own tank; or that concealed, the pan hung on the wall, or standing on the floor against it (back to wall). */
export function mountToilet(s: PlanSymbol, how: 'floor' | 'wall' | 'back') {
  if (how === 'floor') {
    delete s.mount
    delete s.tankBox
    delete s.panOnFloor
    reshape(s, TOILET_SIZES.floor)
    return
  }
  if (s.mount !== 'wall') reshape(s, boxed(s))
  s.mount = 'wall'
  if (how === 'back') s.panOnFloor = true
  else delete s.panOnFloor
}

/** Where a concealed tank is: in a box with a shelf on it, in one up to the ceiling, or in the wall. */
export function chooseTankBox(s: PlanSymbol, box: 'ledge' | 'full' | 'none') {
  const was = s.tankBox ?? 'ledge'
  if (box === 'ledge') delete s.tankBox
  else s.tankBox = box
  if ((was === 'none') !== (box === 'none')) reshape(s, boxed(s))
}

/** A deeper or shallower tank box: the toilet as much deeper, its bowl the same, its back where it was (on the wall). */
export function deepenTankBox(s: PlanSymbol, depth: number) {
  const next = within(tenth(depth), TANK_BOX_RANGE)
  const total = s.depth - tankBoxDepth(s) + next
  if (next === TANK_BOX) delete s.tankDepth
  else s.tankDepth = next
  keepBack(s, total)
  s.depth = total
}

/** How high a tank box's ledge comes up. */
export function raiseLedge(s: PlanSymbol, height: number) {
  const next = within(tenth(height), LEDGE_RANGE)
  if (next === LEDGE_HEIGHT) delete s.tankHeight
  else s.tankHeight = next
  return next
}

// ---------------------------------------------------------------------------
// Washing machines

/** A washer cabinet's shape: a column, side by side or beside a cupboard, wide enough for it. */
export function shapeWasherCabinet(s: PlanSymbol, shape: string) {
  if (shape === 'column') delete s.style
  else s.style = shape
  // Wide enough for two columns; one, as wide as one usually is.
  if (shape === 'side') s.width = Math.max(s.width, 130)
  else if (shape === 'cupboard') s.width = Math.max(s.width, 110)
  else if (s.width > 100) s.width = 70
}

/** A dryer with a washer cabinet's washing machine, or not. */
export function addDryer(s: PlanSymbol, on: boolean) {
  if (!on) return void delete s.dryer
  s.dryer = true
  // Tall enough for the dryer on the washer, and a cupboard over them.
  if (s.style !== 'side' && s.height < 200) s.height = 220
}

/** A washing machine under a vanity's top at one end (or none), with room for it: a bay beside the cabinet, deep and high enough. */
export function washerUnder(s: PlanSymbol, side: 'left' | 'right' | 'none') {
  if (side === 'none') return void delete s.washer
  s.washer = side
  const next = resized(s, { width: Math.max(s.width, WASHER_BAY + 60), depth: Math.max(s.depth, 55), height: Math.max(s.height, 90) })
  if (!s.wall) keepBack(s, next.depth)
  Object.assign(s, next)
}

// ---------------------------------------------------------------------------
// Kitchen units

/** A base unit as a narrow pull-out, or cupboards again: as wide as it was, or as near that as one comes. */
export function choosePullOut(s: PlanSymbol, on: boolean) {
  if (on) s.pullOut = true
  else delete s.pullOut
  Object.assign(s, resized(s, {}))
}

// ---------------------------------------------------------------------------
// Upper cabinets and mirrors

/** An upper cabinet straight, or an L into a corner; its back kept on the wall it's on. */
export function shapeUpper(s: PlanSymbol, corner: boolean) {
  const usual = SYMBOL_MAP.get(s.type)?.depth ?? 35
  if (corner === !!s.corner) return
  keepBack(s, corner ? UPPER_CORNER : usual)
  setCorner(s, corner, usual)
}

/** A mirror's shape. (One hung by itself: a round one's as high as it's wide.) */
export function shapeMirror(s: PlanSymbol, shape: MirrorShape) {
  if (shape === 'rect') delete s.mirrorShape
  else s.mirrorShape = shape
  if (s.type === 'wall-mirror' && shape === 'round') Object.assign(s, resized(s, { width: Math.min(s.width, s.height) }))
}

/**
 * An upper cabinet's run (see upperCabinets): just it, it up to the ceiling, it and another over it up to the ceiling,
 * or just a cabinet at the ceiling.
 */
export type UpperKind = 'upper' | 'tall' | 'both' | 'top'
export const upperKind = (s: PlanSymbol): UpperKind =>
  s.type !== 'wall-cabinet' ? 'upper' : s.ceilingCabinet === 'only' ? 'top' : s.ceilingCabinet === 'over' ? 'both' : s.toCeiling ? 'tall' : 'upper'

/**
 * Make an upper cabinet's run so. One alone at the ceiling is made as tall as one there usually is; an upper cabinet
 * from that, as tall as one usually is.
 */
export function setUpperKind(s: PlanSymbol, v: UpperKind) {
  const was = upperKind(s)
  delete s.toCeiling
  delete s.ceilingCabinet
  if (v === 'tall') s.toCeiling = true
  if (v === 'both') s.ceilingCabinet = 'over'
  if (v === 'top') s.ceilingCabinet = 'only'
  if (v === 'top' && was !== 'top') s.height = CEILING_CABINET
  if (v !== 'top' && was === 'top') s.height = SYMBOL_MAP.get(s.type)?.height ?? s.height
}
