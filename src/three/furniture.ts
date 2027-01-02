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
  cutDoor,
  cutLine,
  NEO,
} from '@/model/shower'
import { fanBuilt, GLASS_T, slidesBy } from '@/model/fans'
import type { FanBuilt, Rect } from '@/model/fans'
import { BEAD, BEAD_BACK, BEAD_FACE, SASH_FACE, SASH_T, slidingSashes, SLIDING, tiltOf, WINDOW_BAR, WINDOW_FRAME, windowPanes } from '@/model/windows'
import type { ColumnBox, GlassRun, HeadPlace, Stretch, WallPoint } from '@/model/shower'
import { cmUVs, dress, roundOf } from './surfaces'
import type { Feel } from './surfaces'
import { figure } from './person'
import type { Stuff } from './person'
import { bent, cover, cushion, drapery, leaf, pillow, piping, taper, tube } from './shapes'
import type { CushionLook } from './shapes'
import { bedside, frontOn, headboard, stuffMat } from './joinery'
import { bedsideOf, headCloth, headPieces, hasLamp, BED_HEAD } from '@/model/bedside'
import { slatRelief, stuffOf } from '@/model/joinery'
import { livingOf } from '@/model/living'
import type { Living } from '@/model/living'
import { HEADS } from '@/model/panelling'
import { fanShapes } from './fans'
import type { FanPart, FanStuff } from './fans'
import { middleOf as middleOfLeaf, onSide, sorted } from './sides'
import type { Sides } from './sides'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { WALL_WHITE } from '@/model/finishes'
import { inwardNormal, signedArea } from '@/model/geometry'
import { openSides } from '@/model/guides'
import type { Side } from '@/model/guides'
import { personLook, restOn } from '@/model/people'
import { nicheDepth } from '@/model/walls'
import { BENCH_TOP, FLOATING_BENCH, vanityClear, VANITY_TOP } from '@/model/built'
import { tiledBasin, vanityBasin, wallSpout } from '@/model/vanity'
import { classicModel } from './mouldings'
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
  styleOf,
  vanityMirror,
  vanityLight,
  vanityUnderlit,
  windowOpens,
  windowSashes,
  vanityMirrors,
  vanityRail,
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
import { doorsAcross, drawnClear } from '@/model/curtains'
import type { Across } from '@/model/curtains'
import { deskArm, deskSeat, upperArm } from '@/model/cabinets'
import { doorCasing, doorFit, flushSide, HIDDEN_LEAF } from '@/model/doors'
import { BATH_SHELF, bathShelf, SHELF_BOARD } from '@/model/bathShelf'
import { CHROME, fittingOf } from '@/model/fittings'
import { AT_HEAD, PAD, paddedSides } from '@/model/beds'
import type { PaddedSides } from '@/model/beds'
import { flueOf, HEATER, isGas } from '@/model/heater'
import { bowlsOf, DISPENSER, dispenserAt, DIVIDER, fridgeDoors, frontKnobs, gasHob, hobDrawers, pullOutBuilt, sinkOpening } from '@/model/kitchen'
import type { GasHob } from '@/model/kitchen'
import { flueRun } from '@/model/stacking'
import { MIRROR_FRAMES, mirrorCut, WALL_MIRROR, wallMirrorLight } from '@/model/mirrors'
import { classicRailing, railingOf } from '@/model/railing'
import type { Floor, MirrorShape, PlanSymbol, Point, Room } from '@/model/types'

/** How much more light frosted glass gives a room than it's seen to, as the sky does (see Stage's SKY_LIGHT and SKY_SEEN). */
const FROSTED_GIVES = 4.7

export const COLORS = {
  wall: '#f4f4f5',
  slab: '#a8a29e',
  wood: '#b08968',
  woodDark: '#6f4c36',
  woodLight: '#d2b48c',
  fabric: '#9a9489',
  fabricLight: '#aea89c',
  fabric2: '#cbc5ba',
  headboard: '#8b8479',
  accent: '#b06a42',
  accent2: '#8a7364',
  white: '#fafaf9',
  ceramic: '#f8fafc',
  metal: '#b4b4bb',
  chrome: '#e4e4e7',
  dark: '#3f3f46',
  black: '#18181b',
  screen: '#0b1220',
  sheet: '#e9e7e2',
  linen: '#f5f5f4',
  pot: '#c9c1b5',
  soil: '#3b2a20',
  leaves: ['#47702c', '#5c8a3a', '#33591f'],
  stone: '#d6d3d1',
  glass: '#bae6fd',
  door: '#d6c3a5',
  barn: '#6f4e37',
  barnDark: '#4a3222',
  frame: '#f5f5f4',
  mirror: '#d5dee8',
  light: '#fef9c3',
  books: ['#84463a', '#3d4d61', '#5c6b5c', '#b3966a', '#d9d1c1', '#42474d', '#e4dfd4', '#6f7f7c'],
}

export type Finish = 'matte' | 'plaster' | 'fabric' | 'knit' | 'wood' | 'veneer' | 'satin' | 'gloss' | 'metal' | 'brushed' | 'chrome' | 'leaf' | 'ceramic' | 'cloth' | 'screen' | 'plastic'

interface FinishLook {
  roughness: number
  metalness: number
  double?: boolean
  /** What it's like close up (see surfaces). */
  feel?: Feel
  /** Cloth's soft bright edge, how strong. */
  sheen?: number
  /** How much of its feel's relief it has (all of it where left out). */
  relief?: number
  /** A clear coat over it (lacquer, glaze), how strong. */
  coat?: number
}

const FINISHES: Record<Finish, FinishLook> = {
  matte: { roughness: 0.8, metalness: 0, feel: 'lacquer' },
  plaster: { roughness: 0.9, metalness: 0, feel: 'plaster' },
  fabric: { roughness: 0.95, metalness: 0, feel: 'weave', sheen: 0.35 },
  knit: { roughness: 1, metalness: 0, feel: 'knit', sheen: 0.45 },
  wood: { roughness: 0.52, metalness: 0, feel: 'wood' },
  // Sanded and lacquered: its grain seen, hardly felt.
  veneer: { roughness: 0.6, metalness: 0, feel: 'wood', relief: 0.35 },
  satin: { roughness: 0.42, metalness: 0, feel: 'lacquer' },
  gloss: { roughness: 0.12, metalness: 0 },
  metal: { roughness: 0.34, metalness: 1 },
  brushed: { roughness: 0.38, metalness: 1, feel: 'brushed' },
  chrome: { roughness: 0.07, metalness: 1 },
  leaf: { roughness: 0.5, metalness: 0, feel: 'leaf', double: true },
  ceramic: { roughness: 0.1, metalness: 0, double: true },
  cloth: { roughness: 0.95, metalness: 0, feel: 'weave', sheen: 0.3, double: true },
  screen: { roughness: 0.14, metalness: 0 },
  plastic: { roughness: 0.5, metalness: 0 },
}

/** Glass, as solid as `opacity` and more the more it reflects, as real glass is (reflections aren't see-through). */
function pane(look: { color: string; opacity: number; roughness: number }) {
  const m = new THREE.MeshStandardMaterial({ ...look, transparent: true, metalness: 0, depthWrite: false })
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `float slant = 1.0 - saturate( abs( dot( normal, normalize( vViewPosition ) ) ) );
      float shows = 0.05 + 0.75 * pow( slant, 5.0 );
      vec3 shone = totalSpecular;
      diffuseColor.a = saturate( diffuseColor.a + shows );
      outgoingLight = ( totalDiffuse * opacity + shone ) / max( diffuseColor.a, 0.001 );
      #include <opaque_fragment>`,
    )
  }
  m.customProgramCacheKey = () => 'pane'
  return m
}

/** Caches materials per color and finish so the scene uses as few as possible. */
export class Materials {
  private cache = new Map<string, THREE.Material>()

  get(color: string, highlight = false, finish: Finish = 'matte'): THREE.MeshStandardMaterial {
    const key = `${color}|${highlight}|${finish}`
    let m = this.cache.get(key) as THREE.MeshStandardMaterial | undefined
    if (!m) {
      const f = FINISHES[finish]
      if (f.sheen) {
        // Fibres catch the light along an edge: a paler, softer rim in the cloth's own color.
        m = new THREE.MeshPhysicalMaterial({
          color,
          sheen: f.sheen,
          sheenRoughness: 0.55,
          sheenColor: new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.45),
        })
      } else m = new THREE.MeshStandardMaterial({ color })
      m.roughness = f.roughness
      m.metalness = f.metalness
      if (f.feel) dress(m, f.feel)
      if (f.relief) m.normalScale.multiplyScalar(f.relief)
      // Metal's own color is what it reflects: as dark as it's drawn elsewhere, it'd look black.
      if (f.metalness === 1) m.color.lerp(new THREE.Color('#ffffff'), 0.18)
      if (f.double) m.side = THREE.DoubleSide
      if (highlight) {
        m.emissive = new THREE.Color('#2563eb')
        m.emissiveIntensity = 0.45
      }
      this.cache.set(key, m)
    }
    return m
  }

  /** Clear glass: hardly there seen straight through, showing the room where it's seen at a slant. */
  glass(): THREE.Material {
    let m = this.cache.get('glass')
    if (!m) {
      m = pane({ color: '#dfeceb', opacity: 0.1, roughness: 0.02 })
      this.cache.set('glass', m)
    }
    return m
  }

  /**
   * Frosted glass: what's behind it hardly shows, it's as bright as the daylight on it, which it scatters into the room.
   * So it's no window to the light, which would send the sun through it in a sharp patch, but a lamp, as bright as the
   * day is (see Stage.frost); `gives`: how much more light it gives than it's seen to, as the sky does.
   */
  frosted(): THREE.Material {
    let m = this.cache.get('frosted')
    if (!m) {
      m = new THREE.MeshStandardMaterial({ color: '#8d9694', transparent: true, opacity: 0.96, roughness: 0.55, metalness: 0, depthWrite: false })
      m.userData.gives = FROSTED_GIVES
      this.cache.set('frosted', m)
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

  /**
   * A mirror's glass: silvered, showing the room (see mirrors.ts; where that's too much for the device, the picture
   * everything reflects), picked out when highlighted.
   */
  mirror(highlight = false): THREE.Material {
    const key = `mirror|${highlight}`
    let m = this.cache.get(key) as THREE.MeshStandardMaterial | undefined
    if (!m) {
      m = new THREE.MeshStandardMaterial({ color: '#eef2f2', metalness: 1, roughness: 0.02 })
      // A flat mirror, for the realistic render (see renderFilter): what's seen in it is drawn as if through it.
      m.userData.mirror = true
      if (highlight) {
        m.emissive = new THREE.Color('#2563eb')
        m.emissiveIntensity = 0.45
      }
      this.cache.set(key, m)
    }
    return m
  }

  /** Tinted (bronze) glass, for wardrobe doors. */
  tinted(): THREE.Material {
    let m = this.cache.get('tinted')
    if (!m) {
      m = pane({ color: '#4d3f31', opacity: 0.5, roughness: 0.06 })
      this.cache.set('tinted', m)
    }
    return m
  }

  emissive(color: string, level = 0.8): THREE.Material {
    const key = `emissive|${color}|${level}`
    let m = this.cache.get(key)
    if (!m) {
      m = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: level })
      this.cache.set(key, m)
    }
    return m
  }
}

// ---------------------------------------------------------------------------
// Primitives. Each returns a mesh whose bottom sits at `y`, centered on (x, z).

export type Mat = THREE.Material

export function mesh(geo: THREE.BufferGeometry, mat: Mat) {
  const m = new THREE.Mesh(geo, mat)
  m.castShadow = true
  m.receiveShadow = true
  return m
}

/** A box with its edges eased, as real ones are: they catch the light. Tiny or paper-thin ones stay sharp. */
export function box(w: number, h: number, d: number, x: number, y: number, z: number, mat: Mat) {
  const thin = Math.min(w, h, d)
  const m = mesh(thin < 0.45 ? new THREE.BoxGeometry(w, h, d) : easedBox(w, h, d, Math.min(0.28, thin * 0.16)), mat)
  m.position.set(x, y + h / 2, z)
  return m
}

/**
 * A box whose edges are cut by `r`, shaded as if rounded (each face keeps its own normals, the cuts turn from one to the
 * next): 44 triangles.
 */
function easedBox(w: number, h: number, d: number, r: number) {
  const half = [w / 2, h / 2, d / 2]
  const pos: number[] = []
  const nor: number[] = []
  type P = { p: number[]; n: number[] }
  // The corner of face `axis` (on its side `s`) at (sa, sb) of the other two axes, pulled in from its edges.
  const corner = (axis: number, s: number, sa: number, sb: number): P => {
    const a = (axis + 1) % 3
    const b = (axis + 2) % 3
    const p = [0, 0, 0]
    p[axis] = s * half[axis]
    p[a] = sa * (half[a] - r)
    p[b] = sb * (half[b] - r)
    const n = [0, 0, 0]
    n[axis] = s
    return { p, n }
  }
  const tri = (A: P, B: P, C: P) => {
    // Facing out: the way its corners' normals do.
    const u = [0, 1, 2].map((i) => B.p[i] - A.p[i])
    const v = [0, 1, 2].map((i) => C.p[i] - A.p[i])
    const face = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    const out = [0, 1, 2].reduce((t, i) => t + face[i] * (A.n[i] + B.n[i] + C.n[i]), 0)
    for (const q of out >= 0 ? [A, B, C] : [A, C, B]) {
      pos.push(...q.p)
      nor.push(...q.n)
    }
  }
  const quad = (A: P, B: P, C: P, D: P) => {
    tri(A, B, C)
    tri(A, C, D)
  }
  for (let axis = 0; axis < 3; axis++) {
    for (const s of [-1, 1]) {
      quad(corner(axis, s, -1, -1), corner(axis, s, 1, -1), corner(axis, s, 1, 1), corner(axis, s, -1, 1))
      // The edges between this axis's faces and the next's.
      for (const t of [-1, 1]) {
        const next = (axis + 1) % 3
        // Face `axis` at its `next` side t; face `next` at its `axis` side s (its second other axis).
        quad(corner(axis, s, t, -1), corner(axis, s, t, 1), corner(next, t, 1, s), corner(next, t, -1, s))
      }
    }
  }
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) tri(corner(0, sx, sy, sz), corner(1, sy, sz, sx), corner(2, sz, sx, sy))
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2))
  return g
}

/** Box with softened edges (cushions, cabinets, ceramics). */
export function rbox(w: number, h: number, d: number, r: number, x: number, y: number, z: number, mat: Mat) {
  const radius = Math.max(0.05, Math.min(r, w / 2 - 0.05, h / 2 - 0.05, d / 2 - 0.05))
  const m = mesh(new RoundedBoxGeometry(w, h, d, radius > 1.2 ? 4 : 2, radius), mat)
  m.position.set(x, y + h / 2, z)
  return m
}

export function cylinder(r: number, h: number, x: number, y: number, z: number, mat: Mat, scaleZ = 1, rBottom = r, segments = r > 1.5 ? 36 : 14) {
  const m = mesh(new THREE.CylinderGeometry(r, rBottom, h, segments), mat)
  m.position.set(x, y + h / 2, z)
  m.scale.z = scaleZ
  return m
}

/** A shape made round its own middle (see shapes), put with that at (x, y, z). */
export function part(geo: THREE.BufferGeometry, x: number, y: number, z: number, mat: Mat) {
  const m = mesh(geo, mat)
  m.position.set(x, y, z)
  return m
}

/** A stuffed seat w × d, h thick, on `y`, corded along its edges. */
export function seatPad(g: THREE.Group, w: number, h: number, d: number, x: number, y: number, z: number, mat: Mat, look: CushionLook = {}) {
  const round = look.round ?? 3.6
  g.add(part(cushion(w, h, d, { crown: 1.8, round, ...look }), x, y + h / 2, z, mat))
  for (const s of [-1, 1]) g.add(part(piping(w - round * 0.55, d - round * 0.55, round * 0.8), x, y + h / 2 + s * (h / 2 - round * 0.28), z, mat))
}

/** A loose pillow standing up and leaning back, in two cloths' worth of filling. */
function throwPillow(size: number, x: number, y: number, z: number, mat: Mat, turn: number, seed: number, lean = 0.32) {
  const p = part(pillow(size, 15, size, seed), 0, 0, 0, mat)
  p.rotation.x = Math.PI / 2
  const g = new THREE.Group()
  g.add(p)
  g.rotation.set(-lean, turn, 0, 'YXZ')
  g.position.set(x, y + (size / 2) * Math.cos(lean) - 1.5, z)
  return g
}

/** Tapered round leg. */
export function leg(x: number, z: number, h: number, mat: Mat, rTop = 2, rBottom = 1.4) {
  return cylinder(rTop, h, x, 0, z, mat, 1, rBottom, 20)
}

/** Solid of revolution from a (radius, height) profile. */
export function lathe(profile: [number, number][], x: number, y: number, z: number, mat: Mat, segments = 48) {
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
export function random(seed: string) {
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
 * (a door's leaf faces and hidden frame, see buildScene) stay meshes of their own, marked as they were, as do those whose
 * shape is `shared` (a fan's).
 */
export function compact(g: THREE.Group): THREE.Group {
  g.updateMatrixWorld(true)
  const byMat = new Map<Mat, THREE.BufferGeometry[]>()
  const kept: THREE.Mesh[] = []
  let part = 0
  g.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || Array.isArray(o.material)) return
    // A shape that's shared stays as it is, only put in its place.
    if (o.userData.shared) {
      const m = new THREE.Mesh(o.geometry, o.material)
      o.matrixWorld.decompose(m.position, m.quaternion, m.scale)
      m.userData = { ...o.userData }
      m.castShadow = !o.userData.small
      m.receiveShadow = true
      kept.push(m)
      return
    }
    const round = roundOf(o.geometry)
    if (round) {
      round.around *= Math.max(o.scale.x, o.scale.z)
      round.along *= o.scale.y
    }
    const geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()
    o.geometry.dispose()
    // Its material's textures at true size, laid along the part as it was made (before it's turned into place).
    if ((o.material as THREE.Material).userData.cm && !o.userData.laid) {
      geo.scale(o.scale.x, o.scale.y, o.scale.z)
      cmUVs(geo, ++part, round)
      geo.scale(1 / o.scale.x, 1 / o.scale.y, 1 / o.scale.z)
    }
    geo.applyMatrix4(o.matrixWorld)
    if (o.userData.wallFace || o.userData.wallLining) {
      const m = new THREE.Mesh(geo, o.material)
      m.userData = { ...o.userData }
      m.castShadow = m.receiveShadow = true
      kept.push(m)
      return
    }
    for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') geo.deleteAttribute(k)
    if (!geo.getAttribute('uv')) geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(geo.getAttribute('position').count * 2), 2))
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
    m.castShadow = !mat.transparent || !!mat.userData.gives
    m.receiveShadow = true
    out.add(m)
  }
  return out
}

/**
 * Like `compact`, but moving door parts (see `DoorPart`) stay separate pieces, so they can still open and close. A door in
 * a wall (`wallT` thick) has each piece's two sides told apart, to be lit by the room each faces (see sides), and says how
 * far out of the middle of its wall it shuts (`shutAt`).
 */
function compactModel(g: THREE.Group, wallT?: number): THREE.Group {
  const parts = g.children.filter((c) => c.userData.door || c.userData.panel)
  if (!parts.length) return compact(g)
  parts.forEach((p) => g.remove(p))
  const out = compact(g)
  // Where the leaves are through the wall, shut.
  const planes: number[] = []
  const frame = [...out.children] as THREE.Mesh[]
  for (const p of parts) {
    const wrap = new THREE.Group()
    wrap.add(...p.children)
    const piece = new THREE.Group()
    piece.position.copy(p.position)
    piece.rotation.copy(p.rotation)
    if (p.userData.door) piece.userData.door = p.userData.door
    if (p.userData.small) piece.userData.small = true
    const merged = compact(wrap).children as THREE.Mesh[]
    if (wallT) {
      const plane = p.position.z + leafSides(merged, p.userData.door as DoorPart | undefined, p.position.z, wallT)
      // (A fan's flaps aren't where the window shuts.)
      if (!p.userData.small) planes.push(plane)
    }
    if (merged.length) piece.add(...merged)
    out.add(piece)
  }
  if (wallT) {
    out.userData.shutAt = planes.reduce((a, b) => a + b, 0) / planes.length
    frameSides(frame, out.userData.shutAt as number, wallT)
  }
  return out
}

/** Tell the two sides of a door's leaf (or a fixed panel, `door` left out) apart; how far its middle is from its piece's own, toward its own room. */
function leafSides(meshes: THREE.Mesh[], door: DoorPart | undefined, z: number, wallT: number) {
  // Its front faces its own room (the model's +z) shut: a leaf that turns is built open.
  const turn = door?.angle ?? 0
  const n: Sides['n'] = [-Math.sin(turn), 0, Math.cos(turn)]
  // (What's on it that's of a shared shape is all on one side of it, wherever that is.)
  const own = meshes.filter((m) => !m.userData.shared)
  const mid = middleOfLeaf(own.map((m) => m.geometry), n)
  const box = new THREE.Box3()
  for (const m of own.length ? own : meshes) box.union(new THREE.Box3().setFromBufferAttribute(m.geometry.getAttribute('position') as THREE.BufferAttribute))
  const at = box.getCenter(new THREE.Vector3())
  at.addScaledVector(new THREE.Vector3(...n), mid - at.dot(new THREE.Vector3(...n)))
  const sides = { n, at: at.toArray() as Sides['at'], ...(!door && { fixed: true }) }
  for (const m of meshes) {
    const face = (m.userData.wallFace as LeafFace | undefined)?.face ?? (m.userData.shared as 1 | -1 | undefined)
    if (face) onSide(m, face, sides)
    else sortSides(m, sides, mid, z + mid >= 0 ? 1 : -1, z + mid > wallT / 2 ? undefined : box)
  }
  return mid
}

/** The same for what stays put round it: its frame, cut where the leaf shuts in it, and a track, on the side of the wall it's on. */
function frameSides(meshes: THREE.Mesh[], plane: number, wallT: number) {
  const sides = { n: [0, 0, 1] as Sides['n'], at: [0, 0, 0] as Sides['at'], fixed: true }
  const reach = Math.max(0, ...meshes.map((m) => new THREE.Box3().setFromBufferAttribute(m.geometry.getAttribute('position') as THREE.BufferAttribute).max.z))
  for (const m of meshes) {
    if (plane > wallT / 2) onSide(m, 1, sides)
    // (All of a slim one may be behind a leaf that shuts at the wall's face: but its front.)
    else sortSides(m, sides, Math.min(plane, reach))
  }
}

function sortSides(m: THREE.Mesh, sides: Omit<Sides, 'front'>, mid: number, edge?: 1 | -1, box?: THREE.Box3) {
  const { geo, front } = sorted(m.geometry, sides.n, mid, edge, box)
  m.geometry.dispose()
  m.geometry = geo
  m.userData.sides = { ...sides, front } satisfies Sides
}

/**
 * A moving part of a door, curtain or blind: a leaf turning about its hinge (`angle` to close it), a panel sliding
 * (`slide` along x to open it, `slideZ` along z with it on a slant), a sash tilting at its top (`tilt` to open it), a curtain panel gathering toward its end of the track (`gather`), or a blind's fabric
 * rolling up (`roll`; its bottom bar rising with it).
 */
export interface DoorPart {
  angle?: number
  slide?: number
  /** Which way a panel slides (x unless said). */
  slideAxis?: 'x' | 'z'
  slideZ?: number
  tilt?: number
  /** (`clear`: where it hangs drawn clear of a door that's open through it, from its end of the track, at `x0`.) */
  gather?: { span: number; fabric: number; openTo: number; clear?: { x0: number; end: -1 | 1; offset: number; width: number } }
  roll?: { full: number; openTo: number; bar?: boolean; y0?: number; clear?: number }
}

/** How deep a panel of curtain folds: the same fabric over less width folds deeper. */
function drapeAmp(fabric: number, width: number) {
  const n = Math.max(2, Math.round(fabric / 14))
  return Math.min(8, Math.max(1.2, Math.sqrt(Math.max(0, (fabric / n / 2) ** 2 - (width / n / 2) ** 2)) / 2))
}

/**
 * Put a door, curtain or blind part in place, from shut (0) to open (1: a curtain or blind as far as it opens); a curtain or
 * blind on from there, till it's clear of a door that's open through it (2: see model/curtains).
 */
