/**
 * Detailed 3D models for furniture, fittings, doors and windows.
 *
 * Everything is in cm, in the symbol's local frame: X across its width, Y up from the floor, Z from
 * back (-depth/2, against the wall) to front (+depth/2). For doors and windows Z runs through the
 * wall, with +Z facing into the room.
 *
 * Models are built from many small parts, then merged per material (`compact`) so the extra detail
 * costs few draw calls.
 */
import * as THREE from 'three'
import {
  columnBoxes,
  cornerTrim,
  doorRun,
  doorsOf,
  fittingPlace,
  fittingSpots,
  HALF_WALL_THICKNESS,
  HEAD_FACE,
  headInModel,
  headOf,
  headPoint,
  JET_HEIGHTS,
  mixerOf,
  ownWalls,
  rainDrop,
  showerGlass,
  showerRuns,
  slideOverlap,
  wayIn,
} from '@/model/shower'
import type { ColumnBox, GlassRun, HeadPlace, Stretch, WallPoint } from '@/model/shower'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { WALL_WHITE } from '@/model/finishes'
import { inwardNormal, signedArea } from '@/model/geometry'
import { openSides } from '@/model/guides'
import type { Side } from '@/model/guides'
import { personLook, restOn } from '@/model/people'
import { nicheDepth } from '@/model/walls'
import { BENCH_TOP, FLOATING_BENCH, TILED_VANITY, VANITY_TOP } from '@/model/built'
import { tiledBasin, vanityBasin, wallSpout } from '@/model/vanity'
import { worktopMaterial } from './worktops'
import {
  chairsAlong,
  cornerArm,
  curtainLayers,
  curtainPanels,
  frameOf,
  hasGlass,
  islandOverhang,
  islandStools,
  panelWidth,
  seatsAlong,
  SOFA,
  startsShut,
  styleOf,
  vanityMirror,
  vanityLight,
  vanityMirrors,
  vanitySinks,
  WASHER_BAY,
  NICHES,
  alcoveOpenings,
  alcoveSolids,
  stoneSill,
  LEDGE_SHELF,
  ledgeHeight,
  partitionCrown,
  partitionTop,
  tankBoxDepth,
  worktopOf,
} from '@/model/symbols'
import { toiletCabinet } from '@/model/toilet'
import { deskArm, deskSeat, upperArm } from '@/model/cabinets'
import { doorFit, flushSide, HIDDEN_LEAF } from '@/model/doors'
import type { MirrorShape, PlanSymbol, Point, Room } from '@/model/types'

export const COLORS = {
  wall: '#f4f4f5',
  slab: '#a8a29e',
  wood: '#b08968',
  woodDark: '#7f5539',
  woodLight: '#d2b48c',
  fabric: '#94a3b8',
  fabricLight: '#a9b6c8',
  fabric2: '#cbd5e1',
  headboard: '#64748b',
  accent: '#d08c3c',
  accent2: '#9f5f80',
  white: '#fafaf9',
  ceramic: '#f8fafc',
  metal: '#b4b4bb',
  chrome: '#e4e4e7',
  dark: '#3f3f46',
  black: '#18181b',
  screen: '#0b1220',
  sheet: '#e0e7ff',
  linen: '#f5f5f4',
  pot: '#9a3412',
  soil: '#3b2a20',
  leaves: ['#4d7c0f', '#65a30d', '#3f6212'],
  stone: '#d6d3d1',
  glass: '#bae6fd',
  door: '#d6c3a5',
  barn: '#6f4e37',
  barnDark: '#4a3222',
  frame: '#f5f5f4',
  mirror: '#d5dee8',
  light: '#fef9c3',
  books: ['#b91c1c', '#1d4ed8', '#15803d', '#a16207', '#6b21a8', '#334155', '#e7e5e4', '#0f766e'],
}

export type Finish = 'matte' | 'fabric' | 'wood' | 'satin' | 'gloss' | 'metal' | 'chrome' | 'leaf' | 'ceramic' | 'cloth'

const FINISHES: Record<Finish, { roughness: number; metalness: number; flat?: boolean; double?: boolean }> = {
  matte: { roughness: 0.85, metalness: 0 },
  fabric: { roughness: 0.97, metalness: 0 },
  wood: { roughness: 0.6, metalness: 0 },
  satin: { roughness: 0.45, metalness: 0 },
  gloss: { roughness: 0.18, metalness: 0 },
  metal: { roughness: 0.35, metalness: 0.5 },
  chrome: { roughness: 0.12, metalness: 0.45 },
  leaf: { roughness: 0.8, metalness: 0, flat: true },
  ceramic: { roughness: 0.15, metalness: 0, double: true },
  cloth: { roughness: 0.95, metalness: 0, double: true },
}

/**
 * What a mirror shows, with no real reflection to show: a soft room round it, a light ceiling over walls going darker
 * to the floor (and a wall's corner or two), so it reads as a mirror on any wall.
 */
let mirrorRoom: THREE.Texture | undefined
function mirrorRoomMap() {
  if (mirrorRoom) return mirrorRoom
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 128
  const c = canvas.getContext('2d')!
  const fade = c.createLinearGradient(0, 0, 0, 128)
  fade.addColorStop(0, '#f6f5f2')
  fade.addColorStop(0.36, '#dedbd5')
  fade.addColorStop(0.5, '#b4b0a9')
  fade.addColorStop(0.72, '#8f8a83')
  fade.addColorStop(1, '#605c56')
  c.fillStyle = fade
  c.fillRect(0, 0, 256, 128)
  c.fillStyle = 'rgba(0,0,0,0.1)'
  for (const u of [64, 192]) c.fillRect(u - 5, 34, 10, 94)
  mirrorRoom = new THREE.CanvasTexture(canvas)
  mirrorRoom.mapping = THREE.EquirectangularReflectionMapping
  mirrorRoom.colorSpace = THREE.SRGBColorSpace
  return mirrorRoom
}

/** Mirrors' materials, to dim what they show with the daylight (see mirrorDaylight). */
const mirrorMats = new Set<THREE.MeshStandardMaterial>()
let mirrorLevel = 1

/** How much of their soft room mirrors show: the daylight (0 at night … 1 by day), a little at night. */
export function mirrorDaylight(t: number) {
  mirrorLevel = 0.18 + 0.72 * Math.max(0, Math.min(1, t))
  for (const m of mirrorMats) m.envMapIntensity = mirrorLevel
}

/** Caches materials per color and finish so the scene uses as few as possible. */
export class Materials {
  private cache = new Map<string, THREE.Material>()

  get(color: string, highlight = false, finish: Finish = 'matte'): THREE.MeshStandardMaterial {
    const key = `${color}|${highlight}|${finish}`
    let m = this.cache.get(key) as THREE.MeshStandardMaterial | undefined
    if (!m) {
      const f = FINISHES[finish]
      m = new THREE.MeshStandardMaterial({ color, roughness: f.roughness, metalness: f.metalness, flatShading: !!f.flat })
      if (f.double) m.side = THREE.DoubleSide
      if (highlight) {
        m.emissive = new THREE.Color('#2563eb')
        m.emissiveIntensity = 0.45
      }
      this.cache.set(key, m)
    }
    return m
  }

  glass(): THREE.Material {
    let m = this.cache.get('glass')
    if (!m) {
      m = new THREE.MeshStandardMaterial({
        color: COLORS.glass,
        transparent: true,
        opacity: 0.35,
        roughness: 0.1,
        metalness: 0.1,
        depthWrite: false,
      })
      this.cache.set('glass', m)
    }
    return m
  }

  /** See-through fabric (sheer curtains, screen blinds), in a color. */
  sheer(color: string, opacity: number): THREE.Material {
    const key = `sheer|${color}|${opacity}`
    let m = this.cache.get(key)
    if (!m) {
      m = new THREE.MeshStandardMaterial({ color, transparent: true, opacity, roughness: 1, side: THREE.DoubleSide, depthWrite: false })
      this.cache.set(key, m)
    }
    return m
  }

  /** A mirror's glass: silvered, showing a soft room (see mirrorRoomMap), picked out when highlighted. */
  mirror(highlight = false): THREE.Material {
    const key = `mirror|${highlight}`
    let m = this.cache.get(key) as THREE.MeshStandardMaterial | undefined
    if (!m) {
      m = new THREE.MeshStandardMaterial({ color: '#e8eeee', metalness: 1, roughness: 0.05, envMap: mirrorRoomMap(), envMapIntensity: mirrorLevel })
      // A flat mirror, for the realistic render (see renderFilter): what's seen in it is drawn as if through it.
      m.userData.mirror = true
      if (highlight) {
        m.emissive = new THREE.Color('#2563eb')
        m.emissiveIntensity = 0.45
      }
      mirrorMats.add(m)
      this.cache.set(key, m)
    }
    return m
  }

  /** Tinted (bronze) glass, for wardrobe doors. */
  tinted(): THREE.Material {
    let m = this.cache.get('tinted')
    if (!m) {
      m = new THREE.MeshStandardMaterial({ color: '#6b5a48', transparent: true, opacity: 0.5, roughness: 0.08, metalness: 0.2, depthWrite: false })
      this.cache.set('tinted', m)
    }
    return m
  }

  emissive(color: string): THREE.Material {
    const key = `emissive|${color}`
    let m = this.cache.get(key)
    if (!m) {
      m = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.8 })
      this.cache.set(key, m)
    }
    return m
  }
}

// ---------------------------------------------------------------------------
// Primitives. Each returns a mesh whose bottom sits at `y`, centered on (x, z).

type Mat = THREE.Material

function mesh(geo: THREE.BufferGeometry, mat: Mat) {
  const m = new THREE.Mesh(geo, mat)
  m.castShadow = true
  m.receiveShadow = true
  return m
}

export function box(w: number, h: number, d: number, x: number, y: number, z: number, mat: Mat) {
  const m = mesh(new THREE.BoxGeometry(w, h, d), mat)
  m.position.set(x, y + h / 2, z)
  return m
}

/** Box with softened edges (cushions, cabinets, ceramics). */
function rbox(w: number, h: number, d: number, r: number, x: number, y: number, z: number, mat: Mat) {
  const radius = Math.max(0.05, Math.min(r, w / 2 - 0.05, h / 2 - 0.05, d / 2 - 0.05))
  const m = mesh(new RoundedBoxGeometry(w, h, d, 2, radius), mat)
  m.position.set(x, y + h / 2, z)
  return m
}

export function cylinder(r: number, h: number, x: number, y: number, z: number, mat: Mat, scaleZ = 1, rBottom = r, segments = 28) {
  const m = mesh(new THREE.CylinderGeometry(r, rBottom, h, segments), mat)
  m.position.set(x, y + h / 2, z)
  m.scale.z = scaleZ
  return m
}

/** Tapered round leg. */
function leg(x: number, z: number, h: number, mat: Mat, rTop = 2, rBottom = 1.4) {
  return cylinder(rTop, h, x, 0, z, mat, 1, rBottom, 12)
}

/** Solid of revolution from a (radius, height) profile. */
function lathe(profile: [number, number][], x: number, y: number, z: number, mat: Mat, segments = 36) {
  const m = mesh(new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), segments), mat)
  m.position.set(x, y, z)
  return m
}

function blob(r: number, x: number, y: number, z: number, mat: Mat, sy = 1) {
  const m = mesh(new THREE.IcosahedronGeometry(r, 1), mat)
  m.position.set(x, y, z)
  m.scale.y = sy
  return m
}

/** Deterministic pseudo-random numbers, so a model looks the same every time it's built. */
function random(seed: string) {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619)
  return () => {
    h ^= h << 13
    h ^= h >>> 17
    h ^= h << 5
    return (h >>> 0) / 4294967296
  }
}

const CORNERS: [number, number][] = [
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
]

/**
 * Merge a model's meshes per material: the detail stays, the draw calls don't. Parts to be finished like the wall later
 * (a door's leaf faces and hidden frame, see buildScene) stay meshes of their own, marked as they were.
 */
export function compact(g: THREE.Group): THREE.Group {
  g.updateMatrixWorld(true)
  const byMat = new Map<Mat, THREE.BufferGeometry[]>()
  const kept: THREE.Mesh[] = []
  g.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || Array.isArray(o.material)) return
    const geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()
    o.geometry.dispose()
    geo.applyMatrix4(o.matrixWorld)
    if (o.userData.wallFace || o.userData.wallLining) {
      const m = new THREE.Mesh(geo, o.material)
      m.userData = { ...o.userData }
      m.castShadow = m.receiveShadow = true
      kept.push(m)
      return
    }
    for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') geo.deleteAttribute(k)
    geo.clearGroups()
    const list = byMat.get(o.material) ?? []
    list.push(geo)
    byMat.set(o.material, list)
  })
  const out = new THREE.Group()
  if (kept.length) out.add(...kept)
  for (const [mat, geos] of byMat) {
    const merged = mergeGeometries(geos)
    geos.forEach((x) => x.dispose())
    if (!merged) continue
    const m = new THREE.Mesh(merged, mat)
    m.castShadow = !mat.transparent
    m.receiveShadow = true
    out.add(m)
  }
  return out
}

/** Like `compact`, but moving door parts (see `DoorPart`) stay separate pieces, so they can still open and close. */
function compactModel(g: THREE.Group): THREE.Group {
  const parts = g.children.filter((c) => c.userData.door)
  if (!parts.length) return compact(g)
  parts.forEach((p) => g.remove(p))
  const out = compact(g)
  for (const p of parts) {
    const wrap = new THREE.Group()
    wrap.add(...p.children)
    const piece = new THREE.Group()
    piece.position.copy(p.position)
    piece.rotation.copy(p.rotation)
    piece.userData.door = p.userData.door
    const merged = compact(wrap).children
    if (merged.length) piece.add(...merged)
    out.add(piece)
  }
  return out
}

/**
 * A moving part of a door, curtain or blind: a leaf turning about its hinge (`angle` to close it), a panel sliding
 * (`slide` along x to open it), a curtain panel gathering toward its end of the track (`gather`), or a blind's fabric
 * rolling up (`roll`; its bottom bar rising with it).
 */
export interface DoorPart {
  angle?: number
  slide?: number
  /** Which way a panel slides (x unless said). */
  slideAxis?: 'x' | 'z'
  gather?: { span: number; fabric: number; openTo: number }
  roll?: { full: number; openTo: number; bar?: boolean; y0?: number }
  /** Starts shut (curtains and blinds drawn so as designed); doors start open. */
  startOpen?: boolean
}

/** How deep a panel of curtain folds: the same fabric over less width folds deeper. */
function drapeAmp(fabric: number, width: number) {
  const n = Math.max(2, Math.round(fabric / 14))
  return Math.min(8, Math.max(1.2, Math.sqrt(Math.max(0, (fabric / n / 2) ** 2 - (width / n / 2) ** 2)) / 2))
}

/** Put a door, curtain or blind part in place, from shut (0) to open (1: a curtain or blind as far as it opens). */
export function poseDoor(o: THREE.Object3D, open: number) {
  const d = o.userData.door as DoorPart
  if (d.angle !== undefined) o.rotation.y = (1 - open) * d.angle
  if (d.slide !== undefined) o.position[d.slideAxis ?? 'x'] = open * d.slide
  if (d.gather) {
    const { span, fabric, openTo } = d.gather
    const wp = panelWidth(span, open * openTo)
    o.scale.x = wp / span
    o.scale.z = drapeAmp(fabric, wp) / drapeAmp(fabric, span)
  }
  if (d.roll) {
    const { full, openTo, bar, y0 = 0 } = d.roll
    const len = Math.max(1, full * (1 - open * openTo))
    if (bar) o.position.y = y0 + (full - len)
    else o.scale.y = len / full
  }
  o.userData.open = open
}

/** A leaf built in its open position that turns about a hinge at (hx, z0) to close. */
function hinged(hx: number, z0: number, closeAngle: number, build: (g: THREE.Group) => void) {
  const pivot = new THREE.Group()
  pivot.position.set(hx, 0, z0)
  const inner = new THREE.Group()
  inner.position.set(-hx, 0, -z0)
  build(inner)
  pivot.add(inner)
  pivot.userData.door = { angle: closeAngle } satisfies DoorPart
  return pivot
}

/**
 * A part built shut (a shower door, in the shower's frame) that turns `angle` about an upright axis through `at` to
 * open, starting shut. Built open, as doors are (see DoorPart).
 */
function turning(part: THREE.Object3D, at: { x: number; z: number }, angle: number) {
  const pivot = new THREE.Group()
  pivot.position.set(at.x, 0, at.z)
  const turn = new THREE.Group()
  turn.rotation.y = angle
  part.position.set(-at.x, 0, -at.z)
  turn.add(part)
  pivot.add(turn)
  pivot.userData.door = { angle: -angle, startOpen: false } satisfies DoorPart
  return pivot
}

/**
 * Which way to turn a door hinged at a point to swing it out (`out`: away from inside, at the hinge; `leaf`: from the
 * hinge along the door), by `deg` degrees.
 */
function swingOut(leaf: { x: number; z: number }, out: { x: number; z: number }, deg: number) {
  return (Math.sign(leaf.z * out.x - leaf.x * out.z) * deg * Math.PI) / 180
}

/** A panel built in its closed position that slides `slide` along x to open. */
function sliding(slide: number, build: (g: THREE.Group) => void) {
  const g = new THREE.Group()
  build(g)
  g.userData.door = { slide } satisfies DoorPart
  return g
}

// ---------------------------------------------------------------------------
// People

/** A rounded limb from a to b. */
function limb(a: THREE.Vector3, b: THREE.Vector3, r: number, mat: Mat, rEnd = r) {
  const dir = b.clone().sub(a)
  const len = dir.length()
  const m =
    rEnd === r
      ? mesh(new THREE.CapsuleGeometry(r, Math.max(0.1, len), 4, 12), mat)
      : mesh(new THREE.CylinderGeometry(rEnd, r, Math.max(0.1, len), 14), mat)
  m.position.copy(a).addScaledVector(dir, 0.5)
  if (len > 0) m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize())
  return m
}

/** An ellipsoid (radii x, y, z) centered at the point. */
function ellipsoid(rx: number, ry: number, rz: number, at: THREE.Vector3, mat: Mat, cap = 1) {
  const m = mesh(new THREE.SphereGeometry(1, 24, 16, 0, Math.PI * 2, 0, Math.PI * cap), mat)
  m.scale.set(rx, ry, rz)
  m.position.copy(at)
  return m
}

/**
 * A person: H tall and W across the shoulders, skin, hair, top, trousers and shoes, in their plan footprint (front
 * toward +z). Standing on the floor; sitting on what they're on (`on.height` up, the floor without it), leaning back
 * into a sofa; or lying on it (head at the back of the footprint, on a pillow in bed).
 */
export function personModel(sym: PlanSymbol, mats: Materials, hl: boolean, on?: { height: number; type: string }): THREE.Group {
  const H = sym.height
  const W = sym.width
  const D = sym.depth
  const pose = sym.pose ?? 'stand'
  const look = personLook(sym)
  const m = {
    skin: mats.get(look.skin, hl, 'satin'),
    hair: mats.get(look.hair, hl, 'fabric'),
    top: mats.get(look.top, hl, 'fabric'),
    trousers: mats.get(look.trousers, hl, 'fabric'),
    shoes: mats.get(look.shoes, hl, 'satin'),
    eyes: mats.get('#2b2522', hl, 'gloss'),
  }
  const { lean, raise } = restOn(on?.type)
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
  // Children have bigger heads for their size.
  const headK = H < 150 ? 1 + (150 - H) / 220 : 1
  const r = { thigh: W * 0.135, shin: W * 0.1, ankle: W * 0.07, arm: W * 0.085, fore: W * 0.07, hand: W * 0.075, neck: W * 0.085 }
  const hipY = H * 0.52

  /**
   * Hips up, its pivot at the hips (so it can lean): waist, chest, shoulders, neck and head with hair. `tilt` leans it
   * (negative: back). Arms are added separately, so hands can stay on the lap.
   */
  const upperBody = (tilt: number) => {
    const u = new THREE.Group()
    // Hips and torso as smooth bodies of revolution, flattened front to back.
    const body = (profile: [number, number][], mat: Mat) => {
      const b = mesh(new THREE.LatheGeometry(profile.map(([rx, y]) => new THREE.Vector2(rx * W, y * H)), 32), mat)
      b.scale.z = 0.56
      return b
    }
    u.add(body([[0.01, -0.075], [0.33, -0.07], [0.41, -0.035], [0.41, 0.02], [0.385, 0.06]], m.trousers))
    u.add(body([[0.39, 0.035], [0.37, 0.09], [0.42, 0.16], [0.465, 0.23], [0.47, 0.265], [0.36, 0.295], [0.13, 0.31], [0.001, 0.312]], m.top))
    for (const s of [-1, 1]) u.add(ellipsoid(W * 0.12, W * 0.12, W * 0.13, v(s * (W / 2 - W * 0.12), H * 0.27, 0), m.top))
    u.add(cylinder(r.neck, H * 0.05, 0, H * 0.3, W * 0.02, m.skin))
    const head = v(0, H * 0.37 + H * 0.06 * (headK - 1), W * 0.03)
    const hx = H * 0.043 * headK
    const hy = H * 0.062 * headK
    const hz = H * 0.053 * headK
    u.add(ellipsoid(hx, hy, hz, head, m.skin))
    for (const s of [-1, 1]) u.add(ellipsoid(hx * 0.18, hy * 0.24, hz * 0.14, v(s * hx * 0.98, head.y, head.z - hz * 0.05), m.skin)) // ears
    u.add(ellipsoid(hx * 0.16, hy * 0.17, hz * 0.2, v(0, head.y - hy * 0.12, head.z + hz * 0.95), m.skin)) // nose
    for (const s of [-1, 1]) {
      u.add(ellipsoid(hx * 0.11, hy * 0.08, hz * 0.06, v(s * hx * 0.36, head.y + hy * 0.06, head.z + hz * 0.9), m.eyes))
      u.add(ellipsoid(hx * 0.2, hy * 0.035, hz * 0.06, v(s * hx * 0.37, head.y + hy * 0.2, head.z + hz * 0.88), m.hair)) // brows
    }
    // Hair: a cap over the top and back of the head; long hair falls to the shoulders.
    const cap = ellipsoid(hx * 1.07, hy * 1.04, hz * 1.08, v(head.x, head.y + hy * 0.08, head.z - hz * 0.06), m.hair, 0.5)
    cap.rotation.x = -0.35
    u.add(cap)
    if (look.longHair) u.add(rbox(hx * 1.9, hy * 1.5, hz * 0.7, hz * 0.3, 0, head.y - hy * 1.25, head.z - hz * 0.65, m.hair))
    u.position.y = hipY
    u.rotation.x = tilt
    return u
  }
  /** A point on the upper body (hip-relative, before it leans), where it ends up once it leans. */
  const onUpper = (p: THREE.Vector3, tilt: number, at: THREE.Vector3) => p.clone().applyAxisAngle(v(1, 0, 0), tilt).add(at)

  const g = new THREE.Group()
  const standing = (raiseBy = 0) => {
    const s = new THREE.Group()
    for (const side of [-1, 1]) {
      const x = side * W * 0.19
      s.add(limb(v(x, hipY, 0), v(x, H * 0.28, 0.5), r.thigh, m.trousers, r.shin * 1.15))
      s.add(limb(v(x, H * 0.28, 0.5), v(x, H * 0.065, 0), r.shin * 1.15, m.trousers, r.ankle))
      s.add(rbox(W * 0.2, H * 0.05, H * 0.15, 2.5, x, 0, H * 0.04, m.shoes))
    }
    s.add(upperBody(raiseBy))
    // Arms hang at the sides.
    for (const side of [-1, 1]) {
      const at = v(0, hipY, 0)
      const shoulder = onUpper(v(side * (W / 2 - r.arm * 0.7), H * 0.285, 0), raiseBy, at)
      const elbow = onUpper(v(side * (W / 2 - r.arm * 0.4), H * 0.125, -1), raiseBy, at)
      const wrist = onUpper(v(side * (W / 2 - r.arm * 0.6), -H * 0.035, 2), raiseBy, at)
      s.add(limb(shoulder, elbow, r.arm, m.top))
      s.add(limb(elbow, wrist, r.fore, m.top, r.fore * 0.85))
      s.add(ellipsoid(r.hand * 0.8, r.hand * 1.4, r.hand, wrist.clone().add(v(0, -r.hand, 0)), m.skin))
    }
    return s
  }

  if (pose === 'lie') {
    // Standing, laid on its back: head toward -z, toes up, back on the surface; head and shoulders up on the pillow.
    const s = standing(raise)
    s.rotation.x = -Math.PI / 2
    s.position.set(0, (on?.height ?? 0) + W * 0.25 + 1, H / 2)
    g.add(s)
    return g
  }
  if (pose === 'sit') {
    const S = on?.height ?? 0
    const zb = -D / 2 + W * 0.25 // the middle of the torso, front to back
    const seatY = S + r.thigh
    const kneeZ = zb + H * 0.245
    const onFloor = S < 15
    const tilt = -lean
    for (const side of [-1, 1]) {
      const x = side * W * 0.19
      g.add(limb(v(x, seatY, zb + 3), v(x, seatY, kneeZ), r.thigh, m.trousers, r.shin * 1.15))
      if (onFloor) {
        // On the floor: legs out in front.
        g.add(limb(v(x, seatY, kneeZ), v(x, r.ankle, kneeZ + H * 0.22), r.shin * 1.15, m.trousers, r.ankle))
        g.add(rbox(W * 0.2, H * 0.12, H * 0.05, 2.5, x, 0, kneeZ + H * 0.25, m.shoes))
      } else {
        const ankleY = Math.max(H * 0.065, seatY - H * 0.215)
        g.add(limb(v(x, seatY, kneeZ), v(x, ankleY, kneeZ + 3), r.shin * 1.15, m.trousers, r.ankle))
        g.add(rbox(W * 0.2, H * 0.05, H * 0.15, 2.5, x, ankleY - H * 0.065, kneeZ + H * 0.06, m.shoes))
      }
    }
    const body = upperBody(tilt)
    body.position.set(0, seatY - H * 0.01, zb)
    g.add(body)
    // Arms from the shoulders, hands resting on the thighs.
    const at = body.position.clone()
    for (const side of [-1, 1]) {
      const shoulder = onUpper(v(side * (W / 2 - r.arm * 0.7), H * 0.285, 0), tilt, at)
      const hand = v(side * W * 0.23, seatY + r.thigh + 2, zb + H * 0.15)
      const elbow = v(side * (W / 2 - r.arm * 0.2), (shoulder.y + hand.y) / 2 - H * 0.03, (shoulder.z + hand.z) / 2 - H * 0.04)
      g.add(limb(shoulder, elbow, r.arm, m.top))
      g.add(limb(elbow, hand, r.fore, m.top, r.fore * 0.85))
      g.add(ellipsoid(r.hand * 0.8, r.hand * 0.6, r.hand * 1.4, hand.clone().add(v(0, 0, r.hand * 1.2)), m.skin))
    }
    return g
  }
  g.add(standing())
  g.position.z = -D / 2 + W * 0.25
  const out = new THREE.Group()
  out.add(g)
  return out
}

// ---------------------------------------------------------------------------
// Models

interface Kit {
  q: (color: string, finish?: Finish) => Mat
  glass: () => Mat
  /** A mirror's glass. */
  mirror: () => Mat
  tinted: () => Mat
  sheer: (color: string, opacity: number) => Mat
  /** The item's worktop (or `id`'s), laid by where it is in the room. */
  top: (id?: string) => Mat
}

function chair(k: Kit, x: number, z: number, rotDeg: number, w = 44, d = 46) {
  const g = new THREE.Group()
  const wood = k.q(COLORS.wood, 'wood')
  const seatY = 45
  for (const sx of [-1, 1]) {
    g.add(leg(sx * (w / 2 - 3), d / 2 - 3, seatY - 3, wood, 1.8, 1.3))
    // Back legs rise to form the back posts.
    g.add(box(3, 86, 3, sx * (w / 2 - 3), 0, -d / 2 + 2.5, wood))
  }
  g.add(box(w - 2, 5, d - 4, 0, seatY - 6, 0, wood)) // seat frame
  g.add(rbox(w - 3, 5, d - 5, 2, 0, seatY - 2, 0.5, k.q(COLORS.fabric2, 'fabric'))) // cushion
  g.add(rbox(w - 4, 13, 2.6, 1.2, 0, 70, -d / 2 + 2.5, wood)) // top rail
  g.add(box(w - 6, 3, 2, 0, 57, -d / 2 + 2.5, wood)) // lower rail
  g.position.set(x, 0, z)
  g.rotation.y = (-rotDeg * Math.PI) / 180
  return g
}

function table(k: Kit, w: number, d: number, h: number) {
  const g = new THREE.Group()
  const top = 3.5
  g.add(rbox(w, top, d, 1.2, 0, h - top, 0, k.q(COLORS.wood, 'wood')))
  g.add(box(w - 12, 8, d - 12, 0, h - top - 8, 0, k.q(COLORS.woodDark, 'wood'))) // apron
  for (const [sx, sz] of CORNERS) g.add(box(5, h - top, 5, sx * (w / 2 - 6), 0, sz * (d / 2 - 6), k.q(COLORS.woodDark, 'wood')))
  return g
}

function coffeeTable(k: Kit, w: number, d: number, h: number) {
  const g = new THREE.Group()
  g.add(rbox(w, 4, d, 1.5, 0, h - 4, 0, k.q(COLORS.wood, 'wood')))
  g.add(rbox(w - 10, 2, d - 10, 0.8, 0, 12, 0, k.q(COLORS.woodDark, 'wood'))) // lower shelf
  for (const [sx, sz] of CORNERS) g.add(leg(sx * (w / 2 - 5), sz * (d / 2 - 5), h - 4, k.q(COLORS.woodDark, 'wood'), 2.2, 1.6))
  // A couple of books and a bowl, so it looks lived in.
  g.add(rbox(24, 2.5, 17, 0.4, -w * 0.2, h, 0, k.q(COLORS.books[1], 'satin')))
  g.add(rbox(21, 2, 15, 0.4, -w * 0.2 + 1, h + 2.5, 0.5, k.q(COLORS.books[6], 'satin')))
  g.add(lathe([[0, 0], [5, 0], [9, 6], [9.5, 6.5], [0.1, 1.2]], w * 0.2, h, 0, k.q(COLORS.ceramic, 'ceramic')))
  return g
}

// ---------- Air conditioning ----------

const AC_WHITE = '#f3f3f1'
const AC_DARK = '#2b2d31'

/** A disc facing the front (+z), r across, at (x, y, z). */
function disc(r: number, depth: number, x: number, y: number, z: number, mat: Mat) {
  const m = mesh(new THREE.CylinderGeometry(r, r, depth, 36), mat)
  m.rotation.x = Math.PI / 2
  m.position.set(x, y, z)
  return m
}

