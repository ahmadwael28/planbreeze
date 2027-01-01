import type { ReactNode } from 'react'
import { t } from '@/i18n'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { changeRailing, COPING, isMasonry, outerWallColor, POSTS, RAILING_COLORS, railingOf, RAILINGS } from '@/model/railing'
import { changeSurround, outerFace, PILASTER, surroundBlocked, surroundBuilt, surroundColor } from '@/model/surround'
import type { Floor, PlanSymbol, Project, Railing, RailingStyle, Room, Surround, Units } from '@/model/types'
import { formatLength } from '@/model/units'
import { draftFloor, useEditor } from '@/store/editor'
import { keepColor } from '@/store/palette'
import { Choice } from './Choice'
import { CustomColor, Field, Swatch } from './FinishProps'
import { KeptColors } from './KeptColors'
import { LengthInput } from './LengthInput'

const same = (a: string | undefined, b: string | undefined) => a?.toLowerCase() === b?.toLowerCase()

/** As one undo step; or, while a color's dragged round its picker, as part of the last. */
function change(recipe: (d: Project) => void, live?: boolean) {
  const st = useEditor.getState()
  if (live) st.mutate(recipe)
  else st.commit(recipe)
}

const nameOf = (hex: string) => t(RAILING_COLORS.find((c) => same(c.hex, hex))?.name ?? 'Custom color')

/** A color of its own, or as usual (`usual`: what that is, as a color and in words). */
function OwnColor({ label, own, usual, set, children }: { label: string; own?: string; usual: { hex: string; says: string }; set: (hex: string | undefined, live?: boolean) => void; children?: ReactNode }) {
  const color = own ?? usual.hex
  return (
    <div data-field className="grid grid-cols-[104px_1fr] items-start gap-2">
      <Label className="pt-1.5 font-normal text-muted-foreground">{label}</Label>
      <div className="space-y-1.5 py-1">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label={label}>
          {!RAILING_COLORS.some((c) => same(c.hex, usual.hex)) && <Swatch color={usual.hex} name={usual.says} on={!own} onClick={() => set(undefined)} />}
          {RAILING_COLORS.map((c) => (
            <Swatch key={c.hex} color={c.hex} name={c.name} on={same(c.hex, color)} onClick={() => set(same(c.hex, usual.hex) ? undefined : c.hex)} />
          ))}
          <CustomColor value={color} on={!!own && !RAILING_COLORS.some((c) => same(c.hex, own))} onChange={(c, first) => set(c, !first)} onPicked={(c) => keepColor(c, true)} />
        </div>
        <KeptColors current={own} keep={own} onPick={(hex) => set(hex)} />
        {own ? (
          <button type="button" className="text-xs text-primary underline-offset-2 hover:underline" onClick={() => set(undefined)}>
            {t('Back to the usual')}
          </button>
        ) : (
          <p className="text-xs text-muted-foreground">{t(usual.says)}</p>
        )}
        {children}
      </div>
    </div>
  )
}

/** A balcony's railing in a line, for its panel's summary. */
export function railingSaid(room: Room, units: Units): string {
  const r = railingOf(room)
  const own: Partial<Railing> = room.railing ?? {}
  return [
    t(RAILINGS.find((x) => x.id === r.style)!.name),
    isMasonry(r.style) && (r.style === 'classic' || own.coping !== undefined) ? t('coping {width}', { width: formatLength(r.coping, units) }) : '',
    r.style === 'classic' ? (r.posts ? t('posts {width}', { width: formatLength(r.posts, units) }) : t('no posts')) : '',
    r.scrolls ? t('iron scrolls') : '',
    own.color && r.color ? nameOf(r.color) : '',
  ]
    .filter(Boolean)
    .join(' · ')
}

