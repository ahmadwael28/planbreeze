import { t } from '@/i18n'
import { useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import { Cable, Check, ChevronDown, Lightbulb, Plus, SlidersHorizontal, Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { connectedRooms } from '@/model/divide'
import { bbox, dist, polygonPath } from '@/model/geometry'
import {
  bandAt,
  ceilingJoins,
  bandEdge,
  CEILING_STYLES,
  ceilingRoom,
  followsBand,
  HIDDEN_GAP,
  hasTrayEdge,
  hiddenLightInGap,
  KELVIN_MAX,
  KELVIN_MIN,
  kelvinHex,
  kelvinName,
  kelvinOf,
  KELVINS,
  lightHex,
  pocketWidth,
  pruneControls,
  roomColumns,
  switchesFor,
  WIRE_COLORS,
  withKelvin,
} from '@/model/lighting'
import { isOutdoor, newSymbol, railingEdges, uid } from '@/model/project'
import { givesLight, SYMBOL_MAP } from '@/model/symbols'
import { lightRoom, lightsByRoom, switchesByRoom, switchRoom } from '@/model/switches'
import { formatLength } from '@/model/units'
import type { CeilingStyle, LightSettings, PlanSymbol, Project, Room, TrackModule, Units } from '@/model/types'
import { applyCeiling, draftFloor, toggleWire, useEditor, useFloor } from '@/store/editor'
import { Choice } from './Choice'
import { Fold } from './Fold'
import { lightName } from './lightNames'
import { LengthInput } from './LengthInput'

export function updateSymbol(id: string, recipe: (s: PlanSymbol) => void) {
  useEditor.getState().commit((d) => {
    const s = draftFloor(d).symbols.find((x) => x.id === id)
    if (s) recipe(s)
  })
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div data-field className="grid grid-cols-[104px_1fr] items-center gap-2">
      <span className="text-sm text-muted-foreground">{label}</span>
      <div className="min-w-0">{children}</div>
    </div>
  )
}

/** The track of the color temperature slider: amber to cool daylight. */
const KELVIN_TRACK = `linear-gradient(to right, ${[KELVIN_MIN, 3000, 4000, 5000, KELVIN_MAX].map(kelvinHex).join(', ')})`

/**
 * A light's color temperature: the ones lamps usually come in as swatches, and any in between on the slider (`onLive`
 * while it's dragged, `onDone` when let go). `value` null: several lights at different ones (`fallback` places the
 * slider).
 */
export function KelvinPicker({
  value,
  fallback = 3000,
  onChange,
  onLive,
  onDone,
}: {
  value: number | null
  fallback?: number
  onChange: (k: number) => void
  onLive: (k: number) => void
  onDone?: () => void
}) {
  return (
    <div className="space-y-2">
      <div className="flex justify-between gap-2 text-sm">
        <span className="text-muted-foreground">{t('Color temperature')}</span>
        {value === null ? (
          <span className="text-muted-foreground">{t('Mixed')}</span>
        ) : (
          <span className="truncate tabular-nums">
            {value} K <span className="text-muted-foreground">· {t(kelvinName(value))}</span>
          </span>
        )}
      </div>
      <div className="grid grid-cols-7 gap-0.5" role="group" aria-label={t('Color temperature')}>
        {KELVINS.map(({ kelvin, name }) => (
          <button
            key={kelvin}
            type="button"
            title={`${t(name)} · ${kelvin} K`}
            aria-label={`${t(name)}, ${kelvin} K`}
            aria-pressed={value === kelvin}
            onClick={() => onChange(kelvin)}
            className="flex min-w-0 flex-col items-center gap-1 rounded-md py-1 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span
              className={cn(
                'size-5 rounded-full border border-black/15 shadow-sm',
                value === kelvin && 'ring-2 ring-primary ring-offset-2 ring-offset-background',
              )}
              style={{ background: kelvinHex(kelvin) }}
            />
            <span className={cn('text-[10px] tabular-nums', value === kelvin ? 'font-semibold text-foreground' : 'text-muted-foreground')}>{kelvin}</span>
          </button>
        ))}
      </div>
      <Slider
        min={KELVIN_MIN}
        max={KELVIN_MAX}
        step={100}
        value={[value ?? fallback]}
        onValueChange={([k]) => onLive(k)}
        onValueCommit={() => onDone?.()}
        aria-label={t('Color temperature, any value')}
        style={{ '--kelvin-track': KELVIN_TRACK } as React.CSSProperties}
        className="[&_[data-slot=slider-range]]:bg-transparent [&_[data-slot=slider-track]]:border [&_[data-slot=slider-track]]:bg-(image:--kelvin-track)"
      />
    </div>
  )
}

// ---------------------------------------------------------------------------
// Picking walls

/**
 * The room's outline with each wall clickable, for per-wall settings (hidden light, shadow gaps).
 * Walls in `on` are drawn in the accent color.
 */
export function WallPicker({
  room,
  on,
  onChange,
  units,
  tone,
  label,
  only,
}: {
  room: Room
  on: number[]
  onChange: (walls: number[]) => void
  units: Units
  tone: 'light' | 'dark'
  label: string
  /** Only these walls can be picked (the others are greyed out). */
  only?: number[]
}) {
  const pts = room.points
  const b = bbox(pts)
  const w = Math.max(1, b.maxX - b.minX)
  const h = Math.max(1, b.maxY - b.minY)
  const pad = Math.max(w, h) * 0.08
  const color = tone === 'light' ? '#f59e0b' : 'var(--foreground)'
  const set = new Set(on)
  const pickable = new Set(only ?? pts.map((_, i) => i))
  const toggle = (i: number) => {
    if (pickable.has(i)) onChange(set.has(i) ? on.filter((x) => x !== i) : [...on, i].sort((p, q) => p - q))
  }
  return (
    <div className="space-y-1.5">
      <svg
        viewBox={`${b.minX - pad} ${b.minY - pad} ${w + pad * 2} ${h + pad * 2}`}
        className="h-32 w-full rounded-md bg-muted/60"
        preserveAspectRatio="xMidYMid meet"
        role="group"
        aria-label={label}
      >
        <path d={polygonPath(pts)} className="fill-background" />
        {pts.map((a, i) => {
          const p = pts[(i + 1) % pts.length]
          const active = set.has(i)
          const name = t('Wall {n}, {length}', { n: i + 1, length: formatLength(dist(a, p), units) })
          return (
            <g
              key={i}
              role="checkbox"
              aria-checked={active}
              aria-label={name}
              tabIndex={0}
              className="cursor-pointer outline-none [&:focus-visible>line:last-child]:stroke-ring"
              onClick={() => toggle(i)}
              onKeyDown={(e: KeyboardEvent) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  toggle(i)
                }
              }}
            >
              <title>{`${name} · ${active ? t('click to remove') : t('click to add')}`}</title>
              <line x1={a.x} y1={a.y} x2={p.x} y2={p.y} stroke="transparent" strokeWidth={18} vectorEffect="non-scaling-stroke" />
              <line
                x1={a.x}
                y1={a.y}
                x2={p.x}
                y2={p.y}
                stroke={active ? color : 'var(--muted-foreground)'}
                strokeOpacity={active ? 1 : 0.35}
                strokeWidth={active ? 5 : 3}
                strokeDasharray={active ? undefined : '4 4'}
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            </g>
          )
        })}
      </svg>
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          {on.length === pickable.size
            ? only
              ? t('All of them')
              : t('All walls')
            : on.length
              ? t('{n} of {total} walls', { n: on.length, total: pickable.size })
              : t('No walls')}{' '}
          · {t('click a wall to switch it')}
        </span>
        <span className="flex gap-2">
          <button className="underline-offset-2 hover:text-foreground hover:underline" onClick={() => onChange([...pickable].sort((p, q) => p - q))}>
            {t('All')}
          </button>
          <button className="underline-offset-2 hover:text-foreground hover:underline" onClick={() => onChange([])}>
            {t('None')}
          </button>
        </span>
      </div>
    </div>
  )
}

