/**
 * Where things are and go, the way an AI agent says it: rooms by name, walls by the side of the room they're on (north
 * is up on the plan), places along a wall from its west or north end, beside or over something, into a corner; or plain
 * x and y. Everything's in cm, as the plan is: x to the east, y to the south.
 */
import { againstWall, axes, facing, local } from '@/model/design/geom'
import type { Box } from '@/model/design/geom'
import { boxOf } from '@/model/design/layout'
import { guessUses } from '@/model/design/roles'
import { add, bbox, dist, dot, inwardNormal, labelPoint, mul, normalize, pointInPolygon, signedArea, sub } from '@/model/geometry'
import { BACK_TO_WALL, pushedTo } from '@/model/magnet'
import { findWallSnap, isOpen, isOutdoor, symbolPose } from '@/model/project'
import { SYMBOL_MAP } from '@/model/symbols'
import type { Floor, PlanSymbol, Point, Room, RoomUse } from '@/model/types'
import type { PlaceSpec } from './tools'

/** Something's wrong with what was asked for: said to the agent, so it can put it right. */
export class Trouble extends Error {}

export const r1 = (v: number) => Math.round(v * 10) / 10

const SIDES = ['east', 'southeast', 'south', 'southwest', 'west', 'northwest', 'north', 'northeast'] as const
export type Compass = (typeof SIDES)[number]

/** The compass point a direction is nearest to. */
export const compass = (d: Point): Compass => SIDES[((Math.round(Math.atan2(d.y, d.x) / (Math.PI / 4)) % 8) + 8) % 8]
const toward = (side: Compass): Point => {
  const a = SIDES.indexOf(side) * (Math.PI / 4)
  return { x: Math.cos(a), y: Math.sin(a) }
}
/** Which way something turned `rotation` faces: its front's to the south, unturned. */
export const faces = (rotation: number) => compass(axes(rotation).v)

// ---------------------------------------------------------------------------
// Rooms and walls

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** The room called (or with the id) `ref`. */
export function findRoom(floor: Floor, ref: string): Room {
  const byId = floor.rooms.find((r) => r.id === ref)
  if (byId) return byId
  const named = floor.rooms.filter((r) => same(r.name, ref))
  if (named.length === 1) return named[0]
  if (named.length) throw new Trouble(`${named.length} rooms are called "${ref}". Use an id: ${named.map((r) => r.id).join(', ')}.`)
  throw new Trouble(floor.rooms.length ? `There's no room "${ref}" on this floor. Its rooms: ${floor.rooms.map((r) => r.name).join(', ')}.` : `There's no room "${ref}": this floor has no rooms yet. Add them with add_rooms.`)
}

/** The item with the id `ref`; or the only one of that kind (in that room), or called that. */
export function findItem(floor: Floor, ref: string, room?: Room): PlanSymbol {
  const byId = floor.symbols.find((s) => s.id === ref)
  if (byId) return byId
  const like = floor.symbols.filter((s) => same(s.type, ref) || (s.label && same(s.label, ref)))
  if (like.length === 1) return like[0]
  const here = room ? like.filter((s) => (s.wall ? s.wall.roomId === room.id : pointInPolygon(s, room.points))) : []
  if (here.length === 1) return here[0]
  if (like.length) throw new Trouble(`There are ${like.length} of "${ref}" on this floor. Use an id: ${like.slice(0, 12).map((s) => s.id).join(', ')}.`)
  throw new Trouble(`There's no item "${ref}" on this floor. get_plan lists the items with their ids.`)
}

export interface RoomWall {
  /** Its number (points[index] → points[index + 1]). */
  index: number
  side: Compass
  length: number
  /** Its west end (its north end, if it runs north to south), the way along it from there, and into the room. */
  from: Point
  dir: Point
  inward: Point
  /** The outline runs along it the other way: it's measured there from the other end. */
  turned: boolean
  /** No wall: the room's open to the next one along it. */
  open: boolean
}

