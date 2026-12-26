/**
 * What the live 3D view draws: the same scene in far fewer pieces. A home is hundreds of meshes (each item's parts, by
 * material), and every one costs the computer time to draw, however small; here, what stays put is poured together, a
 * room at a time, into one mesh per kind of surface (its color goes with its corners, and what light it gives off: each
 * lamp's glass is lit by itself all the same). What moves (doors, curtains) or is see-through is drawn by itself, as a
 * stand-in that shares the scene's own geometry.
 *
 * The scene itself isn't drawn. It stays as it was built: what's clicked on, walked into, moved, and rendered
 * realistically. After changing something in it, tell this: `sync` (lamps switched), `refresh` (parts shown or hidden).
 * Moving a part needs nothing but its own matrix (`updateWorldMatrix`), which its stand-in shares.
 */
import * as THREE from 'three'
import type { Doorway } from './lamps'
import { roomFaced } from './sides'
import type { Sides } from './sides'

/** Triangles of one mesh in one material, and the room they're in (null: outside, or in none). */
export interface Part {
  mesh: THREE.Mesh
  material: THREE.Material
  /** Which of the mesh's corners. */
  start: number
  count: number
  room: string | null
  /** It moves or is see-through: drawn by itself. */
  loose: boolean
  moves: boolean
  /** One of a fixture's small parts, shown only from close by (all of a room's, if any is). */
  detail: boolean
  /** One side of a door (1: its front), in the room it faces, which is another as it's opened or shut (see sides). */
  faces?: { way: Doorway; side: 1 | -1 }
}

/** Gives a material the light of a room (see RoomLight.light). */
export type Lighter = (material: THREE.MeshStandardMaterial, room: string | null, like: THREE.Material) => void

interface Switched {
  lightHandles?: { emissive: THREE.Material[] }[]
  switchHandles?: { indicator: THREE.Material }[]
  detailed?: THREE.Object3D[]
  doorways?: Doorway[]
}

/** Every part of a scene that's seen, with the room it's in by `roomOf` (where its mesh is); a door's two sides, each a part, in the room it faces. */
export function partsOf(content: THREE.Object3D, roomOf: (at: THREE.Vector3) => string | null): Part[] {
  const details = new Set<THREE.Object3D>()
  for (const g of (content.userData as Switched).detailed ?? []) for (const d of g.userData.details as THREE.Object3D[]) d.traverse((o) => details.add(o))
  const doors = new Map(((content.userData as Switched).doorways ?? []).filter((d) => d.of).map((d) => [d.of!, d]))
  const parts: Part[] = []
  const at = new THREE.Vector3()
  const visit = (o: THREE.Object3D, moves: boolean, way: Doorway | undefined) => {
    moves ||= !!o.userData.door
    way = doors.get(o) ?? way
    if (o instanceof THREE.Mesh && !o.userData.unseen && o.geometry.getAttribute('position')) {
      const all = (o.geometry.index ?? o.geometry.getAttribute('position')).count
      at.setFromMatrixPosition(o.matrixWorld)
      // (What's part of no room, like walls' outer faces and a balcony's floor, is left where the plan starts, which may be in one.)
      const room = at.x === 0 && at.z === 0 ? null : roomOf(at)
      const detail = details.has(o)
      const add = (material: THREE.Material | undefined, start: number, count: number, side?: 1 | -1) => {
        // (A face hidden on purpose, like the top of a gypsum box.)
        if (!material || count < 3 || (!material.visible && !material.transparent)) return
        const faces = way && side && { way, side }
        parts.push({ mesh: o, material, start, count, room: faces ? roomFaced(way!, sides!, side!, o.matrixWorld) : room, detail, moves, loose: moves || material.transparent || !!material.userData.mirror || material.side === THREE.BackSide || !plain(o.geometry), ...(faces && { faces }) })
      }
      const sides = o.userData.sides as Sides | undefined
      if (Array.isArray(o.material)) for (const g of o.geometry.groups) add(o.material[g.materialIndex ?? 0], g.start, Math.min(g.count, all - g.start))
      else if (way && sides) {
        add(o.material as THREE.Material, 0, sides.front, 1)
        add(o.material as THREE.Material, sides.front, all - sides.front, -1)
      } else add(o.material as THREE.Material, 0, all)
    }
    for (const c of o.children) visit(c, moves, way)
  }
  visit(content, false, undefined)
  return parts
}

