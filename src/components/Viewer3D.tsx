import { t } from '@/i18n'
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as RPointerEvent } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { toast } from 'sonner'
import { create } from 'zustand'
import { Aperture, DoorClosed, DoorOpen, Focus, Keyboard, Lightbulb, LightbulbOff, Moon, RotateCcw, SquareDashed, Sun, X } from 'lucide-react'
import { ViewpointBar, ViewpointMarkers } from '@/components/Viewpoints'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Kbd } from '@/components/ui/kbd'
import { Loader } from '@/components/ui/loader'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { usePlanTheme } from '@/hooks/use-plan-theme'
import { getLayout, useLayout } from '@/hooks/use-layout'
import { LightGroups } from './LightGroups'
import { selectionName, useSelectionBar } from './SelectionBar'
import { TouchStick } from './TouchStick'
import { cn } from '@/lib/utils'
import { bbox, labelPoint, pointInPolygon, projectOnSegment } from '@/model/geometry'
import { lightsOn } from '@/model/lighting'
import { floorBounds, symbolPose, uid } from '@/model/project'
import { crossings, openNow } from '@/model/curtains'
import { FILL, itemView } from '@/model/itemView'
import { roomViews } from '@/model/roomView'
import type { Reach } from '@/model/itemView'
import { givesLight, SYMBOL_MAP, windowOpens } from '@/model/symbols'
import { refsOf } from '@/model/items'
import type { PlanSymbol, Room, Selection } from '@/model/types'
import { currentFloor, draftFloor, useEditor, useFloor } from '@/store/editor'
import { useUi } from '@/store/ui'
import { buildProjectGroup, modelsAhead, SLAB } from '@/three/buildScene'
import { loadImages, readyImage } from '@/lib/images'
import type { FloorFilter, PickInfo } from '@/three/buildScene'
import { KEY_HELP, KeyboardNav, NUMPAD_HELP } from '@/three/keyboardNav'
import { poseDoor } from '@/three/furniture'
import { applyLightState } from '@/three/lighting3d'
import { roomStoodIn } from '@/three/inView'
import type { Doorway } from '@/three/lamps'
import type { LightHandle } from '@/three/lighting3d'
import { computeViewpoints, floorBase, LENSES, planFlight, stepFlight, useWhere, verticalFov } from '@/three/viewpoints'
import type { Flight, Lens, Viewpoint } from '@/three/viewpoints'
import { setCapture3d, setPhotographer } from '@/utils/snapshot'
import type { Shot } from '@/utils/snapshot'
import { viewIn3D, viewOf } from '@/utils/view3d'
import { setRenderSource } from '@/three/renderSource'
import { ModelStore } from '@/three/modelStore'
import { Stage } from '@/three/stage'
import { drawAhead } from '@/three/textureStore'
import { TIER_NAMES, TIERS } from '@/three/quality'
import type { QualitySetting, Tier } from '@/three/quality'
import { PhoneSheet, usePhone } from '@/components/ui/phone-sheet'

/** The scene is modeled in cm and shown in meters, so light falloff is physically plausible. */
const WORLD_SCALE = 0.01

interface Ctx {
  /**
   * How much of the bottom of the view is covered (px: a sheet over it), and how much the view is moved up for now as
   * it eases there (see applyInset).
   */
  inset: number
  insetNow: number
  /** The same for its left side (px: the lighting panel over it), the view being moved to the right. */
  aside: number
  asideNow: number
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  world: THREE.Group
  camera: THREE.PerspectiveCamera
  controls: OrbitControls
  /** Its light and picture (sun, sky, lamps, bounces, exposure). */
  stage: Stage
  /** The items' models, kept for the next time it's built; and whether they've been made for the first time. */
  models: ModelStore
  modeled: 'no' | 'soon' | 'yes'
  content: THREE.Group | null
  dirty: boolean
  fitted: boolean
  /** Top of the visible walls (m): keyboard walking collides with walls below this. */
  wallTop: number
  nav: KeyboardNav | null
  lens: Lens
  /** The viewpoints, and the markers shown for them (from outside), which are positioned after each render. */
  points: Viewpoint[]
  markers: Map<string, HTMLElement>
  /** The viewpoint last gone to, and where that is (see updatePlace). */
  at: { id: string; eye: THREE.Vector3 } | null
  /** What was picked when it was last left for the plan (see `pendingIfUnseen`). */
  leftWith: string | null
  /** Told as someone starts to walk, with the keys or the stick. */
  onSteer: () => void
  flight: Flight | null
  /** The camera swinging round to the top view or back (see glideTo). */
  glide: Glide | null
  /** The room the camera was last found in (see roomOfCamera). */
  stoodIn: string | null
  /** Doors swinging or sliding open or shut: the part, from and to (0 shut … 1 open), and when it started (ms). */
  doorAnims: { part: THREE.Object3D; from: number; to: number; t0: number }[]
  /** The camera's been moved: what goes with the room it's in, and what's near it, is seen to again (see updatePlace). */
  placeDirty: boolean
  placeAt: number
  /** Its first scene has been made ready to draw (see below). */
  readied: boolean
  /** Shaders are being compiled in the background (first build): nothing is drawn meanwhile. */
  compiling: boolean
  /** Shown (3D mode); hidden, it stays alive but doesn't draw, listen to keys or rebuild. */
  visible: boolean
  /** The selection's meshes (see `highlight`). */
  highlighted: THREE.Mesh[]
  /** What's shown as selected (see `highlight`). */
  picked: string
  /** The middle of the selection, which the camera orbits round (see orbitAboutSelection); found when first needed. */
  pivot?: THREE.Vector3 | null
  /** The project last built, to frame a newly opened one. */
  projectId: string | null
  /** Standing in a room: dragging looks around instead of orbiting (see updateWalking). */
  walking: boolean
  onWalking: (walking: boolean) => void
  /** When the camera last moved (ms). */
  movedAt: number
}

/** The door in reach (see doorInReach). Apart from the viewer, which walking past doors would otherwise render again. */
const useReach = create<{ door: string | null }>(() => ({ door: null }))

/** See to where the camera is (see updatePlace) this often at most, while it moves. */
const PLACE_EVERY_MS = 150

/** Whether a door, curtain or blind is shut now: as toggled in 3D, or else as designed. */
const isShut = (id: string) => openOf(id) === 0

/** How open a door, curtain or blind is now (see openNow); 2: a curtain or blind drawn clear of a door that's open through it. */
function openOf(id: string) {
  const { project, doorsClosed } = useEditor.getState()
  for (const floor of project.floors) {
    const sym = floor.symbols.find((s) => s.id === id)
    if (sym) return openNow(sym, floor, doorsClosed)
  }
  return 1
}

/** Whether it opens at all: a window that's one pane with a fan in it doesn't, nor a base unit that's no pull-out. */
const opensAt = (s: PlanSymbol) => (s.type === 'counter' ? !!s.pullOut : !s.type.startsWith('window') || windowOpens(s))

/** What Space would do to a door, curtain or blind. */
function nearLabel(id: string, shut: boolean) {
  const type = currentFloor(useEditor.getState()).symbols.find((s) => s.id === id)?.type
  if (type === 'curtain') return shut ? t('Open the curtains') : t('Close the curtains')
  if (type === 'blind') return shut ? t('Raise the blind') : t('Lower the blind')
  if (type?.startsWith('window')) return shut ? t('Open the window') : t('Close the window')
  if (type === 'counter') return shut ? t('Pull it out') : t('Push it in')
  return shut ? t('Open the door') : t('Close the door')
}

/** Swing or slide these doors open or shut, and curtains and blinds in their way clear of them, or back. */
function swingDoors(ctx: Ctx | null, ids: string[], closed: boolean) {
  const st = useEditor.getState()
  // (A curtain can't be drawn through an open door: that's shut too.)
  const doors = closed ? st.project.floors.flatMap((f) => ids.flatMap((id) => crossings(f).doors.get(id) ?? [])) : []
  st.setDoorsClosed([...ids, ...doors], closed)
  if (!ctx?.content) return
  const t0 = performance.now()
  const goals = new Map<string, number>()
  ctx.content.traverse((o) => {
    if (!o.userData.door) return
    const id = pickedId(o)
    if (!goals.has(id)) goals.set(id, openOf(id))
    const to = goals.get(id)!
    const from = (o.userData.open as number | undefined) ?? 1
    // (On its way there already, or there.)
    const going = ctx.doorAnims.find((a) => a.part === o)
    if ((going?.to ?? from) === to) return
    ctx.doorAnims = ctx.doorAnims.filter((a) => a !== going)
    ctx.doorAnims.push({ part: o, from, to, t0 })
  })
  ctx.dirty = true
}

/** Within this distance (m) of a door, in front of you, Space opens or closes it. */
const DOOR_REACH = 1.8

/** The door you're standing close to and facing, walking on the current floor (for Space to open or close it). */
function doorInReach(ctx: Ctx): string | null {
  const st = useEditor.getState()
  const floor = currentFloor(st)
  const cam = ctx.camera.position
  const h = cam.y / WORLD_SCALE - floorBase(st.project, floor.id)
  if (h < 0 || h > floor.height) return null
  const ahead = ctx.camera.getWorldDirection(new THREE.Vector3())
  const flat = Math.hypot(ahead.x, ahead.z) || 1
  let best: string | null = null
  let bestD = DOOR_REACH
  for (const s of floor.symbols) {
    if (!SYMBOL_MAP.get(s.type)?.opens || !opensAt(s)) continue
    const p = symbolPose(s, floor.rooms)
    const dx = p.x * WORLD_SCALE - cam.x
    const dz = p.y * WORLD_SCALE - cam.z
    const d = Math.hypot(dx, dz)
    // Close enough, and roughly in front (right next to it, any way you face).
    if (d >= bestD || (d > 0.5 && (dx * ahead.x + dz * ahead.z) / (d * flat) < 0.4)) continue
    best = s.id
    bestD = d
  }
  return best
}

