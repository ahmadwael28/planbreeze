/**
 * Viewpoints: places to see the home from, in each room and around it, so people can look around the 3D model without
 * steering the camera themselves. Where exactly is worked out on going there (see `viewsFrom`), from how the room is
 * then. Plus the camera lens presets.
 */
import * as THREE from 'three'
import { create } from 'zustand'
import { bbox, labelPoint } from '@/model/geometry'
import type { Reach, Spot } from '@/model/itemView'
import { roomViews } from '@/model/roomView'
import type { View } from '@/model/roomView'
import type { Floor, Project } from '@/model/types'
import { SLAB } from '@/three/buildScene'
import { t } from '@/i18n'

/** Plan units (cm) to 3D world units (m). */
const M = 0.01
const UP = new THREE.Vector3(0, 1, 0)

/**
 * The viewpoint the camera's at (or on its way to): one gone to, or the room it's walked into since; and the room it
 * stands in, if it's in one. Apart from the viewer, which walking from room to room would otherwise render again.
 */
export const useWhere = create<{ id: string | null; room: string | null }>(() => ({ id: null, room: null }))

export interface Viewpoint {
  id: string
  label: string
  kind: 'room' | 'saved' | 'outside'
  /** The room it's in, or the SavedView it is. */
  of?: string
  /** Arrow showing which corner of the plan an outside viewpoint is at. */
  arrow?: string
  /** Where its marker is drawn (world, m), from outside: over the walls of its room, where one looks in from above. */
  marker: THREE.Vector3
  /** Where it's seen from, best first: what the picture takes in, and the doors shut by hand, may change it. */
  views: (lens: Reach, closed: Record<string, boolean>) => Seen[]
}

/** Where the camera stands, and what it looks at (world, m). */
export interface Seen {
  eye: THREE.Vector3
  look: THREE.Vector3
}

/** A room's views, kept until something on its floor changes. */
const kept = new WeakMap<Floor, Map<string, View[]>>()
function viewsFrom(floor: Floor, roomId: string, lens: Reach, closed: Record<string, boolean>): View[] {
  const key = [roomId, lens.h.toFixed(2), lens.v.toFixed(2), JSON.stringify(closed)].join()
  let mine = kept.get(floor)
  if (!mine) kept.set(floor, (mine = new Map()))
  let views = mine.get(key)
  if (!views) mine.set(key, (views = roomViews(floor.rooms.find((r) => r.id === roomId)!, floor, lens, closed)))
  return views
}

const CORNERS = [
  // (Which side of the home, across and down the plan.)
  { sx: 1, sz: 1, arrow: '↘', name: 'bottom-right', label: 'Outside, bottom-right' },
  { sx: -1, sz: 1, arrow: '↙', name: 'bottom-left', label: 'Outside, bottom-left' },
  { sx: -1, sz: -1, arrow: '↖', name: 'top-left', label: 'Outside, top-left' },
  { sx: 1, sz: -1, arrow: '↗', name: 'top-right', label: 'Outside, top-right' },
] as const

/** Height of a floor's level above the ground floor (cm). */
export function floorBase(project: Project, floorId: string) {
  const idx = Math.max(
    0,
    project.floors.findIndex((f) => f.id === floorId),
  )
  return project.floors.slice(0, idx).reduce((s, f) => s + f.height + SLAB, 0)
}

/** Viewpoints for the given floor: one per room, the user's saved views, then four around the outside. */
export function computeViewpoints(project: Project, floorId: string): Viewpoint[] {
  const floor = project.floors.find((f) => f.id === floorId) ?? project.floors[0]
  if (!floor) return []
  const base = floorBase(project, floor.id)
  const at = (p: Spot) => new THREE.Vector3(p.x * M, (base + p.h) * M, p.y * M)
  const rooms = floor.rooms.filter((r) => r.points.length >= 3)
  const out: Viewpoint[] = rooms.map((room, i) => ({
    id: `room:${room.id}`,
    of: room.id,
    label: room.name.trim() || t('Room {n}', { n: i + 1 }),
    kind: 'room',
    marker: at({ ...labelPoint(room.points), h: floor.height }),
    views: (lens, closed) => viewsFrom(floor, room.id, lens, closed).map((v) => ({ eye: at(v.eye), look: at(v.look) })),
  }))
  for (const v of floor.views ?? []) {
    out.push({
      id: `saved:${v.id}`,
      of: v.id,
      label: v.name,
      kind: 'saved',
      marker: at({ ...v.eye, h: Math.max(v.eye.h, floor.height) }),
      // Just as it was saved.
      views: () => [{ eye: at(v.eye), look: at(v.look) }],
    })
  }
  if (!rooms.length) return out

  const b = bbox(rooms.flatMap((r) => r.points))
  const w = b.maxX - b.minX
  const d = b.maxY - b.minY
  const r = Math.max(w, d, 300)
  const cx = (b.minX + b.maxX) / 2
  const cz = (b.minY + b.maxY) / 2
  const look = new THREE.Vector3(cx * M, (base + floor.height * 0.3) * M, cz * M)
  const corners = [b.minX, b.maxX].flatMap((x) => [b.minY, b.maxY].flatMap((y) => [0, floor.height].map((h) => at({ x, y, h }))))
  for (const c of CORNERS) {
    const eye = new THREE.Vector3((cx + c.sx * (w / 2 + r * 0.6)) * M, (base + floor.height + r * 0.75) * M, (cz + c.sz * (d / 2 + r * 0.6)) * M)
    out.push({
      id: `out:${floor.id}:${c.name}`,
      label: t(c.label),
      kind: 'outside',
      arrow: c.arrow,
      marker: eye,
      views: (lens) => [{ eye: farEnough(eye, look, corners, lens), look: look.clone() }],
    })
  }
  return out
}

