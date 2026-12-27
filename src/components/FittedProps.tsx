import { useMemo } from 'react'
import { Armchair, Columns3, Frame, Monitor, PanelTop, Rows3, Spline } from 'lucide-react'
import { t } from '@/i18n'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { columnsIn, DRESSING, dressingOf, finishOf, looksOf, lookOfFitted, mediaLights, mediaOf, MEDIA_USUAL, USUAL_FRONT, wearFitted } from '@/model/fitted'
import type { FittedLine } from '@/model/fitted'
import { BASES, CREAM, FRONT_LOOKS, OAK, stuffOf } from '@/model/joinery'
import type { StuffKind } from '@/model/joinery'
import { PANEL } from '@/model/panelling'
import { newSymbol, symbolPose } from '@/model/project'
import type { Dressing, Floor, MediaBay, MediaDesk, PlanSymbol, Units } from '@/model/types'
import { formatLength } from '@/model/units'
import { draftFloor, useEditor } from '@/store/editor'
import { Choice } from './Choice'
import { FittedPicture } from './FittedPicture'
import { Panel } from './Inspector'
import { changeItem, FacePicker, Group, HandlePicker, Looks, MetalPicker, Row, StuffPicker } from './JoineryProps'
import { LengthInput } from './LengthInput'
import { mirrorName, MirrorShapes } from './MirrorShapes'
import { sample } from './sample'

/** Change what's its own (left out where nothing's said). */
const setDressing = (sym: PlanSymbol, recipe: (o: Dressing, s: PlanSymbol) => void) =>
  changeItem(sym.id, (s) => {
    recipe((s.dressing ??= {}), s)
    for (const k of Object.keys(s.dressing) as (keyof Dressing)[]) if (s.dressing[k] === undefined) delete s.dressing[k]
    if (!Object.keys(s.dressing).length) delete s.dressing
  })
const setMedia = (sym: PlanSymbol, recipe: (o: MediaDesk, s: PlanSymbol) => void) =>
  changeItem(sym.id, (s) => {
    recipe((s.media ??= {}), s)
    for (const k of Object.keys(s.media) as (keyof MediaDesk)[]) if (s.media[k] === undefined) delete s.media[k]
    if (!Object.keys(s.media).length) delete s.media
  })

