/**
 * The live 3D view's light and picture, all together: the sun and the sky by the time of day, the lamps
 * (lamps), light bouncing round the rooms (roomLight), and the picture made of it (film), as finely as the device
 * manages (quality). The viewer moves the camera and builds the scene; this lights and draws it.
 *
 * Three scenes come of the one that's built (which isn't drawn itself): what's seen, in few pieces (drawn); what throws
 * shadows, fewer still; and a simplified copy that light bounces round (bounce). After changing something in the built
 * scene, say so: `partsShown`, `partsMoved`, `lightChanged` or `shadowsDirty`.
 */
import * as THREE from 'three'
import { Bounce } from './bounce'
import { ChipClock } from './chipClock'
import { Drawn } from './drawn'
import { Film } from './film'
import { coneOfCamera, filledBy, narrow, roomsAt, roomsInView, waysAcross } from './inView'
import { Lamps, openness, placeOf, sightLines } from './lamps'
import type { Doorway, VirtualLight } from './lamps'
import { Mirrors } from './mirrors'
import type { Through } from './mirrors'
import { besides } from './oneSpace'
import { Outline } from './outline'
import { Governor, QUALITY, ratioFor } from './quality'
import type { Quality, QualitySetting, Tier } from './quality'
import { RoomLight } from './roomLight'
import type { LitRoom } from './roomLight'
import { patchShaders } from './shaderPatches'
import { Sky } from './sky'

/** Milliseconds a frame may spend on light bouncing, the computer's and the graphics chip's: while the camera moves, and while it's still. */
const BOUNCE_MS = { moving: 2.5, still: 16 }
/** Probes a frame at most, however fast. */
const MOST_PROBES = { moving: 6, still: 60 }
/** How long shaders may take to be made ready before something's drawn all the same (ms). */
const PATIENCE = 90_000
/** At a time, going over new shaders and textures (ms). */
const WARM_MS = 8
/** While moving on a slow device, it's drawn at this much of its resolution, each way. */
const PARTS = [1, 0.8, 0.62]
/** Frames are slow when they take longer than this (ms); the chip has room for more when they'd take it less than this. */
const SLOW = 24
const ROOMY = 11
/** Nothing's on show yet: as much as it takes, short of holding the page up. */
const BLANK = { ms: 32, probes: 60 }
/** Lamps' shadows drawn again a frame at most, besides those that have none yet. */
const SHADOWS_A_FRAME = 6
/** A still picture's sun moves this many times, however many frames there are: each move means drawing its shadow again. */
const SUNS = 16
/** How big the sun is in the sky, for how soft its shadows are (a little more than it really is: the haze round it). */
const SUN_SIZE = 0.014

const _eye = new THREE.Vector3()
const _color = new THREE.Vector3()

export class Stage {
  readonly renderer: THREE.WebGLRenderer
  readonly scene = new THREE.Scene()
  readonly camera: THREE.PerspectiveCamera
  readonly sun = new THREE.DirectionalLight('#fff3e2', 0)
  readonly hemi = new THREE.HemisphereLight('#f1f3f4', '#a8a196', 0)
  readonly sky = new Sky()
  readonly lamps = new Lamps()
  tier: Tier
  private q: Quality
  private film: Film
  private light: RoomLight
  private copy: Bounce
  private drawn: Drawn | null = null
  private clock: ChipClock
  private mirrors: Mirrors
  private outline = new Outline()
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
  /** What throws shadows, and a camera that sees none of it: drawing this draws their shadows and nothing else. */
  private casting = new THREE.Scene()
  private nowhere = new THREE.PerspectiveCamera(1, 1, 0.1, 1)
  private dot = new THREE.WebGLRenderTarget(1, 1)
  /** A tier whose shaders are being made ready, to change to when they are. */
  private next: Tier | null = null
  /** Counts what's been waited for, so only the last thing asked for happens. */
  private asked = 0
  /** Drawn with shaders that aren't ready yet: left out until they are. */
  private late: THREE.Mesh[] = []
  /** The first scene's shaders are being made ready: the simplified copy's drawn meanwhile. */
  preparing = false
  /** The first scene's shaders: not asked for yet, waiting for the simplified copy to show first, or started on. */
  private first: 'later' | 'next' | 'started' = 'later'
  private onFirst: () => void = () => {}
  /** The tier changed by itself, or by the setting. */
  onTier: (tier: Tier) => void = () => {}

