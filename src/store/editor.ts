import { produce } from 'immer'
import { toast } from 'sonner'
import { t } from '@/i18n'
import { create } from 'zustand'
import {
  newOutdoor,
  newFloor,
  newProject,
  newRoom,
  newSymbol,
  reattachSymbols,
  rectPoints,
  uid,
} from '@/model/project'
import { add, bbox, crossesItself, dist, dot, inwardNormal, labelPoint, mul, normalize, pointInPolygon, signedArea, sub } from '@/model/geometry'
import { allRefs, clipFootprint, clipSize, copyFloor, copyItems, deleteItems, exists, moveItems, pasteItems, refKey, refsOf, rotateItems, selectionOf, setGroup } from '@/model/items'
import { standClear } from '@/model/panelling'
import { clearOfSurrounds } from '@/model/surround'
import { newSwitchLabel, switchRoom } from '@/model/switches'
import { arrange, arrangeable } from '@/model/arrange'
import type { Arrangement } from '@/model/arrange'
import { boxCenterShift, boxGaps } from '@/model/guides'
import type { Side } from '@/model/guides'
import { isNewer, upgrade } from '@/model/migrate'
import type { Clip } from '@/model/items'
import { CEILING_STYLES, OTHER_LIGHTS, pruneControls, remapEdges, remapEdgeValues, ROOM_LIGHTS } from '@/model/lighting'
import { columnIntoWall, dimensionPoints, findWallSnap, isCovered, isOpen, isOutdoor, ledgeNear, moveWall, roomOuter, SLAB, symbolPose } from '@/model/project'
import { alcoveFit } from '@/model/developed'
import { connectedRooms, dividePoints, followersOf, healOpenings, joinPoints, movedLine, openedPoints, openPair, sharedStretch, wallAcross } from '@/model/divide'
import { beamSpan } from '@/model/beams'
import { personDepth, personSupport } from '@/model/people'
import { behindSofa } from '@/model/placement'
import { LEDGE_HEIGHT, SYMBOL_MAP } from '@/model/symbols'
import { opened } from '@/store/storage'
import type {
  CeilingStyle,
  Dimension,
  Floor,
  PlanLayer,
  PlanSymbol,
  OutdoorKind,
  Point,
  Project,
  Room,
  Selection,
  Tool,
  View,
} from '@/model/types'

export interface Settings {
  snap: boolean
  showGrid: boolean
  showWallLengths: boolean
  showAreas: boolean
  showFloorBelow: boolean
  /** Which floors the 3D view shows. */
  floors3d: 'upToCurrent' | 'all' | 'current'
  showDimensions: boolean
  /** 3D: 0 = night, 1 = full daylight. */
  daylight: number
  /** 3D: show gypsum ceilings (seen from inside rooms). */
  showCeilings: boolean
  /** 3D camera lens: how much of the scene fits in view. */
  lens3d: 'normal' | 'wide' | 'ultra'
  /** 3D: how finely it's drawn; `auto`: as finely as this device manages (see three/quality). */
  quality3d: 'auto' | 'light' | 'balanced' | 'high' | 'ultra'
  /** Plan: library categories (and 'Dimensions', 'Saved views') shown faded and not clickable. */
  faded: string[]
  /** Tracing over a background drawing: how solid the plan is drawn over it (1: solid), and the drawing over the plan. */
  planOpacity: number
  underlayOnTop: boolean
}

export type ViewMode = '2d' | '3d'

const SETTINGS_KEY = 'fp.settings'
const HISTORY_LIMIT = 100

const defaultSettings: Settings = {
  planOpacity: 1,
  underlayOnTop: false,
  snap: true,
  showGrid: true,
  showWallLengths: true,
  showAreas: true,
  showFloorBelow: true,
  floors3d: 'upToCurrent',
  showDimensions: true,
  daylight: 1,
  showCeilings: true,
  lens3d: 'normal',
  quality3d: 'auto',
  faded: [],
}

