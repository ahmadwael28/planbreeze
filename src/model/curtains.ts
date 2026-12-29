/**
 * Curtains and blinds in the way of doors: a hinged door that opens through one (a balcony's, with its curtain drawn over
 * it). While the door's open they're drawn clear of its leaf, as they'd have to be, and back as they were once it's shut.
 * So is a window whose sashes open into the room, or a divided one's lower sash that tilts in as far as one.
 */
import { doorFit, flushSide, HIDDEN_LEAF } from './doors'
import { symbolPose } from './project'
import { panelWidth, startsShut, SYMBOL_MAP } from './symbols'
import type { Floor, PlanSymbol, Point, Room } from './types'
import { SASH_FACE, SASH_T, sashesIn, tiltOf, WINDOW_FRAME } from './windows'

/** Doors whose leaves turn into the room, and how far in from their opening's sides those are hinged (cm). */
const HINGED = new Map<string, number>([
  ['door', 3],
  ['door-double', 3],
  ['door-alu', 5],
  ['door-alu-double', 5],
])
/** How thick a leaf is, and how clear of it a curtain hangs. */
const LEAF = 4.5
const CLEAR = 1.5
/** Curtains can be pushed together this far beside an open door (cm). */
const LEAST = 8

/** A door's leaf that swings through a curtain (or a window's sash that tilts into it), across it as it's built (cm from its middle). */
export interface Across {
  id: string
  /** Where the leaf stands, open, from one side of it to the other. */
  stands: [number, number]
  /** How high it is. */
  top: number
}

/** A point of an item as it's built (x across, z out of the wall), on the plan; and back. */
function frameOf(sym: PlanSymbol, rooms: Room[]) {
  const pose = symbolPose(sym, rooms)
  const r = (pose.rotation * Math.PI) / 180
  const [c, s] = [Math.cos(r), Math.sin(r)]
  const [fx, fz] = [sym.flipX ? -1 : 1, sym.flipY ? -1 : 1]
  return {
    wallT: pose.wallThickness,
    out: (x: number, z: number) => ({ x: pose.x + c * x * fx - s * z * fz, y: pose.y + s * x * fx + c * z * fz }),
    back: (p: { x: number; y: number }) => {
      const [dx, dy] = [p.x - pose.x, p.y - pose.y]
      return { x: (dx * c + dy * s) * fx, z: (dy * c - dx * s) * fz }
    },
  }
}

/** A hinged door's leaf (or a window's sash), on the plan: its hinge, the other side of it there, and its free edge, open and shut. */
export interface Leaf {
  hinge: Point
  face: Point
  tip: Point
  shut: Point
  /** How high its bottom and its top are above the floor. */
  bottom: number
  top: number
}

/** Whether a door, or a window, has leaves that turn into a room. */
const turnsIn = (sym: PlanSymbol) => HINGED.has(sym.type) || sashesIn(sym).length > 0

/** A door's leaves, or a window's sashes, that turn into a room (none on one that slides). */
export function leavesOf(door: PlanSymbol, rooms: Room[]): Leaf[] {
  if (!turnsIn(door)) return []
  const { out, wallT = door.depth } = frameOf(door, rooms)
  const base = door.elevation ?? SYMBOL_MAP.get(door.type)?.sill ?? 0
  if (!HINGED.has(door.type)) {
    return sashesIn(door).map((p) => {
      const [side, x] = p.hinge === 'left' ? [-1, p.x0] : [1, p.x1]
      const wide = p.x1 - p.x0
      const at = { hinge: out(x, SASH_FACE), face: out(x - side * SASH_T, SASH_FACE), tip: out(x, SASH_FACE + wide), shut: out(x - side * wide, SASH_FACE) }
      return { ...at, bottom: base + p.y0, top: base + p.y1 }
    })
  }
  const hidden = door.type.startsWith('door-alu') ? false : doorFit(door) === 'wall'
  const half = door.width / 2 - (hidden ? HIDDEN_LEAF.side : HINGED.get(door.type)!)
  const two = door.type.endsWith('double')
  const leaf = two ? half : 2 * half
  const z = hidden && flushSide(door) < 0 ? -wallT / 2 + 4 : wallT / 2
  // Hinged at that side of the opening, and as far out as it's wide, open.
  return (two ? [-1, 1] : [-1]).map((side) => ({ hinge: out(side * half, z), face: out(side * (half - LEAF), z), tip: out(side * half, z + leaf), shut: out(side * (half - leaf), z), bottom: base, top: base + door.height }))
}