/** The room of the floor being shown over or under this point (world units). */
function roomAt(v: THREE.Vector3) {
  const floor = currentFloor(useEditor.getState())
  return floor.rooms.find((r) => pointInPolygon({ x: v.x / WORLD_SCALE, y: v.z / WORLD_SCALE }, r.points))
}

/** The room the camera stands in, a doorway being part of the one it came from (see roomStoodIn); none from outside or above. */
function roomOfCamera(ctx: Ctx) {
  const st = useEditor.getState()
  const floor = currentFloor(st)
  const { x, y, z } = ctx.camera.position
  const h = y / WORLD_SCALE - floorBase(st.project, floor.id)
  const id = h < 0 || h > floor.height ? null : roomStoodIn({ x: x / WORLD_SCALE, y: z / WORLD_SCALE }, floor.rooms, ctx.stoodIn)
  ctx.stoodIn = id
  return floor.rooms.find((r) => r.id === id)
}

const UP = new THREE.Vector3(0, 1, 0)

/**
 * Walking inside: the camera stands in a room. Then a drag turns the view where you stand, as you'd turn your head (see
 * lookAround), instead of swinging the camera round a point across the room; the controls keep zooming and moving
 * sideways.
 */
function updateWalking(ctx: Ctx) {
  const walking = !!roomOfCamera(ctx)
  if (ctx.controls.enableRotate === walking) {
    ctx.controls.enableRotate = !walking
    ctx.renderer.domElement.style.cursor = walking ? 'grab' : ''
  }
  if (walking === ctx.walking) return
  ctx.walking = walking
  // Free to look up at the ceiling.
  if (walking) ctx.controls.maxPolarAngle = Math.PI - 0.05
  ctx.onWalking(walking)
}

/** Looking around, walking inside: a drag across the screen's height turns by this many fields of view. */
const LOOK_SPEED = 1.5

/**
 * Look around from where the camera stands, by a drag of (dx, dy) screen px. The view turns the way the pointer goes,
 * as your head would: right to look right, up to look up.
 */
function lookAround(ctx: Ctx, dx: number, dy: number) {
  const k = (-LOOK_SPEED * THREE.MathUtils.degToRad(ctx.camera.fov)) / Math.max(1, ctx.renderer.domElement.clientHeight)
  const cam = ctx.camera.position
  const target = ctx.controls.target
  const offset = target.clone().sub(cam)
  offset.applyAxisAngle(UP, dx * k)
  const len = offset.length()
  const pitch = Math.asin(THREE.MathUtils.clamp(offset.y / len, -1, 1))
  const next = THREE.MathUtils.clamp(pitch + dy * k, -1.4, 1.4)
  const side = new THREE.Vector3().crossVectors(offset, UP)
  if (side.lengthSq() > 1e-10) offset.applyAxisAngle(side.normalize(), next - pitch)
  target.copy(cam).add(offset)
  // Turned here already, so the controls' next update doesn't count it as an orbit (see orbitAboutSelection).
  ctx.camera.lookAt(target)
  ctx.dirty = true
  ctx.placeDirty = true
  ctx.movedAt = performance.now()
}

/** Whether the camera's as good as there. */
const standsAt = (ctx: Ctx, eye: THREE.Vector3) => ctx.camera.position.distanceTo(eye) < 0.3

/** What goes with where the camera is: the room it's in, the viewpoint that is, and the door in reach. */
function updatePlace(ctx: Ctx) {
  ctx.placeDirty = false
  ctx.placeAt = performance.now()
  const content = ctx.content
  if (!content) return
  const inside = roomOfCamera(ctx)
  ctx.stage.setPlace(inside?.id ?? null)
  // At (or on its way to) the viewpoint it was sent to; else in a room; and from outside, still about the home.
  const at = ctx.at && (ctx.flight || standsAt(ctx, ctx.at.eye) || (!inside && ctx.at.id.startsWith('out:'))) ? ctx.at.id : inside ? `room:${inside.id}` : null
  const was = useWhere.getState()
  if (at !== was.id || (inside?.id ?? null) !== was.room) useWhere.setState({ id: at, room: inside?.id ?? null })
  const door = inside ? doorInReach(ctx) : null
  if (door !== useReach.getState().door) useReach.setState({ door })
  ctx.dirty = true
}

/** Its lights on or off, as they're switched. */
function applyLights(content: THREE.Object3D) {
  const { project, lightStates, settings } = useEditor.getState()
  const floors = new Map(project.floors.map((f) => [f.id, lightsOn(f, lightStates)]))
  applyLightState(
    content,
    (fid, id) => floors.get(fid)?.(id) ?? true,
    (id) => lightStates[id] ?? true,
    settings.daylight,
  )
}

/** Its doors, curtains and blinds open or shut, as they were left. */
function poseDoors(content: THREE.Object3D) {
  const open = new Map<string, number>()
  content.traverse((o) => {
    if (!o.userData.door) return
    const id = pickedId(o)
    if (!open.has(id)) open.set(id, openOf(id))
    poseDoor(o, open.get(id)!)
  })
}

/**
 * A picture of the view as it is (for a snapshot: see utils/snapshot), sharper than the screen and with nothing
 * highlighted; the view is then as it was.
 */
function snapshot3d(ctx: Ctx): Promise<Blob> {
  const { renderer } = ctx
  const ratio = renderer.getPixelRatio()
  highlight(ctx, null)
  ctx.camera.clearViewOffset()
  renderer.setPixelRatio(Math.min(3, Math.max(2, window.devicePixelRatio)))
  ctx.stage.still()
  // The picture is taken as it's asked for, before the view goes back.
  const blob = new Promise<Blob>((resolve, reject) =>
    renderer.domElement.toBlob((b) => (b ? resolve(b) : reject(new Error(t('Could not make the picture')))), 'image/png'),
  )
  renderer.setPixelRatio(ratio)
  applyInset(ctx)
  highlight(ctx, useEditor.getState().selection)
  ctx.dirty = true
  return blob
}

/** How wide an agent's pictures are drawn (px), about: enough to see what's in a room by. */
const SHOT_WIDTH = 1280

/** How much a picture of a whole floor takes in, upright (degrees): from far off, so its rooms keep their shapes. */
const ABOVE = 30

/** Where an agent's picture is taken from, what it looks at (m), and by which lens if not the wide one; null where there's nowhere to see it from. */
function shotFrom(ctx: Ctx, shot: Shot): { eye: THREE.Vector3; look: THREE.Vector3; fov?: number } | null {
  const st = useEditor.getState()
  const floor = currentFloor(st)
  const base = floorBase(st.project, floor.id)
  const at = (p: { x: number; y: number; h: number }) => new THREE.Vector3(p.x, base + p.h, p.y).multiplyScalar(WORLD_SCALE)
  const v = Math.tan(THREE.MathUtils.degToRad(ctx.camera.fov) / 2)
  const lens = { h: v * ctx.camera.aspect, v }
  const sym = floor.symbols.find((s) => s.id === shot.item)
  if (sym) {
    const seen = itemView(sym, floor, lens, st.doorsClosed)
    return seen && { eye: at(seen.eye), look: at(seen.look) }
  }
  const room = floor.rooms.find((r) => r.id === shot.room)
  if (room) {
    const views = roomViews(room, floor, lens, st.doorsClosed)
    const seen = views[Math.min(shot.angle ?? 0, views.length - 1)]
    return seen ? { eye: at(seen.eye), look: at(seen.look) } : null
  }
  // All of the floor, from up over one of its corners: as near as it all fits.
  const pts = floorBounds(floor)
  if (!pts.length) return null
  const b = bbox(pts)
  const look = at({ x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2, h: floor.height / 2 })
  const from = shot.from ?? { x: 1, y: 1 }
  const back = new THREE.Vector3(from.x * 0.32, 0.8, from.y * 0.5).normalize()
  const right = new THREE.Vector3(0, 1, 0).cross(back).normalize()
  const up = back.clone().cross(right)
  const tall = Math.tan(THREE.MathUtils.degToRad(ABOVE) / 2) * 0.94
  let far = 0
  for (const x of [b.minX, b.maxX])
    for (const y of [b.minY, b.maxY])
      for (const h of [0, floor.height]) {
        const c = at({ x, y, h }).sub(look)
        far = Math.max(far, c.dot(back) + Math.max(Math.abs(c.dot(right)) / (tall * ctx.camera.aspect), Math.abs(c.dot(up)) / tall))
      }
  return { eye: look.clone().addScaledVector(back, far), look, fov: ABOVE }
}

/** A picture for an agent from there, by a wide lens; the user's own view is then as it was. */
function photo3d(ctx: Ctx, shot: Shot, taken: (canvas: HTMLCanvasElement) => void): boolean {
  const { camera, controls, renderer, stage } = ctx
  const was = { position: camera.position.clone(), target: controls.target.clone(), up: controls.maxPolarAngle, at: ctx.at, lens: ctx.lens, ratio: renderer.getPixelRatio() }
  Object.assign(ctx, { flight: null, glide: null })
  ctx.lens = 'wide'
  applyLens(ctx)
  const place = shotFrom(ctx, shot)
  const stand = (position: THREE.Vector3, target: THREE.Vector3) => {
    controls.maxPolarAngle = Math.PI - 0.05
    controls.target.copy(target)
    camera.position.copy(position)
    camera.lookAt(target)
    camera.updateMatrixWorld()
    updatePlace(ctx)
  }
  try {
    if (!place) return false
    controls.enabled = false
    stand(place.eye, place.look)
    highlight(ctx, null)
    camera.clearViewOffset()
    if (place.fov) {
      camera.fov = place.fov
      camera.updateProjectionMatrix()
    }
    renderer.setPixelRatio(THREE.MathUtils.clamp(SHOT_WIDTH / Math.max(1, renderer.domElement.clientWidth), 0.5, 2))
    // A frame for the exposure and the colors to go by what's seen from here, then the finished picture.
    stage.frame(true, false, 1)
    stage.still()
    taken(renderer.domElement)
    return true
  } finally {
    renderer.setPixelRatio(was.ratio)
    ctx.lens = was.lens
    applyLens(ctx)
    stand(was.position, was.target)
    controls.maxPolarAngle = was.up
    controls.enabled = true
    ctx.at = was.at
    applyInset(ctx)
    highlight(ctx, useEditor.getState().selection)
    ctx.dirty = ctx.placeDirty = true
  }
}

