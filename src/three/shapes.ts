/**
 * Shapes real things have and boxes don't: stuffed cushions, pillows, covers hanging over an edge, bent boards, tubes
 * along a line, leaves. All in cm; each cushion or cover a little different by its `seed`, the same every time.
 */
import * as THREE from 'three'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'

/** Smooth noise in 3D, -1 … 1. */
function noise(x: number, y: number, z: number, seed: number) {
  const at = (i: number, j: number, k: number) => {
    let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 2147483587) ^ Math.imul(seed, 982451653)
    h = Math.imul(h ^ (h >>> 13), 1274126177)
    return (((h ^ (h >>> 16)) >>> 0) / 4294967296) * 2 - 1
  }
  const i = Math.floor(x)
  const j = Math.floor(y)
  const k = Math.floor(z)
  const s = (t: number) => t * t * (3 - 2 * t)
  const a = s(x - i)
  const b = s(y - j)
  const c = s(z - k)
  const mix = (p: number, q: number, t: number) => p + (q - p) * t
  return mix(
    mix(mix(at(i, j, k), at(i + 1, j, k), a), mix(at(i, j + 1, k), at(i + 1, j + 1, k), a), b),
    mix(mix(at(i, j, k + 1), at(i + 1, j, k + 1), a), mix(at(i, j + 1, k + 1), at(i + 1, j + 1, k + 1), a), b),
    c,
  )
}

/** Shapes made before, by what they were made from: a plan's rebuilt at every change, with mostly the same ones. */
const made = new Map<string, THREE.BufferGeometry>()
function once(key: string, make: () => THREE.BufferGeometry) {
  let g = made.get(key)
  if (!g) {
    if (made.size > 400) {
      for (const old of made.values()) old.dispose()
      made.clear()
    }
    made.set(key, (g = make()))
  }
  return g.clone()
}

const r1 = (n: number) => Math.round(n * 10) / 10

/** A grid of points (nu + 1) × (nv + 1), as triangles, shaded smooth. */
export function sheet(nu: number, nv: number, at: (u: number, v: number) => [number, number, number]) {
  const pos: number[] = []
  const uv: number[] = []
  const idx: number[] = []
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      pos.push(...at(i / nu, j / nv))
      uv.push(i / nu, j / nv)
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i
      const b = a + 1
      const c = a + nu + 1
      idx.push(a, c, b, b, c, c + 1)
    }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

/**
 * Cloth hanging in folds from a track, `w` across (from `fabric` of it, so it folds `amp` deep), `h` long, its middle at
 * the origin: pinched into pleats at the top, the folds opening and wandering a little on the way down. Its texture
 * coordinates run along the cloth and up it, in cm.
 */
export function drapery(w: number, h: number, fabric: number, amp: number, seed = 1): THREE.BufferGeometry {
  return once(['d', r1(w), r1(h), r1(fabric), r1(amp), seed].join(), () => {
    const n = Math.max(2, Math.round(fabric / 14))
    const g = sheet(n * 10, 12, (u, v) => {
      const down = 1 - v
      const wander = noise(u * n * 0.5, down * 1.3, 0, seed) * 0.55 * down
      const a = (u * n + wander * 0.35) * Math.PI * 2
      const deep = amp * (0.62 + 0.5 * Math.min(1, down * 2.4)) * (1 + noise(u * n * 0.9, down, 5, seed) * 0.3)
      const z = deep * (Math.sin(a) + 0.18 * Math.sin(2 * a + 1.1) * down)
      return [(u - 0.5) * w + Math.cos(a) * deep * 0.16, (v - 0.5) * h, z]
    })
    const uv = g.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * fabric, uv.getY(i) * h)
    return g
  })
}

/** Joined where points meet, and shaded smooth across. */
function smooth(g: THREE.BufferGeometry) {
  g.deleteAttribute('uv')
  g.deleteAttribute('normal')
  const m = mergeVertices(g, 1e-3)
  m.computeVertexNormals()
  m.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(m.getAttribute('position').count * 2), 2))
  return m
}

