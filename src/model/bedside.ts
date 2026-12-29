/**
 * What goes with a bed wall: beds with a headboard of their own or without one, and nightstands on legs, floating, round
 * or square. How each is made, from its size and its choices: the plan, the 3D view, the panel and the takeoff read it here.
 */
import { BEDS, isPadded } from './beds'
import { CREAM, faceOf, OAK, stuffOf, TAUPE, WALNUT, WHITE } from './joinery'
import type { FaceOf, StuffOf } from './joinery'
import { faceOutAt, HEADS, panelBuilt, panels } from './panelling'
import { symbolPose } from './project'
import { styleOf } from './symbols'
import type { BedOptions, Face, Floor, Joinery, PlanSymbol, Stuff } from './types'

/** A nightstand's styles that hang on the wall, clear of the floor. */
export const FLOATING = new Set(['floating', 'shelf', 'rounded'])

/** How a nightstand (in any style but the usual one, on legs) is made. */
export interface Bedside {
  style: string
  /** Its box: from how high to how high, and its top's thickness, over it. */
  y0: number
  y1: number
  top: number
  /** How far its box is in from its top's front, and its free side. */
  inset: number
  /** The free front corner's radius (on its right, or left flipped); all round, for a pedestal. */
  corner: number
  drawers: number
  body: StuffOf
  front: FaceOf
  topOf: StuffOf
  lamp: boolean
}

/** What a nightstand's box is made of as usual: a light body under a wooden top. */
const BEDSIDE_BODY = CREAM

export function bedsideOf(sym: PlanSymbol): Bedside {
  const style = styleOf(sym)!
  const j = sym.joinery ?? {}
  const h = sym.height
  const top = style === 'shelf' ? Math.min(4, h / 2) : style === 'rounded' ? 3 : style === 'cube' ? 0 : 2.4
  const usual: Stuff = style === 'floating' || style === 'rounded' ? BEDSIDE_BODY : OAK
  const body = stuffOf(j.body ?? usual)
  const drawers = style === 'shelf' ? 0 : (j.drawers ?? (style === 'cube' || style === 'slatted' ? 2 : 1))
  const y1 = h - top
  // Floating, a drawer is about as high as a book is; the rest stand on the floor, over a plinth set back under them.
  const y0 = style === 'shelf' ? y1 : FLOATING.has(style) ? Math.max(4, y1 - 20 * Math.max(1, drawers) * (drawers > 1 ? 0.85 : 1)) : style === 'pedestal' ? 2 : 5
  const front: Face = j.front ?? (style === 'rounded' || style === 'slatted' ? { look: 'fine' } : style === 'pedestal' ? { look: 'fluted' } : { look: 'panels' })
  return {
    style,
    y0,
    y1,
    top,
    inset: style === 'cube' ? 0 : style === 'rounded' ? 3 : 0.8,
    corner: style === 'pedestal' ? Math.min(sym.width, sym.depth) / 2 : style === 'rounded' ? Math.min(20, sym.width * 0.45, sym.depth * 0.6) : 0,
    drawers,
    body,
    // Its front's in its own material, unless it's another: slats in oak on a light body; a flat one like its body.
    front: faceOf({ ...front, stuff: front.stuff ?? (front.look === 'panels' || front.look === 'frames' ? (body.kind === 'wood' ? `wood:${body.id}` : body.kind === 'paint' ? `paint:${body.id}` : undefined) : undefined) }),
    topOf: stuffOf(j.top ?? (style === 'cube' ? (j.body ?? usual) : OAK)),
    lamp: j.lamp ?? false,
  }
}

/** The usual nightstand (on legs) has a lamp on it unless it's taken away; the others don't until they're given one. */
export const hasLamp = (sym: PlanSymbol) => sym.joinery?.lamp ?? styleOf(sym) === 'legs'

// ---------- Beds ----------

/** A bed's own headboard as usual where it isn't said (cm). */
export const BED_HEAD = { height: 108 }

/**
 * Whether a bed stands against panelling that has a headboard there: its own is left out, unless it's been given one.
 */
