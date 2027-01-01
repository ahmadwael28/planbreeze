/**
 * Moulded stone, plaster and wrought iron, as plain shapes: what a classic railing (model/railing) and the surround of a
 * door or window (model/surround) are built of. Few faces, shaded to look rounder than they are, and each railing's (and
 * each surround's) in one shape for its stone and one for its iron.
 */
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { CLASSIC, classicHeights, onRun, POST_CAP, POST_OVER } from '@/model/railing'
import type { ClassicPost, ClassicRailing, ClassicRun, RailingLook } from '@/model/railing'
import { CAP, CORNICE, PLINTH, PROUD } from '@/model/surround'
import type { SurroundBuilt } from '@/model/surround'
import { laid } from './surfaces'

type V3 = [number, number, number]
type V2 = [number, number]

/** Where a shape's own x, y and z are. */
interface Frame {
  o: THREE.Vector3
  x: THREE.Vector3
  z: THREE.Vector3
}

const UP = new THREE.Vector3(0, 1, 0)

/** Faces put together one at a time, each told which way it looks: so they're the right way round, whichever way the frame is. */
class Faces {
  private pos: number[] = []
  private nor: number[] = []
  private f: Frame
  constructor(f: Frame) {
    this.f = f
  }

  private at([x, y, z]: V3) {
    return this.f.o.clone().addScaledVector(this.f.x, x).addScaledVector(UP, y).addScaledVector(this.f.z, z)
  }
  private way([x, y, z]: V3) {
    return new THREE.Vector3().addScaledVector(this.f.x, x).addScaledVector(UP, y).addScaledVector(this.f.z, z).normalize()
  }

  tri(p: V3[], n: V3[]) {
    const [a, b, c] = p.map((q) => this.at(q))
    const ways = n.map((q) => this.way(q))
    const face = b.clone().sub(a).cross(c.clone().sub(a))
    if (face.lengthSq() < 1e-8) return
    const order = face.dot(ways[0].clone().add(ways[1]).add(ways[2])) < 0 ? [0, 2, 1] : [0, 1, 2]
    for (const i of order) {
      this.pos.push(...[a, b, c][i].toArray())
      this.nor.push(...ways[i].toArray())
    }
  }

  /** Four corners in turn round it, and the way it looks (at each, or all of it). */
  quad(p: [V3, V3, V3, V3], n: V3 | [V3, V3, V3, V3]) {
    const ns = (Array.isArray(n[0]) ? n : [n, n, n, n]) as [V3, V3, V3, V3]
    this.tri([p[0], p[1], p[2]], [ns[0], ns[1], ns[2]])
    this.tri([p[0], p[2], p[3]], [ns[0], ns[2], ns[3]])
  }

  get geometry() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3))
    return g
  }
}

/** Two faces of a moulding that meet flatter than this are shaded as one curve. */
const SMOOTH = Math.cos((42 * Math.PI) / 180)

/** The ways each piece of a line looks at its two ends (to the right of the way it goes), run together where it bends gently. */
function shading(line: V2[], closed: boolean): [V2, V2][] {
  const n = closed ? line.length : line.length - 1
  const own = Array.from({ length: n }, (_, i): V2 => {
    const [a, b] = [line[i], line[(i + 1) % line.length]]
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    return [(b[1] - a[1]) / len, -(b[0] - a[0]) / len]
  })
  const mixed = (i: number, j: number): V2 => {
    const [p, q] = [own[i], own[(j + n) % n]]
    if (!q || (!closed && (j < 0 || j >= n)) || p[0] * q[0] + p[1] * q[1] < SMOOTH) return p
    return [p[0] + q[0], p[1] + q[1]]
  }
  return own.map((_, i) => [mixed(i, i - 1), mixed(i, i + 1)])
}

const turnsLeft = (ring: V2[]) => ring.reduce((s, [x, y], i) => s + x * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * y, 0) > 0

/** A section (z across, y up) run along x, its ends cut square or to a corner: `turn` more for every cm of z. */
function sweep(f: Faces, section: V2[], from: number, to: number, turnFrom = 0, turnTo = 0) {
  const ring = turnsLeft(section) ? section : [...section].reverse()
  const ways = shading(ring, true)
  const a = ([z, y]: V2): V3 => [from + turnFrom * z, y, z]
  const b = ([z, y]: V2): V3 => [to + turnTo * z, y, z]
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length]
    const [n0, n1] = ways[i].map(([z, y]): V3 => [0, y, z])
    f.quad([a(p), b(p), b(q), a(q)], [n0, n0, n1, n1])
  })
  const outline = ring.map(([z, y]) => new THREE.Vector2(z, y))
  for (const t of THREE.ShapeUtils.triangulateShape(outline, [])) {
    f.tri(t.map((i) => a(ring[i])), [[-1, 0, 0], [-1, 0, 0], [-1, 0, 0]])
    f.tri(t.map((i) => b(ring[i])), [[1, 0, 0], [1, 0, 0], [1, 0, 0]])
  }
}