/** Show what's selected, by a line and a glow round it (no rebuild needed): its colors stay as they are (see outline). */
function highlight(ctx: Ctx, sel: Selection | null) {
  ctx.highlighted = []
  ctx.pivot = undefined
  const refs = refsOf(sel)
  const keys = new Set(refs.map((r) => `${r.kind}:${r.id}`))
  if (!keys.size || !ctx.content) return ctx.stage.highlight([])
  const outlined: THREE.Mesh[] = []
  ctx.content.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return
    const pick = o.userData.pick as PickInfo | undefined
    // (Not the light it throws on what's behind it: a mirror's halo.)
    if (!pick || !keys.has(`${pick.kind}:${pick.id}`) || ![o.material].flat().some((m) => m instanceof THREE.MeshStandardMaterial)) return
    ctx.highlighted.push(o)
    // A room's all round the camera in it: it's its floor that's shown.
    if (pick.kind !== 'room' || o.userData.floorOf) outlined.push(o)
  })
  // It shows itself off when it's picked, not each time the scene's built.
  const picked = [...keys].join()
  ctx.stage.highlight(outlined, picked !== ctx.picked)
  ctx.picked = picked
}

const _q = new THREE.Quaternion()
const _turn = new THREE.Quaternion()
const _shift = new THREE.Vector3()

/**
 * With something selected, dragging orbits round it, as "orbit selected" does in CAD apps. OrbitControls turned the
 * camera about its own target; the same turn about the selection's middle differs only by a shift of camera and target
 * together, (I - R)(pivot - target), so the selection stays where it is on screen as the view swings round it.
 * `before`: the camera's rotation before the controls moved it.
 */
function orbitAboutSelection(ctx: Ctx, before: THREE.Quaternion) {
  if (!ctx.highlighted.length) return
  const after = ctx.camera.quaternion
  if (Math.abs(before.dot(after)) > 1 - 1e-10) return
  if (ctx.pivot === undefined) {
    const box = new THREE.Box3()
    for (const m of ctx.highlighted) box.expandByObject(m)
    ctx.pivot = box.isEmpty() ? null : box.getCenter(new THREE.Vector3())
  }
  if (!ctx.pivot) return
  const turn = _turn.copy(before).invert().premultiply(after)
  const d = _shift.copy(ctx.pivot).sub(ctx.controls.target)
  const shift = d.clone().sub(d.applyQuaternion(turn))
  // Not down through the ground.
  shift.y = Math.max(shift.y, 0.05 - ctx.camera.position.y)
  ctx.camera.position.add(shift)
  ctx.controls.target.add(shift)
}

const DOOR_MS = 650
const GLIDE_MS = 900

/** A camera move to a framing: it swings round its target, which slides across, easing in and out. */
interface Glide {
  from: { target: THREE.Vector3; at: THREE.Spherical }
  to: { target: THREE.Vector3; at: THREE.Spherical }
  t0: number
}

/** Start a glide from where the camera is to look at `target` from `pos`. */
function glideTo(ctx: Ctx, pos: THREE.Vector3, target: THREE.Vector3) {
  const at = (p: THREE.Vector3, t: THREE.Vector3) => new THREE.Spherical().setFromVector3(p.clone().sub(t))
  const from = { target: ctx.controls.target.clone(), at: at(ctx.camera.position, ctx.controls.target) }
  const to = { target: target.clone(), at: at(pos, target) }
  // Round the shorter way.
  const dTheta = to.at.theta - from.at.theta
  if (dTheta > Math.PI) to.at.theta -= Math.PI * 2
  else if (dTheta < -Math.PI) to.at.theta += Math.PI * 2
  ctx.flight = null
  ctx.glide = { from, to, t0: performance.now() }
  ctx.controls.enabled = false
}

/** Move a glide on; true once it's done. */
function stepGlide(ctx: Ctx, now: number): boolean {
  const g = ctx.glide!
  const u = Math.min(1, (now - g.t0) / GLIDE_MS)
  const e = u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2
  const s = new THREE.Spherical(
    THREE.MathUtils.lerp(g.from.at.radius, g.to.at.radius, e),
    THREE.MathUtils.lerp(g.from.at.phi, g.to.at.phi, e),
    THREE.MathUtils.lerp(g.from.at.theta, g.to.at.theta, e),
  )
  ctx.controls.target.lerpVectors(g.from.target, g.to.target, e)
  ctx.camera.position.setFromSpherical(s).add(ctx.controls.target)
  ctx.camera.lookAt(ctx.controls.target)
  return u >= 1
}

/** The symbol a 3D object belongs to. */
const pickedId = (o: THREE.Object3D) => (o.userData.pick as PickInfo | undefined)?.id ?? ''

/** The camera's current spot as a saved view (plan cm, heights above the floor's level). */
function captureView(ctx: Ctx, base: number) {
  const r = (n: number) => Math.round(n * 10) / 10
  const cam = ctx.camera.position
  const dir = ctx.controls.target.clone().sub(cam).normalize()
  const eye = { x: r(cam.x * 100), y: r(cam.z * 100), h: r(cam.y * 100 - base) }
  const look = { x: r(eye.x + dir.x * 100), y: r(eye.y + dir.z * 100), h: r(eye.h + dir.y * 100) }
  return { eye, look }
}

function walls(ctx: Ctx) {
  return (ctx.content?.userData.walls as THREE.Object3D[] | undefined) ?? []
}

function applyLens(ctx: Ctx) {
  ctx.camera.fov = verticalFov(ctx.lens, ctx.camera.aspect)
  ctx.camera.updateProjectionMatrix()
  ctx.dirty = true
}

/** The most of the view's width to count as covered by the lighting panel: beyond it (a narrow window), it's let be. */
const MOST_ASIDE = 0.5

/**
 * Where the bottom of the view is covered (a sheet over it), the picture moves up by half that (its lens shifted, the
 * camera staying where it is), so what it's centred on, and turned about, shows in the middle of the rest of it. The
 * same to the right, of the lighting panel over its left: walking straight ahead goes to the middle of what's seen, not
 * to one side of it, which feels like drifting that way.
 */
function applyInset(ctx: Ctx) {
  const { clientWidth: w, clientHeight: h } = ctx.renderer.domElement
  const right = Math.min(ctx.asideNow, w * MOST_ASIDE) / 2
  const up = ctx.insetNow / 2
  if ((right > 0.25 || up > 0.25) && w && h) ctx.camera.setViewOffset(w, h, -right, up, w, h)
  else ctx.camera.clearViewOffset()
  ctx.dirty = true
}

/** Ease `now` to `to` (px), in this many seconds. */
const eased = (now: number, to: number, dt: number) => (Math.abs(to - now) < 0.5 ? to : now + (to - now) * Math.min(1, dt * 9))

const _p = new THREE.Vector3()

/** Put each viewpoint's marker over its room, or its spot, where there's room for it. */
function placeMarkers(ctx: Ctx) {
  if (!ctx.markers.size) return
  const { camera } = ctx
  const { clientWidth: w, clientHeight: h } = ctx.renderer.domElement
  // Once the camera's there, and from above the walls.
  const ready = !ctx.flight && camera.position.y > ctx.wallTop
  // Where one would cover another, a room's is shown before a saved view's, and the nearer one.
  const taken: { x: number; y: number; w: number }[] = []
  const nearest = ctx.points
    .flatMap((vp) => {
      const el = ctx.markers.get(vp.id)
      return el ? [{ vp, el, far: camera.position.distanceTo(vp.marker) }] : []
    })
    .sort((a, b) => Number(a.vp.kind === 'saved') - Number(b.vp.kind === 'saved') || a.far - b.far)
  for (const { vp, el } of nearest) {
    _p.copy(vp.marker).project(camera)
    const at = { x: ((_p.x + 1) / 2) * w, y: ((1 - _p.y) / 2) * h, w: el.offsetWidth }
    const show = ready && _p.z < 1 && Math.abs(_p.x) < 1 && Math.abs(_p.y) < 1 && !taken.some((o) => Math.abs(o.x - at.x) < (o.w + at.w) / 2 && Math.abs(o.y - at.y) < 32)
    el.style.visibility = show ? 'visible' : 'hidden'
    if (!show) continue
    taken.push(at)
    el.style.transform = `translate(${at.x}px, ${at.y}px) translate(-50%, -50%)`
  }
}

let _ground: THREE.Mesh | undefined
/** The ground as the realistic render has it: solid as far as it goes. */
function plainGround(like: THREE.Mesh) {
  _ground ??= new THREE.Mesh(like.geometry.clone(), new THREE.MeshStandardMaterial({ color: '#d6d3cd', roughness: 1 }))
  _ground.position.copy(like.position)
  _ground.quaternion.copy(like.quaternion)
  _ground.scale.copy(like.scale).multiplyScalar(0.4)
  return _ground
}

