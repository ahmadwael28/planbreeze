/**
 * Furniture built to fit: a corner dressing table with drawers, and a TV unit with a desk in one piece. What each is made
 * of is worked out here, once: the outline of its curved top (cut round a column), its cabinets and their fronts, its
 * boards and legs, its mirror and seat, and its lines of light. The plan, the 3D view, the size limits and the takeoff
 * read it from here, so they never disagree.
 */
import { symbolPose } from './project'
import { CREAM, faceOf, OAK, slatRelief, stuffOf, WALNUT, WHITE } from './joinery'
import type { FaceOf, StuffOf } from './joinery'
import type { Dressing, Face, Floor, Joinery, MediaBay, MediaDesk, MirrorShape, PlanSymbol, Point } from './types'

export const DRESSING = 'dressing-corner'
export const MEDIA = 'tv-desk'
export const FITTED = new Set([DRESSING, MEDIA])

/** Seen from above, as an item has it: x across it, z from its back (−) to its front (+). (Before it's flipped.) */
export interface XZ {
  x: number
  z: number
}

export interface Bay {
  /** Along its cabinet, from its left end. */
  x0: number
  x1: number
  kind: 'drawers' | 'door' | 'open' | 'vent'
  /** How many drawers, or shelves. */
  n: number
}

/** A cabinet: its back's middle, and the way it faces: into the room (0), or to the right, its back on the left (1). */
export interface Cabinet {
  id: 'drawers' | 'slim' | 'tv' | 'desk'
  at: XZ
  turn: 0 | 1
  w: number
  /** Deep, its fronts and all. */
  d: number
  y0: number
  y1: number
  bays: Bay[]
  /** Its fronts in the cabinet's own material, flat (whatever the rest have). */
  own?: boolean
  base: 'plinth' | 'legs' | 'floating' | 'hung'
}

export interface Top {
  y: number
  t: number
  pts: XZ[]
  /** How long its front edge is. */
  front: number
}

/** A board standing up: its box, and what it's made of. */
export interface UprightBoard {
  x0: number
  x1: number
  y0: number
  y1: number
  z0: number
  z1: number
  of: 'top' | 'body'
}

export interface FittedMirror {
  shape: MirrorShape
  w: number
  h: number
  /** Its middle: how high, and where on the wall. */
  y: number
  at: XZ
  turn: 0 | 1
  frame: StuffOf | null
  light: 'none' | 'behind' | 'in' | 'bulbs'
}

export interface FittedLine {
  id: 'back' | 'under' | 'bays'
  x: number
  y: number
  z: number
  len: number
  axis: 'x' | 'z'
  way: [number, number, number]
}

export interface Fitted {
  tops: Top[]
  cabinets: Cabinet[]
  boards: UprightBoard[]
  legs: (XZ & { h: number })[]
  mirror?: FittedMirror
  stool?: XZ & { kind: 'round' | 'legs' }
  /** A TV unit's low back: from the unit's left to its right, its light in a groove along its top. */
  back?: { x0: number; x1: number; y0: number; y1: number }[]
  lines: FittedLine[]
  /** At the desk: where it's sat at, how wide it is there, and what's on it. */
  desk?: { x: number; w: number; chair: boolean; monitor: boolean; keyboard: boolean; lamp: boolean; pc?: { x: number; w: number } }
  finish: Finish
}

/** What it's all made of. */
export interface Finish {
  body: StuffOf
  front: FaceOf
  top: StuffOf
  /** Its side panels, its back and its stool: the top's wood; with one of stone, its fronts' wood or its own material. */
  boards: StuffOf
  handle: NonNullable<Joinery['handle']>
  metal: string
  base: NonNullable<Joinery['base']>
}

/** How thick a top is, in wood or stone; and the side panels and the low back. */
export const topThick = (s: StuffOf) => (s.kind === 'stone' ? 2 : 3.2)
export const SIDE = 3
export const BACK_THICK = 2.7
/** How high a plinth, legs are, and how far off the floor what floats is. */
export const BASE_H = { plinth: 8, legs: 14, floating: 22 }
/** How far a front is in from the edge of the top over it. */
const TUCK = 1.5

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(Math.max(lo, hi), v))

/** Oak slats, set close. */
export const USUAL_FRONT: Face = { look: 'fine', stuff: OAK }

/** What it's made of, each as chosen or as usual. */
export function finishOf(j: Joinery = {}): Finish {
  const [body, front, top] = [stuffOf(j.body ?? CREAM), faceOf(j.front ?? USUAL_FRONT), stuffOf(j.top ?? OAK)]
  return {
    body,
    front,
    top,
    boards: top.kind !== 'stone' ? top : front.stuff.kind === 'wood' ? front.stuff : body,
    handle: j.handle ?? 'none',
    metal: j.metal ?? 'brass',
    base: j.base ?? 'plinth',
  }
}

// ---------- Outlines ----------

interface Corner extends XZ {
  /** Rounded by this much, or cut straight across that far. */
  r?: number
  cut?: boolean
}