interface Rect {
  x0: number
  x1: number
  z0: number
  z1: number
}

/**
 * Something square on plan, turned as if on a lathe: from level to level, each so much bigger all round than `r` (or by as
 * much of that as `grow` says for each side; a side left out is against a wall, and has no face), closed top and bottom.
 */
function turned(f: Faces, r: Rect, levels: V2[], grow: { x0?: number; x1?: number; z0?: number; z1?: number } = { x0: 1, x1: 1, z0: 1, z1: 1 }) {
  const ways = shading(levels, false)
  const box = (g: number) => ({ x0: r.x0 - g * (grow.x0 ?? 0), x1: r.x1 + g * (grow.x1 ?? 0), z0: r.z0 - g * (grow.z0 ?? 0), z1: r.z1 + g * (grow.z1 ?? 0) })
  for (let i = 0; i + 1 < levels.length; i++) {
    const [p, q] = [box(levels[i][0]), box(levels[i + 1][0])]
    const [y0, y1] = [levels[i][1], levels[i + 1][1]]
    const [[o0, u0], [o1, u1]] = ways[i]
    const side = (a: V3, b: V3, c: V3, d: V3, out: V2) => {
      const n = (o: number, u: number): V3 => [out[0] * o, u, out[1] * o]
      f.quad([a, b, c, d], [n(o0, u0), n(o0, u0), n(o1, u1), n(o1, u1)])
    }
    if (grow.z1 !== undefined) side([p.x0, y0, p.z1], [p.x1, y0, p.z1], [q.x1, y1, q.z1], [q.x0, y1, q.z1], [0, 1])
    if (grow.z0 !== undefined) side([p.x0, y0, p.z0], [p.x1, y0, p.z0], [q.x1, y1, q.z0], [q.x0, y1, q.z0], [0, -1])
    if (grow.x1 !== undefined) side([p.x1, y0, p.z0], [p.x1, y0, p.z1], [q.x1, y1, q.z1], [q.x1, y1, q.z0], [1, 0])
    if (grow.x0 !== undefined) side([p.x0, y0, p.z0], [p.x0, y0, p.z1], [q.x0, y1, q.z1], [q.x0, y1, q.z0], [-1, 0])
  }
  for (const [[g, y], n] of [
    [levels[0], [0, -1, 0]],
    [levels[levels.length - 1], [0, 1, 0]],
  ] as [V2, V3][]) {
    const b = box(g)
    if (b.x1 - b.x0 > 0.1) f.quad([[b.x0, y, b.z0], [b.x1, y, b.z0], [b.x1, y, b.z1], [b.x0, y, b.z1]], n)
  }
}

/** A square shaft, a panel set into each of its four faces. */
function panelled(f: Faces, w: number, y0: number, y1: number) {
  const h = w / 2
  const edge = Math.max(3, w * 0.17)
  const deep = 1.4
  for (const [nx, nz] of [[0, 1], [0, -1], [1, 0], [-1, 0]] as V2[]) {
    // Across the face, up it, and out of it.
    const at = (u: number, y: number, o: number): V3 => [nx ? nx * o : u, y, nz ? nz * o : u]
    const n: V3 = [nx, 0, nz]
    const outer = [[-h, y0], [h, y0], [h, y1], [-h, y1]] as V2[]
    const inner = [[-h + edge, y0 + edge], [h - edge, y0 + edge], [h - edge, y1 - edge], [-h + edge, y1 - edge]] as V2[]
    if (y1 - y0 < 3 * edge) {
      f.quad(outer.map(([u, y]) => at(u, y, h)) as [V3, V3, V3, V3], n)
      continue
    }
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4
      const [a, b, c, d] = [outer[i], outer[j], inner[j], inner[i]]
      f.quad([at(...a, h), at(...b, h), at(...c, h), at(...d, h)], n)
      // (Its sides slope in a little, so they catch the light.)
      const into = (p: V2): V2 => [p[0] - Math.sign(p[0]) * 0.8, p[1] + (p[1] === inner[0][1] ? 0.8 : -0.8)]
      const look = ([[0, 1], [-1, 0], [0, -1], [1, 0]] as V2[])[i]
      const way: V3 = [nx ? nx * 0.5 : look[0] * 0.87, look[1] * 0.87, nz ? nz * 0.5 : look[0] * 0.87]
      f.quad([at(...d, h), at(...c, h), at(...into(c), h - deep), at(...into(d), h - deep)], way)
      if (i === 0) f.quad(inner.map((p) => at(...into(p), h - deep)) as [V3, V3, V3, V3], n)
    }
  }
}

