/**
 * Everything about an item an AI agent can choose: which kinds have it, what it can be, and what choosing it does.
 * Each field of an item is here, or in `Elsewhere` (TypeScript asks for one that's in neither), so agents are told of a
 * new option, and can use it, as soon as there is one. What's chosen goes through the app's own rules (model/choices).
 */
import { z } from 'zod'
import { builtInLight } from '@/components/lightNames'
import { NIGHT_LOOKS, wearNight } from '@/model/bedside'
import { BEDS, isPadded, PADDED } from '@/model/beds'
import { addDryer, choosePullOut, chooseStyle, chooseTankBox, deepenTankBox, DOOR_DEFAULT, mountToilet, raiseLedge, shapeMirror, shapeUpper, shapeWasherCabinet, setUpperKind, washerUnder } from '@/model/choices'
import { SLATTED_DOORS, WOOD_DOORS } from '@/model/doors'
import { FAN_KINDS } from '@/model/fans'
import type { FanKind, FanSize } from '@/model/fans'
import { DRESSING, FITTED, looksOf, MEDIA, wearFitted } from '@/model/fitted'
import { FITTINGS, HAS_FITTINGS, setFittings } from '@/model/fittings'
import { DISPENSER_FROM, dispenserFits, FIVE_BURNERS_FROM, TWO_BOWLS_FROM, twoBowlsFit } from '@/model/kitchen'
import { GAS_HEATERS, HEATER, HEATERS, heaterSizes, isGas } from '@/model/heater'
import { choicesOf, FACES, FRONT_LOOKS, stuffOf } from '@/model/joinery'
import type { StuffKind } from '@/model/joinery'
import { KELVIN_MAX, KELVIN_MIN, withKelvin } from '@/model/lighting'
import { finishLiving, LIVING, LIVING_BODY, livingTops } from '@/model/living'
import { METALS } from '@/model/metals'
import { moveMirror, widenMirror } from '@/model/mirrors'
import { PANEL, PANEL_LOOKS, wearLook } from '@/model/panelling'
import { keepBack, uid } from '@/model/project'
import { RAILING_COLORS } from '@/model/railing'
import { SPOT_INSIDES, SPOT_KINDS, remade } from '@/model/spots'
import type { SpotChange, SpotKind } from '@/model/spots'
import { CABINETS, givesLight, hasWorktop, STYLES, SYMBOL_MAP, tvSize, WORKTOPS } from '@/model/symbols'
import type { FrameColor } from '@/model/symbols'
import { canSurround, changeSurround, PILASTER } from '@/model/surround'
import type { Joinery, PlanSymbol, Surround, Threshold, TrackModule } from '@/model/types'
import { coverWide } from '@/model/thresholds'
import { chooseBasin } from '@/model/vanity'
import { Trouble } from './where'

/** Said in other ways than as an option: what it is, where it goes and how big it is; or worked out by the app. */
type Elsewhere = 'id' | 'type' | 'groupId' | 'x' | 'y' | 'width' | 'depth' | 'height' | 'rotation' | 'wall' | 'room' | 'sheer' | 'styleBefore'

interface Option {
  /** The kinds of item that have it. */
  of: readonly string[] | ((type: string) => boolean)
  /** What it is, for the agent. */
  says: string | ((type: string) => string)
  shape: z.ZodType | ((type: string) => z.ZodType)
  /** Choosing it, when that's more than setting the field. Null: back to usual (as always, unless `clears` says it's done here). */
  set?: (s: PlanSymbol, v: never) => void
  clear?: (s: PlanSymbol) => void
}

// ---------------------------------------------------------------------------
// What options can be

const HEX = /^#[0-9a-f]{6}$/i
const names = (list: readonly { name: string }[]) => list.map((c) => c.name).join(', ')

/** A color: one of a list's by its name, or any as #rrggbb. */
const color = (list: readonly FrameColor[] = []) =>
  z
    .string()
    .meta({ description: list.length ? `${names(list)}, or #rrggbb` : '#rrggbb' })
    .transform((v, ctx) => {
      const named = list.find((c) => c.name.toLowerCase() === v.trim().toLowerCase())
      if (named) return named.hex
      if (HEX.test(v)) return v.toLowerCase()
      ctx.addIssue(`"${v}" isn't a color here: use ${list.length ? `${names(list)}, or ` : ''}#rrggbb`)
      return z.NEVER
    })

const KINDS: StuffKind[] = ['wood', 'paint', 'fabric', 'stone', 'metal']
/** What something's made of: "wood:Oak", "stone:galala", "paint:#cfc4b2"… */
const stuff = (kinds: StuffKind[] = KINDS) =>
  z
    .string()
    .meta({ description: `a material, ${kinds.map((k) => `"${k}:…"`).join(' or ')} (its name, or #rrggbb: see Materials below)` })
    .transform((v, ctx) => {
      const [kind, ...rest] = v.split(':')
      const id = rest.join(':').trim()
      const known = kinds.includes(kind as StuffKind) && choicesOf(kind as StuffKind).find((c) => c.value === v || c.name.toLowerCase() === id.toLowerCase())
      if (known) return known.value
      if ((kind === 'wood' || kind === 'paint' || kind === 'fabric') && kinds.includes(kind) && HEX.test(id)) return stuffValue(kind, id)
      ctx.addIssue(`"${v}" isn't a material here: "kind:name", the kind one of ${kinds.join(', ')}. For ${kinds[0]}: ${names(choicesOf(kinds[0]))}`)
      return z.NEVER
    })
const stuffValue = (kind: string, id: string) => `${kind}:${id.toLowerCase()}`

