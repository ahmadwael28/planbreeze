import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { t } from '@/i18n'
import { cn } from '@/lib/utils'
import { FINISHES } from '@/model/finishes'
import { METALS, metalOf } from '@/model/metals'
import { SKIRTING_WHITE, SKIRTING_WOODS, SKIRTINGS, skirtingOf } from '@/model/skirting'
import type { SkirtingLook } from '@/model/skirting'
import { WORKTOPS } from '@/model/symbols'
import { COVERS, coverWide, hasThreshold, sameThreshold, stripOf, THRESHOLDS, thresholdMaterial, thresholdOf, thresholdStone } from '@/model/thresholds'
import type { Floor, PlanSymbol, Project, Room, Skirting, SkirtingStyle, Threshold, ThresholdKind, Units } from '@/model/types'
import { formatLength, formatSmall } from '@/model/units'
import { keepColor } from '@/store/palette'
import { draftFloor, useEditor, useFloor } from '@/store/editor'
import { Choice } from './Choice'
import { CustomColor, Field, Swatch } from './FinishProps'
import { KeptColors } from './KeptColors'
import { LengthInput } from './LengthInput'
import { metalSwatch, worktopSwatch } from './swatches'

/** Swatches to pick one of (stones, metals), with the picked one's name under them. */
export function Swatches({ label, items, value, onChange }: { label: string; items: { id: string; name: string; background: string }[]; value: string; onChange: (id: string) => void }) {
  return (
    <Field label={label}>
      {(id) => (
        <div id={id} className="space-y-1 py-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {items.map((x) => (
              <button
                key={x.id}
                type="button"
                title={t(x.name)}
                aria-label={t(x.name)}
                aria-pressed={x.id === value}
                onClick={() => onChange(x.id)}
                className={cn('size-6 rounded-md border shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-ring', x.id === value && 'ring-2 ring-primary ring-offset-2 ring-offset-background')}
                style={{ background: x.background }}
              />
            ))}
          </div>
          <div className="text-xs text-muted-foreground">{t(items.find((x) => x.id === value)?.name ?? '')}</div>
        </div>
      )}
    </Field>
  )
}

const STONES = WORKTOPS.map((w) => ({ id: w.id, name: w.name, background: worktopSwatch(w) }))
const METAL_ITEMS = METALS.map((m) => ({ id: m.id, name: m.name, background: metalSwatch(m.hex) }))

