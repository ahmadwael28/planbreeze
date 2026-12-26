import { t } from '@/i18n'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as RPointerEvent } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { toast } from 'sonner'
import { create } from 'zustand'
import { Aperture, BookmarkPlus, Camera, DoorClosed, DoorOpen, Keyboard, Lightbulb, LightbulbOff, Moon, RotateCcw, SquareDashed, Sun, X } from 'lucide-react'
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
import { TouchStick } from './TouchStick'
import { cn } from '@/lib/utils'
import { bbox, labelPoint, pointInPolygon } from '@/model/geometry'
import { isLightOn, kelvinHex, kelvinOf, KELVINS, OTHER_LIGHTS, switchesFor, WIRE_COLORS, withKelvin } from '@/model/lighting'
import { symbolPose, uid } from '@/model/project'
import { givesLight, startsShut, SYMBOL_MAP } from '@/model/symbols'
import { refsOf } from '@/model/items'
import type { Selection } from '@/model/types'
import { currentFloor, draftFloor, useEditor, useFloor } from '@/store/editor'
import { useUi } from '@/store/ui'
import { buildProjectGroup, modelsAhead, SLAB } from '@/three/buildScene'
import { loadImages, readyImage } from '@/lib/images'
import type { FloorFilter, PickInfo } from '@/three/buildScene'
import { KEY_HELP, KeyboardNav, NUMPAD_HELP } from '@/three/keyboardNav'
import { poseDoor } from '@/three/furniture'
import { applyLightState, DETAIL_DISTANCE } from '@/three/lighting3d'
import { roomStoodIn } from '@/three/inView'
import type { Doorway } from '@/three/lamps'
import type { LightHandle } from '@/three/lighting3d'
import { computeViewpoints, floorBase, LENSES, planFlight, stepFlight, verticalFov } from '@/three/viewpoints'
import type { Flight, Lens, Viewpoint } from '@/three/viewpoints'
import { setCapture3d } from '@/utils/snapshot'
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
  /** Set while showing viewpoints: their markers are positioned after each render. */
  tour: { points: Viewpoint[]; active: string | null } | null
  markers: Map<string, HTMLElement>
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
  /** The selection's meshes, picked out in blue (see Stage.highlight). */
  highlighted: THREE.Mesh[]
  /** The middle of the selection, which the camera orbits round (see orbitAboutSelection); found when first needed. */
  pivot?: THREE.Vector3 | null
  /** The project last built, to frame a newly opened one. */
  projectId: string | null
  /** Standing in a room (not at a viewpoint): dragging looks around instead of orbiting (see updateWalking). */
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
function isShut(id: string) {
  const st = useEditor.getState()
  const known = st.doorsClosed[id]
  if (known !== undefined) return known
  const sym = st.project.floors.flatMap((f) => f.symbols).find((s) => s.id === id)
  return !!sym && startsShut(sym)
}

/** What Space would do to a door, curtain or blind. */
function nearLabel(id: string, shut: boolean) {
  const type = currentFloor(useEditor.getState()).symbols.find((s) => s.id === id)?.type
  if (type === 'curtain') return shut ? t('Open the curtains') : t('Close the curtains')
  if (type === 'blind') return shut ? t('Raise the blind') : t('Lower the blind')
  return shut ? t('Open the door') : t('Close the door')
}