/** A wall split unit: a rounded white casing, the outlet and its flap along the bottom front, a small display. */
function acSplit(k: Kit, w: number, d: number, h: number) {
  const g = new THREE.Group()
  const white = k.q(AC_WHITE, 'satin')
  const dark = k.q(AC_DARK, 'satin')
  g.add(rbox(w, h, d, Math.min(7, h * 0.28), 0, 0, 0, white))
  g.add(box(w - 12, h * 0.16, 1, 0, h * 0.06, d / 2 - 0.6, dark)) // outlet
  const flap = box(w - 14, 0.8, 7, 0, h * 0.04, d / 2 - 1, white)
  flap.rotation.x = 0.55
  g.add(flap)
  for (let i = 0; i < 6; i++) g.add(box(w - 16, 0.3, 0.7, 0, h - 0.2, -d / 2 + 4 + i * 2.2, dark)) // intake on top
  g.add(box(9, 2.2, 0.4, w / 2 - 15, h * 0.52, d / 2 + 0.05, dark)) // display
  g.add(box(0.9, 0.9, 0.3, w / 2 - 9, h * 0.52 + 0.65, d / 2 + 0.2, k.q('#38bdf8', 'gloss')))
  return g
}

/** A ceiling cassette: a flush panel with an intake grille in the middle and an outlet slot along each side. */
function acCassette(k: Kit, w: number, d: number, top: number) {
  const g = new THREE.Group()
  const white = k.q(AC_WHITE, 'satin')
  const dark = k.q(AC_DARK, 'satin')
  g.add(rbox(w, 3, d, 1, 0, top - 3, 0, white))
  const gw = w * 0.5
  const gd = d * 0.5
  g.add(box(gw, 0.4, gd, 0, top - 3.3, 0, k.q('#e2e2df', 'satin')))
  for (let i = 1; i < 8; i++) g.add(box(gw - 2, 0.2, 0.4, 0, top - 3.45, -gd / 2 + (gd * i) / 8, k.q('#c9c9c5', 'satin')))
  const s = Math.min(w, d) * 0.36
  for (const v of [-1, 1]) {
    g.add(box(s, 0.5, 4, 0, top - 3.4, v * (d / 2 - 7), dark))
    g.add(box(4, 0.5, s, v * (w / 2 - 7), top - 3.4, 0, dark))
  }
  return g
}

/** A linear slot diffuser of a ducted system: a white frame flush in the ceiling with two dark slots. */
function acSlot(k: Kit, w: number, d: number, top: number) {
  const g = new THREE.Group()
  g.add(box(w, 1, d, 0, top - 1, 0, k.q(AC_WHITE, 'satin')))
  for (const v of [-1, 1]) g.add(box(w - 4, 0.4, d * 0.22, 0, top - 1.2, (v * d) / 5, k.q(AC_DARK, 'satin')))
  return g
}

/**
 * A ceiling diffuser of a ducted system, flush in the ceiling: its cones stepping up into it, white rings with the
 * dark slots between them as seen from below; square (4-way) or round.
 */
function acDiffuser(k: Kit, w: number, d: number, top: number, round: boolean) {
  const g = new THREE.Group()
  const white = k.q(AC_WHITE, 'satin')
  const dark = k.q(AC_DARK, 'satin')
  const steps = [1, 0.9, 0.8, 0.68, 0.58, 0.46, 0.36]
  steps.forEach((f, i) => {
    const y = top - 1 - 0.3 * i
    const mat = i % 2 ? dark : white
    g.add(round ? cylinder((w / 2) * f, 0.3, 0, y, 0, mat, 1, (w / 2) * f, 40) : box(w * f, 0.3, d * f, 0, y, 0, mat))
  })
  return g
}

/** A return air grille: a white frame flush in the ceiling over a dark duct, with a grid of thin bars. */
function acReturn(k: Kit, w: number, d: number, top: number) {
  const g = new THREE.Group()
  const white = k.q(AC_WHITE, 'satin')
  g.add(box(w, 1, d, 0, top - 1, 0, white))
  g.add(box(w - 4, 0.3, d - 4, 0, top - 1.3, 0, k.q(AC_DARK, 'satin')))
  const nx = Math.max(2, Math.round((w - 4) / 3))
  const nz = Math.max(2, Math.round((d - 4) / 3))
  for (let i = 1; i < nx; i++) g.add(box(0.35, 1.2, d - 4, -w / 2 + 2 + ((w - 4) * i) / nx, top - 1.6, 0, white))
  for (let i = 1; i < nz; i++) g.add(box(w - 4, 1.2, 0.35, 0, top - 1.6, -d / 2 + 2 + ((d - 4) * i) / nz, white))
  return g
}

/** A floor-standing unit: a tall slim casing, its vertical outlet up the front, a display, and a dark base. */
function acFloor(k: Kit, w: number, d: number, h: number) {
  const g = new THREE.Group()
  const white = k.q(AC_WHITE, 'satin')
  const dark = k.q(AC_DARK, 'satin')
  g.add(box(w * 0.92, 5, d * 0.92, 0, 0, 0, dark))
  g.add(rbox(w, h - 5, d, 5, 0, 5, 0, white))
  g.add(rbox(w * 0.5, h * 0.36, 1.2, 0.5, 0, h * 0.56, d / 2 - 0.4, dark)) // outlet
  for (let i = 0; i < 9; i++) g.add(box(0.5, h * 0.34, 1, -w * 0.22 + (w * 0.44 * i) / 8, h * 0.57, d / 2 + 0.1, white)) // louvres
  g.add(box(w * 0.28, 4, 0.4, 0, h * 0.44, d / 2 + 0.05, dark)) // display
  for (let i = 0; i < 10; i++) g.add(box(w * 0.7, 0.4, 0.6, 0, 12 + i * 2.2, d / 2 - 0.1, dark)) // intake at the bottom
  return g
}

/** An outdoor unit: a grey casing with a fan behind a round grille, side vents and feet. */
function acOutdoor(k: Kit, w: number, d: number, h: number) {
  const g = new THREE.Group()
  const casing = k.q('#d9dad6', 'satin')
  const dark = k.q('#3a3c40', 'metal')
  for (const sx of [-1, 1]) g.add(box(6, 4, d - 4, sx * (w / 2 - 8), 0, 0, dark)) // feet
  g.add(rbox(w, h - 4, d, 1.5, 0, 4, 0, casing))
  const r = Math.min(w * 0.3, (h - 4) * 0.4)
  const cx = -w * 0.12
  const cy = 4 + (h - 4) / 2
  g.add(disc(r, 1, cx, cy, d / 2 - 0.3, dark))
  for (let i = 1; i <= 4; i++) {
    const ring = mesh(new THREE.TorusGeometry((r * i) / 4.4, 0.35, 6, 32), casing)
    ring.position.set(cx, cy, d / 2 + 0.3)
    g.add(ring)
  }
  g.add(box(r * 2, 0.6, 0.6, cx, cy - 0.3, d / 2 + 0.4, casing))
  g.add(box(0.6, r * 2, 0.6, cx, cy - r, d / 2 + 0.4, casing))
  for (let i = 0; i < 8; i++) g.add(box(w * 0.18, 0.5, 0.6, w / 2 - w * 0.14, 10 + i * ((h - 18) / 8), d / 2, dark)) // vents
  return g
}

// ---------- Dressing table ----------

/** A dressing table: drawers either side of a knee space, legs, its mirror (framed, round or ringed with bulbs) and stool. */
function dressingTable(k: Kit, sym: PlanSymbol, w: number, d: number, h: number) {
  const g = new THREE.Group()
  const style = styleOf(sym)
  const body = style === 'classic' ? k.q(COLORS.wood, 'wood') : k.q('#f2f0ea', 'satin')
  const trim = style === 'classic' ? k.q(COLORS.woodDark, 'wood') : k.q('#c9a86a', 'metal')
  const glass = k.mirror()
  g.add(rbox(w, 3, d, 1, 0, h - 3, 0, body))
  // Drawers either side, a shallow one over the knee space.
  const dw = w * 0.3
  for (const s of [-1, 1]) {
    const x = s * (w / 2 - dw / 2)
    g.add(rbox(dw, h * 0.45, d - 2, 1, x, h * 0.55 - 3, -1, body))
    for (const y of [h * 0.55 + 1, h * 0.55 + h * 0.22]) {
      g.add(box(dw - 4, h * 0.2, 0.8, x, y - 1, d / 2 - 1.5, body))
      g.add(cylinder(0.9, 1.6, x, y + h * 0.09, d / 2, trim))
    }
    for (const sz of [-1, 1]) g.add(leg(x + s * (dw / 2 - 3), sz * (d / 2 - 4), h * 0.55 - 3, trim, 1.8, 1.3))
  }
  g.add(box(w - dw * 2, 10, d - 2, 0, h - 13, -1, body))
  // The mirror on the back of the top.
  const m = vanityMirror(sym)
  const z = -d / 2 + 4
  if (m.round) {
    const r = m.w / 2
    const ring = mesh(new THREE.TorusGeometry(r, 1.6, 10, 48), trim)
    ring.position.set(0, h + m.bottom + r, z)
    g.add(ring)
    g.add(disc(r - 0.5, 0.6, 0, h + m.bottom + r, z, glass))
    g.add(box(4, m.bottom + 2, 4, 0, h, z, trim)) // stand
  } else {
    g.add(rbox(m.w, m.h, 3, 1, 0, h + m.bottom, z - 1, style === 'hollywood' ? body : trim))
    g.add(box(m.w - 6, m.h - 6, 0.5, 0, h + m.bottom + 3, z + 0.7, glass))
    if (style === 'hollywood') {
      // Bulbs up the sides and across the top.
      const bulb = k.q('#fff7e6', 'gloss')
      const n = 5
      for (let i = 0; i < n; i++) {
        const y = h + m.bottom + 8 + ((m.h - 16) * i) / (n - 1)
        for (const s of [-1, 1]) g.add(blob(2.4, s * (m.w / 2 - 3), y, z + 2, bulb))
      }
      for (let i = 1; i < 4; i++) g.add(blob(2.4, -m.w / 2 + 3 + ((m.w - 6) * i) / 4, h + m.bottom + m.h - 3, z + 2, bulb))
    }
  }
  // Its stool, tucked in.
  if (sym.stool !== false) {
    const sz = d / 2 + 6
    g.add(cylinder(17, 8, 0, 38, sz, k.q(COLORS.accent2, 'fabric')))
    for (const [sx, s2] of CORNERS) g.add(leg(sx * 11, sz + s2 * 11, 38, trim, 1.4, 1.1))
  }
  return g
}

/** A sofa table: a slim top on a light frame, a shelf below, and a lamp and a few things on it. */
function sofaTable(k: Kit, w: number, d: number, h: number) {
  const g = new THREE.Group()
  const wood = k.q(COLORS.wood, 'wood')
  const metal = k.q(COLORS.dark, 'metal')
  g.add(rbox(w, 3.5, d, 1, 0, h - 3.5, 0, wood))
  g.add(rbox(w - 8, 2, d - 6, 0.6, 0, 16, 0, wood)) // shelf
  for (const sx of [-1, 1]) {
    // A U-shaped steel end frame at each end.
    for (const sz of [-1, 1]) g.add(box(2.5, h - 3.5, 2.5, sx * (w / 2 - 4), 0, sz * (d / 2 - 3), metal))
    g.add(box(2.5, 2.5, d - 6, sx * (w / 2 - 4), 14, 0, metal))
  }
  // A lamp at one end, books and a vase at the other.
  const lx = w / 2 - Math.min(22, w * 0.18)
  g.add(cylinder(6, 2, lx, h, 0, metal))
  g.add(cylinder(1, 30, lx, h + 2, 0, metal))
  g.add(cylinder(9, 18, lx, h + 30, 0, k.q(COLORS.linen, 'fabric'), 1, 12))
  g.add(rbox(22, 3, 16, 0.4, -w / 2 + 20, h, 0, k.q(COLORS.books[2], 'satin')))
  g.add(rbox(20, 2.5, 15, 0.4, -w / 2 + 21, h + 3, 0, k.q(COLORS.books[5], 'satin')))
  g.add(lathe([[0, 0], [4, 0], [5, 6], [3, 14], [3.4, 18], [0.1, 18]], -w / 2 + 42, h, 0, k.q(COLORS.ceramic, 'ceramic')))
  return g
}

function sofa(k: Kit, w: number, d: number, h: number, seats: number) {
  const g = new THREE.Group()
  const frame = k.q(COLORS.fabric, 'fabric')
  const cushion = k.q(COLORS.fabricLight, 'fabric')
  const legH = 8
  const arm = seats === 1 ? Math.min(18, w * 0.17) : Math.min(20, w * 0.09)
  const backT = Math.min(20, d * 0.22)
  const seatTop = 44
  const inner = w - 2 * arm
  const cw = inner / seats

  g.add(rbox(inner + 2, seatTop - 12 - legH, d - backT, 2, 0, legH, backT / 2, frame)) // seat base
  g.add(rbox(w, h - legH, backT, 4, 0, legH, -d / 2 + backT / 2, frame)) // back
  for (const s of [-1, 1]) g.add(rbox(arm, h * 0.72 - legH, d, 5, s * (w / 2 - arm / 2), legH, 0, frame))
  for (let i = 0; i < seats; i++) {
    const x = -inner / 2 + cw * (i + 0.5)
    g.add(rbox(cw - 1, 13, d - backT - 1, 5, x, seatTop - 13, backT / 2, cushion))
    const back = rbox(cw - 2, (h - seatTop) * 0.95, 14, 6, x, seatTop - 1, -d / 2 + backT + 5, cushion)
    back.rotation.x = -0.12
    g.add(back)
  }
  if (seats > 1) {
    for (const s of [-1, 1]) {
      const p = rbox(36, 36, 11, 8, s * (inner / 2 - 22), seatTop - 3, -d / 2 + backT + 17, k.q(COLORS.accent, 'fabric'))
      p.rotation.set(-0.25, s * 0.25, s * 0.12)
      g.add(p)
    }
  }
  for (const [sx, sz] of CORNERS) g.add(leg(sx * (w / 2 - 6), sz * (d / 2 - 6), legH, k.q(COLORS.woodDark, 'wood'), 2, 1.5))
  return g
}

/** An L-shaped sofa: seats along the back and down the left side, arms at both open ends. */
function cornerSofa(k: Kit, w: number, d: number, h: number) {
  const g = new THREE.Group()
  const frame = k.q(COLORS.fabric, 'fabric')
  const cushion = k.q(COLORS.fabricLight, 'fabric')
  const legH = 8
  const arm = Math.min(SOFA.arm, w * 0.12, d * 0.12)
  const back = Math.min(SOFA.back, d * 0.2, w * 0.2)
  const seat = Math.min(SOFA.seat, d * 0.6, w * 0.6)
  const seatTop = 44
  const L = -w / 2
  const T = -d / 2
  // Backs along the top and down the left.
  g.add(rbox(w, h - legH, back, 4, 0, legH, T + back / 2, frame))
  g.add(rbox(back, h - legH, d - back, 4, L + back / 2, legH, T + back + (d - back) / 2, frame))
  // Seat bases.
  const runX = w - back - arm
  const runY = d - seat - arm
  g.add(rbox(runX + 2, seatTop - 12 - legH, seat - back, 2, L + back + runX / 2, legH, T + back + (seat - back) / 2, frame))
  g.add(rbox(seat - back, seatTop - 12 - legH, runY + 2, 2, L + back + (seat - back) / 2, legH, T + seat + runY / 2, frame))
  // Arms at the two open ends.
  g.add(rbox(arm, h * 0.72 - legH, seat, 5, w / 2 - arm / 2, legH, T + seat / 2, frame))
  g.add(rbox(seat, h * 0.72 - legH, arm, 5, L + seat / 2, legH, d / 2 - arm / 2, frame))
  // Seat and back cushions: along the top run (including the corner), then down the side.
  const nx = seatsAlong(runX)
  const cx = runX / nx
  for (let i = 0; i < nx; i++) {
    const x = L + back + cx * (i + 0.5)
    g.add(rbox(cx - 1, 13, seat - back - 1, 5, x, seatTop - 13, T + back + (seat - back) / 2, cushion))
    const b = rbox(cx - 2, (h - seatTop) * 0.95, 14, 6, x, seatTop - 1, T + back + 5, cushion)
    b.rotation.x = -0.12
    g.add(b)
  }
  const ny = seatsAlong(runY)
  const cy = runY / ny
  for (let i = 0; i < ny; i++) {
    const z = T + seat + cy * (i + 0.5)
    g.add(rbox(seat - back - 1, 13, cy - 1, 5, L + back + (seat - back) / 2, seatTop - 13, z, cushion))
    const b = rbox(14, (h - seatTop) * 0.95, cy - 2, 6, L + back + 5, seatTop - 1, z, cushion)
    b.rotation.z = 0.12
    g.add(b)
  }
  // Two cushions in the corner.
  for (const [x, z, ry] of [
    [L + back + 22, T + back + 16, 0.6],
    [w / 2 - arm - 22, T + back + 16, -0.25],
  ] as const) {
    const p = rbox(36, 36, 11, 8, x, seatTop - 3, z, k.q(COLORS.accent, 'fabric'))
    p.rotation.set(-0.25, ry, 0)
    g.add(p)
  }
  const legs: [number, number][] = [
    [L + 6, T + 6],
    [w / 2 - 6, T + 6],
    [w / 2 - 6, T + seat - 6],
    [L + seat - 6, T + seat - 6],
    [L + seat - 6, d / 2 - 6],
    [L + 6, d / 2 - 6],
  ]
  for (const [x, z] of legs) g.add(leg(x, z, legH, k.q(COLORS.woodDark, 'wood'), 2, 1.5))
  return g
}

function bed(k: Kit, w: number, d: number, h: number, pillows: number) {
  const g = new THREE.Group()
  const legH = 8
  const frameTop = Math.max(legH + 14, h - 20)
  g.add(rbox(w, frameTop - legH, d, 2, 0, legH, 0, k.q(COLORS.woodDark, 'wood'))) // frame
  for (const [sx, sz] of CORNERS) g.add(box(5, legH, 5, sx * (w / 2 - 5), 0, sz * (d / 2 - 5), k.q(COLORS.woodDark, 'wood')))
  g.add(rbox(w - 6, h - frameTop + 2, d - 8, 6, 0, frameTop - 2, 1, k.q(COLORS.white, 'fabric'))) // mattress
  const duvetD = Math.max(d * 0.5, d - 60)
  const duvetZ = d / 2 - duvetD / 2 + 1
  g.add(rbox(w - 2, 10, duvetD + 2, 4, 0, h - 6, duvetZ, k.q(COLORS.sheet, 'fabric'))) // duvet, draping over the sides
  g.add(rbox(w - 1.5, 10.5, 14, 4, 0, h - 6, duvetZ - duvetD / 2 + 6, k.q(COLORS.linen, 'fabric'))) // folded-back sheet
  g.add(rbox(w - 1, 11, 32, 4, 0, h - 6, d / 2 - 20, k.q(COLORS.accent2, 'fabric'))) // throw at the foot
  const pw = (w - 16) / pillows
  for (let i = 0; i < pillows; i++) {
    const p = rbox(pw - 6, 13, 40, 6.5, -w / 2 + 8 + pw * (i + 0.5), h - 1, -d / 2 + 30, k.q(COLORS.white, 'fabric'))
    p.rotation.x = 0.22
    g.add(p)
  }
  g.add(rbox(w + 6, 110, 9, 4, 0, 0, -d / 2 + 4.5, k.q(COLORS.headboard, 'fabric'))) // upholstered headboard
  return g
}

/** A cabinet front with a handle; `pull` is 'bar' (horizontal), 'post' (vertical) or 'knob'. */
function front(
  k: Kit,
  g: THREE.Group,
  w: number,
  h: number,
  x: number,
  y: number,
  z: number,
  color: string,
  pull: 'bar' | 'post' | 'knob' | 'none',
  pullAt: 'top' | 'middle' | 'side' | 'bottom' = 'top',
  side = 1,
) {
  g.add(rbox(w, h, 1.8, 0.5, x, y, z, k.q(color, 'satin')))
  if (pull === 'none') return
  const hz = z + 1.6
  const metal = k.q(COLORS.chrome, 'chrome')
  if (pull === 'knob') g.add(mesh(new THREE.SphereGeometry(1.4, 12, 8), metal).translateX(x).translateY(y + h / 2).translateZ(hz))
  else if (pull === 'bar') g.add(box(Math.min(w * 0.5, 30), 1.2, 1.4, x, pullAt === 'top' ? y + h - 7 : pullAt === 'bottom' ? y + 5 : y + h / 2, hz, metal))
  else g.add(box(1.2, Math.min(h * 0.4, 34), 1.4, pullAt === 'side' ? x + side * (w / 2 - 5) : x, y + h / 2 - Math.min(h * 0.2, 17), hz, metal))
}

function nightstand(k: Kit, w: number, d: number, h: number) {
  const g = new THREE.Group()
  const legH = 7
  g.add(rbox(w, h - legH - 2.5, d - 1, 1, 0, legH, -0.5, k.q(COLORS.wood, 'wood')))
  g.add(rbox(w + 1, 2.5, d + 0.5, 1, 0, h - 2.5, 0, k.q(COLORS.woodDark, 'wood')))
  for (const [sx, sz] of CORNERS) g.add(leg(sx * (w / 2 - 4), sz * (d / 2 - 4), legH, k.q(COLORS.woodDark, 'wood'), 1.5, 1))
  const dh = (h - legH - 2.5 - 3) / 2
  for (let i = 0; i < 2; i++) front(k, g, w - 3, dh - 1, 0, legH + 1 + i * dh, d / 2 - 0.4, COLORS.woodLight, 'knob')
  return g
}

interface WardrobeOpts {
  doors: 'hinged' | 'sliding'
  glass: boolean
  /** A plain panel instead of doors at the left end, this long (where a corner wardrobe's other run stands in front). */
  blind?: number
}

/** A glass door in a slim frame. */
function glassDoor(k: Kit, g: THREE.Group, w: number, h: number, x: number, y: number, z: number) {
  const frame = k.q(COLORS.dark, 'metal')
  const f = 3
  for (const s of [-1, 1]) g.add(box(f, h, 2, x + s * (w / 2 - f / 2), y, z, frame))
  for (const yy of [y, y + h - f]) g.add(box(w - 2 * f, f, 2, x, yy, z, frame))
  g.add(box(w - 2 * f, h - 2 * f, 0.6, x, y + f, z, k.tinted()))
}

/** What shows through glass doors: a rail of clothes and a shelf above. */
function wardrobeInside(k: Kit, g: THREE.Group, w: number, d: number, h: number, plinth: number) {
  const rand = random(`${w}x${d}x${h}`)
  g.add(box(w - 4, 1.8, d - 6, 0, h - 40, -1, k.q(COLORS.woodLight, 'wood')))
  const rail = cylinder(1, w - 6, 0, 0, 0, k.q(COLORS.chrome, 'chrome'), 1, 1, 10)
  rail.rotation.z = Math.PI / 2
  rail.position.set(0, h - 48, 0)
  g.add(rail)
  for (let x = -w / 2 + 8; x < w / 2 - 8; x += 7 + rand() * 6) {
    const len = 60 + rand() * 50
    g.add(box(3 + rand() * 2, len, d * 0.62, x, h - 50 - len, 0, k.q(COLORS.books[Math.floor(rand() * COLORS.books.length)], 'fabric')))
  }
  g.add(box(w - 4, 1.8, d - 6, 0, plinth + 1, -1, k.q(COLORS.woodLight, 'wood')))
}

/** A run of wardrobe, doors facing +z: hinged doors (handles meeting in pairs) or sliding ones on staggered tracks. */
function wardrobe(k: Kit, w: number, d: number, h: number, o: WardrobeOpts) {
  const g = new THREE.Group()
  const plinth = 8
  const wood = k.q(COLORS.wood, 'wood')
  g.add(box(w - 4, plinth, d - 6, 0, 0, -2, k.q(COLORS.dark, 'satin')))
  if (o.glass) {
    // Open inside: back, sides, top and bottom, with clothes behind the glass.
    g.add(box(w, h - plinth, 1.8, 0, plinth, -d / 2 + 0.9, wood))
    for (const s of [-1, 1]) g.add(box(1.8, h - plinth, d - 2, s * (w / 2 - 0.9), plinth, -1, wood))
    g.add(box(w, 1.8, d - 2, 0, h - 1.8, -1, wood))
    wardrobeInside(k, g, w, d, h, plinth)
  } else g.add(rbox(w, h - plinth, d - 2, 0.8, 0, plinth, -1, wood))
  const blind = o.blind ?? 0
  const x0 = -w / 2 + blind
  const span = w - blind
  const dh = h - plinth - 3
  const y = plinth + 1.5
  if (blind > 0) front(k, g, blind - 0.6, dh, -w / 2 + blind / 2, y, d / 2 - 1.2, COLORS.woodLight, 'none')
  const door = (dw: number, x: number, z: number, side: number) => {
    if (o.glass) {
      glassDoor(k, g, dw, dh, x, y, z)
      g.add(box(1.2, 34, 1.4, x + side * (dw / 2 - 6), y + dh / 2 - 17, z + 1.6, k.q(COLORS.chrome, 'chrome')))
    } else front(k, g, dw, dh, x, y, z, COLORS.woodLight, 'post', 'side', side)
  }
  if (o.doors === 'sliding') {
    // Two or three panels on two tracks, overlapping a little, under a top track.
    const n = span > 220 ? 3 : 2
    const pw = span / n + 2
    for (let i = 0; i < n; i++) door(pw, x0 + ((span - pw) * i) / (n - 1) + pw / 2, d / 2 - 1.2 + (i % 2 ? 2.4 : 0), i === 0 ? 1 : -1)
    g.add(box(span, 3, 5.5, x0 + span / 2, h - 3, d / 2 + 0.6, k.q(COLORS.metal, 'metal')))
  } else {
    const n = Math.max(1, Math.round(span / 55))
    const dw = span / n
    // Handles meet at the middle of each pair of doors.
    for (let i = 0; i < n; i++) door(dw - 0.6, x0 + dw * (i + 0.5), d / 2 - 1.2, i % 2 === 0 ? 1 : -1)
  }
  return g
}

const ORNAMENT_COLORS = ['#f5f1ea', '#1e3a8a', '#c9a45c', '#9cbfa7', '#b4664a', '#e7e1d6', '#3f4b5b', '#7c2d12']

/** Ornaments along a shelf from x0 to x1 at height y (up to maxH tall), in a cabinet `d` deep: vases, bowls, plates, figures. */
function ornaments(k: Kit, g: THREE.Group, rand: () => number, x0: number, x1: number, y: number, d: number, maxH: number) {
  let x = x0 + 3
  while (x < x1 - 8) {
    const kind = Math.floor(rand() * 4)
    const mat = k.q(ORNAMENT_COLORS[Math.floor(rand() * ORNAMENT_COLORS.length)], 'ceramic')
    const z = -d * 0.12 + (rand() - 0.5) * d * 0.15
    if (kind === 0) {
      // A vase.
      const vh = Math.min(maxH - 2, 12 + rand() * 18)
      const r = 2.5 + rand() * 3
      g.add(lathe([[0.1, 0], [r * 0.7, 0], [r, vh * 0.35], [r * 0.5, vh * 0.8], [r * 0.6, vh], [0.1, vh]], x + r, y, z, mat, 20))
      x += 2 * r + 4 + rand() * 4
    } else if (kind === 1) {
      // A bowl.
      const r = 5 + rand() * 4
      g.add(lathe([[0.1, 0], [r * 0.5, 0], [r, r * 0.5], [r * 0.95, r * 0.55], [0.1, 0.6]], x + r, y, z, mat, 24))
      x += 2 * r + 4
    } else if (kind === 2) {
      // A plate on its edge, leaning on the back.
      const r = Math.min(maxH / 2 - 1, 7 + rand() * 4)
      const plate = cylinder(r, 0.8, 0, 0, 0, mat, 1, r, 28)
      plate.rotation.x = Math.PI / 2 - 0.15
      plate.position.set(x + r, y + r, -d / 2 + 5)
      g.add(plate)
      x += 2 * r + 3
    } else {
      // A small figure: a body and a head.
      const r = 2 + rand() * 1.5
      const fh = Math.min(maxH - 5, 8 + rand() * 8)
      g.add(cylinder(r, fh, x + r, y, z, mat, 1, r * 1.2, 16))
      g.add(mesh(new THREE.SphereGeometry(r * 0.9, 14, 10), mat).translateX(x + r).translateY(y + fh + r * 0.7).translateZ(z))
      x += 2 * r + 5
    }
  }
}

/** Shelves of a cabinet with glass doors (or open), from y0 to y1: glass shelves with ornaments on each. */
function showcase(k: Kit, g: THREE.Group, seed: string, w: number, d: number, y0: number, y1: number) {
  const rand = random(seed)
  const levels = Math.max(1, Math.round((y1 - y0) / 34))
  const gap = (y1 - y0) / levels
  for (let i = 0; i < levels; i++) {
    const y = y0 + i * gap
    if (i > 0) g.add(box(w - 4, 0.8, d - 5, 0, y - 0.8, -0.5, k.glass()))
    ornaments(k, g, rand, -w / 2 + 2, w / 2 - 2, y, d - 4, gap - 3)
  }
}

/** A display (China) cabinet: a cupboard below and a vitrine above, glass doors and shelves of ornaments unless solid. */
function displayCabinet(k: Kit, sym: PlanSymbol, w: number, d: number, h: number) {
  const g = new THREE.Group()
  const wood = k.q(COLORS.woodDark, 'wood')
  const plinth = 8
  const lower = Math.min(85, h * 0.42)
  g.add(box(w - 2, plinth, d - 4, 0, 0, -1, k.q(COLORS.dark, 'satin')))
  g.add(box(w, h - plinth, 1.8, 0, plinth, -d / 2 + 0.9, wood))
  for (const s of [-1, 1]) g.add(box(1.8, h - plinth, d, s * (w / 2 - 0.9), plinth, 0, wood))
  g.add(box(w, 1.8, d, 0, plinth, 0, wood))
  g.add(rbox(w + 3, 3.5, d + 2, 0.6, 0, h - 3.5, 0.5, wood)) // cornice
  g.add(rbox(w + 1.5, 2.5, d + 1.5, 0.5, 0, lower, 0.6, wood)) // ledge between cupboard and vitrine
  const n = Math.max(2, Math.round(w / 55))
  const dw = w / n
  for (let i = 0; i < n; i++) front(k, g, dw - 0.8, lower - plinth - 2.5, -w / 2 + dw * (i + 0.5), plinth + 1.5, d / 2 - 1, COLORS.woodLight, 'knob')
  const y0 = lower + 2.5
  const y1 = h - 3.5
  const glass = hasGlass(sym)
  if (glass) showcase(k, g, sym.id, w, d, y0, y1)
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + dw * (i + 0.5)
    if (glass) {
      glassDoor(k, g, dw - 0.8, y1 - y0 - 1, x, y0 + 0.5, d / 2 - 1)
      g.add(mesh(new THREE.SphereGeometry(1.2, 12, 8), k.q(COLORS.chrome, 'chrome')).translateX(x + (i % 2 ? -1 : 1) * (dw / 2 - 5)).translateY(y0 + 40).translateZ(d / 2 + 0.6))
    } else front(k, g, dw - 0.8, y1 - y0 - 1, x, y0 + 0.5, d / 2 - 1, COLORS.woodLight, 'post', 'side', i % 2 ? -1 : 1)
  }
  return g
}

