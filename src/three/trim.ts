/**
 * Where surfaces meet: the skirting along the foot of the walls (model/skirting), and the floor in the doorways, with a
 * slab across it or a metal strip over the joint (model/thresholds). All flat faces, a few to a wall: made with every build.
 */
import * as THREE from 'three'
import type { Metal } from '@/model/metals'
import { metalOf } from '@/model/metals'
import { SHADOW_LINE, SKIRTING_THICK } from '@/model/skirting'
import type { SkirtingLook } from '@/model/skirting'
import { stripOf, thresholdStone } from '@/model/thresholds'
import type { Surface, Threshold } from '@/model/types'
import type { Materials } from './furniture'
import { worktopMaterial } from './worktops'

type Vec = THREE.Vector3
const UP = new THREE.Vector3(0, 1, 0)

/** Flat faces in one material, put together into one mesh. */
class Faces {
  private pos: number[] = []
  private uv: number[] = []
  private index: number[] = []

  /** One from its corner `o`, `lu` along `u` and `lv` along `v` (facing u × v), its texture from (u0, v0), in cm. */
  add(o: Vec, u: Vec, v: Vec, lu: number, lv: number, u0 = 0, v0 = 0) {
    const n = this.pos.length / 3
    for (const [a, b] of [[0, 0], [lu, 0], [lu, lv], [0, lv]]) {
      this.pos.push(o.x + u.x * a + v.x * b, o.y + u.y * a + v.y * b, o.z + u.z * a + v.z * b)
      this.uv.push(u0 + a, v0 + b)
    }
    this.index.push(n, n + 1, n + 2, n, n + 2, n + 3)
    return this
  }

  /** Its texture laid by where each corner is on the plan (`at`): x and -y, as a floor's are. */
  byPlan(sign = -1) {
    for (let i = 0; i < this.pos.length / 3; i++) {
      this.uv[i * 2] = this.pos[i * 3]
      this.uv[i * 2 + 1] = sign * this.pos[i * 3 + 2]
    }
    return this
  }

  get none() {
    return !this.index.length
  }

  geometry() {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    geo.setIndex(this.index)
    geo.computeVertexNormals()
    return geo
  }
}

const metal = (m: Metal, mats: Materials) => mats.get(m.hex, false, m.look)
/** The dark of a groove too narrow to see into. */
const groove = (mats: Materials) => mats.get('#17171a', false, 'matte')

/** The foot of a stretch of wall: from its left end `at` (as looked at), `len` along, looking `out`; `u0`: how far along the wall its texture starts; and which of its ends turn away round a corner. */
export interface Foot {
  at: Vec
  out: Vec
  len: number
  u0: number
  round: [boolean, boolean]
}

/** In front of the wall's own finish, for what's level with it (cm). */
const LEVEL = 0.6

/** The skirting along these walls, in a look: the meshes, each in its material. */
export function skirtingMeshes(look: SkirtingLook, feet: Foot[], mats: Materials, laid: (s: Surface) => THREE.Material): THREE.Mesh[] {
  if (look.style === 'none' || !feet.length) return []
  const face = new Faces()
  const dark = new Faces()
  const H = look.height
  const thick = look.style === 'on' ? SKIRTING_THICK : LEVEL
  for (const f of feet) {
    const along = UP.clone().cross(f.out)
    const back = f.out.clone().negate()
    // Round a corner standing into the room, the two meet at their faces.
    const [e0, e1] = f.round.map((r) => (r ? thick : 0))
    const len = f.len + e0 + e1
    const left = f.at.clone().addScaledVector(along, -e0)
    const o = left.clone().addScaledVector(f.out, thick)
    const u0 = f.u0 - e0
    const high = (y: number) => o.clone().addScaledVector(UP, y)
    if (look.style === 'gap') {
      // The recess, in the dark, and the profile's edge that the plaster ends on.
      const edge = Math.min(0.4, H / 3)
      dark.add(o, along, UP, len, H - edge, u0)
      face.add(high(H - edge), along, UP, len, edge, u0)
      continue
    }
    face.add(o, along, UP, len, H, u0)
    if (look.style === 'level') {
      dark.add(high(H), along, UP, len, SHADOW_LINE, u0)
      continue
    }
    // A board's top and its ends.
    face.add(high(H), along, back, len, thick, u0, H)
    face.add(left, f.out, UP, thick, H, u0 - thick)
    face.add(o.clone().addScaledVector(along, len), back, UP, thick, H, u0 + len)
  }
  const mat =
    look.of === 'floor' && look.surface
      ? laid(look.surface)
      : look.of === 'stone' && look.stone
        ? worktopMaterial(look.stone, false)
        : look.of === 'metal' && look.metal
          ? metal(look.metal, mats)
          : mats.get(look.color ?? '#fafaf9', false, look.of === 'wood' ? 'wood' : 'satin')
  const out: THREE.Mesh[] = []
  for (const [faces, m] of [[face, mat], [dark, groove(mats)]] as const) {
    if (faces.none) continue
    const part = new THREE.Mesh(faces.geometry(), m)
    part.receiveShadow = true
    // (Only a board throws one.)
    part.castShadow = look.style === 'on'
    out.push(part)
  }
  return out
}

