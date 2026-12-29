import { t as tr } from '@/i18n'
import type { ReactNode, SVGProps } from 'react'
import { lightHex } from './lighting'
import type { PlanTheme } from './theme'
import type { CeilingStyle, MirrorShape, PlanSymbol } from './types'
import { tiledBasin, vanityBasin, wallSpout } from './vanity'
import {
  CORNER_SHOWERS,
  cutDoor,
  cutLine,
  doorRun,
  doorsOf,
  HALF_WALL_THICKNESS,
  headInModel,
  headOf,
  headPoint,
  ownWalls,
  showerFittings,
  showerGlass,
  slideOverlap,
  stretchBox,
  wayIn,
} from './shower'
import type { ColumnBox, GlassRun, ShowerDoors, ShowerSide, WallPoint, WayIn } from './shower'
import { toiletCabinet } from './toilet'
import { fanBuilt } from './fans'
import { dividedPanes, SASH_FACE, sashesIn, tiltOf } from './windows'
import { SPOT_INSIDES, SPOT_KINDS, spotBuilt, spotLike } from './spots'
import { AROUND, AT_HEAD, PAD, PADDED, paddedSides } from './beds'
import { flueOf, GAS_HEATERS, HEATER, HEATERS, isGas } from './heater'
import type { HeaterSize } from './heater'
import type { Outline, SpotChange } from './spots'
import { deskArm, deskSeat, upperArm } from './cabinets'
import { bowlsOf, DISPENSER, dispenserAt, gasHob, pullOutBuilt, sinkOpening } from './kitchen'
import type { PanelBuilt } from './panelling'
import { dressingBuilt, mediaBuilt } from './fitted'
import type { Fitted } from './fitted'

export type SymbolCategory =
  | 'Doors & Windows'
  | 'Lighting'
  | 'Ceilings'
  | 'Living'
  | 'Bedroom'
  | 'Kitchen'
  | 'Bathroom'
  | 'Electrical'
  | 'People'
  | 'Other'

/** How a light fixture is mounted and how it lights the room in 3D. */
export type FixtureKind =
  | 'spot'
  | 'profile'
  | 'track'
  | 'cove'
  | 'gap'
  | 'pendant'
  | 'linear-pendant'
  | 'chandelier'
  | 'ceiling'
  | 'wall'
  | 'switch'

export interface SymbolDef {
  type: string
  name: string
  category: SymbolCategory
  width: number
  depth: number
  height: number
  /** Door/window symbols snap into walls. */
  wall?: boolean
  /** Default height of the bottom of a wall opening above the floor (windows). */
  sill?: number
  /** Light fixtures and switches. */
  fixture?: FixtureKind
  /** Default height of the bottom above the floor (suspended and wall-mounted items). */
  elevation?: number
  /** Snaps flat against the inside of a wall (switches, wall lights). */
  wallMount?: boolean
  /** Library items that apply a gypsum ceiling style to a room instead of placing a symbol. */
  ceilingStyle?: CeilingStyle
  /** Doors whose leaves or panels can be opened and closed in 3D. */
  opens?: boolean
  /** Finishes the frame comes in (the first is the default). */
  frames?: FrameColor[]
  /** Other words it's found by in the library search. */
  keywords?: string
  /** Always floor to ceiling (columns): its height follows the floor's. */
  fullHeight?: boolean
  /** Hung from the ceiling slab (beams, gypsum boxes): its height is how far down it comes. */
  hangs?: boolean
  /** Not offered in the library (added from elsewhere, e.g. a room's settings). */
  hidden?: boolean
  /** What the `frames` choice is called (Frame, Color…). */
  frameLabel?: string
  /** Other library categories it's listed in as well (a washing machine: kitchens and bathrooms). */
  alsoIn?: SymbolCategory[]
  /**
   * In the library, another piece made a particular way (a half wall: a wall, low, with a shelf on top): it's added as
   * that piece (`of`), with these set.
   */
  preset?: { of: string; set: Partial<PlanSymbol> }
  /**
   * Draw the symbol centered at the origin: x ∈ [-w/2, w/2], y ∈ [-d/2, d/2]. `around`, for a straight shower: its
   * glass, round the columns on its lines, and those columns (for its head; see model/shower). For wall panelling: its
   * pieces, as they're built (see model/panelling). For a gas heater: how far its flue goes to the wall beside it.
   */
  render: (w: number, d: number, t: PlanTheme, sym?: PlanSymbol, around?: { glass?: GlassRun[]; columns?: ColumnBox[]; panel?: PanelBuilt; fitted?: Fitted; run?: number }) => ReactNode
}

/** Cabinets with optional glass doors and LED lighting inside; display cabinets have glass doors unless told otherwise. */
export const CABINETS = new Set(['display-cabinet', 'sideboard', 'coffee-corner'])
export const hasGlass = (sym: PlanSymbol) => sym.glass ?? sym.type === 'display-cabinet'

export interface ItemStyle {
  id: string
  name: string
  kind: 'Modern' | 'Classic' | 'Industrial'
  /** How tall the item usually is in this style (cm): it's made that tall when the style is picked. */
  height?: number
  /** And how wide and deep, where that's different too. */
  width?: number
  depth?: number
}

/** Pendant light styles; the first is the default. */
export const PENDANT_STYLES: ItemStyle[] = [
  { id: 'cone', name: 'Cone', kind: 'Industrial' },
  { id: 'dome', name: 'Dome', kind: 'Modern' },
  { id: 'globe', name: 'Glass globe', kind: 'Modern' },
  { id: 'ring', name: 'LED ring', kind: 'Modern' },
  { id: 'cluster', name: 'Cluster of globes', kind: 'Modern' },
  { id: 'drum', name: 'Fabric drum', kind: 'Classic' },
  { id: 'lantern', name: 'Lantern', kind: 'Classic' },
  { id: 'bell', name: 'Glass bell', kind: 'Classic' },
]

export const CHANDELIER_STYLES: ItemStyle[] = [
  { id: 'classic', name: 'Classic arms', kind: 'Classic' },
  { id: 'crystal', name: 'Crystal tiers', kind: 'Classic' },
  { id: 'led-rings', name: 'LED rings', kind: 'Modern' },
  { id: 'led-tilted', name: 'Tilted LED rings', kind: 'Modern' },
  { id: 'led-cascade', name: 'LED cascade', kind: 'Modern' },
  { id: 'sputnik', name: 'Sputnik', kind: 'Modern' },
]

export const COFFEE_STYLES: ItemStyle[] = [
  { id: 'classic', name: 'Classic wood', kind: 'Classic' },
  { id: 'modern', name: 'Modern niche', kind: 'Modern' },
  { id: 'industrial', name: 'Industrial shelves', kind: 'Industrial' },
  { id: 'cart', name: 'Bar cart', kind: 'Classic' },
]

/** Bathroom vanities: how the cabinet looks (its basin is chosen apart, see `basin`). */
export const VANITY_STYLES: ItemStyle[] = [
  { id: 'drawers', name: 'Drawers', kind: 'Modern' },
  { id: 'handleless', name: 'Handleless', kind: 'Modern' },
  { id: 'fluted', name: 'Fluted', kind: 'Modern' },
  { id: 'curved', name: 'Rounded ends', kind: 'Modern' },
  { id: 'shaker', name: 'Shaker doors', kind: 'Classic' },
  { id: 'open', name: 'Open shelf', kind: 'Industrial' },
  // Built of blocks, finished like the wall behind (porcelain, tiles…), with a stone top (or its top tiled too, a basin
  // of the same tiles sunk into it).
  { id: 'tiled', name: 'Built in, tiled', kind: 'Modern' },
]

/** Finishes bathroom vanities come in. */
export const VANITY_FINISHES: FrameColor[] = [
  { name: 'White', hex: '#f4f3ef' },
  { name: 'Oak', hex: '#c19a6b' },
  { name: 'Walnut', hex: '#6e4b33' },
  { name: 'Grey', hex: '#8d8f91' },
  { name: 'Sage', hex: '#93a28a' },
  { name: 'Black', hex: '#2c2c2e' },
]

/** Range hood styles: under a chimney up to the ceiling (against a wall or over an island), or built in. */
export const HOOD_STYLES: ItemStyle[] = [
  { id: 'pyramid', name: 'Pyramid chimney', kind: 'Modern', height: 45 },
  { id: 'box', name: 'Slim chimney', kind: 'Modern', height: 8 },
  { id: 'glass', name: 'Angled glass', kind: 'Modern', height: 40 },
  { id: 'built-in', name: 'Under a cabinet', kind: 'Modern', height: 15 },
  { id: 'island', name: 'Island', kind: 'Modern', height: 45 },
  { id: 'mantel', name: 'Mantel', kind: 'Classic', height: 60 },
]

export const HOOD_FINISHES: FrameColor[] = [
  { name: 'Steel', hex: '#c9ccd0' },
  { name: 'Black', hex: '#2c2c2e' },
  { name: 'White', hex: '#f4f3ef' },
  { name: 'Cream', hex: '#ece4d4' },
]

/** Dishwasher fronts: a panel like the kitchen's doors (built in), or the machine's own steel or black. */
export const DISHWASHER_FRONTS: FrameColor[] = [
  { name: 'Built in', hex: '#f4f3ef' },
  { name: 'Steel', hex: '#c9ccd0' },
  { name: 'Black', hex: '#2c2c2e' },
]

/** Where a kitchen island's stools go along its seating side (x, cm from its middle), one per 55 cm or so. */
export function islandStools(w: number) {
  const n = Math.max(1, Math.floor((w - 20) / 55))
  return Array.from({ length: n }, (_, i) => -w / 2 + (w * (i + 0.5)) / n)
}

/** How far a kitchen island's top overhangs its cabinets on the seating side (cm). */
export const islandOverhang = (d: number) => Math.min(30, d * 0.3)

/** A 16:9 TV with this screen size (its diagonal, in inches): its width and height in cm, with a slim bezel. */
export function tvSize(inches: number) {
  const d = inches * 2.54
  return { width: Math.round((d * 0.8716 + 2) * 10) / 10, height: Math.round((d * 0.4903 + 2) * 10) / 10 }
}

/** A TV's screen size in inches, from its width. */
export const tvInches = (width: number) => Math.round((width - 2) / (2.54 * 0.8716))

/** Washing machines: front loading, under a worktop, with a dryer stacked on it, or top loading. */
export const WASHER_STYLES: ItemStyle[] = [
  { id: 'front', name: 'Front loading', kind: 'Modern', height: 85 },
  { id: 'built-in', name: 'Under the worktop', kind: 'Modern', height: 90 },
  { id: 'stacked', name: 'With a dryer on top', kind: 'Modern', height: 170 },
  { id: 'top', name: 'Top loading', kind: 'Classic', height: 90 },
]

export const WASHER_FINISHES: FrameColor[] = [
  { name: 'White', hex: '#f4f4f2' },
  { name: 'Silver', hex: '#c9ccd0' },
  { name: 'Black', hex: '#2c2c2e' },
]

/** A worktop: polished marble, engineered quartz, granite, a wooden block or concrete, in a color. */
export interface Worktop {
  id: string
  name: string
  kind: 'marble' | 'quartz' | 'granite' | 'wood' | 'concrete'
  color: string
  /** Marble's veins. */
  vein?: string
}

export const WORKTOPS: Worktop[] = [
  { id: 'carrara', name: 'Carrara marble', kind: 'marble', color: '#eeede9', vein: '#8f8d88' },
  { id: 'calacatta', name: 'Calacatta marble', kind: 'marble', color: '#f5f1e9', vein: '#a9864c' },
  { id: 'galala', name: 'Galala marble', kind: 'marble', color: '#e9dcc2', vein: '#b49a74' },
  { id: 'nero', name: 'Nero Marquina', kind: 'marble', color: '#202023', vein: '#e6e6e6' },
  { id: 'emperador', name: 'Emperador', kind: 'marble', color: '#6b4a35', vein: '#dcc6a6' },
  { id: 'quartz-white', name: 'White quartz', kind: 'quartz', color: '#f1f0ec' },
  { id: 'quartz-grey', name: 'Grey quartz', kind: 'quartz', color: '#a09f9b' },
  { id: 'quartz-black', name: 'Black quartz', kind: 'quartz', color: '#2b2b2d' },
  { id: 'granite-black', name: 'Black granite', kind: 'granite', color: '#2a2a2c' },
  { id: 'granite-grey', name: 'Grey granite', kind: 'granite', color: '#9a958e' },
  { id: 'oak', name: 'Oak block', kind: 'wood', color: '#c39b6c' },
  { id: 'walnut', name: 'Walnut block', kind: 'wood', color: '#6e4b33' },
  { id: 'concrete', name: 'Concrete', kind: 'concrete', color: '#b9b3a8' },
]

export const worktopOf = (sym: Pick<PlanSymbol, 'top'>) => WORKTOPS.find((w) => w.id === sym.top) ?? WORKTOPS[0]

/** Items with a worktop to choose: kitchen units, islands, a washing machine under the worktop, a vanity's stone top. */
export function hasWorktop(sym: PlanSymbol) {
  switch (sym.type) {
    case 'counter':
    case 'kitchen-sink':
    case 'stove':
    case 'dishwasher':
    case 'kitchen-island':
    case 'kitchen-corner':
      return true
    case 'washing-machine':
      return styleOf(sym) === 'built-in'
    case 'bath-vanity': {
      // A stone top: under bowls on it, round sinks under it, over a washing machine; none with its top tiled.
      const basin = vanityBasin(sym)
      return basin === 'vessel' || basin === 'undermount' || (basin === 'integrated' && !!vanitySinks(sym).washer)
    }
    case 'shower-bench':
      return styleOf(sym) !== 'fold-down'
  }
  return false
}

/** Towel colors. */
export const TOWELS: FrameColor[] = [
  { name: 'White', hex: '#f4f2ee' },
  { name: 'Grey', hex: '#9a9c9e' },
  { name: 'Sage', hex: '#9fae98' },
  { name: 'Sand', hex: '#d8c3a5' },
  { name: 'Navy', hex: '#34435e' },
]

/** The bay a washing machine stands in under a vanity's top (cm), and the room a vanity needs besides, for a sink. */
export const WASHER_BAY = 64
const BESIDE_WASHER = 40

/**
 * A bathroom vanity's layout, left to right as seen from the front: a washing machine's bay at one end (if it has one
 * and is wide enough), the cabinet along the rest of it (x0 to x1), and its sinks on that (two only if it's wide), in
 * the middle or to one side, and their size (cm).
 */
export function vanitySinks(sym: Pick<PlanSymbol, 'width' | 'depth' | 'sinks' | 'sinkAt' | 'washer' | 'style'>) {
  const w = sym.width
  // (A built-in, tiled one has no bay for one.)
  const washer = sym.washer && sym.style !== 'tiled' && w >= WASHER_BAY + BESIDE_WASHER ? sym.washer : undefined
  const x0 = washer === 'left' ? -w / 2 + WASHER_BAY : -w / 2
  const x1 = washer === 'right' ? w / 2 - WASHER_BAY : w / 2
  const cw = x1 - x0
  const cx = (x0 + x1) / 2
  const n = sym.sinks === 2 && cw >= 110 ? 2 : 1
  const rx = Math.min((cw / n) * 0.32, 25)
  const off = n === 1 && sym.sinkAt ? Math.max(0, cw / 2 - rx - 10) * (sym.sinkAt === 'left' ? -1 : 1) : 0
  return { xs: n === 2 ? [cx - cw / 4, cx + cw / 4] : [cx + off], rx, rz: Math.min(sym.depth * 0.3, 17), z: 2, washer, x0, x1 }
}

/** How far out from a vanity its towel rail is (cm), to the middle of its bar, and how far under its top's surface. */
const VANITY_RAIL = { out: 6, under: 10 }

/**
 * A vanity's towel rail, in its frame: its bar's middle (x, z, and y up from the floor), how long it is between its two
 * posts, which way it runs, and how far out from the cabinet's side or front it is. Its posts are at the ends of that
 * side, or of the cabinet's front (beside a washing machine), short of any rounded corner. None if it has none.
 */
export function vanityRail(sym: PlanSymbol) {
  const on = sym.towelRail?.on
  if (!on) return null
  const { width: w, depth: d } = sym
  const s = vanitySinks(sym)
  const style = styleOf(sym)
  const round = style === 'curved' ? Math.min(d * 0.45, 22, w / 4) : 0
  const y = sym.height - VANITY_RAIL.under
  const towel = sym.towelRail?.towel !== false
  if (on === 'front') {
    // (An open frame's, from leg to leg.)
    const in_ = Math.max(round, style === 'open' ? 1.25 : 5)
    return { on, x: (s.x0 + s.x1) / 2, y, z: d / 2 + VANITY_RAIL.out - 1, len: s.x1 - s.x0 - 2 * in_, out: VANITY_RAIL.out, towel }
  }
  const [z0, z1] = [-d / 2 + 1.25, d / 2 - 3.25 - round]
  return { on, x: (on === 'left' ? -1 : 1) * (w / 2 + VANITY_RAIL.out), y, z: (z0 + z1) / 2, len: z1 - z0, out: VANITY_RAIL.out, towel }
}

/**
 * A vanity's mirror light (with its light on): as chosen, or behind a mirror and under a mirror cabinet; none with nothing
 * above it.
 */
export function vanityLight(sym: PlanSymbol): 'back' | 'front' | 'bar' | 'under' | 'none' {
  const above = sym.mirror ?? 'cabinet'
  const l = sym.mirrorLight
  if (above === 'none' || l === 'none') return 'none'
  if (above === 'cabinet') return l === 'back' ? 'back' : 'under'
  // (No room for a bar over a mirror up to the ceiling.)
  return l === 'front' || (l === 'bar' && sym.mirrorSize !== 'ceiling') ? l : 'back'
}

/** Whether a vanity's lit under the unit too: if it's chosen, or its light has no mirror to be on. */
export const vanityUnderlit = (sym: PlanSymbol) => !!sym.led && (!!sym.underLight || (sym.mirror ?? 'cabinet') === 'none')

/** Mirror shapes that come one over each basin (on a double vanity), rather than one across it. */
const EACH_BASIN: MirrorShape[] = ['round', 'oval', 'arch', 'pill']

/**
 * What hangs on the wall over a vanity, in its frame (x across, y up from the floor, each a box from x - w/2 to x + w/2
 * and from y up h): its mirror cabinet, or its mirrors (one across it, or one over each basin for the shapes that come
 * so), over its sinks; and their shape.
 */
export function vanityMirrors(sym: PlanSymbol, ceilingH?: number): { x: number; y: number; w: number; h: number; shape: MirrorShape }[] {
  const all = mirrorsOver(sym, ceilingH)
  if (ceilingH === undefined || !Number.isFinite(ceilingH)) return all
  // None goes up into a lowered ceiling: a round one gets smaller, the others shorter.
  return all.map((m) => {
    const most = Math.max(20, ceilingH - 0.5 - m.y)
    if (m.h <= most) return m
    return m.shape === 'round' ? { ...m, w: most, h: most } : { ...m, h: most }
  })
}

type Hung = { x: number; y: number; w: number; h: number; shape: MirrorShape }

/** A vanity's mirrors moved along the wall together as they've been, as far as its ends (wider than it, over its middle). */
function shifted(sym: PlanSymbol, list: Hung[]): Hung[] {
  if (sym.mirrorShift === undefined && sym.mirrorWidth === undefined) return list
  const a = Math.min(...list.map((m) => m.x - m.w / 2))
  const b = Math.max(...list.map((m) => m.x + m.w / 2))
  const within = (by: number) => Math.max(-sym.width / 2 - a, Math.min(sym.width / 2 - b, by))
  const by = b - a >= sym.width ? -(a + b) / 2 : within(within(0) + (sym.mirrorShift ?? 0))
  return by ? list.map((m) => ({ ...m, x: m.x + by })) : list
}

function mirrorsOver(sym: PlanSymbol, ceilingH?: number): Hung[] {
  const above = sym.mirror ?? 'cabinet'
  if (above === 'none') return []
  const own = sym.mirrorWidth
  // Over its sinks; a tiled basin's, over its faucets.
  const sinks = vanitySinks(sym)
  const s = vanityBasin(sym) === 'tiled' ? { ...sinks, xs: tiledBasin(sym).faucets } : sinks
  const cw = s.x1 - s.x0
  const size = above === 'plain' ? sym.mirrorSize : undefined
  // A tall one comes down nearer the top and goes up to about a door's height; one to the ceiling (`ceilingH` high
  // over it: a usual one's if not known) comes down as far, and goes up to it. Clear of faucets built into the wall
  // under it.
  const low = size === 'tall' || size === 'ceiling'
  const bottom = Math.max(sym.height + (above === 'cabinet' ? 30 : low ? 15 : 25), sym.faucetOn === 'wall' ? sym.height + wallSpout(sym) + 7 : 0)
  const roof = ceilingH !== undefined && Number.isFinite(ceilingH) ? ceilingH : 250
  const tall = size === 'ceiling' ? Math.max(20, roof - 0.5 - bottom) : Math.max(90, 215 - bottom)
  if (above === 'cabinet') return shifted(sym, [{ x: (s.x0 + s.x1) / 2, y: bottom, w: own ?? cw, h: 70, shape: 'rect' }])
  const shape = sym.mirrorShape ?? 'rect'
  const each = cw / s.xs.length
  const big = size === 'big'
  if (EACH_BASIN.includes(shape)) {
    // A round one can't be tall: tall or big, it's a bigger circle.
    // As wide as it's made: one over each of two sinks, no wider than there's room for.
    const as = own && (s.xs.length > 1 ? Math.min(own, each - 2) : own)
    const d = as ?? (size ? Math.min(each - 8, 90) : Math.min(each - 12, 70))
    const [usual, h] =
      shape === 'round' ? [d, d]
      : shape === 'oval' ? [Math.min(each * (big ? 0.75 : 0.62), big ? 75 : 60), big ? 105 : low ? tall : 85]
      : shape === 'arch' ? [Math.min(each * (big ? 0.85 : 0.72), big ? 90 : 70), big ? 115 : low ? tall : 95]
      : [Math.min(each * (big ? 0.68 : 0.55), big ? 68 : 55), big ? 115 : low ? tall : 95]
    return shifted(sym, s.xs.map((x) => ({ x, y: bottom, w: as ?? usual, h, shape })))
  }
  // One across: over the sink (or the two), within the cabinet; a big one all across it, one to the ceiling as wide.
  const w = own ?? (big ? Math.min(cw - 2, 200) : size === 'ceiling' ? Math.min(cw - 2, 240) : s.xs.length === 2 ? Math.min(cw - 6, 150) : Math.min(cw - 6, 100))
  const x = Math.min(s.x1 - w / 2, Math.max(s.x0 + w / 2, s.xs.reduce((a, b) => a + b, 0) / s.xs.length))
  return shifted(sym, [{ x, y: bottom, w, h: big ? 100 : low ? tall : 80, shape }])
}

