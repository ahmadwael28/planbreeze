/**
 * The live 3D view's light and picture, all together: the sun and the sky by the time of day, the lamps' real lights
 * (lightPool), light bouncing round the rooms (roomLight), and the picture made of it (film), as finely as the device
 * manages (quality). The viewer moves the camera and builds the scene; this lights and draws it.
 */
import * as THREE from 'three'
import { Film } from './film'
import { LightPool } from './lightPool'
import type { VirtualLight } from './lightPool'
import { Mirrors } from './mirrors'
import { Governor, QUALITY, ratioFor } from './quality'
import type { Quality, QualitySetting, Tier } from './quality'
import { RoomLight } from './roomLight'
import type { LitRoom } from './roomLight'
import { patchShaders } from './shaderPatches'
import { Sky } from './sky'

/** Milliseconds a frame may spend on light bouncing: while the camera moves, and while it's still. */
const BOUNCE_MS = { moving: 3, still: 14 }
/** How big the sun is in the sky, for how soft its shadows are (a little more than it really is: the haze round it). */
const SUN_SIZE = 0.014

export class Stage {
  readonly renderer: THREE.WebGLRenderer
  readonly scene = new THREE.Scene()
  readonly camera: THREE.PerspectiveCamera
  readonly sun = new THREE.DirectionalLight('#fff3e2', 0)
  readonly hemi = new THREE.HemisphereLight('#f1f3f4', '#a8a196', 0)
  readonly sky = new Sky()
  pool: LightPool
  tier: Tier
  private q: Quality
  private film: Film
  private light: RoomLight
  private mirrors: Mirrors
  private governor: Governor
  private setting: QualitySetting = 'auto'
  private content: THREE.Object3D | null = null
  private box = new THREE.Box3()
  private day = 1
  private inside: string | null = null
  private sunAt = new THREE.Vector3()
  private view = { w: 1, h: 1 }
  private timedFor: Tier | null = null
  private canProbe: boolean
  /** The shaders for a new quality are being made ready: nothing's drawn meanwhile. */
  preparing = false
  /** The tier changed by itself, or by the setting. */
  onTier: (tier: Tier) => void = () => {}
  /** Take what isn't really there (the selection's highlight) out of the pictures light's taken from. */
  onCapture: (taking: boolean) => void = () => {}

  constructor(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera) {
    patchShaders()
    this.renderer = renderer
    this.camera = camera
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFShadowMap
    renderer.shadowMap.autoUpdate = false
    renderer.toneMapping = THREE.NeutralToneMapping
    this.canProbe = !!renderer.getContext().getExtension('EXT_color_buffer_float')
    this.governor = new Governor(renderer)
    this.tier = this.governor.tier
    this.q = QUALITY[this.tier]
    this.sun.shadow.autoUpdate = false
    this.scene.add(this.sun, this.sun.target, this.hemi, this.sky.dome, this.sky.ground)
    this.pool = new LightPool(this.q.spotShadows, this.q.spotMap, this.canProbe && this.q.probes > 0)
    this.scene.add(this.pool.group)
    this.film = new Film(renderer, this.scene, camera, this.q)
    this.film.jitter = (u, v, back) => this.jitter(u, v, back)
    this.mirrors = new Mirrors(renderer, this.scene, camera)
    this.light = new RoomLight(renderer, this.scene)
    this.light.onCapture = (taking) => {
      this.onCapture(taking)
      this.mirrors.hide(taking)
      this.halos(!taking)
      // The sky's far brighter than a room: what's seen of it through a window is toned down, what comes in isn't.
      if (!taking) this.sky.look(SKY_SEEN, 0)
    }
    this.light.onSky = (inside) => this.sky.look(inside ? SKY_LIGHT : SKY_SEEN * 1.3, inside ? 0.6 : 0.8)
    this.sky.look(SKY_SEEN, 0)
    this.applySun()
  }

  /** The soft discs drawn round lamps, where the picture has no glow of its own. */
  private halos(show: boolean) {
    const cloud = this.content?.userData.glowCloud as THREE.Object3D | undefined
    if (cloud) cloud.visible = show && !this.q.film
  }

  private applySun() {
    this.sun.shadow.mapSize.set(this.q.sunMap, this.q.sunMap)
    this.sun.shadow.map?.dispose()
    this.sun.shadow.map = null
    this.sun.shadow.bias = -0.0004
    this.sun.shadow.normalBias = 0.018
    this.sun.shadow.radius = 2.2
  }

  /** Follow a setting: a tier, or (auto) whatever the device manages. */
  setSetting(setting: QualitySetting) {
    this.setting = setting
    this.setTier(setting === 'auto' ? this.governor.tier : setting)
  }

