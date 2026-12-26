/**
 * Which rooms can be seen from where the camera is: its own, and those in line with it through doorways, windows and open
 * sides, one after another. The rest is behind walls, and isn't drawn at all (half of a home, from most places in it).
 *
 * Generous, always: worked out as seen from above, with doors taken as open and openings as wider than they are. Outside
 * and other storeys are always seen.
 */
import * as THREE from 'three'
import { pointInPolygon, projectOnSegment } from '@/model/geometry'
import type { Point } from '@/model/types'
import { openness } from './lamps'
import type { Doorway } from './lamps'
import type { LitRoom } from './roomLight'

const CM = 0.01

interface Flat {
  x: number
  z: number
}

/** What's ahead, seen from above: between these two ways, turning from the first to the second (null: all round). */
export type Cone = [Flat, Flat] | null

/** Openings are taken to be this much wider at each end (m): their frames, and what's round them. */
const WIDER = 0.2
/** A wall's no thicker than this (cm): someone this far out of a room is in its doorway, or has left. */
const WALL = 60
/** Standing this close to an opening (m), all that's beyond it might be seen. */
const IN_IT = 0.45

const cross = (a: Flat, b: Flat) => a.x * b.z - a.z * b.x

/** The part of a cone that goes between two spots, from `eye` (undefined: none of it). */
export function narrow(cone: Cone, eye: Flat, a: Flat, b: Flat): Cone | undefined {
  let from: Flat = { x: a.x - eye.x, z: a.z - eye.z }
  let to: Flat = { x: b.x - eye.x, z: b.z - eye.z }
  if (cross(from, to) < 0) [from, to] = [to, from]
  if (!cone) return [from, to]
  // (Both are less than half way round. Apart: one starts after the other ends, or is behind it.)
  const inside = (c: [Flat, Flat], w: Flat) => cross(c[0], w) >= 0 && cross(w, c[1]) >= 0
  const own: [Flat, Flat] = [from, to]
  const start = inside(cone, from) ? from : inside(own, cone[0]) ? cone[0] : null
  const end = inside(cone, to) ? to : inside(own, cone[1]) ? cone[1] : null
  return start && end ? [start, end] : undefined
}

/** How far a spot is from an opening (m), and its ends, a little wider. */
function opening(d: Doorway, eye: Flat) {
  const ux = d.b.x - d.a.x
  const uz = d.b.z - d.a.z
  const len = Math.hypot(ux, uz) || 1
  const t = Math.max(0, Math.min(1, ((eye.x - d.a.x) * ux + (eye.z - d.a.z) * uz) / (len * len)))
  const w = WIDER / len
  return {
    far: Math.hypot(eye.x - d.a.x - ux * t, eye.z - d.a.z - uz * t),
    a: { x: d.a.x - ux * w, z: d.a.z - uz * w },
    b: { x: d.b.x + ux * w, z: d.b.z + uz * w },
  }
}

/** The rooms seen from `eye` (m), in `room`, looking at `cone`. */
export function roomsInView(eye: Flat, room: string, cone: Cone, doorways: Doorway[], rooms: LitRoom[]): Set<string> {
  const seen = new Set([room])
  const base = rooms.find((r) => r.id === room)?.y0
  for (const r of rooms) if (r.y0 !== base) seen.add(r.id)
  const ways = doorways.map((d) => ({ d, ...opening(d, eye) }))
  const been = new Set<Doorway>()
  const on = (at: string | null, cone: Cone) => {
    for (const w of ways) {
      const k = w.d.rooms.indexOf(at)
      if (k < 0 || been.has(w.d)) continue
      const to = w.d.rooms[1 - k]
      const through = w.far < IN_IT ? cone : narrow(cone, eye, w.a, w.b)
      if (through === undefined) continue
      if (to) seen.add(to)
      been.add(w.d)
      on(to, through)
      been.delete(w.d)
    }
  }
  on(room, cone)
  return seen
}

/** The room a look ends in, seen from above: on from `room` through each opening it meets (null: outside). A shut door ends it. */
function endOf(eye: Flat, way: Flat, room: string, doorways: Doorway[]): string | null {
  let at: string | null = room
  let from = 0
  // (Through more than a few, there's little of it.)
  for (let n = 0; n < 4 && at; n++) {
    let next: { far: number; to: string | null } | null = null
    for (const d of doorways) {
      const k = d.rooms.indexOf(at)
      if (k < 0) continue
      const along = { x: d.b.x - d.a.x, z: d.b.z - d.a.z }
      const to = { x: d.a.x - eye.x, z: d.a.z - eye.z }
      const turn = cross(way, along)
      if (Math.abs(turn) < 1e-9) continue
      const far = cross(to, along) / turn
      const t = cross(to, way) / turn
      if (far <= from || t < 0 || t > 1 || (next && next.far <= far) || openness(d) < 0.5) continue
      next = { far, to: d.rooms[1 - k] }
    }
    if (!next) break
    at = next.to
    from = next.far + 1e-6
  }
  return at
}