export function roomWalls(room: Room): RoomWall[] {
  const pts = room.points
  const sa = signedArea(pts)
  return pts.map((a, index) => {
    const b = pts[(index + 1) % pts.length]
    const inward = inwardNormal(a, b, sa)
    // From its west end; from its north end if it runs more north to south than west to east.
    const level = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y)
    const turned = level ? b.x < a.x : b.y < a.y
    const [from, to] = turned ? [b, a] : [a, b]
    return { index, side: compass(mul(inward, -1)), length: dist(a, b), from, dir: normalize(sub(to, from)), inward, turned, open: isOpen(room, index) }
  })
}

const said = (w: RoomWall) => `${w.index} (${w.side}, ${Math.round(w.length)} cm)`

export function findWall(room: Room, ref: number | string): RoomWall {
  const walls = roomWalls(room)
  if (typeof ref === 'number' || /^\d+$/.test(ref)) {
    const w = walls[Number(ref)]
    if (!w) throw new Trouble(`${room.name} has no wall ${ref}. Its walls: ${walls.map(said).join(', ')}.`)
    return w
  }
  const on = walls.filter((w) => w.side === ref.trim().toLowerCase())
  if (on.length === 1) return on[0]
  if (on.length) throw new Trouble(`${room.name} has ${on.length} ${ref} walls. Use one's number: ${on.map(said).join(', ')}.`)
  throw new Trouble(`${room.name} has no ${ref} wall. Its walls: ${walls.map(said).join(', ')}.`)
}

/** A point `s` cm along a wall from its west (or north) end, `off` into the room. */
export const alongWall = (w: RoomWall, s: number, off = 0) => add(add(w.from, mul(w.dir, s)), mul(w.inward, off))

export interface Shared {
  room: Room
  wall: RoomWall
  /** The stretch of it they share, from its west or north end. */
  from: number
  to: number
}

/** The wall between two rooms (`a`'s side of it): the longest stretch where they stand back to back. */
export function sharedWall(a: Room, b: Room): Shared | null {
  let best: Shared | null = null
  for (const w of roomWalls(a)) {
    for (const o of roomWalls(b)) {
      if (dot(w.inward, o.inward) > -0.99) continue
      const gap = -dot(sub(o.from, w.from), w.inward)
      // (No farther apart than rooms with one wall between them are: see roomAcross.)
      if (gap < -1 || gap > 45) continue
      const [p, q] = [dot(sub(o.from, w.from), w.dir), dot(sub(alongWall(o, o.length), w.from), w.dir)]
      const from = Math.max(0, Math.min(p, q))
      const to = Math.min(w.length, Math.max(p, q))
      if (to - from > (best ? best.to - best.from : 1)) best = { room: a, wall: w, from, to }
    }
  }
  return best
}

/** What's beyond a wall: the rooms along it, or outside. */
export function beyond(room: Room, w: RoomWall, floor: Floor): Room[] {
  return floor.rooms.filter((r) => {
    if (r.id === room.id) return false
    return roomWalls(r).some((o) => {
      if (dot(w.inward, o.inward) > -0.99) return false
      const gap = -dot(sub(o.from, w.from), w.inward)
      if (gap < -1 || gap > 45) return false
      const [p, q] = [dot(sub(o.from, w.from), w.dir), dot(sub(alongWall(o, o.length), w.from), w.dir)]
      return Math.min(w.length, Math.max(p, q)) - Math.max(0, Math.min(p, q)) > 5
    })
  })
}

// ---------------------------------------------------------------------------
// Doors and windows in walls

interface Taken {
  sym: PlanSymbol
  from: number
  to: number
}

/** What's in a wall already, from either side of it, and where along it. */
export function inWall(room: Room, w: RoomWall, floor: Floor, but?: string): Taken[] {
  return floor.symbols.flatMap((sym) => {
    if (!sym.wall || sym.id === but || !SYMBOL_MAP.get(sym.type)?.wall) return []
    const pose = symbolPose(sym, floor.rooms)
    if (sym.wall.roomId !== room.id || sym.wall.edge !== w.index) {
      if (Math.abs(dot(axes(pose.rotation).u, w.dir)) < 0.99) return []
      const off = -dot(sub(pose, w.from), w.inward)
      if (off < 0 || off > 45) return []
    }
    const s = dot(sub(pose, w.from), w.dir)
    if (s + sym.width / 2 < 0 || s - sym.width / 2 > w.length) return []
    return [{ sym, from: s - sym.width / 2, to: s + sym.width / 2 }]
  })
}

