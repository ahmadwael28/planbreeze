import { useId } from 'react'
import type { ReactNode } from 'react'
import { t } from '@/i18n'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from '@/lib/utils'
import { choicesOf, FACE_GROUPS, faceOf, FACES, HANDLES, relook, stuff, STUFF_KINDS, stuffOf } from '@/model/joinery'
import type { StuffKind } from '@/model/joinery'
import { METALS } from '@/model/metals'
import type { Face, FaceLook, Joinery, PlanSymbol, Stuff, Units } from '@/model/types'
import { draftFloor, useEditor } from '@/store/editor'
import { Choice } from './Choice'
import { ColorInput } from './ColorInput'
import { LengthInput } from './LengthInput'

/** What's shared by the panels of built-in furniture: choosing a material, how a front looks, and a ready-made look. */

/** Change an item, as one undo step. */
export function changeItem(id: string, recipe: (s: PlanSymbol) => void) {
  useEditor.getState().commit((d) => {
    const s = draftFloor(d).symbols.find((x) => x.id === id)
    if (s) recipe(s)
  })
}

/** Change an item as a color's being picked: one undo step for the whole pick. */
function changeLive(id: string, first: boolean, recipe: (s: PlanSymbol) => void) {
  const st = useEditor.getState()
  if (first) st.checkpoint()
  st.mutate((d) => {
    const s = draftFloor(d).symbols.find((x) => x.id === id)
    if (s) recipe(s)
  })
}

export function Row({ label, top, children }: { label: string; top?: boolean; children: (id: string) => ReactNode }) {
  const id = useId()
  return (
    <div data-field className={cn('grid grid-cols-[104px_1fr] gap-2', top ? 'items-start' : 'items-center')}>
      <Label htmlFor={id} className={cn('font-normal text-muted-foreground', top && 'pt-1.5')}>
        {label}
      </Label>
      <div className="min-w-0">{children(id)}</div>
    </div>
  )
}

/** A few lines of settings about one thing, under its name. */
export function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-2.5 rounded-lg border p-2.5">
      <p className="text-xs font-medium">{title}</p>
      {children}
    </div>
  )
}

const RING = 'ring-2 ring-primary ring-offset-2 ring-offset-background'

/** What something's made of: its kind (wood, painted, fabric, stone, metal: those it can be), and which. */
export function StuffPicker({
  id,
  label,
  value,
  kinds,
  also = [],
  set,
}: {
  /** The item's. */
  id: string
  label: string
  value: Stuff
  kinds: StuffKind[]
  /** More to choose from, first: what it usually is, the wood the doors are in… */
  also?: { value: Stuff; name: string; hex: string }[]
  set: (s: PlanSymbol, value: Stuff) => void
}) {
  const now = stuffOf(value)
  const listed = choicesOf(now.kind)
  const more = also.filter((a, i) => stuffOf(a.value).kind === now.kind && ![...listed, ...also.slice(0, i)].some((c) => c.value.toLowerCase() === a.value.toLowerCase()))
  const list = [...more, ...listed]
  const chosen = list.find((c) => c.value.toLowerCase() === value.toLowerCase())
  const known = !!chosen
  const colored = now.kind === 'wood' || now.kind === 'paint' || now.kind === 'fabric'
  return (
    <div className="space-y-2">
      {kinds.length > 1 ? (
        <Choice
          label={label}
          value={now.kind}
          onChange={(k) => k !== now.kind && changeItem(id, (s) => set(s, choicesOf(k as StuffKind)[0].value))}
          options={kinds.map((k) => ({ value: k, label: t(STUFF_KINDS[k].name) }))}
        />
      ) : (
        <Label className="font-normal text-muted-foreground">{label}</Label>
      )}
      <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label={label}>
        {list.map((c) => {
          const on = c.value.toLowerCase() === value.toLowerCase()
          return (
            <button
              key={c.value}
              type="button"
              role="radio"
              aria-checked={on}
              title={t(c.name)}
              aria-label={t(c.name)}
              onClick={() => changeItem(id, (s) => set(s, c.value))}
              className={cn('size-6 shrink-0 rounded-full border shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-ring', on && RING)}
              style={{ background: c.hex }}
            />
          )
        })}
        {colored && (
          <label
            title={t('Custom color')}
            className={cn('relative size-6 cursor-pointer overflow-hidden rounded-full border shadow-sm', !known && RING)}
            style={{ background: known ? 'conic-gradient(#ef4444, #eab308, #22c55e, #06b6d4, #3b82f6, #a855f7, #ef4444)' : now.hex }}
          >
            <ColorInput
              aria-label={t('Custom color')}
              className="absolute inset-0 cursor-pointer opacity-0"
              value={now.hex}
              onChange={(hex, first) => changeLive(id, first, (s) => set(s, stuff(now.kind, hex)))}
            />
          </label>
        )}
      </div>
      <p className="text-xs text-muted-foreground">{t(chosen?.name ?? now.name)}</p>
    </div>
  )
}