/** How much of a picture each room fills, roughly (0 … 1; null: outside), by where looks across it end. */
export function filledBy(eye: Flat, ways: Flat[], room: string, doorways: Doorway[]): Map<string | null, number> {
  const filled = new Map<string | null, number>()
  for (const w of ways) {
    const end = endOf(eye, w, room, doorways)
    filled.set(end, (filled.get(end) ?? 0) + 1 / ways.length)
  }
  return filled
}

/** The room a spot's in (m); in a doorway or a wall, those it's between. */
export function roomsAt(p: { x: number; y: number; z: number }, rooms: LitRoom[]): string[] {
  const at = { x: p.x / CM, y: p.z / CM }
  const level = rooms.filter((r) => p.y > r.y0 * CM - 0.15 && p.y < r.y1 * CM + 0.6)
  const own = level.find((r) => pointInPolygon(at, r.points))
  if (own) return [own.id]
  return level.filter((r) => r.points.some((a, i) => projectOnSegment(at, a, r.points[(i + 1) % r.points.length]).dist < WALL)).map((r) => r.id)
}

/**
 * The room someone stands in, seen from above (cm). A doorway is in none of them, being as deep as its wall: there it's
 * still the one they came from (`last`), or, if they came from elsewhere, the nearer of the two it's between. Taken for
 * outside instead, a home would lose its roof, and all its light be worked out again, at every door walked through.
 */
export function roomStoodIn(at: Point, rooms: { id: string; points: Point[] }[], last: string | null): string | null {
  const own = rooms.find((r) => pointInPolygon(at, r.points))
  if (own) return own.id
  const near = rooms
    .map((r) => {
      const wall = r.points.map((a, i) => projectOnSegment(at, a, r.points[(i + 1) % r.points.length])).reduce((x, y) => (y.dist < x.dist ? y : x), { dist: Infinity, point: at })
      return { id: r.id, dist: wall.dist, x: wall.point.x - at.x, y: wall.point.y - at.y }
    })
    .filter((r) => r.dist < WALL)
    .sort((a, b) => a.dist - b.dist)
  if (last && near.some((r) => r.id === last)) return last
  // Between two: one on either side.
  return near.find((a) => near.some((b) => b !== a && a.x * b.x + a.y * b.y < 0))?.id ?? null
}

const _corner = new THREE.Vector3()

/** Ways across a camera's picture (its matrices up to date), side to side, as seen from above. */
export function waysAcross(camera: THREE.Camera, n = 11): Flat[] {
  const e = camera.projectionMatrix.elements
  return Array.from({ length: n }, (_, i) => {
    const { x, z } = _corner.set((((i + 0.5) / n) * 2 - 1 + e[8]) / e[0], 0, -1).transformDirection(camera.matrixWorld)
    return { x, z }
  })
}

/** What a camera's picture takes in (its matrices up to date), as seen from above. */
export function coneOfCamera(camera: THREE.Camera): Cone {
  const e = camera.projectionMatrix.elements
  return coneOf(
    [-1, 1].flatMap((x) => [-1, 1].map((y) => {
      const { x: a, y: b, z: c } = _corner.set((x + e[8]) / e[0], (y + e[9]) / e[5], -1).transformDirection(camera.matrixWorld)
      return { x: a, y: b, z: c }
    })),
  )
}

/** What a camera sees, from above: its picture's corners, as ways from it (null: all round, looking well up or down). */
export function coneOf(corners: { x: number; y: number; z: number }[]): Cone {
  // Straight up or down is in the picture, or nearly: every way is.
  const mid = corners.reduce((s, c) => ({ x: s.x + c.x, z: s.z + c.z }), { x: 0, z: 0 })
  let [from, to]: Flat[] = [corners[0], corners[0]]
  for (const c of corners) {
    if (c.x * mid.x + c.z * mid.z <= 0.02 * Math.hypot(c.x, c.y, c.z) * Math.hypot(mid.x, mid.z)) return null
    if (cross(c, from) > 0) from = c
    if (cross(to, c) > 0) to = c
  }
  return [from, to]
}