export function headOnWall(sym: PlanSymbol, floor: Floor): boolean {
  if (!BEDS.has(sym.type)) return false
  return panels(floor).some((p) => {
    const b = panelBuilt(p, floor)
    if (!b.head) return false
    const pose = symbolPose(p, floor.rooms)
    if (Math.cos(((sym.rotation - pose.rotation) * Math.PI) / 180) < 0.98) return false
    const r = (pose.rotation * Math.PI) / 180
    const [dx, dy] = [sym.x - pose.x, sym.y - pose.y]
    const x = (dx * Math.cos(r) + dy * Math.sin(r)) * (p.flipX ? -1 : 1)
    const back = -dx * Math.sin(r) + dy * Math.cos(r) + p.depth / 2 - sym.depth / 2
    const over = Math.min(b.head.x1, x + sym.width / 2) - Math.max(b.head.x0, x - sym.width / 2)
    return over > sym.width * 0.4 && back < faceOutAt(b, b.head) + 25 && back > -5
  })
}

/** A bed's own headboard: none, or how it looks (as it's always been, where nothing's chosen: undefined). */
export function bedHead(sym: PlanSymbol, floor?: Floor): { off: boolean; look?: Exclude<BedOptions['head'], boolean>; onWall: boolean } {
  const onWall = !!floor && headOnWall(sym, floor)
  const h = sym.bed?.head
  if (h === false || (h === undefined && onWall)) return { off: true, onWall }
  return { off: false, look: typeof h === 'object' ? h : undefined, onWall }
}

/** A bed as it's built where it stands: without its own headboard where the wall has one. (The same item where nothing's different.) */
export const bedAsBuilt = (sym: PlanSymbol, floor: Floor): PlanSymbol => (sym.bed?.head === undefined && headOnWall(sym, floor) ? { ...sym, bed: { ...sym.bed, head: false } } : sym)

/** What a bed's headboard is upholstered in, unless it's been given a fabric of its own: with padded sides, the same as them. */
export const headCloth = (sym: PlanSymbol): Stuff => (isPadded(sym) && sym.bed?.frame) || TAUPE

/** How many channels or squares a bed's headboard has as usual, `w` across. */
export const headPieces = (look: keyof typeof HEADS, w: number) => (look === 'channels' ? Math.max(3, Math.round(w / 25)) : look === 'squares' ? Math.max(2, Math.round(w / 40)) : 1)

// ---------- Ready-made looks for nightstands ----------

export interface NightLook {
  id: string
  name: string
  style: string
  size: [width: number, depth: number, height: number]
  joinery?: Joinery
  led?: boolean
}

export const NIGHT_LOOKS: NightLook[] = [
  { id: 'legs', name: 'On legs', style: 'legs', size: [45, 40, 55] },
  { id: 'rounded', name: 'Floating, a rounded corner', style: 'rounded', size: [53, 40, 56] },
  { id: 'light', name: 'Floating, light under it', style: 'floating', size: [50, 38, 50], led: true },
  { id: 'walnut', name: 'Walnut, two drawers', style: 'floating', size: [50, 40, 54], joinery: { body: WALNUT, top: WALNUT, front: { look: 'panels', stuff: WALNUT }, drawers: 2, handle: 'bar' } },
  { id: 'marble', name: 'White with a marble top', style: 'floating', size: [50, 40, 52], joinery: { body: WHITE, front: { look: 'fluted', stuff: WHITE }, top: 'stone:galala' } },
  { id: 'shelf', name: 'Floating shelf', style: 'shelf', size: [45, 30, 52] },
  { id: 'pedestal', name: 'Fluted pedestal', style: 'pedestal', size: [42, 42, 52] },
  { id: 'cube', name: 'Lacquered cube', style: 'cube', size: [45, 42, 45], joinery: { body: CREAM, front: { look: 'panels', stuff: CREAM }, handle: 'knob' } },
]

export function wearNight(s: PlanSymbol, l: NightLook) {
  ;[s.width, s.depth, s.height] = l.size
  if (l.style === 'legs') delete s.style
  else s.style = l.style
  const lamp = s.joinery?.lamp
  // (Its lamp stays, or stays away.)
  if (l.joinery || lamp !== undefined) s.joinery = { ...structuredClone(l.joinery), ...(lamp !== undefined && { lamp }) }
  else delete s.joinery
  if (l.led) s.led = true
  else delete s.led
}

export function nightOf(sym: PlanSymbol): string | undefined {
  const key = (s: PlanSymbol) => {
    const { lamp: _, ...rest } = s.joinery ?? {}
    return JSON.stringify([styleOf(s), rest, !!s.led])
  }
  return NIGHT_LOOKS.find((l) => {
    const worn = structuredClone(sym)
    wearNight(worn, l)
    return key(worn) === key(sym)
  })?.id
}