/** A sideboard (buffet) on legs: doors, wood or glass with ornaments behind. */
function sideboard(k: Kit, sym: PlanSymbol, w: number, d: number, h: number) {
  const g = new THREE.Group()
  const wood = k.q(COLORS.wood, 'wood')
  const legH = 14
  for (const [sx, sz] of CORNERS) g.add(leg(sx * (w / 2 - 6), sz * (d / 2 - 5), legH, k.q(COLORS.dark, 'metal'), 1.4, 1))
  const glass = hasGlass(sym)
  const body = h - legH - 3
  if (glass) {
    g.add(box(w, body, 1.8, 0, legH, -d / 2 + 0.9, wood))
    for (const s of [-1, 1]) g.add(box(1.8, body, d, s * (w / 2 - 0.9), legH, 0, wood))
    g.add(box(w, 1.8, d, 0, legH, 0, wood))
    showcase(k, g, sym.id, w, d, legH + 1.8, h - 3)
  } else g.add(rbox(w, body, d - 2, 0.6, 0, legH, -1, wood))
  g.add(rbox(w + 2, 3, d + 1.5, 0.8, 0, h - 3, 0, k.q(COLORS.woodDark, 'wood')))
  const n = Math.max(2, Math.round(w / 50))
  const dw = w / n
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + dw * (i + 0.5)
    if (glass) glassDoor(k, g, dw - 0.8, body - 1, x, legH + 0.5, d / 2 - 1)
    else front(k, g, dw - 0.8, body - 1, x, legH + 0.5, d / 2 - 1, COLORS.woodLight, 'bar', 'top')
  }
  return g
}

/** An espresso machine with its portafilter and a cup, and a grinder beside it, on a counter at height y. */
function espresso(k: Kit, g: THREE.Group, x: number, y: number, z: number, body = '#d4d4d8') {
  const chrome = k.q(COLORS.chrome, 'chrome')
  const black = k.q('#27272a', 'satin')
  g.add(rbox(32, 34, 30, 2, x, y, z, k.q(body, 'metal')))
  g.add(box(30, 2, 12, x, y, z + 19, chrome))
  g.add(cylinder(4, 6, x, y + 18, z + 18, chrome, 1, 3, 16))
  const handle = box(1.6, 1.6, 14, x + 6, y + 19, z + 24, black)
  handle.rotation.y = 0.5
  g.add(handle)
  g.add(cylinder(3, 6, x, y + 2, z + 18, k.q('#f5f5f4', 'ceramic'), 1, 2.6, 16))
  g.add(rbox(13, 22, 18, 2, x + 26, y, z, black))
  g.add(cylinder(6, 14, x + 26, y + 22, z, k.tinted(), 1, 3, 18))
}

/** Cups with saucers, and jars of coffee, along a shelf from x0 to x1 at height y, centered at depth z. */
function cupsAndJars(k: Kit, g: THREE.Group, rand: () => number, x0: number, x1: number, y: number, z: number) {
  for (let x = x0; x < x1; x += 9 + rand() * 4) {
    if (rand() < 0.35) {
      g.add(cylinder(3.6, 12, x + 3.6, y, z, k.glass(), 1, 3.6, 18))
      g.add(cylinder(3.2, 7, x + 3.6, y + 0.2, z, k.q('#3b2416', 'matte'), 1, 3.2, 14))
      g.add(cylinder(3.8, 1.2, x + 3.6, y + 12, z, k.q('#27272a', 'satin'), 1, 3.8, 18))
      x += 3
    } else {
      g.add(cylinder(5, 0.6, x + 4, y, z, k.q('#f5f5f4', 'ceramic'), 1, 5, 20))
      g.add(cylinder(3.4, 6.5, x + 4, y + 0.6, z, k.q(rand() < 0.5 ? '#f5f5f4' : '#1f2937', 'ceramic'), 1, 2.8, 18))
    }
  }
}

/** A modern coffee niche: handleless cabinets below and above, a black counter, a stone back with a floating shelf. */
function coffeeModern(k: Kit, sym: PlanSymbol, w: number, d: number, h: number) {
  const g = new THREE.Group()
  const rand = random(sym.id)
  const counter = 90
  const lacquer = k.q('#d6d3d1', 'satin')
  const side = 2.5
  g.add(box(w - 4, 10, d - 6, 0, 0, -2, k.q(COLORS.dark, 'satin')))
  g.add(box(w, counter - 14, d - 2, 0, 10, -1, lacquer))
  const n = Math.max(2, Math.round(w / 50))
  const dw = w / n
  for (let i = 0; i < n; i++) {
    front(k, g, dw - 0.6, counter - 16, -w / 2 + dw * (i + 0.5), 11, d / 2 - 1, '#e7e5e4', 'none')
    g.add(box(dw - 6, 1.2, 1, -w / 2 + dw * (i + 0.5), counter - 10, d / 2 + 0.4, k.q('#a8a29e', 'satin'))) // finger groove
  }
  g.add(box(w + 1, 3, d + 1, 0, counter - 4, 0, k.q('#1c1917', 'gloss')))
  // Tall sides framing the niche, the upper cabinet, and the stone back.
  const upper = Math.max(counter + 70, h - 55)
  for (const s of [-1, 1]) g.add(box(side, h - counter + 1, d, s * (w / 2 - side / 2), counter - 1, 0, lacquer))
  g.add(box(w, h - upper, d - 8, 0, upper, -4, lacquer))
  for (let i = 0; i < n; i++) front(k, g, dw - 0.6, h - upper - 1, -w / 2 + dw * (i + 0.5), upper + 0.5, d / 2 - 4 + 0.9, '#e7e5e4', 'none')
  g.add(box(w - 2 * side, upper - counter, 1.5, 0, counter, -d / 2 + 0.75, k.q('#efece6', 'gloss')))
  const shelfY = counter + (upper - counter) * 0.58
  g.add(box(w - 2 * side, 2.5, 22, 0, shelfY, -d / 2 + 12.5, k.q(COLORS.woodDark, 'wood')))
  cupsAndJars(k, g, rand, -w / 2 + 10, w / 2 - 12, shelfY + 2.5, -d / 2 + 12)
  espresso(k, g, -w / 2 + 24, counter, -d / 2 + 18, '#3f3f46')
  return g
}

/** Industrial coffee shelves: a black steel frame, wood shelves, mugs hanging from a rail. */
function coffeeIndustrial(k: Kit, sym: PlanSymbol, w: number, d: number, h: number) {
  const g = new THREE.Group()
  const rand = random(sym.id)
  const steel = k.q('#1f1f22', 'metal')
  const wood = k.q('#8a5a3b', 'wood')
  for (const [sx, sz] of CORNERS) g.add(box(2.5, h, 2.5, sx * (w / 2 - 1.25), 0, sz * (d / 2 - 1.25), steel))
  const levels = [12, 90, 135, 175].filter((y) => y < h - 4)
  for (const y of levels) {
    g.add(box(w, 3.5, d, 0, y, 0, wood))
    for (const sz of [-1, 1]) g.add(box(w, 2, 2, 0, y - 2, sz * (d / 2 - 1), steel))
  }
  espresso(k, g, -w / 2 + 22, 93.5, -d / 2 + 18)
  // Baskets underneath, cups and jars up top, mugs on hooks under the top shelf.
  for (let x = -w / 2 + 6; x < w / 2 - 30; x += 32) g.add(rbox(28, 22, d - 10, 2, x + 14, 15.5, 0, k.q('#c8b28e', 'fabric')))
  if (levels[2]) cupsAndJars(k, g, rand, -w / 2 + 6, w / 2 - 10, levels[2] + 3.5, 0)
  const top = levels[levels.length - 1]
  const railY = top - 6
  const rail = cylinder(0.7, w - 8, 0, 0, 0, steel, 1, 0.7, 8)
  rail.rotation.z = Math.PI / 2
  rail.position.set(0, railY, d / 2 - 8)
  g.add(rail)
  for (let x = -w / 2 + 10; x < w / 2 - 8; x += 12) g.add(cylinder(3.5, 8, x, railY - 11, d / 2 - 8, k.q(rand() < 0.5 ? '#f5f5f4' : '#7c2d12', 'ceramic'), 1, 3, 16))
  return g
}

/** A two-tier bar cart on wheels, the machine and cups on top. */
function coffeeCart(k: Kit, sym: PlanSymbol, w: number, d: number, h: number) {
  const g = new THREE.Group()
  const rand = random(sym.id)
  const gold = k.q('#b08d57', 'metal')
  const ch = Math.min(h, 88)
  for (const [sx, sz] of CORNERS) {
    g.add(box(1.8, ch - 6, 1.8, sx * (w / 2 - 1), 6, sz * (d / 2 - 1), gold))
    g.add(cylinder(3, 2.5, sx * (w / 2 - 1), 0.5, sz * (d / 2 - 1), k.q('#27272a', 'satin'), 1, 3, 14).rotateX(Math.PI / 2))
  }
  for (const y of [22, ch - 3]) {
    g.add(box(w - 2, 1.2, d - 2, 0, y, 0, k.glass()))
    g.add(box(w, 2.5, 1.2, 0, y, d / 2 - 0.6, gold))
    g.add(box(w, 2.5, 1.2, 0, y, -d / 2 + 0.6, gold))
  }
  const bar = cylinder(1, d - 4, 0, 0, 0, gold, 1, 1, 10)
  bar.rotation.x = Math.PI / 2
  bar.position.set(w / 2 + 4, ch + 4, 0)
  g.add(bar)
  espresso(k, g, -w / 2 + 20, ch - 1.8, -d / 2 + 16)
  cupsAndJars(k, g, rand, -w / 2 + 4, w / 2 - 6, 23.2, 0)
  return g
}

/** A coffee corner: a base cabinet with a stone counter, an espresso machine and grinder, shelves of cups and jars. */
function coffeeCorner(k: Kit, sym: PlanSymbol, w: number, d: number, h: number) {
  const style = styleOf(sym)
  if (style === 'modern') return coffeeModern(k, sym, w, d, h)
  if (style === 'industrial') return coffeeIndustrial(k, sym, w, d, h)
  if (style === 'cart') return coffeeCart(k, sym, w, d, h)
  const g = new THREE.Group()
  const rand = random(sym.id)
  const counter = 90
  const wood = k.q(COLORS.wood, 'wood')
  const stone = k.q('#ece8e1', 'gloss')
  const chrome = k.q(COLORS.chrome, 'chrome')
  const black = k.q('#27272a', 'satin')
  // Base cabinet and counter.
  g.add(box(w - 4, 10, d - 6, 0, 0, -2, k.q(COLORS.dark, 'satin')))
  g.add(rbox(w, counter - 14, d - 2, 0.6, 0, 10, -1, wood))
  const n = Math.max(2, Math.round(w / 50))
  const dw = w / n
  for (let i = 0; i < n; i++) front(k, g, dw - 0.8, counter - 16, -w / 2 + dw * (i + 0.5), 11, d / 2 - 1, COLORS.woodLight, 'bar', 'top')
  g.add(rbox(w + 2, 4, d + 2, 0.5, 0, counter - 4, 0, stone))
  // Backsplash up to the shelves, and the shelves.
  g.add(box(w, Math.min(h, 185) - counter, 1.5, 0, counter, -d / 2 + 0.75, stone))
  const shelfD = Math.min(26, d - 10)
  const shelves = [counter + 42, counter + 76].filter((y) => y < h - 8)
  for (const y of shelves) {
    g.add(rbox(w - 6, 3, shelfD, 0.5, 0, y, -d / 2 + 1.5 + shelfD / 2, wood))
    // Cups with saucers, and jars of coffee.
    for (let x = -w / 2 + 8; x < w / 2 - 10; x += 9 + rand() * 4) {
      const z = -d / 2 + 4 + shelfD / 2
      if (rand() < 0.35) {
        g.add(cylinder(3.6, 12, x + 3.6, y + 3, z, k.glass(), 1, 3.6, 18))
        g.add(cylinder(3.2, 7, x + 3.6, y + 3.2, z, k.q('#3b2416', 'matte'), 1, 3.2, 14))
        g.add(cylinder(3.8, 1.2, x + 3.6, y + 15, z, black, 1, 3.8, 18))
        x += 3
      } else {
        g.add(cylinder(5, 0.6, x + 4, y + 3, z, k.q('#f5f5f4', 'ceramic'), 1, 5, 20))
        g.add(cylinder(3.4, 6.5, x + 4, y + 3.6, z, k.q(rand() < 0.5 ? '#f5f5f4' : '#1f2937', 'ceramic'), 1, 2.8, 18))
      }
    }
  }
  // A wall cabinet above, if it's tall enough.
  if (h > 200) {
    const y = Math.max(counter + 100, h - 50)
    g.add(rbox(w, h - y, 35, 0.6, 0, y, -d / 2 + 17.5, wood))
    for (let i = 0; i < n; i++) front(k, g, dw - 0.8, h - y - 2, -w / 2 + dw * (i + 0.5), y + 1, -d / 2 + 35 + 0.9, COLORS.woodLight, 'bar', 'middle')
  }
  // The espresso machine: body, group head and portafilter, drip tray, and a grinder beside it.
  const mx = -w / 2 + 22
  const mz = -d / 2 + 18
  g.add(rbox(32, 34, 30, 2, mx, counter, mz, k.q('#d4d4d8', 'metal')))
  g.add(box(30, 2, 12, mx, counter, mz + 19, chrome))
  g.add(cylinder(4, 6, mx, counter + 18, mz + 18, chrome, 1, 3, 16))
  const handle = box(1.6, 1.6, 14, mx + 6, counter + 19, mz + 24, black)
  handle.rotation.y = 0.5
  g.add(handle)
  g.add(cylinder(3, 6, mx, counter + 2, mz + 18, k.q('#f5f5f4', 'ceramic'), 1, 2.6, 16))
  const gx = mx + 26
  g.add(rbox(13, 22, 18, 2, gx, counter, mz, black))
  g.add(cylinder(6, 14, gx, counter + 22, mz, k.tinted(), 1, 3, 18))
  return g
}

/** Where a cabinet's LEDs go, in its own frame: strips (lit lenses) and the spot lights they make. */
export interface CabinetLeds {
  strips: { x: number; y: number; z: number; len: number; axis: 'x' | 'y' | 'z' }[]
  spots: { x: number; y: number; z: number; angle: number; intensity: number }[]
  /** Glowing parts of other shapes (a band in a mirror's glass). */
  lenses?: THREE.BufferGeometry[]
  /** Soft glows on what's behind them (a backlit mirror's halo on the wall): where, and how they fade. */
  halos?: { geo: THREE.BufferGeometry; map: THREE.Texture }[]
}

/** Halos' fades, by the mirror's shape and size. */
const haloMaps = new Map<string, THREE.Texture>()

/**
 * The halo of light round a backlit mirror on the wall: w × h grown by `spread` all round, white where it's brightest
 * (just round the mirror), fading out from it.
 */
function haloMap(shape: MirrorShape, w: number, h: number, spread: number) {
  const key = `${shape}:${Math.round(w)}:${Math.round(h)}:${spread}`
  const known = haloMaps.get(key)
  if (known) return known
  const W = w + 2 * spread
  const H = h + 2 * spread
  const px = 256 / Math.max(W, H)
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(W * px)
  canvas.height = Math.round(H * px)
  const c = canvas.getContext('2d')!
  // On black (it's the light added, by its color), faded out well before the edges (a shadow's blur reaches about
  // twice its size).
  c.fillStyle = '#000'
  c.fillRect(0, 0, canvas.width, canvas.height)
  const outline = () => {
    c.beginPath()
    mirrorOutline(shape, w, h, 0.5)
      .getPoints(64)
      .forEach((p, i) => {
        const x = (p.x + W / 2) * px
        const y = (H / 2 - p.y) * px
        if (i) c.lineTo(x, y)
        else c.moveTo(x, y)
      })
    c.closePath()
  }
  // A wide soft glow, and a brighter, tighter one over it right round the mirror's edge.
  c.fillStyle = c.shadowColor = 'rgb(200,200,200)'
  for (const [blur, n] of [
    [0.55, 2],
    [0.22, 2],
  ] as const) {
    c.shadowBlur = spread * px * blur
    for (let i = 0; i < n; i++) {
      outline()
      c.fill()
    }
  }
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  haloMaps.set(key, map)
  return map
}

export function cabinetLeds(sym: PlanSymbol, wallGap = 0, ceilingH = Infinity): CabinetLeds | null {
  const { width: w, depth: d, height: h } = sym
  if (sym.type === 'wall-cabinet' && sym.corner) {
    // Under each side, along its front, lighting the counter in the corner.
    const a = upperArm(w, d)
    return {
      strips: [
        { x: (a - 2) / 2, y: -0.4, z: -d / 2 + a - 5, len: w - a - 4, axis: 'x' },
        { x: -w / 2 + a - 5, y: -0.4, z: (a - 2) / 2, len: d - a - 4, axis: 'z' },
      ],
      spots: [
        { x: (a - 2) / 2, y: -1, z: -d / 2 + a - 8, angle: 1.3, intensity: 2.5 },
        { x: -w / 2 + a - 8, y: -1, z: (a - 2) / 2, angle: 1.3, intensity: 2.5 },
      ],
    }
  }
  if (sym.type === 'wall-cabinet') {
    // Under it, along the front, lighting the counter.
    return { strips: [{ x: 0, y: -0.4, z: d / 2 - 5, len: w - 6, axis: 'x' }], spots: [{ x: 0, y: -1, z: d / 2 - 8, angle: 1.3, intensity: 4 }] }
  }
  if (sym.type === 'toilet') {
    // Under the cabinet over a wall-hung toilet, along its front: in its open shelf, lighting that, or under it.
    const c = toiletCabinet(sym, ceilingH)
    if (!c) return null
    const y = c.y0 + c.open
    return {
      strips: [{ x: 0, y: y - 0.4, z: -d / 2 + c.d - 4, len: c.w - 6, axis: 'x' }],
      spots: [{ x: 0, y: y - 1, z: -d / 2 + c.d / 2, angle: 1.3, intensity: 2 }],
    }
  }
  if (sym.type === 'range-hood') {
    // Lamps under the canopy, lighting the hob.
    const xs = w >= 80 ? [-w / 4, w / 4] : [0]
    const z = styleOf(sym) === 'built-in' ? d / 2 - 8 : d / 6
    return { strips: xs.map((x) => ({ x, y: -0.5, z, len: 5, axis: 'x' as const })), spots: xs.map((x) => ({ x, y: -1, z, angle: 0.9, intensity: 3 })) }
  }
  if (sym.type === 'alcove-niche') {
    // Along the top of each niche (under the ceiling), at the front, lighting what stands in it.
    const open = alcoveOpenings(sym, ceilingH)
    return {
      strips: open.map(([, b]) => ({ x: 0, y: b - 1.2, z: d / 2 - 1.5, len: w - 2, axis: 'x' as const })),
      spots: open.map(([, b]) => ({ x: 0, y: b - 2, z: 0, angle: 1.2, intensity: 2 / open.length })),
    }
  }
  if (NICHES.has(sym.type)) {
    // Along the top of the recess, lighting what stands in it.
    const r = nicheDepth(d)
    return { strips: [{ x: 0, y: h - 1.2, z: d / 2 - 1.5, len: w - 2, axis: 'x' }], spots: [{ x: 0, y: h - 2, z: d / 2 - r / 2, angle: 1.2, intensity: 2 }] }
  }
  if (sym.type === 'bath-vanity') {
    // On the wall over it (where it's really hung: see bathVanity): a halo round the mirror or cabinet, a band in the
    // mirror's glass, a bar over it, or a strip under the cabinet; with nothing there, under a wall-hung vanity.
    const wallZ = -d / 2 - wallGap
    const mirrors = vanityMirrors(sym, ceilingH)
    const light = vanityLight(sym)
    // The light it gives the top, from just under each mirror (or its bar), down: none of it in front of the glass,
    // where it would show in it as a bright patch.
    const under = (z: number) => mirrors.map((m) => ({ x: m.x, y: m.y - 1, z, angle: 1.2, intensity: 3 / mirrors.length + 1 }))
    if (light === 'back') {
      const spread = 34
      return {
        strips: [],
        spots: under(wallZ + 2),
        halos: mirrors.map((m) => ({
          geo: new THREE.PlaneGeometry(m.w + 2 * spread, m.h + 2 * spread).translate(m.x, m.y + m.h / 2, wallZ + 1.2),
          map: haloMap(m.shape, m.w, m.h, spread),
        })),
      }
    }
    if (light === 'front') {
      const z = wallZ + mirrorOff(sym) + 0.7
      return { strips: [], spots: under(z + 1.5), lenses: mirrors.map((m) => new THREE.ShapeGeometry(mirrorRing(m.shape, m.w, m.h, -3, -4.6), 48).translate(m.x, m.y + m.h / 2, z)) }
    }
    if (light === 'bar') {
      return {
        strips: mirrors.map((m) => ({ x: m.x, y: m.y + m.h + 3.8, z: wallZ + 5, len: Math.min(m.w * 0.75, 70) - 4, axis: 'x' as const })),
        spots: mirrors.map((m) => ({ x: m.x, y: m.y + m.h + 3, z: wallZ + 6, angle: 1.2, intensity: 3 / mirrors.length + 1 })),
      }
    }
    if (mirrors.length) {
      const [m] = mirrors
      return { strips: [{ x: m.x, y: m.y - 0.5, z: wallZ + 11, len: m.w - 8, axis: 'x' }], spots: [{ x: m.x, y: m.y - 1, z: wallZ + 10, angle: 1.2, intensity: 5 }] }
    }
    const bottom = styleOf(sym) === 'open' ? 18 : sym.onFloor ? 10 : 30
    return { strips: [{ x: 0, y: bottom - 0.5, z: d / 2 - 6, len: w - 8, axis: 'x' }], spots: [{ x: 0, y: bottom - 1, z: 0, angle: 1.3, intensity: 2 }] }
  }
  if (sym.type === 'dressing-table') {
    // Around the mirror (its bulbs, for Hollywood style), lighting the face in front of it.
    const m = vanityMirror(sym)
    const z = -d / 2 + 6
    const y0 = h + m.bottom
    const spots = [{ x: 0, y: y0 + m.h * 0.6, z: z + 4, angle: 1.3, intensity: 3 }]
    if (styleOf(sym) === 'hollywood') {
      const strips: CabinetLeds['strips'] = []
      for (let i = 0; i < 5; i++) for (const s of [-1, 1]) strips.push({ x: s * (m.w / 2 - 3), y: y0 + 8 + ((m.h - 16) * i) / 4, z: z + 1, len: 3, axis: 'x' })
      return { strips, spots }
    }
    return {
      strips: [
        { x: 0, y: y0 + m.h + 0.5, z, len: m.w * (m.round ? 0.6 : 1), axis: 'x' },
        { x: -m.w / 2 - 0.5, y: y0 + m.h / 2, z, len: m.h * (m.round ? 0.6 : 1), axis: 'y' },
        { x: m.w / 2 + 0.5, y: y0 + m.h / 2, z, len: m.h * (m.round ? 0.6 : 1), axis: 'y' },
      ],
      spots,
    }
  }
  if (sym.type === 'display-cabinet') {
    // Profiles up the front corners of the vitrine and along under its top.
    const y0 = Math.min(85, h * 0.42) + 2.5
    const y1 = h - 3.5
    return {
      strips: [
        { x: -w / 2 + 3, y: (y0 + y1) / 2, z: d / 2 - 4, len: y1 - y0 - 2, axis: 'y' },
        { x: w / 2 - 3, y: (y0 + y1) / 2, z: d / 2 - 4, len: y1 - y0 - 2, axis: 'y' },
        { x: 0, y: y1 - 1, z: d / 2 - 6, len: w - 8, axis: 'x' },
      ],
      spots: [{ x: 0, y: y1 - 2, z: 0, angle: 1.2, intensity: 6 }],
    }
  }
  if (sym.type === 'sideboard') {
    // Inside under the top behind glass; under the cabinet (onto the floor) when the doors are solid.
    if (hasGlass(sym)) return { strips: [{ x: 0, y: h - 5, z: d / 2 - 5, len: w - 6, axis: 'x' }], spots: [{ x: 0, y: h - 6, z: 0, angle: 1.2, intensity: 5 }] }
    return { strips: [{ x: 0, y: 13.5, z: d / 2 - 6, len: w - 10, axis: 'x' }], spots: [{ x: 0, y: 13, z: 0, angle: 1.3, intensity: 3 }] }
  }
  if (sym.type === 'coffee-corner' && styleOf(sym) === 'modern') {
    // Along the top of the niche, under the upper cabinet.
    const upper = Math.max(90 + 70, h - 55)
    return { strips: [{ x: 0, y: upper - 1, z: d / 2 - 8, len: w - 10, axis: 'x' }], spots: [{ x: 0, y: upper - 2, z: 0, angle: 1.1, intensity: 7 }] }
  }
  if (sym.type === 'coffee-corner' && styleOf(sym) === 'industrial') {
    const ys = [135, 175].filter((y) => y < h - 4)
    return { strips: ys.map((y) => ({ x: 0, y: y - 0.4, z: d / 2 - 4, len: w - 8, axis: 'x' as const })), spots: [{ x: 0, y: (ys[0] ?? 135) - 1, z: 0, angle: 1.1, intensity: 6 }] }
  }
  if (sym.type === 'coffee-corner' && styleOf(sym) === 'cart') {
    const ch = Math.min(h, 88)
    return { strips: [{ x: 0, y: ch - 4, z: d / 2 - 3, len: w - 6, axis: 'x' }], spots: [{ x: 0, y: ch - 5, z: 0, angle: 1.2, intensity: 3 }] }
  }
  if (sym.type === 'coffee-corner') {
    // Under each shelf, lighting the counter and the cups below.
    const z = -d / 2 + 1.5 + Math.min(26, d - 10) - 3
    const ys = [90 + 42, 90 + 76].filter((y) => y < h - 8)
    return {
      strips: ys.map((y) => ({ x: 0, y: y - 0.4, z, len: w - 12, axis: 'x' as const })),
      spots: [{ x: 0, y: (ys[0] ?? 130) - 1, z: z - 4, angle: 1.1, intensity: 6 }],
    }
  }
  return null
}

/** An L-shaped wardrobe: along the back (its corner end blind) and down the left side, facing into the room. */
function cornerWardrobe(k: Kit, w: number, d: number, h: number, o: WardrobeOpts) {
  const g = new THREE.Group()
  const a = cornerArm(w, d)
  const back = wardrobe(k, w, a, h, { ...o, blind: a })
  back.position.set(0, 0, -d / 2 + a / 2)
  g.add(back)
  const run = d - a
  const side = wardrobe(k, run, a, h, o)
  side.rotation.y = Math.PI / 2
  side.position.set(-w / 2 + a / 2, 0, -d / 2 + a + run / 2)
  g.add(side)
  return g
}

function bookshelf(k: Kit, sym: PlanSymbol, w: number, d: number, h: number) {
  const g = new THREE.Group()
  const wood = k.q(COLORS.wood, 'wood')
  const t = 2
  for (const s of [-1, 1]) g.add(box(t, h, d, s * (w / 2 - t / 2), 0, 0, wood))
  g.add(box(w - 2 * t, 6, d - 2, 0, 0, 1, k.q(COLORS.woodDark, 'wood'))) // plinth
  g.add(box(w, t, d, 0, h - t, 0, wood))
  g.add(box(w - 2 * t, h - t, 1, 0, 0, -d / 2 + 0.5, k.q(COLORS.woodDark, 'wood'))) // back
  const shelves = Math.max(2, Math.round((h - 8) / 36))
  const gap = (h - 6 - t) / shelves
  const rand = random(sym.id)
  for (let s = 0; s < shelves; s++) {
    const y = 6 + s * gap
    if (s > 0) g.add(box(w - 2 * t, t, d - 1.5, 0, y - t, 0.75, wood))
    // Books, with the odd gap and a leaning one now and then.
    let x = -w / 2 + t + 1
    const end = w / 2 - t - 1 - rand() * w * 0.25
    while (x < end - 3) {
      const bw = 2.2 + rand() * 3.5
      const bh = Math.min(gap - 4, gap * (0.55 + rand() * 0.33))
      const bd = d * (0.62 + rand() * 0.2)
      const b = box(bw, bh, bd, x + bw / 2, y, -d / 2 + 1 + bd / 2, k.q(COLORS.books[Math.floor(rand() * COLORS.books.length)], 'satin'))
      if (rand() < 0.06 && x + bw + 6 < end) {
        b.rotation.z = -0.28
        b.position.x += 2
        x += 4
      }
      g.add(b)
      x += bw + (rand() < 0.08 ? 6 + rand() * 10 : 0.2)
    }
  }
  return g
}

/** A flat TV, on the wall (with a bracket behind it) or, when it sits low, on its own feet. */
function tv(k: Kit, w: number, d: number, h: number, elevation: number) {
  const g = new THREE.Group()
  const z = d / 2 - 2
  g.add(rbox(w, h, 3, 0.6, 0, 0, z, k.q(COLORS.black, 'satin')))
  g.add(box(w - 2, h - 2, 0.3, 0, 1, z + 1.5, k.q(COLORS.screen, 'gloss')))
  if (elevation > 20) {
    g.add(box(Math.min(40, w * 0.4), Math.min(30, h * 0.5), d - 4, 0, h * 0.3, -1, k.q(COLORS.dark, 'metal'))) // wall bracket
  } else {
    for (const s of [-1, 1]) g.add(box(3, 1.5, 18, s * w * 0.36, -1.5, z, k.q(COLORS.dark, 'metal')))
  }
  return g
}

