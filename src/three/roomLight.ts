/**
 * Light as it bounces round each room, live: a grid of light probes per room (what light gets to each spot, from every
 * side), and a picture of the room for its things to reflect.
 *
 * A probe takes a tiny picture of what's round it, lit as it is now; the next round's pictures are lit by the last
 * round's probes, so each round adds a bounce. They're taken of a simplified copy of the scene (see bounce), a few at a
 * time between frames, the room the camera's in first, and again whenever the light changes: the old ones stay until
 * the new are in, so nothing goes dark meanwhile. Walking about changes nothing in them.
 *
 * One grid per room, used only by what's in it, so light never leaks through a wall. The same goes for reflections: a tap
 * seen through a doorway shows its own room, and stays as it is as you walk in. The scene's materials are given
 * their room's probes here (`light`), not by three.js as it draws: it leaves probes out when it gets shaders ready in
 * the background, so every one had to be made again, the page frozen meanwhile, on the first frame.
 */
import * as THREE from 'three'
import { LightProbeGridWebGL } from 'three/addons/lighting/LightProbeGridWebGL.js'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { labelPoint, pointInPolygon, projectOnSegment } from '@/model/geometry'
import type { Point } from '@/model/types'
import type { Bounce, Probes } from './bounce'
import type { Lighter } from './drawn'
import type { Lamps } from './lamps'
import { comesBeside } from './oneSpace'
import type { Beside } from './oneSpace'
import { HERE } from './shaderPatches'

/** A room as the probes see it: its outline (plan cm), and from its floor up to its (lowest) ceiling, in cm. */
export interface LitRoom {
  id: string
  points: Point[]
  y0: number
  y1: number
}

const CM = 0.01
/** The probes start this far in from the walls (m): matches the box reflections are laid out in (shaderPatches). */
const INSET = 0.17
/** Rounds of bounces after the light changes: the room the camera's in, and the others. */
const ROUNDS = { here: 3, elsewhere: 2 }
/** The first light a room ever has takes more: there's nothing yet to go by. */
const FIRST = 2
/** How far from a room's walls something may be and still be in it (doors and windows, inside the wall; cm). */
const NEAR_WALL = 40
/** This many rooms have reflections of their own, the nearest to the camera (6 MB each at their full size, or 0.4). */
const KEPT = { big: 12, small: 40 }

/** A room's probes, and those (and the reflections) of the room it's open to, for along the line between them. */
type RoomProbes = Probes & {
  besideSH: Probes['probesSH']
  besideMin: Probes['probesMin']
  besideMax: Probes['probesMax']
  besideResolution: Probes['probesResolution']
  besideEnv: { value: THREE.Texture | null }
}

interface Grid {
  id: string
  grid: LightProbeGridWebGL
  /** The room's last one, laid out differently: its light shows until there's some in this. */
  last: LightProbeGridWebGL | null
  probes: number
  /** Rounds still to take, the one being taken (0: none taken yet, light only straight from the lamps), and where it's got to. */
  left: number
  baked: boolean
  at: number
  centre: THREE.Vector3
  /** Its middle is inside it (not round the corner of an L), so its reflections can be laid out in it. */
  boxy: boolean
  /** How many of its probes haven't been taken since the light changed. */
  stale: number
  /** Which change of light its own last was (see `version`). */
  since: number
  /** Where its reflections are taken from: its middle, or, round the corner of an L, somewhere in it. */
  eye: THREE.Vector3
}

/** What things in a room reflect: a picture of it from its middle. */
interface Reflections {
  target: THREE.WebGLRenderTarget
  /** Of the light as it was then (see `version`). */
  version: number
  /** Taken of the real scene, not its simplified copy. */
  fine: boolean
  /** Taken once its light had bounced all it does. */
  whole: boolean
}

/** How much to do in a step. */
export interface Effort {
  /** About this long (ms), and no more than this many probes. */
  ms: number
  probes: number
  /** The camera's moving: nothing that could be felt. */
  moving: boolean
}

const _box = new THREE.Box3()