  private setTier(tier: Tier) {
    if (tier === this.tier) return
    this.tier = tier
    this.q = QUALITY[tier]
    const old = this.pool
    this.pool = new LightPool(this.q.spotShadows, this.q.spotMap, this.canProbe && this.q.probes > 0)
    this.scene.add(this.pool.group)
    old.dispose()
    this.balance()
    this.applySun()
    this.film.setQuality(this.q)
    this.halos(true)
    this.resize(this.view.w, this.view.h)
    this.setRooms()
    this.shadowsDirty()
    this.prepare()
    this.onTier(tier)
  }

  /** Make the scene's shaders ready in the background, instead of freezing the page on the first frame. */
  prepare(): Promise<void> {
    this.preparing = true
    this.mirrors.setCount(this.q.mirrors)
    return this.film
      .compile()
      .catch(() => {})
      .then(() => {
        this.preparing = false
      })
  }

  resize(w: number, h: number) {
    this.view = { w, h }
    this.setRatio(1)
    this.renderer.setSize(w, h)
    this.film.restart()
  }

  /** Draw at `part` of the resolution the quality gives (lower while moving, on a slow device). */
  setRatio(part: number) {
    const ratio = Math.max(0.6, ratioFor(this.q, this.view.w, this.view.h) * part)
    if (Math.abs(this.renderer.getPixelRatio() - ratio) < 0.01) return false
    this.renderer.setPixelRatio(ratio)
    return true
  }

  /** A new scene: its rooms and what's round it (m), with the sun, its shadow and the ground set out for it. */
  setContent(content: THREE.Object3D, groundY: number) {
    this.content = content
    const box = this.box.setFromObject(content)
    if (box.isEmpty()) box.set(new THREE.Vector3(-5, 0, -5), new THREE.Vector3(5, 3, 5))
    const center = box.getCenter(new THREE.Vector3())
    const size = box.getSize(new THREE.Vector3())
    const r = Math.hypot(size.x, size.z) / 2 + 1.5
    // From the side of the usual view, so things have a lit side and a shaded one; low enough to reach well into a room.
    this.sunAt.set(-0.78, 0.78, 0.5).normalize().multiplyScalar(r * 2.2)
    this.sun.target.position.copy(center)
    this.sun.position.copy(center).add(this.sunAt)
    const cam = this.sun.shadow.camera
    cam.left = cam.bottom = -r
    cam.right = cam.top = r
    cam.near = 0.1
    cam.far = r * 4.5 + size.y
    cam.updateProjectionMatrix()
    this.sky.ground.scale.setScalar(Math.max(60, r * 9))
    this.sky.ground.position.set(center.x, groundY, center.z)
    this.mirrors.collect(content)
    this.halos(true)
    this.setRooms()
    this.shadowsDirty()
  }

  private setRooms() {
    if (!this.content) return
    this.light.setRooms((this.content.userData.litRooms ?? []) as LitRoom[], this.box, this.canProbe ? this.q.probes : 0, this.q.env)
    this.setAmbient()
  }

  /** The time of day (0 at night … 1 by day). */
  setDay(day: number) {
    this.day = THREE.MathUtils.clamp(day, 0, 1)
    this.sky.set(this.day, this.sunAt)
    this.film.day = this.day
    this.sun.intensity = SUNLIGHT * this.day * this.day
    this.sun.color.set('#ff9d57').lerp(new THREE.Color('#fff3e2'), THREE.MathUtils.smoothstep(this.day, 0.15, 0.8))
    this.sun.castShadow = true
    this.setAmbient()
    this.lightChanged()
  }

  /** What color the light is here, for the picture to be balanced to: the lamps' that are on, and the daylight. */
  private balance() {
    // From outside, by day, it's the daylight's; in a room, that of the lamps in it too.
    const lights = ((this.content?.userData.poolLights ?? []) as VirtualLight[]).filter((v) => v.intensity > 0 && (this.inside ? v.room === this.inside : this.day < 0.3))
    const sum = new THREE.Vector3(1, 1, 1).multiplyScalar(0.02 + 3.2 * this.day)
    for (const v of lights) sum.addScaledVector(new THREE.Vector3(v.color.r, v.color.g, v.color.b), v.kind === 'rect' ? 0.4 : 0.6)
    const used = THREE.MathUtils.lerp(ADAPTED.night, ADAPTED.day, this.day)
    this.film.lean = this.inside ? 0.4 * this.day : 0.15
    const l = 0.2126 * sum.x + 0.7152 * sum.y + 0.0722 * sum.z
    const k = (c: number) => Math.pow(l / Math.max(c, l * 0.15), used)
    this.film.white.set(k(sum.x), k(sum.y), k(sum.z))
    // Drawn straight to the screen, the lamps are turned instead.
    if (this.q.film) this.pool.tint.set(1, 1, 1)
    else this.pool.tint.setRGB(this.film.white.x, this.film.white.y, this.film.white.z)
  }

