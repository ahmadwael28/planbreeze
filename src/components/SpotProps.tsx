import { Compass } from 'lucide-react'
import { t } from '@/i18n'
import { Button } from '@/components/ui/button'
import { Slider } from '@/components/ui/slider'
import { cn } from '@/lib/utils'
import { ceilingHeightAt } from '@/model/lighting'
import { wallMountPose } from '@/model/project'
import { CAN_RANGE, insideOf, isRecessed, likeSpot, remade, sameSpot, SPOT_INSIDES, SPOT_KINDS, spotKind, spotOf, spotSize, TILT_MOST } from '@/model/spots'
import type { SpotChange, SpotMake, SpotRim, SpotShape } from '@/model/spots'
import { lightRoom } from '@/model/switches'
import { frameOf } from '@/model/symbols'
import type { Floor, PlanSymbol, Units } from '@/model/types'
import { formatSmall } from '@/model/units'
import { draftFloor, useEditor } from '@/store/editor'
import { Choice } from './Choice'
import { ColorInput } from './ColorInput'
import { changeItem, Row } from './JoineryProps'
import { LengthInput } from './LengthInput'
import { useDragEdit } from './LightingProps'
import { SpotPicture } from './SpotPicture'

/** Put on an item what's given, and take off it what's given as nothing: as usual. */
function put(s: PlanSymbol, change: Partial<PlanSymbol>) {
  for (const [k, v] of Object.entries(change)) {
    if (v === undefined) delete s[k as 'spot']
    else Object.assign(s, { [k]: v })
  }
}

const change = (sym: PlanSymbol, to: SpotChange) => changeItem(sym.id, (s) => put(s, remade(s, to)))

const lampsName = ({ kind, lamps }: SpotMake) => (kind === 'linear' ? t('{n} lamps', { n: lamps }) : t({ 1: 'Single', 2: 'Double', 3: 'Triple', 4: 'Four' }[lamps] ?? 'Single'))
const SHAPE_NAMES: Record<SpotShape, string> = { round: 'Round', square: 'Square', framed: 'Round in a square' }
const RIM_NAMES: Record<SpotRim, string> = { standard: 'Standard', slim: 'Slim', none: 'Frameless' }

/** Its kind, and what about it is worth a word. */
export function spotSummary(sym: PlanSymbol) {
  const m = spotOf(sym)
  return [
    t(spotKind(m.kind).name),
    m.lamps > 1 ? lampsName(m) : undefined,
    m.shape !== 'round' && m.kind !== 'linear' ? t(SHAPE_NAMES[m.shape]) : undefined,
    m.rim === 'none' && isRecessed(sym) ? t('Frameless') : m.rim === 'slim' ? t('Slim frame') : undefined,
  ]
    .filter(Boolean)
    .join(' · ')
}

/** All there is to say of it in a shop: its hole, its kind, its frame's color and its beam. */
export function spotLine(sym: PlanSymbol, units: Units) {
  const framed = !isRecessed(sym) || spotOf(sym).rim !== 'none'
  return [spotSizeSummary(sym, units), spotSummary(sym), framed ? t(frameOf(sym)?.name ?? 'Custom') : undefined, `${spotOf(sym).beam}°`].filter(Boolean).join(' · ')
}

/** A size in a sentence: it reads left to right in Arabic too (kept apart by the marks round it). */
const inText = (size: string) => `\u2066${size}\u2069`

/** Its hole, as they're sold: 7 cm, 9 cm… */
export const spotSizeSummary = (sym: PlanSymbol, units: Units) =>
  isRecessed(sym) ? t('{size} hole', { size: inText(formatSmall(spotOf(sym).hole, units)) }) : inText(`${formatSmall(spotOf(sym).hole, units)} × ${formatSmall(sym.height, units)}`)

/** How big the hole is it needs (or its can, under the ceiling), and what it comes to with its frame. */
export function SpotSize({ sym, units }: { sym: PlanSymbol; units: Units }) {
  const m = spotOf(sym)
  const k = spotKind(m.kind)
  const { width, depth } = spotSize(m)
  const can = m.kind === 'surface'
  const [w, d] = [width, depth].map((v) => inText(formatSmall(v, units)))
  return (
    <>
      <Row label={can ? t('Can’s width') : m.kind === 'linear' ? t('Slot’s width') : t('Hole in the ceiling')}>
        {(id) => <LengthInput id={id} small value={m.hole} units={units} onChange={(v) => change(sym, { hole: v })} />}
      </Row>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('Usual sizes')}>
        {k.holes.map((h) => (
          <Button key={h} variant={Math.abs(h - m.hole) < 0.05 ? 'secondary' : 'outline'} size="xs" aria-pressed={Math.abs(h - m.hole) < 0.05} onClick={() => change(sym, { hole: h })}>
            <bdi>{formatSmall(h, units)}</bdi>
          </Button>
        ))}
      </div>
      {can ? (
        <Row label={t('Height')}>
          {(id) => <LengthInput id={id} small value={sym.height} units={units} onChange={(v) => changeItem(sym.id, (s) => void (s.height = Math.min(CAN_RANGE[1], Math.max(CAN_RANGE[0], v))))} />}
        </Row>
      ) : (
        <p className="text-xs text-muted-foreground">
          {m.rim === 'none'
            ? t('With no frame, only the hole shows on the ceiling.')
            : width === depth
              ? t('With its frame it’s {size} across on the ceiling.', { size: w })
              : t('With its frame it’s {a} × {b} on the ceiling.', { a: w, b: d })}
        </p>
      )}
    </>
  )
}

