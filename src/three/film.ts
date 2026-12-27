/**
 * The live view's picture, developed the way a camera's is: the scene drawn in real brightnesses, contact shadows where
 * things meet, a little glow round lamps, then exposed for the room (as an eye gets used to it) and printed with a
 * film's soft highlights. Held still, frame after frame is blended in, each with the camera and the lamps moved a
 * hair: edges come out smooth, and shadows as soft as the lamps are big.
 */
import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { Contact } from './contact'
import type { Quality } from './quality'

const vertexShader = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }'

/** The scene, darkened where light from all round can't get; added to the frames before it (`weight`). */
const joinShader = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tScene;
uniform sampler2D tAO;
uniform highp sampler2D tDepth;
uniform vec2 range;
uniform float ao;
uniform float weight;
// The shade here, from the four nearest worked out, minding which are of the same thing.
float shade() {
  float d = texture2D(tDepth, vUv).r;
  float z = range.x * range.y / (range.y - d * (range.y - range.x));
  vec2 n = vec2(textureSize(tAO, 0));
  vec2 p = vUv * n - 0.5;
  vec2 f = fract(p);
  ivec2 i = ivec2(floor(p));
  float sum = 0.0; float all = 0.0;
  for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) {
    vec2 s = texelFetch(tAO, clamp(i + ivec2(x, y), ivec2(0), ivec2(n) - 1), 0).rg;
    float w = (x == 0 ? 1.0 - f.x : f.x) * (y == 0 ? 1.0 - f.y : f.y) + 0.002;
    w *= exp(-abs(s.g - z) / (z * 0.01 + 0.004)) + 1e-5;
    sum += s.r * w; all += w;
  }
  return sum / all;
}
void main() {
  vec4 c = texture2D(tScene, vUv);
  // Nothing over-bright enough to sparkle.
  c.rgb = min(c.rgb, vec3(24.0));
  if (ao > 0.0) {
    float a = mix(1.0, shade(), ao);
    float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
    // Lit straight by a lamp or the sun, a spot's hardly darker for what's near it; and what's near passes on its color.
    a = mix(a, 1.0, smoothstep(0.8, 5.0, l) * 0.8);
    vec3 tint = c.rgb / max(max(c.r, max(c.g, c.b)), 1e-4);
    c.rgb *= mix(vec3(a), pow(vec3(a), mix(vec3(1.35), vec3(0.85), tint)), 0.6);
  }
  gl_FragColor = vec4(c.rgb, weight);
}`

const printShader = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tScene;
uniform sampler2D tGlow;
uniform float glow;
uniform float exposure;
uniform vec3 white;
uniform vec2 size;
${'' /* The film's response: Khronos neutral's true colors, with a softer shoulder and a little toe. */}
vec3 develop(vec3 c) {
  const float start = 0.62;
  const float desat = 0.12;
  float lo = min(c.r, min(c.g, c.b));
  float offset = lo < 0.08 ? lo - 6.25 * lo * lo : 0.04;
  c -= offset * 0.85;
  float peak = max(c.r, max(c.g, c.b));
  if (peak < start) return c;
  const float d = 1.0 - start;
  float p = 1.0 - d * d / (peak + d - start);
  c *= p / peak;
  float g = 1.0 - 1.0 / (desat * (peak - p) + 1.0);
  return mix(c, vec3(p), g);
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec3 c = texture2D(tScene, vUv).rgb;
  if (glow > 0.0) c += texture2D(tGlow, vUv).rgb * glow;
  c *= exposure * white;
  // A lens lets a little less through at its edges.
  vec2 q = (vUv - 0.5) * vec2(min(size.x / size.y, 1.6), 1.0);
  c *= 1.0 - 0.1 * smoothstep(0.3, 1.0, dot(q, q) * 1.6);
  // A little more contrast round the middle tones, as film has.
  c *= pow(max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 1e-4) / 0.2, 0.14);
  gl_FragColor = sRGBTransferOETF(vec4(max(develop(c), 0.0), 1.0));
  // Soft gradients without bands.
  gl_FragColor.rgb += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
}`