/** A metal, of the ones trims and strips come in. */
/** One of the app's metals; `plain`: the color of the one it has with none chosen, where that's none of them. */
export function MetalPicker({ id, label, value, plain, set }: { id: string; label: string; value: string; plain?: string; set: (s: PlanSymbol, metal: string | undefined) => void }) {
  const metals = [...(plain ? [{ id: '', name: 'Usual', hex: plain }] : []), ...METALS]
  return (
    <Row label={label} top>
      {() => (
        <div className="flex flex-wrap items-center gap-2 py-1" role="radiogroup" aria-label={label}>
          {metals.map((m) => (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={m.id === value}
              title={t(m.name)}
              aria-label={t(m.name)}
              onClick={() => changeItem(id, (s) => set(s, m.id || undefined))}
              className={cn('size-6 shrink-0 rounded-full border shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-ring', m.id === value && RING)}
              style={{ background: m.hex }}
            />
          ))}
        </div>
      )}
    </Row>
  )
}

/** How a front or a panel looks: its look, how wide its pieces are, which way they're laid, and what it's made of. */
export function FacePicker({
  id,
  face,
  looks,
  units,
  set,
  usual,
  also,
}: {
  id: string
  face: Face
  /** Only these (all of them, in their groups, where left out). */
  looks?: FaceLook[]
  units: Units
  set: (s: PlanSymbol, face: Face) => void
  /** What it's made of where the face doesn't say. */
  usual?: Stuff
  /** More to be made of (see StuffPicker). */
  also?: { value: Stuff; name: string; hex: string }[]
}) {
  const f = faceOf(face)
  const value = face.stuff ?? usual ?? f.def.usual
  return (
    <>
      <Row label={t('Look')}>
        {(field) => (
          <Select value={face.look} onValueChange={(v) => changeItem(id, (s) => set(s, relook(face, v as FaceLook)))}>
            <SelectTrigger id={field} size="sm" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {looks
                ? looks.map((l) => (
                    <SelectItem key={l} value={l}>
                      {t(FACES[l].name)}
                    </SelectItem>
                  ))
                : FACE_GROUPS.map(([name, list]) => (
                    <SelectGroup key={name}>
                      <SelectLabel>{t(name)}</SelectLabel>
                      {list.map((l) => (
                        <SelectItem key={l} value={l}>
                          {t(FACES[l].name)}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  ))}
            </SelectContent>
          </Select>
        )}
      </Row>
      <p className="text-xs text-muted-foreground">{t(f.def.hint)}</p>
      {!looks && f.def.size && (
        <Row label={t(f.def.size.name)}>
          {(field) => (
            <LengthInput
              id={field}
              value={f.size}
              units={units}
              min={f.def.size!.min}
              onChange={(v) => changeItem(id, (s) => set(s, { ...face, size: Math.min(f.def.size!.max, v) }))}
            />
          )}
        </Row>
      )}
      {f.def.turns && (
        <Choice
          label={t('Laid')}
          value={f.across ? 'across' : 'up'}
          onChange={(v) => changeItem(id, (s) => set(s, v === 'across' ? { ...face, across: true } : { ...face, across: undefined }))}
          options={[
            { value: 'up', label: t('Upright') },
            { value: 'across', label: t('Across') },
          ]}
        />
      )}
      <StuffPicker id={id} label={t('Material')} value={f.def.kinds.includes(stuffOf(value).kind) ? value : f.def.usual} kinds={f.def.kinds} also={also} set={(s, v) => set(s, { ...face, stuff: v })} />
      {face.look === 'strips' && <MetalPicker id={id} label={t('Metal strips')} value={f.metal.id} set={(s, metal) => set(s, { ...face, metal })} />}
    </>
  )
}

/** How doors and drawers are pulled open, and their handles' metal. `usual`: what they have unless it's chosen ('': not all the same). */
export function HandlePicker({
  sym,
  usual = 'none',
  plain,
  set = (s, change) => void (s.joinery = { ...s.joinery, ...change }),
}: {
  sym: PlanSymbol
  usual?: keyof typeof HANDLES | ''
  /** The color its handles are in with no metal chosen, where that isn't brass. */
  plain?: string
  set?: (s: PlanSymbol, change: Pick<Joinery, 'handle' | 'metal'>) => void
}) {
  const handle = sym.joinery?.handle ?? usual
  return (
    <>
      <Choice
        label={t('Handles')}
        value={handle}
        onChange={(v) => v && changeItem(sym.id, (s) => set(s, { handle: v }))}
        options={(Object.keys(HANDLES) as (keyof typeof HANDLES)[]).map((k) => ({ value: k, label: t(HANDLES[k].short), title: t(HANDLES[k].name) }))}
      />
      {handle !== 'none' && <MetalPicker id={sym.id} label={t('Metal')} value={sym.joinery?.metal ?? (plain ? '' : 'brass')} plain={plain} set={(s, metal) => set(s, { metal })} />}
    </>
  )
}

/** Ready-made looks as small pictures, each putting everything about how an item looks at once. */
export function Looks({ looks }: { looks: { id: string; name: string; on: boolean; picture: ReactNode; pick: () => void }[] }) {
  return (
    <div className="space-y-1.5">
      <p className="text-xs text-muted-foreground">{t('Ready-made looks')}</p>
      <div className="grid grid-cols-2 gap-2">
        {looks.map((l) => (
          <button
            key={l.id}
            type="button"
            aria-pressed={l.on}
            onClick={l.pick}
            className={cn(
              'flex min-w-0 flex-col gap-1.5 rounded-lg border p-1.5 text-start outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring',
              l.on && 'border-primary ring-1 ring-primary',
            )}
          >
            <span className="block w-full overflow-hidden rounded-md bg-[#efe9df]">{l.picture}</span>
            <span className="text-xs leading-tight">{l.name}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
