import { useMemo } from 'react'
import { BedDouble, BedSingle } from 'lucide-react'
import { t } from '@/i18n'
import { Switch } from '@/components/ui/switch'
import { BED_HEAD, bedHead, bedsideOf, hasLamp, headCloth, NIGHT_LOOKS, nightOf, wearNight } from '@/model/bedside'
import { frameKinds, PADDED, paddedSides, sidesRange } from '@/model/beds'
import type { SideLook } from '@/model/beds'
import { chooseStyle } from '@/model/choices'
import { FRONT_LOOKS, OAK, rowOf, stuffOf, TAUPE } from '@/model/joinery'
import { HEADS } from '@/model/panelling'
import { styleOf } from '@/model/symbols'
import type { Floor, PanelHead, PlanSymbol, Units } from '@/model/types'
import { formatLength } from '@/model/units'
import { Choice } from './Choice'
import { Panel } from './Inspector'
import { changeItem, FacePicker, Group, HandlePicker, Looks, Row, StuffPicker } from './JoineryProps'
import { LengthInput } from './LengthInput'
import { sample } from './sample'
import { shade } from './shade'

/** A nightstand from the front, as it's made. */
function NightPicture({ sym }: { sym: PlanSymbol }) {
  const legs = styleOf(sym) === 'legs'
  const b = bedsideOf(sym)
  const [w, h] = [sym.width, sym.height]
  const W = 78
  const x0 = -w / 2
  const [body, front, top] = legs ? ['#b08968', '#c8a27c', '#b08968'] : [b.body.hex, b.front.stuff.hex, b.topOf.hex]
  const [y0, y1] = legs ? [12, h - 2] : [b.y0, b.y1]
  const n = legs ? 1 : b.drawers
  const inset = b.style === 'pedestal' ? w * 0.07 : b.inset
  const each = (y1 - y0) / Math.max(1, n)
  const row = b.front.slats ? rowOf(b.front, w - 2 * inset) : null
  return (
    <svg viewBox={`${-W / 2} ${-64} ${W} ${68}`} className="block w-full" aria-hidden>
      {sym.led && <rect x={x0 - 2} y={-y0} width={w + 4} height={y0} fill="#ffe2a4" opacity={0.75} />}
      {legs && [-1, 1].map((s) => <rect key={s} x={s * (w / 2 - 4) - 1.5} y={-12} width={3} height={12} fill={shade(body, -0.2)} />)}
      {(b.style === 'cube' || b.style === 'slatted') && !legs && <rect x={x0 + 3} y={-y0} width={w - 6} height={y0} fill="#2a2826" />}
      {y1 - y0 > 0.5 && <rect x={x0 + inset} y={-y1} width={w - 2 * inset} height={y1 - y0} fill={row ? shade(front, -0.55) : body} />}
      {Array.from({ length: n }, (_, i) => (
        <g key={i}>
          {row ? (
            Array.from({ length: row.n }, (_, j) => <rect key={j} x={x0 + inset + row.from + j * (row.each + row.gap)} y={-y0 - (i + 1) * each + 0.3} width={row.each * (row.gap ? 1 : 0.8)} height={each - 0.6} fill={front} />)
          ) : (
            <rect x={x0 + inset + 0.7} y={-y0 - (i + 1) * each + 0.5} width={w - 2 * inset - 1.4} height={each - 1} fill={front} stroke={shade(front, -0.2)} strokeWidth={0.5} />
          )}
          {(sym.joinery?.handle === 'knob' || legs) && <circle cx={0} cy={-y0 - (i + 0.5) * each} r={1.5} fill="#8c6d3f" />}
          {sym.joinery?.handle === 'bar' && <rect x={-7} y={-y0 - (i + 0.5) * each - 0.8} width={14} height={1.6} rx={0.8} fill="#b08d55" />}
        </g>
      ))}
      <rect x={x0} y={-h} width={w} height={Math.max(1.6, legs ? 2 : b.top || 1.6)} rx={0.6} fill={top} />
      <rect x={-W / 2} y={0} width={W} height={4} fill="#c9b395" />
    </svg>
  )
}