function loadSettings(): Settings {
  try {
    return { ...defaultSettings, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') }
  } catch {
    return defaultSettings
  }
}

interface EditorState {
  project: Project
  past: Project[]
  future: Project[]
  floorId: string
  selection: Selection | null
  tool: Tool
  viewMode: ViewMode
  /** The 3D view has been opened: it then stays alive (hidden in 2D), so switching back is instant. */
  seen3d: boolean
  layer: PlanLayer
  /** The switch being wired while the wire tool is active. */
  wireSwitch: string | null
  /** On/off per switch id, and per light with no switch (or OTHER_LIGHTS, for all those not set by themselves). Missing = on. */
  lightStates: Record<string, boolean>
  /** Doors shut in 3D, by id (the others stand open). Like the lights, not saved with the plan. */
  doorsClosed: Record<string, boolean>
  view: View
  viewport: { w: number; h: number }
  settings: Settings
  /** Incremented to ask the canvas to zoom-to-fit. */
  fitRequest: number

  /** Open a plan. `stay`: it's a newer copy of the one that's open, so what's being looked at stays as it is. */
  loadProject: (p: Project, stay?: boolean) => void
  /** Apply a change as a new undo step. */
  commit: (recipe: (draft: Project) => void) => void
  /** Save the current state as an undo step; follow with `mutate` calls (e.g. while dragging). */
  checkpoint: () => void
  /** Apply a change without creating an undo step. */
  mutate: (recipe: (draft: Project) => void) => void
  undo: () => void
  redo: () => void
  setFloor: (id: string) => void
  select: (sel: Selection | null) => void
  setTool: (t: Tool) => void
  setViewMode: (m: ViewMode) => void
  setLayer: (l: PlanLayer) => void
  setWireSwitch: (id: string | null) => void
  setLightState: (id: string, on: boolean) => void
  /** Several at once (a room's). */
  setLightStates: (ids: string[], on: boolean) => void
  setAllLights: (on: boolean) => void
  setDoorsClosed: (ids: string[], closed: boolean) => void
  setView: (v: View | ((v: View) => View)) => void
  setViewport: (w: number, h: number) => void
  setSettings: (s: Partial<Settings>) => void
  requestFit: () => void
}

function apply(p: Project, recipe: (draft: Project) => void) {
  const next = produce(p, recipe)
  return next === p ? p : { ...next, updatedAt: Date.now() }
}

/** A plan shared with this user to view only: nothing changes it. */
export const isViewOnly = (p: Project) => p.access?.role === 'viewer'

/**
 * A plan stepped back (or forward) to through its history. That's a change like any other, made now: by the time it was
 * first made it would seem older than what's saved, and wouldn't be saved over it. Who may do what with it stays as it is.
 */
const steppedTo = (p: Project, current: Project): Project => ({
  ...p,
  ...(p.access !== current.access && { access: current.access }),
  updatedAt: Date.now(),
})

function validSelection(p: Project, floorId: string, sel: Selection | null): Selection | null {
  if (!sel) return null
  const floor = p.floors.find((f) => f.id === floorId)
  if (!floor) return null
  if (sel.kind === 'room') {
    const room = floor.rooms.find((r) => r.id === sel.id)
    if (!room) return null
    const n = room.points.length
    if ((sel.vertex ?? 0) >= n || (sel.edge ?? 0) >= n || sel.vertices?.some((v) => v >= n)) return { kind: 'room', id: sel.id }
    return sel
  }
  if (sel.kind === 'multi') return selectionOf(sel.items.filter((r) => exists(floor, r)))
  if (sel.kind === 'dimension') return floor.dimensions?.some((d) => d.id === sel.id) ? sel : null
  if (sel.kind === 'view') return floor.views?.some((v) => v.id === sel.id) ? sel : null
  return floor.symbols.some((s) => s.id === sel.id) ? sel : null
}

const initial = newProject()
/** The open plan was saved by a newer version (and the warning's up). */
let newerOpen = false

export const useEditor = create<EditorState>((set, get) => ({
  project: initial,
  past: [],
  future: [],
  floorId: initial.floors[0].id,
  selection: null,
  tool: 'select',
  viewMode: '2d',
  seen3d: false,
  layer: 'plan',
  wireSwitch: null,
  lightStates: {},
  doorsClosed: {},
  view: { panX: 200, panY: 150, zoom: 0.8 },
  viewport: { w: 800, h: 600 },
  settings: loadSettings(),
  fitRequest: 0,

  loadProject: (p, stay) => {
    const wasNewer = newerOpen
    opened(p.id)
    // A plan from a newer version: said while it's open.
    newerOpen = isNewer(p)
    if (newerOpen) {
      toast.warning(t('This plan was saved by a newer version of Planbreeze. Reload the page before changing it, so nothing in it is lost.'), {
        id: 'newer-plan',
        duration: Infinity,
        action: { label: t('Reload'), onClick: () => location.reload() },
      })
    } else if (wasNewer) toast.dismiss('newer-plan')
    set((s) => {
      const project = upgrade(p)
      if (stay && p.id === s.project.id && project.floors.some((f) => f.id === s.floorId)) {
        return { project, past: [], future: [], selection: validSelection(project, s.floorId, s.selection) }
      }
      return { project, past: [], future: [], floorId: p.floors[0].id, selection: null, tool: 'select', fitRequest: s.fitRequest + 1 }
    })
  },

  commit: (recipe) => {
    const { project, past } = get()
    if (isViewOnly(project)) return
    const next = standOff(project, heal(apply(project, recipe)))
    if (next === project) return
    // A room can't be made a shape whose walls cross (its area and walls would be nonsense): the change isn't made.
    const crossed = crossedRoom(project, next)
    if (crossed) return refuseCrossing(crossed)
    set({ project: next, past: [...past, project].slice(-HISTORY_LIMIT), future: [] })
  },

  checkpoint: () => {
    const { project, past } = get()
    if (isViewOnly(project)) return
    set({ past: [...past, project].slice(-HISTORY_LIMIT), future: [] })
  },

  mutate: (recipe) => {
    const { project } = get()
    if (!isViewOnly(project)) set({ project: apply(project, recipe) })
  },

  undo: () => {
    const { past, future, project, floorId, selection } = get()
    if (!past.length || isViewOnly(project)) return
    const prev = steppedTo(past[past.length - 1], project)
    const fid = prev.floors.some((f) => f.id === floorId) ? floorId : prev.floors[0].id
    set({
      project: prev,
      past: past.slice(0, -1),
      future: [project, ...future],
      floorId: fid,
      selection: validSelection(prev, fid, selection),
    })
  },

  redo: () => {
    const { past, future, project, floorId, selection } = get()
    if (!future.length || isViewOnly(project)) return
    const next = steppedTo(future[0], project)
    const fid = next.floors.some((f) => f.id === floorId) ? floorId : next.floors[0].id
    set({
      project: next,
      past: [...past, project],
      future: future.slice(1),
      floorId: fid,
      selection: validSelection(next, fid, selection),
    })
  },

  setFloor: (id) => set({ floorId: id, selection: null }),
  select: (selection) => set({ selection }),
  setTool: (tool) =>
    // Shared to view: only the tools for looking around.
    (!isViewOnly(get().project) || tool === 'select' || tool === 'pan' || tool === 'area') &&
    set({
      tool,
      selection: tool === 'select' || tool === 'wire' || tool === 'divide' ? get().selection : null,
      wireSwitch: tool === 'wire' ? get().wireSwitch : null,
    }),
  setViewMode: (viewMode) => set({ viewMode, tool: 'select', ...(viewMode === '3d' && { seen3d: true }) }),
  setLayer: (layer) => set({ layer, tool: 'select', wireSwitch: null }),
  setWireSwitch: (wireSwitch) => set({ wireSwitch }),
  setLightState: (id, on) => get().setLightStates([id], on),
  setLightStates: (ids, on) => set({ lightStates: { ...get().lightStates, ...Object.fromEntries(ids.map((id) => [id, on])) } }),
  setAllLights: (on) => {
    const states: Record<string, boolean> = { [OTHER_LIGHTS]: on }
    for (const f of get().project.floors) for (const s of f.symbols) if (s.type === 'switch') states[s.id] = on
    set({ lightStates: states })
  },
  setDoorsClosed: (ids, closed) => set({ doorsClosed: { ...get().doorsClosed, ...Object.fromEntries(ids.map((id) => [id, closed])) } }),
  setView: (v) => set({ view: typeof v === 'function' ? v(get().view) : v }),
  setViewport: (w, h) => set({ viewport: { w, h } }),
  setSettings: (s) => {
    const settings = { ...get().settings, ...s }
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
    } catch {
      // Storage full or blocked: they apply for now all the same.
    }
    set({ settings })
  },
  requestFit: () => set({ fitRequest: get().fitRequest + 1 }),
}))

// ---------- selectors & helpers ----------

export function currentFloor(s: Pick<EditorState, 'project' | 'floorId'>): Floor {
  return s.project.floors.find((f) => f.id === s.floorId) ?? s.project.floors[0]
}

export const useFloor = () => useEditor(currentFloor)

/** Access the active floor inside a draft project. */
export function draftFloor(d: Project): Floor {
  const id = useEditor.getState().floorId
  return d.floors.find((f) => f.id === id) ?? d.floors[0]
}

export function useSelectedRoom(): Room | undefined {
  return useEditor((s) => {
    const sel = s.selection
    return sel?.kind === 'room' ? currentFloor(s).rooms.find((r) => r.id === sel.id) : undefined
  })
}

export function useSelectedSymbol(): PlanSymbol | undefined {
  return useEditor((s) => {
    const sel = s.selection
    return sel?.kind === 'symbol' ? currentFloor(s).symbols.find((r) => r.id === sel.id) : undefined
  })
}

/** World coordinates of the visible viewport center. */
export function viewCenter(): Point {
  const { view, viewport } = useEditor.getState()
  return { x: (viewport.w / 2 - view.panX) / view.zoom, y: (viewport.h / 2 - view.panY) / view.zoom }
}

// ---------- actions ----------

export function addRoom(points: Point[]) {
  const st = useEditor.getState()
  const floor = currentFloor(st)
  const room = newRoom(floor, points, st.project.defaultWallThickness)
  st.commit((d) => {
    draftFloor(d).rooms.push(room)
  })
  useEditor.setState({ selection: { kind: 'room', id: room.id }, tool: 'select' })
}

export function addOutdoor(points: Point[], kind: OutdoorKind) {
  const st = useEditor.getState()
  const room = newOutdoor(currentFloor(st), points, kind)
  st.commit((d) => {
    draftFloor(d).rooms.push(room)
  })
  useEditor.setState({ selection: { kind: 'room', id: room.id }, tool: 'select' })
}

export function addRectRoomAtCenter(w = 400, h = 300) {
  const c = viewCenter()
  const step = 10
  addRoom(rectPoints(Math.round((c.x - w / 2) / step) * step, Math.round((c.y - h / 2) / step) * step, w, h))
}

export function addLShapeRoomAtCenter() {
  const c = viewCenter()
  const x = Math.round((c.x - 250) / 10) * 10
  const y = Math.round((c.y - 200) / 10) * 10
  addRoom([
    { x, y },
    { x: x + 500, y },
    { x: x + 500, y: y + 200 },
    { x: x + 250, y: y + 200 },
    { x: x + 250, y: y + 400 },
    { x, y: y + 400 },
  ])
}

/** The room under a point, if any. */
export function roomAt(floor: Floor, p: Point): Room | undefined {
  return floor.rooms.find((r) => pointInPolygon(p, r.points))
}