/** The stretches of a wall (between `from` and `to`) with nothing in it. */
export function freeStretches(taken: Taken[], from: number, to: number): [number, number][] {
  const out: [number, number][] = []
  let at = from
  for (const t of [...taken].sort((a, b) => a.from - b.from)) {
    if (t.from - at > 1) out.push([at, Math.min(t.from, to)])
    at = Math.max(at, t.to)
  }
  if (to - at > 1) out.push([at, to])
  return out
}

/** How far along [from, to] the middle of something `width` wide goes, for what was asked (as usual, the middle). */
function middleAt(at: PlaceSpec['at'], w: RoomWall, from: number, to: number, width: number, corner: number): number {
  const lo = from + width / 2
  const hi = to - width / 2
  if (hi < lo) return (from + to) / 2
  // (A little off the corner, where there's room for that: a door's frame.)
  const off = Math.min(corner, (hi - lo) / 2)
  if (at === undefined || at === 'center') return (from + to) / 2
  if (typeof at === 'number') return Math.min(hi, Math.max(lo, from + at))
  if (at === 'start') return lo + off
  if (at === 'end') return hi - off
  // A side: whichever end's that way.
  const way = dot(toward(at), w.dir)
  if (Math.abs(way) < 0.3) throw new Trouble(`The ${w.side} wall runs ${Math.abs(w.dir.x) > Math.abs(w.dir.y) ? 'west to east' : 'north to south'}: it has no ${at} end.`)
  return way < 0 ? lo + off : hi - off
}

const WINDOW = /^window/

/** A door, window or niche in its wall. */
function intoWall(sym: PlanSymbol, place: PlaceSpec, floor: Floor) {
  const name = SYMBOL_MAP.get(sym.type)?.name ?? sym.type
  let on: Shared | null = null
  if (place.between) {
    const [a, b] = place.between.map((r) => findRoom(floor, r))
    // In the indoor one's wall, if one's a balcony.
    on = isOutdoor(a) ? sharedWall(b, a) : sharedWall(a, b)
    if (!on) throw new Trouble(`${a.name} and ${b.name} have no wall between them (they have to stand next to each other, a wall's thickness apart).`)
  } else if (place.room !== undefined && place.wall !== undefined) {
    const room = findRoom(floor, place.room)
    const wall = findWall(room, place.wall)
    on = { room, wall, from: 0, to: wall.length }
  } else if (place.x !== undefined && place.y !== undefined) {
    const snap = findWallSnap({ x: place.x, y: place.y }, floor.rooms, 60)
    if (!snap) throw new Trouble(`There's no wall at ${place.x}, ${place.y} for the ${name.toLowerCase()}.`)
    sym.wall = snap
    return
  } else if (place.room !== undefined && WINDOW.test(sym.type)) {
    // Anywhere: the longest outside wall with none yet.
    const room = findRoom(floor, place.room)
    const outside = roomWalls(room).filter((w) => !w.open && w.length >= sym.width && !beyond(room, w, floor).some((r) => !isOutdoor(r)))
    const wall = outside.sort((a, b) => inWall(room, a, floor).length - inWall(room, b, floor).length || b.length - a.length)[0]
    if (!wall) throw new Trouble(`${room.name} has no outside wall long enough for a window ${sym.width} cm wide.`)
    on = { room, wall, from: 0, to: wall.length }
  }
  if (!on) throw new Trouble(`A ${name.toLowerCase()} goes in a wall: say which with room and wall, or between two rooms.`)
  const { room, wall, from, to } = on
  if (wall.open) throw new Trouble(`There's no wall there: ${room.name} is open along its ${wall.side} side.`)
  if (to - from < sym.width) throw new Trouble(`${place.between ? 'The wall they share' : `The ${wall.side} wall of ${room.name}`} is ${Math.round(to - from)} cm long: too short for something ${sym.width} cm wide.`)
  // Side by side with what's there already, unless one's over the other (a small window over a door).
  const low = sym.elevation ?? SYMBOL_MAP.get(sym.type)?.sill ?? 0
  const taken = inWall(room, wall, floor, sym.id).filter(({ sym: o }) => {
    const bottom = o.elevation ?? SYMBOL_MAP.get(o.type)?.sill ?? 0
    return bottom < low + sym.height && low < bottom + o.height
  })
  const free = freeStretches(taken, from, to)
  let s = middleAt(place.at, wall, from, to, sym.width, 10)
  const fits = (at: number) => free.some(([a, b]) => at - sym.width / 2 >= a - 0.5 && at + sym.width / 2 <= b + 0.5)
  if (!fits(s)) {
    // Put anywhere on it: in the middle of the longest free stretch.
    const longest = [...free].sort((a, b) => b[1] - b[0] - (a[1] - a[0]))[0]
    if (place.at === undefined && longest && longest[1] - longest[0] >= sym.width) s = (longest[0] + longest[1]) / 2
    else {
      throw new Trouble(
        `There's something in the way there: ${taken.map((t) => `${t.sym.type} ${t.sym.id} from ${Math.round(t.from - from)} to ${Math.round(t.to - from)}`).join(', ')}. Free along that wall (cm from its ${Math.abs(wall.dir.x) >= Math.abs(wall.dir.y) ? 'west' : 'north'} end): ${free.map(([a, b]) => `${Math.round(a - from)}–${Math.round(b - from)}`).join(', ') || 'nowhere'}.`,
      )
    }
  }
  sym.wall = { roomId: room.id, edge: wall.index, offset: r1(wall.turned ? wall.length - s : s) }
}