function tvUnit(k: Kit, w: number, d: number, h: number, withTv = true) {
  const g = new THREE.Group()
  const legH = 10
  for (const [sx, sz] of CORNERS) g.add(leg(sx * (w / 2 - 6), sz * (d / 2 - 5), legH, k.q(COLORS.dark, 'metal'), 1.4, 1.1))
  g.add(rbox(w, h - legH, d - 1, 1, 0, legH, -0.5, k.q(COLORS.woodDark, 'wood')))
  const n = Math.max(2, Math.round(w / 60))
  const fw = w / n
  for (let i = 0; i < n; i++) front(k, g, fw - 0.8, h - legH - 3, -w / 2 + fw * (i + 0.5), legH + 1.5, d / 2 - 0.6, COLORS.woodLight, 'bar')
  if (!withTv) return g
  // Television on its feet.
  const tw = Math.min(w * 0.72, 165)
  const th = tw * 0.5625
  const z = -d / 2 + 10
  for (const s of [-1, 1]) g.add(box(3, 5, 16, s * tw * 0.36, h, z, k.q(COLORS.dark, 'metal')))
  g.add(rbox(tw, th, 3, 0.6, 0, h + 5, z, k.q(COLORS.black, 'satin')))
  g.add(box(tw - 2, th - 2, 0.3, 0, h + 6, z + 1.5, k.q(COLORS.screen, 'gloss')))
  // A soundbar under it.
  g.add(rbox(Math.min(tw * 0.6, 90), 6, 8, 2.5, 0, h, z + 12, k.q(COLORS.dark, 'fabric')))
  return g
}

function desk(k: Kit, w: number, d: number, h: number) {
  const g = new THREE.Group()
  const top = 3
  g.add(rbox(w, top, d, 1, 0, h - top, 0, k.q(COLORS.wood, 'wood')))
  // Drawers on the right, metal legs on the left.
  const pw = Math.min(42, w * 0.32)
  const px = w / 2 - pw / 2 - 1
  g.add(rbox(pw, h - top, d - 4, 0.8, px, 0, -2, k.q(COLORS.white, 'satin')))
  const dh = (h - top - 4) / 3
  for (let i = 0; i < 3; i++) front(k, g, pw - 2, dh - 1, px, 2 + i * dh, d / 2 - 3.1, COLORS.white, 'bar', 'middle')
  for (const sz of [-1, 1]) g.add(box(4, h - top, 4, -w / 2 + 4, 0, sz * (d / 2 - 4), k.q(COLORS.dark, 'metal')))
  g.add(box(3, 3, d - 10, -w / 2 + 4, 8, 0, k.q(COLORS.dark, 'metal')))
  // Monitor, keyboard and mouse.
  const z = -d / 2 + 14
  g.add(rbox(20, 1.5, 14, 0.7, 0, h, z, k.q(COLORS.dark, 'metal')))
  g.add(box(3, 16, 2, 0, h + 1.5, z - 2, k.q(COLORS.dark, 'metal')))
  g.add(rbox(56, 33, 2.5, 0.6, 0, h + 12, z, k.q(COLORS.black, 'satin')))
  g.add(box(54, 31, 0.3, 0, h + 13, z + 1.3, k.q(COLORS.screen, 'gloss')))
  g.add(rbox(42, 1.6, 13, 0.6, -4, h, z + 26, k.q(COLORS.fabric2, 'satin')))
  g.add(rbox(6, 2.4, 10, 1.2, 24, h, z + 27, k.q(COLORS.fabric2, 'satin')))
  g.add(chair(k, -6, d / 2 + 8, 180))
  return g
}

/**
 * An L-shaped desk into a corner (see deskArm): its wooden top along the wall behind it and down the one at its left,
 * each side `a` deep; drawers under the far end of the main run, metal legs under the end of the return and in the back
 * corner; a monitor, keyboard and mouse at the main run, its chair in the corner of the L.
 */
function deskCorner(k: Kit, w: number, d: number, h: number) {
  const g = new THREE.Group()
  const top = 3
  const a = deskArm(w, d)
  const [L, B] = [-w / 2, -d / 2]
  const wood = k.q(COLORS.wood, 'wood')
  const metal = k.q(COLORS.dark, 'metal')
  g.add(rbox(w, top, a, 1, 0, h - top, B + a / 2, wood))
  g.add(rbox(a, top, d - a, 1, L + a / 2, h - top, B + a + (d - a) / 2, wood))
  const pw = Math.min(42, (w - a) * 0.4)
  const px = w / 2 - pw / 2 - 1
  g.add(rbox(pw, h - top, a - 4, 0.8, px, 0, B + (a - 4) / 2, k.q(COLORS.white, 'satin')))
  const dh = (h - top - 4) / 3
  for (let i = 0; i < 3; i++) front(k, g, pw - 2, dh - 1, px, 2 + i * dh, B + a - 3.1, COLORS.white, 'bar', 'middle')
  for (const [x, z] of [
    [L + 4, d / 2 - 4],
    [L + a - 4, d / 2 - 4],
    [L + 4, B + 4],
  ]) g.add(box(4, h - top, 4, x, 0, z, metal))
  g.add(box(a - 8, 3, 3, L + a / 2, 8, d / 2 - 4, metal))
  g.add(box(3, 3, d - 12, L + 4, 8, 0, metal))
  const x = deskSeat(w, d, pw)
  const z = B + 14
  g.add(rbox(20, 1.5, 14, 0.7, x, h, z, metal))
  g.add(box(3, 16, 2, x, h + 1.5, z - 2, metal))
  g.add(rbox(56, 33, 2.5, 0.6, x, h + 12, z, k.q(COLORS.black, 'satin')))
  g.add(box(54, 31, 0.3, x, h + 13, z + 1.3, k.q(COLORS.screen, 'gloss')))
  g.add(rbox(42, 1.6, 13, 0.6, x - 4, h, z + 26, k.q(COLORS.fabric2, 'satin')))
  g.add(rbox(6, 2.4, 10, 1.2, x + 24, h, z + 27, k.q(COLORS.fabric2, 'satin')))
  g.add(chair(k, x - 2, B + a + 8, 180))
  return g
}

interface KitchenOpts {
  sink?: boolean
  stove?: boolean
  /** The worktop (one of WORKTOPS). */
  top?: string
  /** The cabinets' color (white if left out). */
  color?: string
}

function kitchen(k: Kit, w: number, d: number, h: number, opts: KitchenOpts) {
  const g = new THREE.Group()
  const toe = 10
  const top = 4
  const white = opts.color ?? COLORS.white
  g.add(box(w - 2, toe, d - 10, 0, 0, -5, k.q(COLORS.dark, 'satin'))) // recessed plinth
  g.add(box(w, h - top - toe, d - 4, 0, toe, -2, k.q(white, 'satin'))) // carcass
  const fz = d / 2 - 3.1
  const fh = h - top - toe - 1
  if (opts.stove) {
    // Oven with a window, knobs above it.
    front(k, g, w - 2, fh - 12, 0, toe + 0.5, fz, COLORS.black, 'bar')
    g.add(box((w - 2) * 0.72, fh * 0.34, 0.3, 0, toe + fh * 0.2, fz + 1.05, k.q(COLORS.screen, 'gloss')))
    g.add(box(w - 2, 10.5, 1.8, 0, h - top - 11, fz, k.q(COLORS.metal, 'metal')))
    for (let i = 0; i < 4; i++) {
      const knob = cylinder(1.8, 1.6, -w * 0.3 + i * w * 0.2, 0, 0, k.q(COLORS.dark, 'metal'))
      knob.rotation.x = Math.PI / 2
      knob.position.set(-w * 0.3 + i * w * 0.2, h - top - 5.5, fz + 1.6)
      g.add(knob)
    }
  } else {
    const n = Math.max(1, Math.round(w / 60))
    const fw = w / n
    for (let i = 0; i < n; i++) front(k, g, fw - 0.6, fh, -w / 2 + fw * (i + 0.5), toe + 0.5, fz, white, 'bar')
  }

  const slab = () => k.top(opts.top)
  if (opts.sink) {
    // Worktop around an undermounted steel sink.
    const bw = Math.min(w - 20, 72)
    const bd = Math.min(d - 20, 42)
    const bz = 2
    const side = (w - bw) / 2
    for (const s of [-1, 1]) g.add(box(side, top, d, s * (w / 2 - side / 2), h - top, 0, slab()))
    g.add(box(bw, top, d / 2 - bz - bd / 2, 0, h - top, bz + bd / 2 + (d / 2 - bz - bd / 2) / 2, slab()))
    g.add(box(bw, top, d / 2 + bz - bd / 2, 0, h - top, -d / 2 + (d / 2 + bz - bd / 2) / 2, slab()))
    const steel = k.q(COLORS.metal, 'metal')
    const depth = 20
    g.add(box(bw, 1, bd, 0, h - depth, bz, steel))
    for (const s of [-1, 1]) {
      g.add(box(bw, depth, 0.8, 0, h - depth, bz + s * (bd / 2 - 0.4), steel))
      g.add(box(0.8, depth, bd, s * (bw / 2 - 0.4), h - depth, bz, steel))
    }
    g.add(cylinder(3, 0.3, 0, h - depth + 1, bz, k.q(COLORS.dark, 'metal'))) // drain
    // Gooseneck tap.
    const chrome = k.q(COLORS.chrome, 'chrome')
    const tz = bz - bd / 2 - 5
    g.add(cylinder(2.4, 3, 0, h, tz, chrome))
    g.add(cylinder(1.3, 24, 0, h + 3, tz, chrome, 1, 1.3, 16))
    const arc = mesh(new THREE.TorusGeometry(9, 1.3, 10, 24, Math.PI), chrome)
    arc.rotation.y = Math.PI / 2
    arc.position.set(0, h + 27, tz + 9)
    g.add(arc)
    g.add(cylinder(1.5, 4, 0, h + 23, tz + 18, chrome, 1, 1.5, 16))
    g.add(box(1.2, 1.2, 8, 3.5, h + 10, tz + 2, chrome)) // lever
  } else {
    g.add(box(w, top, d, 0, h - top, 0, slab()))
  }
  if (opts.stove) {
    g.add(rbox(w - 6, 0.8, d - 10, 0.3, 0, h, 0, k.q(COLORS.black, 'gloss'))) // glass cooktop
    for (const [sx, sz, r] of [
      [-1, -1, 8],
      [1, -1, 6.5],
      [-1, 1, 6.5],
      [1, 1, 8],
    ]) {
      const ring = mesh(new THREE.TorusGeometry(r, 0.35, 6, 32), k.q(COLORS.dark, 'satin'))
      ring.rotation.x = Math.PI / 2
      ring.position.set(sx * w * 0.22, h + 0.85, sz * d * 0.2)
      g.add(ring)
    }
  }
  return g
}

/**
 * A corner unit: base cabinets in an L round an inside corner (the corner at the back left), two doors meeting at
 * its inside corner opening onto a carousel, an L of worktop over it.
 */
function kitchenCorner(k: Kit, w: number, d: number, h: number, opts: Pick<KitchenOpts, 'top' | 'color'>) {
  const g = new THREE.Group()
  const toe = 10
  const top = 4
  const a = Math.min(60, w - 10, d - 10)
  const L = -w / 2
  const B = -d / 2
  const color = opts.color ?? COLORS.white
  const white = k.q(color, 'satin')
  const plinth = k.q(COLORS.dark, 'satin')
  // Along the back, and down the left side.
  g.add(box(w - 2, toe, a - 10, 0, 0, B + (a - 10) / 2, plinth))
  g.add(box(a - 10, toe, d - a, L + (a - 10) / 2, 0, B + a + (d - a) / 2 - 1, plinth))
  g.add(box(w, h - top - toe, a - 4, 0, toe, B + (a - 4) / 2, white))
  g.add(box(a - 4, h - top - toe, d - a, L + (a - 4) / 2, toe, B + a + (d - a) / 2, white))
  const fh = h - top - toe - 1
  // A door on each face of the inside corner, hinged together (a bi-fold onto the carousel).
  front(k, g, w - a - 0.6, fh, (L + a + w / 2) / 2, toe + 0.5, B + a - 2.1, color, 'bar')
  const side = new THREE.Group()
  side.rotation.y = Math.PI / 2
  side.position.set(L + a - 2.1, 0, B + a + (d - a) / 2)
  front(k, side, d - a - 0.6, fh, 0, toe + 0.5, 0, color, 'none')
  g.add(side)
  // The worktop, in an L.
  g.add(box(w, top, a, 0, h - top, B + a / 2, k.top(opts.top)))
  g.add(box(a, top, d - a, L + a / 2, h - top, B + a + (d - a) / 2, k.top(opts.top)))
  return g
}

/** The finish of the base cabinet a built-in unit stands beside (in line with it, side by side), if any. */
function besideCabinets(sym: PlanSymbol, others: PlanSymbol[]): string | undefined {
  const turn = (a: number) => ((a % 360) + 360) % 360
  const near = others
    .filter((o) => ['counter', 'kitchen-sink', 'stove', 'kitchen-corner'].includes(o.type) && Math.abs(turn(o.rotation - sym.rotation)) < 1)
    .map((o) => ({ o, d: Math.hypot(o.x - sym.x, o.y - sym.y) - (o.width + sym.width) / 2 }))
    .filter((x) => x.d < 5)
    .sort((a, b) => a.d - b.d)[0]
  return near && frameOf(near.o)?.hex
}

/**
 * A dishwasher under the worktop: a panel like the doors around it (built in: in `panel`, the finish of the cabinets
 * beside it), or its own steel or black door.
 */
function dishwasher(k: Kit, sym: PlanSymbol, w: number, d: number, h: number, panel?: string) {
  const g = new THREE.Group()
  const toe = 10
  const top = 4
  const color = frameOf(sym)?.hex ?? '#f4f3ef'
  g.add(box(w - 2, toe, d - 10, 0, 0, -5, k.q(COLORS.dark, 'satin')))
  g.add(box(w, h - top - toe, d - 4, 0, toe, -2, k.q(COLORS.white, 'satin')))
  const fz = d / 2 - 3.1
  const fh = h - top - toe - 1
  if (color.toLowerCase() === '#f4f3ef') front(k, g, w - 2, fh, 0, toe + 0.5, fz, panel ?? color, 'bar')
  else {
    const steel = color.toLowerCase() === '#c9ccd0'
    g.add(rbox(w - 2, fh - 8, 1.8, 0.5, 0, toe + 0.5, fz, k.q(color, steel ? 'metal' : 'gloss')))
    g.add(rbox(w - 2, 7.5, 1.8, 0.5, 0, toe + fh - 7.5, fz, k.q('#27272a', 'gloss'))) // controls
    g.add(box(9, 2, 0.3, w / 2 - 12, toe + fh - 4.8, fz + 1.05, k.q('#38bdf8', 'gloss')))
    g.add(box(w * 0.6, 1.4, 2, 0, toe + fh - 13, fz + 2, k.q(COLORS.chrome, 'chrome')))
  }
  g.add(box(w, top, d, 0, h - top, 0, k.top()))
  return g
}

/**
 * A washing machine: a round door of smoked glass in a chrome ring, a control strip with the detergent drawer, a
 * display and a dial; under a worktop, under a dryer, or loaded from the top.
 */
function washingMachine(k: Kit, sym: PlanSymbol, w: number, d: number, h: number) {
  const g = new THREE.Group()
  const color = frameOf(sym)?.hex ?? '#f4f4f2'
  const body = k.q(color, color.toLowerCase() === '#c9ccd0' ? 'metal' : 'gloss')
  const panel = k.q(color.toLowerCase() === '#2c2c2e' ? '#3f3f46' : '#e4e4e1', 'satin')
  const chrome = k.q(COLORS.chrome, 'chrome')
  const fz = d / 2 - 2
  const dial = (x: number, y: number) => {
    const m = mesh(new THREE.CylinderGeometry(3, 3, 2, 24), chrome)
    m.rotation.x = Math.PI / 2
    m.position.set(x, y, fz + 1)
    g.add(m)
  }
  /** One machine from y0, uh tall (a dryer has no detergent drawer). */
  const unit = (y0: number, uh: number, dryer: boolean) => {
    g.add(rbox(w, uh - 0.4, d - 2, 1.5, 0, y0, -1, body))
    g.add(box(w - 3, 11, 0.6, 0, y0 + uh - 12.5, fz + 0.3, panel))
    if (!dryer) g.add(box(w * 0.3, 6, 0.8, -w * 0.29, y0 + uh - 10, fz + 0.7, k.q('#d4d4d8', 'satin')))
    g.add(box(10, 3.5, 0.3, w * 0.05, y0 + uh - 8.5, fz + 0.7, k.q(COLORS.screen, 'gloss')))
    dial(w * 0.3, y0 + uh - 7)
    const r = Math.min(w, uh - 14) * 0.33
    const cy = y0 + (uh - 14) / 2 + 1
    const ring = mesh(new THREE.TorusGeometry(r, 2, 12, 40), chrome)
    ring.position.set(0, cy, fz + 1.2)
    g.add(ring)
    const glass = mesh(new THREE.CircleGeometry(r - 0.5, 40), k.tinted())
    glass.position.set(0, cy, fz + 0.8)
    g.add(glass)
  }
  switch (styleOf(sym)) {
    case 'top':
      g.add(rbox(w, h - 10, d - 2, 1.5, 0, 0, -1, body))
      g.add(box(w - 6, 1.2, d - 22, 0, h - 10, 4, k.q('#e4e4e1', 'satin'))) // lid
      g.add(rbox(w, 10, 14, 1, 0, h - 10, -d / 2 + 7, panel)) // controls along the back
      dial(w * 0.25, h - 5)
      break
    case 'stacked':
      unit(0, Math.min(85, h / 2), false)
      unit(Math.min(85, h / 2), h - Math.min(85, h / 2), true)
      break
    case 'built-in':
      unit(0, h - 4, false)
      g.add(box(w, 4, d, 0, h - 4, 0, k.top()))
      break
    default:
      unit(0, h, false)
  }
  return g
}

/** Finishes that are wood, for cabinets that come in VANITY_FINISHES. */
const woodFinish = (hex: string) => ['#c19a6b', '#6e4b33'].includes(hex.toLowerCase())

/**
 * A cabinet door, louvred (frame, slanted slats letting the air through, a bar handle) or plain (see front), `w` × `h`
 * from y, its middle at x, its face at z.
 */
function cabinetFront(k: Kit, g: THREE.Group, w: number, h: number, x: number, y: number, z: number, color: string, louvred: boolean, pullAt: 'top' | 'bottom' | 'middle') {
  if (!louvred) return front(k, g, w, h, x, y, z, color, 'bar', pullAt)
  const mat = k.q(color, woodFinish(color) ? 'wood' : 'satin')
  const [stile, rail] = [Math.min(6, w * 0.12), 7]
  for (const s of [-1, 1]) g.add(box(stile, h, 1.8, x + s * (w / 2 - stile / 2), y, z, mat))
  for (const yy of [y, y + h - rail]) g.add(box(w - 2 * stile, rail, 1.8, x, yy, z, mat))
  g.add(box(w - 2 * stile, h - 2 * rail, 0.3, x, y + rail, z - 0.6, k.q(COLORS.dark, 'matte')))
  for (let yy = y + rail + 1.5; yy < y + h - rail - 1.5; yy += 4) {
    const slat = box(w - 2 * stile, 2.6, 0.6, x, yy, z, mat)
    slat.rotation.x = -0.6
    g.add(slat)
  }
  const bar = pullAt === 'top' ? y + h - rail - 6 : pullAt === 'bottom' ? y + rail + 4 : y + h / 2
  g.add(box(Math.min(w * 0.5, 30), 1.2, 1.4, x, bar, z + 1.6, k.q(COLORS.chrome, 'chrome')))
}

/**
 * A washer cabinet (see WASHER_CABINET_STYLES): a tall unit, its machines at the bottom, a washing machine (a dryer
 * stacked on it); two machines side by side (or one beside a cupboard) under one long cupboard; or the machines' column
 * beside a tall cupboard (to their right; flipped, left). The machines in an open bay or behind doors, raised on a
 * pull-out drawer or not, an open shelf over them or not, cupboards over that up to its top; its doors (louvred, or
 * plain) open, swinging out from their hinges at its sides.
 */
function washerCabinet(k: Kit, sym: PlanSymbol, w: number, d: number, h: number) {
  const g = new THREE.Group()
  const color = frameOf(sym)?.hex ?? '#f4f3ef'
  const mat = k.q(color, woodFinish(color) ? 'wood' : 'satin')
  const t = 1.8
  // The carcass from the wall to its front, its doors on that.
  const back = -d / 2
  const face = d / 2 - 4
  const zc = (back + face) / 2
  const fz = d / 2 - 3.1
  const style = sym.style ?? 'column'
  const lift = sym.raised ? 30 : 0
  // Its columns across it: the machines' (stacked, or side by side), and a tall cupboard's.
  const mw = Math.min(70, w - 40)
  const cols: { x0: number; x1: number; kind: 'stack' | 'washer' | 'dryer' | 'store' | 'tall' }[] =
    style === 'side'
      ? [
          { x0: -w / 2, x1: 0, kind: 'washer' },
          { x0: 0, x1: w / 2, kind: sym.dryer ? 'dryer' : 'store' },
        ]
      : style === 'cupboard'
        ? [
            { x0: -w / 2, x1: -w / 2 + mw, kind: 'stack' },
            { x0: -w / 2 + mw, x1: w / 2, kind: 'tall' },
          ]
        : [{ x0: -w / 2, x1: w / 2, kind: 'stack' }]
  // The machines' bay, an open shelf over it, the cupboard over that.
  const bay = Math.min(h - t, lift + (style !== 'side' && sym.dryer ? 170 : 85) + 3)
  const shelf = sym.shelf ? Math.min(h - t, bay + t + 30) : bay
  const cupboard = h - shelf - t >= 15
  // The carcass: its sides, the dividers between its columns, its top and back.
  for (const x of [-w / 2 + t / 2, w / 2 - t / 2, ...cols.slice(1).map((c) => c.x0)]) g.add(box(t, h, face - back, x, 0, zc, mat))
  g.add(box(w - 2 * t, t, face - back, 0, h - t, zc, mat))
  g.add(box(w - 2 * t, h, 1, 0, 0, back + 0.5, mat))
  /** A door from x0 to x1, y0 to y1, hinged at its `hinge` side (-1 left, 1 right), opening out. */
  const door = (x0: number, x1: number, y0: number, y1: number, hinge: -1 | 1, pullAt: 'top' | 'bottom' | 'middle') => {
    const part = new THREE.Group()
    cabinetFront(k, part, x1 - x0 - 0.4, y1 - y0, (x0 + x1) / 2, y0, fz, color, !!sym.louvred, pullAt)
    const hx = hinge < 0 ? x0 : x1
    g.add(turning(part, { x: hx, z: fz + 0.9 }, swingOut({ x: -hinge, z: 0 }, { x: 0, z: 1 }, 100)))
  }
  /** Doors across a column, from y0 to y1: two, hinged at its sides, on a wide one; else one, hinged at its outer side. */
  const doors = (c: (typeof cols)[number], y0: number, y1: number, pullAt: 'top' | 'bottom' | 'middle') => {
    if (y1 - y0 < 8) return
    if (c.x1 - c.x0 >= 80) {
      const mid = (c.x0 + c.x1) / 2
      door(c.x0, mid, y0, y1, -1, pullAt)
      door(mid, c.x1, y0, y1, 1, pullAt)
    } else door(c.x0, c.x1, y0, y1, c.x0 + c.x1 > 0 ? 1 : -1, pullAt)
  }
  for (const c of cols) {
    const cx = (c.x0 + c.x1) / 2
    const inner = c.x1 - c.x0 - (c.x0 > -w / 2 ? t / 2 : t) - (c.x1 < w / 2 ? t / 2 : t)
    // A tall cupboard: shelves inside, a door (or two) from the floor to its top.
    if (c.kind === 'tall') {
      for (let y = 40; y < h - 20; y += 38) g.add(box(inner, t, face - back - 2, cx, y, zc - 1, mat))
      doors(c, 0.5, h - 0.3, 'middle')
      continue
    }
    // The machine raised on a drawer: its box, and the drawer's front.
    if (lift) {
      g.add(box(inner, t, face - back, cx, lift - t, zc, mat))
      front(k, g, c.x1 - c.x0 - 0.4, lift - 0.8, cx, 0.5, fz, color, 'bar', 'middle')
    }
    // In the bay: the machines (seen in an open bay, or with its doors opened), or shelves (a cupboard beside them).
    if (c.kind === 'store') {
      g.add(box(inner, t, face - back - 2, cx, lift + 40, zc - 1, mat))
    } else {
      const mwid = Math.min(60, inner - 1)
      const md = Math.min(60, face - back - 2)
      const stacked = c.kind === 'stack' && !!sym.dryer
      const m = washingMachine(k, { ...sym, type: 'washing-machine', style: stacked ? 'stacked' : undefined, frame: undefined }, mwid, md, Math.min(stacked ? 170 : 85, bay - lift - 1))
      m.position.set(cx, lift, face - 1.5 - md / 2)
      g.add(m)
    }
    // Boards over the bay and the open shelf; doors over the bay (always over a cupboard beside the machines).
    g.add(box(inner, t, face - back, cx, bay, zc, mat))
    if (shelf > bay && cupboard) g.add(box(inner, t, face - back, cx, shelf, zc, mat))
    if (!sym.openBay || c.kind === 'store') doors(c, lift || 0.5, bay + t / 2 - 0.2, 'top')
    if (cupboard) doors(c, shelf + t / 2 + 0.2, h - 0.3, 'bottom')
  }
  return g
}

/**
 * A cabinet hung on the wall over a wall-hung toilet (see toiletCabinet), its back on the wall at z `wall`: doors with
 * no handles, plain or faced with mirrors, over the open shelf in its bottom if it has one.
 */
function toiletCabinetModel(k: Kit, c: NonNullable<ReturnType<typeof toiletCabinet>>, wall: number) {
  const g = new THREE.Group()
  const mat = k.q(c.color, woodFinish(c.color) ? 'wood' : 'satin')
  const t = 1.6
  const face = wall + c.d - 1.8
  const zc = (wall + face) / 2
  const cd = face - wall
  const inner = c.w - 2 * t
  for (const sx of [-1, 1]) g.add(box(t, c.y1 - c.y0, cd, sx * (c.w / 2 - t / 2), c.y0, zc, mat))
  g.add(box(inner, t, cd, 0, c.y1 - t, zc, mat))
  g.add(box(inner, t, cd, 0, c.y0, zc, mat))
  g.add(box(inner, c.y1 - c.y0, 0.8, 0, c.y0, wall + 0.4, mat))
  // Over the open shelf, the cabinet's own bottom, its doors from there up.
  const body = c.y0 + c.open
  if (c.open) g.add(box(inner, t, cd, 0, body, zc, mat))
  const n = c.w >= 60 ? 2 : 1
  const y0 = c.open ? body : c.y0 + 0.2
  for (let i = 0; i < n; i++) {
    const [dw, dh, x] = [c.w / n - 0.4, c.y1 - 0.2 - y0, -c.w / 2 + (c.w / n) * (i + 0.5)]
    if (!c.mirror) front(k, g, dw, dh, x, y0, face + 0.9, c.color, 'none')
    else {
      // A mirror on each door, to a hair of its edges.
      g.add(rbox(dw, dh, 1.4, 0.5, x, y0, face + 0.7, mat))
      g.add(rbox(dw - 0.3, dh - 0.3, 0.4, 0.15, x, y0 + 0.15, face + 1.6, k.mirror()))
    }
  }
  return g
}

/** A built-in oven's front, h tall from y: black glass with a window, its display and a bar handle. */
function ovenFront(k: Kit, g: THREE.Group, w: number, y: number, h: number, z: number) {
  g.add(rbox(w, h, 1.8, 0.5, 0, y, z, k.q(COLORS.black, 'gloss')))
  g.add(box(w * 0.74, h * 0.48, 0.3, 0, y + h * 0.12, z + 1.05, k.q(COLORS.screen, 'gloss')))
  g.add(box(10, 2.2, 0.3, 0, y + h - 5.5, z + 1.05, k.q('#f59e0b', 'gloss')))
  g.add(box(w - 8, 1.6, 2, 0, y + h - 12, z + 2.2, k.q(COLORS.metal, 'metal')))
}

/** A built-in microwave's front: black glass, the window to one side, a handle at the other. */
function microwaveFront(k: Kit, g: THREE.Group, w: number, y: number, h: number, z: number) {
  g.add(rbox(w, h, 1.8, 0.5, 0, y, z, k.q(COLORS.black, 'gloss')))
  g.add(box(w * 0.58, h * 0.62, 0.3, -w * 0.1, y + h * 0.19, z + 1.05, k.q(COLORS.screen, 'gloss')))
  g.add(box(1.6, h * 0.55, 2, w / 2 - 7, y + h * 0.22, z + 2.2, k.q(COLORS.metal, 'metal')))
}

/** A tall oven housing: two drawers, an oven at eye level, a microwave or second oven above it, a cupboard on top. */
function ovenTower(k: Kit, sym: PlanSymbol, w: number, d: number, h: number) {
  const g = new THREE.Group()
  const color = frameOf(sym)?.hex ?? '#f4f3ef'
  const wood = ['#c19a6b', '#6e4b33'].includes(color.toLowerCase())
  const toe = 10
  g.add(box(w - 2, toe, d - 10, 0, 0, -5, k.q(COLORS.dark, 'satin')))
  g.add(box(w, h - toe, d - 4, 0, toe, -2, k.q(color, wood ? 'wood' : 'satin')))
  const fz = d / 2 - 3.1
  const fw = w - 1
  const start = 75
  const dh = (start - toe - 1) / 2
  for (let j = 0; j < 2; j++) front(k, g, fw, dh - 0.6, 0, toe + 0.5 + j * dh, fz, color, 'bar', 'top')
  let y = start
  const units = sym.appliances === 'oven' ? ['oven'] : sym.appliances === 'two-ovens' ? ['oven', 'oven'] : ['oven', 'microwave']
  for (const u of units) {
    const uh = u === 'oven' ? 60 : 38
    if (y + uh > h - 2) break
    if (u === 'oven') ovenFront(k, g, fw, y, uh - 0.6, fz)
    else microwaveFront(k, g, fw, y, uh - 0.6, fz)
    y += uh
  }
  if (h - y > 8) front(k, g, fw, h - y - 0.6, 0, y, fz, color, 'bar', 'bottom')
  return g
}

/** A bar stool: a round oak seat on a post, a footrest ring, a steel base. */
function barStool(k: Kit, g: THREE.Group, x: number, z: number, seat = 66) {
  const metal = k.q('#3f3f46', 'metal')
  g.add(cylinder(19, 1.5, x, 0, z, metal))
  g.add(cylinder(2.4, seat - 4, x, 1.5, z, metal))
  const ring = mesh(new THREE.TorusGeometry(15, 0.9, 8, 28), metal)
  ring.rotation.x = Math.PI / 2
  ring.position.set(x, 24, z)
  g.add(ring)
  g.add(cylinder(18, 4, x, seat - 4, z, k.q(COLORS.wood, 'wood')))
}

/**
 * A kitchen island: base cabinets facing its back (the cooking side), with a hob or a sink if it has one, the
 * worktop running on over the seating side, stools along it.
 */