/** A line's corners rounded (or cut): each arc as points close enough together to look round. */
export function rounded(line: Corner[], closed: boolean): XZ[] {
  const n = line.length
  const out: XZ[] = []
  line.forEach((v, i) => {
    if (!v.r || (!closed && (i === 0 || i === n - 1))) return void out.push({ x: v.x, z: v.z })
    const [p, q] = [line[(i - 1 + n) % n], line[(i + 1) % n]]
    const [lu, lw] = [Math.hypot(p.x - v.x, p.z - v.z), Math.hypot(q.x - v.x, q.z - v.z)]
    const u = { x: (p.x - v.x) / lu, z: (p.z - v.z) / lu }
    const w = { x: (q.x - v.x) / lw, z: (q.z - v.z) / lw }
    const half = Math.acos(clamp(u.x * w.x + u.z * w.z, -1, 1)) / 2
    const t = Math.min(v.r / Math.tan(half), lu, lw)
    const r = t * Math.tan(half)
    const [a, b] = [{ x: v.x + u.x * t, z: v.z + u.z * t }, { x: v.x + w.x * t, z: v.z + w.z * t }]
    if (v.cut || half > Math.PI / 2 - 0.01) return void out.push(a, b)
    const m = Math.hypot(u.x + w.x, u.z + w.z)
    const c = { x: v.x + ((u.x + w.x) / m) * (r / Math.sin(half)), z: v.z + ((u.z + w.z) / m) * (r / Math.sin(half)) }
    const a0 = Math.atan2(a.z - c.z, a.x - c.x)
    let turn = Math.atan2(b.z - c.z, b.x - c.x) - a0
    if (turn > Math.PI) turn -= 2 * Math.PI
    if (turn < -Math.PI) turn += 2 * Math.PI
    const steps = Math.max(4, Math.ceil((Math.abs(turn) * r) / 2.2))
    for (let k = 0; k <= steps; k++) out.push({ x: c.x + r * Math.cos(a0 + (turn * k) / steps), z: c.z + r * Math.sin(a0 + (turn * k) / steps) })
  })
  return out
}

export const lengthOf = (line: XZ[]) => line.slice(1).reduce((t, p, i) => t + Math.hypot(p.x - line[i].x, p.z - line[i].z), 0)
export const areaOf = (pts: XZ[]) => Math.abs(pts.reduce((t, p, i) => t + p.x * pts[(i + 1) % pts.length].z - pts[(i + 1) % pts.length].x * p.z, 0)) / 2

/** Something standing in an item's box, that its top is cut round (as the item has it, before it's flipped). */
export interface Cut {
  x0: number
  x1: number
  z0: number
  z1: number
}

/** A finger's width of a gap round a column, for the top to go in by. */
const FIT = 0.3

const columnsKnown = new WeakMap<Floor, Map<string, Cut[]>>()

/** The columns standing in an item's box: items of their own, or part of the room's outline (a corner or a wall coming out). */
export function columnsIn(sym: PlanSymbol, floor: Floor): Cut[] {
  let known = columnsKnown.get(floor)
  if (!known) columnsKnown.set(floor, (known = new Map()))
  const had = floor.symbols.includes(sym) ? known.get(sym.id) : undefined
  if (had) return had
  const cuts = findColumns(sym, floor)
  if (floor.symbols.includes(sym)) known.set(sym.id, cuts)
  return cuts
}

