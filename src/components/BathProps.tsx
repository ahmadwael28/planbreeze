import { t, tc } from '@/i18n'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { chooseStyle, shapeMirror } from '@/model/choices'
import { FAN_KINDS, fanBuilt, fanChanged, fanKind, fanSize, fanSizes, fanTooBig } from '@/model/fans'
import type { FanKind, FanSize } from '@/model/fans'
import { FITTINGS, fittingOf, HAS_FITTINGS, otherFittings, setFittings } from '@/model/fittings'
import { FLUE_REACH, flueOf, heaterSize, heaterSizes, isGas } from '@/model/heater'
import { sideGaps } from '@/model/magnet'
import { MIRROR_FRAMES, MIRROR_WIDTH, mirrorPlace, moveMirror, wallMirrorLight, widenMirror } from '@/model/mirrors'
import { keepBack } from '@/model/project'
import { cutDoor, cutLine, cutOf } from '@/model/shower'
import { sizeRule } from '@/model/sizes'
import { flueRun, heaterHung } from '@/model/stacking'
import { HEATER_KINDS, styleOf, vanityRail, windowOpens, windowSashes } from '@/model/symbols'
import type { Floor, PlanSymbol, Units } from '@/model/types'
import { formatLength, formatSmall } from '@/model/units'
import { canDivide, dividedPanes, hasPair, railRange, sashesIn, sideHung, windowPanes, windowRail } from '@/model/windows'
import { draftFloor, useEditor } from '@/store/editor'
import { Choice } from './Choice'
import { FanPicture } from './FanPicture'
import { Field } from './FinishProps'
import { LengthInput } from './LengthInput'
import { LightSection, updateSymbol } from './LightingProps'
import { MirrorShapes } from './MirrorShapes'
import { metalSwatch } from './swatches'
import { Everywhere, Swatches } from './TrimProps'
import { WindowPicture } from './WindowPicture'

/** A switch with its name. */
function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="flex items-center justify-between gap-2 text-sm">
      <span>{label}</span>
      <Switch size="sm" checked={on} onCheckedChange={onChange} />
    </label>
  )
}

/** A size in a sentence: it reads left to right in Arabic too (kept apart by the marks round it). */
export const inText = (size: string) => `\u2066${size}\u2069`

const Hint = ({ children }: { children: string }) => <p className="text-xs text-muted-foreground">{children}</p>

// ---------------------------------------------------------------------------
// Mirrors

const FRAMES = [
  { id: 'none', name: 'Frameless', background: 'linear-gradient(135deg, #e9eef3, #b9c4cf)' },
  ...Object.entries(MIRROR_FRAMES).map(([id, f]) => ({ id, name: f.name, background: id === 'brass' ? metalSwatch(f.hex) : f.hex })),
] as const

export const mirrorFrameName = (sym: PlanSymbol) => t(sym.mirrorFrame ? MIRROR_FRAMES[sym.mirrorFrame].name : 'Frameless')

