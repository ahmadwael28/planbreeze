/**
 * What's selected, shown by a line round it and a soft glow outside that: nothing's laid over the thing itself, so its
 * colors are seen as they are (they're often what it was selected for). It's laid on the finished picture, so no
 * reflection, light probe or snapshot has it. Behind something else, it's still there, fainter.
 *
 * Picked, it announces itself: a ring runs out from it and the glow breathes a couple of times, then rests (and then
 * nothing's drawn for it again until the view changes).
 */
import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'

const vertexShader = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }'

/** Where it is in the picture (red), and where nothing's in front of it (green). */
const shapeShader = {
  vertexShader: 'varying float far; void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); far = -p.z; gl_Position = projectionMatrix * p; }',
  fragmentShader: /* glsl */ `
varying float far;
uniform highp sampler2D tDepth;
uniform bool known;
uniform vec2 size;
uniform vec2 range; // near, far
void main() {
  float seen = 1.0;
  if (known) {
    float d = texture2D(tDepth, gl_FragCoord.xy / size).r;
    float there = range.x * range.y / (range.y - d * (range.y - range.x));
    seen = step(far, there * 1.006 + 0.012);
  }
  gl_FragColor = vec4(1.0, seen, 0.0, 1.0);
}`,
}

const blurShader = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tFrom;
uniform vec2 by;
void main() {
  vec2 sum = texture2D(tFrom, vUv).rg * 0.1964;
  sum += (texture2D(tFrom, vUv + by * 1.41).rg + texture2D(tFrom, vUv - by * 1.41).rg) * 0.2969;
  sum += (texture2D(tFrom, vUv + by * 3.29).rg + texture2D(tFrom, vUv - by * 3.29).rg) * 0.0944;
  sum += (texture2D(tFrom, vUv + by * 5.18).rg + texture2D(tFrom, vUv - by * 5.18).rg) * 0.0105;
  gl_FragColor = vec4(sum, 0.0, 1.0);
}`

const lineShader = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tShape;
uniform sampler2D tGlow;
uniform vec2 px;     // one of the screen's own pixels
uniform float shown; // coming in (0 … 1)
uniform float glow;  // how strong
uniform float ring;  // how far out the ring's run (0 … 1: gone)
// Round what's behind something else, fainter.
float strength(vec2 v) { return max(0.3 * v.r, v.g); }
void main() {
  float outside = 1.0 - texture2D(tShape, vUv).r;
  vec2 g = texture2D(tGlow, vUv).rg;
  if (g.r < 0.002 || outside < 0.004) discard;
  vec2 inner = vec2(0.0); vec2 outer = vec2(0.0);
  for (int i = 0; i < 16; i++) {
    float a = float(i) * 0.392699;
    vec2 to = vec2(cos(a), sin(a)) * px;
    inner = max(inner, texture2D(tShape, vUv + to * 1.1).rg);
    outer = max(outer, texture2D(tShape, vUv + to * 2.9).rg);
  }
  float white = strength(inner) * outside;
  float blue = strength(outer) * outside;
  // (Just outside it, the blur's at a half, and falls away from there.)
  float soft = strength(g) * 2.0;
  float at = (0.5 * (1.0 - ring) - g.r) / 0.07;
  float run = exp(-at * at) * (1.0 - ring) * step(0.001, ring) * strength(g / max(g.r, 0.001));
  vec3 color = mix(vec3(0.23, 0.51, 0.98), vec3(0.42, 0.68, 1.0), run);
  float solid = min(1.0, pow(clamp(soft, 0.0, 1.0), 1.35) * glow + run * 0.55) * outside;
  color = mix(color, vec3(0.145, 0.42, 0.96), blue);
  solid = max(solid, blue * 0.96);
  color = mix(color, vec3(1.0), white * 0.95);
  solid = max(solid, white);
  gl_FragColor = vec4(color, solid * shown);
}`

/** How long the ring takes to run out, and all of it to come to rest (s). */
const RING = 0.75
const REST = 3
/** The shape's drawn this many times finer than the screen's own pixels, at most; the glow this many times coarser. */
const FINE = 1.5
const COARSE = 3