export function applyCeiling(roomId: string, style: CeilingStyle | null) {
  const st = useEditor.getState()
  st.commit((d) => {
    const f = draftFloor(d)
    const room = f.rooms.find((r) => r.id === roomId)
    if (!room) return
    if (!style) {
      room.ceiling = undefined
      return
    }
    const defaults = CEILING_STYLES[style].defaults
    const band = room.ceiling?.band && style !== 'flat' ? room.ceiling.band : defaults.band
    // (A terrace has to have a ceiling over it for that.)
    if (!isCovered(room)) room.covered = true
    room.ceiling = { style, drop: room.ceiling?.drop ?? defaults.drop, band }
    // Cove and floating ceilings come with their hidden LED.
    if ((style === 'cove' || style === 'floating') && !f.symbols.some((s) => s.room === room.id && s.type === 'cove-light')) {
      const c = labelPoint(room.points)
      f.symbols.push({ ...newSymbol('cove-light', c.x, c.y), room: room.id })
    }
  })
  useEditor.setState({ selection: { kind: 'room', id: roomId } })
}

/**
 * A new item as it goes in the open floor at `p`, with what's worked out for it from where that is: a beam from wall to
 * wall, stairs up to the floor above, a switch named after its room…
 */
export function freshSymbol(type: string, p: Point, rotation = 0, wall?: PlanSymbol['wall']): PlanSymbol {
  const st = useEditor.getState()
  const floor = currentFloor(st)
  const def = SYMBOL_MAP.get(type)
  const sym = { ...newSymbol(type, Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10), rotation, wall }
  // A beam runs from wall to wall, the short way across the room it's put in.
  if (type === 'beam') Object.assign(sym, beamSpan(p, floor.rooms) ?? {})
  // Stairs reach the floor above: its height and the slab under it.
  if (type === 'stairs') sym.height = floor.height + SLAB
  if (def?.wall) sym.depth = st.project.defaultWallThickness
  // A half wall lines up with the box of a wall-hung toilet in its room.
  if (sym.type === 'partition' && sym.partial && sym.height === LEDGE_HEIGHT) sym.height = ledgeNear(floor, p) ?? sym.height
  // Niches in an alcove fill the space beside a column in the wall, when there's one there.
  if (sym.type === 'alcove-niche') Object.assign(sym, alcoveFit(floor, p) ?? {})
  // A switch is named after its room (Kitchen S1…).
  if (def?.fixture === 'switch') sym.label = newSwitchLabel(floor, switchRoom(sym, floor.rooms))
  return sym
}

export function addSymbol(type: string, at?: Point, rotation = 0, wall?: PlanSymbol['wall']) {
  const st0 = useEditor.getState()
  const p = at ?? viewCenter()
  const def = SYMBOL_MAP.get(type)
  const floor0 = currentFloor(st0)
  if (def?.ceilingStyle) {
    const sel = st0.selection
    const room = roomAt(floor0, p) ?? (sel?.kind === 'room' ? floor0.rooms.find((r) => r.id === sel.id) : undefined)
    if (room) applyCeiling(room.id, def.ceilingStyle)
    return room ?? null
  }
  const sym = freshSymbol(type, p, rotation, wall)
  if (def?.fixture === 'cove') {
    const sel = st0.selection
    const room = roomAt(floor0, p) ?? (sel?.kind === 'room' ? floor0.rooms.find((r) => r.id === sel.id) : undefined)
    if (!room) return null
    // A room has one of each: show the one it has instead of adding another.
    const has = ROOM_LIGHTS.includes(type) && floor0.symbols.find((s) => s.room === room.id && s.type === type)
    if (has) {
      useEditor.setState({ selection: { kind: 'symbol', id: has.id }, tool: 'select' })
      return has
    }
    sym.room = room.id
  }
  useEditor.getState().commit((d) => {
    draftFloor(d).symbols.push(sym)
  })
  useEditor.setState({ selection: { kind: 'symbol', id: sym.id }, tool: 'select' })
  return sym
}

/**
 * A wall standing on its own from a to b (a partition: drawn end to end with the Wall tool), as thick as the plan's
 * walls and up to the ceiling; picked, for its height and finish to be set.
 */