/** One half of a doorway: from where the door shuts (`joint`, at its left end as looked at from that side) out to the wall's face, `deep` along `out`. */
export interface HalfWay {
  joint: Vec
  out: Vec
  wide: number
  deep: number
  /** The floor that goes on into it. */
  floor: THREE.Material
  /** Its floor's another one than the other half's (see oneFloor): there's a joint to be seen between them. */
  joins: boolean
}

/** What's in one half of a doorway: the floor there, with its half of a strip, or its half of a slab. `joint`'s at the floors' height. */
export function thresholdMeshes(th: Threshold, h: HalfWay, mats: Materials): THREE.Mesh[] {
  const out: THREE.Mesh[] = []
  const put = (faces: Faces, m: THREE.Material) => {
    const part = new THREE.Mesh(faces.geometry(), m)
    part.receiveShadow = true
    out.push(part)
  }
  const along = UP.clone().cross(h.out)
  const back = h.out.clone().negate()
  /** A flat face `y` up, from `d0` to `d1` out of the joint. */
  const flat = (y: number, d0: number, d1: number, faces = new Faces()) => faces.add(h.joint.clone().addScaledVector(h.out, d1).addScaledVector(UP, y), along, back, h.wide, d1 - d0)
  if (th.kind === 'slab') {
    const raise = Math.max(0, th.raise ?? 0)
    // Its edges are taken off a little, so they catch the light.
    const ease = Math.min(0.5, raise / 2)
    const top = flat(raise, 0, h.deep - ease).byPlan(1)
    if (raise > 0.05) {
      const slope = h.out.clone().multiplyScalar(-1).add(UP).normalize()
      const foot = h.joint.clone().addScaledVector(h.out, h.deep)
      top.add(foot, along, UP, h.wide, raise - ease)
      top.add(foot.clone().addScaledVector(UP, raise - ease), along, slope, h.wide, ease * Math.SQRT2, 0, raise - ease)
    }
    put(top, worktopMaterial(thresholdStone(th), false))
    return out
  }
  put(flat(0, 0, h.deep).byPlan(), h.floor)
  if (th.kind === 'floor') {
    if (h.joins) put(flat(0.05, 0, 0.12), mats.get('#8b8780', false, 'matte'))
    return out
  }
  const { wide, proud } = stripOf(th)
  const half = Math.min(wide / 2, h.deep)
  const m = metal(metalOf(th.metal), mats)
  // (A thin one's edge is only just taken off.)
  const slim = Math.min(0.6, half / 2, proud * 1.5)
  const strip = flat(proud + 0.06, 0, proud ? half - slim : half)
  if (proud) {
    // Fixed over the tiles: its edge slopes down to them.
    const slope = h.out.clone().multiplyScalar(-slim).addScaledVector(UP, proud)
    const len = slope.length()
    strip.add(h.joint.clone().addScaledVector(h.out, half).addScaledVector(UP, 0.06), along, slope.normalize(), h.wide, len)
  }
  put(strip, m)
  return out
}
