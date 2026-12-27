/**
 * Rooms with no wall between them (an open space divided in two, for its floors or its lights) are one space, and are to
 * look it: a wall that runs on past the line can't change color there. But each room has light of its own (see
 * roomLight), and what two grids of probes make of the same spot is never quite the same.
 *
 * So one of the two takes the other's light at the line, and goes over to its own a little way in: `beside` says which
 * takes whose, and where. One of each pair is enough, and no room has to take more than one other's.
 */
import { pointInPolygon } from '@/model/geometry'
import type { Doorway } from './lamps'
import type { LitRoom } from './roomLight'

/** Whose light a room takes along its open side. */
export interface Beside {
  to: string
  /** The lines between the two, seen from above (m), the room itself on the left of each (going from a to b, y down the plan). */
  lines: { a: { x: number; z: number }; b: { x: number; z: number } }[]
  /** How far in from them it's got back to its own (m). */
  wide: number
}

/** As many lines between two rooms as shaders go over (see shaderPatches). */
export const LINES = 4
/** Usually that far in. */
const WIDE = 1.6
const CM = 0.01

/** Which rooms take whose light at their open sides. */
export function besides(rooms: LitRoom[], doorways: Doorway[]): Map<string, Beside> {
  const next = new Map<string, Map<string, Doorway[]>>()
  for (const d of doorways) {
    if (!d.side) continue
    for (const [from, to] of [d.rooms, [...d.rooms].reverse()]) {
      if (!from || !to) continue
      const of = next.get(from) ?? new Map<string, Doorway[]>()
      next.set(from, of.set(to, [...(of.get(to) ?? []), d]))
    }
  }
  // The one the most others are open to first; of two alike the plainer in shape (round a corner, probes are in the walls).
  const known = rooms.filter((r) => next.has(r.id)).sort((a, b) => next.get(b.id)!.size - next.get(a.id)!.size || boxy(b) - boxy(a))
  const out = new Map<string, Beside>()
  const seen = new Set<string>()
  for (const first of known) {
    if (seen.has(first.id)) continue
    seen.add(first.id)
    const queue = [first.id]
    for (let at = queue.shift(); at; at = queue.shift()) {
      for (const [id, ways] of next.get(at)!) {
        const room = rooms.find((r) => r.id === id)
        if (seen.has(id) || !room) continue
        seen.add(id)
        queue.push(id)
        const lines = ways.slice(0, LINES).map((d) => facing(d, room))
        // (By the time it gets to its next open side it's all its own: that's what's taken there.)
        const others = [...next.get(id)!].filter(([o]) => o !== at).flatMap(([, w]) => w)
        const room0 = Math.min(...others.flatMap((o) => ways.map((w) => apart(o, w))))
        out.set(id, { to: at, lines, wide: Math.max(0.4, Math.min(WIDE, room0)) })
      }
    }
  }
  return out
}

/** Whether any of a box (its corners seen from above, m) comes so near its room's open side that it takes some of the next one's light. */
export function comesBeside({ lines, wide }: Beside, lo: { x: number; z: number }, hi: { x: number; z: number }) {
  return lines.some(({ a, b }) => {
    const len = Math.hypot(b.x - a.x, b.z - a.z) || 1
    // (What reaches over the line takes all of it, up to a meter past: see besideAt.)
    const past = { x: (b.z - a.z) / len, z: -(b.x - a.x) / len }
    const xs = [a.x, b.x, a.x + past.x, b.x + past.x]
    const zs = [a.z, b.z, a.z + past.z, b.z + past.z]
    return lo.x < Math.max(...xs) + wide && hi.x > Math.min(...xs) - wide && lo.z < Math.max(...zs) + wide && hi.z > Math.min(...zs) - wide
  })
}

/** A line with the room on its left. */
function facing(d: Doorway, room: LitRoom): Beside['lines'][number] {
  const len = Math.hypot(d.b.x - d.a.x, d.b.z - d.a.z) || 1
  const off = 0.03
  const p = { x: (d.a.x + d.b.x) / 2 - ((d.b.z - d.a.z) / len) * off, y: (d.a.z + d.b.z) / 2 + ((d.b.x - d.a.x) / len) * off }
  return pointInPolygon({ x: p.x / CM, y: p.y / CM }, room.points) ? { a: d.a, b: d.b } : { a: d.b, b: d.a }
}

/** How near two lines come to each other, by their ends. */
function apart(p: Doorway, q: Doorway) {
  const to = (e: { x: number; z: number }, d: Doorway) => {
    const u = { x: d.b.x - d.a.x, z: d.b.z - d.a.z }
    const t = Math.max(0, Math.min(1, ((e.x - d.a.x) * u.x + (e.z - d.a.z) * u.z) / Math.max(1e-6, u.x * u.x + u.z * u.z)))
    return Math.hypot(e.x - d.a.x - u.x * t, e.z - d.a.z - u.z * t)
  }
  return Math.min(to(p.a, q), to(p.b, q), to(q.a, p), to(q.b, p))
}

/** How much of the box round it a room fills (1: it's one). */
function boxy(r: LitRoom) {
  const xs = r.points.map((p) => p.x)
  const ys = r.points.map((p) => p.y)
  const area = Math.abs(r.points.reduce((n, p, i) => n + p.x * r.points[(i + 1) % r.points.length].y - r.points[(i + 1) % r.points.length].x * p.y, 0)) / 2
  return area / Math.max(1, (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys)))
}