function Toggle({ label, hint, on, set }: { label: string; hint?: string; on: boolean; set: (on: boolean) => void }) {
  return (
    <label className="flex items-center justify-between gap-2 text-sm">
      <span className="min-w-0">
        {label}
        {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
      </span>
      <Switch size="sm" checked={on} onCheckedChange={set} />
    </label>
  )
}

function Length({ label, value, units, min, set }: { label: string; value: number; units: Units; min?: number; set: (v: number) => void }) {
  return <Row label={label}>{(id) => <LengthInput id={id} value={value} units={units} min={min} onChange={set} />}</Row>
}

const joined = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(' · ')

/** What it's on: a plinth, legs, or nothing (held on the wall). */
function BaseChoice({ sym }: { sym: PlanSymbol }) {
  return (
    <Choice
      label={t('Stands')}
      value={sym.joinery?.base ?? 'plinth'}
      onChange={(v) =>
        changeItem(sym.id, (s) => {
          const { base: _, ...rest } = s.joinery ?? {}
          s.joinery = v === 'plinth' ? rest : { ...rest, base: v }
          if (!Object.keys(s.joinery).length) delete s.joinery
        })
      }
      options={(Object.keys(BASES) as (keyof typeof BASES)[]).map((k) => ({ value: k, label: t(BASES[k].name) }))}
    />
  )
}

/** Under its length, depth and height: how deep each of its parts is. */
export function FittedSize({ sym, floor, units }: { sym: PlanSymbol; floor: Floor; units: Units }) {
  const column = columnsIn(sym, floor).length > 0
  if (sym.type === DRESSING) {
    const o = dressingOf(sym)
    return (
      <>
        <Length label={t('Drawer side’s depth')} value={o.a} units={units} min={25} set={(a) => setDressing(sym, (x) => void (x.a = a))} />
        <Length label={t('Dressing side’s depth')} value={o.b} units={units} min={25} set={(b) => setDressing(sym, (x) => void (x.b = b))} />
        {column && <p className="text-xs text-muted-foreground">{t('Its top is cut round the column standing there.')}</p>}
      </>
    )
  }
  const o = mediaOf(sym)
  return (
    <>
      <Length label={t('Desk’s length')} value={o.desk} units={units} min={50} set={(desk) => setMedia(sym, (x) => void (x.desk = desk))} />
      <Length label={t('TV part’s depth')} value={o.tvDepth} units={units} min={25} set={(d) => setMedia(sym, (x) => void (x.tvDepth = d))} />
      {column && <p className="text-xs text-muted-foreground">{t('Its top is cut round the column standing there.')}</p>}
    </>
  )
}

/** A dressing table's own panels: its shape, its drawers, its dressing side, its mirror. */
export function DressingPanels({ sym, units }: { sym: PlanSymbol; units: Units }) {
  const o = dressingOf(sym)
  const corners = { curve: t('Curve'), straight: t('Straight'), angle: t('At an angle') }
  const unit = { drawers: t('Drawers'), doors: t('Doors'), shelves: t('Shelves') }
  const hold = { panel: t('Side panel'), legs: t('Slim legs'), wall: t('On the wall') }
  const m = o.mirror
  const setMirror = (recipe: (x: Exclude<Dressing['mirror'], false | undefined>, s: PlanSymbol) => void) =>
    setDressing(sym, (x, s) => {
      const now = { ...(x.mirror || {}) }
      recipe(now, s)
      x.mirror = Object.keys(now).length ? now : undefined
    })
  const lights = { none: t('None'), behind: t('Behind it'), in: t('In the glass'), bulbs: t('Bulbs') }
  const light = !m ? 'none' : sym.led ? (m.light === 'none' ? 'behind' : m.light) : m.light === 'bulbs' ? 'bulbs' : 'none'
  return (
    <>
      <Panel id="fitted-shape" icon={Spline} title={t('Shape')} summary={joined(sym.flipX ? t('Corner on the right') : t('Corner on the left'), corners[o.corner], o.ends === 'round' && t('round ends'))} open>
        <Choice
          label={t('Corner on')}
          value={sym.flipX ? 'right' : 'left'}
          onChange={(v) => changeItem(sym.id, (s) => void (s.flipX = v === 'right'))}
          physical
          options={[
            { value: 'left', label: t('Left') },
            { value: 'right', label: t('Right') },
          ]}
        />
        <Choice
          label={t('Inside corner')}
          value={o.corner}
          onChange={(v) => setDressing(sym, (x) => void (x.corner = v === 'curve' ? undefined : v))}
          options={(['curve', 'angle', 'straight'] as const).map((k) => ({ value: k, label: corners[k] }))}
        />
        {o.corner !== 'straight' && <Length label={o.corner === 'curve' ? t('Its radius') : t('Cut by')} value={o.r} units={units} min={2} set={(r) => setDressing(sym, (x) => void (x.r = r))} />}
        <Choice
          label={t('Free ends')}
          value={o.ends}
          onChange={(v) => setDressing(sym, (x) => void (x.ends = v === 'square' ? undefined : v))}
          options={[
            { value: 'square', label: t('Square') },
            { value: 'round', label: t('Rounded') },
          ]}
        />
      </Panel>
      <Panel id="fitted-unit" icon={Rows3} title={t('Drawer unit')} summary={joined(o.unit === 'drawers' ? t('{n} drawers', { n: o.n }) : unit[o.unit], formatLength(o.unitW, units), t(BASES[sym.joinery?.base ?? 'plinth'].name))}>
        <Choice
          label={t('In it')}
          value={o.unit}
          onChange={(v) => setDressing(sym, (x) => void (x.unit = v === 'drawers' ? undefined : v))}
          options={(['drawers', 'doors', 'shelves'] as const).map((k) => ({ value: k, label: unit[k] }))}
        />
        {o.unit === 'drawers' && (
          <Choice label={t('How many')} value={String(o.n)} onChange={(v) => setDressing(sym, (x) => void (x.drawers = v === '3' ? undefined : Number(v)))} options={['2', '3', '4', '5'].map((n) => ({ value: n, label: n }))} />
        )}
        <Length label={t('Width')} value={o.unitW} units={units} min={25} set={(w) => setDressing(sym, (x) => void (x.unitW = w))} />
        <BaseChoice sym={sym} />
      </Panel>
      <Panel id="fitted-side" icon={Armchair} title={t('Dressing side')} summary={joined(o.slim ? t('slim drawer') : undefined, hold[o.hold], o.stool ? t('Stool') : undefined)}>
        <Toggle label={t('Slim drawer under the top')} on={o.slim} set={(on) => setDressing(sym, (x) => void (x.slim = on ? undefined : false))} />
        <Choice
          label={t('Held by')}
          value={o.hold}
          onChange={(v) => setDressing(sym, (x) => void (x.hold = v === 'panel' ? undefined : v))}
          options={(['panel', 'legs', 'wall'] as const).map((k) => ({ value: k, label: hold[k] }))}
        />
        <Choice
          label={t('Stool')}
          value={o.stool || 'none'}
          onChange={(v) => setDressing(sym, (x) => void (x.stool = v === 'round' ? undefined : v === 'none' ? false : v))}
          options={[
            { value: 'none', label: t('None') },
            { value: 'round', label: t('Round') },
            { value: 'legs', label: t('With legs') },
          ]}
        />
      </Panel>
      <Panel id="fitted-mirror" icon={Frame} title={t('Mirror')} summary={m ? joined(t(mirrorName(m.shape)), formatLength(m.w, units), light !== 'none' && t('Mirror light')) : t('None')}>
        <Toggle
          label={t('Mirror')}
          on={!!m}
          set={(on) =>
            setDressing(sym, (x, s) => {
              x.mirror = on ? undefined : false
              if (!on) delete s.led
            })
          }
        />
        {m && (
          <>
            <Choice
              label={t('Over')}
              value={m.on}
              onChange={(v) => setMirror((x) => void (v === 'dressing' ? delete x.on : (x.on = v)))}
              options={[
                { value: 'dressing', label: t('Dressing side') },
                { value: 'drawers', label: t('Drawers') },
              ]}
            />
            <Row label={t('Shape')} top>
              {(id) => <MirrorShapes id={id} value={m.shape} onChange={(shape) => setMirror((x) => void (shape === 'round' ? delete x.shape : (x.shape = shape)))} />}
            </Row>
            <Length label={m.shape === 'round' ? t('Diameter') : t('Width')} value={m.w} units={units} min={25} set={(w) => setMirror((x) => void (x.w = Math.min(220, w)))} />
            {m.shape !== 'round' && <Length label={t('Height')} value={m.h ?? m.w * 1.25} units={units} min={25} set={(h) => setMirror((x) => void (x.h = Math.min(230, h)))} />}
            <Length label={t('Its middle up')} value={m.y} units={units} min={40} set={(y) => setMirror((x) => void (x.y = Math.min(280, y)))} />
            <MirrorFrame sym={sym} value={m.frame ?? 'metal:brass'} set={(v) => setMirror((x) => void (v === 'metal:brass' ? delete x.frame : (x.frame = v)))} />
            <Choice
              label={t('Mirror light')}
              value={light}
              onChange={(v) =>
                setMirror((x, s) => {
                  if (v === 'none') {
                    delete x.light
                    delete s.led
                  } else {
                    x.light = v
                    s.led = true
                    s.light ??= { color: 'warm', brightness: 1 }
                  }
                })
              }
              options={(['none', 'behind', 'in', 'bulbs'] as const).map((k) => ({ value: k, label: lights[k] }))}
            />
          </>
        )}
      </Panel>
    </>
  )
}

/** A mirror's frame: none, in metal, in wood, or painted. */
function MirrorFrame({ sym, value, set }: { sym: PlanSymbol; value: string; set: (v: string) => void }) {
  const none = value === 'none'
  return (
    <>
      <Toggle label={t('Frame')} on={!none} set={(on) => set(on ? 'metal:brass' : 'none')} />
      {!none && (
        <StuffPicker
          id={sym.id}
          label={t('Frame of')}
          value={value}
          kinds={['metal', 'wood', 'paint']}
          set={(s, v) => {
            const { frame: _, ...rest } = (s.dressing?.mirror || {}) as Exclude<Dressing['mirror'], false | undefined>
            s.dressing = { ...s.dressing, mirror: v === 'metal:brass' ? rest : { ...rest, frame: v } }
          }}
        />
      )}
    </>
  )
}

const BAYS: Record<MediaBay, string> = { door: 'Door', drawer: 'Drawers', open: 'Open', vent: 'Open slats' }

/** The panelling on the wall behind it, if there's any. */
function panelBehind(sym: PlanSymbol, floor: Floor) {
  const p = symbolPose(sym, floor.rooms)
  const r = (p.rotation * Math.PI) / 180
  const back = { x: p.x + Math.sin(r) * (sym.depth / 2), y: p.y - Math.cos(r) * (sym.depth / 2) }
  return floor.symbols.find((s) => {
    if (s.type !== PANEL) return false
    const q = symbolPose(s, floor.rooms)
    const turn = Math.abs((((q.rotation - p.rotation) % 360) + 540) % 360 - 180)
    const [dx, dy] = [q.x - back.x, q.y - back.y]
    const [along, out] = [Math.abs(dx * Math.cos(r) + dy * Math.sin(r)), Math.abs(-dx * Math.sin(r) + dy * Math.cos(r))]
    return turn < 5 && out < s.depth / 2 + 12 && along < (s.width + sym.width) / 2 - 20
  })
}

/** Panelling from the floor to the ceiling, as wide as the unit, on the wall behind it. */
function addPanelBehind(sym: PlanSymbol) {
  useEditor.getState().commit((d) => {
    const f = draftFloor(d)
    const s = f.symbols.find((x) => x.id === sym.id)
    if (!s) return
    const r = (s.rotation * Math.PI) / 180
    const wall = newSymbol('tv-wall', 0, 0)
    const out = s.depth / 2 - wall.depth / 2
    Object.assign(wall, { x: s.x + Math.sin(r) * out, y: s.y - Math.cos(r) * out, rotation: s.rotation, width: s.width })
    f.symbols.push(wall)
    s.media = { ...s.media, back: 'none' }
  })
}

/** A TV unit's own panels: its shape, its TV part, its desk, its back. */
export function MediaPanels({ sym, floor, units }: { sym: PlanSymbol; floor: Floor; units: Units }) {
  const o = mediaOf(sym)
  const joins = { curve: t('Soft curve'), angle: t('At an angle'), straight: t('Straight') }
  const behind = panelBehind(sym, floor)
  const back = o.back === 'low' ? 'low' : behind ? 'panel' : 'none'
  const kinds = [...new Set(o.sections)]
  const setBays = (sections: MediaBay[]) => setMedia(sym, (x) => void (x.sections = sections.length === 3 && sections.every((s) => s === 'door') ? undefined : sections))
  return (
    <>
      <Panel id="fitted-shape" icon={Spline} title={t('Shape')} summary={joined(sym.flipX ? t('Desk on the left') : t('Desk on the right'), o.stepped ? t('TV part lower') : joins[o.join])} open>
        <Choice
          label={t('Desk on')}
          value={sym.flipX ? 'left' : 'right'}
          onChange={(v) => changeItem(sym.id, (s) => void (s.flipX = v === 'left'))}
          physical
          options={[
            { value: 'left', label: t('Left') },
            { value: 'right', label: t('Right') },
          ]}
        />
        <Choice
          label={t('Levels')}
          value={o.stepped ? 'two' : 'one'}
          onChange={(v) => setMedia(sym, (x) => void (x.tvHeight = v === 'two' ? MEDIA_USUAL.tvHeight : undefined))}
          options={[
            { value: 'one', label: t('One') },
            { value: 'two', label: t('TV part lower') },
          ]}
        />
        {o.stepped ? (
          <Length label={t('TV part’s height')} value={o.tvHeight} units={units} min={25} set={(h) => setMedia(sym, (x) => void (x.tvHeight = h))} />
        ) : (
          <>
            <Choice
              label={t('Where they meet')}
              value={o.join}
              onChange={(v) => setMedia(sym, (x) => void (x.join = v === 'curve' ? undefined : v))}
              options={(['curve', 'angle', 'straight'] as const).map((k) => ({ value: k, label: joins[k] }))}
            />
            {o.join !== 'straight' && <Length label={t('Over a length of')} value={o.run} units={units} min={1} set={(run) => setMedia(sym, (x) => void (x.run = run))} />}
          </>
        )}
      </Panel>
      <Panel id="fitted-unit" icon={Columns3} title={t('TV part')} summary={joined(t('{n} sections', { n: o.sections.length }), kinds.map((k) => t(BAYS[k])).join(', '), t(BASES[sym.joinery?.base ?? 'plinth'].name))}>
        <Row label={t('Sections')}>
          {(id) => (
            <Select value={String(o.sections.length)} onValueChange={(v) => setBays(Array.from({ length: Number(v) }, (_, i) => o.sections[i] ?? o.sections[o.sections.length - 1]))}>
              <SelectTrigger id={id} size="sm" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Array.from({ length: 8 }, (_, i) => (
                  <SelectItem key={i} value={String(i + 1)}>
                    {i + 1}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Row>
        {o.sections.map((s, i) => (
          <Row key={i} label={t('Section {n}', { n: i + 1 })}>
            {(id) => (
              <Select value={s} onValueChange={(v) => setBays(o.sections.map((x, k) => (k === i ? (v as MediaBay) : x)))}>
                <SelectTrigger id={id} size="sm" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(BAYS) as MediaBay[]).map((k) => (
                    <SelectItem key={k} value={k}>
                      {t(BAYS[k])}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </Row>
        ))}
        {kinds.includes('vent') && <p className="text-xs text-muted-foreground">{t('Open slats let the air through to a console or a recorder.')}</p>}
        {!o.stepped && <Length label={t('All together')} value={o.cab} units={units} min={40} set={(cab) => setMedia(sym, (x) => void (x.cab = cab))} />}
        <BaseChoice sym={sym} />
      </Panel>
      <Panel
        id="fitted-side"
        icon={Monitor}
        title={t('Desk part')}
        summary={joined(o.drawers ? t('{n} drawers', { n: o.drawers }) : t('No drawers'), o.pc > 0 && t('PC place'), o.chair && t('Chair'))}
      >
        <Choice
          label={t('Drawers at its end')}
          value={String(o.drawers)}
          onChange={(v) => setMedia(sym, (x) => void (x.drawers = v === String(MEDIA_USUAL.drawers) ? undefined : Number(v)))}
          options={['0', '2', '3', '4'].map((n) => ({ value: n, label: n === '0' ? t('None') : n }))}
        />
        {o.drawers > 0 && <Length label={t('Drawers’ width')} value={o.drawersW} units={units} min={25} set={(w) => setMedia(sym, (x) => void (x.drawersW = w))} />}
        <Toggle label={t('Place for a PC')} hint={t('Open at the front and back, for the air')} on={o.pc > 0} set={(on) => setMedia(sym, (x) => void (x.pc = on ? undefined : false))} />
        {o.pc > 0 && <Length label={t('PC place’s width')} value={o.pc} units={units} min={15} set={(w) => setMedia(sym, (x) => void (x.pcW = w))} />}
        <Toggle label={t('Chair')} on={o.chair} set={(on) => setMedia(sym, (x) => void (x.chair = on ? undefined : false))} />
        <Toggle label={t('Monitor')} on={o.monitor} set={(on) => setMedia(sym, (x) => void (x.monitor = on ? undefined : false))} />
        <Toggle label={t('Keyboard and mouse')} on={o.keyboard} set={(on) => setMedia(sym, (x) => void (x.keyboard = on ? undefined : false))} />
        <Toggle label={t('Desk lamp')} on={o.lamp} set={(on) => setMedia(sym, (x) => void (x.lamp = on ? undefined : false))} />
      </Panel>
      <Panel id="fitted-back" icon={PanelTop} title={t('Its back')} summary={back === 'low' ? joined(t('Low back'), formatLength(o.backH, units)) : back === 'panel' ? t('Wall panelling') : t('None')}>
        <Choice
          label={t('Behind it')}
          value={back}
          onChange={(v) => {
            if (v === 'panel') addPanelBehind(sym)
            else if (v === 'low') setMedia(sym, (x) => void (x.back = undefined))
            // (Panelling as wide as it goes with it; a wall of it stays.)
            else if (behind && behind.width <= sym.width + 20)
              useEditor.getState().commit((d) => {
                const f = draftFloor(d)
                f.symbols = f.symbols.filter((s) => s.id !== behind.id)
                const s = f.symbols.find((x) => x.id === sym.id)
                if (s) s.media = { ...s.media, back: 'none' }
              })
            else setMedia(sym, (x) => void (x.back = 'none'))
          }}
          options={[
            { value: 'none', label: t('None') },
            { value: 'low', label: t('Low back') },
            { value: 'panel', label: t('Wall panelling') },
          ]}
        />
        {back === 'low' && <Length label={t('Above the top')} value={o.backH} units={units} min={8} set={(h) => setMedia(sym, (x) => void (x.backH = h))} />}
        {back === 'panel' && behind && (
          <>
            <p className="text-xs text-muted-foreground">{t('The panelling is an item of its own, to size and style as you like.')}</p>
            <Button variant="outline" size="sm" className="w-full" onClick={() => useEditor.getState().select({ kind: 'symbol', id: behind.id })}>
              {t('Go to the panelling')}
            </Button>
          </>
        )}
      </Panel>
    </>
  )
}

/** An item to picture a look with: a dressing table a little smaller than usual, so there's more to see of it. */
function pictured(s: PlanSymbol, l: ReturnType<typeof looksOf>[number]) {
  if (s.type === DRESSING) Object.assign(s, { width: 138, depth: 112, dressing: { unitW: 66 } })
  wearFitted(s, l)
}

/** Their ready-made looks, each in a small picture of it as it'd be built. */
export function FittedLooks({ sym }: { sym: PlanSymbol }) {
  const on = lookOfFitted(sym)
  const pictures = useMemo(() => looksOf(sym.type).map((l) => ({ l, sym: sample(sym.type, (s) => pictured(s, l)) })), [sym.type])
  return (
    <Looks
      looks={pictures.map(({ l, sym: s }) => ({
        id: l.id,
        name: t(l.name),
        on: on === l.id,
        picture: <FittedPicture sym={s} />,
        pick: () => changeItem(sym.id, (x) => wearFitted(x, l)),
      }))}
    />
  )
}

const TOP_OF: StuffKind[] = ['wood', 'paint', 'stone']

/** What it's made of, and how its fronts look and open. */
export function FittedLook({ sym, units }: { sym: PlanSymbol; units: Units }) {
  const j = sym.joinery
  const legs = j?.base === 'legs' || (sym.type === DRESSING && (dressingOf(sym).hold === 'legs' || dressingOf(sym).stool === 'legs'))
  return (
    <>
      <Group title={t('Fronts')}>
        <FacePicker id={sym.id} face={j?.front ?? USUAL_FRONT} looks={FRONT_LOOKS} units={units} set={(s, front) => void (s.joinery = { ...s.joinery, front })} />
      </Group>
      <HandlePicker sym={sym} />
      {legs && (j?.handle ?? 'none') === 'none' && <MetalPicker id={sym.id} label={t('Legs')} value={j?.metal ?? 'brass'} set={(s, metal) => void (s.joinery = { ...s.joinery, metal })} />}
      <StuffPicker id={sym.id} label={t('Body')} value={j?.body ?? CREAM} kinds={['wood', 'paint']} set={(s, body) => void (s.joinery = { ...s.joinery, body })} />
      <StuffPicker id={sym.id} label={t('Top')} value={j?.top ?? OAK} kinds={TOP_OF} set={(s, top) => void (s.joinery = { ...s.joinery, top })} />
    </>
  )
}

export function fittedLookSummary(sym: PlanSymbol) {
  const l = looksOf(sym.type).find((x) => x.id === lookOfFitted(sym))
  const f = finishOf(sym.joinery)
  return l ? t(l.name) : joined(t(f.front.def.name), t(stuffOf(sym.joinery?.top ?? OAK).name))
}

const LINES: Record<FittedLine['id'], [string, string]> = {
  back: ['Along the low back', 'Up the wall behind the television and the desk'],
  under: ['Under the unit', 'On the floor, from under its cabinets'],
  bays: ['In the open bays', 'Up behind their fronts, out of sight'],
}

/** Which of a TV unit's lines of light there are. */
export function MediaLines({ sym }: { sym: PlanSymbol }) {
  const lit = mediaOf(sym).lights
  const has = mediaLights(sym)
  return (
    <div className="space-y-2">
      {has.map((l) => (
        <Toggle
          key={l}
          label={t(LINES[l][0])}
          hint={t(LINES[l][1])}
          on={lit.has(l)}
          set={(on) =>
            setMedia(sym, (x, s) => {
              const next = has.filter((k) => (k === l ? on : lit.has(k)))
              if (next.length) {
                s.led = true
                s.light ??= { color: 'warm', brightness: 1 }
              } else delete s.led
              x.lights = next.length && next.join() !== 'back' ? next : undefined
            })
          }
        />
      ))}
    </div>
  )
}

export const mediaLightSummary = (sym: PlanSymbol) => {
  const { lights } = mediaOf(sym)
  return mediaLights(sym)
    .filter((l) => lights.has(l))
    .map((l) => t(LINES[l][0]))
    .join(', ')
}