/** What Space does to the door in reach; by touch, a button for it. */
function NearDoor({ touch, className, onSwing }: { touch: boolean; className?: string; onSwing: (id: string, closed: boolean) => void }) {
  const id = useReach((s) => s.door)
  useEditor((s) => s.doorsClosed)
  if (!id) return null
  const shut = isShut(id)
  if (touch) {
    return (
      <Button size="lg" className={cn('absolute end-3 z-10 rounded-full shadow-lg', className)} onClick={() => onSwing(id, !shut)}>
        {shut ? <DoorOpen /> : <DoorClosed />} {nearLabel(id, shut)}
      </Button>
    )
  }
  return (
    <div className="pointer-events-none absolute bottom-26 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 rounded-full bg-foreground/85 px-3 py-1.5 text-xs text-background shadow">
      <Kbd className="bg-background/20 text-background">{t('Space')}</Kbd>
      {nearLabel(id, shut)}
    </div>
  )
}

/** What the picture takes in, beside the lighting panel. */
function lensOf(ctx: Ctx): Reach {
  const v = Math.tan(THREE.MathUtils.degToRad(verticalFov(ctx.lens, ctx.camera.aspect)) / 2)
  return { h: v * ctx.camera.aspect * besidePanel(ctx), v }
}

/** Whether what's picked is in the picture, from where the camera stands: in the same room, or from outside. */
function inPicture(ctx: Ctx, view: string): boolean {
  const st = useEditor.getState()
  const floor = currentFloor(st)
  const id = view.slice(view.indexOf(':') + 1)
  const inside = roomOfCamera(ctx)
  const room = view.startsWith('room:') ? floor.rooms.find((r) => r.id === id) : undefined
  if (room && inside) return room.id === inside.id
  const sym = view.startsWith('item:') ? floor.symbols.find((s) => s.id === id) : undefined
  const at = room ? labelPoint(room.points) : sym && symbolPose(sym, floor.rooms)
  if (!at) return false
  // (An item on or in a wall is a little way out of its room.)
  if (inside && !(pointInPolygon(at, inside.points) || sym?.wall?.roomId === inside.id || nearEdge(inside.points, at))) return false
  _p.set(at.x, floorBase(st.project, floor.id) + (sym ? (sym.elevation ?? 0) + sym.height / 2 : 0), at.y).multiplyScalar(WORLD_SCALE)
  _p.project(ctx.camera)
  return _p.z < 1 && Math.abs(_p.x) < 0.85 && Math.abs(_p.y) < 0.9
}
const nearEdge = (pts: { x: number; y: number }[], p: { x: number; y: number }) => pts.some((a, i) => projectOnSegment(p, a, pts[(i + 1) % pts.length]).dist < 15)

/** How much of the picture is seen beside the lighting panel, across: all of it (1) with the panel put away. */
function besidePanel(ctx: Ctx): number {
  const w = ctx.renderer.domElement.clientWidth
  return w ? 1 - Math.min(ctx.aside / w, MOST_ASIDE) : 1
}

/**
 * Switches, light colors and time of day. It says how much of the view it covers (px): of the bottom, as a sheet
 * (`onCover`), or of the left side (`onAside`).
 */
const LightingPanel = memo(function LightingPanel({ onInside, onCover, onAside }: { onInside: () => void; onCover: (px: number) => void; onAside: (px: number) => void }) {
  const floor = useFloor()
  const states = useEditor((s) => s.lightStates)
  const setAllLights = useEditor((s) => s.setAllLights)
  const daylight = useEditor((s) => s.settings.daylight)
  const showCeilings = useEditor((s) => s.settings.showCeilings)
  const setSettings = useEditor((s) => s.setSettings)
  const [open, setOpen] = useState(() => getLayout().panel === 'docked')
  const phone = usePhone()
  // Put away: the view goes back down at once, not when the sheet's gone.
  useEffect(() => {
    if (!open) onCover(0)
  }, [open, onCover])
  const beside = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = open && !phone ? beside.current : null
    onAside(el ? el.offsetLeft + el.offsetWidth : 0)
  }, [open, phone, onAside])

  // Which rooms' switches are unfolded (as they were left, while the plan's open).
  const [unfolded, setUnfolded] = useState<Record<string, boolean>>({})
  // Fixtures, and the LEDs built into niches, cabinets and mirrors.
  const lights = floor.symbols.filter(givesLight)
  // Every light's off, by day: what's still seen is seen by daylight, which isn't obvious.
  const byDay = daylight > 0.15 && lights.length > 0 && lights.every(((on) => (l) => !on(l.id))(lightsOn(floor, states)))
  const none = lights.length === 0 && !floor.symbols.some((s) => s.type === 'switch')
  const groups = <LightGroups floor={floor} unfolded={unfolded} onUnfold={(id, open) => setUnfolded((u) => ({ ...u, [id]: open }))} large={phone} />

  const tip = getLayout().touch
    ? t('Tip: tap a switch on a wall to flip it, or a door to open or close it.')
    : t('Tip: click a switch on a wall to flip it, or a door to open or close it.')
  const opener = (
    <Button variant="secondary" size="sm" className="absolute top-3 left-3 z-10 shadow-md" onClick={() => setOpen(true)} data-tour="lights3d">
      <Lightbulb /> {t('Lights')}
    </Button>
  )

  // On a phone: a sheet that leaves the view above it to watch the lights change in; its switches as rows of a list.
  if (phone) {
    return (
      <>
        {!open && opener}
        <PhoneSheet open={open} onOpenChange={setOpen} title={t('Lighting')} modal={false} onHeight={(px) => onCover(open ? px : 0)}>
          <div className="space-y-5">
            <div className="space-y-3.5 rounded-[14px] bg-sheet-card p-4">
              <div className="flex items-center gap-3">
                <Moon className="size-5 text-muted-foreground" />
                <Slider min={0} max={1} step={0.01} value={[daylight]} onValueChange={([v]) => setSettings({ daylight: v })} />
                <Sun className="size-5 text-muted-foreground" />
              </div>
              <div className="grid grid-cols-4 gap-2">
                {(
                  [
                    [t('Evening'), () => setSettings({ daylight: 0.03 }), <Moon key="m" />],
                    [t('Day'), () => setSettings({ daylight: 1 }), <Sun key="s" />],
                    [t('All on'), () => setAllLights(true), <Lightbulb key="on" />],
                    [t('All off'), () => setAllLights(false), <LightbulbOff key="off" />],
                  ] as const
                ).map(([label, act, icon]) => (
                  <button
                    key={label}
                    type="button"
                    onClick={act}
                    className="flex flex-col items-center gap-1 rounded-xl bg-foreground/8 px-1 py-2 text-[12px] font-medium active:opacity-60 [&_svg]:size-5"
                  >
                    {icon}
                    <span className="max-w-full truncate">{label}</span>
                  </button>
                ))}
              </div>
              {byDay && (
                <p className="text-[13px] leading-snug text-muted-foreground">{t('Every light is off: what you see is daylight from the windows. Choose Evening to see the rooms without it.')}</p>
              )}
            </div>
            {none ? (
              <p className="px-4 text-[15px] text-muted-foreground">
                {t('No lights on this floor yet. Add spots, pendants or a cove light from the Library, then switches to control them.')}
              </p>
            ) : (
              groups
            )}
            <div className="pb-page">
              <label className="pb-row">
                <span className="flex-1">{t('Ceilings')}</span>
                <Switch checked={showCeilings} onCheckedChange={(v) => setSettings({ showCeilings: v })} />
              </label>
              <button type="button" className="pb-row" onClick={onInside}>
                <DoorOpen />
                <span className="flex-1 text-start">{t('Walk inside')}</span>
              </button>
            </div>
            <p className="px-4 text-[13px] leading-snug text-muted-foreground">{tip}</p>
          </div>
        </PhoneSheet>
      </>
    )
  }

  if (!open) return opener

  return (
    <div
      className="absolute top-3 left-3 z-10 flex max-h-[calc(100%-6rem)] w-72 max-w-[calc(100%-1.5rem)] flex-col overflow-hidden rounded-xl border bg-background/95 shadow-lg backdrop-blur"
      data-tour="lights3d"
      ref={beside}
    >
      <div className="flex items-center justify-between border-b px-3 py-2">
        <span className="flex items-center gap-2 text-sm font-semibold">
          <Lightbulb className="size-4" /> {t('Lighting')}
        </span>
        <Button variant="ghost" size="icon-xs" onClick={() => setOpen(false)} aria-label={t('Hide lighting panel')}>
          <X />
        </Button>
      </div>
      <div className="space-y-2 border-b px-3 py-2.5">
        <div className="flex items-center gap-2">
          <Moon className="size-4 text-muted-foreground" />
          <Slider min={0} max={1} step={0.01} value={[daylight]} onValueChange={([v]) => setSettings({ daylight: v })} />
          <Sun className="size-4 text-muted-foreground" />
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Button variant="outline" size="xs" onClick={() => setSettings({ daylight: 0.03 })}>
            {t('Evening')}
          </Button>
          <Button variant="outline" size="xs" onClick={() => setSettings({ daylight: 1 })}>
            {t('Day')}
          </Button>
          <Button variant="outline" size="xs" onClick={() => setAllLights(true)}>
            <Lightbulb /> {t('All on')}
          </Button>
          <Button variant="outline" size="xs" onClick={() => setAllLights(false)}>
            <LightbulbOff /> {t('All off')}
          </Button>
        </div>
        {byDay && <p className="text-xs text-muted-foreground">{t('Every light is off: what you see is daylight from the windows. Choose Evening to see the rooms without it.')}</p>}
      </div>
      <div className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2">
        {none ? (
          <p className="px-1 py-2 text-xs text-muted-foreground">
            {t('No lights on this floor yet. Add spots, pendants or a cove light from the Library, then switches to control them.')}
          </p>
        ) : (
          groups
        )}
      </div>
      <div className="flex items-center justify-between gap-2 border-t px-3 py-2">
        <label className="flex items-center gap-2 text-xs">
          <Switch size="sm" checked={showCeilings} onCheckedChange={(v) => setSettings({ showCeilings: v })} />
          {t('Ceilings')}
        </label>
        <Button variant="secondary" size="xs" onClick={onInside}>
          <DoorOpen /> {t('Walk inside')}
        </Button>
      </div>
      <p className="border-t px-3 py-1.5 text-[11px] text-muted-foreground">{tip}</p>
    </div>
  )
})

