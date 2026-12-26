/**
 * The two sides of a door. A door stands between two rooms, and each side of it is lit by the one it faces: seen from a
 * dark hall, the door shut on a lit bathroom is dark. So a door's triangles are sorted by the side they're on as its model
 * is made (`sorted`), and what's drawn, and the copy light's worked out from, take each side as a part of its own, in the
 * room it faces as the door is now (`roomFaced`): shut, one on each side; open, it stands in one of them.
 *
 * It's done with the lights and shaders there are: a side only wears its room's.
 */
import * as THREE from 'three'
import type { Doorway } from './lamps'

type Vec = [number, number, number]

/** Which of a mesh's corners are on which side of a door (a mesh's `userData.sides`: plain numbers, copied with it). */
export interface Sides {
  /** This many are on the side that faces the door's own room (`n`); the rest, after them, on the other. */
  front: number
  /** Out of that side, square to the door, and the middle of the leaf: in the mesh's own space. */
  n: Vec
  at: Vec
  /** It stays put (a frame, a fixed panel): its sides face what they face. */
  fixed?: boolean
}

/** A triangle turned this square to the door is a face of it, and on the side it faces. */
const SQUARE = 0.7
/** What's square to a leaf no further from its middle than this is its own face (cm); further out, it's a handle's. */
const LEAF = 3
/** Off by less than this is on the line (cm). */
const HAIR = 0.02

const _a = new THREE.Vector3()
const _b = new THREE.Vector3()
const _c = new THREE.Vector3()

/** How far each corner of a geometry with no index is along `n`, and how square to it each triangle is, by its size. */
function along(geo: THREE.BufferGeometry, n: Vec) {
  const p = geo.getAttribute('position')
  const far = Float32Array.from({ length: p.count }, (_, i) => p.getX(i) * n[0] + p.getY(i) * n[1] + p.getZ(i) * n[2])
  const count = Math.floor(p.count / 3)
  const square = new Float32Array(count)
  const area = new Float32Array(count)
  for (let t = 0; t < count; t++) {
    _a.fromBufferAttribute(p, t * 3)
    _b.fromBufferAttribute(p, t * 3 + 1).sub(_a)
    _c.fromBufferAttribute(p, t * 3 + 2).sub(_a)
    _b.cross(_c)
    const l = _b.length()
    area[t] = l / 2
    square[t] = l > 0 ? (_b.x * n[0] + _b.y * n[1] + _b.z * n[2]) / l : 0
  }
  return { far, square, area }
}

/** The middle of a leaf along `n`: half way between its two faces (0 without any). */
export function middleOf(geos: THREE.BufferGeometry[], n: Vec): number {
  const sum = [0, 0]
  const all = [0, 0]
  for (const geo of geos) {
    const { far, square, area } = along(geo, n)
    square.forEach((s, t) => {
      if (Math.abs(s) < 0.95) return
      const k = s > 0 ? 0 : 1
      sum[k] += ((far[t * 3] + far[t * 3 + 1] + far[t * 3 + 2]) / 3) * area[t]
      all[k] += area[t]
    })
  }
  const faces = [0, 1].filter((k) => all[k] > 0).map((k) => sum[k] / all[k])
  return faces.length ? faces.reduce((x, y) => x + y, 0) / faces.length : 0
}

/** Whether a triangle (its corners `i`) lies in one of a box's faces, but for the two along `n`. */
function outer(geo: THREE.BufferGeometry, i: number[], n: Vec, box: THREE.Box3) {
  const p = geo.getAttribute('position')
  return [0, 1, 2].some((axis) => {
    if (Math.abs(n[axis]) > SQUARE) return false
    return [box.min, box.max].some((end) => i.every((x) => Math.abs(p.getComponent(x, axis) - end.getComponent(axis)) < HAIR))
  })
}

/**
 * The same shape (with no index), its triangles in front of the plane at `mid` along `n` first, then those behind it; and
 * how many corners are in front. What goes through from one side to the other (a frame, the rails round a leaf's panels) is
 * cut at the plane; but a leaf's own outer edges, those of its `box` (without one, all there are), are on the side `edge`
 * it stands at.
 */
export function sorted(geo: THREE.BufferGeometry, n: Vec, mid: number, edge?: 1 | -1, box?: THREE.Box3): { geo: THREE.BufferGeometry; front: number } {
  const { far, square } = along(geo, n)
  const names = Object.keys(geo.attributes)
  const from = names.map((k) => geo.getAttribute(k) as THREE.BufferAttribute)
  /** Each side's corners, one after another: all of an attribute's numbers for each. */
  const to = [1, -1].map(() => from.map(() => [] as number[]))
  type Corner = number[][]
  const corner = (i: number): Corner => from.map((a) => Array.from({ length: a.itemSize }, (_, k) => a.array[i * a.itemSize + k]))
  const put = (side: number, corners: Corner[]) => corners.forEach((c) => c.forEach((v, k) => to[side > 0 ? 0 : 1][k].push(...v)))
  for (let t = 0; t < square.length; t++) {
    const i = [t * 3, t * 3 + 1, t * 3 + 2]
    const d = i.map((x) => far[x] - mid)
    const whole = i.map(corner)
    const middle = (d[0] + d[1] + d[2]) / 3
    if (Math.abs(square[t]) > SQUARE && Math.abs(middle) < LEAF) put(square[t], whole)
    else if (Math.min(...d) >= -HAIR) put(1, whole)
    else if (Math.max(...d) <= HAIR) put(-1, whole)
    else if (edge && (!box || outer(geo, i, n, box))) put(edge, whole)
    else {
      // Cut: what's left of it on each side, going round its corners.
      for (const side of [1, -1]) {
        const left: Corner[] = []
        whole.forEach((c, k) => {
          const j = (k + 1) % 3
          const [here, next] = [d[k] * side, d[j] * side]
          if (here >= 0) left.push(c)
          if (here * next < 0) left.push(c.map((v, a) => v.map((x, m) => x + ((whole[j][a][m] - x) * here) / (here - next))))
        })
        for (let k = 1; k + 1 < left.length; k++) put(side, [left[0], left[k], left[k + 1]])
      }
    }
  }
  const out = new THREE.BufferGeometry()
  names.forEach((k, a) => out.setAttribute(k, new THREE.Float32BufferAttribute([...to[0][a], ...to[1][a]], from[a].itemSize)))
  return { geo: out, front: to[0][0].length / from[0].itemSize }
}

