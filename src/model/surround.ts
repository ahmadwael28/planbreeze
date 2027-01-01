/**
 * The plaster round a door or window on the outside of the building: a pilaster at each side, from a plinth on the floor
 * up, and a head over the opening, maybe with a cornice. Worked out once, for the 3D view, the plan, the takeoff, the
 * skirting it breaks and the furniture that stands clear of it. What's as usual is left out of the item.
 *
 * It's only ever on the outer face of its wall: the one with a balcony or a terrace in front of it, or nothing at all.
 */
import { t } from '@/i18n'
import { doorFit, frameRound, inWall, slatsOnFace, wallFaces, WOOD_DOORS } from './doors'
import { pointInPolygon } from './geometry'
import { ceilingHeightAt } from './lighting'
import { stands } from './panelling'
import { isOutdoor, roomOuter, symbolPose } from './project'
import { outerWallColor, railingPosts } from './railing'
import { NICHES, SYMBOL_MAP } from './symbols'
import type { Floor, PlanSymbol, Point, Room, Surround, Units } from './types'
import { formatLength } from './units'

/** How wide its pilasters can be, and how far out from the wall they can stand (cm); and what's usual. */
export const PILASTER = { width: { min: 10, max: 45, usual: 20 }, out: { min: 3, max: 15, usual: 5 } }
/** The pilasters' plinths and caps: how high, and how far they stand out round the pilasters. */
export const PLINTH = 20
export const CAP = 5
export const PROUD = 1.5
/** The head's band over the opening and the cornice on it (how high), and how far out past the head that comes. */
export const HEAD = 18
export const CORNICE = { h: 9, out: 7 }

/** Narrower than this (cm), a pilaster's left out. */
const SLIMMEST = 5

/** Kinds that can have one: every door, opening and window. */
export const canSurround = (type: string) => {
  const def = SYMBOL_MAP.get(type)
  return !!def?.wall && def.category === 'Doors & Windows' && !NICHES.has(type)
}

const within = (v: number | undefined, { min, max, usual }: { min: number; max: number; usual: number }) => Math.min(max, Math.max(min, v ?? usual))

/** The outer face of a door's or window's wall, and the balcony or terrace there, if it's on one: null between two rooms. */
export function outerFace(sym: PlanSymbol, floor: Floor): { face: 1 | -1; room?: Room } | null {
  if (!sym.wall || !canSurround(sym.type)) return null
  const out = wallFaces(sym, floor).filter((f) => !f.room || isOutdoor(f.room))
  return out.length === 1 ? { face: out[0].face, ...(out[0].room && { room: out[0].room }) } : null
}

/** Why a door can't have one on its outer face: what's there already (its wood slats, or the track it slides on). */
export function surroundBlocked(sym: PlanSymbol, face: 1 | -1): 'slats' | 'track' | null {
  if (slatsOnFace(sym, face)) return 'slats'
  // (It slides on the face of its wall, in the room it's in; or the other one, flipped.)
  return sym.type === 'door-barn' && (sym.flipY ? -1 : 1) === face ? 'track' : null
}

interface Box {
  x0: number
  x1: number
  y0: number
  y1: number
}

/** One as it's built: across the opening (x, its middle at 0), up from the floor (y), and out from the wall's outer face. */
export interface SurroundBuilt {
  face: 1 | -1
  room?: Room
  /** Its pilasters, from the floor up to its head (fewer than two where there's no wall for one). */
  pilasters: Box[]
  /** The band over the opening and the cornice on it, as wide as the pilasters and all between (none right under a ceiling). */
  head?: Box
  /** How much of the head's top is a cornice (cm), and how far that comes out past its ends. */
  cornice: number
  cornerOut: [number, number]
  /** How far the pilasters and the head stand out from the wall. */
  out: number
  fluted: boolean
  color?: string
  /** What's next to it left a pilaster narrower than asked, or none. */
  stopped: boolean
}

/** A door or window seen from outside its wall: a point of the plan as `x` across it and `z` out from that face, and back. */
function facing(sym: PlanSymbol, floor: Floor, face: 1 | -1) {
  const pose = symbolPose(sym, floor.rooms)
  const deep = (pose.wallThickness ?? sym.depth) / 2
  const r = (pose.rotation * Math.PI) / 180
  const [c, s] = [Math.cos(r), Math.sin(r)]
  return {
    pose,
    thick: deep * 2,
    /** The plan's point `x` across it, `z` out from its wall's outer face. */
    at: (x: number, z: number): Point => ({ x: pose.x + x * c - face * (deep + z) * s, y: pose.y + x * s + face * (deep + z) * c }),
    local: (p: Point) => {
      const [dx, dy] = [p.x - pose.x, p.y - pose.y]
      return { x: dx * c + dy * s, z: face * (dy * c - dx * s) - deep }
    },
  }
}

const kept = new WeakMap<Floor, Map<PlanSymbol, SurroundBuilt | null>>()