  /** Light from all round that isn't followed: all of it without light probes; with them, over a home seen from above. */
  private setAmbient() {
    this.hemi.intensity = !this.light.on ? 0.06 + 2 * this.day : this.inside ? 0 : 0.02 + 0.85 * this.day
  }

  /** The room the camera's in (null: outside, or above it), and the one its lamps shine in first. */
  setPlace(inside: string | null) {
    if (inside === this.inside && this.placed) return
    this.placed = true
    const crossed = !inside !== !this.inside
    this.inside = inside
    if (crossed) {
      // Under its roof, the sun comes in only at the windows; seen from above, it's open.
      for (const roof of (this.content?.userData.roofs ?? []) as THREE.Mesh[]) roof.visible = roof.castShadow = !!inside
      this.setAmbient()
      this.shadowsDirty()
      this.light.setFocus(inside)
      this.light.invalidate()
      this.film.restart(true)
    } else this.light.setFocus(inside)
    this.balance()
  }
  private placed = false

  /** The lamps or the daylight changed: the light in the rooms with them. */
  lightChanged() {
    this.balance()
    this.light.invalidate()
    this.film.restart()
  }

  /** Something moved (a door, a new scene): shadows are drawn again. */
  shadowsDirty() {
    this.sun.shadow.needsUpdate = true
    this.pool.shadowsDirty()
    this.renderer.shadowMap.needsUpdate = true
    this.film.restart()
  }

  private jitter(u: number, v: number, back: boolean) {
    const r = Math.sqrt(u) * SUN_SIZE * this.sunAt.length()
    const a = v * Math.PI * 2
    const side = new THREE.Vector3(-this.sunAt.z, 0, this.sunAt.x).normalize()
    const up = side.clone().cross(this.sunAt).normalize()
    this.sun.position.copy(this.sun.target.position).add(this.sunAt)
    if (!back) this.sun.position.addScaledVector(side, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r)
    this.sun.updateMatrixWorld()
    if (this.sun.intensity > 0.01) this.sun.shadow.needsUpdate = true
    this.pool.jitter(u, v, back)
    this.renderer.shadowMap.needsUpdate = true
  }

  /** More to do though nothing moves: light still bouncing, or a still picture being refined. */
  get busy() {
    return this.light.busy || this.film.developing
  }

  /** Draw a frame. `moved`: the camera or something in the scene did, since the last. */
  frame(moved: boolean, moving: boolean, dt: number) {
    const lit = this.light.step(moving ? BOUNCE_MS.moving : BOUNCE_MS.still)
    // While its light's still settling, a picture isn't blended with the last.
    const still = !moved && !lit
    this.draw(still, dt)
    if (still && this.setting === 'auto' && this.timedFor !== this.tier && this.light.settled) {
      this.timedFor = this.tier
      if (this.governor.timed(this.time())) this.setTier(this.governor.tier)
    }
  }

  private draw(still: boolean, dt: number) {
    if (!still) this.mirrors.update()
    this.light.drawing(true)
    this.film.render(still, dt)
    this.light.drawing(false)
  }

  /** How long the graphics chip takes over a whole frame (ms): drawn twice, waiting for each. */
  private time() {
    const gl = this.renderer.getContext()
    const pixel = new Uint8Array(4)
    const once = () => {
      const t0 = performance.now()
      this.draw(false, 0)
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
      return performance.now() - t0
    }
    once()
    return Math.min(once(), once())
  }

  /** A frame while moving took this long; `eased`: at a lower resolution already. */
  moved(ms: number, eased: boolean) {
    if (this.setting !== 'auto') return
    if (this.governor.moved(ms, eased, () => this.time())) this.setTier(this.governor.tier)
  }

  /** Mirrors as plain mirrors, not showing pictures of their own (until the next frame). */
  plainMirrors() {
    this.mirrors.hide(true)
  }

  /** A finished picture at once, for a snapshot: all its light, and every frame of it blended. */
  still() {
    this.light.finish()
    this.film.restart(true)
    this.mirrors.update()
    this.light.drawing(true)
    for (let i = 0; i < Math.max(1, this.q.still); i++) this.film.render(true, 1)
    this.light.drawing(false)
  }

  dispose() {
    this.film.dispose()
    this.light.dispose()
    this.mirrors.dispose()
    this.pool.dispose()
    this.sky.dispose()
  }
}

/** How far eyes get used to the color of the light (1: altogether, so every light looks white): less of an evening, so warm lamps look it. */
const ADAPTED = { day: 0.76, night: 0.5 }
/** The sun's strength by day, and the sky's: the light it gives, and (less, as a camera would hold it) as it's seen. */
const SUNLIGHT = 13
const SKY_LIGHT = 7
const SKY_SEEN = 1.5