/** A mirror's shape and its frame: a vanity's, or one hung by itself. */
export function MirrorLook({ sym }: { sym: PlanSymbol }) {
  return (
    <>
      <Field label={t('Shape')}>
        {(id) => (
          <MirrorShapes
            id={id}
            value={sym.mirrorShape ?? 'rect'}
            onChange={(shape) => updateSymbol(sym.id, (s) => shapeMirror(s, shape))}
          />
        )}
      </Field>
      <Field label={t('Frame')}>
        {(id) => (
          <div id={id} role="radiogroup" className="flex flex-wrap items-center gap-1.5 py-1">
            {FRAMES.map((f) => {
              const on = (sym.mirrorFrame ?? 'none') === f.id
              return (
                <button
                  key={f.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  title={t(f.name)}
                  aria-label={t(f.name)}
                  onClick={() => updateSymbol(sym.id, (s) => void (f.id === 'none' ? delete s.mirrorFrame : (s.mirrorFrame = f.id as PlanSymbol['mirrorFrame'])))}
                  className={cn('size-6 rounded-full border shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-ring', on && 'ring-2 ring-primary ring-offset-2 ring-offset-background')}
                  style={{ background: f.background }}
                />
              )
            })}
          </div>
        )}
      </Field>
    </>
  )
}

/** How wide the mirror (or the mirror cabinet) over a vanity is, and where along it: over its sink, at either end, or as far from one as it's put. */
export function MirrorPlace({ sym, units }: { sym: PlanSymbol; units: Units }) {
  const at = mirrorPlace(sym)
  if (!at) return null
  const fits = at.left >= -0.05 && at.right >= -0.05 && at.left + at.right > 0.1
  const where = sym.mirrorShift === undefined ? 'sink' : at.left < 0.1 ? 'left' : at.right < 0.1 ? 'right' : 'own'
  return (
    <>
      <Field label={t('Mirror width')}>
        {(id) => <LengthInput id={id} value={at.width} units={units} min={MIRROR_WIDTH[0]} onChange={(v) => updateSymbol(sym.id, (s) => widenMirror(s, v))} />}
      </Field>
      {sym.mirrorWidth !== undefined && (
        <button className="-mt-1 block text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground" onClick={() => updateSymbol(sym.id, (s) => widenMirror(s))}>
          {t('As wide as it usually is')}
        </button>
      )}
      {fits ? (
        <>
          <Choice
            physical
            label={t('Mirror at')}
            value={where}
            onChange={(v) => updateSymbol(sym.id, (s) => (v === 'left' || v === 'right' ? moveMirror(s, v) : moveMirror(s)))}
            options={[
              { value: 'left', label: t('Left end') },
              { value: 'sink', label: t('The sink') },
              { value: 'right', label: t('Right end') },
            ]}
          />
          <Field label={t('From left end')}>
            {(id) => <LengthInput id={id} value={Math.max(0, at.left)} units={units} min={0} onChange={(v) => updateSymbol(sym.id, (s) => moveMirror(s, 'left', v))} />}
          </Field>
          <Field label={t('From right end')}>
            {(id) => <LengthInput id={id} value={Math.max(0, at.right)} units={units} min={0} onChange={(v) => updateSymbol(sym.id, (s) => moveMirror(s, 'right', v))} />}
          </Field>
        </>
      ) : (
        at.left + at.right < -0.1 && <Hint>{t('Wider than the vanity, it’s over its middle.')}</Hint>
      )}
    </>
  )
}

/** Where a mirror hung by itself is lit, in a few words. */
export const wallMirrorLit = (sym: PlanSymbol) => ({ none: t('Off'), back: t('Behind it'), front: t('In its edge') })[wallMirrorLight(sym)]

/** The light of a mirror hung by itself: none, behind it onto the wall round it, or in its edge. */
export function WallMirrorLight({ sym, units }: { sym: PlanSymbol; units: Units }) {
  return (
    <>
      <Choice
        label={t('Mirror light')}
        value={wallMirrorLight(sym)}
        onChange={(v) =>
          updateSymbol(sym.id, (s) => {
            if (v === 'none') delete s.led
            else s.led = true
            if (v === 'front') s.mirrorLight = 'front'
            else delete s.mirrorLight
          })
        }
        options={[
          { value: 'none', label: t('Off') },
          { value: 'back', label: t('Behind it') },
          { value: 'front', label: t('In its edge') },
        ]}
      />
      {sym.led && <LightSection sym={sym} units={units} />}
    </>
  )
}

// ---------------------------------------------------------------------------
// Fittings

const METAL_ITEMS = FITTINGS.map((m) => ({ id: m.id, name: m.name, background: metalSwatch(m.hex) }))

/** An item's fittings' metal, in a word, where it has any. */
export const fittingsSaid = (sym: PlanSymbol) => (HAS_FITTINGS.has(sym.type) ? t(fittingOf(sym).name) : undefined)

/** What an item's faucets, shower heads, handles and rails are made of; and the same for all the others on its floor. */
export function Fittings({ sym, floor }: { sym: PlanSymbol; floor: Floor }) {
  const others = otherFittings(sym, floor)
  return (
    <>
      <Swatches label={t('Fittings')} items={METAL_ITEMS} value={fittingOf(sym).id} onChange={(metal) => updateSymbol(sym.id, (s) => setFittings(s, metal))} />
      {others.length > 0 && (
        <Everywhere
          onClick={() =>
            useEditor.getState().commit((d) => {
              const ids = new Set(others.map((s) => s.id))
              for (const s of draftFloor(d).symbols) if (ids.has(s.id)) setFittings(s, fittingOf(sym).id)
            })
          }
        >
          {t('The same on all this floor’s fittings')}
        </Everywhere>
      )}
    </>
  )
}

// ---------------------------------------------------------------------------
// A vanity's towel rail

const RAILS = { none: 'None', left: 'Left side', right: 'Right side', front: 'Along its front' } as const

export const vanityRailSummary = (sym: PlanSymbol) =>
  [t(RAILS[sym.towelRail?.on ?? 'none']), sym.towelRail && sym.towelRail.towel !== false ? t('Towel on it') : undefined].filter(Boolean).join(' · ')

/** A towel rail fixed to a vanity: on one of its sides or along its front, with a towel or without. */
export function VanityRail({ sym, floor, units }: { sym: PlanSymbol; floor: Floor; units: Units }) {
  const rail = vanityRail(sym)
  // Its bar, and the towel on it, out from that side of it; is there a wall in the way? (A mirrored one's left is on its right.)
  const needs = rail ? rail.out + 3 : 0
  const side = rail && rail.on !== 'front' ? (sym.flipX ? ({ left: 'right', right: 'left' } as const)[rail.on] : rail.on) : null
  const gap = side ? sideGaps(sym, floor)[side] : undefined
  return (
    <>
      <Choice
        physical
        label={t('Towel rail')}
        value={sym.towelRail?.on ?? 'none'}
        onChange={(v) => updateSymbol(sym.id, (s) => void (v === 'none' ? delete s.towelRail : (s.towelRail = { ...s.towelRail, on: v as 'left' | 'right' | 'front' })))}
        options={(['none', 'left', 'right', 'front'] as const).map((value) => ({ value, label: t(RAILS[value]) }))}
      >
        {gap !== undefined && gap < needs && <Hint>{t('There’s a wall {gap} from that side of it: the rail needs about {needs}.', { gap: formatLength(Math.max(0, gap), units), needs: formatLength(needs, units) })}</Hint>}
      </Choice>
      {sym.towelRail && (
        <Toggle label={t('Towel on it')} on={sym.towelRail.towel !== false} onChange={(on) => updateSymbol(sym.id, (s) => void (s.towelRail && (on ? delete s.towelRail.towel : (s.towelRail.towel = false))))} />
      )}
    </>
  )
}

// ---------------------------------------------------------------------------
// A water heater

/** What an electric heater holds, or a gas one heats a minute. */
const litresSaid = (sym: PlanSymbol, n: number) => (isGas(sym) ? t('{n} litres a minute', { n }) : t('{n} litres', { n }))

/** A heater's kind, and its litres if it's one of the usual sizes. */
export const heaterSaid = (sym: PlanSymbol) => {
  const size = heaterSize(sym)
  return [t(HEATER_KINDS.find((x) => x.id === styleOf(sym))!.name), size && litresSaid(sym, size.litres)].filter(Boolean).join(' · ')
}

/** A water heater's kind, electric or gas, and its size: by how much it holds, or heats a minute. */
export function HeaterKind({ sym }: { sym: PlanSymbol }) {
  const gas = isGas(sym)
  const sizes = heaterSizes(sym)
  return (
    <>
      <Choice label={t('Kind')} value={styleOf(sym) as string} onChange={(v) => updateSymbol(sym.id, (s) => chooseStyle(s, v))} options={HEATER_KINDS.map((x) => ({ value: x.id, label: t(x.name) }))} />
      <Choice
        label={gas ? t('Litres a minute') : t('Litres')}
        value={String(heaterSize(sym)?.litres ?? '')}
        onChange={(v) =>
          updateSymbol(sym.id, (s) => {
            const { width, depth, height } = sizes.find((x) => String(x.litres) === v)!
            keepBack(s, depth)
            Object.assign(s, { width, depth, height })
          })
        }
        options={sizes.map((x) => ({ value: String(x.litres), label: String(x.litres), text: litresSaid(sym, x.litres), title: litresSaid(sym, x.litres) }))}
      >
        {heaterSize(sym) ? null : <Hint>{gas ? t('A size of its own. Pick how much it heats a minute for a usual one.') : t('A size of its own. Pick how much it holds for a usual one.')}</Hint>}
      </Choice>
    </>
  )
}

/** Left or right as it's seen, for one that's mirrored; or what it was. */
const seenSide = <T extends string>(sym: PlanSymbol, side: T) => (!sym.flipX ? side : side === 'left' ? 'right' : side === 'right' ? 'left' : side) as T

export const flueSaid = (sym: PlanSymbol) => {
  const to = seenSide(sym, sym.flue ?? 'wall')
  return to === 'ceiling' ? t('Flue to the ceiling') : to === 'left' ? t('Flue to the wall on its left') : to === 'right' ? t('Flue to the wall on its right') : t('Flue to the wall')
}

/** Where a gas heater's flue goes out. */
export function HeaterFlue({ sym, floor, units }: { sym: PlanSymbol; floor: Floor; units: Units }) {
  const { bottom, ceiling } = heaterHung(sym, floor)
  const run = flueRun(sym, floor.rooms)
  const flue = flueOf(sym, bottom, ceiling, run)!
  const said = { d: formatLength(flue.d, units), up: formatLength(flue.up, units), run: formatLength(run ?? 0, units) }
  const to = seenSide(sym, sym.flue ?? 'wall')
  const beside = to === 'left' || to === 'right'
  const set = (v: string) =>
    updateSymbol(sym.id, (s) => {
      if (v === 'wall') delete s.flue
      else s.flue = seenSide(s, v as 'left' | 'right' | 'ceiling')
    })
  return (
    <>
      <Choice
        label={t('Flue')}
        value={to === 'ceiling' ? 'ceiling' : 'wall'}
        onChange={set}
        options={[
          { value: 'wall', label: t('To the wall') },
          { value: 'ceiling', label: t('To the ceiling') },
        ]}
      >
        {to === 'ceiling' && <Hint>{t('A {d} pipe, {up} straight up from its top to the ceiling.', said)}</Hint>}
      </Choice>
      {to !== 'ceiling' && (
        <Choice
          physical
          label={t('Which wall')}
          value={to}
          onChange={set}
          options={[
            { value: 'left', label: t('Left'), title: t('On its left') },
            { value: 'wall', label: t('Behind'), title: t('Behind the heater') },
            { value: 'right', label: t('Right'), title: t('On its right') },
          ]}
        >
          <Hint>
            {!beside
              ? t('A {d} pipe: {up} up from its top, then out through the wall behind it.', said)
              : run === undefined
                ? t('There’s no wall on that side of it, so it goes out through the one behind it.')
                : t('A {d} pipe: {up} up from its top, then {run} along to the wall beside it and out.', said)}
          </Hint>
          {run !== undefined && run > FLUE_REACH && <Hint>{t('That’s a long way: makers allow {max} along at most. Hang it nearer to that wall.', { max: formatLength(FLUE_REACH, units) })}</Hint>}
        </Choice>
      )}
    </>
  )
}

/** Said where a heater's hung lower than it's been put, to fit under the ceiling (its flue too). */
export function HeaterUnderCeiling({ sym, floor, units }: { sym: PlanSymbol; floor: Floor; units: Units }) {
  const { bottom } = heaterHung(sym, floor)
  if (bottom >= (sym.elevation ?? 0) - 0.5) return null
  const height = formatLength(bottom, units)
  return <Hint>{isGas(sym) ? t('It’s hung {height} off the floor, to leave room for its flue under the ceiling.', { height }) : t('It’s hung {height} off the floor, to fit under the ceiling.', { height })}</Hint>
}

// ---------------------------------------------------------------------------
// A window divided in height, its glass, and a fan in it

/** Where a window's divided, and what of it doesn't open. */
export function dividedSaid(sym: PlanSymbol, units: Units) {
  const { divided } = sym
  if (!divided) return undefined
  const [low, over] = [divided.lower === 'fixed', divided.upper === 'fixed']
  return [t('Divided at {height}', { height: formatLength(windowRail(sym), units) }), !windowOpens(sym) ? t('Doesn’t open') : over ? t('Fixed over the rail') : low ? t('Fixed under the rail') : undefined].filter(Boolean).join(' · ')
}

/** Whether a window's one row of panes, or divided by a rail: how high that is, and how the sash under it and what's over it open. */
export function WindowDivided({ sym, units }: { sym: PlanSymbol; units: Units }) {
  const divided = sym.divided
  if (!divided && !canDivide(sym)) {
    const [w, h] = [sizeRule('window-divided', 'width')!, sizeRule('window-divided', 'height')!]
    const range = (r: { min: number; max: number }) => ({ min: formatLength(r.min, units), max: formatLength(r.max, units) })
    return <Hint>{t('It can be divided in height from {w0} to {w1} wide and {h0} to {h1} high.', { w0: range(w).min, w1: range(w).max, h0: range(h).min, h1: range(h).max })}</Hint>
  }
  const change = (to: (d: NonNullable<PlanSymbol['divided']>) => void) => updateSymbol(sym.id, (s) => void (s.divided && to(s.divided)))
  const [low, over] = divided ? dividedPanes(sym) : []
  // (A fan can have all of what's over the rail: then nothing there would open.)
  const couldOpen = !!divided && dividedPanes({ ...sym, divided: { ...divided, upper: undefined } }).some(sideHung)
  const high = (p: { y0: number; y1: number }) => inText(formatLength(p.y1 - p.y0, units))
  return (
    <>
      <Choice
        label={t('Panes')}
        value={divided ? 'divided' : 'full'}
        onChange={(v) => updateSymbol(sym.id, (s) => void (v === 'divided' ? (s.divided = {}) : delete s.divided))}
        options={[
          { value: 'full', label: t('Full height') },
          { value: 'divided', label: t('Divided in height') },
        ]}
      />
      {divided && low && over && (
        <>
          <WindowPicture sym={sym} />
          <Field label={t('Rail above its bottom')}>
            {(id) => (
              <LengthInput
                id={id}
                value={Math.round(windowRail(sym) * 10) / 10}
                units={units}
                onChange={(v) =>
                  change((d) => {
                    const [lo, hi] = railRange(sym.height)
                    const to = Math.round(Math.min(hi, Math.max(lo, v)) * 10) / 10
                    if (Math.abs(to - sym.height / 2) < 0.05) delete d.rail
                    else d.rail = to
                  })
                }
              />
            )}
          </Field>
          <Hint>{t('Under it there’s {low} of height, over it {over}.', { low: high(low), over: high(over) })}</Hint>
          <Choice
            label={t('Lower sash')}
            value={divided.lower ?? 'tilts'}
            onChange={(v) => change((d) => void (v === 'fixed' ? (d.lower = 'fixed') : delete d.lower))}
            options={[
              { value: 'tilts', label: t('Tilts in'), title: t('Hinged along its bottom, open a little at its top') },
              { value: 'fixed', label: t('Fixed') },
            ]}
          />
          {couldOpen && (
            <Choice
              label={t('Over the rail')}
              value={divided.upper ?? 'opens'}
              onChange={(v) => change((d) => void (v === 'fixed' ? (d.upper = 'fixed') : delete d.upper))}
              options={[
                { value: 'opens', label: tc('panes', 'Opens'), title: t('Panes hinged at a side') },
                { value: 'fixed', label: tc('panes', 'Fixed'), title: sym.fan ? t('Glass that doesn’t open, beside the fan') : t('One pane of glass, the full width') },
              ]}
            />
          )}
          <WindowSashes sym={sym} />
          <Hint>{windowOpens(sym) ? t('In 3D, click it once it’s selected to open it or shut it.') : t('Both parts are fixed, so it doesn’t open.')}</Hint>
        </>
      )}
    </>
  )
}

const isWindow = (sym: PlanSymbol) => sym.type === 'window' || sym.type === 'window-wide'

/** How a hinged window's sashes open, where that's not as usual. */
export const sashesSaid = (sym: PlanSymbol) => (isWindow(sym) && sashesIn(sym).length ? t('Opens inwards') : undefined)

/** Which way a window's sashes hinged at a side open, and whether two of them have a post between; and the same for its floor's other hinged windows. */
export function WindowSashes({ sym }: { sym: PlanSymbol }) {
  const floor = useEditor((s) => s.project.floors.find((f) => f.id === s.floorId))
  if (!windowPanes(sym).some(sideHung)) return null
  const pair = hasPair(sym)
  /** Whether another window opens in another way, in what it has a choice of. */
  const differs = (o: PlanSymbol) => o.id !== sym.id && isWindow(o) && windowPanes(o).some(sideHung) && (!!o.swingIn !== !!sym.swingIn || (pair && hasPair(o) && !!o.meet !== !!sym.meet))
  return (
    <>
      <Choice
        label={t('Opens')}
        value={sym.swingIn ? 'in' : 'out'}
        onChange={(v) => updateSymbol(sym.id, (s) => void (v === 'in' ? (s.swingIn = true) : delete s.swingIn))}
        options={[
          { value: 'out', label: t('Outwards') },
          { value: 'in', label: t('Inwards') },
        ]}
      />
      {pair && (
        <Choice
          label={t('Between two sashes')}
          value={sym.meet ? 'meet' : 'post'}
          onChange={(v) => updateSymbol(sym.id, (s) => void (v === 'meet' ? (s.meet = true) : delete s.meet))}
          options={[
            { value: 'post', label: t('A post') },
            { value: 'meet', label: t('Nothing'), title: t('They close on each other') },
          ]}
        />
      )}
      {floor?.symbols.some(differs) && (
        <Everywhere
          onClick={() =>
            useEditor.getState().commit((d) => {
              for (const s of draftFloor(d).symbols) {
                if (!differs(s)) continue
                if (sym.swingIn) s.swingIn = true
                else delete s.swingIn
                if (!pair || !hasPair(s)) continue
                if (sym.meet) s.meet = true
                else delete s.meet
              }
            })
          }
        >
          {t('All hinged windows on this floor open like this')}
        </Everywhere>
      )}
    </>
  )
}

/** A window's glass, and which fan is in it. */
export function windowGlassSaid(sym: PlanSymbol, units: Units) {
  const size = inText(formatSmall(fanSize(sym), units))
  return [sym.frosted ? t('Frosted glass') : undefined, sym.fan ? (fanKind(sym) === 'square' ? t('Square fan, {size}', { size }) : t('Round fan, {size}', { size })) : undefined].filter(Boolean).join(' · ') || undefined
}

/** Which fan a window has: its kind, and its size, of those that fit its pane (and what a bigger one would need). */
function WindowFan({ sym, units }: { sym: PlanSymbol; units: Units }) {
  const fan = fanBuilt(sym)
  if (!fan) return null
  const change = (to: { kind?: FanKind; size?: FanSize }) =>
    updateSymbol(sym.id, (s) => {
      const fanOf = fanChanged(s, to)
      if (fanOf) s.fanOf = fanOf
      else delete s.fanOf
    })
  const sizes = fanSizes(sym)
  const tooBig = fanTooBig(sym)
  const [across, through, size] = [fan.across / fan.scale, fan.through / fan.scale, fan.size].map((v) => inText(formatSmall(v, units)))
  return (
    <>
      <div className="space-y-1.5">
        <p className="text-sm text-muted-foreground">{t('Kind')}</p>
        <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label={t('Kind')}>
          {FAN_KINDS.map((k) => (
            <button
              key={k.id}
              type="button"
              role="radio"
              aria-checked={k.id === fan.kind}
              title={t(k.hint)}
              onClick={() => k.id !== fan.kind && change({ kind: k.id })}
              className={cn(
                'flex min-w-0 flex-col gap-1 rounded-lg border p-1 text-center text-xs outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring',
                k.id === fan.kind && 'border-primary ring-1 ring-primary',
              )}
            >
              <FanPicture kind={k.id} />
              <span className="pb-0.5 leading-tight">{t(k.name)}</span>
            </button>
          ))}
        </div>
      </div>
      {sizes.length > 0 && (
        <Choice
          label={t('Size')}
          value={`${fan.size}`}
          onChange={(v) => change({ size: Number(v) as FanSize })}
          options={FAN_KINDS.find((k) => k.id === fan.kind)!.sizes.map(({ size: s }) => ({ value: `${s}`, label: <bdi>{formatSmall(s, units)}</bdi>, text: formatSmall(s, units), disabled: !sizes.includes(s) }))}
        >
          {tooBig && (
            <Hint>
              {t('A {size} one needs a pane at least {need} each way. This one is {wide} wide and {high} high.', {
                size: inText(formatSmall(tooBig.size, units)),
                need: inText(formatSmall(tooBig.need, units)),
                wide: inText(formatSmall(tooBig.wide, units)),
                high: inText(formatSmall(tooBig.high, units)),
              })}
            </Hint>
          )}
        </Choice>
      )}
      <Hint>
        {!sizes.length
          ? t('Its pane is too small for one: even a {size} fan is {across} across. It’s drawn smaller, to fit.', { size, across })
          : fan.kind === 'round'
            ? t('Its ring is {across} across, over a {through} hole in the glass.', { across, through })
            : t('Its face is {across} each way, and its body goes through an opening of {through}.', { across, through })}
      </Hint>
    </>
  )
}

export function WindowGlass({ sym, units }: { sym: PlanSymbol; units: Units }) {
  // (As seen from inside: the other way round on one that's been flipped.)
  const other = (side: 'left' | 'right') => (sym.flipX ? (side === 'left' ? 'right' : 'left') : side)
  return (
    <>
      <Toggle label={t('Frosted glass')} on={!!sym.frosted} onChange={(on) => updateSymbol(sym.id, (s) => void (on ? (s.frosted = true) : delete s.frosted))} />
      <Choice
        physical
        label={t('Extractor fan')}
        value={sym.fan ? other(sym.fan) : 'none'}
        onChange={(v) =>
          updateSymbol(sym.id, (s) => {
            if (v !== 'none') s.fan = other(v as 'left' | 'right')
            else {
              delete s.fan
              delete s.fanOf
            }
          })
        }
        options={[
          { value: 'none', label: t('None') },
          { value: 'left', label: t('Left pane') },
          { value: 'right', label: t('Right pane') },
        ]}
      >
        {sym.fan && (
          <Hint>
            {sym.divided
              ? windowSashes(sym).n > 1
                ? sym.divided.upper === 'fixed'
                  ? t('It’s in the upper part, which doesn’t open.')
                  : t('It’s in the upper part. Its pane stays shut; the one beside it opens.')
                : t('It takes all of the upper part, which stays shut: it’s too narrow for a pane beside it.')
              : windowOpens(sym)
                ? t('The pane with the fan stays shut; the rest opens.')
                : t('It’s too narrow for a pane beside the fan, so it doesn’t open.')}
          </Hint>
        )}
      </Choice>
      {sym.fan && <WindowFan sym={sym} units={units} />}
    </>
  )
}

// ---------------------------------------------------------------------------
// A shower with its corner cut off

export function cutSaid(sym: PlanSymbol, units: Units) {
  const cut = cutOf(sym)
  return [t('{across} × {along} cut off', { across: formatLength(cut.width, units), along: formatLength(cut.depth, units) }), sym.doors === 'sliding' ? t('Sliding door') : t('Hinged door')].join(' · ')
}

/** How much of the corner's cut off along each side, and the door across it. */
export function CutCorner({ sym, units }: { sym: PlanSymbol; units: Units }) {
  const cut = cutOf(sym)
  const doors = sym.doors ?? 'hinged'
  // The front's end of the cut is on the left from outside, unless it's mirrored.
  const mirrored = !!sym.flipX !== !!sym.flipY
  const { len } = cutLine(sym)
  const side = (dim: 'width' | 'depth', label: string) => (
    <Field label={label}>
      {(id) => <LengthInput id={id} value={Math.round(cut[dim] * 10) / 10} units={units} onChange={(v) => updateSymbol(sym.id, (s) => void (s.cut = { ...s.cut, [dim]: Math.round(cutOf({ ...s, cut: { ...s.cut, [dim]: v } })[dim] * 10) / 10 }))} />}
    </Field>
  )
  return (
    <>
      {side('width', t('Cut off its width'))}
      {side('depth', t('Cut off its depth'))}
      <p className="text-xs text-muted-foreground">
        {t('That leaves {front} of glass along the front and {side} along the side, with a door {door} wide across the corner.', { front: formatLength(cut.front, units), side: formatLength(cut.side, units), door: formatLength(cut.door, units) })}{' '}
        {sym.cut && (
          <button type="button" className="underline underline-offset-2 hover:text-foreground" onClick={() => updateSymbol(sym.id, (s) => void delete s.cut)}>
            {t('As usual')}
          </button>
        )}
      </p>
      <Choice
        label={t('Door')}
        value={doors}
        onChange={(v) => updateSymbol(sym.id, (s) => void (v === 'hinged' ? delete s.doors : (s.doors = v)))}
        options={[
          { value: 'hinged', label: t('Hinged') },
          { value: 'sliding', label: t('Sliding') },
        ]}
      >
        {doors === 'sliding' && <Hint>{t('It slides over fixed glass beside it, and leaves {length} to get in.', { length: formatLength(cutDoor(len, doors).wayIn, units) })}</Hint>}
      </Choice>
      {doors === 'hinged' && (
        <Choice
          physical
          label={t('Hinges')}
          value={!sym.hingeFar !== mirrored ? 'left' : 'right'}
          onChange={(v) => updateSymbol(sym.id, (s) => void ((v === 'left') === mirrored ? (s.hingeFar = true) : delete s.hingeFar))}
          options={[
            { value: 'left', label: tc('side', 'Left') },
            { value: 'right', label: tc('side', 'Right') },
          ]}
        >
          <Hint>{t('As seen from outside the shower, facing the way in.')}</Hint>
        </Choice>
      )}
    </>
  )
}
