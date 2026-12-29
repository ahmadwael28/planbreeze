/**
 * Where to stand to look at an item in 3D ("View in 3D"): on clear floor in its room, in front of it and a little to one
 * side, as far as it takes to fit in the picture, with nothing between; looking at its middle.
 *
 * It's all worked out from the plan: every spot in the room is tried, and scored by what'd be seen from it.
 */
import { leavesOf, openNow } from './curtains'
import { FITTED, fittedTop } from './fitted'
import { bbox, pointInPolygon, projectOnSegment } from './geometry'
import { ceilingHeightAt, ROOM_LIGHTS } from './lighting'
import { PANEL, panelBuilt } from './panelling'
import { isCovered, symbolPose } from './project'
import { heightsOf } from './stacking'
import { SYMBOL_MAP } from './symbols'
import type { Floor, PlanSymbol, Point, Room } from './types'
import { wallBehind } from './walls'

/** A place in a home: on the plan, and how high above its floor (cm). */
export interface Spot extends Point {
  h: number
}

/** What a picture takes in: how far it reaches to a side and up from its middle, at 1 away. */
export interface Reach {
  h: number
  v: number
}

/** An upright box: its middle, which way it's turned, half its size, and how high it goes. */
export interface Block {
  x: number
  y: number
  cos: number
  sin: number
  w: number
  d: number
  z0: number
  z1: number
}

/** Eye heights that are tried (cm), and what's held against each: as someone stands, or lower or higher to see past things. */
const EYES: [number, number][] = [
  [160, 0],
  [130, 0.15],
  [200, 0.3],
]
/** Spots this far apart are tried (cm), and no more than this many. */
const STEP = 20
const MOST = 900
/** How much of the picture an item should take, across or up. */
export const FILL = 0.6
/** Things smaller than this are seen with some of what's round them (half their size, cm). */
const SMALL = 32
/** What's glass all round: it can be seen through, but it's better not to. */
const GLASS = new Set(['shower', 'shower-quadrant', 'shower-neo'])
/** The best place is this far round from straight in front (degrees). */
const ASIDE = 32

/** An item's box as it stands, up to its top. */
export function blockOf(sym: PlanSymbol, floor: Floor): Block {
  const p = symbolPose(sym, floor.rooms)
  const r = (p.rotation * Math.PI) / 180
  const { top, bottom } = heightsOf(sym, floor)
  // Panelling, as high as it's built; furniture built to fit, up to its mirror or its back.
  const real = sym.type === PANEL ? Math.max(top, ...panelBuilt(sym, floor).parts.flatMap((q) => q.pieces.map((x) => x.y1))) : FITTED.has(sym.type) ? fittedTop(sym, floor) : top
  const def = SYMBOL_MAP.get(sym.type)
  // A lamp hung on wires is only itself (what it hangs by hides nothing); a shower's glass, and the television on a TV
  // unit (see `tvUnit` in three/furniture), count too.
  const hung = def?.fixture && def.fixture !== 'switch' && def.fixture !== 'wall' && def.elevation !== undefined
  const high = hung ? bottom + sym.height : GLASS.has(sym.type) ? sym.height : sym.type === 'tv-unit' ? top + 5 + Math.min(sym.width * 0.72, 165) * 0.5625 : real
  return { x: p.x, y: p.y, cos: Math.cos(r), sin: Math.sin(r), w: sym.width / 2, d: sym.depth / 2, z0: Math.min(bottom, top), z1: high }
}

/** A point as a box has it: across it, and through it. */
export const inBlock = (b: Block, p: Point): Point => {
  const [dx, dy] = [p.x - b.x, p.y - b.y]
  return { x: dx * b.cos + dy * b.sin, y: dy * b.cos - dx * b.sin }
}
/** Whether a place is in a box, or this close to it. */
export const holds = (b: Block, p: Spot, by = 0) => {
  const at = inBlock(b, p)
  return Math.abs(at.x) < b.w + by && Math.abs(at.y) < b.d + by && p.h > b.z0 - by && p.h < b.z1 + by
}

/** Whether a box is in the way from one place to another. */
export function between(b: Block, from: Spot, to: Spot): boolean {
  const [p, q] = [inBlock(b, from), inBlock(b, to)]
  let [t0, t1] = [0, 1]
  for (const [a, z, lo, hi] of [
    [p.x, q.x, -b.w, b.w],
    [p.y, q.y, -b.d, b.d],
    [from.h, to.h, b.z0, b.z1],
  ]) {
    const d = z - a
    if (Math.abs(d) < 1e-6) {
      if (a < lo || a > hi) return false
      continue
    }
    const [u, v] = [(lo - a) / d, (hi - a) / d]
    t0 = Math.max(t0, Math.min(u, v))
    t1 = Math.min(t1, Math.max(u, v))
    if (t0 >= t1) return false
  }
  return true
}

