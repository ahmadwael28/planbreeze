/**
 * Built-in joinery: what wall panelling, a corner dressing table and a TV unit with a desk have in common. What they're
 * made of (woods, paints, fabrics, stones, metals), how a front looks (slats, flutes, flat panels, frames, upholstery…),
 * what they stand on, their handles, and the outline of a curved top. The plan, the 3D view, the panels and the takeoff
 * all read these, so they never disagree.
 */
import { SLAT_BACKING, SLAT_LOOKS } from './doors'
import type { SlatLook, SlatSize } from './doors'
import { FINISHES } from './finishes'
import { metalOf, METALS } from './metals'
import type { Metal } from './metals'
import { DOOR_FINISHES, WORKTOPS } from './symbols'
import type { FrameColor, Worktop } from './symbols'
import type { Face, FaceLook, Stuff } from './types'

// ---------- What it's made of ----------

export type StuffKind = 'wood' | 'paint' | 'fabric' | 'stone' | 'metal'

export const STUFF_KINDS: Record<StuffKind, { name: string }> = {
  wood: { name: 'Wood' },
  paint: { name: 'Painted' },
  fabric: { name: 'Fabric' },
  stone: { name: 'Stone' },
  metal: { name: 'Metal' },
}

const named = (list: FrameColor[], ...names: string[]) => names.map((n) => list.find((c) => c.name === n)!)

/** The woods it comes in: the ones slats, laminate and parquet do. */
export const WOODS: FrameColor[] = [
  ...named(FINISHES.slats.colors, 'Oak', 'Light oak'),
  ...named(FINISHES.hdf.colors, 'Smoked oak'),
  ...named(FINISHES.slats.colors, 'Walnut'),
  ...named(FINISHES.parquet.colors, 'Teak', 'Mahogany'),
  ...named(FINISHES.slats.colors, 'Grey', 'Black', 'White'),
]
export const PAINTS: FrameColor[] = FINISHES.paint.colors
/** What it's upholstered in. */
export const FABRICS: FrameColor[] = [
  { name: 'Taupe', hex: '#8b7f6f' },
  { name: 'Linen', hex: '#d9cfbf' },
  { name: 'Cream', hex: '#ece4d6' },
  { name: 'Grey', hex: '#8f8f8d' },
  { name: 'Charcoal', hex: '#48494b' },
  { name: 'Navy', hex: '#2c3a55' },
  { name: 'Forest green', hex: '#3f5145' },
  { name: 'Terracotta', hex: '#b4664a' },
  { name: 'Cognac', hex: '#9a5b34' },
]

/** A material settled: its kind, which (a stone's or metal's id, else its color), what it's called and its color. */
export interface StuffOf {
  kind: StuffKind
  id: string
  name: string
  hex: string
  stone?: Worktop
  metal?: Metal
}

export const stuff = (kind: StuffKind, id: string): Stuff => `${kind}:${id}`
export const OAK = stuff('wood', FINISHES.slats.colors[0].hex)
export const WALNUT = stuff('wood', '#6a4a32')
export const WHITE = stuff('paint', '#f3f1ec')
export const CREAM = stuff('paint', '#ebe4d6')
export const TAUPE = stuff('fabric', FABRICS[0].hex)

/** What there's to choose from in a kind of material: its value, name and color. */
export function choicesOf(kind: StuffKind): { value: Stuff; name: string; hex: string; stone?: Worktop; metal?: Metal }[] {
  if (kind === 'stone') return WORKTOPS.filter((w) => w.kind !== 'wood').map((w) => ({ value: stuff(kind, w.id), name: w.name, hex: w.color, stone: w }))
  if (kind === 'metal') return METALS.map((m) => ({ value: stuff(kind, m.id), name: m.name, hex: m.hex, metal: m }))
  return (kind === 'wood' ? WOODS : kind === 'paint' ? PAINTS : FABRICS).map((c) => ({ value: stuff(kind, c.hex), name: c.name, hex: c.hex }))
}