// ---------- A classic railing ----------

/** A baluster from its foot to its top: how wide, of its widest, and how far up. */
const BALUSTER: V2[] = [
  [1, 0],
  [1, 0.075],
  [0.66, 0.09],
  [0.66, 0.11],
  [0.84, 0.125],
  [0.84, 0.145],
  [0.56, 0.165],
  [0.7, 0.215],
  [0.9, 0.275],
  [0.98, 0.345],
  [0.93, 0.42],
  [0.76, 0.52],
  [0.58, 0.63],
  [0.46, 0.74],
  [0.42, 0.82],
  [0.62, 0.835],
  [0.62, 0.86],
  [0.46, 0.872],
  [0.5, 0.9],
  [0.78, 0.922],
  [1, 0.93],
  [1, 1],
]

const scaled = (levels: V2[], r: number, y0: number, y1: number): V2[] => levels.map(([g, u]) => [g * r, y0 + u * (y1 - y0)])

/** Both sides of a moulding, `half` its width in front and behind `z`: from its foot up, and back down. */
const bothSides = (z: number, side: V2[]): V2[] => [...side.map(([h, y]): V2 => [z + h, y]), ...[...side].reverse().map(([h, y]): V2 => [z - h, y])]

/** The wrought iron's S, from the middle of one scroll round to the other's, in a box 1 high, its middle at 0. */
const S = (() => {
  const N = 21
  const pts: V2[] = [[0, 0]]
  let [x, y] = [0, 0]
  for (let i = 1; i <= N; i++) {
    // Turning faster and faster, a turn and a third in all.
    const way = 8.4 * ((i - 0.5) / N) ** 2.6
    x += Math.cos(way) / N
    y += Math.sin(way) / N
    pts.push([x, y])
  }
  const all = [...pts.slice(1).reverse().map(([a, b]): V2 => [-a, -b]), ...pts]
  const lean = Math.PI / 2 - Math.atan2(y, x)
  const up = all.map(([a, b]): V2 => [a * Math.cos(lean) - b * Math.sin(lean), a * Math.sin(lean) + b * Math.cos(lean)])
  const tall = Math.max(...up.map((p) => p[1])) * 2
  const line = up.map(([a, b]): V2 => [a / tall, b / tall])
  const half = Math.max(...line.map((p) => p[0]))
  // (How high it's furthest to the left, where two back to back touch.)
  return { line, half, touch: line.find((p) => p[0] < 1e-6 - half)![1] }
})()

/** The iron scrolls in a run: an upright at each end and between each pair, two rails, and back-to-back S's. */
function scrolls(run: ClassicRun, [x0, x1]: [number, number], z: number, y0: number, y1: number, base: number): THREE.BufferGeometry[] {
  const o = onRun(run, 0, z)
  const x = new THREE.Vector3(run.dir.x, 0, run.dir.y)
  // (Right way round for shapes made whole, whichever way out is: they're the same from both sides.)
  const place = new THREE.Matrix4().makeBasis(x, UP, x.clone().cross(UP)).setPosition(o.x, base, o.y)
  const out: THREE.BufferGeometry[] = []
  const bar = (w: number, h: number, d: number, cx: number, cy: number) => out.push(new THREE.BoxGeometry(w, h, d).translate(cx, cy, 0).applyMatrix4(place))
  const [lo, hi] = [x0 + 2, x1 - 2]
  const [foot, top] = [y0 + 3.5, y1 - 3.5]
  const tall = top - foot - 1.4
  const round = 0.75
  const wide = 4 * S.half * (tall - 2 * round) + 4 * round + 1.6
  const n = Math.max(1, Math.round((hi - lo) / wide))
  const cell = (hi - lo) / n
  for (let i = 0; i <= n; i++) bar(1.6, y1 - y0, 1.6, lo + i * cell, (y0 + y1) / 2)
  for (const y of [foot, top]) bar(hi - lo, 1.4, 1.8, (lo + hi) / 2, y)
  const high = tall - 2 * round
  // (A little wider or narrower than they'd be by themselves, to fill it.)
  const across = Math.min(high * 1.3, Math.max(high * 0.6, (cell - 1.6 - 4 * round) / (4 * S.half)))
  for (let i = 0; i < n; i++) {
    const mid = lo + (i + 0.5) * cell
    const cy = (foot + top) / 2
    for (const side of [-1, 1]) {
      const at = S.line.map(([a, b]) => new THREE.Vector3(mid + side * (a * across + S.half * across + round), cy + b * high, 0))
      out.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(at), 44, round, 5).applyMatrix4(place))
    }
    // The collar that holds the two together, where they touch.
    bar(3.6, 2.4, 2.4, mid, cy + S.touch * high)
  }
  return out
}