function findColumns(sym: PlanSymbol, floor: Floor): Cut[] {
  const pose = symbolPose(sym, floor.rooms)
  const r = (pose.rotation * Math.PI) / 180
  const [c, s] = [Math.cos(r), Math.sin(r)]
  const [fx, fz] = [sym.flipX ? -1 : 1, sym.flipY ? -1 : 1]
  const local = (p: Point): XZ => {
    const [dx, dy] = [p.x - pose.x, p.y - pose.y]
    return { x: fx * (dx * c + dy * s), z: fz * (-dx * s + dy * c) }
  }
  const [X, Z] = [sym.width / 2, sym.depth / 2]
  const cuts: Cut[] = []
  const add = (q: Cut) => {
    const k = { x0: Math.max(-X, q.x0), x1: Math.min(X, q.x1), z0: Math.max(-Z, q.z0), z1: Math.min(Z, q.z1) }
    if (k.x1 - k.x0 > 0.5 && k.z1 - k.z0 > 0.5) cuts.push({ x0: r1(k.x0), x1: r1(k.x1), z0: r1(k.z0), z1: r1(k.z1) })
  }
  for (const o of floor.symbols) {
    if (o.type !== 'wall-post' && o.type !== 'column') continue
    const p = symbolPose(o, floor.rooms)
    if (Math.hypot(p.x - pose.x, p.y - pose.y) > X + Z + o.width + o.depth) continue
    const a = (p.rotation * Math.PI) / 180
    const cs = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => {
      const [x, y] = [(i * o.width) / 2, (j * o.depth) / 2]
      return local({ x: p.x + x * Math.cos(a) - y * Math.sin(a), y: p.y + x * Math.sin(a) + y * Math.cos(a) })
    })
    add({ x0: Math.min(...cs.map((q) => q.x)), x1: Math.max(...cs.map((q) => q.x)), z0: Math.min(...cs.map((q) => q.z)), z1: Math.max(...cs.map((q) => q.z)) })
  }
  // The room's own outline coming into it: from each of its corners in the box, back along the walls that meet there.
  for (const room of floor.rooms) {
    const pts = room.points.map(local)
    const inside = (p: XZ) => Math.abs(p.x) < X - 0.5 && Math.abs(p.z) < Z - 0.5
    pts.forEach((v, i) => {
      if (!inside(v)) return
      const [p, q] = [pts[(i - 1 + pts.length) % pts.length], pts[(i + 1) % pts.length]]
      const level = [p, q].find((o) => Math.abs(o.z - v.z) < 1)
      const deep = [p, q].find((o) => Math.abs(o.x - v.x) < 1)
      // (Only what comes out of the walls behind it; not a wall in front.)
      if (!level || !deep || deep.z > v.z) return
      add({ x0: Math.min(v.x, level.x), x1: Math.max(v.x, level.x), z0: -Z, z1: v.z })
    })
  }
  // (Each once: a column's two corners in the outline give it twice.)
  return cuts.filter((a, i) => !cuts.some((b, j) => j < i && Math.abs(a.x0 - b.x0) + Math.abs(a.x1 - b.x1) + Math.abs(a.z1 - b.z1) < 1))
}
const r1 = (n: number) => Math.round(n * 10) / 10

/** A straight back's line, from its right end to its left, round what stands against it (no deeper than `most`). */
function backLine(x0: number, x1: number, z0: number, cuts: Cut[], most: number): XZ[] {
  const line: XZ[] = []
  let at: XZ = { x: x1, z: z0 }
  const on = cuts.filter((c) => c.z0 <= z0 + 1.5 && c.x0 < x1 - 0.5 && c.x1 > x0 + 0.5).sort((a, b) => b.x1 - a.x1)
  for (const c of on) {
    const z = Math.min(c.z1 + FIT, z0 + most)
    const [a, b] = [Math.min(x1, c.x1 + FIT), Math.max(x0, c.x0 - FIT)]
    if (a >= x1 - 0.5) at = { x: x1, z }
    else line.push(at, { x: a, z: z0 }, (at = { x: a, z }))
    if (line[line.length - 1] !== at) line.push(at)
    at = { x: b, z }
    if (b > x0 + 0.5) {
      line.push(at)
      at = { x: b, z: z0 }
    }
  }
  line.push(at)
  if (at.x > x0) line.push({ x: x0, z: at.z })
  return line.filter((p, i) => !i || Math.abs(p.x - line[i - 1].x) + Math.abs(p.z - line[i - 1].z) > 0.01)
}

// ---------- The corner dressing table ----------

export const DRESSING_USUAL = { a: 45, b: 45, r: 43, unit: 69, drawers: 3, mirror: 74, mirrorAt: 132 }

/** A dressing table's choices, each settled and within what fits. */
export function dressingOf(sym: PlanSymbol) {
  const o: Dressing = sym.dressing ?? {}
  const [w, d] = [sym.width, sym.depth]
  const a = clamp(o.a ?? DRESSING_USUAL.a, 25, d - 35)
  const b = clamp(o.b ?? DRESSING_USUAL.b, 25, w - 35)
  const ends = o.ends ?? 'square'
  return {
    a,
    b,
    corner: o.corner ?? ('curve' as const),
    r: clamp(o.r ?? DRESSING_USUAL.r, 2, Math.min(w - b, d - a) - 4),
    ends,
    unit: o.unit ?? ('drawers' as const),
    n: clamp(Math.round(o.drawers ?? DRESSING_USUAL.drawers), 2, 5),
    unitW: clamp(o.unitW ?? DRESSING_USUAL.unit, 25, w - b - 4),
    slim: o.slim !== false,
    hold: o.hold ?? ('panel' as const),
    mirror: o.mirror === false ? null : { on: 'dressing' as const, shape: 'round' as MirrorShape, w: DRESSING_USUAL.mirror, y: DRESSING_USUAL.mirrorAt, light: 'none' as const, ...o.mirror },
    stool: o.stool ?? ('round' as const),
  }
}

/**
 * A corner dressing table: its corner at the back on the left, its drawers along the wall behind it (at the far end), its
 * dressing side down the wall on its left. `ceilingH`: how high there's room for its mirror.
 */
