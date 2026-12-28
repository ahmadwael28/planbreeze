import { t, tc } from '@/i18n'
import { Fragment, useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignHorizontalDistributeCenter,
  AlignHorizontalJustifyCenter,
  AlignHorizontalSpaceAround,
  AlignVerticalDistributeCenter,
  AlignVerticalSpaceAround,
  ArrowRight,
  ArrowUpToLine,
  Bath,
  Blinds,
  BrickWall,
  Calculator,
  CircleHelp,
  ClipboardCopy,
  Columns2,
  Columns4,
  Copy,
  DoorOpen,
  FlipHorizontal2,
  FlipVertical2,
  FolderOpen,
  Frame,
  Grid2x2,
  GripHorizontal,
  Group,
  House,
  ImageIcon,
  ImageOff,
  Layers,
  LampCeiling,
  Lightbulb,
  Link2Off,
  Lock,
  Merge,
  Move,
  MoveHorizontal,
  Paintbrush,
  Palette,
  PanelBottom,
  PanelTop,
  Rows2,
  PersonStanding,
  RotateCw,
  Ruler,
  Scissors,
  ShowerHead,
  SlidersHorizontal,
  Sofa,
  Sparkles,
  Spline,
  SplitSquareHorizontal,
  SquareDashed,
  ToggleRight,
  Toilet,
  Trash2,
  Ungroup,
  Video,
  WashingMachine,
} from 'lucide-react'
import { toast } from 'sonner'
import { arrange, arrangeable, layoutOf, spacingOf, wouldMove } from '@/model/arrange'
import type { Unit } from '@/model/arrange'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { startTour } from '@/components/tour'
import { ROOM_USES } from '@/model/design'
import { redesignRoom, useDesign } from '@/store/design'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { usePlanTheme } from '@/hooks/use-plan-theme'
import { cn } from '@/lib/utils'
import { area, dist, dot, normalize, perimeter, pointInPolygon, sub } from '@/model/geometry'
import { wallBehind } from '@/model/walls'
import { alcoveFit, wallColumns, wallSign } from '@/model/developed'
import { CEILING_STYLES, ceilingHeightAt, kelvinName, kelvinOf, pruneControls, switchesFor, TRACK_HANG } from '@/model/lighting'
import { FINISHES } from '@/model/finishes'
import { beamFinish, vanityClear } from '@/model/built'
import { roomSurfaces } from '@/model/takeoff'
import { finishLabel, useTakeoff } from '@/hooks/use-takeoff'
import { DEFAULT_RAILING, isCovered, isOpen, isOutdoor, keepBack, ledgeNear, linedUp, OUTDOOR, RAILING_THICKNESS, ROOM_COLORS, roomOuter, setWallLength, symbolPose } from '@/model/project'
import { wallAcross } from '@/model/divide'
import { beamSpan } from '@/model/beams'
import { ALCOVE_SILL, alcoveOpenings, stoneSill, CABINETS, curtainLayers, frameOf, givesLight, hasGlass, LEDGE_HEIGHT, LEDGE_RANGE, ledgeHeight, NICHES, SKIN_TONES, TANK_BOX, TANK_BOX_RANGE, tankBoxDepth, vanityLight, vanitySinks, vanityUnderlit, WASHER_BAY, STYLES, styleOf, SYMBOL_MAP, tvInches, tvSize, WORKTOPS, worktopOf, hasWorktop } from '@/model/symbols'
import { chooseBasin, tiledBasin, vanityBasin } from '@/model/vanity'
import { doorFit, panelOver, POCKET_WALL, pocketRoom, SLATTED_DOORS, slatsSummary, WOOD_DOORS } from '@/model/doors'
import { DoorSlats } from './DoorSlats'
import { builtInLight } from './lightNames'
import { toiletCabinetSummary } from '@/model/toilet'
import { BATH_SHELF } from '@/model/bathShelf'
import { BEDS } from '@/model/bedside'
import { HAS_FITTINGS } from '@/model/fittings'
import { HEATER } from '@/model/heater'
import { mirrorPlace, WALL_MIRROR } from '@/model/mirrors'
import { DRESSING, FITTED, keepCorner, MEDIA } from '@/model/fitted'
import { PANEL } from '@/model/panelling'
import { ToiletCabinet } from './ToiletCabinet'
import { CEILING_CABINET, upperCabinets } from '@/model/stacking'
import { setCorner, UPPER_CORNER, washerCabinetHeight } from '@/model/cabinets'
import type { FrameColor } from '@/model/symbols'
import { formatArea, formatLength } from '@/model/units'
import { PERSON, PERSON_PRESETS, personLook, personSupport, POSE_NAMES } from '@/model/people'
import type { Dimension, Floor, ItemRef, OutdoorKind, PlanSymbol, Project, RailingStyle, Room, RoomUse, SavedView, Surface, Units } from '@/model/types'
import {
  arrangeSelection,
  autoDimension,
  addBeamAlong,
  beamAlong,
  ceilingJoined,
  centerSelection,
  closeWall,
  convertColumns,
  joinRooms,
  openWall,
  pushSelection,
  roomsAcross,
  setCeilingJoined,
  placeBehindSofa,
  updatePerson,
  copiedNote,
  copySelection,
  rotateSelection,
  selectionBox,
  currentFloor,
  deleteSelection,
  groupSelection,
  draftFloor,
  duplicateSelection,
  extraCorners,
  removeVertices,
  renameRoom,
  splitWall,
  useEditor,
  useFloor,
  useSelectedRoom,
  useSelectedSymbol,
} from '@/store/editor'
import { boxGaps, centeredPosition, openSides, wallGaps } from '@/model/guides'
import type { Side } from '@/model/guides'
import { BACK_TO_WALL, backToNearestWall, pushedTo, sideGaps } from '@/model/magnet'
import { isRound, resized, sizeRule } from '@/model/sizes'
import type { Dim } from '@/model/sizes'
import { useUi } from '@/store/ui'
import { LengthInput, NumberInput, TextInput } from './LengthInput'
import { RoomSurfaces } from './Surfaces'
import { HeaderAction, Inspector, Panel } from './Inspector'
import { CeilingSection, GroupLightSection, GrooveLightWalls, HiddenLightControls, LightSection, SwitchSection } from './LightingProps'
import { DressingPanels, FittedLook, FittedLooks, fittedLookSummary, FittedSize, MediaLines, mediaLightSummary, MediaPanels } from './FittedProps'
import { mirrorName } from './MirrorShapes'
import { CutCorner, cutSaid, dividedSaid, Fittings, fittingsSaid, HeaterLitres, heaterSaid, HeaterUnderCeiling, mirrorFrameName, MirrorLook, MirrorPlace, VanityRail, vanityRailSummary, WallMirrorLight, wallMirrorLit, WindowDivided, WindowGlass, windowGlassSaid } from './BathProps'
import { PanelLayout, panelLightSummary, PanelLines, PanelLook, panelLookSummary, PanelSize } from './PanelProps'
import { BedFrame, BedHeadPanel, bedLookSummary, NightLook, NightLooks, nightLookSummary } from './BedsideProps'
import { SpotBeam, SpotInside, SpotSize, spotSizeSummary, spotSummary, SpotType } from './SpotProps'
import { insideOf, isRecessed, SPOT_INSIDES, spotOf } from '@/model/spots'
import { Choice } from './Choice'
import { ColorInput } from './ColorInput'
import { CORNER_SHOWERS, cutLine, doorRun, doorsOf, fittingPlace, HEAD_FACE, headOf, headPoint, RAIN_LOWEST, rainDrop, showerFittings, showerGlass, showerRuns, NEO, startsLeft, wayIn } from '@/model/shower'
import type { WallPlace, WallPoint } from '@/model/shower'
import { CeilingColor, FloorSection, WallsSection } from './FinishProps'
import { worktopSwatch } from './swatches'
import { skirtingOf } from '@/model/skirting'
import { hasThreshold } from '@/model/thresholds'
import { SkirtingSection, skirtingSummary, ThresholdSection, thresholdSummary } from './TrimProps'

function Field({ label, children }: { label: string; children: (id: string) => ReactNode }) {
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

function Stats({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 rounded-lg bg-muted/60 px-3 py-2.5 text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="text-end font-medium tabular-nums">{v}</dd>
        </div>
      ))}
    </dl>
  )
}

function updateRoom(id: string, recipe: (r: Room) => void) {
  useEditor.getState().commit((d) => {
    const r = draftFloor(d).rooms.find((x) => x.id === id)
    if (r) recipe(r)
  })
}

/** The worktop of a kitchen unit (or island, or a vanity's stone top), and putting the same on every one in its room. */
function WorktopPicker({ sym, label }: { sym: PlanSymbol; label?: string }) {
  const floor = useFloor()
  const current = worktopOf(sym)
  const room = floor.rooms.find((r) => pointInPolygon(sym, r.points))
  const others = room ? floor.symbols.filter((s) => s.id !== sym.id && hasWorktop(s) && pointInPolygon(s, room.points) && worktopOf(s).id !== current.id) : []
  const ring = 'ring-2 ring-primary ring-offset-2 ring-offset-background'
  return (
    <>
      <Field label={label ?? t('Worktop')}>
        {(id) => (
          <div id={id} className="flex flex-wrap items-center gap-1.5 py-1">
            {WORKTOPS.map((w) => (
              <button
                key={w.id}
                type="button"
                title={t(w.name)}
                aria-label={t(w.name)}
                aria-pressed={w.id === current.id}
                onClick={() => updateSymbol(sym.id, (s) => void (s.top = w.id))}
                className={cn('size-6 rounded-md border shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-ring', w.id === current.id && ring)}
                style={{ background: worktopSwatch(w) }}
              />
            ))}
          </div>
        )}
      </Field>
      <div className="flex flex-wrap items-center gap-x-2 ps-[112px] text-xs text-muted-foreground">
        {t(current.name)}
        {room && others.length > 0 && (
          <Button
            variant="link"
            size="sm"
            className="h-auto max-w-full min-w-0 shrink px-0 text-start text-xs whitespace-normal"
            onClick={() =>
              useEditor.getState().commit((d) => {
                const ids = new Set(others.map((s) => s.id))
                for (const s of draftFloor(d).symbols) if (ids.has(s.id)) s.top = current.id
              })
            }
          >
            {t('Use it for every worktop in {room}', { room: room.name })}
          </Button>
        )}
      </div>
    </>
  )
}

const TV_SIZES = [43, 50, 55, 65, 75, 85]

/** A TV's screen size in inches (its diagonal): setting it sets its width and height. */
function TvSize({ sym }: { sym: PlanSymbol }) {
  const inches = tvInches(sym.width)
  const set = (v: number) => {
    const n = Math.min(110, Math.max(22, Math.round(v)))
    if (n !== Math.round(v)) toast(t('TVs here go from 22″ to 110″'))
    updateSymbol(sym.id, (s) => void Object.assign(s, tvSize(n)))
  }
  return (
    <>
      <Field label={t('Screen size')}>{(id) => <NumberInput id={id} value={inches} step={1} suffix="″" onChange={set} />}</Field>
      <div className="flex flex-wrap gap-1 ps-[112px]">
        {TV_SIZES.map((n) => (
          <Button key={n} variant={n === inches ? 'secondary' : 'outline'} size="xs" className="tabular-nums" onClick={() => set(n)}>
            {n}″
          </Button>
        ))}
      </div>
    </>
  )
}

/** Kept as it is (where it is) when rooms are designed. */
function KeepSwitch({ checked, onChange }: { checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="flex items-center justify-between gap-2 text-sm">
      <span className="flex items-center gap-1.5">
        <Lock className="size-3.5 text-muted-foreground" /> {t('Keep when designing')}
      </span>
      <Switch size="sm" checked={checked} onCheckedChange={onChange} />
    </label>
  )
}