/** A post, a plinth under it and a cap on it with a low point. */
function post(p: ClassicPost, look: RailingLook, base: number): THREE.BufferGeometry {
  const f = new Faces({ o: new THREE.Vector3(p.at.x, base, p.at.y), x: new THREE.Vector3(p.dir.x, 0, p.dir.y), z: new THREE.Vector3(-p.dir.y, 0, p.dir.x) })
  const h = p.width / 2
  const r = { x0: -h, x1: h, z0: -h, z1: h }
  const { base: b } = classicHeights(look.height)
  const top = look.height
  turned(f, r, [[PROUD, 0], [PROUD, b * 0.72], [1.1, b * 0.77], [0.5, b * 0.87], [0, b * 0.95]])
  panelled(f, p.width, b * 0.95, top - 1)
  turned(f, r, [[0, top - 1], [0.9, top - 0.6], [0.9, top + 0.2], [1.5, top + 0.9], [2.6, top + 1.6], [POST_CAP, top + 1.9], [POST_CAP, top + 4.4], [POST_CAP - 0.4, top + 4.9], [0.2 - h, top + POST_OVER]])
  return f.geometry
}

/** A classic railing, standing at `base`: its stone in one shape, and its iron, if it has any. */
export function classicModel(built: ClassicRailing, look: RailingLook, base: number): { stone: THREE.BufferGeometry | null; iron: THREE.BufferGeometry | null } {
  const stone: THREE.BufferGeometry[] = []
  const iron: THREE.BufferGeometry[] = []
  const t = look.thick
  const { base: b, under } = classicHeights(look.height)
  const u = Math.min(1, t / 15)
  const v = b / CLASSIC.base
  const foot = bothSides(t / 2, ([[0, 0], [0, 13.2], [0.5, 13.9], [0.9, 15], [1.7, 16.3], [2.7, 17], [2.7, 17.9], [2, 18.4], [2, 20]] as V2[]).map(([i, y]): V2 => [t / 2 - i * u, y * v]))
  const k = (look.height - under) / CLASSIC.coping
  const over = bothSides(t / 2, ([[3.2, 0], [3.2, 0.9], [2.5, 1.3], [1.3, 1.9], [0.6, 2.8], [0.6, 3.3], [0, 3.3], [0, 6.2], [0.35, 6.75], [1, 7]] as V2[]).map(([i, y]): V2 => [look.coping / 2 - i, under + y * k]))
  const half = built.baluster / 2
  const turnedOne = scaled(BALUSTER, half, b - 0.2, under + 0.2)
  for (const run of built.runs) {
    const o = onRun(run, 0, 0)
    const frame = { o: new THREE.Vector3(o.x, base, o.y), x: new THREE.Vector3(run.dir.x, 0, run.dir.y), z: new THREE.Vector3(run.out.x, 0, run.out.y) }
    const rails = new Faces(frame)
    sweep(rails, foot, run.from, run.to, run.turnFrom, run.turnTo)
    sweep(rails, over, run.from, run.to, run.turnFrom, run.turnTo)
    stone.push(rails.geometry)
    for (const s of run.balusters) {
      const f = new Faces(frame)
      turned(f, { x0: s, x1: s, z0: t / 2, z1: t / 2 }, turnedOne)
      stone.push(f.geometry)
    }
    if (run.scrolls) iron.push(...scrolls(run, run.scrolls, t / 2, b, under, base))
  }
  for (const p of built.posts) stone.push(post(p, look, base))
  return { stone: stone.length ? laid(stone) : null, iron: iron.length ? joined(iron) : null }
}