export function dressingBuilt(sym: PlanSymbol, cuts: Cut[] = [], ceilingH = Infinity): Fitted {
  const o = dressingOf(sym)
  const finish = finishOf(sym.joinery)
  const [x0, x1, z0, z1] = [-sym.width / 2, sym.width / 2, -sym.depth / 2, sym.depth / 2]
  const t = topThick(finish.top)
  const under = sym.height - t
  const round = o.ends === 'round'
  // The top: round its inside corner, then its free ends.
  const endR = round ? Math.min(18, o.a * 0.45, o.b * 0.45) : 0
  const front: Corner[] = [
    { x: x1, z: z0 },
    { x: x1, z: z0 + o.a, r: endR },
    { x: x0 + o.b, z: z0 + o.a, r: o.corner === 'straight' ? 0 : o.r, cut: o.corner === 'angle' },
    { x: x0 + o.b, z: z1, r: endR },
    { x: x0, z: z1 },
  ]
  const edge = rounded(front, false)
  // Its two backs, round any column: the one behind it from the right to the corner, the one at its left on down.
  const behind = backLine(x0, x1, z0, cuts, o.a - 6)
  const beside = backLine(z0, z1, x0, cuts.map((c) => ({ x0: c.z0, x1: c.z1, z0: c.x0, z1: c.x1 })), o.b - 6)
    .map((p) => ({ x: p.z, z: p.x }))
    .reverse()
  // (Where a column's in the corner itself, both go round it: from the one's last corner to the other's first.)
  const corner = cuts.find((c) => c.x0 <= x0 + 1.5 && c.z0 <= z0 + 1.5)
  const back = corner
    ? [...behind.filter((p) => p.x > corner.x1 + FIT - 0.01), { x: Math.min(x0 + o.b - 6, corner.x1 + FIT), z: Math.min(z0 + o.a - 6, corner.z1 + FIT) }, ...beside.filter((p) => p.z > corner.z1 + FIT - 0.01)]
    : [...behind, ...beside.slice(1)]
  const pts = [...edge.slice(1, -1), ...back.toReversed()].filter((p, i, all) => {
    const q = all[(i + 1) % all.length]
    return Math.abs(p.x - q.x) + Math.abs(p.z - q.z) > 0.02
  })
  const tops: Top[] = [{ y: sym.height, t, pts, front: lengthOf(edge.slice(1, -1)) }]

  const cabinets: Cabinet[] = []
  const boards: UprightBoard[] = []
  const legs: Fitted['legs'] = []
  // In from the ends of the top, further where those are round.
  const inset = round ? 5 : 0.6
  const deepest = (lo: number, hi: number, along: 'x' | 'z') => {
    const at = along === 'x' ? cuts.filter((c) => c.z0 <= z0 + 1.5 && c.x0 < hi && c.x1 > lo).map((c) => c.z1 - z0) : cuts.filter((c) => c.x0 <= x0 + 1.5 && c.z0 < hi && c.z1 > lo).map((c) => c.x1 - x0)
    return Math.max(0, ...at)
  }
  const base = BASE_H[finish.base]
  const ux1 = x1 - inset
  const ux0 = Math.max(x0 + o.b + 2, ux1 - o.unitW)
  const uz = deepest(ux0, ux1, 'x')
  const ud = o.a - TUCK - (round ? 2.5 : 0) - uz
  const uw = ux1 - ux0
  if (ud > 15) {
    const n = o.unit === 'drawers' ? o.n : o.unit === 'shelves' ? 2 : 0
    const two = o.unit === 'doors' && uw > 62
    cabinets.push({
      id: 'drawers',
      at: { x: (ux0 + ux1) / 2, z: z0 + uz },
      turn: 0,
      w: uw,
      d: ud,
      y0: base,
      y1: under,
      bays: two
        ? [{ x0: 0, x1: uw / 2, kind: 'door', n: 0 }, { x0: uw / 2, x1: uw, kind: 'door', n: 0 }]
        : [{ x0: 0, x1: uw, kind: o.unit === 'drawers' ? 'drawers' : o.unit === 'shelves' ? 'open' : 'door', n }],
      base: finish.base,
    })
  }
  // The dressing side's end: a panel, two legs, or nothing (it's held on the wall).
  const end = z1 - inset
  if (o.hold === 'panel') boards.push({ x0: x0 + deepest(end - SIDE, end, 'z') + 0.2, x1: x0 + o.b - TUCK + 0.7 - (round ? 4 : 0), y0: 0, y1: under, z0: end - SIDE, z1: end, of: 'top' })
  if (o.hold === 'legs') for (const x of [x0 + 6 + deepest(end - 8, end, 'z'), x0 + o.b - 5 - (round ? 3 : 0)]) legs.push({ x, z: end - 5, h: under })
  // Its slim drawer, by that end.
  if (o.slim) {
    const far = end - (o.hold === 'panel' ? SIDE : o.hold === 'legs' ? 9 : 2)
    const near = Math.max(z0 + o.a + 4, z0 + deepest(z0, z0 + 1, 'z') + 4, far - 58)
    const sx = deepest(near, far, 'z')
    if (far - near > 22) cabinets.push({ id: 'slim', at: { x: x0 + sx, z: (near + far) / 2 }, turn: 1, w: far - near, d: o.b - TUCK - (round ? 1 : 0) - sx, y0: under - 11, y1: under, bays: [{ x0: 0, x1: far - near, kind: 'drawers', n: 1 }], base: 'hung', own: finish.top.kind === 'stone' })
  }
  // Where it's sat at: the middle of what's clear down its dressing side.
  const seat = z0 + (o.a + sym.depth) / 2 - 6
  let mirror: Fitted['mirror']
  if (o.mirror) {
    const m = o.mirror
    const room = Math.max(20, ceilingH - 1 - sym.height)
    const square = m.shape === 'round'
    const h = Math.min(square ? m.w : (m.h ?? m.w * 1.25), room)
    const w = square ? h : m.w
    // Off the top, and under the ceiling.
    const y = clamp(m.y, sym.height + h / 2 + 1, ceilingH === Infinity ? 1e4 : ceilingH - 1 - h / 2)
    const at = m.on === 'dressing' ? { x: x0, z: clamp(seat - 4, z0 + deepest(z0, z0 + 1, 'z') + w / 2 + 1, z1 + 40) } : { x: (ux0 + ux1) / 2, z: z0 }
    mirror = { shape: m.shape, w, h, y, at, turn: m.on === 'dressing' ? 1 : 0, frame: m.frame === 'none' ? null : stuffOf(m.frame ?? 'metal:brass'), light: sym.led ? (m.light === 'none' ? 'behind' : m.light) : m.light === 'bulbs' || m.light === 'in' ? m.light : 'none' }
  }
  return {
    tops,
    cabinets,
    boards,
    legs,
    mirror,
    ...(o.stool && { stool: { x: x0 + o.b + 20, z: seat, kind: o.stool } }),
    lines: [],
    finish,
  }
}