/** Its corners are plain numbers, that can be poured together with others'. */
function plain(geo: THREE.BufferGeometry) {
  return ['position', 'normal', 'uv'].every((k) => {
    const a = geo.getAttribute(k) as THREE.BufferAttribute | undefined
    return a ? a.array instanceof Float32Array && !(a as unknown as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute : k === 'uv'
  })
}

/** Which of a stretch of a geometry's corners are different, and which of those each triangle has. */
export interface Weld {
  corners: Uint32Array
  index: Uint32Array
}

const welds = new WeakMap<THREE.BufferGeometry, Map<string, Weld>>()
const _corner = new Float32Array(8)
const _bits = new Int32Array(_corner.buffer)

/** Most triangles share their corners with others: each is worked out once, a quarter of the work. Known once per geometry. */
export function weld(geo: THREE.BufferGeometry, start: number, count: number): Weld {
  let known = welds.get(geo)
  if (!known) welds.set(geo, (known = new Map()))
  const hit = known.get(`${start}:${count}`)
  if (hit) return hit
  const P = geo.getAttribute('position').array
  const N = geo.getAttribute('normal').array
  const U = geo.getAttribute('uv')?.array
  const from = geo.index?.array
  const corners = new Uint32Array(count)
  const index = new Uint32Array(count)
  // Where each has gone, by a number made of all it is (the next place along, if that's taken).
  const size = 2 ** Math.ceil(Math.log2(Math.max(8, count * 1.6)))
  const slots = new Int32Array(size).fill(-1)
  const bits = new Int32Array(count * 8)
  let n = 0
  for (let i = 0; i < count; i++) {
    const v = from ? from[start + i] : start + i
    // (+ 0: there are two noughts.)
    for (let k = 0; k < 3; k++) {
      _corner[k] = P[v * 3 + k] + 0
      _corner[k + 3] = N[v * 3 + k] + 0
    }
    _corner[6] = U ? U[v * 2] + 0 : 0
    _corner[7] = U ? U[v * 2 + 1] + 0 : 0
    let h = 0
    for (let k = 0; k < 8; k++) h = Math.imul(h ^ _bits[k], 0x9e3779b1) ^ (h >>> 15)
    let at = (h ^ (h >>> 13)) & (size - 1)
    for (;;) {
      const c = slots[at]
      if (c < 0) {
        slots[at] = n
        bits.set(_bits, n * 8)
        corners[n] = v
        index[i] = n++
        break
      }
      let same = true
      for (let k = 0; k < 8 && same; k++) same = bits[c * 8 + k] === _bits[k]
      if (same) {
        index[i] = c
        break
      }
      at = (at + 1) & (size - 1)
    }
  }
  const out = { corners: corners.slice(0, n), index }
  known.set(`${start}:${count}`, out)
  return out
}

/** A room's corners, poured together, and which of them its triangles have. */
export interface Pool {
  position: Float32Array
  normal: Int16Array
  uv: Float32Array
  /** Linear, 65535 for 1. */
  color: Uint16Array
  /** The light it gives off itself, 65535 for GLOW_MOST; and whether it's a lamp's own glass (65535, or 0). */
  glow: Uint16Array
  index: Uint32Array
}

export function emptyPool(corners: number, triangles: number): Pool {
  return { index: new Uint32Array(triangles * 3), position: new Float32Array(corners * 3), normal: new Int16Array(corners * 4), uv: new Float32Array(corners * 2), color: new Uint16Array(corners * 4), glow: new Uint16Array(corners * 4) }
}

const _normal = new THREE.Matrix3()

/** Pour a part's corners, where they are in the world, in from corner `to`, and its triangles from `first`; `bounds` grows round them. */
export function pour(pool: Pool, to: number, first: number, part: Part, { corners, index }: Weld, color: THREE.Color | null, bounds: THREE.Box3) {
  const geo = part.mesh.geometry
  const P = geo.getAttribute('position').array as Float32Array
  const N = geo.getAttribute('normal').array as Float32Array
  const U = geo.getAttribute('uv')?.array as Float32Array | undefined
  const e = part.mesh.matrixWorld.elements
  const n = _normal.getNormalMatrix(part.mesh.matrixWorld).elements
  // Mirrored: its triangles go the other way round, so they still face out.
  const flip = part.mesh.matrixWorld.determinant() < 0
  const r = color ? Math.round(Math.min(1, color.r) * 65535) : 65535
  const g = color ? Math.round(Math.min(1, color.g) * 65535) : 65535
  const b = color ? Math.round(Math.min(1, color.b) * 65535) : 65535
  let x0 = Infinity
  let y0 = Infinity
  let z0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  let z1 = -Infinity
  for (let i = 0; i < index.length; i += 3) {
    pool.index[first + i] = to + index[i]
    pool.index[first + i + 1] = to + index[flip ? i + 2 : i + 1]
    pool.index[first + i + 2] = to + index[flip ? i + 1 : i + 2]
  }
  for (let i = 0; i < corners.length; i++) {
    const v = corners[i]
    const x = P[v * 3]
    const y = P[v * 3 + 1]
    const z = P[v * 3 + 2]
    const X = e[0] * x + e[4] * y + e[8] * z + e[12]
    const Y = e[1] * x + e[5] * y + e[9] * z + e[13]
    const Z = e[2] * x + e[6] * y + e[10] * z + e[14]
    const o = to + i
    pool.position[o * 3] = X
    pool.position[o * 3 + 1] = Y
    pool.position[o * 3 + 2] = Z
    if (X < x0) x0 = X
    if (X > x1) x1 = X
    if (Y < y0) y0 = Y
    if (Y > y1) y1 = Y
    if (Z < z0) z0 = Z
    if (Z > z1) z1 = Z
    const a = N[v * 3]
    const c = N[v * 3 + 1]
    const d = N[v * 3 + 2]
    const nx = n[0] * a + n[3] * c + n[6] * d
    const ny = n[1] * a + n[4] * c + n[7] * d
    const nz = n[2] * a + n[5] * c + n[8] * d
    const l = 32767 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1)
    pool.normal[o * 4] = nx * l
    pool.normal[o * 4 + 1] = ny * l
    pool.normal[o * 4 + 2] = nz * l
    if (U) {
      pool.uv[o * 2] = U[v * 2]
      pool.uv[o * 2 + 1] = U[v * 2 + 1]
    }
    pool.color[o * 4] = r
    pool.color[o * 4 + 1] = g
    pool.color[o * 4 + 2] = b
    pool.color[o * 4 + 3] = 65535
  }
  bounds.min.x = Math.min(bounds.min.x, x0)
  bounds.min.y = Math.min(bounds.min.y, y0)
  bounds.min.z = Math.min(bounds.min.z, z0)
  bounds.max.x = Math.max(bounds.max.x, x1)
  bounds.max.y = Math.max(bounds.max.y, y1)
  bounds.max.z = Math.max(bounds.max.z, z1)
}