export interface CushionLook {
  /** How rounded its edges are, and how much its two big faces swell (cm). */
  round?: number
  crown?: number
  seed?: number
  /** Its thin way: up (a seat), or front to back (a back cushion). */
  thin?: 'y' | 'z' | 'x'
  /** How creased. */
  crease?: number
}

/** A stuffed cushion, `w` × `h` × `d` over all but its swell, around the origin. */
export function cushion(w: number, h: number, d: number, look: CushionLook = {}): THREE.BufferGeometry {
  const { thin = 'y', seed = 1, crease = 0.35 } = look
  const half = [w / 2, h / 2, d / 2]
  const t = { x: 0, y: 1, z: 2 }[thin]
  const round = Math.min(look.round ?? 4, half[0] * 0.9, half[1] * 0.9, half[2] * 0.9)
  const crown = look.crown ?? half[t] * 0.35
  return once(['c', w, h, d, thin, round, crown, seed, crease].map((x) => (typeof x === 'number' ? r1(x) : x)).join(), () => {
    const N = 12
    const faces: THREE.BufferGeometry[] = []
    const [p, q] = [0, 1, 2].filter((i) => i !== t)
    for (let axis = 0; axis < 3; axis++)
      for (const s of [-1, 1]) {
        const a = (axis + 1) % 3
        const b = (axis + 2) % 3
        faces.push(
          sheet(N, N, (u, v) => {
            // Closer together toward the edges, where it curves.
            const ease = (x: number) => Math.sin((x * 2 - 1) * Math.PI * 0.5) * 0.6 + (x * 2 - 1) * 0.4
            const c = [0, 0, 0]
            c[axis] = s * half[axis]
            c[a] = ease(s > 0 ? 1 - u : u) * half[a]
            c[b] = ease(v) * half[b]
            const core = c.map((x, i) => Math.max(-(half[i] - round), Math.min(half[i] - round, x)))
            const off = c.map((x, i) => x - core[i])
            const len = Math.hypot(...off) || 1
            const out = core.map((x, i) => x + (off[i] / len) * round)
            // Swelling in the middle of its big faces, pulled in at the corners.
            const pu = out[p] / half[p]
            const qv = out[q] / half[q]
            const belly = Math.max(0, 1 - pu * pu) * Math.max(0, 1 - qv * qv)
            const side = out[t] / half[t]
            out[t] += side * crown * Math.pow(belly, 0.7)
            const pinch = Math.pow(Math.abs(pu * qv), 6) * crown * 0.35
            out[p] -= Math.sign(pu) * pinch
            out[q] -= Math.sign(qv) * pinch
            // Creases: soft dents all over, sharper toward the seams.
            const n = noise(out[0] * 0.09, out[1] * 0.09, out[2] * 0.09, seed) * 0.9 + noise(out[0] * 0.24, out[1] * 0.24, out[2] * 0.24, seed + 7) * 0.4 * (1.2 - belly)
            for (let i = 0; i < 3; i++) out[i] += (off[i] / len) * n * crease
            return out as [number, number, number]
          }),
        )
      }
    return smooth(mergeGeometries(faces)!)
  })
}

/** A tube of radius `r` along points, closed round if `loop`. */
export function tube(points: [number, number, number][], r: number, loop = false, sides = 8, steps = points.length * 4) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), loop, 'catmullrom', 0.5)
  return new THREE.TubeGeometry(curve, steps, r, sides, loop)
}