/** A bathroom's shelf cabinet: open all the way up, or its lower half behind a door (see model/bathShelf). */
export const BATH_SHELF_STYLES: ItemStyle[] = [
  { id: 'open', name: 'Open shelves', kind: 'Modern' },
  { id: 'half', name: 'Half with a door', kind: 'Modern' },
]

/** Water heaters: an electric tank, or gas (see model/heater); 50 litres, or 10 litres a minute, to start with. */
const sized = ({ width, depth, height }: HeaterSize) => ({ width, depth, height })
export const HEATER_KINDS: ItemStyle[] = [
  { id: 'electric', name: 'Electric', kind: 'Modern', ...sized(HEATERS[2]) },
  { id: 'gas', name: 'Gas', kind: 'Modern', ...sized(GAS_HEATERS[1]) },
]

export const DRESSING_STYLES: ItemStyle[] = [
  { id: 'classic', name: 'Framed mirror', kind: 'Classic' },
  { id: 'round', name: 'Round mirror', kind: 'Modern' },
  { id: 'hollywood', name: 'Hollywood bulbs', kind: 'Modern' },
]

/**
 * Shower benches: built against the wall (or across a corner) and finished like it with a stone top, from the floor or
 * floating (see `floating`), or folding down.
 */
export const BENCH_STYLES: ItemStyle[] = [
  { id: 'built-in', name: 'Built-in bench', kind: 'Modern' },
  { id: 'corner', name: 'Corner seat', kind: 'Modern' },
  { id: 'fold-down', name: 'Fold-down seat', kind: 'Classic' },
]

/**
 * Wooden doors' styles: the leaf (raised or recessed panels, flush, glazed) in a frame with architraves; flush to a
 * slim frame; or frameless, flush to the wall: painted like it, or integrated, clad like it (see doorFit).
 */
const DOOR_STYLES: ItemStyle[] = [
  { id: 'panels', name: 'Raised panels', kind: 'Classic' },
  { id: 'recessed', name: 'Recessed panels', kind: 'Classic' },
  { id: 'flush', name: 'Flush', kind: 'Modern' },
  { id: 'glazed', name: 'Glazed', kind: 'Modern' },
  { id: 'flush-frame', name: 'Flush to its frame', kind: 'Modern' },
  { id: 'flush-wall', name: 'Flush to the wall', kind: 'Modern' },
  { id: 'integrated', name: 'Integrated panel', kind: 'Modern' },
]

/** Wooden doors' finishes: the light oak they've always been, painted or stained. */
export const DOOR_FINISHES: FrameColor[] = [
  { name: 'Light oak', hex: '#d6c3a5' },
  { name: 'White', hex: '#f4f3ef' },
  { name: 'Oak', hex: '#c19a6b' },
  { name: 'Walnut', hex: '#6e4b33' },
  { name: 'Grey', hex: '#8d8f91' },
  { name: 'Black', hex: '#2c2c2e' },
]

/**
 * Doors sliding on the wall, on its room side: a barn door hung from a rail on show; one on a concealed track (behind the
 * top of its panel); or on a track in the ceiling, its panel up to it.
 */
const WALL_SLIDER_STYLES: ItemStyle[] = [
  { id: 'barn', name: 'Barn door', kind: 'Industrial' },
  { id: 'concealed', name: 'Concealed track', kind: 'Modern' },
  { id: 'ceiling', name: 'Track in the ceiling', kind: 'Modern' },
]

/** Sliding doors' finishes: the dark barn wood they've always been, and a wooden door's. */
const SLIDER_FINISHES: FrameColor[] = [{ name: 'Barn wood', hex: '#6f4e37' }, ...DOOR_FINISHES]

/**
 * How a magnetic track's installed: on the ceiling; set into it, with a trim round it or plastered in (trimless); or
 * hung below it on wires.
 */
const TRACK_STYLES: ItemStyle[] = [
  { id: 'surface', name: 'Surface-mounted', kind: 'Modern' },
  { id: 'recessed', name: 'Recessed', kind: 'Modern' },
  { id: 'trimless', name: 'Trimless', kind: 'Modern' },
  { id: 'suspended', name: 'Suspended', kind: 'Modern' },
]

/** Wall lights; the first is the one they've always been. */
const WALL_LIGHT_STYLES: ItemStyle[] = [
  { id: 'half', name: 'Half round', kind: 'Modern', width: 30, depth: 15, height: 25 },
  { id: 'globe', name: 'Glass globe', kind: 'Modern', width: 12, depth: 14, height: 12 },
  { id: 'updown', name: 'Up and down', kind: 'Modern', width: 9, depth: 11, height: 20 },
  { id: 'reading', name: 'Reading arm', kind: 'Modern', width: 9, depth: 28, height: 16 },
  { id: 'bar', name: 'Linear bar', kind: 'Modern', width: 45, depth: 8, height: 8 },
  { id: 'shade', name: 'Fabric shade', kind: 'Classic', width: 18, depth: 20, height: 28 },
]

/** What a wall light's metal comes in: as it's always been first. */
const WALL_LIGHT_METALS: FrameColor[] = [
  { name: 'Black', hex: '#27272a' },
  { name: 'Brass (gold)', hex: '#b08d57', metal: true },
  { name: 'White', hex: '#f4f4f5' },
  { name: 'Silver', hex: '#c4c7cc', metal: true },
]

/** Nightstands; the first is the one they've always been. */
const NIGHTSTAND_STYLES: ItemStyle[] = [
  { id: 'legs', name: 'On legs', kind: 'Classic' },
  { id: 'floating', name: 'Floating, with drawers', kind: 'Modern' },
  { id: 'rounded', name: 'Floating, a rounded corner', kind: 'Modern' },
  { id: 'shelf', name: 'Floating shelf', kind: 'Modern' },
  { id: 'pedestal', name: 'Round pedestal', kind: 'Modern' },
  { id: 'cube', name: 'Cube', kind: 'Modern' },
  { id: 'slatted', name: 'Slatted front', kind: 'Modern' },
]

/** Beds, by what's under them; the first is the one they've always been. */
const BED_STYLES: ItemStyle[] = [
  { id: 'rails', name: 'Wooden rails on legs', kind: 'Classic' },
  { id: 'platform', name: 'Platform', kind: 'Modern' },
  { id: 'upholstered', name: 'Upholstered base', kind: 'Modern' },
  { id: PADDED, name: 'Padded sides', kind: 'Modern' },
]

/** Items that come in styles, and theirs (the first is the default). */
export const STYLES: Record<string, ItemStyle[]> = {
  spot: SPOT_KINDS.map(({ id, name }) => ({ id, name, kind: 'Modern' })),
  track: TRACK_STYLES,
  door: DOOR_STYLES,
  'door-double': DOOR_STYLES,
  'door-barn': WALL_SLIDER_STYLES,
  pendant: PENDANT_STYLES,
  chandelier: CHANDELIER_STYLES,
  'coffee-corner': COFFEE_STYLES,
  'dressing-table': DRESSING_STYLES,
  'bath-vanity': VANITY_STYLES,
  'bath-shelf': BATH_SHELF_STYLES,
  'range-hood': HOOD_STYLES,
  'washing-machine': WASHER_STYLES,
  'shower-bench': BENCH_STYLES,
  [HEATER]: HEATER_KINDS,
  'wall-light': WALL_LIGHT_STYLES,
  nightstand: NIGHTSTAND_STYLES,
  'bed-double': BED_STYLES,
  'bed-single': BED_STYLES,
}

/** A dressing table's mirror: how wide and high, round or not, and the bottom of it above the table top (cm). */
export function vanityMirror(sym: PlanSymbol) {
  const style = styleOf(sym)
  if (style === 'round') {
    const r = Math.min(sym.width * 0.32, 38)
    return { round: true, w: r * 2, h: r * 2, bottom: 8 }
  }
  return { round: false, w: Math.min(sym.width * (style === 'hollywood' ? 0.8 : 0.7), 110), h: style === 'hollywood' ? 72 : 80, bottom: 2 }
}

export const styleOf = (sym: PlanSymbol) => sym.style ?? STYLES[sym.type]?.[0].id

/** A corner wardrobe's depth: a standard 60 cm, less if it's small. */
export const cornerArm = (w: number, d: number) => Math.min(60, w * 0.45, d * 0.45)

/**
 * A wardrobe's doors seen from above, along its front from x0 to x1 at y: door divisions for hinged doors, two
 * staggered tracks for sliding ones (`flip` draws them on the other side of the line, for the corner one's side run).
 */
function wardrobeFront(k: ReturnType<typeof kit>, x0: number, x1: number, y: number, sym?: PlanSymbol, flip = false) {
  const span = x1 - x0
  const s = flip ? -1 : 1
  if (sym?.doors === 'sliding') {
    const n = span > 220 ? 3 : 2
    const pw = span / n + 2
    return (
      <>
        {Array.from({ length: n }, (_, i) => {
          const a = x0 + ((span - pw) * i) / (n - 1)
          const yy = y - s * (i % 2 ? 2.5 : 5)
          return <line key={i} x1={a} y1={yy} x2={a + pw} y2={yy} {...k.line} />
        })}
      </>
    )
  }
  const n = Math.max(1, Math.round(span / 55))
  return (
    <>
      {Array.from({ length: n - 1 }, (_, i) => {
        const x = x0 + (span * (i + 1)) / n
        return <line key={i} x1={x} y1={y} x2={x} y2={y - s * 12} {...k.line} />
      })}
      {sym?.glass && <line x1={x0 + 3} y1={y - s * 2.5} x2={x1 - 3} y2={y - s * 2.5} {...k.thin} />}
    </>
  )
}

export interface FrameColor {
  name: string
  hex: string
  /** Shiny metal (anodised aluminium, brushed brass…) rather than a painted finish. */
  metal?: boolean
}

/** A spotlight's frame comes in what it can be inside, too. */
export const SPOT_FRAMES: FrameColor[] = SPOT_INSIDES

export const TRACK_FRAMES: FrameColor[] = [
  { name: 'Black', hex: '#232326' },
  { name: 'White', hex: '#f4f4f5' },
]

export const ALU_FRAMES: FrameColor[] = [
  { name: 'Silver', hex: '#b8bcc2', metal: true },
  { name: 'White', hex: '#f1f1ef' },
  { name: 'Black', hex: '#232326' },
  { name: 'Anthracite', hex: '#4a4d52' },
  { name: 'Bronze', hex: '#5b4633', metal: true },
  { name: 'Champagne', hex: '#c8b28e', metal: true },
]

/** Windows': plain white unless chosen, or aluminium's. */
const WINDOW_FRAMES: FrameColor[] = [{ name: 'White', hex: '#f5f5f4' }, ...ALU_FRAMES.filter((f) => f.name !== 'White')]

/** The least a window's width can be for a fan in one pane and another beside it that opens (cm). */
const FAN_AND_SASH = 50

/**
 * A window's sashes: how many, and how they open: hinged (out of the room, or into it: see model/windows) or sliding (two on two
 * tracks; four across a wide one, the middle two sliding apart). With an extractor fan in one (the first or the last,
 * `fan`), that one stays still and there's always another beside it, unless the window's too narrow for two. In a window
 * divided in height, these are the panes over its rail: hinged, and two if there's room (see model/windows).
 */
export function windowSashes(sym: Pick<PlanSymbol, 'type' | 'width' | 'doors' | 'fan' | 'divided'>): { sliding: boolean; n: number; fan?: number } {
  const w = sym.width
  const sliding = sym.doors === 'sliding' && !sym.divided
  const n = sliding ? (w > 280 ? 4 : 2) : w > 260 ? Math.round(w / 100) : sym.type === 'window-wide' || w >= 110 || ((sym.fan || sym.divided) && w >= FAN_AND_SASH) ? 2 : 1
  return sym.fan ? { sliding, n, fan: sym.fan === 'left' ? 0 : n - 1 } : { sliding, n }
}

/** Whether a window opens at all: one that's a single pane with a fan in it doesn't, nor one divided in height that's fixed over its rail and under it. */
export const windowOpens = (sym: Pick<PlanSymbol, 'type' | 'width' | 'doors' | 'fan' | 'divided'>) => {
  if (sym.divided && sym.divided.lower !== 'fixed') return true
  if (sym.divided?.upper === 'fixed') return false
  const { n, fan } = windowSashes(sym)
  return n > 1 || fan === undefined
}

/** A sliding window on the plan: its sashes on their two tracks. */
function slidingSashes(k: ReturnType<typeof kit>, w: number, d: number, n: number, fan?: number) {
  const pw = w / n
  return Array.from({ length: n }, (_, i) => {
    // (Of two, the one with a fan stays still, the other sliding over it.)
    const front = n === 2 ? i === (fan === 1 ? 0 : 1) : i === 1 || i === 2
    const y = front ? d * 0.14 : -d * 0.14
    return <line key={i} x1={-w / 2 + i * pw - (i ? 3 : 0)} y1={y} x2={-w / 2 + (i + 1) * pw + (i < n - 1 ? 3 : 0)} y2={y} {...k.line} />
  })
}

/**
 * A gas water heater, on the plan: its flat box, dashed as it's overhead, its two knobs on its front, its pipes down from
 * under it (hot, gas and cold), and its flue: back to the wall, along to the one beside it (`run` from its middle), or a
 * cross in it where it goes up through the ceiling.
 */
function gasHeater(k: ReturnType<typeof kit>, w: number, d: number, sym?: PlanSymbol, run?: number) {
  const flue = flueOf({ ...sym, type: HEATER, style: 'gas', width: w, depth: d, height: sym?.height ?? GAS_HEATERS[1].height }, 0, 1000, run)!
  const r = flue.d / 2
  const c = r * Math.SQRT1_2
  const over = { fillOpacity: 0.5, strokeDasharray: '6 4' }
  // Where it ends, along to one side.
  const end = (flue.run ?? 0) * (flue.to === 'left' ? -1 : 1)
  return (
    <>
      <rect x={-w / 2} y={-d / 2} width={w} height={d - 1.5} rx={1.5} {...k.s()} {...over} />
      {end !== 0 && <path d={`M0,${-r} H${end} V${r} H0`} {...k.s()} fillOpacity={0.5} />}
      {[-1, 1].map((s) => (
        <rect key={s} x={s * w * 0.2 - 2} y={d / 2 - 1.5} width={4} height={1.5} {...k.s()} />
      ))}
      {flue.to === 'wall' && <path d={`M${-r},${-d / 2} V0 M${r},${-d / 2} V0`} {...k.line} />}
      <circle cx={0} cy={0} r={r} {...k.s()} />
      {flue.to === 'ceiling' && <path d={`M${-c},${-c} L${c},${c} M${c},${-c} L${-c},${c}`} {...k.thin} />}
      {(['#dc2626', '#eab308', '#2563eb'] as const).map((color, i) => (
        <circle key={color} cx={(i - 1) * w * 0.34} cy={i === 1 ? d / 2 - 3.4 : 0} r={1.5} {...k.s(color)} />
      ))}
    </>
  )
}

/** A kitchen's base unit under its worktop; a pull-out's basket too, dashed: it's under there. */
function baseUnit(k: ReturnType<typeof kit>, t: PlanTheme, w: number, d: number, pullOut: boolean) {
  const { basket } = pullOutBuilt(w, d, 90)
  return (
    <>
      {k.box(w, d, 0, t.fill)}
      <line x1={-w / 2} y1={d / 2 - 4} x2={w / 2} y2={d / 2 - 4} {...k.thin} />
      {pullOut && <rect x={-basket.width / 2} y={basket.from} width={basket.width} height={basket.to - 2 - basket.from} rx={1} {...k.thin} strokeDasharray="4 3" />}
    </>
  )
}

/** A bed with padded sides, on the plan: its rails and headboard round the mattress, their seams across them, and its pillows. */
function paddedBed(k: ReturnType<typeof kit>, t: PlanTheme, w: number, d: number, sym: Parameters<typeof paddedSides>[0], pillows: 1 | 2) {
  const sides = paddedSides({ ...sym, width: w, depth: d })!
  const { width: mw, depth: md } = sides.mattress
  const top = -d / 2 + AT_HEAD
  const pw = mw / pillows
  const seams = [
    ...Array.from({ length: sides.along - 1 }, (_, i) => top + (md * (i + 1)) / sides.along).flatMap((y) => [`M${-w / 2},${y} h${PAD}`, `M${w / 2},${y} h${-PAD}`]),
    ...Array.from({ length: sides.across - 1 }, (_, i) => -w / 2 + (w * (i + 1)) / sides.across).map((x) => `M${x},${d / 2} v${-PAD}`),
  ]
  return (
    <>
      {k.box(w, d, 5)}
      <line x1={-w / 2} y1={top} x2={w / 2} y2={top} {...k.line} />
      {seams.length > 0 && <path d={seams.join(' ')} {...k.thin} />}
      <rect x={-mw / 2} y={top} width={mw} height={md} rx={3} {...k.s()} />
      {Array.from({ length: pillows }, (_, i) => (
        <rect key={i} x={-mw / 2 + pw * i + 4} y={top + 4} width={pw - 8} height={Math.min(30, md * 0.14)} rx={6} {...k.s(t.fill2)} />
      ))}
      <path d={`M${-mw / 2},${top + Math.min(52, md * 0.27)} H${mw / 2} V${top + md} H${-mw / 2} Z`} {...k.s(t.tint('#e0e7ff'))} />
    </>
  )
}

/**
 * An extractor fan in a window, on the plan, as wide and as deep as it is: a round one's ring on the room's side of the
 * glass, and its cowl narrowing outside it; a square one's face, its body through the window and its flaps outside.
 */
function windowFan(k: ReturnType<typeof kit>, w: number, sym?: PlanSymbol) {
  const fan = sym && fanBuilt({ ...sym, width: w })
  if (!fan) return null
  const { x, z, inside, outside } = fan
  const [r, b] = [fan.across / 2, fan.through / 2]
  const deep = inside - z
  return (
    <g data-fan={fan.kind}>
      {fan.kind === 'round' ? (
        <>
          <path d={`M${x - r},${z} L${x - r * 0.9},${z + (outside - z) * 0.35} L${x - r * 0.57},${outside} H${x + r * 0.57} L${x + r * 0.9},${z + (outside - z) * 0.35} L${x + r},${z} Z`} {...k.s()} />
          <path d={`M${x - r},${z} Q${x - r},${inside} ${x - r * 0.82},${inside} H${x + r * 0.82} Q${x + r},${inside} ${x + r},${z} Z`} {...k.s()} />
          <path d={`M${x - r * 0.72},${inside} V${z} M${x + r * 0.72},${inside} V${z}`} {...k.thin} />
        </>
      ) : (
        <>
          <rect x={x - b} y={outside} width={2 * b} height={z - outside} {...k.s()} />
          <line x1={x - b} y1={outside + 1} x2={x + b} y2={outside + 1} {...k.thin} />
          <rect x={x - r} y={z} width={2 * r} height={deep} rx={Math.min(1, deep / 2)} {...k.s()} />
          <line x1={x - r + 1.8} y1={inside - 0.9} x2={x + r - 1.8} y2={inside - 0.9} {...k.thin} />
        </>
      )}
    </g>
  )
}

/** Sashes that open into the room, on the plan: how far each reaches, and its way there (dashed). */
function sashesSwung(k: ReturnType<typeof kit>, w: number, sym?: PlanSymbol) {
  return sashesIn({ ...sym, width: w } as PlanSymbol).map((p) => {
    const wide = p.x1 - p.x0
    const [x, free, sweep] = p.hinge === 'left' ? [p.x0, p.x1, 0] : [p.x1, p.x0, 1]
    return <path key={x} data-swing="" d={`M${x},${SASH_FACE} V${SASH_FACE + wide} A${wide},${wide} 0 0 ${sweep} ${free},${SASH_FACE}`} {...k.thin} strokeDasharray="4 3" />
  })
}

/**
 * A window divided in height, on the plan: the posts between the panes over its rail, its fan, and (dashed) how far the
 * top of the sash under it tilts into the room.
 */
function dividedWindow(k: ReturnType<typeof kit>, w: number, d: number, sym: PlanSymbol) {
  const at = { ...sym, width: w }
  const [low, ...over] = dividedPanes(at)
  const tilt = tiltOf(at)
  return (
    <>
      {k.opening(w, d)}
      <rect x={-w / 2} y={-d / 2} width={w} height={d} {...k.s()} />
      <line x1={-w / 2} y1={0} x2={w / 2} y2={0} {...k.line} />
      {over.slice(1).map((p, i) => {
        const x = (over[i].x1 + p.x0) / 2
        return <line key={i} x1={x} y1={-d / 2} x2={x} y2={d / 2} {...k.line} />
      })}
      {tilt && <path data-tilt="" d={`M${low.x0},0 L${low.x0 + 1},${tilt.out} L${low.x1 - 1},${tilt.out} L${low.x1},0`} {...k.thin} strokeDasharray="4 3" />}
      {sashesSwung(k, w, at)}
      {windowFan(k, w, at)}
    </>
  )
}

export const CURTAIN_COLORS: FrameColor[] = [
  { name: 'Ivory', hex: '#efe9df' },
  { name: 'Linen', hex: '#d9cfbf' },
  { name: 'Sand', hex: '#c9b79c' },
  { name: 'Grey', hex: '#9ca3af' },
  { name: 'Charcoal', hex: '#4b5563' },
  { name: 'Navy', hex: '#1f2a44' },
  { name: 'Sage', hex: '#8a9a7b' },
  { name: 'Terracotta', hex: '#b4664a' },
]

export const BLIND_COLORS: FrameColor[] = [
  { name: 'White', hex: '#f4f4f2' },
  { name: 'Linen', hex: '#d9cfbf' },
  { name: 'Grey', hex: '#9ca3af' },
  { name: 'Charcoal', hex: '#3f4349' },
]

export type CurtainLayer = 'sheer' | 'blackout' | 'curtain'

/** A curtain's layers, from the window out: sheer, blackout, curtain (older plans had one fabric and maybe a sheer). */
export function curtainLayers(sym: PlanSymbol): CurtainLayer[] {
  const on = new Set<string>(sym.layers ?? [...(sym.sheer ? ['sheer'] : []), sym.fabric && sym.fabric !== 'screen' ? sym.fabric : 'curtain'])
  const out = (['sheer', 'blackout', 'curtain'] as const).filter((l) => on.has(l))
  return out.length ? out : ['curtain']
}