// ---------- The TV unit with a desk ----------

export const MEDIA_USUAL = { desk: 98, deskStepped: 111, tvDepth: 42, tvHeight: 45, run: 58, drawers: 3, drawersW: 40, pc: 20, back: 37 }

/** A TV unit's choices, each settled and within what fits. */
export function mediaOf(sym: PlanSymbol) {
  const o: MediaDesk = sym.media ?? {}
  const [w, d, h] = [sym.width, sym.depth, sym.height]
  const stepped = o.tvHeight !== undefined
  const desk = clamp(o.desk ?? (stepped ? MEDIA_USUAL.deskStepped : MEDIA_USUAL.desk), 50, w - 60)
  const join = o.join ?? ('curve' as const)
  const run = stepped || join === 'straight' ? 0 : clamp(o.run ?? MEDIA_USUAL.run, 0, w - desk - 40)
  const tvDepth = clamp(o.tvDepth ?? MEDIA_USUAL.tvDepth, 25, d)
  const drawers = clamp(Math.round(o.drawers ?? MEDIA_USUAL.drawers), 0, 5)
  const drawersW = drawers ? clamp(o.drawersW ?? MEDIA_USUAL.drawersW, 25, desk - 25) : 0
  const pc = o.pc === false ? 0 : clamp(o.pcW ?? MEDIA_USUAL.pc, 15, 40)
  // Its cabinets, a little way in under the curve as usual; leaving room to sit at the desk.
  const straight = w - desk - run
  const usual = stepped ? straight : Math.round(straight + run / 3)
  const cab = stepped ? straight : clamp(o.cab ?? usual, 40, w - drawersW - pc - 45)
  return {
    stepped,
    tvHeight: stepped ? clamp(o.tvHeight!, 25, h - 12) : h,
    desk,
    join,
    run,
    tvDepth,
    drawers,
    drawersW,
    pc,
    cab,
    sections: (o.sections?.length ? o.sections : (['door', 'door', 'door'] as MediaBay[])).slice(0, 8),
    back: o.back ?? ('low' as const),
    backH: clamp(o.backH ?? MEDIA_USUAL.back, 8, 150),
    chair: o.chair !== false,
    monitor: o.monitor !== false,
    keyboard: o.keyboard !== false,
    lamp: o.lamp !== false,
    lights: new Set(sym.led ? (o.lights ?? ['back']) : []),
  }
}

/** Which lines of light a TV unit can have, made as it is. */
export function mediaLights(sym: PlanSymbol): FittedLine['id'][] {
  const o = mediaOf(sym)
  return [...(o.back === 'low' ? (['back'] as const) : []), 'under', ...(o.sections.some((s) => s === 'open' || s === 'vent') ? (['bays'] as const) : [])]
}