/** What's round a door or window outside, as it's built; null where there's none. */
export function surroundBuilt(sym: PlanSymbol, floor: Floor): SurroundBuilt | null {
  if (!sym.surround) return null
  let known = kept.get(floor)
  if (!known) kept.set(floor, (known = new Map()))
  let b = known.get(sym)
  if (b === undefined) known.set(sym, (b = build(sym, sym.surround, floor)))
  return b
}

function build(sym: PlanSymbol, s: Surround, floor: Floor): SurroundBuilt | null {
  const on = outerFace(sym, floor)
  if (!on || surroundBlocked(sym, on.face)) return null
  const { face, room } = on
  const { pose, thick, at, local } = facing(sym, floor, face)
  const wide = within(s.width, PILASTER.width)
  const out = within(s.out, PILASTER.out)
  // Clear of a door's architrave; on any other's frame.
  const frame = WOOD_DOORS.has(sym.type) && doorFit(sym) === 'architrave' ? frameRound(sym) : 0
  const e = sym.width / 2 + frame
  const opening = (sym.elevation ?? SYMBOL_MAP.get(sym.type)?.sill ?? 0) + sym.height + frame
  const ceiling = Math.min(floor.height, ...[-e, 0, e].map((x) => ceilingHeightAt(floor, at(x, out + 1))))

  // How far there's wall for it on each side: it's the building's, with the same balcony (or nothing) in front of it.
  const house = floor.rooms.filter((r) => !isOutdoor(r) && r.points.length >= 3).map(roomOuter)
  const wall = (x: number) => {
    // (A balcony's edge needn't be drawn right on the wall's face.)
    return house.some((p) => pointInPolygon(at(x, -1), p)) && !house.some((p) => pointInPolygon(at(x, 1), p)) && (!room || pointInPolygon(at(x, 5), room.points))
  }
  const reach = wide + CORNICE.out
  // What stands against it: columns, walls on their own, a railing's posts.
  const posts = [
    ...(room ? railingPosts(room, floor.rooms) : []),
    ...floor.symbols.filter((o) => o.type === 'wall-post' || o.type === 'column' || o.type === 'partition').map((o) => corners(o, floor)),
  ].map((ring) => ring.map(local))
  const others = inWall(sym, floor, pose, thick, face)
  const free = (side: 1 | -1) => {
    let n = 0
    while (n < reach && wall(side * (e + n + 0.25))) n = Math.min(reach, n + 0.5)
    for (const ring of posts) {
      const [z0, z1] = [Math.min(...ring.map((p) => p.z)), Math.max(...ring.map((p) => p.z))]
      if (z0 > out || z1 < 0.5) continue
      const across = ring.map((p) => side * p.x)
      if (Math.max(...across) > e) n = Math.min(n, Math.min(...across) - e)
    }
    for (const { o, at: mid } of others) {
      if (side * mid <= 0) continue
      const gap = side * mid - o.width / 2 - (WOOD_DOORS.has(o.type) ? frameRound(o) : 0) - e
      // (Another with its own round it: what it doesn't need, and half of it at least.)
      n = Math.min(n, o.surround ? Math.max(gap / 2, gap - within(o.surround.width, PILASTER.width)) : gap)
    }
    return Math.max(0, n)
  }
  const [left, right] = [free(-1), free(1)]
  const over = ceiling - opening
  const cornice = s.cornice !== false && over >= CORNICE.h + SLIMMEST ? CORNICE.h : 0
  const band = Math.min(HEAD, over - cornice)
  const top = Math.min(opening, ceiling)
  const [a, b] = [left, right].map((n) => (Math.min(wide, n) < SLIMMEST ? 0 : Math.min(wide, n)))
  return {
    face,
    room,
    pilasters: [...(a ? [{ x0: -e - a, x1: -e, y0: 0, y1: top }] : []), ...(b ? [{ x0: e, x1: e + b, y0: 0, y1: top }] : [])],
    ...(band >= 2 && { head: { x0: -e - a, x1: e + b, y0: opening, y1: opening + band + cornice } }),
    cornice: band >= 2 ? cornice : 0,
    cornerOut: [Math.min(CORNICE.out, left - a), Math.min(CORNICE.out, right - b)],
    out,
    fluted: !!s.fluted,
    color: surroundColor(sym, room),
    stopped: a < wide || b < wide,
  }
}

/** An item's corners on the plan. */
function corners(s: PlanSymbol, floor: Floor): Point[] {
  const pose = symbolPose(s, floor.rooms)
  const r = (pose.rotation * Math.PI) / 180
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => {
    const [x, y] = [(i * s.width) / 2, (j * s.depth) / 2]
    return { x: pose.x + x * Math.cos(r) - y * Math.sin(r), y: pose.y + x * Math.sin(r) + y * Math.cos(r) }
  })
}

/** Its color: its own, or the building's wall's, as it's been finished on that balcony (none: plain as the walls are). */
export const surroundColor = (sym: PlanSymbol, room?: Room) => sym.surround?.color ?? outerWallColor(room)

