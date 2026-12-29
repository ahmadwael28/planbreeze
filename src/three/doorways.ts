/**
 * The ways light goes straight from one room into another, or outside: open sides, doorways, doors, windows. Lamps shine
 * through those between rooms (see lamps), and what's beyond any of them can be seen (see inView).
 */
import * as THREE from 'three'
import { wallFaces } from '@/model/doors'
import { inwardNormal, pointInPolygon, signedArea } from '@/model/geometry'
import { isCovered, isOutdoor, railingRuns, symbolPose } from '@/model/project'
import { SYMBOL_MAP } from '@/model/symbols'
import type { Floor, PlanSymbol, Point, Room } from '@/model/types'
import type { Doorway } from './lamps'

const CM = 0.01
/** Along an open side, who's across is looked at this often (cm). */
const STEP = 10

/** The rooms' open sides on a floor whose own floor is at `base` (cm). */
export function openSides(floor: Floor, base: number): Doorway[] {
  const out: Doorway[] = []
  for (const room of floor.rooms) {
    if (isOutdoor(room)) {
      // A covered balcony's a room that's open to the outside over its railing (through one of glass or bars, too).
      const { style = 'glass', height = 105 } = room.railing ?? {}
      const bottom = base + (style === 'solid' ? height : 0)
      for (const { a, b } of isCovered(room) ? railingRuns(room, floor.rooms) : []) out.push({ rooms: [room.id, null], a: seen(a), b: seen(b), bottom: bottom * CM, top: (base + floor.height) * CM })
      continue
    }
    const inward = signedArea(room.points)
    for (const i of room.openEdges ?? []) {
      const a = room.points[i]
      const b = room.points[(i + 1) % room.points.length]
      if (!a || !b) continue
      const n = inwardNormal(a, b, inward)
      const len = Math.hypot(b.x - a.x, b.y - a.y)
      const at = (t: number) => ({ x: a.x + ((b.x - a.x) * t) / len, y: a.y + ((b.y - a.y) * t) / len })
      const across = (t: number) => {
        const p = { x: at(t).x - n.x * 2, y: at(t).y - n.y * 2 }
        return indoors(floor.rooms.find((r) => r.id !== room.id && r.points.length >= 3 && pointInPolygon(p, r.points)))
      }
      const steps = Math.max(1, Math.round(len / STEP))
      let from = 0
      let other = across(len / steps / 2)
      const close = (to: number) => {
        // (Seen from both rooms: once is enough.)
        if (other && room.id >= other) return
        const them = other && floor.rooms.find((r) => r.id === other)
        const past = (end: number) => (them && runsOn(room, them, at(end), n) ? PAST : 0)
        out.push({ rooms: [room.id, other], a: seen(at(from - past(from))), b: seen(at(to + past(to))), bottom: base * CM, top: (base + floor.height) * CM, side: true })
      }
      for (let k = 1; k < steps; k++) {
        const next = across((len * (k + 0.5)) / steps)
        if (next === other) continue
        const t = (len * k) / steps
        close(t)
        from = t
        other = next
      }
      close(len)
    }
  }
  return out
}

/** A side open right up to a wall that runs on past it is taken to reach this far into the wall (cm): light goes along the wall, not cut off at it. */
const PAST = 10

/** Whether a wall goes straight on from one room into the other at `p`, an end of the open side between them (which faces `n`). */
function runsOn(room: Room, other: Room, p: Point, n: Point) {
  const along = (r: Room, way: number) =>
    r.points.some((a, i) => {
      if (r.openEdges?.includes(i)) return false
      const b = r.points[(i + 1) % r.points.length]
      // From this end of the line, square to it.
      return [
        [a, b],
        [b, a],
      ].some(([s, e]) => {
        const len = Math.hypot(e.x - s.x, e.y - s.y)
        return len > 1 && Math.hypot(s.x - p.x, s.y - p.y) < 1 && (((e.x - s.x) * n.x + (e.y - s.y) * n.y) * way) / len > 0.99
      })
    })
  return along(room, 1) && along(other, -1)
}

/** What an opening, a door or a window lets through, if it's in a room's wall: `obj`, as built. */
export function wayThrough(sym: PlanSymbol, floor: Floor, base: number, obj?: THREE.Object3D): Doorway | null {
  const def = SYMBOL_MAP.get(sym.type)
  if (!def?.wall || def.category !== 'Doors & Windows' || !sym.wall) return null
  const [mine, theirs] = wallFaces(sym, floor)
  const rooms: Doorway['rooms'] = [indoors(mine?.room), indoors(theirs?.room)]
  if (rooms[0] === rooms[1]) return null
  const pose = symbolPose(sym, floor.rooms)
  const r = (pose.rotation * Math.PI) / 180
  const half = sym.width / 2 - (sym.type === 'opening' ? 0 : 4)
  const end = (s: number) => seen({ x: pose.x + Math.cos(r) * half * s, y: pose.y + Math.sin(r) * half * s })
  const y = base + (sym.elevation ?? def.sill ?? 0)
  const leaves: THREE.Object3D[] = []
  obj?.traverse((o) => {
    // (Not the flaps of a fan: they're no way in for the light.)
    if (o.userData.door && !o.userData.small) leaves.push(o)
  })
  return {
    rooms,
    a: end(-1),
    b: end(1),
    bottom: y * CM,
    top: (y + sym.height) * CM,
    of: obj,
    // Glass lets it through open or shut.
    leaves: leaves.length && !leaves.every(isGlass) ? leaves : undefined,
  }
}

/** A room's id, unless it's outside: under the open sky (a terrace), or no room at all. */
const indoors = (r: Room | undefined | null) => (r && isCovered(r) ? r.id : null)

const seen = (p: Point) => ({ x: p.x * CM, z: p.y * CM })

/** Whether a door's leaf is mostly glass. */
function isGlass(leaf: THREE.Object3D) {
  const box = new THREE.Box3()
  const size = new THREE.Vector3()
  let [glass, all] = [0, 0]
  leaf.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox()
    box.copy(o.geometry.boundingBox!).getSize(size)
    const area = Math.max(size.x, size.z) * size.y
    all = Math.max(all, area)
    if ((o.material as THREE.Material).transparent) glass = Math.max(glass, area)
  })
  return glass > all * 0.45
}