/** Curtains and blinds that are drawn shut as designed start shut in 3D (doors start open). */
export function startsShut(sym: PlanSymbol) {
  if (sym.type === 'curtain') return (sym.open ?? 0.7) <= 0.05
  if (sym.type === 'blind') return (sym.open ?? 0) <= 0.05
  // Shower doors are shut; so are a washer cabinet's, and windows. A pull-out's pushed in.
  if (sym.type === 'counter') return !!sym.pullOut
  if (sym.type === 'window' || sym.type === 'window-wide' || sym.type === 'shower' || CORNER_SHOWERS.has(sym.type) || sym.type === 'washer-cabinet') return true
  return false
}

/**
 * How far a curtain panel reaches from its end of the track, covering `span` when closed (half the track for a pair,
 * all of it for one opening to one side): gathered at the end when open.
 */
export function panelWidth(span: number, open: number) {
  const stack = Math.min(span, Math.max(14, span * 0.2))
  return stack + (span - stack) * (1 - open)
}

/** A curtain's panels: each its end of the track (-1 left, +1 right) and the width it covers closed. */
export function curtainPanels(sym: PlanSymbol, w: number): { end: -1 | 1; span: number }[] {
  if (sym.openSide === 'left') return [{ end: -1, span: w }]
  if (sym.openSide === 'right') return [{ end: 1, span: w }]
  return [
    { end: -1, span: w / 2 },
    { end: 1, span: w / 2 },
  ]
}

/** The frame finish an item has: one of its type's, or a custom color. Null for items without a frame choice. */
export function frameOf(sym: PlanSymbol): FrameColor | null {
  const frames = SYMBOL_MAP.get(sym.type)?.frames
  if (!frames) return null
  if (!sym.frame) return frames[0]
  return frames.find((f) => f.hex.toLowerCase() === sym.frame!.toLowerCase()) ?? { name: 'Custom', hex: sym.frame }
}

const glow = (sym?: PlanSymbol) => lightHex(sym?.light)

/**
 * A spotlight as plans show one: its frame (dashed round one that's plastered in, as there's none), its lamps, a cross
 * over it, and an arrow the way it's aimed.
 */
function spotGlyph(t: PlanTheme, sym?: PlanSymbol) {
  const k = kit(t)
  const { whole, lamps, frame, kind, tilt } = spotBuilt(sym ?? spotLike({}))
  const box = (o: Outline) => ({ x: o.x - o.a, y: o.y - o.b, width: o.a * 2, height: o.b * 2, rx: Math.min(o.r, o.a, o.b) })
  // (Small as they are, the cross can be made out from far off.)
  const [ax, ay] = [whole.a + 4, whole.b + 4]
  const dashed = { ...whole, a: whole.a + 1, b: whole.b + 1, r: whole.r + 1 }
  return (
    <>
      <rect {...box(frame ? whole : dashed)} {...k.s()} strokeWidth={kind === 'surface' ? 2 : 1.2} strokeDasharray={frame ? undefined : '2 2'} />
      <line x1={-ax} y1={0} x2={ax} y2={0} {...k.thin} />
      {(kind === 'linear' ? [0] : [...new Set(lamps.map((l) => l.mouth.x))]).map((x) => (
        <line key={x} x1={x} y1={-ay} x2={x} y2={ay} {...k.thin} />
      ))}
      {lamps.map(({ mouth }, i) => (
        <rect key={i} {...box(kind === 'pinhole' ? mouth : { ...mouth, a: mouth.a * 0.75, b: mouth.b * 0.75, r: mouth.r * 0.75 })} {...k.s(glow(sym))} strokeWidth={0.8} />
      ))}
      {tilt > 0 && <path d={`M-3,${ay} L0,${ay + 4} L3,${ay}`} {...k.line} />}
    </>
  )
}

/** A spotlight in the library: the usual one, or one made another way (placed, it's a `spot` like any other). */
function spotInLibrary(type: string, name: string, keywords: string, change: SpotChange): SymbolDef {
  const { width, depth, height, style, spot } = spotLike(change)
  return {
    type,
    name,
    keywords,
    category: 'Lighting',
    frames: SPOT_FRAMES,
    width,
    depth,
    height,
    fixture: 'spot',
    ...(type !== 'spot' && { preset: { of: 'spot', set: { ...(style && { style }), ...(spot && { spot }) } } }),
    render: (_w, _d, t, sym) => spotGlyph(t, sym),
  }
}

/** How many seats fit along a sofa run (about 65 cm each), so longer sofas get more cushions, not wider ones. */
export const seatsAlong = (len: number) => Math.max(1, Math.round(len / 65))
/** Chairs along one side of a table (about 60 cm each). */
export const chairsAlong = (len: number) => Math.max(1, Math.floor((len + 10) / 60))
/** Sizes that stay the same however long a sofa gets. */
export const SOFA = { arm: 20, back: 22, seat: 95 }
const AMBER = '#f59e0b'

/** What a person wears on top (their trousers go with it). */
export const OUTFITS: FrameColor[] = [
  { name: 'Denim', hex: '#4f6f9c' },
  { name: 'White', hex: '#ecebe6' },
  { name: 'Terracotta', hex: '#b5543f' },
  { name: 'Olive', hex: '#6b7a4b' },
  { name: 'Black', hex: '#2b2c2f' },
  { name: 'Mustard', hex: '#c8973b' },
]

/** Skin tones for people. */
export const SKIN_TONES: FrameColor[] = [
  { name: 'Fair', hex: '#f2cfb0' },
  { name: 'Light', hex: '#e2b48f' },
  { name: 'Medium', hex: '#c68c62' },
  { name: 'Tan', hex: '#a26a43' },
  { name: 'Deep', hex: '#6f452b' },
]

/** A person seen from above: standing (shoulders, head, toes), sitting (legs forward) or lying (head at the back). */
function personGlyph(w: number, d: number, t: PlanTheme, sym?: PlanSymbol) {
  const k = kit(t)
  const H = sym?.height ?? 175
  const head = H * 0.06
  const body = k.s(t.fill2)
  const skin = k.s(t.fill)
  const top = -d / 2
  if (sym?.pose === 'lie') {
    return (
      <>
        {[-1, 1].map((s) => (
          <rect key={s} x={s * w * 0.17 - w * 0.14} y={top + H * 0.46} width={w * 0.28} height={H * 0.5} rx={w * 0.12} {...body} />
        ))}
        <rect x={-w / 2} y={top + H * 0.15} width={w} height={H * 0.34} rx={w * 0.25} {...body} />
        <circle cx={0} cy={top + head * 1.1} r={head} {...skin} />
      </>
    )
  }
  if (sym?.pose === 'sit') {
    const cy = top + w * 0.25
    const knee = cy + H * 0.245
    return (
      <>
        {[-1, 1].map((s) => (
          <g key={s}>
            <rect x={s * w * 0.18 - w * 0.08} y={knee - 2} width={w * 0.16} height={Math.max(4, d / 2 - knee + 2)} rx={w * 0.06} {...skin} />
            <rect x={s * w * 0.18 - w * 0.14} y={cy} width={w * 0.28} height={knee - cy} rx={w * 0.12} {...body} />
          </g>
        ))}
        <ellipse cx={0} cy={cy} rx={w / 2} ry={w * 0.25} {...body} />
        <circle cx={0} cy={cy} r={head} {...skin} />
      </>
    )
  }
  const cy = top + w * 0.25
  return (
    <>
      {[-1, 1].map((s) => (
        <ellipse key={s} cx={s * w * 0.18} cy={d / 2 - H * 0.045} rx={w * 0.09} ry={H * 0.045} {...skin} />
      ))}
      <ellipse cx={0} cy={cy} rx={w / 2} ry={w * 0.25} {...body} />
      <circle cx={0} cy={cy + 1} r={head} {...skin} />
    </>
  )
}

/** Small ceiling-plan icon for the gypsum ceiling styles. */
function ceilingIcon(style: CeilingStyle, t: PlanTheme) {
  const k = kit(t)
  const hatch = t.dark ? '#52525b' : '#d4d4d8'
  const W = 120
  const H = 90
  const box = (inset: number, fill: string, dash?: string) => (
    <rect
      x={-W / 2 + inset}
      y={-H / 2 + inset}
      width={W - inset * 2}
      height={H - inset * 2}
      {...k.s(fill)}
      strokeDasharray={dash}
    />
  )
  const led = (inset: number) => (
    <rect
      x={-W / 2 + inset}
      y={-H / 2 + inset}
      width={W - inset * 2}
      height={H - inset * 2}
      fill="none"
      stroke={AMBER}
      strokeWidth={2}
      strokeDasharray="2 3"
      vectorEffect="non-scaling-stroke"
    />
  )
  return (
    <>
      {box(0, style === 'floating' ? t.fill : hatch)}
      {(style === 'tray' || style === 'cove' || style === 'stepped') && box(18, t.fill, '4 3')}
      {style === 'stepped' && box(30, t.fill, '4 3')}
      {style === 'cove' && led(14)}
      {style === 'floating' && (
        <>
          {box(16, hatch, '4 3')}
          {led(12)}
        </>
      )}
    </>
  )
}

/** Drawing helpers bound to a theme. */
/**
 * A shower's head on the plan, where it's been put (in the shower's own frame, as its flips mirror the drawing): an arm
 * out from its wall with the head on it, or a rain head over the middle (dashed: it's up at the ceiling).
 */
/**
 * A straight shower's door on the plan, on its stretch of glass: two panes on their tracks for a sliding one, or the
 * door's swing out of the shower from its hinge on the fixed pane (as in 3D).
 */
function showerDoor(
  k: ReturnType<typeof kit>,
  run: GlassRun,
  w: number,
  d: number,
  doors: ShowerDoors,
  parts: WayIn,
  sym?: Pick<PlanSymbol, 'halfWall' | 'hingeFar' | 'swingIn' | 'fixedAtEnd'>,
) {
  const onWall = !!sym?.halfWall
  // Drawn as on the front (u along x, out toward +y), then turned onto its side; on a half wall, along its middle (a
  // sliding door's outer pane outside it).
  const side = { front: `translate(0,${d / 2})`, back: `translate(0,${-d / 2}) rotate(180)`, right: `translate(${w / 2},0) rotate(-90)`, left: `translate(${-w / 2},0) rotate(90)` }[run.side]
  const mid = HALF_WALL_THICKNESS / 2
  const at = onWall && doors !== 'sliding' ? `${side} translate(0,${-mid})` : side
  const { u0, u1 } = run
  // Along the side (u, from the end its fixed glass starts at) to across the drawing: turned onto the back or right, it
  // runs the other way.
  const along = (u: number) => (sym?.fixedAtEnd ? u0 + u1 - u : u)
  const x = (u: number) => (run.side === 'front' || run.side === 'left' ? along(u) : -along(u))
  // The door (or the open way in) from d0 to d1, fixed glass before it and, if there's any, past it.
  const d0 = u0 + parts.fixed
  const d1 = d0 + parts.door
  const panes = parts.rest ? [[u0, d0], [d1, u1]] : [[u0, d0]]
  if (doors === 'walk-in') {
    // A walk-in: its glass panels (a double line, as glass is drawn), and the way in open beside them.
    return (
      <g transform={at}>
        {panes.flatMap(([p0, p1]) => [-1.6, 1.6].map((y) => <line key={`${p0}:${y}`} x1={x(p0)} y1={y} x2={x(p1)} y2={y} {...k.thin} />))}
      </g>
    )
  }
  if (doors === 'sliding') {
    const ov = slideOverlap(u1 - u0, parts.fixed)
    const fy = onWall ? -mid : -2
    const sy = onWall ? 2.5 : 1.5
    return (
      <g transform={at}>
        {panes.map(([p0, p1]) => (
          <line key={p0} x1={x(p0)} y1={fy} x2={x(p1)} y2={fy} {...k.line} />
        ))}
        <line x1={x(d0 - ov)} y1={sy} x2={x(parts.rest ? d1 + ov : d1)} y2={sy} {...k.line} />
      </g>
    )
  }
  // Hinged at one end, swinging out of the shower (or into it: drawn inside), its path dashed.
  const hinge = x(sym?.hingeFar ? d1 : d0)
  const free = x(sym?.hingeFar ? d0 : d1)
  const leaf = Math.abs(free - hinge)
  const out = sym?.swingIn ? -1 : 1
  return (
    <g transform={at}>
      <line x1={hinge} y1={0} x2={hinge} y2={out * leaf} {...k.thin} />
      <path d={`M${free},0 A${leaf},${leaf} 0 0 ${free > hinge === out > 0 ? 1 : 0} ${hinge},${out * leaf}`} {...k.thin} strokeDasharray="4 3" />
    </g>
  )
}

/**
 * A cut-corner shower's glass on the plan, in its own frame: its two fixed panels, and the door across the corner with
 * its swing out of the shower, or its panes on their two tracks.
 */
function cutCorner(k: ReturnType<typeof kit>, sym: PlanSymbol, w: number, d: number) {
  const { a, b, along, out, len } = cutLine(sym, 2)
  const line = (p: { x: number; y: number }, q: { x: number; y: number }) => <line x1={p.x} y1={p.y} x2={q.x} y2={q.y} {...k.line} />
  /** `u` along the cut, `v` out of the shower. */
  const at = (u: number, v = 0) => ({ x: a.x + along.x * u + out.x * v, y: a.y + along.y * u + out.y * v })
  const door = cutDoor(len, sym.doors)
  const [hinge, free] = sym.hingeFar ? [len, 0] : [0, len]
  const [open, shut] = [at(hinge, len), at(free)]
  return (
    <>
      {line({ x: -w / 2, y: a.y }, a)}
      {line({ x: b.x, y: -d / 2 }, b)}
      {door.fixed ? (
        <>
          {line(at(0), at(door.fixed))}
          {line(at(door.from, -3.5), at(len, -3.5))}
        </>
      ) : (
        <g data-door="">
          <line x1={at(hinge).x} y1={at(hinge).y} x2={open.x} y2={open.y} {...k.thin} />
          <path d={`M${shut.x},${shut.y} A${len},${len} 0 0 ${sym.hingeFar ? 0 : 1} ${open.x},${open.y}`} {...k.thin} strokeDasharray="4 3" />
        </g>
      )}
    </>
  )
}

function showerHeadMark(sym: PlanSymbol | undefined, w: number, d: number, t: PlanTheme, glass: ShowerSide[], columns: ColumnBox[] = []) {
  const place = sym ? headInModel(sym, headOf(sym, glass)) : { side: 'back' as const, at: 0.5 }
  const p = headPoint(place, w, d, sym?.type === 'shower' ? columns : [])
  const stroke = { stroke: t.ink, vectorEffect: 'non-scaling-stroke', fill: 'none' } as const
  // Its mixer (unless it's under the head), body jets and hand shower: where they've been put, or where they go (see
  // model/shower).
  const fittings = sym && showerFittingMarks(showerFittings(sym, glass, sym.type === 'shower' ? columns : []), place.side === 'ceiling' ? undefined : p, t)
  if (place.side === 'ceiling') {
    return (
      <g data-shower-head="">
        {headFace(sym, p, true, true, { ...stroke, strokeWidth: 1, strokeDasharray: '3 2' })}
        <circle cx={p.x} cy={p.y} r={2.5} fill={t.ink} />
        {fittings}
      </g>
    )
  }
  const tip = { x: p.x + p.nx * (sym?.headShape === 'classic' ? 14 : 22), y: p.y + p.ny * (sym?.headShape === 'classic' ? 14 : 22) }
  return (
    <g data-shower-head="">
      <line x1={p.x} y1={p.y} x2={tip.x} y2={tip.y} {...stroke} strokeWidth={1.4} />
      {headFace(sym, tip, false, p.ny !== 0, { ...stroke, strokeWidth: 1.2, fill: t.fill })}
      <circle cx={tip.x} cy={tip.y} r={2} fill={t.ink} />
      {fittings}
    </g>
  )
}

/** A shower head's face on the plan, its shape (from the ceiling a size bigger), centred at c. */
function headFace(sym: PlanSymbol | undefined, c: { x: number; y: number }, big: boolean, alongX: boolean, style: SVGProps<SVGElement>) {
  const s = big ? 2 : 1
  const rect = (rw: number, rh: number) => <rect x={c.x - rw / 2} y={c.y - rh / 2} width={rw} height={rh} {...(style as SVGProps<SVGRectElement>)} />
  if (sym?.headShape === 'square') return rect(14 * s, 14 * s)
  if (sym?.headShape === 'rectangle') return alongX ? rect(20 * s, 12 * s) : rect(12 * s, 20 * s)
  return <circle cx={c.x} cy={c.y} r={(sym?.headShape === 'classic' ? 4.5 : 7) * s} {...(style as SVGProps<SVGCircleElement>)} />
}

/**
 * A shower's mixer (a little plate on its wall, unless it's under the head on the wall, `head`), body jets (dots) and
 * hand shower (its holder and handset) on its walls (see showerFittings).
 */
function showerFittingMarks(spots: { mixer?: WallPoint; jets: WallPoint[]; hand?: WallPoint }, head: WallPoint | undefined, t: PlanTheme) {
  const { mixer, hand } = spots
  const apart = mixer && (!head || Math.hypot(mixer.x - head.x, mixer.y - head.y) > 0.5)
  return (
    <>
      {mixer && apart && (
        <rect
          x={mixer.ny !== 0 ? mixer.x - 6 : mixer.nx > 0 ? mixer.x : mixer.x - 3}
          y={mixer.ny !== 0 ? (mixer.ny > 0 ? mixer.y : mixer.y - 3) : mixer.y - 6}
          width={mixer.ny !== 0 ? 12 : 3}
          height={mixer.ny !== 0 ? 3 : 12}
          rx={1}
          stroke={t.ink}
          strokeWidth={1.2}
          vectorEffect="non-scaling-stroke"
          fill={t.fill}
          data-mixer=""
        />
      )}
      {spots.jets.map((s, i) => (
        <circle key={i} cx={s.x + s.nx * 2} cy={s.y + s.ny * 2} r={2.6} fill={t.ink} />
      ))}
      {hand && (
        <>
          <line x1={hand.x} y1={hand.y} x2={hand.x + hand.nx * 7} y2={hand.y + hand.ny * 7} stroke={t.ink} strokeWidth={1.2} vectorEffect="non-scaling-stroke" />
          <circle cx={hand.x + hand.nx * 9} cy={hand.y + hand.ny * 9} r={3.5} stroke={t.ink} strokeWidth={1.2} vectorEffect="non-scaling-stroke" fill={t.fill} />
        </>
      )}
    </>
  )
}

/** Walls standing on their own: finished like their room's walls (the first), or painted. */
export const PARTITION_FINISHES: FrameColor[] = [
  { name: "Like the room's walls", hex: '#f3f1ec' },
  { name: 'White', hex: '#f6f5f2' },
  { name: 'Light grey', hex: '#d6d6d2' },
  { name: 'Charcoal', hex: '#3b3b3e' },
  { name: 'Sage', hex: '#a8b5a0' },
  { name: 'Terracotta', hex: '#c0765a' },
  { name: 'Navy', hex: '#34435e' },
]

/** A wall standing on its own: how high its top is (cm), the floor's walls' height if it goes up to the ceiling. */
export const partitionTop = (sym: Pick<PlanSymbol, 'partial' | 'height'>, floorH: number) => (sym.partial ? Math.min(sym.height, floorH) : floorH)

/** How high a wall-hung toilet's tank box usually comes up when it's a ledge, under its stone shelf (cm); a half wall's too. */
export const LEDGE_HEIGHT = 110
/** How high a ledge can be made: over the tank's frame, and its flush plate still in reach. */
export const LEDGE_RANGE: [number, number] = [80, 150]

/** How high a wall-hung toilet's box comes up when it's a ledge, under its shelf (cm): as made, or as usual. */
export const ledgeHeight = (sym: Pick<PlanSymbol, 'tankHeight'>) => sym.tankHeight ?? LEDGE_HEIGHT
/** How thick the stone shelf on a toilet's ledge, or on a half wall, is (cm). */
export const LEDGE_SHELF = 2

/** A wall standing on its own: how high it comes up (cm), with the shelf on it if it's a low one with a shelf. */
export const partitionCrown = (sym: Pick<PlanSymbol, 'partial' | 'height' | 'shelf'>, floorH: number) =>
  partitionTop(sym, floorH) + (sym.partial && sym.shelf ? LEDGE_SHELF : 0)

/**
 * A wall standing on its own on the plan: up to the ceiling, as the walls are drawn; lower, lighter, with its outline
 * (its shelf's, a little wider, if it has one); with glass over it, a line along it.
 */
function partitionPlan(w: number, d: number, t: PlanTheme, sym?: PlanSymbol) {
  if (!sym?.partial) return <rect x={-w / 2} y={-d / 2} width={w} height={d} fill={t.wall} />
  const k = kit(t)
  const e = sym.shelf ? 1 : 0
  return (
    <>
      <rect x={-w / 2} y={-d / 2 - e} width={w} height={d + 2 * e} fill={t.wall} fillOpacity={0.45} stroke={t.wall} strokeWidth={1} vectorEffect="non-scaling-stroke" />
      {sym.glassTop && <line x1={-w / 2} y1={0} x2={w / 2} y2={0} {...k.thin} stroke={t.ink} />}
    </>
  )
}

/** Recesses in a wall (part of its depth), lined with the wall's finish. */
export const NICHES = new Set(['shower-niche', 'wall-niche'])

/** A niche on the plan: the wall cut open, the recess on the room's side, a shelf in it dashed. */
function niche(w: number, d: number, t: PlanTheme, sym?: PlanSymbol) {
  const k = kit(t)
  const r = Math.max(2, Math.min(9, d - 3))
  return (
    <>
      {k.opening(w, d)}
      <rect x={-w / 2} y={-d / 2} width={w} height={d - r} fill={t.wall} stroke="none" />
      <rect x={-w / 2} y={d / 2 - r} width={w} height={r} {...k.s()} />
      {sym?.shelf && <line x1={-w / 2} y1={d / 2 - r / 2} x2={w / 2} y2={d / 2 - r / 2} {...k.thin} strokeDasharray="3 2" />}
    </>
  )
}

/** Whether a niche has a stone sill: as chosen, or a shower niche's (sloping the water out) unless it's been taken off. */
export const stoneSill = (sym: Pick<PlanSymbol, 'type' | 'stoneSill'>) => sym.stoneSill ?? sym.type === 'shower-niche'