/** How much of cloth's bright edge is its own color, the rest white (see Materials in furniture, and shaderPatches). */
export const SHEEN_OWN = 0.55

/** The most light a corner can give off. */
export const GLOW_MOST = 8

const RARE = ['alphaMap', 'emissiveMap', 'metalnessMap', 'bumpMap', 'displacementMap', 'aoMap', 'lightMap', 'envMap'] as const

/** Can a material's color and glow go with the corners instead, so others like it but for those are drawn with it? */
function colorable(m: THREE.Material): m is THREE.MeshStandardMaterial {
  if (!(m instanceof THREE.MeshStandardMaterial)) return false
  if (RARE.some((k) => m[k]) || Object.hasOwn(m, 'onBeforeCompile')) return false
  const p = m as THREE.MeshPhysicalMaterial
  if (p.sheen > 0) {
    const like = (a: number, b: number) => Math.abs(a - (b * SHEEN_OWN + 1 - SHEEN_OWN)) < 0.004
    if (!like(p.sheenColor.r, m.color.r) || !like(p.sheenColor.g, m.color.g) || !like(p.sheenColor.b, m.color.b)) return false
  }
  return true
}

/** The same for every material that's drawn the same but for its color. */
function kindOf(m: THREE.Material): string {
  if (!colorable(m)) return m.uuid
  const p = m as THREE.MeshPhysicalMaterial
  const t = (x: THREE.Texture | null) => x?.uuid ?? ''
  return [m.type, t(m.map), t(m.normalMap), t(m.roughnessMap), m.normalScale.x, m.normalScale.y, m.roughness, m.metalness, m.side, m.flatShading, m.envMapIntensity, p.sheen ?? 0, p.sheenRoughness ?? 0, p.clearcoat ?? 0, p.clearcoatRoughness ?? 0, p.specularIntensity ?? 1, p.ior ?? 1.5].join('|')
}

/** One mesh of what's poured together. */
interface Batch {
  room: string | null
  material: THREE.Material
  casts: boolean
  receives: boolean
  double: boolean
  detail: boolean
  parts: Part[]
}

/** What a part's corners are poured from, to tell whether it's the same the next time. */
interface Source {
  arrays: (ArrayLike<number> | undefined)[]
  start: number
  count: number
  at: number[]
  color: THREE.Color | null
  /** Where its corners went, and how many there are. */
  to?: [number, number]
}