/** A material by its value ("wood:#c09466", "stone:galala"…): a color of none of the lists' is a custom one. */
export function stuffOf(value: Stuff): StuffOf {
  const at = value.indexOf(':')
  const kind = value.slice(0, at) as StuffKind
  const id = value.slice(at + 1)
  if (kind === 'stone') {
    const stone = WORKTOPS.find((w) => w.id === id) ?? WORKTOPS[0]
    return { kind, id: stone.id, name: stone.name, hex: stone.color, stone }
  }
  if (kind === 'metal') {
    const metal = metalOf(id, 'brass')
    return { kind, id: metal.id, name: metal.name, hex: metal.hex, metal }
  }
  // (A panel over a door is in the door's own finish: see panelOver.)
  const known = [...choicesOf(kind), ...DOOR_FINISHES].find((c) => c.hex.toLowerCase() === id.toLowerCase())
  return { kind, id, name: known?.name ?? 'Custom color', hex: id }
}

// ---------- How a front looks ----------

export interface FaceDef {
  name: string
  hint: string
  /** What it can be made of, and what it usually is. */
  kinds: StuffKind[]
  usual: Stuff
  /** How wide its pieces are (cm): what that's called, as usual, and between what. */
  size?: { name: string; usual: number; min: number; max: number }
  /** It can be laid across, too. */
  turns?: boolean
  /** Slats, in one of their looks. */
  slats?: SlatLook
  /** How far it stands out at least (cm), on what's behind it. */
  relief: number
}

const slatted = (look: SlatLook, name: string, hint: string, relief: number): FaceDef => ({ name, hint, kinds: ['wood', 'paint', 'metal'], usual: OAK, turns: true, slats: look, relief })

/** Every look a front or a panel comes in. (The slats' reliefs: their depth on their backing, see SLAT_LOOKS.) */
export const FACES: Record<FaceLook, FaceDef> = {
  fine: slatted('fine', 'Fine slats', '1.6 cm slats, 1 cm apart, on a dark backing', 2),
  acoustic: slatted('acoustic', 'Acoustic', '3 cm slats on a dark felt backing', 2.6),
  battens: slatted('battens', 'Open battens', '4 cm battens, 3 cm apart', 2.5),
  fluted: slatted('fluted', 'Fluted', 'Half-round flutes side by side on a board', 1.85),
  wide: slatted('wide', 'Wide slats', '6 cm slats on a dark felt backing', 2.6),
  panels: { name: 'Flat panels', hint: 'Flat panels with thin joints between them', kinds: ['wood', 'paint', 'metal'], usual: OAK, size: { name: 'Panel width', usual: 60, min: 15, max: 300 }, turns: true, relief: 1.8 },
  strips: { name: 'Panels and metal strips', hint: 'Flat panels with a metal strip between them', kinds: ['wood', 'paint', 'fabric', 'stone'], usual: OAK, size: { name: 'Panel width', usual: 60, min: 15, max: 300 }, turns: true, relief: 1.8 },
  frames: { name: 'Classic frames', hint: 'Mouldings framing panels, as in classic rooms', kinds: ['paint', 'wood'], usual: WHITE, size: { name: 'Frame width', usual: 70, min: 25, max: 200 }, relief: 2.4 },
  cane: { name: 'Cane', hint: 'Woven cane in a wooden frame', kinds: ['wood', 'paint'], usual: OAK, relief: 1.8 },
  channels: { name: 'Upholstered channels', hint: 'Soft upright channels in fabric', kinds: ['fabric'], usual: TAUPE, size: { name: 'Channel width', usual: 25, min: 8, max: 80 }, turns: true, relief: 5 },
  squares: { name: 'Upholstered squares', hint: 'Soft squares in fabric', kinds: ['fabric'], usual: TAUPE, size: { name: 'Square size', usual: 40, min: 15, max: 100 }, relief: 5 },
  plain: { name: 'Upholstered, plain', hint: 'One smooth panel in fabric', kinds: ['fabric'], usual: TAUPE, relief: 4 },
  stone: { name: 'Marble or stone', hint: 'Slabs, their joints as fine as can be', kinds: ['stone'], usual: stuff('stone', 'galala'), relief: 2 },
  paint: { name: 'Painted, smooth', hint: 'A smooth board in any color', kinds: ['paint'], usual: WHITE, relief: 1.8 },
}