/** The corded seam round a cushion's edge: a rounded rectangle w × d, lying flat at height 0. */
export function piping(w: number, d: number, round: number, r = 0.35) {
  return once(['p', r1(w), r1(d), r1(round), r].join(), () => {
    const pts: [number, number, number][] = []
    const R = Math.min(round, w / 2 - 0.1, d / 2 - 0.1)
    for (const [sx, sz, a0] of [
      [1, 1, 0],
      [-1, 1, 1],
      [-1, -1, 2],
      [1, -1, 3],
    ])
      for (let i = 0; i <= 4; i++) {
        const a = ((a0 + i / 4) * Math.PI) / 2
        pts.push([sx * (w / 2 - R) + Math.cos(a) * R, 0, sz * (d / 2 - R) + Math.sin(a) * R])
      }
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), true, 'catmullrom', 0.1), 56, r, 6, true)
  })
}

/** A pillow lying flat round the origin: full in the middle, thin at its seam, its corners drawn out. */
export function pillow(w: number, h: number, d: number, seed = 1): THREE.BufferGeometry {
  return once(['l', r1(w), r1(h), r1(d), seed].join(), () => {
    const face = (s: number) =>
      sheet(18, 14, (u, v) => {
        const x = Math.sin((u * 2 - 1) * Math.PI * 0.5) * 0.5 + (u * 2 - 1) * 0.5
        const z = Math.sin((v * 2 - 1) * Math.PI * 0.5) * 0.5 + (v * 2 - 1) * 0.5
        const full = Math.pow(Math.max(0, (1 - x * x * x * x) * (1 - z * z * z * z)), 0.55)
        // Its sides drawn in between the corners.
        const px = x * (w / 2) * (1 - 0.06 * (1 - z * z))
        const pz = z * (d / 2) * (1 - 0.08 * (1 - x * x))
        // Pleats running in from the corners.
        const a = Math.atan2(Math.abs(z), Math.abs(x))
        const pleat = Math.sin(a * 14 + seed) * 0.5 * Math.pow(Math.max(Math.abs(x), Math.abs(z)), 3) * full
        const n = noise(px * 0.07, s * 3, pz * 0.07, seed) * 1 + noise(px * 0.2, s * 5, pz * 0.2, seed) * 0.35
        const y = s * (h / 2) * full + (n + pleat) * 0.7 * full
        return s > 0 ? [px, y, pz] : [-px, y, pz]
      })
    return smooth(mergeGeometries([face(1), face(-1)])!)
  })
}

/**
 * A cover lying over a bed w × d (its head end at −z) at height 0, hanging `side` down its sides and `foot` over its
 * end, soft and creased, in folds where it hangs. `part`: only a strip of it, between two distances down from its head
 * (cm), lying `lift` over the rest and hanging `less` short of it: what lies on it, folding as it does.
 */
export function cover(w: number, d: number, side: number, foot: number, puff: number, seed = 1, part?: { from: number; to: number; lift: number; less: number }): THREE.BufferGeometry {
  return once(['v', r1(w), r1(d), r1(side), r1(foot), r1(puff), seed, part ? Object.values(part).map(r1).join('/') : ''].join(), () => {
    const lift = part?.lift ?? 0
    const all = d + foot
    const [v0, v1] = part ? [part.from / all, Math.min(1, part.to / all)] : [0, 1]
    const wide = w + 2 * (side - (part?.less ?? 0))
    const R = 4.5
    const nu = Math.min(96, Math.round(wide / 3))
    const nv = Math.max(6, Math.min(96, Math.round((all * (v1 - v0)) / 3)))
    return sheet(nu, nv, (u, v) => {
      const U = (u - 0.5) * wide
      const V = -d / 2 + (v0 + v * (v1 - v0)) * all
      const sx = Math.sign(U)
      const du = Math.max(0, Math.abs(U) - (w / 2 - R))
      const dv = Math.max(0, V - (d / 2 - R))
      const o = Math.hypot(du, dv)
      const wrinkle = noise(U * 0.045, 0, V * 0.045, seed) * 1.1 + noise(U * 0.11 + V * 0.05, 1, V * 0.09, seed + 3) * 0.75 + noise(U * 0.3, 2, V * 0.24, seed + 5) * 0.2
      if (o < 1e-6) {
        const ex = 1 - Math.pow(Math.abs(U) / (w / 2), 4)
        return [U, puff * (0.55 + 0.45 * Math.max(0, ex)) + wrinkle * puff * 0.22 + lift, V]
      }
      const quarter = (R * Math.PI) / 2
      const a = Math.min(o, quarter) / R
      const down = R * (1 - Math.cos(a)) + Math.max(0, o - quarter)
      // Folds, deeper the lower it hangs.
      const along = du > dv ? V : U * 1.03 + 40
      const fold = Math.sin(along * 0.19 + noise(along * 0.03, 3, seed, seed) * 4) * Math.min(1, down / 22) * 1.3
      const out = R * Math.sin(a) + fold + Math.min(1, down / 8) * 2.6 + lift * Math.min(1, o / 3)
      const base = puff * 0.55 + wrinkle * puff * 0.22 * Math.max(0, 1 - o / 8)
      return [Math.sign(sx) * (Math.min(Math.abs(U), w / 2 - R) + (du / o) * out), base - down + lift * Math.max(0, 1 - o / 8), Math.min(V, d / 2 - R) + (dv / o) * out]
    })
  })
}