function kitchenIsland(k: Kit, sym: PlanSymbol, w: number, d: number, h: number) {
  const g = new THREE.Group()
  const over = islandOverhang(d)
  const work = d - over
  const cabinets = kitchen(k, w, work, h, { sink: sym.islandTop === 'sink', stove: sym.islandTop === 'hob', color: frameOf(sym)?.hex, top: sym.top })
  cabinets.rotation.y = Math.PI
  cabinets.position.z = -d / 2 + work / 2
  g.add(cabinets)
  g.add(box(w, 4, over + 0.2, 0, h - 4, d / 2 - over / 2, k.top()))
  if (sym.stool !== false) for (const x of islandStools(w)) barStool(k, g, x, d / 2 + 8)
  return g
}

function fridge(k: Kit, w: number, d: number, h: number) {
  const g = new THREE.Group()
  const body = k.q(COLORS.metal, 'metal')
  for (const sx of [-1, 1]) g.add(box(4, 2, 4, sx * (w / 2 - 5), 0, d / 2 - 6, k.q(COLORS.dark, 'satin')))
  g.add(rbox(w, h - 2, d - 3, 1.5, 0, 2, -1.5, body))
  const split = (h - 2) * 0.36
  g.add(rbox(w - 0.6, split - 0.8, 3, 1.2, 0, 2, d / 2 - 1.5, body))
  g.add(rbox(w - 0.6, h - 2 - split - 0.8, 3, 1.2, 0, 2 + split + 0.4, d / 2 - 1.5, body))
  const chrome = k.q(COLORS.chrome, 'chrome')
  g.add(box(2, 30, 2.4, w / 2 - 6, split - 34, d / 2 + 1, chrome))
  g.add(box(2, 40, 2.4, w / 2 - 6, split + 8, d / 2 + 1, chrome))
  return g
}

/** The stone of the shelf on a wall-hung toilet's ledge, and on a half wall. */
const LEDGE_STONE = '#e8e3da'

/**
 * A toilet pan's outline seen from above, as its plan symbol draws it (`bw` wide, `len` long): flat at the back (z 0),
 * full at the sides, round at the front; going round from its back right, past its front, to its back left and back.
 */
function panOutline(bw: number, len: number, n = 18): { x: number; z: number }[] {
  const P = [
    [bw * 0.36, 0],
    [bw / 2, len * 0.35],
    [bw / 2, len],
    [0, len],
  ]
  const at = (t: number) => {
    const u = 1 - t
    const c = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]
    return { x: c.reduce((s, ci, i) => s + ci * P[i][0], 0), z: c.reduce((s, ci, i) => s + ci * P[i][1], 0) }
  }
  const right = Array.from({ length: n }, (_, i) => at(i / n))
  const left = [...right].reverse().map((p) => ({ x: -p.x, z: p.z }))
  const back = [1, 2, 3].map((i) => ({ x: -bw * 0.36 + bw * 0.72 * (i / 4), z: 0 }))
  return [...right, { x: 0, z: len }, ...left, ...back]
}

/**
 * A body through outlines at heights (seen from above, going round from +x toward +z; the same number of points in
 * each), from the bottom up: smooth sides, capped flat top and bottom.
 */
function loft(rings: { y: number; pts: { x: number; z: number }[] }[], mat: Mat) {
  const n = rings[0].pts.length
  const pos: number[] = []
  const idx: number[] = []
  for (const r of rings) for (const p of r.pts) pos.push(p.x, r.y, p.z)
  for (let i = 0; i + 1 < rings.length; i++) {
    for (let j = 0; j < n; j++) {
      const a = i * n + j
      const b = i * n + ((j + 1) % n)
      const c = (i + 1) * n + ((j + 1) % n)
      const d = (i + 1) * n + j
      idx.push(a, c, b, a, d, c)
    }
  }
  // The caps on vertices of their own, for a crisp edge.
  for (const [r, up] of [
    [rings[0], false],
    [rings[rings.length - 1], true],
  ] as const) {
    const base = pos.length / 3
    pos.push(r.pts.reduce((s, p) => s + p.x, 0) / n, r.y, r.pts.reduce((s, p) => s + p.z, 0) / n)
    for (const p of r.pts) pos.push(p.x, r.y, p.z)
    for (let j = 0; j < n; j++) {
      const a = base + 1 + j
      const b = base + 1 + ((j + 1) % n)
      if (up) idx.push(base, b, a)
      else idx.push(base, a, b)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  return mesh(geo, mat)
}

/** A flat piece the shape of an outline (seen from above), maybe with holes, `t` thick from y, its edges rounded by r. */
function slab(pts: { x: number; z: number }[], holes: { x: number; z: number }[][], t: number, r: number, y: number, z: number, mat: Mat) {
  const shape = new THREE.Shape(pts.map((p) => new THREE.Vector2(p.x, -p.z)))
  for (const h of holes) shape.holes.push(new THREE.Path(h.map((p) => new THREE.Vector2(p.x, -p.z))))
  const geo = new THREE.ExtrudeGeometry(shape, { depth: t - 2 * r, bevelEnabled: true, bevelThickness: r, bevelSize: r, bevelSegments: 3, curveSegments: 6 })
  geo.rotateX(-Math.PI / 2)
  geo.translate(0, y + r, z)
  return mesh(geo, mat)
}

/**
 * A toilet's pan with its tank concealed behind it: smooth sided, flat at the back (against the wall or the box), its
 * rim 40 cm up, hung clear of the floor or standing on it (back to wall); a slim seat, its lid shut, on two hinges.
 * `back`: where its back is (z), `len` how far it comes out from there.
 */
function concealedPan(k: Kit, bw: number, len: number, back: number, onFloor: boolean) {
  const g = new THREE.Group()
  const white = k.q(COLORS.ceramic, 'gloss')
  const satin = k.q(COLORS.white, 'satin')
  const rim = 40
  const outline = panOutline(bw, len)
  // How it narrows going down (across, and toward the wall): hung, to a rounded underside; standing, barely, to a foot.
  const steps = onFloor
    ? [
        [0, 0.955, 0.955],
        [1.5, 0.95, 0.95],
        [28, 0.965, 0.97],
        [36, 0.99, 0.995],
        [rim, 1, 1],
      ]
    : [
        [20.5, 0.3, 0.22],
        [21.3, 0.58, 0.46],
        [22.8, 0.78, 0.66],
        [25.5, 0.9, 0.82],
        [30, 0.965, 0.93],
        [36, 0.99, 0.99],
        [rim, 1, 1],
      ]
  const body = loft(
    steps.map(([y, kx, kz]) => ({ y, pts: outline.map((p) => ({ x: p.x * kx, z: p.z * kz })) })),
    white,
  )
  body.position.z = back
  g.add(body)
  // The seat over the rim, its opening; the lid on it, short of the hinges at the back.
  const hole = panOutline(bw * 0.58, len * 0.6).map((p) => ({ x: p.x, z: p.z + len * 0.22 }))
  g.add(slab(outline, [hole], 2.4, 0.6, rim, back, satin))
  const lid = outline.map((p) => ({ x: p.x * 0.97, z: 3.5 + p.z * ((len - 4) / len) }))
  g.add(slab(lid, [], 2.2, 0.6, rim + 2.4, back, satin))
  for (const x of [-bw * 0.24, bw * 0.24]) {
    const pin = cylinder(1.1, 4, 0, 0, 0, k.q(COLORS.chrome, 'chrome'))
    pin.rotation.z = Math.PI / 2
    pin.position.set(x, rim + 2.6, back + 1.8)
    g.add(pin)
  }
  return g
}

/**
 * A wall-hung toilet: its tank concealed in a box in front of the wall (a ledge with a stone shelf, or up to the
 * ceiling) or inside the wall, a flush plate where it can be reached, and the pan hung clear of the floor or standing
 * on it, back to the wall. The box here is plain; it's finished like the wall it's against when the wall has a finish
 * (see buildScene).
 */
function wallHungToilet(k: Kit, sym: PlanSymbol, w: number, d: number, top: number) {
  const g = new THREE.Group()
  const satin = k.q(COLORS.white, 'satin')
  const boxD = tankBoxDepth(sym)
  const boxH = sym.tankBox === 'full' ? top : Math.min(ledgeHeight(sym), top)
  const back = -d / 2 + boxD // the face the bowl hangs on
  if (boxD) {
    g.add(box(w, boxH, boxD, 0, 0, -d / 2 + boxD / 2, k.q(WALL_WHITE, 'satin')))
    // A stone shelf on a ledge, a little proud of it.
    if (sym.tankBox !== 'full') g.add(rbox(w + 2, LEDGE_SHELF, boxD + 2, 0.5, 0, boxH, -d / 2 + boxD / 2 + 1, k.q(LEDGE_STONE, 'satin')))
  }
  // The flush plate, in reach above the seat, with its two buttons.
  const plateY = Math.min(boxH - 18, 100)
  g.add(rbox(22, 15, 1, 0.8, 0, plateY, back + 0.5, satin))
  for (const x of [-5, 5]) g.add(rbox(8.5, 11, 0.6, 0.6, x, plateY + 2, back + 1.2, k.q(x < 0 ? '#e9e9e6' : '#dcdcd8', 'satin')))
  // The pan, from the box (or the wall) to its front.
  g.add(concealedPan(k, Math.min(w, 38), d / 2 - back, back, !!sym.panOnFloor))
  // A cabinet on the wall over it.
  const cab = toiletCabinet(sym, top)
  if (cab) g.add(toiletCabinetModel(k, cab, -d / 2))
  return g
}

function toilet(k: Kit, w: number, d: number, h: number) {
  const g = new THREE.Group()
  const white = k.q(COLORS.ceramic, 'gloss')
  const tankD = Math.min(20, d * 0.3)
  const zb = -d / 2 + tankD + (d - tankD) * 0.42
  const s = (d - tankD) / w // bowl stretch front to back
  g.add(cylinder(w * 0.2, 26, 0, 0, zb - 2, white, s, w * 0.24)) // pedestal
  const bowl = mesh(new THREE.SphereGeometry(w * 0.46, 28, 16, 0, Math.PI * 2, 0, Math.PI / 2), white)
  bowl.rotation.x = Math.PI // upside-down dome
  bowl.scale.set(1, 0.6, s * 0.95)
  bowl.position.set(0, 41, zb)
  g.add(bowl)
  const seat = mesh(new THREE.TorusGeometry(w * 0.33, 2.4, 10, 32), k.q(COLORS.white, 'satin'))
  seat.rotation.x = Math.PI / 2
  seat.scale.set(1, s * 1.05, 0.7)
  seat.position.set(0, 42.5, zb + 1)
  g.add(seat)
  g.add(cylinder(w * 0.42, 2, 0, 43.5, zb + 1, k.q(COLORS.white, 'satin'), s * 1.05)) // closed lid
  const tankTop = Math.max(70, h)
  g.add(rbox(w * 0.92, tankTop - 36, tankD, 3, 0, 36, -d / 2 + tankD / 2, white))
  g.add(cylinder(2.6, 0.8, 0, tankTop, -d / 2 + tankD / 2, k.q(COLORS.chrome, 'chrome')))
  return g
}

function washbasin(k: Kit, w: number, d: number, h: number) {
  const g = new THREE.Group()
  // Wall-hung vanity with a stone top, a bowl basin, a tall tap and a mirror.
  const bottom = 32
  const top = 3
  g.add(rbox(w, h - top - bottom, d - 2, 1, 0, bottom, -1, k.q(COLORS.woodDark, 'wood')))
  const n = w >= 80 ? 2 : 1
  const fw = w / n
  for (let i = 0; i < n; i++) {
    front(k, g, fw - 0.8, h - top - bottom - 2, -w / 2 + fw * (i + 0.5), bottom + 1, d / 2 - 2.1, COLORS.wood, 'post', 'side', n === 2 ? (i === 0 ? 1 : -1) : 1)
  }
  g.add(rbox(w, top, d, 0.6, 0, h - top, 0, k.q(COLORS.stone, 'satin')))
  const r = Math.min(w, d) * 0.38
  g.add(lathe([[0.1, 0.5], [r * 0.45, 0], [r * 0.9, 5], [r, 12], [r - 1.2, 12], [r * 0.82, 6], [r * 0.38, 1.6], [0.1, 1.6]], 0, h, 2, k.q(COLORS.ceramic, 'ceramic')))
  const chrome = k.q(COLORS.chrome, 'chrome')
  const tz = 2 - r - 4
  g.add(cylinder(1.8, 26, 0, h, tz, chrome, 1, 2.2, 16))
  g.add(box(2.4, 2.4, 13, 0, h + 23, tz + 6, chrome))
  g.add(box(1, 1, 7, 2.6, h + 24, tz + 2, chrome)) // lever
  g.add(rbox(Math.min(w, 90), 75, 2, 1, 0, h + 30, -d / 2 + 1, k.mirror()))
  return g
}

/** A slab t thick, w × d, with oval holes cut through it (a countertop with built-in basins). */
/**
 * A slab's outline seen from above, w × d centered on (0, 0), in a shape's frame (x across, y = -z: its front at
 * y = -d/2), its front corners rounded by r.
 */
function plan(w: number, d: number, r = 0) {
  const shape = new THREE.Shape()
  const y0 = -d / 2
  shape.moveTo(-w / 2 + r, y0)
  shape.lineTo(w / 2 - r, y0)
  if (r) shape.absarc(w / 2 - r, y0 + r, r, -Math.PI / 2, 0, false)
  shape.lineTo(w / 2, d / 2)
  shape.lineTo(-w / 2, d / 2)
  shape.lineTo(-w / 2, y0 + r)
  if (r) shape.absarc(-w / 2 + r, y0 + r, r, Math.PI, Math.PI * 1.5, false)
  return shape
}

/** A shape seen from above (see `plan`) stood up t tall, from y at (x, z). */
function prism(shape: THREE.Shape, t: number, x: number, y: number, z: number, mat: Mat) {
  const geo = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false, curveSegments: 24 })
  geo.rotateX(-Math.PI / 2) // extruded up; the shape's y becomes -z
  const m = mesh(geo, mat)
  m.position.set(x, y, z)
  return m
}

function slabWithHoles(w: number, d: number, t: number, holes: { x: number; z: number; rx: number; rz: number; rect?: boolean }[], mat: Mat, r = 0) {
  const shape = plan(w, d, r)
  for (const o of holes) {
    const p = new THREE.Path()
    if (o.rect) {
      // A rectangle, its corners just rounded.
      const c = Math.min(2, o.rx / 2, o.rz / 2)
      const [x0, x1, y0, y1] = [o.x - o.rx, o.x + o.rx, -o.z - o.rz, -o.z + o.rz]
      p.moveTo(x0 + c, y0)
      p.lineTo(x1 - c, y0)
      p.absarc(x1 - c, y0 + c, c, -Math.PI / 2, 0, false)
      p.lineTo(x1, y1 - c)
      p.absarc(x1 - c, y1 - c, c, 0, Math.PI / 2, false)
      p.lineTo(x0 + c, y1)
      p.absarc(x0 + c, y1 - c, c, Math.PI / 2, Math.PI, false)
      p.lineTo(x0, y0 + c)
      p.absarc(x0 + c, y0 + c, c, Math.PI, Math.PI * 1.5, false)
    } else p.absellipse(o.x, -o.z, o.rx, o.rz, 0, Math.PI * 2, false, 0)
    shape.holes.push(p)
  }
  return prism(shape, t, 0, 0, 0, mat)
}

/** A mirror's outline, w × h centered on (0, 0), grown all round by `grow` (shrunk, if that's less than 0). */
export function mirrorOutline(shape: MirrorShape, w: number, h: number, grow = 0): THREE.Shape {
  const W = w + 2 * grow
  const H = h + 2 * grow
  const s = new THREE.Shape()
  const rounded = (r: number) => {
    const x = -W / 2
    const y = -H / 2
    r = Math.max(0.05, Math.min(r, W / 2, H / 2))
    s.moveTo(x + r, y)
    s.lineTo(x + W - r, y)
    s.absarc(x + W - r, y + r, r, -Math.PI / 2, 0, false)
    s.lineTo(x + W, y + H - r)
    s.absarc(x + W - r, y + H - r, r, 0, Math.PI / 2, false)
    s.lineTo(x + r, y + H)
    s.absarc(x + r, y + H - r, r, Math.PI / 2, Math.PI, false)
    s.lineTo(x, y + r)
    s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false)
  }
  switch (shape) {
    case 'round':
      s.absarc(0, 0, Math.min(W, H) / 2, 0, Math.PI * 2, false)
      break
    case 'oval':
      s.absellipse(0, 0, W / 2, H / 2, 0, Math.PI * 2, false, 0)
      break
    case 'arch': {
      const r = W / 2
      s.moveTo(-W / 2, -H / 2)
      s.lineTo(W / 2, -H / 2)
      s.lineTo(W / 2, H / 2 - r)
      s.absarc(0, H / 2 - r, r, 0, Math.PI, false)
      s.lineTo(-W / 2, -H / 2)
      break
    }
    case 'pill':
      rounded(Math.min(W, H) / 2)
      break
    case 'rounded':
      rounded(Math.min(w, h) * 0.12 + grow)
      break
    default:
      rounded(0.6 + Math.max(grow, 0))
  }
  return s
}

/** A mirror outline's ring: from `outer` in to `inner` (grown by, as in mirrorOutline). */
function mirrorRing(shape: MirrorShape, w: number, h: number, outer: number, inner: number) {
  const ring = mirrorOutline(shape, w, h, outer)
  ring.holes.push(new THREE.Path(mirrorOutline(shape, w, h, inner).getPoints(64)))
  return ring
}

/** Frames round vanity mirrors: their color and finish. */
const MIRROR_FRAMES: Record<NonNullable<PlanSymbol['mirrorFrame']>, [string, Finish]> = {
  black: ['#1f1f22', 'metal'],
  brass: ['#b8913f', 'metal'],
  wood: ['#a07850', 'wood'],
  white: ['#f4f3ef', 'satin'],
}

/** How far a mirror stands off the wall: a backlit one, its light going out round it onto the wall, further. */
const mirrorOff = (sym: PlanSymbol) => (sym.led && vanityLight(sym) === 'back' ? 3 : 0.5)

/**
 * A bathroom vanity, left to right as seen from the front: hung on the wall or standing on the floor, its cabinet in
 * one of its styles (drawers, handleless ones, a fluted door, rounded ends, shaker doors, or an open frame with a
 * shelf), one or two basins (built into a ceramic top, bowls on a stone top, or under it) with their taps, in the middle
 * or to one side, maybe a washing machine under the top at one end; and over it on the wall (`gap` behind its back:
 * where it's really hung, wherever the vanity stands) a mirror cabinet, mirrors in their shape and frame, or nothing.
 */
function bathVanity(k: Kit, sym: PlanSymbol, w: number, d: number, h: number, gap = 0, ceilingH?: number) {
  const g = new THREE.Group()
  const color = frameOf(sym)?.hex ?? '#f4f3ef'
  const wood = ['#c19a6b', '#6e4b33'].includes(color.toLowerCase())
  const body = k.q(color, wood ? 'wood' : 'satin')
  const dark = k.q('#2a2a2a', 'satin')
  const ceramic = k.q(COLORS.ceramic, 'ceramic')
  const chrome = k.q(COLORS.chrome, 'chrome')
  const style = styleOf(sym)
  const s = vanitySinks(sym)
  // Built in and tiled: a block finished like the wall behind it (see buildScene), bowls on its stone top or sinks under
  // it; or its top tiled too, a basin of the same tiles sunk into it.
  const tiled = style === 'tiled'
  const basin = vanityBasin(sym)
  const tb = basin === 'tiled' ? tiledBasin(sym) : null
  const rect = sym.sinkShape === 'rect'
  const open = style === 'open'
  const top = VANITY_TOP
  const bottom = open ? 0 : sym.onFloor ? (style === 'shaker' ? 14 : 10) : 30
  const cx = (s.x0 + s.x1) / 2
  const cw = s.x1 - s.x0
  const r = style === 'curved' ? Math.min(d * 0.45, 22, w / 4) : 0
  // Built-in basins dip into the cabinet: its top stops under them, its sides and back carry on up to the top (with
  // rounded ends, all of it, round them).
  const sunk = basin === 'integrated' && !open && !r ? 15 : 0
  const ch = h - top - bottom - sunk
  if (tiled) {
    // Plain here: tiled like the wall it's against when that has a finish.
    const plain = k.q(WALL_WHITE, 'satin')
    const y0 = sym.onFloor ? 0 : Math.max(0, (tb ? h : h - top) - TILED_VANITY)
    if (tb) {
      // Its top tiled too: the block up to the basin's bottom, a slab over it with the basin's opening, and a slot along
      // the back of the basin's bottom to drain it.
      const yb = h - tb.depth
      const bx = (tb.x0 + tb.x1) / 2
      g.add(box(w, yb - y0, d, 0, y0, 0, plain))
      const slab = slabWithHoles(w, d, tb.depth, [{ x: bx, z: (tb.z0 + tb.z1) / 2, rx: (tb.x1 - tb.x0) / 2, rz: (tb.z1 - tb.z0) / 2, rect: true }], plain)
      slab.position.y = yb
      g.add(slab)
      g.add(box(Math.max(4, tb.x1 - tb.x0 - 8), 0.3, 1.4, bx, yb + 0.3, tb.z0 + 3, dark))
    } else g.add(box(w, h - top - y0, d, 0, y0, 0, plain))
  } else if (!open) {
    if (r) {
      // Rounded ends: the cabinet a slab rounded at its front corners, seen from above.
      g.add(prism(plan(cw, d - 2, Math.min(r, cw / 2 - 1)), ch, cx, bottom, -1, body))
    } else {
      g.add(rbox(cw, ch, d - 2, 1, cx, bottom, -1, body))
    }
    if (sunk) {
      for (const sx of [-1, 1]) g.add(box(1.8, sunk, d - 2 - r, cx + sx * (cw / 2 - 0.9), h - top - sunk, -1 - r / 2, body))
      g.add(box(cw, sunk, 1.8, cx, h - top - sunk, -d / 2 + 0.9, body))
    }
    if (sym.onFloor) {
      if (style === 'shaker') {
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(leg(cx + sx * (cw / 2 - 4), sz * (d / 2 - 6), bottom, body, 2.2, 1.6))
      } else {
        g.add(box(cw - 6, bottom, d - 8, cx, 0, -4, dark)) // recessed plinth
      }
    }
  }
  // Its front, in its style.
  const fy0 = bottom + 1
  const fh = h - top - bottom - 2
  const fz = d / 2 - 2.1
  const cols = s.xs.length === 2 || cw >= 90 ? 2 : 1
  const fw = cw / cols
  const colX = (i: number) => s.x0 + fw * (i + 0.5)
  switch (style) {
    case 'tiled':
      break
    case 'open': {
      // A metal frame from the floor up to the top, a shelf low down with towels on it.
      const metal = k.q('#1f1f22', 'metal')
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) g.add(box(2.5, h - top, 2.5, cx + sx * (cw / 2 - 1.25), 0, -1 + sz * (d / 2 - 2.25), metal))
        g.add(box(2.5, 2.5, d - 2, cx + sx * (cw / 2 - 1.25), h - top - 2.5, -1, metal))
      }
      for (const sz of [-1, 1]) g.add(box(cw, 2.5, 2.5, cx, h - top - 2.5, -1 + sz * (d / 2 - 2.25), metal))
      g.add(box(cw - 5, 2.5, d - 7, cx, 16, -1, body))
      const towel = k.q('#f2efe8', 'cloth')
      for (let i = 0; i < Math.min(3, Math.floor((cw - 10) / 26)); i++) {
        for (let j = 0; j < 2; j++) g.add(rbox(22, 6, d * 0.55, 2.5, s.x0 + 18 + i * 26, 18.5 + j * 6, 0, towel))
      }
      break
    }
    case 'shaker':
      // A door in each column: a frame round a sunk panel, and a knob by the middle.
      for (let i = 0; i < cols; i++) {
        const x = colX(i)
        const dw = fw - 0.8
        g.add(rbox(dw, fh, 1.2, 0.3, x, fy0, fz - 0.3, body))
        for (const sx of [-1, 1]) g.add(box(6, fh, 1.2, x + sx * (dw / 2 - 3), fy0, fz + 0.8, body))
        for (const y of [fy0, fy0 + fh - 6]) g.add(box(dw - 12, 6, 1.2, x, y, fz + 0.8, body))
        const side = cols === 2 ? (i === 0 ? 1 : -1) : 1
        g.add(mesh(new THREE.SphereGeometry(1.5, 12, 8), k.q('#b8913f', 'metal')).translateX(x + side * (dw / 2 - 6)).translateY(fy0 + fh * 0.72).translateZ(fz + 2.6))
      }
      break
    case 'fluted':
      // A door in each column, ribbed from top to bottom, opened from a groove under the top.
      for (let i = 0; i < cols; i++) {
        const x = colX(i)
        const dw = fw - 0.8
        g.add(rbox(dw, fh - 3, 1.2, 0.3, x, fy0, fz - 0.3, body))
        const n = Math.max(4, Math.floor((dw - 2) / 2.6))
        for (let j = 0; j < n; j++) g.add(cylinder(1.05, fh - 5, x - dw / 2 + 1 + ((dw - 2) * (j + 0.5)) / n, fy0 + 1, fz + 0.4, body, 0.6, 1.05, 8))
      }
      g.add(box(cw - 1, 1.6, 1, cx, fy0 + fh - 2.6, fz - 0.4, dark))
      break
    case 'handleless':
    case 'curved': {
      // Two drawers, no handles: grooves to open them by, under the top and between them.
      const x0 = s.x0 + (r ? r : 0)
      const span = cw - 2 * (r ? r : 0)
      const n = style === 'curved' ? 1 : cols
      const dw = span / n
      const dh = (fh - 3) / 2
      for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) front(k, g, dw - 0.8, dh - 0.8, x0 + dw * (i + 0.5), fy0 + j * (dh + 1.5), r ? d / 2 - 1.2 : fz, color, 'none')
      for (const y of [fy0 + dh - 0.2, fy0 + fh - 2]) g.add(box(span - 1, 1.3, 1, x0 + span / 2, y, (r ? d / 2 - 1.2 : fz) - 0.6, dark))
      break
    }
    default: {
      // Drawers: two in each column, bar handles.
      const dh = fh / 2
      for (let i = 0; i < cols; i++) for (let j = 0; j < 2; j++) front(k, g, fw - 0.8, dh - 0.8, colX(i), fy0 + j * dh, fz, color, 'bar', 'top')
    }
  }
  // A washing machine under the top at one end, a side panel at that end bearing the top.
  if (s.washer) {
    const bx = s.washer === 'left' ? -w / 2 + WASHER_BAY / 2 : w / 2 - WASHER_BAY / 2
    const wd = Math.min(58, d - 4)
    const machine = washingMachine(k, { ...sym, type: 'washing-machine', style: undefined, frame: undefined }, 60, wd, 85)
    machine.position.set(bx, 0, d / 2 - wd / 2 - 2)
    g.add(machine)
    const end = s.washer === 'left' ? -w / 2 + 0.9 : w / 2 - 0.9
    if (!open) g.add(box(1.8, h - top, d - 2, end, 0, -1, body))
  }
  // The top, and the basins in, on or under it (a tiled one's top is its own).
  const holes = s.xs.map((x) => ({ x, z: s.z, rx: s.rx, rz: s.rz, rect }))
  if (basin === 'integrated') {
    const slab = slabWithHoles(cw, d, top, holes.map((o) => ({ ...o, x: o.x - cx })), k.q(COLORS.ceramic, 'gloss'), r)
    slab.position.set(cx, h - top, 0)
    g.add(slab)
    // Over a washing machine beside it, a stone top.
    if (s.washer) g.add(rbox(w - cw, top, d, 0.6, s.washer === 'left' ? (-w / 2 + s.x0) / 2 : (w / 2 + s.x1) / 2, h - top, 0, k.top()))
  } else if (basin !== 'tiled') {
    const slab = slabWithHoles(w, d, top, basin === 'undermount' ? holes : [], k.top(), r)
    slab.position.y = h - top
    g.add(slab)
  }
  for (const x of tb ? [] : s.xs) {
    if (basin === 'vessel' && rect) {
      // A rectangular bowl: its bottom and four sides, a drain in the middle.
      const bw = Math.min(s.rx * 2.1, 52)
      const bd = Math.min(s.rz * 2.1, 38)
      g.add(rbox(bw, 1.4, bd, 0.5, x, h, s.z, ceramic))
      for (const sz of [-1, 1]) g.add(rbox(bw, 12, 1.4, 0.5, x, h, s.z + sz * (bd / 2 - 0.7), ceramic))
      for (const sx of [-1, 1]) g.add(rbox(1.4, 12, bd, 0.5, x + sx * (bw / 2 - 0.7), h, s.z, ceramic))
      g.add(cylinder(1.6, 0.3, x, h + 1.4, s.z, chrome))
    } else if (basin === 'vessel') {
      const rr = Math.min(s.rx, s.rz) * 1.15
      g.add(lathe([[0.1, 0.5], [rr * 0.45, 0], [rr * 0.9, 5], [rr, 12], [rr - 1.2, 12], [rr * 0.82, 6], [rr * 0.38, 1.6], [0.1, 1.6]], x, h, s.z, ceramic))
    } else if (rect) {
      // A rectangular sink under its opening: an open box, its bottom and four sides, a drain in the middle.
      const yb = h - (basin === 'undermount' ? top : 0.4) - 13
      g.add(box(s.rx * 2, 1, s.rz * 2, x, yb, s.z, ceramic))
      for (const sz of [-1, 1]) g.add(box(s.rx * 2, 13, 1, x, yb, s.z + sz * (s.rz - 0.5), ceramic))
      for (const sx of [-1, 1]) g.add(box(1, 13, s.rz * 2, x + sx * (s.rx - 0.5), yb, s.z, ceramic))
      g.add(cylinder(1.6, 0.4, x, yb + 1, s.z, chrome)) // drain
    } else {
      const bowl = mesh(new THREE.SphereGeometry(1, 32, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), ceramic)
      bowl.scale.set(s.rx, 13, s.rz)
      bowl.position.set(x, h - (basin === 'undermount' ? top : 0.4), s.z)
      g.add(bowl)
      g.add(cylinder(1.6, 0.4, x, h - 13.2 - (basin === 'undermount' ? top : 0), s.z, chrome)) // drain
    }
  }
  // A tap behind each basin; a tiled basin's, one or two behind it, on its top. Or built into the wall (`gap` behind its
  // back: where it's really hung): its mixer in the wall, a plate on it with a spout out over the basin and a lever.
  const wallZ = -d / 2 - gap
  const tall = basin === 'vessel' ? 26 : 15
  const taps = tb ? tb.faucets.map((x) => ({ x, z: tb.z0 - 5, over: (tb.z0 + tb.z1) / 2 })) : s.xs.map((x) => ({ x, z: s.z - s.rz - 4, over: s.z }))
  for (const { x, z: tz, over } of taps) {
    if (sym.faucetOn === 'wall') {
      const y = h + wallSpout(sym)
      const reach = Math.max(10, Math.min(30, over - 2 - wallZ))
      g.add(rbox(16, 5.5, 0.8, 0.6, x + 3, y - 2.75, wallZ + 0.4, chrome))
      g.add(box(2.4, 2, reach, x, y - 1, wallZ + reach / 2, chrome))
      g.add(box(2, 0.8, 1.6, x, y - 1.6, wallZ + reach - 0.9, chrome)) // its outlet, under the end
      g.add(box(2.6, 2.6, 1.8, x + 8, y - 1.3, wallZ + 1.6, chrome)) // the lever's body
      g.add(box(1, 1, 5.5, x + 8, y + 0.2, wallZ + 4.5, chrome)) // the lever
      continue
    }
    g.add(cylinder(1.6, tall, x, h, tz, chrome, 1, 2, 16))
    g.add(box(2.2, 2.2, 11, x, h + tall - 3, tz + 5.5, chrome))
    g.add(box(1, 1, 6, x + 2.4, h + tall - 2, tz + 1.5, chrome)) // lever
  }
  // On the wall over it.
  const above = sym.mirror ?? 'cabinet'
  const mirrorMat = k.mirror()
  if (above === 'cabinet') {
    const [m] = vanityMirrors(sym, ceilingH)
    const cd = 14
    g.add(rbox(m.w, m.h, cd, 1, m.x, m.y, wallZ + cd / 2, k.q('#e7e7e4', 'satin')))
    const n = m.w < 70 ? 1 : m.w < 130 ? 2 : 3
    for (let i = 0; i < n; i++) g.add(box(m.w / n - 0.8, m.h - 1, 0.8, m.x - m.w / 2 + (m.w / n) * (i + 0.5), m.y + 0.5, wallZ + cd + 0.4, mirrorMat))
  } else if (above === 'plain') {
    const frame = sym.mirrorFrame && MIRROR_FRAMES[sym.mirrorFrame]
    const off = mirrorOff(sym)
    const flat = (shape: THREE.Shape, depth: number, m: { x: number; y: number; h: number }, z: number, mat: Mat) => {
      const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 48 })
      geo.translate(m.x, m.y + m.h / 2, z)
      return mesh(geo, mat)
    }
    for (const m of vanityMirrors(sym, ceilingH)) {
      // A backlit one on a dark spacer behind it, out from the wall.
      if (off > 1) g.add(flat(mirrorOutline(m.shape, m.w, m.h, -5), off, m, wallZ, dark))
      g.add(flat(mirrorOutline(m.shape, m.w, m.h), 0.6, m, wallZ + off, mirrorMat))
      if (frame) g.add(flat(mirrorRing(m.shape, m.w, m.h, 2.5, -0.4), 2.4, m, wallZ + off - 0.6, k.q(frame[0], frame[1])))
      if (sym.led && vanityLight(sym) === 'bar') {
        // A light bar over it, on a short arm.
        const bw = Math.min(m.w * 0.75, 70)
        const bar = k.q(frame ? frame[0] : COLORS.chrome, frame ? frame[1] : 'chrome')
        g.add(rbox(bw, 2.6, 8, 1, m.x, m.y + m.h + 4, wallZ + 4, bar))
        g.add(box(4, 4, 1, m.x, m.y + m.h + 3.3, wallZ + 0.5, bar))
      }
    }
  }
  return g
}