/** The materials there are, by kind. */
export const materials = () => Object.fromEntries(KINDS.map((k) => [k, choicesOf(k).map((c) => (k === 'stone' || k === 'metal' ? `${stuffOf(c.value).id} (${c.name})` : `${c.name} ${c.hex}`))]))

const cm = (min: number, max: number) => z.number().min(min).max(max)
const on = z.boolean()
const oneOf = <const T extends readonly [string, ...string[]]>(...v: T) => z.enum(v)
const idOf = (list: readonly { id: string }[]) => z.enum(list.map((x) => x.id) as [string, ...string[]])
const side = oneOf('left', 'right')
const wallSide = oneOf('front', 'back', 'left', 'right')
const onWall = z.object({ side: wallSide, at: z.number().min(0).max(1) })
const metal = idOf(METALS)

const face = z.object({
  look: z.enum(Object.keys(FACES) as [string, ...string[]]),
  stuff: stuff().optional(),
  size: cm(5, 300).optional(),
  across: on.optional(),
  metal: metal.optional(),
})
const headboard = { look: oneOf('channels', 'squares', 'plain', 'wood'), height: cm(40, 260).optional(), stuff: stuff(['fabric', 'wood']).optional() }
const mirrorShape = oneOf('rect', 'rounded', 'cut', 'round', 'oval', 'arch', 'pill')

const handle = oneOf('none', 'knob', 'bar')
const fittedJoinery = z.object({
  body: stuff().optional(),
  front: face.optional(),
  top: stuff().optional(),
  handle: handle.optional(),
  metal: metal.optional(),
  base: oneOf('plinth', 'legs', 'floating').optional(),
  drawers: z.number().int().min(1).max(6).optional(),
  lamp: on.optional(),
})
/** A TV unit's, a display cabinet's, a sideboard's. */
const livingJoinery = (type: string) =>
  z.strictObject({
    body: stuff(LIVING_BODY).optional(),
    front: z.strictObject({ look: z.enum(FRONT_LOOKS as [string, ...string[]]).default('panels'), stuff: stuff(['wood', 'paint', 'metal']).optional(), across: on.optional() }).optional(),
    top: stuff(livingTops(type)).optional(),
    handle: handle.optional(),
    metal: metal.optional(),
  })

const SHOWERS = ['shower', 'shower-quadrant', 'shower-neo'] as const
const VANITY = ['bath-vanity'] as const
const TOILET = ['toilet'] as const
const WINDOWS = ['window', 'window-wide', 'window-divided']
const VANITY_AND_MIRROR = ['bath-vanity', 'wall-mirror'] as const
const typed = (type: string) => ({ type }) as PlanSymbol

/** The styles of a kind of item, washer cabinets' shapes among them. */
export function stylesOf(type: string): { id: string; name: string }[] {
  if (type === 'washer-cabinet') return [{ id: 'column', name: 'A column' }, { id: 'side', name: 'Side by side' }, { id: 'cupboard', name: 'Beside a cupboard' }]
  return STYLES[type] ?? []
}

/** The ready-made looks a kind of item can put on, all of how it's finished at once. */
export function readyLooks(type: string): { id: string; name: string }[] {
  return type === PANEL ? PANEL_LOOKS : FITTED.has(type) ? looksOf(type) : type === 'nightstand' ? NIGHT_LOOKS : []
}

// ---------------------------------------------------------------------------