export default function Viewer3D() {
  const hostRef = useRef<HTMLDivElement>(null)
  const ctxRef = useRef<Ctx | null>(null)
  /** How much of its left side the lighting panel covers (px). */
  const aside = useRef(0)
  const project = useEditor((s) => s.project)
  const floorId = useEditor((s) => s.floorId)
  const selection = useEditor((s) => s.selection)
  const filter = useEditor((s) => s.settings.floors3d)
  const showCeilings = useEditor((s) => s.settings.showCeilings)
  const daylight = useEditor((s) => s.settings.daylight)
  const lightStates = useEditor((s) => s.lightStates)
  const lens = useEditor((s) => s.settings.lens3d)
  const quality = useEditor((s) => s.settings.quality3d)
  const setSettings = useEditor((s) => s.setSettings)
  const theme = usePlanTheme()
  const visible = useEditor((s) => s.viewMode === '3d')
  const floorCount = useEditor((s) => s.project.floors.length)
  // By touch: a stick to walk with, tappable doors, and touch gestures in place of the keyboard's.
  const { touch, compact } = useLayout()
  const [touched, setTouched] = useState(false)
  // Walking inside, and whether a drag has looked around yet (until then, a hint says it can).
  const [walking, setWalking] = useState(false)
  const [looked, setLooked] = useState(false)
  const [built, setBuilt] = useState(0)
  /** Its shaders are being made ready: nothing to show yet, or a simpler picture meanwhile. */
  const [compiling, setCompiling] = useState<'blank' | 'rough' | null>('blank')
  const [tier, setTier] = useState<Tier | null>(null)
  /** What the scene was last built from, so showing the view again doesn't rebuild an unchanged scene. */
  const builtFrom = useRef<unknown[]>([])
  const [photos, setPhotos] = useState(0)
  /** Going from one viewpoint to the next by itself. */
  const [playing, setPlaying] = useState(false)
  const viewpoints = useMemo(() => computeViewpoints(project, floorId), [project, floorId])

  // ---------- one-time setup ----------
  useEffect(() => {
    const host = hostRef.current!
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    host.appendChild(renderer.domElement)
    renderer.domElement.style.display = 'block'
    renderer.domElement.style.touchAction = 'none'

    const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 600)
    camera.position.set(8, 9, 12)
    const stage = new Stage(renderer, camera)
    stage.setSetting(useEditor.getState().settings.quality3d)
    const { scene } = stage
    // What's built isn't drawn itself, but as the stage draws it: it isn't in the scene.
    const world = new THREE.Group()
    world.scale.setScalar(WORLD_SCALE)

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.dampingFactor = 0.12
    controls.maxPolarAngle = Math.PI / 2 - 0.02
    controls.screenSpacePanning = true

    const ctx: Ctx = {
      renderer,
      scene,
      world,
      camera,
      controls,
      stage,
      models: new ModelStore(),
      modeled: 'no',
      content: null,
      dirty: true,
      fitted: false,
      wallTop: -Infinity,
      nav: null,
      lens: useEditor.getState().settings.lens3d,
      points: [],
      markers: new Map(),
      at: null,
      leftWith: null,
      onSteer: () => {},
      flight: null,
      glide: null,
      doorAnims: [],
      stoodIn: null,
      placeDirty: true,
      placeAt: 0,
      readied: false,
      compiling: false,
      visible: false,
      highlighted: [],
      picked: '',
      projectId: null,
      movedAt: 0,
      inset: 0,
      insetNow: 0,
      // (The panel's there from the start.)
      aside: aside.current,
      asideNow: aside.current,
      walking: false,
      onWalking: () => {},
    }
    ctxRef.current = ctx
    stage.onTier = (tier) => {
      setTier(tier)
      ctx.dirty = true
      ctx.placeDirty = true
      ctx.placeAt = 0
    }
    // Every turn the controls make (they also update from inside their own pointer handlers) goes round the selection:
    // a drag with the mouse or a finger. Turns made elsewhere (walking and looking with the keys, walking inside,
    // framing the home) are settled first, so they're taken as they are, not swung round it.
    const update = controls.update.bind(controls)
    controls.update = (deltaTime?: number | null) => {
      camera.lookAt(controls.target)
      _q.copy(camera.quaternion)
      const moved = update(deltaTime)
      orbitAboutSelection(ctx, _q)
      return moved
    }
    controls.addEventListener('change', () => {
      ctx.dirty = true
      ctx.placeDirty = true
      ctx.movedAt = performance.now()
      updateWalking(ctx)
    })

    // Walk with the keyboard; mouse orbiting keeps working alongside.
    const nav = new KeyboardNav(camera, controls, {
      obstacles: () => walls(ctx),
      collideBelow: () => ctx.wallTop,
      // Allow looking up at ceilings while walking.
      onStart: () => {
        controls.maxPolarAngle = Math.PI - 0.05
        ctx.onSteer()
      },
    })
    ctx.nav = nav
    if (import.meta.env.DEV) Object.assign(window, { __viewer: { ctx, nav, updatePlace: () => updatePlace(ctx) } })
    setCapture3d(() => snapshot3d(ctx))
    setRenderSource(() => ({
      objects: [ctx.content, plainGround(ctx.stage.sky.ground)].filter((o): o is THREE.Group | THREE.Mesh => !!o),
      lights: ((ctx.content?.userData.lightHandles ?? []) as LightHandle[]).flatMap((h) => h.lights),
      doorways: (ctx.content?.userData.doorways ?? []) as Doorway[],
      camera: ctx.camera,
      ...(() => {
        const inside = roomOfCamera(ctx)
        return {
          room: (inside ?? roomAt(ctx.controls.target))?.id ?? null,
          inside: !!inside,
          focus: (inside ? ctx.camera.position : ctx.controls.target).clone(),
        }
      })(),
      sun: ctx.stage.sun,
      daylight: useEditor.getState().settings.daylight,
      toneMapping: ctx.renderer.toneMapping,
      plain: () => {
        highlight(ctx, null)
        return () => {
          highlight(ctx, useEditor.getState().selection)
          ctx.dirty = true
        }
      },
    }))
    const clock = new THREE.Clock()

    const resize = () => {
      const { clientWidth: w, clientHeight: h } = host
      if (!w || !h) return
      stage.resize(w, h)
      camera.aspect = w / h
      applyLens(ctx)
      applyInset(ctx)
    }
    const ro = new ResizeObserver(resize)
    ro.observe(host)
    resize()

    let drawnAt = 0
    const draw = () => {
      drawnAt = performance.now()
      const dt = clock.getDelta()
      if (!ctx.visible || !ctx.content) return
      const now = performance.now()
      if (nav.update(dt)) {
        ctx.dirty = true
        ctx.placeDirty = true
        ctx.movedAt = now
      }
      if (ctx.flight) {
        ctx.placeDirty = true
        ctx.movedAt = now
        if (stepFlight(ctx.flight, camera, controls.target)) {
          ctx.flight = null
          controls.enabled = true
        }
        ctx.dirty = true
      }
      if (ctx.glide) {
        ctx.placeDirty = true
        ctx.movedAt = now
        if (stepGlide(ctx, now)) {
          ctx.glide = null
          controls.enabled = true
        }
        ctx.dirty = true
      }
      if (ctx.doorAnims.length) {
        const now = performance.now()
        const moving: THREE.Object3D[] = []
        ctx.doorAnims = ctx.doorAnims.filter((a) => {
          const u = Math.min(1, (now - a.t0) / DOOR_MS)
          const eased = u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2
          poseDoor(a.part, a.from + (a.to - a.from) * eased)
          a.part.updateWorldMatrix(false, true)
          moving.push(a.part)
          return u < 1
        })
        stage.partsMoving(moving)
        // The light through it, once it's open or shut.
        if (!ctx.doorAnims.length) stage.partsMoved()
        ctx.dirty = true
      }
      controls.update()
      if (ctx.placeDirty && now - ctx.placeAt > PLACE_EVERY_MS) updatePlace(ctx)
      // Frames too slow while moving: move at a lower resolution, sharp again once the camera stops.
      const moving = now - ctx.movedAt < 300
      if (moving && ctx.dirty) stage.moved(Math.min(dt * 1000, 200))
      if (stage.ease(moving)) ctx.dirty = true
      // A sheet coming up over the bottom of the view, or going: the view eases up above it, or back.
      // Or the panel beside it.
      if (ctx.insetNow !== ctx.inset || ctx.asideNow !== ctx.aside) {
        ctx.insetNow = eased(ctx.insetNow, ctx.inset, dt)
        ctx.asideNow = eased(ctx.asideNow, ctx.aside, dt)
        applyInset(ctx)
      }
      if (ctx.dirty || stage.busy) {
        const moved = ctx.dirty
        ctx.dirty = false
        stage.frame(moved, moving, dt)
        if (moved) placeMarkers(ctx)
        // The simplified copy's showing: its finer materials are on their way.
        if (ctx.compiling && stage.showing) setCompiling((c) => (c === 'blank' ? 'rough' : c))
      }
    }
    renderer.setAnimationLoop(draw)
    setPhotographer({
      ready: () => {
        const st = useEditor.getState()
        // In a hidden tab nothing's drawn by itself, and the first shaders wait for that.
        if (performance.now() - drawnAt > 250) draw()
        const [of, on, , , ceilings] = builtFrom.current
        return ctx.visible && !!ctx.content && !ctx.compiling && of === st.project && on === st.floorId && ceilings === st.settings.showCeilings
      },
      take: (shot, use) => {
        resize()
        return photo3d(ctx, shot, use)
      },
    })

    return () => {
      setCapture3d(null)
      setPhotographer(null)
      setRenderSource(null)
      renderer.setAnimationLoop(null)
      ro.disconnect()
      controls.dispose()
      ctx.content?.userData.dispose?.()
      stage.dispose()
      renderer.dispose()
      renderer.domElement.remove()
      ctxRef.current = null
      useReach.setState({ door: null })
    }
  }, [])

  // ---------- shown or hidden (the view stays alive in 2D, so coming back is instant) ----------
  useEffect(() => {
    const ctx = ctxRef.current
    if (!ctx) return
    ctx.visible = visible
    if (!visible) {
      // (Coming back, what's selected shows itself off again.)
      ctx.picked = ''
      ctx.leftWith = viewOf(useEditor.getState().selection)
      return
    }
    ctx.dirty = true
    ctx.placeDirty = true
    // Walk with the keyboard only while the 3D view is showing.
    return ctx.nav?.attach()
  }, [visible])

  // ---------- camera helpers ----------
  /** Frame the whole model from above or at an angle; `animate` swings the camera there instead of jumping. */
  const frame = useCallback((mode: 'perspective' | 'top', animate = false) => {
    const ctx = ctxRef.current
    if (!ctx?.content) return
    const box = new THREE.Box3().setFromObject(ctx.content)
    ctx.controls.maxPolarAngle = Math.PI / 2 - 0.02
    const target = new THREE.Vector3()
    const pos = new THREE.Vector3(8, 9, 12)
    if (!box.isEmpty()) {
      const center = box.getCenter(new THREE.Vector3())
      const size = box.getSize(new THREE.Vector3())
      const radius = Math.max(size.x, size.z, size.y) * 0.75 + 1
      const fov = (ctx.camera.fov * Math.PI) / 180
      // All of it, in a narrow view too (or one the lighting panel leaves little of).
      const across = Math.atan(Math.tan(fov / 2) * ctx.camera.aspect * besidePanel(ctx))
      const distance = Math.max(radius / Math.sin(fov / 2), (mode === 'top' ? size.x : Math.hypot(size.x, size.z)) / 2 / Math.sin(across))
      target.set(center.x, mode === 'top' ? 0 : size.y * 0.25, center.z)
      if (mode === 'top') pos.set(center.x, distance, center.z + 0.01)
      else pos.set(center.x + distance * 0.45, distance * 0.62, center.z + distance * 0.65)
    }
    if (animate) {
      glideTo(ctx, pos, target)
    } else {
      ctx.glide = null
      ctx.controls.target.copy(target)
      ctx.camera.position.copy(pos)
      ctx.controls.update()
    }
    ctx.dirty = true
  }, [])

  // ---------- viewpoints ----------
  /** Fly to where something's seen from, to look about, walk or zoom from there. `at`: the viewpoint it is, if it's one. */
  const fly = useCallback((eye: THREE.Vector3, look: THREE.Vector3, at?: string) => {
    const ctx = ctxRef.current
    if (!ctx) return
    ctx.at = at ? { id: at, eye: eye.clone() } : null
    if (at) useWhere.setState({ id: at })
    ctx.glide = null
    ctx.controls.enabled = false
    ctx.controls.maxPolarAngle = Math.PI - 0.05
    ctx.flight = planFlight(ctx.camera, walls(ctx), ctx.wallTop, eye, look)
    ctx.dirty = true
  }, [])

  /** Go to a viewpoint; to the room it's shown already, from another angle. */
  const goTo = useCallback(
    (id: string) => {
      const ctx = ctxRef.current
      const vp = viewpoints.find((v) => v.id === id)
      if (!ctx || !vp) return
      const [first, second] = vp.views(lensOf(ctx), useEditor.getState().doorsClosed)
      const there = ctx.at?.id === id && ctx.at.eye.distanceTo(first.eye) < 0.05 && (!!ctx.flight || standsAt(ctx, first.eye))
      const { eye, look } = second && there ? second : first
      // (A saved view says which way it looks, not how far: about what's in front, or the floor, seen from above.)
      const dir = look.clone().sub(eye).normalize()
      const far = vp.kind !== 'saved' ? eye.distanceTo(look) : dir.y < -0.15 ? Math.min(30, Math.max(1, (eye.y - 1) / -dir.y)) : 3
      fly(eye, eye.clone().addScaledVector(dir, far), id)
    },
    [viewpoints, fly],
  )

  const step = useCallback(
    (dir: 1 | -1) => {
      if (!viewpoints.length) return
      const i = viewpoints.findIndex((v) => v.id === useWhere.getState().id)
      const next = i < 0 ? (dir > 0 ? 0 : viewpoints.length - 1) : (i + dir + viewpoints.length) % viewpoints.length
      goTo(viewpoints[next].id)
    },
    [viewpoints, goTo],
  )

  /** Stand inside the selected room (or the biggest one), its ceiling on and its lights showing. */
  const walkInside = useCallback(() => {
    const st = useEditor.getState()
    const floor = currentFloor(st)
    const sel = st.selection
    const selSym = sel?.kind === 'symbol' ? floor.symbols.find((x) => x.id === sel.id) : undefined
    const size = (r: Room) => {
      const b = bbox(r.points)
      return (b.maxX - b.minX) * (b.maxY - b.minY)
    }
    const room =
      (sel?.kind === 'room' ? floor.rooms.find((r) => r.id === sel.id) : undefined) ??
      (selSym ? floor.rooms.find((r) => pointInPolygon({ x: selSym.x, y: selSym.y }, r.points)) : undefined) ??
      [...floor.rooms].sort((a, b) => size(b) - size(a))[0]
    if (!room) return
    setPlaying(false)
    goTo(`room:${room.id}`)
    if (st.settings.daylight > 0.3) setSettings({ daylight: 0.03 })
    if (!st.settings.showCeilings) setSettings({ showCeilings: true })
  }, [goTo, setSettings])

  /** The whole home, from above or at an angle. */
  const overview = (mode: 'perspective' | 'top') => {
    setPlaying(false)
    if (ctxRef.current) ctxRef.current.at = null
    frame(mode, true)
  }

  // Where their markers go, placed as it's drawn.
  useEffect(() => {
    const ctx = ctxRef.current
    if (!ctx) return
    ctx.points = viewpoints
    ctx.dirty = true
  }, [viewpoints])

  useEffect(() => {
    const ctx = ctxRef.current
    if (!ctx) return
    ctx.lens = lens
    applyLens(ctx)
  }, [lens])

  useEffect(() => ctxRef.current?.stage.setSetting(quality), [quality])

  // Automatic tour: on to the next viewpoint every few seconds, until someone takes over (walks, or looks round).
  useEffect(() => {
    if (!playing || !visible) return
    step(1)
    const t = setInterval(() => step(1), 6500)
    return () => clearInterval(t)
  }, [playing, step, visible])
  useEffect(() => {
    if (ctxRef.current) ctxRef.current.onSteer = () => setPlaying(false)
  }, [])

  // Page Up / Page Down (also what presentation clickers send) step through viewpoints; Esc stops the tour.
  useEffect(() => {
    if (!visible) return
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof Element && e.target.closest('input, textarea, select, [role="dialog"]:not([data-slot="popover-content"]), [role="menu"], [role="listbox"]')) return
      if (e.key === 'Escape') setPlaying(false)
      else if (e.key === 'PageDown' || e.key === 'PageUp') {
        e.preventDefault()
        step(e.key === 'PageDown' ? 1 : -1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [step, visible])

  // ---------- saved views ----------
  const savedActions = {
    onSave: () => {
      const ctx = ctxRef.current
      if (!ctx) return
      const st = useEditor.getState()
      const floor = currentFloor(st)
      const view = captureView(ctx, floorBase(st.project, floor.id))
      const inRoom =
        view.eye.h < floor.height ? floor.rooms.find((r) => pointInPolygon({ x: view.eye.x, y: view.eye.y }, r.points)) : undefined
      const stem = inRoom ? t('{room} view', { room: inRoom.name.trim() || t('Room') }) : view.eye.h > floor.height ? t("Bird's-eye view") : t('Outside view')
      const taken = new Set((floor.views ?? []).map((v) => v.name))
      let name = stem
      for (let i = 2; taken.has(name); i++) name = `${stem} ${i}`
      const id = uid()
      st.commit((d) => {
        const f = draftFloor(d)
        f.views = [...(f.views ?? []), { id, name, ...view }]
      })
      ctx.at = { id: `saved:${id}`, eye: ctx.camera.position.clone() }
      ctx.placeDirty = true
      toast.success(t('Saved “{name}”', { name }), { description: t('Find it under Viewpoints.') })
    },
    onRename: (savedId: string, name: string) =>
      useEditor.getState().commit((d) => {
        const v = draftFloor(d).views?.find((x) => x.id === savedId)
        if (v) v.name = name
      }),
    onUpdate: (savedId: string) => {
      const ctx = ctxRef.current
      if (!ctx) return
      const st = useEditor.getState()
      const view = captureView(ctx, floorBase(st.project, st.floorId))
      st.commit((d) => {
        const v = draftFloor(d).views?.find((x) => x.id === savedId)
        if (v) Object.assign(v, view)
      })
      toast.success(t('View updated'))
    },
    onDelete: (savedId: string) => {
      useEditor.getState().commit((d) => {
        const f = draftFloor(d)
        f.views = (f.views ?? []).filter((x) => x.id !== savedId)
      })
      const ctx = ctxRef.current
      if (ctx?.at?.id === `saved:${savedId}`) ctx.at = null
      if (ctx) ctx.placeDirty = true
    },
  }

  /** Fly to where an item's seen well from (see itemView). */
  const goToItem = useCallback(
    (id: string) => {
      const ctx = ctxRef.current
      const st = useEditor.getState()
      const floor = currentFloor(st)
      const sym = floor.symbols.find((s) => s.id === id)
      if (!ctx || !sym) return
      const base = floorBase(st.project, floor.id)
      const at = (p: { x: number; y: number; h: number }) => new THREE.Vector3(p.x, base + p.h, p.y).multiplyScalar(WORLD_SCALE)
      const lens = lensOf(ctx)
      const { v } = lens
      const seen = itemView(sym, floor, { h: v * ctx.camera.aspect * Math.min(1, besidePanel(ctx) / FILL), v }, st.doorsClosed)
      setPlaying(false)
      if (seen) return fly(at(seen.eye), at(seen.look))
      // A light all round a room's ceiling: from the room's own viewpoint, up at it.
      const all = viewpoints.find((p) => p.id === `room:${sym.room}`)?.views(lens, st.doorsClosed)[0]
      if (all) fly(all.eye.clone(), all.look.clone().setY((base + floor.height - 30) * WORLD_SCALE))
    },
    [viewpoints, fly],
  )

  // "View in 3D" on a room, a saved view or an item: go there once the scene is ready.
  const pendingView = useUi((s) => s.pendingView)
  useEffect(() => {
    if (!pendingView || !built || !visible) return
    const t = setTimeout(() => {
      const { pendingIfUnseen } = useUi.getState()
      useUi.getState().setPendingView(null)
      const id = pendingView
      const ctx = ctxRef.current
      if (!ctx) return
      // Back from the plan with the same thing picked, and it's in the picture: as it was left.
      const same = pendingIfUnseen && ctx.leftWith === id && !id.startsWith('saved:') && inPicture(ctx, id)
      ctx.leftWith = null
      if (same) return
      if (id.startsWith('item:')) return goToItem(id.slice(5))
      setPlaying(false)
      goTo(id)
    })
    return () => clearTimeout(t)
  }, [pendingView, built, viewpoints, goTo, goToItem, visible])

  const registerMarker = useCallback((id: string, el: HTMLElement | null) => {
    const ctx = ctxRef.current
    if (!ctx) return
    if (el) ctx.markers.set(id, el)
    else ctx.markers.delete(id)
    ctx.dirty = true
  }, [])

  // ---------- rebuild scene content ----------
  useEffect(() => {
    const ctx = ctxRef.current
    // Hidden: rebuild when shown again, and only if something changed.
    if (!ctx || !visible) return
    // Photos used as finishes are decoded first; this runs again when they are.
    const decoding = loadImages(project.images)
    if (decoding) {
      void decoding.then(() => setPhotos((n) => n + 1))
      return
    }
    const from = [project, floorId, filter, theme, showCeilings]
    if (ctx.content && from.every((x, i) => x === builtFrom.current[i])) return
    // So are the textures it needs: by workers, so nothing waits for them meanwhile.
    const drawing = drawAhead(project, (s) => (s.image ? readyImage(project.images?.find((i) => i.id === s.image)) : undefined))
    if (drawing) {
      void drawing.then(() => setPhotos((n) => n + 1))
      return
    }
    const opts = { floorId, filter, selection: null, theme, showCeilings }
    // And the first time, its models: a few at a time.
    if (ctx.modeled !== 'yes') {
      if (ctx.modeled === 'no') {
        ctx.modeled = 'soon'
        void modelsAhead(project, opts, ctx.models).finally(() => {
          ctx.modeled = 'yes'
          setPhotos((n) => n + 1)
        })
      }
      return
    }
    builtFrom.current = from
    highlight(ctx, null)
    const last = ctx.content
    if (last) ctx.world.remove(last)
    // Selection is shown by swapping materials (see `highlight`), so selecting doesn't rebuild the scene.
    const content = buildProjectGroup(project, opts, ctx.models)
    applyLights(content)
    poseDoors(content)
    ctx.doorAnims = []
    ctx.world.add(content)
    ctx.content = content
    if (ctx.projectId !== project.id) {
      ctx.projectId = project.id
      ctx.fitted = false
    }

    // Set out the sun, its shadow, the ground and the rooms' light for it (world units are meters).
    ctx.world.updateMatrixWorld(true)
    ctx.stage.setDay(useEditor.getState().settings.daylight)
    ctx.stage.setContent(content, (-SLAB - 0.5) * WORLD_SCALE)
    last?.userData.dispose?.()
    const walls = (content.userData.walls as THREE.Object3D[]) ?? []
    ctx.wallTop = walls.length ? walls.reduce((top, w) => Math.max(top, new THREE.Box3().setFromObject(w).max.y), -Infinity) + 0.05 : -Infinity

    if (!ctx.fitted) {
      ctx.fitted = true
      frame('perspective')
    }
    ctx.placeDirty = true
    ctx.placeAt = 0
    // The first time, compile the shaders in the background instead of freezing the page on the first frame.
    if (!ctx.readied) {
      ctx.readied = true
      ctx.compiling = true
      updatePlace(ctx)
      void ctx.stage.prepare().then(() => {
        ctx.compiling = false
        ctx.dirty = true
        setCompiling(null)
        setTier(ctx.stage.tier)
      })
    }
    ctx.dirty = true
    setBuilt((n) => n + 1)
  }, [project, floorId, filter, theme, showCeilings, frame, visible, photos])

  // ---------- selection, highlighted without rebuilding ----------
  useEffect(() => {
    const ctx = ctxRef.current
    if (!ctx?.content) return
    highlight(ctx, selection)
    ctx.dirty = true
  }, [built, selection])

  // ---------- lights on/off and time of day (no rebuild needed) ----------
  useEffect(() => {
    const ctx = ctxRef.current
    if (!ctx?.content) return
    applyLights(ctx.content)
    ctx.stage.setDay(daylight)
    ctx.stage.lightChanged()
    ctx.dirty = true
  }, [lightStates, daylight])

  // What covers the bottom of the view (the lights sheet, on a phone): it centres itself above that.
  const cover = useCallback((px: number) => {
    const ctx = ctxRef.current
    const host = hostRef.current
    if (!ctx || !host) return
    const r = host.getBoundingClientRect()
    ctx.inset = px > 0 ? Math.min(r.height * 0.75, Math.max(0, px - (window.innerHeight - r.bottom))) : 0
  }, [])

  // What covers its left side (the lighting panel, open): it centres itself beside that.
  const besideIt = useCallback((px: number) => {
    aside.current = px
    if (ctxRef.current) ctxRef.current.aside = px
  }, [])

  /** Go to a viewpoint by hand: the automatic tour stops there. */
  const visit = (id: string) => {
    setPlaying(false)
    goTo(id)
  }
  /** The bar for what's picked is along the bottom: what's there makes way for it. */
  const picking = useSelectionBar()

  /** Swing or slide these doors open or shut. */
  const moveDoors = (ids: string[], closed: boolean) => swingDoors(ctxRef.current, ids, closed)
  const doorsClosed = useEditor((s) => s.doorsClosed)
  const doorIds = useMemo(
    () => project.floors.flatMap((f) => f.symbols.filter((s) => SYMBOL_MAP.get(s.type)?.opens && SYMBOL_MAP.get(s.type)?.wall && !s.type.startsWith('window')).map((s) => s.id)),
    [project],
  )
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const anyOpen = useMemo(() => doorIds.some((id) => !isShut(id)), [doorIds, doorsClosed])

  // ---------- Space opens or closes the door you're close to, like in a game ----------
  useEffect(() => {
    const ctx = ctxRef.current
    if (!ctx) return
    ctx.onWalking = setWalking
    setWalking(ctx.walking)
    return () => {
      ctx.onWalking = () => {}
    }
  }, [])
  useEffect(() => {
    if (!visible) return
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.target instanceof Element && e.target.closest('input, textarea, select, button, [role="dialog"], [role="menu"], [role="listbox"]')) return
      const id = useReach.getState().door
      if (!id) return
      e.preventDefault()
      swingDoors(ctxRef.current, [id], !isShut(id))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [visible])

  // ---------- click to select / flip switches / open and shut doors ----------
  const down = useRef<{ x: number; y: number } | null>(null)
  /** Walking inside: the pointer looking around, and where it was last; fingers on the screen. */
  const look = useRef<{ id: number; x: number; y: number } | null>(null)
  const fingers = useRef(new Set<number>())
  const onLookMove = (e: RPointerEvent) => {
    const l = look.current
    const ctx = ctxRef.current
    if (!l || l.id !== e.pointerId || !ctx) return
    const dx = e.clientX - l.x
    const dy = e.clientY - l.y
    if (!dx && !dy) return
    l.x = e.clientX
    l.y = e.clientY
    lookAround(ctx, dx, dy)
    ctx.renderer.domElement.style.cursor = 'grabbing'
    if (!looked) setLooked(true)
  }
  const onLookEnd = (e: RPointerEvent) => {
    fingers.current.delete(e.pointerId)
    if (look.current?.id !== e.pointerId) return
    look.current = null
    const ctx = ctxRef.current
    if (ctx?.walking) ctx.renderer.domElement.style.cursor = 'grab'
  }
  const onPointerDown = (e: RPointerEvent) => {
    down.current = { x: e.clientX, y: e.clientY }
    if (e.pointerType === 'touch' && !touched) setTouched(true)
    if (e.pointerType === 'touch') fingers.current.add(e.pointerId)
    // Walking inside, one finger or the main button looks around; a second finger pinches or moves instead.
    const ctx = ctxRef.current
    const one = e.pointerType === 'touch' ? fingers.current.size === 1 : e.button === 0
    look.current = ctx?.walking && ctx.controls.enabled && one ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null
    // Looking around by hand pauses the automatic tour.
    if (playing) setPlaying(false)
  }
  const onPointerUp = (e: RPointerEvent) => {
    onLookEnd(e)
    const start = down.current
    down.current = null
    const ctx = ctxRef.current
    if (!start || !ctx?.content || Math.hypot(e.clientX - start.x, e.clientY - start.y) > 4) return
    const rect = ctx.renderer.domElement.getBoundingClientRect()
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    )
    const ray = new THREE.Raycaster()
    ray.setFromCamera(ndc, ctx.camera)
    const hit = ray
      .intersectObject(ctx.content, true)
      .find((h) => h.object.userData.pick && !(h.object instanceof THREE.Sprite))
    const st = useEditor.getState()
    if (!hit) {
      st.select(null)
      return
    }
    const pick = hit.object.userData.pick as PickInfo
    if (pick.floorId !== st.floorId) st.setFloor(pick.floorId)
    const floor = st.project.floors.find((f) => f.id === pick.floorId)
    const sym = pick.kind === 'symbol' ? floor?.symbols.find((s) => s.id === pick.id) : undefined
    if (sym?.type === 'switch') {
      st.setLightState(sym.id, !(st.lightStates[sym.id] ?? true))
      return
    }
    // A door opens or shuts (Alt + click selects it instead); a window, once it's selected.
    const chosen = !sym?.type.startsWith('window') || (st.selection?.kind === 'symbol' && st.selection.id === sym.id)
    if (sym && SYMBOL_MAP.get(sym.type)?.opens && opensAt(sym) && chosen && !e.altKey) {
      moveDoors([sym.id], !isShut(sym.id))
      return
    }
    st.select({ kind: pick.kind, id: pick.id })
  }

  return (
    <div className="relative h-full w-full">
      <div
        ref={hostRef}
        className="absolute inset-0"
        onPointerDown={onPointerDown}
        onPointerMove={onLookMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onLookEnd}
      />
      {!compiling && <NearDoor touch={touch} className={picking ? 'bottom-31' : 'bottom-17'} onSwing={(id, closed) => swingDoors(ctxRef.current, [id], closed)} />}
      {compiling === 'rough' && (
        <div className="pointer-events-none absolute bottom-20 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 rounded-full border bg-background/90 px-3 py-1.5 text-xs text-muted-foreground shadow-sm backdrop-blur">
          <Loader className="size-3.5" label={t('Adding the materials')} />
          {t('Adding the materials…')}
        </div>
      )}
      {compiling === 'blank' && (
        <div className="absolute inset-0 z-20 grid place-items-center bg-background/80 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-3 text-sm text-muted-foreground">
            <Loader brand className="size-14 text-foreground" label={t('Preparing the 3D view')} />
            {t('Preparing the 3D view…')}
          </div>
        </div>
      )}
      <ViewpointMarkers points={viewpoints} onGo={visit} register={registerMarker} />
      <LightingPanel onCover={cover} onAside={besideIt} onInside={walkInside} />
      <div className="absolute top-3 right-3 flex items-center gap-1.5 rounded-lg border bg-background/90 p-1 shadow-sm backdrop-blur" data-tour="camera3d">
        {floorCount > 1 && (
          <Select value={filter} onValueChange={(v) => setSettings({ floors3d: v as FloorFilter })}>
            <SelectTrigger size="sm" className={cn('border-0 shadow-none', compact ? 'w-28' : 'w-40')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="upToCurrent">{t('Floors up to current')}</SelectItem>
              <SelectItem value="current">{t('Current floor only')}</SelectItem>
              <SelectItem value="all">{t('All floors')}</SelectItem>
            </SelectContent>
          </Select>
        )}
        {/* (Where there's a bar for what's picked, it's in that.) */}
        {!picking && viewOf(selection) && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon-sm" className="text-primary" onClick={() => viewIn3D()} aria-label={t('Go to {place}', { place: selectionName(selection, currentFloor(useEditor.getState())) })}>
                <Focus />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{t('Go to {place}', { place: selectionName(selection, currentFloor(useEditor.getState())) })}</TooltipContent>
          </Tooltip>
        )}
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => overview('top')}
              aria-label={t('Top view')}
            >
              <SquareDashed />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{t('Top view')}</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => overview('perspective')}
              aria-label={t('Reset camera')}
            >
              <RotateCcw />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{t('Reset camera')}</TooltipContent>
        </Tooltip>
        {doorIds.length > 0 && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => moveDoors(doorIds, anyOpen)}
                aria-label={anyOpen ? t('Close all doors') : t('Open all doors')}
              >
                {anyOpen ? <DoorClosed /> : <DoorOpen />}
              </Button>
            </TooltipTrigger>
            <TooltipContent>{anyOpen ? t('Close all doors (or click a door)') : t('Open all doors (or click a door)')}</TooltipContent>
          </Tooltip>
        )}
        <DropdownMenu>
          <Tooltip>
            <TooltipTrigger asChild>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className="gap-1.5 px-2" aria-label={t('Camera lens: {lens}', { lens: t(LENSES[lens].label) })}>
                  <Aperture />
                  <span className="max-lg:hidden">{t(LENSES[lens].label)}</span>
                </Button>
              </DropdownMenuTrigger>
            </TooltipTrigger>
            <TooltipContent>{t('Camera lens: go wide to see more of a room')}</TooltipContent>
          </Tooltip>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel>{t('Camera lens')}</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={lens} onValueChange={(v) => setSettings({ lens3d: v as Lens })}>
              {(Object.keys(LENSES) as Lens[]).map((k) => (
                <DropdownMenuRadioItem key={k} value={k}>
                  <span className="flex flex-col">
                    <span>{t(LENSES[k].label)}</span>
                    <span className="text-xs text-muted-foreground">{t(LENSES[k].hint)}</span>
                  </span>
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>{t('Picture quality')}</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={quality} onValueChange={(v) => setSettings({ quality3d: v as QualitySetting })}>
              <DropdownMenuRadioItem value="auto">
                <span className="flex flex-col">
                  <span>{t('Automatic')}</span>
                  <span className="text-xs text-muted-foreground">
                    {quality === 'auto' && tier ? t('The most this device runs smoothly: {quality}', { quality: t(TIER_NAMES[tier]) }) : t('The most this device runs smoothly')}
                  </span>
                </span>
              </DropdownMenuRadioItem>
              {TIERS.map((k) => (
                <DropdownMenuRadioItem key={k} value={k}>
                  {t(TIER_NAMES[k])}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        {!touch && (
        <Popover>
          <Tooltip>
            <TooltipTrigger asChild>
              <PopoverTrigger asChild>
                <Button variant="ghost" size="icon-sm" aria-label={t('Keyboard controls')}>
                  <Keyboard />
                </Button>
              </PopoverTrigger>
            </TooltipTrigger>
            <TooltipContent>{t('Keyboard controls')}</TooltipContent>
          </Tooltip>
          <PopoverContent align="end" className="w-72">
            <div className="mb-2 text-sm font-medium">{t('Walk with the keyboard')}</div>
            <dl className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1.5 text-sm">
              {KEY_HELP.map(([keys, what]) => (
                <div key={keys} className="contents">
                  <dt className="flex gap-1">
                    {keys.split(' / ').map((k) => (
                      <Kbd key={k}>{k}</Kbd>
                    ))}
                  </dt>
                  <dd className="text-muted-foreground">{t(what)}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-3 flex items-center gap-3 border-t pt-3">
              <div className="grid shrink-0 grid-cols-3 gap-1" aria-hidden>
                {NUMPAD_HELP.map(([key, dir]) => (
                  <Kbd key={key} className="h-7 w-10">
                    {key}
                    <span className="text-foreground/70">{dir}</span>
                  </Kbd>
                ))}
              </div>
              <p className="text-sm text-muted-foreground">
                {t('The numpad looks in any direction; 5 looks straight ahead.')}
              </p>
            </div>
            <p className="mt-3 text-xs text-muted-foreground">
              {t('Walls stop you when you walk inside; go through doorways. Fly above the walls to move freely. Try “Walk inside” in the Lighting panel first.')}
            </p>
          </PopoverContent>
        </Popover>
        )}
      </div>
      {touch ? (
        <>
          {!compiling && (!touched || (walking && !looked)) && (
            <div className={cn('pointer-events-none absolute left-1/2 max-w-[calc(100%-1.5rem)] -translate-x-1/2 rounded-2xl bg-foreground/80 px-3 py-1.5 text-center text-xs text-background', picking ? 'bottom-62' : 'bottom-49')}>
              {walking ? t('Drag to look around · the stick walks') : t('Drag to turn around · pinch to zoom · two fingers to move · the stick walks')}
            </div>
          )}
          <TouchStick className={cn('absolute start-4 z-10', picking ? 'bottom-31' : 'bottom-18')} onMove={(x, y) => ctxRef.current?.nav?.setStick(x, y)} />
        </>
      ) : (
        <div className="pointer-events-none absolute bottom-16 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-foreground/80 px-3 py-1.5 text-xs whitespace-nowrap text-background max-md:hidden">
          <Keyboard className="size-3.5" />
          {walking
            ? t('Drag to look around · WASD / arrows to walk · Q / E down / up · Shift faster')
            : t('WASD / arrows to walk · numpad to look around · Q / E down / up · Shift faster')}
        </div>
      )}
      {viewpoints.length > 0 && (
        <ViewpointBar
          className={cn('absolute end-3 z-10', picking ? 'bottom-17' : 'bottom-3')}
          points={viewpoints}
          playing={playing}
          onGo={visit}
          onStep={(dir) => {
            setPlaying(false)
            step(dir)
          }}
          onAngle={() => visit(`room:${useWhere.getState().room}`)}
          onTogglePlay={() => setPlaying((p) => !p)}
          saved={savedActions}
        />
      )}
    </div>
  )
}