/** Say a mesh is all on one side of a door (1: the one `like` has in front). */
export function onSide(mesh: THREE.Mesh, side: number, like: Omit<Sides, 'front'>) {
  const g = mesh.geometry
  mesh.userData.sides = { ...like, front: side > 0 ? (g.index ?? g.getAttribute('position')).count : 0 } satisfies Sides
}

/** A door's opening through a wall (cm): its middle on the floor, which way its own room is, and where in it the door shuts, that way. */
export interface Through {
  x: number
  z: number
  n: [number, number]
  width: number
  bottom: number
  top: number
  /** Half the wall's thickness, and a hair. */
  deep: number
  plane: number
}

/**
 * A wall's faces (with no index) without those round a door's opening; and those, on either side of where the door shuts:
 * each side's are lit by its room, as the door is (its own room's first).
 */
export function openingSides(geo: THREE.BufferGeometry, d: Through): { rest: THREE.BufferGeometry; round: [THREE.BufferGeometry, THREE.BufferGeometry] } | null {
  const p = geo.getAttribute('position')
  const nor = geo.getAttribute('normal')
  const near = (i: number, up: boolean) => {
    const [x, z] = [p.getX(i) - d.x, p.getZ(i) - d.z]
    if (Math.abs(x * d.n[0] + z * d.n[1]) > d.deep || Math.abs(x * d.n[1] - z * d.n[0]) > d.width / 2 + 0.2) return false
    // (Beside it, the wall's own ends: they're as high as it is.)
    return !up || (p.getY(i) > d.bottom - 0.2 && p.getY(i) < d.top + 0.2)
  }
  const [round, rest]: number[][] = [[], []]
  for (let i = 0; i < p.count; i += 3) {
    const of = Math.abs(nor.getX(i) * d.n[0] + nor.getZ(i) * d.n[1]) < 0.5 && [i, i + 1, i + 2].every((k) => near(k, Math.abs(nor.getY(i)) > 0.5))
    ;(of ? round : rest).push(i, i + 1, i + 2)
  }
  if (!round.length) return null
  const n: Vec = [d.n[0], 0, d.n[1]]
  const { geo: cut, front } = sorted(some(geo, round), n, d.x * n[0] + d.z * n[2] + d.plane)
  const all = Array.from({ length: cut.getAttribute('position').count }, (_, i) => i)
  return { rest: some(geo, rest), round: [some(cut, all.slice(0, front)), some(cut, all.slice(front))] }
}

/** Some of a geometry's corners, by number, as one of its own (with no index). */
export function some(geo: THREE.BufferGeometry, corners: number[]) {
  const g = new THREE.BufferGeometry()
  for (const [name, a] of Object.entries(geo.attributes)) {
    const arr = new Float32Array(corners.length * a.itemSize)
    corners.forEach((from, to) => {
      for (let k = 0; k < a.itemSize; k++) arr[to * a.itemSize + k] = a.getComponent(from, k)
    })
    g.setAttribute(name, new THREE.BufferAttribute(arr, a.itemSize))
  }
  return g
}

const _at = new THREE.Vector3()
const _n = new THREE.Vector3()

/** The room one side of a door (1: its front) faces, where the mesh is now (null: outside). */
export function roomFaced(way: Doorway, sides: Sides, side: 1 | -1, matrixWorld: THREE.Matrix4): string | null {
  const [ux, uz] = [way.b.x - way.a.x, way.b.z - way.a.z]
  const len = Math.hypot(ux, uz) || 1
  _at.set(...sides.at).applyMatrix4(matrixWorld)
  _n.set(...sides.n).transformDirection(matrixWorld)
  // Toward the first of its two rooms, square to the wall: how much this side faces that way, and how far that way it is.
  const facing = ((_n.z * ux - _n.x * uz) / len) * side
  const [x, z] = [_at.x - way.a.x, _at.z - way.a.z]
  const off = (z * ux - x * uz) / len
  const t = (x * ux + z * uz) / (len * len)
  // Across the doorway, it's between them; swung open or slid aside, it's in one, both its sides.
  const across = sides.fixed || (Math.abs(facing) > SQUARE && t > 0 && t < 1)
  return way.rooms[(across ? facing : off) >= 0 ? 0 : 1]
}