export const OPTIONS: Record<Exclude<keyof PlanSymbol, Elsewhere>, Option> = {
  // Any item
  label: { of: () => true, says: 'its text (a label), or its name (a switch)', shape: z.string().max(200) },
  flipX: { of: () => true, says: 'mirrored left to right: a door hinged at its other end, a corner piece for the other corner', shape: on, clear: (s) => void (s.flipX = false) },
  flipY: { of: () => true, says: 'mirrored front to back: a door opening the other way', shape: on, clear: (s) => void (s.flipY = false) },
  elevation: { of: () => true, says: 'how high its bottom is above the floor, in cm (a window’s sill, how high a cabinet or a lamp hangs)', shape: cm(0, 600) },
  keep: { of: () => true, says: 'left as it is when design_rooms designs its room', shape: on },
  style: {
    of: (t) => stylesOf(t).length > 0,
    says: 'which of its styles; it’s made as big as that one usually is',
    shape: (t) => idOf(stylesOf(t)),
    set: (s, v: string) => (s.type === 'spot' ? spot(s, { kind: v as SpotKind }) : s.type === 'washer-cabinet' ? shapeWasherCabinet(s, v) : chooseStyle(s, v)),
    clear: (s) => {
      if (s.type === HEATER) return chooseStyle(s, 'electric')
      if (isPadded(s)) chooseStyle(s, 'rails')
      delete s.style
    },
  },
  frame: {
    of: (t) => !!SYMBOL_MAP.get(t)?.frames,
    says: 'its finish or color (a cabinet’s fronts, a door, a window’s frame, a fabric, a lamp’s metal)',
    shape: (t) => color(SYMBOL_MAP.get(t)?.frames),
  },
  top: {
    of: (t) => hasWorktop(typed(t)) || ['bath-vanity', 'shower-niche', 'wall-niche', 'alcove-niche'].includes(t),
    says: 'the stone (or wood) of its worktop or sill',
    shape: idOf(WORKTOPS),
  },
  fittings: { of: (t) => HAS_FITTINGS.has(t), says: 'the metal of its taps, rails and handles', shape: idOf(FITTINGS), set: (s, v: string) => setFittings(s, v) },

  // Lights
  light: {
    of: (t) => givesLight(typed(t)) || canLight(t),
    says: 'its light: `kelvin` 2700 is warm, 4000 white, 6500 cool; `brightness` 0.1 to 1',
    shape: z.object({ kelvin: cm(KELVIN_MIN, KELVIN_MAX).optional(), brightness: z.number().min(0.1).max(1).optional() }),
    set: (s, v: { kelvin?: number; brightness?: number }) => {
      const light = s.light ?? { color: 'warm', brightness: 1 }
      s.light = { ...(v.kelvin ? withKelvin(light, v.kelvin) : light), ...(v.brightness && { brightness: v.brightness }) }
    },
  },
  led: { of: canLight, says: 'LED light built into it, on', shape: on },
  controls: { of: ['switch'], says: 'the ids of the lights it switches', shape: z.array(z.string()), clear: (s) => void (s.controls = []) },
  spot: {
    of: ['spot'],
    says: 'a spotlight, by the hole it needs in the ceiling (cm); its kind is its style',
    shape: z.object({
      hole: cm(2, 30).optional(),
      lamps: z.number().int().min(1).max(15).optional(),
      shape: oneOf('round', 'square', 'framed').optional(),
      rim: oneOf('standard', 'slim', 'none').optional(),
      beam: cm(10, 120).optional(),
      tilt: cm(0, 35).optional(),
      inside: color(SPOT_INSIDES).optional(),
    }),
    set: (s, v: SpotChange) => spot(s, v),
    clear: (s) => {
      delete s.spot
      spot(s, {})
    },
  },
  modules: {
    of: ['track'],
    says: 'the lamps on a magnetic track, spread evenly in this order',
    shape: z.array(oneOf('spot', 'linear', 'grille', 'folding', 'washer', 'pendant')).min(1).max(40),
    set: (s, v: TrackModule['kind'][]) => void (s.modules = v.map((kind, i) => ({ id: uid(), kind, offset: Math.round(((i + 0.5) * s.width * 10) / v.length) / 10 }))),
  },
  trackProfile: { of: ['track'], says: 'a 15 mm or 35 mm profile, not the usual 20 mm', shape: oneOf('slim', 'wide') },
  cove: {
    of: ['cove-light', 'gap-light', 'pocket-light'],
    says: 'where a room’s hidden LED runs: along the walls, or the inner edge of a tray’s band; `off`: walls (by number) left without',
    shape: z.object({ at: oneOf('walls', 'inner').optional(), off: z.array(z.number().int().min(0)).optional(), columns: oneOf('wrap', 'stop').optional(), gap: cm(3, 30).optional() }),
  },

  // Doors and windows
  casing: { of: [...WOOD_DOORS], says: 'its frame’s color, where that isn’t the door’s own', shape: (t) => color(SYMBOL_MAP.get(t)?.frames) },
  slats: {
    of: [...SLATTED_DOORS],
    says: 'wood slats round it on the wall, `width` cm beside it and up to the ceiling; only over it, only beside it, or over the whole wall; on this side of the wall, the other or both',
    shape: z.object({
      width: cm(0, 300),
      side: oneOf('other', 'both').optional(),
      style: oneOf('over', 'beside', 'wall').optional(),
      look: oneOf('battens', 'fluted', 'wide', 'fine', 'plain').optional(),
      color: color(SYMBOL_MAP.get('door')?.frames).optional(),
    }),
  },
  threshold: {
    of: (t) => t.startsWith('door') || t === 'opening',
    says: 'the floor in the doorway: the two floors meeting ("floor": the same tiles run on through it as one layout), a slab of stone (`top`), or a metal strip: between the tiles ("strip"), or over them ("cover", `width` cm wide: 1.4 or 2.5 is a flat T profile, 4 a bar, the usual)',
    shape: z.object({ kind: oneOf('floor', 'slab', 'strip', 'cover'), top: idOf(WORKTOPS).optional(), raise: cm(0, 10).optional(), metal: metal.optional(), width: z.union([z.literal(1.4), z.literal(2.5), z.literal(4)]).optional() }),
    set: (s, v: Threshold) => {
      if (v.width && v.kind !== 'cover') throw new Trouble('threshold.width: only a strip over the tiles ("cover") comes in widths')
      s.threshold = coverWide(v, v.width)
    },
  },
  surround: {
    of: canSurround,
    says: `plaster round it on the outside of the building (only in an outside wall, or one on a balcony): pilasters at both sides, \`width\` cm wide (${PILASTER.width.usual} as usual) and standing \`out\` cm (${PILASTER.out.usual}), flat or fluted, from a plinth on the floor; and a head over it, with a cornice unless \`cornice\` is false. {} is as usual. In the color of the wall there unless it has its own`,
    shape: z.object({
      width: cm(PILASTER.width.min, PILASTER.width.max).optional(),
      out: cm(PILASTER.out.min, PILASTER.out.max).optional(),
      fluted: z.boolean().optional(),
      cornice: z.boolean().optional(),
      color: color(RAILING_COLORS).optional(),
    }),
    set: (s, v: Partial<Record<keyof Surround, unknown>>) => {
      delete s.surround
      changeSurround(s, v)
    },
  },
  leaves: { of: ['door-barn', 'door-pocket'], says: 'two leaves, parting', shape: z.literal(2) },
  fan: {
    of: WINDOWS,
    says: 'an extractor fan in the pane at this end, which then doesn’t open',
    shape: side,
    clear: (s) => {
      delete s.fan
      delete s.fanOf
    },
  },
  fanOf: {
    of: WINDOWS,
    says: `that fan, if not as usual (round, clamped in a hole in the glass, 20 cm or as big as fits its pane): \`kind\` "square", screwed on in place of the glass, and its \`size\` by its blades, in cm (${FAN_KINDS.map((k) => `${k.id}: ${k.sizes.map((x) => x.size).join(', ')}`).join('; ')}). One too big for its pane is made as big as fits`,
    shape: z.object({ kind: oneOf('round', 'square').optional(), size: z.union([z.literal(15), z.literal(20), z.literal(25), z.literal(30)]).optional() }),
    set: (s, { kind = 'round', size }: { kind?: FanKind; size?: FanSize }) => {
      if (!s.fan) throw new Trouble('fanOf: it has no fan. Give `fan` too: "left" or "right"')
      const sizes = FAN_KINDS.find((k) => k.id === kind)!.sizes.map((x) => x.size)
      if (size && !sizes.includes(size)) throw new Trouble(`fanOf.size: a ${kind} one is ${sizes.join(' or ')}, not ${size}`)
      const kept = { ...(kind === 'square' && { kind }), ...(size && { size }) }
      if (Object.keys(kept).length) s.fanOf = kept
      else delete s.fanOf
    },
  },
  meet: { of: WINDOWS, says: 'a hinged one’s two sashes close on each other, with no post between them', shape: on },
  frosted: { of: WINDOWS, says: 'frosted glass', shape: on },
  divided: {
    of: WINDOWS,
    says: 'divided in height by a rail, `rail` cm above its bottom: one sash under it that tilts in (`lower` "fixed": it doesn’t), panes over it that open (`upper` "fixed": one pane of glass, as wide as the window, that doesn’t; beside a fan, if there’s one)',
    shape: z.object({ rail: cm(10, 280).optional(), lower: z.literal('fixed').optional(), upper: z.literal('fixed').optional() }),
  },
  doors: { of: (t) => t in DOOR_DEFAULT || t === 'shower-neo', says: 'how its doors (or a window) open', shape: oneOf('hinged', 'sliding') },

  // Curtains and blinds
  fabric: { of: ['blind'], says: 'its fabric', shape: oneOf('screen', 'blackout') },
  layers: { of: ['curtain'], says: 'the layers hung on its track', shape: z.array(oneOf('sheer', 'curtain', 'blackout')).min(1) },
  open: { of: ['curtain', 'blind'], says: 'how far open: 0 closed, 1 drawn back (rolled up)', shape: z.number().min(0).max(1) },
  openSide: { of: ['curtain'], says: 'which way it opens', shape: oneOf('both', 'left', 'right') },

  // Furniture
  joinery: {
    of: [DRESSING, MEDIA, 'nightstand', ...LIVING],
    says: (type) =>
      LIVING.has(type)
        ? `what it’s made of: \`body\`, and its \`front\` (its doors; glass ones’ frames) and \`top\`${type === 'display-cabinet' ? ' (its cornice and the ledge under its glass)' : ''}, both of the body’s material unless they’re given their own; and how its fronts look and open. All of it at once: what’s left out is as usual (dark wood, its fronts light). As the app’s wooden doors and kitchens: wood:#c19a6b (oak), wood:#6e4b33 (walnut)`
        : 'what it’s made of and how its fronts look (a ready-made `look` sets it all at once)',
    shape: (type) => (LIVING.has(type) ? livingJoinery(type) : fittedJoinery),
    set: (s, v: Joinery) => (LIVING.has(s.type) ? finishLiving(s, v) : void (s.joinery = v)),
  },
  bed: {
    of: [...BEDS],
    says: 'its headboard (false: none), the material of its frame (fabric, if it’s upholstered) and, with style "padded", how its padded sides look and how high they come (cm)',
    shape: z.object({
      head: z.union([on, z.object(headboard)]).optional(),
      frame: stuff(['wood', 'fabric', 'paint']).optional(),
      sides: z.object({ look: oneOf('plain', 'channels', 'squares').optional(), height: cm(20, 70).optional() }).optional(),
    }),
    set: (s, { sides, ...v }: Omit<NonNullable<PlanSymbol['bed']>, 'sides'> & { sides?: { look?: 'plain' | 'channels' | 'squares'; height?: number } }) => {
      if (sides && !isPadded(s)) throw new Trouble(`bed.sides: only a bed with padded sides has them. Give it style "${PADDED}" too`)
      const { look, height } = sides ?? {}
      s.bed = { ...v, ...((height || (look && look !== 'plain')) && { sides: { ...(look && look !== 'plain' && { look }), ...(height && { height }) } }) }
    },
  },
  dressing: {
    of: [DRESSING],
    says: 'a corner dressing table: how deep its two sides are (`a` drawers, `b` dressing), its corner, drawers, mirror and stool',
    shape: z.object({
      a: cm(30, 80).optional(),
      b: cm(30, 80).optional(),
      corner: oneOf('curve', 'straight', 'angle').optional(),
      r: cm(5, 120).optional(),
      ends: oneOf('square', 'round').optional(),
      unit: oneOf('drawers', 'doors', 'shelves').optional(),
      drawers: z.number().int().min(1).max(6).optional(),
      unitW: cm(30, 200).optional(),
      slim: on.optional(),
      hold: oneOf('panel', 'legs', 'wall').optional(),
      mirror: z
        .union([
          z.literal(false),
          z.object({
            on: oneOf('dressing', 'drawers').optional(),
            shape: mirrorShape.optional(),
            w: cm(20, 200).optional(),
            h: cm(20, 220).optional(),
            y: cm(80, 220).optional(),
            frame: z.union([z.literal('none'), stuff(['metal', 'wood', 'paint'])]).optional(),
            light: oneOf('none', 'behind', 'in', 'bulbs').optional(),
          }),
        ])
        .optional(),
      stool: z.union([oneOf('round', 'legs'), z.literal(false)]).optional(),
    }),
  },
  media: {
    of: [MEDIA],
    says: 'a TV unit with a desk: how much of it is desk, the TV part’s depth and height, its cabinets, and what’s on it',
    shape: z.object({
      desk: cm(60, 300).optional(),
      tvDepth: cm(25, 70).optional(),
      tvHeight: cm(25, 95).optional(),
      join: oneOf('curve', 'straight', 'angle').optional(),
      run: cm(0, 200).optional(),
      cab: cm(40, 500).optional(),
      sections: z.array(oneOf('door', 'drawer', 'open', 'vent')).min(1).max(8).optional(),
      drawers: z.number().int().min(1).max(6).optional(),
      drawersW: cm(25, 100).optional(),
      pc: on.optional(),
      pcW: cm(15, 60).optional(),
      back: oneOf('none', 'low').optional(),
      backH: cm(10, 120).optional(),
      chair: on.optional(),
      monitor: on.optional(),
      keyboard: on.optional(),
      lamp: on.optional(),
      lights: z.array(oneOf('back', 'under', 'bays')).optional(),
    }),
  },
  panel: {
    of: [PANEL],
    says: 'wall panelling: one flat panel, a lower part with a ledge, a middle with sides, or only low; its faces, headboard and lines of light (with `led` on)',
    shape: z.object({
      layout: oneOf('ledge', 'middle', 'low').optional(),
      face: face.optional(),
      other: face.optional(),
      otherOut: cm(0.5, 30).optional(),
      ledge: cm(30, 250).optional(),
      middle: cm(40, 600).optional(),
      trim: stuff().optional(),
      head: z.object({ ...headboard, width: cm(60, 600).optional(), n: z.number().int().min(1).max(40).optional() }).optional(),
      at: z.number().optional(),
      lights: z.array(oneOf('top', 'ledge', 'under', 'joints', 'sides', 'edges', 'head')).optional(),
    }),
  },
  toCeiling: { of: ['wall-cabinet', 'washer-cabinet', PANEL], says: 'up to the ceiling (a gypsum one, where there is)', shape: on },
  glass: { of: (t) => (CABINETS.has(t) && t !== 'coffee-corner') || t.startsWith('wardrobe'), says: 'glass doors', shape: on, set: (s, v: boolean) => void (s.glass = v) },
  stool: { of: ['dressing-table', 'kitchen-island'], says: 'its stool or stools (false: none)', shape: on },
  pose: { of: ['person'], says: 'standing, sitting or lying (put beside or over a seat or bed)', shape: oneOf('stand', 'sit', 'lie') },

  // Kitchen
  corner: { of: ['wall-cabinet'], says: 'an L into the corner', shape: on, set: (s, v: boolean) => shapeUpper(s, v), clear: (s) => shapeUpper(s, false) },
  ceilingCabinet: {
    of: ['wall-cabinet'],
    says: 'a cabinet up at the ceiling: over the upper one, or only that',
    shape: oneOf('over', 'only'),
    set: (s, v: 'over' | 'only') => setUpperKind(s, v === 'over' ? 'both' : 'top'),
    clear: (s) => setUpperKind(s, 'upper'),
  },
  fronts: { of: ['wall-cabinet'], says: 'glass doors or open shelves, not solid doors', shape: oneOf('glass', 'open') },
  islandTop: { of: ['kitchen-island'], says: 'a hob or a sink in its top', shape: oneOf('hob', 'sink') },
  bowls: {
    of: ['kitchen-sink'],
    says: `one bowl (as usual) or two side by side, in a sink ${TWO_BOWLS_FROM} cm wide or more`,
    shape: z.union([z.literal(1), z.literal(2)]),
    set: (s, v: 1 | 2) => {
      if (v === 1) return void delete s.bowls
      if (!twoBowlsFit(s.width)) throw new Trouble(`bowls: two need a sink ${TWO_BOWLS_FROM} cm wide or more; this one is ${s.width}`)
      s.bowls = 2
    },
  },
  hob: {
    of: ['stove'],
    says: `its hob: electric glass (as usual), or gas, with four burners, five from ${FIVE_BURNERS_FROM} cm wide`,
    shape: oneOf('electric', 'gas'),
    set: (s, v: 'electric' | 'gas') => void (v === 'gas' ? (s.hob = v) : delete s.hob),
  },
  underHob: {
    of: ['stove'],
    says: 'under the hob: an oven (as usual), or drawers, for a kitchen with an oven tower',
    shape: oneOf('oven', 'drawers'),
    set: (s, v: 'oven' | 'drawers') => void (v === 'drawers' ? (s.underHob = v) : delete s.underHob),
  },
  dispenser: {
    of: ['fridge'],
    says: `a water and ice dispenser in its door, in one ${DISPENSER_FROM} cm high or more`,
    shape: on,
    set: (s, v: boolean) => {
      if (!v) return void delete s.dispenser
      if (!dispenserFits(s.height)) throw new Trouble(`dispenser: it needs a fridge ${DISPENSER_FROM} cm high or more; this one is ${s.height}`)
      s.dispenser = true
    },
  },
  pullOut: {
    of: ['counter'],
    says: 'a narrow pull-out for bottles and spices, 15 to 45 cm wide (made that wide if it’s wider)',
    shape: on,
    set: (s, v: boolean) => choosePullOut(s, v),
    clear: (s) => choosePullOut(s, false),
  },
  appliances: { of: ['oven-tower'], says: 'an oven alone, or two (else an oven and a microwave)', shape: oneOf('oven', 'two-ovens') },

  // Washing machines
  dryer: { of: ['washer-cabinet'], says: 'a dryer with the washing machine', shape: on, set: (s, v: boolean) => addDryer(s, v) },
  openBay: { of: ['washer-cabinet'], says: 'the machines in an open bay', shape: on },
  raised: { of: ['washer-cabinet'], says: 'the machines raised on a drawer', shape: on },
  louvred: { of: ['washer-cabinet'], says: 'louvred doors', shape: on },
  washer: { of: VANITY, says: 'a washing machine under its top at this end', shape: side, set: (s, v: 'left' | 'right') => washerUnder(s, v) },

  // Toilets
  mount: {
    of: TOILET,
    says: 'standing with its own tank, hung on the wall, or back to the wall (standing, its tank concealed)',
    shape: oneOf('floor', 'wall', 'back'),
    set: (s, v: 'floor' | 'wall' | 'back') => mountToilet(s, v),
    clear: (s) => mountToilet(s, 'floor'),
  },
  panOnFloor: { of: TOILET, says: 'the same as mount "back"', shape: on, set: (s, v: boolean) => mountToilet(s, v ? 'back' : 'wall') },
  tankBox: { of: TOILET, says: 'a concealed tank’s box: with a shelf, up to the ceiling, or none (in the wall)', shape: oneOf('ledge', 'full', 'none'), set: (s, v: 'ledge') => chooseTankBox(s, v), clear: (s) => chooseTankBox(s, 'ledge') },
  tankDepth: { of: TOILET, says: 'how deep that box is (cm)', shape: cm(10, 60), set: (s, v: number) => deepenTankBox(s, v), clear: (s) => deepenTankBox(s, 20) },
  tankHeight: { of: TOILET, says: 'how high its shelf is (cm)', shape: cm(80, 150), set: (s, v: number) => void raiseLedge(s, v) },
  toiletCabinet: {
    of: TOILET,
    says: 'a cabinet on the wall over a wall-hung toilet',
    shape: z.object({ bottom: cm(80, 220), height: cm(20, 200), toCeiling: on.optional(), width: cm(30, 200).optional(), depth: cm(10, 50).optional(), shelf: on.optional(), mirror: on.optional(), color: color(SYMBOL_MAP.get('bath-vanity')?.frames).optional() }),
  },

  // Vanities and mirrors
  basin: {
    of: VANITY,
    says: 'its basin: a bowl on the top, under it, or sunk in a top tiled like the wall (left out: built in)',
    shape: oneOf('integrated', 'vessel', 'undermount', 'tiled'),
    set: (s, v: 'integrated') => chooseBasin(s, v),
    clear: (s) => chooseBasin(s, 'integrated'),
  },
  sinkShape: { of: VANITY, says: 'rectangular basins, not oval', shape: z.literal('rect') },
  sinks: { of: VANITY, says: 'one sink or two', shape: z.union([z.literal(1), z.literal(2)]), set: (s, v: number) => void (v === 2 ? (s.sinks = 2) : delete s.sinks) },
  sinkAt: { of: VANITY, says: 'its one sink at this end, not the middle', shape: side },
  faucets: { of: VANITY, says: 'two faucets over a tiled basin', shape: z.literal(2) },
  faucetOn: { of: VANITY, says: 'its faucet built into the wall', shape: z.literal('wall') },
  onFloor: { of: VANITY, says: 'standing on the floor, not hung', shape: on },
  mirror: { of: VANITY, says: 'over it: a mirror cabinet (usual), a mirror, or nothing', shape: oneOf('cabinet', 'plain', 'none') },
  mirrorShape: { of: VANITY_AND_MIRROR, says: 'the mirror’s shape', shape: mirrorShape, set: (s, v: 'rect') => shapeMirror(s, v), clear: (s) => shapeMirror(s, 'rect') },
  mirrorFrame: { of: VANITY_AND_MIRROR, says: 'the mirror’s frame (none if left out)', shape: oneOf('black', 'brass', 'wood', 'white') },
  mirrorLight: {
    of: VANITY_AND_MIRROR,
    says: 'the mirror’s light: behind it, in the glass; a vanity’s, a bar over it, or under a mirror cabinet',
    shape: oneOf('back', 'front', 'bar', 'under', 'none'),
    set: (s, v: NonNullable<PlanSymbol['mirrorLight']>) => {
      s.mirrorLight = v
      if (v !== 'none' || s.underLight) s.led = true
      else {
        delete s.led
        delete s.mirrorLight
      }
      if (s.type === 'wall-mirror' && v !== 'front') delete s.mirrorLight
    },
  },
  underLight: {
    of: VANITY,
    says: 'an LED strip under a hung vanity',
    shape: on,
    set: (s, v: boolean) => {
      const alone = !s.led || s.mirrorLight === 'none'
      if (v) {
        s.led = s.underLight = true
        if (alone) s.mirrorLight = 'none'
        return
      }
      delete s.underLight
      if (alone) {
        delete s.led
        delete s.mirrorLight
      }
    },
  },
  mirrorSize: { of: VANITY, says: 'a bigger mirror, a tall one, or up to the ceiling', shape: oneOf('big', 'tall', 'ceiling') },
  mirrorWidth: { of: VANITY, says: 'how wide the mirror is (cm)', shape: cm(20, 300), set: (s, v: number) => widenMirror(s, v), clear: (s) => widenMirror(s) },
  mirrorShift: { of: VANITY, says: 'the mirror this far (cm) from the vanity’s left end, not over the sink', shape: cm(0, 300), set: (s, v: number) => moveMirror(s, 'left', v), clear: (s) => moveMirror(s) },
  towelRail: { of: VANITY, says: 'a towel rail on it (towel false: bare)', shape: z.object({ on: oneOf('left', 'right', 'front'), towel: z.literal(false).optional() }) },
  towel: { of: ['towel-rail', 'towel-radiator', 'bath-shelf'], says: 'towels on it (false: none)', shape: on },
  flue: {
    of: [HEATER],
    says: 'a gas one’s flue: back through the wall behind it (as usual), along to the wall on its left or right as you face it (within 3 m) and out through that, or up through the ceiling',
    shape: oneOf('wall', 'left', 'right', 'ceiling'),
    set: (s, v: 'wall' | 'left' | 'right' | 'ceiling') => {
      if (!isGas(s)) throw new Trouble('flue: an electric heater has none. Give it style "gas" for a gas one')
      if (v === 'wall') delete s.flue
      else s.flue = v
    },
  },

  // Showers
  walkIn: { of: ['shower'], says: 'an open way in beside a fixed panel, no door', shape: on },
  halfWall: { of: ['shower'], says: 'its fixed glass on a half wall this high (cm)', shape: cm(30, 160) },
  fixedLength: { of: ['shower'], says: 'how long the fixed part of the side with the way in is (cm)', shape: cm(10, 200) },
  fixedAtEnd: { of: ['shower'], says: 'that fixed part at the other end', shape: on },
  doorWidth: { of: ['shower'], says: 'how wide its door or way in is (cm)', shape: cm(40, 120) },
  swingIn: { of: ['shower', 'shower-neo', ...WINDOWS], says: 'its hinged door (a window’s sashes hinged at a side) opens inward, not outward', shape: on },
  hingeFar: { of: ['shower', 'shower-neo'], says: 'hinged at the far end', shape: on },
  glassToCeiling: { of: ['shower'], says: 'its glass up to the ceiling', shape: on },
  brace: { of: ['shower'], says: 'a bar holding a walk-in’s panel', shape: oneOf('wall', 'ceiling') },
  screens: { of: ['shower'], says: 'the sides with glass, as it’s drawn unturned (left out: those not against a wall)', shape: z.array(wallSide) },
  cut: { of: ['shower-neo'], says: 'how much of its corner is cut off (cm)', shape: z.object({ width: cm(20, 120).optional(), depth: cm(20, 120).optional() }) },
  showerHead: {
    of: SHOWERS,
    says: 'where the head is: on a wall side, `at` 0 to 1 along it, or from the ceiling at `x`, `y` (0 to 1) over it',
    shape: z.object({ side: oneOf('front', 'back', 'left', 'right', 'ceiling'), at: z.number().min(0).max(1).optional(), x: z.number().min(0).max(1).optional(), y: z.number().min(0).max(1).optional() }),
  },
  headDrop: { of: SHOWERS, says: 'how far a head from the ceiling hangs (cm)', shape: cm(5, 150) },
  headShape: { of: SHOWERS, says: 'the head’s shape (left out: round)', shape: oneOf('square', 'rectangle', 'classic') },
  mixerAt: { of: SHOWERS, says: 'where the mixer is on a wall side', shape: onWall },
  jets: { of: SHOWERS, says: 'body jets', shape: z.union([z.literal(3), z.literal(6)]) },
  jetsAt: { of: SHOWERS, says: 'where the jets are', shape: onWall },
  handShower: { of: SHOWERS, says: 'a hand shower, on a rail or a holder', shape: oneOf('rail', 'holder') },
  handAt: { of: SHOWERS, says: 'where the hand shower is', shape: onWall },
  floating: { of: ['shower-bench'], says: 'held on the wall, clear of the floor', shape: on },

  // Niches, walls and beams
  shelf: { of: ['shower-niche', 'wall-niche', 'alcove-niche', 'partition', 'washer-cabinet'], says: 'a glass shelf in a niche; a stone one on a low wall; an open one over the machines', shape: on },
  stack: { of: ['alcove-niche'], says: 'niches one over another', shape: z.union([z.literal(2), z.literal(3)]) },
  onlyNiches: { of: ['alcove-niche'], says: 'open under and over the niches', shape: on },
  stoneSill: { of: ['shower-niche', 'wall-niche', 'alcove-niche'], says: 'a stone sill', shape: on },
  partial: { of: ['partition'], says: 'only as high as its height, not up to the ceiling', shape: on },
  glassTop: { of: ['partition'], says: 'glass from the top of a low wall to the ceiling', shape: on },
  clad: { of: ['beam'], says: 'finished like the walls or the ceiling', shape: oneOf('walls', 'ceiling') },
}