function bathtub(k: Kit, w: number, d: number, h: number) {
  const g = new THREE.Group()
  const white = k.q(COLORS.ceramic, 'gloss')
  const t = 8
  for (const s of [-1, 1]) {
    g.add(rbox(w, h, t, 3, 0, 0, s * (d / 2 - t / 2), white)) // long sides
    g.add(rbox(t * 1.4, h, d, 3, s * (w / 2 - t * 0.7), 0, 0, white)) // ends
  }
  g.add(box(w - 2 * t, h - 16, d - 2 * t, 0, 0, 0, white)) // basin floor (inside at h - 16)
  g.add(cylinder(2.5, 0.3, -w / 2 + t * 1.4 + 8, h - 16, 0, k.q(COLORS.chrome, 'chrome'))) // drain
  const chrome = k.q(COLORS.chrome, 'chrome')
  g.add(cylinder(1.8, 8, -w / 2 + t * 0.7, h, 0, chrome, 1, 2.2, 16))
  g.add(box(10, 2.2, 2.4, -w / 2 + t * 0.7 + 5, h + 6, 0, chrome)) // spout
  for (const s of [-1, 1]) g.add(cylinder(1.6, 3, -w / 2 + t * 0.7, h, s * 8, chrome, 1, 1.6, 12))
  return g
}

/** How far along its wall from the mixer a hand shower's hose still comes from it (cm); farther, from an outlet of its own. */
const HOSE_REACH = 60

/** A shower's head, how it's shaped, and its body jets and hand shower (see model/shower). */
interface Fittings {
  shape?: PlanSymbol['headShape']
  /** From the ceiling: how far it hangs down from it, to the top of its face (see rainDrop). */
  drop?: number
  jets?: PlanSymbol['jets']
  hand?: PlanSymbol['handShower']
  /** Where its mixer is, in its own frame (see mixerOf): under a head on a wall if left out; none from the ceiling. */
  mixerAt?: HeadPlace
  /** Where the body jets and the hand shower have been put, in its own frame (see fittingPlace); else by the mixer. */
  jetsAt?: HeadPlace
  handAt?: HeadPlace
}

/**
 * A shower's head where it's been put (see model/shower), in its shape: on an arm out from its wall, or down from the
 * ceiling (`ceilingH`) over its spot; its mixer where it is (`fit.mixerAt`); and its body jets and hand shower, where
 * they've been put or by the mixer.
 */
function showerHead(
  g: THREE.Group,
  k: Kit,
  chrome: Mat,
  head: HeadPlace,
  w: number,
  d: number,
  h: number,
  ceilingH: number,
  columns: ColumnBox[] = [],
  fit: Fittings = {},
) {
  // Something with its axis along a wall's normal (out of the wall), centred at x, y, z.
  const outward = (m: THREE.Object3D, p: WallPoint, x: number, y: number, z: number) => {
    if (p.ny !== 0) m.rotation.x = Math.PI / 2
    else m.rotation.z = Math.PI / 2
    m.position.set(x, y, z)
    g.add(m)
    return m
  }
  const mixer = (p: WallPoint) => g.add(rbox(p.ny !== 0 ? 14 : 4, 8, p.ny !== 0 ? 4 : 14, 2, p.x + p.nx * 2, 105, p.y + p.ny * 2, chrome))
  // The head, its face down at y, centred at x, z: from the ceiling a size bigger; a classic one tipped toward the
  // room (`p`: its wall) on a short arm.
  const face = (x: number, y: number, z: number, big: boolean, p?: WallPoint) => {
    const s = big ? 1.35 : 1
    const alongX = !p || p.ny !== 0
    if (fit.shape === 'square') g.add(rbox(22 * s, 1.4, 22 * s, 0.6, x, y, z, chrome))
    else if (fit.shape === 'rectangle') g.add(rbox((alongX ? 34 : 20) * s, 1.4, (alongX ? 20 : 34) * s, 0.6, x, y, z, chrome))
    else if (fit.shape === 'classic') {
      const bell = cylinder(3.2, 7, 0, 0, 0, chrome, 1, 6.5)
      if (p && p.ny !== 0) bell.rotation.x = -p.ny * 0.6
      else if (p) bell.rotation.z = p.nx * 0.6
      bell.position.set(x, y + 2, z)
      g.add(bell)
    } else g.add(cylinder(11 * s, 1.6, x, y, z, chrome))
  }
  if (head.side === 'ceiling') {
    // Down on its arm as far as it's been set to hang, or flush with the ceiling.
    const c = headPoint(head, w, d)
    const drop = fit.drop ?? ceilingH - (h - 12 + HEAD_FACE)
    if (drop > 0.5) g.add(cylinder(1.1, drop, c.x, ceilingH - drop, c.y, chrome, 1, 1.1, 12))
    face(c.x, ceilingH - drop - HEAD_FACE, c.y, true)
  } else {
    // On its wall, or on the face of a column standing there; a classic head on a shorter arm.
    const p = headPoint(head, w, d, columns)
    const reach = fit.shape === 'classic' ? 14 : 25
    outward(cylinder(1.1, reach, 0, 0, 0, chrome, 1, 1.1, 12), p, p.x + (p.nx * reach) / 2, h - 10, p.y + (p.ny * reach) / 2)
    face(p.x + p.nx * reach, h - 12, p.y + p.ny * reach, false, p)
  }
  // The mixer where it's been put, or under the head; on its wall, or on the face of a column there.
  const mixerAt = fit.mixerAt ?? (head.side !== 'ceiling' ? head : undefined)
  if (!mixerAt) return
  const base = headPoint(mixerAt, w, d, columns)
  mixer(base)
  const spots = fittingSpots({ jets: fit.jets, handShower: fit.hand }, base, w, d, { jets: fit.jetsAt, hand: fit.handAt }, columns)
  // Body jets: round chrome plates on the wall, a dark nozzle in each.
  const dark = k.q('#2b2b2e', 'satin')
  for (const s of spots.jets) {
    for (const y of JET_HEIGHTS) {
      outward(cylinder(3.6, 1, 0, 0, 0, chrome), s, s.x + s.nx * 0.5, y, s.y + s.ny * 0.5)
      outward(cylinder(1.5, 1.2, 0, 0, 0, dark), s, s.x + s.nx * 0.8, y, s.y + s.ny * 0.8)
    }
  }
  // A hand shower: on a slide rail (or a holder on the wall), its hose looping down from under the mixer; or, away from
  // it, from an outlet in the wall of its own beside the hand shower.
  const hand = spots.hand
  if (hand) {
    const at = (p: WallPoint, out: number, y: number) => new THREE.Vector3(p.x + p.nx * out, y, p.y + p.ny * out)
    const rail = fit.hand === 'rail'
    const hy = rail ? 150 : 115
    if (rail) {
      g.add(cylinder(0.9, 90, hand.x + hand.nx * 4, 95, hand.y + hand.ny * 4, chrome, 1, 0.9, 12))
      for (const y of [97, 181]) outward(cylinder(1.4, 4, 0, 0, 0, chrome, 1, 1.4, 12), hand, hand.x + hand.nx * 2, y + 1, hand.y + hand.ny * 2)
    }
    g.add(rbox(4.5, 4, 4.5, 1, hand.x + hand.nx * (rail ? 4.5 : 2.5), hy - 2, hand.y + hand.ny * (rail ? 4.5 : 2.5), chrome))
    // The handset in it, tipped a little toward the room, its head facing in.
    const set = new THREE.Group()
    set.add(cylinder(1.5, 18, 0, -18, 0, chrome, 1, 1.3, 16))
    const rose = cylinder(5.5, 2.2, 0, 0, 0, chrome)
    rose.rotation.x = Math.PI / 2
    rose.position.set(0, 3, 1.5)
    set.add(rose)
    const out = rail ? 7.5 : 5.5
    set.position.copy(at(hand, out, hy + 16))
    set.rotation.y = Math.atan2(hand.nx, hand.ny)
    set.rotateX(0.25)
    g.add(set)
    // The hose, from under the mixer (or its outlet) down in a loop and up to the handset's end.
    const along = (p: WallPoint) => (p.ny !== 0 ? p.x : p.y)
    let from = at(base, 4, 100)
    if (hand.nx !== base.nx || hand.ny !== base.ny || Math.abs(along(hand) - along(base)) > HOSE_REACH) {
      // An elbow on a round plate, a hand's width toward the wall's middle.
      const u = along(hand) + (along(hand) > 0 ? -12 : 12)
      const o = hand.ny !== 0 ? { ...hand, x: u } : { ...hand, y: u }
      const oy = rail ? 88 : 100
      outward(cylinder(2.8, 0.8, 0, 0, 0, chrome), o, o.x + o.nx * 0.4, oy, o.y + o.ny * 0.4)
      outward(cylinder(1.2, 3.4, 0, 0, 0, chrome, 1, 1.2, 12), o, o.x + o.nx * 2.2, oy, o.y + o.ny * 2.2)
      from = at(o, 4, oy)
    }
    const to = at(hand, out, hy - 3)
    const curve = new THREE.CatmullRomCurve3([from, from.clone().lerp(to, 0.35).setY(62).add(new THREE.Vector3(hand.nx * 6, 0, hand.ny * 6)), to.clone().setY(70), to])
    g.add(mesh(new THREE.TubeGeometry(curve, 32, 0.7, 8), chrome))
  }
}

/** A shower with glass on the given sides (model frame: +x right, +z front); the others are walls. */
function shower(
  k: Kit,
  w: number,
  d: number,
  h: number,
  glass: Mat,
  runs: GlassRun[],
  doors: 'hinged' | 'sliding' | 'walk-in',
  head: HeadPlace,
  ceilingH: number,
  columns: ColumnBox[] = [],
  walls: Stretch[] = [],
  halfWall = 0,
  fit: {
    toCeiling?: boolean
    brace?: 'wall' | 'ceiling'
    fixedLength?: number
    doorWidth?: number
    swingIn?: boolean
    hingeFar?: boolean
    fixedAtEnd?: boolean
  } = {},
  fittings: Fittings = {},
) {
  const g = new THREE.Group()
  const tray = 5
  // How high its glass goes: as tall as it's made, or up to the ceiling (a door then as tall as it's made, glass over it).
  const top = fit.toCeiling ? Math.max(h, ceilingH) : h
  g.add(rbox(w, tray, d, 1.5, 0, 0, 0, k.q(COLORS.ceramic, 'gloss')))
  g.add(cylinder(4, 0.3, 0, tray, 0, k.q(COLORS.metal, 'metal')))
  const metal = k.q(COLORS.metal, 'metal')
  const chrome = k.q(COLORS.chrome, 'chrome')
  // Each side: its middle, and which way is into the shower.
  const at: Record<Side, { x: number; z: number; nx: number; nz: number; len: number }> = {
    front: { x: 0, z: d / 2, nx: 0, nz: -1, len: w },
    back: { x: 0, z: -d / 2, nx: 0, nz: 1, len: w },
    right: { x: w / 2, z: 0, nx: -1, nz: 0, len: d },
    left: { x: -w / 2, z: 0, nx: 1, nz: 0, len: d },
  }
  // Glass along its stretches (stopping at any column or wall on its sides, sitting on a half wall or a toilet's box) in
  // slim frames, with posts where it ends; the door in the longest stretch of the first side with room for one, down to
  // the floor (see model/shower), shut, opening when clicked.
  const door = doorRun(runs)
  const posts = new Set<string>()
  for (const run of runs) {
    const { x, z, nx, nz } = at[run.side]
    const along = nz !== 0
    // A point `inset` in from this side, u along it (from -len/2).
    const pos = (u: number, inset: number) => (along ? { x: u, z: z + nz * inset } : { x: x + nx * inset, z: u })
    // A thing from u0 to u1 along this side, `inset` in from its edge: on the shower, or on a door.
    const put = (u0: number, u1: number, inset: number, y: number, hh: number, t: number, mat: Mat, on: THREE.Object3D = g) => {
      const p = pos((u0 + u1) / 2, inset)
      const l = u1 - u0
      on.add(box(along ? l : t, hh, along ? t : l, p.x, y, p.z, mat))
    }
    const { u0, u1 } = run
    // Where it meets glass round a corner: from (and to) where the two lines cross, one post there.
    const [ta, tb] = cornerTrim(run, runs, w, d)
    const a = u0 + (ta ?? 0)
    const b = u1 - (tb ?? 0)
    // Its own half walls, where its fixed glass stands on them (see model/shower): finished like the room's walls (see
    // buildScene), with a stone shelf as a toilet's box has.
    const mine = walls.filter((s) => s.side === run.side && s.u1 > u0 && s.u0 < u1)
    const crown = halfWall + LEDGE_SHELF
    for (const s of mine) {
      put(s.u0, s.u1, HALF_WALL_THICKNESS / 2, 0, halfWall, HALF_WALL_THICKNESS, k.q(COLORS.wall))
      // Its shelf a little proud of it all round; on a side one, a hair under the front's or back's it runs into.
      put(s.u0 - 1, s.u1 + 1, HALF_WALL_THICKNESS / 2, halfWall, LEDGE_SHELF - (along ? 0.15 : 0.2), HALF_WALL_THICKNESS + 2, k.q(LEDGE_STONE, 'satin'))
    }
    // Whether a point along it is over one of them.
    const onWall = (u: number) => mine.some((s) => u > s.u0 - HALF_WALL_THICKNESS && u < s.u1 + 1)
    // On a half wall or a toilet's box, sitting on it (along a half wall's middle); else on the tray.
    const foot = run.base ?? tray
    const inset = run.inset ?? (mine.length ? HALF_WALL_THICKNESS / 2 : 1)
    // Its door's stretch: the fixed glass, the door (or the open way in) from d0 to d1, and fixed glass past it; worked
    // out from the end its fixed glass starts at (its far end, if that's chosen: `m` turns it round into place).
    const len = u1 - u0
    const parts = run === door ? wayIn(fit, len, doors) : undefined
    const flip = !!parts && !!fit.fixedAtEnd
    const m = (u: number) => (flip ? u0 + u1 - u : u)
    // From p0 to p1, so worked out, in place.
    const span = (p0: number, p1: number): [number, number] => (flip ? [m(p1), m(p0)] : [p0, p1])
    const va = flip ? m(b) : a
    const vb = flip ? m(a) : b
    const d0 = u0 + (parts?.fixed ?? 0)
    const d1 = d0 + (parts?.door ?? 0)
    const rest = parts?.rest ?? 0
    // A walk-in's way in: open, with no rail over it (or post at its end, unless there's glass past it).
    const walkIn = run === door && doors === 'walk-in'
    if (walkIn) {
      put(...span(va, d0), inset, top - 2, 2, 2, metal)
      if (rest) put(...span(d1, vb), inset, top - 2, 2, 2, metal)
    } else put(a, b, inset, top - 2, 2, 2, metal)
    const ends = [ta === undefined ? u0 + 1 : a, tb === undefined ? u1 - 1 : b]
    for (const u of walkIn && !rest ? [flip ? ends[1] : ends[0]] : ends) {
      const p = pos(u, inset)
      const key = `${Math.round(p.x)},${Math.round(p.z)}`
      if (posts.has(key)) continue
      posts.add(key)
      const from = onWall(u) ? crown : foot
      g.add(box(2, top - from, 2, p.x, from, p.z, metal))
    }
    if (!parts) {
      put(a, b, inset, foot, top - foot, 0.8, glass)
      continue
    }
    // The fixed glass either side of the way in, from p0 to p1 up to y1: on its half wall, or on the tray.
    const pane = (p0: number, p1: number, y1: number, ins = inset) => {
      const [q0, q1] = span(p0, p1)
      const y0 = onWall((q0 + q1) / 2) ? crown : tray
      put(q0, q1, ins, y0, y1 - y0, 0.8, glass)
    }
    if (walkIn) {
      // A fixed panel from the wall; held, if it's chosen, by a bar from its free top corner across to the wall behind
      // it or up to the ceiling.
      pane(va, d0, top - 2)
      if (rest) pane(d1, vb, top - 2)
      if (fit.brace === 'wall' && !fit.toCeiling) {
        const across = along ? d : w
        const p = pos(m(d0 - 2), inset + (across - inset) / 2)
        g.add(box(along ? 1.4 : across - inset, 1.4, along ? across - inset : 1.4, p.x, top - 8, p.z, chrome))
      } else if (fit.brace === 'ceiling' && ceilingH - top > 2) {
        const p = pos(m(d0 - 2), inset)
        g.add(cylinder(0.7, ceilingH - top, p.x, top, p.z, chrome))
      }
      continue
    }
    // Up to the ceiling: a bar along the top of the door, and fixed glass over it.
    if (top > h + 4) {
      put(a, b, inset, h - 2, 2, 2.4, metal)
      put(a, b, inset, h, top - h - 2, 0.8, glass)
    }
    if (doors === 'sliding') {
      // Fixed panes on the inner track (on the half wall, if there's one), and one on the outer with rollers and a long
      // bar to pull, sliding over the one before it (outside the half wall's shelf, on a track of its own).
      const ov = slideOverlap(len, d0 - u0)
      const fixedIn = mine.length ? inset : 2.2
      const slideIn = mine.length ? -2.5 : 0.2
      if (mine.length) put(a, b, slideIn, h - 2, 2, 2, metal)
      pane(va, d0, h - 4, fixedIn)
      if (rest) pane(d1, vb, h - 4, fixedIn)
      const s0 = d0 - ov
      const s1 = rest ? d1 + ov : d1
      const panel = new THREE.Group()
      put(...span(s0, s1), slideIn, tray, h - tray - 4, 0.8, glass, panel)
      for (const u of [s0 + 8, s1 - 8]) put(...span(u - 2, u + 2), slideIn, h - 7, 4, 2, chrome, panel)
      put(...span(s0 + 4, s0 + 5.5), slideIn - 1.8, 70, 60, 2, chrome, panel)
      // Open, the way in clear, as far as the track goes: toward the fixed glass's end.
      const slide = Math.min(s1 - d0, s0 - u0)
      panel.userData.door = { slide: flip ? slide : -slide, slideAxis: along ? 'x' : 'z', startOpen: false } satisfies DoorPart
      g.add(panel)
    } else {
      // The door hinged with clamps at one end (on the fixed glass beside it, or at its far end: the glass there, a
      // post or the wall), swinging out of the shower or into it; a pull by its free edge (on both faces, swinging in).
      const hinge = fit.hingeFar ? d1 : d0
      const free = fit.hingeFar ? d0 : d1
      const s = fit.hingeFar ? -1 : 1
      pane(va, d0 - 0.4, h - 2)
      if (rest) pane(d1 + 0.4, vb, h - 2)
      for (const y of [onWall(m(hinge - s * 2)) ? crown + 12 : 30, h - 45]) put(...span(hinge - 3, hinge + 3), inset, y, 8, 2.4, chrome)
      const leaf = new THREE.Group()
      put(...span(d0 + 0.4, d1 - 0.4), inset, tray + 1, h - tray - 4, 0.8, glass, leaf)
      const pull = free - s * 8.3
      for (const side of fit.swingIn ? [-1, 1] : [-1]) put(...span(pull - 0.7, pull + 0.7), inset + side * 2.4, 80, 30, 2.5, chrome, leaf)
      const dir = flip ? -s : s
      const way = along ? { x: dir, z: 0 } : { x: 0, z: dir }
      g.add(turning(leaf, pos(m(hinge), inset), swingOut(way, fit.swingIn ? { x: nx, z: nz } : { x: -nx, z: -nz }, 80)))
    }
  }
  // The head where it's been put, its mixer, body jets and hand shower.
  showerHead(g, k, chrome, head, w, d, h, ceilingH, columns, fittings)
  return g
}

/** A curved corner shower: walls on the back and left, a quarter-round glass front with sliding or hinged doors. */
function quadrantShower(
  k: Kit,
  w: number,
  d: number,
  h: number,
  glass: Mat,
  doors: 'hinged' | 'sliding',
  head: HeadPlace,
  ceilingH: number,
  fittings: Fittings = {},
) {
  const g = new THREE.Group()
  const tray = 5
  const shape = new THREE.Shape()
  shape.moveTo(0, 0)
  shape.lineTo(w, 0)
  shape.absellipse(0, 0, w, d, 0, Math.PI / 2, false)
  shape.lineTo(0, 0)
  const trayGeo = new THREE.ExtrudeGeometry(shape, { depth: tray, bevelEnabled: false, curveSegments: 24 })
  trayGeo.rotateX(Math.PI / 2)
  trayGeo.translate(-w / 2, tray, -d / 2)
  g.add(mesh(trayGeo, k.q(COLORS.ceramic, 'gloss')))
  g.add(cylinder(4, 0.3, -w / 2 + w * 0.35, tray, -d / 2 + d * 0.35, k.q(COLORS.metal, 'metal')))
  const metal = k.q(COLORS.metal, 'metal')
  const chrome = k.q(COLORS.chrome, 'chrome')
  // Curved glass and its rails: a quarter of a cylinder around the corner, stretched to the tray.
  const curve = (height: number, y: number, mat: Mat, inset: number, from = 0, to = Math.PI / 2) => {
    const m = mesh(new THREE.CylinderGeometry(1, 1, height, 32, 1, true, from, to - from), mat)
    m.scale.set(w - inset, 1, d - inset)
    m.position.set(-w / 2, y + height / 2, -d / 2)
    return m
  }
  // A point on the curve at angle a (from the right end), `out` beyond the glass.
  const on = (a: number, out = 1) => ({ x: -w / 2 + (w + out) * Math.sin(a), z: -d / 2 + (d + out) * Math.cos(a) })
  g.add(box(2.5, h - tray, 2.5, w / 2 - 1.25, tray, -d / 2 + 1.25, metal))
  g.add(box(2.5, h - tray, 2.5, -w / 2 + 1.25, tray, d / 2 - 1.25, metal))
  const mid = Math.PI / 4
  const corner = { x: -w / 2, z: -d / 2 }
  if (doors === 'hinged') {
    // Two curved doors hinged on the end posts, meeting in the middle, each swinging out (shut to start with).
    for (const [from, to, hinge, pull] of [
      [0.03, mid - 0.01, 0.03, mid - 0.05],
      [mid + 0.01, Math.PI / 2 - 0.03, Math.PI / 2 - 0.03, mid + 0.05],
    ]) {
      const leaf = new THREE.Group()
      leaf.add(curve(h - tray - 4, tray + 2, glass, 1.5, from, to))
      const p = on(pull, 1.5)
      leaf.add(box(1.4, 26, 1.4, p.x, 85, p.z, chrome))
      const at = on(hinge, -1.5)
      const m = on((from + to) / 2, -1.5)
      g.add(turning(leaf, at, swingOut({ x: m.x - at.x, z: m.z - at.z }, { x: at.x - corner.x, z: at.z - corner.z }, 75)))
    }
    for (const a of [0.06, Math.PI / 2 - 0.06]) {
      for (const y of [30, h - 45]) {
        const p = on(a, 0)
        g.add(box(3, 8, 3, p.x, y, p.z, chrome))
      }
    }
  } else {
    // Fixed panels at the ends, and two doors on the inner track meeting in the middle, each sliding round behind its
    // panel to open (shut to start with).
    const end = 0.4
    g.add(curve(h - tray - 4, tray + 2, glass, 1.5, 0.02, end))
    g.add(curve(h - tray - 4, tray + 2, glass, 1.5, Math.PI / 2 - end, Math.PI / 2 - 0.02))
    g.add(curve(2.5, tray, metal, 1))
    g.add(curve(2.5, h - 2.5, metal, 1))
    for (const [from, to, pull, s] of [
      [end - 0.04, mid + 0.01, mid - 0.12, -1],
      [mid - 0.01, Math.PI / 2 - end + 0.04, mid + 0.12, 1],
    ]) {
      const panel = new THREE.Group()
      panel.add(curve(h - tray - 6, tray + 3, glass, 4.5, from, to))
      const p = on(pull, -3)
      panel.add(box(1.4, 30, 1.4, p.x, 90, p.z, chrome))
      g.add(turning(panel, corner, s * (mid - end - 0.02)))
    }
  }
  // The head where it's been put (from the ceiling: inside the quarter, see headOf), its mixer and the rest on its walls.
  showerHead(g, k, chrome, head, w, d, h, ceilingH, [], fittings)
  return g
}

/**
 * A panel of fabric hanging in folds from x0 to x1 (z its middle), from just off the floor up to `top`: the same
 * fabric for its width, so it folds deeper when gathered.
 */
function drape(x0: number, x1: number, z: number, top: number, fabric: number, mat: Mat) {
  const w = Math.max(2, Math.abs(x1 - x0))
  const n = Math.max(2, Math.round(fabric / 14))
  const amp = drapeAmp(fabric, w)
  const h = top - 1.5
  const geo = new THREE.PlaneGeometry(w, h, n * 6, 1)
  const pos = geo.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const u = (pos.getX(i) + w / 2) / w
    pos.setZ(i, amp * Math.sin(u * n * Math.PI * 2))
  }
  geo.computeVertexNormals()
  const m = mesh(geo, mat)
  m.position.set((x0 + x1) / 2, 1.5 + h / 2, z)
  return m
}

/**
 * A vertical gradient, bright at the top and fading down: a strip light's wash on what it lights (walls, ceilings
 * and curtains), as a color map or an emissive one.
 */