/** Where a room's hidden LED strip runs: in a tray, along the walls or inside; and which walls it's on. */
/**
 * Which of its walls a curtain pocket or shadow gap light runs along (of those with a pocket or gap), like a hidden
 * LED's walls.
 */
export function GrooveLightWalls({ room, sym, units }: { room: Room; sym: PlanSymbol; units: Units }) {
  const walls = (sym.type === 'pocket-light' ? room.curtainPockets : room.shadowGaps) ?? []
  const off = new Set(sym.cove?.off ?? [])
  return (
    <WallPicker
      room={room}
      on={walls.filter((i) => !off.has(i))}
      only={walls}
      units={units}
      tone="light"
      label={t('Walls with light')}
      onChange={(lit) =>
        updateSymbol(sym.id, (s) => {
          const next = walls.filter((i) => !lit.includes(i))
          s.cove = { ...s.cove, off: next.length ? next : undefined }
        })
      }
    />
  )
}

/**
 * The LED in a room's curtain pockets or shadow gaps, set up like its hidden LED strip: added or removed, the walls
 * it runs along, and its color, brightness and switches.
 */
function GrooveLight({ room, sym, label, hint, units, onToggle }: { room: Room; sym?: PlanSymbol; label: string; hint: string; units: Units; onToggle: (on: boolean) => void }) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-sm font-medium">
          <Lightbulb className="size-4" /> {label}
        </span>
        {sym ? (
          <Button variant="ghost" size="xs" className="text-destructive hover:text-destructive" onClick={() => onToggle(false)}>
            <Trash2 /> {t('Remove')}
          </Button>
        ) : (
          <Button variant="outline" size="xs" onClick={() => onToggle(true)}>
            <Plus /> {t('Add')}
          </Button>
        )}
      </div>
      {sym ? (
        <>
          <GrooveLightWalls room={room} sym={sym} units={units} />
          <Button
            variant="outline"
            size="sm"
            className="w-full"
            onClick={() => {
              const st = useEditor.getState()
              if (st.layer !== 'lighting') st.setLayer('lighting')
              st.select({ kind: 'symbol', id: sym.id })
            }}
          >
            <SlidersHorizontal /> {t('Color, brightness and switches')}
          </Button>
        </>
      ) : (
        <p className="text-xs text-muted-foreground">{hint}</p>
      )}
    </div>
  )
}

