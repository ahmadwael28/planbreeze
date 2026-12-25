/**
 * Contact shadows: how much of the light from all round gets to each spot, from what's near it in the picture (ground
 * truth ambient occlusion, after Jimenez et al.), worked out from the scene's depth alone. At part of the view's
 * resolution, then spread to it minding edges, so nothing's shade spills over its outline.
 */
import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'

const vertexShader = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }'

/** How far (m) things shade one another. */
const REACH = 0.55

const shadeShader = /* glsl */ `
varying vec2 vUv;
uniform highp sampler2D tDepth;
uniform vec2 size;
uniform vec2 full;
uniform vec4 lens; // the projection's scale (x, y), and shift (z, w)
uniform vec2 range; // near, far
uniform float turn;
#define PI 3.14159265
float away(vec2 uv) {
  float d = textureLod(tDepth, uv, 0.0).r;
  return range.x * range.y / (range.y - d * (range.y - range.x));
}
vec3 at(vec2 uv) {
  float z = away(uv);
  return vec3((uv * 2.0 - 1.0 + lens.zw) / lens.xy * z, -z);
}
// Which way the surface faces: from the nearer neighbour each way, so edges stay sharp.
vec3 facing(vec2 uv, vec3 p) {
  vec2 e = 1.0 / full;
  vec3 l = at(uv - vec2(e.x, 0.0)); vec3 r = at(uv + vec2(e.x, 0.0));
  vec3 b = at(uv - vec2(0.0, e.y)); vec3 t = at(uv + vec2(0.0, e.y));
  vec3 dx = abs(l.z - p.z) < abs(r.z - p.z) ? p - l : r - p;
  vec3 dy = abs(b.z - p.z) < abs(t.z - p.z) ? p - b : t - p;
  return normalize(cross(dx, dy));
}
void main() {
  // On a full-resolution pixel's middle, so depth's never read across an edge.
  vec2 uv = (floor(vUv * full) + 0.5) / full;
  vec3 p = at(uv);
  float z = -p.z;
  if (z > 45.0) { gl_FragColor = vec4(1.0, z, 0.0, 1.0); return; }
  vec3 n = facing(uv, p);
  p += n * z * 0.0012;
  vec3 v = normalize(-p);
  float reach = clamp(${REACH.toFixed(2)} * lens.y * 0.5 / z, 4.0 / size.y, 0.28);
  vec2 aspect = vec2(size.y / size.x, 1.0);
  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + turn);
  float start = fract(jitter * 7.13 + turn * 3.7);
  float sum = 0.0;
  for (int s = 0; s < SLICES; s++) {
    float phi = PI * (float(s) + jitter) / float(SLICES);
    vec2 dir = vec2(cos(phi), sin(phi));
    vec3 along = vec3(dir, 0.0);
    vec3 ortho = along - dot(along, v) * v;
    vec3 axis = normalize(cross(along, v));
    vec3 pn = n - axis * dot(n, axis);
    float len = length(pn);
    float cn = clamp(dot(pn, v) / max(len, 1e-4), 0.0, 1.0);
    float gamma = sign(dot(ortho, pn)) * acos(cn);
    vec2 h = vec2(cos(gamma + PI * 0.5), cos(gamma - PI * 0.5));
    vec2 low = h;
    for (int i = 0; i < STEPS; i++) {
      float f = (float(i) + start) / float(STEPS);
      vec2 o = dir * aspect * (f * f * reach + 1.5 / size.y);
      vec3 a = at(clamp(uv + o, vec2(0.001), vec2(0.999))) - p;
      vec3 b = at(clamp(uv - o, vec2(0.001), vec2(0.999))) - p;
      vec2 d = vec2(length(a), length(b));
      vec2 c = vec2(dot(a, v), dot(b, v)) / max(d, vec2(1e-4));
      // Fading out with distance; what's far in front only passes by.
      vec2 w = clamp(1.0 - (d - ${(REACH * 0.35).toFixed(3)}) / ${(REACH * 0.65).toFixed(3)}, 0.0, 1.0);
      h = max(h, mix(low, c, w));
    }
    float h0 = -acos(clamp(h.y, -1.0, 1.0));
    float h1 = acos(clamp(h.x, -1.0, 1.0));
    h0 = gamma + clamp(h0 - gamma, -PI * 0.5, PI * 0.5);
    h1 = gamma + clamp(h1 - gamma, -PI * 0.5, PI * 0.5);
    float sg = sin(gamma);
    sum += len * 0.25 * (cn + 2.0 * h0 * sg - cos(2.0 * h0 - gamma) + cn + 2.0 * h1 * sg - cos(2.0 * h1 - gamma));
  }
  float open = clamp(sum / float(SLICES), 0.0, 1.0);
  open = mix(0.16 + 0.84 * open, 1.0, smoothstep(25.0, 45.0, z));
  gl_FragColor = vec4(open, z, 0.0, 1.0);
}`

