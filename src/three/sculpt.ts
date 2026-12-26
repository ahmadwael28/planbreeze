/**
 * Soft shapes with no seams (a face, a sleeve running into a shoulder), modeled the way clay is: lumps that melt into
 * one another, hollows pressed into them. Each is a `Field`, how far a point is from the surface (cm; inside: less than
 * nothing), and `sculpt` gives the surface itself.
 */
import * as THREE from 'three'

export type Field = (x: number, y: number, z: number) => number
export type P3 = readonly [number, number, number]

/** The nearer of two, melting into each other where they're within `k` of one another. */
export function melt(a: number, b: number, k: number) {
  const h = Math.max(0, k - Math.abs(a - b))
  return Math.min(a, b) - (h * h) / (4 * k)
}
/** What's in both, its edge rounded over `k`. */
export const within = (a: number, b: number, k: number) => -melt(-a, -b, k)

/** Lumps melted together over `k`. */
export function lump(k: number, ...of: Field[]): Field {
  return (x, y, z) => {
    let d = of[0](x, y, z)
    for (let i = 1; i < of.length; i++) d = melt(d, of[i](x, y, z), k)
    return d
  }
}

/** A limb from `a` to `b`, `ra` thick at one end and `rb` at the other, both round. */
export function bone(a: P3, b: P3, ra: number, rb = ra): Field {
  const [ax, ay, az] = a
  const [bx, by, bz] = [b[0] - ax, b[1] - ay, b[2] - az]
  const l2 = Math.max(1e-9, bx * bx + by * by + bz * bz)
  const rr = ra - rb
  const a2 = l2 - rr * rr
  const il2 = 1 / l2
  return (x, y, z) => {
    const px = x - ax
    const py = y - ay
    const pz = z - az
    const t = px * bx + py * by + pz * bz
    const zz = t - l2
    const [qx, qy, qz] = [px * l2 - bx * t, py * l2 - by * t, pz * l2 - bz * t]
    const x2 = qx * qx + qy * qy + qz * qz
    const y2 = t * t * l2
    const z2 = zz * zz * l2
    const k = Math.sign(rr) * rr * rr * x2
    if (Math.sign(zz) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - rb
    if (Math.sign(t) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - ra
    return (Math.sqrt(x2 * a2 * il2) + t * rr) * il2 - ra
  }
}

/** An egg round `at`, as wide each way as `r` says. */
export function egg(at: P3, r: P3): Field {
  const [cx, cy, cz] = at
  const [ix, iy, iz] = [1 / r[0], 1 / r[1], 1 / r[2]]
  const least = Math.min(...r)
  return (x, y, z) => {
    const a = (x - cx) * ix
    const b = (y - cy) * iy
    const c = (z - cz) * iz
    const k0 = Math.sqrt(a * a + b * b + c * c)
    const k1 = Math.sqrt(a * a * ix * ix + b * b * iy * iy + c * c * iz * iz)
    return k1 < 1e-9 ? -least : (k0 * (k0 - 1)) / k1
  }
}

/** The same on both sides (x and −x). */
export const paired = (f: Field): Field => (x, y, z) => f(Math.abs(x), y, z)

/** `f`, made round the origin, put where `m` says (moved, turned, and the same size every way). */
export function placed(f: Field, m: THREE.Matrix4): Field {
  const e = m.clone().invert().elements
  const s = Math.hypot(m.elements[0], m.elements[1], m.elements[2])
  return (x, y, z) => s * f(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14])
}

/** Cells to a block: a block that's all well inside or outside isn't looked at further. */
const B = 4

/**
 * The surface of a field in a box, in squares of about `step` (cm). Corners sit right on it and are shaded by its own
 * slope there, so it's smooth however coarse.
 */
export function sculpt(f: Field, lo: P3, hi: P3, step: number): THREE.BufferGeometry {
  const n = [0, 1, 2].map((i) => Math.max(1, Math.ceil((hi[i] - lo[i]) / step / B)) * B)
  const [nx, ny, nz] = n
  const [sx, sy] = [nx + 1, (nx + 1) * (ny + 1)]
  const values = new Float32Array(sy * (nz + 1)).fill(NaN)
  const corner = new Int32Array(sy * (nz + 1)).fill(-1)
  const at = (i: number, j: number, k: number) => {
    const c = i + j * sx + k * sy
    let v = values[c]
    if (v !== v) values[c] = v = f(lo[0] + i * step, lo[1] + j * step, lo[2] + k * step)
    return v
  }
  const position: number[] = []
  const normal: number[] = []
  const index: number[] = []
  const e = step * 0.2
  const slope = [0, 0, 0]
  /** Which way is out there (not made one long); its length. */
  const out = (x: number, y: number, z: number) => {
    const a = f(x + e, y - e, z - e)
    const b = f(x - e, y - e, z + e)
    const c = f(x - e, y + e, z - e)
    const d = f(x + e, y + e, z + e)
    slope[0] = (a - b - c + d) / (4 * e)
    slope[1] = (-a - b + c + d) / (4 * e)
    slope[2] = (-a + b - c + d) / (4 * e)
    return Math.hypot(slope[0], slope[1], slope[2]) || 1
  }
  const cells: number[] = []
  const reach = step * B * 0.5 * Math.sqrt(3) * 1.4
  for (let bk = 0; bk < nz; bk += B)
    for (let bj = 0; bj < ny; bj += B)
      for (let bi = 0; bi < nx; bi += B) {
        const h = B / 2
        if (Math.abs(f(lo[0] + (bi + h) * step, lo[1] + (bj + h) * step, lo[2] + (bk + h) * step)) > reach) continue
        for (let k = bk; k < bk + B; k++)
          for (let j = bj; j < bj + B; j++)
            for (let i = bi; i < bi + B; i++) {
              const v = [at(i, j, k), at(i + 1, j, k), at(i, j + 1, k), at(i + 1, j + 1, k), at(i, j, k + 1), at(i + 1, j, k + 1), at(i, j + 1, k + 1), at(i + 1, j + 1, k + 1)]
              let mask = 0
              for (let c = 0; c < 8; c++) if (v[c] < 0) mask |= 1 << c
              if (mask === 0 || mask === 255) continue
              // Its corner of the surface: in the middle of where the surface crosses the cell's edges…
              let [px, py, pz, m] = [0, 0, 0, 0]
              for (let a = 0; a < 8; a++)
                for (let d = 1; d < 8; d <<= 1) {
                  const b = a | d
                  if (a === b || v[a] < 0 === v[b] < 0) continue
                  const t = v[a] / (v[a] - v[b])
                  px += (a & 1) + (d === 1 ? t : 0)
                  py += ((a >> 1) & 1) + (d === 2 ? t : 0)
                  pz += ((a >> 2) & 1) + (d === 4 ? t : 0)
                  m++
                }
              let x = lo[0] + (i + px / m) * step
              let y = lo[1] + (j + py / m) * step
              let z = lo[2] + (k + pz / m) * step
              // … and then right on it.
              const l = out(x, y, z)
              const by = Math.max(-0.5 * step, Math.min(0.5 * step, f(x, y, z) / l)) / l
              x -= slope[0] * by
              y -= slope[1] * by
              z -= slope[2] * by
              const w = out(x, y, z)
              const c = i + j * sx + k * sy
              corner[c] = position.length / 3
              cells.push(i, j, k)
              position.push(x, y, z)
              normal.push(slope[0] / w, slope[1] / w, slope[2] / w)
            }
      }
  // A square across each edge the surface crosses, between the four cells round it.
  const square = (a: number, b: number, c: number, d: number, flip: boolean) => {
    const [p, q, r, s] = [corner[a], corner[b], corner[c], corner[d]]
    if (p < 0 || q < 0 || r < 0 || s < 0) return
    if (flip) index.push(p, r, q, q, r, s)
    else index.push(p, q, r, q, s, r)
  }
  for (let v = 0; v < cells.length; v += 3) {
    const [i, j, k] = [cells[v], cells[v + 1], cells[v + 2]]
    const c = i + j * sx + k * sy
    const here = at(i, j, k) < 0
    if (j > 0 && k > 0 && here !== at(i + 1, j, k) < 0) square(c - sx - sy, c - sy, c - sx, c, !here)
    if (i > 0 && k > 0 && here !== at(i, j + 1, k) < 0) square(c - 1 - sy, c - sy, c - 1, c, here)
    if (i > 0 && j > 0 && here !== at(i, j, k + 1) < 0) square(c - 1 - sx, c - sx, c - 1, c, !here)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
  geo.setIndex(index)
  return geo
}