  constructor(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera) {
    patchShaders()
    this.renderer = renderer
    this.camera = camera
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFShadowMap
    renderer.shadowMap.autoUpdate = false
    renderer.toneMapping = THREE.NeutralToneMapping
    // What's drawn with the same shader one after another: every light there is has to be told to each new one.
    const shader = (m: THREE.Material) => programOf(renderer, m)?.id ?? -1
    renderer.setOpaqueSort((a, b) => a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder || (a.material === b.material ? 0 : shader(a.material) - shader(b.material) || a.material.id - b.material.id) || a.z - b.z || a.id - b.id)
    this.canProbe = !!renderer.getContext().getExtension('EXT_color_buffer_float')
    this.clock = new ChipClock(renderer)
    this.governor = new Governor(renderer)
    this.tier = this.governor.tier
    this.q = QUALITY[this.tier]
    this.sun.shadow.autoUpdate = false
    // Always, so shaders are the same whatever the time of day.
    this.sun.castShadow = true
    this.nowhere.position.set(0, 1e6, 0)
    this.nowhere.lookAt(0, 2e6, 0)
    this.scene.add(this.sun, this.sun.target, this.hemi, this.sky.dome, this.sky.ground)
    this.lamps.followed = this.canProbe && this.q.probes > 0
    this.film = new Film(renderer, this.scene, camera, this.q)
    this.film.jitter = (n, u, v) => this.jitter(n, u, v)
    this.mirrors = new Mirrors(renderer, this.scene, camera)
    this.scene.onBeforeRender = (_r, _s, from) => this.look(from)
    this.copy = new Bounce(this.sky.dome, this.sky.ground, this, (room) => this.lamps.of(room))
    this.light = new RoomLight(renderer, this.scene, this.copy, this.lamps, this.canProbe)
    this.light.light(this.sky.ground.material, null)
    this.light.finely = this.q.film
    this.light.onTaking = (count, take) => this.clock.time('probe', count, take)
    this.light.onCapture = (taking) => {
      // Lamps' own glass is counted with their light.
      this.drawn?.plain(taking)
      this.lamps.glass(!taking)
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
    if (this.drawn?.halos) this.drawn.halos.visible = show && !this.q.film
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
    if (tier === (this.next ?? this.tier)) return
    const turn = ++this.asked
    this.next = null
    if (tier === this.tier) return
    const q = QUALITY[tier]
    // Not a scene yet, or drawn with the same shaders: at once.
    if (!this.content || (q.film === this.q.film && q.env === this.q.env)) return this.become(tier)
    // Its shaders are made ready; meanwhile, everything's drawn as it was.
    this.next = tier
    const env = this.scene.environment
    if (env) this.scene.environment = this.light.plainSky(q.env)
    this.compile(q.film)
    this.scene.environment = env
    void this.ready().then(() => {
      if (turn !== this.asked) return
      this.next = null
      this.become(tier)
    })
  }

  private become(tier: Tier) {
    this.tier = tier
    this.q = QUALITY[tier]
    this.lamps.followed = this.canProbe && this.q.probes > 0
    for (const part of PARTS) this.clock.forget(`frame ${part}`)
    this.easing = { level: 0, ms: 16, room: 0 }
    this.wondered = 0
    // (Straight to the screen, the scene's own shaders are others than a picture of it would take.)
    this.light.finely = this.q.film
    this.balance()
    this.applySun()
    this.film.setQuality(this.q)
    this.mirrors.setCount(this.q.mirrors)
    this.halos(true)
    this.resize(this.view.w, this.view.h)
    this.setRooms()
    this.setLamps()
    this.light.invalidate()
    this.light.begin()
    this.shadowsDirty()
    this.onTier(tier)
  }

  /** Start on the shaders of all that's in the scene, as it's lit now (see `ready`); or `only` these. */
  private compile(film = this.q.film, only?: THREE.Object3D[]) {
    const was = this.renderer.getRenderTarget()
    // Drawn to a picture of its own or straight to the screen: those take different ones.
    this.renderer.setRenderTarget(film ? this.dot : null)
    if (only) {
      const some = new THREE.Group()
      // (They stay their own rooms' children.)
      some.children = only
      this.renderer.compile(some, this.camera, this.scene)
    } else this.renderer.compile(this.scene, this.camera)
    this.renderer.setRenderTarget(was)
  }

  /**
   * Once every shader started on is ready to draw with, without the page waiting for any; and the textures sent over
   * and the shaders gone over meanwhile, a few at a time, so the first frame with them hasn't all that to do.
   */
  private async ready() {
    const t0 = performance.now()
    const textures = this.drawn?.textures() ?? []
    while (performance.now() - t0 < PATIENCE) {
      const until = performance.now() + WARM_MS
      while (textures.length && performance.now() < until) this.renderer.initTexture(textures.pop()!)
      let left = textures.length
      for (const p of (this.renderer.info.programs ?? []) as unknown as Program[]) {
        if (this.warm.has(p)) continue
        if (performance.now() < until && isReady(p)) {
          p.getUniforms?.()
          p.getAttributes?.()
          // Kept, though nothing in the plan may need it for a while: it'd take seconds to make again.
          if (p.usedTimes) p.usedTimes++
          this.warm.add(p)
        } else left++
      }
      if (!left) return
      await new Promise((r) => setTimeout(r, 16))
    }
  }
  private warm = new WeakSet<object>()

  /**
   * Make the first scene's shaders ready in the background, instead of freezing the page on the first frame. The
   * simplified copy's drawn first, with the few small shaders it takes: once the big ones are started on, any other has
   * to wait for them all.
   */
  prepare(): Promise<void> {
    this.preparing = true
    this.mirrors.setCount(this.q.mirrors)
    this.first = 'next'
    const started = new Promise<void>((resolve) => (this.onFirst = resolve))
    if (!this.light.on) this.start()
    return started
      .then(() => this.ready())
      .then(() => {
        this.preparing = false
        this.film.restart()
      })
  }

  private start() {
    this.first = 'started'
    this.light.begin()
    this.compile()
    this.onFirst()
  }

  /** Something in the scene is of a kind not drawn before: it shows as soon as its shader's ready, rather than hold everything up. */
  private readyNew() {
    if (this.first !== 'started') return
    if (this.preparing) return this.compile()
    for (const m of this.late) m.visible = true
    this.late = []
    const known = new Set(this.renderer.info.programs)
    // (What the last scene had too was drawn with its shader already.)
    const { fresh } = this.drawn!
    const some: THREE.Object3D[] = []
    this.drawn!.group.traverse((o) => {
      if (o instanceof THREE.Mesh && fresh.has(o.material as THREE.Material)) some.push(o)
    })
    this.compile(undefined, some)
    if (![...(this.renderer.info.programs ?? [])].some((p) => !known.has(p) && !isReady(p))) return
    const drawn = this.drawn!
    drawn.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || !o.visible) return
      const p = programOf(this.renderer, o.material as THREE.Material)
      if (p && !isReady(p)) this.late.push(o)
    })
    for (const m of this.late) m.visible = false
    void this.ready().then(() => {
      if (this.drawn !== drawn) return
      for (const m of this.late) m.visible = true
      this.late = []
      drawn.refresh()
      this.film.restart()
    })
  }

  resize(w: number, h: number) {
    this.view = { w, h }
    this.film.scale = 1
    this.renderer.setPixelRatio(ratioFor(this.q, w, h))
    this.renderer.setSize(w, h)
    this.film.restart()
  }

  /** Draw at `part` of the resolution the quality gives (lower while moving, on a slow device). */
  private setRatio(part: number) {
    if (this.q.film) {
      // Only the picture: the screen it's laid on stays as it is.
      if (this.film.scale === part) return false
      this.film.scale = part
      return true
    }
    const ratio = Math.max(0.6, ratioFor(this.q, this.view.w, this.view.h) * part)
    if (Math.abs(this.renderer.getPixelRatio() - ratio) < 0.01) return false
    this.renderer.setPixelRatio(ratio)
    return true
  }

  /** A new scene: its rooms and what's round it (m), with the sun, its shadow and the ground set out for it. */
  setContent(content: THREE.Object3D, groundY: number) {
    // (Take the last one apart after this, not before: some of it's used again.)
    if (!this.content && this.setting === 'auto' && this.governor.again()) this.setTier(this.governor.tier)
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
    this.sky.set(this.day, this.sunAt)
    const cam = this.sun.shadow.camera
    cam.left = cam.bottom = -r
    cam.right = cam.top = r
    cam.near = 0.1
    cam.far = r * 4.5 + size.y
    cam.updateProjectionMatrix()
    this.sky.ground.scale.setScalar(Math.max(60, r * 9))
    this.sky.ground.position.set(center.x, groundY, center.z)
    this.setRooms()
    this.roof()
    // The rooms are known: what's in each is drawn with its light.
    const old = this.drawn
    old?.group.removeFromParent()
    this.late = []
    this.drawn = new Drawn(content, this.light.roomOf, this.light.light, old)
    this.drawn.depthFirst = !!this.inside
    this.frosted = new Set(this.drawn.parts.flatMap((p) => (p.material.userData.gives ? [p.material as THREE.MeshStandardMaterial] : [])))
    if (this.frosted.size) {
      this.frost()
      this.drawn.sync()
    }
    this.unseen = 2
    this.scene.add(this.drawn.group)
    const changed = this.copy.setParts(this.canProbe ? this.drawn.parts : [])
    this.balance()
    const lit = this.litBy()
    const same = lit === this.litAs
    this.litAs = lit
    this.setLamps(same)
    // (The rooms keep the light they had, but for what's gone with what changed: a lamp taken out, a ceiling put back. With
    // all that lights them as it was, it's only another where something in them changed, or in one they look into.)
    const near = same && !changed.has(null) ? new Set([...changed].flatMap((r) => [r, ...(this.copy.sight(r!) ?? [])])) : undefined
    this.light.invalidate(this.lamps.left(), near)
    this.mirrors.collect(this.drawn.mirrors)
    this.halos(true)
    this.shadowsDirty()
    this.readyNew()
    // Its pictures are its own before the last scene lets go of them (see copyOf), or they'd have to be sent again.
    if (old) {
      const known = new Set(old.textures().map((t) => t.source))
      for (const t of this.drawn.textures()) if (known.has(t.source)) this.renderer.initTexture(t)
      old.dispose()
    }
  }

  /** Just before a picture's taken: leave out the rooms that can't be seen from there (or in that mirror). */
  private look(from: THREE.Camera) {
    if (!this.drawn) return
    // From above, or as a new scene's first drawn (or each room would only be sent to the graphics chip as it's walked into).
    if (!this.inside || this.unseen > 0) {
      this.unseen--
      return this.drawn.show(null)
    }
    const { litRooms = [], doorways = [] } = this.content!.userData as { litRooms?: LitRoom[]; doorways?: Doorway[] }
    const through = from.userData.through as Through | undefined
    const eye = _eye.setFromMatrixPosition(from.matrixWorld)
    let cone = coneOfCamera(from)
    if (through?.ends) cone = narrow(cone, eye, ...through.ends) ?? cone
    const rooms = roomsAt(through?.at ?? eye, litRooms)
    if (!rooms.length) return this.drawn.show(null)
    this.drawn.show(new Set(rooms.flatMap((r) => [...roomsInView(eye, r, cone, doorways, litRooms)])))
  }
  /** Pictures of a new scene still to be taken with all of it. */
  private unseen = 2

  /** Every fixture's light in the scene. */
  private get lights() {
    const known = (this.content?.userData ?? {}) as { lights?: VirtualLight[]; lightHandles?: { lights: VirtualLight[] }[] }
    return (known.lights ??= (known.lightHandles ?? []).flatMap((h) => h.lights))
  }

  /** All that light comes from in the scene, and where it gets through, to tell whether an edit changed any of it. */
  private litBy(): string {
    const { litRooms = [], doorways = [] } = this.content!.userData as { litRooms?: LitRoom[]; doorways?: Doorway[] }
    const lamps = this.lights.map((v) => {
      const { at, way, axis, half, breadth } = placeOf(v)
      return [v.kind, v.room, v.base, v.intensity, v.color.getHex(), v.angle, v.penumbra, v.size, v.reach, v.clear, half, breadth, ...[at, way, axis].flatMap((p) => p.toArray().map((x) => Math.round(x * 1e4)))]
    })
    const ways = doorways.map((d) => [d.rooms, d.a, d.b, d.bottom, d.top, openness(d)])
    return JSON.stringify([lamps, ways, litRooms, this.day, !!this.inside, this.roofs.length, this.sunAt.toArray(), this.sun.target.position.toArray()])
  }
  private litAs = ''

  /** The scene's lamps, and the ways between its rooms (`same`: just as they were in the last one). */
  private setLamps(same = false) {
    if (!this.content) return
    const { litRooms = [], doorways = [] } = this.content.userData as { litRooms?: LitRoom[]; doorways?: Doorway[] }
    this.lamps.set(this.lights, litRooms, doorways, this.q.lampMap, same)
    const sight = sightLines(doorways)
    const seen = new Map<string, Set<string>>()
    this.copy.sight = (room) => seen.get(room) ?? seen.set(room, sight(room)).get(room)!
    this.relight()
  }

  /** The lamps, the sun and the sky as they are now. */
  private relight() {
    this.setDaylight()
    this.copy.relight()
  }

  /** The lamps, and what daylight comes in: at the top too, with no roof on (from outside, or with the ceilings hidden). */
  private setDaylight() {
    this.lamps.update(this.sun.intensity + skylight(this.day), !this.inside || !this.roofs.length)
    this.tinted.copy(this.lamps.tint)
  }

  /** Parts of the built scene were shown or hidden. */
  partsShown() {
    this.drawn?.refresh()
    for (const m of this.late) m.visible = false
  }

  /** A door, a curtain or a blind has come to rest somewhere else: the light through it. */
  partsMoved() {
    this.drawn?.face()
    this.copy.moved()
    this.lightChanged()
  }

  /** Doors, curtains or blinds on the move, these: the shadows round them. */
  partsMoving(parts: THREE.Object3D[]) {
    this.drawn?.face()
    this.sun.shadow.needsUpdate = true
    // (And through a door, more or less of the light next door.)
    this.setDaylight()
    this.lamps.moved(parts.map((p) => new THREE.Vector3().setFromMatrixPosition(p.matrixWorld)))
    this.film.restart()
  }

  /** Show these of the built scene's meshes as selected (none: nothing; see outline). `anew`: they've just been picked. */
  highlight(meshes: THREE.Mesh[], anew = false) {
    this.outline.set(meshes, anew)
  }

  private setRooms() {
    if (!this.content) return
    const { litRooms = [], doorways = [] } = this.content.userData as { litRooms?: LitRoom[]; doorways?: Doorway[] }
    const beside = besides(litRooms, doorways)
    this.light.setRooms(litRooms, this.box, this.canProbe ? this.q.probes : 0, this.q.env, beside)
    this.lamps.setBesides(beside)
    this.setAmbient()
  }

  /** The time of day (0 at night … 1 by day): then say the light changed. */
  setDay(day: number) {
    this.day = THREE.MathUtils.clamp(day, 0, 1)
    this.sky.set(this.day, this.sunAt)
    this.film.day = this.day
    this.sun.intensity = SUNLIGHT * this.day * this.day
    this.sun.color.set('#ff9d57').lerp(new THREE.Color('#fff3e2'), THREE.MathUtils.smoothstep(this.day, 0.15, 0.8))
    this.frost()
    this.setAmbient()
  }

  /** The scene's frosted glass, as bright as the sky behind it: white by day, warm as the sun goes down, dark by night. */
  private frost() {
    for (const m of this.frosted) {
      m.emissive.copy(FROSTED.night).lerp(FROSTED.dusk, THREE.MathUtils.smoothstep(this.day, 0, 0.3))
      m.emissive.lerp(FROSTED.day, THREE.MathUtils.smoothstep(this.day, 0.25, 0.85))
      m.emissiveIntensity = SKY_SEEN * FROSTED_LETS
    }
  }
  private frosted = new Set<THREE.MeshStandardMaterial>()

  /** What color the light is here, for the picture to be balanced to: the lamps' that are on, and the daylight. */
  private balance(filled = this.filled()) {
    // From outside, by day, it's the daylight's; in a room, that of the lamps in the rooms seen too, by how much is seen of
    // each. (Not by the room it's in: a lit one looked into from a dark one would turn color at its door.)
    const sum = new THREE.Vector3(1, 1, 1).multiplyScalar(0.02 + 3.2 * this.day)
    for (const v of this.lights) {
      const part = v.intensity <= 0 ? 0 : filled ? (filled.get(v.room ?? null) ?? 0) : this.day < 0.3 ? 1 : 0
      if (part) sum.addScaledVector(_color.set(v.color.r, v.color.g, v.color.b), (v.kind === 'rect' ? 0.4 : 0.6) * part)
    }
    const used = THREE.MathUtils.lerp(ADAPTED.night, ADAPTED.day, this.day)
    this.film.lean = this.inside ? 0.4 * this.day : 0.15
    const l = 0.2126 * sum.x + 0.7152 * sum.y + 0.0722 * sum.z
    const k = (c: number) => Math.pow(l / Math.max(c, l * 0.15), used)
    this.film.white.set(k(sum.x), k(sum.y), k(sum.z))
    // Drawn straight to the screen, the lamps are turned instead.
    if (this.q.film) this.lamps.tint.setRGB(1, 1, 1)
    else this.lamps.tint.setRGB(this.film.white.x, this.film.white.y, this.film.white.z)
  }

  /** How much of the picture each room fills (null: seen from outside, or above). */
  private filled() {
    if (!this.inside || !this.content) return null
    this.camera.updateMatrixWorld()
    return filledBy(this.camera.position, waysAcross(this.camera), this.inside, (this.content.userData.doorways ?? []) as Doorway[])
  }

  /** The camera moved: its colors are balanced to what's in front of it now. */
  private adapt() {
    const filled = this.filled()
    const to = filled ? [...filled].map(([room, part]) => `${room} ${part.toFixed(2)}`).sort().join() : ''
    if (to === this.adaptedTo) return
    this.adaptedTo = to
    this.balance(filled)
    // (Drawn straight to the screen, the lamps are turned: only when it shows.)
    const [a, b] = [this.lamps.tint, this.tinted]
    if (!this.q.film && Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b) > 0.03) this.relight()
  }
  private adaptedTo: string | null = null
  /** The lamps' colors as they were last turned. */
  private tinted = new THREE.Color(1, 1, 1)

  /** Light from all round that isn't followed: all of it without light probes; with them, over a home seen from above. */
  private setAmbient() {
    this.hemi.intensity = !this.light.on ? 0.01 + 2 * this.day : this.inside ? 0 : skylight(this.day)
  }

  /** The room the camera's in (null: outside, or above it). */
  setPlace(inside: string | null) {
    if (inside === this.inside && this.placed) return
    this.placed = true
    const crossed = !inside !== !this.inside
    this.inside = inside
    if (crossed) {
      this.roof()
      this.partsShown()
      if (this.drawn) this.drawn.depthFirst = !!inside
      this.setAmbient()
      this.shadowsDirty()
      this.light.setFocus(inside)
      this.relight()
      this.light.invalidate(this.lamps.left())
      this.film.restart(true)
    } else this.light.setFocus(inside)
    this.adaptedTo = null
    this.adapt()
  }
  private placed = false

  /** The roofs over the rooms: none, with the ceilings hidden. */
  private get roofs() {
    return (this.content?.userData.roofs ?? []) as THREE.Mesh[]
  }

  /** Under its roof, the sun comes in only at the windows; seen from above, it's open. (A new scene's is off, as it's built.) */
  private roof() {
    for (const roof of this.roofs) roof.visible = roof.castShadow = !!this.inside
  }

  /** The lamps or the daylight changed: the light in the rooms with them. */
  lightChanged() {
    this.balance()
    this.drawn?.sync()
    this.relight()
    this.light.invalidate(this.lamps.left())
    this.film.relit()
  }

  /** Something moved (a door, a new scene): shadows are drawn again. */
  shadowsDirty() {
    this.sun.shadow.needsUpdate = true
    this.lamps.moved()
    this.film.restart()
  }

  /** Draw the shadows that need it, from what throws them: the sun's, and the lamps' (`most` of those that have one already). */
  private shadows(most = SHADOWS_A_FRAME) {
    const casters = this.drawn?.casters ?? []
    if (this.lamps.draw(this.renderer, casters, most, this.camera.position)) this.film.restart()
    // (By night it throws none, but there has to be a map all the same: see `noShadows`.)
    if (!this.sun.shadow.needsUpdate || (this.sun.intensity <= 0.01 && this.sun.shadow.map)) return
    // (Shared with the scene that's seen, which stays the one they're children of.)
    this.casting.children = [this.sun, this.sun.target, ...casters]
    const r = this.renderer
    r.shadowMap.needsUpdate = true
    r.setRenderTarget(this.dot)
    r.render(this.casting, this.nowhere)
    r.setRenderTarget(null)
  }

  /** For the `n`th frame of a still picture: the sun and the lamps a hair to the side (0: where they are). */
  private jitter(n: number, u: number, v: number) {
    const back = n === 0
    this.lamps.turn(back ? null : { u, v })
    // (Its shadow stays as it was drawn last: it's no more out than the sun is wide.)
    if (back || this.sun.intensity <= 0.01 || (n - 1) % Math.max(1, Math.round(this.q.still / SUNS))) return
    const r = Math.sqrt(u) * SUN_SIZE * this.sunAt.length()
    const a = v * Math.PI * 2
    const side = new THREE.Vector3(-this.sunAt.z, 0, this.sunAt.x).normalize()
    const up = side.clone().cross(this.sunAt).normalize()
    this.sun.position.copy(this.sun.target.position).add(this.sunAt)
    this.sun.position.addScaledVector(side, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r)
    this.sun.updateMatrixWorld()
    this.sun.shadow.needsUpdate = true
    this.shadows(0)
  }

  /** More to do though nothing moves: light still bouncing, or a still picture being refined. */
  get busy() {
    return this.preparing || this.light.busy || this.film.developing || this.wondering || this.lamps.due || this.outline.moving
  }

  /** There's something to show, at least of the simplified copy. */
  get showing() {
    return !this.preparing || (this.copy.ready && this.light.lit)
  }

  /** Draw a frame. `moved`: the camera or something in the scene did, since the last. */
  frame(moved: boolean, moving: boolean, dt: number) {
    this.clock.read()
    this.shadows()
    this.copy.daylight()
    // As many probes as the chip has time for.
    const how = moving && !this.preparing ? 'moving' : 'still'
    const each = this.clock.of('probe', 2) ?? 2
    const probes = Math.max(1, Math.min(MOST_PROBES[how], Math.floor(BOUNCE_MS[how] / each)))
    const effort = this.preparing && !this.showing ? BLANK : { ms: BOUNCE_MS[how], probes }
    const lit = this.light.step({ ...effort, moving: moving || this.preparing })
    // Its shaders aren't ready: the simplified copy, once there's light in it.
    if (this.preparing) {
      if (this.copy.ready) this.film.render(false, dt, this.copy.scene)
      // Everything that takes has been drawn with once (it's covered until there's light in it): now the big ones.
      if (this.copy.ready && this.first === 'next') this.start()
      return
    }
    // While its light's still settling, a picture isn't blended with the last.
    const still = !moved && !lit
    if (this.wondering) this.wondered++
    this.clock.time(this.frameName, 1, () => this.draw(still, dt, moving))
    this.outline.render(this.renderer, this.camera, this.film.depth, moved || moving, dt)
    // (Where the chip can be asked it costs nothing, and it's asked every time: it may have been dozing the last.)
    if (still && this.setting === 'auto' && !this.next && this.light.settled && (this.clock.works || this.timedFor !== this.tier)) {
      const ms = this.clock.works ? this.clock.of('frame 1', 12) : this.time()
      if (ms === null) return
      this.timedFor = this.tier
      if (this.governor.timed(ms)) this.setTier(this.governor.tier)
    }
  }

  /** Whether there's room for a better quality isn't known yet: a few more frames will tell (or nothing will). */
  private get wondering() {
    return this.wondered < 120 && this.setting === 'auto' && !this.next && this.timedFor !== this.tier && this.governor.couldRise && this.light.settled
  }

  private draw(still: boolean, dt: number, moving = false) {
    if (!still) this.adapt()
    // What's in a mirror is hardly looked at closely while everything moves.
    const part = (moving ? 0.5 : 0.75) * (this.q.film ? 1 : 0.7)
    if (!still) this.mirrors.update(this.film.drawnSize(new THREE.Vector2()).multiplyScalar(part).floor())
    this.film.render(still, dt)
  }

  /** How long the graphics chip takes over a whole frame (ms), where it can't be asked (see ChipClock): drawn twice, waiting for each. */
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

  /**
   * The camera's moving, and this frame took this long. Too slow: it's drawn at less of its resolution till the camera
   * stops, back up as soon as there's room for it; and if that's not enough, at a lower quality from then on.
   */
  moved(ms: number) {
    if (this.preparing) return
    const e = this.easing
    // (One long frame is something else on the page, not a slow device.)
    e.ms = e.ms * 0.85 + Math.min(ms, 60) * 0.15
    const chip = this.clock.of(this.frameName)
    const most = e.level === PARTS.length - 1
    if (e.ms > SLOW) {
      // Fewer pixels only help where it's the graphics chip that's slow.
      if (!most && (chip === null || chip > e.ms * 0.5)) this.setLevel(e.level + 1)
    } else if (e.level && chip !== null) {
      e.room = chip * (PARTS[e.level - 1] / PARTS[e.level]) ** 2 < ROOMY ? e.room + 1 : 0
      if (e.room > 40) this.setLevel(e.level - 1)
    }
    if (this.setting !== 'auto' || this.next) return
    if (this.governor.moved(ms, most, () => chip ?? this.time())) this.setTier(this.governor.tier)
  }
  private easing = { level: 0, ms: 16, room: 0 }
  private wondered = 0

  private setLevel(level: number) {
    this.easing = { level, ms: 16, room: 0 }
    this.clock.forget(`frame ${PARTS[level]}`)
  }

  /** Draw at the resolution that's smooth here while moving, or all of it when still. True if that's a change. */
  ease(moving: boolean) {
    return this.setRatio(moving ? PARTS[this.easing.level] : 1)
  }

  private get frameName() {
    return `frame ${this.film.scale}`
  }

  /** A finished picture at once, for a snapshot: all its light, and every frame of it blended. */
  still() {
    this.shadows(Infinity)
    this.copy.daylight()
    this.light.finish()
    this.film.scale = 1
    this.film.restart(true)
    this.mirrors.update(this.film.drawnSize(new THREE.Vector2()).multiplyScalar(0.75).floor())
    for (let i = 0; i < Math.max(1, this.q.still); i++) this.film.render(true, 1)
  }

  dispose() {
    this.asked++
    this.film.dispose()
    this.outline.dispose()
    this.light.dispose()
    this.copy.dispose()
    this.drawn?.dispose()
    this.dot.dispose()
    this.mirrors.dispose()
    this.lamps.dispose()
    this.sky.dispose()
  }
}