const HINGED = new Set(['door', 'door-double', 'door-alu', 'door-alu-double'])

/** Rooms gone through on the way to others: a door opens into the room it's for, not out into these. */
const WAY: RoomUse[] = ['hall', 'reception', 'living', 'dining']
function opensInto(place: PlaceSpec, floor: Floor): string | undefined {
  if (place.opens_into !== undefined || !place.between) return place.opens_into
  const uses = guessUses(floor)
  const [a, b] = place.between.map((r) => findRoom(floor, r)).map((r) => ({ id: r.id, way: WAY.indexOf(uses.get(r.id)!) }))
  // (Neither's on the way to the other, or both are: the hall's more so.)
  const rank = (way: number) => (way < 0 ? WAY.length : way)
  return rank(a.way) > rank(b.way) ? a.id : b.id
}

/** Which room a hinged door opens into, and which end it's hinged at. */
function swing(sym: PlanSymbol, asked: PlaceSpec, floor: Floor) {
  const place = HINGED.has(sym.type) ? { ...asked, opens_into: opensInto(asked, floor) } : asked
  if (place.opens_into === undefined && place.hinge === undefined) return
  if (!HINGED.has(sym.type)) throw new Trouble(`opens_into and hinge are for hinged doors (${[...HINGED].join(', ')}).`)
  const pose = symbolPose(sym, floor.rooms)
  const { u, v } = axes(pose.rotation)
  if (place.opens_into !== undefined) {
    // (The leaf opens the way it faces, unless it's flipped.)
    const reach = (pose.wallThickness ?? sym.depth) / 2 + 15
    const at = (way: 1 | -1) => add(pose, mul(v, reach * way))
    if (same(place.opens_into, 'outside')) sym.flipY = floor.rooms.some((r) => pointInPolygon(at(1), r.points))
    else {
      const into = findRoom(floor, place.opens_into)
      if (pointInPolygon(at(1), into.points)) sym.flipY = false
      else if (pointInPolygon(at(-1), into.points)) sym.flipY = true
      else throw new Trouble(`That door isn't on a wall of ${into.name}, so it can't open into it.`)
    }
  }
  if (place.hinge !== undefined) {
    const way = place.hinge === 'start' || place.hinge === 'end' ? (Math.abs(u.x) >= Math.abs(u.y) ? u.x : u.y) * (place.hinge === 'end' ? 1 : -1) : dot(toward(place.hinge), u)
    if (Math.abs(way) < 0.3) throw new Trouble(`That door's wall doesn't run toward the ${place.hinge}.`)
    sym.flipX = way > 0
  }
}

// ---------------------------------------------------------------------------
// Everything else

const poseOf = (b: Box) => ({ x: r1(b.x), y: r1(b.y), rotation: Math.round(b.rot * 100) / 100 })