const litres = (sizes: { litres: number }[]) => sizes.map((h) => h.litres).join(', ')

/** Ways to choose that aren't a field of the item, but set some. */
const EXTRA: Record<string, Option> = {
  look: {
    of: (t) => readyLooks(t).length > 0,
    says: 'a ready-made look: all of what it’s made of and how it’s finished at once. Give it before other options to change from there',
    shape: (t) => idOf(readyLooks(t)),
    set: (s, v: string) => {
      const look = readyLooks(s.type).find((l) => l.id === v)
      if (s.type === PANEL) wearLook(s, look as (typeof PANEL_LOOKS)[number])
      else if (s.type === 'nightstand') wearNight(s, look as (typeof NIGHT_LOOKS)[number])
      else wearFitted(s, look as ReturnType<typeof looksOf>[number])
    },
  },
  inches: { of: ['tv'], says: 'its screen size', shape: cm(22, 110), set: (s, v: number) => void Object.assign(s, tvSize(v)) },
  litres: {
    of: [HEATER],
    says: `its size: how much an electric one holds (${litres(HEATERS)}), or a gas one (style "gas") heats a minute (${litres(GAS_HEATERS)})`,
    shape: z.union([...GAS_HEATERS, ...HEATERS].map((h) => z.literal(h.litres))),
    set: (s, v: number) => {
      const size = heaterSizes(s).find((h) => h.litres === v)
      if (!size) throw new Trouble(`litres: ${isGas(s) ? 'a gas heater heats' : 'an electric heater (style "gas" for a gas one) holds'} ${litres(heaterSizes(s))}, not ${v}`)
      const { width, depth, height } = size
      keepBack(s, depth)
      Object.assign(s, { width, depth, height })
    },
  },
}