/** The way it's turned with its front to the nearest wall of its room, or none (it's in no room). */
function toWall(sym: PlanSymbol, floor: Floor) {
  const room = lightRoom(sym, floor.rooms)
  const at = room && wallMountPose(sym, [room], Infinity, 0)
  return at ? (((at.rotation + 180) % 360) + 360) % 360 : null
}

/** What kind it is, how many lamps are in it, its shape and its frame; and the others made the same. */
export function SpotType({ sym, floor }: { sym: PlanSymbol; floor: Floor }) {
  const m = spotOf(sym)
  const k = spotKind(m.kind)
  const room = lightRoom(sym, floor.rooms)
  const unlike = floor.symbols.filter((s) => s.type === 'spot' && s.id !== sym.id && !sameSpot(s, sym))
  const near = room ? unlike.filter((s) => lightRoom(s, floor.rooms)?.id === room.id) : []
  const same = (list: PlanSymbol[]) => {
    const ids = new Set(list.map((s) => s.id))
    useEditor.getState().commit((d) => {
      for (const s of draftFloor(d).symbols) if (ids.has(s.id)) put(s, likeSpot(s, sym))
    })
  }
  return (
    <>
      <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label={t('Kind')}>
        {SPOT_KINDS.map((x) => (
          <button
            key={x.id}
            type="button"
            role="radio"
            aria-checked={x.id === m.kind}
            title={t(x.hint)}
            onClick={() => {
              if (x.id === m.kind) return
              const turn = x.id === 'washer' ? toWall(sym, floor) : null
              changeItem(sym.id, (s) => {
                put(s, remade(s, { kind: x.id }))
                // A wall washer's for the wall by it.
                if (turn !== null) Object.assign(s, { rotation: turn, flipY: false })
              })
            }}
            className={cn(
              'flex min-w-0 flex-col gap-1 rounded-lg border p-1 text-center outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring',
              x.id === m.kind && 'border-primary ring-1 ring-primary',
            )}
          >
            <span className="block w-full overflow-hidden rounded-md">
              <SpotPicture sym={{ ...sym, ...remade({ ...sym, spot: { ...sym.spot, lamps: undefined, beam: undefined } }, { kind: x.id, hole: x.usual }) }} />
            </span>
            <span className="text-[11px] leading-tight">{t(x.name)}</span>
          </button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">{t(k.hint)}</p>
      {isRecessed(sym) && ceilingHeightAt(floor, sym) >= floor.height - 0.5 && (
        <p className="rounded-md bg-amber-500/10 px-2 py-1.5 text-xs text-amber-700 dark:text-amber-300">
          {t('There’s no gypsum ceiling here, and this one has to be set into one. Give the room a gypsum ceiling, or choose a surface-mounted one.')}
        </p>
      )}
      {k.lamps.length > 1 && (
        <Choice
          label={t('Lamps')}
          value={String(m.lamps)}
          onChange={(v) => change(sym, { lamps: Number(v) })}
          options={k.lamps.map((n) => ({ value: String(n), label: m.kind === 'linear' ? String(n) : lampsName({ ...m, lamps: n }) }))}
        />
      )}
      {k.shapes.length > 1 && (
        <Choice label={t('Shape')} value={m.shape} onChange={(shape) => change(sym, { shape })} options={k.shapes.map((v) => ({ value: v, label: t(SHAPE_NAMES[v]) }))} />
      )}
      {k.rims.length > 1 && (
        <Choice label={t('Frame')} value={m.rim} onChange={(rim) => change(sym, { rim })} options={k.rims.map((v) => ({ value: v, label: t(RIM_NAMES[v]) }))}>
          {m.rim === 'none' && <p className="text-xs text-muted-foreground">{t('Plastered into the gypsum: no edge, no frame, painted over with the ceiling.')}</p>}
        </Choice>
      )}
      {near.length > 0 && (
        <Button variant="outline" size="sm" className="h-auto w-full py-1.5 whitespace-normal" onClick={() => same(near)}>
          {t('Make the others in {room} the same ({n})', { room: room!.name.trim() || t('the room'), n: near.length })}
        </Button>
      )}
      {unlike.length > near.length && (
        <Button variant="outline" size="sm" className="h-auto w-full py-1.5 whitespace-normal" onClick={() => same(unlike)}>
          {t('Make every spotlight on this floor the same ({n})', { n: unlike.length })}
        </Button>
      )}
    </>
  )
}

/** What color it is inside, round its lamp: like its frame (or black, for one that hides its light) unless chosen. */
export function SpotInside({ sym }: { sym: PlanSymbol }) {
  const now = insideOf(sym, frameOf(sym)?.hex ?? '#fafafa')
  const known = SPOT_INSIDES.find((c) => c.hex.toLowerCase() === now.toLowerCase())
  const ring = 'ring-2 ring-primary ring-offset-2 ring-offset-background'
  return (
    <Row label={t('Inside')} top>
      {() => (
        <div className="flex flex-wrap items-center gap-2 py-1" role="radiogroup" aria-label={t('Inside')}>
          {SPOT_INSIDES.map((c) => (
            <button
              key={c.hex}
              type="button"
              role="radio"
              aria-checked={c === known}
              title={t(c.name)}
              aria-label={t(c.name)}
              onClick={() => change(sym, { inside: c.hex })}
              className={cn('size-6 rounded-full border shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-ring', c === known && ring)}
              style={{ background: c.metal ? `linear-gradient(135deg, ${c.hex} 20%, #ffffff 50%, ${c.hex} 80%)` : c.hex }}
            />
          ))}
          <label
            title={t('Custom color')}
            className={cn('relative size-6 cursor-pointer overflow-hidden rounded-full border shadow-sm', !known && ring)}
            style={{ background: known ? 'conic-gradient(#ef4444, #eab308, #22c55e, #06b6d4, #3b82f6, #a855f7, #ef4444)' : now }}
          >
            <ColorInput
              aria-label={t('Custom color')}
              className="absolute inset-0 cursor-pointer opacity-0"
              value={now}
              onChange={(hex, first) => {
                const st = useEditor.getState()
                if (first) st.checkpoint()
                st.mutate((d) => {
                  const s = draftFloor(d).symbols.find((x) => x.id === sym.id)
                  if (s) put(s, remade(s, { inside: hex }))
                })
              }}
            />
          </label>
          <span className="text-xs text-muted-foreground">{t(known?.name ?? 'Custom')}</span>
          {sym.spot?.inside && (
            <Button variant="link" size="sm" className="h-auto basis-full justify-start p-0 text-xs" onClick={() => change(sym, { inside: null })}>
              {t('As usual')}
            </Button>
          )}
        </div>
      )}
    </Row>
  )
}

const BEAM_NAMES: Record<number, string> = { 24: 'Narrow: a pool of light on one thing', 38: 'Medium: a table, a counter', 60: 'Wide: a room’s own light', 90: 'Very wide: soft, over everything' }

/** How wide its light spreads; and which way it leans, if it does. */
export function SpotBeam({ sym, floor }: { sym: PlanSymbol; floor: Floor }) {
  const m = spotOf(sym)
  const k = spotKind(m.kind)
  const drag = useDragEdit()
  const turn = m.kind === 'tilting' || m.kind === 'washer' ? toWall(sym, floor) : null
  const faces = turn !== null && !sym.flipY && Math.abs((((sym.rotation - turn) % 360) + 540) % 360 - 180) < 1
  return (
    <>
      {k.beams.length > 1 && (
        <Choice
          label={t('Beam angle')}
          value={String(m.beam)}
          onChange={(v) => change(sym, { beam: Number(v) })}
          options={[...k.beams].sort((a, b) => a - b).map((n) => ({ value: String(n), label: `${n}°`, title: t(BEAM_NAMES[n]) }))}
        >
          <p className="text-xs text-muted-foreground">{t(BEAM_NAMES[m.beam])}</p>
        </Choice>
      )}
      {m.kind === 'tilting' && (
        <Row label={t('Tilted')}>
          {() => (
            <div className="flex items-center gap-3">
              <Slider
                min={0}
                max={TILT_MOST}
                step={5}
                value={[m.tilt]}
                aria-label={t('Tilted')}
                onValueChange={([v]) =>
                  drag.live((d) => {
                    const s = draftFloor(d).symbols.find((x) => x.id === sym.id)
                    if (s) put(s, remade(s, { tilt: v }))
                  })
                }
                onValueCommit={drag.done}
              />
              <span className="w-9 shrink-0 text-end text-sm tabular-nums">{m.tilt}°</span>
            </div>
          )}
        </Row>
      )}
      {turn !== null && (
        <>
          <Button variant="outline" size="sm" className="w-full" disabled={faces} onClick={() => changeItem(sym.id, (s) => void Object.assign(s, { rotation: turn, flipY: false }))}>
            <Compass /> {faces ? t('Aimed at the nearest wall') : t('Aim it at the nearest wall')}
          </Button>
          <p className="text-xs text-muted-foreground">{t('The arrow on the plan is the way it’s aimed: turn it to aim it elsewhere.')}</p>
        </>
      )}
    </>
  )
}

/** The floor's spotlights by what they are, most first: how many of each to buy. */
export function spotCounts(floor: Floor): { sym: PlanSymbol; count: number }[] {
  const out: { sym: PlanSymbol; count: number }[] = []
  for (const s of floor.symbols) {
    if (s.type !== 'spot') continue
    const like = out.find((x) => sameSpot(x.sym, s))
    if (like) like.count++
    else out.push({ sym: s, count: 1 })
  }
  return out.sort((a, b) => b.count - a.count)
}