/** A choice with a name and a line saying what it is, in a list. */
function KindSelect<T extends string>({ label, value, kinds, onChange }: { label: string; value: T; kinds: Record<T, { name: string; hint: string }>; onChange: (v: T) => void }) {
  return (
    <>
      <Field label={label}>
        {(id) => (
          <Select value={value} onValueChange={(v) => onChange(v as T)}>
            <SelectTrigger id={id} size="sm" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(kinds) as T[]).map((k) => (
                <SelectItem key={k} value={k}>
                  {t(kinds[k].name)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      <p className="text-xs text-muted-foreground">{t(kinds[value].hint)}</p>
    </>
  )
}

/** Puts the same everywhere else, where there's somewhere it isn't. */
export function Everywhere({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <Button variant="outline" size="sm" className="h-auto min-h-8 w-full whitespace-normal" onClick={onClick}>
      {children}
    </Button>
  )
}

// ---------------------------------------------------------------------------
// Skirting

/** What skirting's made of, in short. */
function madeOf(look: SkirtingLook) {
  if (look.of === 'floor') return t('like the floor')
  if (look.of === 'stone') return t(look.stone!.name)
  if (look.of === 'metal') return t(look.metal!.name)
  const known = (look.of === 'wood' ? SKIRTING_WOODS : PAINTS).find((c) => c.hex.toLowerCase() === look.color?.toLowerCase())
  return t(known?.name ?? 'Custom color')
}

export function skirtingSummary(look: SkirtingLook, units: Units) {
  if (look.style === 'none') return t(SKIRTINGS.none.name)
  return [t(SKIRTINGS[look.style].name), madeOf(look), formatLength(look.height, units)].join(' · ')
}

const PAINTS = [{ name: 'White', hex: SKIRTING_WHITE }, ...FINISHES.paint.colors.filter((c) => c.name !== 'White')]

const sameSkirting = (a: Room, b: Room, floor: Floor) => {
  // (Each like its own floor is the same choice, whatever the floors are.)
  const of = (r: Room) => JSON.stringify({ ...skirtingOf(r, floor), surface: undefined })
  return of(a) === of(b)
}

/** A room's skirting: how it's fitted (on the wall, hidden, none), what it's made of, and how high it is. */
export function SkirtingSection({ room, units }: { room: Room; units: Units }) {
  const floor = useFloor()
  const look = skirtingOf(room, floor)
  const set = (patch: Skirting, live?: boolean) => {
    const recipe = (d: Project) => {
      const r = draftFloor(d).rooms.find((x) => x.id === room.id)
      if (r) r.skirting = { ...r.skirting, ...patch }
    }
    const st = useEditor.getState()
    if (live) st.mutate(recipe)
    else st.commit(recipe)
  }
  const others = floor.rooms.filter((r) => r.id !== room.id && r.points.length >= 3 && !sameSkirting(room, r, floor))
  const painted = look.of === 'paint' || look.of === 'wood'
  const colors = look.of === 'wood' ? SKIRTING_WOODS : PAINTS
  const known = colors.some((c) => c.hex.toLowerCase() === look.color?.toLowerCase())
  return (
    <>
      <KindSelect<SkirtingStyle>
        label={t('Skirting')}
        value={look.style}
        kinds={SKIRTINGS}
        // (Another way of fitting it is usually another height, and a gap's always a metal profile.)
        onChange={(style) => set({ style, height: undefined, ...((style === 'gap') !== (look.style === 'gap') && { metal: undefined }) })}
      />
      {look.style !== 'none' && look.style !== 'gap' && (
        <Field label={t('Made of')}>
          {(id) => (
            <Select value={look.of} onValueChange={(v) => set({ of: v as SkirtingLook['of'], color: undefined })}>
              <SelectTrigger id={id} size="sm" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="floor">{t('The same as the floor')}</SelectItem>
                <SelectItem value="paint">{t('Painted')}</SelectItem>
                <SelectItem value="wood">{t('Wood')}</SelectItem>
                <SelectItem value="stone">{t('Marble or stone')}</SelectItem>
                <SelectItem value="metal">{t('Metal')}</SelectItem>
              </SelectContent>
            </Select>
          )}
        </Field>
      )}
      {look.style !== 'none' && painted && (
        <Field label={t('Color')}>
          {() => (
            <div className="space-y-1.5 py-1">
              <div className="flex flex-wrap items-center gap-2">
                {colors.map((c) => (
                  <Swatch key={c.hex} color={c.hex} name={c.name} on={c.hex.toLowerCase() === look.color?.toLowerCase()} onClick={() => set({ of: look.of, color: c.hex })} />
                ))}
                <CustomColor value={look.color!} on={!known} onChange={(c, first) => set({ of: look.of, color: c }, !first)} onPicked={(c) => keepColor(c, true)} />
              </div>
              <KeptColors current={look.color!} keep={look.color!} onPick={(hex) => set({ of: look.of, color: hex })} />
            </div>
          )}
        </Field>
      )}
      {look.style !== 'none' && look.stone && <Swatches label={t('Stone')} items={STONES} value={look.stone.id} onChange={(top) => set({ of: 'stone', top })} />}
      {look.style !== 'none' && look.metal && <Swatches label={t('Metal')} items={METAL_ITEMS} value={look.metal.id} onChange={(metal) => set({ ...(look.style !== 'gap' && { of: 'metal' as const }), metal })} />}
      {look.style !== 'none' && (
        <Field label={look.style === 'gap' ? t('Gap height') : t('Height')}>
          {(id) => <LengthInput id={id} value={look.height} units={units} min={look.style === 'gap' ? 1 : 3} onChange={(v) => set({ height: Math.min(look.style === 'gap' ? 6 : 40, v) })} />}
        </Field>
      )}
      <p className="text-xs text-muted-foreground">{t('Walls tiled (or slatted) down to the floor have none.')}</p>
      {others.length > 0 && (
        <Everywhere
          onClick={() =>
            useEditor.getState().commit((d) => {
              // As it's set here; what's as usual, as it is here now (each room's like its own floor, though).
              const mine: Skirting = { style: look.style, of: look.of, height: look.height, ...(painted && { color: look.color }), ...(look.stone && { top: look.stone.id }), ...(look.metal && { metal: look.metal.id }) }
              for (const r of draftFloor(d).rooms) r.skirting = { ...mine }
            })
          }
        >
          {t('The same skirting in every room')}
        </Everywhere>
      )}
    </>
  )
}

// ---------------------------------------------------------------------------
// Thresholds

export function thresholdSummary(sym: PlanSymbol, floor: Floor, units: Units) {
  const th = thresholdOf(sym, floor)
  const of = thresholdMaterial(th)
  return [t(THRESHOLDS[th.kind].name), of && t(of), th.kind === 'cover' && formatSmall(stripOf(th).wide, units), th.kind === 'slab' && th.raise ? t('{height} up', { height: formatLength(th.raise, units) }) : undefined].filter(Boolean).join(' · ')
}

/** The floor in a doorway: the rooms' floors meeting, a slab across it, or a metal strip over the joint; and of what. */
export function ThresholdSection({ sym, units }: { sym: PlanSymbol; units: Units }) {
  const floor = useFloor()
  const th = thresholdOf(sym, floor)
  const set = (next: Threshold) =>
    useEditor.getState().commit((d) => {
      const s = draftFloor(d).symbols.find((x) => x.id === sym.id)
      if (s) s.threshold = next
    })
  const others = floor.symbols.filter((s) => s.id !== sym.id && hasThreshold(s) && !sameThreshold(thresholdOf(s, floor), th))
  const raise = th.raise ?? 0
  return (
    <>
      <KindSelect<ThresholdKind>
        label={t('Threshold')}
        value={th.kind}
        kinds={THRESHOLDS}
        // (A strip under or over the tiles is of the same metal till another's chosen.)
        onChange={(kind) => set({ kind, ...(kind === 'slab' ? { top: th.top } : kind !== 'floor' ? { metal: th.metal } : {}) })}
      />
      {th.kind === 'slab' && (
        <>
          <Swatches label={t('Stone')} items={STONES} value={thresholdStone(th).id} onChange={(top) => set({ ...th, top })} />
          <Choice
            label={t('Its top')}
            value={raise ? 'up' : 'level'}
            onChange={(v) => set({ kind: 'slab', top: th.top, ...(v === 'up' && { raise: 1.5 }) })}
            options={[
              { value: 'level', label: t('Level with the floors') },
              { value: 'up', label: t('Standing up') },
            ]}
          />
          {raise > 0 && (
            <Field label={t('How much')}>{(id) => <LengthInput id={id} value={raise} units={units} min={0.5} onChange={(v) => set({ ...th, raise: Math.min(15, v) })} />}</Field>
          )}
        </>
      )}
      {(th.kind === 'strip' || th.kind === 'cover') && <Swatches label={t('Metal')} items={METAL_ITEMS} value={metalOf(th.metal).id} onChange={(metal) => set({ ...th, metal })} />}
      {th.kind === 'cover' && (
        <Choice
          label={t('Width')}
          value={`${stripOf(th).wide}`}
          onChange={(v) => set(coverWide(th, Number(v)))}
          options={COVERS.map(({ wide }) => ({ value: `${wide}`, label: <bdi>{formatSmall(wide, units)}</bdi>, text: formatSmall(wide, units) }))}
        >
          <p className="text-xs text-muted-foreground">{stripOf(th).proud < 0.2 ? t('A flat T profile: its leg goes down into the joint, and its top is about 1 mm thick.') : t('A wide bar, 4 mm thick.')}</p>
        </Choice>
      )}
      {others.length > 0 && (
        <Everywhere
          onClick={() =>
            useEditor.getState().commit((d) => {
              for (const s of draftFloor(d).symbols) if (hasThreshold(s)) s.threshold = { ...th }
            })
          }
        >
          {t('The same in every doorway')}
        </Everywhere>
      )}
    </>
  )
}
