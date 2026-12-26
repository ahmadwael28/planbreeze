/**
 * The ways light goes straight from one room into another, or outside: open sides, doorways, doors, windows. Lamps shine
 * through those between rooms (see lamps), and what's beyond any of them can be seen (see inView).
 */
import * as THREE from 'three'
import { wallFaces } from '@/model/doors'
import { inwardNormal, pointInPolygon, signedArea } from '@/model/geometry'
import { isOutdoor, symbolPose } from '@/model/project'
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
    if (isOutdoor(room)) continue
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
        if (!other || room.id < other) out.push({ rooms: [room.id, other], a: seen(at(from)), b: seen(at(to)), bottom: base * CM, top: (base + floor.height) * CM })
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
    if (o.userData.door) leaves.push(o)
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

/** A room's id, unless it's outside (a balcony, a garden). */
const indoors = (r: Room | undefined | null) => (r && !isOutdoor(r) ? r.id : null)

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