/**
 * A board bent round an upright axis: `w` across, `h` high, `t` thick, its middle `bend` further back (−z) than its
 * ends; its edges rounded. Its foot at height 0.
 */
export function bent(w: number, h: number, t: number, bend: number, lean = 0): THREE.BufferGeometry {
  return once(['b', r1(w), r1(h), r1(t), r1(bend), lean].join(), () => {
    const n = 16
    const m = 14
    // Round its section (up the front, over, down the back), swept across.
    const g = sheet(n, m, (u, v) => {
      const x = (0.5 - u) * w
      const a = v * Math.PI * 2
      const c = Math.cos(a)
      const s = Math.sin(a)
      // A rounded slab: a superellipse.
      const e = (q: number, p: number) => Math.sign(q) * Math.pow(Math.abs(q), p)
      const end = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u * 2 - 1), 14)), 0.5)
      const y = h / 2 + e(s, 0.35) * (h / 2) * (0.8 + 0.2 * end)
      const z = e(c, 0.6) * (t / 2) * (0.25 + 0.75 * end) - bend * (1 - Math.pow(u * 2 - 1, 2)) - lean * (y / Math.max(h, 1))
      return [x, y, z]
    })
    return smooth(g)
  })
}

/**
 * A leaf from its stalk at the origin out along +z, `l` long and `w` wide, folded a little along its rib and drooping
 * by `droop` at its tip. `lobes`: cut in from its edge, as a monstera's.
 */
export function leaf(l: number, w: number, droop: number, lobes = 0): THREE.BufferGeometry {
  const nu = 6
  const nv = lobes ? 22 : 10
  return sheet(nu, nv, (u, v) => {
    const s = u * 2 - 1
    const shape = lobes ? Math.pow(Math.sin(Math.PI * Math.pow(v, 0.62)), 0.7) : Math.pow(Math.sin(Math.PI * Math.pow(v, 0.8)), 0.85)
    const cut = lobes ? 1 - 0.5 * Math.pow(Math.abs(Math.sin(v * Math.PI * lobes)), 5) * Math.pow(Math.abs(s), 2) : 1
    const x = s * (w / 2) * shape * cut
    const fold = Math.abs(s) * shape * w * 0.12
    const wave = Math.sin(v * 9 + s * 2) * w * 0.02 * Math.abs(s)
    return [x, fold + wave - droop * v * v, v * l]
  })
}

/** A box tapering from (w0, d0) at its foot to (w1, d1) at its top, `h` high. */
export function taper(w0: number, d0: number, w1: number, d1: number, h: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(1, h, 1).toNonIndexed()
  const p = g.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) > 0
    p.setXYZ(i, p.getX(i) * (t ? w1 : w0), p.getY(i) + h / 2, p.getZ(i) * (t ? d1 : d0))
  }
  g.computeVertexNormals()
  return g
}