/** Things made to go into a corner, theirs at the back on the left (on the right, flipped). */
const CORNERED = new Set(['sofa-corner', 'wardrobe-corner', 'kitchen-corner', 'desk-corner', 'dressing-corner', 'shower-quadrant', 'shower-neo'])
export const isCornered = (s: PlanSymbol) => CORNERED.has(s.type) || !!s.corner

/** Seats: put beside something, they face it. */
const SEATS = new Set(['chair', 'armchair'])

function rotationOf(place: PlaceSpec, usual: number): number {
  if (typeof place.facing === 'number') return ((place.facing % 360) + 360) % 360
  if (place.facing === undefined || place.facing === 'toward' || place.facing === 'away') return usual
  return facing(toward(place.facing))
}

/** Against a wall, back to it; `s` along it. */
const onWall = (sym: PlanSymbol, w: RoomWall, s: number, gap = 0) => againstWall(alongWall(w, s), w.inward, sym.width, sym.depth, 0, 0, gap)

/** Into the corner of a room nearest that way: along one of its two walls (the one to the north or south, if either is). */
function intoCorner(sym: PlanSymbol, room: Room, corner: Compass): Box {
  const b = bbox(room.points)
  const way = toward(corner)
  const c = { x: way.x < 0 ? b.minX : b.maxX, y: way.y < 0 ? b.minY : b.maxY }
  const walls = roomWalls(room)
  const n = walls.length
  let i = 0
  room.points.forEach((p, k) => {
    if (dist(p, c) < dist(room.points[i], c)) i = k
  })
  const pair = [walls[i], walls[(i - 1 + n) % n]]
  const w = pair.find((x) => x.side === 'north' || x.side === 'south') ?? pair[0]
  const p = room.points[i]
  const s = dot(sub(p, w.from), w.dir)
  const box = onWall(sym, w, s < w.length / 2 ? sym.width / 2 : w.length - sym.width / 2)
  if (isCornered(sym)) sym.flipX = dot(sub(p, box), axes(box.rot).u) > 0
  return box
}

/** Half as far as a box reaches along a direction. */
function reach(b: Pick<Box, 'w' | 'd' | 'rot'>, dir: Point) {
  const { u, v } = axes(b.rot)
  return Math.abs(dot(u, dir)) * (b.w / 2) + Math.abs(dot(v, dir)) * (b.d / 2)
}

/** An item as a box where it really is (one in a wall too). */
export function boxAt(sym: PlanSymbol, floor: Floor): Box {
  const pose = symbolPose(sym, floor.rooms)
  return { ...boxOf(sym, floor), x: pose.x, y: pose.y, rot: pose.rotation }
}

function beside(sym: PlanSymbol, place: PlaceSpec, floor: Floor): Box {
  const it = findItem(floor, place.beside!, place.room === undefined ? undefined : findRoom(floor, place.room))
  const b = boxAt(it, floor)
  const { u, v } = axes(b.rot)
  const own = { right: u, left: mul(u, -1), front: v, back: mul(v, -1) }
  const side = place.side ?? 'right'
  const way = side in own ? own[side as keyof typeof own] : toward(side as Compass)
  // Square to it, whichever side that's nearest to.
  const dir = Object.values(own).reduce((best, d) => (dot(d, way) > dot(best, way) + 1e-6 ? d : best))
  const toIt = facing(mul(dir, -1))
  const how = place.facing ?? (SEATS.has(sym.type) ? 'toward' : undefined)
  const rot = how === 'toward' ? toIt : how === 'away' ? facing(dir) : rotationOf(place, b.rot)
  const mine = { w: sym.width, d: sym.depth, rot }
  const across = { x: -dir.y, y: dir.x }
  const sideways = Math.abs(dot(dir, u)) > 0.9
  // Beside it on the same wall: backs in line; else middles.
  const align = place.align ?? (sideways && Math.abs(dot(axes(rot).v, v)) > 0.99 && dot(axes(rot).v, v) > 0 && BACK_TO_WALL.has(sym.type) ? 'back' : 'center')
  let c = add(b, mul(dir, reach(b, dir) + reach(mine, dir) + (place.gap ?? 0)))
  if (align !== 'center') {
    const edge = sideways ? mul(v, align === 'back' ? -1 : 1) : mul(across, align === 'back' ? -1 : 1)
    c = add(c, mul(edge, reach(b, edge) - reach(mine, edge)))
  }
  return { x: c.x, y: c.y, ...mine, z0: 0, z1: 0 }
}