/** Items that can have LED light built in (a toilet's is under the cabinet over it). */
function canLight(type: string) {
  return type === 'toilet' || !!builtInLight(typed(type))
}

function spot(s: PlanSymbol, change: SpotChange) {
  const made = remade(s, change)
  Object.assign(s, made)
  if (!made.style) delete s.style
  if (!made.spot) delete s.spot
}

const ALL: Record<string, Option> = { ...EXTRA, ...OPTIONS }
const has = (o: Option, type: string) => (typeof o.of === 'function' ? o.of(type) : o.of.includes(type))
const saysOf = (o: Option, type: string) => (typeof o.says === 'function' ? o.says(type) : o.says)
const shapeOf = (o: Option, type: string) => (typeof o.shape === 'function' ? o.shape(type) : o.shape)
/** For every item, so not said for each. */
const COMMON = new Set(['label', 'flipX', 'flipY', 'elevation', 'keep'])

/** The names of the options a kind of item has. */
export const optionsOf = (type: string) => Object.keys(ALL).filter((k) => has(ALL[k], type))

/** Choose options for an item (changing it), in the order they're given: what was wrong with any, or nothing if all are done. */
export function choose(s: PlanSymbol, options: Record<string, unknown>): string[] {
  const wrong: string[] = []
  // A ready-made look and a style first: they set much of the rest.
  const order = ['look', 'style', 'mount', 'tankBox', 'basin', 'mirror', 'fan']
  const keys = Object.keys(options).sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99))
  for (const key of keys) {
    const o = ALL[key]
    if (!o || !has(o, s.type)) {
      wrong.push(`${s.type} has no option "${key}". It has: ${optionsOf(s.type).join(', ')}`)
      continue
    }
    if (options[key] === null) {
      if (o.clear) o.clear(s)
      else delete s[key as keyof PlanSymbol]
      continue
    }
    const read = shapeOf(o, s.type).safeParse(options[key])
    if (!read.success) {
      wrong.push(`${key}: ${read.error.issues.map((i) => [i.path.join('.'), i.message].filter(Boolean).join(' ')).join('; ')}. It can be ${inShort(shapeOf(o, s.type))}`)
      continue
    }
    const v = read.data as never
    if (o.set) o.set(s, v)
    // (Off is as it usually is, for most: left out. What's on unless it's turned off is kept as said.)
    else if (v === false && !ON_BY_ITSELF.has(key)) delete s[key as keyof PlanSymbol]
    else (s as unknown as Record<string, unknown>)[key] = v
  }
  return wrong
}
const ON_BY_ITSELF = new Set(['stool', 'towel', 'stoneSill', 'flipX', 'flipY'])

