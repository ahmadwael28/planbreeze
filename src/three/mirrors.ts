/**
 * Mirrors that show the room: from where the camera is, what each of the nearest shows is drawn first, from the other
 * side of its glass, and laid on it. Only those in view and close enough to matter, at most as many as the quality
 * allows; the rest show the picture everything else reflects.
 */
import * as THREE from 'three'

interface Pane {
  mesh: THREE.Mesh
  /** Its middle, which way it faces, and how big it is across (m). */
  at: THREE.Vector3
  normal: THREE.Vector3
  size: number
  plain: THREE.Material
  /** Its two ends, seen from above (left out: it lies flat). */
  ends?: [THREE.Vector3, THREE.Vector3]
}

/** What a mirror's camera looks in through: where the glass is, and its ends (see `Stage.look`). */
export interface Through {
  at: THREE.Vector3
  ends?: [THREE.Vector3, THREE.Vector3]
}

/** Further than this (m) a mirror's too small to matter. */
const REACH = 7

export class Mirrors {
  private renderer: THREE.WebGLRenderer
  private scene: THREE.Scene
  private camera: THREE.PerspectiveCamera
  private panes: Pane[] = []
  private slots: { target: THREE.WebGLRenderTarget; material: THREE.ShaderMaterial; pane: Pane | null }[] = []
  private virtual = new THREE.PerspectiveCamera()

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    this.renderer = renderer
    this.scene = scene
    this.camera = camera
  }

  setCount(n: number) {
    while (this.slots.length > n) this.drop(this.slots.pop()!)
    while (this.slots.length < n) {
      const target = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, samples: 4 })
      const material = new THREE.ShaderMaterial({
        uniforms: { t: { value: target.texture }, m: { value: new THREE.Matrix4() } },
        vertexShader: 'uniform mat4 m; varying vec4 vAt; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vAt = m * w; gl_Position = projectionMatrix * viewMatrix * w; }',
        // Silvered glass gives back a little less than it gets.
        fragmentShader:
          'uniform sampler2D t; varying vec4 vAt; void main() { gl_FragColor = vec4(texture2DProj(t, vAt).rgb * vec3(0.9, 0.93, 0.92), 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
        side: THREE.FrontSide,
      })
      this.slots.push({ target, material, pane: null })
    }
  }

  private drop(s: (typeof this.slots)[number]) {
    this.release(s)
    s.target.dispose()
    s.material.dispose()
  }

  private release(s: (typeof this.slots)[number]) {
    if (s.pane && s.pane.mesh.material === s.material) s.pane.mesh.material = s.pane.plain
    s.pane = null
  }

  /** The flat mirrors among a new scene's (as they're drawn: see drawn). */
  collect(mirrors: THREE.Mesh[]) {
    for (const s of this.slots) s.pane = null
    this.panes = mirrors.map((m) => this.flat(m)).filter((p): p is Pane => !!p)
  }

  /** The way most of its area faces, if it's one flat pane (its edges, thin, face other ways). */
  private flat(mesh: THREE.Mesh): Pane | null {
    const pos = mesh.geometry.getAttribute('position')
    const idx = mesh.geometry.index
    const n = idx ? idx.count : pos.count
    const at = (i: number) => new THREE.Vector3().fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(mesh.matrixWorld)
    const areas = new Map<string, { area: number; normal: THREE.Vector3; at: THREE.Vector3 }>()
    let all = 0
    for (let i = 0; i < n; i += 3) {
      const a = at(i)
      const b = at(i + 1)
      const c = at(i + 2)
      const cross = b.clone().sub(a).cross(c.clone().sub(a))
      const area = cross.length() / 2
      if (area < 1e-9) continue
      all += area
      const normal = cross.normalize()
      const key = [normal.x, normal.y, normal.z].map((v) => v.toFixed(2)).join() + '|' + normal.dot(a).toFixed(2)
      const s = areas.get(key) ?? { area: 0, normal, at: new THREE.Vector3() }
      s.area += area
      s.at.addScaledVector(a.add(b).add(c), area / 3)
      areas.set(key, s)
    }
    // Both faces of a pane are the same size: the one with a room in front of it, away from its own model's back (−z).
    const back = new THREE.Vector3(0, 0, 1).transformDirection(mesh.matrixWorld)
    const best = [...areas.values()].sort((x, y) => y.area * (1.02 + 0.02 * y.normal.dot(back)) - x.area * (1.02 + 0.02 * x.normal.dot(back)))[0]
    if (!best || best.area < all * 0.35) return null
    const middle = best.at.multiplyScalar(1 / best.area)
    const along = new THREE.Vector3(-best.normal.z, 0, best.normal.x)
    let ends: Pane['ends']
    if (along.lengthSq() > 0.25) {
      along.normalize()
      const far = Array.from({ length: n }, (_, i) => at(i).sub(middle).dot(along))
      ends = [middle.clone().addScaledVector(along, Math.min(...far)), middle.clone().addScaledVector(along, Math.max(...far))]
    }
    return { mesh, at: middle, normal: best.normal, size: Math.sqrt(best.area), plain: mesh.material as THREE.Material, ends }
  }

  /** Leave the mirrors' own pictures out (or show them again): nothing's to show itself. */
  hide(on: boolean) {
    for (const s of this.slots) if (s.pane) s.pane.mesh.material = on ? s.pane.plain : s.material
  }

  /** Draw what the mirrors nearest the camera show from where it is, `size` px across and down. */
  update(size: THREE.Vector2) {
    if (!this.slots.length || !this.panes.length) return
    this.camera.updateMatrixWorld()
    const eye = this.camera.getWorldPosition(new THREE.Vector3())
    const view = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse))
    const near = this.panes
      .map((p) => ({ p, d: p.at.distanceTo(eye), ahead: eye.clone().sub(p.at).dot(p.normal) }))
      // In front of it, near enough, and in the picture.
      .filter((x) => x.ahead > 0.02 && x.d < REACH && view.intersectsSphere(new THREE.Sphere(x.p.at, x.p.size)))
      .sort((a, b) => a.d / a.p.size - b.d / b.p.size)
      .slice(0, this.slots.length)
      .map((x) => x.p)
    for (const s of this.slots) if (s.pane && !near.includes(s.pane)) this.release(s)
    for (const p of near) {
      if (this.slots.some((s) => s.pane === p)) continue
      const s = this.slots.find((x) => !x.pane)
      if (s) s.pane = p
    }
    // None shows another's picture while they're drawn.
    this.hide(true)
    for (const s of this.slots) if (s.pane) this.draw(s, s.pane, eye, size)
    this.hide(false)
  }

  private draw(s: (typeof this.slots)[number], p: Pane, eye: THREE.Vector3, size: THREE.Vector2) {
    if (s.target.width !== size.x || s.target.height !== size.y) s.target.setSize(Math.max(16, size.x), Math.max(16, size.y))
    // The camera, seen in the mirror.
    const cam = this.virtual
    const over = (v: THREE.Vector3) => v.clone().addScaledVector(p.normal, -2 * v.clone().sub(p.at).dot(p.normal))
    const ahead = new THREE.Vector3(0, 0, -1).transformDirection(this.camera.matrixWorld).add(eye)
    const up = new THREE.Vector3(0, 1, 0).transformDirection(this.camera.matrixWorld)
    cam.position.copy(over(eye))
    cam.up.copy(up.addScaledVector(p.normal, -2 * up.dot(p.normal)))
    cam.lookAt(over(ahead))
    cam.near = this.camera.near
    cam.far = this.camera.far
    cam.projectionMatrix.copy(this.camera.projectionMatrix)
    // (Seen in the mirror, left and right change places: so does a picture whose middle isn't straight ahead.)
    cam.projectionMatrix.elements[8] *= -1
    cam.updateMatrixWorld()
    const m = s.material.uniforms.m.value as THREE.Matrix4
    m.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse)
    // Nothing from behind the glass: its near plane is laid along the mirror (Lengyel's oblique frustum).
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(p.normal, p.at).applyMatrix4(cam.matrixWorldInverse)
    const clip = new THREE.Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant)
    const e = cam.projectionMatrix.elements
    const q = new THREE.Vector4((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14])
    clip.multiplyScalar(2 / clip.dot(q))
    e[2] = clip.x
    e[6] = clip.y
    e[10] = clip.z + 1 - 0.0015
    e[14] = clip.w
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert()
    cam.userData.through = { at: p.at.clone().addScaledVector(p.normal, 0.05), ends: p.ends } satisfies Through
    const r = this.renderer
    r.setRenderTarget(s.target)
    r.render(this.scene, cam)
    r.setRenderTarget(null)
  }

  dispose() {
    this.setCount(0)
    this.panes = []
  }
}