export class Outline {
  private scene = new THREE.Scene()
  private shape = new THREE.WebGLRenderTarget(1, 1, { format: THREE.RGFormat, samples: 4, depthBuffer: false })
  private blurred = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, { format: THREE.RGFormat, depthBuffer: false }))
  private mask = new THREE.ShaderMaterial({
    ...shapeShader,
    uniforms: { tDepth: { value: null }, known: { value: false }, size: { value: new THREE.Vector2(1, 1) }, range: { value: new THREE.Vector2() } },
    side: THREE.DoubleSide,
    depthTest: false,
    depthWrite: false,
    // Seen anywhere across it, it's seen there.
    blending: THREE.CustomBlending,
    blendEquation: THREE.MaxEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
  })
  private blur = new THREE.ShaderMaterial({ vertexShader, fragmentShader: blurShader, uniforms: { tFrom: { value: null }, by: { value: new THREE.Vector2() } }, depthTest: false, depthWrite: false })
  private line = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader: lineShader,
    uniforms: { tShape: { value: null }, tGlow: { value: null }, px: { value: new THREE.Vector2() }, shown: { value: 1 }, glow: { value: 1 }, ring: { value: 1 } },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  })
  private quad = new FullScreenQuad()
  private of: THREE.Mesh[] = []
  /** How long ago it was picked (s). */
  private age = Infinity
  private stale = true

  /** Show these of the built scene's meshes as selected (none: nothing). `anew`: they've just been picked. */
  set(meshes: THREE.Mesh[], anew: boolean) {
    this.of = meshes
    this.scene.children = meshes.map((o) => {
      // The same shape in the same place: it goes with it as it moves.
      const m = new THREE.Mesh(o.geometry, this.mask)
      m.matrixAutoUpdate = m.matrixWorldAutoUpdate = false
      ;(m as { matrixWorld: THREE.Matrix4 }).matrixWorld = o.matrixWorld
      return m
    })
    this.stale = true
    const calm = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
    if (anew) this.age = calm ? Infinity : 0
  }

  /** What's shown, in this scene (for tests). */
  get shown() {
    return this.scene.children as THREE.Mesh[]
  }

  /** It hasn't come to rest: there's more to draw. */
  get moving() {
    return this.of.length > 0 && this.age < REST
  }

  /**
   * Lay it on the picture on the screen, just drawn by this camera. `depth`: how far what's in that picture is, where
   * it's known. `moved`: the camera or something in the scene has, since the last.
   */
  render(r: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, depth: THREE.Texture | null, moved: boolean, dt: number) {
    if (!this.of.length) return
    const css = r.getSize(new THREE.Vector2())
    const fine = Math.min(FINE, r.getPixelRatio())
    const [w, h] = [css.x, css.y].map((n) => Math.max(1, Math.round(n * fine)))
    const auto = r.autoClear
    const clear = r.getClearColor(new THREE.Color())
    const alpha = r.getClearAlpha()
    if (moved || this.stale || this.shape.width !== w || this.shape.height !== h) {
      this.stale = false
      this.shape.setSize(w, h)
      const [cw, ch] = [css.x, css.y].map((n) => Math.max(1, Math.round(n / COARSE)))
      for (const b of this.blurred) b.setSize(cw, ch)
      this.of.forEach((o, i) => (this.scene.children[i].visible = shown(o)))
      const u = this.mask.uniforms
      u.tDepth.value = depth
      u.known.value = !!depth
      u.size.value.set(w, h)
      u.range.value.set(camera.near, camera.far)
      r.setClearColor(0x000000, 0)
      r.autoClear = true
      r.setRenderTarget(this.shape)
      r.render(this.scene, camera)
      u.tDepth.value = null
      this.pass(r, this.blur, this.blurred[0], { tFrom: this.shape.texture, by: [1 / cw, 0] })
      this.pass(r, this.blur, this.blurred[1], { tFrom: this.blurred[0].texture, by: [0, 1 / ch] })
      r.setClearColor(clear, alpha)
    }
    this.age += dt
    const l = this.line.uniforms
    const age = this.age
    l.tShape.value = this.shape.texture
    l.tGlow.value = this.blurred[1].texture
    l.px.value.set(1 / css.x, 1 / css.y)
    l.shown.value = THREE.MathUtils.smoothstep(age, 0, 0.16)
    l.ring.value = age < RING ? 1 - (1 - age / RING) ** 2.2 : 1
    const left = Math.max(0, 1 - age / REST)
    l.glow.value = 0.62 + 0.38 * left * (0.5 - 0.5 * Math.cos((age * Math.PI * 2) / 1.25))
    r.autoClear = false
    r.setRenderTarget(null)
    this.quad.material = this.line
    this.quad.render(r)
    r.autoClear = auto
  }

  private pass(r: THREE.WebGLRenderer, material: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget, { tFrom, by }: { tFrom: THREE.Texture; by: [number, number] }) {
    material.uniforms.tFrom.value = tFrom
    material.uniforms.by.value.set(...by)
    r.setRenderTarget(to)
    this.quad.material = material
    this.quad.render(r)
  }

  dispose() {
    this.of = []
    this.scene.children = []
    this.shape.dispose()
    for (const b of this.blurred) b.dispose()
    for (const m of [this.mask, this.blur, this.line]) m.dispose()
    this.quad.dispose()
  }
}

/** Is it shown in the scene: nothing it's part of is hidden? */
function shown(o: THREE.Object3D): boolean {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false
  return true
}