/** On the ceiling, or lying flat: it doesn't matter what stands under it. */
export const isOverhead = (s: Pick<PlanSymbol, 'type'>) => {
  const f = SYMBOL_MAP.get(s.type)?.fixture
  return (!!f && f !== 'switch' && f !== 'wall') || /^ac-(cassette|slot|square|round|return)$/.test(s.type) || s.type === 'gypsum-box' || s.type === 'beam'
}

function over(sym: PlanSymbol, place: PlaceSpec, floor: Floor): Box {
  const it = findItem(floor, place.over!, place.room === undefined ? undefined : findRoom(floor, place.room))
  const def = SYMBOL_MAP.get(sym.type)
  const b = boxAt(it, floor)
  if (it.wall) {
    // Over a window or a door: on the face of its wall, in the room asked for or its own.
    const room = place.room !== undefined ? findRoom(floor, place.room) : floor.rooms.find((r) => r.id === it.wall!.roomId)
    const w = room && roomWalls(room).find((x) => Math.abs(dot(axes(b.rot).u, x.dir)) > 0.99 && -dot(sub(b, x.from), x.inward) > -1 && -dot(sub(b, x.from), x.inward) < 45)
    if (!room || !w) throw new Trouble(`${it.type} ${it.id} isn't in a wall of ${room?.name ?? 'that room'}.`)
    const s = dot(sub(b, w.from), w.dir)
    // A curtain or a blind, if no size was asked for: a little wider than the window.
    if ((sym.type === 'curtain' || sym.type === 'blind') && place.fit) sym.width = Math.min(w.length, it.width + (sym.type === 'curtain' ? 40 : 10))
    return onWall(sym, w, Math.min(w.length - sym.width / 2, Math.max(sym.width / 2, s)))
  }
  if (isOverhead(sym)) return { x: b.x, y: b.y, w: sym.width, d: sym.depth, rot: rotationOf(place, b.rot), z0: 0, z1: 0 }
  // On the same wall as it, or standing on it: backs in line.
  const back = def?.wallMount || sym.type === 'tv' ? (sym.depth - b.d) / 2 : 0
  return { ...local(b, 0, back), w: sym.width, d: sym.depth, rot: rotationOf(place, b.rot), z0: 0, z1: 0 }
}

/** Whether something can stand where it is, in a room. */
export type Fits = (sym: PlanSymbol, room: Room) => boolean

/** What's put in a corner if there's one free, though it can stand elsewhere. */
const IN_A_CORNER = new Set(['shower', 'bathtub', 'plant'])

/** Somewhere it fits by itself: along the walls for what stands against one, else out in the room. */
function anywhere(sym: PlanSymbol, room: Room, place: PlaceSpec, fits: Fits): Box {
  const def = SYMBOL_MAP.get(sym.type)
  const middle = labelPoint(room.points)
  const free = (b: Box) => fits({ ...sym, ...poseOf(b), wall: undefined }, room)
  if (isOverhead(sym)) return { ...middle, w: sym.width, d: sym.depth, rot: rotationOf(place, 0), z0: 0, z1: 0 }
  if (isCornered(sym) || IN_A_CORNER.has(sym.type)) {
    for (const c of ['northwest', 'northeast', 'southwest', 'southeast'] as const) {
      const b = intoCorner(sym, room, c)
      if (free(b)) return b
    }
  }
  const cornered = isCornered(sym)
  if (!cornered && (def?.wallMount || BACK_TO_WALL.has(sym.type))) {
    const walls = roomWalls(room).filter((w) => !w.open && w.length >= sym.width && (place.wall === undefined || w.index === findWall(room, place.wall!).index))
    for (const w of walls.sort((a, b) => b.length - a.length)) {
      const mid = w.length / 2
      const lo = sym.width / 2
      // From the middle of it outward, then on to its ends.
      for (let step = 0; step <= mid - lo + 0.01; step += 10) {
        for (const s of step ? [mid - step, mid + step] : [mid]) {
          const b = onWall(sym, w, s)
          if (free(b)) return b
        }
      }
      for (const s of [lo, w.length - lo]) if (free(onWall(sym, w, s))) return onWall(sym, w, s)
    }
  } else if (!cornered) {
    const box = bbox(room.points)
    const spots: Point[] = [middle]
    for (let x = box.minX + 20; x < box.maxX; x += 20) for (let y = box.minY + 20; y < box.maxY; y += 20) spots.push({ x, y })
    spots.sort((a, b) => dist(a, middle) - dist(b, middle))
    for (const p of spots) {
      const b = { ...p, w: sym.width, d: sym.depth, rot: rotationOf(place, 0), z0: 0, z1: 0 }
      if (free(b)) return b
    }
  }
  throw new Trouble(`There's no free place in ${room.name} for something ${sym.width} × ${sym.depth} cm. Make room, choose a smaller size, or say exactly where with x and y.`)
}

