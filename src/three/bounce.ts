/**
 * A simplified copy of the scene, for working out how light bounces round it (see RoomLight). A light probe sees what's
 * round it in pictures sixteen pixels across: it needs to know where things are, their color and how lit they are, not
 * their threads and handles. So here each room is one mesh, small shapes made of fewer triangles, each surface in its
 * middle color, lit by one plain shader: a picture costs a small part of what the real scene's would.
 *
 * After an edit, only the rooms where something's changed are made again (`setParts` says which, for the light in them).
 *
 * A room here is lit by its own lamps just as the real scene is (see lamps), wherever the camera is: nothing's worked out
 * again for walking about.
 */
import * as THREE from 'three'
import { alike } from './drawn'
import type { Part } from './drawn'
import { lampCode } from './lamps'
import type { RoomLamps } from './lamps'
import { middleOf } from './middles'

/** A room's light probes, as shaders read them: from `probesMin` to `probesMax` there's a cell for each, the probe in its middle. */
export interface Probes {
  probesSH: { value: THREE.Data3DTexture | THREE.Texture | null }
  probesMin: { value: THREE.Vector3 }
  probesMax: { value: THREE.Vector3 }
  probesResolution: { value: THREE.Vector3 }
  /** How much of what they hold counts (see RoomLight.invalidate). */
}

/** What the sun and the open sky give. */
export interface Outside {
  sun: THREE.DirectionalLight
  hemi: THREE.HemisphereLight
}

/** Shapes made of triangles smaller than this on average (m²) are made of fewer: corners this close (m) become one. */
const FINE = 0.0015
const CELL = 0.055

const vertexShader = /* glsl */ `
in vec2 kind;
uniform highp sampler2D kinds;
out vec3 vAt;
flat out vec4 vColor;
flat out vec4 vGlow;
void main() {
  int k = int(kind.x + 0.5);
  vColor = texelFetch(kinds, ivec2(k, 0), 0);
  vGlow = texelFetch(kinds, ivec2(k, 1), 0);
  vAt = position;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`