/** Change a door's or window's (a draft's); null takes it away. What's as usual is left out. */
export function changeSurround(sym: PlanSymbol, change: Partial<Record<keyof Surround, unknown>> | null) {
  if (!change) return void delete sym.surround
  const s = { ...sym.surround, ...change } as Surround
  if (s.width !== undefined) s.width = within(s.width, PILASTER.width)
  if (s.out !== undefined) s.out = within(s.out, PILASTER.out)
  if (s.width === PILASTER.width.usual) delete s.width
  if (s.out === PILASTER.out.usual) delete s.out
  if (!s.fluted) delete s.fluted
  if (s.cornice !== false) delete s.cornice
  if (!s.color) delete s.color
  sym.surround = s
}

/** One in a line (for its panel's summary). */
export function surroundSaid(sym: PlanSymbol, units: Units): string | undefined {
  const s = sym.surround
  if (!s) return undefined
  return [t('Surround {width} wide', { width: formatLength(within(s.width, PILASTER.width), units) }), s.fluted ? t('fluted') : '', s.cornice === false ? t('no cornice') : ''].filter(Boolean).join(' · ')
}

/** A pilaster's outline on the plan, round its plinth; and the head over the opening, between them. */
export function surroundOutlines(sym: PlanSymbol, floor: Floor): { pilasters: Point[][]; head?: Point[]; color?: string } | null {
  const b = surroundBuilt(sym, floor)
  if (!b) return null
  const { at } = facing(sym, floor, b.face)
  const box = (x0: number, x1: number, z: number) => [at(x0, 0), at(x1, 0), at(x1, z), at(x0, z)]
  return {
    pilasters: b.pilasters.map((p) => box(p.x0, p.x1, b.out)),
    ...(b.head && { head: box(b.head.x0, b.head.x1, b.out) }),
    color: b.color,
  }
}

/** Where a balcony's surrounds stand on its floor: each pilaster from `a` to `b` along the foot of its wall. */
export function pilasterFeet(floor: Floor, room: Room): { a: Point; b: Point }[] {
  return floor.symbols.flatMap((s) => {
    const b = s.surround && surroundBuilt(s, floor)
    if (!b || b.room?.id !== room.id) return []
    const { at } = facing(s, floor, b.face)
    return b.pilasters.map((p) => ({ a: at(p.x0, 0), b: at(p.x1, 0) }))
  })
}

/**
 * A floor after a change to it, with what stands on the floor outside clear of the pilasters there: as far out from the
 * wall as they are, and still up against them, or the wall, as they're made slimmer or taken away.
 */
export function clearOfSurrounds(before: Floor, after: Floor): Floor {
  if (before === after || !(before.symbols.some((s) => s.surround) || after.symbols.some((s) => s.surround))) return after
  const old = new Map(before.symbols.map((s) => [s.id, s]))
  const list = after.symbols.filter((s) => s.surround || old.get(s.id)?.surround)
  const moved = new Map<string, Point>()
  /** How far out from the wall something has to stand, where it is (`s` on `floor`), for one's pilasters; and how far it is. */
  const needs = (door: PlanSymbol, floor: Floor, s: PlanSymbol) => {
    const b = surroundBuilt(door, floor)
    if (!b) return null
    const ring = corners(s, floor).map(facing(door, floor, b.face).local)
    const [x0, x1] = [Math.min(...ring.map((p) => p.x)), Math.max(...ring.map((p) => p.x))]
    const y0 = s.elevation ?? SYMBOL_MAP.get(s.type)?.elevation ?? 0
    const by = b.pilasters.some((p) => x0 < p.x1 + PROUD - 0.2 && x1 > p.x0 - PROUD + 0.2 && y0 < p.y1)
    return { by: by ? b.out + PROUD : 0, z: Math.min(...ring.map((p) => p.z)), far: Math.max(...ring.map((p) => p.z)), face: b.face }
  }
  for (const s of after.symbols) {
    if (!stands(s)) continue
    const was = old.get(s.id)
    for (const door of list) {
      const doorWas = old.get(door.id)
      if (was === s && doorWas === door) continue
      const is = needs(door, after, s)
      const had = was && doorWas ? needs(doorWas, before, was) : null
      const still = !!was && was.x === s.x && was.y === s.y && was.rotation === s.rotation
      const out = (z: number, face: 1 | -1) => {
        const r = (symbolPose(door, after.rooms).rotation * Math.PI) / 180
        const r1 = (n: number) => Math.round(n * 100) / 100
        moved.set(s.id, { x: r1(s.x - face * z * Math.sin(r)), y: r1(s.y + face * z * Math.cos(r)) })
      }
      const z = is?.z ?? had?.z ?? 0
      const to = is?.by ?? 0
      if (is && to && is.far > 1 && z > -PILASTER.out.max && z < to - 0.05) out(to - z, is.face)
      // It was up against them: still is.
      else if (still && had?.by && Math.abs(had.z - had.by) < 0.2 && z > to + 0.05) out(to - z, had.face)
    }
  }
  return moved.size ? { ...after, symbols: after.symbols.map((s) => (moved.has(s.id) ? { ...s, ...moved.get(s.id)! } : s)) } : after
}