/** A room's surfaces as poured: what from, and their geometry, all stretches of the same corners. */
interface Poured {
  batches: { rank: number; sources: Source[] }[]
  /** Each batch's. */
  geos: THREE.BufferGeometry[]
  /** Everything one-sided and everything two-sided, for how far things are; and what of each throws a shadow. */
  spans: (THREE.BufferGeometry | null)[]
  glow: THREE.BufferAttribute
}

function sourceOf(p: Part, color: THREE.Color | null): Source {
  const g = p.mesh.geometry
  const arrays = [g.getAttribute('position'), g.getAttribute('normal'), g.getAttribute('uv') as THREE.BufferAttribute | undefined, g.index].map((a) => a?.array)
  return { arrays, start: p.start, count: p.count, at: [...p.mesh.matrixWorld.elements], color: color && color.clone() }
}

export function alike(a: ArrayLike<number> | undefined, b: ArrayLike<number> | undefined) {
  if (a === b) return true
  if (!a || !b || a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
  return true
}

const sameSource = (a: Source, b: Source) =>
  a.start === b.start && a.count === b.count && (a.color === b.color || (!!a.color && !!b.color && a.color.equals(b.color))) && alike(a.at, b.at) && a.arrays.every((x, i) => alike(x, b.arrays[i]))

/** Would pouring these come out the same? */
export function samePour(a: Poured['batches'], b: Poured['batches']) {
  return a.length === b.length && a.every((x, i) => x.rank === b[i].rank && x.sources.length === b[i].sources.length && x.sources.every((y, k) => sameSource(y, b[i].sources[k])))
}

/** White corners, for what's drawn by itself: every surface then has colored corners, and the same shaders. */
let white = new THREE.BufferAttribute(new Uint16Array(4 * 65536).fill(65535), 4, true)
function whiteFor(corners: number) {
  if (white.count < corners) white = new THREE.BufferAttribute(new Uint16Array(4 * corners * 2).fill(65535), 4, true)
  return white
}

/** What's picked out shows this strongly in blue. */
const HIGHLIGHT = 0.3

/** Drawn first of all: only how far things are, so what's hidden behind others isn't lit and colored for nothing. */
const depthOnly = { colorWrite: false, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: 4 }

export class Drawn {
  /** Everything that's seen: a group for each room (null: outside, and what moves). */
  readonly group = new THREE.Group()
  private groups = new Map<string | null, THREE.Group>()
  /** What throws shadows (not all of it seen). */
  readonly casters: THREE.Object3D[] = []
  readonly parts: Part[]
  /** The mirrors' stand-ins (see Mirrors). */
  readonly mirrors: THREE.Mesh[] = []
  /** The soft discs round lamps, if any. */
  readonly halos: THREE.Points | null = null
  private light: Lighter
  /** What gives off light (or can, switched on), and which corners are its. */
  private glows = new Map<THREE.MeshStandardMaterial, { glow: THREE.BufferAttribute; to: [number, number] }[]>()
  private details: { mesh: THREE.Mesh; parts: Part[] }[] = []
  private skins = new Map<string, { from: THREE.Material; to: THREE.Material; own: boolean }>()
  /** The last scene's: those of the materials it still has go on being drawn with, their shaders found already. */
  private worn: Drawn['skins'] | undefined
  /** The materials that weren't: their shaders are still to be found. */
  readonly fresh = new Set<THREE.Material>()
  /** (`spare`: a door's other side, while both face the same room and the first draws the two.) */
  private standIns = new Map<THREE.Mesh, { mesh: THREE.Mesh; part: Part; spare?: boolean }[]>()
  private shadowOnly: { of: THREE.Mesh; mesh: THREE.Mesh }[] = []
  private depth: THREE.Mesh[] = []
  private made: (THREE.BufferGeometry | THREE.Material)[] = []
  private poured = new Map<string | null, Poured>()
  /** What's picked out (see `highlight`), and which part of it each is. */
  private picked: THREE.Mesh[] = []
  private blues: { mesh: THREE.Mesh; back: THREE.Material | null; material: THREE.MeshStandardMaterial }[] = []

  /** `last`: what was drawn until now. Its rooms that are still the same are taken over, not poured again. */
  constructor(content: THREE.Object3D, roomOf: (at: THREE.Vector3) => string | null, light: Lighter, last?: Drawn | null) {
    this.light = light
    this.worn = last?.skins
    this.group.name = 'drawn'
    this.group.matrixAutoUpdate = false
    const known = content.userData as Switched
    const switched = new Set([...(known.lightHandles ?? []).flatMap((h) => h.emissive), ...(known.switchHandles ?? []).map((s) => s.indicator)])
    this.parts = partsOf(content, roomOf)

    // What stays put, by room and kind of surface.
    const rooms = new Map<string | null, Map<string, Batch>>()
    const kinds = new Map<THREE.Material, string>()
    for (const p of this.parts) {
      if (p.loose) {
        this.addLoose(p)
        continue
      }
      let kind = kinds.get(p.material)
      if (!kind) kinds.set(p.material, (kind = kindOf(p.material)))
      const { castShadow: casts, receiveShadow: receives } = p.mesh
      const key = `${kind}|${casts}|${receives}|${p.detail}`
      let batches = rooms.get(p.room)
      if (!batches) rooms.set(p.room, (batches = new Map()))
      let b = batches.get(key)
      if (!b) batches.set(key, (b = { room: p.room, material: p.material, casts, receives, double: p.material.side === THREE.DoubleSide, detail: p.detail, parts: [] }))
      b.parts.push(p)
    }
    const front = this.keep(new THREE.MeshBasicMaterial(depthOnly))
    const double = this.keep(new THREE.MeshBasicMaterial({ ...depthOnly, side: THREE.DoubleSide }))
    for (const [room, batches] of rooms) this.addRoom(room, [...batches.values()], front, double, switched, last)

    content.traverse((o) => {
      if (o instanceof THREE.Mesh && o.userData.unseen) {
        const mesh = standIn(o, o.material as THREE.Material)
        this.shadowOnly.push({ of: o, mesh })
        this.casters.push(mesh)
      } else if (o instanceof THREE.Points) {
        const halos = standIn(o, o.material as THREE.Material) as unknown as THREE.Points
        halos.onBeforeRender = o.onBeforeRender
        ;(this as { halos: THREE.Points | null }).halos = halos
        this.of(null).add(halos)
      }
    })
    this.worn = undefined
    for (const list of this.standIns.values()) this.join(list)
    this.refresh()
    this.sync()
  }

  /** Where a room's things go. */
  private of(room: string | null): THREE.Group {
    let g = this.groups.get(room)
    if (!g) {
      this.groups.set(room, (g = fixed(new THREE.Group())))
      this.group.add(g)
    }
    return g
  }

  /** Leave out what's in other rooms than these, from the next picture on (null: nothing is). It throws its shadows all the same. */
  show(rooms: Set<string> | null) {
    for (const [id, g] of this.groups) g.visible = id === null || !rooms || rooms.has(id)
  }

  private keep<T extends THREE.BufferGeometry | THREE.Material>(x: T): T {
    this.made.push(x)
    return x
  }

  /** A room's surfaces: a mesh for each kind, and what they are together for depth and for shadows. */
  private addRoom(room: string | null, batches: Batch[], front: THREE.Material, double: THREE.Material, switched: Set<THREE.Material>, last?: Drawn | null) {
    // So that everything one-sided, everything two-sided, and what of each throws a shadow, are each one stretch too.
    // (What comes and goes is in none of those.)
    const rank = (b: Batch) => (b.detail ? 4 : b.double ? (b.casts ? 3 : 2) : b.casts ? 0 : 1)
    batches.sort((a, b) => rank(a) - rank(b))
    const colored = batches.map((b) => colorable(b.material))
    const from = batches.map((b, i) => ({ rank: rank(b), sources: b.parts.map((p) => sourceOf(p, colored[i] ? (p.material as THREE.MeshStandardMaterial).color : null)) }))
    let poured = last?.poured.get(room)
    if (poured && samePour(poured.batches, from)) {
      last!.poured.delete(room)
      const was = poured.batches
      from.forEach((b, i) => b.sources.forEach((s, k) => (s.to = was[i].sources[k].to)))
      poured.batches = from
    } else poured = pourRoom(batches, from)
    this.poured.set(room, poured)

    batches.forEach((b, i) => {
      const mesh = fixed(new THREE.Mesh(poured.geos[i], this.skin(b.material, room, colored[i])))
      mesh.receiveShadow = b.receives
      this.of(room).add(mesh)
      if (b.detail) this.details.push({ mesh, parts: b.parts })
      if (!colored[i]) return
      b.parts.forEach((p, k) => {
        const m = p.material as THREE.MeshStandardMaterial
        if (!switched.has(m) && !(m.emissiveIntensity > 0 && m.emissive.r + m.emissive.g + m.emissive.b > 0)) return
        const places = this.glows.get(m) ?? []
        places.push({ glow: poured.glow, to: from[i].sources[k].to! })
        this.glows.set(m, places)
      })
    })
    poured.spans.forEach((geo, i) => {
      if (!geo) return
      const mesh = fixed(new THREE.Mesh(geo, i % 2 ? double : front))
      if (i < 2) {
        mesh.renderOrder = -10
        this.depth.push(mesh)
        this.of(room).add(mesh)
      } else {
        mesh.castShadow = true
        this.casters.push(mesh)
      }
    })
  }

  /** Something drawn by itself. */
  private addLoose(p: Part) {
    const mesh = standIn(p.mesh, this.skin(p.material, p.room, false), p)
    if (mesh.geometry !== p.mesh.geometry) this.made.push(mesh.geometry)
    if (p.material.userData.mirror) {
      mesh.userData.mirror = true
      this.mirrors.push(mesh)
    }
    // (A door swings into the next room, whichever it's counted in.)
    this.of(p.moves ? null : p.room).add(mesh)
    if (mesh.castShadow) this.casters.push(mesh)
    const list = this.standIns.get(p.mesh) ?? []
    list.push({ mesh, part: p })
    this.standIns.set(p.mesh, list)
  }

  /** A door's two sides are drawn as one while they face the same room: one that's open costs no more than anything else. */
  private join(list: { mesh: THREE.Mesh; part: Part; spare?: boolean }[]) {
    const [a, b] = list
    if (!b?.part.faces) return
    b.spare = a.part.room === b.part.room
    a.mesh.geometry.setDrawRange(a.part.start, a.part.count + (b.spare ? b.part.count : 0))
    b.mesh.visible = !b.spare && shown(b.part.mesh)
  }

  /** Doors have moved: each side of them takes the light of the room it faces now. True if any's another. */
  face(): boolean {
    let any = false
    for (const [mesh, list] of this.standIns) {
      let other = false
      for (const { part: p } of list) {
        if (!p.faces || !p.moves) continue
        const room = roomFaced(p.faces.way, mesh.userData.sides as Sides, p.faces.side, mesh.matrixWorld)
        if (room === p.room) continue
        p.room = room
        other = true
      }
      if (!other) continue
      // (What's picked out is put back in its own first, and picked out again in the new light.)
      if (!any && this.blues.length) this.highlight([], true)
      any = true
      for (const { mesh: m, part } of list) m.material = this.skin(part.material, part.room, false)
      this.join(list)
    }
    if (any && this.picked.length) this.highlight(this.picked)
    return any
  }

  /** A material as it's drawn in a room: with its light, its color left to the corners (`colored`). */
  private skin(m: THREE.Material, room: string | null, colored: boolean): THREE.Material {
    if (!(m instanceof THREE.MeshStandardMaterial)) return m
    const key = `${m.uuid}|${room}|${colored}`
    const hit = this.skins.get(key)
    if (hit) return hit.to
    const had = this.worn?.get(key)
    if (had) {
      this.worn!.delete(key)
      this.skins.set(key, had)
      return had.to
    }
    const to = m.clone()
    this.fresh.add(to)
    to.vertexColors = true
    if (colored) {
      to.color.setRGB(1, 1, 1)
      to.emissive.setRGB(0, 0, 0)
      const p = to as THREE.MeshPhysicalMaterial
      if (p.sheen > 0) p.sheenColor.setRGB(1, 1, 1)
    }
    this.light(to, room, m)
    this.skins.set(key, { from: m, to, own: !colored })
    return to
  }

  /** The scene's materials changed (lamps switched, the time of day): so do these. */
  sync() {
    for (const { from, to, own } of this.skins.values()) {
      if (!own) continue
      const a = from as THREE.MeshStandardMaterial
      const b = to as THREE.MeshStandardMaterial
      b.color.copy(a.color)
      b.emissive.copy(a.emissive)
      b.emissiveIntensity = a.emissiveIntensity
      b.opacity = a.opacity
      b.visible = a.visible
    }
    for (const [m, places] of this.glows) {
      const [r, g, b] = [m.emissive.r, m.emissive.g, m.emissive.b].map((v) => Math.round(Math.min(1, (v * m.emissiveIntensity) / GLOW_MOST) * 65535))
      const glass = m.userData.lamp ? 65535 : 0
      for (const { glow, to: [from, count] } of places) {
        const d = glow.array
        if (!count || (d[from * 4] === r && d[from * 4 + 1] === g && d[from * 4 + 2] === b && d[from * 4 + 3] === glass)) continue
        for (let i = from; i < from + count; i++) {
          d[i * 4] = r
          d[i * 4 + 1] = g
          d[i * 4 + 2] = b
          d[i * 4 + 3] = glass
        }
        glow.addUpdateRange(from * 4, count * 4)
        glow.needsUpdate = true
      }
    }
  }

  /** Parts were shown or hidden in the scene (small ones, by how near they are). */
  refresh() {
    for (const list of this.standIns.values()) for (const { mesh, part, spare } of list) mesh.visible = !spare && shown(part.mesh)
    for (const { mesh, parts } of this.details) mesh.visible = parts.some((p) => shown(p.mesh))
    for (const s of this.shadowOnly) {
      s.mesh.visible = shown(s.of)
      s.mesh.castShadow = s.of.castShadow
    }
  }

  /** Draw how far things are first (worth it inside, where most of what's ahead is hidden behind something nearer). */
  set depthFirst(on: boolean) {
    for (const m of this.depth) m.visible = on
  }

  /** Pick these of the scene's meshes out in blue (none: nothing; `soon`: only till they're picked out again). */
  highlight(meshes: THREE.Mesh[], soon = false) {
    if (!soon) this.picked = meshes
    for (const b of this.blues) {
      if (b.back) {
        b.mesh.material = b.back
        delete b.mesh.userData.baseMat
      } else {
        b.mesh.removeFromParent()
        drop(b.mesh.geometry)
      }
    }
    for (const m of new Set(this.blues.map((b) => b.material))) m.dispose()
    this.blues = []
    const made = new Map<string, THREE.MeshStandardMaterial>()
    const blue = (from: THREE.MeshStandardMaterial, room: string | null, over: boolean) => {
      const key = `${from.uuid}|${room}|${over}`
      let m = made.get(key)
      if (!m) {
        m = from.clone()
        m.vertexColors = true
        m.emissive = new THREE.Color('#2563eb')
        m.emissiveIntensity = HIGHLIGHT
        // Just in front of the same thing drawn with the rest.
        if (over) Object.assign(m, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -8 })
        this.light(m, room, from)
        made.set(key, m)
      }
      return m
    }
    const parts = new Map<THREE.Mesh, Part[]>()
    for (const p of this.parts) parts.set(p.mesh, [...(parts.get(p.mesh) ?? []), p])
    for (const o of meshes) {
      const list = this.standIns.get(o)
      if (list) {
        for (const { mesh, part } of list) {
          if (!(part.material instanceof THREE.MeshStandardMaterial)) continue
          const back = mesh.userData.mirror ? this.skin(part.material, part.room, false) : (mesh.material as THREE.Material)
          mesh.userData.baseMat = back
          const material = blue(part.material, part.room, false)
          mesh.material = material
          this.blues.push({ mesh, back, material })
        }
      } else if (o.material instanceof THREE.MeshStandardMaterial) {
        // (A door's frame: each side in its own room's light.)
        const own = parts.get(o) ?? []
        for (const p of own[0]?.faces ? own : [undefined]) {
          const material = blue(o.material, (p ?? own[0])?.room ?? null, true)
          const mesh = standIn(o, material, p)
          mesh.castShadow = false
          this.group.add(mesh)
          this.blues.push({ mesh, back: null, material })
        }
      }
    }
  }

  /** Every picture on what's drawn. */
  textures(): THREE.Texture[] {
    const all = new Set<THREE.Texture>()
    for (const { to } of this.skins.values()) {
      const m = to as THREE.MeshStandardMaterial
      for (const t of [m.map, m.normalMap, m.roughnessMap, m.emissiveMap]) if (t) all.add(t)
    }
    return [...all]
  }

  /** Leave out the blue, and lamps' own glass (their light's counted from the lamps: and see `Lamps.glass`), for the pictures light's taken from; or put them back. */
  plain(on: boolean) {
    for (const b of this.blues) b.material.emissiveIntensity = on ? 0 : HIGHLIGHT
    for (const { from, to } of this.skins.values()) if (from.userData.lamp) (to as THREE.MeshStandardMaterial).emissiveIntensity = on ? 0 : (from as THREE.MeshStandardMaterial).emissiveIntensity
  }

  dispose() {
    this.highlight([])
    this.group.removeFromParent()
    for (const x of this.made) {
      if (x instanceof THREE.BufferGeometry) drop(x)
      else x.dispose()
    }
    for (const { geos, spans } of this.poured.values()) for (const geo of [...geos, ...spans]) geo?.dispose()
    this.poured.clear()
    for (const s of this.skins.values()) s.to.dispose()
    this.skins.clear()
    this.casters.length = 0
  }
}

