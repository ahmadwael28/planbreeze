/**
 * Light as it bounces round each room, live: a grid of light probes per room (what light gets to each spot, from every
 * side), and a picture of the room the camera's in for things to reflect.
 *
 * A probe takes a tiny picture of what's round it, lit as it is now; the next round's pictures are lit by the last
 * round's probes, so each round adds a bounce. They're taken a few at a time between frames, the room the camera's in
 * first, and again whenever the light changes: the old ones stay until the new are in, so nothing goes dark meanwhile.
 *
 * One grid per room, used only by what's in it, so light never leaks through a wall.
 */
import * as THREE from 'three'
import { LightProbeGridWebGL } from 'three/addons/lighting/LightProbeGridWebGL.js'
import { pointInPolygon, projectOnSegment } from '@/model/geometry'
import type { Point } from '@/model/types'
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
const ROUNDS = { here: 4, elsewhere: 3 }
/** How far from a room's walls something may be and still be in it (doors and windows, inside the wall; cm). */
const NEAR_WALL = 40

interface Grid {
  id: string
  grid: LightProbeGridWebGL
  probes: number
  /** Rounds still to take, the one being taken (0: none taken yet, light only straight from the lamps), and where it's got to. */
  left: number
  baked: boolean
  at: number
  centre: THREE.Vector3
  /** Its middle is inside it (not round the corner of an L), so its reflections can be laid out in it. */
  boxy: boolean
}