/** A TV unit with a desk: its TV part on the left, its desk on the right. */
export function mediaBuilt(sym: PlanSymbol, cuts: Cut[] = []): Fitted {
  const o = mediaOf(sym)
  const finish = finishOf(sym.joinery)
  const [x0, x1, z0] = [-sym.width / 2, sym.width / 2, -sym.depth / 2]
  const D = sym.depth
  const t = topThick(finish.top)
  const under = sym.height - t
  const tvUnder = o.tvHeight - t
  const base = BASE_H[finish.base]
  const tops: Top[] = []
  const topOf = (front: XZ[], y: number, most: number) => {
    const [a, b] = [front[0], front[front.length - 1]]
    tops.push({ y, t, pts: [...front, ...backLine(b.x, a.x, z0, cuts, most).toReversed()], front: lengthOf(front) })
  }
  const seam = x1 - o.desk
  if (o.stepped) {
    topOf([{ x: x1, z: z0 + D }, { x: seam, z: z0 + D }], sym.height, D - 6)
    topOf([{ x: seam, z: z0 + o.tvDepth }, { x: x0, z: z0 + o.tvDepth }], o.tvHeight, o.tvDepth - 6)
  } else {
    // From the desk's depth to the TV part's: in a soft S, at an angle, or in one step.
    const n = o.join === 'curve' && o.run > 1 ? 24 : 1
    const bend = Array.from({ length: n + 1 }, (_, i) => {
      const s = i / n
      const k = n > 1 ? s * s * (3 - 2 * s) : s
      return { x: seam - o.run * s, z: z0 + D + (o.tvDepth - D) * k }
    })
    topOf([{ x: x1, z: z0 + D }, ...bend, { x: x0, z: z0 + o.tvDepth }], sym.height, o.tvDepth - 6)
  }

  const cabinets: Cabinet[] = []
  const cabX0 = x0 + 0.6
  const cabX1 = o.stepped ? seam - 0.2 : cabX0 + o.cab
  const w = cabX1 - cabX0
  const each = w / o.sections.length
  const tall = tvUnder - base
  cabinets.push({
    id: 'tv',
    at: { x: (cabX0 + cabX1) / 2, z: z0 },
    turn: 0,
    w,
    d: o.tvDepth - TUCK,
    y0: base,
    y1: tvUnder,
    bays: o.sections.map((s, i) => ({ x0: i * each, x1: (i + 1) * each, kind: s === 'drawer' ? 'drawers' : s, n: s === 'drawer' ? Math.max(1, Math.round(tall / 26)) : s === 'open' ? (tall > 42 ? 1 : 0) : 0 })),
    base: finish.base,
  })
  if (o.drawers)
    cabinets.push({
      id: 'desk',
      at: { x: x1 - 0.6 - o.drawersW / 2, z: z0 },
      turn: 0,
      w: o.drawersW,
      d: D - TUCK,
      y0: base,
      y1: under,
      bays: [{ x0: 0, x1: o.drawersW, kind: 'drawers', n: o.drawers }],
      base: finish.base,
      own: true,
    })
  const boards: UprightBoard[] = []
  // Where the desk goes up from the TV part, a side of its own; with no drawers under its end, one there.
  if (o.stepped) boards.push({ x0: seam, x1: seam + SIDE, y0: 0, y1: under, z0, z1: z0 + D - 0.8, of: 'top' })
  if (!o.drawers) boards.push({ x0: x1 - SIDE - 0.3, x1: x1 - 0.3, y0: 0, y1: under, z0, z1: z0 + D - 0.8, of: 'top' })

  const back: Fitted['back'] = []
  const top = sym.height + o.backH
  if (o.back === 'low') {
    if (o.stepped) back.push({ x0, x1: seam, y0: o.tvHeight, y1: top }, { x0: seam, x1, y0: sym.height, y1: top })
    else back.push({ x0, x1, y0: sym.height, y1: top })
  }

  const lines: FittedLine[] = []
  if (o.lights.has('back') && back.length) lines.push({ id: 'back', x: 0, y: top - 1.1, z: z0 + 0.6, len: sym.width - 2, axis: 'x', way: [0, 1, 0.12] })
  if (o.lights.has('under')) for (const c of cabinets) if (c.y0 > 3) lines.push({ id: 'under', x: c.at.x, y: c.y0 - 0.5, z: z0 + c.d - (finish.base === 'plinth' ? 4 : 9), len: c.w - 4, axis: 'x', way: [0, -1, 0.25] })
  if (o.lights.has('bays')) {
    const c = cabinets[0]
    // Up behind the front edge of each bay's top, lighting what's in it.
    for (const b of c.bays) if (b.kind === 'open' || b.kind === 'vent') lines.push({ id: 'bays', x: c.at.x - c.w / 2 + (b.x0 + b.x1) / 2, y: c.y1 - 2.3, z: z0 + c.d - 4.5, len: b.x1 - b.x0 - 6, axis: 'x', way: [0, -1, -0.5] })
  }
  // Sat at in the middle of what's clear, between the cabinets (or the PC by them) and its drawers.
  const pcX0 = o.stepped ? seam + SIDE + 1 : cabX1 + 0.5
  const left = o.pc ? pcX0 + o.pc : o.stepped ? seam + SIDE : cabX1
  const right = o.drawers ? x1 - 0.6 - o.drawersW : x1 - SIDE
  return {
    tops,
    cabinets,
    boards,
    legs: [],
    back,
    lines,
    desk: {
      x: (left + right) / 2,
      w: right - left,
      chair: o.chair,
      monitor: o.monitor,
      keyboard: o.keyboard,
      lamp: o.lamp,
      ...(o.pc && { pc: { x: pcX0 + o.pc / 2, w: o.pc } }),
    },
    finish,
  }
}