/**
 * An alcove niche's sill, usually; the solid between niches one over another; and the slab under and over them when
 * it's just the niches (or over the top one, under the ceiling) (cm).
 */
export const ALCOVE_SILL = 100
export const ALCOVE_GAP = 15
export const ALCOVE_SLAB = 6

/**
 * The niches in an alcove (a space between a column built into a wall and the wall next to it, or another column):
 * from and to where each is (cm up from the floor), from its sill up, one over another; all under the ceiling (`top`),
 * a slab's thickness under it: one going past that is cut short, one with no room left out.
 */
export function alcoveOpenings(sym: Pick<PlanSymbol, 'elevation' | 'height' | 'stack'>, top = Infinity): [number, number][] {
  const y0 = sym.elevation ?? ALCOVE_SILL
  const out: [number, number][] = []
  for (let i = 0; i < (sym.stack ?? 1); i++) {
    const a = y0 + i * (sym.height + ALCOVE_GAP)
    const b = Math.min(a + sym.height, top - ALCOVE_SLAB)
    if (b - a >= 10) out.push([a, b])
  }
  return out
}

/**
 * What's built in an alcove round its niches (from and to, cm up from the floor): from the floor up to the first and
 * between them on up to the ceiling (`top`); or, just the niches, a slab under and over each (and between them).
 */
export function alcoveSolids(sym: Pick<PlanSymbol, 'elevation' | 'height' | 'stack' | 'onlyNiches'>, top: number): [number, number][] {
  const open = alcoveOpenings(sym, top)
  if (!open.length) return sym.onlyNiches ? [] : [[0, top]]
  const out: [number, number][] = []
  let y = sym.onlyNiches ? Math.max(0, open[0][0] - ALCOVE_SLAB) : 0
  for (const [a, b] of open) {
    if (a > y) out.push([y, a])
    y = b
  }
  const end = sym.onlyNiches ? Math.min(top, y + ALCOVE_SLAB) : top
  if (end > y) out.push([y, end])
  return out
}

/** Air conditioning in the ceiling (a gypsum one, or the slab): set into it wherever they're placed. */
export const CEILING_AC = new Set(['ac-cassette', 'ac-slot', 'ac-square', 'ac-round', 'ac-return'])

/** How deep the box a wall-hung toilet's tank is concealed in stands out from the wall, usually (cm). */
export const TANK_BOX = 20
/** How deep a tank box can be made: enough for the tank, and as deep as a column it's lined up with. */
export const TANK_BOX_RANGE: [number, number] = [10, 60]

/** How far a wall-hung toilet's tank box comes out from the wall: as made, or as usual (none if it's in the wall). */
export const tankBoxDepth = (sym: Pick<PlanSymbol, 'tankBox' | 'tankDepth'>) => (sym.tankBox === 'none' ? 0 : (sym.tankDepth ?? TANK_BOX))

function kit(t: PlanTheme) {
  const base = {
    stroke: t.ink,
    strokeWidth: 1.2,
    vectorEffect: 'non-scaling-stroke',
    strokeLinejoin: 'round',
  } as const
  const s = (fill = t.fill) => ({ ...base, fill })
  const line = { ...base, fill: 'none' }
  const thin = { ...line, strokeWidth: 0.8 }

  const box = (w: number, d: number, r = 0, fill = t.fill) => (
    <rect x={-w / 2} y={-d / 2} width={w} height={d} rx={r} {...s(fill)} />
  )

  /** Door leaf + swing arc, hinged at x = hx, opening toward +y from the wall face y0. */
  const swing = (hx: number, y0: number, leaf: number, dir: 1 | -1) => {
    const tip = hx + dir * leaf
    return (
      <>
        <line x1={hx} y1={y0} x2={hx} y2={y0 + leaf} {...s()} strokeWidth={2} />
        <path
          d={`M${tip},${y0} A${leaf},${leaf} 0 0 ${dir === 1 ? 1 : 0} ${hx},${y0 + leaf}`}
          {...thin}
          strokeDasharray="4 3"
        />
      </>
    )
  }

  /** A slim glazed aluminium leaf (frame with glass along it) and its swing arc, like `swing`. */
  const glazedSwing = (hx: number, y0: number, leaf: number, dir: 1 | -1) => {
    const tip = hx + dir * leaf
    return (
      <>
        <rect x={dir === 1 ? hx : hx - 4} y={y0} width={4} height={leaf} {...s()} />
        <line x1={hx + dir * 2} y1={y0 + 4} x2={hx + dir * 2} y2={y0 + leaf - 4} {...thin} />
        <path
          d={`M${tip},${y0} A${leaf},${leaf} 0 0 ${dir === 1 ? 1 : 0} ${hx},${y0 + leaf}`}
          {...thin}
          strokeDasharray="4 3"
        />
      </>
    )
  }

  /** An aluminium frame's posts at both ends of an opening. */
  const aluPosts = (w: number, d: number) => (
    <>
      <rect x={-w / 2} y={-d / 2} width={4} height={d} {...s()} />
      <rect x={w / 2 - 4} y={-d / 2} width={4} height={d} {...s()} />
    </>
  )

  const opening = (w: number, d: number) => (
    <>
      <rect x={-w / 2} y={-d / 2 - 0.5} width={w} height={d + 1} fill={t.opening} stroke="none" />
      <line x1={-w / 2} y1={-d / 2} x2={-w / 2} y2={d / 2} {...line} />
      <line x1={w / 2} y1={-d / 2} x2={w / 2} y2={d / 2} {...line} />
    </>
  )

  const chair = (x: number, y: number, rot: number, cw = 42, cd = 42) => (
    <g transform={`translate(${x},${y}) rotate(${rot})`}>
      <rect x={-cw / 2} y={-cd / 2} width={cw} height={cd} rx={5} {...s()} />
      <rect x={-cw / 2} y={-cd / 2} width={cw} height={8} rx={3} {...s(t.fill2)} />
    </g>
  )

  return { s, line, thin, box, swing, glazedSwing, aluPosts, opening, chair }
}

/** Wall panelling from above: each of its parts as far out as it stands, in its color, its slats or joints across it. */
function panelPlan(w: number, d: number, t: PlanTheme, sym?: PlanSymbol, around?: { panel?: PanelBuilt }) {
  const k = kit(t)
  const b = around?.panel
  if (!b)
    return (
      <>
        {k.box(w, d)}
        {Array.from({ length: 11 }, (_, i) => (
          <line key={i} x1={-w / 2 + (w * (i + 1)) / 12} y1={-d / 2} x2={-w / 2 + (w * (i + 1)) / 12} y2={d / 2} {...k.thin} />
        ))}
        {sym === undefined && <rect x={-w / 2 + w * 0.17} y={d / 2} width={w * 0.66} height={Math.max(4, d * 0.6)} rx={2} {...k.s(t.fill2)} />}
      </>
    )
  // The furthest out first, so what's behind it (over a ledge) shows as a strip along the wall.
  const parts = [...b.parts].sort((p, q) => q.out - p.out)
  return (
    <>
      {parts.map((p, i) => {
        const pitch = p.face.slats ? Math.max(4, 2 * (p.face.slats.slat + p.face.slats.gap)) : p.face.size || 60
        const lone = p.pieces.filter((q, n) => !p.pieces.some((o, m) => m < n && o.x0 < q.x1 - 0.5 && o.x1 > q.x0 + 0.5))
        return lone.map((q, n) => (
          <g key={`${i}.${n}`}>
            <rect x={q.x0} y={-d / 2} width={q.x1 - q.x0} height={p.out} {...k.s(p.face.stuff.hex)} />
            {!p.face.across && p.out > 1 && <line x1={q.x0} y1={-d / 2 + p.out - Math.min(2, p.out / 2)} x2={q.x1} y2={-d / 2 + p.out - Math.min(2, p.out / 2)} stroke={t.ink} strokeOpacity={0.4} strokeWidth={Math.min(4, p.out)} strokeDasharray={`0.5 ${pitch - 0.5}`} />}
          </g>
        ))
      })}
      {b.head && <rect x={b.head.x0} y={-d / 2 + b.head.back} width={b.head.x1 - b.head.x0} height={b.head.out - b.head.back} rx={Math.min(3, (b.head.out - b.head.back) / 2)} {...k.s(b.head.stuff.hex)} />}
    </>
  )
}

/** A corner dressing table or a TV unit with a desk from above: its top in its shape, what's under it, on it and by it. */
const fittedPlan = (type: 'dressing-corner' | 'tv-desk') =>
  function plan(w: number, d: number, t: PlanTheme, sym?: PlanSymbol, around?: { fitted?: Fitted }) {
    const k = kit(t)
    const s = sym ?? ({ type, width: w, depth: d, height: 76 } as PlanSymbol)
    const b = around?.fitted ?? (type === 'dressing-corner' ? dressingBuilt(s) : mediaBuilt(s))
    const path = (pts: { x: number; z: number }[]) => `M${pts.map((p) => `${Math.round(p.x * 10) / 10},${Math.round(p.z * 10) / 10}`).join(' L')} Z`
    const back = -d / 2
    const m = b.mirror
    return (
      <>
        {b.stool && <circle cx={b.stool.x} cy={b.stool.z} r={20} {...k.s(t.fill2)} />}
        {b.desk?.chair && k.chair(b.desk.x, d / 2 + 15, 180, 48, 46)}
        {[...b.tops].sort((p, q) => p.y - q.y).map((o, i) => (
          <path key={i} d={path(o.pts)} {...k.s()} />
        ))}
        {/* Its cabinets, under the top. */}
        {b.cabinets
          .filter((c) => c.id !== 'slim')
          .map((c) => (
            <g key={c.id}>
              <rect x={c.at.x - c.w / 2} y={c.at.z} width={c.w} height={c.d} {...k.thin} fill="none" strokeDasharray="3 2.5" />
              {c.bays.slice(1).map((y) => (
                <line key={y.x0} x1={c.at.x - c.w / 2 + y.x0} y1={c.at.z + c.d - 8} x2={c.at.x - c.w / 2 + y.x0} y2={c.at.z + c.d} {...k.thin} />
              ))}
            </g>
          ))}
        {b.back?.map((q) => <rect key={q.x0} x={q.x0} y={back} width={q.x1 - q.x0} height={2.7} {...k.s(b.finish.boards.hex)} />)}
        {m && <rect x={m.turn ? m.at.x : m.at.x - m.w / 2} y={m.turn ? m.at.z - m.w / 2 : m.at.z} width={m.turn ? 3 : m.w} height={m.turn ? m.w : 3} rx={1} {...k.s(t.tint('#bae6fd'))} />}
        {b.desk?.monitor && <rect x={b.desk.x - 30} y={back + 16} width={60} height={3.5} rx={1} {...k.s(t.ink)} />}
        {b.desk?.keyboard && <rect x={b.desk.x - 25} y={Math.min(d / 2 - 17, back + 41)} width={42} height={12} rx={1.5} {...k.thin} fill="none" />}
        {b.desk?.lamp && <circle cx={w / 2 - 13} cy={back + 15} r={8} {...k.thin} fill="none" />}
      </>
    )
  }

