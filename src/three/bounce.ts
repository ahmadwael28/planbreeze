/**
 * A simplified copy of the scene, for working out how light bounces round it (see RoomLight). A light probe sees what's
 * round it in pictures sixteen pixels across: it needs to know where things are, their color and how lit they are, not
 * their threads and handles. So here each room is one mesh, small shapes made of fewer triangles, each surface in its
 * middle color, lit by one plain shader: a picture costs a small part of what the real scene's would.
 *
 * A room here is lit by its own lamps just as the real scene is (see lamps), wherever the camera is: nothing's worked out
 * again for walking about.
 */
import * as THREE from 'three'
import type { Part } from './drawn'
import { lampCode } from './lamps'
import type { RoomLamps } from './lamps'
import { middleOf } from './middles'

/** A room's light probes, as shaders read them (three.js's own names). */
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
  light += getLightProbeGridIrradiance(vAt, n);
  outColor = vec4(vColor.rgb * light * 0.31831 * vColor.a + vGlow.rgb, vColor.a);
  // (Straight to the screen, as the plainest quality draws.)
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

/** three.js's own way of reading a grid of probes, whatever's been changed in it (see shaderPatches). */
function probesCode() {
  const chunk = THREE.ShaderChunk.lightprobes_pars_fragment
  const from = chunk.indexOf('vec3 getLightProbeGridIrradiance')
  return chunk.slice(from, chunk.lastIndexOf('}') + 1)
}

interface RoomMeshes {
  /** What stays put, and what moves (doors, curtains): solid, and see-through. */
  still: THREE.Mesh[]
  moving: THREE.Mesh[]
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
  private kinds = new Map<THREE.Material, number>()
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

  /** A new scene's parts. The old one's copy stays until the new one's made (see `work`). */
  setParts(parts: Part[]) {
    // Fixtures' small trims are too small to matter.
    this.parts = parts.filter((p) => !p.detail)
    this.kinds.clear()
    for (const p of this.parts) if (!this.kinds.has(p.material)) this.kinds.set(p.material, this.kinds.size + 1)
    this.jobs = [this.build(false), this.build(true)]
  }

  /** A door, a curtain or a blind moved. */
  moved() {
    // (Unless it's still to be made: then it's made as it is now.)
    if (this.jobs.length < 2) this.jobs = [this.build(true)]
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
      uniforms,
      solid: new THREE.ShaderMaterial(look),
      // Its color's as strong as it's solid already; what's behind it shows by the rest.
      sheer: new THREE.ShaderMaterial({ ...look, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }),
    }
    this.rooms.set(id, r)
    return r
  }

  private *build(moving: boolean): Generator<void> {
    const made = new Map<string | null, { solid: Soup; sheer: Soup }>()
    const of = (room: string | null) => {
      let s = made.get(room)
      if (!s) made.set(room, (s = { solid: soup(), sheer: soup() }))
      return s
    }
    let since = 0
    for (const p of this.parts) {
      if (isDoor(p.mesh) !== moving) continue
      gather(p, this.kinds.get(p.material)!, of(p.room)[p.material.transparent ? 'sheer' : 'solid'])
      since += p.count
      if (since > 12000) {
        since = 0
        yield
      }
    }
    if (!moving) {
      // The ground: as far as it's solid.
      const r = this.ground.scale.x * 0.5
      const { x, y, z } = this.ground.position
      const { solid } = of(null)
      const n = solid.kind.length / 2
      solid.position.push(x - r, y, z - r, x - r, y, z + r, x + r, y, z + r, x + r, y, z - r)
      solid.kind.push(0, 0, 0, 0, 0, 0, 0, 0)
      solid.index.push(n, n + 1, n + 2, n, n + 2, n + 3)
    }
    // All at once, so no picture's taken of half of it.
    const meshes = new Map<string | null, THREE.Mesh[]>()
    for (const [room, both] of made) {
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
        meshes.set(room, [...(meshes.get(room) ?? []), mesh])
      }
      yield
    }
    const which = moving ? 'moving' : 'still'
    for (const [id, r] of this.rooms) {
      for (const m of r[which]) m.geometry.dispose()
      r[which] = meshes.get(id) ?? []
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
    const n = this.kinds.size + 1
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
    for (const [m, i] of this.kinds) put(i, m)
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

const _a = new THREE.Vector3()
const _b = new THREE.Vector3()
const _c = new THREE.Vector3()

/** A part's triangles, where they are in the world; those of a finely made shape as fewer, bigger ones. */
export function gather(p: Part, kind: number, into: Soup) {
  const pos = p.mesh.geometry.getAttribute('position')
  const index = p.mesh.geometry.index
  const m = p.mesh.matrixWorld
  const flip = m.determinant() < 0
  const own = new Float32Array(p.count * 3)
  let area = 0
  for (let i = 0; i + 2 < p.count; i += 3) {
    const at = (k: number, v: THREE.Vector3) => v.fromBufferAttribute(pos, index ? index.getX(p.start + i + k) : p.start + i + k).applyMatrix4(m)
    at(0, _a)
    at(flip ? 2 : 1, _b)
    at(flip ? 1 : 2, _c)
    _a.toArray(own, i * 3)
    _b.toArray(own, i * 3 + 3)
    _c.toArray(own, i * 3 + 6)
    area += _b.sub(_a).cross(_c.sub(_a)).length() / 2
  }
  const triangles = Math.floor(p.count / 3)
  const fine = triangles > 60 && area / triangles < FINE
  // Corners in one place are one; a fine shape's, all those in a cell.
  const step = fine ? CELL : 0.001
  const cells = new Map<number, number>()
  const cell = (v: number) => {
    const key = Math.round(own[v] / step) * 73856093 + Math.round(own[v + 1] / step) * 19349663 + Math.round(own[v + 2] / step) * 83492791
    let n = cells.get(key)
    if (n === undefined) {
      cells.set(key, (n = into.kind.length / 2))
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
  // (A lamp's own glass doesn't: its light is counted already, from the lamp.)
  const own = m.userData.lamp ? 0 : 1
  return {
    // What a smooth surface reflects goes on round the room too.
    color: of.map((v, k) => 0.04 + 0.96 * v * map.color[k]),
    glow: [m.emissive.r, m.emissive.g, m.emissive.b].map((v, k) => v * m.emissiveIntensity * lit.glow[k] * own),
    solid,
  }
}
