/**
 * The living room's own furniture: a TV unit, a TV table, a display cabinet and a sideboard. What each is made of, how its
 * doors look and how they're opened: as they've always been where nothing's chosen, else of the same materials as the rest
 * of the joinery (model/joinery). The 3D view, the panel, the takeoff and the agents' tools read it here.
 */
import { choicesOf, faceOf, stuff, stuffOf } from './joinery'
import type { FaceOf, StuffKind, StuffOf } from './joinery'
import { metalOf } from './metals'
import type { Metal } from './metals'
import { DOOR_FINISHES, frameOf, hasGlass, SYMBOL_MAP } from './symbols'
import type { Face, Floor, Joinery, PlanSymbol, Stuff } from './types'

export const LIVING = new Set(['tv-unit', 'tv-stand', 'display-cabinet', 'sideboard'])

const DARK = stuff('wood', '#6f4c36')
const LIGHT = stuff('wood', '#d2b48c')
const MIDDLE = stuff('wood', '#b08968')

export const LIVING_BODY: StuffKind[] = ['wood', 'paint']
/** What its top can be of: stone too, but for a display cabinet's (its cornice, and the ledge under its glass). */
export const livingTops = (type: string): StuffKind[] => (type === 'display-cabinet' ? LIVING_BODY : [...LIVING_BODY, 'stone'])

const kindOf = (s: Stuff) => s.slice(0, s.indexOf(':')) as StuffKind
const given = (s: Stuff | undefined, kinds: StuffKind[]) => (s && kinds.includes(kindOf(s)) ? s : undefined)

/**
 * What it has where nothing's chosen. Its doors and its top go by its body: of the same as it, once that's chosen. Its
 * handles: none said for a display cabinet with no glass, which has knobs below and bars above.
 */
export function livingUsual(sym: PlanSymbol): { body: Stuff; front: Stuff; top: Stuff; handle?: Joinery['handle'] } {
  const body = given(sym.joinery?.body, LIVING_BODY)
  const glass = hasGlass(sym)
  return {
    body: sym.type === 'sideboard' ? MIDDLE : DARK,
    front: body ?? LIGHT,
    top: body ?? DARK,
    handle: sym.type === 'display-cabinet' ? (glass ? 'knob' : undefined) : sym.type === 'sideboard' && glass ? 'none' : 'bar',
  }
}

/** One of these, with everything about how it's finished settled. */
export interface Living {
  body: StuffOf
  front: FaceOf
  top: StuffOf
  /** Its top is of the same as its body. */
  alike: boolean
  /** Its glass doors are framed in what its fronts are made of, not in dark metal as they usually are. */
  framed: boolean
  /** As chosen; left out, as usual. */
  handle?: NonNullable<Joinery['handle']>
  metal?: Metal
}

export function livingOf(sym: PlanSymbol): Living {
  const j = sym.joinery ?? {}
  const usual = livingUsual(sym)
  const body = stuffOf(given(j.body, LIVING_BODY) ?? usual.body)
  const top = stuffOf(given(j.top, livingTops(sym.type)) ?? usual.top)
  return {
    body,
    front: faceOf({ look: 'panels', ...j.front, stuff: j.front?.stuff ?? usual.front }),
    top,
    alike: top.kind === body.kind && top.id.toLowerCase() === body.id.toLowerCase(),
    framed: !!(j.front?.stuff ?? j.body),
    ...(j.handle && { handle: j.handle }),
    ...(j.metal && { metal: metalOf(j.metal) }),
  }
}

const same = (a?: string, b?: string) => a?.toLowerCase() === b?.toLowerCase()
const said = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T

/** Finish one as chosen (`j`: all of it), what's as usual left out. */
export function finishLiving(s: PlanSymbol, j: Joinery) {
  const { body, ...rest } = j
  const kept: Joinery = same(body, livingUsual(s).body) ? rest : j
  const usual = livingUsual({ ...s, joinery: kept })
  const front = kept.front && (said({ ...kept.front, stuff: same(kept.front.stuff, usual.front) ? undefined : kept.front.stuff }) as Face)
  const done = said<Joinery>({
    ...kept,
    front: front && (front.look !== 'panels' || Object.keys(front).length > 1) ? front : undefined,
    top: same(kept.top, usual.top) ? undefined : kept.top,
    handle: kept.handle === usual.handle ? undefined : kept.handle,
  })
  if (Object.keys(done).length) s.joinery = done
  else delete s.joinery
}

/** A material to choose besides the usual ones, by what it's for. */
export interface AlsoStuff {
  value: Stuff
  name: string
  hex: string
}

/** What a part has where it's given nothing of its own: what its body's made of, once that's chosen, or as usual. */
export const notItsOwn = (value: Stuff, likeBody: boolean): AlsoStuff => ({ value, hex: stuffOf(value).hex, ...(likeBody ? { name: 'Like its body' } : { name: 'Usual' }) })

const woods = new Set(['Light oak', 'Oak', 'Walnut'].map((n) => DOOR_FINISHES.find((c) => c.name === n)!.hex))

/** The wood most of a floor's doors are in, and its kitchen, where they aren't among the woods to choose from: to match them. */
export function woodsHere(floor: Floor): AlsoStuff[] {
  const most = (of: (s: PlanSymbol) => boolean) => {
    const n = new Map<string, number>()
    for (const s of floor.symbols) {
      const hex = of(s) && frameOf(s)?.hex.toLowerCase()
      if (hex && woods.has(hex)) n.set(hex, (n.get(hex) ?? 0) + 1)
    }
    return [...n].sort((a, b) => b[1] - a[1])[0]?.[0]
  }
  const doors = most((s) => s.type.startsWith('door'))
  const kitchen = most((s) => SYMBOL_MAP.get(s.type)?.category === 'Kitchen')
  const out =
    doors && doors === kitchen
      ? [{ name: 'Like the doors and the kitchen', hex: doors }]
      : [
          { name: 'Like the doors', hex: doors },
          { name: 'Like the kitchen', hex: kitchen },
        ]
  const listed = new Set(choicesOf('wood').map((c) => c.hex.toLowerCase()))
  return out.flatMap(({ name, hex }) => (hex && !listed.has(hex) ? [{ value: stuff('wood', hex), name, hex }] : []))
}