/** The doors' leaves that swing through a curtain or blind. */
export function doorsAcross(sym: PlanSymbol, rooms: Room[], symbols: PlanSymbol[]): Across[] {
  const doors = symbols.filter(turnsIn)
  const windows = symbols.filter((s) => tiltOf(s))
  if (!doors.length && !windows.length) return []
  const { back } = frameOf(sym, rooms)
  const [w, d] = [sym.width / 2, sym.depth / 2]
  const tilted = windows.flatMap((win): Across[] => {
    const { out } = frameOf(win, rooms)
    const { out: lean, top } = tiltOf(win)!
    const half = win.width / 2 - WINDOW_FRAME
    // From its foot, in the wall, to its top edge, end to end.
    const [foot, a, b] = [back(out(0, 0)), back(out(-half, SASH_FACE + lean)), back(out(half, SASH_FACE + lean))]
    const through = Math.min(foot.z, a.z) < d && Math.max(foot.z, a.z) > -d
    const level = Math.abs(a.z - b.z) < 0.2 * Math.abs(a.x - b.x)
    const [x0, x1] = [Math.min(a.x, b.x), Math.max(a.x, b.x)]
    if (!through || !level || x1 < -w + 2 || x0 > w - 2) return []
    return [{ id: win.id, stands: [x0 - CLEAR, x1 + CLEAR], top: (win.elevation ?? SYMBOL_MAP.get(win.type)?.sill ?? 0) + top }]
  })
  const swung = doors.flatMap((door) =>
    leavesOf(door, rooms).flatMap((leaf): Across[] => {
      const [hinge, face, tip, shut] = [back(leaf.hinge), back(leaf.face), back(leaf.tip), back(leaf.shut)]
      // Through it: from one side of it to the other or into it, square to it, somewhere along it.
      const through = Math.min(hinge.z, tip.z) < d && Math.max(hinge.z, tip.z) > -d
      const square = Math.abs(tip.x - hinge.x) < 0.2 * Math.hypot(tip.x - hinge.x, tip.z - hinge.z)
      const along = Math.max(hinge.x, shut.x) > -w + 2 && Math.min(hinge.x, shut.x) < w - 2
      if (!through || !square || !along) return []
      return [{ id: door.id, stands: [Math.min(hinge.x, face.x) - CLEAR, Math.max(hinge.x, face.x) + CLEAR], top: leaf.top }]
    }),
  )
  return [...swung, ...tilted]
}

/**
 * Where a curtain's panel hangs drawn clear of the leaves standing open through it: how far from its end of the track
 * (`end`), and how wide. Beyond the first of them if there's room there, or else beside it, in the doorway.
 */
export function drawnClear(end: -1 | 1, span: number, w: number, across: Pick<Across, 'stands'>[]): { offset: number; width: number } {
  const stack = panelWidth(span, 1)
  const from = (x: number) => (end < 0 ? x + w / 2 : w / 2 - x)
  const leaves = across.map(({ stands: [a, b] }) => [from(a), from(b)].sort((p, q) => p - q)).sort((p, q) => p[0] - q[0])
  let offset = 0
  for (const [near, far] of leaves) {
    if (far <= offset) continue
    if (near - offset >= Math.min(LEAST, stack)) return { offset, width: Math.min(stack, near - offset) }
    offset = far
  }
  return { offset, width: Math.max(LEAST, Math.min(stack, w - offset)) }
}

interface Crossings {
  /** The doors that open through each curtain or blind, and those each door opens through. */
  doors: Map<string, string[]>
  curtains: Map<string, string[]>
}
const found = new WeakMap<Floor, Crossings>()

/** Which doors open through which curtains and blinds on a floor. */
export function crossings(floor: Floor): Crossings {
  const known = found.get(floor)
  if (known) return known
  const out: Crossings = { doors: new Map(), curtains: new Map() }
  for (const s of floor.symbols) {
    if (s.type !== 'curtain' && s.type !== 'blind') continue
    const ids = [...new Set(doorsAcross(s, floor.rooms, floor.symbols).map((a) => a.id))]
    if (ids.length) out.doors.set(s.id, ids)
    for (const id of ids) out.curtains.set(id, [...(out.curtains.get(id) ?? []), s.id])
  }
  found.set(floor, out)
  return out
}

/** Whether a door, curtain or blind is left shut (`closed`: as toggled in 3D, by id), whatever's in its way. */
function leftShut(sym: PlanSymbol, floor: Floor, closed: Record<string, boolean>): boolean {
  if (closed[sym.id] !== undefined) return closed[sym.id]
  // A door behind a curtain that starts drawn starts shut.
  const behind = crossings(floor).curtains.get(sym.id) ?? []
  return startsShut(sym) || behind.some((id) => floor.symbols.some((s) => s.id === id && startsShut(s)))
}

/** How a door, curtain or blind is in 3D now: shut (0), open (1), or drawn clear of a door that's open through it (2). */
export function openNow(sym: PlanSymbol, floor: Floor, closed: Record<string, boolean>): 0 | 1 | 2 {
  const through = crossings(floor).doors.get(sym.id) ?? []
  if (through.some((id) => floor.symbols.some((s) => s.id === id && !leftShut(s, floor, closed)))) return 2
  return leftShut(sym, floor, closed) ? 0 : 1
}