/** Pour a room's surfaces into one set of corners, each kind a stretch of them. */
function pourRoom(batches: Batch[], from: Poured['batches']): Poured {
  const welded = batches.map((b) => b.parts.map((p) => weld(p.mesh.geometry, p.start, p.count)))
  const sum = (of: (w: Weld) => number) => welded.reduce((n, l) => l.reduce((m, w) => m + of(w), n), 0)
  const pool = emptyPool(sum((w) => w.corners.length), sum((w) => w.index.length) / 3)
  const index = new THREE.BufferAttribute(pool.index, 1)
  const attributes = {
    position: new THREE.BufferAttribute(pool.position, 3),
    normal: new THREE.BufferAttribute(pool.normal, 4, true),
    uv: new THREE.BufferAttribute(pool.uv, 2),
    color: new THREE.BufferAttribute(pool.color, 4, true),
    glow: new THREE.BufferAttribute(pool.glow, 4, true),
  }
  const stretch = (start: number, end: number, bounds: THREE.Box3, onlyPlaces = false) => {
    const geo = new THREE.BufferGeometry()
    geo.setIndex(index)
    geo.setAttribute('position', attributes.position)
    if (!onlyPlaces) for (const k of ['normal', 'uv', 'color', 'glow'] as const) geo.setAttribute(k, attributes[k])
    geo.setDrawRange(start, end - start)
    geo.boundingBox = bounds
    geo.boundingSphere = bounds.getBoundingSphere(new THREE.Sphere())
    return geo
  }
  const spans = [0, 1, 2, 3, 4].map(() => ({ from: -1, to: 0, bounds: new THREE.Box3() }))
  let at = 0
  let corner = 0
  const geos = batches.map((b, i) => {
    const start = at
    const bounds = new THREE.Box3()
    b.parts.forEach((p, k) => {
      const w = welded[i][k]
      pour(pool, corner, at, p, w, from[i].sources[k].color, bounds)
      from[i].sources[k].to = [corner, w.corners.length]
      corner += w.corners.length
      at += w.index.length
    })
    const s = spans[from[i].rank]
    if (s.from < 0) s.from = start
    s.to = at
    s.bounds.union(bounds)
    return stretch(start, at, bounds)
  })
  const whole = (s: (typeof spans)[number]) => (s.from < 0 ? null : stretch(s.from, s.to, s.bounds, true))
  const join = (a: (typeof spans)[number], b: (typeof spans)[number]) =>
    whole({ from: a.from < 0 ? b.from : a.from, to: b.from < 0 ? a.to : b.to, bounds: a.bounds.clone().union(b.bounds) })
  return { batches: from, geos, glow: attributes.glow, spans: [join(spans[0], spans[1]), join(spans[2], spans[3]), whole(spans[0]), whole(spans[3])] }
}

