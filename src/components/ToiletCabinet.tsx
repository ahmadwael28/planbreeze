import { t } from '@/i18n'
import { useId } from 'react'
import type { ReactNode } from 'react'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { ceilingHeightAt } from '@/model/lighting'
import { VANITY_FINISHES } from '@/model/symbols'
import { TOILET_CABINET, toiletCabinet, toiletCabinetBottom, toiletCabinetWidth } from '@/model/toilet'
import type { Floor, PlanSymbol, Units } from '@/model/types'
import { formatLength } from '@/model/units'
import { draftFloor, useEditor } from '@/store/editor'
import { Choice } from './Choice'
import { KeptColors } from './KeptColors'
import { LengthInput } from './LengthInput'

type Cabinet = NonNullable<PlanSymbol['toiletCabinet']>

/** Change a toilet (its cabinet, and the light in it), as one undo step. */
function change(id: string, recipe: (s: PlanSymbol) => void) {
  useEditor.getState().commit((d) => {
    const s = draftFloor(d).symbols.find((x) => x.id === id)
    if (s) recipe(s)
  })
}

/** Change a toilet's cabinet, if it has one. */
const setCabinet = (id: string, recipe: (c: Cabinet) => void) => change(id, (s) => void (s.toiletCabinet && recipe(s.toiletCabinet)))

/** A labelled setting, as the panel's others are. */
function Row({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId()
  return (
    <div data-field className="grid grid-cols-[104px_1fr] items-center gap-2">
      <Label htmlFor={id} className="font-normal text-muted-foreground">
        {label}
      </Label>
      <div className="min-w-0">{children(id)}</div>
    </div>
  )
}

/**
 * A cabinet on the wall over a wall-hung toilet: none, a cabinet, or one with an open shelf in its bottom, lit from above
 * (its light in the Light panel); how high it hangs, how tall it is (or up to the ceiling), how wide and deep, its finish.
 */
export function ToiletCabinet({ sym, floor, units }: { sym: PlanSymbol; floor: Floor; units: Units }) {
  const c = sym.toiletCabinet
  const ceilingH = ceilingHeightAt(floor, sym)
  const built = toiletCabinet(sym, ceilingH)
  const color = c?.color ?? VANITY_FINISHES[0].hex
  const ring = 'ring-2 ring-primary ring-offset-2 ring-offset-background'
  return (
    <>
      <Choice
        label={t('Cabinet')}
        value={!c ? 'none' : c.shelf ? 'shelf' : 'plain'}
        onChange={(v) =>
          change(sym.id, (s) => {
            if (v === 'none') {
              delete s.toiletCabinet
              delete s.led
              return
            }
            s.toiletCabinet ??= { bottom: toiletCabinetBottom(s), height: TOILET_CABINET.height }
            // An open shelf comes lit; a plain cabinet, not.
            if (v === 'shelf') {
              s.toiletCabinet.shelf = true
              s.led = true
            } else {
              delete s.toiletCabinet.shelf
              delete s.led
            }
          })
        }
        options={[
          { value: 'none', label: t('None') },
          { value: 'plain', label: t('Cabinet') },
          { value: 'shelf', label: t('With a shelf'), title: t('An open shelf in its bottom, lit from above') },
        ]}
      >
        <p className="text-xs text-muted-foreground">
          {!c
            ? t('A cabinet hung on the wall over the toilet.')
            : c.shelf
              ? t('Hung on the wall over the toilet, its doors over an open shelf lit by an LED strip under them.')
              : t('Hung on the wall over the toilet, its doors with no handles: they open with a push.')}
          {c && !built && ' ' + t('There’s no room for it under the ceiling there.')}
        </p>
      </Choice>
      {c && (
        <>
          <Choice
            label={t('Doors')}
            value={c.mirror ? 'mirror' : 'plain'}
            onChange={(v) => setCabinet(sym.id, (x) => void (v === 'mirror' ? (x.mirror = true) : delete x.mirror))}
            options={[
              { value: 'plain', label: t('Plain') },
              { value: 'mirror', label: t('Mirror'), title: t('A mirror cabinet: mirrors on its doors') },
            ]}
          />
          <Row label={t('Height from floor')}>
            {(id) => <LengthInput id={id} value={built?.y0 ?? c.bottom} units={units} min={0} onChange={(v) => setCabinet(sym.id, (x) => void (x.bottom = Math.max(0, v)))} />}
          </Row>
          {built && built.y0 > c.bottom + 0.5 && <p className="-mt-2 text-xs text-muted-foreground">{t('Clear of the shelf on its box.')}</p>}
          <label className="flex items-center justify-between gap-2 text-sm">
            <span>{t('Up to the ceiling')}</span>
            <Switch size="sm" checked={!!c.toCeiling} onCheckedChange={(on) => setCabinet(sym.id, (x) => void (on ? (x.toCeiling = true) : delete x.toCeiling))} />
          </label>
          {!c.toCeiling && (
            <Row label={t('Height')}>
              {(id) => <LengthInput id={id} value={c.height} units={units} min={20} onChange={(v) => setCabinet(sym.id, (x) => void (x.height = Math.min(250, Math.max(20, v))))} />}
            </Row>
          )}
          <Row label={t('Width')}>
            {(id) => (
              <LengthInput id={id} value={toiletCabinetWidth(sym)} units={units} min={30} onChange={(v) => setCabinet(sym.id, (x) => void (x.width = Math.min(300, Math.max(30, v))))} />
            )}
          </Row>
          <Row label={t('Depth')}>
            {(id) => (
              <LengthInput
                id={id}
                value={built?.d ?? c.depth ?? TOILET_CABINET.depth}
                units={units}
                min={10}
                onChange={(v) => setCabinet(sym.id, (x) => void (x.depth = Math.min(60, Math.max(10, v))))}
              />
            )}
          </Row>
          <div data-field className="grid grid-cols-[104px_1fr] items-start gap-2">
            <Label className="pt-1.5 font-normal text-muted-foreground">{t('Finish')}</Label>
            <div className="space-y-1.5 py-1">
              <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label={t('Finish')}>
                {VANITY_FINISHES.map((f) => {
                  const on = f.hex.toLowerCase() === color.toLowerCase()
                  return (
                    <button
                      key={f.hex}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      title={t(f.name)}
                      aria-label={t(f.name)}
                      onClick={() => setCabinet(sym.id, (x) => void (f.hex === VANITY_FINISHES[0].hex ? delete x.color : (x.color = f.hex)))}
                      className={cn('size-6 shrink-0 rounded-full border shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-ring', on && ring)}
                      style={{ background: f.hex }}
                    />
                  )
                })}
              </div>
              <KeptColors current={color} keep={color} onPick={(hex) => setCabinet(sym.id, (x) => void (x.color = hex))} />
            </div>
          </div>
          {built && (
            <p className="text-xs text-muted-foreground">
              {t('From {from} to {to} off the floor.', { from: formatLength(built.y0, units), to: formatLength(built.y1, units) })}
            </p>
          )}
        </>
      )}
    </>
  )
}
