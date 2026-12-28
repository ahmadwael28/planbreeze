import { t } from '@/i18n'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { FITTINGS, fittingOf, HAS_FITTINGS, otherFittings, setFittings } from '@/model/fittings'
import { heaterBottom, HEATERS, heaterSize } from '@/model/heater'
import { ceilingHeightAt } from '@/model/lighting'
import { sideGaps } from '@/model/magnet'
import { MIRROR_FRAMES, MIRROR_WIDTH, mirrorPlace, moveMirror, wallMirrorLight, widenMirror } from '@/model/mirrors'
import { keepBack } from '@/model/project'
import { resized } from '@/model/sizes'
import { vanityRail, windowOpens } from '@/model/symbols'
import type { Floor, PlanSymbol, Units } from '@/model/types'
import { formatLength } from '@/model/units'
import { draftFloor, useEditor } from '@/store/editor'
import { Choice } from './Choice'
import { Field } from './FinishProps'
import { LengthInput } from './LengthInput'
import { LightSection, updateSymbol } from './LightingProps'
import { MirrorShapes } from './MirrorShapes'
import { metalSwatch } from './swatches'
import { Everywhere, Swatches } from './TrimProps'

/** A switch with its name. */
function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="flex items-center justify-between gap-2 text-sm">
      <span>{label}</span>
      <Switch size="sm" checked={on} onCheckedChange={onChange} />
    </label>
  )
}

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
            onChange={(shape) =>
              updateSymbol(sym.id, (s) => {
                if (shape === 'rect') delete s.mirrorShape
                else s.mirrorShape = shape
                // (One by itself: a round one's as high as it's wide.)
                if (s.type === 'wall-mirror' && shape === 'round') Object.assign(s, resized(s, { width: Math.min(s.width, s.height) }))
              })
            }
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

/** How much a heater holds, if it's one of the usual sizes. */
export const heaterSaid = (sym: PlanSymbol) => {
  const size = heaterSize(sym)
  return size && t('{n} litres', { n: size.litres })
}

/** A water heater's size, by how much it holds. */
export function HeaterLitres({ sym }: { sym: PlanSymbol }) {
  return (
    <Choice
      label={t('Litres')}
      value={String(heaterSize(sym)?.litres ?? '')}
      onChange={(v) =>
        updateSymbol(sym.id, (s) => {
          const { width, depth, height } = HEATERS.find((x) => String(x.litres) === v)!
          keepBack(s, depth)
          Object.assign(s, { width, depth, height })
        })
      }
      options={HEATERS.map((x) => ({ value: String(x.litres), label: String(x.litres), text: t('{n} litres', { n: x.litres }), title: t('{n} litres', { n: x.litres }) }))}
    >
      {heaterSize(sym) ? null : <Hint>{t('A size of its own. Pick how much it holds for a usual one.')}</Hint>}
    </Choice>
  )
}

/** Said where a heater's hung lower than it's been put, to fit under the ceiling. */
export function HeaterUnderCeiling({ sym, floor, units }: { sym: PlanSymbol; floor: Floor; units: Units }) {
  const at = sym.elevation ?? 0
  const bottom = heaterBottom(at, sym.height, ceilingHeightAt(floor, sym))
  return bottom < at - 0.5 ? <Hint>{t('It’s hung {height} off the floor, to fit under the ceiling.', { height: formatLength(bottom, units) })}</Hint> : null
}

// ---------------------------------------------------------------------------
// A window's glass, and a fan in it

export const windowGlassSaid = (sym: PlanSymbol) => [sym.frosted ? t('Frosted glass') : undefined, sym.fan ? t('Extractor fan') : undefined].filter(Boolean).join(' · ') || undefined

export function WindowGlass({ sym }: { sym: PlanSymbol }) {
  return (
    <>
      <Toggle label={t('Frosted glass')} on={!!sym.frosted} onChange={(on) => updateSymbol(sym.id, (s) => void (on ? (s.frosted = true) : delete s.frosted))} />
      <Choice
        physical
        label={t('Extractor fan')}
        value={sym.fan ?? 'none'}
        onChange={(v) => updateSymbol(sym.id, (s) => void (v === 'none' ? delete s.fan : (s.fan = v as 'left' | 'right')))}
        options={[
          { value: 'none', label: t('None') },
          { value: 'left', label: t('Left pane') },
          { value: 'right', label: t('Right pane') },
        ]}
      >
        {sym.fan && <Hint>{windowOpens(sym) ? t('The pane with the fan stays shut; the rest opens.') : t('It’s too narrow for a pane beside the fan, so it doesn’t open.')}</Hint>}
      </Choice>
    </>
  )
}