/** A nightstand's ready-made looks. */
export function NightLooks({ sym }: { sym: PlanSymbol }) {
  const on = nightOf(sym)
  const pictures = useMemo(() => NIGHT_LOOKS.map((l) => ({ l, sym: sample('nightstand', (s) => wearNight(s, l)) })), [])
  return (
    <Looks
      looks={pictures.map(({ l, sym: s }) => ({
        id: l.id,
        name: t(l.name),
        on: on === l.id,
        picture: <NightPicture sym={s} />,
        pick: () => changeItem(sym.id, (x) => wearNight(x, l)),
      }))}
    />
  )
}

/** What a nightstand's made of, how its front looks and opens. */
export function NightLook({ sym, units }: { sym: PlanSymbol; units: Units }) {
  const b = bedsideOf(sym)
  const legs = b.style === 'legs'
  const j = sym.joinery
  const drawers = !legs && b.drawers > 0
  return (
    <>
      {drawers && b.style !== 'pedestal' && (
        <Choice
          label={t('Drawers')}
          value={String(b.drawers)}
          onChange={(v) => changeItem(sym.id, (s) => void (s.joinery = { ...s.joinery, drawers: Number(v) }))}
          options={['1', '2'].map((n) => ({ value: n, label: n }))}
        />
      )}
      {drawers && (
        <Group title={t('Front')}>
          <FacePicker id={sym.id} face={{ look: b.front.look, ...j?.front, stuff: `${b.front.stuff.kind}:${b.front.stuff.id}` }} looks={FRONT_LOOKS} units={units} set={(s, front) => void (s.joinery = { ...s.joinery, front })} />
        </Group>
      )}
      {drawers && b.style !== 'pedestal' && <HandlePicker sym={sym} />}
      {b.style !== 'shelf' && (
        <StuffPicker id={sym.id} label={t('Body')} value={j?.body ?? (legs ? 'wood:#b08968' : `${b.body.kind}:${b.body.id}`)} kinds={['wood', 'paint']} set={(s, body) => void (s.joinery = { ...s.joinery, body })} />
      )}
      <StuffPicker id={sym.id} label={t('Top')} value={j?.top ?? (legs ? (j?.body ?? 'wood:#b08968') : `${b.topOf.kind}:${b.topOf.id}`)} kinds={['wood', 'paint', 'stone']} set={(s, top) => void (s.joinery = { ...s.joinery, top })} />
      <label className="flex items-center justify-between gap-2 text-sm">
        <span>{t('Table lamp')}</span>
        <Switch size="sm" checked={hasLamp(sym)} onCheckedChange={(lamp) => changeItem(sym.id, (s) => void (s.joinery = { ...s.joinery, lamp }))} />
      </label>
    </>
  )
}

type HeadLook = PanelHead['look']

/** A bed's own headboard: as it's always been, none, or how it looks. */
export function BedHeadPanel({ sym, floor, units }: { sym: PlanSymbol; floor: Floor; units: Units }) {
  const h = bedHead(sym, floor)
  const own = sym.bed?.head
  const value = h.off ? 'none' : h.look ? h.look.look : 'usual'
  const set = (recipe: (bed: NonNullable<PlanSymbol['bed']>) => void) =>
    changeItem(sym.id, (s) => {
      recipe((s.bed ??= {}))
      if (!Object.keys(s.bed).length) delete s.bed
    })
  const look = h.look
  return (
    <Panel
      id="bed-head"
      icon={BedDouble}
      title={t('Headboard')}
      summary={h.off ? (h.onWall && own === undefined ? t('The wall’s') : t('None')) : look ? [t(HEADS[look.look].name), formatLength(look.height ?? BED_HEAD.height, units)].join(' · ') : t('Upholstered')}
    >
      <Choice
        label={t('Headboard')}
        value={value}
        onChange={(v) =>
          set((b) => {
            // As it's always been: said only where the wall behind would take it away.
            if (v === 'usual') {
              if (h.onWall) b.head = true
              else delete b.head
            } else if (v === 'none') {
              if (h.onWall) delete b.head
              else b.head = false
            } else {
              const was = typeof b.head === 'object' ? b.head : undefined
              const keep = was?.stuff && HEADS[v as HeadLook].kinds.includes(was.stuff.slice(0, was.stuff.indexOf(':')) as 'fabric' | 'wood')
              b.head = { look: v as HeadLook, ...(was?.height && { height: was.height }), ...(keep && { stuff: was!.stuff }) }
            }
          })
        }
        options={[
          { value: 'none', label: t('None') },
          { value: 'usual', label: t('Usual') },
          ...(Object.keys(HEADS) as HeadLook[]).map((k) => ({ value: k as string, label: t(HEADS[k].name) })),
        ]}
      >
        {h.onWall && <p className="text-xs text-muted-foreground">{own === undefined ? t('The panelling behind it has a headboard, so it’s without its own.') : t('The panelling behind it has a headboard too.')}</p>}
      </Choice>
      {look && (
        <>
          <Row label={t('Its top at')}>
            {(id) => <LengthInput id={id} value={look.height ?? BED_HEAD.height} units={units} min={60} onChange={(v) => set((b) => void (typeof b.head === 'object' && (b.head.height = Math.min(250, v))))} />}
          </Row>
          <StuffPicker
            id={sym.id}
            label={look.look === 'wood' ? t('Wood') : t('Fabric')}
            value={look.stuff ?? (look.look === 'wood' ? OAK : headCloth(sym))}
            kinds={HEADS[look.look].kinds}
            set={(s, v) => void (typeof s.bed?.head === 'object' && (s.bed.head.stuff = v))}
          />
        </>
      )}
    </Panel>
  )
}

