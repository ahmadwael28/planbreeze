import { t } from '@/i18n'
import type { ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { Switch } from '@/components/ui/switch'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { kelvinHex, kelvinOf, KELVINS, OTHER_LIGHTS, WIRE_COLORS, withKelvin } from '@/model/lighting'
import { switchesByRoom, unswitchedLights } from '@/model/switches'
import type { ListedSwitch } from '@/model/switches'
import { SYMBOL_MAP } from '@/model/symbols'
import type { Floor } from '@/model/types'
import { draftFloor, useEditor } from '@/store/editor'

/** With this many switches or fewer, they're all shown from the start. */
const FEW = 5

/** Set the color temperature of these lights (K). */
function setLightKelvin(ids: string[], kelvin: number) {
  useEditor.getState().commit((d) => {
    for (const s of draftFloor(d).symbols) if (ids.includes(s.id) && s.light) s.light = withKelvin(s.light, kelvin)
  })
}

/** Color temperatures to pick for a group of lights (`mixed`: theirs differ). */
function KelvinDots({ value, onChange, large }: { value: number | 'mixed'; onChange: (k: number) => void; large?: boolean }) {
  return (
    <div className={cn('flex', large ? 'gap-2.5' : 'gap-1.5')}>
      {KELVINS.map(({ kelvin, name }) => (
        <Tooltip key={kelvin}>
          <TooltipTrigger asChild>
            <button
              onClick={() => onChange(kelvin)}
              aria-label={`${name}, ${kelvin} K`}
              aria-pressed={value === kelvin}
              className={cn(
                'rounded-full border border-black/15 transition-transform hover:scale-110',
                large ? 'size-7' : 'size-4.5',
                value === kelvin && 'ring-2 ring-primary ring-offset-1 ring-offset-background',
                value === kelvin && large && 'ring-offset-2 ring-offset-sheet-card',
              )}
              style={{ background: kelvinHex(kelvin) }}
            />
          </TooltipTrigger>
          <TooltipContent>
            {name} · {kelvin} K
          </TooltipContent>
        </Tooltip>
      ))}
      {typeof value === 'number' && !KELVINS.some((k) => k.kelvin === value) && <span className="text-[10px] text-muted-foreground tabular-nums">{value} K</span>}
    </div>
  )
}

/** One fold of the list: its name, how much of it is on, and a switch for all of it; what's in it, unfolded. */
function Group({
  title,
  note,
  on,
  onSwitch,
  open,
  onOpen,
  large,
  children,
}: {
  title: string
  note: ReactNode
  on: boolean
  onSwitch: (on: boolean) => void
  open: boolean
  onOpen: (open: boolean) => void
  large?: boolean
  children: ReactNode
}) {
  return (
    <section className={large ? 'pb-page' : 'rounded-lg border bg-background/60'}>
      <div className={cn('flex items-center', large ? 'pb-row gap-3' : 'gap-2 pe-2')}>
        <button type="button" aria-expanded={open} onClick={() => onOpen(!open)} className={cn('flex min-w-0 flex-1 items-center gap-2 text-start', !large && 'rounded-lg py-1.5 ps-2 hover:text-foreground/80')}>
          <ChevronDown className={cn('shrink-0 text-muted-foreground transition-transform', large ? 'size-5' : 'size-4', !open && '-rotate-90 rtl:rotate-90')} />
          <span className="min-w-0 flex-1">
            <span className={cn('block truncate font-medium', !large && 'text-sm')}>
              <bdi>{title}</bdi>
            </span>
            <span className={cn('block text-muted-foreground', large ? 'text-[13px]' : 'text-xs')}>{note}</span>
          </span>
        </button>
        <Switch checked={on} onCheckedChange={onSwitch} aria-label={t('All the lights of {name}', { name: title })} />
      </div>
      {open && <div className={large ? 'pb-group' : 'space-y-0.5 border-t p-1'}>{children}</div>}
    </section>
  )
}

/**
 * The floor's lights to switch, in the 3D view's lighting panel: a fold for each room, with its switches; and one for the
 * lights that have none. `large`: rows of a list on a phone.
 */
export function LightGroups({ floor, unfolded, onUnfold, large }: { floor: Floor; unfolded: Record<string, boolean>; onUnfold: (id: string, open: boolean) => void; large?: boolean }) {
  const states = useEditor((s) => s.lightStates)
  const setLightStates = useEditor((s) => s.setLightStates)
  const isOn = (id: string) => states[id] ?? true
  const rooms = switchesByRoom(floor)
  const other = unswitchedLights(floor)
  const few = rooms.reduce((n, g) => n + g.switches.length, 0) <= FEW
  const countOf = (n: number) => (n === 1 ? t('1 light') : t('{n} lights', { n }))
  const kelvinOfGroup = (ids: string[]): number | 'mixed' => {
    const ks = new Set(floor.symbols.filter((l) => ids.includes(l.id)).map((l) => kelvinOf(l.light)))
    return ks.size === 1 ? [...ks][0] : 'mixed'
  }

  const row = ({ sym, n, name }: ListedSwitch) => {
    const ids = sym.controls ?? []
    return (
      <div key={sym.id} className={large ? 'pb-row block! space-y-2.5' : 'rounded-md px-2 py-1.5 hover:bg-muted/60'}>
        <div className={cn('flex items-center', large ? 'gap-3' : 'justify-between gap-2')}>
          <span className={cn('flex min-w-0 flex-1 items-center', large ? 'gap-3' : 'gap-2 text-sm')}>
            <span className={cn('shrink-0 rounded-full', large ? 'size-3' : 'size-2.5')} style={{ background: WIRE_COLORS[n % WIRE_COLORS.length] }} />
            <span className="truncate">
              <bdi>{name || t('Switch {n}', { n: n + 1 })}</bdi>
            </span>
            <span className={cn('shrink-0 text-muted-foreground', large ? 'text-[13px]' : 'text-xs')}>{countOf(ids.length)}</span>
          </span>
          <Switch size={large ? 'default' : 'sm'} checked={isOn(sym.id)} onCheckedChange={(v) => setLightStates([sym.id], v)} aria-label={t('Switch {name}', { name: sym.label ?? '' })} />
        </div>
        {ids.length > 0 && (
          <div className={large ? 'ps-6' : 'mt-1.5 ps-4.5'}>
            <KelvinDots large={large} value={kelvinOfGroup(ids)} onChange={(k) => setLightKelvin(ids, k)} />
          </div>
        )}
      </div>
    )
  }

  return (
    <div className={large ? 'space-y-3' : 'space-y-1.5'}>
      {rooms.map(({ room, switches }) => {
        const id = room?.id ?? 'none'
        const ids = switches.map((s) => s.sym.id)
        const on = ids.filter(isOn).length
        return (
          <Group
            key={id}
            title={room ? room.name.trim() || t('Room') : t('Not in a room')}
            note={t('{n} of {total} on', { n: on, total: ids.length })}
            on={on > 0}
            onSwitch={(v) => setLightStates(ids, v)}
            open={unfolded[id] ?? few}
            onOpen={(v) => onUnfold(id, v)}
            large={large}
          >
            {switches.map(row)}
          </Group>
        )
      })}
      {other.length > 0 && (
        <Group
          title={t('Lights without a switch')}
          note={
            <>
              {countOf(other.length)}
              {other.some((l) => !SYMBOL_MAP.get(l.type)?.fixture) && <> · {t('with LEDs in niches, cabinets and mirrors')}</>}
            </>
          }
          on={isOn(OTHER_LIGHTS)}
          onSwitch={(v) => setLightStates([OTHER_LIGHTS], v)}
          open={unfolded[OTHER_LIGHTS] ?? false}
          onOpen={(v) => onUnfold(OTHER_LIGHTS, v)}
          large={large}
        >
          <div className={large ? 'pb-row' : 'px-2 py-1.5'}>
            <KelvinDots large={large} value={kelvinOfGroup(other.map((o) => o.id))} onChange={(k) => setLightKelvin(other.map((o) => o.id), k)} />
          </div>
        </Group>
      )}
    </div>
  )
}