/** What stands or hangs about a place, and may be in the way of seeing it. */
export interface Round {
  /** What can't be seen through, by the item it is. */
  others: { block: Block; sym: PlanSymbol }[]
  /** Showers: seen through. */
  glass: Block[]
  /** Curtains and blinds: over their windows from everywhere, only not to be stood in. */
  cloth: Block[]
  /** Doors standing open. */
  leaves: { block: Block; id: string }[]
}

/** What's in the way on a floor: what else than an item (`but`) stands or hangs there, near enough (`near`: with this much to spare). */
export function whatsRound(floor: Floor, near: (p: Point, by: number) => boolean, closed: Record<string, boolean>, but?: string): Round {
  const round: Round = { others: [], glass: [], cloth: [], leaves: [] }
  for (const s of floor.symbols) {
    const def = SYMBOL_MAP.get(s.type)
    if (def?.opens && def.wall && openNow(s, floor, closed)) {
      for (const { hinge, tip, bottom, top } of leavesOf(s, floor.rooms)) {
        const l = Math.hypot(tip.x - hinge.x, tip.y - hinge.y)
        const block = { x: (hinge.x + tip.x) / 2, y: (hinge.y + tip.y) / 2, cos: (tip.x - hinge.x) / l, sin: (tip.y - hinge.y) / l, w: l / 2, d: 4, z0: bottom, z1: top }
        if (near(block, 100)) round.leaves.push({ block, id: s.id })
      }
    }
    if (s.id === but || s.type === 'label' || s.type === PANEL || def?.wall || s.room || def?.fixture === 'switch' || s.type === 'outlet') continue
    const block = blockOf(s, floor)
    if (GLASS.has(s.type)) {
      round.glass.push(block)
      continue
    }
    if (block.z1 - block.z0 < 2 || block.z1 < 10 || !near(block, block.w + block.d)) continue
    if (s.type === 'curtain' || s.type === 'blind') round.cloth.push(block)
    else round.others.push({ block, sym: s })
  }
  return round
}

/** Whether a room's wall is in the way (the one the item's in, or against, isn't: `to` is as good as on it). */
function wallBetween(room: Room, from: Point, to: Point): boolean {
  const pts = room.points
  const [dx, dy] = [to.x - from.x, to.y - from.y]
  const len = Math.hypot(dx, dy) || 1
  return pts.some((a, i) => {
    const b = pts[(i + 1) % pts.length]
    const [ex, ey] = [b.x - a.x, b.y - a.y]
    const cross = dx * ey - dy * ex
    if (Math.abs(cross) < 1e-9) return false
    const t = ((a.x - from.x) * ey - (a.y - from.y) * ex) / cross
    const u = ((a.x - from.x) * dy - (a.y - from.y) * dx) / cross
    return u >= 0 && u <= 1 && t > 0 && (1 - t) * len > 30
  })
}

/** Which way an item faces (a unit vector), and the room that's in front of it. */
function facing(sym: PlanSymbol, floor: Floor, block: Block): { front: Point; room?: Room } {
  const inWall = !!SYMBOL_MAP.get(sym.type)?.wall
  const f = sym.flipY && !inWall ? -1 : 1
  const front = { x: -block.sin * f, y: block.cos * f }
  const at = (by: number) => floor.rooms.find((r) => r.points.length >= 3 && pointInPolygon({ x: block.x + front.x * by, y: block.y + front.y * by }, r.points))
  return { front, room: (inWall && floor.rooms.find((r) => r.id === sym.wall?.roomId)) || (at(block.d + 5) ?? at(0)) }
}

/**
 * Where to look at an item from, and at what. `lens`: what the picture takes in; `closed`: the doors that are shut, by
 * id (as toggled in 3D). None for what's nowhere to be seen (a label).
 */