/** Done with, but for the white corners it shares with everything else drawn by itself. */
function drop(geo: THREE.BufferGeometry) {
  if (geo.getAttribute('color') === white) geo.deleteAttribute('color')
  geo.dispose()
}

/** It stays where it's put: nothing works out where it is again. */
function fixed<T extends THREE.Object3D>(o: T): T {
  o.matrixAutoUpdate = false
  o.matrixWorldAutoUpdate = false
  return o
}

/** Drawn for one of the scene's own: the same geometry, and the same place (they share the matrix, so it moves with it). */
function standIn(o: THREE.Mesh | THREE.Points, material: THREE.Material, part?: Part): THREE.Mesh {
  let geo = o.geometry
  if (o instanceof THREE.Mesh && material instanceof THREE.MeshStandardMaterial) {
    geo = new THREE.BufferGeometry()
    for (const [k, a] of Object.entries(o.geometry.attributes)) geo.setAttribute(k, a)
    geo.setIndex(o.geometry.index)
    geo.setAttribute('color', whiteFor(o.geometry.getAttribute('position').count))
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere()
    geo.boundingSphere = o.geometry.boundingSphere
    if (part) geo.setDrawRange(part.start, part.count)
  }
  const s = fixed(o instanceof THREE.Points ? (new THREE.Points(geo, material) as unknown as THREE.Mesh) : new THREE.Mesh(geo, material))
  ;(s as { matrixWorld: THREE.Matrix4 }).matrixWorld = o.matrixWorld
  s.castShadow = o.castShadow
  s.receiveShadow = o.receiveShadow
  s.renderOrder = o.renderOrder
  return s
}

/** Is it shown in the scene: nothing it's part of is hidden? */
function shown(o: THREE.Object3D): boolean {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false
  return true
}