let washTexture: THREE.Texture | null = null
export function washMap() {
  if (washTexture) return washTexture
  const c = document.createElement('canvas')
  c.width = 2
  c.height = 128
  const ctx = c.getContext('2d')!
  const grad = ctx.createLinearGradient(0, 0, 0, 128)
  grad.addColorStop(0, 'rgb(255,255,255)')
  grad.addColorStop(0.12, 'rgb(190,190,190)')
  grad.addColorStop(0.4, 'rgb(70,70,70)')
  grad.addColorStop(1, 'rgb(0,0,0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 2, 128)
  washTexture = new THREE.CanvasTexture(c)
  washTexture.colorSpace = THREE.SRGBColorSpace
  return washTexture
}

/** Curtains lit from a curtain pocket above: the light's color, and who to tell about the glowing fabric. */
export interface CurtainWash {
  color: THREE.Color
  add: (m: THREE.MeshStandardMaterial) => void
}

/**
 * Curtains on tracks near the ceiling, a layer on each: from the window out, a sheer, a blackout and a curtain, two
 * panels each, or one across for curtains that open to one side. Their panels gather toward the ends as they open
 * (see poseDoor); a sheer stays drawn unless it's alone. Lit from a curtain pocket, the fabric glows from the top.
 */
function curtain(k: Kit, sym: PlanSymbol, w: number, d: number, top: number, wash?: CurtainWash) {
  const g = new THREE.Group()
  const color = frameOf(sym)?.hex ?? '#d9cfbf'
  const layers = curtainLayers(sym)
  const designed = sym.open ?? 0.7
  const openTo = designed > 0.05 ? designed : 0.8
  const step = Math.max(4, (d - 4) / layers.length)
  layers.forEach((l, i) => {
    const z = -d / 2 + 3 + step * (i + 0.5)
    g.add(box(w, 2.5, 2.5, 0, top - 2.5, z, k.q('#d4d4d8', 'metal')))
    let mat = l === 'sheer' ? k.sheer(i === layers.length - 1 && layers.length === 1 ? color : '#f8f6f1', 0.34) : k.q(l === 'blackout' && layers.includes('curtain') ? '#8b8378' : color, 'cloth')
    if (wash) {
      const lit = (mat as THREE.MeshStandardMaterial).clone()
      lit.emissive = wash.color.clone()
      lit.emissiveMap = washMap()
      lit.emissiveIntensity = 0
      wash.add(lit)
      mat = lit
    }
    const moves = l !== 'sheer' || layers.length === 1
    for (const { end, span } of curtainPanels(sym, w)) {
      // Built shut, hanging from its end of the track toward the other; the part gathers it toward its end.
      const part = new THREE.Group()
      part.position.set((end * w) / 2, 0, z)
      part.add(drape(0, -end * span, 0, top - 3, span * 2, mat))
      if (moves) part.userData.door = { gather: { span, fabric: span * 2, openTo }, startOpen: !startsShut(sym) } satisfies DoorPart
      g.add(part)
    }
  })
  return g
}

/** A roller blind: a cassette at the top and the fabric let down as far as it's not rolled up. */
function blind(k: Kit, sym: PlanSymbol, w: number, d: number, h: number, top: number) {
  const g = new THREE.Group()
  const color = frameOf(sym)?.hex ?? '#f4f4f2'
  const z = -d / 2 + d / 2
  g.add(rbox(w, 7, Math.min(d, 8), 1, 0, top - 7, z, k.q('#e7e5e4', 'satin')))
  // Built let all the way down; rolling it up shortens the fabric from the top and lifts the bar (see poseDoor).
  const full = Math.max(2, Math.min(h, top - 8))
  const designed = sym.open ?? 0
  const roll = { full, openTo: designed > 0.05 ? designed : 0.9 }
  const startOpen = !startsShut(sym)
  const mat = sym.fabric === 'blackout' ? k.q(color, 'cloth') : k.sheer(color, 0.8)
  const fabric = new THREE.Group()
  fabric.position.y = top - 7
  fabric.add(box(w - 3, full, 0.3, 0, -full, z + 1, mat))
  fabric.userData.door = { roll, startOpen } satisfies DoorPart
  g.add(fabric)
  const bar = new THREE.Group()
  bar.add(box(w - 3, 2.2, 1.6, 0, top - 7 - full - 2.2, z + 1, k.q('#d4d4d8', 'metal')))
  bar.userData.door = { roll: { ...roll, bar: true }, startOpen } satisfies DoorPart
  g.add(bar)
  return g
}

/**
 * A wall standing on its own: up to the ceiling or lower, painted (or plain, to be finished like its room's walls: see
 * buildScene); lower, maybe with a stone shelf on top as a toilet's box has, and glass in a slim black frame from its
 * top up to the ceiling.
 */
function partition(k: Kit, sym: PlanSymbol, w: number, d: number, floorH: number, ceilingH: number) {
  const g = new THREE.Group()
  const top = partitionTop(sym, floorH)
  const crown = partitionCrown(sym, floorH)
  const paint = sym.frame ? (frameOf(sym)?.hex ?? COLORS.wall) : COLORS.wall
  g.add(box(w, top, d, 0, 0, 0, k.q(paint)))
  // Its shelf, a little proud of its faces; a hair under a toilet's next to it, where the two meet.
  if (crown > top) g.add(rbox(w, crown - top - 0.15, d + 2, 0.5, 0, top, 0, k.q(LEDGE_STONE, 'satin')))
  if (sym.partial && sym.glassTop && ceilingH - crown > 5) {
    const gh = ceilingH - crown
    const black = k.q('#1f1f22', 'metal')
    g.add(box(w - 2, gh, 0.8, 0, crown, 0, k.glass()))
    for (const y of [crown, ceilingH - 2.5]) g.add(box(w, 2.5, 3, 0, y, 0, black))
    for (const s of [-1, 1]) g.add(box(2.5, gh, 3, s * (w / 2 - 1.25), crown, 0, black))
  }
  return g
}

/** A column built into a wall, floor to ceiling, with skirting along its three exposed faces. */
function wallPost(k: Kit, w: number, d: number, floorH: number) {
  const g = new THREE.Group()
  g.add(box(w, floorH, d, 0, 0, 0, k.q(COLORS.wall)))
  const skirt = k.q(COLORS.white, 'satin')
  // Its skirting (left off when its wall's tiles come down to the floor; see buildScene).
  const skirts = [box(w + 2.4, 8, 1.2, 0, 0, d / 2 + 0.6, skirt), ...[-1, 1].map((s) => box(1.2, 8, d, s * (w / 2 + 0.6), 0, 0, skirt))]
  for (const s of skirts) g.add(Object.assign(s, { userData: { skirt: true } }))
  return g
}

/**
 * Niches in an alcove: the space built up round them, from the floor and down from the ceiling (or just a slab under
 * and over each), plain here (finished like the walls in buildScene); each open back to the wall, under the ceiling,
 * maybe with a stone sill and a glass shelf across it.
 */
function alcoveNiche(k: Kit, sym: PlanSymbol, w: number, d: number, ceilingH: number) {
  const g = new THREE.Group()
  const body = k.q(WALL_WHITE, 'satin')
  for (const [y0, y1] of alcoveSolids(sym, ceilingH)) g.add(box(w, y1 - y0, d, 0, y0, 0, body))
  for (const [a, b] of alcoveOpenings(sym, ceilingH)) {
    // Its sill in stone, a little proud of the front, if it's chosen.
    if (stoneSill(sym)) g.add(box(w, 2, d + 1.5, 0, a - 2, 0.75, k.top()))
    if (sym.shelf) g.add(box(w - 0.6, 0.8, d - 1.2, 0, (a + b) / 2, 0.6, k.glass()))
  }
  return g
}

/** A shower niche's own parts (the recess itself is cut into the wall): a stone sill, and a glass shelf if it has one. */
function showerNiche(k: Kit, sym: PlanSymbol, w: number, h: number, wallT: number) {
  const g = new THREE.Group()
  const r = nicheDepth(wallT)
  // A stone sill (a shower niche's, unless it's been taken off, sloping the water out), else just the wall's.
  if (stoneSill(sym)) g.add(box(w + 1, 1.5, r + 1.5, 0, -1.2, wallT / 2 - r / 2 + 0.75, k.top()))
  if (sym.shelf) g.add(box(w - 0.6, 0.8, r - 0.6, 0, h / 2, wallT / 2 - r / 2, k.glass()))
  return g
}

/**
 * A shower bench: built of blocks against the wall up to a stone top, or a seat across a corner (its back and left side
 * against the walls), either from the floor or floating on the wall; or teak slats on a frame folded down off the
 * wall. The blocks are plain here; they're finished like the wall they're against when it has a finish (see buildScene).
 */
function showerBench(k: Kit, sym: PlanSymbol, w: number, d: number, h: number) {
  const g = new THREE.Group()
  const style = styleOf(sym)
  const body = k.q(WALL_WHITE, 'satin')
  if (style === 'fold-down') {
    const chrome = k.q(COLORS.chrome, 'chrome')
    const teak = k.q('#9a6a3e', 'satin')
    g.add(box(w - 6, 5, 1.5, 0, h - 22, -d / 2 + 0.75, chrome)) // the wall plate it hinges on
    for (const s of [-1, 1]) {
      const x = s * (w / 2 - 4)
      g.add(box(2, 2.5, d - 2, x, h - 5, 1, chrome)) // the arms under the slats
      // A stay from the wall up to each arm.
      const run = d * 0.6
      const rise = 15
      const stay = mesh(new THREE.BoxGeometry(1.2, Math.hypot(run, rise), 1.2), chrome)
      stay.position.set(x, h - 5 - rise / 2, -d / 2 + run / 2)
      stay.rotation.x = Math.atan2(run, rise)
      g.add(stay)
    }
    const n = Math.max(3, Math.round(d / 6))
    const slat = (d - 2) / n
    for (let i = 0; i < n; i++) g.add(rbox(w, 2.5, slat - 0.8, 0.5, 0, h - 2.5, -d / 2 + 1 + slat * (i + 0.5), teak))
    return g
  }
  const top = k.top()
  const under = h - BENCH_TOP
  const y0 = sym.floating ? under - FLOATING_BENCH : 0
  if (style === 'corner') {
    // A triangle in the corner (seen from above: x across, -z back), drawn as a shape on its side and stood up.
    const tri = (grow: number) =>
      new THREE.Shape([new THREE.Vector2(-w / 2, d / 2), new THREE.Vector2(w / 2 + grow, d / 2), new THREE.Vector2(-w / 2, -d / 2 - grow)])
    const solid = (shape: THREE.Shape, depth: number, y: number, mat: Mat) => {
      const m = mesh(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }), mat)
      m.rotation.x = -Math.PI / 2
      m.position.y = y
      return m
    }
    g.add(solid(tri(0), under - y0, y0, body))
    g.add(solid(tri(1.5), BENCH_TOP, under, top))
    return g
  }
  g.add(box(w, under - y0, d, 0, y0, 0, body))
  // The top, a little proud of the front.
  g.add(rbox(w, BENCH_TOP, d + 1.5, 0.4, 0, under, 0.75, top))
  return g
}

/** A towel rail: two posts from the wall and the bar, a towel folded over it. */
function towelRail(k: Kit, sym: PlanSymbol, w: number, d: number, h: number) {
  const g = new THREE.Group()
  const chrome = k.q(COLORS.chrome, 'chrome')
  const y = h / 2
  for (const s of [-1, 1]) {
    g.add(cylinder(2.2, 0.8, s * (w / 2 - 3), y, -d / 2 + 0.4, chrome))
    g.add(box(1.4, 1.4, d - 2, s * (w / 2 - 3), y - 0.7, -d / 2 + (d - 2) / 2, chrome))
  }
  const bar = mesh(new THREE.CylinderGeometry(1, 1, w - 2, 16), chrome)
  bar.rotation.z = Math.PI / 2
  bar.position.set(0, y, d / 2 - 2)
  g.add(bar)
  if (sym.towel !== false) {
    const towel = k.q(frameOf(sym)?.hex ?? '#f4f2ee', 'cloth')
    const tw = Math.min(w - 12, 70)
    const roll = mesh(new THREE.CylinderGeometry(2.2, 2.2, tw, 14), towel)
    roll.rotation.z = Math.PI / 2
    roll.position.set(0, y, d / 2 - 2)
    g.add(roll)
    for (const z of [-2.1, 2.1]) g.add(rbox(tw, 42, 1.2, 0.5, 0, y - 42, d / 2 - 2 + z, towel))
  }
  return g
}

/** A heated towel rail: a ladder of chrome rungs between two uprights, standing off the wall, a towel over it. */
function towelRadiator(k: Kit, sym: PlanSymbol, w: number, d: number, h: number) {
  const g = new THREE.Group()
  const chrome = k.q(COLORS.chrome, 'chrome')
  const z = d / 2 - 3
  for (const s of [-1, 1]) {
    g.add(cylinder(1.6, h, s * (w / 2 - 2), 0, z, chrome))
    for (const y of [h * 0.12, h * 0.88]) g.add(box(1.2, 1.2, d - 3, s * (w / 2 - 2), y, -d / 2 + (d - 3) / 2, chrome))
  }
  const n = Math.max(4, Math.round(h / 8))
  for (let i = 0; i < n; i++) {
    const rung = mesh(new THREE.CylinderGeometry(1.1, 1.1, w - 4, 12), chrome)
    rung.rotation.z = Math.PI / 2
    rung.position.set(0, 4 + ((h - 8) * i) / (n - 1), z)
    g.add(rung)
  }
  if (sym.towel !== false) {
    const towel = k.q(frameOf(sym)?.hex ?? '#f4f2ee', 'cloth')
    const tw = w - 8
    const top = h * 0.72
    for (const dz of [-2, 2.4]) g.add(rbox(tw, 34, 1.2, 0.5, 0, top - 34, z + dz, towel))
    const fold = mesh(new THREE.CylinderGeometry(2.3, 2.3, tw, 14), towel)
    fold.rotation.z = Math.PI / 2
    fold.position.set(0, top, z + 0.2)
    g.add(fold)
  }
  return g
}

/** A kitchen upper cabinet: solid doors with pulls along their bottom, or glass doors or open shelves with crockery. */
function wallCabinet(k: Kit, sym: PlanSymbol, w: number, d: number, h: number) {
  if (sym.corner) return cornerWallCabinet(k, sym, w, d, h)
  const g = new THREE.Group()
  const color = frameOf(sym)?.hex ?? '#f4f3ef'
  const body = k.q(color, ['#c19a6b', '#6e4b33'].includes(color.toLowerCase()) ? 'wood' : 'satin')
  const t = 1.8
  const n = Math.max(1, Math.round(w / 50))
  const dw = w / n
  if (!sym.fronts) {
    g.add(rbox(w, h, d - 2, 0.5, 0, 0, -1, body))
    for (let i = 0; i < n; i++) front(k, g, dw - 0.6, h - 0.6, -w / 2 + dw * (i + 0.5), 0.3, d / 2 - 1, color, 'bar', 'bottom')
    return g
  }
  // Back, sides, top and bottom, shelves of cups, glasses and jars.
  g.add(box(w, h, t, 0, 0, -d / 2 + t / 2, body))
  for (const s of [-1, 1]) g.add(box(t, h, d - 2, s * (w / 2 - t / 2), 0, -1, body))
  for (const y of [0, h - t]) g.add(box(w, t, d - 2, 0, y, -1, body))
  const rand = random(sym.id)
  const levels = Math.max(1, Math.round((h - 2 * t) / 30))
  const gap = (h - 2 * t) / levels
  for (let i = 0; i < levels; i++) {
    const y = t + i * gap
    if (i > 0) g.add(box(w - 2 * t, t, d - 4, 0, y - t, -1.5, body))
    cupsAndJars(k, g, rand, -w / 2 + t + 2, w / 2 - t - 12, y, -1.5)
  }
  if (sym.fronts === 'glass') {
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + dw * (i + 0.5)
      const fw = dw - 0.6
      const z = d / 2 - 1
      for (const s of [-1, 1]) g.add(box(4, h - 0.6, 1.8, x + s * (fw / 2 - 2), 0.3, z, body))
      for (const y of [0.3, h - 4.3]) g.add(box(fw - 8, 4, 1.8, x, y, z, body))
      g.add(box(fw - 8, h - 8.6, 0.4, x, 4.3, z, k.glass()))
      g.add(box(Math.min(fw * 0.5, 30), 1.2, 1.4, x, 5, z + 1.6, k.q(COLORS.chrome, 'chrome')))
    }
  }
  return g
}

/**
 * An upper cabinet into a corner, an L as the corner base unit is: `w` along the wall at its back and `d` along the one
 * at its left, each side `a` deep; its doors on the two faces into the room (glass ones; or none, open shelves with
 * what's kept on them).
 */
function cornerWallCabinet(k: Kit, sym: PlanSymbol, w: number, d: number, h: number) {
  const g = new THREE.Group()
  const color = frameOf(sym)?.hex ?? '#f4f3ef'
  const body = k.q(color, woodFinish(color) ? 'wood' : 'satin')
  const t = 1.8
  const a = upperArm(w, d)
  const L = -w / 2
  const B = -d / 2
  // Its two sides, to their faces (the doors on them): along the back, from its left; down the left, from its back.
  const back = { x0: L, x1: w / 2, z0: B, z1: B + a - 2 }
  const left = { x0: L, x1: L + a - 2, z0: B + a - 2, z1: d / 2 }
  const block = (b: typeof back, y: number, bh: number) => box(b.x1 - b.x0, bh, b.z1 - b.z0, (b.x0 + b.x1) / 2, y, (b.z0 + b.z1) / 2, body)
  if (!sym.fronts) {
    g.add(block(back, 0, h))
    g.add(block(left, 0, h))
  } else {
    // Open inside: on the walls, its ends, a bottom and top, and shelves between.
    g.add(box(w, h, t, 0, 0, B + t / 2, body))
    g.add(box(t, h, d - t, L + t / 2, 0, B + t + (d - t) / 2, body))
    g.add(box(t, h, a - 2, w / 2 - t / 2, 0, B + (a - 2) / 2, body))
    g.add(box(a - 2, h, t, L + (a - 2) / 2, 0, d / 2 - t / 2, body))
    const levels = Math.max(1, Math.round((h - 2 * t) / 30))
    const gap = (h - 2 * t) / levels
    const rand = random(sym.id)
    for (let i = 0; i <= levels; i++) {
      const y = i === levels ? h - t : i * gap
      g.add(block(back, y, t))
      g.add(block(left, y, t))
      if (i < levels) cupsAndJars(k, g, rand, L + a + 2, w / 2 - t - 12, y + t, B + (a - 2) / 2)
    }
  }
  /** Doors (solid or glass) along one face, `len` long, its middle at x, its face at z: about 50 cm each. */
  const doors = (parent: THREE.Group, len: number, x: number, z: number) => {
    if (sym.fronts === 'open') return
    const n = Math.max(1, Math.round(len / 50))
    const dw = len / n
    for (let i = 0; i < n; i++) {
      const cx = x - len / 2 + dw * (i + 0.5)
      const fw = dw - 0.6
      if (!sym.fronts) {
        front(k, parent, fw, h - 0.6, cx, 0.3, z + 0.9, color, 'bar', 'bottom')
        continue
      }
      for (const s of [-1, 1]) parent.add(box(4, h - 0.6, 1.8, cx + s * (fw / 2 - 2), 0.3, z + 0.9, body))
      for (const y of [0.3, h - 4.3]) parent.add(box(fw - 8, 4, 1.8, cx, y, z + 0.9, body))
      parent.add(box(fw - 8, h - 8.6, 0.4, cx, 4.3, z + 0.9, k.glass()))
      parent.add(box(Math.min(fw * 0.5, 30), 1.2, 1.4, cx, 5, z + 2.5, k.q(COLORS.chrome, 'chrome')))
    }
  }
  doors(g, w / 2 - left.x1, (left.x1 + w / 2) / 2, back.z1)
  // Down the left, turned to face the room (its +z the room's +x).
  const side = new THREE.Group()
  side.rotation.y = Math.PI / 2
  side.position.set(left.x1, 0, (back.z1 + 1.8 + d / 2) / 2)
  doors(side, d / 2 - back.z1 - 1.8, 0, 0)
  g.add(side)
  return g
}

/** A box tapering from w × d at its bottom to tw × td at its top, h up from y, the top's middle at z = tz. */
function frustum(w: number, d: number, tw: number, td: number, h: number, tz: number, y: number, mat: THREE.Material) {
  const geo = new THREE.BoxGeometry(1, 1, 1)
  const p = geo.attributes.position
  for (let i = 0; i < p.count; i++) {
    const top = p.getY(i) > 0
    p.setXYZ(i, p.getX(i) * (top ? tw : w), top ? h : 0, top ? tz + p.getZ(i) * td : p.getZ(i) * d)
  }
  geo.computeVertexNormals()
  return mesh(geo, mat).translateY(y)
}

/**
 * A range hood, its bottom at the item's elevation, in one of HOOD_STYLES: its chimney goes on up to the ceiling,
 * `above` cm over its top, unless it's built in under a cabinet. Grease filters underneath.
 */
function rangeHood(k: Kit, sym: PlanSymbol, w: number, d: number, h: number, above: number) {
  const g = new THREE.Group()
  const color = frameOf(sym)?.hex ?? '#c9ccd0'
  const body = k.q(color, color.toLowerCase() === '#c9ccd0' ? 'metal' : 'satin')
  const style = styleOf(sym)
  const cw = Math.min(w * 0.35, 30)
  const cd = Math.min(d * 0.55, 26)
  const cz = style === 'island' ? 0 : -d / 2 + cd / 2
  g.add(box(w - 6, 0.4, d - 6, 0, -0.2, 0, k.q('#52525b', 'metal'))) // filters
  switch (style) {
    case 'built-in':
      g.add(rbox(w, h, d, 0.5, 0, 0, 0, body))
      g.add(box(w - 2, 3.5, 1.2, 0, 0.3, d / 2 + 0.4, k.q('#a1a1aa', 'metal'))) // pull-out visor
      return g
    case 'box':
      g.add(rbox(w, h, d, 0.5, 0, 0, 0, body))
      break
    case 'glass': {
      // A slim steel base, the motor housing at the back, a glass canopy sloping up from the front to it.
      g.add(rbox(w, 5, d, 0.5, 0, 0, 0, body))
      g.add(box(cw + 6, h - 5, cd, 0, 5, cz, body))
      const run = d - cd
      const rise = h - 5
      const glass = mesh(new THREE.BoxGeometry(w - 2, Math.hypot(run, rise), 0.8), k.glass())
      glass.position.set(0, 5 + rise / 2, d / 2 - run / 2)
      glass.rotation.x = -Math.atan2(run, rise)
      g.add(glass)
      break
    }
    case 'mantel': {
      // A painted canopy with a lip and a cornice, a chimney breast above it.
      const bw = w * 0.72
      const bd = d * 0.62
      const bz = -d / 2 + bd / 2
      g.add(rbox(w + 2, 8, d + 1, 0.8, 0, 0, 0.5, body))
      g.add(frustum(w, d, bw, bd, h - 14, bz, 8, body))
      g.add(rbox(bw + 4, 6, bd + 2.5, 0.8, 0, h - 6, bz + 1.25, body))
      if (above > 1) g.add(box(bw, above, bd, 0, h, bz, body))
      return g
    }
    default:
      // Pyramid, against the wall or over an island: a lip, then sloping up to the chimney.
      g.add(box(w, 5, d, 0, 0, 0, body))
      g.add(frustum(w, d, cw, cd, h - 5, cz, 5, body))
  }
  if (above > 1) g.add(box(cw, above, cd, 0, h, cz, body))
  return g
}

function plant(k: Kit, sym: PlanSymbol, w: number, h: number) {
  const g = new THREE.Group()
  const rand = random(sym.id)
  const pr = w * 0.28
  const potH = Math.min(38, Math.max(18, h * 0.3))
  g.add(lathe([[0.1, 0], [pr * 0.75, 0], [pr, potH * 0.92], [pr * 1.1, potH], [pr * 0.96, potH], [pr * 0.9, potH - 1], [0.1, potH - 1]], 0, 0, 0, k.q(COLORS.pot, 'satin')))
  g.add(cylinder(pr * 0.9, 0.5, 0, potH - 2.5, 0, k.q(COLORS.soil, 'fabric')))
  const leaf = () => k.q(COLORS.leaves[Math.floor(rand() * COLORS.leaves.length)], 'leaf')
  if (h > 110) {
    // Small tree: a trunk and a crown of leaf clusters.
    const crown = h * 0.72
    g.add(cylinder(1.6, crown - potH, 0, potH - 2, 0, k.q(COLORS.woodDark, 'wood'), 1, 2.2, 8))
    for (let i = 0; i < 7; i++) {
      const a = rand() * Math.PI * 2
      const r = w * (0.08 + rand() * 0.22)
      g.add(blob(w * (0.2 + rand() * 0.14), Math.cos(a) * r, crown + (rand() - 0.3) * (h - crown) * 0.9, Math.sin(a) * r, leaf(), 1.15))
    }
  } else {
    for (let i = 0; i < 7; i++) {
      const a = rand() * Math.PI * 2
      const r = w * (0.05 + rand() * 0.2)
      const top = Math.max(potH + 8, h - w * 0.2)
      g.add(blob(w * (0.16 + rand() * 0.12), Math.cos(a) * r, potH + 4 + rand() * (top - potH - 4), Math.sin(a) * r, leaf(), 1.2))
    }
  }
  return g
}

function stairs(k: Kit, w: number, d: number, h: number) {
  const g = new THREE.Group()
  const steps = Math.max(2, Math.round(d / 28))
  const rise = h / steps
  const run = d / steps
  const tread = 4
  for (let i = 0; i < steps; i++) {
    const z = d / 2 - (i + 0.5) * run
    g.add(box(w, rise * (i + 1) - tread, run, 0, 0, z, k.q(COLORS.white, 'satin'))) // riser and body
    g.add(rbox(w, tread, run + 3, 1, 0, rise * (i + 1) - tread, z + 1.5, k.q(COLORS.wood, 'wood'))) // tread with nosing
  }
  // Handrail on the +X side, on a post at every other step.
  const x = w / 2 - 4
  const railH = 90
  const metal = k.q(COLORS.dark, 'metal')
  for (let i = 0; i < steps; i += 2) g.add(cylinder(1.2, railH, x, rise * (i + 1), d / 2 - (i + 0.5) * run, metal, 1, 1.2, 10))
  const y0 = rise + railH
  const y1 = h + railH
  const z0 = d / 2 - run / 2
  const z1 = -d / 2 + run / 2
  const len = Math.hypot(y1 - y0, z0 - z1)
  const rail = rbox(5, 4, len + 6, 1.8, 0, -2, 0, k.q(COLORS.wood, 'wood'))
  const holder = new THREE.Group()
  holder.add(rail)
  holder.position.set(x, (y0 + y1) / 2, (z0 + z1) / 2)
  holder.rotation.x = Math.atan2(y1 - y0, z0 - z1)
  g.add(holder)
  return g
}

// ---------- doors and windows ----------

function doorFrame(k: Kit, g: THREE.Group, w: number, h: number, wallT: number) {
  const frame = k.q(COLORS.frame, 'satin')
  const jamb = 3
  const arch = 7
  for (const s of [-1, 1]) {
    g.add(box(jamb, h, wallT + 0.4, s * (w / 2 - jamb / 2), 0, 0, frame))
    for (const face of [-1, 1]) g.add(box(arch, h + arch - 1, 1.5, s * (w / 2 + arch / 2 - 1), 0, face * (wallT / 2 + 0.75), frame))
  }
  g.add(box(w, jamb, wallT + 0.4, 0, h - jamb, 0, frame))
  for (const face of [-1, 1]) g.add(box(w + 2 * arch - 2, arch, 1.5, 0, h - 1, face * (wallT / 2 + 0.75), frame))
}

/**
 * A slim frame round a door's opening, through the wall's thickness, with no architraves: in the door's finish, its
 * leaf flush to it (`color`); or (null) the hidden one of a door flush to the wall, finished like the wall (its parts
 * marked `wallLining`, see buildScene).
 */
function slimFrame(k: Kit, g: THREE.Group, w: number, h: number, wallT: number, color: string | null) {
  const jamb = color ? 3 : HIDDEN_LEAF.side
  const head = color ? 3 : HIDDEN_LEAF.top
  const depth = color ? wallT + 0.4 : wallT
  const mat = color ? k.q(color, woodFinish(color) ? 'wood' : 'satin') : k.q(COLORS.frame, 'satin')
  const parts = [box(jamb, h, depth, -(w / 2 - jamb / 2), 0, 0, mat), box(jamb, h, depth, w / 2 - jamb / 2, 0, 0, mat), box(w - 2 * jamb, head, depth, 0, h - head, 0, mat)]
  for (const p of parts) {
    if (!color) p.userData.wallLining = true
    g.add(p)
  }
}

/** Wooden doors' styles (see DOOR_STYLES). */
type DoorStyle = 'panels' | 'recessed' | 'flush' | 'glazed' | 'flush-frame' | 'flush-wall' | 'integrated'

/**
 * A door's leaf in its style, built open as woodLeaf's is (hinged at `hx`, z0, `side` +1 when it reaches toward +x
 * shut), from 1 cm off the floor up to `top`, 4 cm thick from its face on the side it opens into: recessed panels between stiles
 * and rails; flush; glazed; or, flush to the wall, its two faces left to be finished like the wall on each side (marked
 * `wallFace`, see buildScene). Lever handles near its free edge (slim black ones on a door flush to the wall).
 */
function styledLeaf(k: Kit, g: THREE.Group, style: DoorStyle, hx: number, leaf: number, side: number, top: number, z0: number, color: string) {
  const T = 4
  const y0 = 1
  const zc = z0 + leaf / 2
  const lh = top - y0
  const mat = k.q(color, woodFinish(color) ? 'wood' : 'satin')
  /** Through it, from its face on its own room's side (0) to the other's (T). */
  const fx = (d: number) => hx + side * d
  const hidden = style === 'flush-wall' || style === 'integrated'
  if (style === 'glazed') {
    // A frame of stiles and rails the whole thickness, glass in it.
    const stile = Math.min(12, leaf * 0.18)
    const [rail, base] = [12, 22]
    for (const z of [z0 + stile / 2, z0 + leaf - stile / 2]) g.add(box(T, lh, stile, fx(T / 2), y0, z, mat))
    g.add(box(T, base, leaf - 2 * stile, fx(T / 2), y0, zc, mat))
    g.add(box(T, rail, leaf - 2 * stile, fx(T / 2), top - rail, zc, mat))
    g.add(box(0.8, lh - base - rail, leaf - 2 * stile, fx(T / 2), y0 + base, zc, k.glass()))
  } else if (hidden) {
    // Its core, and a face on each side to be finished like the wall there.
    const plain = k.q(COLORS.frame, 'satin')
    g.add(box(T - 0.2, lh, leaf, fx(T / 2), y0, zc, plain))
    for (const [face, d] of [
      [1, 0.05],
      [-1, T - 0.05],
    ] as const) {
      const plate = box(0.1, lh, leaf, fx(d), y0, zc, plain)
      // (About its hinge: once it's compacted, its parts are in the hinge's frame.)
      plate.userData.wallFace = { face, x: fx(face === 1 ? 0 : T) - hx, out: face === 1 ? -side : side, z0: 0, z1: leaf, y0, y1: top } satisfies LeafFace
      g.add(plate)
    }
  } else {
    g.add(rbox(T, lh, leaf, 0.4, fx(T / 2), y0, zc, mat))
    if (style === 'recessed') {
      // Stiles and rails standing proud of it on each face, the panels between them sunk.
      const s = Math.min(11, leaf * 0.16)
      const proud = 0.6
      for (const d of [-proud / 2, T + proud / 2]) {
        for (const z of [z0 + s / 2, z0 + leaf - s / 2]) g.add(box(proud, lh, s, fx(d), y0, z, mat))
        for (const [y, rh] of [
          [y0, 20],
          [y0 + lh * 0.45, 11],
          [top - s, s],
        ]) g.add(box(proud, rh, leaf - 2 * s, fx(d), y, zc, mat))
      }
    }
  }
  const metal = hidden ? k.q(COLORS.black, 'metal') : k.q(COLORS.chrome, 'chrome')
  const hz = z0 + leaf - 7
  for (const [rose, lever] of [
    [-0.5, -2.2],
    [T + 0.5, T + 2.2],
  ]) {
    const r = cylinder(2.6, 1, 0, 0, 0, metal)
    r.rotation.z = Math.PI / 2
    r.position.set(fx(rose), 100, hz)
    g.add(r)
    g.add(box(1.6, 1.8, 12, fx(lever), 99, hz - 5, metal))
  }
}

/**
 * A face of a door's leaf flush to the wall, to be finished like the wall on that side (1 its own room's, -1 the other),
 * as it's built open, about its hinge: its outer surface at x, facing `out` along x, from z0 to z1 and y0 up to y1.
 */