const builtKnown = new WeakMap<Floor, Map<string, Fitted>>()

/** One of these where it stands: cut round the columns there, its mirror under the ceiling. */
export function fittedBuilt(sym: PlanSymbol, floor?: Floor, ceilingH?: number): Fitted {
  const known = floor?.symbols.includes(sym) ? (builtKnown.get(floor) ?? builtKnown.set(floor, new Map()).get(floor)!) : undefined
  const key = `${sym.id} ${ceilingH ?? ''}`
  const had = known?.get(key)
  if (had) return had
  const cuts = floor ? columnsIn(sym, floor) : []
  const b = sym.type === DRESSING ? dressingBuilt(sym, cuts, ceilingH) : mediaBuilt(sym, cuts)
  known?.set(key, b)
  return b
}

/** How high it goes: its mirror's top, its low back's or its monitor's, or its own. */
export function fittedTop(sym: PlanSymbol, floor?: Floor): number {
  const b = fittedBuilt(sym, floor)
  return Math.max(sym.height, b.mirror ? b.mirror.y + b.mirror.h / 2 : 0, ...(b.back ?? []).map((q) => q.y1), b.desk?.monitor ? sym.height + 50 : 0)
}

/** How far a front stands out, slats and backing or a board. */
export const frontRelief = (f: FaceOf) => (f.slats ? slatRelief(f.slats) : 1.9)


/** Make its drawer side longer or shorter from its free end: its corner stays in the room's. (Before `width` changes.) */
export function keepCorner(sym: PlanSymbol, width: number) {
  const r = (sym.rotation * Math.PI) / 180
  const by = ((sym.flipX ? 1 : -1) * (sym.width - width)) / 2
  sym.x += Math.cos(r) * by
  sym.y += Math.sin(r) * by
}

// ---------- Ready-made looks ----------

/** A ready-made look: what it's made of and how it's put together. Its sizes, and what's on it, stay as they are. */
export interface FittedLook {
  id: string
  name: string
  joinery: Joinery
  dressing?: Pick<Dressing, 'corner' | 'ends' | 'unit' | 'drawers' | 'slim' | 'hold' | 'stool'> & { mirror?: Pick<Exclude<Dressing['mirror'], false | undefined>, 'shape' | 'frame' | 'light'> }
  media?: Pick<MediaDesk, 'tvHeight' | 'join' | 'sections' | 'back' | 'lights'>
}

const black = 'paint:#2b2a29'
const smoked = 'wood:#7d5a3c'

export const DRESSING_LOOKS: FittedLook[] = [
  { id: 'oak', name: 'Oak slats, brass mirror', joinery: {} },
  {
    id: 'walnut',
    name: 'Walnut with brass knobs',
    joinery: { body: WALNUT, top: WALNUT, front: { look: 'panels', stuff: WALNUT }, handle: 'knob', base: 'legs' },
    dressing: { hold: 'legs', stool: 'legs', mirror: { shape: 'arch', light: 'behind' } },
  },
  {
    id: 'fluted',
    name: 'White fluted, marble top',
    joinery: { body: WHITE, top: 'stone:calacatta', front: { look: 'fluted', stuff: 'wood:#efece4' } },
    dressing: { ends: 'round', hold: 'wall', mirror: { shape: 'oval', frame: 'none', light: 'behind' } },
  },
  {
    id: 'cane',
    name: 'Oak and cane',
    joinery: { body: OAK, front: { look: 'cane', stuff: OAK }, handle: 'knob', metal: 'black', base: 'legs' },
    dressing: { unit: 'doors', hold: 'legs', stool: 'legs', mirror: { shape: 'round', frame: OAK } },
  },
  {
    id: 'classic',
    name: 'Classic frames',
    joinery: { body: CREAM, top: smoked, front: { look: 'frames', stuff: CREAM }, handle: 'knob' },
    dressing: { corner: 'angle', stool: 'legs', mirror: { shape: 'arch' } },
  },
  {
    id: 'bulbs',
    name: 'Mirror with bulbs',
    joinery: { body: WHITE, top: WHITE, front: { look: 'panels', stuff: WHITE }, handle: 'bar' },
    dressing: { mirror: { shape: 'rounded', frame: WHITE, light: 'bulbs' } },
  },
  {
    id: 'floating',
    name: 'Floating, pill mirror',
    joinery: { body: 'paint:#cfc4b2', front: { look: 'panels', stuff: 'paint:#cfc4b2' }, base: 'floating' },
    dressing: { ends: 'round', drawers: 2, hold: 'wall', mirror: { shape: 'pill', frame: 'metal:black', light: 'behind' } },
  },
  {
    id: 'dark',
    name: 'Dark slats, stone top',
    joinery: { body: black, top: 'stone:galala', front: { look: 'fine', stuff: smoked }, metal: 'black' },
    dressing: { mirror: { shape: 'round', frame: 'metal:black', light: 'behind' } },
  },
]