export class RoomLight {
  private renderer: THREE.WebGLRenderer
  private scene: THREE.Scene
  private copy: Bounce
  private lamps: Lamps
  /** Whether this device can have light probes at all. */
  private probing: boolean
  private grids: Grid[] = []
  private rooms: LitRoom[] = []
  private focus: string | null = null
  private found = new Map<string, string | null>()
  /** Each room's probes, as its materials read them. */
  private probes = new Map<string, RoomProbes>()
  /** Whose light a room takes along its open side, if it does (see oneSpace). */
  private beside = new Map<string, Beside>()
  private cube: THREE.WebGLCubeRenderTarget | null = null
  private cubeCamera: THREE.CubeCamera | null = null
  private pmrem: THREE.PMREMGenerator
  /**
   * What the room the camera's in reflects, for what has no picture of its own room (yet): always this one, that room's
   * laid into it (another would make every material be gone over).
   */
  private env: THREE.WebGLRenderTarget | null = null
  private envs = new Map<string, Reflections>()
  /** Each room's reflections, as its materials read them. */
  private lent = new Map<string, { value: THREE.Texture | null }>()
  private envShown: { id: string; version: number; fine: boolean } | null = null
  /** The side of the fine picture to take next (0 … 5), and what it's of. */
  private side = 0
  private sideOf = ''
  /** Counts the changes of light. */
  private version = 0
  private lay = new FullScreenQuad(
    new THREE.ShaderMaterial({
      uniforms: { t: { value: null } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: 'varying vec2 vUv; uniform sampler2D t; void main() { gl_FragColor = texture2D(t, vUv); }',
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
    }),
  )
  /** Multiplies what's there by its blend color. */
  private dimmer = new FullScreenQuad(
    new THREE.ShaderMaterial({
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }',
      depthTest: false,
      depthWrite: false,
      transparent: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.ZeroFactor,
      blendDst: THREE.ConstantColorFactor,
      blendDstAlpha: THREE.ConstantAlphaFactor,
    }),
  )
  /** ms a probe takes on this device, as found. */
  private cost = 1
  private envSize = 0
  /** Reflections taken of the real scene once there's time (else the simplified copy will do). */
  finely = true
  /** Set up and put back what the pictures aren't to show (a highlighted selection, glows). */
  onCapture: (taking: boolean) => void = () => {}
  /** Set how bright the sky is for the pictures taken next: from inside a room, or outside. */
  onSky: (inside: boolean) => void = () => {}
  /** Probes were taken (this many), and what it was that did it, for how long it takes to be found. */
  onTaking: (count: number, take: () => void) => void = (_, take) => take()

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, copy: Bounce, lamps: Lamps, probing: boolean) {
    this.lamps = lamps
    this.probing = probing
    this.renderer = renderer
    this.scene = scene
    this.copy = copy
    this.pmrem = new THREE.PMREMGenerator(renderer)
    copy.probes = (room) => {
      const g = this.grids.find((x) => x.id === (room ?? OUTSIDE)) ?? this.grids.find((x) => x.id === OUTSIDE)
      if (!g) return null
      return this.of(g.id)
    }
  }

  /** Any probes at all (else the view lights things evenly). */
  get on() {
    return this.grids.length > 0
  }

  get busy() {
    return !this.copy.ready || this.envDue || this.grids.some((g) => g.left > 0) || !!this.wanting()
  }

  /** The room the camera's in has its light (all the bounces it gets first). */
  get settled() {
    const here = this.here
    // From outside, every room shows.
    return !this.busy || (this.copy.ready && !!here && here.left === 0 && !this.envDue && (this.focus !== null || this.grids.every((g) => g.baked)))
  }

  /** Every room has some light. */
  get lit() {
    return !this.on || (this.grids.every((g) => g.baked) && !!this.scene.environment)
  }

  /** Where the camera is, as light goes: its room (one too small for probes has the light outside). */
  private get here() {
    return this.grids.find((g) => g.id === this.focus) ?? this.grids.find((g) => g.id === OUTSIDE)
  }

  /** What's reflected isn't yet the room the camera's in, as it is, finely. */
  private get envDue() {
    if (!this.on) return false
    const s = this.envShown
    return !s || s.id !== (this.here?.id ?? OUTSIDE) || s.version !== this.version || (!s.fine && this.finely)
  }

 
   /** A room's probes, as its materials read them: always the same ones, whatever they hold. */
  private of(id: string): RoomProbes {
    let p = this.probes.get(id)
    if (!p) {
      const v = (x: number) => ({ value: new THREE.Vector3(x, x, x) })
      this.probes.set(id, (p = { probesSH: { value: null }, probesMin: v(0), probesMax: v(1), probesResolution: v(2), besideSH: { value: null }, besideMin: v(0), besideMax: v(1), besideResolution: v(2), besideEnv: { value: null } }))
    }
    return p
  }

  /** Whether a mesh of a room takes some of the next one's light, at an open side (see oneSpace). None given: whether anything there does. */
  private mixes = (room: string | null, mesh?: THREE.Mesh) => {
    const by = room ? this.beside.get(room) : undefined
    if (!by || !mesh) return !!by
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
    const { min, max } = _box.copy(mesh.geometry.boundingBox!).applyMatrix4(mesh.matrixWorld)
    return comesBeside(by, min, max)
  }

  /** Give a material the light of a room (null: outside): its lamps, and its probes. `like`: what it's a copy of, whose own changes to its shader it keeps. */
  light: Lighter = Object.assign((m: THREE.MeshStandardMaterial, room: string | null, like: THREE.Material = m, mixes = false) => {
    const own = Object.hasOwn(like, 'onBeforeCompile') ? like.onBeforeCompile : null
    const key = like.customProgramCacheKey()
    const light = { ...this.lamps.of(room), ...(this.probing ? { ...this.of(room ?? OUTSIDE), roomEnv: this.lentTo(room ?? OUTSIDE) } : {}) }
    m.defines = { ...m.defines, ROOM_LAMPS: '', ...(this.probing ? { USE_LIGHT_PROBES_GRID: '' } : {}), ...(mixes ? { BESIDE: '' } : {}) }
    m.onBeforeCompile = (shader, renderer) => {
      own?.call(m, shader, renderer)
      Object.assign(shader.uniforms, light)
    }
    m.customProgramCacheKey = () => key
  }, { mixes: this.mixes })

  /**
   * The rooms of a new scene, `box` round it all (m). `spacing`: metres between probes, 0 for none. `beside`: which take
   * the next one's light at an open side. Then say what light's changed (`invalidate`).
   */
  setRooms(rooms: LitRoom[], box: THREE.Box3, spacing: number, envSize: number, beside = new Map<string, Beside>()) {
    this.beside = beside
    // The same rooms (something in them changed): the light there was is a good start.
    const old = new Map(this.grids.map((g) => [g.id, g]))
    this.grids = []
    this.rooms = rooms
    this.found.clear()
    if (envSize !== this.envSize) {
      this.envSize = envSize
      this.dropReflections()
    }
    if (spacing > 0) {
      for (const r of rooms) {
        const xs = r.points.map((p) => p.x * CM)
        const zs = r.points.map((p) => p.y * CM)
        const x0 = Math.min(...xs) + INSET
        const x1 = Math.max(...xs) - INSET
        const z0 = Math.min(...zs) + INSET
        const z1 = Math.max(...zs) - INSET
        const y0 = r.y0 * CM + INSET
        const y1 = r.y1 * CM - INSET
        if (x1 - x0 < 0.1 || z1 - z0 < 0.1 || y1 - y0 < 0.5) continue
        const n = (d: number, most: number) => Math.min(most, Math.max(2, Math.round(d / spacing) + 1))
        this.add(old, r.id, new THREE.Vector3(x1 - x0, y1 - y0, z1 - z0), new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), [n(x1 - x0, 12), 3, n(z1 - z0, 12)], r)
      }
      // Outside, and whatever's in no room: the open sky and the ground, from a little way off.
      this.add(old, OUTSIDE, new THREE.Vector3(1, 1, 1), new THREE.Vector3(box.max.x + 14, box.min.y + 2.2, box.max.z + 14), [2, 2, 2], null)
    }
    for (const g of old.values()) {
      g.grid.dispose()
      g.last?.dispose()
    }
    this.share()
  }

  private add(old: Map<string, Grid>, id: string, size: THREE.Vector3, centre: THREE.Vector3, res: [number, number, number], room: LitRoom | null) {
    const was = old.get(id)
    const same = !!was && was.centre.distanceTo(centre) < 0.01 && Math.abs(was.grid.width - size.x) < 0.01 && Math.abs(was.grid.depth - size.z) < 0.01 && was.grid.resolution.x === res[0] && was.grid.resolution.z === res[2]
    let grid: LightProbeGridWebGL
    let last: LightProbeGridWebGL | null = null
    if (was) old.delete(id)
    if (same) {
      grid = was.grid
      last = was.last
    } else {
      // (Whichever of its two has light in it.)
      if (was) last = was.baked ? was.grid : was.last
      if (was && last !== was.grid) was.grid.dispose()
      if (was?.last && last !== was.last) was.last.dispose()
      grid = new LightProbeGridWebGL(size.x, size.y, size.z, ...res)
      grid.position.copy(centre)
      grid.updateBoundingBox()
      // In half precision: phones read between probes only then.
      const target = new THREE.WebGL3DRenderTarget(res[0], res[1], 7 * (res[2] + 2), {
        type: THREE.HalfFloatType,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: false,
      })
      Object.assign(grid, { _renderTarget: target, texture: target.texture })
    }
    const boxy = !!room && pointInPolygon({ x: centre.x / CM, y: centre.z / CM }, room.points)
    this.grids.push({
      id,
      grid,
      last,
      probes: res[0] * res[1] * res[2],
      left: same ? was.left : 0,
      baked: same && was.baked,
      stale: same ? was.stale : 0,
      since: same ? was.since : 0,
      at: same ? was.at : 0,
      centre: centre.clone(),
      boxy,
      eye: boxy || !room ? centre.clone() : new THREE.Vector3(labelPoint(room.points).x * CM, centre.y, labelPoint(room.points).y * CM),
    })
  }

  /** Hand every room's materials its probes; a room too small to have any, those outside. */
  private share() {
    const outside = this.grids.find((g) => g.id === OUTSIDE)
    for (const id of new Set([...this.probes.keys(), ...this.rooms.map((r) => r.id), OUTSIDE])) {
      const g = this.grids.find((x) => x.id === id) ?? outside
      const p = this.of(id)
      const grid = g && shownOf(g)
      p.probesSH.value = grid?.texture ?? null
      if (!grid) continue
      p.probesMin.value.copy(grid.boundingBox.min)
      p.probesMax.value.copy(grid.boundingBox.max)
      p.probesResolution.value.copy(grid.resolution)
    }
    for (const [id, { to }] of this.beside) {
      const p = this.of(id)
      const next = this.of(to)
      p.besideSH.value = next.probesSH.value
      // (That room's own, so they're always what they are there.)
      p.besideMin.value = next.probesMin.value
      p.besideMax.value = next.probesMax.value
      p.besideResolution.value = next.probesResolution.value
    }
    this.lend()
  }

  /** What a room's materials reflect: always the same one, whatever it holds. */
  private lentTo(id: string) {
    let l = this.lent.get(id)
    if (!l) this.lent.set(id, (l = { value: this.env?.texture ?? null }))
    return l
  }

  /** Hand every room's materials its reflections, and say whose can be laid out in the room they're of (see shaderPatches). */
  private lend() {
    for (const [id, l] of this.lent) {
      const own = this.envs.get(id) ?? (this.grids.some((g) => g.id === id) ? null : this.envs.get(OUTSIDE))
      l.value = own?.target.texture ?? this.env?.texture ?? null
    }
    for (const [id, { to }] of this.beside) this.of(id).besideEnv.value = this.lentTo(to).value
    for (const g of this.grids) this.of(g.id).probesResolution.value.x = shownOf(g).resolution.x + (g.boxy && this.envs.has(g.id) ? HERE : 0)
  }

  /** The room a spot (m) is in, or right by (in its walls); null outside. */
  roomOf = (p: THREE.Vector3): string | null => {
    const key = `${Math.round(p.x * 100)},${Math.round(p.y * 20)},${Math.round(p.z * 100)}`
    const hit = this.found.get(key)
    if (hit !== undefined) return hit
    const at = { x: p.x / CM, y: p.z / CM }
    const h = p.y / CM
    let best: string | null = null
    let near = NEAR_WALL
    for (const r of this.rooms) {
      if (h < r.y0 - 15 || h > r.y1 + 60) continue
      if (pointInPolygon(at, r.points)) {
        best = r.id
        break
      }
      for (let i = 0; i < r.points.length; i++) {
        const d = projectOnSegment(at, r.points[i], r.points[(i + 1) % r.points.length]).dist
        if (d < near) {
          near = d
          best = r.id
        }
      }
    }
    this.found.set(key, best)
    return best
  }

  /** The room the camera's in, or null outside: its light and reflections come first. */
  setFocus(room: string | null) {
    if (room === this.focus) return
    this.focus = room
    const kept = this.envs.get(this.here?.id ?? OUTSIDE)
    if (kept) this.show(this.here?.id ?? OUTSIDE, kept)
  }

  /**
   * The light changed (or what's in the rooms): take it all again. `left`: how much of its light a room still has. What
   * bounced round it, and what it reflects, is taken down to that until it's taken again: or a room that's gone dark, seen
   * with eyes used to the dark, would glow with the light that was. `only`: the rooms where it did, if not in all (one
   * that's never been taken is, all the same).
   */
  invalidate(left: (room: string | null) => number = () => 1, only?: Set<string | null>) {
    this.version++
    const did = (id: string) => !only || only.has(id === OUTSIDE ? null : id)
    for (const g of this.grids) {
      if (!did(g.id) && g.baked) continue
      g.since = this.version
      this.dim(g, left(g.id === OUTSIDE ? null : g.id))
      g.stale = g.probes
      this.weigh(g)
      // One being taken carries on with the light as it is now; the rounds after it even it out.
      g.left = Math.max(g.left, (g.id === this.focus ? ROUNDS.here : ROUNDS.elsewhere) + (g.baked ? 0 : FIRST))
    }
    for (const [id, e] of this.envs) if (did(id)) this.darken(e.target, 1, left(id === OUTSIDE ? null : id))
    const shown = this.envShown && did(this.envShown.id) && this.envs.get(this.envShown.id)
    if (shown) this.show(this.envShown!.id, shown)
  }

  /** What's put on top of a room's probes, for light that's been turned on (see Lamps), goes as they're taken again. */
  private weigh(g: Grid) {
    this.lamps.followedFor(g.id === OUTSIDE ? null : g.id, g.stale / g.probes)
  }

  /** Take a room's probes down to `k` of what they were. */
  private dim(g: Grid, k: number) {
    for (const grid of [g.grid, g.last]) {
      const target = (grid as { _renderTarget?: THREE.WebGL3DRenderTarget | null } | null)?._renderTarget
      if (target && !(grid === g.grid && !g.baked && !g.at)) this.darken(target, target.depth, k)
    }
  }

  /** Take what's in a target (all its layers) down to `k` of what it was. */
  private darken(target: THREE.WebGLRenderTarget, layers: number, k: number) {
    if (k > 0.97) return
    const m = this.dimmer.material as THREE.ShaderMaterial
    m.blendColor.setScalar(k)
    m.blendAlpha = k
    const r = this.renderer
    const [auto, was] = [r.autoClear, r.getRenderTarget()]
    r.autoClear = false
    target.viewport.set(0, 0, target.width, target.height)
    target.scissor.copy(target.viewport)
    for (let layer = 0; layer < layers; layer++) {
      r.setRenderTarget(target, layer)
      this.dimmer.render(r)
    }
    r.setRenderTarget(was)
    r.autoClear = auto
  }

  /** Take some more. True if anything that shows changed. */
  step(effort: Effort): boolean {
    if (!this.busy) return false
    if (!this.copy.work(effort.ms)) return false
    let { ms, probes } = effort
    let any = false
    this.onCapture(true)
    try {
      while (ms > 0 && probes > 0) {
        const g = this.next()
        if (!g) break
        const count = Math.min(g.probes - g.at, probes, Math.max(1, Math.floor(ms / this.cost)))
        this.onSky(g.id !== OUTSIDE)
        this.copy.from(g.id === OUTSIDE ? null : g.id)
        const t0 = performance.now()
 
         // The first round of all is of the lamps and the sky alone; then each is lit by the one before.
        const pass = g.baked ? 1 : 0
        this.onTaking(count, () => g.grid.bake(this.renderer, this.copy.scene, { cubemapSize: 16, near: 0.03, far: 40, start: g.at, count, pass }))
        const took = (performance.now() - t0) / count
        this.cost = Math.min(200, this.cost * 0.7 + took * 0.3)
        ms -= Math.max(took * count, 0.2)
        probes -= count
        g.at += count
        g.stale = Math.max(0, g.stale - count)
        this.weigh(g)
        any = true
        if (g.at >= g.probes) {
          g.at = 0
          g.left--
          if (!g.baked) {
            g.baked = true
            g.last?.dispose()
            g.last = null
            this.share()
          }
        }
      }
      if (this.reflect(effort.moving, ms > 0)) any = true
    } finally {
      this.onCapture(false)
      this.copy.from(null)
    }
    return any
  }

  /** All the light that shows from here, now (for a still picture). */
  finish() {
    while (!this.settled) this.step({ ms: 1000, probes: 1000, moving: false })
  }

  private next(): Grid | null {
    const due = this.grids.filter((g) => g.left > 0)
    if (!due.length) return null
    const here = this.focus ?? OUTSIDE
    // Each room its first light before any its last; the one the camera's in all of its first.
    return due.find((g) => g.at > 0) ?? due.find((g) => g.id === here) ?? due.find((g) => !g.baked) ?? due.sort((a, b) => b.left - a.left)[0]
  }

  /** The rooms with reflections of their own, the first to have them first: the camera's, those in line with it, and the nearest. */
  private mirrored(): { g: Grid; near: boolean }[] {
    const here = this.here
    if (!here) return []
    const sight = this.focus ? this.copy.sight(this.focus) : null
    const far = (g: Grid) => (g === here ? -2 : sight?.has(g.id) ? -1 : 0) * 1e6 + g.eye.distanceTo(here.eye)
    return this.grids
      .map((g) => ({ g, near: g === here || !!sight?.has(g.id), far: far(g) }))
      .sort((a, b) => a.far - b.far)
      .slice(0, this.envSize > 64 ? KEPT.big : KEPT.small)
  }

  /**
   * The reflections to take next: of the simplified copy, for a room that has none as it's lit now (once its first round
   * is in, and again with all of them); then of the real scene, for those that can be seen from here.
   */
  private wanting(): { g: Grid; fine: boolean } | null {
    const rooms = this.mirrored()
    for (const { g } of rooms) {
      if (!g.baked || g.at || g.stale) continue
      const e = this.envs.get(g.id)
      if (!e || e.version !== g.since || (!e.whole && !g.left)) return { g, fine: false }
    }
    if (!this.finely) return null
    const next = rooms.find(({ g, near }) => near && !g.left && this.envs.get(g.id)?.fine === false)
    return next ? { g: next.g, fine: true } : null
  }

  /** Take the next reflections, if there are any to: a rough one at once, a fine one a side a frame, once the camera's still. True if what shows changed. */
  private reflect(moving: boolean, spare: boolean): boolean {
    const here = this.here
    const had = this.envs.get(here?.id ?? OUTSIDE)
    if (here && had && (this.envShown?.id !== here.id || this.envShown.version !== had.version)) this.show(here.id, had)
    const next = this.wanting()
    if (!next) return false
    const { g, fine } = next
    if (!fine) {
      this.onSky(false)
      this.copy.from(g.id === OUTSIDE ? null : g.id)
      this.eye(g).update(this.renderer, this.copy.scene)
      this.take(g, false)
      return true
    }
    if (moving || !spare) return false
    // The real scene, side by side.
    const of = `${g.id}|${g.since}`
    if (this.sideOf !== of) {
      this.sideOf = of
      this.side = 0
    }
    this.onSky(false)
    const camera = this.eye(g)
    if (camera.coordinateSystem !== this.renderer.coordinateSystem) {
      camera.coordinateSystem = this.renderer.coordinateSystem
      camera.updateCoordinateSystem()
    }
    camera.updateMatrixWorld()
    const r = this.renderer
    const texture = this.fine!.texture
    // (Its smaller sizes are made as its last side is drawn.)
    texture.generateMipmaps = this.side === 5
    r.setRenderTarget(this.fine, this.side)
    r.render(this.scene, camera.children[this.side] as THREE.PerspectiveCamera)
    r.setRenderTarget(null)
    texture.generateMipmaps = true
    if (++this.side < 6) return g === here
    this.sideOf = ''
    this.take(g, true)
    return true
  }

  /** The fine picture's own, so a rough one taken meanwhile doesn't spoil it. */
  private fine: THREE.WebGLCubeRenderTarget | null = null

  private eye(g: Grid) {
    const cube = () => new THREE.WebGLCubeRenderTarget(this.envSize, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter })
    this.cube ??= cube()
    this.fine ??= cube()
    this.cubeCamera ??= new THREE.CubeCamera(0.05, 200, this.cube)
    this.cubeCamera.renderTarget = this.cube
    // From the middle of the room; outside, the open sky and the ground.
    this.cubeCamera.position.copy(g.eye)
    this.cubeCamera.updateMatrixWorld()
    return this.cubeCamera
  }

  /** The picture just taken is what this room reflects. */
  private take(g: Grid, fine: boolean) {
    const target = this.pmrem.fromCubemap((fine ? this.fine : this.cube)!.texture, this.envs.get(g.id)?.target ?? null)
    const e = { target, version: g.since, fine, whole: !g.left }
    this.envs.set(g.id, e)
    if (g === this.here) this.show(g.id, e)
    const kept = new Set(this.mirrored().map((x) => x.g.id))
    for (const [id, old] of this.envs) {
      if (kept.has(id)) continue
      old.target.dispose()
      this.envs.delete(id)
    }
    this.lend()
  }

  /** Lay a room's reflections where all that has none of its own finds them. */
  private show(id: string, e: Reflections) {
    if (!this.env) {
      this.env = e.target.clone()
      this.scene.environment = this.env.texture
      this.lend()
    }
    ;(this.lay.material as THREE.ShaderMaterial).uniforms.t.value = e.target.texture
    const r = this.renderer
    const auto = r.autoClear
    r.autoClear = false
    r.setRenderTarget(this.env)
    this.lay.render(r)
    r.setRenderTarget(null)
    r.autoClear = auto
    this.envShown = { id, version: e.version, fine: e.fine }
  }

  /** Something to reflect from the start (a plain sky), so shaders made ready before there's a picture are the right ones. */
  begin() {
    if (this.scene.environment || !this.on) return
    this.env = this.sky(this.envSize)
    this.scene.environment = this.env.texture
    this.lend()
  }

  /** A plain sky to reflect, for shaders to be made ready for reflections this big. */
  plainSky(size: number): THREE.Texture {
    this.sample?.dispose()
    this.sample = this.sky(size)
    return this.sample.texture
  }
  private sample: THREE.WebGLRenderTarget | null = null

  private sky(size: number) {
    const cube = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter })
    new THREE.CubeCamera(0.05, 200, cube).update(this.renderer, new THREE.Scene())
    const target = this.pmrem.fromCubemap(cube.texture)
    cube.dispose()
    return target
  }

  private dropReflections() {
    this.cube?.dispose()
    this.fine?.dispose()
    this.cube = this.fine = null
    this.cubeCamera = null
    for (const e of this.envs.values()) e.target.dispose()
    this.envs.clear()
    this.env?.dispose()
    this.env = null
    this.envShown = null
    this.scene.environment = null
    this.sideOf = ''
    this.lend()
  }

  dispose() {
    for (const g of this.grids) {
      g.grid.dispose()
      g.last?.dispose()
    }
    this.grids = []
    this.dropReflections()
    this.sample?.dispose()
    this.lay.dispose()
    this.dimmer.dispose()
    ;(this.dimmer.material as THREE.Material).dispose()
    ;(this.lay.material as THREE.Material).dispose()
    this.pmrem.dispose()
  }
}

const OUTSIDE = '(outside)'

/** The probes a room's lit by for now. */
const shownOf = (g: Grid) => (g.last && !g.baked ? g.last : g.grid)