export class RoomLight {
  private renderer: THREE.WebGLRenderer
  private scene: THREE.Scene
  private grids: Grid[] = []
  private rooms: LitRoom[] = []
  private focus: string | null = null
  private found = new Map<string, string | null>()
  private cube: THREE.WebGLCubeRenderTarget | null = null
  private cubeCamera: THREE.CubeCamera | null = null
  private pmrem: THREE.PMREMGenerator
  private env: THREE.WebGLRenderTarget | null = null
  private envDue = false
  /** The room the reflections were taken in. */
  private envRoom: string | null = null
  /** ms a probe takes on this device, as found. */
  private cost = 2
  private envSize = 0
  /** Set up and put back what the pictures aren't to show (a highlighted selection, glows). */
  onCapture: (taking: boolean) => void = () => {}
  /** Set how bright the sky is for the pictures taken next: from inside a room, or outside. */
  onSky: (inside: boolean) => void = () => {}

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
    this.renderer = renderer
    this.scene = scene
    this.pmrem = new THREE.PMREMGenerator(renderer)
  }

  /** Any probes at all (else the view lights things evenly). */
  get on() {
    return this.grids.length > 0
  }

  get busy() {
    return this.envDue || this.grids.some((g) => g.left > 0)
  }

  /** The room the camera's in has its light (all the bounces it gets first). */
  get settled() {
    const here = this.grids.find((g) => g.id === (this.focus ?? OUTSIDE))
    // From outside, every room shows.
    return !this.busy || (!!here && here.left === 0 && !this.envDue && (this.focus !== null || this.grids.every((g) => g.baked)))
  }

  /** The rooms of a new scene, `box` round it all (m). `spacing`: metres between probes, 0 for none. */
  setRooms(rooms: LitRoom[], box: THREE.Box3, spacing: number, envSize: number) {
    // The same rooms (something in them changed): the light there was is a good start.
    const old = new Map(this.grids.map((g) => [g.id, g]))
    this.grids = []
    this.rooms = rooms
    this.found.clear()
    if (envSize !== this.envSize) {
      this.envSize = envSize
      this.cube?.dispose()
      this.cube = null
      this.env?.dispose()
      this.env = null
      this.scene.environment = null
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
      // Outside, and whatever's in no room: the open sky and the ground, from a little way off. Last, as the first that
      // has a spot is used.
      this.add(old, OUTSIDE, new THREE.Vector3(1, 1, 1), new THREE.Vector3(box.max.x + 14, box.min.y + 2.2, box.max.z + 14), [2, 2, 2], null)
    }
    for (const g of old.values()) {
      g.grid.removeFromParent()
      g.grid.dispose()
    }
    this.invalidate()
  }

  private add(old: Map<string, Grid>, id: string, size: THREE.Vector3, centre: THREE.Vector3, res: [number, number, number], room: LitRoom | null) {
    const was = old.get(id)
    const same = was && was.centre.distanceTo(centre) < 0.01 && Math.abs(was.grid.width - size.x) < 0.01 && Math.abs(was.grid.depth - size.z) < 0.01 && was.grid.resolution.x === res[0] && was.grid.resolution.z === res[2]
    let grid: LightProbeGridWebGL
    if (same) {
      old.delete(id)
      grid = was.grid
    } else {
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
    // What's in the room uses its probes: by its outline, not the box round it.
    grid.boundingBox.containsPoint = (p: THREE.Vector3) => this.roomOf(p) === (id === OUTSIDE ? null : id)
    grid.removeFromParent()
    this.scene.add(grid)
    this.grids.push({
      id,
      grid,
      probes: res[0] * res[1] * res[2],
      left: 0,
      baked: !!same && was.baked,
      at: 0,
      centre: centre.clone(),
      boxy: !!room && pointInPolygon({ x: centre.x / CM, y: centre.z / CM }, room.points),
    })
  }

  /** The room a spot (m) is in, or right by (in its walls); null outside. */
  private roomOf(p: THREE.Vector3): string | null {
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
    // The lamps nearest the camera are the ones that shine for real (see lightPool), so take this room afresh.
    for (const g of this.grids) if (g.id === (room ?? OUTSIDE)) this.again(g, 2)
    this.envDue = true
  }

  /** The light changed (or what's in the rooms): take it all again. */
  invalidate() {
    for (const g of this.grids) this.again(g, g.id === this.focus ? ROUNDS.here : ROUNDS.elsewhere)
    this.envDue = true
  }

  private again(g: Grid, rounds: number) {
    // One being taken carries on with the light as it is now; the rounds after it even it out.
    g.left = Math.max(g.left, rounds)
  }

  /** Take some more, for about `ms`. True if anything changed. */
  step(ms: number): boolean {
    if (!this.busy) return false
    let budget = ms
    let any = false
    this.onCapture(true)
    try {
      while (budget > 0) {
        const g = this.next()
        if (!g) break
        const count = Math.min(g.probes - g.at, Math.max(1, Math.floor(budget / this.cost)))
        this.onSky(g.id !== OUTSIDE)
        const t0 = performance.now()
        // The first round of all is of the lamps and the sky alone; then each is lit by the one before.
        g.grid.bake(this.renderer, this.scene, { cubemapSize: 16, near: 0.03, far: 40, start: g.at, count, pass: g.baked ? 1 : 0 })
        const took = (performance.now() - t0) / count
        this.cost = Math.min(200, this.cost * 0.7 + took * 0.3)
        budget -= Math.max(took * count, 0.5)
        g.at += count
        any = true
        if (g.at >= g.probes) {
          g.at = 0
          g.baked = true
          g.left--
          if (g.id === (this.focus ?? OUTSIDE)) this.envDue = true
        }
      }
      // What's reflected, once the room it's of has some light (and again when it has it all).
      const here = this.grids.find((g) => g.id === (this.focus ?? OUTSIDE))
      if (this.envDue && (!here || (here.baked && here.at === 0))) {
        this.takeEnvironment(here)
        this.envDue = false
        any = true
      }
    } finally {
      this.onCapture(false)
    }
    return any
  }

  /** All the light that shows from here, now (for a still picture). */
  finish() {
    while (!this.settled) this.step(1000)
  }

  private next(): Grid | null {
    const due = this.grids.filter((g) => g.left > 0)
    if (!due.length) return null
    const here = this.focus ?? OUTSIDE
    // Each room its first light before any its last; the one the camera's in all of its first.
    return due.find((g) => g.at > 0) ?? due.find((g) => g.id === here) ?? due.find((g) => !g.baked) ?? due.sort((a, b) => b.left - a.left)[0]
  }

  private takeEnvironment(here: Grid | undefined) {
    if (!this.cube) {
      this.cube = new THREE.WebGLCubeRenderTarget(this.envSize, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter })
      this.cubeCamera = new THREE.CubeCamera(0.05, 200, this.cube)
    }
    const cam = this.cubeCamera!
    if (here && here.id !== OUTSIDE) cam.position.copy(here.centre)
    else {
      // Outside: the open sky, and the ground.
      cam.position.copy(here?.centre ?? new THREE.Vector3(0, 6, 0))
    }
    this.onSky(false)
    cam.update(this.renderer, this.scene)
    this.env = this.pmrem.fromCubemap(this.cube.texture, this.env)
    this.scene.environment = this.env.texture
    this.envRoom = here && here.id !== OUTSIDE && here.boxy ? here.id : null
  }

  /** Round a frame: which room's reflections can be laid out in it (see shaderPatches). */
  drawing(on: boolean) {
    for (const g of this.grids) {
      const r = g.grid.resolution
      r.x = Math.round(r.x) + (on && g.id === this.envRoom ? HERE : 0)
    }
  }

  dispose() {
    for (const g of this.grids) {
      g.grid.removeFromParent()
      g.grid.dispose()
    }
    this.grids = []
    this.cube?.dispose()
    this.env?.dispose()
    this.pmrem.dispose()
  }
}

const OUTSIDE = '(outside)'