/** The looks doors and drawers come in. */
export const FRONT_LOOKS: FaceLook[] = ['panels', 'fine', 'fluted', 'wide', 'frames', 'cane']

export const HANDLES = { none: { name: 'None (push to open)', short: 'None' }, knob: { name: 'Knobs', short: 'Knobs' }, bar: { name: 'Bars', short: 'Bars' } } as const
export const BASES = { plinth: { name: 'On a plinth' }, legs: { name: 'On legs' }, floating: { name: 'Floating' } } as const

export const FACE_GROUPS: [string, FaceLook[]][] = [
  ['Slats', ['fine', 'acoustic', 'wide', 'battens', 'fluted']],
  ['Panels', ['panels', 'strips', 'frames', 'paint', 'stone']],
  ['Upholstered', ['channels', 'squares', 'plain']],
]

/** A front with everything about it settled. */
export interface FaceOf {
  look: FaceLook
  def: FaceDef
  stuff: StuffOf
  size: number
  across: boolean
  /** The strips between its panels. */
  metal: Metal
  slats?: SlatSize
}

export function faceOf(f: Face): FaceOf {
  const def = FACES[f.look] ?? FACES.fine
  // (Of what it can be made of: what it's left with from another look may not do.)
  const own = f.stuff && def.kinds.includes(f.stuff.slice(0, f.stuff.indexOf(':')) as StuffKind) ? f.stuff : def.usual
  return {
    look: f.look,
    def,
    stuff: stuffOf(own),
    size: def.size ? Math.min(def.size.max, Math.max(def.size.min, f.size ?? def.size.usual)) : 0,
    across: !!def.turns && !!f.across,
    metal: metalOf(f.metal, 'brass'),
    ...(def.slats && { slats: SLAT_LOOKS[def.slats] }),
  }
}

/** The same front in another look: its material kept where that can be made of it. */
export function relook(f: Face, look: FaceLook): Face {
  const { stuff: was, metal, across } = f
  const def = FACES[look]
  const keep = was && def.kinds.includes(was.slice(0, was.indexOf(':')) as StuffKind)
  return { look, ...(keep && { stuff: was }), ...(metal && look === 'strips' && { metal }), ...(across && def.turns && { across }) }
}

/** How far slats stand out, backing and all (cm). */
export const slatRelief = (s: SlatSize) => s.depth + (s.backing ? SLAT_BACKING : 0)

/**
 * Where a front's upright (or, laid across, level) pieces are over a length: how many, how wide each, and the gap between
 * them, the row in the middle of it. Panels, frames, channels and squares fill it, as near their size as fits; slats keep
 * theirs, whole ones only.
 */
export function rowOf(f: FaceOf, length: number): { n: number; each: number; gap: number; from: number } {
  if (f.slats) {
    const { slat, gap } = f.slats
    const n = Math.max(1, Math.floor((length + gap + 0.01) / (slat + gap)))
    return { n, each: slat, gap, from: (length - (n * (slat + gap) - gap)) / 2 }
  }
  const gap = f.look === 'strips' ? STRIP : f.look === 'panels' ? 0.3 : 0
  const n = f.size ? Math.max(1, Math.round(length / f.size)) : 1
  return { n, each: (length - gap * (n - 1)) / n, gap, from: 0 }
}

/** How wide a metal strip between panels is (cm). */
export const STRIP = 0.8