/** A balcony's railing: its style, how high it is, and what there's to choose about that style. */
export function RailingControls({ room, units }: { room: Room; units: Units }) {
  const r = railingOf(room)
  const set = (next: Partial<Railing>, live?: boolean) =>
    change((d) => {
      const x = draftFloor(d).rooms.find((q) => q.id === room.id)
      if (x) changeRailing(x, next)
    }, live)
  const wall = isMasonry(r.style) ? outerWallColor(room) : undefined
  // As it is with no color chosen: a parapet's the walls', under a stone coping; metal's dark.
  const usual = wall
    ? { hex: wall, says: 'The color of the building’s wall there.' }
    : r.style === 'classic'
      ? { hex: RAILING_COLORS[0].hex, says: 'Cream stone, as usual.' }
      : r.style === 'solid'
        ? { hex: '#f4f4f5', says: 'White, under a stone coping, as usual.' }
        : { hex: '#3f3f46', says: 'Dark metal, as usual.' }
  return (
    <>
      <Field label={t('Railing')}>
        {(id) => (
          <Select value={r.style} onValueChange={(v) => set({ style: v as RailingStyle })}>
            <SelectTrigger id={id} size="sm" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {RAILINGS.map((x) => (
                <SelectItem key={x.id} value={x.id}>
                  {t(x.name)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      {r.style !== 'none' && <Field label={t('Railing height')}>{(id) => <LengthInput id={id} value={r.height} units={units} min={30} onChange={(v) => set({ height: v })} />}</Field>}
      {isMasonry(r.style) && (
        <Field label={t('Coping width')}>
          {(id) => <LengthInput id={id} value={r.coping} units={units} min={COPING.min} onChange={(v) => set({ coping: Math.min(COPING.max, v) })} />}
        </Field>
      )}
      {r.style === 'classic' && (
        <>
          <p className="text-xs text-muted-foreground">{t('The coping is the slab along its top. How thick the base is, the railing’s thickness, is with its walls and corners.')}</p>
          <label className="flex items-center justify-between gap-2 text-sm">
            <span>{t('Posts at its corners and ends')}</span>
            <Switch size="sm" checked={r.posts > 0} onCheckedChange={(on) => set({ posts: on ? undefined : 0 })} />
          </label>
          {r.posts > 0 && (
            <Field label={t('Post width')}>
              {(id) => <LengthInput id={id} value={r.posts} units={units} min={POSTS.min} onChange={(v) => set({ posts: Math.min(POSTS.max, v) })} />}
            </Field>
          )}
          <label className="flex items-center justify-between gap-2 text-sm">
            <span>{t('Wrought-iron scrolls')}</span>
            <Switch size="sm" checked={r.scrolls} onCheckedChange={(on) => set({ scrolls: on })} />
          </label>
          <p className="text-xs text-muted-foreground">{t('In the middle of its long sides, with three balusters at each end. The iron stays black.')}</p>
        </>
      )}
      {r.style !== 'glass' && r.style !== 'none' && <OwnColor label={t('Railing color')} own={room.railing?.color} usual={usual} set={(hex, live) => set({ color: hex }, live)} />}
    </>
  )
}

/** What's round a door or window on the outside of the building: pilasters and a head, and how they look. */
export function SurroundControls({ sym, floor, units }: { sym: PlanSymbol; floor: Floor; units: Units }) {
  const on = outerFace(sym, floor)
  const s = sym.surround
  // (One put on before a room was drawn beyond the wall can still be taken off.)
  if (!on && !s) return null
  const blocked = on && surroundBlocked(sym, on.face)
  const built = surroundBuilt(sym, floor)
  const set = (next: Partial<Record<keyof Surround, unknown>> | null, live?: boolean) =>
    change((d) => {
      const x = draftFloor(d).symbols.find((q) => q.id === sym.id)
      if (x) changeSurround(x, next)
    }, live)
  const wall = outerWallColor(on?.room)
  return (
    <div className="space-y-2.5">
      <label className="flex items-center justify-between gap-2 text-sm">
        <span>{t('Plaster surround outside')}</span>
        <Switch size="sm" checked={!!s} onCheckedChange={(x) => set(x ? {} : null)} />
      </label>
      {!s && <p className="text-xs text-muted-foreground">{t('A pilaster at each side, up from the floor, and a head over it, on the outer face of the wall.')}</p>}
      {s && !on && <p className="text-xs text-muted-foreground">{t('There’s a room on both sides of this wall, so there’s no outside face for it to be on.')}</p>}
      {s && blocked && (
        <p className="text-xs text-muted-foreground">
          {blocked === 'slats' ? t('Its wood slats are on that face of the wall, so there’s none there.') : t('The door slides on that face of the wall, so there’s none there.')}
        </p>
      )}
      {s && built && (
        <>
          <Field label={t('Pilaster width')}>
            {(id) => <LengthInput id={id} value={s.width ?? PILASTER.width.usual} units={units} min={PILASTER.width.min} onChange={(v) => set({ width: v })} />}
          </Field>
          <Field label={t('Stands out')}>{(id) => <LengthInput id={id} value={s.out ?? PILASTER.out.usual} units={units} min={PILASTER.out.min} onChange={(v) => set({ out: v })} />}</Field>
          <Choice
            label={t('Pilasters')}
            value={s.fluted ? 'fluted' : 'plain'}
            onChange={(v) => set({ fluted: v === 'fluted' })}
            options={[
              { value: 'plain', label: t('Flat') },
              { value: 'fluted', label: t('Fluted') },
            ]}
          />
          <label className="flex items-center justify-between gap-2 text-sm">
            <span>{t('Cornice over it')}</span>
            <Switch size="sm" checked={s.cornice !== false} onCheckedChange={(x) => set({ cornice: x ? undefined : false })} />
          </label>
          <OwnColor
            label={t('Surround color')}
            own={s.color}
            usual={wall ? { hex: wall, says: 'The color of the building’s wall there.' } : { hex: surroundColor({ ...sym, surround: {} }, on?.room) ?? '#f4f4f5', says: 'White, as the walls are outside.' }}
            set={(hex, live) => set({ color: hex }, live)}
          />
          {built.stopped && <p className="text-xs text-muted-foreground">{t('There’s less wall beside it than that, so a pilaster is narrower, or left out.')}</p>}
        </>
      )}
    </div>
  )
}