/** How bright each spot of the picture is, on a tiny grid, for the exposure. */
const meterShader = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tScene;
void main() {
  float sum = 0.0;
  vec3 tint = vec3(0.0);
  for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) {
    vec3 c = clamp(texture2D(tScene, vUv + (vec2(x, y) - 1.5) / 4.0 / ${16}.0).rgb, 0.00001, 64.0);
    sum += log2(clamp(dot(c, vec3(0.2126, 0.7152, 0.0722)), 0.0005, 32.0));
    tint += c / (c.r + c.g + c.b);
  }
  // Its color, and how bright.
  gl_FragColor = vec4(tint / 16.0, (sum / 16.0 + 11.0) / 16.0);
}`

const METER = 16
/** A picture's middle brightness as exposed, and how far exposure goes toward it (a dim room stays a little dim). */
const MIDDLE = 0.4
const ADAPT = 0.9
/** How far eyes get used to the dark: past this, what's dark looks dark. */
const DARKEST = 6

/** Spread evenly, however many are taken (a Halton sequence). */
function spread(i: number, base: number) {
  let f = 1
  let r = 0
  for (let n = i; n > 0; n = Math.floor(n / base)) {
    f /= base
    r += f * (n % base)
  }
  return r
}

/** What a picture of one size is made in. */
interface Rig {
  raw: THREE.WebGLRenderTarget
  sum: THREE.WebGLRenderTarget
  contact: Contact | null
  bloom: UnrealBloomPass | null
}

export class Film {
  private renderer: THREE.WebGLRenderer
  private scene: THREE.Scene
  private camera: THREE.PerspectiveCamera
  private q: Quality
  /** One for each part of the full size it's been drawn at, kept so going from one to another makes nothing new. */
  private rigs = new Map<number, Rig>()
  /** Drawn at this much of the screen's size each way (less while moving, on a slow device). */
  scale = 1
  private scaled = 1
  private meterTarget = new THREE.WebGLRenderTarget(METER, METER, { depthBuffer: false })
  private quad = new FullScreenQuad()
  private join: THREE.ShaderMaterial
  private print: THREE.ShaderMaterial
  private meterMat: THREE.ShaderMaterial
  private size = new THREE.Vector2()
  /** What the exposure's taken from, where there's no picture of the scene but the screen's. */
  private small: THREE.WebGLRenderTarget | null = null
  /** Frames blended so far. */
  private frames = 0
  private metering = false
  private meteredAt = 0
  private asked = 0
  /** Exposure now, and where it's going. */
  exposure = 1
  private aim = 1
  /** How bright it is out (0 … 1): an evening's pictures are kept a little darker than a day's. */
  day = 1
  private first = true
  /** What the light's color is taken out by, as an eye (or a camera) does: a room lit warm is seen a little warm. It gets there in a moment. */
  readonly white = new THREE.Vector3(1, 1, 1)
  private whiteNow = new THREE.Vector3(1, 1, 1)
  /** How much of the color a whole picture leans to is taken out of it. */
  lean = 0.4
  private cast = new THREE.Vector3(1, 1, 1)
  private castNow = new THREE.Vector3(1, 1, 1)
  /** Move the lamps and the sun a hair for the `n`th frame of a still picture (0 … 1 each way), or back where they are (0). */
  jitter: (n: number, u: number, v: number) => void = () => {}

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, q: Quality) {
    this.renderer = renderer
    this.scene = scene
    this.camera = camera
    this.q = q
    const plain = { vertexShader, depthTest: false, depthWrite: false }
    this.join = new THREE.ShaderMaterial({
      ...plain,
      fragmentShader: joinShader,
      uniforms: { tScene: { value: null }, tAO: { value: null }, tDepth: { value: null }, range: { value: new THREE.Vector2() }, ao: { value: 0 }, weight: { value: 1 } },
      transparent: true,
    })
    this.print = new THREE.ShaderMaterial({
      ...plain,
      fragmentShader: printShader,
      uniforms: { tScene: { value: null }, tGlow: { value: null }, glow: { value: 0 }, exposure: { value: 1 }, white: { value: new THREE.Vector3(1, 1, 1) }, size: { value: new THREE.Vector2(1, 1) } },
      toneMapped: false,
    })
    this.meterMat = new THREE.ShaderMaterial({ ...plain, fragmentShader: meterShader, uniforms: { tScene: { value: null } } })
  }

  setQuality(q: Quality) {
    this.q = q
    this.release()
  }

  /** The light changed: how bright it is now is seen to at once. */
  relit() {
    this.meteredAt = 0
    this.restart()
  }

  /** The scene changed: a still picture starts over. `cut`: it's another place, so the exposure jumps to suit. */
  restart(cut = false) {
    this.frames = 0
    if (cut) this.first = true
  }

  /** A still picture has more to blend in, or the exposure hasn't got there. */
  get developing() {
    return (this.q.film && this.frames < this.q.still) || Math.abs(this.exposure / this.aim - 1) > 0.01 || this.whiteNow.distanceTo(this.white) > 0.005 || this.metering
  }

  /** How big the picture's drawn now (px), before it's laid on the screen. */
  drawnSize(to: THREE.Vector2) {
    this.renderer.getDrawingBufferSize(to)
    return this.q.film ? to.multiplyScalar(this.scale).floor() : to
  }

  /** How far everything in the last picture is (null: drawn straight to the screen, it isn't known). */
  get depth(): THREE.Texture | null {
    return this.q.film ? (this.rigs.get(this.scaled)?.raw.depthTexture ?? null) : null
  }

  private fit(): Rig {
    const { x, y } = this.drawnSize(this.size)
    const w = Math.max(1, x)
    const h = Math.max(1, y)
    if (this.scaled !== this.scale) this.frames = 0
    this.scaled = this.scale
    const had = this.rigs.get(this.scale)
    if (had && had.raw.width === w && had.raw.height === h) return had
    this.frames = 0
    if (had) {
      // Only its size: what's drawn with stays.
      had.raw.setSize(w, h)
      had.sum.setSize(w, h)
      had.contact?.setSize(w, h)
      had.bloom?.setSize(w / 2, h / 2)
      return had
    }
    const depthTexture = new THREE.DepthTexture(w, h)
    depthTexture.type = THREE.UnsignedIntType
    const rig: Rig = {
      raw: new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: this.q.msaa, depthTexture }),
      sum: new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false }),
      contact: this.q.ao > 0 ? new Contact(this.q.ao, this.q.aoSamples) : null,
      bloom: this.q.bloom ? new UnrealBloomPass(new THREE.Vector2(w / 2, h / 2), 1, 0.55, 1.6) : null,
    }
    rig.contact?.setSize(w, h)
    rig.bloom?.setSize(w / 2, h / 2)
    this.rigs.set(this.scale, rig)
    return rig
  }

  private release() {
    for (const r of this.rigs.values()) {
      r.raw.depthTexture?.dispose()
      r.raw.dispose()
      r.sum.dispose()
      r.contact?.dispose()
      r.bloom?.dispose()
    }
    this.rigs.clear()
    this.frames = 0
  }

  /**
   * Draw the view. `still`: nothing's moved since the last frame, so this one's blended into it. `dt`: seconds since the
   * last (for the exposure to follow). `scene`: to draw in place of the view's own. Draws to the screen.
   */
  render(still: boolean, dt: number, scene: THREE.Scene = this.scene) {
    const r = this.renderer
    if (!this.q.film) {
      // Straight to the screen, exposed from a tiny picture of it taken every so often.
      if (this.first || (!this.metering && performance.now() - this.meteredAt > 350)) {
        this.small ??= new THREE.WebGLRenderTarget(96, 60, { type: THREE.HalfFloatType })
        r.setRenderTarget(this.small)
        r.render(scene, this.camera)
        this.meter(this.small.texture)
      }
      this.follow(dt)
      r.toneMappingExposure = this.exposure
      r.setRenderTarget(null)
      r.render(scene, this.camera)
      return
    }
    const { raw, sum, contact, bloom } = this.fit()
    if (!still) this.frames = 0
    const blend = this.frames < Math.max(1, this.q.still)
    if (blend) {
      const n = this.frames
      const e = this.camera.projectionMatrix.elements
      const was = [e[8], e[9]]
      if (n > 0) {
        e[8] += ((spread(n, 2) - 0.5) * 2) / raw.width
        e[9] += ((spread(n, 3) - 0.5) * 2) / raw.height
        this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert()
        this.jitter(n, spread(n, 5), spread(n, 7))
      }
      r.setRenderTarget(raw)
      r.render(scene, this.camera)
      contact?.render(r, this.camera, raw.depthTexture!, n)
      if (n > 0) {
        e[8] = was[0]
        e[9] = was[1]
        this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert()
        this.jitter(0, 0, 0)
      }
      const j = this.join
      j.uniforms.tScene.value = raw.texture
      j.uniforms.tAO.value = contact?.texture ?? null
      j.uniforms.tDepth.value = raw.depthTexture
      j.uniforms.range.value.set(this.camera.near, this.camera.far)
      j.uniforms.ao.value = contact ? 1 : 0
      j.uniforms.weight.value = 1 / (n + 1)
      this.pass(j, sum, false)
      this.frames++
    }
    this.meter(sum.texture)
    this.follow(dt)
    const p = this.print
    ;(p.uniforms.white.value as THREE.Vector3).copy(this.whiteNow).multiply(this.castNow)
    p.uniforms.tScene.value = sum.texture
    p.uniforms.size.value.copy(this.size)
    p.uniforms.exposure.value = this.exposure
    if (bloom) {
      this.glow(bloom, sum)
      p.uniforms.tGlow.value = (bloom as unknown as { renderTargetsHorizontal: THREE.WebGLRenderTarget[] }).renderTargetsHorizontal[0].texture
      p.uniforms.glow.value = 0.04
    } else p.uniforms.glow.value = 0
    this.pass(p, null)
  }

  /** The glow round what's very bright, left in the bloom's own target (none of it's added to the frames blended). */
  private glow(bloom: UnrealBloomPass, sum: THREE.WebGLRenderTarget) {
    const b = bloom as unknown as { copyUniforms: { opacity: { value: number } } } & UnrealBloomPass
    b.copyUniforms.opacity.value = 0
    // Very bright as the picture's exposed.
    b.threshold = 2.4 / this.exposure
    const auto = this.renderer.autoClear
    b.render(this.renderer, sum, sum, 0, false)
    this.renderer.autoClear = auto
  }

  private pass(material: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null, clear = true) {
    const r = this.renderer
    const auto = r.autoClear
    r.autoClear = clear
    r.setRenderTarget(to)
    this.quad.material = material
    this.quad.render(r)
    r.setRenderTarget(null)
    r.autoClear = auto
  }

  private expose(data: Uint8Array) {
    const spots: { l: number; c: number[] }[] = []
    for (let i = 0; i < data.length; i += 4) spots.push({ l: (data[i + 3] / 255) * 16 - 11, c: [data[i] / 255, data[i + 1] / 255, data[i + 2] / 255] })
    // Not the darkest corners, nor the lamps and the sky in the window.
    spots.sort((a, b) => a.l - b.l)
    const mid = spots.slice(Math.floor(spots.length * 0.15), Math.ceil(spots.length * 0.78))
    const mean = (of: (s: (typeof mid)[number]) => number) => mid.reduce((s, x) => s + of(x), 0) / mid.length
    const bright = Math.pow(2, mean((s) => s.l))
    const wanted = Math.pow((MIDDLE * (0.72 + 0.28 * this.day)) / bright, ADAPT)
    this.aim = Math.max(0.12, wanted / Math.hypot(1, wanted / DARKEST))
    // What color the whole picture leans to (a wooden floor's glow on white walls), partly taken out.
    const [r, g, b] = [0, 1, 2].map((k) => Math.pow(1 / 3 / Math.max(0.12, mean((s) => s.c[k])), this.lean))
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b
    this.cast.set(r / l, g / l, b / l)
  }

  /** The exposure follows in about half a second; sooner to more light than to less, as eyes do. */
  private follow(dt: number) {
    const k = 1 - Math.exp(-dt * (this.aim < this.exposure ? 12 : 5))
    this.exposure *= Math.pow(this.aim / this.exposure, k)
    this.castNow.lerp(this.cast, k)
    // (Slower than the brightness: a color that turns quickly is seen turning.)
    this.whiteNow.lerp(this.white, 1 - Math.exp(-dt * 2.5))
  }

  /** See how bright the picture is, every so often, without waiting for it. */
  private meter(picture: THREE.Texture) {
    const now = performance.now()
    if (!this.first && (this.metering || now - this.meteredAt < 200)) return
    this.meteredAt = now
    this.meterMat.uniforms.tScene.value = picture
    this.pass(this.meterMat, this.meterTarget)
    const data = new Uint8Array(METER * METER * 4)
    if (this.first) {
      // The first of a place: exposed right at once.
      this.renderer.readRenderTargetPixels(this.meterTarget, 0, 0, METER, METER, data)
      this.expose(data)
      this.exposure = this.aim
      this.castNow.copy(this.cast)
      this.whiteNow.copy(this.white)
      this.first = false
      // One asked for before is of another place.
      this.asked++
      return
    }
    this.metering = true
    const asked = ++this.asked
    this.renderer
      .readRenderTargetPixelsAsync(this.meterTarget, 0, 0, METER, METER, data)
      .then(() => asked === this.asked && this.expose(data))
      .catch(() => {})
      .finally(() => (this.metering = false))
  }

  dispose() {
    this.release()
    this.meterTarget.dispose()
    this.small?.dispose()
    this.quad.dispose()
    this.join.dispose()
    this.print.dispose()
    this.meterMat.dispose()
  }
}
