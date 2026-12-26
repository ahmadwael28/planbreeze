/**
 * How much the live 3D view draws, matched to what the device can really do: not whether it's a phone or a computer (a
 * good tablet beats many laptops), but how long its graphics chip takes over the same piece of work (`benchmark`), then
 * over the plan itself (see Governor), and kept for next time.
 */
import * as THREE from 'three'

export type Tier = 'light' | 'balanced' | 'high' | 'ultra'
/** What the user picks: a tier, or whatever suits the device. */
export type QualitySetting = 'auto' | Tier

export interface Quality {
  /** Drawn through the picture pipeline (contact shadows, glow, film-like light); or straight to the screen. */
  film: boolean
  /** Contact shadows: at this much of the view's resolution (0: none), with this many samples. */
  ao: number
  aoSamples: number
  bloom: boolean
  /** Samples a pixel for smooth edges. */
  msaa: number
  /** At most this many pixels to one of the page's, and a view of this many megapixels. */
  ratio: number
  megapixels: number
  sunMap: number
  /** How finely lamps' shadows are drawn (px across what each lights; 0: none). */
  lampMap: number
  /** Metres between light probes (0: none), and how big the picture things reflect is. */
  probes: number
  env: number
  /** Frames blended into a still view, each from a slightly different spot: smooth edges, and shadows soft as a lamp's size makes them. */
  still: number
  /**
   * Mirrors that show the room as it is (at most this many at a time). At least one: a plain one shows what's round the
   * camera, so looked at from the next room it shows that room instead of its own.
   */
  mirrors: number
}

export const TIERS: Tier[] = ['light', 'balanced', 'high', 'ultra']

export const TIER_NAMES: Record<Tier, string> = { light: 'Basic', balanced: 'Balanced', high: 'High', ultra: 'Ultra' }

/**
 * Those with the picture pipeline have as big a picture to reflect: shaders are made for just so big a one, so going from
 * one to another makes none again.
 */
export const QUALITY: Record<Tier, Quality> = {
  light: { film: false, ao: 0, aoSamples: 0, bloom: false, msaa: 4, ratio: 1.5, megapixels: 1.6, sunMap: 1024, lampMap: 0, probes: 1.7, env: 64, still: 0, mirrors: 1 },
  balanced: { film: true, ao: 0.5, aoSamples: 8, bloom: true, msaa: 4, ratio: 2, megapixels: 2.4, sunMap: 2048, lampMap: 256, probes: 1.3, env: 256, still: 16, mirrors: 1 },
  high: { film: true, ao: 0.5, aoSamples: 16, bloom: true, msaa: 4, ratio: 2, megapixels: 4.5, sunMap: 2048, lampMap: 512, probes: 1.05, env: 256, still: 32, mirrors: 1 },
  ultra: { film: true, ao: 1, aoSamples: 16, bloom: true, msaa: 4, ratio: 3, megapixels: 9, sunMap: 4096, lampMap: 512, probes: 0.8, env: 256, still: 64, mirrors: 2 },
}

/** Pixels per page pixel for a view of this size (page px), at a quality. */
export function ratioFor(q: Quality, width: number, height: number, device = window.devicePixelRatio) {
  const fits = Math.sqrt((q.megapixels * 1e6) / Math.max(1, width * height))
  return Math.max(0.75, Math.min(device, q.ratio, fits))
}

/** (A new one whenever drawing gets much cheaper or dearer: what was found before says nothing any more.) */
const KEY = 'planbreeze.gpu2'

interface Known {
  gpu: string
  /** Work done per ms (see benchmark). */
  score: number
  /** The tier found to run well here, once a plan's been moved around in. */
  tier?: Tier
}

function gpuName(renderer: THREE.WebGLRenderer) {
  const gl = renderer.getContext()
  const info = gl.getExtension('WEBGL_debug_renderer_info')
  return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
}

function known(gpu: string): Known | null {
  try {
    const k = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Known | null
    return k && k.gpu === gpu && k.score > 0 ? k : null
  } catch {
    return null
  }
}

function remember(k: Known) {
  try {
    localStorage.setItem(KEY, JSON.stringify(k))
  } catch {
    // Not kept: measured again next time.
  }
}

/**
 * How fast the graphics chip is: millions of texture reads (with the sums that go with them) a millisecond, drawing the
 * kind of picture the view's made of. Takes a tenth of a second or two.
 */