/** Back from what's looked at, the way `eye` is, as far as it takes for all of these to be in the picture. */
function farEnough(eye: THREE.Vector3, look: THREE.Vector3, all: THREE.Vector3[], lens: Reach): THREE.Vector3 {
  const ahead = look.clone().sub(eye).normalize()
  const side = new THREE.Vector3().crossVectors(ahead, UP).normalize()
  const up = new THREE.Vector3().crossVectors(side, ahead)
  let back = 0
  for (const p of all) {
    const o = p.clone().sub(look)
    // (A little room round it.)
    back = Math.max(back, Math.max(Math.abs(o.dot(side)) / lens.h, Math.abs(o.dot(up)) / lens.v) / 0.9 - o.dot(ahead))
  }
  return look.clone().addScaledVector(ahead, -back)
}

// ---------- camera flights ----------

export interface Flight {
  fromPos: THREE.Vector3
  toPos: THREE.Vector3
  fromQ: THREE.Quaternion
  toQ: THREE.Quaternion
  /** How far to rise mid-flight, to hop over walls instead of passing through them. */
  lift: number
  start: number
  duration: number
  /** How far ahead what's looked at is, on arriving: to turn about it, and zoom to it. */
  reach: number
}

export function planFlight(camera: THREE.Camera, walls: THREE.Object3D[], wallTop: number, eye: THREE.Vector3, look: THREE.Vector3): Flight {
  const from = camera.position.clone()
  const dist = from.distanceTo(eye)
  let lift = 0
  if (walls.length && dist > 0.01) {
    const ray = new THREE.Raycaster(from, eye.clone().sub(from).normalize(), 0, dist)
    if (ray.intersectObjects(walls, false).length) lift = Math.max(0, wallTop + 0.8 - Math.min(from.y, eye.y))
  }
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  return {
    fromPos: from,
    toPos: eye.clone(),
    fromQ: camera.quaternion.clone(),
    toQ: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(eye, look, UP)),
    lift,
    start: performance.now(),
    duration: reduceMotion ? 0 : THREE.MathUtils.clamp(500 + dist * 90, 700, 1600),
    reach: eye.distanceTo(look),
  }
}

/** Move the camera along a flight. Returns true when it has arrived. */
export function stepFlight(f: Flight, camera: THREE.Camera, target: THREE.Vector3): boolean {
  const t = f.duration ? Math.min(1, (performance.now() - f.start) / f.duration) : 1
  const e = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2
  camera.position.lerpVectors(f.fromPos, f.toPos, e)
  camera.position.y += Math.sin(Math.PI * e) * f.lift
  const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(f.fromQ.clone().slerp(f.toQ, e))
  target.copy(camera.position).addScaledVector(forward, t < 1 ? 1 : f.reach)
  return t >= 1
}

// ---------- lens ----------

export type Lens = 'normal' | 'wide' | 'ultra'

/** Horizontal field of view of each lens, in degrees. */
export const LENSES: Record<Lens, { label: string; hint: string; fov: number }> = {
  normal: { label: 'Normal', hint: 'Like your eyes', fov: 75 },
  wide: { label: 'Wide', hint: 'See more of the room', fov: 100 },
  ultra: { label: 'Ultra-wide', hint: 'Most of the room at once', fov: 120 },
}

/** three.js wants a vertical field of view; keep it sensible on tall phone screens. */
export function verticalFov(lens: Lens, aspect: number) {
  const h = LENSES[lens].fov
  const v = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(h) / 2) / aspect))
  return THREE.MathUtils.clamp(v, 30, Math.min(h, 105))
}
