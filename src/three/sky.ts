/**
 * What's outside in the live 3D view: a sky by the time of day (blue and hazy toward the ground, thin clouds, the sun's
 * glow; at night deep blue, a few stars and a town's glow low down), and the ground, fading into the haze.
 */
import * as THREE from 'three'

export class Sky {
  readonly dome: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>
  readonly ground: THREE.Mesh<THREE.CircleGeometry, THREE.MeshStandardMaterial>
  private fade: THREE.Texture

  constructor() {
    const material = new THREE.ShaderMaterial({
      uniforms: { day: { value: 1 }, sun: { value: new THREE.Vector3(0.4, 0.7, 0.5) }, level: { value: 1 }, pale: { value: 0 } },
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  // Round the camera wherever it is, behind everything.
  vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  gl_Position = p.xyww;
  gl_Position.z = p.w * 0.99999;
}`,
      fragmentShader: /* glsl */ `
varying vec3 vDir;
uniform float day;
uniform vec3 sun;
uniform float level;
uniform float pale;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float cloud(vec2 p) {
  float s = 0.0; float a = 0.5;
  for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 17.0; a *= 0.5; }
  return s;
}
void main() {
  vec3 d = normalize(vDir);
  float h = max(d.y, 0.0);
  // Day: deeper blue overhead, pale at the horizon.
  vec3 blue = mix(vec3(0.80, 0.90, 1.0) * 1.25, vec3(0.16, 0.36, 0.78) * 1.05, pow(h, 0.52));
  float s = max(dot(d, normalize(sun)), 0.0);
  blue += vec3(1.0, 0.86, 0.66) * (pow(s, 6.0) * 0.16 + pow(s, 60.0) * 0.5);
  vec2 q = d.xz / (h + 0.18);
  float c = smoothstep(0.5, 0.86, cloud(q * 1.3 + 3.0)) * smoothstep(0.02, 0.22, h);
  blue = mix(blue, vec3(1.45, 1.43, 1.40), c * 0.75);
  // Night.
  vec3 night = mix(vec3(0.030, 0.034, 0.052), vec3(0.004, 0.007, 0.018), pow(h, 0.45));
  night += vec3(0.05, 0.03, 0.015) * pow(1.0 - h, 10.0);
  vec2 cell = floor(d.xz / (h + 0.4) * 130.0);
  night += vec3(0.5) * step(0.9975, hash(cell)) * smoothstep(0.15, 0.5, h);
  vec3 dusk = mix(vec3(1.0, 0.52, 0.26), vec3(0.16, 0.20, 0.42), pow(h, 0.35)) * 0.7;
  vec3 col = mix(night, dusk, smoothstep(0.0, 0.3, day));
  col = mix(col, blue, smoothstep(0.25, 0.85, day));
  // Low on the horizon: hills and treetops, hazier the further.
  float a = atan(d.z, d.x);
  float far = 0.035 + 0.03 * noise(vec2(a * 5.0, 1.0)) + 0.012 * noise(vec2(a * 19.0, 4.0));
  float near = 0.012 + 0.03 * noise(vec2(a * 9.0, 9.0)) + 0.016 * noise(vec2(a * 60.0, 2.0)) + 0.006 * noise(vec2(a * 190.0, 7.0));
  float light = smoothstep(0.1, 0.9, day);
  col = mix(col, mix(vec3(0.010, 0.012, 0.018), vec3(0.50, 0.60, 0.66), light), smoothstep(far, far - 0.004, d.y) * 0.85);
  col = mix(col, mix(vec3(0.006, 0.008, 0.008), vec3(0.19, 0.27, 0.16), light), smoothstep(near, near - 0.004, d.y) * 0.9);
  // Below the horizon: the haze over the ground.
  vec3 low = mix(vec3(0.016, 0.016, 0.02), vec3(1.02, 1.01, 0.95), smoothstep(0.0, 0.9, day));
  col = mix(col, low, smoothstep(0.0, -0.05, d.y));
  col = mix(col, vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), pale);
  gl_FragColor = vec4(col * level, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    })
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), material)
    this.dome.frustumCulled = false
    this.dome.renderOrder = -1
    this.dome.name = 'sky'

    // Solid under the home, thinning out into the haze.
    const c = document.createElement('canvas')
    c.width = c.height = 256
    const ctx = c.getContext('2d')!
    const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128)
    g.addColorStop(0, '#fff')
    g.addColorStop(0.35, '#fff')
    g.addColorStop(1, '#000')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 256, 256)
    this.fade = new THREE.CanvasTexture(c)
    this.ground = new THREE.Mesh(
      new THREE.CircleGeometry(1, 64),
      new THREE.MeshStandardMaterial({ color: '#aaa79f', roughness: 0.95, transparent: true, alphaMap: this.fade }),
    )
    // The lamps indoors don't reach it: the few real lights they're lent aren't stopped by walls (see lightPool).
    this.ground.material.onBeforeCompile = (shader) => {
      const lit = ['POINT', 'SPOT', 'RECT_AREA'].reduce((s, kind) => s.replace(`( NUM_${kind}_LIGHTS > 0 ) && defined`, '( 0 > 1 ) && defined'), THREE.ShaderChunk.lights_fragment_begin)
      shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_begin>', lit)
    }
    this.ground.material.customProgramCacheKey = () => 'ground'
    this.ground.rotation.x = -Math.PI / 2
    this.ground.receiveShadow = true
    this.ground.renderOrder = -0.5
  }

  /** `day`: 0 at night … 1 by day; `sun`: which way it is. */
  set(day: number, sun: THREE.Vector3) {
    const u = this.dome.material.uniforms
    u.day.value = day
    ;(u.sun.value as THREE.Vector3).copy(sun).normalize()
  }

  /**
   * How bright it is, and how pale: for the light it sends in at the windows, brighter than it's shown and less blue
   * (as eyes and cameras take daylight indoors to be white).
   */
  look(level: number, pale: number) {
    this.dome.material.uniforms.level.value = level
    this.dome.material.uniforms.pale.value = pale
  }

  dispose() {
    this.dome.geometry.dispose()
    this.dome.material.dispose()
    this.ground.geometry.dispose()
    this.ground.material.dispose()
    this.fade.dispose()
  }
}