/** How padded sides can look: as headboards do. */
const SIDES: SideLook[] = ['plain', 'channels', 'squares']

/** A bed's sides: as its frame has them, or padded, and how they look. */
export function BedSidesPanel({ sym, units }: { sym: PlanSymbol; units: Units }) {
  const s = paddedSides(sym)
  const [low, high] = sidesRange(sym.height)
  return (
    <Panel id="bed-sides" icon={BedSingle} title={t('Sides')} summary={s ? [t('Padded'), t(HEADS[s.look].name), formatLength(s.y1, units)].join(' · ') : t('Not padded')}>
      <Choice
        label={t('Padded sides')}
        value={s?.look ?? 'none'}
        onChange={(v) =>
          changeItem(sym.id, (b) => {
            if (v === 'none') return chooseStyle(b, 'rails')
            if (b.style !== PADDED) chooseStyle(b, PADDED)
            const height = b.bed?.sides?.height
            const sides = { ...(v !== 'plain' && { look: v as 'channels' | 'squares' }), ...(height && { height }) }
            b.bed = { ...b.bed, sides }
            if (!Object.keys(sides).length) delete b.bed.sides
            if (!Object.keys(b.bed).length) delete b.bed
          })
        }
        options={[{ value: 'none', label: t('None') }, ...SIDES.map((k) => ({ value: k as string, label: t(HEADS[k].name) }))]}
      >
        <p className="text-xs text-muted-foreground">
          {s
            ? t('Upholstered all round, with a {w} × {d} mattress down between them.', { w: formatLength(s.mattress.width, units), d: formatLength(s.mattress.depth, units) })
            : t('Upholstered rails beside the mattress. The bed gets as much bigger as they’re thick; the mattress stays the same.')}
        </p>
      </Choice>
      {s && (
        <Row label={t('Its top at')}>
          {(id) => <LengthInput id={id} value={s.y1} units={units} min={low} onChange={(v) => changeItem(sym.id, (b) => void (b.bed = { ...b.bed, sides: { ...b.bed?.sides, height: Math.min(high, Math.max(low, v)) } }))} />}
        </Row>
      )}
    </Panel>
  )
}

/** What a bed's frame is made of. */
export function BedFrame({ sym }: { sym: PlanSymbol }) {
  const style = styleOf(sym)
  const usual = frameKinds(style).includes('fabric') ? TAUPE : style === 'platform' ? 'wood:#b08a5c' : 'wood:#6b4f3a'
  const value = sym.bed?.frame ?? usual
  return <StuffPicker id={sym.id} label={style === PADDED ? t('Fabric') : t('Frame')} value={value} kinds={frameKinds(style)} set={(s, frame) => void (s.bed = { ...s.bed, frame })} />
}

export const bedLookSummary = (sym: PlanSymbol) => (sym.bed?.frame ? t(stuffOf(sym.bed.frame).name) : undefined)
export const nightLookSummary = (sym: PlanSymbol) => {
  const l = NIGHT_LOOKS.find((x) => x.id === nightOf(sym))
  return [l && styleOf(sym) !== 'legs' ? t(l.name) : undefined, hasLamp(sym) ? t('Table lamp') : undefined].filter(Boolean).join(' · ')
}