export const SYMBOLS: SymbolDef[] = [
  // ---------- Doors & Windows ----------
  {
    type: 'door',
    opens: true,
    name: 'Door',
    category: 'Doors & Windows',
    width: 90,
    depth: 10,
    height: 210,
    wall: true,
    frames: DOOR_FINISHES,
    frameLabel: 'Finish',
    render: (w, d, t) => {
      const k = kit(t)
      return (
        <>
          {k.opening(w, d)}
          {k.swing(-w / 2, d / 2, w, 1)}
        </>
      )
    },
  },
  {
    type: 'door-double',
    opens: true,
    name: 'Double door',
    category: 'Doors & Windows',
    width: 160,
    depth: 10,
    height: 210,
    wall: true,
    frames: DOOR_FINISHES,
    frameLabel: 'Finish',
    render: (w, d, t) => {
      const k = kit(t)
      return (
        <>
          {k.opening(w, d)}
          {k.swing(-w / 2, d / 2, w / 2, 1)}
          {k.swing(w / 2, d / 2, w / 2, -1)}
        </>
      )
    },
  },
  {
    type: 'door-sliding',
    opens: true,
    name: 'Sliding door',
    category: 'Doors & Windows',
    width: 180,
    depth: 10,
    height: 210,
    wall: true,
    render: (w, d, t) => {
      const k = kit(t)
      return (
        <>
          {k.opening(w, d)}
          <rect x={-w / 2} y={-d / 4} width={w * 0.55} height={d / 4} {...k.s()} />
          <rect x={w / 2 - w * 0.55} y={0} width={w * 0.55} height={d / 4} {...k.s()} />
        </>
      )
    },
  },
  {
    type: 'door-barn',
    opens: true,
    name: 'Barn sliding door',
    keywords: 'barn sliding door rail concealed track hidden track ceiling track wall slider',
    category: 'Doors & Windows',
    width: 90,
    depth: 10,
    height: 210,
    wall: true,
    frames: SLIDER_FINISHES,
    frameLabel: 'Finish',
    render: (w, d, t, sym) => {
      const k = kit(t)
      // A panel (or two, parting) hung on the room side of the wall, slid partly open; its track along the wall, dashed.
      const two = sym?.leaves === 2
      const pw = two ? w / 2 + 5 : w + 10
      const y = d / 2 + 2
      const xs = two ? [-w / 2 - pw * 0.1, w / 2 + pw * 0.1] : [-w * 0.6]
      return (
        <>
          {k.opening(w, d)}
          <line x1={-w / 2 - pw - 5} y1={y - 1} x2={two ? w / 2 + pw + 5 : w / 2 + 10} y2={y - 1} {...k.thin} strokeDasharray="6 3" />
          {xs.map((x) => (
            <g key={x}>
              <rect x={x - pw / 2} y={y} width={pw} height={5} {...k.s()} strokeWidth={1.8} />
              <path d={`M${x - 12},${y + 11} h24 m-4,-3 l4,3 l-4,3 m-16,-6 l-4,3 l4,3`} {...k.thin} />
            </g>
          ))}
        </>
      )
    },
  },
  {
    // Its leaf (or two, parting) sliding into the wall beside the opening: shut in it, and where it goes, dashed.
    type: 'door-pocket',
    opens: true,
    name: 'Pocket door',
    keywords: 'pocket sliding door hidden cavity slides into the wall disappearing',
    category: 'Doors & Windows',
    width: 80,
    depth: 10,
    height: 210,
    wall: true,
    frames: DOOR_FINISHES,
    frameLabel: 'Finish',
    render: (w, d, t, sym) => {
      const k = kit(t)
      const two = sym?.leaves === 2
      const lw = two ? w / 2 : w
      const leaves = two ? [-w / 4, w / 4] : [0]
      const pockets = two ? [-w / 2 - lw / 2, w / 2 + lw / 2] : [-w / 2 - lw / 2]
      return (
        <>
          {k.opening(w, d)}
          {pockets.map((x) => (
            <rect key={x} x={x - lw / 2} y={-2} width={lw} height={4} {...k.thin} fill="none" strokeDasharray="4 3" />
          ))}
          {leaves.map((x) => (
            <rect key={x} x={x - lw / 2} y={-2} width={lw} height={4} {...k.s()} />
          ))}
          <path d={`M${-12},${d / 2 + 8} h24 m-4,-3 l4,3 l-4,3 m-16,-6 l-4,3 l4,3`} {...k.thin} />
        </>
      )
    },
  },
  {
    type: 'door-alu',
    opens: true,
    name: 'Aluminium door',
    keywords: 'alumetal aluminum glass glazed',
    category: 'Doors & Windows',
    width: 90,
    depth: 10,
    height: 210,
    wall: true,
    frames: ALU_FRAMES,
    render: (w, d, t) => {
      const k = kit(t)
      return (
        <>
          {k.opening(w, d)}
          {k.aluPosts(w, d)}
          {k.glazedSwing(-w / 2 + 4, d / 2, w - 8, 1)}
        </>
      )
    },
  },
  {
    type: 'door-alu-double',
    opens: true,
    name: 'Aluminium double door',
    keywords: 'alumetal aluminum glass glazed',
    category: 'Doors & Windows',
    width: 160,
    depth: 10,
    height: 210,
    wall: true,
    frames: ALU_FRAMES,
    render: (w, d, t) => {
      const k = kit(t)
      return (
        <>
          {k.opening(w, d)}
          {k.aluPosts(w, d)}
          {k.glazedSwing(-w / 2 + 4, d / 2, w / 2 - 4, 1)}
          {k.glazedSwing(w / 2 - 4, d / 2, w / 2 - 4, -1)}
        </>
      )
    },
  },
  {
    type: 'door-alu-sliding',
    opens: true,
    name: 'Aluminium sliding door',
    keywords: 'alumetal aluminum glass glazed slider',
    category: 'Doors & Windows',
    width: 180,
    depth: 10,
    height: 210,
    wall: true,
    frames: ALU_FRAMES,
    render: (w, d, t) => {
      const k = kit(t)
      // Two glazed panels on two tracks, overlapping in the middle.
      const pw = (w - 8) / 2 + 4
      const ph = d / 5
      const panel = (x: number, y: number) => (
        <>
          <rect x={x} y={y} width={pw} height={ph} {...k.s()} />
          <line x1={x + 4} y1={y + ph / 2} x2={x + pw - 4} y2={y + ph / 2} {...k.thin} />
        </>
      )
      return (
        <>
          {k.opening(w, d)}
          {k.aluPosts(w, d)}
          {panel(-w / 2 + 4, -ph - 0.5)}
          {panel(w / 2 - 4 - pw, 0.5)}
          <path d={`M${w / 4 - 12},${d / 2 + 8} h24 m-20,-3 l-4,3 l4,3`} {...k.thin} />
        </>
      )
    },
  },
  {
    // Hung from the ceiling (up in a curtain pocket if there's one) against a wall, floor to ceiling.
    type: 'curtain',
    name: 'Curtain',
    keywords: 'drape drapes sheer blackout',
    category: 'Doors & Windows',
    opens: true,
    width: 200,
    depth: 15,
    height: 250,
    wallMount: true,
    fullHeight: true,
    frames: CURTAIN_COLORS,
    frameLabel: 'Color',
    render: (w, d, t, sym) => {
      const k = kit(t)
      const layers = sym ? curtainLayers(sym) : (['curtain'] as CurtainLayer[])
      // A zig-zag for each panel of each layer, from its end of the track; sheers thinner.
      const folds = (x0: number, x1: number, y: number) => {
        const n = Math.max(2, Math.round(Math.abs(x1 - x0) / 7))
        return Array.from({ length: n + 1 }, (_, i) => `${i ? 'L' : 'M'}${x0 + ((x1 - x0) * i) / n},${y + (i % 2 ? 2.5 : -2.5)}`).join('')
      }
      return (
        <>
          {layers.map((l, i) => {
            const y = -d / 2 + ((i + 1) * d) / (layers.length + 1)
            const open = l === 'sheer' && layers.length > 1 ? 0 : (sym?.open ?? 0.7)
            const style = l === 'sheer' ? k.thin : k.line
            return (
              <g key={l}>
                {(sym ? curtainPanels(sym, w) : curtainPanels({ openSide: 'both' } as PlanSymbol, w)).map(({ end, span }) => (
                  <path key={end} d={folds((end * w) / 2, (end * w) / 2 - end * panelWidth(span, open), y)} {...style} strokeDasharray={l === 'sheer' ? '3 2' : undefined} />
                ))}
              </g>
            )
          })}
        </>
      )
    },
  },
  {
    // A roller blind hung from the ceiling against a wall (or a window); its height is how far down it reaches.
    type: 'blind',
    name: 'Roller blind',
    keywords: 'blackout shade screen roller blinds',
    category: 'Doors & Windows',
    opens: true,
    width: 120,
    depth: 8,
    height: 160,
    wallMount: true,
    frames: BLIND_COLORS,
    frameLabel: 'Color',
    render: (w, d, t) => {
      const k = kit(t)
      return (
        <>
          <rect x={-w / 2} y={-d / 2} width={w} height={d * 0.6} rx={1} {...k.s()} />
          <line x1={-w / 2 + 2} y1={-d / 2 + d * 0.8} x2={w / 2 - 2} y2={-d / 2 + d * 0.8} {...k.thin} strokeDasharray="4 3" />
        </>
      )
    },
  },
  {
    type: 'opening',
    name: 'Opening',
    category: 'Doors & Windows',
    width: 90,
    depth: 10,
    height: 210,
    wall: true,
    render: (w, d, t) => kit(t).opening(w, d),
  },
  {
    type: 'window',
    opens: true,
    name: 'Window',
    keywords: 'alumetal aluminium aluminum glass casement hinged sliding slider',
    category: 'Doors & Windows',
    width: 120,
    depth: 10,
    height: 120,
    sill: 90,
    wall: true,
    frames: WINDOW_FRAMES,
    render: (w, d, t, sym) => {
      const k = kit(t)
      if (sym?.divided) return dividedWindow(k, w, d, sym)
      return (
        <>
          {k.opening(w, d)}
          <rect x={-w / 2} y={-d / 2} width={w} height={d} {...k.s()} />
          {sym?.doors === 'sliding' ? slidingSashes(k, w, d, windowSashes(sym).n, windowSashes(sym).fan) : <line x1={-w / 2} y1={0} x2={w / 2} y2={0} {...k.line} />}
          {sashesSwung(k, w, sym)}
          {windowFan(k, w, sym)}
        </>
      )
    },
  },
  {
    type: 'window-wide',
    opens: true,
    name: 'Double window',
    keywords: 'alumetal aluminium aluminum glass casement hinged sliding slider',
    category: 'Doors & Windows',
    width: 180,
    depth: 10,
    height: 140,
    sill: 80,
    wall: true,
    frames: WINDOW_FRAMES,
    render: (w, d, t, sym) => {
      const k = kit(t)
      if (sym?.divided) return dividedWindow(k, w, d, sym)
      return (
        <>
          {k.opening(w, d)}
          <rect x={-w / 2} y={-d / 2} width={w} height={d} {...k.s()} />
          {sym?.doors === 'sliding' ? (
            slidingSashes(k, w, d, windowSashes(sym).n, windowSashes(sym).fan)
          ) : (
            <>
              <line x1={-w / 2} y1={0} x2={w / 2} y2={0} {...k.line} />
              <line x1={0} y1={-d / 2} x2={0} y2={d / 2} {...k.line} />
            </>
          )}
          {sashesSwung(k, w, sym)}
          {windowFan(k, w, sym)}
        </>
      )
    },
  },

  {
    // High up, frosted, with an extractor fan in one of its two panes.
    type: 'window-bath',
    opens: true,
    name: 'Bathroom window with a fan',
    keywords: 'extractor fan ventilation exhaust frosted glass bathroom toilet kitchen small window alumetal aluminium',
    category: 'Doors & Windows',
    alsoIn: ['Bathroom'],
    width: 80,
    depth: 10,
    height: 60,
    sill: 150,
    elevation: 150,
    wall: true,
    frames: WINDOW_FRAMES,
    preset: { of: 'window', set: { frosted: true, fan: 'right' } },
    render: (w, d, t, sym) => {
      const k = kit(t)
      return (
        <>
          {k.opening(w, d)}
          <rect x={-w / 2} y={-d / 2} width={w} height={d} {...k.s()} />
          <line x1={-w / 2} y1={0} x2={w / 2} y2={0} {...k.line} />
          {windowFan(k, w, sym)}
        </>
      )
    },
  },
  {
    // Divided in height: one sash tilting in under the rail, a fan and a pane that opens over it.
    type: 'window-divided',
    opens: true,
    name: 'Divided window with a fan',
    keywords: 'split tilting tilt hopper transom extractor fan ventilation exhaust frosted glass bathroom toilet kitchen small window alumetal aluminium',
    category: 'Doors & Windows',
    alsoIn: ['Bathroom'],
    width: 70,
    depth: 10,
    height: 70,
    sill: 140,
    elevation: 140,
    wall: true,
    frames: WINDOW_FRAMES,
    preset: { of: 'window', set: { frosted: true, fan: 'left', divided: {} } },
    render: (w, d, t, sym) => dividedWindow(kit(t), w, d, { type: 'window', height: 70, fan: 'left', divided: {}, ...sym } as PlanSymbol),
  },

  // ---------- Living ----------
  {
    type: 'sofa',
    name: 'Sofa',
    category: 'Living',
    width: 210,
    depth: 90,
    height: 80,
    render: (w, d, t) => {
      const k = kit(t)
      // Arms and back keep their size; a longer sofa gets more seats.
      const arm = Math.min(SOFA.arm, w * 0.15)
      const back = Math.min(SOFA.back, d * 0.3)
      const inner = w - arm * 2
      const n = seatsAlong(inner)
      return (
        <>
          {k.box(w, d, 8)}
          <rect x={-w / 2} y={-d / 2} width={w} height={back} rx={6} {...k.s(t.fill2)} />
          <rect x={-w / 2} y={-d / 2} width={arm} height={d} rx={6} {...k.s(t.fill2)} />
          <rect x={w / 2 - arm} y={-d / 2} width={arm} height={d} rx={6} {...k.s(t.fill2)} />
          {Array.from({ length: n - 1 }, (_, i) => {
            const x = -inner / 2 + (inner * (i + 1)) / n
            return <line key={i} x1={x} y1={-d / 2 + back} x2={x} y2={d / 2} {...k.thin} />
          })}
        </>
      )
    },
  },
  {
    type: 'sofa-corner',
    name: 'Corner sofa',
    category: 'Living',
    width: 260,
    depth: 200,
    height: 80,
    render: (w, d, t) => {
      const k = kit(t)
      // An L: seats along the back (top) and down the left side; flip it for the other hand.
      const arm = Math.min(SOFA.arm, w * 0.12, d * 0.12)
      const back = Math.min(SOFA.back, d * 0.2, w * 0.2)
      const seat = Math.min(SOFA.seat, d * 0.6, w * 0.6)
      const L = -w / 2
      const T = -d / 2
      const runX = w - back - arm
      const runY = d - seat - arm
      const nx = seatsAlong(runX)
      const ny = seatsAlong(runY)
      return (
        <>
          <path d={`M${L},${T} H${w / 2} V${T + seat} H${L + seat} V${d / 2} H${L} Z`} {...k.s()} />
          <rect x={L} y={T} width={w} height={back} rx={6} {...k.s(t.fill2)} />
          <rect x={L} y={T} width={back} height={d} rx={6} {...k.s(t.fill2)} />
          <rect x={w / 2 - arm} y={T} width={arm} height={seat} rx={6} {...k.s(t.fill2)} />
          <rect x={L} y={d / 2 - arm} width={seat} height={arm} rx={6} {...k.s(t.fill2)} />
          {Array.from({ length: nx - 1 }, (_, i) => {
            const x = L + back + (runX * (i + 1)) / nx
            return <line key={`x${i}`} x1={x} y1={T + back} x2={x} y2={T + seat} {...k.thin} />
          })}
          <line x1={L + back} y1={T + seat} x2={L + seat} y2={T + seat} {...k.thin} />
          {Array.from({ length: ny - 1 }, (_, i) => {
            const y = T + seat + (runY * (i + 1)) / ny
            return <line key={`y${i}`} x1={L + back} y1={y} x2={L + seat} y2={y} {...k.thin} />
          })}
        </>
      )
    },
  },
  {
    type: 'armchair',
    name: 'Armchair',
    category: 'Living',
    width: 85,
    depth: 85,
    height: 80,
    render: (w, d, t) => {
      const k = kit(t)
      return (
        <>
          {k.box(w, d, 8)}
          <rect x={-w / 2} y={-d / 2} width={w} height={Math.min(SOFA.back, d * 0.3)} rx={6} {...k.s(t.fill2)} />
          <rect x={-w / 2} y={-d / 2} width={Math.min(18, w * 0.22)} height={d} rx={6} {...k.s(t.fill2)} />
          <rect x={w / 2 - Math.min(18, w * 0.22)} y={-d / 2} width={Math.min(18, w * 0.22)} height={d} rx={6} {...k.s(t.fill2)} />
        </>
      )
    },
  },
  {
    type: 'coffee-table',
    name: 'Coffee table',
    category: 'Living',
    width: 110,
    depth: 60,
    height: 45,
    render: (w, d, t) => {
      const k = kit(t)
      return (
        <>
          {k.box(w, d, 4)}
          <rect x={-w / 2 + 6} y={-d / 2 + 6} width={w - 12} height={d - 12} rx={2} {...k.thin} />
        </>
      )
    },
  },
  {
    // A narrow table behind a sofa, a little lower than its back.
    type: 'sofa-table',
    name: 'Sofa table',
    keywords: 'console behind sofa table',
    category: 'Living',
    width: 150,
    depth: 35,
    height: 70,
    render: (w, d, t) => {
      const k = kit(t)
      return (
        <>
          {k.box(w, d, 2)}
          <line x1={-w / 2 + 6} y1={0} x2={w / 2 - 6} y2={0} {...k.thin} strokeDasharray="4 3" />
        </>
      )
    },
  },
  {
    type: 'tv-unit',
    name: 'TV unit with TV',
    category: 'Living',
    width: 160,
    depth: 45,
    height: 50,
    render: (w, d, t) => {
      const k = kit(t)
      return (
        <>
          {k.box(w, d)}
          <rect x={-Math.min(w * 0.35, 82)} y={-d / 2 + 4} width={Math.min(w * 0.7, 165)} height={6} {...k.s(t.ink)} />
        </>
      )
    },
  },
  {
    // One top from the television to the desk, its cabinets under the one end and its drawers at the other (see
    // model/fitted). The television's an item of its own over it.
    type: 'tv-desk',
    name: 'TV unit with a desk',
    keywords: 'television media wall workstation office curved computer pc playstation slatted built in',
    category: 'Living',
    alsoIn: ['Bedroom'],
    width: 294,
    depth: 70,
    height: 75,
    render: fittedPlan('tv-desk'),
  },
  {
    type: 'display-cabinet',
    name: 'Display cabinet',
    keywords: 'china cabinet vitrine curio showcase glass antiques',
    category: 'Living',
    width: 120,
    depth: 45,
    height: 200,
    render: (w, d, t, sym) => {
      const k = kit(t)
      const n = Math.max(2, Math.round(w / 55))
      return (
        <>
          {k.box(w, d)}
          {Array.from({ length: n - 1 }, (_, i) => {
            const x = -w / 2 + (w * (i + 1)) / n
            return <line key={i} x1={x} y1={d / 2 - 10} x2={x} y2={d / 2} {...k.line} />
          })}
          <line x1={-w / 2 + 3} y1={-d / 2 + 4} x2={w / 2 - 3} y2={-d / 2 + 4} {...k.thin} />
          {sym && hasGlass(sym) && <line x1={-w / 2 + 3} y1={d / 2 - 2.5} x2={w / 2 - 3} y2={d / 2 - 2.5} {...k.thin} />}
          <circle cx={-w / 4} cy={0} r={Math.min(6, d / 6)} {...k.thin} fill="none" />
          <circle cx={w / 4} cy={0} r={Math.min(6, d / 6)} {...k.thin} fill="none" />
        </>
      )
    },
  },
  {
    type: 'sideboard',
    name: 'Sideboard',
    keywords: 'buffet credenza console cabinet',
    category: 'Living',
    width: 180,
    depth: 45,
    height: 85,
    render: (w, d, t, sym) => {
      const k = kit(t)
      const n = Math.max(2, Math.round(w / 50))
      return (
        <>
          {k.box(w, d, 2)}
          {Array.from({ length: n - 1 }, (_, i) => {
            const x = -w / 2 + (w * (i + 1)) / n
            return <line key={i} x1={x} y1={d / 2 - 10} x2={x} y2={d / 2} {...k.line} />
          })}
          {sym && hasGlass(sym) && <line x1={-w / 2 + 3} y1={d / 2 - 2.5} x2={w / 2 - 3} y2={d / 2 - 2.5} {...k.thin} />}
        </>
      )
    },
  },
  {
    type: 'coffee-corner',
    name: 'Coffee corner',
    keywords: 'coffee station bar espresso machine cart',
    category: 'Kitchen',
    width: 120,
    depth: 50,
    height: 220,
    render: (w, d, t, sym) => {
      const k = kit(t)
      const style = sym ? styleOf(sym) : 'classic'
      if (style === 'cart') {
        return (
          <>
            <rect x={-w / 2} y={-d / 2} width={w} height={d} rx={4} {...k.s()} />
            <rect x={-w / 2 + 4} y={-d / 2 + 4} width={w - 8} height={d - 8} rx={3} {...k.thin} fill="none" />
            {[-1, 1].map((s) => (
              <line key={s} x1={s * (w / 2 + 4)} y1={-d / 2 + 6} x2={s * (w / 2 + 4)} y2={d / 2 - 6} {...k.line} />
            ))}
          </>
        )
      }
      return (
        <>
          {k.box(w, d, 1)}
          {style === 'industrial' && [-1, 1].flatMap((sx) => [-1, 1].map((sy) => <circle key={`${sx}${sy}`} cx={sx * (w / 2 - 2)} cy={sy * (d / 2 - 2)} r={1.6} {...k.s(t.ink)} />))}
          {style === 'modern' && <line x1={-w / 2 + 4} y1={d / 2 - 3} x2={w / 2 - 4} y2={d / 2 - 3} {...k.thin} />}
          <rect x={-w / 2 + 6} y={-d / 2 + 4} width={30} height={Math.min(30, d - 10)} rx={3} {...k.s(t.fill2)} />
          <circle cx={-w / 2 + 21} cy={-d / 2 + 4 + Math.min(30, d - 10) / 2} r={4} {...k.thin} fill="none" />
          <circle cx={w / 6} cy={0} r={3.5} {...k.thin} fill="none" />
          <circle cx={w / 6 + 10} cy={0} r={3.5} {...k.thin} fill="none" />
        </>
      )
    },
  },
  {
    type: 'tv-stand',
    name: 'TV table',
    category: 'Living',
    width: 180,
    depth: 45,
    height: 50,
    render: (w, d, t) => {
      const k = kit(t)
      const n = Math.max(2, Math.round(w / 60))
      return (
        <>
          {k.box(w, d)}
          {Array.from({ length: n - 1 }, (_, i) => {
            const x = -w / 2 + (w * (i + 1)) / n
            return <line key={i} x1={x} y1={-d / 2} x2={x} y2={d / 2} {...k.thin} />
          })}
        </>
      )
    },
  },
  {
    type: 'tv',
    name: 'TV',
    category: 'Living',
    width: 125,
    depth: 8,
    height: 72,
    // Wall-mounted by default: the bottom of the screen above the floor. Set it to 0 to stand it on its feet.
    elevation: 100,
    render: (w, d, t) => {
      const k = kit(t)
      return (
        <>
          <rect x={-w / 2} y={-d / 2} width={w} height={d} rx={1.5} {...k.s(t.ink)} />
          <line x1={-w / 2 + 4} y1={d / 2 + 5} x2={w / 2 - 4} y2={d / 2 + 5} {...k.thin} strokeDasharray="3 3" />
        </>
      )
    },
  },
  {
    type: 'dining-table',
    name: 'Dining table',
    category: 'Living',
    width: 160,
    depth: 90,
    height: 75,
    render: (w, d, t) => {
      const k = kit(t)
      return (
        <>
          {Array.from({ length: chairsAlong(w) }, (_, i) => {
            const n = chairsAlong(w)
            const x = -w / 2 + (w * (i + 0.5)) / n
            return (
              <g key={i}>
                {k.chair(x, -d / 2 - 10, 0)}
                {k.chair(x, d / 2 + 10, 180)}
              </g>
            )
          })}
          {k.box(w, d, 3)}
        </>
      )
    },
  },
  {
    type: 'round-table',
    name: 'Round table',
    category: 'Living',
    width: 110,
    depth: 110,
    height: 75,
    render: (w, d, t) => {
      const k = kit(t)
      return (
        <>
          {k.chair(0, -d / 2 - 8, 0)}
          {k.chair(0, d / 2 + 8, 180)}
          {k.chair(-w / 2 - 8, 0, -90)}
          {k.chair(w / 2 + 8, 0, 90)}
          <ellipse cx={0} cy={0} rx={w / 2} ry={d / 2} {...k.s()} />
        </>
      )
    },
  },
  {
    type: 'chair',
    name: 'Chair',
    category: 'Living',
    width: 45,
    depth: 45,
    height: 90,
    render: (w, d, t) => kit(t).chair(0, 0, 0, w, d),
  },
  {
    type: 'bookshelf',
    name: 'Bookshelf',
    category: 'Living',
    width: 100,
    depth: 35,
    height: 200,
    render: (w, d, t) => {
      const k = kit(t)
      return (
        <>
          {k.box(w, d)}
          {[-0.25, 0, 0.25].map((f) => (
            <line key={f} x1={f * w} y1={-d / 2} x2={f * w} y2={d / 2} {...k.thin} />
          ))}
        </>
      )
    },
  },
  {
    type: 'plant',
    name: 'Plant',
    category: 'Living',
    width: 50,
    depth: 50,
    height: 100,
    render: (w, d, t) => {
      const k = kit(t)
      return (
        <>
          <ellipse cx={0} cy={0} rx={w / 2} ry={d / 2} {...k.s(t.tint('#dcfce7'))} />
          {[0, 60, 120].map((a) => (
            <ellipse key={a} cx={0} cy={0} rx={w / 2} ry={d / 7} transform={`rotate(${a})`} {...k.thin} />
          ))}
        </>
      )
    },
  },

  // ---------- Bedroom ----------
  {
    type: 'bed-double',
    name: 'Double bed',
    category: 'Bedroom',
    width: 160,
    depth: 200,
    height: 50,
    render: (w, d, t, sym) => {
      const k = kit(t)
      if (sym && paddedSides(sym)) return paddedBed(k, t, w, d, sym, 2)
      return (
        <>
          {k.box(w, d, 3)}
          <rect x={-w / 2 + 8} y={-d / 2 + 8} width={w / 2 - 12} height={Math.min(30, d * 0.14)} rx={6} {...k.s(t.fill2)} />
          <rect x={4} y={-d / 2 + 8} width={w / 2 - 12} height={Math.min(30, d * 0.14)} rx={6} {...k.s(t.fill2)} />
          <path d={`M${-w / 2},${-d / 2 + Math.min(60, d * 0.3)} H${w / 2} V${d / 2} H${-w / 2} Z`} {...k.s(t.tint('#e0e7ff'))} />
        </>
      )
    },
  },
  {
    // Upholstered all round, its mattress down between its sides (see model/beds).
    type: 'bed-padded',
    name: 'Bed with padded sides',
    keywords: 'upholstered padded sides rails box soft fabric tufted capitone channels double king queen',
    category: 'Bedroom',
    width: 160 + AROUND.width,
    depth: 200 + AROUND.depth,
    height: 55,
    preset: { of: 'bed-double', set: { style: PADDED } },
    render: (w, d, t, sym) => paddedBed(kit(t), t, w, d, { ...sym, type: 'bed-double', style: PADDED, width: w, depth: d, height: sym?.height ?? 55 }, 2),
  },
  {
    type: 'bed-single',
    name: 'Single bed',
    category: 'Bedroom',
    width: 90,
    depth: 200,
    height: 50,
    render: (w, d, t, sym) => {
      const k = kit(t)
      if (sym && paddedSides(sym)) return paddedBed(k, t, w, d, sym, 1)
      return (
        <>
          {k.box(w, d, 3)}
          <rect x={-w / 2 + 8} y={-d / 2 + 8} width={w - 16} height={d * 0.14} rx={6} {...k.s(t.fill2)} />
          <path d={`M${-w / 2},${-d / 2 + d * 0.3} H${w / 2} V${d / 2} H${-w / 2} Z`} {...k.s(t.tint('#e0e7ff'))} />
        </>
      )
    },
  },
  {
    type: 'wardrobe',
    name: 'Wardrobe',
    keywords: 'closet cupboard',
    category: 'Bedroom',
    width: 120,
    depth: 60,
    height: 220,
    render: (w, d, t, sym) => {
      const k = kit(t)
      return (
        <>
          {k.box(w, d)}
          {wardrobeFront(k, -w / 2, w / 2, d / 2, sym)}
          <line x1={-w / 2 + 5} y1={0} x2={w / 2 - 5} y2={0} {...k.thin} strokeDasharray="6 4" />
        </>
      )
    },
  },
  {
    type: 'wardrobe-corner',
    name: 'Corner wardrobe',
    keywords: 'closet cupboard L shaped',
    category: 'Bedroom',
    width: 200,
    depth: 180,
    height: 240,
    render: (w, d, t, sym) => {
      const k = kit(t)
      // An L along the back (top) and down the left side; flip it for the other hand.
      const a = cornerArm(w, d)
      const L = -w / 2
      const T = -d / 2
      return (
        <>
          <path d={`M${L},${T} H${w / 2} V${T + a} H${L + a} V${d / 2} H${L} Z`} {...k.s()} />
          {wardrobeFront(k, L + a, w / 2, T + a, sym)}
          <g transform={`translate(${L + a},${T + a}) rotate(90)`}>{wardrobeFront(k, 0, d - a, 0, sym, true)}</g>
          <line x1={L + a} y1={T + a / 2} x2={w / 2 - 5} y2={T + a / 2} {...k.thin} strokeDasharray="6 4" />
          <line x1={L + a / 2} y1={T + a} x2={L + a / 2} y2={d / 2 - 5} {...k.thin} strokeDasharray="6 4" />
        </>
      )
    },
  },
  {
    type: 'dressing-table',
    name: 'Dressing table',
    keywords: 'vanity makeup mirror dresser table stool',
    category: 'Bedroom',
    width: 110,
    depth: 45,
    height: 76,
    render: (w, d, t, sym) => {
      const k = kit(t)
      const m = vanityMirror(sym ?? ({ type: 'dressing-table', width: w } as PlanSymbol))
      return (
        <>
          {sym?.stool !== false && <circle cx={0} cy={d / 2 + 6} r={17} {...k.s(t.fill2)} />}
          {k.box(w, d, 2)}
          <line x1={-w / 2 + w * 0.32} y1={-d / 2 + 6} x2={-w / 2 + w * 0.32} y2={d / 2} {...k.thin} />
          <line x1={w / 2 - w * 0.32} y1={-d / 2 + 6} x2={w / 2 - w * 0.32} y2={d / 2} {...k.thin} />
          <rect x={-m.w / 2} y={-d / 2 + 1} width={m.w} height={4} rx={m.round ? 2 : 0.5} {...k.s(t.tint('#bae6fd'))} />
        </>
      )
    },
  },
  {
    type: 'nightstand',
    name: 'Nightstand',
    category: 'Bedroom',
    width: 45,
    depth: 40,
    height: 55,
    keywords: 'bedside table drawer floating shelf',
    render: (w, d, t, sym) => {
      const k = kit(t)
      const style = sym && styleOf(sym)
      const lamp = sym?.joinery?.lamp ?? (!style || style === 'legs')
      const r = Math.min(20, w * 0.45, d * 0.6)
      return (
        <>
          {style === 'pedestal' ? (
            <circle cx={0} cy={0} r={Math.min(w, d) / 2} {...k.s()} />
          ) : style === 'rounded' ? (
            <path d={`M${-w / 2},${-d / 2} H${w / 2} V${d / 2 - r} A${r},${r} 0 0 1 ${w / 2 - r},${d / 2} H${-w / 2} Z`} {...k.s()} />
          ) : (
            k.box(w, d, style === 'cube' ? 0 : 2)
          )}
          {lamp && <circle cx={0} cy={0} r={Math.min(w, d) / 5} {...k.thin} />}
        </>
      )
    },
  },
  {
    type: 'desk',
    name: 'Desk',
    category: 'Bedroom',
    width: 120,
    depth: 60,
    height: 75,
    render: (w, d, t) => {
      const k = kit(t)
      return (
        <>
          {k.chair(0, d / 2 + 5, 180)}
          {k.box(w, d)}
        </>
      )
    },
  },

  {
    // An L into a corner: its top along the wall behind it and down the one at its left (its right, flipped), drawers
    // under the far end of its main run, the chair in the corner of the L.
    type: 'desk-corner',
    name: 'L-shaped desk',
    keywords: 'l shaped desk corner desk office workstation study return',
    category: 'Bedroom',
    alsoIn: ['Living'],
    width: 160,
    depth: 140,
    height: 75,
    render: (w, d, t) => {
      const k = kit(t)
      const a = deskArm(w, d)
      const [l, b] = [-w / 2, -d / 2]
      const pw = Math.min(42, (w - a) * 0.4)
      return (
        <>
          {k.chair(deskSeat(w, d, pw), b + a + 5, 180)}
          <path d={`M${l},${b} H${w / 2} V${b + a} H${l + a} V${d / 2} H${l} Z`} {...k.s()} />
          <rect x={w / 2 - pw} y={b + 2} width={pw - 2} height={a - 4} {...k.thin} fill="none" />
        </>
      )
    },
  },

  {
    // A drawer unit along the wall behind it, turning into a dressing table down the one at its left (its right, flipped):
    // see model/fitted.
    type: 'dressing-corner',
    name: 'Corner dressing table',
    keywords: 'l shaped vanity makeup mirror drawers curved corner stool dresser',
    category: 'Bedroom',
    width: 164,
    depth: 147,
    height: 76,
    render: fittedPlan('dressing-corner'),
  },

  // ---------- Kitchen ----------
  {
    type: 'counter',
    name: 'Counter',
    category: 'Kitchen',
    frames: VANITY_FINISHES,
    frameLabel: 'Finish',
    width: 120,
    depth: 60,
    height: 90,
    opens: true,
    render: (w, d, t, sym) => baseUnit(kit(t), t, w, d, !!sym?.pullOut),
  },
  {
    type: 'pull-out',
    name: 'Pull-out unit',
    keywords: 'pull-out pullout narrow slim bottle spice oil rack wire basket larder counter base cabinet',
    category: 'Kitchen',
    width: 20,
    depth: 60,
    height: 90,
    preset: { of: 'counter', set: { pullOut: true } },
    render: (w, d, t) => baseUnit(kit(t), t, w, d, true),
  },
  {
    type: 'kitchen-sink',
    name: 'Sink',
    keywords: 'kitchen sink double two bowls',
    category: 'Kitchen',
    frames: VANITY_FINISHES,
    frameLabel: 'Finish',
    width: 80,
    depth: 60,
    height: 90,
    render: (w, d, t, sym) => {
      const k = kit(t)
      const bowls = bowlsOf({ width: w, depth: d, bowls: sym?.bowls })
      const hole = sinkOpening(w, d)
      return (
        <>
          {k.box(w, d)}
          {bowls.length > 1 ? (
            bowls.map((b) => (
              <g key={b.x}>
                <rect x={b.x - b.width / 2} y={hole.z - hole.depth / 2} width={b.width} height={hole.depth} rx={5} {...k.s(t.fill2)} />
                <circle cx={b.x} cy={hole.z} r={2.5} {...k.thin} />
              </g>
            ))
          ) : (
            <rect x={-Math.min(w - 16, 72) / 2} y={-d / 2 + 12} width={Math.min(w - 16, 72)} height={d - 20} rx={6} {...k.s(t.fill2)} />
          )}
          <circle cx={0} cy={-d / 2 + 7} r={2.5} {...k.s(t.ink)} />
        </>
      )
    },
  },
  {
    type: 'stove',
    name: 'Stove',
    keywords: 'gas electric hob cooktop burners oven cooker range drawers',
    category: 'Kitchen',
    frames: VANITY_FINISHES,
    frameLabel: 'Finish',
    width: 60,
    depth: 60,
    height: 90,
    render: (w, d, t, sym) => {
      const k = kit(t)
      if (sym?.hob === 'gas') {
        const hob = gasHob(w, d, sym.underHob === 'drawers')
        return (
          <>
            {k.box(w, d)}
            <rect x={-hob.width / 2} y={-hob.depth / 2} width={hob.width} height={hob.depth} rx={2} {...k.s(t.fill2)} strokeWidth={0.8} />
            {hob.grates.map((g) => (
              <rect key={g.x} x={g.x - g.width / 2} y={g.z - g.depth / 2} width={g.width} height={g.depth} rx={2} {...k.thin} />
            ))}
            {hob.burners.map((b) => (
              <g key={`${b.x},${b.z}`}>
                <circle data-burner cx={b.x} cy={b.z} r={b.r + 1.5} {...k.line} />
                <circle cx={b.x} cy={b.z} r={b.r * 0.45} {...k.s(t.ink)} />
              </g>
            ))}
            {hob.knobs.map((p) => (
              <circle key={p.x} cx={p.x} cy={p.z} r={1.7} {...k.thin} />
            ))}
          </>
        )
      }
      return (
        <>
          {k.box(w, d)}
          {[
            [-1, -1],
            [1, -1],
            [-1, 1],
            [1, 1],
          ].map(([a, b]) => (
            <circle key={`${a}${b}`} cx={(a * w) / 4.5} cy={(b * d) / 4.5} r={Math.min(w, d) / 7} {...k.line} />
          ))}
        </>
      )
    },
  },
  {
    // Seen from above, drawn dashed: it's overhead, over the counter.
    type: 'wall-cabinet',
    name: 'Upper cabinet',
    keywords: 'wall cabinet upper kitchen cupboard overhead glass open shelves',
    category: 'Kitchen',
    width: 80,
    depth: 35,
    height: 70,
    elevation: 145,
    wallMount: true,
    frames: VANITY_FINISHES,
    frameLabel: 'Finish',
    render: (w, d, t, sym) => {
      const k = kit(t)
      if (sym?.corner) {
        // Into a corner: an L, overhead, its fronts on the two faces into the room.
        const a = upperArm(w, d)
        const [l, b] = [-w / 2, -d / 2]
        return (
          <>
            <path d={`M${l},${b} H${w / 2} V${b + a} H${l + a} V${d / 2} H${l} Z`} {...k.s()} fillOpacity={0.5} strokeDasharray="6 4" />
            <line x1={l + a} y1={b + a} x2={l + a - 8} y2={b + a - 8} {...k.thin} strokeDasharray="3 2" />
          </>
        )
      }
      const n = Math.max(1, Math.round(w / 50))
      return (
        <>
          <rect x={-w / 2} y={-d / 2} width={w} height={d} {...k.s()} fillOpacity={0.5} strokeDasharray="6 4" />
          {sym?.fronts !== 'open' &&
            Array.from({ length: n - 1 }, (_, i) => {
              const x = -w / 2 + (w * (i + 1)) / n
              return <line key={i} x1={x} y1={d / 2 - 8} x2={x} y2={d / 2} {...k.thin} strokeDasharray="3 2" />
            })}
          {sym?.fronts === 'glass' && <line x1={-w / 2 + 3} y1={d / 2 - 2.5} x2={w / 2 - 3} y2={d / 2 - 2.5} {...k.thin} strokeDasharray="3 2" />}
        </>
      )
    },
  },
  {
    // Over the hob, drawn dashed; its chimney (the small box) goes up to the ceiling.
    type: 'range-hood',
    name: 'Range hood',
    keywords: 'range hood extractor cooker hood chimney kitchen exhaust vent',
    category: 'Kitchen',
    width: 90,
    depth: 50,
    height: 45,
    elevation: 155,
    wallMount: true,
    frames: HOOD_FINISHES,
    frameLabel: 'Finish',
    render: (w, d, t, sym) => {
      const k = kit(t)
      const style = sym ? styleOf(sym) : 'pyramid'
      const cw = Math.min(w * 0.35, 30)
      const cd = Math.min(d * 0.55, 26)
      const cy = style === 'island' ? 0 : -d / 2 + cd / 2
      const sloped = style === 'pyramid' || style === 'island' || style === 'mantel'
      return (
        <>
          <rect x={-w / 2} y={-d / 2} width={w} height={d} rx={1.5} {...k.s()} fillOpacity={0.5} strokeDasharray="6 4" />
          {sloped &&
            [
              [-1, -1],
              [1, -1],
              [1, 1],
              [-1, 1],
            ].map(([sx, sy]) => (
              <line key={`${sx}${sy}`} x1={(sx * w) / 2} y1={(sy * d) / 2} x2={(sx * cw) / 2} y2={cy + (sy * cd) / 2} {...k.thin} />
            ))}
          {style !== 'built-in' && <rect x={-cw / 2} y={cy - cd / 2} width={cw} height={cd} {...k.s(t.fill2)} />}
          {style === 'built-in' && <line x1={-w / 2 + 4} y1={d / 2 - 6} x2={w / 2 - 4} y2={d / 2 - 6} {...k.thin} />}
        </>
      )
    },
  },
  {
    // An L of base units round an inside corner (a carousel inside), its corner at the back left (flipped: right).
    type: 'kitchen-corner',
    name: 'Corner unit',
    keywords: 'corner cabinet kitchen carousel blind corner L unit counter',
    category: 'Kitchen',
    width: 90,
    depth: 90,
    height: 90,
    frames: VANITY_FINISHES,
    frameLabel: 'Finish',
    render: (w, d, t) => {
      const k = kit(t)
      const a = Math.min(60, w - 10, d - 10)
      const l = -w / 2
      const b = -d / 2
      return (
        <>
          <path d={`M${l},${b} H${w / 2} V${b + a} H${l + a} V${d / 2} H${l} Z`} {...k.s()} />
          <path d={`M${w / 2},${b + a - 4} H${l + a - 4} V${d / 2}`} {...k.thin} fill="none" />
          <line x1={l + a} y1={b + a} x2={l + a + 14} y2={b + a + 14} {...k.thin} strokeDasharray="3 2" />
        </>
      )
    },
  },
  {
    type: 'dishwasher',
    name: 'Dishwasher',
    keywords: 'dishwasher dish washer appliance built-in',
    category: 'Kitchen',
    width: 60,
    depth: 60,
    height: 90,
    frames: DISHWASHER_FRONTS,
    frameLabel: 'Front',
    render: (w, d, t) => {
      const k = kit(t)
      return (
        <>
          {k.box(w, d)}
          <line x1={-w / 2} y1={d / 2 - 4} x2={w / 2} y2={d / 2 - 4} {...k.thin} />
          <text x={0} y={4} fontSize={Math.min(w, d) / 3.5} textAnchor="middle" fill={t.ink} fontFamily="sans-serif">
            DW
          </text>
        </>
      )
    },
  },
  {
    // A tall unit: drawers, an oven at a comfortable height and a microwave or second oven above it, a cupboard on top.
    type: 'oven-tower',
    name: 'Oven tower',
    keywords: 'oven tower tall unit built-in oven microwave column housing',
    category: 'Kitchen',
    width: 60,
    depth: 60,
    height: 220,
    frames: VANITY_FINISHES,
    frameLabel: 'Finish',
    render: (w, d, t) => {
      const k = kit(t)
      return (
        <>
          {k.box(w, d)}
          <line x1={-w / 2} y1={-d / 2} x2={w / 2} y2={d / 2 - 6} {...k.thin} />
          <line x1={-w / 2} y1={d / 2 - 6} x2={w / 2} y2={-d / 2} {...k.thin} />
          <line x1={-w / 2} y1={d / 2 - 6} x2={w / 2} y2={d / 2 - 6} {...k.line} />
        </>
      )
    },
  },
  {
    // Cabinets on the cooking side (its back), the top overhanging the other side for stools.
    type: 'kitchen-island',
    name: 'Kitchen island',
    keywords: 'kitchen island breakfast bar counter stools peninsula',
    category: 'Kitchen',
    width: 200,
    depth: 100,
    height: 90,
    frames: VANITY_FINISHES,
    frameLabel: 'Finish',
    render: (w, d, t, sym) => {
      const k = kit(t)
      const over = islandOverhang(d)
      const work = d - over
      const cz = -d / 2 + work / 2
      return (
        <>
          {sym?.stool !== false && islandStools(w).map((x) => <circle key={x} cx={x} cy={d / 2 + 8} r={17} {...k.s()} />)}
          {k.box(w, d, 2)}
          <line x1={-w / 2} y1={d / 2 - over} x2={w / 2} y2={d / 2 - over} {...k.thin} strokeDasharray="4 3" />
          {sym?.islandTop === 'sink' && (
            <rect x={-Math.min(w - 20, 72) / 2} y={cz - Math.min(work - 20, 42) / 2} width={Math.min(w - 20, 72)} height={Math.min(work - 20, 42)} rx={5} {...k.s(t.fill2)} />
          )}
          {sym?.islandTop === 'hob' &&
            [
              [-1, -1],
              [1, -1],
              [-1, 1],
              [1, 1],
            ].map(([a, b]) => <circle key={`${a}${b}`} cx={a * 14} cy={cz + b * 12} r={7} {...k.line} />)}
        </>
      )
    },
  },
  {
    type: 'washing-machine',
    name: 'Washing machine',
    keywords: 'washing machine washer laundry dryer front loader top loader',
    category: 'Bathroom',
    alsoIn: ['Kitchen'],
    width: 60,
    depth: 60,
    height: 85,
    frames: WASHER_FINISHES,
    frameLabel: 'Finish',
    render: (w, d, t, sym) => {
      const k = kit(t)
      const top = sym && styleOf(sym) === 'top'
      return (
        <>
          {k.box(w, d, 2)}
          <line x1={-w / 2} y1={d / 2 - 5} x2={w / 2} y2={d / 2 - 5} {...k.thin} />
          {top ? (
            <rect x={-w / 2 + 5} y={-d / 2 + 14} width={w - 10} height={d - 24} rx={3} {...k.thin} fill="none" />
          ) : (
            <circle cx={0} cy={1} r={Math.min(w, d) * 0.3} {...k.thin} fill="none" />
          )}
        </>
      )
    },
  },
  {
    // A tall cabinet a washing machine stands in (a dryer on it), behind doors or in an open bay, cupboards over it up
    // to its top: its doors along the front, the machine's drum (dashed, behind doors).
    type: 'washer-cabinet',
    opens: true,
    name: 'Washer cabinet',
    keywords: 'washing machine cabinet laundry tall unit washer dryer housing cupboard closet utility',
    category: 'Bathroom',
    alsoIn: ['Kitchen'],
    width: 70,
    depth: 65,
    height: 220,
    frames: VANITY_FINISHES,
    frameLabel: 'Finish',
    render: (w, d, t, sym) => {
      const k = kit(t)
      // Its machines' drums (dashed, behind doors) in their columns; a tall cupboard beside them, a cross.
      const style = sym?.style ?? 'column'
      const mw = Math.min(70, w - 40)
      const drums =
        style === 'side' ? (sym?.dryer ? [-w / 4, w / 4] : [-w / 4]) : style === 'cupboard' ? [-w / 2 + mw / 2] : [0]
      const r = Math.min((style === 'column' ? w : style === 'side' ? w / 2 : mw) - 10, d - 10) * 0.3
      return (
        <>
          {k.box(w, d)}
          <line x1={-w / 2} y1={d / 2 - 4} x2={w / 2} y2={d / 2 - 4} {...k.line} />
          {style !== 'column' && <line x1={style === 'side' ? 0 : -w / 2 + mw} y1={-d / 2} x2={style === 'side' ? 0 : -w / 2 + mw} y2={d / 2 - 4} {...k.thin} />}
          {style === 'cupboard' && (
            <path d={`M${-w / 2 + mw},${-d / 2} L${w / 2},${d / 2 - 4} M${w / 2},${-d / 2} L${-w / 2 + mw},${d / 2 - 4}`} {...k.thin} />
          )}
          {drums.map((x) => (
            <circle key={x} cx={x} cy={0} r={r} {...k.thin} fill="none" strokeDasharray={sym?.openBay ? undefined : '4 3'} />
          ))}
        </>
      )
    },
  },
  {
    type: 'fridge',
    name: 'Fridge',
    keywords: 'refrigerator freezer water ice dispenser',
    category: 'Kitchen',
    width: 70,
    depth: 70,
    height: 180,
    render: (w, d, t, sym) => {
      const k = kit(t)
      const at = sym && dispenserAt({ ...sym, width: w })
      return (
        <>
          {k.box(w, d)}
          <line x1={-w / 2} y1={d / 2 - 8} x2={w / 2} y2={d / 2 - 8} {...k.line} />
          {at && <rect x={at.x - DISPENSER.width / 2} y={d / 2 - 5} width={DISPENSER.width} height={5} {...k.s(t.ink)} />}
          <text x={0} y={4} fontSize={Math.min(w, d) / 3.5} textAnchor="middle" fill={t.ink} fontFamily="sans-serif">
            REF
          </text>
        </>
      )
    },
  },

  // ---------- Bathroom ----------
  {
    type: 'toilet',
    name: 'Toilet',
    category: 'Bathroom',
    width: 40,
    depth: 65,
    height: 80,
    render: (w, d, t, sym) => {
      const k = kit(t)
      if (sym?.mount === 'wall') {
        // Hung on the wall: its tank concealed in a box behind it (or in the wall), a flush plate on the front, and
        // the bowl flat at the back, round at the front; a cabinet over it, overhead, dashed.
        const box = tankBoxDepth(sym)
        const bw = Math.min(w, 38)
        const y0 = -d / 2 + box
        const len = d / 2 - y0
        const cab = toiletCabinet(sym, Infinity)
        return (
          <>
            {box > 0 && <rect x={-w / 2} y={-d / 2} width={w} height={box} {...k.s(t.fill2)} />}
            <rect x={-9} y={y0 - 1.5} width={18} height={1.5} {...k.s()} />
            <path
              d={`M${-bw * 0.36},${y0} L${bw * 0.36},${y0} C${bw / 2},${y0 + len * 0.35} ${bw / 2},${y0 + len} 0,${y0 + len} C${-bw / 2},${y0 + len} ${-bw / 2},${y0 + len * 0.35} ${-bw * 0.36},${y0} Z`}
              {...k.s()}
            />
            <ellipse cx={0} cy={y0 + len * 0.58} rx={bw * 0.27} ry={len * 0.3} {...k.thin} />
            {cab && <rect x={-cab.w / 2} y={-d / 2} width={cab.w} height={cab.d} {...k.thin} fill="none" strokeDasharray="6 4" />}
          </>
        )
      }
      return (
        <>
          <rect x={-w / 2} y={-d / 2} width={w} height={d * 0.3} rx={3} {...k.s()} />
          <ellipse cx={0} cy={d * 0.12} rx={w * 0.42} ry={d * 0.36} {...k.s()} />
        </>
      )
    },
  },
  {
    type: 'washbasin',
    name: 'Washbasin',
    category: 'Bathroom',
    width: 60,
    depth: 45,
    height: 85,
    render: (w, d, t) => {
      const k = kit(t)
      return (
        <>
          {k.box(w, d, 4)}
          <ellipse cx={0} cy={d * 0.06} rx={w * 0.36} ry={d * 0.3} {...k.s(t.fill2)} />
          <circle cx={0} cy={-d / 2 + 6} r={2.5} {...k.s(t.ink)} />
        </>
      )
    },
  },
  {
    type: 'bath-vanity',
    name: 'Bathroom vanity',
    keywords: 'vanity sink basin washbasin bathroom cabinet mirror cabinet double sink unit',
    category: 'Bathroom',
    width: 80,
    depth: 48,
    height: 85,
    wallMount: true,
    frames: VANITY_FINISHES,
    frameLabel: 'Finish',
    render: (w, d, t, sym) => {
      const k = kit(t)
      const s = vanitySinks({ width: w, depth: d, sinks: sym?.sinks, sinkAt: sym?.sinkAt, washer: sym?.washer, style: sym?.style })
      const basin = sym ? vanityBasin(sym) : 'integrated'
      const tb = sym && basin === 'tiled' ? tiledBasin({ ...sym, width: w, depth: d }) : null
      // Rounded ends: its front corners round.
      const r = sym && styleOf(sym) === 'curved' ? Math.min(d * 0.45, 22, w / 4) : 0
      const bay = s.washer === 'left' ? -w / 2 : s.washer === 'right' ? s.x1 : null
      const rail = sym && vanityRail({ ...sym, width: w, depth: d })
      return (
        <>
          {r ? (
            <path
              d={`M${-w / 2},${-d / 2} L${w / 2},${-d / 2} L${w / 2},${d / 2 - r} A${r},${r} 0 0 1 ${w / 2 - r},${d / 2} L${-w / 2 + r},${d / 2} A${r},${r} 0 0 1 ${-w / 2},${d / 2 - r} Z`}
              {...k.s()}
            />
          ) : (
            k.box(w, d, 2)
          )}
          {sym &&
            (sym.mirror ?? 'cabinet') === 'cabinet' &&
            vanityMirrors({ ...sym, width: w, depth: d }).map((m) => <rect key={m.x} x={m.x - m.w / 2 + 1} y={-d / 2 + 1} width={m.w - 2} height={14} {...k.thin} strokeDasharray="4 3" />)}
          {rail &&
            // Its towel rail, out from its side or its front: two posts and the bar.
            (rail.on === 'front' ? (
              <>
                {[-1, 1].map((e) => (
                  <line key={e} x1={rail.x + (e * rail.len) / 2} y1={d / 2} x2={rail.x + (e * rail.len) / 2} y2={rail.z} {...k.line} />
                ))}
                <rect x={rail.x - rail.len / 2 - 1} y={rail.z - 1.2} width={rail.len + 2} height={2.4} rx={1.2} {...k.s(t.fill2)} />
              </>
            ) : (
              <>
                {[-1, 1].map((e) => (
                  <line key={e} x1={(Math.sign(rail.x) * w) / 2} y1={rail.z + (e * rail.len) / 2} x2={rail.x} y2={rail.z + (e * rail.len) / 2} {...k.line} />
                ))}
                <rect x={rail.x - 1.2} y={rail.z - rail.len / 2 - 1} width={2.4} height={rail.len + 2} rx={1.2} {...k.s(t.fill2)} />
              </>
            ))}
          {bay !== null && (
            // The washing machine under the top: its outline and its round door, dashed.
            <g>
              <rect x={bay + 2} y={-d / 2 + 2} width={WASHER_BAY - 4} height={d - 4} {...k.thin} strokeDasharray="4 3" />
              <circle cx={bay + WASHER_BAY / 2} cy={d / 2 - Math.min(d * 0.32, 18) - 3} r={Math.min(d * 0.32, 18)} {...k.thin} strokeDasharray="4 3" />
            </g>
          )}
          {basin === 'tiled' && tb ? (
            // A basin of the same tiles sunk into its top.
            <rect x={tb.x0} y={tb.z0} width={tb.x1 - tb.x0} height={tb.z1 - tb.z0} {...k.s(t.fill2)} />
          ) : (
            s.xs.map((x) =>
              sym?.sinkShape === 'rect' ? (
                <rect key={x} x={x - s.rx} y={s.z - s.rz} width={s.rx * 2} height={s.rz * 2} rx={3} {...k.s(t.fill2)} />
              ) : (
                <ellipse key={x} cx={x} cy={s.z} rx={s.rx} ry={s.rz} {...k.s(t.fill2)} />
              ),
            )
          )}
          {/* Its faucets behind its basins on the top; or built into the wall, a spout out over each. */}
          {(tb ? tb.faucets.map((x) => ({ x, z: tb.z0 - 5, over: (tb.z0 + tb.z1) / 2 })) : s.xs.map((x) => ({ x, z: s.z - s.rz - 4, over: s.z }))).map(({ x, z, over }) =>
            sym?.faucetOn === 'wall' ? (
              <g key={x}>
                <line x1={x} y1={-d / 2} x2={x} y2={over - 2} {...k.s(t.ink)} />
                <circle cx={x} cy={-d / 2 + 1.5} r={1.6} {...k.s(t.ink)} />
              </g>
            ) : (
              <circle key={x} cx={x} cy={z} r={2} {...k.s(t.ink)} />
            ),
          )}
        </>
      )
    },
  },
  {
    // Hung on the wall by itself, as wide and high as it's made (a vanity's own mirror goes over it: see model/mirrors).
    type: 'wall-mirror',
    name: 'Wall mirror',
    keywords: 'mirror looking glass bathroom entrance hall backlit led round oval arch chamfered cut corners frame',
    category: 'Bathroom',
    alsoIn: ['Bedroom', 'Living'],
    width: 60,
    depth: 4,
    height: 90,
    elevation: 105,
    wallMount: true,
    render: (w, d, t, sym) => {
      const k = kit(t)
      return (
        <>
          <rect x={-w / 2} y={-d / 2} width={w} height={d} {...k.s(sym?.mirrorFrame ? t.fill2 : t.fill)} />
          {/* Its glass, silvered at the back. */}
          <line x1={-w / 2 + 1} y1={0} x2={w / 2 - 1} y2={0} {...k.line} />
          {Array.from({ length: Math.max(1, Math.round(w / 12)) }, (_, i, n = Math.max(1, Math.round(w / 12))) => {
            const x = -w / 2 + ((i + 0.5) * w) / n
            return <line key={i} x1={x - 1} y1={0} x2={x + 1} y2={-d / 2} {...k.thin} />
          })}
        </>
      )
    },
  },
  {
    // Slim, on the wall: towels and bottles on its shelves, a light under each (see model/bathShelf).
    type: 'bath-shelf',
    name: 'Bathroom shelf cabinet',
    keywords: 'shelf cabinet shelves towels bottles slim narrow wall storage open bathroom',
    category: 'Bathroom',
    width: 30,
    depth: 18,
    height: 100,
    elevation: 100,
    wallMount: true,
    frames: VANITY_FINISHES,
    frameLabel: 'Finish',
    render: (w, d, t, sym) => {
      const k = kit(t)
      return (
        <>
          <rect x={-w / 2} y={-d / 2} width={w} height={d} {...k.s()} fillOpacity={0.5} strokeDasharray="6 4" />
          {sym && styleOf(sym) === 'half' && <line x1={-w / 2 + 2} y1={d / 2 - 2} x2={w / 2 - 2} y2={d / 2 - 2} {...k.thin} strokeDasharray="3 2" />}
        </>
      )
    },
  },
  {
    // A recess in the wall (tiled like it), with a sill; part of the wall's depth.
    type: 'shower-niche',
    name: 'Shower niche',
    keywords: 'niche recess shelf shower bathroom alcove wall',
    category: 'Bathroom',
    width: 30,
    depth: 10,
    height: 60,
    sill: 110,
    wall: true,
    render: niche,
  },
  {
    // A recess in a wall to show things in (painted, or finished like the wall), with a sill; part of the wall's depth.
    type: 'wall-niche',
    name: 'Wall niche',
    keywords: 'niche recess alcove display shelf wall decor living bedroom tv feature',
    category: 'Living',
    alsoIn: ['Bedroom', 'Bathroom'],
    width: 60,
    depth: 10,
    height: 90,
    sill: 100,
    wall: true,
    render: niche,
  },
  {
    // Niches in an alcove (between a column in a wall and the wall next to it): the space filled in from the floor and
    // down from the ceiling, flush with the column, finished like the walls; the niches open back to the wall.
    type: 'alcove-niche',
    name: 'Alcove niche',
    keywords: 'niche alcove recess shelf column gap between built in shower bathroom display',
    category: 'Bathroom',
    alsoIn: ['Living', 'Bedroom'],
    width: 30,
    depth: 20,
    height: 60,
    render: (w, d, t, sym) => {
      const k = kit(t)
      // Built up to the ceiling, as walls are drawn (lighter; just the niches, only outlined); the niche in it dashed,
      // a shelf across it.
      return (
        <>
          <rect
            x={-w / 2}
            y={-d / 2}
            width={w}
            height={d}
            fill={t.wall}
            fillOpacity={sym?.onlyNiches ? 0 : 0.55}
            stroke={t.wall}
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
          <rect x={-w / 2 + 1.5} y={-d / 2 + 1.5} width={Math.max(0, w - 3)} height={Math.max(0, d - 3)} {...k.thin} fill="none" strokeDasharray="3 2" />
          {sym?.shelf && <line x1={-w / 2 + 1.5} y1={0} x2={w / 2 - 1.5} y2={0} {...k.thin} />}
        </>
      )
    },
  },
  {
    // A seat in a shower: built against the wall, finished like it, with a stone top; or a teak one folding down.
    type: 'shower-bench',
    name: 'Shower bench',
    keywords: 'shower seat bench built in tiled ledge corner fold down floating teak sit bathroom',
    category: 'Bathroom',
    width: 90,
    depth: 40,
    height: 45,
    render: (w, d, t, sym) => {
      const k = kit(t)
      const style = sym ? styleOf(sym) : 'built-in'
      if (style === 'corner') {
        // Across the corner its back and left side are in: the seat's edge a little in from its front (dashed, floating).
        return (
          <>
            <path d={`M${-w / 2},${-d / 2} L${w / 2},${-d / 2} L${-w / 2},${d / 2} Z`} {...k.s(t.fill2)} />
            <line x1={-w / 2 + w * 0.88} y1={-d / 2} x2={-w / 2} y2={-d / 2 + d * 0.88} {...k.thin} strokeDasharray={sym?.floating ? '4 3' : undefined} />
          </>
        )
      }
      if (style === 'fold-down') {
        // Teak slats on a frame, folded down off the wall.
        const n = Math.max(3, Math.round(d / 6))
        return (
          <>
            <rect x={-w / 2} y={-d / 2} width={w} height={d} rx={1} {...k.s()} />
            {Array.from({ length: n - 1 }, (_, i) => {
              const y = -d / 2 + (d * (i + 1)) / n
              return <line key={i} x1={-w / 2 + 2} y1={y} x2={w / 2 - 2} y2={y} {...k.thin} />
            })}
          </>
        )
      }
      return (
        <>
          <rect x={-w / 2} y={-d / 2} width={w} height={d} {...k.s(t.fill2)} />
          <line x1={-w / 2} y1={d / 2 - 3} x2={w / 2} y2={d / 2 - 3} {...k.thin} strokeDasharray={sym?.floating ? '4 3' : undefined} />
        </>
      )
    },
  },
  {
    type: 'towel-rail',
    name: 'Towel rail',
    keywords: 'towel bar rail holder bathroom hook',
    category: 'Bathroom',
    width: 60,
    depth: 10,
    height: 6,
    wallMount: true,
    elevation: 110,
    frames: TOWELS,
    frameLabel: 'Towel',
    render: (w, d, t) => {
      const k = kit(t)
      return (
        <>
          {[-1, 1].map((s) => (
            <rect key={s} x={s * (w / 2 - 3) - 1.5} y={-d / 2} width={3} height={d - 2} {...k.s()} />
          ))}
          <rect x={-w / 2} y={d / 2 - 3} width={w} height={2.5} rx={1.2} {...k.s(t.fill2)} />
        </>
      )
    },
  },
  {
    type: 'towel-radiator',
    name: 'Heated towel rail',
    keywords: 'towel radiator ladder heated warmer rail bathroom',
    category: 'Bathroom',
    width: 50,
    depth: 10,
    height: 120,
    wallMount: true,
    elevation: 15,
    frames: TOWELS,
    frameLabel: 'Towel',
    render: (w, d, t) => {
      const k = kit(t)
      return (
        <>
          <rect x={-w / 2} y={-d / 2 + 2} width={w} height={d - 2} rx={1.5} {...k.s()} />
          {[-1, 1].map((s) => (
            <circle key={s} cx={s * (w / 2 - 2)} cy={d / 2 - 3} r={1.8} {...k.s(t.fill2)} />
          ))}
          <line x1={-w / 2 + 2} y1={d / 2 - 3} x2={w / 2 - 2} y2={d / 2 - 3} {...k.line} />
        </>
      )
    },
  },
  {
    // By the toilet: a hand spray in its holder, its hose down to a valve on the wall.
    type: 'hand-spray',
    name: 'Hand spray (shattaf)',
    keywords: 'shattaf bidet sprayer hose toilet spray handheld washlet valve',
    category: 'Bathroom',
    width: 14,
    depth: 9,
    height: 45,
    elevation: 35,
    wallMount: true,
    render: (w, d, t) => {
      const k = kit(t)
      return (
        <>
          <rect x={-w * 0.32} y={-d / 2} width={w * 0.26} height={d * 0.45} rx={1} {...k.s()} />
          <circle cx={-w * 0.19} cy={d * 0.18} r={Math.min(2.8, d * 0.3)} {...k.s(t.fill2)} />
          <path d={`M${-w * 0.19},${d * 0.1} C${w * 0.1},${d * 0.55} ${w * 0.42},${d * 0.4} ${w * 0.3},${-d / 2 + 2}`} {...k.line} />
          <circle cx={w * 0.3} cy={-d / 2 + 2} r={1.8} {...k.s(t.ink)} />
        </>
      )
    },
  },
  {
    // A roll of paper under a small shelf for a phone.
    type: 'paper-holder',
    name: 'Paper holder with a shelf',
    keywords: 'toilet paper roll tissue holder shelf phone wc',
    category: 'Bathroom',
    width: 18,
    depth: 11,
    height: 13,
    elevation: 70,
    wallMount: true,
    render: (w, d, t) => {
      const k = kit(t)
      return (
        <>
          <rect x={-w / 2} y={-d / 2} width={w} height={d} rx={1} {...k.s()} />
          <rect x={-w / 2 + 3} y={-d / 2 + 1} width={w - 6} height={d - 2} {...k.thin} strokeDasharray="3 2" />
        </>
      )
    },
  },
  {
    // An upright electric one, in the sizes they're sold in (see model/heater), drawn dashed: it's overhead.
    type: 'water-heater',
    name: 'Water heater',
    keywords: 'electric water heater boiler geyser tank storage hot water litres liters',
    category: 'Bathroom',
    alsoIn: ['Kitchen'],
    width: 45,
    depth: 47,
    height: 57,
    elevation: 165,
    wallMount: true,
    render: (w, d, t, sym, around) => {
      const k = kit(t)
      if (sym && isGas(sym)) return gasHeater(k, w, d, sym, around?.run)
      const r = Math.min(w, d) / 2
      return (
        <>
          <rect x={-w * 0.25} y={-d / 2} width={w * 0.5} height={d - r} {...k.s()} fillOpacity={0.5} strokeDasharray="6 4" />
          <ellipse cx={0} cy={d / 2 - r} rx={w / 2} ry={r} {...k.s()} fillOpacity={0.5} strokeDasharray="6 4" />
          {/* Hot and cold, down from under it. */}
          {[-1, 1].map((s) => (
            <circle key={s} cx={s * Math.min(5, w * 0.12)} cy={d / 2 - r} r={1.6} {...k.s(s < 0 ? '#dc2626' : '#2563eb')} />
          ))}
        </>
      )
    },
  },
  {
    // Heats the water as it runs, by gas: its flue goes out through the wall behind it, or the ceiling.
    type: 'gas-heater',
    name: 'Gas water heater',
    keywords: 'gas instant instantaneous tankless boiler geyser flue chimney hot water natural gas butane cylinder litres liters minute flow',
    category: 'Bathroom',
    alsoIn: ['Kitchen'],
    ...sized(GAS_HEATERS[1]),
    elevation: 145,
    wallMount: true,
    preset: { of: HEATER, set: { style: 'gas' } },
    render: (w, d, t, sym, around) => gasHeater(kit(t), w, d, sym, around?.run),
  },
  {
    type: 'bathtub',
    name: 'Bathtub',
    category: 'Bathroom',
    width: 170,
    depth: 75,
    height: 55,
    render: (w, d, t) => {
      const k = kit(t)
      return (
        <>
          {k.box(w, d, 6)}
          <rect x={-w / 2 + 8} y={-d / 2 + 8} width={w - 16} height={d - 16} rx={d / 3} {...k.s(t.fill2)} />
          <circle cx={-w / 2 + 18} cy={0} r={3} {...k.s(t.ink)} />
        </>
      )
    },
  },
  {
    type: 'shower',
    name: 'Shower',
    category: 'Bathroom',
    width: 90,
    depth: 90,
    height: 200,
    opens: true,
    render: (w, d, t, sym, around) => {
      const k = kit(t)
      const glass = around?.glass ?? [{ side: 'front', u0: -w / 2, u1: w / 2 }]
      const door = doorRun(glass)
      return (
        <>
          {k.box(w, d)}
          <line x1={-w / 2} y1={-d / 2} x2={w / 2} y2={d / 2} {...k.thin} />
          <line x1={w / 2} y1={-d / 2} x2={-w / 2} y2={d / 2} {...k.thin} />
          {sym &&
            ownWalls(sym, glass).map((s) => {
              const b = stretchBox(s, w, d)
              return (
                <rect
                  key={`${s.side}${s.u0}`}
                  x={b.x0}
                  y={b.y0}
                  width={b.x1 - b.x0}
                  height={b.y1 - b.y0}
                  fill={t.wall}
                  fillOpacity={0.45}
                  stroke={t.wall}
                  strokeWidth={1}
                  vectorEffect="non-scaling-stroke"
                />
              )
            })}
          <circle cx={0} cy={0} r={4} {...k.s()} />
          {showerHeadMark(sym, w, d, t, sym?.screens ?? ['front'], around?.columns)}
          {door && showerDoor(k, door, w, d, doorsOf(sym ?? {}), wayIn(sym ?? {}, door.u1 - door.u0, doorsOf(sym ?? {})), sym)}
        </>
      )
    },
  },

  {
    type: 'shower-quadrant',
    name: 'Curved corner shower',
    keywords: 'quadrant round shower',
    category: 'Bathroom',
    width: 90,
    depth: 90,
    height: 200,
    opens: true,
    render: (w, d, t, sym) => {
      const k = kit(t)
      // Walls along the back and left; a quarter-round glass front with sliding doors.
      return (
        <>
          <path d={`M${-w / 2},${-d / 2} L${w / 2},${-d / 2} A${w},${d} 0 0 1 ${-w / 2},${d / 2} Z`} {...k.s()} />
          <path d={`M${w / 2 - 7},${-d / 2} A${w - 7},${d - 7} 0 0 1 ${-w / 2},${d / 2 - 7}`} {...k.thin} strokeDasharray="4 3" />
          <circle cx={-w / 2 + w * 0.35} cy={-d / 2 + d * 0.35} r={4} {...k.s()} />
          {showerHeadMark(sym, w, d, t, sym ? showerGlass(sym, () => []) : [])}
        </>
      )
    },
  },
  {
    // Neo-angle: walls along the back and left, a glass panel out from each, and a door across the cut corner.
    type: 'shower-neo',
    name: 'Cut-corner shower',
    keywords: 'neo angle neo-angle diagonal corner shower pentagon',
    category: 'Bathroom',
    width: 90,
    depth: 90,
    height: 200,
    opens: true,
    render: (w, d, t, sym) => {
      const k = kit(t)
      const s = { ...sym, width: w, depth: d } as PlanSymbol
      const { a, b } = cutLine(s)
      return (
        <>
          <path d={`M${-w / 2},${-d / 2} L${w / 2},${-d / 2} L${b.x},${b.y} L${a.x},${a.y} L${-w / 2},${d / 2} Z`} {...k.s()} />
          {cutCorner(k, s, w, d)}
          <circle cx={-w / 2 + w * 0.35} cy={-d / 2 + d * 0.35} r={4} {...k.s()} />
          {showerHeadMark(sym, w, d, t, sym ? showerGlass(sym, () => []) : [])}
        </>
      )
    },
  },

  // ---------- Electrical ----------
  {
    type: 'ac-split',
    name: 'Wall AC',
    keywords: 'ac aircon air conditioning conditioner split unit hvac cooling heating',
    category: 'Electrical',
    width: 90,
    depth: 22,
    height: 30,
    wallMount: true,
    elevation: 210,
    render: (w, d, t) => {
      const k = kit(t)
      // The unit, and the air it blows into the room.
      return (
        <>
          {k.box(w, d, 4)}
          <line x1={-w / 2 + 6} y1={d / 2 - 5} x2={w / 2 - 6} y2={d / 2 - 5} {...k.thin} />
          {[-0.3, 0, 0.3].map((f) => (
            <line key={f} x1={f * w} y1={d / 2 + 4} x2={f * w * 1.6} y2={d / 2 + 34} {...k.thin} strokeDasharray="4 4" />
          ))}
        </>
      )
    },
  },
  {
    type: 'ac-cassette',
    name: 'Ceiling AC',
    keywords: 'ac aircon air conditioning conditioner cassette ceiling 4 way hvac cooling',
    category: 'Electrical',
    width: 70,
    depth: 70,
    height: 25,
    render: (w, d, t) => {
      const k = kit(t)
      const s = Math.min(w, d) * 0.36
      return (
        <>
          {k.box(w, d, 3)}
          <rect x={-w * 0.25} y={-d * 0.25} width={w * 0.5} height={d * 0.5} {...k.thin} />
          {[-1, 1].map((v) => (
            <g key={v}>
              <rect x={-s / 2} y={v * (d / 2 - 7) - 2} width={s} height={4} {...k.s(t.fill2)} />
              <rect x={v * (w / 2 - 7) - 2} y={-s / 2} width={4} height={s} {...k.s(t.fill2)} />
            </g>
          ))}
        </>
      )
    },
  },
  {
    type: 'ac-slot',
    name: 'AC slot diffuser',
    keywords: 'ac aircon air conditioning ducted concealed linear slot diffuser grille hvac',
    category: 'Electrical',
    width: 150,
    depth: 12,
    height: 5,
    render: (w, d, t) => {
      const k = kit(t)
      return (
        <>
          {k.box(w, d, 1)}
          {[-1, 1].map((v) => (
            <line key={v} x1={-w / 2 + 3} y1={(v * d) / 5} x2={w / 2 - 3} y2={(v * d) / 5} {...k.line} />
          ))}
        </>
      )
    },
  },
  {
    type: 'ac-square',
    name: 'Square ceiling diffuser',
    keywords: 'ac aircon air conditioning ducted concealed vent diffuser square 4 way ceiling gypsum supply grille hvac',
    category: 'Electrical',
    width: 60,
    depth: 60,
    height: 5,
    render: (w, d, t) => {
      const k = kit(t)
      // The usual ceiling plan mark: its cones as squares inside one another, and a cross.
      return (
        <>
          {k.box(w, d, 1)}
          {[0.74, 0.48].map((f) => (
            <rect key={f} x={(-w * f) / 2} y={(-d * f) / 2} width={w * f} height={d * f} {...k.thin} />
          ))}
          <line x1={-w / 2} y1={-d / 2} x2={w / 2} y2={d / 2} {...k.thin} />
          <line x1={w / 2} y1={-d / 2} x2={-w / 2} y2={d / 2} {...k.thin} />
        </>
      )
    },
  },
  {
    type: 'ac-round',
    name: 'Round ceiling diffuser',
    keywords: 'ac aircon air conditioning ducted concealed vent diffuser round circular ceiling gypsum supply hvac',
    category: 'Electrical',
    width: 30,
    depth: 30,
    height: 5,
    render: (w, _d, t) => {
      const k = kit(t)
      return (
        <>
          <circle cx={0} cy={0} r={w / 2} {...k.s()} />
          {[0.7, 0.42].map((f) => (
            <circle key={f} cx={0} cy={0} r={(w / 2) * f} {...k.thin} />
          ))}
          <circle cx={0} cy={0} r={w * 0.06} {...k.s(t.ink)} />
        </>
      )
    },
  },
  {
    type: 'ac-return',
    name: 'Return air grille',
    keywords: 'ac aircon air conditioning ducted return intake extract vent grille egg crate ceiling gypsum hvac',
    category: 'Electrical',
    width: 60,
    depth: 30,
    height: 5,
    render: (w, d, t) => {
      const k = kit(t)
      // A grille, crossed once corner to corner as return air is on a ceiling plan.
      const n = Math.max(2, Math.round(w / 8))
      return (
        <>
          {k.box(w, d, 1)}
          {Array.from({ length: n - 1 }, (_, i) => {
            const x = -w / 2 + (w * (i + 1)) / n
            return <line key={i} x1={x} y1={-d / 2 + 2} x2={x} y2={d / 2 - 2} {...k.thin} strokeOpacity={0.6} />
          })}
          <line x1={-w / 2} y1={d / 2} x2={w / 2} y2={-d / 2} {...k.thin} />
        </>
      )
    },
  },
  {
    type: 'ac-floor',
    name: 'Floor AC',
    keywords: 'ac aircon air conditioning conditioner floor standing tower cabinet hvac cooling',
    category: 'Electrical',
    width: 50,
    depth: 32,
    height: 180,
    render: (w, d, t) => {
      const k = kit(t)
      return (
        <>
          {k.box(w, d, 6)}
          {[-0.25, 0, 0.25].map((f) => (
            <line key={f} x1={f * w} y1={d / 2 - 2} x2={f * w} y2={d / 2 - 9} {...k.thin} />
          ))}
        </>
      )
    },
  },
  {
    type: 'ac-outdoor',
    name: 'Outdoor AC',
    keywords: 'ac aircon air conditioning outdoor unit condenser compressor balcony hvac',
    category: 'Electrical',
    width: 85,
    depth: 32,
    height: 60,
    render: (w, d, t) => {
      const k = kit(t)
      const r = Math.min(w * 0.3, d * 0.42)
      return (
        <>
          {k.box(w, d, 2)}
          <circle cx={-w * 0.12} cy={0} r={r} {...k.thin} />
          <line x1={-w * 0.12 - r} y1={0} x2={-w * 0.12 + r} y2={0} {...k.thin} />
          <line x1={-w * 0.12} y1={-r} x2={-w * 0.12} y2={r} {...k.thin} />
        </>
      )
    },
  },
  {
    type: 'outlet',
    name: 'Outlet',
    category: 'Electrical',
    width: 20,
    depth: 20,
    height: 30,
    wallMount: true,
    render: (w, d, t) => {
      const k = kit(t)
      return (
        <>
          <circle cx={0} cy={0} r={Math.min(w, d) / 2} {...k.s()} />
          <line x1={-w / 2} y1={0} x2={w / 2} y2={0} {...k.line} />
          <line x1={-w / 5} y1={-d / 2} x2={-w / 5} y2={0} {...k.line} />
          <line x1={w / 5} y1={-d / 2} x2={w / 5} y2={0} {...k.line} />
        </>
      )
    },
  },
  {
    type: 'switch',
    name: 'Light switch',
    category: 'Lighting',
    width: 20,
    depth: 20,
    height: 110,
    fixture: 'switch',
    wallMount: true,
    render: (w, d, t) => {
      const k = kit(t)
      return (
        <>
          <circle cx={0} cy={0} r={Math.min(w, d) / 3} {...k.s()} />
          <line x1={w / 5} y1={-d / 5} x2={w / 2} y2={-d / 2} {...k.line} />
        </>
      )
    },
  },
  {
    type: 'light',
    name: 'Ceiling light',
    category: 'Lighting',
    width: 30,
    depth: 30,
    height: 8,
    fixture: 'ceiling',
    render: (w, d, t, sym) => {
      const k = kit(t)
      return (
        <>
          <circle cx={0} cy={0} r={Math.min(w, d) / 2} {...k.s(glow(sym))} />
          <line x1={-w / 2.8} y1={-d / 2.8} x2={w / 2.8} y2={d / 2.8} {...k.line} />
          <line x1={w / 2.8} y1={-d / 2.8} x2={-w / 2.8} y2={d / 2.8} {...k.line} />
        </>
      )
    },
  },

  // ---------- Lighting ----------
  spotInLibrary('spot', 'Spotlight', 'downlight recessed', {}),
  spotInLibrary('spot-frameless', 'Frameless spotlight', 'downlight recessed trimless plastered in seamless deep', { kind: 'deep', rim: 'none' }),
  spotInLibrary('spot-double', 'Double spotlight', 'downlight recessed twin two lamps', { lamps: 2, shape: 'framed' }),
  spotInLibrary('spot-triple', 'Triple spotlight', 'downlight recessed three lamps', { lamps: 3, shape: 'framed' }),
  spotInLibrary('spot-linear', 'Linear spotlight', 'downlight recessed laser blade row cells', { kind: 'linear' }),
  spotInLibrary('spot-surface', 'Surface-mounted spotlight', 'downlight can cylinder ceiling tube', { kind: 'surface', hole: 8 }),
  {
    type: 'led-profile',
    name: 'LED profile',
    category: 'Lighting',
    width: 120,
    depth: 6,
    height: 7,
    fixture: 'profile',
    render: (w, d, t, sym) => {
      const k = kit(t)
      return (
        <>
          <rect x={-w / 2} y={-d / 2} width={w} height={d} rx={1} {...k.s(glow(sym))} />
          <line x1={-w / 2 + 3} y1={0} x2={w / 2 - 3} y2={0} {...k.thin} strokeDasharray="6 4" />
        </>
      )
    },
  },
  {
    type: 'track',
    name: 'Magnetic track',
    category: 'Lighting',
    frames: TRACK_FRAMES,
    width: 200,
    depth: 5,
    height: 5,
    fixture: 'track',
    render: (w, d, t, sym) => {
      const k = kit(t)
      const mods = sym?.modules ?? [
        { id: 'a', kind: 'spot' as const, offset: w * 0.2 },
        { id: 'b', kind: 'linear' as const, offset: w * 0.5 },
        { id: 'c', kind: 'spot' as const, offset: w * 0.8 },
      ]
      return (
        <>
          <rect x={-w / 2} y={-d / 2} width={w} height={d} {...k.s(t.ink)} />
          {mods.map((m) => {
            const x = m.offset - w / 2
            if (m.kind === 'spot') return <circle key={m.id} cx={x} cy={0} r={7} {...k.s(glow(sym))} />
            if (m.kind === 'linear') {
              return <rect key={m.id} x={x - 18} y={-5} width={36} height={10} rx={2} {...k.s(glow(sym))} />
            }
            // A pendant: its shade round, a cross on it (it hangs).
            if (m.kind === 'pendant') {
              return (
                <g key={m.id}>
                  <circle cx={x} cy={0} r={9} {...k.s(glow(sym))} />
                  <path d={`M${x - 5},${-5} L${x + 5},${5} M${x + 5},${-5} L${x - 5},${5}`} {...k.thin} />
                </g>
              )
            }
            // A folding spot: its head, folded over to one side; a wall washer: its lens along the side it lights.
            if (m.kind === 'folding') {
              return (
                <g key={m.id}>
                  <rect x={x - 12} y={-3} width={24} height={9} rx={2} {...k.s(glow(sym))} />
                  <line x1={x - 12} y1={-3} x2={x + 12} y2={-3} {...k.line} />
                </g>
              )
            }
            if (m.kind === 'washer') {
              return (
                <g key={m.id}>
                  <rect x={x - 15} y={-4} width={30} height={8} rx={1.5} {...k.s()} />
                  <rect x={x - 14} y={1} width={28} height={3} {...k.s(glow(sym))} />
                </g>
              )
            }
            return (
              <g key={m.id}>
                <rect x={x - 14} y={-6} width={28} height={12} rx={2} {...k.s()} />
                {[-8, 0, 8].map((o) => (
                  <circle key={o} cx={x + o} cy={0} r={3} {...k.s(glow(sym))} />
                ))}
              </g>
            )
          })}
        </>
      )
    },
  },
  {
    type: 'cove-light',
    name: 'Cove / hidden light',
    category: 'Lighting',
    width: 90,
    depth: 70,
    height: 2,
    fixture: 'cove',
    render: (w, d, t, sym) => (
      <>
        <rect x={-w / 2} y={-d / 2} width={w} height={d} fill="none" stroke={t.ink} strokeWidth={1} vectorEffect="non-scaling-stroke" />
        <rect
          x={-w / 2 + 8}
          y={-d / 2 + 8}
          width={w - 16}
          height={d - 16}
          fill="none"
          stroke={sym?.light?.color === 'cool' ? '#60a5fa' : AMBER}
          strokeWidth={2.5}
          strokeDasharray="3 3"
          vectorEffect="non-scaling-stroke"
        />
      </>
    ),
  },
  {
    // The LED in a room's shadow gaps; added from the room's ceiling settings.
    type: 'gap-light',
    name: 'Shadow gap light',
    category: 'Lighting',
    width: 90,
    depth: 70,
    height: 1,
    fixture: 'gap',
    hidden: true,
    render: (w, d, _t, sym) => (
      <rect x={-w / 2} y={-d / 2} width={w} height={d} fill="none" stroke={glow(sym)} strokeWidth={2.5} strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
    ),
  },
  {
    // The LED in a room's curtain pockets, lighting the curtains; added from the room's ceiling settings.
    type: 'pocket-light',
    name: 'Curtain pocket light',
    category: 'Lighting',
    width: 90,
    depth: 70,
    height: 1,
    fixture: 'gap',
    hidden: true,
    render: (w, d, _t, sym) => (
      <rect x={-w / 2} y={-d / 2} width={w} height={d} fill="none" stroke={glow(sym)} strokeWidth={2.5} strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
    ),
  },
  {
    type: 'pendant',
    name: 'Pendant light',
    category: 'Lighting',
    width: 40,
    depth: 40,
    height: 30,
    elevation: 165,
    fixture: 'pendant',
    keywords: 'hanging lamp dome globe ring cluster drum lantern bell',
    render: (w, _d, t, sym) => {
      const k = kit(t)
      const r = w / 2
      const style = sym?.style ?? 'cone'
      if (style === 'cluster') {
        return (
          <>
            <circle cx={0} cy={0} r={r} {...k.thin} strokeDasharray="4 3" fill="none" />
            {[0, 1, 2, 3, 4].map((i) => {
              const a = (i / 5) * Math.PI * 2
              return <circle key={i} cx={Math.cos(a) * r * 0.55} cy={Math.sin(a) * r * 0.55} r={r * 0.25} {...k.s(glow(sym))} />
            })}
          </>
        )
      }
      if (style === 'lantern') {
        return (
          <>
            <rect x={-r} y={-r} width={w} height={w} {...k.s()} strokeDasharray="4 3" />
            <rect x={-r * 0.55} y={-r * 0.55} width={r * 1.1} height={r * 1.1} {...k.s(glow(sym))} />
          </>
        )
      }
      return (
        <>
          <circle cx={0} cy={0} r={r} {...k.s()} strokeDasharray={style === 'globe' || style === 'drum' ? undefined : '4 3'} />
          {style === 'ring' ? (
            <circle cx={0} cy={0} r={r * 0.8} fill="none" stroke={glow(sym)} strokeWidth={3} vectorEffect="non-scaling-stroke" />
          ) : (
            <circle cx={0} cy={0} r={style === 'globe' || style === 'drum' ? r * 0.7 : w / 5} {...k.s(glow(sym))} />
          )}
          {(style === 'cone' || style === 'dome') && (
            <>
              <line x1={-r} y1={0} x2={r} y2={0} {...k.thin} />
              <line x1={0} y1={-r} x2={0} y2={r} {...k.thin} />
            </>
          )}
        </>
      )
    },
  },
  {
    type: 'linear-pendant',
    name: 'Linear pendant',
    category: 'Lighting',
    width: 120,
    depth: 12,
    height: 8,
    elevation: 170,
    fixture: 'linear-pendant',
    render: (w, d, t, sym) => {
      const k = kit(t)
      return (
        <>
          <rect x={-w / 2} y={-d / 2} width={w} height={d} rx={d / 2} {...k.s()} strokeDasharray="4 3" />
          <rect x={-w / 2 + 6} y={-d / 6} width={w - 12} height={d / 3} {...k.s(glow(sym))} />
        </>
      )
    },
  },
  {
    type: 'chandelier',
    name: 'Chandelier',
    category: 'Lighting',
    width: 70,
    depth: 70,
    height: 60,
    elevation: 190,
    fixture: 'chandelier',
    keywords: 'crystal led rings cascade sputnik',
    render: (w, _d, t, sym) => {
      const k = kit(t)
      const r = w / 2
      const style = sym ? styleOf(sym) : 'classic'
      if (style === 'led-rings' || style === 'led-tilted') {
        return (
          <>
            {[1, 0.72, 0.46].map((f, i) =>
              style === 'led-rings' ? (
                <circle key={i} cx={0} cy={0} r={r * f} fill="none" stroke={glow(sym)} strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
              ) : (
                <ellipse key={i} cx={0} cy={0} rx={r * f} ry={r * f * 0.45} transform={`rotate(${i * 60})`} fill="none" stroke={glow(sym)} strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
              ),
            )}
          </>
        )
      }
      if (style === 'led-cascade' || style === 'crystal') {
        return (
          <>
            <circle cx={0} cy={0} r={r} {...k.thin} strokeDasharray="4 3" />
            {Array.from({ length: 14 }, (_, i) => {
              const a = i * 2.4
              const rr = r * (0.2 + 0.75 * ((i + 1) / 14))
              return <circle key={i} cx={Math.cos(a) * rr} cy={Math.sin(a) * rr} r={r * 0.06} {...k.s(style === 'crystal' ? t.fill : glow(sym))} />
            })}
          </>
        )
      }
      if (style === 'sputnik') {
        return (
          <>
            {Array.from({ length: 12 }, (_, i) => {
              const a = (i / 12) * Math.PI * 2
              return (
                <g key={i}>
                  <line x1={0} y1={0} x2={Math.cos(a) * r * 0.9} y2={Math.sin(a) * r * 0.9} {...k.line} />
                  <circle cx={Math.cos(a) * r * 0.9} cy={Math.sin(a) * r * 0.9} r={r * 0.09} {...k.s(glow(sym))} />
                </g>
              )
            })}
            <circle cx={0} cy={0} r={r * 0.12} {...k.s()} />
          </>
        )
      }
      return (
        <>
          <circle cx={0} cy={0} r={r} {...k.thin} strokeDasharray="4 3" />
          {[0, 60, 120, 180, 240, 300].map((a) => {
            const x = Math.cos((a * Math.PI) / 180) * r * 0.75
            const y = Math.sin((a * Math.PI) / 180) * r * 0.75
            return (
              <g key={a}>
                <line x1={0} y1={0} x2={x} y2={y} {...k.line} />
                <circle cx={x} cy={y} r={r * 0.14} {...k.s(glow(sym))} />
              </g>
            )
          })}
          <circle cx={0} cy={0} r={r * 0.16} {...k.s(t.ink)} />
        </>
      )
    },
  },
  {
    // A small glass globe hung low, beside a bed.
    type: 'bedside-pendant',
    name: 'Bedside pendant',
    keywords: 'hanging lamp nightstand globe low drop',
    category: 'Lighting',
    alsoIn: ['Bedroom'],
    width: 14,
    depth: 14,
    height: 14,
    elevation: 95,
    fixture: 'pendant',
    preset: { of: 'pendant', set: { style: 'globe' } },
    render: (w, _d, t, sym) => {
      const k = kit(t)
      return <circle cx={0} cy={0} r={w / 2} {...k.s(glow(sym))} />
    },
  },
  {
    type: 'wall-light',
    name: 'Wall light',
    category: 'Lighting',
    width: 30,
    depth: 15,
    height: 25,
    elevation: 180,
    fixture: 'wall',
    wallMount: true,
    keywords: 'sconce bedside reading globe lamp picture light up down shade',
    frames: WALL_LIGHT_METALS,
    frameLabel: 'Metal',
    render: (w, d, t, sym) => {
      const k = kit(t)
      const style = sym && styleOf(sym)
      if (style && style !== 'half') {
        const r = Math.min(w, d) / 2
        return (
          <>
            <line x1={0} y1={-d / 2} x2={0} y2={d / 2 - r} {...k.line} />
            {style === 'bar' ? <rect x={-w / 2} y={d / 2 - 4} width={w} height={4} rx={1} {...k.s(glow(sym))} /> : <circle cx={0} cy={d / 2 - r} r={r} {...k.s(glow(sym))} />}
            <line x1={-Math.min(w / 2, 5)} y1={-d / 2} x2={Math.min(w / 2, 5)} y2={-d / 2} {...k.s()} strokeWidth={2} />
          </>
        )
      }
      return (
        <>
          <path d={`M${-w / 2},${-d / 2} A${w / 2},${d} 0 0 0 ${w / 2},${-d / 2} Z`} {...k.s(glow(sym))} />
          <line x1={-w / 2} y1={-d / 2} x2={w / 2} y2={-d / 2} {...k.s()} strokeWidth={2} />
        </>
      )
    },
  },

  // ---------- Ceilings (gypsum board) ----------
  ...(['flat', 'tray', 'cove', 'floating', 'stepped'] as const).map(
    (style): SymbolDef => ({
      type: `ceiling-${style}`,
      name: {
        flat: 'Flat drop ceiling',
        tray: 'Tray ceiling',
        cove: 'Cove ceiling',
        floating: 'Floating panel',
        stepped: 'Double step',
      }[style],
      category: 'Ceilings',
      width: 120,
      depth: 90,
      height: 0,
      ceilingStyle: style,
      render: (_w, _d, t) => ceilingIcon(style, t),
    }),
  ),
  {
    type: 'gypsum-box',
    name: 'Gypsum box',
    category: 'Ceilings',
    width: 120,
    depth: 60,
    height: 30,
    hangs: true,
    render: (w, d, t) => {
      const k = kit(t)
      const hatch = t.dark ? '#52525b' : '#d4d4d8'
      return (
        <>
          <rect x={-w / 2} y={-d / 2} width={w} height={d} {...k.s(hatch)} strokeDasharray="6 4" />
          <line x1={-w / 2} y1={-d / 2} x2={w / 2} y2={d / 2} {...k.thin} />
          <line x1={w / 2} y1={-d / 2} x2={-w / 2} y2={d / 2} {...k.thin} />
        </>
      )
    },
  },

  // ---------- Other ----------
  {
    type: 'stairs',
    name: 'Stairs',
    category: 'Other',
    width: 100,
    depth: 280,
    height: 280,
    render: (w, d, t) => {
      const k = kit(t)
      const steps = Math.max(2, Math.round(d / 28))
      return (
        <>
          {k.box(w, d)}
          {Array.from({ length: steps - 1 }, (_, i) => {
            const y = -d / 2 + ((i + 1) * d) / steps
            return <line key={i} x1={-w / 2} y1={y} x2={w / 2} y2={y} {...k.thin} />
          })}
          <path
            d={`M0,${d / 2 - 10} V${-d / 2 + 14} M-8,${-d / 2 + 26} L0,${-d / 2 + 12} L8,${-d / 2 + 26}`}
            {...k.line}
          />
        </>
      )
    },
  },
  {
    type: 'column',
    name: 'Column',
    keywords: 'pillar post',
    category: 'Other',
    width: 30,
    depth: 30,
    height: 250,
    fullHeight: true,
    render: (w, d, t) => kit(t).box(w, d, 0, t.wall),
  },
  {
    // Drawn the way plans show what's overhead: dashed, with its centre line.
    type: 'beam',
    name: 'Beam',
    keywords: 'girder lintel joist ceiling structure concrete',
    category: 'Other',
    width: 300,
    depth: 25,
    height: 50,
    hangs: true,
    render: (w, d, t) => (
      <>
        <rect x={-w / 2} y={-d / 2} width={w} height={d} fill={t.wall} fillOpacity={0.14} stroke={t.ink} strokeWidth={1.4} strokeDasharray="9 5" vectorEffect="non-scaling-stroke" />
        <line x1={-w / 2} y1={0} x2={w / 2} y2={0} stroke={t.ink} strokeOpacity={0.55} strokeWidth={0.9} strokeDasharray="14 4 2 4" vectorEffect="non-scaling-stroke" />
      </>
    ),
  },
  {
    type: 'person',
    name: 'Person',
    keywords: 'people human man woman child figure scale body',
    category: 'People',
    width: 45,
    depth: 30,
    height: 175,
    frames: OUTFITS,
    frameLabel: 'Outfit',
    render: (w, d, t, sym) => personGlyph(w, d, t, sym),
  },
  {
    // A wall standing on its own in a room (drawn with the Wall tool, end to end): up to the ceiling or lower, maybe
    // with glass above it; finished like the room's walls or painted.
    type: 'partition',
    name: 'Wall',
    keywords: 'wall partition half wall pony wall low wall divider stub freestanding screen',
    category: 'Other',
    width: 120,
    depth: 10,
    height: 110,
    frames: PARTITION_FINISHES,
    frameLabel: 'Finish',
    render: partitionPlan,
  },
  {
    // A half wall beside a toilet or a shower: as high as a wall-hung toilet's box, with a stone shelf as it has, so the
    // two line up (and a shower's glass on that side sits on it; see model/shower).
    type: 'half-wall',
    name: 'Half wall',
    keywords: 'partition pony wall low wall toilet divider ledge shelf privacy',
    category: 'Bathroom',
    alsoIn: ['Other'],
    width: 100,
    depth: 10,
    height: LEDGE_HEIGHT,
    preset: { of: 'partition', set: { partial: true, shelf: true } },
    render: partitionPlan,
  },
  {
    // The same with glass from its shelf up to the ceiling.
    type: 'half-wall-glass',
    name: 'Half wall with glass',
    keywords: 'partition pony wall low wall glass screen toilet shower divider privacy',
    category: 'Bathroom',
    alsoIn: ['Other'],
    width: 100,
    depth: 10,
    height: LEDGE_HEIGHT,
    preset: { of: 'partition', set: { partial: true, shelf: true, glassTop: true } },
    render: partitionPlan,
  },
  {
    // Wood slats, panels, upholstery or stone over part of a wall, or all of it (see model/panelling).
    type: 'wall-panel',
    name: 'Wall panelling',
    keywords: 'cladding slats fluted panels wainscot moulding boiserie headboard accent wall feature wall wood marble',
    category: 'Other',
    alsoIn: ['Bedroom', 'Living'],
    width: 200,
    depth: 4,
    height: 240,
    wallMount: true,
    render: panelPlan,
  },
  {
    type: 'bed-wall',
    name: 'Bed wall',
    keywords: 'headboard panelling cladding slats ledge upholstered bedroom feature wall accent wood',
    category: 'Bedroom',
    width: 300,
    depth: 10,
    height: 240,
    preset: { of: 'wall-panel', set: { toCeiling: true, led: true, light: { color: 'warm', brightness: 1 }, panel: { layout: 'ledge', ledge: 122, head: { look: 'channels' }, lights: ['ledge'] } } },
    wallMount: true,
    render: panelPlan,
  },
  {
    type: 'tv-wall',
    name: 'TV wall',
    keywords: 'panelling cladding slats fluted television feature wall accent wood marble',
    category: 'Living',
    width: 260,
    depth: 4,
    height: 240,
    preset: { of: 'wall-panel', set: { toCeiling: true, panel: { face: { look: 'fine' } } } },
    wallMount: true,
    render: panelPlan,
  },
  {
    // A column partly built into a wall, standing out of it into the room.
    type: 'wall-post',
    name: 'Column in a wall',
    keywords: 'post pillar pilaster wall column',
    category: 'Other',
    width: 30,
    depth: 20,
    height: 250,
    wallMount: true,
    fullHeight: true,
    render: (w, d, t) => kit(t).box(w, d, 0, t.wall),
  },
  {
    type: 'label',
    name: 'Text label',
    category: 'Other',
    width: 120,
    depth: 30,
    height: 0,
    render: (_w, d, t, sym) => (
      <text
        x={0}
        y={0}
        fontSize={d}
        textAnchor="middle"
        dominantBaseline="central"
        fill={t.label}
        fontFamily="system-ui, sans-serif"
      >
        {sym?.label || tr('Label')}
      </text>
    ),
  },
]

export const SYMBOL_MAP = new Map(SYMBOLS.map((d) => [d.type, d]))

/** Light fixtures and cabinets with LEDs: the items with light settings. */
export function givesLight(sym: PlanSymbol) {
  const f = SYMBOL_MAP.get(sym.type)?.fixture
  return (!!f && f !== 'switch') || !!sym.led
}

export const CATEGORIES: SymbolCategory[] = [
  'Doors & Windows',
  'Lighting',
  'Ceilings',
  'Living',
  'Bedroom',
  'Kitchen',
  'Bathroom',
  'Electrical',
  'People',
  'Other',
]