/** Shapes made whole, as one. */
function joined(parts: THREE.BufferGeometry[]) {
  const flat = parts.map((g) => (g.index ? g.toNonIndexed() : g))
  const all = mergeGeometries(flat)!
  for (const g of [...parts, ...flat]) g.dispose()
  return all
}

// ---------- A surround ----------

/** A pilaster's shaft: flat, or with flutes down its front; its two sides to the wall. */
function shaft(f: Faces, x0: number, x1: number, out: number, y0: number, y1: number, fluted: boolean) {
  const line: V2[] = [[x0, 0], [x0, out]]
  if (fluted) {
    const edge = Math.min(2, (x1 - x0) * 0.12)
    const free = x1 - x0 - 2 * edge
    const n = Math.max(2, Math.round(free / 3.6))
    const each = free / n
    const r = each * 0.38
    const deep = Math.min(r, out * 0.4)
    for (let i = 0; i < n; i++) {
      const c = x0 + edge + (i + 0.5) * each
      for (let k = 0; k <= 6; k++) line.push([c - r * Math.cos((k * Math.PI) / 6), out - deep * Math.sin((k * Math.PI) / 6)])
    }
  }
  line.push([x1, out], [x1, 0])
  const ways = shading(line, false)
  for (let i = 0; i + 1 < line.length; i++) {
    const [a, b] = [line[i], line[i + 1]]
    // (Going along x, out from the wall is on the left.)
    const [n0, n1] = ways[i].map(([x, z]): V3 => [-x, 0, -z])
    f.quad([[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]], [n0, n1, n1, n0])
  }
}

/** A surround in its door's or window's own frame (x across it, y up from `floor`, z out of its room's side): one shape. */
export function surroundModel(b: SurroundBuilt, thick: number, floor: number): THREE.BufferGeometry | null {
  const frame = { o: new THREE.Vector3(0, floor, (b.face * thick) / 2), x: new THREE.Vector3(1, 0, 0), z: new THREE.Vector3(0, 0, b.face) }
  const parts: THREE.BufferGeometry[] = []
  const all = { x0: 1, x1: 1, z1: 1 }
  for (const p of b.pilasters) {
    const f = new Faces(frame)
    const r = { x0: p.x0, x1: p.x1, z0: 0, z1: b.out }
    // (Stood clear of the opening: its plinth and cap go no further into it than it does.)
    const grow = { ...all, [p.x0 < 0 ? 'x1' : 'x0']: 0 }
    const cap = Math.min(CAP, p.y1 * 0.1)
    turned(f, r, [[PROUD, 0], [PROUD, PLINTH - 3], [1, PLINTH - 2.2], [0.3, PLINTH - 0.8], [0, PLINTH]], grow)
    shaft(f, p.x0, p.x1, b.out, PLINTH, p.y1 - cap, b.fluted)
    turned(f, r, [[0, p.y1 - cap], [0.7, p.y1 - cap + 0.3], [0.7, p.y1 - cap * 0.66], [0.2, p.y1 - cap * 0.6], [1, p.y1 - cap * 0.3], [PROUD, p.y1 - cap * 0.24], [PROUD, p.y1]], grow)
    parts.push(f.geometry)
  }
  if (b.head) {
    const f = new Faces(frame)
    const r = { x0: b.head.x0, x1: b.head.x1, z0: 0, z1: b.out }
    const y = b.head.y1 - b.cornice
    const h = y - b.head.y0
    // Its band in two steps, a fillet on top.
    turned(f, r, [[0, b.head.y0], [0, b.head.y0 + h * 0.4], [0.5, b.head.y0 + h * 0.4 + 0.2], [0.5, y - 2], [1.2, y - 1.6], [1.2, y]], all)
    if (b.cornice) {
      const c = b.cornice / CORNICE.h
      const steps: V2[] = [[0, 0], [0.16, 0.5], [0.16, 1.4], [0.24, 2.4], [0.4, 3.4], [0.66, 4.2], [0.66, 4.8], [0.93, 4.8], [0.93, 7.4], [1, 7.8], [1, 9]]
      turned(f, r, steps.map(([g, u]): V2 => [Math.max(1.2, g * CORNICE.out), y + u * c]), { x0: b.cornerOut[0] / CORNICE.out, x1: b.cornerOut[1] / CORNICE.out, z1: 1 })
    }
    parts.push(f.geometry)
  }
  return parts.length ? laid(parts) : null
}