export function poseDoor(o: THREE.Object3D, open: number) {
  const d = o.userData.door as DoorPart
  if (d.angle !== undefined) o.rotation.y = (1 - open) * d.angle
  if (d.slide !== undefined) o.position[d.slideAxis ?? 'x'] = open * d.slide
  if (d.slideZ !== undefined) o.position.z = open * d.slideZ
  if (d.tilt !== undefined) o.rotation.x = open * d.tilt
  if (d.gather) {
    const { span, fabric, openTo, clear } = d.gather
    const on = clear ? Math.max(0, open - 1) : 0
    const wp = panelWidth(span, Math.min(1, open) * openTo) * (1 - on) + (clear?.width ?? 0) * on
    if (clear) o.position.x = clear.x0 - clear.end * clear.offset * on
    o.scale.x = wp / span
    o.scale.z = drapeAmp(fabric, wp) / drapeAmp(fabric, span)
  }
  if (d.roll) {
    const { full, openTo, bar, y0 = 0, clear = openTo } = d.roll
    const len = Math.max(1, full * (1 - Math.min(1, open) * openTo - Math.max(0, open - 1) * (clear - openTo)))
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
 * open. Built open, as doors are (see DoorPart).
 */
function turning(part: THREE.Object3D, at: { x: number; z: number }, angle: number) {
  const pivot = new THREE.Group()
  pivot.position.set(at.x, 0, at.z)
  const turn = new THREE.Group()
  turn.rotation.y = angle
  part.position.set(-at.x, 0, -at.z)
  turn.add(part)
  pivot.add(turn)
  pivot.userData.door = { angle: -angle } satisfies DoorPart
  return pivot
}

/** A sash built shut that tilts `angle` toward +z at its top to open, hinged along its bottom at y and z. */
function tilting(y: number, z: number, angle: number, build: (g: THREE.Group) => void) {
  const pivot = new THREE.Group()
  pivot.position.set(0, y, z)
  const inner = new THREE.Group()
  inner.position.set(0, -y, -z)
  build(inner)
  pivot.add(inner)
  pivot.userData.door = { tilt: angle } satisfies DoorPart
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

/** A door's panel that doesn't move, beside one that does: a piece of its own, to have two sides as that has (see sides). */
function fixedPanel() {
  const g = new THREE.Group()
  g.userData.panel = true
  return g
}

// ---------------------------------------------------------------------------
// People

/** A rounded limb from a to b. */
export function limb(a: THREE.Vector3, b: THREE.Vector3, r: number, mat: Mat, rEnd = r) {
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

/**
 * A person: H tall and W across the shoulders, skin, hair, top, trousers and shoes, in their plan footprint (front
 * toward +z). Standing on the floor; sitting on what they're on (`on.height` up, the floor without it), leaning back
 * into a sofa; or lying on it (head at the back of the footprint, on a pillow in bed), their shoes off. How they're
 * shaped is in person.ts.
 */
export function personModel(sym: PlanSymbol, mats: Materials, hl: boolean, on?: { height: number; type: string }): THREE.Group {
  const pose = sym.pose ?? 'stand'
  const look = personLook(sym)
  const { lean, raise } = restOn(on?.type)
  const shapes = figure({
    height: sym.height,
    width: sym.width,
    pose,
    longHair: look.longHair,
    seat: pose === 'sit' ? (on?.height ?? 0) : 0,
    lean: pose === 'sit' ? lean : pose === 'lie' ? raise : 0,
    shoes: pose !== 'lie' || !on,
    vary: look.vary,
  })
  // Lips a redder version of the skin, less so the darker it is.
  const skin = new THREE.Color(look.skin)
  const lips = `#${skin.clone().lerp(new THREE.Color('#8f3f3a'), 0.2 + 0.4 * skin.getHSL({ h: 0, s: 0, l: 0 }).l).getHexString()}`
  const stuff: Record<Stuff, THREE.Material> = {
    skin: mats.get(look.skin, hl, 'plastic'),
    lips: mats.get(lips, hl, 'plastic'),
    hair: mats.get(look.hair, hl, 'matte'),
    top: mats.get(look.top, hl, 'knit'),
    trousers: mats.get(look.trousers, hl, 'fabric'),
    shoes: mats.get(look.shoes, hl, 'fabric'),
    soles: mats.get('#e9e6df', hl, 'matte'),
    laces: mats.get('#efece6', hl, 'fabric'),
    white: mats.get('#dcd5cb', hl, 'gloss'),
    iris: mats.get('#5a3a22', hl, 'gloss'),
    pupil: mats.get('#0c0a09', hl, 'gloss'),
  }
  const g = new THREE.Group()
  for (const [of, geo] of shapes) g.add(mesh(geo, stuff[of]))
  // (Lying, full length along the footprint; otherwise its back at the footprint's.)
  g.position.set(0, pose === 'lie' ? (on?.height ?? 0) : 0, pose === 'lie' ? 0 : -sym.depth / 2 + sym.width * 0.25)
  const out = new THREE.Group()
  out.add(g)
  return out
}

// ---------------------------------------------------------------------------
// Models

export interface Kit {
  q: (color: string, finish?: Finish) => Mat
  glass: () => Mat
  frosted: () => Mat
  /** What its fittings are made of (see model/fittings): chrome, or `usual`, unless they've been given a metal. */
  fit: (usual?: Mat) => Mat
  /** Something that gives a little light of its own (a display), this strong. */
  emit: (color: string, level: number) => Mat
  /** A mirror's glass. */
  mirror: () => Mat
  tinted: () => Mat
  sheer: (color: string, opacity: number) => Mat
  /** The item's worktop (or `id`'s), laid by where it is in the room. */
  top: (id?: string) => Mat
}

/** A dining chair: turned legs, the back ones going up to a bent rail, on rails under an upholstered seat. */
function chair(k: Kit, x: number, z: number, rotDeg: number, w = 44, d = 46) {
  const g = new THREE.Group()
  const wood = k.q(COLORS.wood, 'wood')
  const seatY = 45
  const px = w / 2 - 3
  for (const sx of [-1, 1]) {
    const front = leg(0, 0, seatY - 2, wood, 1.9, 1.15)
    front.position.set(sx * px, (seatY - 2) / 2, d / 2 - 3.5)
    front.rotation.set(-0.05, 0, sx * 0.045)
    g.add(front)
    // The back leg and post, in one piece bent back above the seat.
    g.add(
      mesh(
        tube([[sx * (px + 1), 0, -d / 2 + 0.6], [sx * px, 22, -d / 2 + 3], [sx * px, seatY, -d / 2 + 4], [sx * (px - 0.4), 66, -d / 2 + 2.6], [sx * (px - 1), 83, -d / 2 - 0.6]], 1.55, false, 12, 26),
        wood,
      ),
    )
    // Rails under the seat, and a stretcher.
    g.add(box(1.9, 4.6, d - 9, sx * (px - 0.2), seatY - 7, 0, wood))
    g.add(limb(new THREE.Vector3(sx * (px + 0.6), 17, -d / 2 + 3), new THREE.Vector3(sx * (px + 0.9), 17, d / 2 - 3.6), 0.85, wood))
  }
  for (const s of [-1, 1]) g.add(box(w - 8, 4.6, 1.9, 0, seatY - 7, s * (d / 2 - 3.6), wood))
  seatPad(g, w - 3, 5, d - 6, 0, seatY - 2.4, 0.6, k.q(COLORS.fabric2, 'fabric'), { crown: 1.2, round: 2.2, seed: 3 })
  // The top rail, and one lower, bent round your back.
  g.add(part(bent(w - 1.6, 13, 2.1, 3.2, 1.2), 0, 71, -d / 2 + 1.2, wood))
  g.add(part(bent(w - 4, 4, 1.8, 2.6, 0.3), 0, 58.5, -d / 2 + 2.9, wood))
  g.position.set(x, 0, z)
  g.rotation.y = (-rotDeg * Math.PI) / 180
  return g
}

/** A dining table: boards joined into a top with an eased edge, on a set-in apron and tapered legs. */
function table(k: Kit, w: number, d: number, h: number) {
  const g = new THREE.Group()
  const top = 3.4
  const wood = k.q(COLORS.wood, 'wood')
  // The boards of the top, each with its own grain, with hardly a line between them.
  const n = Math.max(3, Math.round(d / 17))
  for (let i = 0; i < n; i++) g.add(box(w, top, d / n - 0.05, 0, h - top, -d / 2 + (d / n) * (i + 0.5), wood))
  const inset = 7
  for (const s of [-1, 1]) {
    g.add(box(w - inset * 2 - 6, 7.5, 2, 0, h - top - 7.5, s * (d / 2 - inset), wood))
    g.add(box(2, 7.5, d - inset * 2 - 6, s * (w / 2 - inset), h - top - 7.5, 0, wood))
  }
  for (const [sx, sz] of CORNERS) g.add(part(taper(4.2, 4.2, 6.8, 6.8, h - top), sx * (w / 2 - inset + 0.4), 0, sz * (d / 2 - inset + 0.4), wood))
  return g
}

function coffeeTable(k: Kit, w: number, d: number, h: number) {
  const g = new THREE.Group()
  const wood = k.q(COLORS.wood, 'wood')
  const dark = k.q(COLORS.woodDark, 'wood')
  const n = Math.max(2, Math.round(d / 18))
  for (let i = 0; i < n; i++) g.add(box(w, 3.4, d / n - 0.05, 0, h - 3.4, -d / 2 + (d / n) * (i + 0.5), wood))
  for (const s of [-1, 1]) g.add(box(w - 16, 4, 1.8, 0, h - 7.4, s * (d / 2 - 6), wood))
  // Lower shelf, of slats.
  const m = Math.max(4, Math.round((d - 14) / 7))
  for (let i = 0; i < m; i++) g.add(box(w - 14, 1.6, (d - 14) / m - 1.2, 0, 13, -(d - 14) / 2 + ((d - 14) / m) * (i + 0.5), dark))
  for (const [sx, sz] of CORNERS) {
    const l = leg(0, 0, h - 3.4, dark, 2.3, 1.3)
    l.position.set(sx * (w / 2 - 6), (h - 3.4) / 2, sz * (d / 2 - 6))
    l.rotation.set(sz * -0.07, 0, sx * 0.07)
    g.add(l)
  }
  // Books, a bowl and a cup, so it looks lived in.
  books(k, g, -w * 0.22, h, 0, [[25, 2.8, 18, 1], [22, 2.2, 16, 6]], 0.12)
  g.add(lathe([[0, 0], [4.2, 0], [4.6, 0.8], [8.6, 5], [10.6, 7.4], [10.2, 7.6], [8.1, 5.4], [4.2, 1.6], [0.1, 1.4]], w * 0.2, h, d * 0.06, k.q('#d9d2c6', 'ceramic')))
  return g
}

/** Books lying in a pile, the biggest first: each its size (cm) and color (of COLORS.books). */
export function books(k: Kit, g: THREE.Group, x: number, y: number, z: number, pile: [number, number, number, number][], turn = 0) {
  const paper = k.q('#efe9dc', 'plaster')
  let at = y
  pile.forEach(([w, t, d, c], i) => {
    const book = new THREE.Group()
    const cloth = k.q(COLORS.books[c % COLORS.books.length], 'cloth')
    book.add(box(w, 0.35, d, 0, 0, 0, cloth), box(w, 0.35, d, 0, t - 0.35, 0, cloth))
    book.add(box(w - 1.1, t - 0.7, d - 1, 0.2, 0.35, 0, paper))
    const spine = mesh(new THREE.CylinderGeometry(t / 2, t / 2, d, 12, 1, false, Math.PI, Math.PI), cloth)
    spine.rotation.x = Math.PI / 2
    spine.scale.x = 0.5
    spine.position.set(-w / 2 + 0.05, t / 2, 0)
    book.add(spine)
    book.position.set(x + (i % 2 ? 0.8 : 0), at, z)
    book.rotation.y = turn * (i % 2 ? -0.8 : 1)
    g.add(book)
    at += t
  })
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

function sofaTable(k: Kit, w: number, d: number, h: number) {
  const g = new THREE.Group()
  const wood = k.q(COLORS.wood, 'wood')
  const metal = k.q(COLORS.dark, 'metal')
  g.add(box(w, 3.2, d, 0, h - 3.2, 0, wood))
  g.add(box(w - 8, 2, d - 6, 0, 16, 0, wood)) // shelf
  for (const sx of [-1, 1]) {
    // A steel frame at each end.
    for (const sz of [-1, 1]) g.add(box(2.2, h - 3.2, 2.2, sx * (w / 2 - 4), 0, sz * (d / 2 - 3), metal))
    for (const y of [0, 13.8, h - 5.4]) g.add(box(2.2, 2.2, d - 8.2, sx * (w / 2 - 4), y, 0, metal))
  }
  // A lamp at one end, books and a vase at the other.
  const lx = w / 2 - Math.min(22, w * 0.18)
  tableLamp(k, g, lx, h, 0, 48)
  books(k, g, -w / 2 + 21, h, 0, [[24, 3, 17, 2], [22, 2.4, 15.5, 5], [18, 1.8, 13, 6]], 0.08)
  g.add(lathe([[0, 0], [4, 0], [4.6, 0.6], [6, 6], [5.2, 12], [2.6, 17], [2.2, 20], [3, 22.5], [2.6, 22.5], [1.8, 20], [0.1, 18]], -w / 2 + 44, h, 0, k.q('#cfc8bb', 'ceramic')))
  return g
}

/** A table lamp `h` high, off: a turned ceramic foot, a stem and a linen shade, open at both ends. */
export function tableLamp(k: Kit, g: THREE.Group, x: number, y: number, z: number, h: number) {
  const s = h / 48
  g.add(lathe([[0, 0], [6.4 * s, 0], [6.6 * s, 0.8 * s], [3 * s, 2 * s], [5.8 * s, 7 * s], [7.4 * s, 13 * s], [5.6 * s, 19 * s], [2 * s, 24 * s], [1.5 * s, 25 * s], [0.1, 25 * s]], x, y, z, k.q('#b9b1a3', 'ceramic')))
  g.add(cylinder(0.6 * s, 10 * s, x, y + 25 * s, z, k.q('#b08d57', 'metal')))
  const shade = mesh(new THREE.CylinderGeometry(9.5 * s, 13.5 * s, 20 * s, 48, 1, true), k.q('#efe8da', 'cloth'))
  shade.position.set(x, y + 38 * s, z)
  g.add(shade)
}

/** A sofa (or armchair): padded arms and back on a frame, seat and back cushions stuffed and corded, on turned legs. */
function sofa(k: Kit, w: number, d: number, h: number, seats: number) {
  const g = new THREE.Group()
  const frame = k.q(COLORS.fabric, 'fabric')
  const pad = k.q(COLORS.fabricLight, 'fabric')
  const legH = 9
  const arm = seats === 1 ? Math.min(18, w * 0.17) : Math.min(20, w * 0.09)
  const backT = Math.min(20, d * 0.22)
  const seatTop = 44
  const inner = w - 2 * arm
  const cw = inner / seats

  g.add(part(cushion(inner + 2, seatTop - 12 - legH, d - backT - 2, { round: 2.4, crown: 0.2, crease: 0.12 }), 0, legH + (seatTop - 12 - legH) / 2, backT / 2, frame)) // seat base
  g.add(part(cushion(w - 2, h - legH - 3, backT, { thin: 'z', round: 6, crown: 0.9, crease: 0.2, seed: 5 }), 0, legH + (h - legH - 3) / 2, -d / 2 + backT / 2, frame)) // back
  const armH = h * 0.72 - legH
  for (const s of [-1, 1]) g.add(part(cushion(arm, armH, d, { thin: 'x', round: 6, crown: 0.7, crease: 0.22, seed: 8 + s }), s * (w / 2 - arm / 2), legH + armH / 2, 0, frame))
  for (let i = 0; i < seats; i++) {
    const x = -inner / 2 + cw * (i + 0.5)
    seatPad(g, cw - 0.6, 14, d - backT + 1, x, seatTop - 14.5, backT / 2 + 0.6, pad, { round: 4.2, crown: 2.2, seed: 11 + i })
    const bh = (h - seatTop) * 1.02 + 5
    const back = part(cushion(cw - 1.5, bh, 15, { thin: 'z', round: 6.5, crown: 4.2, crease: 0.6, seed: 21 + i }), x, seatTop - 2 + bh / 2, -d / 2 + backT + 6, pad)
    back.rotation.x = -0.17
    g.add(back)
  }
  if (seats > 1) {
    const front = -d / 2 + backT + 20
    g.add(throwPillow(44, -(inner / 2 - 22), seatTop, front, k.q(COLORS.accent, 'knit'), 0.3, 2))
    g.add(throwPillow(42, inner / 2 - 21, seatTop, front, k.q('#d8d2c5', 'knit'), -0.26, 4))
    if (seats > 2) g.add(throwPillow(36, inner / 2 - 44, seatTop, front + 5, k.q('#6d7568', 'cloth'), -0.12, 6, 0.4))
  }
  for (const [sx, sz] of CORNERS) {
    const l = leg(0, 0, legH + 1, k.q(COLORS.woodDark, 'wood'), 2.3, 1.3)
    l.position.set(sx * (w / 2 - 7), (legH + 1) / 2, sz * (d / 2 - 7))
    l.rotation.set(sz * -0.12, 0, sx * 0.12)
    g.add(l)
  }
  return g
}

/** An L-shaped sofa: seats along the back and down the left side, arms at both open ends. */
function cornerSofa(k: Kit, w: number, d: number, h: number) {
  const g = new THREE.Group()
  const frame = k.q(COLORS.fabric, 'fabric')
  const pad = k.q(COLORS.fabricLight, 'fabric')
  const legH = 9
  const arm = Math.min(SOFA.arm, w * 0.12, d * 0.12)
  const back = Math.min(SOFA.back, d * 0.2, w * 0.2)
  const seat = Math.min(SOFA.seat, d * 0.6, w * 0.6)
  const seatTop = 44
  const L = -w / 2
  const T = -d / 2
  // Backs along the top and down the left.
  g.add(part(cushion(w, h - legH - 3, back, { thin: 'z', round: 6, crown: 0.6, crease: 0.2 }), 0, legH + (h - legH - 3) / 2, T + back / 2, frame))
  g.add(part(cushion(back, h - legH - 3, d - back + 6, { thin: 'x', round: 6, crown: 0.6, crease: 0.2, seed: 2 }), L + back / 2, legH + (h - legH - 3) / 2, T + back - 6 + (d - back + 6) / 2, frame))
  // Seat bases.
  const runX = w - back - arm
  const runY = d - seat - arm
  g.add(rbox(runX + 2, seatTop - 12 - legH, seat - back, 2, L + back + runX / 2, legH, T + back + (seat - back) / 2, frame))
  g.add(rbox(seat - back, seatTop - 12 - legH, runY + 2, 2, L + back + (seat - back) / 2, legH, T + seat + runY / 2, frame))
  // Arms at the two open ends.
  const armH = h * 0.72 - legH
  g.add(part(cushion(arm, armH, seat, { thin: 'x', round: 6, crown: 0.7, crease: 0.22, seed: 3 }), w / 2 - arm / 2, legH + armH / 2, T + seat / 2, frame))
  g.add(part(cushion(seat, armH, arm, { thin: 'z', round: 6, crown: 0.7, crease: 0.22, seed: 4 }), L + seat / 2, legH + armH / 2, d / 2 - arm / 2, frame))
  // Seat and back cushions: along the top run (including the corner), then down the side.
  const bh = (h - seatTop) * 1.02 + 5
  const nx = seatsAlong(runX)
  const cx = runX / nx
  for (let i = 0; i < nx; i++) {
    const x = L + back + cx * (i + 0.5)
    seatPad(g, cx - 0.6, 14, seat - back, x, seatTop - 14.5, T + back + (seat - back) / 2 + 0.6, pad, { round: 4.2, crown: 2.2, seed: 11 + i })
    const b = part(cushion(cx - 1.5, bh, 15, { thin: 'z', round: 6.5, crown: 4.2, crease: 0.6, seed: 21 + i }), x, seatTop - 2 + bh / 2, T + back + 6, pad)
    b.rotation.x = -0.17
    g.add(b)
  }
  const ny = seatsAlong(runY)
  const cy = runY / ny
  for (let i = 0; i < ny; i++) {
    const z = T + seat + cy * (i + 0.5)
    seatPad(g, seat - back, 14, cy - 0.6, L + back + (seat - back) / 2 + 0.6, seatTop - 14.5, z, pad, { round: 4.2, crown: 2.2, seed: 31 + i })
    const b = part(cushion(15, bh, cy - 1.5, { thin: 'x', round: 6.5, crown: 4.2, crease: 0.6, seed: 41 + i }), L + back + 6, seatTop - 2 + bh / 2, z, pad)
    b.rotation.z = 0.17
    g.add(b)
  }
  // Loose pillows in the corner and at the end.
  g.add(throwPillow(44, L + back + 25, seatTop, T + back + 22, k.q(COLORS.accent, 'knit'), 0.75, 2))
  g.add(throwPillow(38, L + back + 48, seatTop, T + back + 22, k.q('#6d7568', 'cloth'), 0.2, 6))
  g.add(throwPillow(44, w / 2 - arm - 24, seatTop, T + back + 21, k.q('#d8d2c5', 'knit'), -0.28, 4))
  const legs: [number, number][] = [
    [L + 6, T + 6],
    [w / 2 - 6, T + 6],
    [w / 2 - 6, T + seat - 6],
    [L + seat - 6, T + seat - 6],
    [L + seat - 6, d / 2 - 6],
    [L + 6, d / 2 - 6],
  ]
  for (const [x, z] of legs) g.add(leg(x, z, legH, k.q(COLORS.woodDark, 'wood'), 2.3, 1.4))
  return g
}

/**
 * A bed's padded sides (see model/beds): a rail down each side and one across its foot, and another at its head if it has
 * no headboard, soft all round; and what holds the mattress between them, on feet out of sight.
 */
function paddedRails(k: Kit, g: THREE.Group, s: PaddedSides, w: number, d: number, atHead: boolean, cloth: Mat) {
  const [high, mid] = [s.y1 - s.y0, (s.y0 + s.y1) / 2]
  g.add(box(w - 24, s.y0, d - 24, 0, 0, 0, k.q('#1d1c1b', 'satin')))
  g.add(box(w - 2 * PAD + 2, 6, d - 2 * PAD, 0, s.y0, 0, cloth))
  // (Plain, it's one long cushion, its edges only softened; in pieces, each swells.)
  const soft = (thin: 'x' | 'z', seed: number) => ({ thin, round: s.look === 'plain' ? 3 : 2.8, crown: s.look === 'plain' ? 0.5 : 1.3, crease: 0.12, seed })
  // Down its sides, from the headboard to the foot's rail, which goes right across.
  const [z0, z1] = [-d / 2 + (atHead ? PAD - 0.6 : AT_HEAD - 3), d / 2 - PAD + 0.6]
  const len = (z1 - z0) / s.along
  for (const side of [-1, 1]) for (let i = 0; i < s.along; i++) g.add(part(cushion(PAD, high, len - 0.2, soft('x', 71 + i)), side * (w / 2 - PAD / 2), mid, z0 + len * (i + 0.5), cloth))
  const wide = w / s.across
  for (const end of atHead ? [-1, 1] : [1]) for (let i = 0; i < s.across; i++) g.add(part(cushion(wide - 0.2, high, PAD, soft('z', 91 + i)), -w / 2 + wide * (i + 0.5), mid, end * (d / 2 - PAD / 2), cloth))
}

/**
 * A bed: an upholstered headboard and wooden frame, a mattress, a duvet hanging over its sides, pillows and a throw. Its
 * frame on legs, a platform or upholstered; its headboard as chosen, or none (it's then right up against what's behind it).
 * With padded sides, the mattress is down between them, and the duvet tucked in.
 */
function bed(k: Kit, sym: PlanSymbol, w: number, d: number, h: number, pillows: number) {
  const g = new THREE.Group()
  const style = styleOf(sym)
  const chosen = sym.bed?.head
  const sides = paddedSides(sym)
  // How much further back it all is with no headboard behind it.
  const up = chosen === false && !sides ? 7.5 : 0
  const legH = style === 'rails' ? 9 : 6
  const frameTop = Math.max(legH + 14, h - 20)
  const wood = sym.bed?.frame ? stuffMat(k, stuffOf(sym.bed.frame)) : style === 'platform' ? k.q('#b08a5c', 'veneer') : style === 'upholstered' || sides ? k.q(COLORS.headboard, 'fabric') : k.q(COLORS.woodDark, 'wood')
  if (sides) paddedRails(k, g, sides, w, d, chosen === false, wood)
  else if (style === 'rails') {
    // Side and end rails, and slats' worth of base between them.
    for (const s of [-1, 1]) g.add(box(3, frameTop - legH, d - 9 + up, s * (w / 2 - 1.5), legH, 4.5 - up / 2, wood))
    g.add(box(w, frameTop - legH, 3, 0, legH, d / 2 - 1.5, wood))
    g.add(box(w - 6, 4, d - 12 + up, 0, frameTop - 8, 1 - up / 2, wood))
    for (const [sx, sz] of CORNERS) g.add(part(taper(3.4, 3.4, 5.5, 5.5, legH), sx * (w / 2 - 6), 0, sz * (d / 2 - 7), wood))
  } else {
    // A base all round, over a dark plinth set back under it, so it seems to float.
    // (In from the duvet's edges, whose corners are round.)
    const [bw, bd] = [w - 6, d - 3.5]
    g.add(box(w - 28, legH, d - 24, 0, 0, -4, k.q('#1d1c1b', 'satin')))
    if (style === 'platform') g.add(box(bw, frameTop - legH, bd, 0, legH, -1.75, wood))
    else g.add(part(cushion(bw, frameTop - legH, bd, { round: 2.5, crown: 0.2, crease: 0.08, seed: 21 }), 0, (legH + frameTop) / 2, -1.75, wood))
  }
  const linen = k.q(COLORS.white, 'cloth')
  // The mattress: how wide it is, and from where to where.
  const [mw, m0, m1] = sides ? [sides.mattress.width - 0.4, -d / 2 + AT_HEAD, d / 2 - PAD - 0.2] : [w - 5, -d / 2 + 9.5 - up, d / 2 - 3.5]
  g.add(part(cushion(mw, h - frameTop + 5, m1 - m0, { round: 5, crown: 0.6, crease: 0.15 }), 0, frameTop - 5 + (h - frameTop + 5) / 2, (m0 + m1) / 2, linen))
  // The duvet, from under the pillows to over the end, its head folded back.
  // (Between padded sides, it only goes down to them, its hem out of sight behind their padding.)
  const [dw, end] = sides ? [mw - 0.5, m1 - 0.5] : [w - 1, d / 2 - 1]
  const duvetD = Math.max(d * 0.5, end + d / 2 - 61)
  const hang = sides ? Math.max(5, h - sides.y1 + 3) : Math.min(26, h - legH - 8)
  const z = end - duvetD / 2
  const foot = Math.min(20, hang)
  g.add(part(cover(dw, duvetD, hang, foot, 5.5, 3), 0, h, z, k.q(COLORS.sheet, 'cloth')))
  g.add(part(cover(dw, duvetD, hang, foot, 5.5, 3, { from: 0, to: 26, lift: 1.6, less: 1 }), 0, h, z, linen))
  g.add(part(cover(dw, duvetD, hang, foot, 5.5, 3, { from: duvetD - 62, to: duvetD - 14, lift: 1.1, less: sides ? 1.5 : 5 }), 0, h, z, k.q(COLORS.accent2, 'knit')))
  // Two rows of pillows, the back ones leaning on the headboard.
  const across = sides ? mw : w - 12
  const pw = across / pillows
  for (let i = 0; i < pillows; i++) {
    const x = -across / 2 + pw * (i + 0.5)
    const back = part(pillow(Math.min(pw - 2, 74), 18, 48, 3 + i), x, h + 18, -d / 2 + 21 - up, linen)
    back.rotation.x = 0.98
    g.add(back)
    const front = part(pillow(Math.min(pw - 5, 68), 17, 44, 6 + i), x, h + 10.5, -d / 2 + 41 - up, k.q(COLORS.sheet, 'cloth'))
    front.rotation.x = 0.5
    g.add(front)
  }
  if (chosen === false) return g
  // (With padded sides it's as wide as they are, and in their fabric.)
  const hw = sides ? w : w + 6
  if (chosen && chosen !== true) {
    const look = HEADS[chosen.look]
    const stuff = stuffOf(chosen.stuff ?? (chosen.look === 'wood' ? (sides ? undefined : sym.bed?.frame) ?? 'wood:#c09466' : headCloth(sym)))
    headboard(k, g, { x0: -hw / 2, x1: hw / 2, y0: 0, y1: chosen.height ?? BED_HEAD.height, back: 0, out: look.out + (chosen.look === 'wood' ? 1 : 0), look: chosen.look, stuff, n: headPieces(chosen.look, hw) }, -d / 2)
    return g
  }
  // The headboard: upholstered in upright panels.
  const n = Math.max(3, Math.round(hw / 24))
  const cloth = sides ? wood : k.q(COLORS.headboard, 'fabric')
  g.add(box(hw, 108, 4, 0, 0, -d / 2 + 2, cloth))
  for (let i = 0; i < n; i++)
    g.add(part(cushion(hw / n - 0.3, 80, 6, { thin: 'z', round: 2.8, crown: 1.7, crease: 0.12, seed: 50 + i }), -hw / 2 + (hw / n) * (i + 0.5), 69, -d / 2 + 6.5, cloth))
  return g
}

/** Colors that are wood, wherever a front or a frame comes in a choice of colors. */
const WOODS = new Set([COLORS.wood, COLORS.woodDark, COLORS.woodLight, COLORS.door, COLORS.barn, COLORS.barnDark, '#c19a6b', '#6e4b33'].map((c) => c.toLowerCase()))
const frontFinish = (color: string): Finish => (WOODS.has(color.toLowerCase()) ? 'wood' : 'satin')

/** A wooden door's color, and how it's finished, on its leaf and on a panel over it (see panelOver). */
export function doorFinish(sym: PlanSymbol): { color: string; finish: Finish } {
  const color = frameOf(sym)?.hex ?? COLORS.door
  return { color, finish: styleOf(sym) === 'panels' || doorFit(sym) === 'wall' ? frontFinish(color) : woodFinish(color) ? 'wood' : 'satin' }
}

/** A round bar handle `len` long on two posts, its middle at (x, y), standing out from z: across, or upright. (Of the item's fittings' metal, if they've been given one.) */
export function barHandle(k: Kit, g: THREE.Group, len: number, x: number, y: number, z: number, upright = false, metal: Mat = k.fit(k.q('#c4c2bd', 'brushed')), r = 0.55) {
  const out = 2.7
  const bar = mesh(new THREE.CapsuleGeometry(r, len - 2 * r, 5, 14), metal)
  if (!upright) bar.rotation.z = Math.PI / 2
  bar.position.set(x, y, z + out)
  g.add(bar)
  for (const s of [-1, 1]) {
    const o = s * (len / 2 - Math.min(3, len * 0.15))
    const post = mesh(new THREE.CylinderGeometry(r * 0.75, r * 0.95, out, 12), metal)
    post.rotation.x = Math.PI / 2
    post.position.set(x + (upright ? 0 : o), y + (upright ? o : 0), z + out / 2)
    g.add(post)
  }
}

/** A turned knob at (x, y), standing out from z. */
export function knob(k: Kit, g: THREE.Group, x: number, y: number, z: number, metal: Mat = k.q('#b08d57', 'metal')) {
  const m = lathe([[0.1, 0], [0.9, 0], [0.7, 0.3], [0.55, 1.1], [1.15, 1.7], [1.45, 2.2], [1.25, 2.7], [0.1, 2.9]], 0, 0, 0, metal, 24)
  m.rotation.x = Math.PI / 2
  m.position.set(x, y, z)
  g.add(m)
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
  pull: Pull,
  pullAt: PullAt = 'top',
  side = 1,
) {
  g.add(box(w, h, 1.9, x, y, z, k.q(color, frontFinish(color))))
  pullOn(k, g, w, h, x, y, z + 0.95, pull, pullAt, side)
}

type Pull = 'bar' | 'post' | 'knob' | 'none'
type PullAt = 'top' | 'middle' | 'side' | 'bottom'

/** A front's handle, on its face at z, in its usual metal or another; `edge`: how far from the front's edge, where it's by one. */
function pullOn(k: Kit, g: THREE.Group, w: number, h: number, x: number, y: number, z: number, pull: Pull, pullAt: PullAt, side: number, metal?: Mat, edge = pullAt === 'side' ? 4.5 : 5.5) {
  if (pull === 'none') return
  const by = pullAt === 'side' ? x + side * (w / 2 - edge) : x
  if (pull === 'knob') knob(k, g, by, y + h / 2, z, metal)
  else if (pull === 'bar') barHandle(k, g, Math.min(w * 0.5, 32), x, pullAt === 'top' ? y + h - edge : pullAt === 'bottom' ? y + edge : y + h / 2, z, false, metal)
  else barHandle(k, g, Math.min(h * 0.4, 36), by, y + h / 2, z, true, metal)
}

function nightstand(k: Kit, sym: PlanSymbol, w: number, d: number, h: number) {
  if (styleOf(sym) !== 'legs') return bedside(k, sym)
  const g = new THREE.Group()
  const legH = 12
  const j = sym.joinery
  const wood = j?.body ? stuffMat(k, bedsideOf(sym).body) : k.q(COLORS.wood, 'wood')
  const topMat = j?.top ? stuffMat(k, bedsideOf(sym).topOf) : wood
  const t = 1.8
  // A case round two drawers set into it.
  g.add(box(w, t, d, 0, h - t, 0, topMat), box(w, t, d - 1, 0, legH, -0.5, wood), box(w - 2 * t, h - legH - 2 * t, t, 0, legH + t, -d / 2 + t / 2, wood))
  for (const s of [-1, 1]) g.add(box(t, h - legH - 2 * t, d - 1, s * (w / 2 - t / 2), legH + t, -0.5, wood))
  g.add(box(w - 2 * t, h - legH - 2 * t, 1, 0, legH + t, -2, k.q('#2a201a', 'matte')))
  for (const [sx, sz] of CORNERS) {
    const l = leg(0, 0, legH, k.q(COLORS.woodDark, 'wood'), 1.7, 1)
    l.position.set(sx * (w / 2 - 5), legH / 2, sz * (d / 2 - 5))
    l.rotation.set(sz * -0.1, 0, sx * 0.1)
    g.add(l)
  }
  const dh = (h - legH - 2 * t) / 2
  for (let i = 0; i < 2; i++) front(k, g, w - 2 * t - 0.6, dh - 0.5, 0, legH + t + 0.25 + i * dh, d / 2 - 1.6, j?.body ? bedsideOf(sym).body.hex : COLORS.woodLight, 'knob')
  if (hasLamp(sym)) tableLamp(k, g, w * 0.12, h, -d * 0.12, 42)
  books(k, g, -w * 0.24, h, d * 0.16, [[15, 2.4, 10.5, 1], [13.5, 1.8, 10, 3]], 0.3)
  return g
}

interface WardrobeOpts {
  doors: 'hinged' | 'sliding'
  glass: boolean
  /** A plain panel instead of doors at the left end, this long (where a corner wardrobe's other run stands in front). */
  blind?: number
}

/** A glass door in a frame `f` wide: slim and of dark metal, as usual, or another. */
function glassDoor(k: Kit, g: THREE.Group, w: number, h: number, x: number, y: number, z: number, frame: Mat = k.q('#2b2a29', 'metal'), f = 2) {
  for (const s of [-1, 1]) g.add(box(f, h, 2, x + s * (w / 2 - f / 2), y, z, frame))
  for (const yy of [y, y + h - f]) g.add(box(w - 2 * f, f, 2, x, yy, z, frame))
  g.add(box(w - 2 * f, h - 2 * f, 0.4, x, y + f, z, k.tinted()))
}

/** Something hanging on a hanger from a rail at (x, y, z), `len` long: shoulders, and cloth in folds down from them. */
function garment(k: Kit, g: THREE.Group, x: number, y: number, z: number, len: number, across: number, color: string, seed: number) {
  const hook = mesh(new THREE.TorusGeometry(1.3, 0.16, 6, 14, Math.PI * 1.4), k.q(COLORS.chrome, 'chrome'))
  hook.position.set(x, y + 0.4, z)
  hook.rotation.y = Math.PI / 2
  g.add(hook)
  const n = 22
  const rows = 9
  const pos: number[] = []
  const idx: number[] = []
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2
      const t = j / rows
      // Down from the shoulders: sloping, then hanging a little wider, folded deeper toward the hem.
      const half = (across / 2) * (0.96 + 0.06 * t)
      const c = Math.cos(a)
      const s = Math.sin(a)
      const slope = Math.abs(c) * 5.5 * (j === 0 ? 1 : Math.max(0, 1 - t * 6))
      const fold = Math.sin(a * 5 + seed) * 0.55 * t + Math.sin(a * 9 + seed * 2.3) * 0.3 * t
      pos.push(x + s * (1.1 + fold + t * 0.5), y - 3.4 - t * len - slope, z + c * half)
    }
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < n; i++) {
      const a = j * n + i
      const b = j * n + ((i + 1) % n)
      idx.push(a, b, a + n, b, b + n, a + n)
    }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  g.add(mesh(geo, k.q(color, 'cloth')))
}

/** What shows through glass doors: a rail of clothes, folded ones on the shelf above and boxes below. */
function wardrobeInside(k: Kit, g: THREE.Group, w: number, d: number, h: number, plinth: number) {
  const rand = random(`${w}x${d}x${h}`)
  const wood = k.q(COLORS.woodLight, 'wood')
  const cloths = ['#d9d4c9', '#3a4450', '#8a7364', '#6d7568', '#b9b1a3', '#4a3f3a', '#a9764f', '#c7ccd0', '#2f3338']
  const pick = () => cloths[Math.floor(rand() * cloths.length)]
  const shelf = h - 40
  g.add(box(w - 4, 1.8, d - 6, 0, shelf, -1, wood))
  const rail = cylinder(1.1, w - 5, 0, 0, 0, k.q(COLORS.chrome, 'chrome'), 1, 1.1, 14)
  rail.rotation.z = Math.PI / 2
  rail.position.set(0, h - 48, 0)
  g.add(rail)
  for (let x = -w / 2 + 6; x < w / 2 - 6; x += 3.6 + rand() * 2.6) {
    if (rand() < 0.08) x += 8
    garment(k, g, x, h - 49, 0, Math.min(h - 49 - plinth - 16, 58 + rand() * 48), d * 0.72, pick(), rand() * 9)
  }
  // Folded piles on the shelf.
  for (let x = -w / 2 + 20; x < w / 2 - 16; x += 34 + rand() * 6) {
    const n = 2 + Math.floor(rand() * 3)
    for (let i = 0; i < n; i++) g.add(part(cushion(28, 5, d * 0.6, { round: 2.2, crown: 0.4, crease: 0.35, seed: i + Math.round(x) }), x, shelf + 1.8 + 2.5 + i * 4.9, -1, k.q(pick(), 'cloth')))
  }
  g.add(box(w - 4, 1.8, d - 6, 0, plinth + 1, -1, wood))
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
      barHandle(k, g, 36, x + side * (dw / 2 - 1), y + dh / 2, z + 1, true, k.q('#2b2a29', 'metal'))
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

const ORNAMENT_COLORS = ['#f1ece2', '#33475e', '#b99a62', '#8fa394', '#a4674c', '#ddd5c6', '#434a52', '#6b3a2a']

/**
 * Ornaments along a shelf from x0 to x1 at height y (up to maxH tall), in a cabinet `d` deep: vases, bowls, plates,
 * figures. The last is made smaller where there's less room left for it, or left out where it'd be too small for what it is.
 */
export function ornaments(k: Kit, g: THREE.Group, rand: () => number, x0: number, x1: number, y: number, d: number, maxH: number) {
  let x = x0 + 3
  while (x < x1 - 8) {
    const kind = Math.floor(rand() * 4)
    const mat = k.q(ORNAMENT_COLORS[Math.floor(rand() * ORNAMENT_COLORS.length)], 'ceramic')
    const z = -d * 0.12 + (rand() - 0.5) * d * 0.15
    /** As big as there's room for: half of what's left before the end of the shelf. */
    const fit = (r: number) => Math.min(r, (x1 - x) / 2)
    if (kind === 0) {
      // A vase.
      const vh = Math.min(maxH - 2, 12 + rand() * 18)
      const r = fit(2.5 + rand() * 3)
      g.add(lathe([[0.1, 0], [r * 0.6, 0], [r * 0.68, vh * 0.03], [r * 0.95, vh * 0.22], [r, vh * 0.38], [r * 0.82, vh * 0.58], [r * 0.45, vh * 0.78], [r * 0.4, vh * 0.88], [r * 0.6, vh], [r * 0.5, vh], [r * 0.32, vh * 0.86], [0.1, vh * 0.7]], x + r, y, z, mat, 32))
      x += 2 * r + 4 + rand() * 4
    } else if (kind === 1) {
      // A bowl.
      const r = fit(5 + rand() * 4)
      if (r < 4.5) break
      g.add(lathe([[0.1, 0], [r * 0.42, 0], [r * 0.45, 0.6], [r * 0.8, r * 0.26], [r, r * 0.55], [r * 0.95, r * 0.55], [r * 0.74, r * 0.3], [r * 0.4, 1.2], [0.1, 1]], x + r, y, z, mat, 36))
      x += 2 * r + 4
    } else if (kind === 2) {
      // A plate on its edge, leaning on the back.
      const full = Math.min(maxH / 2 - 1, 7 + rand() * 4)
      const r = fit(full)
      if (r < Math.min(full, 6)) break
      const plate = cylinder(r, 0.8, 0, 0, 0, mat, 1, r, 28)
      plate.rotation.x = Math.PI / 2 - 0.15
      plate.position.set(x + r, y + r, -d / 2 + 5)
      g.add(plate)
      x += 2 * r + 3
    } else {
      // A small figure: a body and a head. (There's always room for one.)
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

// ---------- The living room's own furniture (see model/living) ----------

/** One of them in 3D: what it's made of, as materials. */
interface LivingKit {
  k: Kit
  is: Living
  body: Mat
  front: Mat
  top: Mat
  metal?: Mat
}

function livingKit(kit: Kit, sym: PlanSymbol): LivingKit {
  // (Its wood's finished as it's always been, as the doors' and the kitchen's is: to match them.)
  const k: Kit = { ...kit, q: (color, finish) => kit.q(color, finish === 'veneer' ? 'wood' : finish) }
  const is = livingOf(sym)
  return { k, is, body: stuffMat(k, is.body), front: stuffMat(k, is.front.stuff), top: stuffMat(k, is.top), metal: is.metal && k.q(is.metal.hex, is.metal.look) }
}

/** How a door's handle goes on it: the usual one, and where a bar and a knob go when they're chosen. */
type Pulls = Record<'usual' | 'bar' | 'knob', [Pull, PullAt]>
const DRAWER_PULLS: Pulls = { usual: ['bar', 'top'], bar: ['bar', 'top'], knob: ['knob', 'middle'] }
const DOOR_PULLS: Pulls = { usual: ['post', 'side'], bar: ['post', 'side'], knob: ['knob', 'side'] }
const BUFFET_PULLS: Pulls = { ...DOOR_PULLS, usual: ['bar', 'top'], bar: ['bar', 'top'] }
const CUPBOARD_PULLS: Pulls = { ...DOOR_PULLS, usual: ['knob', 'middle'], knob: ['knob', 'middle'] }

/** A door (or a drawer's front) of one, over `r`, its face at z: in its look, with its handle by `side` (1: its right). */
function livingFront({ k, is, front, metal }: LivingKit, g: THREE.Group, r: Rect, z: number, pulls: Pulls, side = 1) {
  const [w, h, x] = [r.x1 - r.x0, r.y1 - r.y0, (r.x0 + r.x1) / 2]
  if (is.front.look === 'panels') g.add(box(w, h, 1.9, x, r.y0, z - 0.95, front))
  else frontOn(k, g, is.front, r, z - (is.front.slats ? slatRelief(is.front.slats) : 1.9))
  const [pull, at] = is.handle === 'none' ? (['none', 'top'] as const) : pulls[is.handle ?? 'usual']
  // (On a frame round a panel: in the middle of its rail, or on the panel, which is set back.)
  const framed = is.front.look === 'frames' || is.front.look === 'cane'
  pullOn(k, g, w, h, x, r.y0, framed && at === 'middle' ? z - 0.9 : z, pull, at, side, metal, framed ? Math.min(5.5, w * 0.2, h * 0.24) / 2 : undefined)
}

/**
 * Where a row of n slatted doors goes in `q`, their faces at z: set into a frame of the body's, `rim` wide round them and
 * hardly there between them, out to their faces, so what's behind the slats doesn't show at their ends.
 */
function slattedRow({ is, body }: LivingKit, g: THREE.Group, n: number, q: Rect, z: number, rim: number): Rect[] {
  const deep = slatRelief(is.front.slats!)
  const r = { x0: q.x0 + rim, x1: q.x1 - rim, y0: q.y0 + rim, y1: q.y1 - rim }
  const bar = (x0: number, x1: number, y0: number, y1: number) => g.add(box(x1 - x0, y1 - y0, deep, (x0 + x1) / 2, y0, z - deep / 2, body))
  if (rim) {
    bar(q.x0, r.x0, q.y0, q.y1)
    bar(r.x1, q.x1, q.y0, q.y1)
    bar(r.x0, r.x1, q.y0, r.y0)
    bar(r.x0, r.x1, r.y1, q.y1)
  }
  const post = 0.6
  const each = (r.x1 - r.x0 - post * (n - 1)) / n
  return Array.from({ length: n }, (_, i) => {
    const x0 = r.x0 + i * (each + post)
    if (i) bar(x0 - post, x0, r.y0, r.y1)
    return { x0: x0 + 0.15, x1: x0 + each - 0.15, y0: r.y0 + 0.15, y1: r.y1 - 0.15 }
  })
}

/** A row of n doors side by side, w across, 0.8 between them. */
const doorRow = (w: number, n: number, y0: number, y1: number): Rect[] =>
  Array.from({ length: n }, (_, i) => ({ x0: -w / 2 + (w / n) * i + 0.4, x1: -w / 2 + (w / n) * (i + 1) - 0.4, y0, y1 }))

/** A glass door of one, over `r`, its middle through at z: framed in dark metal, or in what its fronts are made of. */
function livingGlass({ k, is, front }: LivingKit, g: THREE.Group, r: Rect, z: number) {
  const at = [r.x1 - r.x0, r.y1 - r.y0, (r.x0 + r.x1) / 2, r.y0, z] as const
  if (is.framed) glassDoor(k, g, ...at, front, WOOD_FRAME)
  else glassDoor(k, g, ...at)
}
const WOOD_FRAME = 4

/** A display (China) cabinet: a cupboard below and a vitrine above, glass doors and shelves of ornaments unless solid. */
function displayCabinet(kit: Kit, sym: PlanSymbol, w: number, d: number, h: number) {
  const g = new THREE.Group()
  const u = livingKit(kit, sym)
  const { k, is, body } = u
  const plinth = 8
  const lower = Math.min(85, h * 0.42)
  g.add(box(w - 2, plinth, d - 4, 0, 0, -1, k.q(COLORS.dark, 'satin')))
  g.add(box(w, h - plinth, 1.8, 0, plinth, -d / 2 + 0.9, body))
  for (const s of [-1, 1]) g.add(box(1.8, h - plinth, d, s * (w / 2 - 0.9), plinth, 0, body))
  g.add(box(w, 1.8, d, 0, plinth, 0, body))
  g.add(rbox(w + 3, 3.5, d + 2, 0.6, 0, h - 3.5, 0.5, u.top)) // cornice
  g.add(rbox(w + 1.5, 2.5, d + 1.5, 0.5, 0, lower, 0.6, u.top)) // ledge between cupboard and vitrine
  const n = Math.max(2, Math.round(w / 55))
  const face = d / 2 - 0.05
  // (Slatted, its doors go between its sides, which frame them.)
  const doors = (y0: number, y1: number, from: number, to: number) => (is.front.slats ? slattedRow(u, g, n, { x0: -w / 2 + 1.8, x1: w / 2 - 1.8, y0: from, y1: to }, face, 0) : doorRow(w, n, y0, y1))
  const side = (i: number) => (i % 2 ? -1 : 1)
  doors(plinth + 1.5, lower - 1, plinth + 1.8, lower).forEach((r, i) => livingFront(u, g, r, face, CUPBOARD_PULLS, side(i)))
  const y0 = lower + 2.5
  const y1 = h - 3.5
  if (!hasGlass(sym)) {
    doors(y0 + 0.5, y1 - 0.5, y0, y1).forEach((r, i) => livingFront(u, g, r, face, DOOR_PULLS, side(i)))
    return g
  }
  showcase(k, g, sym.id, w, d, y0, y1)
  doorRow(w, n, y0 + 0.5, y1 - 0.5).forEach((r, i) => {
    livingGlass(u, g, r, d / 2 - 1)
    // Its little knob: on the glass by a slim frame, on a wooden one.
    const x = (r.x0 + r.x1) / 2 + side(i) * (is.framed ? (r.x1 - r.x0 - WOOD_FRAME) / 2 : w / n / 2 - 5)
    if (is.handle === 'bar') barHandle(k, g, 24, x, y0 + 40, d / 2, true, u.metal)
    else if (is.handle !== 'none') g.add(mesh(new THREE.SphereGeometry(1.2, 12, 8), u.metal ?? k.q(COLORS.chrome, 'chrome')).translateX(x).translateY(y0 + 40).translateZ(d / 2 + 0.6))
  })
  return g
}

/** How thick a top is that's a board of its own: of wood, or of stone. */
const boardThick = (is: Living) => (is.top.kind === 'stone' ? 2 : 3)

/** A sideboard (buffet) on legs: doors, wood or glass with ornaments behind. */
function sideboard(kit: Kit, sym: PlanSymbol, w: number, d: number, h: number) {
  const g = new THREE.Group()
  const u = livingKit(kit, sym)
  const { k, is, body } = u
  const legH = 14
  for (const [sx, sz] of CORNERS) g.add(leg(sx * (w / 2 - 6), sz * (d / 2 - 5), legH, k.q(COLORS.dark, 'metal'), 1.4, 1))
  const t = boardThick(is)
  const high = h - legH - t
  const n = Math.max(2, Math.round(w / 50))
  const face = d / 2 - 0.05
  g.add(rbox(w + 2, t, d + 1.5, 0.8, 0, h - t, 0, u.top))
  if (hasGlass(sym)) {
    g.add(box(w, high, 1.8, 0, legH, -d / 2 + 0.9, body))
    for (const s of [-1, 1]) g.add(box(1.8, high, d, s * (w / 2 - 0.9), legH, 0, body))
    g.add(box(w, 1.8, d, 0, legH, 0, body))
    showcase(k, g, sym.id, w, d, legH + 1.8, h - t)
    doorRow(w, n, legH + 0.5, legH + high - 0.5).forEach((r, i) => {
      livingGlass(u, g, r, d / 2 - 1)
      if (is.handle && is.handle !== 'none') pullOn(k, g, r.x1 - r.x0, r.y1 - r.y0, (r.x0 + r.x1) / 2, r.y0, d / 2, ...DOOR_PULLS[is.handle], i % 2 ? -1 : 1, u.metal)
    })
    return g
  }
  // Its doors on its front, or slatted ones set into it.
  const front = is.front.slats ? face - slatRelief(is.front.slats) : d / 2 - 2
  g.add(rbox(w, high, front + d / 2, 0.6, 0, legH, (front - d / 2) / 2, body))
  const doors = is.front.slats ? slattedRow(u, g, n, { x0: -w / 2, x1: w / 2, y0: legH, y1: legH + high }, face, 0.9) : doorRow(w, n, legH + 0.5, legH + high - 0.5)
  doors.forEach((r, i) => livingFront(u, g, r, face, BUFFET_PULLS, i % 2 ? -1 : 1))
  return g
}

/** An espresso machine with its portafilter and a cup, and a grinder beside it, on a counter at height y. */
function espresso(k: Kit, g: THREE.Group, x: number, y: number, z: number, body = '#d4d4d8') {
  const chrome = k.q(COLORS.chrome, 'chrome')
  const steel = k.q(body, 'brushed')
  const black = k.q('#1d1d1f', 'plastic')
  // A back, a head over the cups, a drip tray under them; on feet.
  g.add(box(31, 30, 15, x, y + 1.5, z - 6, steel))
  g.add(box(31, 11, 29, x, y + 22, z + 1, steel))
  g.add(box(31, 5, 29, x, y + 1.5, z + 1, steel))
  for (const [sx, sz] of CORNERS) g.add(cylinder(1.3, 1.6, x + sx * 13, y, z + 1 + sz * 11.5, black))
  for (let i = 0; i < 9; i++) g.add(box(0.7, 0.5, 12, x - 11.2 + i * 2.8, y + 6.5, z + 8.4, chrome))
  // A rail round the cups kept warm on top.
  for (const s of [-1, 1]) g.add(limb(new THREE.Vector3(x + s * 14, y + 35.5, z - 11), new THREE.Vector3(x + s * 14, y + 35.5, z + 13), 0.35, chrome))
  g.add(limb(new THREE.Vector3(x - 14, y + 35.5, z + 13), new THREE.Vector3(x + 14, y + 35.5, z + 13), 0.35, chrome))
  for (const [sx, sz] of CORNERS) g.add(cylinder(0.35, 2.6, x + sx * 14, y + 33, z + 1 + sz * 12, chrome))
  for (const [i, dx] of [-8, 0, 8].entries()) cup(k, g, x + dx, y + 33, z - 2, '#efeae0', 0.6 + i, 3, 5)
  // The group, its handled filter and spouts, a gauge and buttons, a steam wand, a cup under it.
  g.add(cylinder(3.6, 4, x, y + 18.5, z + 9, chrome, 1, 3.2, 28))
  g.add(limb(new THREE.Vector3(x, y + 18, z + 12), new THREE.Vector3(x + 1.5, y + 17, z + 25), 0.9, chrome))
  g.add(limb(new THREE.Vector3(x + 0.6, y + 17.6, z + 16), new THREE.Vector3(x + 1.5, y + 17, z + 26), 1.5, k.q(COLORS.woodDark, 'wood'), 1.7))
  const gauge = lathe([[0.1, 0], [2.6, 0], [2.7, 0.9], [2.3, 0.9], [2.2, 0.5], [0.1, 0.5]], 0, 0, 0, chrome)
  gauge.rotation.x = Math.PI / 2
  gauge.position.set(x, y + 27.5, z + 15.6)
  g.add(gauge)
  for (const s of [-1, 1]) for (let i = 0; i < 2; i++) knob(k, g, x + s * (7 + i * 4.5), y + 27.5, z + 15.5, chrome)
  g.add(mesh(tube([[x + 12, y + 22, z + 10], [x + 13, y + 18, z + 12], [x + 12.5, y + 11, z + 14]], 0.4, false, 8, 16), chrome))
  cup(k, g, x, y + 7, z + 9, '#efeae0', 0.9, 3, 5.5)
  // The grinder: a body, its hopper of beans, the fork.
  const gx = x + 26
  g.add(part(taper(13, 18, 11, 14, 24), gx, y, z, steel))
  g.add(lathe([[0.1, 0], [3, 0], [3.2, 2], [6.6, 9], [6.8, 14], [6.2, 14.5]], gx, y + 24, z, k.tinted(), 28))
  g.add(cylinder(4.8, 5, gx, y + 27, z, k.q('#3b2416', 'knit'), 1, 3.2, 20))
  g.add(cylinder(6.9, 1.2, gx, y + 38, z, black))
  g.add(box(6, 1, 9, gx, y + 12, z + 9, black))
}

/** A cup (hollow, with its ear) standing at (x, y, z), its ear turned by `turn`. */
function cup(k: Kit, g: THREE.Group, x: number, y: number, z: number, color: string, turn = 0, r = 3.6, h = 7.5) {
  const mat = k.q(color, 'ceramic')
  g.add(lathe([[0.1, 0], [r * 0.72, 0], [r * 0.86, 0.6], [r, h * 0.45], [r, h], [r - 0.35, h], [r - 0.4, h * 0.45], [r * 0.7, 1], [0.1, 0.8]], x, y, z, mat, 28))
  const ear = mesh(new THREE.TorusGeometry(h * 0.27, 0.42, 8, 18, Math.PI * 1.15), mat)
  ear.position.set(x + Math.cos(turn) * (r - 0.2), y + h * 0.52, z - Math.sin(turn) * (r - 0.2))
  ear.rotation.set(0, turn, -Math.PI * 0.575)
  g.add(ear)
}

/** A glass jar with a wooden lid, `fill` in it. */
function jar(k: Kit, g: THREE.Group, x: number, y: number, z: number, fill: string, r = 4, h = 13) {
  g.add(lathe([[0.1, 0], [r * 0.92, 0], [r, 0.8], [r, h - 1.5], [r * 0.9, h]], x, y, z, k.glass(), 28))
  g.add(cylinder(r * 0.9, h * 0.62, x, y + 0.4, z, k.q(fill, 'knit'), 1, r * 0.88, 24))
  g.add(lathe([[0.1, 0], [r * 0.98, 0], [r, 0.3], [r, 1.5], [r * 0.9, 1.8], [0.1, 1.8]], x, y + h, z, k.q(COLORS.woodLight, 'wood'), 28))
}

/** Cups with saucers, and jars of coffee, along a shelf from x0 to x1 at height y, centered at depth z. */
function cupsAndJars(k: Kit, g: THREE.Group, rand: () => number, x0: number, x1: number, y: number, z: number) {
  const colors = ['#efeae0', '#d8d0c2', '#5b6660', '#efeae0', '#8b5a44']
  for (let x = x0; x < x1; x += 10.5 + rand() * 3) {
    if (rand() < 0.35) {
      jar(k, g, x + 4, y, z, rand() < 0.5 ? '#3b2416' : '#c9b48c')
      x += 1
    } else {
      g.add(lathe([[0.1, 0], [3, 0], [5.4, 0.9], [5.6, 1.1], [3, 0.5], [0.1, 0.4]], x + 4, y, z, k.q('#efeae0', 'ceramic'), 28))
      cup(k, g, x + 4, y + 0.5, z, colors[Math.floor(rand() * colors.length)], -0.5 + rand())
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
  for (let x = -w / 2 + 10; x < w / 2 - 8; x += 12) cup(k, g, x, railY - 9.5, d / 2 - 8, rand() < 0.5 ? '#efeae0' : '#7a4532', Math.PI / 2, 3.6, 8)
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
    cupsAndJars(k, g, rand, -w / 2 + 8, w / 2 - 10, y + 3, -d / 2 + 4 + shelfD / 2)
  }
  // A wall cabinet above, if it's tall enough.
  if (h > 200) {
    const y = Math.max(counter + 100, h - 50)
    g.add(rbox(w, h - y, 35, 0.6, 0, y, -d / 2 + 17.5, wood))
    for (let i = 0; i < n; i++) front(k, g, dw - 0.8, h - y - 2, -w / 2 + dw * (i + 0.5), y + 1, -d / 2 + 35 + 0.9, COLORS.woodLight, 'bar', 'middle')
  }
  espresso(k, g, -w / 2 + 22, counter, -d / 2 + 18)
  return g
}

/** Where a cabinet's LEDs go, in its own frame. */
export interface CabinetLeds {
  /**
   * Strips: which way each shines (down, if left out) and how strongly for each meter of it (candela; an ordinary LED
   * strip's if left out, 0 for one that only glows), and how far it's any use (cm), as what it's built into is in the
   * way further off. `unseen`: only its light.
   */
  strips: { x: number; y: number; z: number; len: number; axis: 'x' | 'y' | 'z'; way?: [number, number, number]; candela?: number; reach?: number; unseen?: boolean }[]
  /** Small round lamps, shining down. */
  spots: { x: number; y: number; z: number; angle: number; intensity: number }[]
  /** Glowing parts of other shapes (a band in a mirror's glass). */
  lenses?: THREE.BufferGeometry[]
  /** The front of a strip's profile, hiding it from the room. */
  trims?: THREE.BufferGeometry[]
  /** Their color, where they're a cabinet's own board in front of its strips: aluminium's, else. */
  trim?: string
  /** Soft glows on what's behind them (a backlit mirror's halo on the wall): where, and how they fade. */
  halos?: { geo: THREE.BufferGeometry; map: THREE.Texture }[]
}

/** Halos' fades, by the mirror's shape and size. */
const haloMaps = new Map<string, THREE.Texture>()

/**
 * The halo of light round a backlit mirror on the wall: w × h grown by `spread` all round, white where it's brightest
 * (just round the mirror), fading out from it.
 */
export function haloMap(shape: MirrorShape, w: number, h: number, spread: number) {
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

/** A niche's strip: how strong it is, and how high the front of its profile hides it (cm). */
const NICHE_LED = 2.4
const NICHE_TRIM = 1.7

/**
 * The strips of niches `w` wide, each from `a` up to `b`, their backs at `back` and `deep` cm in from the front: in the
 * innermost corner, under the top against the back, behind the front of its profile. So it's not seen from the room,
 * and washes down the back and over what stands there.
 */
function nicheLeds(w: number, niches: [number, number][], back: number, deep: number): CabinetLeds {
  const off = Math.min(2.4, deep * 0.4)
  return {
    strips: niches.flatMap(([a, b]) => [
      { x: 0, y: b - 0.7, z: back + off * 0.45, len: w - 1, axis: 'x' as const, candela: 0 },
      // (As far as it lights: a little past the niche's sill.)
      { x: 0, y: b - 1, z: back + off, len: w - 1, axis: 'x' as const, way: [0, -1, -0.12] as [number, number, number], candela: NICHE_LED, reach: Math.max(45, (b - a) * 1.5), unseen: true },
    ]),
    spots: [],
    trims: niches.map(([, b]) => new THREE.BoxGeometry(w - 0.4, NICHE_TRIM, 0.3).translate(0, b - NICHE_TRIM / 2, back + off + 0.4)),
  }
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
      spots: [],
    }
  }
  if (sym.type === 'wall-cabinet') {
    // Under it, along the front, lighting the counter.
    return { strips: [{ x: 0, y: -0.4, z: d / 2 - 5, len: w - 6, axis: 'x' }], spots: [] }
  }
  if (sym.type === WALL_MIRROR) return mirrorLeds([{ x: 0, y: 0, w, h, shape: sym.mirrorShape ?? 'rect' }], mirrorLit(sym), -d / 2)
  if (sym.type === BATH_SHELF) {
    // Under each of its shelves, and its top: in the corner at the back, behind its profile, as a niche's is.
    // (A lip in the cabinet's own finish hides it: a metal one would catch the daylight, and look lit with it off.)
    return { ...nicheLeds(w - 2 * SHELF_BOARD, bathShelf(sym).open, -d / 2 + 0.8, d - 0.8), trim: frameOf(sym)?.hex ?? '#f4f3ef' }
  }
  if (sym.type === 'toilet') {
    // Under the cabinet over a wall-hung toilet, along its front: in its open shelf, lighting that, or under it.
    const c = toiletCabinet(sym, ceilingH)
    if (!c) return null
    const y = c.y0 + c.open
    return {
      strips: [{ x: 0, y: y - 0.4, z: -d / 2 + c.d - 4, len: c.w - 6, axis: 'x' }],
      spots: [],
    }
  }
  if (sym.type === 'range-hood') {
    // Lamps under the canopy, lighting the hob.
    const xs = w >= 80 ? [-w / 4, w / 4] : [0]
    const z = styleOf(sym) === 'built-in' ? d / 2 - 8 : d / 6
    return { strips: xs.map((x) => ({ x, y: -0.5, z, len: 5, axis: 'x' as const, candela: 0 })), spots: xs.map((x) => ({ x, y: -1, z, angle: 0.9, intensity: 3 })) }
  }
  if (sym.type === 'alcove-niche') {
    // (Each open back to the wall, which may come in a little past its back.)
    return nicheLeds(w, alcoveOpenings(sym, ceilingH), -d / 2 + Math.max(0, -wallGap), d + Math.min(0, wallGap))
  }
  if (NICHES.has(sym.type)) {
    const r = nicheDepth(d)
    return nicheLeds(w, [[0, h]], d / 2 - r + 0.3, r)
  }
  if (sym.type === 'bath-vanity') {
    // Under the unit: over the floor, or in front of its plinth. (With no more than a light there, that's all of it.)
    const clear = vanityUnderlit(sym) ? vanityClear(sym) : 0
    const unit = vanitySinks(sym)
    const below: CabinetLeds['strips'] = clear
      ? [{ x: (unit.x0 + unit.x1) / 2, y: clear - 0.5, z: sym.onFloor && styleOf(sym) !== 'shaker' && styleOf(sym) !== 'open' ? d / 2 - 5 : -d * 0.1, len: unit.x1 - unit.x0 - 8, axis: 'x', candela: 2.6, reach: 130 }]
      : []
    // On the wall over it (where it's really hung: see bathVanity): a halo round the mirror or cabinet, a band in the
    // mirror's glass, a bar over it, or a strip under the cabinet.
    const wallZ = -d / 2 - wallGap
    const mirrors = vanityMirrors(sym, ceilingH)
    const light = vanityLight(sym)
    if (light === 'under' && mirrors.length) {
      const [m] = mirrors
      return { strips: [...below, { x: m.x, y: m.y - 0.5, z: wallZ + 11, len: m.w - 8, axis: 'x' }], spots: [] }
    }
    const leds = mirrorLeds(mirrors, light, wallZ)
    return { ...leds, strips: [...below, ...leds.strips] }
  }
  if (sym.type === 'dressing-table') {
    // Around the mirror (its bulbs, for Hollywood style), lighting the face in front of it.
    const m = vanityMirror(sym)
    const z = -d / 2 + 6
    const y0 = h + m.bottom
    const out: [number, number, number] = [0, 0, 1]
    if (styleOf(sym) === 'hollywood') {
      const strips: CabinetLeds['strips'] = []
      for (let i = 0; i < 5; i++) for (const s of [-1, 1]) strips.push({ x: s * (m.w / 2 - 3), y: y0 + 8 + ((m.h - 16) * i) / 4, z: z + 1, len: 3, axis: 'x', candela: 0 })
      // (Each side's bulbs shine as one.)
      for (const s of [-1, 1]) strips.push({ x: s * (m.w / 2 - 3), y: y0 + m.h / 2, z: z + 3, len: m.h - 12, axis: 'y', way: out, candela: 3, reach: 400, unseen: true })
      return { strips, spots: [] }
    }
    return {
      strips: [
        { x: 0, y: y0 + m.h + 0.5, z, len: m.w * (m.round ? 0.6 : 1), axis: 'x', way: out, candela: 1.4, reach: 400 },
        { x: -m.w / 2 - 0.5, y: y0 + m.h / 2, z, len: m.h * (m.round ? 0.6 : 1), axis: 'y', way: out, candela: 1.4, reach: 400 },
        { x: m.w / 2 + 0.5, y: y0 + m.h / 2, z, len: m.h * (m.round ? 0.6 : 1), axis: 'y', way: out, candela: 1.4, reach: 400 },
      ],
      spots: [],
    }
  }
  if (sym.type === 'nightstand') {
    // Under it, up behind its front, lighting the floor.
    const b = bedsideOf(sym)
    const y = styleOf(sym) === 'legs' ? 11.4 : b.y0 - 0.4
    return y > 1 ? { strips: [{ x: 0, y, z: styleOf(sym) === 'legs' ? 0 : -d / 2 + 6, len: w - 10, axis: 'x', candela: 1.6, reach: 130 }], spots: [] } : null
  }
  if (sym.type === 'display-cabinet') {
    // Profiles up the front corners of the vitrine and along under its top.
    const y0 = Math.min(85, h * 0.42) + 2.5
    const y1 = h - 3.5
    return {
      strips: [
        { x: -w / 2 + 3, y: (y0 + y1) / 2, z: d / 2 - 4, len: y1 - y0 - 2, axis: 'y', way: [0.6, 0, -1], candela: 1, reach: 70 },
        { x: w / 2 - 3, y: (y0 + y1) / 2, z: d / 2 - 4, len: y1 - y0 - 2, axis: 'y', way: [-0.6, 0, -1], candela: 1, reach: 70 },
        { x: 0, y: y1 - 1, z: d / 2 - 6, len: w - 8, axis: 'x' },
      ],
      spots: [],
    }
  }
  if (sym.type === 'sideboard') {
    // Inside under the top behind glass; under the cabinet (onto the floor) when the doors are solid.
    if (hasGlass(sym)) return { strips: [{ x: 0, y: h - 5, z: d / 2 - 5, len: w - 6, axis: 'x', reach: 80 }], spots: [] }
    return { strips: [{ x: 0, y: 13.5, z: d / 2 - 6, len: w - 10, axis: 'x', reach: 60 }], spots: [] }
  }
  if (sym.type === 'coffee-corner' && styleOf(sym) === 'modern') {
    // Along the top of the niche, under the upper cabinet.
    const upper = Math.max(90 + 70, h - 55)
    return { strips: [{ x: 0, y: upper - 1, z: d / 2 - 8, len: w - 10, axis: 'x' }], spots: [] }
  }
  if (sym.type === 'coffee-corner' && styleOf(sym) === 'industrial') {
    const ys = [135, 175].filter((y) => y < h - 4)
    return { strips: ys.map((y) => ({ x: 0, y: y - 0.4, z: d / 2 - 4, len: w - 8, axis: 'x' as const, reach: 70 })), spots: [] }
  }
  if (sym.type === 'coffee-corner' && styleOf(sym) === 'cart') {
    const ch = Math.min(h, 88)
    return { strips: [{ x: 0, y: ch - 4, z: d / 2 - 3, len: w - 6, axis: 'x', reach: 80 }], spots: [] }
  }
  if (sym.type === 'coffee-corner') {
    // Under each shelf, lighting the counter and the cups below.
    const z = -d / 2 + 1.5 + Math.min(26, d - 10) - 3
    const ys = [90 + 42, 90 + 76].filter((y) => y < h - 8)
    return {
      strips: ys.map((y) => ({ x: 0, y: y - 0.4, z, len: w - 12, axis: 'x' as const, reach: 70 })),
      spots: [],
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
      const b = standingBook(k, bw, bh, bd, COLORS.books[Math.floor(rand() * COLORS.books.length)])
      b.position.set(x + bw / 2, y, -d / 2 + 1 + bd / 2)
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

/** A book standing with its spine out (+z): cloth boards round its pages, a rounded spine with a label. */
function standingBook(k: Kit, w: number, h: number, d: number, color: string) {
  const g = new THREE.Group()
  const cloth = k.q(color, 'cloth')
  const t = 0.25
  for (const s of [-1, 1]) g.add(box(t, h, d - 0.6, s * (w / 2 - t / 2), 0, 0, cloth))
  g.add(box(w - 2 * t, h - 0.8, d - 1.4, 0, 0.4, -0.2, k.q('#ece5d6', 'plaster')))
  const spine = mesh(new THREE.CylinderGeometry(w / 2, w / 2, h, 12, 1, false, -Math.PI / 2, Math.PI), cloth)
  spine.scale.z = Math.min(1, 1.2 / (w / 2))
  spine.position.set(0, h / 2, d / 2 - 0.4)
  g.add(spine)
  const gilt = k.q('#c8ad74', 'metal')
  for (const y of [0.16, 0.82]) {
    const band = mesh(new THREE.CylinderGeometry(w / 2 + 0.03, w / 2 + 0.03, 0.35, 12, 1, true, -Math.PI / 2, Math.PI), gilt)
    band.scale.z = spine.scale.z
    band.position.set(0, h * y, d / 2 - 0.4)
    g.add(band)
  }
  return g
}

/** A screen (TV or monitor) w × h from y, facing +z with its glass at z: a hair of a frame round dark glass, off. */
export function screen(k: Kit, g: THREE.Group, w: number, h: number, x: number, y: number, z: number) {
  g.add(box(w, h, 1, x, y, z - 0.62, k.q('#161617', 'metal')))
  g.add(part(cushion(w * 0.86, h * 0.66, 3.4, { thin: 'z', round: 1.4, crown: 0, crease: 0 }), x, y + h * 0.42, z - 2.4, k.q('#1b1b1d', 'plastic')))
  g.add(box(w - 0.7, h - 1.2, 0.25, x, y + 0.85, z - 0.12, k.q('#060709', 'screen')))
}

/** A flat TV, on the wall (with a bracket behind it) or, when it sits low, on its own feet. */
function tv(k: Kit, w: number, d: number, h: number, elevation: number) {
  const g = new THREE.Group()
  const z = d / 2 - 2
  screen(k, g, w, h, 0, 0, z + 1.6)
  if (elevation > 20) {
    g.add(box(Math.min(40, w * 0.4), Math.min(30, h * 0.5), d - 4, 0, h * 0.3, -1, k.q(COLORS.dark, 'metal'))) // wall bracket
  } else {
    for (const s of [-1, 1]) g.add(box(3, 1.5, 18, s * w * 0.36, -1.5, z, k.q(COLORS.dark, 'metal')))
  }
  return g
}

/** A low unit on legs under a television (a screen on it, or none): a row of fronts that fold down. */
function tvUnit(kit: Kit, sym: PlanSymbol, w: number, d: number, h: number, withTv = true) {
  const g = new THREE.Group()
  const u = livingKit(kit, sym)
  const { k, is } = u
  const legH = 10
  for (const [sx, sz] of CORNERS) g.add(leg(sx * (w / 2 - 6), sz * (d / 2 - 5), legH, k.q(COLORS.dark, 'metal'), 1.4, 1.1))
  // Its top's in one piece with the rest of it, or a board of its own where it's of something else.
  const t = is.alike ? 0 : boardThick(is)
  if (t) g.add(rbox(w + 1, t, d + 1, 0.6, 0, h - t, 0.5, u.top))
  const n = Math.max(2, Math.round(w / 60))
  const face = d / 2 + 0.35
  const front = is.front.slats ? face - slatRelief(is.front.slats) : d / 2 - 1
  g.add(rbox(w, h - t - legH, front + d / 2, 1, 0, legH, (front - d / 2) / 2, u.body))
  const fronts = is.front.slats ? slattedRow(u, g, n, { x0: -w / 2, x1: w / 2, y0: legH, y1: h - t }, face, 0.9) : doorRow(w, n, legH + 1.5, h - t - (t ? 0.5 : 1.5))
  for (const r of fronts) livingFront(u, g, r, face, DRAWER_PULLS)
  if (!withTv) return g
  // Television on its feet.
  const tw = Math.min(w * 0.72, 165)
  const th = tw * 0.5625
  const z = -d / 2 + 10
  for (const s of [-1, 1]) g.add(box(3, 5, 16, s * tw * 0.36, h, z, k.q(COLORS.dark, 'metal')))
  screen(k, g, tw, th, 0, h + 5, z + 1.6)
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
  workplace(k, g, 0, h, z)
  g.add(chair(k, -6, d / 2 + 8, 180))
  return g
}

/** A monitor on its stand, keyboard, mouse, a mug and a notebook, on a desk's top at h, the monitor at (x, z). */
function workplace(k: Kit, g: THREE.Group, x: number, h: number, z: number) {
  const alu = k.q('#b9babd', 'brushed')
  g.add(box(21, 0.7, 16, x, h, z, alu))
  const post = box(4.5, 20, 1.2, x, h + 0.5, z - 3.6, alu)
  post.rotation.x = 0.08
  g.add(post)
  screen(k, g, 61, 35.5, x, h + 11.5, z + 1.2)
  // The keyboard, key by key.
  const kz = z + 27
  g.add(box(43, 0.9, 13, x - 4, h, kz, alu))
  const key = k.q('#ecebe8', 'plastic')
  for (let r = 0; r < 5; r++) for (let c = 0; c < 15; c++) if (r < 4 || c < 4 || c > 9) g.add(box(2.35, 0.55, 2, x - 4 - 19.6 + c * 2.8, h + 0.8, kz - 5 + r * 2.5, key))
  g.add(box(16.5, 0.55, 2, x - 4 + 0.05, h + 0.8, kz + 5, key))
  const mouse = mesh(new THREE.SphereGeometry(1, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2), key)
  mouse.scale.set(3, 2.6, 5.4)
  mouse.position.set(x + 24, h, z + 28)
  g.add(mouse)
  cup(k, g, x - 37, h, z + 12, '#5b6660', 2.6, 4, 9)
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
  workplace(k, g, x, h, z)
  g.add(chair(k, x - 2, B + a + 8, 180))
  return g
}

interface KitchenOpts {
  /** (`bowls`: how many it has, side by side.) */
  sink?: boolean
  bowls?: 2
  /** (`hob`: gas, not electric glass. `drawers`: under it, not an oven.) */
  stove?: boolean
  hob?: 'gas'
  drawers?: boolean
  /** A narrow one that pulls out, front and shelves in one. */
  pullOut?: boolean
  /** The worktop (one of WORKTOPS). */
  top?: string
  /** The cabinets' color (white if left out). */
  color?: string
  /** How far the worktop runs on past the back, in one piece (an island's seating side). */
  over?: number
}

function kitchen(k: Kit, w: number, d: number, h: number, opts: KitchenOpts) {
  const g = new THREE.Group()
  const toe = 10
  const top = 4
  const white = opts.color ?? COLORS.white
  g.add(box(w - 2, toe, d - 10, 0, 0, -5, k.q(COLORS.dark, 'satin'))) // recessed plinth
  const body = k.q(white, frontFinish(white))
  // The carcass; under a sink, open at the top for its bowl.
  if (opts.sink) {
    g.add(box(w, h - 22 - toe, d - 4, 0, toe, -2, body))
    for (const s of [-1, 1]) g.add(box(1.8, 22 - top, d - 4, s * (w / 2 - 0.9), h - 22, -2, body))
    g.add(box(w - 3.6, 22 - top, 1.6, 0, h - 22, -d / 2 + 0.8, body))
  } else if (opts.pullOut) {
    // Hollow: its sides, floor and back.
    for (const s of [-1, 1]) g.add(box(1.6, h - top - toe, d - 4, s * (w / 2 - 0.8), toe, -2, body))
    g.add(box(w - 3.2, 1.6, d - 4, 0, toe, -2, body))
    g.add(box(w - 3.2, h - top - toe - 1.6, 1, 0, toe + 1.6, -d / 2 + 0.5, body))
  } else g.add(box(w, h - top - toe, d - 4, 0, toe, -2, body))
  const fz = d / 2 - 3.1
  const fh = h - top - toe - 1
  if (opts.stove && opts.drawers) {
    for (const r of hobDrawers(fh)) front(k, g, w - 0.6, r.height, 0, toe + 0.5 + r.y, fz, white, 'bar')
  } else if (opts.stove) {
    // An oven, its knobs above it.
    ovenFront(k, g, w - 1, toe + 0.5, fh - 12, fz, false)
    g.add(box(w - 1, 10.8, 1.9, 0, h - top - 11.3, fz, k.q('#b9babd', 'brushed')))
    const n = frontKnobs({ width: w, hob: opts.hob })
    for (let i = 0; i < n; i++) {
      const at = hobKnob(k)
      at.rotation.x = Math.PI / 2
      at.position.set(-w * 0.32 + (i * w * 0.64) / (n - 1), h - top - 5.9, fz + 0.95)
      g.add(at)
      g.add(box(0.25, 1.4, 0.1, -w * 0.32 + (i * w * 0.64) / (n - 1), h - top - 5.9, fz + 3.62, k.q('#f0efec', 'plastic')))
    }
  } else if (opts.pullOut) g.add(pullOut(k, w, d, h, fz, white))
  else {
    const n = Math.max(1, Math.round(w / 60))
    const fw = w / n
    for (let i = 0; i < n; i++) front(k, g, fw - 0.6, fh, -w / 2 + fw * (i + 0.5), toe + 0.5, fz, white, 'bar')
  }

  const slabMat = k.top(opts.top)
  const over = opts.over ?? 0
  if (opts.sink) {
    // Worktop around an undermounted steel sink.
    const { width: bw, depth: bd, z: bz } = sinkOpening(w, d)
    const hole = roundRect(bw, bd, 3).map((p) => ({ x: p.x, z: p.z + bz }))
    g.add(slab(roundRect(w, d + over, 0.4, 2).map((p) => ({ x: p.x, z: p.z - over / 2 })), [hole], top, 0.25, h - top, 0, slabMat))
    const steel = k.q('#bcbdbf', 'brushed')
    const depth = 20
    // Pressed from one sheet: rounded in its corners, sloping to the drain.
    const ring = (across: number, kx: number, kz: number, y: number, r: number) => ({ y, pts: roundRect(across * kx, bd * kz, r) })
    const bowls = bowlsOf({ width: w, depth: d, bowls: opts.bowls })
    // Each from the worktop down; or two from the divider between them, what's over that round them both.
    const rim = [ring(bw, 1.01, 1.01, h - top + 0.2, 3), ring(bw, 1, 1, h - top - 1, 3)]
    const parted = h - top - DIVIDER.under
    if (bowls.length > 1) {
      g.add(moved(basin([...rim, ring(bw, 1, 1, parted, 3)], steel, true), 0, bz))
      g.add(slab(betweenBowls(DIVIDER.width, bd), [], 0.8, 0.25, parted - 0.8, bz, steel))
    }
    for (const b of bowls) {
      const upper = bowls.length > 1 ? [ring(b.width, 1, 1, parted, 3)] : rim
      g.add(moved(basin([...upper, ring(b.width, 0.985, 0.975, h - depth + 4, 3.4), ring(b.width, 0.96, 0.93, h - depth + 1.2, 4), ring(b.width, 0.88, 0.82, h - depth + 0.4, 4), ring(b.width, 0.12, 0.2, h - depth, 3.6)], steel), b.x, bz))
      // Its drain: each of two, a flange with a strainer in it.
      const drain: [number, number][] = bowls.length > 1 ? [[4.5, 0.1], [4.3, 0.5], [3.5, 0.6], [3.1, 0.25], [1.3, 0.2], [1.1, 0.8], [0.1, 0.9]] : [[0.1, 0.1], [1.4, 0.1], [1.6, 0.5], [3.4, 0.6], [4.2, 0.2]]
      g.add(lathe(drain, b.x, h - depth, bz, k.q(COLORS.chrome, 'chrome')))
    }
    gooseneck(k, g, 0, h, bz - bd / 2 - 5, 20)
  } else {
    g.add(box(w, top, d + over, 0, h - top, -over / 2, slabMat))
  }
  if (opts.stove && opts.hob === 'gas') gasTop(k, g, gasHob(w, d, !!opts.drawers), h)
  else if (opts.stove) {
    // A sheet of black glass, its zones and controls printed on it.
    g.add(box(w - 4, 0.6, d - 9, 0, h, 0, k.q('#0a0a0b', 'screen')))
    const print = k.q('#8d8f92', 'plastic')
    for (const [sx, sz, r] of [
      [-1, -1, 10],
      [1, -1, 7.5],
      [-1, 0.75, 7.5],
      [1, 0.75, 10],
    ]) {
      const at = mesh(new THREE.RingGeometry(r - 0.16, r, 64), print)
      at.rotation.x = -Math.PI / 2
      at.position.set(sx * w * 0.23, h + 0.62, sz * d * 0.19 - 1)
      at.castShadow = false
      g.add(at)
      for (const [bx, bz] of [[1.6, 0.14], [0.14, 1.6]]) g.add(box(bx, 0.03, bz, sx * w * 0.23, h + 0.61, sz * d * 0.19 - 1, print))
    }
    for (let i = -3; i <= 3; i++) g.add(box(0.9, 0.03, 0.12, i * 3.4, h + 0.61, d / 2 - 8.5, print))
  }
  return g
}

/** A thing put at (x, z), as high as it is. */
function moved<T extends THREE.Object3D>(o: T, x: number, z: number): T {
  o.position.x = x
  o.position.z = z
  return o
}

/** The top of what's between two bowls (seen from above), `w` thick and `d` long, filling the corners they round (by 3). */
function betweenBowls(w: number, d: number) {
  // (Its edges are rounded outwards by 0.25: drawn that much inside them.)
  const half = w / 2 - 0.25
  const r = 3.25
  const pts: { x: number; z: number }[] = []
  for (const [sx, sz, back] of [[1, 1, true], [1, -1, false], [-1, -1, true], [-1, 1, false]] as const) {
    const arc = Array.from({ length: 8 }, (_, i) => {
      const a = (i / 7) * (Math.PI / 2)
      return { x: sx * (half + r - Math.cos(a) * r), z: sz * (d / 2 - r + Math.sin(a) * r) }
    })
    pts.push(...(back ? arc.reverse() : arc))
  }
  return pts
}

/** A cooker's knob, turned to off, standing on its back. */
const hobKnob = (k: Kit) => lathe([[0.1, 0], [2.3, 0], [2.3, 0.4], [1.75, 0.6], [1.6, 2.5], [1.35, 2.7], [0.1, 2.7]], 0, 0, 0, k.q('#2b2b2d', 'metal'), 28)

/** A gas hob on a worktop at `h`: a sheet of steel, its burners with their caps, cast-iron grates over them, and its knobs. */
function gasTop(k: Kit, g: THREE.Group, hob: GasHob, h: number) {
  const iron = k.q('#1c1c1d', 'satin')
  const head = k.q('#8f9194', 'metal')
  g.add(rbox(hob.width, 1, hob.depth, 0.4, 0, h, 0, k.q('#b9babd', 'brushed')))
  const y = h + 1
  for (const { x, z, r } of hob.burners) {
    // Its base, the crown its flames come out of, and the cap on that.
    g.add(lathe([[0.1, 0], [r + 1.2, 0], [r + 1.2, 0.2], [r + 0.2, 0.5], [r, 0.7], [r, 1.7], [0.1, 1.7]], x, y, z, head, 36))
    if (r < 6) g.add(lathe([[0.1, 1.7], [r * 0.92, 1.7], [r * 0.95, 2], [r * 0.8, 2.3], [0.1, 2.4]], x, y, z, iron, 36))
    else {
      // The wok's: a ring of flames round another.
      g.add(lathe([[r * 0.6, 1.7], [r * 0.95, 1.7], [r * 0.97, 2], [r * 0.88, 2.3], [r * 0.66, 2.3], [r * 0.6, 2], [r * 0.6, 1.7]], x, y, z, iron, 36))
      g.add(lathe([[0.1, 1.7], [r * 0.4, 1.7], [r * 0.42, 2.1], [r * 0.34, 2.5], [0.1, 2.6]], x, y, z, iron, 28))
    }
  }
  // Bars 1 cm square, on feet at the corners; fingers over each burner, to hold a pan.
  const bar = 1
  const top = y + 3.6
  for (const at of hob.grates) {
    const [x0, x1] = [at.x - at.width / 2, at.x + at.width / 2]
    const [z0, z1] = [at.z - at.depth / 2, at.z + at.depth / 2]
    for (const z of [z0, z1]) g.add(box(at.width, bar, bar, at.x, top, z, iron))
    for (const x of [x0, x1]) {
      g.add(box(bar, bar, at.depth, x, top, at.z, iron))
      for (const z of [z0, z1]) g.add(box(bar, 3.6, bar, x, y, z, iron))
    }
    // Between two burners, a bar across.
    if (at.over.length > 1) g.add(box(at.width, bar, bar, at.x, top, at.z, iron))
    const half = at.depth / at.over.length / 2
    for (const { x, z, r } of at.over) {
      const gap = Math.max(1.8, r * 0.5)
      for (const s of [-1, 1]) {
        g.add(box(at.width / 2 - gap, bar, bar * 0.8, x + s * (at.width / 2 + gap) / 2, top, z, iron))
        g.add(box(bar * 0.8, bar, half - gap, x, top, z + s * (half + gap) / 2, iron))
      }
    }
  }
  for (const p of hob.knobs) {
    const at = hobKnob(k)
    at.position.set(p.x, y, p.z)
    g.add(at)
    g.add(box(0.25, 0.1, 1.4, p.x, y + 2.68, p.z, k.q('#f0efec', 'plastic')))
  }
}

/** A pull-out's front with what's behind it, all in one: wire shelves on two posts, sliding out of its box. */
function pullOut(k: Kit, w: number, d: number, h: number, fz: number, color: string) {
  const g = new THREE.Group()
  const { front: f, basket, shelves, handle, out } = pullOutBuilt(w, d, h)
  const wire = k.q('#c9cbce', 'chrome')
  front(k, g, w - 0.6, f.height, 0, f.y, fz, color, handle === 'across' ? 'bar' : 'none')
  // (Upright, its top is level with the handles of the units beside it.)
  if (handle === 'upright') barHandle(k, g, 16, 0, f.y + f.height - 5.5 - 7.45, fz + 0.95, true)
  const len = basket.to - basket.from
  const mid = (basket.from + basket.to) / 2
  const [x0, x1] = [-basket.width / 2, basket.width / 2]
  const rod = (a: THREE.Vector3, b: THREE.Vector3, r = 0.25) => g.add(limb(a, b, r, wire))
  const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
  // Its posts, front and back, from under the lowest shelf to over the highest.
  const [low, high] = [shelves[0] - 1.5, shelves[shelves.length - 1] + 12]
  for (const z of [basket.from + 0.6, basket.to - 0.6]) g.add(box(Math.min(5, basket.width * 0.5), high - low, 0.8, 0, low, z, k.q('#a9abae', 'brushed')))
  for (const y of shelves) {
    // The floor of each: wires along it, held by a few across; and a rail round it, to keep bottles in.
    for (const rail of [0, 7]) {
      for (const x of [x0, x1]) rod(at(x, y + rail, basket.from), at(x, y + rail, basket.to), 0.3)
      for (const z of [basket.from, basket.to]) rod(at(x0, y + rail, z), at(x1, y + rail, z), 0.3)
    }
    const n = Math.max(2, Math.round(basket.width / 3))
    for (let i = 1; i < n; i++) rod(at(x0 + (basket.width * i) / n, y, basket.from), at(x0 + (basket.width * i) / n, y, basket.to), 0.16)
    for (let i = 1; i <= 3; i++) {
      const z = basket.from + (len * i) / 4
      rod(at(x0, y - 0.3, z), at(x1, y - 0.3, z), 0.2)
      for (const x of [x0, x1]) rod(at(x, y, z), at(x, y + 7, z), 0.2)
    }
  }
  // The runner it slides on.
  g.add(box(3, 1.2, len, 0, f.y + 1.6, mid, k.q('#8f9194', 'metal')))
  g.userData.door = { slideZ: out } satisfies DoorPart
  return g
}

/** A rounded rectangle's outline w × d round the origin, seen from above, its corners rounded by r. */
function roundRect(w: number, d: number, r: number, n = 7) {
  const R = Math.min(r, w / 2, d / 2)
  const out: { x: number; z: number }[] = []
  for (const [sx, sz, q] of [
    [1, 1, 0],
    [-1, 1, 1],
    [-1, -1, 2],
    [1, -1, 3],
  ])
    for (let i = 0; i <= n; i++) {
      const a = ((q + i / n) * Math.PI) / 2
      out.push({ x: sx * (w / 2 - R) + Math.cos(a) * R, z: sz * (d / 2 - R) + Math.sin(a) * R })
    }
  return out
}

/** A hollow, through outlines from its rim down to its bottom (see loft), seen from inside. */
function basin(rings: { y: number; pts: { x: number; z: number }[] }[], mat: Mat, open = false) {
  const n = rings[0].pts.length
  const pos: number[] = []
  const idx: number[] = []
  for (const r of rings) for (const p of r.pts) pos.push(p.x, r.y, p.z)
  for (let i = 0; i + 1 < rings.length; i++)
    for (let j = 0; j < n; j++) {
      const a = i * n + j
      const b = i * n + ((j + 1) % n)
      idx.push(a, a + n, b + n, a, b + n, b)
    }
  const last = rings[rings.length - 1]
  const c = pos.length / 3
  pos.push(last.pts.reduce((s, p) => s + p.x, 0) / n, last.y, last.pts.reduce((s, p) => s + p.z, 0) / n)
  const base = (rings.length - 1) * n
  if (!open) for (let j = 0; j < n; j++) idx.push(base + j, c, base + ((j + 1) % n))
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  const m = mesh(geo, mat)
  return m
}

/** A kitchen tap standing at (x, y, z): a tall swan neck reaching `reach` toward +z, its pull-out end, a side lever. */
function gooseneck(k: Kit, g: THREE.Group, x: number, y: number, z: number, reach: number) {
  const chrome = k.q('#cfcfd1', 'brushed')
  g.add(lathe([[0.1, 0], [2.7, 0], [2.7, 0.7], [2.1, 1], [2, 6.5], [1.7, 7.2], [0.1, 7.2]], x, y, z, chrome, 32))
  const R = reach / 2
  const pts: [number, number, number][] = [[x, y + 6, z], [x, y + 16, z], [x, y + 26, z]]
  for (let i = 1; i <= 7; i++) {
    const a = Math.PI - (i / 7) * Math.PI
    pts.push([x, y + 27 + Math.sin(a) * R, z + R + Math.cos(a) * R])
  }
  g.add(mesh(tube(pts, 1.15, false, 16, 44), chrome))
  g.add(lathe([[0.1, 0], [1.2, 0], [1.5, 0.5], [1.55, 6], [1.3, 7.6], [0.1, 7.6]], x, y + 20.5, z + reach, chrome, 28))
  g.add(limb(new THREE.Vector3(x + 1.6, y + 4.4, z), new THREE.Vector3(x + 4.2, y + 4.4, z), 1.05, chrome))
  g.add(limb(new THREE.Vector3(x + 3.7, y + 4.8, z), new THREE.Vector3(x + 5.6, y + 12.5, z - 0.6), 0.5, chrome, 0.38))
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
    // The door: a chrome-edged ring, the drum in the dark behind it, a bulging glass.
    const turned = (m: THREE.Mesh, z: number) => {
      m.rotation.x = Math.PI / 2
      m.position.set(0, cy, z)
      g.add(m)
    }
    turned(lathe([[r + 2.6, 0], [r + 2.6, 1.6], [r + 1.9, 2.8], [r + 0.4, 3.2], [r - 1.6, 2.6], [r - 2.4, 0.8]], 0, 0, 0, dryer ? k.q('#e4e4e1', 'plastic') : chrome, 56), fz)
    turned(lathe([[0.1, 0.2], [r - 1, 0.2], [r - 1, 0.6]], 0, 0, 0, k.q('#141516', 'plastic'), 48), fz)
    const drum = k.q('#77797c', 'metal')
    for (let i = 0; i < 3; i++) turned(lathe([[r * (0.3 + i * 0.2), 0.7], [r * (0.32 + i * 0.2), 0.7]], 0, 0, 0, drum, 48), fz)
    turned(lathe([[0.1, 4.6], [r * 0.45, 4.2], [r * 0.8, 3.2], [r - 1.4, 2.2]], 0, 0, 0, k.tinted(), 48), fz)
    g.add(box(1.8, r * 0.5, 1.4, r + 0.6, cy - r * 0.25, fz + 2.6, chrome)) // its catch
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
export const woodFinish = (hex: string) => ['#c19a6b', '#6e4b33'].includes(hex.toLowerCase())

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

/**
 * An oven's front, `w` × `h` from y, its face at z: dark glass in a steel edge, the cavity with its racks showing faintly
 * through its window, a bar handle; with a strip of controls over it (`panel`).
 */
function ovenFront(k: Kit, g: THREE.Group, w: number, y: number, h: number, z: number, panel = true) {
  const glass = k.q('#0c0c0d', 'screen')
  const steel = k.q('#b9babd', 'brushed')
  const strip = panel ? 9 : 0
  const dh = h - strip - (panel ? 0.4 : 0)
  g.add(box(w, dh, 1.7, 0, y, z - 0.1, k.q('#1a1a1b', 'metal')))
  g.add(box(w - 0.8, dh - 0.8, 0.5, 0, y + 0.4, z + 0.75, glass))
  // The window: a shade lighter, the racks across it.
  const ww = w * 0.72
  const wh = dh * 0.52
  const wy = y + dh * 0.14
  g.add(box(ww, wh, 0.06, 0, wy, z + 1, k.q('#1f1b18', 'screen')))
  for (let i = 1; i <= 3; i++) g.add(box(ww - 2, 0.25, 0.05, 0, wy + (wh * i) / 4, z + 1.04, k.q('#4b4743', 'metal')))
  barHandle(k, g, w - 9, 0, y + dh - 5, z + 1, false, steel, 0.8)
  if (!panel) return
  g.add(box(w, strip, 1.9, 0, y + h - strip, z, glass))
  g.add(box(11, 2.6, 0.06, 0, y + h - strip / 2 - 1.3, z + 0.98, k.emit('#9fd4e8', 0.7)))
  for (const s of [-1, 1]) {
    const at = lathe([[0.1, 0], [2, 0], [2, 0.3], [1.7, 0.5], [1.6, 2.2], [0.1, 2.3]], 0, 0, 0, steel, 28)
    at.rotation.x = Math.PI / 2
    at.position.set(s * w * 0.32, y + h - strip / 2, z + 0.95)
    g.add(at)
  }
}

/** A built-in microwave's front: black glass in a steel edge, the window to one side, controls and a handle at the other. */
function microwaveFront(k: Kit, g: THREE.Group, w: number, y: number, h: number, z: number) {
  g.add(box(w, h, 1.7, 0, y, z - 0.1, k.q('#1a1a1b', 'metal')))
  g.add(box(w - 0.8, h - 0.8, 0.5, 0, y + 0.4, z + 0.75, k.q('#0c0c0d', 'screen')))
  g.add(box(w * 0.58, h * 0.6, 0.06, -w * 0.11, y + h * 0.2, z + 1, k.q('#1f1d1b', 'screen')))
  g.add(box(6, 2, 0.06, w / 2 - 7, y + h * 0.76, z + 1, k.emit('#9fd4e8', 0.7)))
  for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) g.add(box(1.5, 1, 0.05, w / 2 - 9.4 + c * 2.4, y + h * 0.28 + r * 3.4, z + 1, k.q('#6d6e70', 'plastic')))
  barHandle(k, g, h * 0.66, w * 0.235, y + h / 2, z + 1, true, k.q('#b9babd', 'brushed'), 0.7)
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

/** A bar stool: a dished oak seat on a post, a footrest ring on its arms, a steel base. */
function barStool(k: Kit, g: THREE.Group, x: number, z: number, seat = 66) {
  const metal = k.q('#2f2f31', 'metal')
  g.add(lathe([[0.1, 0], [20, 0], [20, 0.5], [17, 1.1], [5, 2], [2.6, 3.4], [0.1, 3.4]], x, 0, z, metal, 48))
  g.add(cylinder(2.3, seat * 0.55, x, 2, z, metal))
  g.add(cylinder(1.5, seat - 8, x, 3, z, k.q(COLORS.chrome, 'chrome')))
  const ring = mesh(new THREE.TorusGeometry(15, 0.85, 12, 48), metal)
  ring.rotation.x = Math.PI / 2
  ring.position.set(x, 24, z)
  g.add(ring)
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.4
    g.add(limb(new THREE.Vector3(x, 24, z), new THREE.Vector3(x + Math.cos(a) * 15, 24, z + Math.sin(a) * 15), 0.6, metal))
  }
  g.add(cylinder(8, 1, x, seat - 6, z, metal))
  g.add(lathe([[0.1, 0], [13, 0], [17, 1.2], [18.6, 3], [18.8, 4.4], [18, 5], [14, 4.2], [0.1, 3.5]], x, seat - 5, z, k.q(COLORS.wood, 'wood'), 56))
}

/**
 * A kitchen island: base cabinets facing its back (the cooking side), with a hob or a sink if it has one, the
 * worktop running on over the seating side, stools along it.
 */
function kitchenIsland(k: Kit, sym: PlanSymbol, w: number, d: number, h: number) {
  const g = new THREE.Group()
  const over = islandOverhang(d)
  const work = d - over
  const cabinets = kitchen(k, w, work, h, { sink: sym.islandTop === 'sink', stove: sym.islandTop === 'hob', color: frameOf(sym)?.hex, top: sym.top, over: over + 0.2 })
  cabinets.rotation.y = Math.PI
  cabinets.position.z = -d / 2 + work / 2
  g.add(cabinets)
  if (sym.stool !== false) for (const x of islandStools(w)) barStool(k, g, x, d / 2 + 8)
  return g
}

/** A fridge-freezer in brushed steel: the freezer's drawer below, the fridge's door above, dark seals between them. */
function fridge(k: Kit, w: number, d: number, h: number, dispenser: { x: number; y: number } | null) {
  const g = new THREE.Group()
  const steel = k.q('#b7b8ba', 'brushed')
  const dark = k.q('#232324', 'plastic')
  for (const [sx, sz] of CORNERS) g.add(cylinder(1.8, 2.5, sx * (w / 2 - 5), 0, sz * (d / 2 - 7), dark))
  g.add(box(w - 2, 5, 1, 0, 1.5, d / 2 - 6, dark)) // kick plate
  g.add(box(w, h - 2.5, d - 7, 0, 2.5, -3.5, k.q('#6c6d70', 'metal')))
  g.add(box(w - 3, h - 9, 1.6, 0, 7, d / 2 - 6.6, dark)) // seals
  const { two, split, bottom, top, handles } = fridgeDoors(w, h)
  const doorZ = d / 2 - 2.9
  for (const [x, across] of two ? [[-w / 4, w / 2 - 0.35], [w / 4, w / 2 - 0.35]] : [[0, w - 0.4]]) {
    if (dispenser && Math.abs(x - dispenser.x) < 1) dispenserDoor(k, g, across, x, bottom, top, d / 2, dispenser.y, steel)
    else g.add(box(across, top - bottom, 5.8, x, bottom, doorZ, steel))
  }
  g.add(box(w - 0.4, split - 7.3, 5.8, 0, 7, doorZ, steel))
  for (const x of handles) barHandle(k, g, two ? 62 : 58, x, bottom + (two ? 42 : 36), d / 2, true, steel, 0.95)
  barHandle(k, g, w * 0.72, 0, split - 7, d / 2, false, steel, 0.95)
  g.add(box(7, 1, 0.1, two ? -w / 4 : 0, h - 12, d / 2, k.q('#8f9093', 'chrome')))
  return g
}

/**
 * A fridge's door from `y0` to `y1`, its face at `z`, with a water and ice dispenser in it: a recess, its middle at `y`,
 * lined in dark plastic (its nozzle, a lever to push a glass against, a tray for the drips), a display over it.
 */
function dispenserDoor(k: Kit, g: THREE.Group, w: number, x: number, y0: number, y1: number, z: number, y: number, steel: Mat) {
  const { width, height, display } = DISPENSER
  const r = 0.28
  const [hw, hh] = [width / 2, height / 2]
  // The door round its hole, its edges eased as the other door's are.
  const shape = new THREE.Shape([[-w / 2 + r, y0 + r], [w / 2 - r, y0 + r], [w / 2 - r, y1 - r], [-w / 2 + r, y1 - r]].map(([a, b]) => new THREE.Vector2(a, b)))
  shape.holes.push(new THREE.Path([[-hw - r, y - hh - r], [-hw - r, y + hh + r], [hw + r, y + hh + r], [hw + r, y - hh - r]].map(([a, b]) => new THREE.Vector2(a, b))))
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 5.8 - 2 * r, bevelEnabled: true, bevelThickness: r, bevelSize: r, bevelSegments: 1 })
  geo.translate(x, 0, z - 5.8 + r)
  g.add(mesh(geo, steel))
  const dark = k.q('#1b1c1e', 'plastic')
  const grey = k.q('#4a4c50', 'plastic')
  const deep = 5.2
  // Lined: its back, and round it, a little back from the door's face.
  g.add(box(width, height, 0.4, x, y - hh, z - deep, dark))
  for (const s of [-1, 1]) g.add(box(0.5, height, deep - 0.4, x + s * (hw - 0.25), y - hh, z - deep / 2 - 0.2, dark))
  g.add(box(width - 1, 0.5, deep - 0.4, x, y + hh - 0.5, z - deep / 2 - 0.2, dark))
  g.add(box(width - 1, 1.2, deep - 0.6, x, y - hh, z - deep / 2 - 0.3, grey))
  for (let i = -4; i <= 4; i++) g.add(box(0.5, 0.1, deep - 1.6, x + i * 1.9, y - hh + 1.2, z - deep / 2 - 0.3, dark))
  // Where the water and the ice come out, and the lever under that.
  g.add(box(9, 3, 3, x, y + hh - 3.5, z - 3.2, grey))
  g.add(cylinder(0.8, 1.6, x, y + hh - 5, z - 3, k.q('#b7b8ba', 'metal')))
  const lever = box(6, 11, 0.6, 0, -11, 0, grey)
  const hung = new THREE.Group()
  hung.add(lever)
  hung.position.set(x, y + hh - 7, z - 4.2)
  hung.rotation.x = -0.09
  g.add(hung)
  // Its display, set flush: a dark strip, what it's giving lit up on it.
  const dy = y + hh + display.over
  g.add(box(display.width, display.height, 0.14, x, dy, z, k.q('#0c0c0d', 'screen')))
  for (const [at, wide] of [[-6, 2.4], [0, 3.6], [6, 2.4]]) g.add(box(wide, 0.9, 0.05, x + at, dy + display.height / 2 - 0.45, z + 0.08, k.emit('#9fd4e8', 0.7)))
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
 * each), from the bottom up: smooth sides, capped flat top (unless `open`) and bottom.
 */
function loft(rings: { y: number; pts: { x: number; z: number }[] }[], mat: Mat, open = false) {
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
    if (up && open) continue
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
export function slab(pts: { x: number; z: number }[], holes: { x: number; z: number }[][], t: number, r: number, y: number, z: number, mat: Mat) {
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
  const white = k.q(COLORS.ceramic, 'ceramic')
  const satin = k.q(COLORS.white, 'plastic')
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

/** A close-coupled toilet: the pan to the floor, its seat and lid shut, the cistern on it with its two-part button. */
function toilet(k: Kit, w: number, d: number, h: number) {
  const g = new THREE.Group()
  const white = k.q(COLORS.ceramic, 'ceramic')
  const tankD = Math.min(18, d * 0.28)
  const top = Math.max(76, h)
  const pan = concealedPan(k, w * 0.94, d - tankD - 1, -d / 2 + tankD + 1, true)
  g.add(pan)
  // The foot goes back under the cistern to the wall.
  g.add(part(cushion(w * 0.56, 39, tankD + 8, { round: 5, crown: 0, crease: 0 }), 0, 19.8, -d / 2 + (tankD + 8) / 2, white))
  g.add(part(cushion(w * 0.96, top - 40, tankD, { round: 4.5, crown: 0.2, crease: 0, thin: 'z' }), 0, 40 + (top - 40) / 2 - 1, -d / 2 + tankD / 2, white))
  g.add(part(cushion(w * 0.99, 4, tankD + 1.4, { round: 1.7, crown: 0.3, crease: 0 }), 0, top - 1, -d / 2 + tankD / 2 + 0.4, white))
  const chrome = k.q(COLORS.chrome, 'chrome')
  g.add(lathe([[0.1, 0.7], [2.3, 0.7], [2.4, 0.5], [2.9, 0.5], [3, 0]], 0, top + 1, -d / 2 + tankD / 2, chrome, 32))
  g.add(box(0.15, 0.2, 4.6, 0.5, top + 1.62, -d / 2 + tankD / 2, k.q('#6d6e70', 'plastic')))
  return g
}

/** A basin's mixer tap, `tall`, reaching `reach` toward +z: one bent pipe on a flange, its lever on top. */
function basinTap(k: Kit, g: THREE.Group, x: number, y: number, z: number, tall: number, reach: number) {
  const chrome = k.fit()
  g.add(lathe([[0.1, 0], [2.5, 0], [2.5, 0.5], [1.95, 0.8], [1.9, tall - 2], [1.75, tall - 1.2], [0.1, tall - 1.2]], x, y, z, chrome, 36))
  g.add(mesh(tube([[x, y + tall - 4, z], [x, y + tall - 3.6, z + reach * 0.4], [x, y + tall - 4, z + reach * 0.85], [x, y + tall - 5.4, z + reach]], 1.15, false, 16, 28), chrome))
  g.add(lathe([[0.1, 0], [1.75, 0], [1.75, 1.8], [1.4, 2.2], [0.1, 2.2]], x, y + tall - 1, z, chrome, 36))
  g.add(limb(new THREE.Vector3(x, y + tall + 0.6, z), new THREE.Vector3(x, y + tall + 2.4, z + 7), 0.5, chrome, 0.4))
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
  const tz = 2 - r - 4
  basinTap(k, g, 0, h, tz, 25, 13)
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
export function prism(shape: THREE.Shape, t: number, x: number, y: number, z: number, mat: Mat) {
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
    case 'cut': {
      // (Grown, its edges all go out as far: its cut corners too.)
      const c = Math.max(0.05, Math.min(mirrorCut(w, h) + grow * (2 - Math.SQRT2), W / 2, H / 2))
      s.moveTo(-W / 2 + c, -H / 2)
      for (const [x, y] of [[W / 2 - c, -H / 2], [W / 2, -H / 2 + c], [W / 2, H / 2 - c], [W / 2 - c, H / 2], [-W / 2 + c, H / 2], [-W / 2, H / 2 - c], [-W / 2, -H / 2 + c], [-W / 2 + c, -H / 2]]) s.lineTo(x, y)
      break
    }
    case 'rounded':
      rounded(Math.min(w, h) * 0.12 + grow)
      break
    default:
      rounded(0.6 + Math.max(grow, 0))
  }
  return s
}

/** A mirror outline's ring: from `outer` in to `inner` (grown by, as in mirrorOutline). */
export function mirrorRing(shape: MirrorShape, w: number, h: number, outer: number, inner: number) {
  const ring = mirrorOutline(shape, w, h, outer)
  ring.holes.push(new THREE.Path(mirrorOutline(shape, w, h, inner).getPoints(64)))
  return ring
}

/** How far a mirror stands off the wall: a backlit one, its light going out round it onto the wall, further. */
const mirrorOff = (light: string) => (light === 'back' ? 3 : 0.5)

/** Where a mirror's light is, with it on: a vanity's, or one's hung by itself. */
const mirrorLit = (sym: PlanSymbol) => (sym.type === WALL_MIRROR ? wallMirrorLight(sym) : sym.led ? vanityLight(sym) : 'none')

/** A mirror over a vanity or hung by itself: where its middle is across, and from y up how high, w wide. */
type Hung = { x: number; y: number; w: number; h: number; shape: MirrorShape }

/** Mirrors on the wall (at z `wallZ`), each in its shape, in a frame or none, off the wall as far as their light needs. */
function hungMirrors(k: Kit, g: THREE.Group, sym: PlanSymbol, mirrors: Hung[], wallZ: number) {
  const frame = sym.mirrorFrame && MIRROR_FRAMES[sym.mirrorFrame]
  const light = mirrorLit(sym)
  const off = mirrorOff(light)
  const flat = (shape: THREE.Shape, depth: number, m: Hung, z: number, mat: Mat) => {
    const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 48 })
    geo.translate(m.x, m.y + m.h / 2, z)
    return mesh(geo, mat)
  }
  for (const m of mirrors) {
    // A backlit one on a dark spacer behind it, out from the wall.
    if (off > 1) g.add(flat(mirrorOutline(m.shape, m.w, m.h, -5), off, m, wallZ, k.q('#2a2a2a', 'satin')))
    g.add(flat(mirrorOutline(m.shape, m.w, m.h), 0.6, m, wallZ + off, k.mirror()))
    if (frame) g.add(flat(mirrorRing(m.shape, m.w, m.h, 2.5, -0.4), 2.4, m, wallZ + off - 0.6, k.q(frame.hex, frame.look)))
    if (light === 'bar') {
      // A light bar over it, on a short arm.
      const bw = Math.min(m.w * 0.75, 70)
      const bar = frame ? k.q(frame.hex, frame.look) : k.fit()
      g.add(rbox(bw, 2.6, 8, 1, m.x, m.y + m.h + 4, wallZ + 4, bar))
      g.add(box(4, 4, 1, m.x, m.y + m.h + 3.3, wallZ + 0.5, bar))
    }
  }
}

/**
 * The light of mirrors on the wall (at z `wallZ`): a halo round each on the wall, a band in its glass, or a bar over it.
 * What it gives what's under it comes from just under the mirror, down: none of it in front of the glass, where it would
 * show in it as a bright patch.
 */
function mirrorLeds(mirrors: Hung[], light: string, wallZ: number): CabinetLeds {
  const under = (z: number) => mirrors.map((m) => ({ x: m.x, y: m.y - 1, z, len: m.w * 0.85, axis: 'x' as const, candela: 1.6, unseen: true }))
  if (light === 'back') {
    const spread = 34
    return {
      strips: under(wallZ + 2),
      spots: [],
      halos: mirrors.map((m) => ({
        geo: new THREE.PlaneGeometry(m.w + 2 * spread, m.h + 2 * spread).translate(m.x, m.y + m.h / 2, wallZ + 1.2),
        map: haloMap(m.shape, m.w, m.h, spread),
      })),
    }
  }
  if (light === 'front') {
    const z = wallZ + mirrorOff(light) + 0.7
    return {
      strips: [...under(z + 1.5), ...mirrors.map((m) => ({ x: m.x, y: m.y + m.h - 4, z: z + 0.5, len: m.w * 0.8, axis: 'x' as const, way: [0, 0, 1] as [number, number, number], candela: 1.6, reach: 400, unseen: true }))],
      spots: [],
      lenses: mirrors.map((m) => new THREE.ShapeGeometry(mirrorRing(m.shape, m.w, m.h, -3, -4.6), 48).translate(m.x, m.y + m.h / 2, z)),
    }
  }
  if (light === 'bar') {
    return {
      strips: mirrors.map((m) => ({ x: m.x, y: m.y + m.h + 3.8, z: wallZ + 5, len: Math.min(m.w * 0.75, 70) - 4, axis: 'x' as const, way: [0, -1, 0.7] as [number, number, number], candela: 3, reach: 400 })),
      spots: [],
    }
  }
  return { strips: [], spots: [] }
}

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
  const chrome = k.fit()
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
  const bottom = open ? 0 : vanityClear(sym)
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
    const y0 = bottom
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
        g.add(mesh(new THREE.SphereGeometry(1.5, 12, 8), k.fit(k.q('#b8913f', 'metal'))).translateX(x + side * (dw / 2 - 6)).translateY(fy0 + fh * 0.72).translateZ(fz + 2.6))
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
    basinTap(k, g, x, h, tz, tall, 11.5)
  }
  // On the wall over it.
  const above = sym.mirror ?? 'cabinet'
  if (above === 'cabinet') {
    const mirrorMat = k.mirror()
    const [m] = vanityMirrors(sym, ceilingH)
    const cd = 14
    g.add(rbox(m.w, m.h, cd, 1, m.x, m.y, wallZ + cd / 2, k.q('#e7e7e4', 'satin')))
    const n = m.w < 70 ? 1 : m.w < 130 ? 2 : 3
    for (let i = 0; i < n; i++) g.add(box(m.w / n - 0.8, m.h - 1, 0.8, m.x - m.w / 2 + (m.w / n) * (i + 0.5), m.y + 0.5, wallZ + cd + 0.4, mirrorMat))
  } else if (above === 'plain') hungMirrors(k, g, sym, vanityMirrors(sym, ceilingH), wallZ)
  // Its towel rail, on one of its sides or along its front.
  const rail = vanityRail(sym)
  if (rail) {
    const r = railOf(k, rail.len, rail.out, rail.towel ? k.q('#f4f2ee', 'cloth') : undefined, Math.max(15, Math.min(42, rail.y - 12)))
    const side = rail.on === 'left' ? -1 : rail.on === 'right' ? 1 : 0
    r.rotation.y = (side * Math.PI) / 2
    r.position.set(rail.x - side * rail.out, rail.y, side ? rail.z : rail.z - rail.out)
    g.add(r)
  }
  return g
}

/** A mirror hung on the wall by itself. */
function wallMirror(k: Kit, sym: PlanSymbol, w: number, d: number, h: number) {
  const g = new THREE.Group()
  hungMirrors(k, g, sym, [{ x: 0, y: 0, w, h, shape: sym.mirrorShape ?? 'rect' }], -d / 2)
  return g
}

/**
 * What's kept on a bathroom's shelf, from x0 to x1 at y, `room` high up to the next and `deep` deep round z: folded towels
 * in a pile and bottles beside them, or one or the other on a narrow one (`i`, which shelf it is).
 */
function bathThings(k: Kit, g: THREE.Group, rand: () => number, i: number, x0: number, x1: number, y: number, room: number, z: number, deep: number) {
  const wide = x1 - x0
  const both = wide >= 40
  let x = x0 + 1
  if (both || i % 2 === 0) {
    const tw = Math.min(wide - 2, 28)
    const cloths = ['#f4f2ee', '#e9e2d4', '#c9cdc4', '#b8b2a6']
    const n = Math.max(1, Math.min(4, Math.floor((room - 5) / 5)))
    const from = Math.floor(rand() * cloths.length)
    for (let j = 0; j < n; j++) g.add(part(cushion(tw, 5, deep * 0.88, { round: 2.2, crown: 0.4, crease: 0.35, seed: i * 7 + j }), x + tw / 2, y + 2.5 + j * 4.8, z, k.q(cloths[(from + Math.floor(j / 2)) % cloths.length], 'cloth')))
    x += tw + 3
    if (!both) return
  }
  // Bottles with a pump, plain ones and jars.
  const looks = [['#6a3f1e', 'gloss'], ['#f1efe9', 'satin'], ['#8c9a86', 'satin'], ['#2b2b2d', 'satin']] as const
  for (let j = 0; x + 5.5 <= x1; j++) {
    const r = Math.min(2.5 + rand() * 0.7, deep / 2 - 0.5)
    const [color, finish] = looks[Math.floor(rand() * looks.length)]
    const mat = k.q(color, finish)
    const cx = x + r
    const cz = z + (rand() - 0.5) * Math.max(0, deep - 2 * r - 3)
    const jar = j % 3 === 2
    const bh = jar ? 6 + rand() * 2 : Math.max(7, Math.min(room - 7, 12 + rand() * 5))
    g.add(lathe([[0.1, 0], [r * 0.94, 0], [r, 0.5], [r, bh - 1.6], [r * 0.8, bh - 0.5], [jar ? r * 0.8 : 1, bh], [0.1, bh]], cx, y, cz, mat, 28))
    if (jar) g.add(cylinder(r * 0.86, 1.2, cx, y + bh, cz, k.q('#c19a6b', 'wood')))
    else {
      const dark = k.q('#2b2b2d', 'satin')
      g.add(cylinder(1.05, 1.5, cx, y + bh, cz, dark))
      g.add(cylinder(0.35, 2, cx, y + bh + 1.5, cz, dark), box(0.9, 0.7, 3, cx, y + bh + 3.3, cz + 0.9, dark))
    }
    x += 2 * r + 1.4 + rand() * 1.2
  }
}

/**
 * A slim cabinet on a bathroom's wall (see model/bathShelf): its shelves open, all the way up or over a door that covers
 * its lower half; towels and bottles on them.
 */
function bathShelfModel(k: Kit, sym: PlanSymbol, w: number, d: number, h: number) {
  const g = new THREE.Group()
  const { boards, open, door } = bathShelf(sym)
  const t = SHELF_BOARD
  const color = frameOf(sym)?.hex ?? '#f4f3ef'
  const mat = k.q(color, woodFinish(color) ? 'wood' : 'satin')
  const back = 0.8
  const inner = w - 2 * t
  g.add(box(inner, h - 0.2, back, 0, 0.1, -d / 2 + back / 2, mat))
  for (const s of [-1, 1]) g.add(box(t, h, d, s * (w / 2 - t / 2), 0, 0, mat))
  // (Its shelves a hair in from its front edge; its bottom and top right to it.)
  for (const y of boards) {
    const edge = y < 0.1 || y > h - t - 0.1 || y < door
    const deep = d - back - (edge ? 0 : 0.6)
    g.add(box(inner, t, deep, 0, y, -d / 2 + back + deep / 2, mat))
  }
  if (door) front(k, g, w - 0.4, door - 0.4, 0, 0.2, d / 2 + 0.95, color, 'post', 'side', 1)
  if (sym.towel !== false) {
    const rand = random(sym.id)
    const deep = d - back - 1.6
    open.forEach(([a, b], i) => bathThings(k, g, rand, i, -w / 2 + t, w / 2 - t, a, b - a, -d / 2 + back + 0.4 + deep / 2, deep))
  }
  return g
}

/** A hand spray by a toilet, in its holder on the wall, its hose looping down from it and back up to its valve. */
function handSpray(k: Kit, w: number, d: number, h: number) {
  const g = new THREE.Group()
  const metal = k.fit()
  const wall = -d / 2
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
  /** A round plate on the wall. */
  const plate = (x: number, y: number, r: number) => {
    const p = cylinder(r, 0.7, 0, 0, 0, metal)
    p.rotation.x = Math.PI / 2
    p.position.set(x, y, wall + 0.35)
    g.add(p)
  }
  const x = -w * 0.19
  const z = wall + 4.4
  // The holder: a plate, a short arm, and a cup round the handle.
  const hy = h - 16
  plate(x, hy, 2.3)
  g.add(limb(v(x, hy, wall), v(x, hy, z - 1), 0.8, metal), lathe([[1.35, -1.5], [1.9, -1.5], [2, 1.5], [1.45, 1.5]], x, hy, z, metal, 24))
  // The spray: its handle, its head turned out to the room, and the lever down its front.
  g.add(limb(v(x, hy - 8, z), v(x, hy + 8, z), 1, metal, 1.3), limb(v(x, hy + 7.4, z), v(x, hy + 11.5, z + 2.8), 1.35, metal, 1.75))
  const face = cylinder(1.6, 0.3, 0, 0, 0, k.q('#4a4b4e', 'satin'))
  face.position.set(x, hy + 11.6, z + 2.9)
  face.rotation.x = 0.6
  g.add(face, limb(v(x, hy + 8.4, z + 2.7), v(x, hy + 0.6, z + 2.3), 0.4, metal))
  // The valve, its handle on its side, and the hose from under it.
  const vx = w * 0.3
  const vy = h * 0.4
  plate(vx, vy, 2.4)
  g.add(limb(v(vx, vy, wall), v(vx, vy, wall + 4.6), 1.1, metal), limb(v(vx, vy, wall + 3.4), v(vx, vy - 3, wall + 3.4), 0.85, metal), limb(v(vx, vy, wall + 4.6), v(vx + 1.6, vy + 2.6, wall + 5), 0.5, metal))
  const low = Math.min(2, vy - 8)
  g.add(mesh(tube([[vx, vy - 3, wall + 3.4], [vx, vy - 8, wall + 3.6], [(vx + x) / 2 + 1, low, wall + 4.6], [x, hy - 15, z + 0.4], [x, hy - 8, z]], 0.62, false, 10, 40), k.fit()))
  return g
}

/** A paper holder: a small shelf on the wall, the roll on a bar under it. */
function paperHolder(k: Kit, w: number, d: number, h: number) {
  const g = new THREE.Group()
  const metal = k.fit()
  const wall = -d / 2
  g.add(rbox(w, 0.7, d, 0.3, 0, h - 0.7, 0, metal), rbox(w, h * 0.42, 0.5, 0.2, 0, h * 0.58 - 0.3, wall + 0.25, metal))
  // A low lip along its front, so nothing slides off.
  g.add(box(w, 0.7, 0.3, 0, h, d / 2 - 0.15, metal))
  const r = Math.min(5.2, (h - 1.4) / 2, d / 2 - 0.4)
  const [y, z] = [h - 1.2 - r, wall + Math.max(r + 0.5, d / 2)]
  const len = Math.min(10, w - 4)
  // The bar, on an arm down from the shelf at one end.
  const v = (x: number, yy: number) => new THREE.Vector3(x, yy, z)
  g.add(limb(v(-len / 2 - 1.4, h - 0.5), v(-len / 2 - 1.4, y), 0.55, metal), limb(v(-len / 2 - 1.4, y), v(len / 2 + 1, y), 0.55, metal))
  const paper = k.q('#f7f6f2', 'cloth')
  const roll = lathe([[1.9, 0], [r, 0], [r, len], [1.9, len], [1.9, 0]], 0, 0, 0, paper, 40)
  roll.rotation.z = Math.PI / 2
  roll.position.set(len / 2, y, z)
  g.add(roll, box(len - 0.2, r + 1, 0.12, 0, y - r - 1, z + r - 0.05, paper))
  return g
}

/**
 * An electric water heater upright on the wall: its enamelled tank on a bracket, its dial and its lamp low on its front,
 * and its two hoses down from under it to their valves on the wall.
 */
function waterHeater(k: Kit, w: number, d: number, h: number) {
  const g = new THREE.Group()
  const r = Math.min(w / 2, d / 2)
  const wall = -d / 2
  const z = d / 2 - r
  const white = k.q('#f4f4f2', 'gloss')
  const grey = k.q('#c9cbcd', 'plastic')
  const tank = lathe([[0.1, 0], [r * 0.55, 0.3], [r * 0.86, 1.5], [r * 0.96, 3.4], [r, 6.5], [r, h - 6.5], [r * 0.96, h - 3.4], [r * 0.86, h - 1.5], [r * 0.55, h - 0.3], [0.1, h]], 0, 0, z, white, 64)
  tank.scale.x = w / 2 / r
  g.add(tank, lathe([[0.1, -1.6], [r * 0.62, -1.6], [r * 0.7, -0.6], [r * 0.7, 0.8]], 0, 0, z, grey, 48))
  // The bracket it hangs from.
  g.add(box(w * 0.5, 5, z - wall, 0, h - 18, (wall + z) / 2, k.q('#8b8d90', 'metal')))
  // Its dial, on a panel low on its front, and the lamp that says it's heating.
  g.add(rbox(15, 5.6, 4, 1.4, 0, 7.5, d / 2 - 1.5, grey))
  const dial = lathe([[0.1, 0], [2.1, 0], [2, 1.2], [0.1, 1.3]], 0, 0, 0, white, 32)
  dial.rotation.x = Math.PI / 2
  dial.position.set(3.4, 10.3, d / 2 + 0.5)
  g.add(dial, box(0.35, 1.7, 0.2, 3.4, 10.3, d / 2 + 1.75, k.q('#3a3b3d', 'plastic')))
  g.add(box(1.1, 1.1, 0.3, -4.4, 9.75, d / 2 + 0.5, k.emit('#ff5636', 1.2)))
  for (const s of [-1, 1]) heaterHose(k, g, s * Math.min(5, w * 0.12), z, s * 7.5, wall, s < 0 ? '#c8372d' : '#2f62b5')
  return g
}

/** How far under a heater its pipes' valves are on the wall. */
const HEATER_VALVE = -26

/** A hose down from under a heater at x, z, easing across and back to its valve on the wall at vx. */
const heaterPipe = (x: number, z: number, vx: number, wall: number, r: number) => {
  const to = wall + 4.4
  const at = (t: number, y: number): [number, number, number] => [x + (vx - x) * t, y, z + (to - z) * t]
  return tube([at(0, -5), at(0, -8), at(0.15, -11.5), at(0.5, -15), at(0.85, -18.5), at(1, -22), at(1, HEATER_VALVE + 1.4)], r, false, 12, 48)
}

/** Hot or cold, down from under a heater at x, z: a colored ring at its inlet, a braided hose, and a valve on the wall at vx. */
function heaterHose(k: Kit, g: THREE.Group, x: number, z: number, vx: number, wall: number, color: string) {
  const steel = k.q(CHROME.hex, 'brushed')
  g.add(cylinder(1.5, 1.3, x, -2.9, z, k.q(color, 'plastic')), cylinder(1.1, 2.4, x, -5.2, z, steel))
  g.add(mesh(heaterPipe(x, z, vx, wall, 0.85), steel))
  heaterValve(g, vx, wall, steel, steel)
}

/** The valve a heater's pipe comes to: a plate on the wall, and its handle. */
function heaterValve(g: THREE.Group, vx: number, wall: number, steel: Mat, handle: Mat) {
  const vy = HEATER_VALVE
  const plate = cylinder(2.6, 0.8, 0, 0, 0, steel)
  plate.rotation.x = Math.PI / 2
  plate.position.set(vx, vy, wall + 0.4)
  g.add(plate, limb(new THREE.Vector3(vx, vy, wall), new THREE.Vector3(vx, vy, wall + 6), 1.1, steel), rbox(3.4, 1.4, 1.4, 0.5, vx, vy - 0.7, wall + 6.4, handle))
}

/** Which of a digit's seven bars are lit: top, upper left and right, middle, lower left and right, bottom. */
const BARS: Record<string, string> = { 4: ' XXX X ', 5: 'XX X XX' }

/**
 * A gas water heater, flat on the wall: an enamelled box, its display between two knobs low on its front and a small
 * window over them where its flame's seen; hot, gas and cold down from under it to their valves on the wall; and its flue
 * from its top, back into the wall behind it, along to the one beside it, or on up to the ceiling (at `ceilingH`; see
 * model/heater).
 */
function gasHeater(k: Kit, sym: PlanSymbol, w: number, d: number, h: number, ceilingH: number, rooms: Room[]) {
  const g = new THREE.Group()
  const wall = -d / 2
  // (Its knobs stand out as far as it's deep.)
  const f = d / 2 - 1.6
  const white = k.q('#f4f4f2', 'gloss')
  const grey = k.q('#8b8d90', 'metal')
  const dark = k.q('#1d1f22', 'gloss')
  // The box: its back on the wall, and the cover over it, a shadow between them.
  g.add(box(w - 1.6, h - 1, d * 0.3, 0, 0.5, wall + d * 0.15, grey))
  const deep = f - (wall + d * 0.24)
  g.add(rbox(w, h, deep, 1.8, 0, 0, f - deep / 2, white))
  // Slots up its sides, that let the air in to its flue.
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) g.add(box(0.3, 0.7, deep * 0.5, s * (w / 2), h - 7 - i * 1.7, f - deep / 2, dark))
  // The panel low on its front, the temperature on it, and a knob either side: the gas and the water.
  const [pw, ph, py] = [w * 0.68, 6.4, Math.min(5, h * 0.09)]
  const mid = py + ph / 2
  g.add(rbox(pw, ph, 1, 0.45, 0, py, f + 0.1, dark))
  // (Nothing on it shines: no water's running, and by night with every light off the room is dark.)
  const digits = k.q('#a9e4f5', 'plastic')
  ;['4', '5'].forEach((n, i) => {
    const [cx, s] = [i * 2.1 - 1.05, 0.62]
    const z = f + 0.65
    const bars: [number, number, boolean][] = [[0, 2, true], [-1, 1, false], [1, 1, false], [0, 0, true], [-1, -1, false], [1, -1, false], [0, -2, true]]
    bars.forEach(([x, y, flat], j) => {
      if (BARS[n][j] !== 'X') return
      const [bw, bh] = flat ? [0.95, 0.22] : [0.22, 0.95]
      g.add(box(bw, bh, 0.08, cx + x * s, mid + y * s - bh / 2, z, digits))
    })
  })
  for (const s of [-1, 1]) {
    const x = s * (pw / 2 - 3.6)
    const knob = lathe([[2.1, 0], [2.1, 0.5], [1.85, 1], [0.1, 1]], 0, 0, 0, k.q('#d6d8da', 'metal'), 36)
    knob.rotation.x = Math.PI / 2
    knob.position.set(x, mid, f + 0.6)
    g.add(knob, box(0.3, 1.5, 0.12, x, mid + 0.2, f + 1.55, dark))
  }
  // The window its flame's seen in while it's heating, in a steel rim.
  g.add(rbox(6.8, 3, 0.6, 0.28, 0, py + ph + 4.6, f, k.q('#c4c7ca', 'metal')), rbox(6, 2.2, 0.8, 0.38, 0, py + ph + 5, f, dark))
  // Its pipes: hot and cold in hoses, the gas in a yellow one, with a yellow handle to shut it off.
  heaterHose(k, g, -w * 0.34, 0, -w * 0.3, wall, '#c8372d')
  heaterHose(k, g, w * 0.34, 0, w * 0.3, wall, '#2f62b5')
  const steel = k.q(CHROME.hex, 'brushed')
  const yellow = k.q('#dfa91c', 'plastic')
  const gz = Math.min(3, f - 3)
  g.add(cylinder(1.4, 5.6, 0, -5.6, gz, steel))
  g.add(mesh(heaterPipe(0, gz, 0, wall, 0.95), yellow))
  heaterValve(g, 0, wall, steel, yellow)
  // Its flue: a collar, then the pipe.
  const flue = flueOf(sym, sym.elevation ?? 0, ceilingH, flueRun(sym, rooms))!
  const r = flue.d / 2
  const alu = k.q('#c4c7ca', 'metal')
  g.add(cylinder(r + 0.8, 2.4, 0, h, 0, grey))
  const top = h + flue.up
  // A ring round it where it goes in, flat on the wall or the ceiling.
  const ring = lathe([[r, 0], [r + 3, 0], [r + 3, 0.4], [r + 0.4, 1], [r, 1]], 0, 0, 0, alu, 40)
  if (flue.to === 'ceiling') {
    g.add(cylinder(r, flue.up, 0, h, 0, alu))
    ring.rotation.x = Math.PI
    ring.position.set(0, top, 0)
  } else {
    // Straight up, round a quarter turn, and straight back, or along to the wall beside it.
    const side = flue.to === 'wall' ? 0 : flue.to === 'left' ? -1 : 1
    const far = side ? flue.run! : -wall
    const out = (by: number, y: number): [number, number, number] => (side ? [side * by, y, 0] : [0, y, -by])
    const turn = Math.min(far - 0.4, r * 1.7, flue.up - 1)
    const pts: [number, number, number][] = [out(0, top - turn - 2)]
    for (let i = 0; i <= 10; i++) {
      const a = (i / 10) * (Math.PI / 2)
      pts.push(out(turn - Math.cos(a) * turn, top - turn + Math.sin(a) * turn))
    }
    // (The turn's one piece with what's after it, but for a long run: that's in lengths of a metre, joined.)
    const bent = Math.min(far + 1, turn + 4)
    pts.push(out(bent, top))
    g.add(cylinder(r, flue.up - turn, 0, h, 0, alu), mesh(tube(pts, r, false, 36, 40), alu))
    // (Its joint, where it starts to turn.)
    g.add(cylinder(r + 0.35, 2.6, 0, top - turn - 2.6, 0, alu))
    if (side && bent < far) {
      const along = (radius: number, from: number, len: number) => {
        const m = cylinder(radius, len, 0, 0, 0, alu)
        m.rotation.z = Math.PI / 2
        m.position.set(side * (from + len / 2), top, 0)
        g.add(m)
      }
      along(r, bent - 1, far + 2 - bent)
      for (let x = bent - 1.6; x < far - 6; x += 100) along(r + 0.35, x, 2.6)
    }
    if (side) ring.rotation.z = (side * Math.PI) / 2
    else ring.rotation.x = Math.PI / 2
    ring.position.set(...out(far, top))
  }
  g.add(ring)
  return g
}

/** A bath: an apron all round to the floor, a rolled rim, its inside sloping where you lean, with its tap and waste. */
function bathtub(k: Kit, w: number, d: number, h: number) {
  const g = new THREE.Group()
  const white = k.q(COLORS.ceramic, 'ceramic')
  const at = (iw: number, id: number, y: number, r: number, dx = 0) => ({ y, pts: roundRect(iw, id, r, 9).map((p) => ({ x: p.x + dx, z: p.z })) })
  g.add(loft([at(w - 5, d - 5, 0, 9), at(w - 4, d - 4, 1.5, 9), at(w - 3, d - 3, h - 5, 9)], white, true))
  // The rim, rolled over, and down inside: steep at the tap, sloping at the other end.
  g.add(
    basin(
      [
        at(w - 3, d - 3, h - 5.2, 9),
        at(w - 0.6, d - 0.6, h - 4.2, 9),
        at(w, d, h - 2.4, 9),
        at(w - 0.8, d - 0.8, h - 0.6, 9),
        at(w - 3, d - 3, h, 9),
        at(w - 12, d - 11, h, 11),
        at(w - 14.5, d - 13.5, h - 0.8, 12),
        at(w - 16.5, d - 15.5, h - 4, 13),
        at(w - 26, d - 21, h - 22, 14, -3.5),
        at(w - 37, d - 27, h - 36, 15, -8),
        at(w - 46, d - 36, h - 39, 13, -10),
        at(w - 80, d - 60, h - 40, 6, -12),
      ],
      white,
    ),
  )
  const chrome = k.fit()
  const tx = -w / 2 + 7
  g.add(lathe([[0.1, 0.2], [2, 0.2], [2.2, 0.7], [3.6, 0.7], [3.8, 0]], -w / 2 + 28, h - 39.6, 0, chrome, 32)) // waste
  const over = lathe([[0.1, 1.2], [2.8, 1], [3.2, 0]], 0, 0, 0, chrome, 32)
  over.rotation.z = -Math.PI / 2 + 0.25
  over.position.set(-w / 2 + 9.6, h - 13, 0)
  g.add(over)
  // The tap on the rim: a body, a spout curving over, a lever either side.
  g.add(lathe([[0.1, 0], [2.6, 0], [2.6, 0.6], [1.9, 1], [1.8, 5], [0.1, 5]], tx, h, 0, chrome, 32))
  g.add(mesh(tube([[tx, h + 4, 0], [tx, h + 13, 0], [tx + 3.5, h + 18, 0], [tx + 11, h + 18, 0], [tx + 15, h + 14.5, 0]], 1.35, false, 16, 40), chrome))
  for (const s of [-1, 1]) {
    g.add(lathe([[0.1, 0], [2.3, 0], [2.3, 0.6], [1.5, 1], [1.5, 4.6], [0.1, 5]], tx, h, s * 9, chrome, 28))
    g.add(limb(new THREE.Vector3(tx, h + 5, s * 9), new THREE.Vector3(tx + 0.5, h + 6.4, s * 15), 0.5, chrome))
  }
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
  // Its slim frames go with its fittings, where they've been given a metal.
  const metal = k.fit(k.q(COLORS.metal, 'metal'))
  const chrome = k.fit()
  g.add(cylinder(4, 0.3, 0, tray, 0, metal))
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
      panel.userData.door = { slide: flip ? slide : -slide, slideAxis: along ? 'x' : 'z' } satisfies DoorPart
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
  const metal = k.fit(k.q(COLORS.metal, 'metal'))
  const chrome = k.fit()
  g.add(cylinder(4, 0.3, -w / 2 + w * 0.35, tray, -d / 2 + d * 0.35, metal))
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
 * A corner shower with its corner cut off (see cutOf in model/shower): walls on the back and left, a straight glass panel
 * out from each, and across the cut a door, hinged on a post at one end of it or sliding over fixed glass.
 */
function neoShower(k: Kit, sym: PlanSymbol, w: number, d: number, h: number, glass: Mat, head: HeadPlace, ceilingH: number, fittings: Fittings = {}) {
  const g = new THREE.Group()
  const tray = 5
  const edge = cutLine(sym)
  const shape = new THREE.Shape()
  shape.moveTo(0, 0)
  for (const [x, y] of [[w, 0], [w, edge.b.y + d / 2], [edge.a.x + w / 2, d], [0, d], [0, 0]]) shape.lineTo(x, y)
  const trayGeo = new THREE.ExtrudeGeometry(shape, { depth: tray, bevelEnabled: false })
  trayGeo.rotateX(Math.PI / 2)
  trayGeo.translate(-w / 2, tray, -d / 2)
  g.add(mesh(trayGeo, k.q(COLORS.ceramic, 'gloss')))
  const metal = k.fit(k.q(COLORS.metal, 'metal'))
  const chrome = k.fit()
  g.add(cylinder(4, 0.3, -w / 2 + w * 0.35, tray, -d / 2 + d * 0.35, metal))
  // The glass along the middle of its rails, and the line across the corner: from a to b, `u` along it, `v` out of the shower.
  const inset = 1.25
  const { a, b, along, out, len } = cutLine(sym, inset)
  const at = (u: number, v = 0) => ({ x: a.x + along.x * u + out.x * v, y: a.y + along.y * u + out.y * v })
  /** Something from p to q, `y` up, `t` thick. */
  const put = (p: Point, q: Point, y: number, hh: number, t: number, mat: Mat, on: THREE.Object3D = g) => {
    const m = box(Math.hypot(q.x - p.x, q.y - p.y), hh, t, (p.x + q.x) / 2, y, (p.y + q.y) / 2, mat)
    m.rotation.y = -Math.atan2(q.y - p.y, q.x - p.x)
    on.add(m)
  }
  const [left, back] = [{ x: -w / 2 + inset, y: a.y }, { x: b.x, y: -d / 2 + inset }]
  for (const p of [left, back]) g.add(box(2.5, h - tray, 2.5, p.x, tray, p.y, metal))
  for (const p of [a, b]) g.add(cylinder(1.4, h - tray, p.x, tray, p.y, metal, 1, 1.4, 16))
  for (const [p, q] of [[left, a], [back, b]]) {
    put(p, q, tray + 1, h - tray - 3, 0.8, glass)
    put(p, q, tray, 1.5, 2, metal)
    put(p, q, h - 2, 2, 2, metal)
  }
  put(a, b, h - 2, 2, 2, metal)
  const door = cutDoor(len, sym.doors)
  if (door.fixed) {
    // Its fixed glass on the outer track; the door on the inner one, sliding back over it (its pull inside, as a curved one's).
    put(a, b, tray, 1.5, 3.5, metal)
    put(at(1.4, 0.8), at(door.fixed, 0.8), tray + 1, h - tray - 3, 0.8, glass)
    const panel = new THREE.Group()
    put(at(door.from, -1.2), at(len - 1.4, -1.2), tray + 1.5, h - tray - 4, 0.8, glass, panel)
    put(at(len - 7.7, -2.8), at(len - 6.3, -2.8), 85, 30, 1.6, chrome, panel)
    const go = door.from - 1.4
    panel.userData.door = { slide: -along.x * go, slideZ: -along.y * go } satisfies DoorPart
    g.add(panel)
  } else {
    // Hinged with clamps on the post at one end, swinging out of the shower; a pull by its free edge.
    const [hinge, s] = sym.hingeFar ? [len, -1] : [0, 1]
    const free = len - hinge
    for (const y of [30, h - 45]) put(at(hinge), at(hinge + s * 5), y, 8, 2.4, chrome)
    const leaf = new THREE.Group()
    put(at(hinge + s * 1.8), at(free - s * 1.8), tray + 1, h - tray - 4, 0.8, glass, leaf)
    const pull = free - s * 8.3
    put(at(pull - 0.7, 2), at(pull + 0.7, 2), 80, 30, 2.5, chrome, leaf)
    const pin = at(hinge)
    g.add(turning(leaf, { x: pin.x, z: pin.y }, swingOut({ x: s * along.x, z: s * along.y }, { x: out.x, z: out.y }, 80)))
  }
  // The head where it's been put (from the ceiling: inside the cut, see headOf), its mixer and the rest on its walls.
  showerHead(g, k, chrome, head, w, d, h, ceilingH, [], fittings)
  return g
}

/**
 * A panel of fabric hanging in folds from x0 to x1 (z its middle), from just off the floor up to `top`: the same
 * fabric for its width, so it folds deeper when gathered.
 */
function drape(x0: number, x1: number, z: number, top: number, fabric: number, mat: Mat) {
  const w = Math.max(2, Math.abs(x1 - x0))
  const h = top - 1.5
  const m = mesh(drapery(w, h, fabric, drapeAmp(fabric, w), Math.round(Math.abs(x0 + x1)) % 17), mat)
  m.userData.laid = true
  m.position.set((x0 + x1) / 2, 1.5 + h / 2, z)
  return m
}

/**
 * Curtains on tracks near the ceiling, a layer on each: from the window out, a sheer, a blackout and a curtain, two
 * panels each, or one across for curtains that open to one side. Their panels gather toward the ends as they open
 * (see poseDoor); a sheer stays drawn unless it's alone, or a door opens through it (`across`).
 */
function curtain(k: Kit, sym: PlanSymbol, w: number, d: number, top: number, across: Across[]) {
  const g = new THREE.Group()
  const color = frameOf(sym)?.hex ?? '#d9cfbf'
  const layers = curtainLayers(sym)
  const designed = sym.open ?? 0.7
  const openTo = designed > 0.05 ? designed : 0.8
  const step = Math.max(4, (d - 4) / layers.length)
  layers.forEach((l, i) => {
    const z = -d / 2 + 3 + step * (i + 0.5)
    g.add(box(w, 2.5, 2.5, 0, top - 2.5, z, k.q('#d4d4d8', 'metal')))
    const mat = l === 'sheer' ? k.sheer(i === layers.length - 1 && layers.length === 1 ? color : '#f8f6f1', 0.34) : k.q(l === 'blackout' && layers.includes('curtain') ? '#8b8378' : color, 'cloth')
    const moves = l !== 'sheer' || layers.length === 1
    for (const { end, span } of curtainPanels(sym, w)) {
      // Built shut, hanging from its end of the track toward the other; the part gathers it toward its end.
      const part = new THREE.Group()
      part.position.set((end * w) / 2, 0, z)
      part.add(drape(0, -end * span, 0, top - 3, span * 2, mat))
      const clear = across.length ? { x0: (end * w) / 2, end, ...drawnClear(end, span, w, across) } : undefined
      if (moves || clear) part.userData.door = { gather: { span, fabric: span * 2, openTo: moves ? openTo : 0, clear } } satisfies DoorPart
      g.add(part)
    }
  })
  return g
}

/** A roller blind: a cassette at the top and the fabric let down as far as it's not rolled up. */
function blind(k: Kit, sym: PlanSymbol, w: number, d: number, h: number, top: number, across: Across[]) {
  const g = new THREE.Group()
  const color = frameOf(sym)?.hex ?? '#f4f4f2'
  const z = -d / 2 + d / 2
  g.add(rbox(w, 7, Math.min(d, 8), 1, 0, top - 7, z, k.q('#e7e5e4', 'satin')))
  // Built let all the way down; rolling it up shortens the fabric from the top and lifts the bar (see poseDoor).
  const full = Math.max(2, Math.min(h, top - 8))
  const designed = sym.open ?? 0
  const openTo = designed > 0.05 ? designed : 0.9
  // Up clear of a door that opens under it, its bar too.
  const room = top - 7 - 2.2 - 3 - Math.max(0, ...across.map((a) => a.top - (sym.elevation ?? 0)))
  const roll = { full, openTo, ...(across.length && { clear: Math.min(0.97, Math.max(openTo, 1 - room / full)) }) }
  const mat = sym.fabric === 'blackout' ? k.q(color, 'cloth') : k.sheer(color, 0.8)
  const fabric = new THREE.Group()
  fabric.position.y = top - 7
  fabric.add(box(w - 3, full, 0.3, 0, -full, z + 1, mat))
  fabric.userData.door = { roll } satisfies DoorPart
  g.add(fabric)
  const bar = new THREE.Group()
  bar.add(box(w - 3, 2.2, 1.6, 0, top - 7 - full - 2.2, z + 1, k.q('#d4d4d8', 'metal')))
  bar.userData.door = { roll: { ...roll, bar: true } } satisfies DoorPart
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

/** A column built into a wall, floor to ceiling (its skirting's its room's: see buildScene). */
function wallPost(k: Kit, w: number, d: number, floorH: number) {
  const g = new THREE.Group()
  g.add(box(w, floorH, d, 0, 0, 0, k.q(COLORS.wall)))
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

/**
 * A rail for towels, its two posts `len` apart on what's at z 0, its bar `out` from there, its middle at the origin; a
 * towel folded over it (of `towel`, if there's one), hanging `drop` down.
 */
function railOf(k: Kit, len: number, out: number, towel?: Mat, drop = 42) {
  const g = new THREE.Group()
  const metal = k.fit()
  for (const s of [-1, 1]) {
    const plate = cylinder(2.2, 0.8, 0, 0, 0, metal)
    plate.rotation.x = Math.PI / 2
    plate.position.set((s * len) / 2, 0, 0.4)
    g.add(plate, box(1.4, 1.4, out, (s * len) / 2, -0.7, out / 2, metal))
  }
  const bar = mesh(new THREE.CylinderGeometry(1, 1, len + 4, 16), metal)
  bar.rotation.z = Math.PI / 2
  bar.position.set(0, 0, out)
  g.add(bar)
  if (towel) {
    const tw = Math.min(len - 6, 70)
    const roll = mesh(new THREE.CylinderGeometry(2.2, 2.2, tw, 14), towel)
    roll.rotation.z = Math.PI / 2
    roll.position.set(0, 0, out)
    g.add(roll)
    for (const z of [-2.1, 2.1]) g.add(rbox(tw, drop, 1.2, 0.5, 0, -drop, out + z, towel))
  }
  return g
}

/** A towel rail: two posts from the wall and the bar, a towel folded over it. */
function towelRail(k: Kit, sym: PlanSymbol, w: number, d: number, h: number) {
  const g = railOf(k, w - 6, d - 2, sym.towel !== false ? k.q(frameOf(sym)?.hex ?? '#f4f2ee', 'cloth') : undefined)
  g.position.set(0, h / 2, -d / 2)
  return new THREE.Group().add(g)
}

/** A heated towel rail: a ladder of chrome rungs between two uprights, standing off the wall, a towel over it. */
function towelRadiator(k: Kit, sym: PlanSymbol, w: number, d: number, h: number) {
  const g = new THREE.Group()
  const chrome = k.fit()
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

/** A plant in a stoneware pot: a small tree with big leathery leaves if it's tall, else a bushy one of split leaves. */
function plant(k: Kit, sym: PlanSymbol, w: number, h: number) {
  const g = new THREE.Group()
  const rand = random(sym.id)
  const pr = Math.min(w * 0.3, 24)
  const potH = Math.min(38, Math.max(18, h * 0.28))
  g.add(lathe([[0.1, 0], [pr * 0.78, 0], [pr * 0.82, 0.8], [pr, potH * 0.7], [pr * 1.03, potH * 0.97], [pr * 1.01, potH], [pr * 0.93, potH], [pr * 0.9, potH - 2.5]], 0, 0, 0, k.q(COLORS.pot, 'plaster'), 56))
  g.add(cylinder(pr * 0.92, 0.8, 0, potH - 3.4, 0, k.q(COLORS.soil, 'knit')))
  const greens = COLORS.leaves.map((c) => k.q(c, 'leaf'))
  const green = () => greens[Math.floor(rand() * greens.length)]
  const bark = k.q('#6b5846', 'wood')
  const stem = k.q('#5f7a3c', 'leaf')
  const up = new THREE.Vector3(0, 1, 0)
  /** A leaf l long at p, reaching out the way `out` goes, its face to the light. */
  const put = (p: THREE.Vector3, out: THREE.Vector3, l: number, lw: number, droop: number, lobes: number) => {
    const m = mesh(leaf(l, lw, droop, lobes), green())
    const z = out.clone().normalize()
    const x = new THREE.Vector3().crossVectors(up, z).normalize()
    const y = new THREE.Vector3().crossVectors(z, x)
    m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z))
    m.position.copy(p)
    g.add(m)
  }
  const reach = w / 2
  if (h > 110) {
    // Two or three stems, forking; leaves up the top two thirds of each, turning round it.
    const stems = 3
    for (let s = 0; s < stems; s++) {
      const a0 = (s / stems) * Math.PI * 2 + rand()
      const top = (h - 12) * (s === 0 ? 1 : 0.72 + rand() * 0.16)
      const lean = reach * (s === 0 ? 0.1 : 0.42)
      const at = (t: number) => new THREE.Vector3(Math.cos(a0) * lean * t * t + Math.sin(t * 5 + s) * 1.6, potH - 3 + (top - potH + 3) * t, Math.sin(a0) * lean * t * t + Math.cos(t * 4 + s) * 1.6)
      const pts = Array.from({ length: 7 }, (_, i) => at(i / 6).toArray() as [number, number, number])
      g.add(mesh(tube(pts, s === 0 ? 1.5 : 1.1, false, 8, 24), bark))
      const n = Math.round((top - potH) / 6.2)
      for (let i = 0; i < n; i++) {
        const t = 0.32 + (0.68 * (i + 0.5)) / n
        const a = i * 2.4 + a0
        const p = at(t)
        const l = Math.min(30, reach * 0.95) * (0.75 + rand() * 0.35) * (t > 0.9 ? 0.7 : 1)
        const rise = 0.25 + t * 0.75 + (rand() - 0.5) * 0.3
        put(p, new THREE.Vector3(Math.cos(a), rise, Math.sin(a)), l, l * 0.62, l * (0.25 + rand() * 0.25), 0)
      }
    }
  } else {
    // Leaves on long stalks from the soil, the outer ones lower.
    const n = Math.round(16 + w * 0.12)
    for (let i = 0; i < n; i++) {
      const t = i / n
      const a = i * 2.4
      const out = reach * (0.25 + 0.42 * t) * (0.8 + rand() * 0.3)
      const y = potH + (h - potH - 6) * (1 - t * 0.75) * (0.85 + rand() * 0.2)
      const end = new THREE.Vector3(Math.cos(a) * out, y, Math.sin(a) * out)
      g.add(mesh(tube([[Math.cos(a) * 1.5, potH - 3, Math.sin(a) * 1.5], [end.x * 0.3, potH + (y - potH) * 0.55, end.z * 0.3], [end.x, end.y, end.z]], 0.38, false, 6, 12), stem))
      const l = Math.min(26, reach * 0.8) * (0.75 + rand() * 0.4)
      put(end, new THREE.Vector3(Math.cos(a), 0.15 - t * 0.35, Math.sin(a)), l, l * 0.86, l * 0.35, 5)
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

/** A frame with architraves round it on each face of the wall, in its color. */
function doorFrame(k: Kit, g: THREE.Group, w: number, h: number, wallT: number, color: string) {
  const frame = k.q(color, woodFinish(color) ? 'wood' : 'satin')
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
  const metal = hidden ? k.q('#1f1f21', 'metal') : k.q('#c4c2bd', 'brushed')
  for (const [d, out] of [
    [0, -side],
    [T, side],
  ]) lever(k, g, fx(d), 101, z0 + leaf - 6.5, out, metal)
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
  // From 1 cm off the floor up to just under the frame's head (at `h`).
  const lh = h - 1.3
  const mat = k.q(color, frontFinish(color))
  const [stile, topRail, lock, foot] = [Math.min(12, leaf * 0.16), 12, 14, 22]
  // Stiles and rails the whole thickness; in each opening a sunk panel, raised in its middle, in a small moulding.
  for (const z of [z0 + stile / 2, z0 + leaf - stile / 2]) g.add(box(4, lh, stile, x, 1, z, mat))
  const mid = 1 + lh * 0.42
  const inner = leaf - 2 * stile
  for (const [y, rh] of [
    [1, foot],
    [mid, lock],
    [1 + lh - topRail, topRail],
  ]) g.add(box(4, rh, inner, x, y, z0 + leaf / 2, mat))
  for (const [y0, y1] of [
    [1 + foot, mid],
    [mid + lock, 1 + lh - topRail],
  ]) {
    g.add(box(1.4, y1 - y0, inner, x, y0, z0 + leaf / 2, mat))
    const m = 4.5
    g.add(box(2.7, y1 - y0 - 2 * m, inner - 2 * m, x, y0 + m, z0 + leaf / 2, mat))
    for (const face of [-1, 1]) {
      for (const y of [y0, y1 - 1.3]) g.add(box(0.9, 1.3, inner, x + face * 1.2, y, z0 + leaf / 2, mat))
      for (const z of [z0 + stile + 0.65, z0 + leaf - stile - 0.65]) g.add(box(0.9, y1 - y0, 1.3, x + face * 1.2, y0, z, mat))
    }
  }
  // Lever handles near the free edge.
  for (const face of [-1, 1]) lever(k, g, x + face * 2, 101, z0 + leaf - 6.5, face, k.q('#c4c2bd', 'brushed'))
}

/** A lever handle on a leaf's face at x, looking along ±x (`out`), its lever running back along the leaf (−z), and a lock under it. */
function lever(k: Kit, g: THREE.Group, x: number, y: number, z: number, out: number, metal: Mat) {
  const rose = (at: number, r: number) => {
    const m = lathe([[0.1, 0], [r, 0], [r, 0.5], [r - 0.3, 0.8], [0.1, 0.8]], 0, 0, 0, metal, 36)
    m.rotation.z = -out * (Math.PI / 2)
    m.position.set(x, at, z)
    g.add(m)
  }
  rose(y, 2.6)
  rose(y - 8.5, 2.3)
  g.add(box(0.3, 1.9, 0.5, x + out * 0.8, y - 9.4, z, k.q('#1d1d1f', 'plastic')))
  g.add(mesh(tube([[x + out * 0.4, y, z], [x + out * 3.6, y, z], [x + out * 4.7, y, z - 1.4], [x + out * 4.8, y, z - 4], [x + out * 4.8, y - 0.1, z - 12.5]], 0.85, false, 14, 30), metal))
  g.add(mesh(new THREE.SphereGeometry(0.85, 14, 10), metal).translateX(x + out * 4.8).translateY(y - 0.1).translateZ(z - 12.5))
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
  const casing = doorCasing(sym) ?? color
  const frame = k.q(casing, woodFinish(casing) ? 'wood' : 'satin')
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
    const p = s === 1 ? sliding(-(w - pw), () => {}) : fixedPanel()
    g.add(p)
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
  const still = fixedPanel()
  panel(still, xL, -2, -1)
  g.add(still)
  g.add(sliding(xL - xR, (p) => panel(p, xR, 2, 1)))
  return g
}

/**
 * A window's extractor fan (see model/fans), its shapes shared by all that are like it: on its pane (`p`), and its flaps
 * on the window (`g`), where they swing out as that opens.
 */
function extractorFan(k: Kit, g: THREE.Group, p: THREE.Group, fan: FanBuilt, opens: boolean) {
  const stuff: Record<FanStuff, () => Mat> = {
    white: () => k.q('#efeeea', 'plastic'),
    blades: () => k.q('#e2e2de', 'plastic'),
    grey: () => k.q('#6d6f73', 'plastic'),
    dark: () => k.q('#26272a', 'plastic'),
    black: () => k.q('#1b1c1e', 'plastic'),
    steel: () => k.q('#b9bbbe', 'metal'),
  }
  const { parts, flaps } = fanShapes(fan)
  const put = (to: THREE.Group, { geo, stuff: of, side, small }: FanPart, y: number, z: number) => {
    const m = part(geo, fan.x, y, z, stuff[of]())
    m.userData = { shared: side, ...(small && { small }) }
    to.add(m)
  }
  for (const x of parts) put(p, x, fan.y, fan.z)
  for (const top of flaps?.tops ?? []) {
    const [y, z] = [fan.y + top, fan.z + flaps!.z]
    const hang = (to: THREE.Group) => put(to, flaps!.part, y, z)
    // Shut while the window is; on one that doesn't open, always.
    if (opens) {
      const swings = tilting(y, z, flaps!.angle, hang)
      swings.userData.small = true
      g.add(swings)
    } else hang(p)
  }
}

/** A pane of glass between x0 and x1, y0 and y1, its middle at z: with a round hole in it, if it's given one. */
function glassIn(r: Rect, z: number, glass: Mat, hole?: { x: number; y: number; r: number }) {
  const [w, h] = [r.x1 - r.x0, r.y1 - r.y0]
  if (!hole) return box(w, h, GLASS_T, (r.x0 + r.x1) / 2, r.y0, z, glass)
  const shape = new THREE.Shape([new THREE.Vector2(r.x0, r.y0), new THREE.Vector2(r.x1, r.y0), new THREE.Vector2(r.x1, r.y1), new THREE.Vector2(r.x0, r.y1)])
  shape.holes.push(new THREE.Path().absarc(hole.x, hole.y, hole.r, 0, Math.PI * 2, true))
  return part(new THREE.ExtrudeGeometry(shape, { depth: GLASS_T, bevelEnabled: false, curveSegments: 24 }), 0, 0, z - GLASS_T / 2, glass)
}

/**
 * A window, its inside toward +z: its sashes in their frame, opening as chosen (see windowSashes). Hinged ones turn out
 * of the room, clear of curtains and what stands at the window, or into it, a post between two or none (see model/windows);
 * sliding ones run on two tracks, the room's side over the other.
 * One divided in height has a rail across it, a sash tilting into the room under it and its panes over it (see model/windows).
 * A pane that doesn't open has no sash: its glass is in the frame, behind a slim bead. A fan is in one of those, or in the
 * sash that stays still of those that slide (see model/fans).
 */
function windowUnit(k: Kit, sym: PlanSymbol, w: number, h: number, wallT: number) {
  /** Two sashes that close on each other: half of what's between them, and how wide the strip is that laps it. */
  const [SEAM, LAP] = [0.15, 2.6]
  const g = new THREE.Group()
  const color = frameOf(sym)
  const frame = k.q(color?.hex ?? COLORS.frame, color?.metal ? 'metal' : 'satin')
  const chrome = k.q(COLORS.chrome, 'chrome')
  const glass = sym.frosted ? k.frosted() : k.glass()
  const slides = windowSashes(sym).sliding
  const fan = fanBuilt(sym)
  const f = slides ? SLIDING.frame : WINDOW_FRAME
  const fd = slides ? Math.max(7, Math.min(wallT, 9)) : 7
  for (const s of [-1, 1]) g.add(box(f, h, fd, s * (w / 2 - f / 2), 0, 0, frame))
  g.add(box(w, f, fd, 0, 0, 0, frame))
  g.add(box(w, f, fd, 0, h - f, 0, frame))
  /** What's in a pane that doesn't open: its glass at z, or the fan in it. */
  const still = (p: THREE.Group, fanned: boolean, glazed: Rect, z: number) => {
    if (!fan || !fanned) return void p.add(glassIn(glazed, z, glass))
    const { face, back } = fan.pane
    for (const b of fan.bars) p.add(box(b.x1 - b.x0, b.y1 - b.y0, face - back, (b.x0 + b.x1) / 2, b.y0, (face + back) / 2, frame))
    for (const r of fan.glass) p.add(glassIn(r, z, glass, fan.kind === 'round' ? { x: fan.x, y: fan.y, r: fan.through / 2 } : undefined))
    extractorFan(k, g, p, fan, windowOpens(sym))
  }
  /** A sash round its glass, from y0 up to y1, `st` its frame's width, with what opens it at one side of it, or at its top; or a fan in it. */
  const sash = (p: THREE.Group, x: number, z: number, sw: number, st: number, t: number, grip: number | 'top', fanned = false, y0 = f, y1 = h - f) => {
    for (const s of [-1, 1]) p.add(box(st, y1 - y0, t, x + s * (sw / 2 - st / 2), y0, z, frame))
    for (const y of [y0, y1 - st]) p.add(box(sw - 2 * st, st, t, x, y, z, frame))
    still(p, fanned, { x0: x - sw / 2 + st, x1: x + sw / 2 - st, y0: y0 + st, y1: y1 - st }, z)
    if (grip === 'top') p.add(box(11, 1.4, 1.6, x, y1 - st / 2 - 0.7, z + t / 2 + 0.8, chrome))
    else if (grip) p.add(box(1.4, 11, 1.6, x + grip * (sw / 2 - st / 2 - 0.4), (y0 + y1) / 2 - 6, z + t / 2 + 0.8, chrome))
  }
  if (!slides) {
    const panes = windowPanes(sym)
    // (A divided one's lower pane is by itself, under its rail.)
    const over = sym.divided ? panes.slice(1) : panes
    if (sym.divided) g.add(box(w - 2 * f, WINDOW_BAR, fd, 0, panes[0].y1, 0, frame))
    over.slice(1).forEach((p, i) => {
      const post = p.x0 - over[i].x1
      if (post > 0.1) g.add(box(post, p.y1 - p.y0, fd, p.x0 - post / 2, p.y0, 0, frame))
    })
    for (const p of panes) {
      // (Two that close on each other have a hair between them.)
      const [x0, x1] = [p.x0 + (p.meets === 'over' ? SEAM : 0), p.x1 - (p.meets === 'under' ? SEAM : 0)]
      const [x, sw] = [(x0 + x1) / 2, x1 - x0]
      if (p.hinge === 'bottom') {
        // Hinged at its face to the room, so its bottom edge lifts clear of the frame as it tilts.
        g.add(tilting(p.y0, SASH_FACE, tiltOf(sym)!.angle, (leaf) => sash(leaf, x, 1, sw, 3.5, SASH_T, 'top', false, p.y0, p.y1)))
      } else if (p.hinge) {
        const side = p.hinge === 'right' ? 1 : -1
        const leaf = new THREE.Group()
        sash(leaf, x, 1, sw, 3.5, SASH_T, p.meets === 'under' ? 0 : -side, false, p.y0, p.y1)
        // The one that opens first laps the other, on the side they open to.
        if (p.meets === 'over') leaf.add(box(LAP, p.y1 - p.y0, 0.7, p.x0, p.y0, sym.swingIn ? SASH_FACE + 0.35 : SASH_FACE - SASH_T - 0.35, frame))
        g.add(turning(leaf, { x: side > 0 ? p.x1 : p.x0, z: sym.swingIn ? SASH_FACE : SASH_FACE - SASH_T }, sym.swingIn ? (side * Math.PI) / 2 : (-side * 80 * Math.PI) / 180))
      } else {
        // In the frame, the bead round its glass.
        const fixed = fixedPanel()
        const glazed = { x0: x0 + BEAD, x1: x1 - BEAD, y0: p.y0 + BEAD, y1: p.y1 - BEAD }
        const [t, z] = [BEAD_FACE - BEAD_BACK, (BEAD_FACE + BEAD_BACK) / 2]
        for (const s of [-1, 1]) fixed.add(box(BEAD, p.y1 - p.y0, t, x + s * (sw / 2 - BEAD / 2), p.y0, z, frame))
        for (const y of [p.y0, glazed.y1]) fixed.add(box(sw - 2 * BEAD, BEAD, t, x, y, z, frame))
        still(fixed, !!p.fan, glazed, 0)
        g.add(fixed)
      }
    }
  } else {
    // The one on the room's side runs over the one beside it, as far as a fan in that lets it.
    const goes = slidesBy(sym)
    slidingSashes(sym).forEach(({ x0, x1, runs, fan: fanned }, i) => {
      const build = (p: THREE.Group) => sash(p, (x0 + x1) / 2, runs ? SLIDING.track : -SLIDING.track, x1 - x0, SLIDING.sash, SLIDING.thick, runs ? -runs.way : 0, fanned)
      if (runs) g.add(sliding(goes[i], build))
      else {
        const stays = fixedPanel()
        build(stays)
        g.add(stays)
      }
    })
  }
  g.add(rbox(w + 8, 3, wallT / 2 + 4, 0.8, 0, -3, wallT / 4 + 2, k.q(COLORS.white, 'satin'))) // inside sill
  g.add(box(w + 4, 3, wallT / 2 + 4, 0, -4, -(wallT / 4 + 2), k.q(COLORS.stone, 'satin'))) // outside sill
  return g
}

// ---------- balconies ----------

/**
 * A balcony's railing along the given runs (its open edges), in world position. Glass panels on a
 * metal shoe, metal balusters, a solid parapet with a coping stone, or a classic one (built whole, from
 * its own model: see classicRailing). In its color, if it's been given one.
 */
export function railingModel(room: Room, runs: { a: Point; b: Point }[], mats: Materials, hl: boolean, base: number, floor: Pick<Floor, 'rooms' | 'symbols'> = { rooms: [room], symbols: [] }): THREE.Group {
  const g = new THREE.Group()
  const look = railingOf(room)
  const { style, height: h, thick: t, color } = look
  if (style === 'none') return g
  const sa = signedArea(room.points)
  const q = (color: string, finish?: Finish) => mats.get(color, hl, finish)
  if (style === 'classic') {
    const { stone, iron } = classicModel(classicRailing(room, floor), look, base)
    for (const [geo, mat] of [[stone, q(color!, 'plaster')], [iron, q(COLORS.dark, 'satin')]] as const) {
      if (!geo) continue
      const m = mesh(geo, mat)
      m.userData.laid = true
      g.add(m)
    }
    return g
  }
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
      // (In a color, it's painted.)
      const metal = color ? q(color, 'satin') : q(COLORS.dark, 'metal')
      seg.add(rbox(L, 4, t + 1, 1.5, 0, h - 4, 0, metal))
      seg.add(box(L, 3, 3, 0, 8, 0, metal))
      for (const e of [-1, 1]) seg.add(box(4, h - 4, 4, e * (L / 2 - 2), 0, 0, metal))
      const count = Math.max(1, Math.round(L / 12))
      for (let i = 1; i < count; i++) seg.add(box(1.6, h - 15, 1.6, -L / 2 + (i * L) / count, 11, 0, metal))
    } else {
      seg.add(box(L, h - 5, t, 0, 0, 0, color ? q(color, 'plaster') : q(COLORS.wall)))
      seg.add(rbox(L + 1, 5, look.coping, 1, 0, h - 5, 0, color ? q(color, 'satin') : q(COLORS.stone, 'satin')))
    }
    g.add(seg)
  }
  return g.children.length ? compact(g) : g
}

// ---------------------------------------------------------------------------

/** What an item's model is made of, in its colors. */
export const kitOf = (sym: Pick<PlanSymbol, 'top' | 'fittings'>, mats: Materials, hl: boolean): Kit => ({
  q: (color, finish) => mats.get(color, hl, finish),
  glass: () => mats.glass(),
  frosted: () => mats.frosted(),
  fit: (usual) => {
    const metal = fittingOf(sym)
    return usual && metal === CHROME ? usual : mats.get(metal.hex, hl, metal.look)
  },
  emit: (color, level) => mats.emissive(color, level),
  mirror: () => mats.mirror(hl),
  tinted: () => mats.tinted(),
  sheer: (color, opacity) => mats.sheer(color, opacity),
  top: (id) => worktopMaterial(worktopOf({ top: id ?? sym.top }), hl),
})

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
  others: PlanSymbol[] = [],
  /** How far its back is from the wall behind it (into the wall if less than 0): for what hangs on the wall over it. */
  wallGap = 0,
): THREE.Group {
  const k = kitOf(sym, mats, hl)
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
      const casing = doorCasing(sym) ?? color
      if (fit === 'architrave') doorFrame(k, g, w, h, wallT, casing)
      else slimFrame(k, g, w, h, wallT, fit === 'frame' ? casing : null)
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
      g = windowUnit(k, sym, w, h, wallT)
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
      g = bed(k, sym, w, d, h, 2)
      break
    case 'bed-single':
      g = bed(k, sym, w, d, h, 1)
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
    case 'shower-quadrant':
    case NEO: {
      const glass = showerGlass(sym, () => [])
      const head = headInModel(sym, headOf(sym, glass))
      const fittings: Fittings = {
        shape: sym.headShape,
        drop: rainDrop(sym, ceilingH),
        jets: sym.jets,
        hand: sym.handShower,
        mixerAt: mixerOf(sym, glass),
        jetsAt: fittingPlace(sym, sym.jetsAt, glass),
        handAt: fittingPlace(sym, sym.handAt, glass),
      }
      g = sym.type === NEO ? neoShower(k, sym, w, d, h, k.glass(), head, ceilingH, fittings) : quadrantShower(k, w, d, h, k.glass(), sym.doors ?? 'sliding', head, ceilingH, fittings)
      break
    }
    case 'wall-post':
      g = wallPost(k, w, d, floorH)
      break
    case 'partition':
      g = partition(k, sym, w, d, floorH, ceilingH)
      break
    case 'curtain':
      g = curtain(k, sym, w, d, ceilingH, doorsAcross(sym, rooms, others))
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
      g = blind(k, sym, w, d, h, ceilingH, doorsAcross(sym, rooms, others))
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
    case WALL_MIRROR:
      g = wallMirror(k, sym, w, d, h)
      break
    case BATH_SHELF:
      g = bathShelfModel(k, sym, w, d, h)
      break
    case 'hand-spray':
      g = handSpray(k, w, d, h)
      break
    case 'paper-holder':
      g = paperHolder(k, w, d, h)
      break
    case HEATER:
      g = isGas(sym) ? gasHeater(k, sym, w, d, h, ceilingH, rooms) : waterHeater(k, w, d, h)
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
      g = kitchen(k, w, d, h, { top: sym.top, color: frameOf(sym)?.hex, pullOut: sym.pullOut })
      break
    case 'kitchen-corner':
      g = kitchenCorner(k, w, d, h, { top: sym.top, color: frameOf(sym)?.hex })
      break
    case 'kitchen-sink':
      g = kitchen(k, w, d, h, { sink: true, bowls: sym.bowls, top: sym.top, color: frameOf(sym)?.hex })
      break
    case 'stove':
      g = kitchen(k, w, d, h, { stove: true, hob: sym.hob, drawers: sym.underHob === 'drawers', top: sym.top, color: frameOf(sym)?.hex })
      break
    case 'fridge':
      g = fridge(k, w, d, h, dispenserAt(sym))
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
      g = tvUnit(k, sym, w, d, h)
      break
    case 'tv-stand':
      g = tvUnit(k, sym, w, d, h, false)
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
      g = nightstand(k, sym, w, d, h)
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
  return g.children.length ? compactModel(g, sym.type.startsWith('door') || sym.type.startsWith('window') ? wallT : undefined) : g
}