/** Going around columns built into the walls, or stopping at them. */
function AtColumns({ value, onChange }: { value: 'wrap' | 'stop'; onChange: (v: 'wrap' | 'stop') => void }) {
  return (
    <Choice
      stacked
      label={t('At columns in the walls')}
      value={value}
      onChange={onChange}
      options={[
        { value: 'wrap', label: t('Go around') },
        { value: 'stop', label: t('Stop') },
      ]}
    />
  )
}

export function HiddenLightControls({ room, sym, units }: { room: Room; sym: PlanSymbol; units: Units }) {
  const floor = useFloor()
  // Lights along the walls can go around columns or stop at them; those along the band's edge stay straight.
  const columns = roomColumns(room, floor).length > 0 && !followsBand(room, sym)
  const off = new Set(sym.cove?.off ?? [])
  // In a gap along the walls, it leaves walls with a curtain pocket to the pocket's own light.
  const pockets = hiddenLightInGap(room, sym) ? new Set(room.curtainPockets ?? []) : new Set<number>()
  const walls = room.points.map((_, i) => i).filter((i) => !pockets.has(i))
  const lit = walls.filter((i) => !off.has(i))
  const style = room.ceiling?.style
  return (
    <div className="space-y-3">
      {hasTrayEdge(room) && (
        <Choice
          stacked
          label={t('Where')}
          value={sym.cove?.at ?? 'walls'}
          onChange={(v) => updateSymbol(sym.id, (s) => void (s.cove = { ...s.cove, at: v }))}
          options={[
            { value: 'walls', label: t('Along the walls') },
            { value: 'inner', label: style === 'stepped' ? t('Inside the steps') : t('Inside the tray') },
          ]}
        >
          <p className="text-xs text-muted-foreground">
            {sym.cove?.at === 'inner'
              ? t('On top of the lowered band, hidden behind its edge, washing the raised middle with light.')
              : t('In a gap between the gypsum and the walls, washing them with light.')}
          </p>
        </Choice>
      )}
      <WallPicker
        room={room}
        on={lit}
        only={pockets.size ? walls : undefined}
        units={units}
        tone="light"
        label={t('Walls with light')}
        onChange={(chosen) =>
          updateSymbol(sym.id, (s) => {
            // Walls with a pocket aren't switched off: if the pocket goes, the strip carries on along them.
            const next = walls.filter((i) => !chosen.includes(i))
            s.cove = { ...s.cove, off: next.length ? next : undefined }
          })
        }
      />
      {pockets.size > 0 && (
        <p className="text-xs text-muted-foreground">
          {t("Walls with a curtain pocket (greyed) get their light from the pocket's LED instead, which can be on a switch of its own.")}
        </p>
      )}
      {hiddenLightInGap(room, sym) && (
        <div className="space-y-1">
          <Row label={t('Gap to the wall')}>
            <LengthInput
              value={sym.cove?.gap ?? HIDDEN_GAP}
              units={units}
              min={4}
              onChange={(v) => updateSymbol(sym.id, (s) => void (s.cove = { ...s.cove, gap: Math.min(30, v) }))}
            />
          </Row>
          <p className="text-xs text-muted-foreground">
            The gypsum stops this far from the walls with light; the LED sits up in the gap, throwing light down the wall, like in a
            curtain pocket.
          </p>
        </div>
      )}
      {columns && (
        <AtColumns value={sym.cove?.columns ?? 'wrap'} onChange={(v) => updateSymbol(sym.id, (s) => void (s.cove = { ...s.cove, columns: v === 'stop' ? 'stop' : undefined }))} />
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Room ceiling

/** A different band width on some walls (e.g. deeper over a wardrobe): pick a wall on the little plan, set its width. */
function WallBands({ room, units, set }: { room: Room; units: Units; set: (recipe: (r: Room) => void) => void }) {
  const floor = useFloor()
  const [wall, setWall] = useState<number | null>(null)
  const c = room.ceiling!
  const pts = room.points
  const b = bbox(pts)
  const w = Math.max(1, b.maxX - b.minX)
  const h = Math.max(1, b.maxY - b.minY)
  const pad = Math.max(w, h) * 0.08
  const at = wall !== null && wall < pts.length ? wall : null
  const custom = (i: number) => c.bands?.[i] != null
  const setBand = (i: number, v: number | null) =>
    set((r) => {
      const ceiling = r.ceiling!
      const bands = pts.map((_, k) => (k === i ? (v === ceiling.band ? null : v) : (ceiling.bands?.[k] ?? null)))
      ceiling.bands = bands.some((x) => x !== null) ? bands : undefined
    })
  return (
    <div className="space-y-1.5">
      <svg
        viewBox={`${b.minX - pad} ${b.minY - pad} ${w + pad * 2} ${h + pad * 2}`}
        className="h-28 w-full rounded-md bg-muted/60"
        preserveAspectRatio="xMidYMid meet"
        role="group"
        aria-label={t('Band width per wall')}
      >
        <path d={polygonPath(pts)} className="fill-foreground/15" />
        <path d={polygonPath(bandEdge(ceilingRoom(room, floor)))} className="fill-background" />
        {pts.map((a, i) => {
          const p = pts[(i + 1) % pts.length]
          // Open to the next room, one ceiling across: no band there.
          if (ceilingJoins(room).includes(i)) {
            return <line key={i} x1={a.x} y1={a.y} x2={p.x} y2={p.y} stroke="var(--muted-foreground)" strokeOpacity={0.5} strokeWidth={1.5} strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
          }
          const name = t('Wall {n}, {length}: band {band}', { n: i + 1, length: formatLength(dist(a, p), units), band: formatLength(bandAt(room, i), units) })
          return (
            <g
              key={i}
              role="button"
              aria-pressed={at === i}
              aria-label={name}
              tabIndex={0}
              className="cursor-pointer outline-none [&:focus-visible>line:last-child]:stroke-ring"
              onClick={() => setWall(i)}
              onKeyDown={(e: KeyboardEvent) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  setWall(i)
                }
              }}
            >
              <title>{name}</title>
              <line x1={a.x} y1={a.y} x2={p.x} y2={p.y} stroke="transparent" strokeWidth={18} vectorEffect="non-scaling-stroke" />
              <line
                x1={a.x}
                y1={a.y}
                x2={p.x}
                y2={p.y}
                stroke={at === i ? 'var(--primary)' : custom(i) ? 'var(--foreground)' : 'var(--muted-foreground)'}
                strokeOpacity={at === i || custom(i) ? 1 : 0.4}
                strokeWidth={at === i ? 5 : 3}
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            </g>
          )
        })}
      </svg>
      {at === null ? (
        <p className="text-xs text-muted-foreground">{t('Click a wall to give it a different width, e.g. deeper over a wardrobe.')}</p>
      ) : (
        <div className="space-y-1">
          <Row label={t('Wall {n}', { n: at + 1 })}>
            <LengthInput value={bandAt(room, at)} units={units} min={c.style === 'floating' ? 5 : 10} onChange={(v) => setBand(at, v)} />
          </Row>
          {custom(at) && (
            <button className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline" onClick={() => setBand(at, null)}>
              {t('Same as the other walls')}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * A room's ceiling: its gypsum (style, drop, bands), its hidden LED strip, its curtain pockets and its shadow gaps; all
 * of it, or one of them (`part`, each a panel of the room's properties).
 */
export function CeilingSection({ room, units, part }: { room: Room; units: Units; part?: 'style' | 'strip' | 'pockets' | 'gaps' }) {
  const floor = useFloor()
  const c = room.ceiling
  const cove = floor.symbols.find((s) => s.room === room.id && s.type === 'cove-light')
  const gapLight = floor.symbols.find((s) => s.room === room.id && s.type === 'gap-light')
  const pocketLight = floor.symbols.find((s) => s.room === room.id && s.type === 'pocket-light')
  const canPocket = !!c && c.style !== 'floating'
  // (A balcony has walls only along the building: none over its railing.)
  const open = isOutdoor(room) ? railingEdges(room, floor.rooms) : undefined
  const only = open && room.points.map((_, i) => i).filter((i) => !open.includes(i))
  const set = (recipe: (r: Room) => void) =>
    useEditor.getState().commit((d) => {
      const r = draftFloor(d).rooms.find((x) => x.id === room.id)
      if (r) recipe(r)
    })
  const removeCove = () =>
    useEditor.getState().commit((d) => {
      const f = draftFloor(d)
      f.symbols = f.symbols.filter((s) => !(s.room === room.id && s.type === 'cove-light'))
      pruneControls(f)
    })
  /** Curtain pockets on these walls, and whether they have an LED (it goes with the last pocket). */
  const setPockets = (walls: number[], light = !!pocketLight) =>
    useEditor.getState().commit((d) => {
      const f = draftFloor(d)
      const r = f.rooms.find((x) => x.id === room.id)
      if (!r) return
      r.curtainPockets = walls.length ? walls : undefined
      const lit = f.symbols.some((s) => s.room === r.id && s.type === 'pocket-light')
      const want = walls.length > 0 && light
      if (want && !lit) f.symbols.push({ ...newSymbol('pocket-light', 0, 0), room: r.id })
      if (!want && lit) {
        f.symbols = f.symbols.filter((s) => !(s.room === r.id && s.type === 'pocket-light'))
        pruneControls(f)
      }
    })
  /** Shadow gaps on these walls; the first ones come with their LED, and with none left it goes. */
  const setGaps = (walls: number[], light?: boolean) =>
    useEditor.getState().commit((d) => {
      const f = draftFloor(d)
      const r = f.rooms.find((x) => x.id === room.id)
      if (!r) return
      const had = !!r.shadowGaps?.length
      r.shadowGaps = walls.length ? walls : undefined
      const lit = f.symbols.some((s) => s.room === r.id && s.type === 'gap-light')
      const want = walls.length > 0 && (light ?? (lit || !had))
      if (want && !lit) f.symbols.push({ ...newSymbol('gap-light', 0, 0), room: r.id })
      if (!want && lit) {
        f.symbols = f.symbols.filter((s) => !(s.room === r.id && s.type === 'gap-light'))
        pruneControls(f)
      }
    })
  const box = part ? 'space-y-3' : 'space-y-3 rounded-lg border p-3'
  return (
    <div className="space-y-3">
      {(!part || part === 'style') && (
      <>
      <Row label={t('Style')}>
        <Select value={c?.style ?? 'none'} onValueChange={(v) => applyCeiling(room.id, v === 'none' ? null : (v as CeilingStyle))}>
          <SelectTrigger size="sm" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">{t('No gypsum ceiling')}</SelectItem>
            {(Object.keys(CEILING_STYLES) as CeilingStyle[]).map((s) => (
              <SelectItem key={s} value={s}>
                {t(CEILING_STYLES[s].name)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Row>
      {c && (
        <>
          <p className="text-xs text-muted-foreground">{t(CEILING_STYLES[c.style].description)}.</p>
          <Row label={t('Drop')}>
            <LengthInput value={c.drop} units={units} min={5} onChange={(v) => set((r) => void (r.ceiling!.drop = v))} />
          </Row>
          {c.style !== 'flat' && (
            <>
              <Row label={c.style === 'floating' ? t('Gap to walls') : t('Band width')}>
                <LengthInput value={c.band} units={units} min={10} onChange={(v) => set((r) => void (r.ceiling!.band = v))} />
              </Row>
              <WallBands room={room} units={units} set={set} />
            </>
          )}
        </>
      )}
      </>
      )}
      {(!part || part === 'strip') && (
      <div className={box}>
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-sm font-medium">
            {!part && <Lightbulb className="size-4" />} {part ? (cove ? t('On') : t('None yet')) : t('Hidden LED strip')}
          </span>
          {cove ? (
            <Button variant="ghost" size="xs" className="text-destructive hover:text-destructive" onClick={removeCove}>
              <Trash2 /> {t('Remove')}
            </Button>
          ) : (
            <Button
              variant="outline"
              size="xs"
              onClick={() =>
                useEditor.getState().commit((d) => {
                  const f = draftFloor(d)
                  const r = f.rooms.find((x) => x.id === room.id)
                  if (r) f.symbols.push({ ...newSymbol('cove-light', 0, 0), room: r.id })
                })
              }
            >
              <Plus /> {t('Add')}
            </Button>
          )}
        </div>
        {cove ? (
          <>
            <HiddenLightControls room={room} sym={cove} units={units} />
            <Button
              variant="outline"
              size="sm"
              className="w-full"
              onClick={() => {
                const st = useEditor.getState()
                if (st.layer !== 'lighting') st.setLayer('lighting')
                st.select({ kind: 'symbol', id: cove.id })
              }}
            >
              <SlidersHorizontal /> {t('Color, brightness and switches')}
            </Button>
          </>
        ) : (
          <p className="text-xs text-muted-foreground">{t('An LED strip hidden in the ceiling, lighting the walls or the ceiling itself.')}</p>
        )}
      </div>
      )}
      {(!part || part === 'pockets') && (
      <div className={box}>
        {!part && <span className="text-sm font-medium">{t('Curtain pocket')}</span>}
        {canPocket ? (
          <>
            <p className="text-xs text-muted-foreground">{t('A gap in the gypsum ceiling along a wall, up to the slab, that hides the curtain track.')}</p>
            <WallPicker
              room={room}
              on={room.curtainPockets ?? []}
              only={only}
              units={units}
              tone="dark"
              label={t('Walls with a curtain pocket')}
              onChange={(walls) => setPockets(walls)}
            />
            {!!room.curtainPockets?.length && (
              <>
                <Row label={t('Width')}>
                  <LengthInput
                    value={pocketWidth(room)}
                    units={units}
                    min={8}
                    onChange={(v) => set((r) => void (r.pocketWidth = Math.min(40, v)))}
                  />
                </Row>
                {roomColumns(room, floor).length > 0 && (
                  <AtColumns
                    value={room.pocketsAtColumns ?? 'stop'}
                    onChange={(v) => set((r) => void (r.pocketsAtColumns = v === 'wrap' ? 'wrap' : undefined))}
                  />
                )}
                <GrooveLight
                  room={room}
                  sym={pocketLight}
                  label={t('LED light in the pocket')}
                  hint={t('An LED strip up in the pocket, lighting the curtains like a hidden LED strip.')}
                  units={units}
                  onToggle={(on) => setPockets(room.curtainPockets ?? [], on)}
                />
              </>
            )}
          </>
        ) : (
          <p className="text-xs text-muted-foreground">{part ? t('Needs a gypsum ceiling (not a floating panel): choose its style first.') : t('Needs a gypsum ceiling (not a floating panel): choose a style above.')}</p>
        )}
      </div>
      )}
      {(!part || part === 'gaps') && (
      <div className={box}>
        {!part && <span className="text-sm font-medium">{t('Shadow gap')}</span>}
        <p className="text-xs text-muted-foreground">{t('A recessed groove where the wall meets the ceiling.')}</p>
        <WallPicker
          room={room}
          on={room.shadowGaps ?? []}
          only={only}
          units={units}
          tone="dark"
          label={t('Walls with a shadow gap')}
          onChange={(walls) => setGaps(walls)}
        />
        {!!room.shadowGaps?.length && (
          <>
            {roomColumns(room, floor).length > 0 && (
              <AtColumns value={room.gapsAtColumns ?? 'wrap'} onChange={(v) => set((r) => void (r.gapsAtColumns = v === 'stop' ? 'stop' : undefined))} />
            )}
            <GrooveLight
              room={room}
              sym={gapLight}
              label={t('LED light in the gap')}
              hint={t('An LED strip in the gap, washing the walls below like a hidden LED strip.')}
              units={units}
              onToggle={(on) => setGaps(room.shadowGaps ?? [], on)}
            />
          </>
        )}
      </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Light fixtures

function TrackModules({ sym, units }: { sym: PlanSymbol; units: Units }) {
  const mods = sym.modules ?? []
  const add = (kind: TrackModule['kind']) =>
    updateSymbol(sym.id, (s) => {
      const list = s.modules ?? []
      // Put the new module in the biggest free stretch of track.
      const stops = [0, ...list.map((m) => m.offset).sort((a, b) => a - b), s.width]
      let at = s.width / 2
      let widest = 0
      for (let i = 0; i + 1 < stops.length; i++) {
        if (stops[i + 1] - stops[i] > widest) {
          widest = stops[i + 1] - stops[i]
          at = (stops[i] + stops[i + 1]) / 2
        }
      }
      s.modules = [...list, { id: uid(), kind, offset: Math.round(at) }]
    })
  return (
    <div className="space-y-2">
      <span className="text-sm text-muted-foreground">{t('Modules on the track')}</span>
      <ul className="space-y-1.5">
        {mods.map((m, i) => (
          <li key={m.id} className="grid grid-cols-[1fr_96px_auto] items-center gap-1.5">
            <Select
              value={m.kind}
              onValueChange={(v) => updateSymbol(sym.id, (s) => void (s.modules![i].kind = v as TrackModule['kind']))}
            >
              <SelectTrigger size="sm" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="spot">{t('Spot')}</SelectItem>
                <SelectItem value="linear">{t('Linear light')}</SelectItem>
                <SelectItem value="grille">{t('Grille (3 spots)')}</SelectItem>
                <SelectItem value="folding">{t('Folding spot')}</SelectItem>
                <SelectItem value="washer">{t('Wall washer')}</SelectItem>
                <SelectItem value="pendant">{t('Pendant')}</SelectItem>
              </SelectContent>
            </Select>
            <LengthInput
              value={m.offset}
              units={units}
              min={0}
              onChange={(v) => updateSymbol(sym.id, (s) => void (s.modules![i].offset = Math.min(v, s.width)))}
            />
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t('Remove module')}
              onClick={() => updateSymbol(sym.id, (s) => void (s.modules = s.modules!.filter((x) => x.id !== m.id)))}
            >
              <X />
            </Button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-1.5">
        {(['spot', 'linear', 'grille', 'folding', 'washer', 'pendant'] as const).map((k) => (
          <Button key={k} variant="outline" size="xs" onClick={() => add(k)}>
            <Plus /> {{ spot: t('Spot'), linear: t('Linear'), grille: t('Grille'), folding: t('Folding'), washer: t('Washer'), pendant: t('Pendant') }[k]}
          </Button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        {t('Positions are measured from the left end of the track. Making the track longer or shorter adds or removes modules to fill it.')}
      </p>
    </div>
  )
}

const DEFAULT_LIGHT: LightSettings = { color: 'warm', brightness: 1 }

/** Changes made while dragging a slider: `live` for each move, `done` when let go; the whole drag is one undo step. */
/** A drag that changes the plan as it goes, as one undo step. */
export function useDragEdit() {
  const dragging = useRef(false)
  return {
    live(recipe: (d: Project) => void) {
      const st = useEditor.getState()
      if (!dragging.current) {
        dragging.current = true
        st.checkpoint()
      }
      st.mutate(recipe)
    },
    done() {
      dragging.current = false
    },
  }
}

/**
 * Lights among several selected items (e.g. a group of spots): their color temperature and brightness, set for all of
 * them at once. A drag on a slider is one undo step.
 */
export function GroupLightSection({ ids }: { ids: string[] }) {
  const floor = useFloor()
  const drag = useDragEdit()
  const lights = floor.symbols.filter((s) => ids.includes(s.id) && givesLight(s))
  if (!lights.length) return null
  const lightIds = new Set(lights.map((l) => l.id))
  const kelvins = [...new Set(lights.map((l) => kelvinOf(l.light)))]
  const levels = lights.map((l) => l.light?.brightness ?? 1)
  const same = levels.every((b) => Math.abs(b - levels[0]) < 0.001)
  const average = levels.reduce((s, b) => s + b, 0) / levels.length
  const apply = (recipe: (l: LightSettings) => LightSettings, live = false) => {
    const change = (d: Project) => {
      for (const s of draftFloor(d).symbols) if (lightIds.has(s.id)) s.light = recipe(s.light ?? DEFAULT_LIGHT)
    }
    if (live) drag.live(change)
    else useEditor.getState().commit(change)
  }
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        {lights.length === 1
          ? t('1 light in the selection.')
          : kelvins.length > 1
            ? t('All {n} lights in the selection, now at different color temperatures.', { n: lights.length })
            : t('All {n} lights in the selection.', { n: lights.length })}
      </p>
      <KelvinPicker
        value={kelvins.length === 1 ? kelvins[0] : null}
        fallback={kelvins[0]}
        onChange={(k) => apply((l) => withKelvin(l, k))}
        onLive={(k) => apply((l) => withKelvin(l, k), true)}
        onDone={drag.done}
      />
      <div className="space-y-2">
        <div className="flex justify-between text-sm">
          <span className="text-muted-foreground">{t('Brightness')}</span>
          <span className="tabular-nums">{same ? `${Math.round(levels[0] * 100)}%` : 'Mixed'}</span>
        </div>
        <Slider
          min={0.1}
          max={1}
          step={0.05}
          value={[same ? levels[0] : average]}
          onValueChange={([v]) => apply((l) => ({ ...l, brightness: v }), true)}
          onValueCommit={drag.done}
          aria-label={t('Brightness of all of them')}
        />
      </div>
    </div>
  )
}

export function LightSection({ sym, units }: { sym: PlanSymbol; units: Units }) {
  const floor = useFloor()
  const def = SYMBOL_MAP.get(sym.type)
  const light = sym.light ?? { color: 'warm', brightness: 1 }
  const switches = switchesFor(floor, sym.id)
  // Its own room's switches first, then the others', room by room.
  const own = lightRoom(sym, floor.rooms)
  const groups = switchesByRoom(floor).sort((a, b) => +(b.room?.id === own?.id) - +(a.room?.id === own?.id))
  // (A magnetic track hung on wires, too.)
  const hangs = def?.fixture === 'pendant' || def?.fixture === 'linear-pendant' || def?.fixture === 'chandelier' || (def?.fixture === 'track' && sym.style === 'suspended')
  const drag = useDragEdit()
  const live = (next: LightSettings) =>
    drag.live((d) => {
      const s = draftFloor(d).symbols.find((x) => x.id === sym.id)
      if (s) s.light = next
    })
  return (
    <div className="space-y-3">
      <KelvinPicker
        value={kelvinOf(light)}
        onChange={(k) => updateSymbol(sym.id, (s) => void (s.light = withKelvin(light, k)))}
        onLive={(k) => live(withKelvin(light, k))}
        onDone={drag.done}
      />
      <div className="space-y-2">
        <div className="flex justify-between text-sm">
          <span className="text-muted-foreground">{t('Brightness')}</span>
          <span className="tabular-nums">{Math.round(light.brightness * 100)}%</span>
        </div>
        <Slider
          min={0.1}
          max={1}
          step={0.05}
          value={[light.brightness]}
          onValueChange={([v]) => live({ ...light, brightness: v })}
          onValueCommit={drag.done}
        />
      </div>
      {(hangs || def?.fixture === 'wall') && (
        <Row label={hangs ? t('Hang height') : t('Mount height')}>
          <LengthInput
            value={sym.elevation ?? def?.elevation ?? (def?.fixture === 'track' ? 220 : 170)}
            units={units}
            min={20}
            onChange={(v) => updateSymbol(sym.id, (s) => void (s.elevation = v))}
          />
        </Row>
      )}
      {def?.fixture === 'track' && <TrackModules sym={sym} units={units} />}
      <div className="space-y-1.5">
        <span className="text-sm text-muted-foreground">{t('Switched by')}</span>
        {groups.length ? (
          <>
            <p className="text-xs text-muted-foreground">
              {switches.length ? t('Click a switch to connect it or take it off.') : t('No switch turns it on yet: click the one that should.')}
            </p>
            <div className="max-h-56 space-y-2 overflow-y-auto rounded-md border p-2">
              {groups.map(({ room, switches: list }) => (
                <div key={room?.id ?? 'none'} className="space-y-1">
                  <span className="block truncate text-[11px] text-muted-foreground">
                    <bdi>{room ? room.name.trim() || t('Room') : t('Not in a room')}</bdi>
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {list.map(({ sym: sw, n, name }) => {
                      const on = switches.includes(sw)
                      const color = WIRE_COLORS[n % WIRE_COLORS.length]
                      return (
                        <button
                          key={sw.id}
                          type="button"
                          aria-pressed={on}
                          onClick={() => toggleWire(sw.id, sym.id)}
                          className={cn(
                            'flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors',
                            on ? 'text-white' : 'text-muted-foreground hover:text-foreground',
                          )}
                          style={on ? { background: color, borderColor: color } : undefined}
                        >
                          {on ? <Check className="size-3" /> : <span className="size-2 rounded-full" style={{ background: color }} />}
                          <bdi>{name || t('Switch {n}', { n: n + 1 })}</bdi>
                        </button>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
          </>
        ) : (
          <p className="text-xs text-muted-foreground">{t('Add a light switch from the Library to control this light.')}</p>
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Switches

export function SwitchSection({ sym }: { sym: PlanSymbol }) {
  const floor = useFloor()
  const byId = new Map(floor.symbols.map((s) => [s.id, s]))
  const lights = (sym.controls ?? []).map((id) => byId.get(id)).filter((s): s is PlanSymbol => !!s)
  const wiring = useEditor((s) => s.tool === 'wire' && s.wireSwitch === sym.id)
  // The lights round it to pick from (fixtures, and the LEDs in niches, cabinets and mirrors): its room's, and those of
  // the rooms open to it.
  const here = switchRoom(sym, floor.rooms)
  const near = new Set(here && connectedRooms(here, floor.rooms).map((r) => r.id))
  const [picking, setPicking] = useState(false)
  const nearby = lightsByRoom(floor, floor.symbols.filter(givesLight), lightName).filter((g) => g.room && near.has(g.room.id))
  const name = (s: PlanSymbol) => (s.room ? `${lightName(s)} · ${floor.rooms.find((r) => r.id === s.room)?.name ?? t('the room')}` : lightName(s))
  const startWiring = () => {
    const st = useEditor.getState()
    st.setLayer('lighting')
    st.setTool('wire')
    st.setWireSwitch(sym.id)
    st.select({ kind: 'symbol', id: sym.id })
  }
  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <span className="text-sm text-muted-foreground">
          {lights.length === 1 ? t('Controls 1 light') : t('Controls {n} lights', { n: lights.length })}
        </span>
        {lights.length > 0 && (
          <ul className="space-y-1">
            {lights.map((l) => (
              <li key={l.id} className="flex items-center justify-between gap-2 rounded-md bg-muted/60 px-2 py-1 text-sm">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="size-2.5 shrink-0 rounded-full border border-black/10" style={{ background: lightHex(l.light) }} />
                  <span className="truncate">{name(l)}</span>
                </span>
                <Button variant="ghost" size="icon-xs" aria-label={t('Disconnect')} onClick={() => toggleWire(sym.id, l.id)}>
                  <X />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {wiring ? (
        <Button className="w-full" onClick={() => useEditor.getState().setTool('select')}>
          {t('Done connecting')}
        </Button>
      ) : (
        <Button variant="outline" className="w-full" onClick={startWiring}>
          <Cable /> {t('Connect lights')}
        </Button>
      )}
      {wiring && <p className="text-xs text-muted-foreground">{t('Click lights on the plan to connect or disconnect them.')}</p>}
      {nearby.length > 0 && (
        <div className="rounded-lg border">
          <button type="button" aria-expanded={picking} onClick={() => setPicking(!picking)} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-sm hover:text-foreground/80">
            <ChevronDown className={cn('size-4 shrink-0 text-muted-foreground transition-transform duration-250', !picking && '-rotate-90 rtl:rotate-90')} />
            {t('Pick from the lights here')}
          </button>
          <Fold open={picking}>
            <div className="space-y-2 border-t p-2">
              {nearby.map(({ room, lights: list }) => (
                <div key={room!.id} className="space-y-0.5">
                  {nearby.length > 1 && (
                    <span className="block truncate text-[11px] text-muted-foreground">
                      <bdi>{room!.name.trim() || t('Room')}</bdi>
                    </span>
                  )}
                  {list.map(({ sym: l, name }) => (
                    <label key={l.id} className="flex items-center gap-2 rounded-md px-1 py-1 text-sm hover:bg-muted/60">
                      <span className="size-2.5 shrink-0 rounded-full border border-black/10" style={{ background: lightHex(l.light) }} />
                      <span className="min-w-0 flex-1 truncate" title={name}>
                        <bdi>{name}</bdi>
                      </span>
                      <Switch size="sm" checked={!!sym.controls?.includes(l.id)} onCheckedChange={() => toggleWire(sym.id, l.id)} aria-label={name} />
                    </label>
                  ))}
                </div>
              ))}
            </div>
          </Fold>
        </div>
      )}
    </div>
  )
}