/** Put an item (changing it) where it was asked to go. */
export function put(sym: PlanSymbol, place: PlaceSpec, floor: Floor, fits: Fits) {
  const def = SYMBOL_MAP.get(sym.type)
  // A room's own light runs round it.
  if (def?.fixture === 'cove' || def?.fixture === 'gap') {
    if (place.room === undefined) throw new Trouble(`A ${def.name.toLowerCase()} runs round a room: say which.`)
    sym.room = findRoom(floor, place.room).id
    Object.assign(sym, labelPoint(findRoom(floor, place.room).points))
    return
  }
  if (def?.wall) {
    intoWall(sym, place, floor)
    swing(sym, place, floor)
    return
  }
  let box: Box | null = null
  // A curtain for a room: over a window of its with none yet.
  if ((sym.type === 'curtain' || sym.type === 'blind') && place.room !== undefined && place.wall === undefined && place.over === undefined && place.x === undefined) {
    const room = findRoom(floor, place.room)
    const bare = roomWalls(room)
      .flatMap((w) => inWall(room, w, floor))
      .find(({ sym: o }) => WINDOW.test(o.type) && !floor.symbols.some((c) => (c.type === 'curtain' || c.type === 'blind') && dist(c, symbolPose(o, floor.rooms)) < o.width / 2 + 20))
    if (!bare) throw new Trouble(`${room.name} has no window without a curtain. Say where with \`over\` (a window or a door) or \`wall\`.`)
    place = { ...place, over: bare.sym.id }
  }
  if (place.beside !== undefined) box = beside(sym, place, floor)
  else if (place.over !== undefined) box = over(sym, place, floor)
  else if (place.x !== undefined && place.y !== undefined) {
    // In a room it's named with, x and y are still the plan's.
    box = { x: place.x, y: place.y, w: sym.width, d: sym.depth, rot: rotationOf(place, sym.rotation), z0: 0, z1: 0 }
  } else if (place.room !== undefined) {
    const room = findRoom(floor, place.room)
    if (place.corner) box = intoCorner(sym, room, place.corner)
    else if (place.wall !== undefined && (place.at !== undefined || place.gap !== undefined)) {
      const w = findWall(room, place.wall)
      if (w.open && def?.wallMount) throw new Trouble(`There's no wall there: ${room.name} is open along its ${w.side} side.`)
      box = onWall(sym, w, middleAt(place.at, w, 0, w.length, sym.width, 0), place.gap)
      if (typeof place.facing !== 'undefined') box.rot = rotationOf(place, box.rot)
    } else box = anywhere(sym, room, place, fits)
  }
  if (!box) throw new Trouble('Say where it goes: a room (with a wall or corner), beside or over another item, or x and y.')
  Object.assign(sym, poseOf(box))
  delete sym.wall
  // Off the face of panelling on that wall.
  if (place.wall !== undefined && !def?.wallMount && floor.symbols.some((s) => s.type === 'wall-panel')) {
    const settled = pushedTo(sym, floor, 'back')
    if (settled && dist(settled, sym) < 70 && !place.gap) Object.assign(sym, settled)
  }
}