/** What a room is for, and a design suggested for it (the next idea each time). */
function RoomUseControls({ room }: { room: Room }) {
  const tried = useDesign((s) => room.id in s.variants)
  return (
    <>
      <Field label={t('Used as')}>
        {(id) => (
          <Select value={room.use ?? 'none'} onValueChange={(v) => updateRoom(room.id, (r) => void (v === 'none' ? delete r.use : (r.use = v as RoomUse)))}>
            <SelectTrigger id={id} size="sm" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">{t('Not set')}</SelectItem>
              {ROOM_USES.filter((u) => u.id !== 'balcony').map((u) => (
                <SelectItem key={u.id} value={u.id}>
                  {t(u.name)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      <Button variant="outline" size="sm" className="w-full" onClick={() => redesignRoom(room.id)}>
        <Sparkles className="text-primary" /> {tried ? t('Another idea') : t('Suggest a design')}
      </Button>
    </>
  )
}

/** Dividing a room in two with no wall between the parts (one space, two rooms), or joining such rooms back into one. */
function OpenSpaceControls({ room }: { room: Room }) {
  const floor = useFloor()
  const across = roomsAcross(room, floor.rooms)
  const names = across.map((r) => r.name).join(t(' and '))
  return (
    <div className="space-y-2">
      {across.length > 0 && (
        <p className="text-xs leading-relaxed text-muted-foreground">
          {t('Open to {names}, with no wall between: one space, but each has its own floor, ceiling and lights.', { names })}
        </p>
      )}
      {across.map((r) => {
        const joined = ceilingJoined(room, r)
        return (
          <div key={r.id} className="space-y-2">
            <label className="flex items-start justify-between gap-3 text-sm">
              <span className="min-w-0">
                <span className="block">{t('One ceiling with {room}', { room: r.name })}</span>
                <span className="block text-xs leading-relaxed text-muted-foreground">
                  {joined
                    ? t('The gypsum runs on across the line where the two are level (a step where they’re not).')
                    : t('Each room’s gypsum stops at the line, with its own band along it.')}
                </span>
              </span>
              <Switch size="sm" checked={joined} onCheckedChange={(on) => setCeilingJoined(room.id, r.id, on)} />
            </label>
            {!beamAlong(floor, room, r) && (
              <Button variant="outline" size="sm" className="w-full" onClick={() => addBeamAlong(room.id, r.id)}>
                <MoveHorizontal /> {t('A beam along the line')}
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              className="w-full"
              onClick={() => {
                if (!joinRooms(room.id, r.id)) toast(t("These two can't be joined into one room"), { description: t('They need to make one piece together.') })
              }}
            >
              <Merge /> {t('Join with {room}', { room: r.name })}
            </Button>
          </div>
        )
      })}
      <Button
        variant="outline"
        size="sm"
        className="w-full"
        onClick={() => {
          useEditor.getState().setTool('divide')
          toast(t('Click a wall where the line between the two rooms starts'), { description: t('Then across the room, where it ends.') })
        }}
      >
        <Scissors /> {t('Divide into two rooms')}
      </Button>
    </div>
  )
}

/** With no ceiling over it, a balcony has no gypsum, no gaps or pockets in it, and no light hidden in them. */
function openToSky(floor: Floor, room: Room) {
  room.ceiling = undefined
  room.shadowGaps = undefined
  room.curtainPockets = undefined
  floor.symbols = floor.symbols.filter((s) => s.room !== room.id)
  pruneControls(floor)
}

/**
 * A room's properties: the room itself (its name, what it's for, how it's open to the next one), its floor, its walls'
 * finishes, its ceiling (the gypsum, the hidden strip, curtain pockets, shadow gaps), its walls and corners, and the
 * surfaces to finish; each a panel (see Inspector).
 */
function RoomProps({ room, units }: { room: Room; units: Units }) {
  const floor = useFloor()
  const theme = usePlanTheme()
  const selection = useEditor((s) => s.selection)
  const images = useEditor((s) => s.project.images)
  // Corners picked on the plan (Shift + click for several), and the wall picked there.
  const picked = selection?.kind === 'room' ? (selection.vertices ?? (selection.vertex !== undefined ? [selection.vertex] : [])) : []
  const pickedWall = selection?.kind === 'room' ? selection.edge : undefined
  const extra = extraCorners(room)
  const setHoverWall = useUi((s) => s.setHoverWall)
  // The wall picked on the plan: brought into view in the list.
  useEffect(() => {
    if (pickedWall !== undefined) document.querySelector(`[data-wall-row="${pickedWall}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [pickedWall])
  useEffect(() => () => setHoverWall(null), [setHoverWall])
  const a = area(room.points)
  const balcony = isOutdoor(room)
  const defaultWall = useEditor((s) => s.project.defaultWallThickness)
  const parts = useTakeoff()
  const surfaces = roomSurfaces(parts, room.id)
  const setKind = (kind: OutdoorKind | null) =>
    useEditor.getState().commit((d) => {
      const f = draftFloor(d)
      const r = f.rooms.find((x) => x.id === room.id)
      if (!r) return
      if (kind) {
        if (r.kind !== kind) r.railing = { ...OUTDOOR[kind].railing }
        r.kind = kind
        r.wallThickness = RAILING_THICKNESS
        r.openEdges = undefined
        delete r.covered
        if (!isCovered(r)) openToSky(f, r)
      } else {
        r.kind = undefined
        delete r.covered
        r.wallThickness = defaultWall
      }
    })
  // (A balcony has a ceiling, the slab over it, to finish and light; one open to the sky hasn't.)
  const covered = isCovered(room)
  const setCovered = (on: boolean) =>
    useEditor.getState().commit((d) => {
      const f = draftFloor(d)
      const r = f.rooms.find((x) => x.id === room.id)
      if (!r) return
      r.covered = on
      if (!on) openToSky(f, r)
    })
  const use = ROOM_USES.find((u) => u.id === room.use)
  const finish = (s: Surface | undefined, place: 'floor' | 'wall') => {
    if (!s) return t('None yet')
    const f = finishLabel(s, place, images)
    return `${f.name} · ${f.detail}`
  }
  const wallFinish = room.walls
    ? FINISHES[room.walls.finish].kind === 'tile' && room.walls.height
      ? `${finish(room.walls, 'wall')} · ${t('to {height}', { height: formatLength(room.walls.height, units) })}`
      : finish(room.walls, 'wall')
    : t('Plain white')
  const c = room.ceiling
  const cove = floor.symbols.some((s) => s.room === room.id && s.type === 'cove-light')
  const walls = (n?: number[]) => (n?.length ? (n.length === 1 ? t('1 wall') : t('{n} walls', { n: n.length })) : t('None'))
  return (
    <Inspector
      item={room.id}
      icon={House}
      title={room.name || t('Room')}
      kind={<Badge variant="secondary">{room.kind ? t(OUTDOOR[room.kind].name) : t('Room')}</Badge>}
      actions={<ItemActions />}
    >
      <Panel id="room" icon={House} title={room.kind ? t(OUTDOOR[room.kind].name) : t('Room')} summary={[use ? t(use.name) : undefined, formatArea(a, units)].filter(Boolean).join(' · ')} open>
        <Field label={t('Name')}>{(id) => <TextInput id={id} value={room.name} onChange={(v) => renameRoom(room.id, v)} />}</Field>
        <Choice
          label={t('Type')}
          value={room.kind ?? 'room'}
          onChange={(v) => setKind(v === 'room' ? null : v)}
          options={[
            { value: 'room', label: t('Room') },
            { value: 'balcony', label: t('Balcony') },
            { value: 'terrace', label: t('Terrace') },
          ]}
        />
        {!balcony && <RoomUseControls room={room} />}
        {!balcony && <OpenSpaceControls room={room} />}
        {balcony && (
          <>
            <Field label={t('Railing')}>
              {() => (
                <Select
                  value={room.railing?.style ?? DEFAULT_RAILING.style}
                  onValueChange={(v) =>
                    updateRoom(room.id, (r) => {
                      r.railing = { ...(r.railing ?? DEFAULT_RAILING), style: v as RailingStyle }
                      // A parapet is a wall; railings are slim.
                      if (v === 'solid' && r.wallThickness < 10) r.wallThickness = 15
                      if (v !== 'solid' && r.wallThickness >= 10) r.wallThickness = RAILING_THICKNESS
                    })
                  }
                >
                  <SelectTrigger size="sm" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="glass">{t('Glass panels')}</SelectItem>
                    <SelectItem value="metal">{t('Metal balusters')}</SelectItem>
                    <SelectItem value="solid">{t('Solid wall (parapet)')}</SelectItem>
                    <SelectItem value="none">{t('No railing')}</SelectItem>
                  </SelectContent>
                </Select>
              )}
            </Field>
            {room.railing?.style !== 'none' && (
              <Field label={t('Railing height')}>
                {(id) => (
                  <LengthInput
                    id={id}
                    value={room.railing?.height ?? DEFAULT_RAILING.height}
                    units={units}
                    min={30}
                    onChange={(v) => updateRoom(room.id, (r) => void (r.railing = { ...(r.railing ?? DEFAULT_RAILING), height: v }))}
                  />
                )}
              </Field>
            )}
            <p className="text-xs text-muted-foreground">{t("There's no railing where it meets the house. Put a door in the house wall to step out onto it.")}</p>
            <label className="flex items-center justify-between gap-2 text-sm">
              <span>{t('Ceiling over it')}</span>
              <Switch size="sm" checked={covered} onCheckedChange={setCovered} />
            </label>
            <p className="text-xs text-muted-foreground">
              {covered
                ? t('The slab of the balcony above (or a roof): paint it, give it a gypsum ceiling, hang lights from it.')
                : t('Open to the sky. With a ceiling over it, it can be painted, and lights hung from it.')}
            </p>
          </>
        )}
        <Stats
          rows={[
            [t('Area'), formatArea(a, units)],
            [t('Perimeter'), formatLength(perimeter(room.points), units)],
            ...(balcony ? [] : [[t('Wall area'), formatArea(area(roomOuter(room)) - a, units)] as [string, string]]),
          ]}
        />
      </Panel>

      <Panel id="room-floor" icon={Grid2x2} title={t('Floor')} summary={finish(room.floor, 'floor')}>
        <FloorSection room={room} units={units} />
        <Field label={room.floor ? t('Plan color') : t('Floor color')}>
          {() => (
            <div className="flex flex-wrap gap-1.5">
              {ROOM_COLORS.map((col) => (
                <button
                  key={col}
                  className={cn('size-6 rounded-full border border-foreground/15 transition-transform hover:scale-110', room.color === col && 'ring-2 ring-primary ring-offset-2 ring-offset-background')}
                  style={{ background: theme.tint(col) }}
                  onClick={() => updateRoom(room.id, (r) => void (r.color = col))}
                  aria-label={t('Color {c}', { c: col })}
                />
              ))}
            </div>
          )}
        </Field>
      </Panel>

      {!balcony && (
        <Panel id="room-walls" icon={Paintbrush} title={t('Wall finishes')} summary={room.wallFinishes?.some(Boolean) ? `${wallFinish} · ${t('some walls their own')}` : wallFinish}>
          <WallsSection room={room} units={units} />
        </Panel>
      )}

      <Panel id="room-skirting" icon={PanelBottom} title={t('Skirting')} summary={skirtingSummary(skirtingOf(room, floor), units)}>
        <SkirtingSection room={room} units={units} />
      </Panel>

      {covered && (
        <>
          <Panel
            id="room-ceiling"
            icon={PanelTop}
            title={t('Gypsum ceiling')}
            summary={[
              c ? `${t(CEILING_STYLES[c.style].name)} · ${t('{drop} drop', { drop: formatLength(c.drop, units) })}` : t('None'),
              room.ceilingColor ? t(FINISHES.paint.colors.find((x) => x.hex.toLowerCase() === room.ceilingColor!.toLowerCase())?.name ?? 'Custom color') : undefined,
            ]
              .filter(Boolean)
              .join(' · ')}
          >
            <CeilingSection room={room} units={units} part="style" />
            <CeilingColor room={room} />
          </Panel>
          <Panel id="room-strip" icon={Lightbulb} title={t('Hidden LED strip')} summary={cove ? t('On') : t('None')}>
            <CeilingSection room={room} units={units} part="strip" />
          </Panel>
          <Panel id="room-pockets" icon={Blinds} title={t('Curtain pockets')} summary={walls(room.curtainPockets)}>
            <CeilingSection room={room} units={units} part="pockets" />
          </Panel>
          <Panel id="room-gaps" icon={SquareDashed} title={t('Shadow gaps')} summary={walls(room.shadowGaps)}>
            <CeilingSection room={room} units={units} part="gaps" />
          </Panel>
        </>
      )}

      <Panel
        id="room-shape"
        icon={Spline}
        title={t('Walls and corners')}
        summary={`${t('{n} walls', { n: room.points.length })} · ${balcony ? t('{thickness} railing', { thickness: formatLength(room.wallThickness, units) }) : t('{thickness} thick', { thickness: formatLength(room.wallThickness, units) })}`}
        reveal={pickedWall !== undefined || picked.length > 0 ? `${pickedWall}|${picked.join(',')}` : undefined}
      >
        <Field label={balcony ? t('Railing thickness') : t('Wall thickness')}>
          {(id) => <LengthInput id={id} value={room.wallThickness} units={units} min={1} onChange={(v) => updateRoom(room.id, (r) => void (r.wallThickness = v))} />}
        </Field>
        <ol className="space-y-1">
          {room.points.map((p, i) => {
            const q = room.points[(i + 1) % room.points.length]
            const open = isOpen(room, i)
            // A room drawn next to it, with a wall between: the wall can come out.
            const next = !open && !balcony ? wallAcross(room, i, floor.rooms) : null
            return (
              <li
                key={i}
                data-wall-row={i}
                onMouseEnter={() => setHoverWall({ roomId: room.id, edge: i })}
                onMouseLeave={() => setHoverWall(null)}
                className={cn('grid grid-cols-[64px_1fr_auto] items-center gap-1.5 rounded-md px-1 py-0.5', pickedWall === i && 'bg-primary/10 ring-1 ring-primary/40')}
              >
                <button
                  type="button"
                  className={cn('flex items-center gap-1.5 text-start text-sm text-muted-foreground', open && 'italic')}
                  title={open ? t('No wall: open to the next room') : t('Show it on the plan')}
                  onClick={() => useEditor.getState().select({ kind: 'room', id: room.id, edge: i })}
                >
                  <span
                    className={cn(
                      'grid size-5 shrink-0 place-items-center rounded-full border border-primary text-[10px] font-bold tabular-nums',
                      pickedWall === i ? 'bg-primary text-primary-foreground' : 'text-primary',
                    )}
                  >
                    {i + 1}
                  </span>
                  {open ? t('Open') : t('Wall')}
                </button>
                <LengthInput value={dist(p, q)} units={units} onChange={(v) => updateRoom(room.id, (r) => void (r.points = setWallLength(r.points, i, v)))} />
                <span className="flex">
                  {open && (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button variant="ghost" size="icon-sm" onClick={() => closeWall(room.id, i)} aria-label={t('Build a wall here')}>
                          <BrickWall />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent side="left">{t('Open to the next room: build a wall here instead')}</TooltipContent>
                    </Tooltip>
                  )}
                  {next && (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={t('Open up to {room}', { room: next.room.name })}
                          onClick={() => {
                            const gone = openWall(room.id, i)
                            const opened = t('Opened up to {room}', { room: next.room.name })
                            if (gone > 0)
                              toast(opened, {
                                description: gone === 1 ? t('The door in that wall went with it.') : t('The {n} doors and windows in that wall went with it.', { n: gone }),
                              })
                            else if (gone === 0) toast(opened, { description: t('No wall between them now: each keeps its own floor, ceiling and lights.') })
                          }}
                        >
                          <DoorOpen />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent side="left">{t('Take this wall away: open up to {room}', { room: next.room.name })}</TooltipContent>
                    </Tooltip>
                  )}
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button variant="ghost" size="icon-sm" onClick={() => splitWall(room.id, i)} aria-label={t('Split wall')}>
                        <SplitSquareHorizontal />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent side="left">{t('Split wall (add a corner)')}</TooltipContent>
                  </Tooltip>
                </span>
              </li>
            )
          })}
        </ol>
        {(picked.length > 0 || extra.length > 0) && (
          <div className="flex flex-wrap gap-2">
            {picked.length > 0 && (
              <Button variant="outline" size="sm" disabled={room.points.length - picked.length < 3} onClick={() => removeVertices(room.id, picked)}>
                <Trash2 /> {picked.length === 1 ? t('Remove corner {n}', { n: picked[0] + 1 }) : t('Remove {n} corners', { n: picked.length })}
              </Button>
            )}
            {extra.length > 0 && (
              <Button variant="outline" size="sm" onClick={() => removeVertices(room.id, extra)} title={t('Corners on a straight wall, or right on top of another, as detection can leave them')}>
                <Spline /> {extra.length === 1 ? t('Remove 1 extra corner') : t('Remove {n} extra corners', { n: extra.length })}
              </Button>
            )}
          </div>
        )}
        <p className="text-xs leading-relaxed text-muted-foreground">
          {t('Drag corners to reshape and the wall handles to move walls. Double-click a wall to add a corner there. Shift + click corners to pick several: drag them together, or press Delete to remove them.')}
        </p>
      </Panel>

      <Panel
        id="room-surfaces"
        icon={Calculator}
        title={t('Surfaces to finish')}
        summary={
          balcony
            ? [`${t('Floor')} ${formatArea(surfaces.floor, units)}`, covered ? `${t('Ceiling')} ${formatArea(surfaces.ceiling, units)}` : ''].filter(Boolean).join(' · ')
            : [
                `${t('Floor')} ${formatArea(surfaces.floor, units)}`,
                `${t('Walls')} ${formatArea(surfaces.walls, units)}`,
                `${t('Ceiling')} ${formatArea(surfaces.ceiling, units)}`,
                surfaces.stone > 0.5 ? `${t('Stone')} ${formatArea(surfaces.stone, units)}` : '',
              ]
                .filter(Boolean)
                .join(' · ')
        }
      >
        <RoomSurfaces room={room} units={units} />
      </Panel>
    </Inspector>
  )
}

function updateSymbol(id: string, recipe: (s: PlanSymbol) => void) {
  useEditor.getState().commit((d) => {
    const s = draftFloor(d).symbols.find((x) => x.id === id)
    if (s) recipe(s)
  })
}

function CoveProps({ sym, units }: { sym: PlanSymbol; units: Units }) {
  const floor = useFloor()
  const room = floor.rooms.find((r) => r.id === sym.room)
  const gap = sym.type === 'gap-light'
  const groove = gap || sym.type === 'pocket-light'
  const where = groove
    ? gap
      ? t("An LED strip in the shadow gap of {room}, washing the walls below. The room's ceiling settings choose the walls with a gap; here, which of them have light.", { room: room?.name ?? t('the room') })
      : t("An LED strip in the curtain pocket of {room}, lighting the curtains. The room's ceiling settings choose the walls with a pocket; here, which of them have light.", { room: room?.name ?? t('the room') })
    : t(
        room?.ceiling?.style === 'cove'
          ? 'An LED strip hidden around the ceiling of {room}, inside the cove, washing the ceiling with light.'
          : room?.ceiling?.style === 'floating'
            ? 'An LED strip hidden around the ceiling of {room}, on top of the floating panel, lighting the ceiling around it.'
            : sym.cove?.at === 'inner' && room && (room.ceiling?.style === 'tray' || room.ceiling?.style === 'stepped')
              ? 'An LED strip hidden around the ceiling of {room}, inside the tray, lighting its raised middle.'
              : 'An LED strip hidden around the ceiling of {room}, along the walls just below the ceiling.',
        { room: room?.name ?? t('the room') },
      )
  return (
    <Inspector
      item={sym.id}
      icon={Lightbulb}
      title={gap ? t('Shadow gap light') : groove ? t('Curtain pocket light') : t('Cove / hidden light')}
      kind={room && <Badge variant="secondary">{room.name}</Badge>}
      actions={
        <HeaderAction label={t('Delete')} onClick={deleteSelection} danger>
          <Trash2 />
        </HeaderAction>
      }
    >
      <Panel id="strip-where" icon={Spline} title={t('Where it runs')} summary={where} open>
        <p className="text-sm text-muted-foreground">{where}</p>
        {room && (groove ? <GrooveLightWalls room={room} sym={sym} units={units} /> : <HiddenLightControls room={room} sym={sym} units={units} />)}
      </Panel>
      <Panel id="light" icon={Lightbulb} title={tc('section', 'Light')} summary={lightSummary(sym)} open>
        <LightSection sym={sym} units={units} />
      </Panel>
    </Inspector>
  )
}

function DimensionProps({ dim, units }: { dim: Dimension; units: Units }) {
  return (
    <Inspector
      item={dim.id}
      icon={Ruler}
      title={t('Dimension')}
      actions={
        <HeaderAction label={t('Delete')} onClick={deleteSelection} danger>
          <Trash2 />
        </HeaderAction>
      }
    >
      <Panel id="dimension" icon={Ruler} title={t('Dimension')} summary={formatLength(dist(dim.a, dim.b), units)} open>
        <Stats rows={[[t('Length'), formatLength(dist(dim.a, dim.b), units)]]} />
        <Field label={t('Distance out')}>
          {(id) => (
            <LengthInput
              id={id}
              value={Math.abs(dim.offset)}
              units={units}
              min={0}
              onChange={(v) =>
                useEditor.getState().commit((d) => {
                  const x = draftFloor(d).dimensions?.find((y) => y.id === dim.id)
                  if (x) x.offset = Math.sign(x.offset || 1) * v
                })
              }
            />
          )}
        </Field>
        <p className="text-xs text-muted-foreground">{t('Drag the line to move it, or drag its end points onto other corners.')}</p>
      </Panel>
    </Inspector>
  )
}

/** Several items selected: what they are, and what can be done with all of them. */
/** Curtains and blinds: the fabric, a sheer behind, and how far open (one undo step per drag). */
function FabricControls({ sym }: { sym: PlanSymbol }) {
  const isBlind = sym.type === 'blind'
  const fabric = sym.fabric ?? (isBlind ? 'screen' : 'curtain')
  const open = sym.open ?? (isBlind ? 0 : 0.7)
  return (
    <>
      {isBlind ? (
        <Choice
          label={t('Fabric')}
          value={fabric}
          onChange={(v) => updateSymbol(sym.id, (s) => void (s.fabric = v))}
          options={[
            { value: 'screen', label: t('Screen') },
            { value: 'blackout', label: t('Blackout') },
          ]}
        />
      ) : (
        <Choice
          multiple
          label={t('Layers')}
          value={curtainLayers(sym)}
          // At least one layer: emptying it does nothing.
          onChange={(v) =>
            v.length > 0 &&
            updateSymbol(sym.id, (s) => {
              s.layers = v
              delete s.sheer
              delete s.fabric
            })
          }
          options={[
            { value: 'sheer', label: t('Sheer') },
            { value: 'curtain', label: t('Curtain') },
            { value: 'blackout', label: t('Blackout') },
          ]}
        >
          <p className="text-xs text-muted-foreground">{t('Any of them together, from the window out: sheer, blackout, curtain.')}</p>
        </Choice>
      )}
      {!isBlind && (
        <Choice
          label={t('Opens to')}
          value={sym.openSide ?? 'both'}
          onChange={(v) => updateSymbol(sym.id, (s) => void (s.openSide = v === 'both' ? undefined : v))}
          options={[
            { value: 'left', label: t('Left') },
            { value: 'both', label: t('Both sides') },
            { value: 'right', label: t('Right') },
          ]}
        />
      )}
      <Field label={isBlind ? t('Rolled up') : t('Open')}>
        {() => (
          <div className="flex items-center gap-3">
            <Slider
              min={0}
              max={1}
              step={0.05}
              value={[open]}
              onPointerDown={() => useEditor.getState().checkpoint()}
              onValueChange={([v]) =>
                useEditor.getState().mutate((d) => {
                  const s = draftFloor(d).symbols.find((x) => x.id === sym.id)
                  if (s) s.open = v
                })
              }
            />
            <span className="w-10 text-right text-xs tabular-nums text-muted-foreground">{Math.round(open * 100)}%</span>
          </div>
        )}
      </Field>
    </>
  )
}

/** Items with a choice of hinged or sliding doors, and which they have unless chosen. */
const DOOR_DEFAULT: Record<string, 'hinged' | 'sliding'> = {
  shower: 'hinged',
  'shower-quadrant': 'sliding',
  wardrobe: 'hinged',
  'wardrobe-corner': 'hinged',
  window: 'hinged',
  'window-wide': 'hinged',
}

/** Which sides of a shower have glass: by default the ones not against a wall, or chosen. */
/** A toilet's usual size (width, depth): standing on the floor, hung with its tank in a box, or in the wall. */
const TOILET_SIZES = { floor: [40, 65], box: [60, 74], wall: [38, 54] }

/**
 * The column on the same wall as a wall-hung toilet, near it (within a metre and a half along the wall): how deep it
 * is, to make the tank box as deep and line them up. None if there isn't one.
 */
function columnBeside(sym: PlanSymbol, floor: Floor): number | null {
  const pose = symbolPose(sym, floor.rooms)
  const at = wallBehind(pose, sym.depth, floor.rooms)
  if (!at) return null
  const a = at.room.points[at.edge]
  const b = at.room.points[(at.edge + 1) % at.room.points.length]
  const u = wallSign(at.room, at.edge) * dot(sub(pose, a), normalize(sub(b, a)))
  let best: { gap: number; depth: number } | null = null
  for (const c of wallColumns(floor, at.room, at.edge)) {
    const gap = Math.max(0, c.uL - (u + sym.width / 2), u - sym.width / 2 - c.uR)
    if (gap < 150 && (!best || gap < best.gap)) best = { gap, depth: c.depth }
  }
  return best && Math.round(best.depth * 10) / 10
}

/**
 * How a toilet's mounted: standing on the floor with its own tank, or hung on the wall with the tank concealed in a box
 * in front of the wall (half height with a shelf on top, or up to the ceiling) or in the wall itself. Each is made its
 * usual size, its back staying against the wall.
 */
function ToiletMount({ sym }: { sym: PlanSymbol }) {
  const box = sym.tankBox ?? 'ledge'
  const units = useEditor((s) => s.project.units)
  const floor = useFloor()
  const depth = tankBoxDepth(sym)
  const column = box !== 'none' ? columnBeside(sym, floor) : null
  const ledge = ledgeHeight(sym)
  const lined = linedUp(floor, sym).length
  // A higher or lower ledge: the half walls in its room lined up with it go with it.
  const setLedge = (v: number) =>
    useEditor.getState().commit((d) => {
      const f = draftFloor(d)
      const s = f.symbols.find((x) => x.id === sym.id)
      if (!s) return
      const next = Math.min(LEDGE_RANGE[1], Math.max(LEDGE_RANGE[0], Math.round(v * 10) / 10))
      for (const w of linedUp(f, s)) {
        if (w.type === 'shower') w.halfWall = next
        else w.height = next
      }
      if (next === LEDGE_HEIGHT) delete s.tankHeight
      else s.tankHeight = next
    })
  // A deeper or shallower box: the toilet as much deeper, its bowl the same, its back where it was (on the wall).
  const setDepth = (v: number) =>
    updateSymbol(sym.id, (s) => {
      const next = Math.min(TANK_BOX_RANGE[1], Math.max(TANK_BOX_RANGE[0], Math.round(v * 10) / 10))
      const total = s.depth - tankBoxDepth(s) + next
      if (next === TANK_BOX) delete s.tankDepth
      else s.tankDepth = next
      keepBack(s, total)
      s.depth = total
    })
  const reshape = (s: PlanSymbol, [w, d]: number[]) => {
    const r = (s.rotation * Math.PI) / 180
    const f = s.flipY ? -1 : 1
    const shift = (s.depth - d) / 2
    s.x += Math.sin(r) * f * shift
    s.y -= Math.cos(r) * f * shift
    s.width = w
    s.depth = d
  }
  return (
    <>
      <Choice
        label={t('Type')}
        value={sym.mount !== 'wall' ? 'floor' : sym.panOnFloor ? 'back' : 'wall'}
        onChange={(v) =>
          updateSymbol(sym.id, (s) => {
            if (v === 'floor') {
              delete s.mount
              delete s.tankBox
              delete s.panOnFloor
              reshape(s, TOILET_SIZES.floor)
              return
            }
            // Its tank concealed, the pan hung on the wall or standing on the floor against it (back to wall).
            if (s.mount !== 'wall') reshape(s, s.tankBox === 'none' ? TOILET_SIZES.wall : [TOILET_SIZES.box[0], TOILET_SIZES.wall[1] + tankBoxDepth(s)])
            s.mount = 'wall'
            if (v === 'back') s.panOnFloor = true
            else delete s.panOnFloor
          })
        }
        options={[
          { value: 'floor', label: t('With its tank') },
          { value: 'wall', label: t('Wall-hung') },
          { value: 'back', label: t('Back to wall') },
        ]}
      />
      {sym.mount === 'wall' && (
        <Choice
          label={t('Concealed tank')}
          stacked
          value={box}
          onChange={(v) =>
            updateSymbol(sym.id, (s) => {
              if (v === 'ledge') delete s.tankBox
              else s.tankBox = v
              if ((box === 'none') !== (v === 'none')) reshape(s, v === 'none' ? TOILET_SIZES.wall : [TOILET_SIZES.box[0], TOILET_SIZES.wall[1] + tankBoxDepth(s)])
            })
          }
          options={[
            { value: 'ledge', label: t('Box with a shelf') },
            { value: 'full', label: t('Box to the ceiling') },
            { value: 'none', label: t('In the wall') },
          ]}
        >
          <p className="text-xs text-muted-foreground">
            {box === 'none'
              ? t('The tank is inside the wall: only its flush plate shows.')
              : t("The box is finished like the wall behind it (its tiles, if it's tiled), and can be as wide as the wall.")}
          </p>
        </Choice>
      )}
      {sym.mount === 'wall' && box !== 'none' && (
        <>
          <Field label={t('Box depth')}>
            {(id) => <LengthInput id={id} value={depth} units={units} min={TANK_BOX_RANGE[0]} onChange={setDepth} />}
          </Field>
          {column !== null && Math.abs(column - depth) > 0.5 && (
            <Button variant="link" size="sm" className="h-auto px-0 text-xs" onClick={() => setDepth(column)}>
              {t('Make it as deep as the column beside it ({depth})', { depth: formatLength(column, units) })}
            </Button>
          )}
          {box === 'ledge' && (
            <>
              <Field label={t('Box height')}>
                {(id) => <LengthInput id={id} value={ledge} units={units} min={LEDGE_RANGE[0]} onChange={setLedge} />}
              </Field>
              {lined > 0 && <p className="text-xs text-muted-foreground">{t('The half walls lined up with it here go up and down with it.')}</p>}
            </>
          )}
        </>
      )}
    </>
  )
}

/** What each of a wooden door's styles is (see DOOR_STYLES), under its choice. */
const doorStyleHint = (style: string | undefined) =>
  style === 'recessed'
    ? t('Panels sunk between its stiles and rails, in a frame with architraves round it.')
    : style === 'flush'
      ? t('A plain flat leaf, in a frame with architraves round it.')
      : style === 'glazed'
        ? t('Glass in a wooden frame, in a frame with architraves round it.')
        : style === 'flush-frame'
          ? t('A flat leaf level with a slim frame in its finish, no architraves round it.')
          : style === 'flush-wall'
            ? t('Frameless and hidden: its leaf level with the wall, painted like it on each side.')
            : style === 'integrated'
              ? t('Frameless and hidden: its leaf clad like the wall on each side (its tiles, wallpaper or paint), or in the door’s wood slats where it has them.')
              : t('Two raised panels on each face, in a frame with architraves round it.')

/** What can be in a washer cabinet, and where. */
const WASHER_MACHINES: [string, string][] = [
  ['washer', 'Washing machine'],
  ['dryer', 'Washer and dryer'],
]
const WASHER_BAYS: [string, string][] = [
  ['open', 'In an open area'],
  ['doors', 'Behind doors'],
]

/** A washer cabinet's shapes (its `style`), with a word on each. */
const WASHER_SHAPES: [string, string, string][] = [
  ['column', 'Tall unit', 'The machines one over the other at its bottom, a cupboard over them'],
  ['side', 'Side by side', 'Two machines side by side (or one beside a cupboard), one long cupboard over them'],
  ['cupboard', 'Beside a tall cupboard', 'The machines’ column beside a tall cupboard for brooms and the ironing board'],
]

/** A washer cabinet in a line (for its panel's summary): its shape, what's in it, in the open or not, and so on. */
const washerSummary = (sym: PlanSymbol) =>
  [
    said(
      WASHER_SHAPES.map(([v, label]) => [v, label]),
      sym.style ?? 'column',
    ),
    said(WASHER_MACHINES, sym.dryer ? 'dryer' : 'washer'),
    said(WASHER_BAYS, sym.openBay ? 'open' : 'doors'),
    sym.raised ? t('on a drawer') : undefined,
    sym.shelf ? t('open shelf') : undefined,
    sym.louvred ? t('louvred doors') : undefined,
    sym.toCeiling ? t('up to the ceiling') : undefined,
  ]
    .filter(Boolean)
    .join(' · ')

/**
 * A washer cabinet: its shape; what's in it (a washing machine, a dryer on it or beside it); whether they're in an open
 * area or behind its doors; raised on a drawer, an open shelf over them, louvred doors; and how tall it is, as made or
 * up to the ceiling. Its doors open in 3D.
 */
function WasherCabinetOptions({ sym, units }: { sym: PlanSymbol; units: Units }) {
  const floor = useFloor()
  const shape = sym.style ?? 'column'
  const toggle = (label: string, on: boolean, set: (s: PlanSymbol, on: boolean) => void) => (
    <label className="flex items-center justify-between gap-2 text-sm">
      <span>{label}</span>
      <Switch size="sm" checked={on} onCheckedChange={(v) => updateSymbol(sym.id, (s) => set(s, v))} />
    </label>
  )
  return (
    <>
      <Choice
        label={t('Shape')}
        value={shape}
        onChange={(v) =>
          updateSymbol(sym.id, (s) => {
            if (v === 'column') delete s.style
            else s.style = v
            // Wide enough for two columns; one, as wide as one usually is.
            if (v === 'side') s.width = Math.max(s.width, 130)
            else if (v === 'cupboard') s.width = Math.max(s.width, 110)
            else if (s.width > 100) s.width = 70
          })
        }
        options={WASHER_SHAPES.map(([value, label, title]) => ({ value, label: t(label), title: t(title) }))}
      >
        <p className="text-xs text-muted-foreground">{t(WASHER_SHAPES.find(([v]) => v === shape)?.[2] ?? '')}</p>
      </Choice>
      <Choice
        label={t('In it')}
        value={sym.dryer ? 'dryer' : 'washer'}
        onChange={(v) =>
          updateSymbol(sym.id, (s) => {
            if (v === 'washer') return void delete s.dryer
            s.dryer = true
            // Tall enough for the dryer on the washer, and a cupboard over them.
            if (s.style !== 'side' && s.height < 200) s.height = 220
          })
        }
        options={WASHER_MACHINES.map(([value, label]) => ({ value, label: t(label) }))}
      />
      <Choice
        label={t('Machines')}
        value={sym.openBay ? 'open' : 'doors'}
        onChange={(v) => updateSymbol(sym.id, (s) => void (v === 'open' ? (s.openBay = true) : delete s.openBay))}
        options={WASHER_BAYS.map(([value, label]) => ({ value, label: t(label) }))}
      >
        <p className="text-xs text-muted-foreground">
          {sym.openBay ? t('In a bay open at the front, a cupboard over them.') : t('Hidden behind the cabinet’s doors, a cupboard over them.')}
        </p>
      </Choice>
      {toggle(t('On a drawer'), !!sym.raised, (s, on) => void (on ? (s.raised = true) : delete s.raised))}
      {sym.raised && <p className="-mt-2 text-xs text-muted-foreground">{t('Raised 30 cm on a pull-out drawer, to load them without bending.')}</p>}
      {toggle(t('Open shelf over them'), !!sym.shelf, (s, on) => void (on ? (s.shelf = true) : delete s.shelf))}
      {toggle(t('Louvred doors'), !!sym.louvred, (s, on) => void (on ? (s.louvred = true) : delete s.louvred))}
      {toggle(t('Up to the ceiling'), !!sym.toCeiling, (s, on) => void (on ? (s.toCeiling = true) : delete s.toCeiling))}
      {sym.toCeiling && (
        <p className="-mt-2 text-xs text-muted-foreground">
          {t('{height} tall: from the floor up to the ceiling over it (a gypsum one, where there is).', { height: formatLength(washerCabinetHeight(sym, floor), units) })}
        </p>
      )}
      <p className="text-xs text-muted-foreground">{t('In 3D, click it to open its doors or shut them.')}</p>
    </>
  )
}

/**
 * A bathroom vanity's options: its basins (built in, bowls on top, under the top, or of the same tiles as a tiled
 * vanity, sunk into its tiled top) and their shape, one or two (a tiled basin: one faucet or two over a trough), where a
 * single one is, a washing machine under the top at one end, how it's mounted; what's on the wall over it (a mirror
 * cabinet, a mirror in its shape and frame, or nothing), how wide it is and where along it; and its towel rail.
 */
function VanityOptions({ sym, floor, units }: { sym: PlanSymbol; floor: Floor; units: Units }) {
  const lay = vanitySinks(sym)
  // Built in and tiled: bowls on its stone top or sinks under it, no washing machine's bay.
  const tiled = styleOf(sym) === 'tiled'
  const above = sym.mirror ?? 'cabinet'
  const basin = vanityBasin(sym)
  const tb = basin === 'tiled' ? tiledBasin(sym) : null
  const single = tb ? tb.faucets.length === 1 : lay.xs.length === 1
  return (
    <>
      <Panel
        id="vanity-basin"
        icon={Bath}
        title={t('Basin and sinks')}
        summary={[
          t({ integrated: 'Built in', vessel: 'Bowl on top', undermount: 'Under the top', tiled: 'Tiled' }[basin]),
          !tb && sym.sinkShape === 'rect' ? t('rectangular') : undefined,
          tb ? (tb.faucets.length === 2 ? t('two faucets') : undefined) : lay.xs.length === 2 ? t('two sinks') : undefined,
          sym.faucetOn === 'wall' ? t('faucet in the wall') : undefined,
          lay.washer ? t('washing machine') : undefined,
          styleOf(sym) !== 'open' ? (sym.onFloor ? t('On the floor') : t('On the wall')) : undefined,
        ]
          .filter(Boolean)
          .join(' · ')}
        open
      >
        <Choice
          label={t('Basin')}
          value={basin}
          // A tiled basin makes it built in and tiled; another takes it back to the cabinet it was (see chooseBasin).
          onChange={(v) => updateSymbol(sym.id, (s) => chooseBasin(s, v))}
          options={[
            { value: 'integrated' as const, label: t('Built in') },
            { value: 'vessel', label: t('Bowl on top') },
            { value: 'undermount', label: t('Under the top') },
            { value: 'tiled', label: t('Tiled'), title: t('A basin of the same tiles as the wall behind it, sunk into its top, tiled too') },
          ]}
        />
        {tiled && (
          <p className="-mt-1 text-xs text-muted-foreground">
            {tb
              ? `${t('Built of blocks and finished like the wall behind it (its tiles or porcelain), its top too, with a basin of the same tiles sunk into it.')}${
                  sym.styleBefore !== undefined ? ` ${t('Another basin takes it back to its cabinet.')}` : ''
                }`
              : t('Built of blocks and finished like the wall behind it (its tiles, porcelain or paint), with a stone top.')}
          </p>
        )}
        {!tb && (
          <Choice
            label={t('Sink shape')}
            value={sym.sinkShape ?? 'oval'}
            onChange={(v) => updateSymbol(sym.id, (s) => void (v === 'rect' ? (s.sinkShape = 'rect') : delete s.sinkShape))}
            options={[
              { value: 'oval', label: basin === 'vessel' ? t('Round') : t('Oval') },
              { value: 'rect', label: t('Rectangular') },
            ]}
          />
        )}
        {tb && (
          <Choice
            label={t('Faucets')}
            value={sym.faucets === 2 ? 'two' : 'one'}
            onChange={(v) => updateSymbol(sym.id, (s) => void (v === 'two' ? (s.faucets = 2) : delete s.faucets))}
            options={[
              { value: 'one', label: t('One') },
              { value: 'two', label: t('Two'), title: t('Two faucets over a long basin across the top') },
            ]}
          />
        )}
        <Choice
          label={t('Faucet on')}
          value={sym.faucetOn === 'wall' ? 'wall' : 'top'}
          onChange={(v) => updateSymbol(sym.id, (s) => void (v === 'wall' ? (s.faucetOn = 'wall') : delete s.faucetOn))}
          options={[
            { value: 'top', label: t('The top') },
            { value: 'wall', label: t('The wall'), title: t('Built into the wall behind it, its spout out over the basin') },
          ]}
        />
        {!tb && lay.x1 - lay.x0 >= 110 && (
          <Choice
            label={t('Sinks')}
            value={sym.sinks === 2 ? 'two' : 'one'}
            onChange={(v) => updateSymbol(sym.id, (s) => void (v === 'two' ? (s.sinks = 2) : delete s.sinks))}
            options={[
              { value: 'one', label: t('One') },
              { value: 'two', label: t('Two') },
            ]}
          />
        )}
        {single && (
          <Choice
            physical
            label={t('Sink')}
            value={sym.sinkAt ?? 'middle'}
            onChange={(v) => updateSymbol(sym.id, (s) => void (v === 'middle' ? delete s.sinkAt : (s.sinkAt = v)))}
            options={[
              { value: 'left', label: t('Left') },
              { value: 'middle', label: t('Middle') },
              { value: 'right', label: t('Right') },
            ]}
          />
        )}
        {!tiled && (
          <Choice
            physical
            label={t('Washing machine')}
            value={sym.washer ?? 'none'}
            onChange={(v) =>
              updateSymbol(sym.id, (s) => {
                if (v === 'none') return void delete s.washer
                s.washer = v
                // Room for it: a bay beside the cabinet, deep and high enough to go under the top.
                const next = resized(s, { width: Math.max(s.width, WASHER_BAY + 60), depth: Math.max(s.depth, 55), height: Math.max(s.height, 90) })
                if (!s.wall) keepBack(s, next.depth)
                Object.assign(s, next)
              })
            }
            options={[
              { value: 'left', label: t('Left') },
              { value: 'none', label: t('None') },
              { value: 'right', label: t('Right') },
            ]}
          >
            {lay.washer && <p className="text-xs text-muted-foreground">{t('A front-loading washing machine under the top, the basin beside it.')}</p>}
          </Choice>
        )}
        {styleOf(sym) !== 'open' && (
          <Choice
            label={t('Mounted')}
            value={sym.onFloor ? 'floor' : 'wall'}
            onChange={(v) => updateSymbol(sym.id, (s) => void (v === 'floor' ? (s.onFloor = true) : delete s.onFloor))}
            options={[
              { value: 'wall', label: t('On the wall') },
              { value: 'floor', label: t('On the floor') },
            ]}
          />
        )}
      </Panel>
      <Panel
        id="vanity-mirror"
        icon={Frame}
        title={t('Mirror')}
        summary={[
          t({ cabinet: 'Mirror cabinet', plain: 'Mirror', none: 'Nothing above it' }[above]),
          above === 'plain' ? t(mirrorName(sym.mirrorShape ?? 'rect')) : undefined,
          sym.mirrorWidth !== undefined ? formatLength(mirrorPlace(sym)?.width ?? 0, units) : undefined,
        ]
          .filter(Boolean)
          .join(' · ')}
      >
        <Choice
          label={t('Above it')}
          value={above}
          onChange={(v) => updateSymbol(sym.id, (s) => void (v === 'cabinet' ? delete s.mirror : (s.mirror = v)))}
          options={[
            { value: 'cabinet', label: t('Mirror cabinet') },
            { value: 'plain', label: t('Mirror') },
            { value: 'none', label: t('Nothing') },
          ]}
        />
        {above === 'plain' && (
          <>
            <MirrorLook sym={sym} />
            <Choice
              label={t('Size')}
              value={sym.mirrorSize ?? 'standard'}
              onChange={(v) => updateSymbol(sym.id, (s) => void (v === 'standard' ? delete s.mirrorSize : (s.mirrorSize = v)))}
              options={[
                { value: 'standard', label: t('Standard') },
                { value: 'big', label: t('Big') },
                { value: 'tall', label: t('Tall') },
                { value: 'ceiling', label: t('To ceiling'), title: t('Up to the ceiling, as wide as the vanity') },
              ]}
            />
          </>
        )}
        {above !== 'none' && <MirrorPlace sym={sym} units={units} />}
      </Panel>
      <Panel id="vanity-rail" icon={GripHorizontal} title={t('Towel rail')} summary={vanityRailSummary(sym)}>
        <VanityRail sym={sym} floor={floor} units={units} />
      </Panel>
    </>
  )
}

/** Where a vanity's lit, in a few words. */
const vanityLit = (sym: PlanSymbol) => {
  const light = vanityLight(sym)
  return [light !== 'none' && t({ back: 'Backlit', front: 'Front', bar: 'Bar above', under: 'Under it' }[light]), vanityUnderlit(sym) && t('Under the unit')].filter(Boolean).join(', ')
}

/** A bathroom vanity's lights: its mirror's (or mirror cabinet's), and a strip under the unit. */
function VanityLights({ sym, units }: { sym: PlanSymbol; units: Units }) {
  const above = sym.mirror ?? 'cabinet'
  const options: { value: string; label: string }[] =
    above === 'plain'
      ? [
          { value: 'back', label: t('Backlit') },
          { value: 'front', label: t('Front') },
          // No room for a bar over a mirror up to the ceiling.
          ...(sym.mirrorSize === 'ceiling' ? [] : [{ value: 'bar', label: t('Bar above') }]),
        ]
      : [
          { value: 'under', label: t('Under it') },
          { value: 'back', label: t('Backlit') },
        ]
  const under = vanityUnderlit(sym)
  return (
    <>
      {above !== 'none' && (
        <Choice
          label={t('Mirror light')}
          value={sym.led ? vanityLight(sym) : 'none'}
          onChange={(v) =>
            updateSymbol(sym.id, (s) => {
              s.mirrorLight = v as NonNullable<PlanSymbol['mirrorLight']>
              if (v !== 'none' || under) s.led = true
              else {
                delete s.led
                delete s.mirrorLight
              }
            })
          }
          options={[{ value: 'none', label: t('Off') }, ...options]}
        />
      )}
      {vanityClear(sym) > 0 ? (
        <label className="flex items-center justify-between gap-2 text-sm">
          <span>{t('Light under the unit')}</span>
          <Switch
            size="sm"
            checked={under}
            onCheckedChange={(on) =>
              updateSymbol(sym.id, (s) => {
                // (By itself, with the mirror's light off or no mirror.)
                const alone = !s.led || vanityLight(s) === 'none'
                if (on) {
                  s.led = s.underLight = true
                  if (alone) s.mirrorLight = 'none'
                } else {
                  delete s.underLight
                  if (alone) {
                    delete s.led
                    delete s.mirrorLight
                  }
                }
              })
            }
          />
        </label>
      ) : (
        <p className="text-xs text-muted-foreground">{t('Built down to the floor, it has no room for a light under it: hang it on the wall for one.')}</p>
      )}
      {sym.led && <LightSection sym={sym} units={units} />}
    </>
  )
}

/**
 * Niches in an alcove: how high (from the floor), one or more over one another, a glass shelf, a light; and fitting it
 * into the space beside a column in the wall.
 */
function AlcoveOptions({ sym, units }: { sym: PlanSymbol; units: Units }) {
  const floor = useFloor()
  const fit = alcoveFit(floor, sym)
  const fits = fit && Math.abs(fit.x - sym.x) < 0.5 && Math.abs(fit.y - sym.y) < 0.5 && Math.abs(fit.width - sym.width) < 0.5 && Math.abs(fit.depth - sym.depth) < 0.5
  // Whether they all fit under the ceiling there, as high as they're made.
  const ceiling = ceilingHeightAt(floor, sym)
  const open = alcoveOpenings(sym, ceiling)
  const cut = open.length < (sym.stack ?? 1) || open.some(([a, b]) => b - a < sym.height - 0.5)
  return (
    <>
      <p className="text-xs text-muted-foreground">
        {t("The space beside a column in the wall, built up from the floor and down from the ceiling round the niches, flush with the column and finished like the walls (their tiles, if they're tiled).")}
      </p>
      <Choice
        label={t('Built up')}
        value={sym.onlyNiches ? 'niches' : 'full'}
        onChange={(v) => updateSymbol(sym.id, (s) => void (v === 'niches' ? (s.onlyNiches = true) : delete s.onlyNiches))}
        options={[
          { value: 'full', label: t('Floor to ceiling') },
          { value: 'niches', label: t('Just the niches') },
        ]}
      >
        {sym.onlyNiches && (
          <p className="text-xs text-muted-foreground">{t('Just a slab under and over each niche: the space below and above stays open (for a shower seat, say).')}</p>
        )}
      </Choice>
      {fit && !fits && (
        <Button variant="outline" size="sm" className="w-full" onClick={() => updateSymbol(sym.id, (s) => void Object.assign(s, fit))}>
          {t('Fill the space beside the column')}
        </Button>
      )}
      <Field label={t('Height from floor')}>
        {(id) => <LengthInput id={id} value={sym.elevation ?? ALCOVE_SILL} units={units} min={0} onChange={(v) => updateSymbol(sym.id, (s) => void (s.elevation = v))} />}
      </Field>
      <p className="-mt-2 text-xs text-muted-foreground">{t('To the bottom of the niche, its sill.')}</p>
      <Choice
        label={t('Niches')}
        value={String(sym.stack ?? 1)}
        onChange={(v) => updateSymbol(sym.id, (s) => void (v === '1' ? delete s.stack : (s.stack = v === '3' ? 3 : 2)))}
        options={[
          { value: '1', label: '1' },
          { value: '2', label: '2' },
          { value: '3', label: '3' },
        ]}
      >
        {sym.stack && <p className="text-xs text-muted-foreground">{t('One over another, each as high as set, a little apart.')}</p>}
        {cut && <p className="text-xs text-amber-600 dark:text-amber-400">{t("They don't all fit under the ceiling: lower them, or make them less high.")}</p>}
      </Choice>
      <label className="flex items-center justify-between gap-2 text-sm">
        <span>{t('Stone sill')}</span>
        <Switch size="sm" checked={stoneSill(sym)} onCheckedChange={(on) => updateSymbol(sym.id, (s) => void (s.stoneSill = on))} />
      </label>
      {stoneSill(sym) && <WorktopPicker sym={sym} label={t('Stone')} />}
      <label className="flex items-center justify-between gap-2 text-sm">
        <span>{t('Glass shelf')}</span>
        <Switch size="sm" checked={!!sym.shelf} onCheckedChange={(on) => updateSymbol(sym.id, (s) => void (s.shelf = on || undefined))} />
      </label>
    </>
  )
}

/**
 * A wall standing on its own: up to the ceiling, a half wall (or as high as it's made), with glass above it up to the
 * ceiling or open; finished like its room's walls or painted (see its finish).
 */
function PartitionOptions({ sym }: { sym: PlanSymbol }) {
  const units = useEditor((s) => s.project.units)
  const floor = useFloor()
  // Half height: the box of a wall-hung toilet in its room, if there's one; else as such boxes usually are.
  const toilet = ledgeNear(floor, sym)
  const half = toilet ?? LEDGE_HEIGHT
  const height = !sym.partial ? 'full' : sym.height === half ? 'half' : 'custom'
  return (
    <>
      <Choice
        label={t('Reaches')}
        value={height}
        onChange={(v) =>
          updateSymbol(sym.id, (s) => {
            if (v === 'full') {
              delete s.partial
              delete s.glassTop
              delete s.shelf
              return
            }
            s.partial = true
            // Half height is a wall-hung toilet's box's, and it gets a shelf as the box has: the two line up.
            if (v === 'half') {
              s.height = half
              if (height === 'full') s.shelf = true
            } else if (height === 'full' || s.height === half) s.height = Math.min(half + 40, 250)
          })
        }
        options={[
          { value: 'full', label: t('The ceiling') },
          { value: 'half', label: t('Half height') },
          { value: 'custom', label: t('Custom height') },
        ]}
      >
        {height === 'half' && (
          <p className="text-xs text-muted-foreground">
            {toilet !== undefined
              ? t("As high as the toilet's box here ({height}), and its shelf, so the two line up.", { height: formatLength(toilet, units) })
              : t("As high as a wall-hung toilet's box (and its shelf), so the two line up.")}
          </p>
        )}
      </Choice>
      {sym.partial && (
        <Choice
          label={t('Top')}
          value={sym.shelf ? 'shelf' : 'plain'}
          onChange={(v) => updateSymbol(sym.id, (s) => void (v === 'shelf' ? (s.shelf = true) : delete s.shelf))}
          options={[
            { value: 'plain', label: t('Plain') },
            { value: 'shelf', label: t('Stone shelf') },
          ]}
        />
      )}
      {sym.partial && (
        <Choice
          label={t('Above it')}
          value={sym.glassTop ? 'glass' : 'open'}
          onChange={(v) => updateSymbol(sym.id, (s) => void (v === 'glass' ? (s.glassTop = true) : delete s.glassTop))}
          options={[
            { value: 'open', label: t('Open') },
            { value: 'glass', label: t('Glass to the ceiling') },
          ]}
        />
      )}
      <p className="text-xs text-muted-foreground">
        {sym.frame ? t('Painted all round.') : t("Finished like the room's walls (their tiles, if they're tiled), on both sides and its ends.")}
      </p>
    </>
  )
}

function ShowerGlass({ sym }: { sym: PlanSymbol }) {
  const floor = useFloor()
  const units = useEditor((s) => s.project.units)
  const auto = !sym.screens
  const sides = sym.screens ?? openSides(sym, floor.rooms)
  // A half wall's height: a wall-hung toilet's box in the room, if there's one, to line up with it.
  const toilet = ledgeNear(floor, sym)
  // The side with its way in, and how long the fixed part of it is (on the half wall, if there's one).
  const doors = doorsOf(sym)
  const door = doorRun(showerRuns(sym, sides, floor.symbols))
  const doorLen = door ? door.u1 - door.u0 : 0
  const parts = wayIn(sym, doorLen, doors)
  return (
    <>
    <Choice
      multiple
      label={t('Glass on')}
      value={sides}
      onChange={(v) => updateSymbol(sym.id, (s) => void (s.screens = v))}
      options={[
        { value: 'front', label: tc('side', 'Front') },
        { value: 'left', label: tc('side', 'Left') },
        { value: 'right', label: tc('side', 'Right') },
        { value: 'back', label: tc('side', 'Back') },
      ]}
    >
      <p className="text-xs text-muted-foreground">
        {auto ? (
          t('Glass where there is no wall.')
        ) : (
          <>
            {t('Chosen by hand.')}{' '}
            <button className="underline underline-offset-2 hover:text-foreground" onClick={() => updateSymbol(sym.id, (s) => void delete s.screens)}>
              {t('Follow the walls')}
            </button>
          </>
        )}
      </p>
    </Choice>
    {sides.length > 0 && (
      <Choice
        label={t('Way in')}
        value={doors}
        onChange={(v) =>
          updateSymbol(sym.id, (s) => {
            if (v === 'walk-in') s.walkIn = true
            else {
              delete s.walkIn
              s.doors = v
            }
          })
        }
        options={[
          { value: 'hinged', label: t('Hinged door') },
          { value: 'sliding', label: t('Sliding door') },
          { value: 'walk-in', label: t('Open') },
        ]}
      >
        {sym.walkIn && (
          <p className="text-xs text-muted-foreground">{t('A fixed glass panel, with an open way in beside it.')}</p>
        )}
      </Choice>
    )}
    {sides.length > 0 && sym.walkIn && !sym.glassToCeiling && (
      <Choice
        label={t('Support bar')}
        value={sym.brace ?? 'none'}
        onChange={(v) => updateSymbol(sym.id, (s) => void (v === 'none' ? delete s.brace : (s.brace = v)))}
        options={[
          { value: 'none', label: t('None') },
          { value: 'wall', label: t('To the wall') },
          { value: 'ceiling', label: t('To the ceiling') },
        ]}
      >
        <p className="text-xs text-muted-foreground">{t("A slim bar from the panel's free top corner, holding it steady.")}</p>
      </Choice>
    )}
    {sides.length > 0 && (
      <Choice
        label={t('Glass up to')}
        value={sym.glassToCeiling ? 'ceiling' : 'height'}
        onChange={(v) => updateSymbol(sym.id, (s) => void (v === 'ceiling' ? (s.glassToCeiling = true) : delete s.glassToCeiling))}
        options={[
          { value: 'height', label: formatLength(sym.height, units) },
          { value: 'ceiling', label: t('The ceiling') },
        ]}
      >
        {sym.glassToCeiling && !sym.walkIn && (
          <p className="text-xs text-muted-foreground">{t('The door stays its height, with fixed glass over it up to the ceiling.')}</p>
        )}
      </Choice>
    )}
    {sides.length > 0 && (
      <Choice
        label={t('Glass stands on')}
        value={sym.halfWall ? 'wall' : 'floor'}
        onChange={(v) => updateSymbol(sym.id, (s) => void (v === 'wall' ? (s.halfWall = toilet ?? LEDGE_HEIGHT) : delete s.halfWall))}
        options={[
          { value: 'floor', label: t('The floor') },
          { value: 'wall', label: t('A half wall') },
        ]}
      >
        {sym.halfWall !== undefined && (
          <p className="text-xs text-muted-foreground">
            {t("Its fixed glass stands on a half wall with a stone shelf, finished like the room's walls. The way in still reaches the floor.")}
          </p>
        )}
      </Choice>
    )}
    {sides.length > 0 && sym.halfWall !== undefined && (
      <>
        <Field label={t('Half wall height')}>
          {(id) => (
            <LengthInput
              id={id}
              value={sym.halfWall!}
              units={units}
              min={LEDGE_RANGE[0]}
              onChange={(v) => updateSymbol(sym.id, (s) => void (s.halfWall = Math.min(LEDGE_RANGE[1], Math.max(LEDGE_RANGE[0], Math.round(v * 10) / 10))))}
            />
          )}
        </Field>
        {toilet !== undefined && Math.abs(toilet - sym.halfWall) > 0.05 && (
          <Button variant="link" size="sm" className="h-auto px-0 text-xs" onClick={() => updateSymbol(sym.id, (s) => void (s.halfWall = toilet))}>
            {t("Line it up with the toilet's box ({height})", { height: formatLength(toilet, units) })}
          </Button>
        )}
      </>
    )}
    {door && (
      <>
        <Field label={sym.halfWall !== undefined ? t('Half wall length') : sym.walkIn ? t('Panel length') : t('Fixed pane length')}>
          {(id) => (
            <LengthInput
              id={id}
              value={Math.round(parts.fixed * 10) / 10}
              units={units}
              min={15}
              onChange={(v) => updateSymbol(sym.id, (s) => void (s.fixedLength = Math.round(v * 10) / 10))}
            />
          )}
        </Field>
        <Field label={sym.walkIn ? t('Way in width') : t('Door width')}>
          {(id) => (
            <LengthInput
              id={id}
              value={Math.round(parts.door * 10) / 10}
              units={units}
              min={30}
              onChange={(v) => updateSymbol(sym.id, (s) => void (s.doorWidth = Math.round(v * 10) / 10))}
            />
          )}
        </Field>
        <Choice
          label={sym.halfWall !== undefined ? t('Half wall on the') : t('Fixed glass on the')}
          value={!!sym.fixedAtEnd !== startsLeft(sym, door.side) ? 'left' : 'right'}
          onChange={(v) => updateSymbol(sym.id, (s) => void ((v === 'left') !== startsLeft(s, door.side) ? (s.fixedAtEnd = true) : delete s.fixedAtEnd))}
          options={[
            { value: 'left', label: tc('side', 'Left') },
            { value: 'right', label: tc('side', 'Right') },
          ]}
        >
          <p className="text-xs text-muted-foreground">{t('As seen from outside the shower, facing the way in.')}</p>
        </Choice>
        <p className="text-xs text-muted-foreground">
          {parts.rest > 0
            ? sym.halfWall !== undefined
              ? t('Past it, the half wall and its glass carry on to the end of the side.')
              : t('Past it, fixed glass to the end of the side.')
            : t('It takes the rest of the side.')}{' '}
          {(sym.fixedLength !== undefined || sym.doorWidth !== undefined) && (
            <button
              className="underline underline-offset-2 hover:text-foreground"
              onClick={() =>
                updateSymbol(sym.id, (s) => {
                  delete s.fixedLength
                  delete s.doorWidth
                })
              }
            >
              {t('As usual')}
            </button>
          )}
        </p>
        {doors === 'hinged' && (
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
            <Choice
              label={t('Hinges')}
              value={sym.hingeFar ? 'far' : 'near'}
              onChange={(v) => updateSymbol(sym.id, (s) => void (v === 'far' ? (s.hingeFar = true) : delete s.hingeFar))}
              options={[
                { value: 'near', label: sym.halfWall !== undefined ? t('On the half wall side') : t('By the fixed glass') },
                { value: 'far', label: t('At the other end') },
              ]}
            />
          </>
        )}
      </>
    )}
    </>
  )
}

/** A shower head's shape, and its body jets and hand shower (moved on the little plan of the shower, over them). */
function ShowerFittings({ sym }: { sym: PlanSymbol }) {
  const floor = useFloor()
  const walls = (['back', 'left', 'right', 'front'] as const).filter((s) => !showerGlass(sym, () => openSides(sym, floor.rooms)).includes(s))
  return (
    <>
      <Choice
        label={t('Head shape')}
        value={sym.headShape ?? 'round'}
        onChange={(v) => updateSymbol(sym.id, (s) => void (v === 'round' ? delete s.headShape : (s.headShape = v)))}
        options={[
          { value: 'round', label: t('Round') },
          { value: 'square', label: t('Square') },
          { value: 'rectangle', label: t('Rectangular') },
          { value: 'classic', label: t('Classic') },
        ]}
      />
      <Choice
        label={t('Body jets')}
        value={String(sym.jets ?? 0)}
        onChange={(v) => updateSymbol(sym.id, (s) => void (v === '0' ? delete s.jets : (s.jets = v === '6' ? 6 : 3)))}
        options={[
          { value: '0', label: t('None') },
          { value: '3', label: '3' },
          { value: '6', label: '6' },
        ]}
      />
      <Choice
        label={t('Hand shower')}
        value={sym.handShower ?? 'none'}
        onChange={(v) => updateSymbol(sym.id, (s) => void (v === 'none' ? delete s.handShower : (s.handShower = v)))}
        options={[
          { value: 'none', label: t('None') },
          { value: 'rail', label: t('On a slide rail') },
          { value: 'holder', label: t('On a holder') },
        ]}
      >
        {(sym.jets || sym.handShower) && (
          <p className="text-xs text-muted-foreground">
            {walls.length ? t("They're on the little plan above: drag them there to move them.") : t("With glass all round, there's no wall for them.")}
          </p>
        )}
      </Choice>
    </>
  )
}

/** A screen point on the little plan of a shower, as a pointer or a touch gives it. */
type ScreenPoint = { clientX: number; clientY: number }

/** What the little plan of a shower moves: its head, its mixer, its body jets or its hand shower. */
type ShowerPart = 'head' | 'mixer' | 'jets' | 'hand'

/** Where each part of a shower besides its head is kept, once it's been put somewhere. */
const PART_AT = { mixer: 'mixerAt', jets: 'jetsAt', hand: 'handAt' } as const

const NO_OFFSET = { x: 0, y: 0 }

/**
 * Where the shower head goes, on a little plan of the shower (turned as it is on the plan): on a wall, tapped or dragged
 * along it; or from the ceiling (a rain shower), tapped or dragged to anywhere over the shower. Its mixer, body jets and
 * hand shower are on it too, moved along the shower's walls the same way: dragged, or tapped once chosen under Move. By
 * touch, a finger moves one only with a tap, or by dragging it: a swipe from anywhere else scrolls the panel, as it does
 * everywhere in it.
 */
function ShowerHeadPicker({ sym }: { sym: PlanSymbol }) {
  const floor = useFloor()
  const units = useEditor((s) => s.project.units)
  const theme = usePlanTheme()
  const svgRef = useRef<SVGSVGElement>(null)
  const gRef = useRef<SVGGElement>(null)
  const [chosen, choose] = useState<ShowerPart>('head')
  const glass = showerGlass(sym, () => openSides(sym, floor.rooms))
  const place = headOf(sym, glass)
  const ceiling = place.side === 'ceiling'
  const walls = (['back', 'left', 'right', 'front'] as const).filter((s) => !glass.includes(s))
  const w = sym.width
  const d = sym.depth
  // Its mixer, body jets and hand shower as seen on the plan: worked out in the shower's own frame, and mirrored back.
  const fit = showerFittings(sym, glass)
  const mirror = (p: WallPoint): WallPoint => ({ x: sym.flipX ? -p.x : p.x, y: sym.flipY ? -p.y : p.y, nx: sym.flipX ? -p.nx : p.nx, ny: sym.flipY ? -p.ny : p.ny })
  const mixer = fit.mixer && mirror(fit.mixer)
  const jets = fit.jets.map(mirror)
  const hand = fit.hand && mirror(fit.hand)
  const parts: ShowerPart[] = [
    'head',
    ...(mixer ? (['mixer'] as const) : []),
    ...(jets.length ? (['jets'] as const) : []),
    ...(hand ? (['hand'] as const) : []),
  ]
  // What a tap moves (the head, if what was chosen has gone).
  const part = parts.includes(chosen) ? chosen : 'head'
  const put = (change: (s: PlanSymbol) => void, live = false) => {
    const st = useEditor.getState()
    const recipe = (p: Project) => {
      const s = draftFloor(p).symbols.find((x) => x.id === sym.id)
      if (s) change(s)
    }
    if (live) st.mutate(recipe)
    else st.commit(recipe)
  }
  const set = (head: PlanSymbol['showerHead'], live = false) => put((s) => void (head ? (s.showerHead = head) : delete s.showerHead), live)
  /** Puts the mixer, the body jets or the hand shower on a wall, or (with none) back where it goes. */
  const setFitting = (which: Exclude<ShowerPart, 'head'>, at: WallPlace | undefined, live = false) =>
    put((s) => {
      const key = PART_AT[which]
      if (at) s[key] = at
      else delete s[key]
    }, live)
  /** A screen point in the little plan's own frame (the shower's, turned as on the plan), and how many pixels a cm is. */
  const local = (e: ScreenPoint) => {
    const m = gRef.current?.getScreenCTM()
    if (!m) return null
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse())
    return { x: p.x, y: p.y, px: Math.hypot(m.a, m.b) }
  }
  // Right in the middle when close to it.
  const snap = (v: number) => (Math.abs(v - 0.5) < 0.06 ? 0.5 : Math.round(v * 1000) / 1000)
  /** The nearest wall to a point on the little plan, and how far along it. */
  const wallAt = (p: { x: number; y: number }): WallPlace | null => {
    let best: (WallPlace & { gap: number }) | null = null
    for (const side of walls) {
      const along = side === 'back' || side === 'front'
      const len = along ? w : d
      const at = Math.min(1, Math.max(0, ((along ? p.x : p.y) + len / 2) / len))
      const gap = Math.abs(along ? p.y - (side === 'back' ? -d / 2 : d / 2) : p.x - (side === 'left' ? -w / 2 : w / 2))
      if (!best || gap < best.gap) best = { side, at, gap }
    }
    return best && { side: best.side, at: snap(best.at) }
  }
  /**
   * Where a part would go for a pointer (`by`: from the pointer to the part's middle, as it was grabbed): a head from the
   * ceiling over that spot (inside the shower); the rest on the nearest wall.
   */
  const spotAt = (e: ScreenPoint, which: ShowerPart, by = NO_OFFSET): PlanSymbol['showerHead'] | null => {
    const q = local(e)
    if (!q) return null
    const p = { x: q.x + by.x, y: q.y + by.y }
    if (which === 'head' && ceiling) {
      const at = (v: number, len: number) => Math.min(1, Math.max(0, v / len + 0.5))
      // Kept clear of its sides (and inside a curved one's glass) as it's shown.
      const kept = headOf({ ...sym, showerHead: { side: 'ceiling', x: at(p.x, w), y: at(p.y, d) } }, glass)
      const x = snap(kept.x ?? 0.5)
      const y = snap(kept.y ?? 0.5)
      return x === 0.5 && y === 0.5 ? { side: 'ceiling' } : { side: 'ceiling', x, y }
    }
    return wallAt(p)
  }
  const apply = (which: ShowerPart, spot: NonNullable<PlanSymbol['showerHead']>, live = false) => {
    if (which === 'head') set(spot, live)
    else if (spot.side !== 'ceiling') setFitting(which, { side: spot.side, at: spot.at ?? 0.5 }, live)
  }
  const head = headPoint(place, w, d)
  // The head itself on the little plan: what's grabbed to drag it.
  const grip = ceiling ? head : { x: head.x + head.nx * 22, y: head.y + head.ny * 22 }
  // The mixer, body jets and hand shower drawn a little in from their wall, as big as the little plan's scaled to.
  const s = Math.max(w, d) / 100
  const mixerDot = mixer && { x: mixer.x + mixer.nx * 4 * s, y: mixer.y + mixer.ny * 4 * s }
  const jetDot = (j: WallPoint) => ({ x: j.x + j.nx * 9 * s, y: j.y + j.ny * 9 * s })
  const handDot = hand && { x: hand.x + hand.nx * 13 * s, y: hand.y + hand.ny * 13 * s }
  // The jets' middle: their column, or between the two.
  const jetsMid = jets.length ? { x: jets.reduce((a, j) => a + j.x, 0) / jets.length, y: jets.reduce((a, j) => a + j.y, 0) / jets.length } : undefined
  // What can be grabbed: the head, the mixer, each of the jets and the hand shower; and, for those on a wall, their
  // middle on it.
  const grips: { part: ShowerPart; at: { x: number; y: number }; mid?: WallPoint }[] = [
    { part: 'head', at: grip },
    ...(mixer && mixerDot ? [{ part: 'mixer' as const, at: mixerDot, mid: mixer }] : []),
    ...jets.map((j) => ({ part: 'jets' as const, at: jetDot(j), mid: jetsMid && { ...j, ...jetsMid } })),
    ...(hand && handDot ? [{ part: 'hand' as const, at: handDot, mid: hand }] : []),
  ]
  /**
   * What a pointer is on, if anything (within a finger's width, the nearest), and how far along its wall the pointer is
   * from its middle: kept as it's dragged.
   */
  const grabbed = (e: ScreenPoint) => {
    const p = local(e)
    if (!p) return null
    let best: { part: ShowerPart; gap: number; by: { x: number; y: number } } | null = null
    for (const g of grips) {
      const gap = Math.hypot(p.x - g.at.x, p.y - g.at.y) * p.px
      if (gap >= 24 || (best && gap >= best.gap)) continue
      const m = g.mid
      best = { part: g.part, gap, by: !m ? NO_OFFSET : m.ny !== 0 ? { x: m.x - p.x, y: 0 } : { x: 0, y: m.y - p.y } }
    }
    return best
  }
  const grabbedRef = useRef(grabbed)
  useEffect(() => {
    grabbedRef.current = grabbed
  })
  // A finger put down on the head (or the mixer, the jets or the hand shower) drags it: the panel doesn't scroll then (elsewhere
  // it does, see touch-pan-y).
  useEffect(() => {
    const el = svgRef.current
    if (!el) return
    const grab = (e: TouchEvent) => {
      if (e.touches.length === 1 && grabbedRef.current(e.touches[0])) e.preventDefault()
    }
    el.addEventListener('touchstart', grab, { passive: false })
    return () => el.removeEventListener('touchstart', grab)
  }, [])
  /** The pointer moving a part; for a finger put down off them, where it went down (a tap, if it stays there). */
  const drag = useRef<{ id: number; part: ShowerPart; by: { x: number; y: number }; tap?: { x: number; y: number }; moved?: boolean } | null>(null)
  const move = (e: ScreenPoint) => {
    const dr = drag.current
    const spot = dr && spotAt(e, dr.part, dr.by)
    if (!dr || !spot) return
    // One step to undo, once it's really moved.
    if (!dr.moved) useEditor.getState().checkpoint()
    dr.moved = true
    apply(dr.part, spot, true)
  }
  const len = place.side === 'back' || place.side === 'front' ? w : d
  const fromCorner = Math.min(place.at, 1 - place.at) * len
  /** How far a spot on a wall is from the nearer corner (cm), and whether it's in the middle. */
  const cornerGap = (p: { x: number; y: number }, alongX: boolean) => {
    const u = alongX ? p.x : p.y
    return { gap: (alongX ? w : d) / 2 - Math.abs(u), middle: Math.abs(u) < 0.5 }
  }
  const pad = Math.max(w, d) * 0.18
  const r = Math.max(w, d)
  const curved = sym.type === 'shower-quadrant'
  const cut = sym.type === NEO ? cutLine(sym) : null
  // A corner shower's glass, from the corner its walls meet in.
  const corner = { x: walls.includes('left') ? -w / 2 : w / 2, y: walls.includes('back') ? -d / 2 : d / 2 }
  const sx = corner.x < 0 ? 1 : -1
  const sy = corner.y < 0 ? 1 : -1
  // What a tap moves is drawn in the accent color, the rest in ink.
  const tone = (p: ShowerPart) => (p === part ? 'var(--primary)' : theme.ink)
  const faint = (p: ShowerPart) => (p === part ? 1 : 0.5)
  const mixerPlaced = !!fittingPlace(sym, sym.mixerAt, glass)
  const jetsPlaced = !!fittingPlace(sym, sym.jetsAt, glass)
  const handPlaced = !!fittingPlace(sym, sym.handAt, glass)

  let hint: string
  if (part === 'mixer' && mixer) {
    const c = cornerGap(mixer, mixer.ny !== 0)
    hint =
      !mixerPlaced && !ceiling
        ? t('Mixer under the head. Tap a wall, or drag it along the wall, to move it.')
        : c.middle
          ? t('Mixer in the middle of its wall. Tap a wall, or drag it along the wall, to move it.')
          : t('Mixer {length} from the nearer corner. Tap a wall, or drag it along the wall, to move it.', { length: formatLength(c.gap, units) })
  } else if (part === 'jets' && jetsMid) {
    const c = cornerGap(jetsMid, jets[0].ny !== 0)
    hint = !jetsPlaced
      ? t('Body jets beside the mixer. Tap a wall, or drag them along it, to move them.')
      : c.middle
        ? t('Body jets in the middle of their wall. Tap a wall, or drag them along it, to move them.')
        : t('Body jets {length} from the nearer corner. Tap a wall, or drag them along it, to move them.', { length: formatLength(c.gap, units) })
  } else if (part === 'hand' && hand) {
    const c = cornerGap(hand, hand.ny !== 0)
    hint = !handPlaced
      ? t('Hand shower beside the mixer. Tap a wall, or drag it along the wall, to move it.')
      : c.middle
        ? t('Hand shower in the middle of its wall. Tap a wall, or drag it along the wall, to move it.')
        : t('Hand shower {length} from the nearer corner. Tap a wall, or drag it along the wall, to move it.', { length: formatLength(c.gap, units) })
  } else if (ceiling) {
    hint =
      place.x === 0.5 && place.y === 0.5
        ? t('From the ceiling, over the middle. Tap a spot in the shower, or drag the head, to move it.')
        : t('From the ceiling, {across} and {along} in from the nearest sides. Tap a spot in the shower, or drag the head, to move it.', {
            across: formatLength(Math.min(place.x ?? 0.5, 1 - (place.x ?? 0.5)) * w, units),
            along: formatLength(Math.min(place.y ?? 0.5, 1 - (place.y ?? 0.5)) * d, units),
          })
  } else {
    hint =
      place.at === 0.5
        ? t('In the middle of its wall. Tap a wall, or drag the head along it, to move it.')
        : t('{length} from the nearer corner. Tap a wall, or drag the head along it, to move it.', { length: formatLength(fromCorner, units) })
  }
  const placed = (part === 'mixer' && mixerPlaced) || (part === 'jets' && jetsPlaced) || (part === 'hand' && handPlaced)

  return (
    <div className="space-y-1.5">
      <Choice
        label={t('Shower head')}
        value={place.side === 'ceiling' ? 'ceiling' : 'wall'}
        onChange={(v) => set(v === 'ceiling' ? { side: 'ceiling' } : undefined)}
        options={[
          ...(walls.length ? [{ value: 'wall' as const, label: t('On a wall') }] : []),
          { value: 'ceiling', label: t('From the ceiling'), title: t('A rain shower, over the shower where you put it') },
        ]}
      />
      {parts.length > 1 && (
        <Choice
          label={t('Move')}
          stacked
          value={part}
          onChange={choose}
          options={[
            { value: 'head' as const, label: t('Head') },
            ...(mixer ? [{ value: 'mixer' as const, label: t('Mixer') }] : []),
            ...(jets.length ? [{ value: 'jets' as const, label: t('Jets'), title: t('Body jets') }] : []),
            ...(hand ? [{ value: 'hand' as const, label: t('Hand'), title: t('Hand shower') }] : []),
          ]}
        />
      )}
      <svg
        ref={svgRef}
        viewBox={`${-r / 2 - pad} ${-r / 2 - pad} ${r + pad * 2} ${r + pad * 2}`}
        className="h-36 w-full touch-pan-y rounded-md bg-muted/60"
        role="application"
        aria-label={
          part === 'mixer'
            ? t('Tap a wall of the shower to put the mixer there')
            : part === 'jets'
            ? t('Tap a wall of the shower to put the body jets there')
            : part === 'hand'
              ? t('Tap a wall of the shower to put the hand shower there')
              : ceiling
                ? t('Tap a spot in the shower to put the head there')
                : t('Tap a wall of the shower to put the head there')
        }
        onPointerDown={(e) => {
          const g = grabbed(e)
          if (g) choose(g.part)
          // A finger off them all: a tap (see onPointerUp), or a swipe that scrolls the panel.
          if (e.pointerType === 'touch' && !g) {
            drag.current = { id: e.pointerId, part, by: NO_OFFSET, tap: { x: e.clientX, y: e.clientY } }
            return
          }
          const which = g?.part ?? part
          if (!spotAt(e, which)) return
          e.currentTarget.setPointerCapture(e.pointerId)
          drag.current = { id: e.pointerId, part: which, by: g?.by ?? NO_OFFSET }
          // Grabbed, it stays put until it's dragged; clicked anywhere else, what's chosen goes there.
          if (!g) move(e)
        }}
        onPointerMove={(e) => {
          const dr = drag.current
          if (!dr || dr.id !== e.pointerId) return
          if (!dr.tap) return move(e)
          if (Math.hypot(e.clientX - dr.tap.x, e.clientY - dr.tap.y) > 10) drag.current = null
        }}
        onPointerUp={(e) => {
          const dr = drag.current
          drag.current = null
          if (!dr?.tap || dr.id !== e.pointerId) return
          const spot = spotAt(e, dr.part)
          if (spot) apply(dr.part, spot)
        }}
        onPointerCancel={() => (drag.current = null)}
      >
        <g ref={gRef} transform={`rotate(${sym.rotation})`}>
          {curved ? (
            <path
              d={`M${corner.x} ${corner.y} L${corner.x + sx * w} ${corner.y} A${w} ${d} 0 0 ${sx * sy > 0 ? 1 : 0} ${corner.x} ${corner.y + sy * d} Z`}
              fill={theme.paper}
              stroke={theme.ink}
              strokeOpacity={0.35}
              strokeWidth={1}
              strokeDasharray="4 3"
              vectorEffect="non-scaling-stroke"
            />
          ) : cut ? (
            <path
              d={`M${corner.x} ${corner.y} L${sx * cut.b.x} ${corner.y} L${sx * cut.b.x} ${sy * cut.b.y} L${sx * cut.a.x} ${sy * cut.a.y} L${corner.x} ${sy * cut.a.y} Z`}
              fill={theme.paper}
              stroke={theme.ink}
              strokeOpacity={0.35}
              strokeWidth={1}
              strokeDasharray="4 3"
              vectorEffect="non-scaling-stroke"
            />
          ) : (
            <rect x={-w / 2} y={-d / 2} width={w} height={d} fill={theme.paper} stroke={theme.ink} strokeOpacity={0.35} strokeWidth={1} strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
          )}
          {walls.map((side) => {
            const [x1, y1, x2, y2] =
              side === 'back' ? [-w / 2, -d / 2, w / 2, -d / 2] : side === 'front' ? [-w / 2, d / 2, w / 2, d / 2] : side === 'left' ? [-w / 2, -d / 2, -w / 2, d / 2] : [w / 2, -d / 2, w / 2, d / 2]
            return <line key={side} x1={x1} y1={y1} x2={x2} y2={y2} stroke={theme.wall} strokeWidth={8} strokeLinecap="square" vectorEffect="non-scaling-stroke" className="cursor-pointer" />
          })}
          {mixer && (
            <rect
              pointerEvents="none"
              data-part="mixer"
              opacity={faint('mixer')}
              x={mixer.ny !== 0 ? mixer.x - 7 * s : mixer.x + (mixer.nx > 0 ? 1.5 : -6.5) * s}
              y={mixer.ny !== 0 ? mixer.y + (mixer.ny > 0 ? 1.5 : -6.5) * s : mixer.y - 7 * s}
              width={(mixer.ny !== 0 ? 14 : 5) * s}
              height={(mixer.ny !== 0 ? 5 : 14) * s}
              rx={1.5 * s}
              fill={tone('mixer')}
            />
          )}
          <g pointerEvents="none" data-part="jets" opacity={faint('jets')}>
            {jets.map((j, i) => {
              const p = jetDot(j)
              return <circle key={i} cx={p.x} cy={p.y} r={4 * s} fill={tone('jets')} />
            })}
          </g>
          {hand && handDot && (
            <g pointerEvents="none" data-part="hand" opacity={faint('hand')}>
              <line x1={hand.x} y1={hand.y} x2={hand.x + hand.nx * 8.5 * s} y2={hand.y + hand.ny * 8.5 * s} stroke={tone('hand')} strokeWidth={2} vectorEffect="non-scaling-stroke" />
              <circle cx={handDot.x} cy={handDot.y} r={4.5 * s} fill={theme.paper} stroke={tone('hand')} strokeWidth={2} vectorEffect="non-scaling-stroke" />
            </g>
          )}
          {ceiling ? (
            <g pointerEvents="none" data-part="head" opacity={faint('head')}>
              <circle cx={grip.x} cy={grip.y} r={Math.max(w, d) * 0.16} fill={tone('head')} fillOpacity={0.15} stroke={tone('head')} strokeWidth={2} strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
              <circle cx={grip.x} cy={grip.y} r={Math.max(w, d) * 0.035} fill={tone('head')} />
            </g>
          ) : (
            <g pointerEvents="none" data-part="head" opacity={faint('head')}>
              <line x1={head.x} y1={head.y} x2={grip.x} y2={grip.y} stroke={tone('head')} strokeWidth={2} vectorEffect="non-scaling-stroke" />
              <circle cx={grip.x} cy={grip.y} r={Math.max(w, d) * 0.08} fill={tone('head')} />
            </g>
          )}
        </g>
      </svg>
      <p className="text-xs text-muted-foreground">
        {hint}
        {placed && (
          <>
            {' '}
            <button type="button" className="text-primary underline-offset-2 hover:underline" onClick={() => setFitting(part, undefined)}>
              {part !== 'mixer' ? t('Put back beside the mixer') : ceiling ? t('Put back in its usual place') : t('Put back under the head')}
            </button>
          </>
        )}
      </p>
      {ceiling && <RainDrop sym={sym} />}
    </div>
  )
}

/** How far a shower's head from the ceiling hangs down from it, on its arm; and how high that leaves it. */
function RainDrop({ sym }: { sym: PlanSymbol }) {
  const floor = useFloor()
  const units = useEditor((s) => s.project.units)
  const ceilingH = ceilingHeightAt(floor, sym)
  const drop = rainDrop(sym, ceilingH)
  const most = Math.max(0, ceilingH - RAIN_LOWEST - HEAD_FACE)
  return (
    <>
      <Field label={t('Hangs from the ceiling')}>
        {(id) => (
          <LengthInput id={id} value={drop} units={units} min={0} onChange={(v) => updateSymbol(sym.id, (s) => void (s.headDrop = Math.min(most, Math.max(0, v))))} />
        )}
      </Field>
      <p className="-mt-2 text-xs text-muted-foreground">
        {drop >= most
          ? t('Its face {height} off the floor, as low as it goes.', { height: formatLength(ceilingH - drop - HEAD_FACE, units) })
          : t('Its face {height} off the floor.', { height: formatLength(ceilingH - drop - HEAD_FACE, units) })}
      </p>
    </>
  )
}

/** The kitchen's cabinets: base units, wall cabinets, the tower and the island, all in the same finishes. */
const KITCHEN_CABINETS = new Set(['counter', 'kitchen-sink', 'stove', 'kitchen-corner', 'wall-cabinet', 'oven-tower', 'kitchen-island'])

/**
 * Swatches for the frame finishes an item comes in, plus any custom color. A kitchen cabinet's finish can go on all of
 * the kitchen's cabinets in one go.
 */
function FramePicker({ sym, frames, label }: { sym: PlanSymbol; frames: FrameColor[]; label?: string }) {
  const floor = useFloor()
  const current = frameOf(sym) ?? frames[0]
  const custom = !frames.some((f) => f.hex === current.hex)
  const unlike = KITCHEN_CABINETS.has(sym.type)
    ? floor.symbols.filter((s) => s.id !== sym.id && KITCHEN_CABINETS.has(s.type) && frameOf(s)?.hex.toLowerCase() !== current.hex.toLowerCase())
    : []
  const set = (hex: string) => updateSymbol(sym.id, (s) => void (s.frame = hex))
  const swatch = (f: FrameColor) => (f.metal ? `linear-gradient(135deg, ${f.hex} 20%, #ffffff 50%, ${f.hex} 80%)` : f.hex)
  const ring = 'ring-2 ring-primary ring-offset-2 ring-offset-background'
  return (
    <Field label={label ?? t('Frame')}>
      {(id) => (
        <div id={id} className="flex flex-wrap items-center gap-2 py-1">
          {frames.map((f) => (
            <button
              key={f.hex}
              type="button"
              title={t(f.name)}
              aria-label={t('{name} frame', { name: t(f.name) })}
              aria-pressed={f.hex === current.hex}
              onClick={() => set(f.hex)}
              className={cn('size-6 rounded-full border shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-ring', f.hex === current.hex && ring)}
              style={{ background: swatch(f) }}
            />
          ))}
          <label
            title={t('Custom color')}
            className={cn('relative size-6 cursor-pointer overflow-hidden rounded-full border shadow-sm', custom && ring)}
            style={{ background: custom ? current.hex : 'conic-gradient(#ef4444, #eab308, #22c55e, #06b6d4, #3b82f6, #a855f7, #ef4444)' }}
          >
            <ColorInput
              aria-label={t('Custom frame color')}
              className="absolute inset-0 cursor-pointer opacity-0"
              value={current.hex}
              // One undo step for the whole pick, updated live while choosing.
              onChange={(hex, first) => {
                if (first) useEditor.getState().checkpoint()
                useEditor.getState().mutate((d) => {
                  const s = draftFloor(d).symbols.find((x) => x.id === sym.id)
                  if (s) s.frame = hex
                })
              }}
            />
          </label>
          <span className="text-xs text-muted-foreground">{t(current.name)}</span>
          {unlike.length > 0 && (
            <Button
              variant="link"
              size="sm"
              className="h-auto basis-full justify-start p-0 text-xs"
              onClick={() =>
                useEditor.getState().commit((d) => {
                  for (const s of draftFloor(d).symbols) if (KITCHEN_CABINETS.has(s.type)) s.frame = current.hex
                })
              }
            >
              {unlike.length === 1 ? t('The same on the other kitchen cabinet') : t('The same on the other {n} kitchen cabinets', { n: unlike.length })}
            </Button>
          )}
        </div>
      )}
    </Field>
  )
}

/** Lining several pieces up in rows and spacing them evenly, e.g. spotlights down a corridor. */
function ArrangeBlock({ syms }: { syms: Unit[] }) {
  const floor = useFloor()
  const units = useEditor((s) => s.project.units)
  const layout = layoutOf(syms)
  const { dir, rows } = layout
  const sideways = Math.abs(dir.x) >= Math.abs(dir.y)
  const way = dir.y === 0 ? t('left to right') : dir.x === 0 ? t('top to bottom') : t('at an angle')
  const counts = rows.map((r) => r.length)
  const groups = syms.some((u) => u.group)
  const ofGroups = syms.every((u) => u.group)
  const rowsText =
    counts.length === 1
      ? ofGroups
        ? t('1 row of {n} groups', { n: counts[0] })
        : t('1 row of {n}', { n: counts[0] })
      : counts.every((c) => c === counts[0])
        ? ofGroups
          ? t('{rows} rows of {n} groups', { rows: counts.length, n: counts[0] })
          : t('{rows} rows of {n}', { rows: counts.length, n: counts[0] })
        : t('{rows} rows ({counts})', { rows: counts.length, counts: counts.join(' + ') })
  const spacing = spacingOf(layout)
  const uneven = spacing && spacing.max - spacing.min > 0.5
  const canLine = wouldMove(syms, floor.rooms, 'line')
  const canEven = wouldMove(syms, floor.rooms, 'even')
  const inRoom = !!arrange(syms, floor.rooms, 'fill')
  const canFill = inRoom && wouldMove(syms, floor.rooms, 'fill')
  const LineIcon = sideways ? AlignCenterHorizontal : AlignCenterVertical
  const EvenIcon = sideways ? AlignHorizontalDistributeCenter : AlignVerticalDistributeCenter
  const FillIcon = sideways ? AlignHorizontalSpaceAround : AlignVerticalSpaceAround
  return (
    <div className="space-y-2 rounded-lg bg-muted/60 p-3">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-sm font-medium">{t('Arrange')}</p>
        <span className="truncate text-xs text-muted-foreground">
          {rowsText}, {way}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" size="sm" disabled={!canLine} onClick={() => arrangeSelection('line')}>
          <LineIcon /> {canLine ? t('Line up') : t('Lined up')}
        </Button>
        <Button variant="outline" size="sm" disabled={!canEven} onClick={() => arrangeSelection('even')}>
          <EvenIcon /> {canEven ? t('Space evenly') : t('Even')}
        </Button>
      </div>
      <Button
        variant="outline"
        size="sm"
        className="w-full"
        disabled={!canFill}
        title={inRoom ? undefined : t('They need to be inside a room')}
        onClick={() => arrangeSelection('fill')}
      >
        <FillIcon /> {t('Spread over the room')}
      </Button>
      {spacing && (
        <Field label={t('Spacing')}>
          {(id) => (
            <LengthInput
              id={id}
              value={Math.round(spacing.avg * 10) / 10}
              units={units}
              min={1}
              onChange={(v) => arrangeSelection({ spacing: v })}
            />
          )}
        </Field>
      )}
      <p className="text-xs leading-relaxed text-muted-foreground">
        {uneven && <>{t('Now {min} to {max} apart.', { min: formatLength(spacing.min, units), max: formatLength(spacing.max, units) })} </>}
        {groups && `${t('Each group moves as one piece.')} `}
        {t('Spacing is center to center. Spreading over the room leaves half a space at the walls, the usual layout for ceiling lights.')}
      </p>
    </div>
  )
}

function MultiProps({ items }: { items: ItemRef[] }) {
  const floor = useFloor()
  const count = (k: ItemRef['kind']) => items.filter((r) => r.kind === k).length
  const parts = (
    [
      [count('room'), t('1 room'), '{n} rooms'],
      [count('symbol'), t('1 item'), '{n} items'],
      [count('dimension'), t('1 dimension'), '{n} dimensions'],
      [count('view'), t('1 saved view'), '{n} saved views'],
    ] as [number, string, string][]
  )
    .filter(([n]) => n)
    .map(([n, one, many]) => (n === 1 ? one : t(many, { n })))
  const groups = new Set(
    items.map((r) => {
      const x =
        r.kind === 'room'
          ? floor.rooms.find((y) => y.id === r.id)
          : r.kind === 'symbol'
            ? floor.symbols.find((y) => y.id === r.id)
            : r.kind === 'dimension'
              ? floor.dimensions?.find((y) => y.id === r.id)
              : floor.views?.find((y) => y.id === r.id)
      return x?.groupId ?? ''
    }),
  )
  const grouped = groups.size === 1 && !groups.has('')
  const units = useEditor((s) => s.project.units)
  const selection = useEditor((s) => s.selection)
  const { box, rooms } = selectionBox(floor, selection)
  const gaps = box ? boxGaps(box, rooms) : {}
  const across = gaps.left !== undefined && gaps.right !== undefined
  const depthwise = gaps.front !== undefined && gaps.back !== undefined
  const fmt = (v?: number) => (v === undefined ? '–' : formatLength(v, units))
  const free = arrangeable(floor, items)
  // Everything selected but doors and windows can be kept as it is when designing.
  const keepable = items.flatMap((r) => (r.kind === 'symbol' ? floor.symbols.filter((s) => s.id === r.id && !s.wall && !s.room) : []))
  const symbolIds = items.filter((r) => r.kind === 'symbol').map((r) => r.id)
  const lit = floor.symbols.some((s) => symbolIds.includes(s.id) && givesLight(s))
  const columns = floor.symbols.filter((s) => symbolIds.includes(s.id) && s.type === 'column').length
  const inWalls = floor.symbols.filter((s) => symbolIds.includes(s.id) && s.type === 'wall-post').length
  const convert = (into: 'wall' | 'free', of: number) => {
    const n = convertColumns(symbolIds, into)
    if (into === 'wall' && n < of) toast(t('Built {n} of {of} columns into the walls', { n, of }), { description: t('The others have no wall near them.') })
  }
  return (
    <Inspector
      item={items.map((r) => r.id).join('|')}
      icon={Layers}
      title={t('{n} selected', { n: items.length })}
      actions={
        <>
          <HeaderAction label={t('Duplicate')} onClick={duplicateSelection}>
            <Copy />
          </HeaderAction>
          <HeaderAction
            label={t('Copy')}
            onClick={() => {
              const n = copySelection()
              const note = copiedNote(n)
              if (n) toast(note.title, { description: note.description })
            }}
          >
            <ClipboardCopy />
          </HeaderAction>
          <HeaderAction label={t('Delete')} onClick={deleteSelection} danger>
            <Trash2 />
          </HeaderAction>
        </>
      }
    >
      <Panel id="selection" icon={Layers} title={t('Selection')} summary={parts.join(t(', '))} open>
        <p className="text-sm text-muted-foreground">{parts.join(t(', '))}</p>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => rotateSelection(-90)}>
            <RotateCw className="-scale-x-100" /> 90°
          </Button>
          <Button variant="outline" size="sm" onClick={() => rotateSelection(90)}>
            <RotateCw /> 90°
          </Button>
          <span className="self-center text-xs text-muted-foreground">{t('or drag the handle above them')}</span>
        </div>
        {grouped ? (
          <Button variant="outline" size="sm" className="w-full" onClick={() => groupSelection(false)}>
            <Ungroup /> {t('Ungroup')}
          </Button>
        ) : (
          <Button variant="outline" size="sm" className="w-full" onClick={() => groupSelection(true)}>
            <Group /> {t('Group')}
          </Button>
        )}
        {keepable.length > 0 && (
          <KeepSwitch
            checked={keepable.every((s) => s.keep)}
            onChange={(on) =>
              useEditor.getState().commit((d) => {
                const ids = new Set(keepable.map((s) => s.id))
                for (const s of draftFloor(d).symbols) {
                  if (!ids.has(s.id)) continue
                  if (on) s.keep = true
                  else delete s.keep
                }
              })
            }
          />
        )}
        {(columns > 0 || inWalls > 0) && (
          <div className="flex flex-wrap gap-2">
            {columns > 0 && (
              <Button variant="outline" size="sm" onClick={() => convert('wall', columns)}>
                <Columns2 /> {columns === 1 ? t('Build the column into the walls') : t('Build {n} columns into the walls', { n: columns })}
              </Button>
            )}
            {inWalls > 0 && (
              <Button variant="outline" size="sm" onClick={() => convert('free', inWalls)}>
                <Columns2 /> {inWalls === 1 ? t('Make the wall column free-standing') : t('Make {n} wall columns free-standing', { n: inWalls })}
              </Button>
            )}
          </div>
        )}
        <p className="text-xs leading-relaxed text-muted-foreground">
          {t('Drag any of them to move them all, or use the arrow keys.')} {grouped ? t('Alt + click picks one item in the group.') : t('Group them to keep them together.')}{' '}
          {t('Shortcuts: Ctrl+G group, Ctrl+Shift+G ungroup, Ctrl+C / X / V, Ctrl+D, Delete.')}
        </p>
      </Panel>
      {free.length >= 2 && (
        <Panel id="arrange" icon={AlignHorizontalDistributeCenter} title={t('Line up and space')} open>
          <ArrangeBlock syms={free} />
        </Panel>
      )}
      {Object.keys(gaps).length > 0 && (
        <Panel id="place" icon={Move} title={t('Position in the room')} summary={across && depthwise && Math.abs(gaps.left! - gaps.right!) < 0.5 && Math.abs(gaps.back! - gaps.front!) < 0.5 ? t('Centered') : undefined}>
          {(
            [
              [t('Side to side'), 'across', gaps.left, gaps.right, across],
              [t('Top to bottom'), 'depth', gaps.back, gaps.front, depthwise],
            ] as const
          ).map(([label, axis, a, b, ok]) => {
            const centered = ok && Math.abs(a! - b!) < 0.5
            return (
              <div key={axis} className="flex items-center justify-between gap-2 text-sm">
                <span className="min-w-0">
                  <span className="text-muted-foreground">{label}</span>
                  <span className="ms-2 tabular-nums">
                    {fmt(a)} · {fmt(b)}
                  </span>
                </span>
                <Button variant="outline" size="xs" disabled={!ok || centered} onClick={() => centerSelection(axis)}>
                  {centered ? t('Centered') : t('Center')}
                </Button>
              </div>
            )
          })}
          {across && depthwise && (
            <Button variant="outline" size="sm" className="w-full" onClick={() => centerSelection('both')}>
              <AlignHorizontalJustifyCenter /> {t('Center in the room')}
            </Button>
          )}
          <PushRow gaps={gaps} rotation={0} onPush={pushSelection} fmt={fmt} />
        </Panel>
      )}
      {lit && (
        <Panel id="light" icon={Lightbulb} title={t('Lights')}>
          <GroupLightSection ids={symbolIds} />
        </Panel>
      )}
    </Inspector>
  )
}

function ViewProps({ view, units }: { view: SavedView; units: Units }) {
  const update = (recipe: (v: SavedView) => void) =>
    useEditor.getState().commit((d) => {
      const v = draftFloor(d).views?.find((x) => x.id === view.id)
      if (v) recipe(v)
    })
  return (
    <Inspector
      item={view.id}
      icon={Video}
      title={view.name}
      kind={<Badge variant="secondary">{t('Saved 3D view')}</Badge>}
      actions={
        <HeaderAction label={t('Delete')} onClick={deleteSelection} danger>
          <Trash2 />
        </HeaderAction>
      }
    >
      <Panel id="view" icon={Video} title={t('Saved 3D view')} summary={t('Eye height {height}', { height: formatLength(view.eye.h, units) })} open>
        <Field label={t('Name')}>
          {(id) => (
            <TextInput
              id={id}
              value={view.name}
              onChange={(name) => {
                if (name.trim()) update((v) => (v.name = name.trim()))
              }}
            />
          )}
        </Field>
        <Field label={t('Eye height')}>
          {(id) => (
            <LengthInput
              id={id}
              value={view.eye.h}
              units={units}
              min={10}
              onChange={(h) =>
                update((v) => {
                  // Keep the camera's tilt: move what it looks at up or down by the same amount.
                  v.look = { ...v.look, h: v.look.h + h - v.eye.h }
                  v.eye = { ...v.eye, h }
                })
              }
            />
          )}
        </Field>
        <p className="text-xs text-muted-foreground">{t('Drag the camera to move it, and its round handle to turn it. Arrow keys nudge it.')}</p>
      </Panel>
    </Inspector>
  )
}

/** A person's height and shoulder width (or a typical person's), and whether they stand, sit or lie, and on what. */
function PersonControls({ sym, units }: { sym: PlanSymbol; units: Units }) {
  const floor = useFloor()
  const pose = sym.pose ?? 'stand'
  const on = personSupport(sym, floor.symbols)
  const preset = PERSON_PRESETS.find((p) => p.height === sym.height && p.width === sym.width)
  const clampTo = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
  return (
    <>
      <div className="flex flex-wrap gap-1.5">
        {PERSON_PRESETS.map((p) => (
          <Button
            key={p.name}
            variant={preset === p ? 'secondary' : 'outline'}
            size="xs"
            aria-pressed={preset === p}
            onClick={() => updatePerson(sym.id, { height: p.height, width: p.width })}
          >
            {t(p.name)} · {formatLength(p.height, units)}
          </Button>
        ))}
      </div>
      <Field label={t('Height')}>
        {(id) => (
          <LengthInput
            id={id}
            value={sym.height}
            units={units}
            min={PERSON.minHeight}
            onChange={(v) => updatePerson(sym.id, { height: clampTo(v, PERSON.minHeight, PERSON.maxHeight) })}
          />
        )}
      </Field>
      <Field label={t('Shoulders')}>
        {(id) => (
          <LengthInput
            id={id}
            value={sym.width}
            units={units}
            min={PERSON.minWidth}
            onChange={(v) => updatePerson(sym.id, { width: clampTo(v, PERSON.minWidth, PERSON.maxWidth) })}
          />
        )}
      </Field>
      <Field label={t('Skin')}>
        {() => (
          <div className="flex flex-wrap items-center gap-1.5 py-1">
            {SKIN_TONES.map((c) => {
              const on = personLook(sym).skin === c.hex
              return (
                <button
                  key={c.hex}
                  type="button"
                  title={t(c.name)}
                  aria-label={t('Skin: {name}', { name: t(c.name) })}
                  aria-pressed={on}
                  onClick={() => updateSymbol(sym.id, (s) => void (s.style = c.hex))}
                  className={cn('size-6 rounded-full border shadow-sm', on && 'ring-2 ring-primary ring-offset-2 ring-offset-background')}
                  style={{ background: c.hex }}
                />
              )
            })}
          </div>
        )}
      </Field>
      <Choice
        label={t('Pose')}
        value={pose}
        onChange={(v) => updatePerson(sym.id, { pose: v })}
        options={(['stand', 'sit', 'lie'] as const).map((p) => ({ value: p, label: t(POSE_NAMES[p]) }))}
      >
        <p className="text-xs text-muted-foreground">
          {pose === 'stand'
            ? t('Drag them onto a chair, sofa or bed and pick sitting or lying: they settle onto it.')
            : on
              ? t('{pose} on the {item}, {height} up. Drag them to another spot on it.', { pose: t(POSE_NAMES[pose]), item: t(on.name), height: formatLength(on.height, units) })
              : pose === 'sit'
                ? t('Sitting on the floor. Drag them onto a chair, sofa, bed or toilet to sit on it.')
                : t('Lying on the floor. Drag them onto a bed or sofa to lie on it.')}
        </p>
      </Choice>
    </>
  )
}

/** How a light's set, in a few words: its color temperature and how bright. */
const lightSummary = (sym: PlanSymbol) => `${t(kelvinName(kelvinOf(sym.light)))} · ${Math.round((sym.light?.brightness ?? 1) * 100)}%`

/** What's said of a choice: the label of the option it's set to. */
const said = (options: [string, string][], value: string) => t(options.find(([v]) => v === value)?.[1] ?? value)

/**
 * An upper cabinet's run (see upperCabinets): just it, it up to the ceiling, it and another over it up to the ceiling,
 * or just a cabinet at the ceiling.
 */
type UpperKind = 'upper' | 'tall' | 'both' | 'top'
const upperKind = (s: PlanSymbol): UpperKind =>
  s.type !== 'wall-cabinet' ? 'upper' : s.ceilingCabinet === 'only' ? 'top' : s.ceilingCabinet === 'over' ? 'both' : s.toCeiling ? 'tall' : 'upper'

/**
 * Make an upper cabinet's run so. One alone at the ceiling is made as tall as one there usually is; an upper cabinet
 * from that, as tall as one usually is.
 */
function setUpperKind(s: PlanSymbol, v: UpperKind) {
  const was = upperKind(s)
  delete s.toCeiling
  delete s.ceilingCabinet
  if (v === 'tall') s.toCeiling = true
  if (v === 'both') s.ceilingCabinet = 'over'
  if (v === 'top') s.ceilingCabinet = 'only'
  if (v === 'top' && was !== 'top') s.height = CEILING_CABINET
  if (v !== 'top' && was === 'top') s.height = SYMBOL_MAP.get(s.type)?.height ?? s.height
}

/** Duplicate and delete, in the header. */
function ItemActions() {
  return (
    <>
      <HeaderAction label={t('Duplicate')} onClick={duplicateSelection}>
        <Copy />
      </HeaderAction>
      <HeaderAction label={t('Delete')} onClick={deleteSelection} danger>
        <Trash2 />
      </HeaderAction>
    </>
  )
}

/** A switch for a light built into an item (an LED strip in a niche, lights under a cabinet…), and the light's settings when it's on. */
/** What hangs on walls at a height that's set. */
const HUNG_AT = new Set(['ac-split', 'towel-rail', 'towel-radiator', 'wall-cabinet', 'range-hood', WALL_MIRROR, BATH_SHELF, 'hand-spray', 'paper-holder', HEATER])

function BuiltInLight({ sym, units, label }: { sym: PlanSymbol; units: Units; label: string }) {
  return (
    <>
      <label className="flex items-center justify-between gap-2 text-sm">
        <span className="flex items-center gap-1.5">
          <Lightbulb className="size-4" /> {label}
        </span>
        <Switch size="sm" checked={!!sym.led} onCheckedChange={(on) => updateSymbol(sym.id, (s) => void (s.led = on || undefined))} />
      </label>
      {sym.led && <LightSection sym={sym} units={units} />}
    </>
  )
}

/**
 * An item's properties: its size, what's particular to it (a shower's glass, a vanity's basin and mirror, a toilet's
 * mounting…), its style and finish, its light, and where it is; each a panel (see Inspector).
 */
function SymbolProps({ sym, units }: { sym: PlanSymbol; units: Units }) {
  const floor = useFloor()
  const def = SYMBOL_MAP.get(sym.type)
  const wallRoom = sym.wall ? floor.rooms.find((r) => r.id === sym.wall!.roomId) : undefined
  const pose = symbolPose(sym, floor.rooms)
  const isLabel = sym.type === 'label'
  const beam = sym.type === 'beam'
  const partition = sym.type === 'partition'
  // For a door or window: the wall's length and the gaps to its two ends.
  const wallLen =
    sym.wall && wallRoom
      ? dist(wallRoom.points[sym.wall.edge], wallRoom.points[(sym.wall.edge + 1) % wallRoom.points.length])
      : 0
  const wallOffset = sym.wall ? (wallLen < sym.width ? wallLen / 2 : Math.min(Math.max(sym.wall.offset, sym.width / 2), wallLen - sym.width / 2)) : 0
  const gapStart = wallOffset - sym.width / 2
  const gapEnd = wallLen - wallOffset - sym.width / 2
  const setOffset = (offset: number) => updateSymbol(sym.id, (s) => void (s.wall = s.wall && { ...s.wall, offset }))
  // For free-standing furniture: the gaps to the walls around it, to center it in the room.
  const free = !sym.wall && !sym.room && !def?.wallMount && !def?.wall
  const gaps = free ? wallGaps(sym, floor.rooms) : {}
  const across = gaps.left !== undefined && gaps.right !== undefined
  const depthwise = gaps.front !== undefined && gaps.back !== undefined
  const centerIn = (axis: 'across' | 'depth' | 'both') =>
    updateSymbol(sym.id, (s) => Object.assign(s, centeredPosition(s, floor.rooms, axis)))
  // Right up against the wall on one side, or turned round to stand with its back to the nearest one.
  const sides = free ? sideGaps(sym, floor) : {}
  const pushTo = (side: Side) => {
    const p = pushedTo(sym, floor, side)
    if (p) updateSymbol(sym.id, (s) => Object.assign(s, p))
  }
  const backed = free && BACK_TO_WALL.has(sym.type) ? backToNearestWall(sym, floor) : null
  const isBacked = !!backed && Math.abs(backed.x - sym.x) < 0.5 && Math.abs(backed.y - sym.y) < 0.5 && Math.abs(backed.rotation - sym.rotation) < 0.5
  const fmt = (v?: number) => (v === undefined ? '–' : formatLength(v, units))

  // Its size: what it has (a column's height is the room's, a wall-hung toilet's its box's…). An upper cabinet's up to
  // the ceiling has none; its height is the upper's, or (alone at the ceiling) the one up there's.
  const upper = upperKind(sym)
  const panelling = sym.type === PANEL
  const fitted = FITTED.has(sym.type)
  const corner = sym.type === DRESSING
  const media = sym.type === MEDIA
  const spot = sym.type === 'spot'
  const heater = sym.type === HEATER
  const wallMirror = sym.type === WALL_MIRROR
  // One plastered in has no frame to color.
  const unframed = spot && isRecessed(sym) && spotOf(sym).rim === 'none'
  const toCeiling = upper === 'tall' || (sym.type === 'washer-cabinet' && !!sym.toCeiling) || (panelling && !!sym.toCeiling && sym.panel?.layout !== 'low')
  const run = sym.type === 'wall-cabinet' ? upperCabinets(sym, floor) : []
  const upperRun =
    upper === 'tall'
      ? t('{height} tall: from where it’s hung up to the ceiling over it (a gypsum one, where there is).', { height: formatLength(run[0].y1 - run[0].y0, units) })
      : upper === 'both'
        ? run[1]
          ? t('The one over it: {height}, up to the ceiling.', { height: formatLength(run[1].y1 - run[1].y0, units) })
          : t('There’s no room for one over it under the ceiling.')
        : upper === 'top'
          ? t('Up at the ceiling, from {height} off the floor.', { height: formatLength(run[0].y0, units) })
          : undefined
  const dims = (
    [
      ['width', isRound(sym.type) || (wallMirror && sym.mirrorShape === 'round') ? t('Diameter') : corner ? t('Drawer side') : beam || partition || media ? t('Length') : t('Width'), true],
      ['depth', isLabel ? t('Text size') : beam ? t('Width') : partition ? t('Thickness') : panelling ? t('Stands out') : corner ? t('Dressing side') : media ? t('Desk’s depth') : t('Depth'), !sym.wall && !isRound(sym.type)],
      [
        'height',
        sym.type === 'gypsum-box'
          ? t('Drop')
          : beam
            ? t('Below the ceiling')
            : def?.fixture === 'switch' || sym.type === 'outlet'
              ? t('Mount height')
              : sym.type === 'shower' && sym.glassToCeiling
                ? t('Door height')
                : t('Height'),
        // A wall-hung toilet's is its box's (see its mounting); a walk-in shower's glass up to the ceiling has none.
        !isLabel &&
          !def?.fullHeight &&
          (!partition || !!sym.partial) &&
          !(sym.type === 'toilet' && sym.mount === 'wall') &&
          !(sym.type === 'shower' && sym.glassToCeiling && sym.walkIn) &&
          !(wallMirror && sym.mirrorShape === 'round') &&
          !toCeiling,
      ],
    ] as [Dim, string, boolean][]
  ).filter(([, , shown]) => shown && !spot)
  const sizeSummary = [
    isLabel ? sym.label : undefined,
    sym.type === 'tv' ? `${tvInches(sym.width)}″` : undefined,
    heater ? heaterSaid(sym) : undefined,
    spot ? spotSizeSummary(sym, units) : dims.map(([d]) => formatLength(sym[d], units)).join(' × '),
    def?.fullHeight ? t('floor to ceiling') : undefined,
    toCeiling ? t('up to the ceiling') : undefined,
    upper === 'top' ? t('at the ceiling') : undefined,
  ]
    .filter(Boolean)
    .join(' · ')

  // Its options, each a little block and a word or two on how it's set.
  const options: { key: string; node: ReactNode; said?: string }[] = []
  if (sym.type === 'oven-tower') {
    const opts: [string, string][] = [
      ['micro', 'Oven + microwave'],
      ['oven', 'Oven'],
      ['two-ovens', 'Two ovens'],
    ]
    options.push({
      key: 'appliances',
      said: said(opts, sym.appliances ?? 'micro'),
      node: (
        <Choice
          label={t('Built in')}
          value={sym.appliances ?? 'micro'}
          onChange={(v) => updateSymbol(sym.id, (s) => void (v === 'micro' ? delete s.appliances : (s.appliances = v as 'oven' | 'two-ovens')))}
          options={opts.map(([value, label]) => ({ value, label: t(label) }))}
        />
      ),
    })
  }
  if (sym.type === 'door-barn' || sym.type === 'door-pocket') {
    const counts: [string, string][] = [
      ['one', 'One'],
      ['two', 'Two, parting'],
    ]
    const pocket = sym.type === 'door-pocket' ? pocketRoom(sym, floor) : null
    options.push({
      key: 'leaves',
      said: sym.leaves === 2 ? t('two leaves, parting') : undefined,
      node: (
        <Choice
          label={t('Leaves')}
          value={sym.leaves === 2 ? 'two' : 'one'}
          onChange={(v) => updateSymbol(sym.id, (s) => void (v === 'two' ? (s.leaves = 2) : delete s.leaves))}
          options={counts.map(([value, label]) => ({ value, label: t(label) }))}
        >
          <p className="text-xs text-muted-foreground">
            {sym.leaves === 2
              ? sym.type === 'door-pocket'
                ? t('Two leaves meeting in the middle, each sliding into the wall on its side.')
                : t('Two panels meeting in the middle, each sliding along the wall on its side.')
              : sym.type === 'door-pocket'
                ? sym.flipX
                  ? t('It slides into the wall on its right; flip it for its left.')
                  : t('It slides into the wall on its left; flip it for its right.')
                : sym.flipX
                  ? t('It slides along the wall to its right; flip it for its left.')
                  : t('It slides along the wall to its left; flip it for its right.')}
            {pocket && !pocket.thick && ' ' + t('A pocket door needs a wall about {t} thick for its cavity, or more.', { t: formatLength(POCKET_WALL, units) })}
            {pocket &&
              !pocket.long &&
              ' ' +
                t('There’s {room} of wall beside it for its leaf to slide into, of the {needs} it needs.', {
                  room: formatLength(pocket.room, units),
                  needs: formatLength(pocket.needs, units),
                })}
          </p>
        </Choice>
      ),
    })
  }
  if (sym.type === 'kitchen-island') {
    const opts: [string, string][] = [
      ['none', 'Nothing'],
      ['hob', 'Hob'],
      ['sink', 'Sink'],
    ]
    options.push({
      key: 'island',
      said: [sym.islandTop ? said(opts, sym.islandTop) : undefined, sym.stool !== false ? t('Stools') : undefined].filter(Boolean).join(' · '),
      node: (
        <>
          <Choice
            label={t('In the top')}
            value={sym.islandTop ?? 'none'}
            onChange={(v) => updateSymbol(sym.id, (s) => void (v === 'none' ? delete s.islandTop : (s.islandTop = v as 'hob' | 'sink')))}
            options={opts.map(([value, label]) => ({ value, label: t(label) }))}
          />
          <label className="flex items-center justify-between gap-2 text-sm">
            <span>{t('Stools')}</span>
            <Switch size="sm" checked={sym.stool !== false} onCheckedChange={(on) => updateSymbol(sym.id, (s) => void (on ? delete s.stool : (s.stool = false)))} />
          </label>
        </>
      ),
    })
  }
  if (sym.type === 'wall-cabinet') {
    const shapes: [string, string][] = [
      ['straight', 'Straight'],
      ['corner', 'Corner'],
    ]
    options.push({
      key: 'shape',
      said: sym.corner ? t('Corner') : undefined,
      node: (
        <Choice
          label={t('Shape')}
          value={sym.corner ? 'corner' : 'straight'}
          onChange={(v) =>
            updateSymbol(sym.id, (s) => {
              // Its back kept on the wall it's on.
              const usual = def?.depth ?? 35
              keepBack(s, v === 'corner' ? UPPER_CORNER : usual)
              setCorner(s, v === 'corner', usual)
            })
          }
          options={shapes.map(([value, label]) => ({ value, label: t(label) }))}
        >
          {sym.corner && (
            <p className="text-xs text-muted-foreground">
              {t('An L into the corner, as the corner base unit is: its width along the wall at its back, its depth along the one at its side. Flip it for the other corner.')}
            </p>
          )}
        </Choice>
      ),
    })
    const kinds: [UpperKind, string, string][] = [
      ['upper', 'Upper cabinet', 'As tall as it’s made, where it’s hung'],
      ['tall', 'Up to the ceiling', 'The upper cabinet itself, up to the ceiling'],
      ['both', 'And one over it', 'Another cabinet over it, from its top up to the ceiling'],
      ['top', 'At the ceiling only', 'Just a cabinet up at the ceiling, none under it'],
    ]
    options.push({
      key: 'cabinets',
      said: said(
        kinds.map(([v, label]) => [v, label]),
        upper,
      ),
      node: (
        <Choice
          label={t('Cabinets')}
          value={upper}
          onChange={(v) => updateSymbol(sym.id, (s) => setUpperKind(s, v))}
          options={kinds.map(([value, label, title]) => ({ value, label: t(label), title: t(title) }))}
        >
          <p className="text-xs text-muted-foreground">
            {upper === 'both'
              ? t('Two cabinets, one over the other: the upper where it’s hung, and over it one up to the ceiling (a gypsum one, where there is).')
              : upper === 'top'
                ? t('A cabinet up at the ceiling (a gypsum one, where there is), as tall as it’s made; nothing under it.')
                : upper === 'tall'
                  ? t('The upper cabinet goes on up to the ceiling (a gypsum one, where there is).')
                  : t('Or up to the ceiling, with another over it, or just one up at the ceiling.')}
          </p>
        </Choice>
      ),
    })
    const opts: [string, string][] = [
      ['doors', 'Doors'],
      ['glass', 'Glass doors'],
      ['open', 'Open shelves'],
    ]
    options.push({
      key: 'fronts',
      said: said(opts, sym.fronts ?? 'doors'),
      node: (
        <Choice
          label={t('Fronts')}
          value={sym.fronts ?? 'doors'}
          onChange={(v) => updateSymbol(sym.id, (s) => void (v === 'doors' ? delete s.fronts : (s.fronts = v as 'glass' | 'open')))}
          options={opts.map(([value, label]) => ({ value, label: t(label) }))}
        />
      ),
    })
  }
  if (sym.type === 'towel-rail' || sym.type === 'towel-radiator') {
    options.push({
      key: 'towel',
      said: sym.towel !== false ? t('Towel on it') : undefined,
      node: (
        <label className="flex items-center justify-between gap-2 text-sm">
          <span>{t('Towel on it')}</span>
          <Switch size="sm" checked={sym.towel !== false} onCheckedChange={(on) => updateSymbol(sym.id, (s) => void (on ? delete s.towel : (s.towel = false)))} />
        </label>
      ),
    })
  }
  if (sym.type === BATH_SHELF) {
    options.push({
      key: 'things',
      said: sym.towel !== false ? t('Towels and bottles') : t('Empty'),
      node: (
        <label className="flex items-center justify-between gap-2 text-sm">
          <span>{t('Towels and bottles on it')}</span>
          <Switch size="sm" checked={sym.towel !== false} onCheckedChange={(on) => updateSymbol(sym.id, (s) => void (on ? delete s.towel : (s.towel = false)))} />
        </label>
      ),
    })
  }
  if (sym.type === 'dressing-table') {
    options.push({
      key: 'stool',
      said: sym.stool !== false ? t('Stool') : undefined,
      node: (
        <label className="flex items-center justify-between gap-2 text-sm">
          <span>{t('Stool')}</span>
          <Switch size="sm" checked={sym.stool !== false} onCheckedChange={(on) => updateSymbol(sym.id, (s) => void (on ? delete s.stool : (s.stool = false)))} />
        </label>
      ),
    })
  }
  if ((CABINETS.has(sym.type) && sym.type !== 'coffee-corner') || sym.type.startsWith('wardrobe')) {
    const glass = sym.type.startsWith('wardrobe') ? !!sym.glass : hasGlass(sym)
    options.push({
      key: 'glass',
      said: glass ? t('Glass doors') : undefined,
      node: (
        <label className="flex items-center justify-between gap-2 text-sm">
          <span>{t('Glass doors')}</span>
          <Switch size="sm" checked={glass} onCheckedChange={(on) => updateSymbol(sym.id, (s) => void (s.glass = sym.type.startsWith('wardrobe') ? on || undefined : on))} />
        </label>
      ),
    })
  }
  if (sym.type === 'window' || sym.type === 'window-wide') options.push({ key: 'divided', said: dividedSaid(sym, units), node: <WindowDivided sym={sym} units={units} /> })
  if (DOOR_DEFAULT[sym.type] && sym.type !== 'shower' && !sym.divided) {
    const doors = sym.doors ?? DOOR_DEFAULT[sym.type]
    const window = sym.type.startsWith('window')
    options.push({
      key: 'doors',
      said: doors === 'sliding' ? t('Sliding') : t('Hinged'),
      node: (
        <>
          <Choice
            label={window ? t('How it opens') : t('Doors')}
            value={doors}
            onChange={(v) => updateSymbol(sym.id, (s) => void (s.doors = v))}
            options={[
              { value: 'hinged', label: t('Hinged') },
              { value: 'sliding', label: t('Sliding') },
            ]}
          />
          {window && <p className="text-xs text-muted-foreground">{t('In 3D, click it once it’s selected to open it or shut it.')}</p>}
        </>
      ),
    })
  }
  if (sym.type === 'window' || sym.type === 'window-wide') options.push({ key: 'glass', said: windowGlassSaid(sym), node: <WindowGlass sym={sym} /> })
  if (sym.type === 'shower-bench' && styleOf(sym) !== 'fold-down') {
    options.push({
      key: 'base',
      said: sym.floating ? t('Floating') : t('To the floor'),
      node: (
        <Choice
          label={t('Base')}
          value={sym.floating ? 'floating' : 'floor'}
          onChange={(v) => updateSymbol(sym.id, (s) => void (v === 'floating' ? (s.floating = true) : delete s.floating))}
          options={[
            { value: 'floor', label: t('To the floor') },
            { value: 'floating', label: t('Floating') },
          ]}
        >
          <p className="text-xs text-muted-foreground">
            {sym.floating ? t("Held on the wall, clear of the floor, so it's easy to clean under.") : t('Built up from the floor.')}{' '}
            {t("Finished like the wall behind it (its tiles, if it's tiled), with a stone top.")}
          </p>
        </Choice>
      ),
    })
  }
  if (sym.type === 'sofa-corner' || sym.type === 'wardrobe-corner') {
    options.push({
      key: 'corner',
      said: sym.flipX ? t('Corner on the right') : t('Corner on the left'),
      node: (
        <Choice
          label={t('Corner on')}
          value={sym.flipX ? 'right' : 'left'}
          onChange={(v) => updateSymbol(sym.id, (s) => void (s.flipX = v === 'right'))}
          options={[
            { value: 'left', label: t('Left') },
            { value: 'right', label: t('Right') },
          ]}
        />
      ),
    })
  }

  // Its look: its style, its finish (frame), its worktop or stone top.
  const look = panelling || fitted || !!STYLES[sym.type] || !!def?.frames || hasWorktop(sym) || sym.type === 'range-hood' || beam || wallMirror || HAS_FITTINGS.has(sym.type)
  // A beam: finished like the walls round it (their tiles) or plain like the ceiling, as chosen or by itself.
  const beamClad = beam ? (beamFinish(sym, floor) ? 'walls' : 'ceiling') : undefined
  // A door flush to the wall is finished like it, in no finish of its own (unless it's clad like the panel over it).
  const frameless = WOOD_DOORS.has(sym.type) && doorFit(sym) === 'wall'
  const hiddenDoor = frameless && !panelOver(sym)
  const lookSummary = [
    panelling ? panelLookSummary(sym) : fitted ? fittedLookSummary(sym) : undefined,
    STYLES[sym.type] && !spot ? t(STYLES[sym.type].find((p) => p.id === styleOf(sym))?.name ?? '') : undefined,
    hiddenDoor ? t('finished like the wall') : def?.frames && !unframed ? t(frameOf(sym)?.name ?? '') : undefined,
    spot ? t('{color} inside', { color: t(SPOT_INSIDES.find((c) => c.hex === insideOf(sym, frameOf(sym)?.hex ?? ''))?.name ?? 'Custom') }) : undefined,
    sym.casing && !frameless ? t('White frame') : undefined,
    wallMirror ? [t(mirrorName(sym.mirrorShape ?? 'rect')), mirrorFrameName(sym)].join(' · ') : undefined,
    fittingsSaid(sym),
    hasWorktop(sym) ? t(worktopOf(sym).name) : undefined,
    sym.type === 'nightstand' ? nightLookSummary(sym) : BEDS.has(sym.type) ? bedLookSummary(sym) : undefined,
    beamClad === 'walls' ? t('Like the walls') : beamClad === 'ceiling' ? t('Like the ceiling') : undefined,
  ]
    .filter(Boolean)
    .join(' · ')

  // Its light: a fixture's, a switch's wiring, or the light built into it.
  const vanity = sym.type === 'bath-vanity'
  const lightLabel = vanity || panelling || media || wallMirror ? undefined : builtInLight(sym)
  // Which switches turn it on, or that none does.
  const wired = givesLight(sym) ? switchesFor(floor, sym.id) : []
  const lit = [lightSummary(sym), wired.length ? wired.map((s) => s.label || t('Switch')).join(', ') : t('no switch')].join(' · ')

  // Where it is: in a wall, or free (turned, against a wall, centered).
  const placeSummary = [
    sym.wall ? t('In wall {n} of {room}', { n: sym.wall.edge + 1, room: wallRoom?.name ?? t('the room') }) : sym.rotation ? `${Math.round(sym.rotation)}°` : undefined,
    def?.sill !== undefined && !NICHES.has(sym.type) ? t('Sill at {height}', { height: formatLength(sym.elevation ?? def.sill ?? 0, units) }) : undefined,
    sym.keep ? t('Kept when designing') : undefined,
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <Inspector item={sym.id} title={t(def?.name ?? sym.type)} kind={def && <Badge variant="secondary">{t(def.category)}</Badge>} actions={<ItemActions />}>
      {sym.type === 'person' ? (
        <Panel id="person" icon={PersonStanding} title={t('Person')} summary={`${formatLength(sym.height, units)} · ${t(POSE_NAMES[sym.pose ?? 'stand'])}`} open>
          <PersonControls sym={sym} units={units} />
        </Panel>
      ) : (
        <Panel id="size" icon={Ruler} title={isLabel ? t('Text') : t('Size')} summary={sizeSummary} open>
          {(isLabel || (sym.label !== undefined && def?.fixture !== 'switch')) && (
            <Field label={t('Text')}>
              {(id) => <TextInput id={id} value={sym.label ?? ''} onChange={(v) => updateSymbol(sym.id, (s) => void (s.label = v))} />}
            </Field>
          )}
          {sym.type === 'tv' && <TvSize sym={sym} />}
          {spot && <SpotSize sym={sym} units={units} />}
          {heater && <HeaterLitres sym={sym} />}
          {dims.map(([dim, label]) => {
            const rule = sizeRule(sym, dim)
            return (
              <Field key={dim} label={label}>
                {(id) =>
                  rule?.fixed ? (
                    <div id={id} className="flex h-8 items-center gap-1.5 text-sm tabular-nums">
                      {formatLength(rule.min, units)}
                      <span className="flex items-center gap-1 text-xs text-muted-foreground">
                        <Lock className="size-3" /> {t('standard size')}
                      </span>
                    </div>
                  ) : (
                    <LengthInput
                      id={id}
                      value={sym[dim]}
                      units={units}
                      onChange={(v) => {
                        if (rule && (v < rule.min || v > rule.max)) {
                          toast(t('{item}: {size} {min} to {max}', { item: def ? t(def.name) : t('This item'), size: label, min: formatLength(rule.min, units), max: formatLength(rule.max, units) }), {
                            description: t('Kept to a size it comes in.'),
                          })
                        }
                        updateSymbol(sym.id, (s) => {
                          const next = resized(s, { [dim]: v })
                          // Against a wall, it keeps its back there as it's made deeper or shallower.
                          if (corner && dim === 'width') keepCorner(s, next.width)
                          if (dim === 'depth' && !s.wall && (def?.wallMount || BACK_TO_WALL.has(s.type))) keepBack(s, next.depth)
                          Object.assign(s, next)
                        })
                      }}
                    />
                  )
                }
              </Field>
            )
          })}
          {def?.fullHeight && <p className="text-xs text-muted-foreground">{t("Floor to ceiling, whatever the room's height.")}</p>}
          {upperRun && <p className="text-xs text-muted-foreground">{upperRun}</p>}
          {panelling && <PanelSize sym={sym} floor={floor} />}
          {fitted && <FittedSize sym={sym} floor={floor} units={units} />}
        </Panel>
      )}

      {spot && (
        <Panel id="spot-type" icon={LampCeiling} title={t('Kind and frame')} summary={spotSummary(sym)} open>
          <SpotType sym={sym} floor={floor} />
        </Panel>
      )}
      {panelling && <PanelLayout sym={sym} units={units} />}
      {corner && <DressingPanels sym={sym} units={units} />}
      {media && <MediaPanels sym={sym} floor={floor} units={units} />}
      {BEDS.has(sym.type) && <BedHeadPanel sym={sym} floor={floor} units={units} />}

      {sym.type === 'shower' && (
        <Panel
          id="shower-glass"
          icon={Columns2}
          title={t('Glass and way in')}
          summary={[
            sym.walkIn ? t('Open way in') : sym.doors === 'sliding' ? t('Sliding door') : t('Hinged door'),
            sym.halfWall !== undefined ? t('on a half wall') : undefined,
            sym.glassToCeiling ? t('glass to the ceiling') : undefined,
          ]
            .filter(Boolean)
            .join(' · ')}
          open
        >
          <ShowerGlass sym={sym} />
        </Panel>
      )}
      {sym.type === NEO && (
        <Panel id="shower-glass" icon={Columns2} title={t('Glass and way in')} summary={cutSaid(sym, units)} open>
          <CutCorner sym={sym} units={units} />
        </Panel>
      )}
      {(sym.type === 'shower' || CORNER_SHOWERS.has(sym.type)) && (
        <Panel
          id="shower-head"
          icon={ShowerHead}
          title={t('Shower head and fittings')}
          summary={[
            sym.showerHead?.side === 'ceiling'
              ? t('From the ceiling, hanging {length}', { length: formatLength(rainDrop(sym, ceilingHeightAt(floor, sym)), units) })
              : t('On a wall'),
            t({ round: 'Round', square: 'Square', rectangle: 'Rectangular', classic: 'Classic' }[sym.headShape ?? 'round']),
            sym.jets ? t('{n} body jets', { n: sym.jets }) : undefined,
            sym.handShower ? t('hand shower') : undefined,
          ]
            .filter(Boolean)
            .join(' · ')}
        >
          <ShowerHeadPicker sym={sym} />
          <ShowerFittings sym={sym} />
        </Panel>
      )}
      {sym.type === 'toilet' && (
        <Panel
          id="toilet-mount"
          icon={Toilet}
          title={t('Mounting')}
          summary={
            sym.mount !== 'wall'
              ? t('With its tank')
              : [
                  sym.panOnFloor ? t('Back to wall') : t('Wall-hung'),
                  (sym.tankBox ?? 'ledge') === 'ledge'
                    ? t('box with a shelf, {height}', { height: formatLength(ledgeHeight(sym), units) })
                    : sym.tankBox === 'full'
                      ? t('box to the ceiling')
                      : t('tank in the wall'),
                ].join(' · ')
          }
          open
        >
          <ToiletMount sym={sym} />
        </Panel>
      )}
      {sym.type === 'washer-cabinet' && (
        <Panel id="washer-cabinet" icon={WashingMachine} title={t('Machines and height')} summary={washerSummary(sym)} open>
          <WasherCabinetOptions sym={sym} units={units} />
        </Panel>
      )}
      {sym.type === 'toilet' && sym.mount === 'wall' && sym.tankBox !== 'full' && (
        <Panel id="toilet-cabinet" icon={PanelTop} title={t('Cabinet over it')} summary={toiletCabinetSummary(sym, ceilingHeightAt(floor, sym), units)}>
          <ToiletCabinet sym={sym} floor={floor} units={units} />
        </Panel>
      )}
      {partition && (
        <Panel
          id="partition"
          icon={BrickWall}
          title={t('Height and top')}
          summary={
            !sym.partial
              ? t('Up to the ceiling')
              : [formatLength(sym.height, units), sym.shelf ? t('stone shelf') : undefined, sym.glassTop ? t('glass to the ceiling') : undefined].filter(Boolean).join(' · ')
          }
          open
        >
          <PartitionOptions sym={sym} />
        </Panel>
      )}
      {(sym.type === 'curtain' || sym.type === 'blind') && (
        <Panel
          id="fabric"
          icon={Blinds}
          title={t('Fabric')}
          summary={
            sym.type === 'blind'
              ? `${t((sym.fabric ?? 'screen') === 'blackout' ? 'Blackout' : 'Screen')} · ${t('{pct}% rolled up', { pct: Math.round((sym.open ?? 0) * 100) })}`
              : `${curtainLayers(sym).map((l) => t({ sheer: 'Sheer', curtain: 'Curtain', blackout: 'Blackout' }[l])).join(' + ')} · ${t('{pct}% open', { pct: Math.round((sym.open ?? 0.7) * 100) })}`
          }
          open
        >
          <FabricControls sym={sym} />
        </Panel>
      )}
      {sym.type === 'alcove-niche' && (
        <Panel
          id="alcove"
          icon={SquareDashed}
          title={t('Niches')}
          summary={[
            sym.onlyNiches ? t('Just the niches') : t('Floor to ceiling'),
            `${sym.stack ?? 1} × ${formatLength(sym.height, units)}`,
            t('Sill at {height}', { height: formatLength(sym.elevation ?? ALCOVE_SILL, units) }),
            stoneSill(sym) ? t('stone sill') : undefined,
          ]
            .filter(Boolean)
            .join(' · ')}
          open
        >
          <AlcoveOptions sym={sym} units={units} />
        </Panel>
      )}
      {NICHES.has(sym.type) && (
        <Panel
          id="niche"
          icon={SquareDashed}
          title={t('Niche')}
          summary={[
            t('Sill at {height}', { height: formatLength(sym.elevation ?? def?.sill ?? 0, units) }),
            stoneSill(sym) ? t('stone sill') : undefined,
            sym.shelf ? t('glass shelf') : undefined,
          ]
            .filter(Boolean)
            .join(' · ')}
          open
        >
          <p className="text-xs text-muted-foreground">
            {sym.type === 'shower-niche'
              ? t("Recessed into the wall and lined with the wall's finish (its tiles, if it's tiled).")
              : t("Recessed into the wall and finished like it: painted, or its tiles if it's tiled.")}
          </p>
          <Field label={t('Height from floor')}>
            {(id) => <LengthInput id={id} value={sym.elevation ?? def?.sill ?? 0} units={units} min={0} onChange={(v) => updateSymbol(sym.id, (s) => void (s.elevation = v))} />}
          </Field>
          <p className="-mt-2 text-xs text-muted-foreground">{t('To the bottom of the niche, its sill.')}</p>
          <label className="flex items-center justify-between gap-2 text-sm">
            <span>{t('Stone sill')}</span>
            <Switch size="sm" checked={stoneSill(sym)} onCheckedChange={(on) => updateSymbol(sym.id, (s) => void (s.stoneSill = on))} />
          </label>
          {stoneSill(sym) && <WorktopPicker sym={sym} label={t('Stone')} />}
          <label className="flex items-center justify-between gap-2 text-sm">
            <span>{t('Glass shelf')}</span>
            <Switch size="sm" checked={!!sym.shelf} onCheckedChange={(on) => updateSymbol(sym.id, (s) => void (s.shelf = on || undefined))} />
          </label>
        </Panel>
      )}
      {vanity && <VanityOptions sym={sym} floor={floor} units={units} />}
      {hasThreshold(sym) && sym.wall && (
        <Panel id="door-threshold" icon={Rows2} title={t('Threshold')} summary={thresholdSummary(sym, floor, units)}>
          <ThresholdSection sym={sym} units={units} />
        </Panel>
      )}
      {SLATTED_DOORS.has(sym.type) && sym.wall && (
        <Panel id="door-slats" icon={Columns4} title={panelOver(sym) ? t('Panel over it') : t('Wood slats')} summary={slatsSummary(sym, floor, units)}>
          <DoorSlats sym={sym} floor={floor} units={units} />
        </Panel>
      )}

      {options.length > 0 && (
        <Panel
          id="options"
          icon={SlidersHorizontal}
          title={t('Options')}
          summary={options
            .map((o) => o.said)
            .filter(Boolean)
            .join(' · ')}
          open
        >
          {options.map((o) => (
            <Fragment key={o.key}>{o.node}</Fragment>
          ))}
        </Panel>
      )}

      {look && (
        <Panel id="look" icon={Palette} title={t('Style and finish')} summary={lookSummary}>
          {panelling && <PanelLook sym={sym} units={units} />}
          {fitted && <FittedLooks sym={sym} />}
          {fitted && <FittedLook sym={sym} units={units} />}
          {sym.type === 'nightstand' && <NightLooks sym={sym} />}
          {STYLES[sym.type] && !spot && (
            <Field label={t('Style')}>
              {(id) => (
                <Select
                  value={styleOf(sym)}
                  onValueChange={(v) =>
                    updateSymbol(sym.id, (s) => {
                      s.style = v
                      // Made as tall as it usually is in that style (a slim hood, a tall mantel one).
                      const { height, width, depth } = STYLES[s.type].find((p) => p.id === v) ?? {}
                      if (width) s.width = width
                      if (depth) {
                        if (def?.wallMount) keepBack(s, depth)
                        s.depth = depth
                      }
                      if (height) s.height = height
                      // A track hung on wires, at the height one usually hangs.
                      if (s.type === 'track' && v === 'suspended' && s.elevation === undefined) s.elevation = TRACK_HANG
                    })
                  }
                >
                  <SelectTrigger id={id} size="sm" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(['Modern', 'Classic', 'Industrial'] as const)
                      .filter((kind) => STYLES[sym.type].some((p) => p.kind === kind))
                      .map((kind) => (
                        <SelectGroup key={kind}>
                          <SelectLabel>{t(kind)}</SelectLabel>
                          {STYLES[sym.type]
                            .filter((p) => p.kind === kind)
                            .map((p) => (
                              <SelectItem key={p.id} value={p.id}>
                                {t(p.name)}
                              </SelectItem>
                            ))}
                        </SelectGroup>
                      ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
          )}
          {sym.type === 'range-hood' && styleOf(sym) !== 'built-in' && <p className="text-xs text-muted-foreground">{t('Its chimney goes up to the ceiling.')}</p>}
          {WOOD_DOORS.has(sym.type) && <p className="text-xs text-muted-foreground">{doorStyleHint(styleOf(sym))}</p>}
          {sym.type === 'track' && (
            <>
              <p className="text-xs text-muted-foreground">
                {styleOf(sym) === 'recessed'
                  ? t('Set into the ceiling, a slim trim round it: it needs a gypsum ceiling deep enough for its channel.')
                  : styleOf(sym) === 'trimless'
                    ? t('Set into the ceiling and plastered in, no trim: only its slot shows. It needs a gypsum ceiling.')
                    : styleOf(sym) === 'suspended'
                      ? t('Hung below the ceiling on fine wires; how high, in its light’s settings.')
                      : t('Fixed to the ceiling, the track and its modules below it.')}
              </p>
              <Choice
                label={t('Profile')}
                value={sym.trackProfile ?? 'standard'}
                onChange={(v) => updateSymbol(sym.id, (s) => void (v === 'standard' ? delete s.trackProfile : (s.trackProfile = v as 'slim' | 'wide')))}
                options={[
                  { value: 'slim', label: t('Slim'), title: t('15 mm across') },
                  { value: 'standard', label: t('Standard'), title: t('20 mm across') },
                  { value: 'wide', label: t('Wide'), title: t('35 mm across, for high ceilings') },
                ]}
              />
            </>
          )}
          {sym.type === 'door-barn' && (
            <p className="text-xs text-muted-foreground">
              {styleOf(sym) === 'concealed'
                ? t('A flat panel close to the wall, its track hidden behind its top: no rail, no hangers to see.')
                : styleOf(sym) === 'ceiling'
                  ? t('Its track set into the ceiling (a gypsum one, where there is), its panel from the floor up to it.')
                  : t('A boarded panel hung by straps and wheels from a steel rail on show.')}
            </p>
          )}
          {def?.frames && !hiddenDoor && !unframed && <FramePicker sym={sym} frames={def.frames} label={def.frameLabel && t(def.frameLabel)} />}
          {wallMirror && <MirrorLook sym={sym} />}
          {HAS_FITTINGS.has(sym.type) && <Fittings sym={sym} floor={floor} />}
          {spot && <SpotInside sym={sym} />}
          {(WOOD_DOORS.has(sym.type) || sym.type === 'door-pocket') && !frameless && (
            <Choice
              label={t('Its frame')}
              value={sym.casing ? 'white' : 'door'}
              onChange={(v) => updateSymbol(sym.id, (s) => void (v === 'white' ? (s.casing = '#f5f5f4') : delete s.casing))}
              options={[
                { value: 'door', label: t('Like the door') },
                { value: 'white', label: t('White') },
              ]}
            />
          )}
          {sym.type === 'nightstand' && <NightLook sym={sym} units={units} />}
          {BEDS.has(sym.type) && <BedFrame sym={sym} />}
          {hasWorktop(sym) && <WorktopPicker sym={sym} label={sym.type === 'shower-bench' ? t('Top') : undefined} />}
          {beamClad && (
            <Choice
              label={t('Finished like')}
              value={beamClad}
              onChange={(v) => updateSymbol(sym.id, (s) => void (s.clad = v))}
              options={[
                { value: 'walls', label: tc('finish', 'The walls') },
                { value: 'ceiling', label: tc('finish', 'The ceiling') },
              ]}
            >
              <p className="text-xs text-muted-foreground">
                {sym.clad
                  ? beamClad === 'walls'
                    ? t("Its sides and underside finished like the room's walls (their tiles, or the paint over them at its height).")
                    : t('Painted like the ceiling.')
                  : t("By itself: tiled like the room's walls where they're tiled up to it, else painted like the ceiling.")}{' '}
                {sym.clad && (
                  <button className="underline underline-offset-2 hover:text-foreground" onClick={() => updateSymbol(sym.id, (s) => void delete s.clad)}>
                    {t('As the walls are')}
                  </button>
                )}
              </p>
            </Choice>
          )}
        </Panel>
      )}

      {def?.fixture === 'switch' && (
        <Panel id="switch" icon={ToggleRight} title={t('Switch wiring')} summary={[sym.label, t('{n} lights', { n: sym.controls?.length ?? 0 })].filter(Boolean).join(' · ')} open>
          <Field label={t('Name')}>
            {(id) => <TextInput id={id} value={sym.label ?? ''} onChange={(v) => updateSymbol(sym.id, (s) => void (s.label = v))} />}
          </Field>
          <SwitchSection sym={sym} />
        </Panel>
      )}
      {def?.fixture && def.fixture !== 'switch' && (
        <Panel id="light" icon={Lightbulb} title={tc('section', 'Light')} summary={spot ? [`${spotOf(sym).beam}°`, lit].join(' · ') : lit} open>
          {spot && <SpotBeam sym={sym} floor={floor} />}
          <LightSection sym={sym} units={units} />
        </Panel>
      )}
      {lightLabel && (
        <Panel id="light" icon={Lightbulb} title={tc('section', 'Light')} summary={sym.led ? lit : t('Off')}>
          <BuiltInLight sym={sym} units={units} label={lightLabel} />
        </Panel>
      )}
      {panelling && (
        <Panel id="light" icon={Lightbulb} title={tc('section', 'Light')} summary={sym.led ? [panelLightSummary(sym), lit].join(' · ') : t('Off')}>
          <PanelLines sym={sym} />
          {sym.led && <LightSection sym={sym} units={units} />}
        </Panel>
      )}
      {media && (
        <Panel id="light" icon={Lightbulb} title={tc('section', 'Light')} summary={sym.led ? [mediaLightSummary(sym), lit].join(' · ') : t('Off')}>
          <MediaLines sym={sym} />
          {sym.led && <LightSection sym={sym} units={units} />}
        </Panel>
      )}
      {wallMirror && (
        <Panel id="light" icon={Lightbulb} title={tc('section', 'Light')} summary={sym.led ? [wallMirrorLit(sym), lit].join(' · ') : t('Off')}>
          <WallMirrorLight sym={sym} units={units} />
        </Panel>
      )}
      {vanity && (
        <Panel id="light" icon={Lightbulb} title={tc('section', 'Light')} summary={sym.led ? [vanityLit(sym), lit].join(' · ') : t('Off')}>
          <VanityLights sym={sym} units={units} />
        </Panel>
      )}

      <Panel id="place" icon={Move} title={t('Position')} summary={placeSummary}>
        {def?.sill !== undefined && !NICHES.has(sym.type) && (
          <Field label={t('Sill height')}>
            {(id) => <LengthInput id={id} value={sym.elevation ?? def.sill ?? 0} units={units} min={0} onChange={(v) => updateSymbol(sym.id, (s) => void (s.elevation = v))} />}
          </Field>
        )}
        {/* (A cabinet alone at the ceiling hangs from it.) */}
        {def?.elevation !== undefined && !def.fixture && (!def.wallMount || HUNG_AT.has(sym.type)) && upper !== 'top' && (
          <Field label={t('Above the floor')}>
            {(id) => <LengthInput id={id} value={sym.elevation ?? def.elevation ?? 0} units={units} min={0} onChange={(v) => updateSymbol(sym.id, (s) => void (s.elevation = v))} />}
          </Field>
        )}
        {heater && <HeaterUnderCeiling sym={sym} floor={floor} units={units} />}
        {sym.wall && (
          <div className="flex items-center justify-between gap-2 rounded-lg bg-primary/10 px-3 py-2 text-sm">
            <span>{t('In wall {n} of {room}', { n: sym.wall.edge + 1, room: wallRoom?.name ?? t('the room') })}</span>
            <Button
              variant="ghost"
              size="xs"
              onClick={() =>
                updateSymbol(sym.id, (s) => {
                  s.wall = undefined
                  s.x = pose.x
                  s.y = pose.y
                  s.rotation = pose.rotation
                })
              }
            >
              <Link2Off /> {t('Detach')}
            </Button>
          </div>
        )}
        {sym.wall && wallLen > 0 && (
          <>
            <Field label={t('Gap to wall start')}>
              {(id) => <LengthInput id={id} value={Math.max(0, gapStart)} units={units} min={0} onChange={(v) => setOffset(v + sym.width / 2)} />}
            </Field>
            <Field label={t('Gap to wall end')}>
              {(id) => <LengthInput id={id} value={Math.max(0, gapEnd)} units={units} min={0} onChange={(v) => setOffset(wallLen - v - sym.width / 2)} />}
            </Field>
            <Button variant="outline" size="sm" className="w-full" disabled={Math.abs(gapStart - gapEnd) < 0.5} onClick={() => setOffset(wallLen / 2)}>
              <AlignHorizontalJustifyCenter /> {Math.abs(gapStart - gapEnd) < 0.5 ? t('Centered on the wall') : t('Center on wall')}
            </Button>
          </>
        )}
        {def?.wall && !sym.wall && <p className="text-xs text-muted-foreground">{t('Drag it onto a wall to insert it.')}</p>}
        {free && (across || depthwise || Object.keys(sides).length > 0) && (
          <div className="space-y-2 rounded-lg bg-muted/60 p-3">
            <p className="text-sm font-medium">{t('Position in the room')}</p>
            {(
              [
                [t('Side to side'), 'across', gaps.left, gaps.right, across],
                [t('Front to back'), 'depth', gaps.back, gaps.front, depthwise],
              ] as const
            ).map(([label, axis, a, b, ok]) => {
              const centered = ok && Math.abs(a! - b!) < 0.5
              return (
                <div key={axis} className="flex items-center justify-between gap-2 text-sm">
                  <span className="min-w-0">
                    <span className="text-muted-foreground">{label}</span>
                    <span className="ms-2 tabular-nums">
                      {fmt(a)} · {fmt(b)}
                    </span>
                  </span>
                  <Button variant="outline" size="xs" disabled={!ok || centered} onClick={() => centerIn(axis)}>
                    {centered ? t('Centered') : t('Center')}
                  </Button>
                </div>
              )
            })}
            {across && depthwise && (
              <Button variant="outline" size="sm" className="w-full" onClick={() => centerIn('both')}>
                <AlignHorizontalJustifyCenter /> {t('Center in the room')}
              </Button>
            )}
            <PushRow gaps={sides} rotation={sym.rotation} onPush={pushTo} fmt={fmt} piece />
            {backed && (
              <Button
                variant="outline"
                size="sm"
                className="w-full"
                disabled={isBacked}
                onClick={() => updateSymbol(sym.id, (s) => void Object.assign(s, { x: backed.x, y: backed.y, rotation: backed.rotation }))}
              >
                <ArrowUpToLine /> {isBacked ? t('Against the wall') : t('Back to the nearest wall')}
              </Button>
            )}
            <p className="text-xs text-muted-foreground">
              {backed
                ? t("Gaps to the nearest wall on each side. Dragged close to a wall it's pulled right up against it, turned to face the room, and it lines up with the pieces around it; near the middle it snaps to that. Hold Ctrl to place it freely.")
                : t("Gaps to the nearest wall on each side. Dragged close to a wall it's pulled right up against it and it lines up with the pieces around it; near the middle it snaps to that. Hold Ctrl to place it freely.")}
            </p>
          </div>
        )}
        {!sym.wall && (
          <Field label={t('Rotation')}>
            {(id) => (
              <NumberInput id={id} value={sym.rotation} step={15} suffix="°" onChange={(v) => updateSymbol(sym.id, (s) => void (s.rotation = ((v % 360) + 360) % 360))} />
            )}
          </Field>
        )}
        <div className="flex flex-wrap gap-2">
          {!sym.wall && (
            <Button variant="outline" size="sm" onClick={() => updateSymbol(sym.id, (s) => void (s.rotation = (s.rotation + 90) % 360))}>
              <RotateCw /> 90°
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => updateSymbol(sym.id, (s) => void (s.flipX = !s.flipX))}>
            <FlipHorizontal2 /> {sym.wall ? t('Hinge side') : tc('flip', 'Mirror')}
          </Button>
          {/* (Panelling, and what's built to fit a wall, have only the one face.) */}
          {!panelling && !fitted && (
            <Button variant="outline" size="sm" onClick={() => updateSymbol(sym.id, (s) => void (s.flipY = !s.flipY))}>
              <FlipVertical2 /> {sym.wall ? t('Swing side') : t('Flip front/back')}
            </Button>
          )}
        </div>
        {sym.type === 'sofa-table' && (
          <div className="space-y-1.5">
            <Button
              variant="outline"
              size="sm"
              className="w-full"
              onClick={() => {
                if (!placeBehindSofa(sym.id)) toast.error(t('There is no sofa near it. Move it close to the back of one first.'))
              }}
            >
              <Sofa /> {t('Put it behind the sofa')}
            </Button>
            <p className="text-xs text-muted-foreground">{t("Drag it near a sofa's back (or either back of a corner sofa) and it tucks in behind it.")}</p>
          </div>
        )}
        {beam && (
          <div className="space-y-1.5">
            <Button
              variant="outline"
              size="sm"
              className="w-full"
              onClick={() => {
                const span = beamSpan(sym, floor.rooms, sym.rotation)
                if (span) updateSymbol(sym.id, (b) => void Object.assign(b, span))
                else toast.error(t('There are no walls either side of it that way.'))
              }}
            >
              <MoveHorizontal /> {t('Wall to wall')}
            </Button>
            <p className="text-xs text-muted-foreground">
              {t("Hung from the ceiling slab, drawn dashed over what's under it, as plans show what's overhead: pick it by its outline or its centre line (picked, anywhere in it). A gypsum ceiling lower than it hides it. Suggested designs keep tall furniture and ceiling spots clear of it.")}
            </p>
          </div>
        )}
        {(sym.type === 'column' || sym.type === 'wall-post') && (
          <div className="space-y-1.5">
            <Button
              variant="outline"
              size="sm"
              className="w-full"
              onClick={() => {
                if (!convertColumns([sym.id], sym.type === 'column' ? 'wall' : 'free')) toast.error(t('There is no wall near it. Move it up to a wall first.'))
              }}
            >
              <Columns2 /> {sym.type === 'column' ? t('Build it into the wall') : t('Make it free-standing')}
            </Button>
            <p className="text-xs text-muted-foreground">
              {sym.type === 'column'
                ? t('Moves it against the nearest wall, standing out of it into the room. The gypsum ceiling, hidden lights and shadow gaps then go around it.')
                : t('Makes it a column on its own, away from the walls, where it is now.')}
            </p>
          </div>
        )}
        {!sym.wall && !sym.room && sym.type !== 'label' && (
          <KeepSwitch checked={!!sym.keep} onChange={(on) => updateSymbol(sym.id, (s) => void (on ? (s.keep = true) : delete s.keep))} />
        )}
      </Panel>
    </Inspector>
  )
}

function FloorAndProjectProps() {
  const project = useEditor((s) => s.project)
  const floor = useFloor()
  const commit = useEditor((s) => s.commit)
  return (
    <Inspector item={`floor:${floor.id}`} icon={Layers} title={floor.name} kind={<Badge variant="secondary">{t('Floor')}</Badge>}>
      <Panel id="floor" icon={Layers} title={t('Floor')} summary={t('Walls {height} high', { height: formatLength(floor.height, project.units) })} open>
        <Field label={t('Name')}>
          {(id) => (
            <TextInput
              id={id}
              value={floor.name}
              onChange={(v) =>
                commit((d) => {
                  draftFloor(d).name = v
                })
              }
            />
          )}
        </Field>
        <Field label={t('Wall height')}>
          {(id) => (
            <LengthInput
              id={id}
              value={floor.height}
              units={project.units}
              onChange={(v) =>
                commit((d) => {
                  draftFloor(d).height = v
                })
              }
            />
          )}
        </Field>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            const n = autoDimension()
            toast(n ? t('Added overall dimensions.') : t('Overall dimensions are already there (or the floor is empty).'))
          }}
        >
          <Ruler /> {t('Add overall dimensions')}
        </Button>
      </Panel>
      {floor.underlay && (
        <Panel id="underlay" icon={ImageIcon} title={t('Background drawing')} summary={floor.underlay.visible ? `${t('Shown')} · ${Math.round(floor.underlay.opacity * 100)}%` : t('Hidden')}>
          <label className="flex items-center justify-between text-sm">
            {t('Show while editing')}
            <Switch
              checked={floor.underlay.visible}
              onCheckedChange={(v) =>
                commit((d) => {
                  const u = draftFloor(d).underlay
                  if (u) u.visible = v
                })
              }
            />
          </label>
          <div className="space-y-2">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">{t('Opacity')}</span>
              <span className="tabular-nums">{Math.round(floor.underlay.opacity * 100)}%</span>
            </div>
            <Slider
              min={0.1}
              max={1}
              step={0.05}
              value={[floor.underlay.opacity]}
              onValueChange={([v]) =>
                useEditor.getState().mutate((d) => {
                  const u = draftFloor(d).underlay
                  if (u) u.opacity = v
                })
              }
            />
          </div>
          <p className="text-xs text-muted-foreground">{t("Only shown while editing. It isn't exported or shown in 3D.")}</p>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              commit((d) => {
                draftFloor(d).underlay = undefined
              })
            }
          >
            <ImageOff /> {t('Remove drawing')}
          </Button>
        </Panel>
      )}
      <Panel id="project" icon={FolderOpen} title={t('Project')} summary={`${project.name} · ${project.units === 'metric' ? t('Metric (m, cm)') : t('Imperial (ft, in)')}`} open>
        <Field label={t('Name')}>{(id) => <TextInput id={id} value={project.name} onChange={(v) => commit((d) => void (d.name = v))} />}</Field>
        <Field label={t('Units')}>
          {(id) => (
            <Select value={project.units} onValueChange={(v) => commit((d) => void (d.units = v as Units))}>
              <SelectTrigger id={id} className="w-full" size="sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="metric">{t('Metric (m, cm)')}</SelectItem>
                <SelectItem value="imperial">{t('Imperial (ft, in)')}</SelectItem>
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t('Default wall')}>
          {(id) => <LengthInput id={id} value={project.defaultWallThickness} units={project.units} min={1} onChange={(v) => commit((d) => void (d.defaultWallThickness = v))} />}
        </Field>
      </Panel>
      <Panel id="help" icon={CircleHelp} title={t('Getting started')} summary={t('Drawing rooms, adding items, moving round')} open>
        <ul className="list-disc space-y-1.5 ps-4 text-xs leading-relaxed text-muted-foreground">
          <li>{t('Press R and drag to draw a rectangular room, or P to click out any shape.')}</li>
          <li>{t('While drawing, type a length (e.g. 3.5) and press Enter for exact walls.')}</li>
          <li>{t("Add doors, windows and furniture from the Library tab. Dragged up to a wall, they're pulled flush against it.")}</li>
          <li>{t('One open space with two looks (a reception and its corridor)? Divide it with S: two rooms, each with its own floor, ceiling and lights, and no wall between them.')}</li>
          <li>{t('Scroll to zoom, drag empty space to pan, double-click a room to zoom to it. Switch to 3D at the top.')}</li>
        </ul>
        <Button variant="outline" size="sm" className="mt-3 w-full" onClick={startTour}>
          <CircleHelp /> {t('Take the tour')}
        </Button>
      </Panel>
    </Inspector>
  )
}

/** Buttons that push a piece (or several) right up against the wall on one side; each arrow points the way it goes. */
function PushRow({
  gaps,
  rotation,
  onPush,
  fmt,
  piece,
}: {
  gaps: Partial<Record<Side, number>>
  rotation: number
  onPush: (side: Side) => void
  fmt: (v?: number) => string
  /** One piece, whose sides are its own (else: up, down, left and right on the plan). */
  piece?: boolean
}) {
  const turn: Record<Side, number> = { right: 0, front: 90, left: 180, back: 270 }
  const label = (side: Side) =>
    piece
      ? t({ back: 'Its back up to the wall', front: 'Its front up to the wall', left: 'This side up to the wall', right: 'This side up to the wall' }[side])
      : t({ back: 'Move them up to the wall', front: 'Move them down to the wall', left: 'Move them left to the wall', right: 'Move them right to the wall' }[side])
  return (
    <div className="flex items-center justify-between gap-2 text-sm">
      <span className="text-muted-foreground">{t('Up to the wall')}</span>
      <div className="flex gap-1">
        {(['left', 'back', 'front', 'right'] as const)
          // In the order they point on screen: left, up, down, right.
          .map((side) => ({ side, way: Math.round((((rotation + turn[side]) % 360) + 360) % 360 / 90) % 4 }))
          .sort((a, b) => [2, 3, 1, 0].indexOf(a.way) - [2, 3, 1, 0].indexOf(b.way))
          .map(({ side }) => {
            const g = gaps[side]
            const there = g !== undefined && Math.abs(g) < 0.5
            return (
              <Tooltip key={side}>
                <TooltipTrigger asChild>
                  <span>
                    <Button
                      variant="outline"
                      size="icon-xs"
                      disabled={g === undefined || there}
                      onClick={() => onPush(side)}
                      aria-label={label(side)}
                    >
                      <ArrowRight style={{ transform: `rotate(${rotation + turn[side]}deg)` }} />
                    </Button>
                  </span>
                </TooltipTrigger>
                <TooltipContent>
                  {g === undefined ? t('No wall that way') : there ? t('Against the wall') : t('{what}, {gap} away', { what: label(side), gap: fmt(g) })}
                </TooltipContent>
              </Tooltip>
            )
          })}
      </div>
    </div>
  )
}

export function PropertiesPanel() {
  const units = useEditor((s) => s.project.units)
  const multi = useEditor((s) => (s.selection?.kind === 'multi' ? s.selection.items : null))
  const room = useSelectedRoom()
  const sym = useSelectedSymbol()
  const dim = useEditor((s) => {
    const sel = s.selection
    return sel?.kind === 'dimension' ? currentFloor(s).dimensions?.find((d) => d.id === sel.id) : undefined
  })
  const view = useEditor((s) => {
    const sel = s.selection
    return sel?.kind === 'view' ? currentFloor(s).views?.find((v) => v.id === sel.id) : undefined
  })
  if (multi) return <MultiProps items={multi} />
  if (room) return <RoomProps room={room} units={units} />
  if (sym?.room) return <CoveProps sym={sym} units={units} />
  if (sym) return <SymbolProps sym={sym} units={units} />
  if (dim) return <DimensionProps dim={dim} units={units} />
  if (view) return <ViewProps view={view} units={units} />
  return <FloorAndProjectProps />
}