/** One of three.js's shaders. */
interface Program {
  id?: number
  /** Materials drawn with it: three.js throws it away when there are none. */
  usedTimes?: number
  isReady?: () => boolean
  getUniforms?: () => unknown
  getAttributes?: () => unknown
}

/** A shader that's been made ready (or that can't be told: then it's taken to be). */
const isReady = (p: unknown) => (p as Program).isReady?.() ?? true

/** The shader a material's drawn with now, as three.js keeps it. */
function programOf(renderer: THREE.WebGLRenderer, m: THREE.Material): Program | undefined {
  const kept = (renderer as unknown as { properties?: { get: (o: object) => { currentProgram?: Program } } }).properties
  return kept?.get(m).currentProgram
}

/** How far eyes get used to the color of the light (1: altogether, so every light looks white): less of an evening, so warm lamps look it. */
const ADAPTED = { day: 0.76, night: 0.5 }
/** The sun's strength by day, and the sky's: the light it gives, and (less, as a camera would hold it) as it's seen. */
const SUNLIGHT = 13
const SKY_LIGHT = 7
/** The light from all over the sky, by the time of day: next to none by night. */
const skylight = (day: number) => 0.008 + 0.85 * day
const SKY_SEEN = 1.5
/** How much of the daylight on it frosted glass lets through. */
const FROSTED_LETS = 0.7
/** And its color, by the time of day. */
const FROSTED = { night: new THREE.Color(0.005, 0.006, 0.009), dusk: new THREE.Color(0.42, 0.27, 0.24), day: new THREE.Color(1, 1, 1) }