const smoothShader = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tShade;
uniform vec2 step1;
void main() {
  vec2 c = texture2D(tShade, vUv).rg;
  float sum = c.r; float all = 1.0;
  for (int y = -2; y <= 1; y++) for (int x = -2; x <= 1; x++) {
    vec2 s = texture2D(tShade, vUv + (vec2(x, y) + 0.5) * step1).rg;
    float w = exp(-abs(s.g - c.g) / (c.g * 0.012 + 0.004));
    sum += s.r * w; all += w;
  }
  gl_FragColor = vec4(sum / all, c.g, 0.0, 1.0);
}`

export class Contact {
  private quad = new FullScreenQuad()
  private shade: THREE.ShaderMaterial
  private smooth: THREE.ShaderMaterial
  private a: THREE.WebGLRenderTarget
  private b: THREE.WebGLRenderTarget
  private part: number

  /** At `part` of the picture's resolution, looking `samples` ways and far from each spot. */
  constructor(part: number, samples: number) {
    this.part = part
    const plain = { vertexShader, depthTest: false, depthWrite: false, blending: THREE.NoBlending }
    this.shade = new THREE.ShaderMaterial({
      ...plain,
      fragmentShader: shadeShader,
      defines: { SLICES: samples > 10 ? 3 : 2, STEPS: samples > 10 ? 6 : 4 },
      uniforms: {
        tDepth: { value: null },
        size: { value: new THREE.Vector2() },
        full: { value: new THREE.Vector2() },
        lens: { value: new THREE.Vector4() },
        range: { value: new THREE.Vector2() },
        turn: { value: 0 },
      },
    })
    this.smooth = new THREE.ShaderMaterial({ ...plain, fragmentShader: smoothShader, uniforms: { tShade: { value: null }, step1: { value: new THREE.Vector2() } } })
    const kind = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter } as const
    this.a = new THREE.WebGLRenderTarget(1, 1, kind)
    this.b = new THREE.WebGLRenderTarget(1, 1, { ...kind })
  }

  /** How open each spot is (red), and how far (green, m). */
  get texture() {
    return this.b.texture
  }

  setSize(w: number, h: number) {
    const sw = Math.max(1, Math.round(w * this.part))
    const sh = Math.max(1, Math.round(h * this.part))
    this.a.setSize(sw, sh)
    this.b.setSize(sw, sh)
    this.shade.uniforms.size.value.set(sw, sh)
    this.shade.uniforms.full.value.set(w, h)
    this.smooth.uniforms.step1.value.set(1 / sw, 1 / sh)
  }

  /** From the scene's depth; `n`: which frame of a still picture (each looks other ways). */
  render(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, depth: THREE.Texture, n: number) {
    const u = this.shade.uniforms
    const e = camera.projectionMatrix.elements
    u.tDepth.value = depth
    u.lens.value.set(e[0], e[5], e[8], e[9])
    u.range.value.set(camera.near, camera.far)
    u.turn.value = (n * 0.61803399) % 1
    const auto = renderer.autoClear
    renderer.autoClear = false
    renderer.setRenderTarget(this.a)
    this.quad.material = this.shade
    this.quad.render(renderer)
    this.smooth.uniforms.tShade.value = this.a.texture
    renderer.setRenderTarget(this.b)
    this.quad.material = this.smooth
    this.quad.render(renderer)
    renderer.setRenderTarget(null)
    renderer.autoClear = auto
  }

  dispose() {
    this.quad.dispose()
    this.shade.dispose()
    this.smooth.dispose()
    this.a.dispose()
    this.b.dispose()
  }
}