export interface LeafFace {
  face: 1 | -1
  x: number
  out: number
  z0: number
  z1: number
  y0: number
  y1: number
}

function woodLeaf(k: Kit, g: THREE.Group, hx: number, leaf: number, side: number, h: number, wallT: number, color = COLORS.door) {
  const x = hx + side * 2
  const z0 = wallT / 2
  g.add(rbox(4, h - 4, leaf, 0.6, x, 1, z0 + leaf / 2, k.q(color, 'satin')))
  // Two raised panels on each face.
  const panel = k.q(color, 'wood')
  for (const face of [-1, 1]) {
    g.add(box(0.6, (h - 4) * 0.42, leaf * 0.64, x + face * 2.2, (h - 4) * 0.52, z0 + leaf / 2, panel))
    g.add(box(0.6, (h - 4) * 0.3, leaf * 0.64, x + face * 2.2, 12, z0 + leaf / 2, panel))
  }
  // Lever handles near the free edge.
  const chrome = k.q(COLORS.chrome, 'chrome')
  const hz = z0 + leaf - 7
  for (const face of [-1, 1]) {
    const rose = cylinder(2.6, 1, 0, 0, 0, chrome)
    rose.rotation.z = Math.PI / 2
    rose.position.set(x + face * 2.5, 100, hz)
    g.add(rose)
    g.add(box(1.6, 1.8, 12, x + face * 4.2, 99, hz - 5, chrome))
  }
}

/**
 * A door sliding on the wall, on its room side (see WALL_SLIDER_STYLES): its panel (or two, parting to each side) in its
 * finish, sliding to the left to open (right, flipped). A barn door: boarded, hung by straps and wheels from a steel rail
 * on show. On a concealed track: a flat panel close to the wall, tall enough to hide the track behind its top, a slim
 * pull let into it. On a track in the ceiling: its panel from the floor up to the ceiling, under a slot in it.
 */
function barnDoor(k: Kit, sym: PlanSymbol, w: number, h: number, wallT: number, ceilingH: number) {
  const g = new THREE.Group()
  const style = styleOf(sym)
  const barn = style === 'barn'
  const two = sym.leaves === 2
  const color = frameOf(sym)?.hex ?? COLORS.barn
  const wood = k.q(color, color === COLORS.barn || woodFinish(color) ? 'wood' : 'satin')
  const groove = k.q(color === COLORS.barn ? COLORS.barnDark : '#3f3f46', color === COLORS.barn ? 'wood' : 'matte')
  const steel = k.q(COLORS.metal, 'metal')
  const pw = two ? w / 2 + 5 : w + 10
  const pt = 4
  const z = wallT / 2 + (barn ? 2.5 : 1.2) + pt / 2
  const top = style === 'ceiling' ? ceilingH - 1.5 : barn ? h + 5 : h + 11
  const ph = top - 1
  // Each panel: where its middle is shut, how far it slides open, and which of its edges closes the opening.
  const panels = two
    ? [
        { x: -w / 4 - 2.5, slide: -(w / 2 + 4), edge: 1 },
        { x: w / 4 + 2.5, slide: w / 2 + 4, edge: -1 },
      ]
    : [{ x: 0, slide: -(w / 2 + pw / 2 + 2), edge: 1 }]
  // Its track: from past where it opens to past where it shuts (both ways, with two).
  const x0 = -w / 2 - pw - 5
  const x1 = two ? w / 2 + pw + 5 : w / 2 + 12
  const railY = top + 12
  for (const p of panels) {
    const panel = sliding(p.slide, () => {})
    g.add(panel)
    panel.add(rbox(pw, ph, pt, 0.6, p.x, 1, z, wood))
    const hx = p.x + p.edge * (pw / 2 - (barn ? 9 : 6))
    if (!barn) {
      // A slim pull let into each face, near the edge that closes the opening.
      for (const face of [-1, 1]) panel.add(box(2, 34, 0.4, hx, 84, z + face * (pt / 2 + 0.1), k.q(COLORS.dark, 'metal')))
      continue
    }
    // Boards: a few horizontal joints across both faces.
    for (const f of [0.28, 0.52, 0.76]) {
      for (const face of [-1, 1]) panel.add(box(pw - 1, 0.7, 0.3, p.x, 1 + ph * f, z + face * (pt / 2 + 0.05), groove))
    }
    // Hangers: straps bolted to the top of the panel, each with a wheel riding on the rail.
    for (const s of [-1, 1]) {
      const sx = p.x + s * pw * 0.3
      for (const face of [-1, 1]) panel.add(box(4, 20, 0.8, sx, top - 8, z + face * (pt / 2 + 0.4), steel))
      const wheel = cylinder(4.5, 2.2, 0, 0, 0, steel, 1, 4.5, 20)
      wheel.rotation.x = Math.PI / 2
      wheel.position.set(sx, railY + 3.2, z)
      panel.add(wheel)
    }
    // A bar handle on each face, at the edge that closes the opening.
    for (const face of [-1, 1]) {
      panel.add(cylinder(1.1, 32, hx, 86, z + face * (pt / 2 + 3.2), steel, 1, 1.1, 12))
      for (const y of [89, 113]) {
        const post = cylinder(0.7, 3, 0, 0, 0, steel, 1, 0.7, 8)
        post.rotation.x = Math.PI / 2
        post.position.set(hx, y, z + face * (pt / 2 + 1.6))
        panel.add(post)
      }
    }
  }
  if (style === 'ceiling') {
    // The slot in the ceiling the track's in.
    g.add(box(x1 - x0, 0.3, pt + 2, (x0 + x1) / 2, ceilingH - 0.3, z, k.q(COLORS.black, 'matte')))
  } else if (barn) {
    // The rail, long enough for it to open fully, on brackets from the wall, with a stop at each end.
    const rail = cylinder(1.3, x1 - x0, 0, 0, 0, steel, 1, 1.3, 16)
    rail.rotation.z = Math.PI / 2
    rail.position.set((x0 + x1) / 2, railY, z)
    g.add(rail)
    for (const bx of [x0 + 4, (x0 + x1) / 2, x1 - 4]) {
      const bracket = cylinder(1, z - wallT / 2, 0, 0, 0, steel, 1, 1, 10)
      bracket.rotation.x = Math.PI / 2
      bracket.position.set(bx, railY, wallT / 2 + (z - wallT / 2) / 2)
      g.add(bracket)
    }
    for (const sx of [x0 + 1, x1 - 1]) {
      const stop = cylinder(2.2, 3, 0, 0, 0, steel, 1, 2.2, 14)
      stop.rotation.z = Math.PI / 2
      stop.position.set(sx, railY, z)
      g.add(stop)
    }
  }
  return g
}

/**
 * A pocket door (see pocketRoom): its leaf (or two, parting) sliding into the wall beside the opening, flat, in its
 * finish, with a flush pull near the edge that closes it; in a frame with architraves round it, the jamb split where a
 * leaf slides through into the wall.
 */
function pocketDoor(k: Kit, sym: PlanSymbol, w: number, h: number, wallT: number) {
  const g = new THREE.Group()
  const two = sym.leaves === 2
  const color = frameOf(sym)?.hex ?? COLORS.door
  const mat = k.q(color, woodFinish(color) ? 'wood' : 'satin')
  const frame = k.q(COLORS.frame, 'satin')
  const [jamb, arch, slot] = [3, 7, 5]
  const depth = wallT + 0.4
  for (const face of [-1, 1]) {
    for (const s of [-1, 1]) g.add(box(arch, h + arch - 1, 1.5, s * (w / 2 + arch / 2 - 1), 0, face * (wallT / 2 + 0.75), frame))
    g.add(box(w + 2 * arch - 2, arch, 1.5, 0, h - 1, face * (wallT / 2 + 0.75), frame))
  }
  g.add(box(w, jamb, depth, 0, h - jamb, 0, frame))
  for (const s of [-1, 1]) {
    const x = s * (w / 2 - jamb / 2)
    if (two || s < 0) for (const face of [-1, 1]) g.add(box(jamb, h - jamb, (depth - slot) / 2, x, 0, face * (slot / 2 + (depth - slot) / 4), frame))
    else g.add(box(jamb, h - jamb, depth, x, 0, 0, frame))
  }
  // Each leaf from a few cm inside the pocket to the jamb it shuts against (or the middle), sliding in to leave its edge.
  const clear = w - 2 * jamb
  const leaves = two
    ? [
        { x0: -w / 2 + jamb - 3, x1: 0, dir: -1 },
        { x0: 0, x1: w / 2 - jamb + 3, dir: 1 },
      ]
    : [{ x0: -w / 2 + jamb - 3, x1: w / 2 - jamb, dir: -1 }]
  for (const l of leaves) {
    const leaf = sliding(l.dir * ((two ? clear / 2 : clear) - 2), () => {})
    g.add(leaf)
    leaf.add(rbox(l.x1 - l.x0, h - jamb - 1.5, 4, 0.4, (l.x0 + l.x1) / 2, 1, 0, mat))
    const px = l.dir < 0 ? l.x1 - 6 : l.x0 + 6
    for (const face of [-1, 1]) leaf.add(box(2.5, 14, 0.3, px, 95, face * 2.15, k.q(COLORS.dark, 'metal')))
  }
  return g
}

function slidingDoor(k: Kit, w: number, h: number, wallT: number, glass: Mat) {
  const g = new THREE.Group()
  const alu = k.q(COLORS.dark, 'metal')
  g.add(box(w, 5, wallT * 0.7, 0, h - 5, 0, alu))
  g.add(box(w, 2, wallT * 0.7, 0, 0, 0, alu))
  const pw = w * 0.55
  for (const [s, z] of [
    [-1, -2.2],
    [1, 2.2],
  ]) {
    const x = s * (w / 2 - pw / 2)
    // The room-side panel slides over the other one to open.
    const p = s === 1 ? sliding(-(w - pw), () => {}) : g
    if (p !== g) g.add(p)
    p.add(box(pw - 8, h - 15, 1, x, 7, z, glass))
    for (const e of [-1, 1]) p.add(box(4, h - 7, 3, x + e * (pw / 2 - 2), 2, z, alu))
    for (const y of [2, h - 9]) p.add(box(pw, 4, 3, x, y, z, alu))
    p.add(box(1.4, 40, 2, x - s * (pw / 2 - 8), 85, z + s * 2.5, k.q(COLORS.chrome, 'chrome')))
  }
  return g
}

/** An aluminium door frame set in the middle of the wall. */
function aluFrame(g: THREE.Group, w: number, h: number, wallT: number, alu: Mat) {
  const fd = Math.min(wallT, 8)
  for (const s of [-1, 1]) g.add(box(5, h, fd, s * (w / 2 - 2.5), 0, 0, alu))
  g.add(box(w, 5, fd, 0, h - 5, 0, alu))
}

/** A glazed aluminium leaf, hinged at `hx` as a wooden one is (see woodLeaf): slim frame, kick rail, a middle rail, glass above and below. */
function aluLeaf(k: Kit, g: THREE.Group, hx: number, leaf: number, side: number, h: number, wallT: number, alu: Mat, glass: Mat) {
  const z0 = wallT / 2
  g.add(
    hinged(hx, z0, (side * Math.PI) / 2, (p) => {
      const x = hx + side * 2.25
      const t = 4.5
      const st = 6
      const zc = z0 + leaf / 2
      const inner = leaf - 2 * st
      for (const z of [z0 + st / 2, z0 + leaf - st / 2]) p.add(box(t, h, st, x, 0, z, alu))
      p.add(box(t, 14, inner, x, 0, zc, alu))
      p.add(box(t, 6, inner, x, 95, zc, alu))
      p.add(box(t, 6, inner, x, h - 6, zc, alu))
      p.add(box(0.8, 95 - 14, inner, x, 14, zc, glass))
      p.add(box(0.8, h - 6 - 101, inner, x, 101, zc, glass))
      // Lever handles near the free edge.
      const chrome = k.q(COLORS.chrome, 'chrome')
      const hz = z0 + leaf - 3
      for (const face of [-1, 1]) {
        p.add(box(1.2, 16, 3, x + face * 2.8, 92, hz, alu))
        p.add(box(1.6, 1.8, 12, x + face * 4.4, 99, hz - 6, chrome))
      }
    }),
  )
}

/** Two glazed aluminium panels on two tracks; the room-side one slides over the other to open. */
function aluSliding(k: Kit, w: number, h: number, wallT: number, alu: Mat, glass: Mat) {
  const g = new THREE.Group()
  const fd = Math.min(wallT, 9)
  for (const s of [-1, 1]) g.add(box(4, h, fd, s * (w / 2 - 2), 0, 0, alu))
  g.add(box(w, 6, fd, 0, h - 6, 0, alu))
  g.add(box(w, 2.5, fd, 0, 0, 0, alu))
  const span = w - 8
  const pw = span / 2 + 4
  const y0 = 2.5
  const ph = h - 6 - y0 - 0.5
  const panel = (p: THREE.Group, x: number, z: number, handleSide: number) => {
    const t = 3.2
    for (const e of [-1, 1]) p.add(box(6, ph, t, x + e * (pw / 2 - 3), y0, z, alu))
    p.add(box(pw - 12, 9, t, x, y0, z, alu))
    p.add(box(pw - 12, 6, t, x, y0 + ph - 6, z, alu))
    p.add(box(pw - 12, ph - 15, 0.8, x, y0 + 9, z, glass))
    // A slim pull on the outer stile.
    p.add(box(1.2, 30, 2, x + handleSide * (pw / 2 - 3), 85, z + Math.sign(z) * 2.4, k.q(COLORS.chrome, 'chrome')))
  }
  const xL = -span / 2 + pw / 2
  const xR = span / 2 - pw / 2
  panel(g, xL, -2, -1)
  g.add(sliding(xL - xR, (p) => panel(p, xR, 2, 1)))
  return g
}

function windowUnit(k: Kit, w: number, h: number, wallT: number, glass: Mat, wide: boolean) {
  const g = new THREE.Group()
  const frame = k.q(COLORS.frame, 'satin')
  const f = 6
  const fd = 7
  for (const s of [-1, 1]) g.add(box(f, h, fd, s * (w / 2 - f / 2), 0, 0, frame))
  g.add(box(w, f, fd, 0, 0, 0, frame))
  g.add(box(w, f, fd, 0, h - f, 0, frame))
  const sashes = wide || w >= 110 ? 2 : 1
  if (sashes === 2) g.add(box(f, h, fd, 0, 0, 0, frame))
  const inner = (w - f * (sashes + 1)) / sashes
  for (let i = 0; i < sashes; i++) {
    const x = -w / 2 + f + inner / 2 + i * (inner + f)
    // Sash frame around the glass.
    for (const s of [-1, 1]) g.add(box(3.5, h - 2 * f, 4.5, x + s * (inner / 2 - 1.75), f, 1, frame))
    for (const y of [f, h - f - 3.5]) g.add(box(inner, 3.5, 4.5, x, y, 1, frame))
    g.add(box(inner - 7, h - 2 * f - 7, 0.8, x, f + 3.5, 1, glass))
    // Handle on the inside, by the middle post.
    const hx = sashes === 2 ? (i === 0 ? x + inner / 2 - 4 : x - inner / 2 + 4) : x + inner / 2 - 4
    g.add(box(1.4, 11, 1.6, hx, h / 2 - 6, 4.2, k.q(COLORS.chrome, 'chrome')))
  }
  g.add(rbox(w + 8, 3, wallT / 2 + 4, 0.8, 0, -3, wallT / 4 + 2, k.q(COLORS.white, 'satin'))) // inside sill
  g.add(box(w + 4, 3, wallT / 2 + 4, 0, -4, -(wallT / 4 + 2), k.q(COLORS.stone, 'satin'))) // outside sill
  return g
}

// ---------- balconies ----------

/**
 * A balcony's railing along the given runs (its open edges), in world position. Glass panels on a
 * metal shoe, metal balusters, or a solid parapet with a coping stone.
 */
export function railingModel(room: Room, runs: { a: Point; b: Point }[], mats: Materials, hl: boolean, base: number): THREE.Group {
  const g = new THREE.Group()
  const style = room.railing?.style ?? 'glass'
  if (style === 'none') return g
  const h = room.railing?.height ?? 105
  const t = room.wallThickness
  const sa = signedArea(room.points)
  const q = (color: string, finish?: Finish) => mats.get(color, hl, finish)
  for (const { a, b } of runs) {
    const L = Math.hypot(b.x - a.x, b.y - a.y)
    if (L < 2) continue
    // Centered on the railing band, which lies just outside the balcony's edge.
    const n = inwardNormal(a, b, sa)
    const seg = new THREE.Group()
    seg.position.set((a.x + b.x) / 2 - (n.x * t) / 2, base, (a.y + b.y) / 2 - (n.y * t) / 2)
    seg.rotation.y = -Math.atan2(b.y - a.y, b.x - a.x)
    if (style === 'glass') {
      seg.add(box(L, 8, t, 0, 0, 0, q(COLORS.dark, 'metal')))
      seg.add(box(L - 0.5, h - 13, 1.2, 0, 8, 0, mats.glass()))
      seg.add(rbox(L, 4.5, t + 1, 1.8, 0, h - 5, 0, q(COLORS.chrome, 'chrome')))
    } else if (style === 'metal') {
      const metal = q(COLORS.dark, 'metal')
      seg.add(rbox(L, 4, t + 1, 1.5, 0, h - 4, 0, metal))
      seg.add(box(L, 3, 3, 0, 8, 0, metal))
      for (const e of [-1, 1]) seg.add(box(4, h - 4, 4, e * (L / 2 - 2), 0, 0, metal))
      const count = Math.max(1, Math.round(L / 12))
      for (let i = 1; i < count; i++) seg.add(box(1.6, h - 15, 1.6, -L / 2 + (i * L) / count, 11, 0, metal))
    } else {
      seg.add(box(L, h - 5, t, 0, 0, 0, q(COLORS.wall)))
      seg.add(rbox(L + 1, 5, t + 5, 1, 0, h - 5, 0, q(COLORS.stone, 'satin')))
    }
    g.add(seg)
  }
  return g.children.length ? compact(g) : g
}

// ---------------------------------------------------------------------------

/** The 3D model for a symbol (not light fixtures), in its local frame. Empty for symbols without one. */
export function symbolModel(
  sym: PlanSymbol,
  mats: Materials,
  hl: boolean,
  wallT: number,
  floorH: number,
  hasDef: boolean,
  rooms: Room[] = [],
  ceilingH = floorH,
  wash?: CurtainWash,
  others: PlanSymbol[] = [],
  /** How far its back is from the wall behind it (into the wall if less than 0): for what hangs on the wall over it. */
  wallGap = 0,
): THREE.Group {
  const k: Kit = {
    q: (color, finish) => mats.get(color, hl, finish),
    glass: () => mats.glass(),
    mirror: () => mats.mirror(hl),
    tinted: () => mats.tinted(),
    sheer: (color, opacity) => mats.sheer(color, opacity),
    top: (id) => worktopMaterial(worktopOf({ top: id ?? sym.top }), hl),
  }
  const w = sym.width
  const d = sym.depth
  const h = sym.height
  let g = new THREE.Group()

  switch (sym.type) {
    case 'door':
    case 'door-double': {
      // In its style (see DOOR_STYLES): the frame it's fitted in, and its leaf (or two) in its finish.
      const fit = doorFit(sym)
      const style = styleOf(sym) as DoorStyle
      const color = frameOf(sym)?.hex ?? COLORS.door
      if (fit === 'architrave') doorFrame(k, g, w, h, wallT)
      else slimFrame(k, g, w, h, wallT, fit === 'frame' ? color : null)
      const inset = fit === 'wall' ? HIDDEN_LEAF.side : 3
      // Up to just under its head (a classic leaf, with panels, a little lower).
      const top = fit === 'wall' ? h - HIDDEN_LEAF.top : h - 3.3
      const leaves: [number, number, 1 | -1][] =
        sym.type === 'door' ? [[-w / 2 + inset, w - 2 * inset, 1]] : [[-w / 2 + inset, w / 2 - inset, 1], [w / 2 - inset, w / 2 - inset, -1]]
      // Shut, level with the face of the wall it opens into; or, integrated with slats only on the other side, with that.
      const z0 = fit === 'wall' && flushSide(sym) < 0 ? -wallT / 2 + 4 : wallT / 2
      for (const [hx, leaf, side] of leaves) {
        g.add(hinged(hx, z0, (side * Math.PI) / 2, (p) => (style === 'panels' ? woodLeaf(k, p, hx, leaf, side, h - 3, wallT, color) : styledLeaf(k, p, style, hx, leaf, side, top, z0, color))))
      }
      break
    }
    case 'door-sliding':
      g = slidingDoor(k, w, h, wallT, k.glass())
      break
    case 'door-barn':
      g = barnDoor(k, sym, w, h, wallT, ceilingH)
      break
    case 'door-pocket':
      g = pocketDoor(k, sym, w, h, wallT)
      break
    case 'door-alu':
    case 'door-alu-double':
    case 'door-alu-sliding': {
      const fr = frameOf(sym)!
      const alu = k.q(fr.hex, fr.metal ? 'metal' : 'satin')
      if (sym.type === 'door-alu-sliding') {
        g = aluSliding(k, w, h, wallT, alu, k.glass())
        break
      }
      aluFrame(g, w, h, wallT, alu)
      if (sym.type === 'door-alu') aluLeaf(k, g, -w / 2 + 5, w - 10, 1, h - 5, wallT, alu, k.glass())
      else {
        aluLeaf(k, g, -w / 2 + 5, w / 2 - 5, 1, h - 5, wallT, alu, k.glass())
        aluLeaf(k, g, w / 2 - 5, w / 2 - 5, -1, h - 5, wallT, alu, k.glass())
      }
      break
    }
    case 'window':
    case 'window-wide':
      g = windowUnit(k, w, h, wallT, k.glass(), sym.type === 'window-wide')
      break
    case 'sofa':
      // Longer sofas get more seats; arms and back keep their size.
      g = sofa(k, w, d, h, seatsAlong(w - 2 * Math.min(SOFA.arm, w * 0.09)))
      break
    case 'sofa-corner':
      g = cornerSofa(k, w, d, h)
      break
    case 'armchair':
      g = sofa(k, w, d, h, 1)
      break
    case 'coffee-table':
      g = coffeeTable(k, w, d, h)
      break
    case 'sofa-table':
      g = sofaTable(k, w, d, h)
      break
    case 'dressing-table':
      g = dressingTable(k, sym, w, d, h)
      break
    case 'ac-split':
      g = acSplit(k, w, d, h)
      break
    case 'ac-cassette':
      g = acCassette(k, w, d, ceilingH)
      break
    case 'ac-slot':
      g = acSlot(k, w, d, ceilingH)
      break
    case 'ac-square':
      g = acDiffuser(k, w, d, ceilingH, false)
      break
    case 'ac-round':
      g = acDiffuser(k, w, w, ceilingH, true)
      break
    case 'ac-return':
      g = acReturn(k, w, d, ceilingH)
      break
    case 'ac-floor':
      g = acFloor(k, w, d, h)
      break
    case 'ac-outdoor':
      g = acOutdoor(k, w, d, h)
      break
    case 'desk':
      g = desk(k, w, d, h)
      break
    case 'desk-corner':
      g = deskCorner(k, w, d, h)
      break
    case 'dining-table': {
      g = table(k, w, d, h)
      const n = chairsAlong(w)
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + (w * (i + 0.5)) / n
        g.add(chair(k, x, -d / 2 - 10, 0), chair(k, x, d / 2 + 10, 180))
      }
      break
    }
    case 'round-table': {
      g.add(cylinder(w / 2, 3.5, 0, h - 3.5, 0, k.q(COLORS.wood, 'wood'), d / w, w / 2 - 0.8, 48))
      const base = Math.min(28, w * 0.3)
      g.add(lathe([[0.1, 0], [base, 0], [base, 1.5], [base * 0.5, 4], [4.5, 10], [3.5, h - 12], [9, h - 4], [0.1, h - 4]], 0, 0, 0, k.q(COLORS.woodDark, 'wood')))
      g.add(chair(k, 0, -d / 2 - 8, 0), chair(k, 0, d / 2 + 8, 180))
      g.add(chair(k, -w / 2 - 8, 0, -90), chair(k, w / 2 + 8, 0, 90))
      break
    }
    case 'chair':
      g.add(chair(k, 0, 0, 0, w, d))
      break
    case 'plant':
      g = plant(k, sym, w, h)
      break
    case 'bed-double':
      g = bed(k, w, d, h, 2)
      break
    case 'bed-single':
      g = bed(k, w, d, h, 1)
      break
    case 'bathtub':
      g = bathtub(k, w, d, h)
      break
    case 'shower': {
      // Glass where chosen, or on the sides not against a wall, stopping at columns; the model is mirrored by flips, the
      // glass with it (see model/shower).
      const glass = sym.screens ?? openSides(sym, rooms)
      const runs = showerRuns(sym, glass, others)
      g = shower(
        k,
        w,
        d,
        h,
        k.glass(),
        runs,
        doorsOf(sym),
        headInModel(sym, headOf(sym, glass)),
        ceilingH,
        columnBoxes(sym, others),
        ownWalls(sym, runs),
        sym.halfWall,
        {
          toCeiling: sym.glassToCeiling,
          brace: sym.brace,
          fixedLength: sym.fixedLength,
          doorWidth: sym.doorWidth,
          swingIn: sym.swingIn,
          hingeFar: sym.hingeFar,
          fixedAtEnd: sym.fixedAtEnd,
        },
        {
          shape: sym.headShape,
          drop: rainDrop(sym, ceilingH),
          jets: sym.jets,
          hand: sym.handShower,
          mixerAt: mixerOf(sym, glass),
          jetsAt: fittingPlace(sym, sym.jetsAt, glass),
          handAt: fittingPlace(sym, sym.handAt, glass),
        },
      )
      break
    }
    case 'shower-quadrant': {
      const glass = showerGlass(sym, () => [])
      g = quadrantShower(k, w, d, h, k.glass(), sym.doors ?? 'sliding', headInModel(sym, headOf(sym, glass)), ceilingH, {
        shape: sym.headShape,
        drop: rainDrop(sym, ceilingH),
        jets: sym.jets,
        hand: sym.handShower,
        mixerAt: mixerOf(sym, glass),
        jetsAt: fittingPlace(sym, sym.jetsAt, glass),
        handAt: fittingPlace(sym, sym.handAt, glass),
      })
      break
    }
    case 'wall-post':
      g = wallPost(k, w, d, floorH)
      break
    case 'partition':
      g = partition(k, sym, w, d, floorH, ceilingH)
      break
    case 'curtain':
      g = curtain(k, sym, w, d, ceilingH, wash)
      break
    case 'display-cabinet':
      g = displayCabinet(k, sym, w, d, h)
      break
    case 'sideboard':
      g = sideboard(k, sym, w, d, h)
      break
    case 'coffee-corner':
      g = coffeeCorner(k, sym, w, d, h)
      break
    case 'blind':
      g = blind(k, sym, w, d, h, ceilingH)
      break
    case 'toilet':
      g = sym.mount === 'wall' ? wallHungToilet(k, sym, w, d, ceilingH) : toilet(k, w, d, h)
      break
    case 'washbasin':
      g = washbasin(k, w, d, h)
      break
    case 'bath-vanity':
      g = bathVanity(k, sym, w, d, h, wallGap, ceilingH)
      break
    case 'shower-niche':
    case 'wall-niche':
      g = showerNiche(k, sym, w, h, wallT)
      break
    case 'alcove-niche':
      g = alcoveNiche(k, sym, w, d, ceilingH)
      break
    case 'shower-bench':
      g = showerBench(k, sym, w, d, h)
      break
    case 'towel-rail':
      g = towelRail(k, sym, w, d, h)
      break
    case 'towel-radiator':
      g = towelRadiator(k, sym, w, d, h)
      break
    case 'wall-cabinet':
      g = wallCabinet(k, sym, w, d, h)
      break
    case 'range-hood':
      g = rangeHood(k, sym, w, d, h, ceilingH - (sym.elevation ?? 155) - h)
      break
    case 'counter':
      g = kitchen(k, w, d, h, { top: sym.top, color: frameOf(sym)?.hex })
      break
    case 'kitchen-corner':
      g = kitchenCorner(k, w, d, h, { top: sym.top, color: frameOf(sym)?.hex })
      break
    case 'kitchen-sink':
      g = kitchen(k, w, d, h, { sink: true, top: sym.top, color: frameOf(sym)?.hex })
      break
    case 'stove':
      g = kitchen(k, w, d, h, { stove: true, top: sym.top, color: frameOf(sym)?.hex })
      break
    case 'fridge':
      g = fridge(k, w, d, h)
      break
    case 'dishwasher':
      g = dishwasher(k, sym, w, d, h, besideCabinets(sym, others))
      break
    case 'washing-machine':
      g = washingMachine(k, sym, w, d, h)
      break
    case 'washer-cabinet':
      g = washerCabinet(k, sym, w, d, h)
      break
    case 'oven-tower':
      g = ovenTower(k, sym, w, d, h)
      break
    case 'kitchen-island':
      g = kitchenIsland(k, sym, w, d, h)
      break
    case 'tv-unit':
      g = tvUnit(k, w, d, h)
      break
    case 'tv-stand':
      g = tvUnit(k, w, d, h, false)
      break
    case 'tv':
      g = tv(k, w, d, h, sym.elevation ?? 100)
      break
    case 'wardrobe':
      g = wardrobe(k, w, d, h, { doors: sym.doors ?? 'hinged', glass: !!sym.glass })
      break
    case 'wardrobe-corner':
      g = cornerWardrobe(k, w, d, h, { doors: sym.doors ?? 'hinged', glass: !!sym.glass })
      break
    case 'bookshelf':
      g = bookshelf(k, sym, w, d, h)
      break
    case 'nightstand':
      g = nightstand(k, w, d, h)
      break
    case 'stairs':
      g = stairs(k, w, d, h)
      break
    case 'column':
      g.add(rbox(w, floorH, d, 1, 0, 0, 0, k.q(COLORS.wall)))
      break
    case 'outlet': {
      // Plate on the wall behind the symbol, at its mounting height.
      const y = h || 30
      g.add(rbox(8.5, 8.5, 1, 0.5, 0, y - 4.25, -d / 2 + 0.5, k.q(COLORS.white, 'satin')))
      for (const s of [-1, 1]) g.add(box(0.8, 0.8, 0.4, s * 1.6, y - 0.4, -d / 2 + 1.1, k.q(COLORS.dark)))
      break
    }
    case 'light':
      g.add(cylinder(w / 2, 3, 0, floorH - 3, 0, mats.emissive(COLORS.light)))
      break
    case 'opening':
    case 'label':
    case 'switch':
      break
    default:
      if (hasDef) g.add(rbox(w, h || 50, d, 2, 0, 0, 0, k.q(COLORS.fabric2)))
  }
  return g.children.length ? compactModel(g) : g
}