const fragmentShader = /* glsl */ `
precision highp sampler3D;
precision highp sampler2DShadow;
in vec3 vAt;
flat in vec4 vColor; // its color, and how solid it is
flat in vec4 vGlow;  // what it gives off, and whether both its sides show
${lampCode}
uniform vec3 sunColor;
uniform vec3 sunWay;
uniform mat4 sunMatrix;
uniform sampler2DShadow sunShadow;
uniform vec3 above;
uniform vec3 below;
uniform sampler3D probesSH;
uniform vec3 probesMin;
uniform vec3 probesMax;
uniform vec3 probesResolution;
layout(location = 0) out highp vec4 outColor;
#define gl_FragColor outColor
//PROBES
void main() {
  if (!gl_FrontFacing && vGlow.a < 0.5) discard;
  vec3 n = normalize(cross(dFdx(vAt), dFdy(vAt)));
  if (dot(n, cameraPosition - vAt) < 0.0) n = -n;
  vec3 light = lampFill;
  uvec4 near = lampsNear(vAt);
  for (int w = 0; w < 3; w++) for (uint bits = near[w]; bits != 0u;) {
    vec3 way, shine, falls;
    bool strip;
    if (lampAt(w * 32 + lampNext(bits), vAt, n, n, 1.0, way, shine, falls, strip)) light += falls;
  }
  float s = dot(n, sunWay);
  if (s > 0.0 && sunColor.r > 0.0) {
    vec4 p = sunMatrix * vec4(vAt + n * 0.03, 1.0);
    p.xyz /= p.w;
    bool there = all(greaterThan(p.xyz, vec3(0.0))) && all(lessThan(p.xyz, vec3(1.0)));
    light += sunColor * s * (there ? textureGrad(sunShadow, vec3(p.xy, p.z - 0.0004), vec2(0.0), vec2(0.0)) : 1.0);
  }
  light += mix(below, above, 0.5 * n.y + 0.5);
  light += getLightProbeGridIrradiance(probesSH, probesMin, probesMax, probesResolution, vAt, n);
  outColor = vec4(vColor.rgb * light * 0.31831 * vColor.a + vGlow.rgb, vColor.a);
  // (Straight to the screen, as the plainest quality draws.)
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

/**
 * three.js's own way of reading a grid of probes (its LightProbeGridWebGL lays them out), by itself: getLightProbeGridIrradiance,
 * which is told the grid to read.
 */
export function probesCode() {
  const chunk = THREE.ShaderChunk.lightprobes_pars_fragment
  const from = chunk.indexOf('vec3 getLightProbeGridIrradiance(')
  return chunk.slice(from, chunk.indexOf('\n}', from) + 2)
}

/** What stays put, and what moves (doors, curtains). */
const HALVES = ['still', 'moving'] as const
type Half = (typeof HALVES)[number]

/** What one part of a copy was made from, and the number its material went by. */
interface Source {
  arrays: (ArrayLike<number> | undefined)[]
  start: number
  count: number
  at: number[]
  sheer: boolean
  kind: number
}

interface RoomMeshes {
  /** Solid, and see-through; and what each half was made from. */
  still: THREE.Mesh[]
  moving: THREE.Mesh[]
  made: Record<Half, Source[]>
  uniforms: Record<string, THREE.IUniform>
  solid: THREE.ShaderMaterial
  sheer: THREE.ShaderMaterial
}

/** Triangles: their corners (in the world, and which material each is of), and which three each is made of. */
interface Soup {
  position: number[]
  kind: number[]
  index: number[]
}
const soup = (): Soup => ({ position: [], kind: [], index: [] })

export class Bounce {
  readonly scene = new THREE.Scene()
  private rooms = new Map<string | null, RoomMeshes>()
  private parts: Part[] = []
  /** Each material's number, for the shader to find its color by; and what's at each (as it was when last looked at: `looks`). */
  private kinds = new Map<THREE.Material, number>()
  private slots = new Map<number, THREE.Material>()
  private looks = new Map<number, string>()
  private groundAt = ''
  private kindTable = table(1, 2)
  private jobs: Generator<void>[] = []
  private outside: Outside
  private lamps: (room: string | null) => RoomLamps
  private ground: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  private shared: Record<string, THREE.IUniform>
  private empty = new THREE.DepthTexture(1, 1)
  /** The light probes of a room (null: outside), as they are when it's drawn. */
  probes: (room: string | null) => Probes | null = () => null

  constructor(dome: THREE.Object3D, ground: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>, outside: Outside, lamps: (room: string | null) => RoomLamps) {
    this.outside = outside
    this.lamps = lamps
    this.ground = ground
    this.empty.compareFunction = THREE.LessEqualCompare
    // The sky itself, shared with the real scene (it stays that one's child).
    this.scene.children.push(dome)
    this.scene.matrixWorldAutoUpdate = false
    this.shared = {
      kinds: { value: this.kindTable },
      sunColor: { value: new THREE.Color(0, 0, 0) },
      sunWay: { value: new THREE.Vector3(0, 1, 0) },
      sunMatrix: { value: new THREE.Matrix4() },
      sunShadow: { value: this.empty },
      above: { value: new THREE.Color(0, 0, 0) },
      below: { value: new THREE.Color(0, 0, 0) },
    }
  }

  /** It's all there: nothing of a new scene still to be made. */
  get ready() {
    return !this.jobs.length
  }

  /**
   * A new scene's parts. The old one's copy stays until the new one's made (see `work`). Gives the rooms (null: outside)
   * where anything's there that wasn't, or looks different: the light in the others hasn't changed for it.
   */
  setParts(parts: Part[]): Set<string | null> {
    this.parts = parts.filter((p) => !p.small)
    return this.plan()
  }

  /** A door, a curtain or a blind moved. */
  moved() {
    this.plan()
  }

  /** Find what's to be made again; the rest goes on as it is, its materials' numbers handed to those it has now. */
  private plan(): Set<string | null> {
    const rooms = new Map<string | null, Record<Half, Part[]>>()
    for (const id of this.rooms.keys()) rooms.set(id, { still: [], moving: [] })
    for (const p of this.parts) {
      let r = rooms.get(p.room)
      if (!r) rooms.set(p.room, (r = { still: [], moving: [] }))
      r[isDoor(p.mesh) ? 'moving' : 'still'].push(p)
    }
    const ground = [...this.ground.position.toArray(), this.ground.scale.x].join()
    const changed = new Set<string | null>()
    const due: { room: string | null; half: Half; parts: Part[] }[] = []
    this.slots.clear()
    for (const [room, both] of rooms) {
      for (const half of HALVES) {
        const now = both[half]
        const had = this.rooms.get(room)?.made[half]
        const same = had && had.length === now.length && (room !== null || half === 'moving' || ground === this.groundAt) && had.every((s, i) => madeOf(s, now[i])) && this.take(had, now)
        if (same || (!now.length && !had?.length && room !== null)) continue
        due.push({ room, half, parts: now })
        changed.add(room)
      }
    }
    // Numbers for the rest: ones nothing has.
    this.kinds = new Map([...this.slots].map(([n, m]) => [m, n]))
    let next = 1
    for (const { parts } of due) {
      for (const { material } of parts) {
        if (this.kinds.has(material)) continue
        while (this.slots.has(next)) next++
        this.slots.set(next, material)
        this.kinds.set(material, next)
      }
    }
    // Painted another color, it's the same shape: only the light it gives back is another.
    const looks = new Map([...this.slots].map(([n, m]) => [n, JSON.stringify([lookOf(m), m.side])]))
    for (const [room, both] of rooms) {
      if (changed.has(room)) continue
      const { made } = this.rooms.get(room)!
      if (HALVES.some((half) => both[half].length && made[half].some((s) => looks.get(s.kind) !== this.looks.get(s.kind)))) changed.add(room)
    }
    this.looks = looks
    this.groundAt = ground
    this.jobs = due.length ? [this.build(due)] : []
    if (!due.length) this.colors()
    return changed
  }

  /** Give the materials these have now the numbers they were made with, if each still has one of its own. */
  private take(had: Source[], now: Part[]): boolean {
    const slots = new Map<number, THREE.Material>()
    for (let i = 0; i < had.length; i++) {
      const at = slots.get(had[i].kind) ?? this.slots.get(had[i].kind)
      if (at && at !== now[i].material) return false
      slots.set(had[i].kind, now[i].material)
    }
    for (const [n, m] of slots) this.slots.set(n, m)
    return true
  }

  /** Make some more of the copy, for about `ms`; true once it's all there. */
  work(ms: number) {
    const t0 = performance.now()
    while (this.jobs.length && performance.now() - t0 < ms) if (this.jobs[0].next().done) this.jobs.shift()
    return this.ready
  }

  /** The room's meshes, made on first need. */
  private room(id: string | null): RoomMeshes {
    let r = this.rooms.get(id)
    if (r) return r
    const uniforms: Record<string, THREE.IUniform> = {
      ...this.shared,
      ...this.lamps(id),
      probesSH: { value: null },
      probesMin: { value: new THREE.Vector3() },
      probesMax: { value: new THREE.Vector3(1, 1, 1) },
      probesResolution: { value: new THREE.Vector3(2, 2, 2) },
    }
    const look = { uniforms, vertexShader, fragmentShader: fragmentShader.replace('//PROBES', probesCode()), glslVersion: THREE.GLSL3, side: THREE.DoubleSide }
    r = {
      still: [],
      moving: [],
      made: { still: [], moving: [] },
      uniforms,
      solid: new THREE.ShaderMaterial(look),
      // Its color's as strong as it's solid already; what's behind it shows by the rest.
      sheer: new THREE.ShaderMaterial({ ...look, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }),
    }
    this.rooms.set(id, r)
    return r
  }

  private *build(due: { room: string | null; half: Half; parts: Part[] }[]): Generator<void> {
    let since = 0
    const done: { room: string | null; half: Half; made: Source[]; meshes: THREE.Mesh[] }[] = []
    for (const { room, half, parts } of due) {
      const both = { solid: soup(), sheer: soup() }
      const made: Source[] = []
      for (const p of parts) {
        const kind = this.kinds.get(p.material)!
        made.push(sourceOf(p, kind))
        gather(p, kind, both[p.material.transparent ? 'sheer' : 'solid'])
        since += p.count
        if (since > 12000) {
          since = 0
          yield
        }
      }
      if (room === null && half === 'still') {
        // The ground: as far as it's solid.
        const r = this.ground.scale.x * 0.5
        const { x, y, z } = this.ground.position
        const { solid } = both
        const n = solid.kind.length / 2
        solid.position.push(x - r, y, z - r, x - r, y, z + r, x + r, y, z + r, x + r, y, z - r)
        solid.kind.push(0, 0, 0, 0, 0, 0, 0, 0)
        solid.index.push(n, n + 1, n + 2, n, n + 2, n + 3)
      }
      const meshes: THREE.Mesh[] = []
      for (const which of ['solid', 'sheer'] as const) {
        const s = both[which]
        if (!s.index.length) continue
        const geo = new THREE.BufferGeometry()
        geo.setAttribute('position', new THREE.Float32BufferAttribute(s.position, 3))
        geo.setAttribute('kind', new THREE.Uint16BufferAttribute(s.kind, 2))
        geo.setIndex(s.index)
        geo.computeBoundingSphere()
        const r = this.room(room)
        const mesh = new THREE.Mesh(geo, r[which])
        mesh.matrixAutoUpdate = mesh.matrixWorldAutoUpdate = false
        mesh.onBeforeRender = () => {
          const from = this.probes(room)
          if (from) for (const k of ['probesSH', 'probesMin', 'probesMax', 'probesResolution'] as const) r.uniforms[k].value = from[k].value
        }
        meshes.push(mesh)
      }
      done.push({ room, half, made, meshes })
    }
    // All at once, so no picture's taken of half of it.
    for (const { room, half, made, meshes } of done) {
      const r = this.room(room)
      for (const m of r[half]) m.geometry.dispose()
      r[half] = meshes
      r.made[half] = made
    }
    this.scene.children.length = 1
    for (const r of this.rooms.values()) this.scene.children.push(...r.still, ...r.moving)
    this.colors()
  }

  /** Leave out the rooms that can't be seen from this one (see `Doorway`), for pictures taken in it; or (null) none. */
  from(room: string | null) {
    const seen = room === null ? null : this.sight(room)
    for (const [id, r] of this.rooms) {
      const there = !seen || id === null || seen.has(id)
      for (const m of r.still) m.visible = there
      for (const m of r.moving) m.visible = there
    }
  }
  /** The rooms that can be seen from one, itself with them. */
  sight: (room: string) => Set<string> | null = () => null

  /** The sun and the sky, and what gives off light itself, as they are now. */
  relight() {
    this.daylight()
    this.colors()
  }

  /** The sun and the sky, as they are now. */
  daylight() {
    const { sun, hemi } = this.outside
    const s = this.shared
    ;(s.sunColor.value as THREE.Color).copy(sun.color).multiplyScalar(sun.intensity)
    ;(s.sunWay.value as THREE.Vector3).copy(sun.position).sub(sun.target.position).normalize()
    // three.js keeps its shadow as depths to compare with.
    s.sunShadow.value = sun.shadow.map?.depthTexture ?? this.empty
    s.sunMatrix.value = sun.shadow.matrix
    ;(s.above.value as THREE.Color).copy(hemi.color).multiplyScalar(hemi.intensity)
    ;(s.below.value as THREE.Color).copy(hemi.groundColor).multiplyScalar(hemi.intensity)
  }

  /** Each material's color and glow. */
  private colors() {
    const n = Math.max(0, ...this.slots.keys()) + 1
    if (this.kindTable.image.width !== n) {
      this.kindTable.dispose()
      this.kindTable = table(n, 2)
      this.shared.kinds.value = this.kindTable
    }
    const d = this.kindTable.image.data as Float32Array
    const put = (i: number, m: THREE.Material) => {
      const l = lookOf(m)
      d.set([...l.color, l.solid], i * 4)
      d.set([...l.glow, m.side === THREE.DoubleSide ? 1 : 0], (n + i) * 4)
    }
    put(0, this.ground.material)
    d[3] = 1
    for (const [i, m] of this.slots) put(i, m)
    this.kindTable.needsUpdate = true
  }

  dispose() {
    this.jobs = []
    for (const r of this.rooms.values()) {
      for (const m of [...r.still, ...r.moving]) m.geometry.dispose()
      r.solid.dispose()
      r.sheer.dispose()
    }
    this.rooms.clear()
    this.scene.children.length = 0
    this.kindTable.dispose()
    this.empty.dispose()
  }
}

const arraysOf = ({ geometry: g }: THREE.Mesh) => [g.getAttribute('position').array, g.index?.array]

function sourceOf(p: Part, kind: number): Source {
  return { arrays: arraysOf(p.mesh), start: p.start, count: p.count, at: [...p.mesh.matrixWorld.elements], sheer: p.material.transparent, kind }
}

/** Would it be copied from this just as it was? */
function madeOf(s: Source, p: Part) {
  const [position, index] = arraysOf(p.mesh)
  return s.start === p.start && s.count === p.count && s.sheer === p.material.transparent && alike(s.at, p.mesh.matrixWorld.elements) && alike(s.arrays[0], position) && alike(s.arrays[1], index)
}

/** It moves: part of a door, a curtain or a blind. */
function isDoor(o: THREE.Object3D) {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p.userData.door) return true
  return false
}

function table(w: number, h: number) {
  const t = new THREE.DataTexture(new Float32Array(w * h * 4), w, h, THREE.RGBAFormat, THREE.FloatType)
  t.needsUpdate = true
  return t
}

/**
 * Corners by where they are, as whole numbers of steps: which one was first there. (A table of its own, kept from part to
 * part: a Map of every corner of a finely made shape takes longer than all the rest.)
 */
const corners = { size: 0, at: new Int32Array(0), of: new Int32Array(0), round: new Int32Array(0), now: 0 }
function clearCorners(most: number) {
  let size = 1024
  while (size < most * 2) size *= 2
  if (size > corners.size) Object.assign(corners, { size, at: new Int32Array(size * 3), of: new Int32Array(size), round: new Int32Array(size), now: 0 })
  corners.now++
}
/** The one already at (x, y, z), or `next`, there from now on. */
function cornerAt(x: number, y: number, z: number, next: number) {
  const { size, at, of, round, now } = corners
  const h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)
  let i = (h ^ (h >>> 15)) & (size - 1)
  while (round[i] === now) {
    if (at[i * 3] === x && at[i * 3 + 1] === y && at[i * 3 + 2] === z) return of[i]
    i = (i + 1) & (size - 1)
  }
  round[i] = now
  at[i * 3] = x
  at[i * 3 + 1] = y
  at[i * 3 + 2] = z
  return (of[i] = next)
}

/** A part's triangles, where they are in the world; those of a finely made shape as fewer, bigger ones. */
export function gather(p: Part, kind: number, into: Soup) {
  const pos = p.mesh.geometry.getAttribute('position')
  const index = p.mesh.geometry.index
  const m = p.mesh.matrixWorld
  const e = m.elements
  const flip = m.determinant() < 0
  const triangles = Math.floor(p.count / 3)
  // Its corners as plain numbers, and which three each triangle has.
  const plain = pos instanceof THREE.BufferAttribute && pos.itemSize === 3 && !pos.normalized
  const at = plain ? pos.array : Float32Array.from({ length: pos.count * 3 }, (_, i) => pos.getComponent((i / 3) | 0, i % 3))
  const list = index?.array
  const own = new Float32Array(triangles * 9)
  let area = 0
  for (let t = 0; t < triangles; t++) {
    const o = t * 9
    for (let k = 0; k < 3; k++) {
      const c = p.start + t * 3 + k
      const v = (list ? list[c] : c) * 3
      const x = at[v]
      const y = at[v + 1]
      const z = at[v + 2]
      // (Turned over, its second and third corners change places.)
      const to = o + (flip && k ? 3 - k : k) * 3
      own[to] = e[0] * x + e[4] * y + e[8] * z + e[12]
      own[to + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]
      own[to + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]
    }
    const ax = own[o + 3] - own[o]
    const ay = own[o + 4] - own[o + 1]
    const az = own[o + 5] - own[o + 2]
    const bx = own[o + 6] - own[o]
    const by = own[o + 7] - own[o + 1]
    const bz = own[o + 8] - own[o + 2]
    const cx = ay * bz - az * by
    const cy = az * bx - ax * bz
    const cz = ax * by - ay * bx
    area += Math.sqrt(cx * cx + cy * cy + cz * cz) / 2
  }
  const fine = triangles > 60 && area / triangles < FINE
  // Corners in one place are one; a fine shape's, all those in a cell.
  const step = fine ? CELL : 0.001
  clearCorners(triangles * 3)
  const cell = (v: number) => {
    const next = into.kind.length / 2
    const n = cornerAt(Math.round(own[v] / step), Math.round(own[v + 1] / step), Math.round(own[v + 2] / step), next)
    if (n === next) {
      into.position.push(own[v], own[v + 1], own[v + 2])
      into.kind.push(kind, 0)
    }
    return n
  }
  // (Rounded, many of a fine shape's triangles come to nothing, or to the same as another.)
  const had = new Set<number>()
  const first = into.kind.length / 2
  for (let i = 0; i < triangles * 9; i += 9) {
    const [a, b, c] = [cell(i), cell(i + 3), cell(i + 6)]
    if (a === b || b === c || a === c) continue
    if (fine) {
      const [x, y, z] = [a - first, b - first, c - first].sort((p, q) => p - q)
      const key = (x * 65536 + y) * 65536 + z
      if (had.has(key)) continue
      had.add(key)
    }
    into.index.push(a, b, c)
  }
}

/** A material as light bouncing off it finds it: its color, how solid it is, and what it gives off itself. */
export function lookOf(m: THREE.Material): { color: number[]; glow: number[]; solid: number } {
  const s = m as THREE.MeshStandardMaterial
  if (!s.color || (!m.visible && m.transparent)) return { color: [0, 0, 0], glow: [0, 0, 0], solid: 0 }
  const map = middleOf(s.map)
  const solid = m.transparent ? (m.blending === THREE.AdditiveBlending ? 0 : m.opacity) : 1
  const of = [s.color.r, s.color.g, s.color.b]
  // Not lit: it shows its own color, which is all it gives.
  if (!(m instanceof THREE.MeshStandardMaterial)) return { color: [0, 0, 0], glow: of.map((v, k) => v * map.glow[k] * (m.transparent ? m.opacity : 1)), solid }
  const lit = middleOf(m.emissiveMap)
  // (A lamp's own glass doesn't: its light is counted already, from the lamp. Frosted glass gives more than it's seen to.)
  const own = m.userData.lamp ? 0 : ((m.userData.gives as number | undefined) ?? 1)
  return {
    // What a smooth surface reflects goes on round the room too.
    color: of.map((v, k) => 0.04 + 0.96 * v * map.color[k]),
    glow: [m.emissive.r, m.emissive.g, m.emissive.b].map((v, k) => v * m.emissiveIntensity * lit.glow[k] * own),
    solid,
  }
}