export function addPartition(a: Point, b: Point) {
  const st = useEditor.getState()
  const len = dist(a, b)
  if (len < 5) return null
  const r1 = (v: number) => Math.round(v * 10) / 10
  const sym: PlanSymbol = {
    ...newSymbol('partition', r1((a.x + b.x) / 2), r1((a.y + b.y) / 2)),
    width: r1(len),
    depth: st.project.defaultWallThickness,
    height: 110,
    rotation: Math.round(((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI) * 100) / 100,
  }
  st.commit((d) => {
    draftFloor(d).symbols.push(sym)
  })
  useEditor.setState({ selection: { kind: 'symbol', id: sym.id }, tool: 'select' })
  return sym
}

/**
 * Turn free-standing columns into ones built into the nearest wall, or back, as one undo step. Returns how many
 * changed (columns with no wall near enough to build them into stay as they are).
 */
export function convertColumns(ids: string[], into: 'wall' | 'free'): number {
  const st = useEditor.getState()
  const floor = currentFloor(st)
  const from = into === 'wall' ? 'column' : 'wall-post'
  const changes = new Map<string, Partial<PlanSymbol>>()
  for (const sym of floor.symbols) {
    if (!ids.includes(sym.id) || sym.type !== from) continue
    const pose = into === 'wall' ? columnIntoWall(sym, floor.rooms) : {}
    if (pose) changes.set(sym.id, { ...pose, type: into === 'wall' ? 'wall-post' : 'column', flipX: false, flipY: false })
  }
  if (changes.size)
    st.commit((d) => {
      for (const s of draftFloor(d).symbols) if (changes.has(s.id)) Object.assign(s, changes.get(s.id))
    })
  return changes.size
}

/**
 * Put a sofa table behind the nearest sofa (or corner sofa). `live` makes no undo step (the end of a drag, which has
 * one). Returns false when there's no sofa near it.
 */
export function placeBehindSofa(id: string, live = false): boolean {
  const st = useEditor.getState()
  const floor = currentFloor(st)
  const table = floor.symbols.find((s) => s.id === id)
  const at = table && behindSofa(table, floor.symbols)
  if (!at) return false
  const recipe = (d: Project) => {
    const s = draftFloor(d).symbols.find((x) => x.id === id)
    if (s) Object.assign(s, at, { flipX: false, flipY: false })
  }
  if (live) st.mutate(recipe)
  else st.commit(recipe)
  return true
}

/**
 * Change a person (height, shoulder width, pose…): their footprint follows, and sitting or lying, they settle onto what
 * they're on. `live` makes no undo step (e.g. at the end of a drag, which has one).
 */
export function updatePerson(id: string, patch: Partial<Pick<PlanSymbol, 'height' | 'width' | 'pose'>> = {}, live = false) {
  const st = useEditor.getState()
  const recipe = (d: Project) => {
    const f = draftFloor(d)
    const s = f.symbols.find((x) => x.id === id)
    if (!s || s.type !== 'person') return
    Object.assign(s, patch)
    if (s.pose === 'stand') delete s.pose
    s.depth = personDepth(s.height, s.width, s.pose)
    const at = personSupport(s, f.symbols)
    if (at) Object.assign(s, { x: at.x, y: at.y, rotation: at.rotation })
  }
  if (live) st.mutate(recipe)
  else st.commit(recipe)
}

export function deleteSelection() {
  const { selection, commit } = useEditor.getState()
  const refs = refsOf(selection)
  if (!refs.length) return
  commit((d) => {
    const f = draftFloor(d)
    deleteItems(f, refs)
    pruneControls(f)
  })
  useEditor.setState({ selection: null })
}

// ---------------------------------------------------------------------------
// Several items at once: clipboard, groups, select all

/** What was copied: the clip, the floor it's from, and when. */
interface Copied {
  clip: Clip
  floorId: string
  at: number
}

/**
 * The clipboard: what was last copied, in this tab or another one open (copies are passed to the others, so they can
 * be pasted into a plan open there). Kept in memory only: plans are saved in the browser's storage, and big copies
 * (photos, tracings) mustn't take their room.
 */
export const useClipboard = create<{ copied: Copied | null }>(() => ({ copied: null }))
const clipChannel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('planbreeze-clipboard') : null
clipChannel?.addEventListener('message', (e: MessageEvent<Copied>) => {
  if (e.data?.clip) useClipboard.setState({ copied: e.data })
})

function setClipboard(clip: Clip, floorId: string) {
  const copied = { clip, floorId, at: Date.now() }
  useClipboard.setState({ copied })
  clipChannel?.postMessage(copied)
}

/** Pastes of the same copy, each shifted a little further on the floor it came from. */
const pastes = { at: 0, n: 0 }

/**
 * Copy the selection: everything on the floor when everything's picked (Ctrl+A), what's faded on the plan too, with
 * the floor's wall height and tracing. Returns how many items were copied.
 */
export function copySelection(): number {
  const st = useEditor.getState()
  const refs = refsOf(st.selection)
  if (!refs.length) return 0
  const floor = currentFloor(st)
  const picked = new Set(refs.map(refKey))
  if (allRefs(floor, st.settings.faded).every((r) => picked.has(refKey(r)))) return copyWholeFloor(floor.id)
  setClipboard(copyItems(floor, refs, st.project.images), st.floorId)
  return refs.length
}

/** Copy everything on a floor, with its wall height and tracing. Returns how many items were copied. */
export function copyWholeFloor(id: string): number {
  const st = useEditor.getState()
  const floor = st.project.floors.find((f) => f.id === id)
  if (!floor) return 0
  const clip = copyFloor(floor, st.project.images)
  setClipboard(clip, id)
  return clipSize(clip)
}

/** What to say about what was just copied (or cut): how much, and how to paste it. */
export function copiedNote(n: number, cut = false) {
  const whole = useClipboard.getState().copied?.clip.floor
  if (whole) {
    return {
      title: cut ? t('Cut everything on {floor}', { floor: whole.name }) : t('Copied everything on {floor}', { floor: whole.name }),
      description: t('Paste it with Ctrl+V, or as a new floor from the floors menu, in this plan or another.'),
    }
  }
  const items = n === 1 ? t('1 item') : t('{n} items', { n })
  return { title: cut ? t('Cut {items}', { items }) : t('Copied {items}', { items }), description: t('Paste with Ctrl+V, on this floor or another.') }
}

/** Into the plan (a draft): the photos a clip's finishes use, that it hasn't got. */
function addPhotos(d: Project, clip: Clip) {
  for (const img of clip.images ?? []) if (!d.images?.some((i) => i.id === img.id)) (d.images ??= []).push(img)
}

export function cutSelection(): number {
  const n = copySelection()
  if (n) deleteSelection()
  return n
}

/**
 * Paste the clipboard onto the current floor: shifted a little each time on the floor it came from, in the same place
 * on another floor (or plan), with the photos its finishes use. A whole floor pasted onto an empty one brings its wall
 * height and tracing too. Returns how many items were added.
 */
export function pasteClipboard(): number {
  const copied = useClipboard.getState().copied
  if (!copied) return 0
  const st = useEditor.getState()
  const sameFloor = copied.floorId === st.floorId
  if (pastes.at !== copied.at) Object.assign(pastes, { at: copied.at, n: 0 })
  pastes.n++
  const off = sameFloor ? 50 * pastes.n : 50 * (pastes.n - 1)
  const { clip } = copied
  let added: ReturnType<typeof pasteItems> = []
  st.commit((d) => {
    const f = draftFloor(d)
    addPhotos(d, clip)
    if (clip.floor && !f.rooms.length && !f.symbols.length) {
      f.height = clip.floor.height
      if (clip.floor.underlay && !f.underlay) f.underlay = clip.floor.underlay
    }
    added = pasteItems(f, clip, off, off)
  })
  useEditor.setState({ selection: selectionOf(added) })
  return added.length
}

/**
 * Paste the clipboard as a floor of its own, above the others: a whole floor with its name, wall height and tracing
 * (all of it, wiring and photos too), into this plan or another.
 */
export function pasteAsFloor() {
  const copied = useClipboard.getState().copied
  if (!copied) return
  const st = useEditor.getState()
  const { clip } = copied
  const name = clip.floor?.name ?? t('Floor {n}', { n: st.project.floors.length })
  const floor = newFloor(st.project.floors.some((f) => f.name === name) ? t('{name} copy', { name }) : name)
  if (clip.floor) {
    floor.height = clip.floor.height
    if (clip.floor.underlay) floor.underlay = clip.floor.underlay
  }
  pasteItems(floor, clip, 0, 0)
  st.commit((d) => {
    addPhotos(d, clip)
    d.floors.push(floor)
  })
  st.setFloor(floor.id)
}

export const hasClipboard = () => !!useClipboard.getState().copied

/** Group the selected items (they're then selected and moved together), or ungroup them. */
export function groupSelection(group: boolean) {
  const st = useEditor.getState()
  const refs = refsOf(st.selection)
  if (!refs.length || (group && refs.length < 2)) return
  const id = group ? uid() : null
  st.commit((d) => setGroup(draftFloor(d), refs, id))
}

/** The selected items' extent, and the rooms around them (the selected rooms themselves don't count as walls to measure to). */
export function selectionBox(floor: Floor, sel: Selection | null) {
  const clip = copyItems(floor, refsOf(sel))
  const pts = clipFootprint(clip)
  const inSel = new Set(clip.rooms.map((r) => r.id))
  return { clip, box: pts.length ? bbox(pts) : null, rooms: floor.rooms.filter((r) => !inSel.has(r.id)) }
}

/** Turn the selection by `deg` (clockwise on the plan) around its middle. */
export function rotateSelection(deg: number) {
  const st = useEditor.getState()
  const { clip, box } = selectionBox(currentFloor(st), st.selection)
  if (!box) return
  const c = { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 }
  st.commit((d) => rotateItems(draftFloor(d), clip, c, deg))
}

/** Move the selection so it sits midway between the walls around it. */
export function centerSelection(axis: 'across' | 'depth' | 'both') {
  const st = useEditor.getState()
  const { clip, box, rooms } = selectionBox(currentFloor(st), st.selection)
  if (!box) return
  const s = boxCenterShift(box, rooms, axis)
  if (s.x || s.y) st.commit((d) => moveItems(draftFloor(d), clip, s.x, s.y))
}

/** Move the selected pieces together right up against the wall on one side of them (left/right, back is up). */
export function pushSelection(side: Side) {
  const st = useEditor.getState()
  const { clip, box, rooms } = selectionBox(currentFloor(st), st.selection)
  if (!box) return
  const g = boxGaps(box, rooms)[side]
  if (g === undefined || Math.abs(g) < 0.05) return
  const r = Math.round(g * 10) / 10
  const [dx, dy] = side === 'left' ? [-r, 0] : side === 'right' ? [r, 0] : side === 'back' ? [0, -r] : [0, r]
  st.commit((d) => moveItems(draftFloor(d), clip, dx, dy))
}

/** Lay the selected pieces (or groups) out in rows (see model/arrange). False if it can't be done. */
export function arrangeSelection(how: Arrangement) {
  const st = useEditor.getState()
  const fl = currentFloor(st)
  const units = arrangeable(fl, refsOf(st.selection))
  const moves = arrange(units, fl.rooms, how)
  if (!moves) return false
  const round = (v: number) => Math.round(v * 10) / 10
  st.commit((d) => {
    const df = draftFloor(d)
    for (const u of units) {
      const p = moves.get(u.id)
      if (p) moveItems(df, copyItems(fl, u.refs), round(p.x - u.x), round(p.y - u.y))
    }
  })
  return true
}

/** Fade a category on the plan, or show it again. */
export function toggleFaded(key: string) {
  const { settings, setSettings } = useEditor.getState()
  setSettings({ faded: settings.faded.includes(key) ? settings.faded.filter((k) => k !== key) : [...settings.faded, key] })
}

/** Rename a room; its switches named after it (Kitchen S1…) take the new name. */
export function renameRoom(id: string, name: string) {
  useEditor.getState().commit((d) => {
    const f = draftFloor(d)
    const room = f.rooms.find((r) => r.id === id)
    if (!room) return
    const old = room.name.trim()
    room.name = name
    const now = name.trim()
    if (!old || old === now) return
    for (const s of f.symbols) {
      if (s.type !== 'switch' || !s.label?.startsWith(`${old} `) || switchRoom(s, f.rooms)?.id !== id) continue
      const rest = s.label.slice(old.length + 1)
      s.label = now ? `${now} ${rest}` : rest
    }
  })
}

export function selectAll() {
  const st = useEditor.getState()
  st.select(selectionOf(allRefs(currentFloor(st), st.settings.faded)))
}

export function removeVertex(roomId: string, index: number) {
  removeVertices(roomId, [index])
}

/** Remove some of a room's corners (at least three stay), as one undo step. False if that would leave too few. */
export function removeVertices(roomId: string, indices: number[]): boolean {
  const st = useEditor.getState()
  const room = currentFloor(st).rooms.find((r) => r.id === roomId)
  const gone = new Set(indices)
  if (!room || !gone.size || room.points.length - gone.size < 3) return false
  st.commit((d) => {
    const r = draftFloor(d).rooms.find((x) => x.id === roomId)!
    r.points = room.points.filter((_, i) => !gone.has(i))
    fixAttachments(d, room)
  })
  useEditor.setState({ selection: { kind: 'room', id: roomId } })
  return true
}

/**
 * Corners that do nothing (on a straight wall, or right on top of the next corner), as detection or tracing tends to
 * leave them: they can go without changing the room. Not where an open wall meets a real one.
 */
export function extraCorners(room: Room): number[] {
  const pts = room.points
  const n = pts.length
  const out: number[] = []
  for (let i = 0; i < n && n - out.length > 3; i++) {
    const prev = pts[(i - 1 + n) % n]
    const p = pts[i]
    const next = pts[(i + 1) % n]
    if (isOpen(room, (i - 1 + n) % n) !== isOpen(room, i)) continue
    const u = sub(p, prev)
    const v = sub(next, p)
    const lu = Math.hypot(u.x, u.y)
    const lv = Math.hypot(v.x, v.y)
    if (lu < 1 || lv < 1) {
      out.push(i)
      continue
    }
    // How far it is off the line from the corner before to the one after.
    const w = sub(next, prev)
    const lw = Math.hypot(w.x, w.y)
    const off = lw < 1 ? 0 : Math.abs(w.x * (p.y - prev.y) - w.y * (p.x - prev.x)) / lw
    if (dot(u, v) > 0 && off < 1.5 && Math.abs(Math.atan2(u.x * v.y - u.y * v.x, dot(u, v))) < (2 * Math.PI) / 180) out.push(i)
  }
  return out
}

/** A corner added on a room's wall `edge`, at the point on it nearest `p`; it's picked, ready to drag. */
export function splitWallAt(roomId: string, edge: number, p: Point) {
  const st = useEditor.getState()
  const room = currentFloor(st).rooms.find((r) => r.id === roomId)
  if (!room) return
  const a = room.points[edge]
  const b = room.points[(edge + 1) % room.points.length]
  const L = dist(a, b)
  if (L < 2) return
  const s = Math.min(L - 1, Math.max(1, dot(sub(p, a), normalize(sub(b, a)))))
  const at = { x: Math.round((a.x + ((b.x - a.x) * s) / L) * 10) / 10, y: Math.round((a.y + ((b.y - a.y) * s) / L) * 10) / 10 }
  st.commit((d) => {
    const r = draftFloor(d).rooms.find((x) => x.id === roomId)!
    r.points.splice(edge + 1, 0, at)
    fixAttachments(d, room)
  })
  useEditor.setState({ selection: { kind: 'room', id: roomId, vertex: edge + 1, vertices: [edge + 1] } })
}

export function splitWall(roomId: string, edge: number) {
  const st = useEditor.getState()
  const room = currentFloor(st).rooms.find((r) => r.id === roomId)
  if (!room) return
  const a = room.points[edge]
  const b = room.points[(edge + 1) % room.points.length]
  st.commit((d) => {
    const r = draftFloor(d).rooms.find((x) => x.id === roomId)!
    r.points.splice(edge + 1, 0, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
    fixAttachments(d, room)
  })
  useEditor.setState({ selection: { kind: 'room', id: roomId, vertex: edge + 1 } })
}

/** Re-attach wall symbols after the room's outline changed (call inside a recipe). */
export function fixAttachments(d: Project, oldRoom: Room, force = false) {
  fixRoom(draftFloor(d), oldRoom, force)
}

/**
 * After a room's outline changed on floor `f`: its doors and windows re-attached, and its per-wall settings carried
 * over to the walls they're on now (`force`: even with as many corners as before, when they're not the same ones).
 */
function fixRoom(f: Floor, oldRoom: Room, force = false) {
  const r = f.rooms.find((x) => x.id === oldRoom.id)
  if (!r) return
  reattachSymbols(f, oldRoom, r)
  // Per-wall settings follow the walls.
  if (r.shadowGaps) r.shadowGaps = remapEdges(oldRoom.points, r.points, r.shadowGaps, force)
  if (r.curtainPockets) r.curtainPockets = remapEdges(oldRoom.points, r.points, r.curtainPockets, force)
  if (r.openEdges) r.openEdges = remapEdges(oldRoom.points, r.points, r.openEdges, force)
  if (r.ceilingBreaks) r.ceilingBreaks = remapEdges(oldRoom.points, r.points, r.ceilingBreaks, force)
  if (r.ceiling?.bands) r.ceiling.bands = remapEdgeValues(oldRoom.points, r.points, r.ceiling.bands, force)
  if (r.wallFinishes) r.wallFinishes = remapEdgeValues(oldRoom.points, r.points, r.wallFinishes, force)
  for (const s of f.symbols) {
    if (s.room === r.id && s.cove?.off) s.cove = { ...s.cove, off: remapEdges(oldRoom.points, r.points, s.cove.off, force) }
  }
}

/** Floors' rooms whose open walls are known to match: they're left be till they change. */
const healed = new WeakSet<Room[]>()

/** Keep the open walls on every floor matched (see healOpenings); part of every change. */
function heal(p: Project): Project {
  const due = p.floors.filter((f) => !healed.has(f.rooms)).map((f) => f.id)
  if (!due.length) return p
  const next = apply(p, (d) => {
    for (const f of d.floors) if (due.includes(f.id)) healOpenings(f, (old) => fixRoom(f, old))
  })
  for (const f of next.floors) healed.add(f.rooms)
  return next
}

/** What stands against wall panelling, or the pilasters round a door outside, kept off it and up against it as it changes (see standClear, clearOfSurrounds). */
function standOff(before: Project, after: Project): Project {
  const floors = after.floors.map((f) => {
    const was = before.floors.find((q) => q.id === f.id)
    return was ? clearOfSurrounds(was, standClear(was, f)) : f
  })
  return floors.some((f, i) => f !== after.floors[i]) ? { ...after, floors } : after
}

/**
 * The arrow keys: what's picked a step that way, as dragging it does. A door or window slides along its wall; a room's
 * picked corners move (one corner, with the corners of rooms open to it that sit on it); its picked wall moves square
 * to itself (the line between two open rooms, for both); a room moves with the rooms open to it; anything else as it is.
 */
export function nudge(dx: number, dy: number) {
  const { selection, commit } = useEditor.getState()
  if (!selection) return
  // The rooms as they are now (not as they're being changed): what reshaping the open line maps their walls from.
  const before = currentFloor(useEditor.getState())
  commit((d) => {
    const f = draftFloor(d)
    if (selection.kind === 'symbol') {
      const s = f.symbols.find((x) => x.id === selection.id)
      if (s?.wall) {
        s.wall.offset += dx || dy
        return
      }
    }
    if (selection.kind === 'room') {
      const room = f.rooms.find((r) => r.id === selection.id)
      if (!room) return
      const step = (p: Point) => ({ x: p.x + dx, y: p.y + dy })
      const corners = selection.vertices ?? (selection.vertex !== undefined ? [selection.vertex] : [])
      if (corners.length) {
        const followers = corners.length > 1 ? [] : followersOf(f, room, [room.points[corners[0]]])
        for (const i of corners) if (room.points[i]) room.points[i] = step(room.points[i])
        for (const o of followers) {
          const r = f.rooms.find((x) => x.id === o.id)
          if (r) r.points[o.index] = step(o.orig)
        }
        return
      }
      if (selection.edge !== undefined) {
        const i = selection.edge
        const pts = room.points
        const a = pts[i]
        const b = pts[(i + 1) % pts.length]
        if (!a || !b) return
        const outward = mul(inwardNormal(a, b, signedArea(pts)), -1)
        // The step square to the wall (along it, nothing).
        const amount = dx * outward.x + dy * outward.y
        if (Math.abs(amount) < 1e-6) return
        if (isOpen(room, i)) {
          const orig = before.rooms.find((r) => r.id === room.id)
          const pair = orig && openPair(before, orig, i)
          const line = pair && movedLine(pair.union, a, b, outward, amount)
          const parts = pair && line && dividePoints(pair.union, line[0], line[1])
          if (!orig || !pair || !line || !parts) return
          const mine = pointInPolygon(sub(mul(add(line[0], line[1]), 0.5), outward), parts[0]) ? 0 : 1
          reshapeOpen(
            f,
            [
              [orig, parts[mine]],
              [pair.other, parts[1 - mine]],
            ],
            pair.poses,
            pair.coves,
            pair.apart,
          )
          return
        }
        room.points = moveWall(pts, i, amount)
        return
      }
      for (const r of connectedRooms(room, f.rooms)) r.points = r.points.map(step)
      return
    }
    moveItems(f, copyItems(f, refsOf(selection)), dx, dy)
  })
}

/**
 * A room reshaped since `prev` so its walls cross one another in `next` (one that did already is let be). New rooms are
 * checked where they're made (drawing, dividing, importing), so copies of one that crossed already can be made.
 */
function crossedRoom(prev: Project, next: Project): Room | null {
  for (const f of next.floors) {
    const before = prev.floors.find((x) => x.id === f.id)
    for (const r of f.rooms) {
      const old = before?.rooms.find((x) => x.id === r.id)
      if (!old || old.points === r.points) continue
      if (crossesItself(r.points) && !crossesItself(old.points)) return r
    }
  }
  return null
}

function refuseCrossing(room: Room) {
  toast.error(t("That would make the walls of {name} cross, so it wasn't changed.", { name: room.name }))
}

/**
 * Match up open walls again after a drag (part of its undo step). A drag that left a room's walls crossing is taken
 * back.
 */
export function healDrag() {
  if (!isViewOnly(useEditor.getState().project)) useEditor.setState((s) => ({ project: heal(s.project) }))
  const st = useEditor.getState()
  const before = st.past[st.past.length - 1]
  if (before && !isViewOnly(st.project)) useEditor.setState((s) => ({ project: standOff(before, s.project) }))
  const crossed = before && crossedRoom(before, st.project)
  if (crossed) {
    useEditor.setState({ project: steppedTo(before, st.project), past: st.past.slice(0, -1) })
    refuseCrossing(crossed)
  }
}

// ---------------------------------------------------------------------------
// Rooms open to each other (see model/divide)

/**
 * Divide a room in two along the line a–b across it, with no wall between the parts: one space, two rooms with their
 * own floors, ceilings and lights. The bigger part stays the room; the other is a new room like it. Returns the new
 * room, or null if the line doesn't cut the room in two.
 */
export function divideRoom(roomId: string, a: Point, b: Point): Room | null {
  const st = useEditor.getState()
  const floor = currentFloor(st)
  const room = floor.rooms.find((r) => r.id === roomId)
  if (!room || isOutdoor(room)) return null
  const parts = dividePoints(room.points, a, b)
  if (!parts) return null
  const [big, small] = Math.abs(signedArea(parts[0])) >= Math.abs(signedArea(parts[1])) ? parts : [parts[1], parts[0]]
  const other: Room = { ...structuredClone(room), id: uid(), name: `${room.name} 2`, points: small }
  // Per-wall settings stay on the walls they were on, whichever part has them now; the line between is open.
  const carry = (r: Room, pts: Point[]) => {
    r.shadowGaps = remapEdges(room.points, pts, room.shadowGaps, true)
    r.curtainPockets = remapEdges(room.points, pts, room.curtainPockets, true)
    r.wallFinishes = remapEdgeValues(room.points, pts, room.wallFinishes, true)
    if (r.ceiling?.bands) r.ceiling.bands = remapEdgeValues(room.points, pts, room.ceiling!.bands, true)
    r.openEdges = [...(remapEdges(room.points, pts, room.openEdges, true) ?? []), pts.length - 1]
    // One ceiling across the new line (it was one ceiling before).
    r.ceilingBreaks = remapEdges(room.points, pts, room.ceilingBreaks, true)
  }
  carry(other, small)
  // Lights that run round the room: the new part gets its own, worked by the same switches.
  const lights = floor.symbols.filter((s) => s.room === roomId)
  const copies = new Map(lights.map((s) => [s.id, uid()]))
  st.commit((d) => {
    const f = draftFloor(d)
    const r = f.rooms.find((x) => x.id === roomId)!
    r.points = big
    carry(r, big)
    f.rooms.splice(f.rooms.indexOf(r) + 1, 0, other)
    // Doors and windows: on whichever part has their wall now.
    for (const s of f.symbols) {
      if (s.wall?.roomId !== roomId) continue
      const snap = findWallSnap(symbolPose(s, [room]), [r, other], room.wallThickness + 5)
      if (snap) s.wall = snap
    }
    for (const s of lights) {
      const mine = f.symbols.find((x) => x.id === s.id)
      if (mine?.cove?.off) mine.cove = { ...mine.cove, off: remapEdges(room.points, big, s.cove!.off, true) }
      const copy: PlanSymbol = { ...structuredClone(s), id: copies.get(s.id)!, room: other.id }
      if (copy.cove?.off) copy.cove.off = remapEdges(room.points, small, s.cove!.off, true)
      f.symbols.push(copy)
    }
    for (const sw of f.symbols) {
      if (sw.controls?.some((id) => copies.has(id))) sw.controls = [...sw.controls, ...sw.controls.flatMap((id) => (copies.has(id) ? [copies.get(id)!] : []))]
    }
  })
  // Not made after all (a part's walls would cross): nothing to pick.
  if (!currentFloor(useEditor.getState()).rooms.some((r) => r.id === other.id)) return null
  useEditor.setState({ selection: { kind: 'room', id: other.id }, tool: 'select' })
  return other
}

/** Join a room and one it's open to back into one room (the first, with the other's doors and windows). */
export function joinRooms(roomId: string, otherId: string): boolean {
  const st = useEditor.getState()
  const floor = currentFloor(st)
  const a = floor.rooms.find((r) => r.id === roomId)
  const b = floor.rooms.find((r) => r.id === otherId)
  if (!a || !b) return false
  const pts = joinPoints(a, b)
  if (!pts) return false
  // Each wall keeps the settings it had, from whichever room it was a wall of.
  const edges = (key: 'shadowGaps' | 'curtainPockets' | 'openEdges' | 'ceilingBreaks') => {
    const all = [...(remapEdges(a.points, pts, a[key], true) ?? []), ...(remapEdges(b.points, pts, b[key], true) ?? [])]
    return all.length ? [...new Set(all)].sort((x, y) => x - y) : undefined
  }
  const values = <T,>(va?: (T | null)[], vb?: (T | null)[]) => {
    const ma = remapEdgeValues(a.points, pts, va, true)
    const mb = remapEdgeValues(b.points, pts, vb, true)
    return ma || mb ? pts.map((_, i) => ma?.[i] ?? mb?.[i] ?? null) : undefined
  }
  st.commit((d) => {
    const f = draftFloor(d)
    const r = f.rooms.find((x) => x.id === a.id)!
    r.points = pts
    r.shadowGaps = edges('shadowGaps')
    r.curtainPockets = edges('curtainPockets')
    r.openEdges = edges('openEdges')
    r.ceilingBreaks = edges('ceilingBreaks')
    r.wallFinishes = values(a.wallFinishes, b.wallFinishes)
    if (r.ceiling) r.ceiling.bands = values(a.ceiling?.bands, b.ceiling?.bands)
    for (const s of f.symbols) {
      if (s.wall?.roomId !== a.id && s.wall?.roomId !== b.id) continue
      const snap = findWallSnap(symbolPose(s, [s.wall.roomId === a.id ? a : b]), [r], Math.max(a.wallThickness, b.wallThickness) + 5)
      if (snap) s.wall = snap
    }
    for (const s of f.symbols) {
      if (s.room === a.id && s.cove?.off) s.cove = { ...s.cove, off: remapEdges(a.points, pts, s.cove.off, true) }
    }
    // The other room's own lights go with it (this one's run round the whole room now).
    f.symbols = f.symbols.filter((s) => s.room !== b.id)
    f.rooms = f.rooms.filter((x) => x.id !== b.id)
    pruneControls(f)
  })
  useEditor.setState({ selection: { kind: 'room', id: a.id } })
  return true
}

/**
 * Take away the wall between a room's wall `edge` and the room drawn next to it, leaving them open to each other. The
 * doors and windows in that stretch of wall go with it: how many did, or -1 if there's no room there.
 */
export function openWall(roomId: string, edge: number): number {
  const st = useEditor.getState()
  const floor = currentFloor(st)
  const room = floor.rooms.find((r) => r.id === roomId)
  const across = room && wallAcross(room, edge, floor.rooms)
  if (!room || !across) return -1
  const { pts, open } = openedPoints(room, edge, across)
  const a = room.points[edge]
  const dir = normalize(sub(room.points[(edge + 1) % room.points.length], a))
  const gone = new Set(
    floor.symbols
      .filter((s) => (s.wall?.roomId === room.id && s.wall.edge === edge) || (s.wall?.roomId === across.room.id && s.wall.edge === across.edge))
      .filter((s) => {
        const at = dot(sub(symbolPose(s, floor.rooms), a), dir)
        return at > across.s1 - 1 && at < across.s2 + 1
      })
      .map((s) => s.id),
  )
  st.commit((d) => {
    const f = draftFloor(d)
    f.symbols = f.symbols.filter((s) => !gone.has(s.id))
    const r = f.rooms.find((x) => x.id === room.id)!
    r.points = pts
    fixRoom(f, room, true)
    r.openEdges = [...new Set([...(r.openEdges ?? []), open])].sort((x, y) => x - y)
  })
  return gone.size
}

/**
 * Rooms open to each other given new outlines, each with the line between them as its last edge (inside a recipe on
 * floor `f`): per-wall settings carried over from how they were (`coves`: their lights' dark walls then), the ceiling
 * one across the line or each room's stopping at it (`apart`), and the doors and windows that were on them (`poses`:
 * where they were) back on whichever's wall they're on.
 */
export function reshapeOpen(
  f: Floor,
  shapes: [Room, Point[]][],
  poses: { id: string; pose: Point }[],
  coves: { id: string; off: number[] }[] = [],
  apart = false,
) {
  const rooms: Room[] = []
  for (const [old, pts] of shapes) {
    const r = f.rooms.find((x) => x.id === old.id)
    if (!r) continue
    r.points = pts
    r.shadowGaps = remapEdges(old.points, pts, old.shadowGaps, true)
    r.curtainPockets = remapEdges(old.points, pts, old.curtainPockets, true)
    r.wallFinishes = remapEdgeValues(old.points, pts, old.wallFinishes, true)
    if (r.ceiling && old.ceiling?.bands) r.ceiling.bands = remapEdgeValues(old.points, pts, old.ceiling.bands, true)
    r.openEdges = [...new Set([...(remapEdges(old.points, pts, old.openEdges, true) ?? []), pts.length - 1])].sort((x, y) => x - y)
    // The line keeps its ceiling: one across it, or each room's stopping at it (`apart`).
    const breaks = [...(remapEdges(old.points, pts, old.ceilingBreaks, true) ?? []).filter((i) => i !== pts.length - 1), ...(apart ? [pts.length - 1] : [])]
    r.ceilingBreaks = breaks.length ? breaks : undefined
    // Room lights' dark walls, from where they were.
    for (const cv of coves) {
      const s = f.symbols.find((x) => x.id === cv.id)
      if (s?.room === r.id && s.cove) s.cove = { ...s.cove, off: remapEdges(old.points, pts, cv.off, true) }
    }
    rooms.push(r)
  }
  const reach = Math.max(...rooms.map((r) => r.wallThickness)) + 5
  for (const { id, pose } of poses) {
    const s = f.symbols.find((x) => x.id === id)
    const snap = s && findWallSnap(pose, rooms, reach)
    if (s && snap) s.wall = snap
  }
}

/** Build a wall again along an open wall of a room: the room gives up the wall's thickness for it. */
export function closeWall(roomId: string, edge: number) {
  const st = useEditor.getState()
  const room = currentFloor(st).rooms.find((r) => r.id === roomId)
  if (!room?.openEdges?.includes(edge)) return
  const n = room.points.length
  const moved = moveWall(room.points, edge, -room.wallThickness)
  // Its ends: gone where they now sit on the next corner, or in line between their neighbours.
  const ends = new Set([edge, (edge + 1) % n])
  const pts = moved.filter((p, i) => {
    if (!ends.has(i)) return true
    const prev = moved[(i - 1 + n) % n]
    const next = moved[(i + 1) % n]
    if (dist(p, next) < 0.5 || dist(p, prev) < 0.5) return false
    const u = sub(p, prev)
    const v = sub(next, p)
    return Math.abs(u.x * v.y - u.y * v.x) > 1e-3 * Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y) || dot(u, v) < 0
  })
  if (pts.length < 3) return
  st.commit((d) => {
    const f = draftFloor(d)
    const r = f.rooms.find((x) => x.id === roomId)!
    r.points = moved
    const open = room.openEdges!.filter((i) => i !== edge)
    r.openEdges = open.length ? open : undefined
    if (pts.length !== n) {
      const before = { ...r, points: moved, openEdges: r.openEdges }
      r.points = pts
      fixRoom(f, before)
    }
  })
}

/** The open walls of `room` that lie along `other`'s (the line between them). */
function wallsFacing(room: Room, other: Room): number[] {
  return (room.openEdges ?? []).filter((i) => {
    const a = room.points[i]
    const b = room.points[(i + 1) % room.points.length]
    const sa = signedArea(room.points)
    const so = signedArea(other.points)
    return !!a && !!b && other.points.some((c, j) => !!sharedStretch(a, b, sa, c, other.points[(j + 1) % other.points.length], so, 5))
  })
}

/** Whether the gypsum ceiling runs on across the line between two rooms open to each other, as one ceiling. */
export function ceilingJoined(room: Room, other: Room): boolean {
  const mine = wallsFacing(room, other)
  return mine.length > 0 && mine.some((i) => !room.ceilingBreaks?.includes(i))
}

/** One ceiling across the line between two rooms open to each other, or each room's stopping at it. */
export function setCeilingJoined(roomId: string, otherId: string, joined: boolean) {
  useEditor.getState().commit((d) => {
    const f = draftFloor(d)
    const a = f.rooms.find((r) => r.id === roomId)
    const b = f.rooms.find((r) => r.id === otherId)
    if (!a || !b) return
    for (const [r, o] of [
      [a, b],
      [b, a],
    ]) {
      const line = wallsFacing(r, o)
      const rest = (r.ceilingBreaks ?? []).filter((i) => !line.includes(i))
      const breaks = joined ? rest : [...rest, ...line]
      r.ceilingBreaks = breaks.length ? breaks.sort((x, y) => x - y) : undefined
    }
  })
}

/** The line between two rooms open to each other, if there's a beam along it already: that beam. */
export function beamAlong(floor: Floor, room: Room, other: Room): PlanSymbol | undefined {
  const i = wallsFacing(room, other)[0]
  if (i === undefined) return undefined
  const a = room.points[i]
  const b = room.points[(i + 1) % room.points.length]
  const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
  return floor.symbols.find((s) => s.type === 'beam' && dist(s, m) < s.depth / 2 + 5)
}

/** A beam along the line between two rooms open to each other (it often marks where one ends). */
export function addBeamAlong(roomId: string, otherId: string): PlanSymbol | null {
  const st = useEditor.getState()
  const floor = currentFloor(st)
  const room = floor.rooms.find((r) => r.id === roomId)
  const other = floor.rooms.find((r) => r.id === otherId)
  const i = room && other ? wallsFacing(room, other)[0] : undefined
  if (!room || i === undefined) return null
  const a = room.points[i]
  const b = room.points[(i + 1) % room.points.length]
  const beam: PlanSymbol = {
    ...newSymbol('beam', Math.round(((a.x + b.x) / 2) * 10) / 10, Math.round(((a.y + b.y) / 2) * 10) / 10),
    width: Math.round(dist(a, b) * 10) / 10,
    rotation: Math.round(((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI + 360) % 360 * 100) / 100,
  }
  st.commit((d) => void draftFloor(d).symbols.push(beam))
  useEditor.setState({ selection: { kind: 'symbol', id: beam.id }, tool: 'select' })
  return beam
}

/** The rooms across a room's open walls, nearest first by how much they share. */
export function roomsAcross(room: Room, rooms: Room[]): Room[] {
  const out = new Map<string, Room>()
  for (const i of room.openEdges ?? []) {
    const a = room.points[i]
    const b = room.points[(i + 1) % room.points.length]
    if (!a || !b) continue
    const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
    const r = rooms.find((x) => x.id !== room.id && x.points.some((p, j) => dist(p, x.points[(j + 1) % x.points.length]) > 1 && pointOnSegment(m, p, x.points[(j + 1) % x.points.length])))
    if (r) out.set(r.id, r)
  }
  return [...out.values()]
}

const pointOnSegment = (m: Point, p: Point, q: Point) => {
  const L = dist(p, q)
  const t = dot(sub(m, p), sub(q, p)) / (L * L)
  const x = { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t }
  return t >= 0 && t <= 1 && dist(x, m) < 1
}

export function duplicateSelection() {
  const st = useEditor.getState()
  const refs = refsOf(st.selection)
  if (!refs.length) return
  const clip = copyItems(currentFloor(st), refs)
  let added: ReturnType<typeof pasteItems> = []
  st.commit((d) => {
    added = pasteItems(draftFloor(d), clip, 50, 50)
  })
  useEditor.setState({ selection: selectionOf(added) })
}

export function addFloor() {
  const st = useEditor.getState()
  const floor = newFloor(t('Floor {n}', { n: st.project.floors.length }))
  st.commit((d) => {
    d.floors.push(floor)
  })
  st.setFloor(floor.id)
}

export function duplicateFloor(id: string) {
  const st = useEditor.getState()
  const src = st.project.floors.find((f) => f.id === id)
  if (!src) return
  const roomIds = new Map(src.rooms.map((r) => [r.id, uid()]))
  const symIds = new Map(src.symbols.map((s) => [s.id, uid()]))
  const copy: Floor = {
    ...src,
    id: uid(),
    name: t('{name} copy', { name: src.name }),
    rooms: src.rooms.map((r) => ({ ...r, id: roomIds.get(r.id)! })),
    symbols: src.symbols.map((s) => ({
      ...s,
      id: symIds.get(s.id)!,
      wall: s.wall ? { ...s.wall, roomId: roomIds.get(s.wall.roomId) ?? s.wall.roomId } : undefined,
      room: s.room ? roomIds.get(s.room) : undefined,
      controls: s.controls?.map((id) => symIds.get(id) ?? id),
    })),
    dimensions: src.dimensions?.map((dm) => ({ ...dm, id: uid() })),
  }
  st.commit((d) => {
    d.floors.splice(d.floors.findIndex((f) => f.id === id) + 1, 0, copy)
  })
  st.setFloor(copy.id)
}

export function deleteFloor(id: string) {
  const st = useEditor.getState()
  if (st.project.floors.length <= 1) return
  const idx = st.project.floors.findIndex((f) => f.id === id)
  st.commit((d) => {
    d.floors = d.floors.filter((f) => f.id !== id)
  })
  const floors = useEditor.getState().project.floors
  st.setFloor(floors[Math.max(0, idx - 1)].id)
}

// ---------- lighting & dimensions ----------

/** Connect or disconnect a light from a switch. */
export function toggleWire(switchId: string, lightId: string) {
  useEditor.getState().commit((d) => {
    const sw = draftFloor(d).symbols.find((s) => s.id === switchId)
    if (!sw) return
    const list = sw.controls ?? []
    sw.controls = list.includes(lightId) ? list.filter((id) => id !== lightId) : [...list, lightId]
  })
}

export function addDimension(dim: Omit<Dimension, 'id'>) {
  const d: Dimension = { ...dim, id: uid() }
  useEditor.getState().commit((p) => {
    const f = draftFloor(p)
    f.dimensions = [...(f.dimensions ?? []), d]
  })
  return d
}

/** Overall width and depth of the floor, measured on the outside of the walls. */
export function autoDimension() {
  const st = useEditor.getState()
  const floor = currentFloor(st)
  const pts = floor.rooms.flatMap(roomOuter)
  if (!pts.length) return 0
  const b = bbox(pts)
  const gap = 60
  const near = (u: Point, v: Point) => Math.hypot(u.x - v.x, u.y - v.y) < 5
  const exists = (a: Point, c: Point) =>
    (floor.dimensions ?? []).some((x) => {
      const [p, q] = dimensionPoints(x)
      return (near(x.a, a) && near(x.b, c)) || (near(p, a) && near(q, c))
    })
  const dims: Omit<Dimension, 'id'>[] = []
  const tl = { x: b.minX, y: b.minY }
  const tr = { x: b.maxX, y: b.minY }
  const bl = { x: b.minX, y: b.maxY }
  if (!exists(tl, tr)) dims.push({ a: tl, b: tr, offset: gap })
  if (!exists(bl, tl)) dims.push({ a: bl, b: tl, offset: gap })
  if (!dims.length) return 0
  st.commit((p) => {
    const f = draftFloor(p)
    f.dimensions = [...(f.dimensions ?? []), ...dims.map((x) => ({ ...x, id: uid() }))]
  })
  return dims.length
}