/** Swing or slide these doors open or shut. */
function swingDoors(ctx: Ctx | null, ids: string[], closed: boolean) {
  useEditor.getState().setDoorsClosed(ids, closed)
  if (!ctx?.content) return
  const which = new Set(ids)
  const t0 = performance.now()
  ctx.content.traverse((o) => {
    if (!o.userData.door || !which.has(pickedId(o))) return
    ctx.doorAnims = ctx.doorAnims.filter((a) => a.part !== o)
    ctx.doorAnims.push({ part: o, from: (o.userData.open as number | undefined) ?? 1, to: closed ? 0 : 1, t0 })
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
    if (!SYMBOL_MAP.get(s.type)?.opens) continue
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
 * Walking inside: the camera stands in a room (not at a viewpoint). Then, as at a viewpoint, a drag turns the view where
 * you stand, as you'd turn your head (see lookAround), instead of swinging the camera round a point across the room;
 * the controls keep zooming and moving sideways.
 */
function updateWalking(ctx: Ctx) {
  const walking = !ctx.tour && !!roomOfCamera(ctx)
  const looking = walking || !!ctx.tour
  if (ctx.controls.enableRotate === looking) {
    ctx.controls.enableRotate = !looking
    ctx.renderer.domElement.style.cursor = looking ? 'grab' : ''
  }
  if (walking === ctx.walking) return
  ctx.walking = walking
  // Free to look up at the ceiling.
  if (walking) ctx.controls.maxPolarAngle = Math.PI - 0.05
  ctx.onWalking(walking)
}

/** Looking around (walking inside, or at a viewpoint): a drag across the screen's height turns by this many fields of view. */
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

/** What goes with where the camera is: the room it's in, the door in reach, and small parts that only show close by. */
function updatePlace(ctx: Ctx) {
  ctx.placeDirty = false
  ctx.placeAt = performance.now()
  const content = ctx.content
  if (!content) return
  const inside = roomOfCamera(ctx)
  ctx.stage.setPlace(inside?.id ?? null)
  const door = inside ? doorInReach(ctx) : null
  if (door !== useReach.getState().door) useReach.setState({ door })
  // Small fixture parts only near the camera; once shown, they stay a little further, so they don't blink at the edge.
  const at = new THREE.Vector3()
  let changed = false
  for (const g of (content.userData.detailed ?? []) as THREE.Object3D[]) {
    const dist = g.getWorldPosition(at).distanceTo(ctx.camera.position)
    const near = dist < DETAIL_DISTANCE || (g.userData.near === true && dist < DETAIL_DISTANCE + 1.5)
    if (near === g.userData.near) continue
    g.userData.near = near
    for (const d of g.userData.details as THREE.Object3D[]) d.visible = near
    changed = true
  }
  if (changed) ctx.stage.partsShown()
  ctx.dirty = true
}

/** Its lights on or off, as they're switched. */
function applyLights(content: THREE.Object3D) {
  const { project, lightStates, settings } = useEditor.getState()
  const floors = new Map(project.floors.map((f) => [f.id, f]))
  applyLightState(
    content,
    (fid, id) => {
      const f = floors.get(fid)
      return f ? isLightOn(f, id, lightStates) : true
    },
    (id) => lightStates[id] ?? true,
    settings.daylight,
  )
}

/** Its doors, curtains and blinds open or shut, as they were left. */
function poseDoors(content: THREE.Object3D) {
  const { doorsClosed } = useEditor.getState()
  content.traverse((o) => {
    if (o.userData.door) poseDoor(o, (doorsClosed[pickedId(o)] ?? o.userData.door.startOpen === false) ? 0 : 1)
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

/** Show the selected items picked out in blue (no rebuild needed). */
function highlight(ctx: Ctx, sel: Selection | null) {
  ctx.highlighted = []
  ctx.pivot = undefined
  const keys = new Set(refsOf(sel).map((r) => `${r.kind}:${r.id}`))
  if (!keys.size || !ctx.content) return ctx.stage.highlight([])
  ctx.content.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return
    const pick = o.userData.pick as PickInfo | undefined
    const mat = o.material
    if (!pick || !keys.has(`${pick.kind}:${pick.id}`) || !(mat instanceof THREE.MeshStandardMaterial) || mat.userData.lens) return
    ctx.highlighted.push(o)
  })
  ctx.stage.highlight(ctx.highlighted)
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
  if (ctx.tour || !ctx.highlighted.length) return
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

/**
 * Where the bottom of the view is covered (a sheet over it), the picture moves up by half that (its lens shifted, the
 * camera staying where it is), so what it's centred on, and turned about, shows in the middle of the rest of it.
 */
function applyInset(ctx: Ctx) {
  const { clientWidth: w, clientHeight: h } = ctx.renderer.domElement
  if (ctx.insetNow > 0.5 && w && h) ctx.camera.setViewOffset(w, h, 0, ctx.insetNow / 2, w, h)
  else ctx.camera.clearViewOffset()
  ctx.dirty = true
}

const _p = new THREE.Vector3()
const _ray = new THREE.Raycaster()

/** Put each viewpoint marker over its spot, hiding it when it's behind the camera or a wall. */
function placeMarkers(ctx: Ctx) {
  if (!ctx.tour) return
  const { camera } = ctx
  const { clientWidth: w, clientHeight: h } = ctx.renderer.domElement
  const inside = camera.position.y < ctx.wallTop
  const ws = walls(ctx)
  for (const vp of ctx.tour.points) {
    const el = ctx.markers.get(vp.id)
    if (!el) continue
    const dist = camera.position.distanceTo(vp.marker)
    // Markers floating above the walls (outside views) would only confuse from inside a room.
    let show = !ctx.flight && vp.id !== ctx.tour.active && dist > 0.3 && !(inside && vp.marker.y > ctx.wallTop)
    if (show) {
      _p.copy(vp.marker).project(camera)
      show = _p.z < 1 && Math.abs(_p.x) < 1.05 && Math.abs(_p.y) < 1.05
    }
    if (show && inside && ws.length) {
      _ray.set(camera.position, vp.marker.clone().sub(camera.position).normalize())
      _ray.far = dist - 0.05
      show = !_ray.intersectObjects(ws, false).length
    }
    el.style.visibility = show ? 'visible' : 'hidden'
    if (show) el.style.transform = `translate(${((_p.x + 1) / 2) * w}px, ${((1 - _p.y) / 2) * h}px) translate(-50%, -20px)`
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

/** What Space does to the door in reach; by touch, a button for it. */
function NearDoor({ touch, onSwing }: { touch: boolean; onSwing: (id: string, closed: boolean) => void }) {
  const id = useReach((s) => s.door)
  useEditor((s) => s.doorsClosed)
  if (!id) return null
  const shut = isShut(id)
  if (touch) {
    return (
      <Button size="lg" className="absolute bottom-20 left-1/2 z-10 -translate-x-1/2 rounded-full shadow-lg" onClick={() => onSwing(id, !shut)}>
        {shut ? <DoorOpen /> : <DoorClosed />} {nearLabel(id, shut)}
      </Button>
    )
  }
  return (
    <div className="pointer-events-none absolute bottom-20 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 rounded-full bg-foreground/85 px-3 py-1.5 text-xs text-background shadow">
      <Kbd className="bg-background/20 text-background">{t('Space')}</Kbd>
      {nearLabel(id, shut)}
    </div>
  )
}

/** Switches, light colors and time of day. */
const LightingPanel = memo(function LightingPanel({ onInside, onCover }: { onInside: () => void; onCover: (px: number) => void }) {
  const floor = useFloor()
  const states = useEditor((s) => s.lightStates)
  const setLightState = useEditor((s) => s.setLightState)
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

  const switches = floor.symbols.filter((s) => s.type === 'switch')
  // Fixtures, and the LEDs built into niches, cabinets and mirrors.
  const lights = floor.symbols.filter(givesLight)
  const other = lights.filter((l) => !switchesFor(floor, l.id).length)
  const builtIn = other.some((l) => !SYMBOL_MAP.get(l.type)?.fixture)
  const countOf = (n: number) => (n === 1 ? t('1 light') : t('{n} lights', { n }))
  // Every light's off, by day: what's still seen is seen by daylight, which isn't obvious.
  const byDay = daylight > 0.15 && lights.length > 0 && lights.every((l) => !isLightOn(floor, l.id, states))
  const kelvinOfGroup = (ids: string[]): number | 'mixed' => {
    const ks = new Set(lights.filter((l) => ids.includes(l.id)).map((l) => kelvinOf(l.light)))
    return ks.size === 1 ? [...ks][0] : 'mixed'
  }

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
            {switches.length === 0 && other.length === 0 ? (
              <p className="px-4 text-[15px] text-muted-foreground">
                {t('No lights on this floor yet. Add spots, pendants or a cove light from the Library, then switches to control them.')}
              </p>
            ) : (
              <div className="pb-page">
                {other.length > 0 && (
                  <div className="pb-row block! space-y-2.5">
                    <div className="flex items-center gap-3">
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium">{t('Lights without a switch')}</span>
                        <span className="block text-[13px] text-muted-foreground">
                          {countOf(other.length)}
                          {builtIn && <> · {t('with LEDs in niches, cabinets and mirrors')}</>}
                        </span>
                      </span>
                      <Switch checked={states[OTHER_LIGHTS] ?? true} onCheckedChange={(v) => setLightState(OTHER_LIGHTS, v)} aria-label={t('Lights without a switch')} />
                    </div>
                    <KelvinDots large value={kelvinOfGroup(other.map((o) => o.id))} onChange={(k) => setLightKelvin(other.map((o) => o.id), k)} />
                  </div>
                )}
                {switches.map((sw, i) => {
                  const ids = sw.controls ?? []
                  return (
                    <div key={sw.id} className="pb-row block! space-y-2.5">
                      <div className="flex items-center gap-3">
                        <span className="size-3 shrink-0 rounded-full" style={{ background: WIRE_COLORS[i % WIRE_COLORS.length] }} />
                        <span className="min-w-0 flex-1">
                          <span dir="auto" className="block font-medium rtl:text-right">
                            {sw.label || t('Switch {n}', { n: i + 1 })}
                          </span>
                          <span className="block text-[13px] text-muted-foreground">{ids.length === 1 ? t('1 light') : t('{n} lights', { n: ids.length })}</span>
                        </span>
                        <Switch checked={states[sw.id] ?? true} onCheckedChange={(v) => setLightState(sw.id, v)} aria-label={t('Switch {name}', { name: sw.label ?? '' })} />
                      </div>
                      {ids.length > 0 && (
                        <div className="ps-6">
                          <KelvinDots large value={kelvinOfGroup(ids)} onChange={(k) => setLightKelvin(ids, k)} />
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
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
        {switches.length === 0 && other.length === 0 && (
          <p className="px-1 py-2 text-xs text-muted-foreground">
            {t('No lights on this floor yet. Add spots, pendants or a cove light from the Library, then switches to control them.')}
          </p>
        )}
        {other.length > 0 && (
          <div className="rounded-lg px-2 py-1.5 hover:bg-muted/60">
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0 text-sm">
                <span className="font-medium">{t('Lights without a switch')}</span>
                <span className="block text-xs text-muted-foreground">
                  {countOf(other.length)}
                  {builtIn && <> · {t('with LEDs in niches, cabinets and mirrors')}</>}
                </span>
              </span>
              <Switch
                checked={states[OTHER_LIGHTS] ?? true}
                onCheckedChange={(v) => setLightState(OTHER_LIGHTS, v)}
                aria-label={t('Lights without a switch')}
              />
            </div>
            <div className="mt-1.5">
              <KelvinDots value={kelvinOfGroup(other.map((o) => o.id))} onChange={(k) => setLightKelvin(other.map((o) => o.id), k)} />
            </div>
          </div>
        )}
        {switches.map((sw, i) => {
          const on = states[sw.id] ?? true
          const ids = sw.controls ?? []
          return (
            <div key={sw.id} className="rounded-lg px-2 py-1.5 hover:bg-muted/60">
              <div className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-2 text-sm">
                  <span className="size-2.5 shrink-0 rounded-full" style={{ background: WIRE_COLORS[i % WIRE_COLORS.length] }} />
                  <span className="truncate font-medium">{sw.label || t('Switch {n}', { n: i + 1 })}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {ids.length === 1 ? t('1 light') : t('{n} lights', { n: ids.length })}
                  </span>
                </span>
                <Switch checked={on} onCheckedChange={(v) => setLightState(sw.id, v)} aria-label={t('Switch {name}', { name: sw.label ?? '' })} />
              </div>
              {ids.length > 0 && (
                <div className="mt-1.5 pl-4.5">
                  <KelvinDots value={kelvinOfGroup(ids)} onChange={(k) => setLightKelvin(ids, k)} />
                </div>
              )}
            </div>
          )
        })}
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
  const [tour, setTour] = useState(false)
  const [active, setActive] = useState<string | null>(null)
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
      tour: null,
      markers: new Map(),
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
      projectId: null,
      movedAt: 0,
      inset: 0,
      insetNow: 0,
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
        if (!ctx.tour) controls.maxPolarAngle = Math.PI - 0.05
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

    renderer.setAnimationLoop(() => {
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
      if (ctx.insetNow !== ctx.inset) {
        const d = ctx.inset - ctx.insetNow
        ctx.insetNow = Math.abs(d) < 0.5 ? ctx.inset : ctx.insetNow + d * Math.min(1, dt * 9)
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
    })

    return () => {
      setCapture3d(null)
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
    if (!visible) return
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
      const distance = radius / Math.sin(fov / 2)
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

  /** Stand inside the selected room (or the biggest one) at eye level. */
  const walkInside = useCallback(() => {
    const ctx = ctxRef.current
    if (!ctx) return
    const st = useEditor.getState()
    const floor = currentFloor(st)
    const sel = st.selection
    const selSym = sel?.kind === 'symbol' ? floor.symbols.find((x) => x.id === sel.id) : undefined
    const byArea = [...floor.rooms].sort((a, b) => {
      const A = bbox(a.points)
      const B = bbox(b.points)
      return (B.maxX - B.minX) * (B.maxY - B.minY) - (A.maxX - A.minX) * (A.maxY - A.minY)
    })
    const room =
      (sel?.kind === 'room' ? floor.rooms.find((r) => r.id === sel.id) : undefined) ??
      (selSym ? floor.rooms.find((r) => pointInPolygon({ x: selSym.x, y: selSym.y }, r.points)) : undefined) ??
      byArea[0]
    if (!room) return
    const idx = st.project.floors.findIndex((f) => f.id === floor.id)
    const base = st.project.floors.slice(0, idx).reduce((s, f) => s + f.height + SLAB, 0)
    const b = bbox(room.points)
    const c = labelPoint(room.points)
    // Stand near a corner, looking across the room.
    const eye = new THREE.Vector3(b.minX + (b.maxX - b.minX) * 0.15, base + 160, b.maxY - (b.maxY - b.minY) * 0.15)
    const look = new THREE.Vector3(c.x, base + 130, c.y)
    ctx.camera.position.copy(eye.multiplyScalar(WORLD_SCALE))
    ctx.controls.target.copy(look.multiplyScalar(WORLD_SCALE))
    ctx.controls.maxPolarAngle = Math.PI - 0.1
    ctx.controls.update()
    ctx.dirty = true
    if (st.settings.daylight > 0.3) setSettings({ daylight: 0.03 })
    if (!st.settings.showCeilings) setSettings({ showCeilings: true })
  }, [setSettings])

  // ---------- viewpoints ----------
  const goTo = useCallback(
    (id: string) => {
      const ctx = ctxRef.current
      const vp = viewpoints.find((v) => v.id === id)
      if (!ctx || !vp) return
      ctx.flight = planFlight(ctx.camera, walls(ctx), ctx.wallTop, vp.eye, vp.look)
      ctx.controls.enabled = false
      ctx.dirty = true
      setActive(id)
    },
    [viewpoints],
  )

  const step = useCallback(
    (dir: 1 | -1) => {
      if (!viewpoints.length) return
      const i = viewpoints.findIndex((v) => v.id === active)
      const next = i < 0 ? (dir > 0 ? 0 : viewpoints.length - 1) : (i + dir + viewpoints.length) % viewpoints.length
      goTo(viewpoints[next].id)
    },
    [viewpoints, active, goTo],
  )

  const startTour = () => {
    setTour(true)
    // Start outside, looking over the whole home with a marker in every room.
    const first = viewpoints.find((v) => v.kind === 'outside') ?? viewpoints[0]
    if (first) goTo(first.id)
  }

  /** Back to free orbiting, keeping the current view. */
  const exitTour = useCallback(() => {
    setTour(false)
    setActive(null)
    setPlaying(false)
    const ctx = ctxRef.current
    if (!ctx) return
    ctx.flight = null
    ctx.controls.enabled = true
    const cam = ctx.camera.position
    const dir = ctx.controls.target.clone().sub(cam).normalize()
    // Orbit around what's in front: the floor when looking down from above, else a few meters ahead.
    const reach = dir.y < -0.15 ? Math.min(30, (cam.y - 1) / -dir.y) : 3
    ctx.controls.target.copy(cam).addScaledVector(dir, Math.max(1, reach))
    ctx.controls.maxPolarAngle = Math.PI - 0.05
    ctx.dirty = true
  }, [])

  useEffect(() => {
    const ctx = ctxRef.current
    if (!ctx) return
    ctx.tour = tour ? { points: viewpoints, active } : null
    updateWalking(ctx)
    ctx.nav?.setLookOnly(tour)
    const c = ctx.controls
    c.enableZoom = c.enablePan = !tour
    c.minPolarAngle = tour ? 0.15 : 0
    if (tour) c.maxPolarAngle = Math.PI - 0.15
    applyLens(ctx)
  }, [tour, viewpoints, active])

  useEffect(() => {
    const ctx = ctxRef.current
    if (!ctx) return
    ctx.lens = lens
    applyLens(ctx)
  }, [lens])

  useEffect(() => ctxRef.current?.stage.setSetting(quality), [quality])

  // Automatic tour: move on to the next viewpoint every few seconds.
  useEffect(() => {
    if (!playing || !visible) return
    const t = setTimeout(() => step(1), active ? 6500 : 0)
    return () => clearTimeout(t)
  }, [playing, active, step, visible])

  // Page Up / Page Down (also what presentation clickers send) step through viewpoints; Esc leaves.
  useEffect(() => {
    if (!tour || !visible) return
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof Element && e.target.closest('input, textarea, select, [role="dialog"]:not([data-slot="popover-content"]), [role="menu"], [role="listbox"]')) return
      if (e.key === 'Escape') exitTour()
      else if (e.key === 'PageDown' || e.key === 'PageUp') {
        e.preventDefault()
        step(e.key === 'PageDown' ? 1 : -1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [tour, step, exitTour, visible])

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
      if (tour) setActive(`saved:${id}`)
      toast.success(t('Saved “{name}”', { name }), { description: tour ? undefined : t('Find it under Viewpoints.') })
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
      if (active === `saved:${savedId}`) setActive(null)
    },
  }

  // "Look from here in 3D" on a saved view, or "View in 3D" on a room, in the 2D plan: go there once the scene is ready.
  const pendingView = useUi((s) => s.pendingView)
  useEffect(() => {
    if (!pendingView || !built || !visible) return
    const t = setTimeout(() => {
      useUi.getState().setPendingView(null)
      const id = pendingView
      if (!viewpoints.some((v) => v.id === id)) return
      setTour(true)
      goTo(id)
    })
    return () => clearTimeout(t)
  }, [pendingView, built, viewpoints, goTo, visible])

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

  const goInside = useCallback(() => {
    exitTour()
    walkInside()
  }, [exitTour, walkInside])

  /** Swing or slide these doors open or shut. */
  const moveDoors = (ids: string[], closed: boolean) => swingDoors(ctxRef.current, ids, closed)
  const doorsClosed = useEditor((s) => s.doorsClosed)
  const doorIds = useMemo(
    () => project.floors.flatMap((f) => f.symbols.filter((s) => SYMBOL_MAP.get(s.type)?.opens && SYMBOL_MAP.get(s.type)?.wall).map((s) => s.id)),
    [project],
  )
  const anyOpen = doorIds.some((id) => !doorsClosed[id])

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
    if (ctx && (ctx.walking || ctx.tour)) ctx.renderer.domElement.style.cursor = 'grab'
  }
  const onPointerDown = (e: RPointerEvent) => {
    down.current = { x: e.clientX, y: e.clientY }
    if (e.pointerType === 'touch' && !touched) setTouched(true)
    if (e.pointerType === 'touch') fingers.current.add(e.pointerId)
    // Walking inside or at a viewpoint, one finger or the main button looks around; a second finger pinches or moves
    // instead.
    const ctx = ctxRef.current
    const one = e.pointerType === 'touch' ? fingers.current.size === 1 : e.button === 0
    look.current = ctx && (ctx.walking || ctx.tour) && ctx.controls.enabled && one ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null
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
    // A door opens or shuts (Alt + click selects it instead).
    if (sym && SYMBOL_MAP.get(sym.type)?.opens && !e.altKey) {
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
      {!compiling && <NearDoor touch={touch} onSwing={(id, closed) => swingDoors(ctxRef.current, [id], closed)} />}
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
      {tour && <ViewpointMarkers points={viewpoints} onGo={goTo} register={registerMarker} />}
      <LightingPanel onCover={cover} onInside={goInside} />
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
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => {
                exitTour()
                frame('top', true)
              }}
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
              onClick={() => {
                exitTour()
                frame('perspective', true)
              }}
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
            <p className="mt-2 text-xs text-muted-foreground">
              {t('In Viewpoints, the arrow keys and numpad look around, PgUp / PgDn go to the previous / next spot and Esc leaves.')}
            </p>
          </PopoverContent>
        </Popover>
        )}
      </div>
      {tour ? (
        <>
          <ViewpointBar
            points={viewpoints}
            active={active}
            playing={playing}
            onGo={goTo}
            onStep={step}
            onTogglePlay={() => setPlaying((p) => !p)}
            onExit={exitTour}
            saved={savedActions}
          />
          <div className="pointer-events-none absolute bottom-30 left-1/2 -translate-x-1/2 rounded-full bg-foreground/80 px-3 py-1.5 text-xs whitespace-nowrap text-background max-md:hidden">
            {t('Drag to look around · tap a marker or a name to go there')}
          </div>
        </>
      ) : (
        <>
          {touch ? (
            <>
              {!compiling && (!touched || (walking && !looked)) && (
                <div className="pointer-events-none absolute bottom-36 left-1/2 max-w-[calc(100%-1.5rem)] -translate-x-1/2 rounded-2xl bg-foreground/80 px-3 py-1.5 text-center text-xs text-background">
                  {walking ? t('Drag to look around · the stick walks') : t('Drag to turn around · pinch to zoom · two fingers to move · the stick walks')}
                </div>
              )}
              <TouchStick className="absolute start-4 bottom-18 z-10" onMove={(x, y) => ctxRef.current?.nav?.setStick(x, y)} />
            </>
          ) : (
            <div className="pointer-events-none absolute bottom-16 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-foreground/80 px-3 py-1.5 text-xs whitespace-nowrap text-background max-md:hidden">
              <Keyboard className="size-3.5" />
              {walking
                ? t('Drag to look around · WASD / arrows to walk · Q / E down / up · Shift faster')
                : t('WASD / arrows to walk · numpad to look around · Q / E down / up · Shift faster')}
            </div>
          )}
          <div className="absolute end-3 bottom-3 flex items-center gap-2">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="secondary" size="icon-lg" className="rounded-full shadow-lg" onClick={savedActions.onSave} aria-label={t('Save this view')}>
                  <BookmarkPlus />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{t('Save this view')}</TooltipContent>
            </Tooltip>
            {viewpoints.length > 0 && (
              <Button size="lg" className="rounded-full shadow-lg" onClick={startTour} data-tour="viewpoints">
                <Camera /> {t('Viewpoints')}
              </Button>
            )}
          </div>
        </>
      )}
    </div>
  )
}