export function itemView(sym: PlanSymbol, floor: Floor, lens: Reach, closed: Record<string, boolean> = {}): { eye: Spot; look: Spot } | null {
  if (sym.type === 'label' || ROOM_LIGHTS.includes(sym.type)) return null
  const own = blockOf(sym, floor)
  const { front, room } = facing(sym, floor, own)
  const look: Spot = { x: own.x, y: own.y, h: (own.z0 + own.z1) / 2 }
  // Something in the middle of a room can be looked at from any side.
  const backed = !!SYMBOL_MAP.get(sym.type)?.wall || !!SYMBOL_MAP.get(sym.type)?.wallMount || !!wallBehind(symbolPose(sym, floor.rooms), sym.depth, floor.rooms)

  // Where to try: all over its room; or, out of doors, all round it.
  const reach = Math.max(own.w, own.d) + 400
  const area = room?.points ?? [
    { x: own.x - reach, y: own.y - reach },
    { x: own.x + reach, y: own.y - reach },
    { x: own.x + reach, y: own.y + reach },
    { x: own.x - reach, y: own.y + reach },
  ]
  const b = bbox(area)
  const step = Math.max(STEP, Math.sqrt(((b.maxX - b.minX) * (b.maxY - b.minY)) / MOST))
  const near = (p: Point, by: number) => p.x > b.minX - by && p.x < b.maxX + by && p.y > b.minY - by && p.y < b.maxY + by

  // What may be in the way: what else stands or hangs there, and doors standing open.
  const { glass, cloth, leaves, ...rest } = whatsRound(floor, near, closed, sym.id)
  const others = rest.others.map((o) => o.block)
  const blocks = [...others, ...leaves.filter((l) => l.id !== sym.id).map((l) => l.block)]

  // What has to be seen of it: its middle, and round its top and half way up it. Of something small, only itself; but it's
  // shown with some of what's round it.
  const at = (x: number, y: number, h: number): Spot => ({ x: own.x + own.cos * x - own.sin * y, y: own.y + own.sin * x + own.cos * y, h })
  const corners = [-1, 1].flatMap((i) => [-1, 1].map((j) => [i, j]))
  const points = [look, ...[own.z1 - 1, look.h].flatMap((h) => corners.map(([i, j]) => at(i * own.w * 0.9, j * own.d * 0.9, h)))]
  const half = Math.max(SMALL, (own.z1 - own.z0) / 2)
  const frame = [-1, 1].flatMap((k) => corners.map(([i, j]) => at(i * Math.max(SMALL, own.w), j * own.d, look.h + k * half)))
  const blockers = points.map((p) => blocks.filter((x) => !holds(x, p, 0.5)))

  const score = (eye: Spot, against: number, clear: number, least: number): number => {
    // Not in a wall, in or up against anything, or right over it (but under what's on the ceiling).
    if (room && room.points.some((a, i) => projectOnSegment(eye, a, room.points[(i + 1) % room.points.length]).dist < clear)) return Infinity
    if (blocks.some((x) => holds(x, eye, clear)) || cloth.some((x) => holds(x, eye, clear)) || leaves.some((l) => l.id === sym.id && holds(l.block, eye, clear))) return Infinity
    if (own.z0 < eye.h && holds({ ...own, z0: 0, z1: 1000 }, eye, clear)) return Infinity
    let bad = against
    const to = { x: look.x - eye.x, y: look.y - eye.y, h: look.h - eye.h }
    const flat = Math.max(1, Math.hypot(to.x, to.y))
    const away = Math.hypot(flat, to.h)
    // In front of it, and a little to one side.
    const turn = (Math.acos(Math.max(-1, Math.min(1, -(to.x * front.x + to.y * front.y) / flat))) * 180) / Math.PI
    bad += backed ? ((turn - ASIDE) / 45) ** 2 : (turn / 180) * 0.4
    if (backed && turn > 80) bad += 3
    // Not looking steeply up or down.
    bad += (Math.max(0, Math.abs(Math.atan2(to.h, flat)) - 0.7) / 0.25) ** 2
    // How much of the picture it takes, and whether it's all in it.
    const f = { x: to.x / away, y: to.y / away, h: to.h / away }
    const side = { x: -to.y / flat, y: to.x / flat }
    const up = { x: -f.h * (to.x / flat), y: -f.h * (to.y / flat), h: flat / away }
    let fill = 0
    for (const p of frame) {
      const v = { x: p.x - eye.x, y: p.y - eye.y, h: p.h - eye.h }
      const ahead = Math.max(1, v.x * f.x + v.y * f.y + v.h * f.h)
      fill = Math.max(fill, Math.abs(v.x * side.x + v.y * side.y) / ahead / lens.h, Math.abs(v.x * up.x + v.y * up.y + v.h * up.h) / ahead / lens.v)
    }
    bad += fill > FILL ? 2.5 * Math.log(fill / FILL) + (fill > 0.95 ? 1 : 0) : Math.log(FILL / fill)
    // Standing on the furniture.
    if (others.some((x) => holds({ ...x, z0: 0, z1: 1000 }, eye) && x.z0 < eye.h)) bad += 0.6
    // In a shower, or through one.
    if (glass.some((x) => holds(x, eye, 10))) bad += 1.5
    else if (glass.some((x) => between(x, eye, look))) bad += 0.8
    // What's hidden of it (looked into only where it could still be the best).
    if (bad >= least) return bad
    const hidden = points.filter((p, i) => blockers[i].some((x) => between(x, eye, p)) || (room && wallBetween(room, eye, p))).length
    return bad + (hidden / points.length) * 6
  }

  // (Closer to the walls only in a room too small to stand clear of them.)
  for (const clear of [25, 10]) {
    let best: Spot | null = null
    let least = Infinity
    for (let x = b.minX + step / 2; x < b.maxX; x += step) {
      for (let y = b.minY + step / 2; y < b.maxY; y += step) {
        if (room ? !pointInPolygon({ x, y }, room.points) : floor.rooms.some((r) => pointInPolygon({ x, y }, r.points))) continue
        const top = room && !isCovered(room) ? Infinity : ceilingHeightAt(floor, { x, y }) - 20
        for (const [h, against] of EYES) {
          if (h > top) continue
          const s = score({ x, y, h }, against, clear, least)
          if (s < least) [least, best] = [s, { x, y, h }]
        }
      }
    }
    if (best) return { eye: best, look }
  }
  return null
}