function measure(renderer: THREE.WebGLRenderer): number {
  const SIZE = 320
  const READS = 48
  const target = new THREE.WebGLRenderTarget(SIZE, SIZE, { type: THREE.HalfFloatType, depthBuffer: false })
  const noise = new Uint8Array(256 * 256 * 4)
  for (let i = 0; i < noise.length; i++) noise[i] = (i * 2654435761) >>> 24
  const tex = new THREE.DataTexture(noise, 256, 256)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.minFilter = tex.magFilter = THREE.LinearFilter
  tex.needsUpdate = true
  const material = new THREE.ShaderMaterial({
    uniforms: { t: { value: tex }, k: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `varying vec2 vUv; uniform sampler2D t; uniform float k;
void main() {
  vec3 sum = vec3(0.0);
  vec2 p = vUv + k;
  for (int i = 0; i < ${READS}; i++) {
    vec4 c = texture2D(t, p);
    vec3 n = normalize(c.xyz - 0.5);
    float d = max(dot(n, normalize(vec3(p, 1.0))), 0.0);
    sum += c.rgb * d + pow(d, 5.0) * 0.1;
    p = p * 1.07 + c.xy * 0.03;
  }
  gl_FragColor = vec4(sum / ${READS}.0, 1.0);
}`,
    depthTest: false,
    depthWrite: false,
  })
  const scene = new THREE.Scene()
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material)
  quad.frustumCulled = false
  scene.add(quad)
  const camera = new THREE.Camera()
  const pixel = new Uint16Array(4)
  const was = renderer.getRenderTarget()
  // Reading a pixel back waits for the drawing to be done.
  const run = (times: number) => {
    const t0 = performance.now()
    renderer.setRenderTarget(target)
    for (let i = 0; i < times; i++) {
      material.uniforms.k.value = i * 0.013
      renderer.render(scene, camera)
    }
    renderer.readRenderTargetPixels(target, 0, 0, 1, 1, pixel)
    return performance.now() - t0
  }
  run(1) // compiled, and the chip woken up
  let times = 1
  let ms = run(times)
  while (ms < 14 && times < 1024) {
    times *= 2
    ms = run(times)
  }
  // An idle chip takes a moment to come up to speed: what counts is how fast it gets.
  const until = performance.now() + 100
  while (performance.now() < until) ms = Math.min(ms, run(times))
  renderer.setRenderTarget(was)
  target.dispose()
  tex.dispose()
  material.dispose()
  quad.geometry.dispose()
  return (SIZE * SIZE * READS * times) / 1e6 / Math.max(0.5, ms)
}

/** The tier to start at on this device: as found last time, or by a quick measurement. */
export function benchmark(renderer: THREE.WebGLRenderer): { tier: Tier; score: number; found: boolean } {
  const gpu = gpuName(renderer)
  const k = known(gpu) ?? { gpu, score: 0 }
  if (k.tier) return { tier: k.tier, score: k.score, found: true }
  // Something else may have kept it busy, or asleep, the last time: only ever faster than it was found.
  if (tierFor(k.score) !== 'ultra') remember(Object.assign(k, { score: Math.max(k.score, measure(renderer)) }))
  return { tier: tierFor(k.score), score: k.score, found: false }
}

/** What a chip of this speed (see measure) should manage. */
export function tierFor(score: number): Tier {
  return score > 36 ? 'ultra' : score > 13 ? 'high' : score > 3.5 ? 'balanced' : 'light'
}

/** A frame's fine up to this long while moving (ms), and has room to spare under that. */
const SLOW = 26
const ROOMY = 9

/**
 * Keeps the view smooth: watches how long frames take while it's moved, and says when to go down a tier; and, from how
 * long a whole frame takes the graphics chip when it's still, when there's room to go up one. What's found is kept.
 */
export class Governor {
  tier: Tier
  private renderer: THREE.WebGLRenderer
  private score: number
  private slowFor = 0
  /** Tiers found too slow here: not gone back up to. */
  private ceiling = TIERS.length - 1
  private smooth = 0
  /** Its tier's known from moving around a plan, not only from the measurement. */
  private found: boolean

  constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer
    const { tier, score, found } = benchmark(renderer)
    this.tier = tier
    this.score = score
    this.found = found
  }

  /** There's a tier above this one that hasn't been too slow. */
  get couldRise() {
    return TIERS.indexOf(this.tier) < this.ceiling
  }

  /** Before there's anything to draw: a chip that seemed slow, measured again now that it's awake. True if the tier went up. */
  again(): boolean {
    if (this.found || TIERS.indexOf(this.tier) >= TIERS.indexOf('high')) return false
    const was = this.tier
    const { tier, score } = benchmark(this.renderer)
    this.tier = tier
    this.score = score
    return tier !== was
  }

  private set(tier: Tier) {
    this.tier = tier
    this.found = true
    this.slowFor = 0
    this.smooth = 0
    remember({ gpu: gpuName(this.renderer), score: this.score, tier })
  }

  /**
   * A frame drawn while moving took this long; true if the tier went down. `eased`: already at a lower resolution;
   * `cost`: how long the chip really takes over a frame (a screen held to 30 a second, to save its battery, isn't slow).
   */
  moved(ms: number, eased: boolean, cost: () => number): boolean {
    this.smooth = this.smooth * 0.9 + Math.min(ms, 200) * 0.1
    this.slowFor = this.smooth > SLOW && eased ? this.slowFor + 1 : this.slowFor < 0 ? this.slowFor + 1 : Math.max(0, this.slowFor - 2)
    const i = TIERS.indexOf(this.tier)
    if (this.slowFor < 45 || i === 0) return false
    if (cost() < SLOW * 0.7) {
      this.slowFor = -600
      return false
    }
    this.ceiling = i - 1
    this.set(TIERS[i - 1])
    return true
  }

  /** A whole frame at full quality takes the chip this long (ms); true if the tier went up. */
  timed(ms: number): boolean {
    const i = TIERS.indexOf(this.tier)
    if (ms > ROOMY || i >= this.ceiling) return false
    this.set(TIERS[i + 1])
    return true
  }
}