// ---------------------------------------------------------------------------
// Said to the agent

interface Json {
  type?: string | string[]
  enum?: unknown[]
  const?: unknown
  anyOf?: Json[]
  oneOf?: Json[]
  items?: Json
  properties?: Record<string, Json>
  required?: string[]
  minimum?: number
  maximum?: number
  description?: string
}

function short(j: Json): string {
  if (j.enum) return j.enum.map((v) => JSON.stringify(v)).join(' | ')
  if (j.const !== undefined) return JSON.stringify(j.const)
  const any = j.anyOf ?? j.oneOf
  if (any) return any.map(short).join(' | ')
  if (j.type === 'object') return `{ ${Object.entries(j.properties ?? {}).map(([k, v]) => `${k}${j.required?.includes(k) ? '' : '?'}: ${short(v)}`).join(', ')} }`
  if (j.type === 'array') return `list of (${short(j.items ?? {})})`
  if (j.type === 'boolean') return 'true | false'
  if (j.type === 'number' || j.type === 'integer') return j.minimum !== undefined && j.maximum !== undefined && j.maximum < 1e9 ? `${j.minimum}–${j.maximum}` : 'number'
  return j.description ? `text: ${j.description}` : 'text'
}

/** What an option can be, in one line. */
export const inShort = (shape: z.ZodType) => short(z.toJSONSchema(shape, { io: 'input', unrepresentable: 'any' }) as Json)

/** A kind of item's options, in words: what each does and what it can be. */
export function optionGuide(type: string): Record<string, string> {
  return Object.fromEntries(optionsOf(type).flatMap((k) => (COMMON.has(k) ? [] : [[k, `${saysOf(ALL[k], type)}. ${inShort(shapeOf(ALL[k], type))}`]])))
}
export const COMMON_OPTIONS = Object.fromEntries([...COMMON].map((k) => [k, saysOf(ALL[k], '')]))

/** What's been chosen about an item, as options. */
export function chosen(s: PlanSymbol): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const k of Object.keys(OPTIONS) as (keyof typeof OPTIONS)[]) {
    const v = s[k]
    if (v === undefined || v === false && !ON_BY_ITSELF.has(k) || ((k === 'flipX' || k === 'flipY') && !v)) continue
    if (k === 'light') {
      const l = s.light!
      if (l.brightness === 1 && !l.kelvin && l.color === 'warm') continue
      out.light = { ...(l.kelvin && { kelvin: l.kelvin }), ...(!l.kelvin && { color: l.color }), brightness: l.brightness }
    } else if (k === 'modules') out.modules = s.modules!.map((m) => m.kind)
    else out[k] = v
  }
  return out
}

export { SPOT_KINDS }