export const MEDIA_LOOKS: FittedLook[] = [
  { id: 'oak', name: 'Oak slats, line of light', joinery: {}, media: { lights: ['back'] } },
  { id: 'stepped', name: 'TV part lower, oak slats', joinery: {}, media: { tvHeight: MEDIA_USUAL.tvHeight, lights: ['back'] } },
  {
    id: 'walnut',
    name: 'Walnut, a lit open bay',
    joinery: { body: WALNUT, top: WALNUT, front: { look: 'panels', stuff: WALNUT }, handle: 'bar' },
    media: { sections: ['drawer', 'open', 'drawer'], lights: ['back', 'bays'] },
  },
  {
    id: 'fluted',
    name: 'White fluted, marble top',
    joinery: { body: WHITE, top: 'stone:calacatta', front: { look: 'fluted', stuff: 'wood:#efece4' } },
    media: { back: 'none', lights: [] },
  },
  {
    id: 'floating',
    name: 'Floating, light under it',
    joinery: { body: 'paint:#cfc4b2', front: { look: 'panels', stuff: 'paint:#cfc4b2' }, base: 'floating' },
    media: { sections: ['drawer', 'drawer', 'drawer'], lights: ['back', 'under'] },
  },
  {
    id: 'cane',
    name: 'Oak and cane on legs',
    joinery: { body: OAK, front: { look: 'cane', stuff: OAK }, handle: 'knob', metal: 'black', base: 'legs' },
    media: { join: 'angle', back: 'none', lights: [] },
  },
  {
    id: 'classic',
    name: 'Classic frames',
    joinery: { body: CREAM, top: smoked, front: { look: 'frames', stuff: CREAM }, handle: 'knob' },
    media: { join: 'straight', lights: [] },
  },
  {
    id: 'dark',
    name: 'Dark, slatted for the air',
    joinery: { body: black, top: smoked, front: { look: 'fine', stuff: smoked }, metal: 'black' },
    media: { sections: ['door', 'vent', 'door'], lights: ['back'] },
  },
]

export const looksOf = (type: string) => (type === DRESSING ? DRESSING_LOOKS : MEDIA_LOOKS)

const keep = <T extends object, K extends keyof T>(o: T | undefined, keys: K[]) => Object.fromEntries(keys.filter((k) => o?.[k] !== undefined).map((k) => [k, o![k]])) as unknown as Partial<T>
const some = <T extends object>(o: T): T | undefined => (Object.keys(o).length ? o : undefined)

/** Put a ready-made look on it: its sizes stay, and what's on it and by it. */
export function wearFitted(sym: PlanSymbol, look: FittedLook) {
  const set = <K extends 'joinery' | 'dressing' | 'media'>(key: K, value: PlanSymbol[K] | undefined) => void (value ? (sym[key] = value) : delete sym[key])
  set('joinery', some({ ...structuredClone(look.joinery) }))
  if (sym.type === DRESSING) {
    const was = sym.dressing
    const { mirror, ...rest } = look.dressing ?? {}
    // (Its place and size kept; without a mirror, it stays so.)
    const kept = was?.mirror ? keep(was.mirror, ['on', 'w', 'h', 'y']) : {}
    const glass = was?.mirror === false ? false : some({ ...kept, ...mirror })
    set('dressing', some({ ...keep(was, ['a', 'b', 'r', 'unitW']), ...rest, ...(was?.stool === false && { stool: false as const }), ...(glass !== undefined && { mirror: glass }) }))
    if (glass !== false && mirror?.light && mirror.light !== 'none') lit(sym)
    else delete sym.led
  } else {
    const { lights = [], ...rest } = look.media ?? {}
    set('media', some({ ...keep(sym.media, ['desk', 'tvDepth', 'run', 'cab', 'drawers', 'drawersW', 'pc', 'pcW', 'backH', 'chair', 'monitor', 'keyboard', 'lamp']), ...structuredClone(rest), ...(lights.length && lights.join() !== 'back' && { lights: [...lights] }) }))
    if (lights.length) lit(sym)
    else delete sym.led
  }
}

function lit(sym: PlanSymbol) {
  sym.led = true
  sym.light ??= { color: 'warm', brightness: 1 }
}

/** Which ready-made look it has on, if it's just as one leaves it. */
export function lookOfFitted(sym: PlanSymbol): string | undefined {
  const plain = (s: PlanSymbol) => JSON.stringify([s.led ?? false, sorted(s.joinery), sorted(s.dressing), sorted(s.media)])
  const now = plain(sym)
  return looksOf(sym.type).find((l) => {
    const s = structuredClone(sym)
    wearFitted(s, l)
    return plain(s) === now
  })?.id
}
const sorted = (o: unknown): unknown => (o && typeof o === 'object' && !Array.isArray(o) ? Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, sorted(v)])) : (o ?? null))
