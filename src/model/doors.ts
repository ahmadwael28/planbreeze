/**
 * Wood slats round a door: on the wall beside it and over it, up to the ceiling, on one face of the wall or both (see
 * PlanSymbol.slats). The 3D view builds them (see buildScene) and the takeoff counts them in place of the wall's finish
 * there (see takeoff), from the same stretches.
 */
import { t } from '@/i18n'
import { FINISHES } from './finishes'
import { pointInPolygon, projectOnSegment } from './geometry'
import { ceilingHeightAt } from './lighting'
import { symbolPose } from './project'
import { frameOf as finishOf, NICHES, styleOf, SYMBOL_MAP } from './symbols'
import type { Floor, PlanSymbol, Room, Stuff, Units, WallSurface } from './types'
import { formatLength } from './units'

/** Doors that can have slats round them: not a barn door, which slides over the wall. */
export const SLATTED_DOORS = new Set(['door', 'door-double', 'door-sliding', 'door-alu', 'door-alu-double', 'door-alu-sliding'])

/** How thick the backing slats are fixed to is (cm): a dark felt, or a fluted panel's board. */
export const SLAT_BACKING = 0.6

/**
 * How a door's slats look: on a dark felt backing (acoustic panels, as they've always been); open battens, fixed to
 * the wall with it showing between them; fluted, half-round flutes side by side on a board; or wide slats, or fine ones,
 * on the felt.
 */
export type SlatLook = 'acoustic' | 'battens' | 'fluted' | 'wide' | 'fine'

/** Each look's slats (cm): how wide, the gap between them, how far they stand out; on a backing; rounded (flutes). */
export interface SlatSize {
  slat: number
  gap: number
  depth: number
  backing: boolean
  round: boolean
  /** No slats: one plain panel (see panelOver). */
  plain?: boolean
}
export const SLAT_LOOKS: Record<SlatLook, SlatSize> = {
  acoustic: { slat: 3, gap: 1.5, depth: 2, backing: true, round: false },
  battens: { slat: 4, gap: 3, depth: 2.5, backing: false, round: false },
  fluted: { slat: 2.5, gap: 0, depth: 1.25, backing: true, round: true },
  wide: { slat: 6, gap: 2, depth: 2, backing: true, round: false },
  fine: { slat: 1.6, gap: 1, depth: 1.4, backing: true, round: false },
}
/** A plain panel in place of the slats: as far out from the wall as they are, a dark line round it where its backing shows. */
const PLAIN_PANEL: SlatSize = { slat: 0, gap: 0, depth: 2, backing: true, round: false, plain: true }
/** How a door's slats look; or, over it, its panel. */
export const slatLook = (sym: PlanSymbol): SlatSize => (panelOver(sym) ? PLAIN_PANEL : SLAT_LOOKS[!sym.slats?.look || sym.slats.look === 'plain' ? 'acoustic' : sym.slats.look])

/** How far beside a door slats go when they're first put round it (cm). */
export const SLATS_BESIDE = 40

/**
 * How a door's slats go: round it (beside it and over it), only over it, only beside it (either side), or over the
 * whole wall it's in, round it and whatever else is in the wall.
 */
export type SlatStyle = 'round' | 'over' | 'beside' | 'wall'
export const slatStyle = (s: NonNullable<PlanSymbol['slats']>): SlatStyle => s.style ?? 'round'

/** A stretch of slats: from x0 to x1 across the door (its middle at 0), from `bottom` up to `top`. */
export interface SlatPiece {
  x0: number
  x1: number
  bottom: number
  top: number
}

/**
 * A door's frame gone on up to the ceiling on one face of its wall: from x0 to x1 across the door (its middle at 0), its
 * legs, its head over the door and its top under the ceiling each `wide`, the head from `head` up. The slats fill what's
 * between the head and the top.
 */
export interface FrameUp {
  x0: number
  x1: number
  wide: number
  head: number
  top: number
}

/** The slats round a door on one face of its wall. */
export interface SlatSide {
  /** Which face: 1 the room the door's in (its plan's +y), -1 the other. */
  face: 1 | -1
  /** The room on that side, and its wall there (none outside). */
  room?: Room
  edge?: number
  /**
   * Where they are: clear of the door and its frame, the wall's ends on that side and what else is in the wall; up to
   * the ceiling on that side (a gypsum one's, where there is).
   */
  pieces: SlatPiece[]
  /** The door's own frame, where it goes on up to the ceiling round them (see framedOver). */
  frame?: FrameUp
  /** Whether a door, window, opening or niche next to it in the wall stopped them short of where they'd go. */
  stopped: boolean
  /** Whether another door in the wall has slats over the whole of it on this face: these are those (none of its own). */
  covered: boolean
  /** The slats as a wall finish (for the takeoff). */
  surface: WallSurface
  /** How they look (see SLAT_LOOKS). */
  look: SlatSize
  /** What it's made of, where it's a plain panel over the door instead of slats: what the door is. */
  panel?: Stuff
}

/** Wooden doors, hinged: the ones made in a style (see DOOR_STYLES). */
export const WOOD_DOORS = new Set(['door', 'door-double'])

/**
 * How a wooden door's fitted, by its style: in a frame with architraves round it; flush to a slim frame, its leaf level
 * with it; or flush to the wall, frameless (its leaf painted like the wall, or integrated: clad like it).
 */
export type DoorFit = 'architrave' | 'frame' | 'wall'
export function doorFit(sym: PlanSymbol): DoorFit {
  if (!WOOD_DOORS.has(sym.type)) return 'architrave'
  const style = styleOf(sym)
  return style === 'flush-frame' ? 'frame' : style === 'flush-wall' || style === 'integrated' ? 'wall' : 'architrave'
}

/**
 * Which face of the wall a door flush to it is level with, as it's built: the side it opens into (1), or the other (-1)
 * where it's integrated and only that side has its slats, so it's level with them there.
 */
export function flushSide(sym: PlanSymbol): 1 | -1 {
  const swing = sym.flipY ? -1 : 1
  return doorFit(sym) === 'wall' && styleOf(sym) === 'integrated' && slatsOnFace(sym, -swing as 1 | -1) && !slatsOnFace(sym, swing) ? -1 : 1
}

/** A door flush to the wall: its leaf, 1 cm in from the sides of the opening, from 1 cm off the floor to 0.5 under its head. */
export const HIDDEN_LEAF = { side: 1, bottom: 1, top: 0.5 }

/** How much of a door flush to the wall its leaves cover (cm): across, and up. */
export const hiddenLeaf = (sym: PlanSymbol) => ({ w: sym.width - 2 * HIDDEN_LEAF.side, h: sym.height - HIDDEN_LEAF.bottom - HIDDEN_LEAF.top })

/**
 * How far a door's or window's frame comes round its opening on the wall (cm): a wooden door's architrave, or its slim
 * frame flush to it; none round one flush to the wall.
 */
export const frameRound = (sym: PlanSymbol) => (WOOD_DOORS.has(sym.type) ? { architrave: 6, frame: 1, wall: 0 }[doorFit(sym)] : 1)
const frameOf = frameRound

/** The color of a wooden door's frame: the door's own finish, unless it's been given another. */
export const doorCasing = (sym: PlanSymbol) => sym.casing ?? finishOf(sym)?.hex

/** How wide a wooden door's frame is, seen on the wall (cm): its architrave, or the slim one it's flush to. */
const FRAME_FACE = { architrave: 7, frame: 4, wall: 0 }

/**
 * Whether a door's frame goes on up to the ceiling round the slats over it: slats only over it and no wider than its
 * frame, on a wooden door that has one.
 */
export const framedOver = (sym: PlanSymbol) => !!sym.slats && slatStyle(sym.slats) === 'over' && sym.slats.width <= 0.5 && WOOD_DOORS.has(sym.type) && doorFit(sym) !== 'wall'

/** Whether a door can have a plain panel over it: a wooden one, in a finish of its own (one painted like the wall has none). */
export const canPanel = (sym: PlanSymbol) => WOOD_DOORS.has(sym.type) && styleOf(sym) !== 'flush-wall'

/** Whether there's a plain panel over a door, in its own finish, instead of slats: only over it, and only where it can be. */
export const panelOver = (sym: PlanSymbol) => sym.slats?.look === 'plain' && slatStyle(sym.slats) === 'over' && canPanel(sym)

/** The wooden doors' finishes that are wood (the others are painted). */
const DOOR_WOODS = new Set(['Light oak', 'Oak', 'Walnut'])

/** What a wooden door is made of: its finish, a wood or a paint. */
export const doorStuff = (sym: PlanSymbol): Stuff => {
  const f = finishOf(sym)
  return `${f && DOOR_WOODS.has(f.name) ? 'wood' : 'paint'}:${f?.hex ?? '#d6c3a5'}`
}

/** Which faces of its wall a door's slats are on: 1 its own room's, -1 the other. */
const facesOf = (s: NonNullable<PlanSymbol['slats']>): (1 | -1)[] => (s.side === 'both' ? [1, -1] : s.side === 'other' ? [-1] : [1])

/** A door's slats as a wall finish (for the takeoff): fluted, in their wood. */
export const slatSurface = (sym: PlanSymbol): WallSurface => {
  const look = slatLook(sym)
  return { finish: 'slats', color: sym.slats?.color ?? FINISHES.slats.colors[0].hex, size: [look.slat, look.gap] }
}

/** Whether a door has slats on that face of its wall (1 its own room's, -1 the other). */
export const slatsOnFace = (sym: PlanSymbol, face: 1 | -1) => !!sym.slats && SLATTED_DOORS.has(sym.type) && facesOf(sym.slats).includes(face)

/**
 * The two faces of a door's wall: the room on each side (none outside), and its wall there (the door's own, on its
 * side; the one in line with it, the other).
 */
export function wallFaces(sym: PlanSymbol, floor: Floor): { face: 1 | -1; room?: Room; edge?: number }[] {
  const home = floor.rooms.find((r) => r.id === sym.wall?.roomId)
  if (!home || !sym.wall) return []
  const pose = symbolPose(sym, floor.rooms)
  const t = pose.wallThickness ?? home.wallThickness
  const r = (pose.rotation * Math.PI) / 180
  const yAxis = { x: -Math.sin(r), y: Math.cos(r) }
  return ([1, -1] as const).map((face) => {
    if (face === 1) return { face, room: home, edge: sym.wall!.edge }
    const probe = { x: pose.x + yAxis.x * face * (t / 2 + 15), y: pose.y + yAxis.y * face * (t / 2 + 15) }
    const room = floor.rooms.find((x) => x.id !== home.id && pointInPolygon(probe, x.points))
    if (!room) return { face }
    let [best, edge] = [Infinity, -1]
    room.points.forEach((a, i) => {
      const gap = projectOnSegment(pose, a, room.points[(i + 1) % room.points.length]).dist
      if (gap < best) [best, edge] = [gap, i]
    })
    return best > t ? { face } : { face, room, edge }
  })
}

/** Something else in a door's wall: how far along the wall its middle is from the door's, and whether it faces the same way. */
interface InWall {
  o: PlanSymbol
  at: number
  same: 1 | -1
}

/**
 * What else is in a door's wall (its pose, `t` thick) and shows on its `face`: the other doors, windows and openings, and
 * niches cut into that face.
 */
export function inWall(sym: PlanSymbol, floor: Floor, pose: { x: number; y: number; rotation: number }, t: number, face: 1 | -1): InWall[] {
  const r = (pose.rotation * Math.PI) / 180
  const out: InWall[] = []
  for (const o of floor.symbols) {
    if (o.id === sym.id || !o.wall || !SYMBOL_MAP.get(o.type)?.wall) continue
    const p = symbolPose(o, floor.rooms)
    const turn = ((p.rotation - pose.rotation) * Math.PI) / 180
    // In the same wall: along it, its middle on the wall's centre line.
    if (Math.abs(Math.sin(turn)) > 0.02) continue
    const dx = p.x - pose.x
    const dy = p.y - pose.y
    if (Math.abs(-dx * Math.sin(r) + dy * Math.cos(r)) > t / 2 + 1) continue
    const same = Math.cos(turn) > 0 ? 1 : -1
    if (NICHES.has(o.type) && (o.flipY ? -1 : 1) * face * same <= 0) continue
    out.push({ o, at: dx * Math.cos(r) + dy * Math.sin(r), same })
  }
  return out
}

/** Whether a door's slats are on `face` of a wall it faces the `same` way in (1) or the other (-1). */
const slatsOn = (o: PlanSymbol, same: 1 | -1, face: 1 | -1) => !!o.slats && SLATTED_DOORS.has(o.type) && facesOf(o.slats).some((g) => g * same === face)

/**
 * Where slats on a door's `face`, `e` either side of its middle to its frame's edge and asked to go `reach` past it (only
 * over it, or not), would run into what else is in its wall (see inWall): across it (x, its middle at 0), on its left
 * (-1) or right. At their frames, where there's no wall to fix them to (hard). Where another door has slats on that face
 * too and the two would overlap, they meet: halfway along the overlap; or where one's only over its door, the other's,
 * coming down to the floor, go on to its frame.
 */
function stopsBeside(others: InWall[], face: 1 | -1, e: number, reach: number, over: boolean) {
  return others.map(({ o, at, same }) => {
    const side = at < 0 ? -1 : 1
    // The edge of its frame on this door's side, and how far from that edge this door's slats would go.
    const theirs = side * (at - side * (o.width / 2 + frameOf(o)))
    const ours = e + reach
    const slatted = slatsOn(o, same, face)
    const past = slatted ? Math.max(0, o.slats!.width) : 0
    if (slatted && ours > theirs - past) {
      const theirsOver = slatStyle(o.slats!) === 'over'
      const meet = over === theirsOver ? (Math.max(e, theirs - past) + Math.min(theirs, ours)) / 2 : theirsOver ? theirs : Math.max(e, theirs - past)
      return { at: side * meet, side, hard: false }
    }
    return { at: side * theirs, side, hard: true }
  })
}

/** Where the ceiling steps, from `lo` to `hi` along a wall (`at`: how high it is at x along it), to a quarter cm. */
function ceilingSteps(lo: number, hi: number, at: (x: number) => number): number[] {
  const out: number[] = []
  let [x, h] = [lo, at(lo)]
  while (x < hi) {
    const nx = Math.min(hi, x + 10)
    const nh = at(nx)
    if (Math.abs(nh - h) > 0.01) {
      let [a, b] = [x, nx]
      while (b - a > 0.25) {
        const m = (a + b) / 2
        if (Math.abs(at(m) - h) > 0.01) b = m
        else a = m
      }
      out.push((a + b) / 2)
    }
    ;[x, h] = [nx, nh]
  }
  return out
}

/**
 * Slats over a whole wall, from `lo` to `hi` along it, from the floor up to the ceiling (`ceilingAt`), round the holes
 * in it (the frames of the doors, windows, openings and niches in it): in upright pieces, as wide as they can be.
 */
function wholeWall(lo: number, hi: number, holes: { x0: number; x1: number; y0: number; y1: number }[], ceilingAt: (x: number) => number): SlatPiece[] {
  const xs = [lo, hi, ...holes.flatMap((h) => [h.x0, h.x1]), ...ceilingSteps(lo, hi, ceilingAt)].filter((x) => x >= lo && x <= hi).sort((a, b) => a - b)
  const pieces: SlatPiece[] = []
  const piece = (x0: number, x1: number, bottom: number, top: number) => {
    if (top - bottom <= 0.5) return
    const next = pieces.find((p) => Math.abs(p.x1 - x0) < 0.01 && Math.abs(p.bottom - bottom) < 0.01 && Math.abs(p.top - top) < 0.01)
    if (next) next.x1 = x1
    else pieces.push({ x0, x1, bottom, top })
  }
  for (let i = 0; i + 1 < xs.length; i++) {
    const [a, b] = [xs[i], xs[i + 1]]
    if (b - a <= 0.5) continue
    const mid = (a + b) / 2
    const top = ceilingAt(mid)
    let y = 0
    for (const h of holes.filter((h) => h.x0 < mid && h.x1 > mid).sort((p, q) => p.y0 - q.y0)) {
      if (h.y0 > y) piece(a, b, y, Math.min(h.y0, top))
      y = Math.max(y, h.y1)
    }
    piece(a, b, y, top)
  }
  return pieces.filter((p) => p.x1 - p.x0 > 0.5)
}

/**
 * The slats round a door, on each face of its wall it has them on, in its style: beside it as far as asked, up from the
 * floor; over it from its frame; over it and that far past it either side; or over the whole wall. Up to the ceiling
 * there (inside the door's own frame gone on up to it, where they're only over it: see framedOver), clear of its frame (a
 * wooden door's architrave, 6 cm round it), and stopping at the wall's ends on that side
 * and at the doors, windows and openings next to it, where there's no wall to fix them to; meeting another door's slats
 * halfway. Over the whole wall, round them all; on a face another door's slats cover the whole of, none of its own.
 */
export function doorSlats(sym: PlanSymbol, floor: Floor): SlatSide[] {
  const s = sym.slats
  if (!s || !sym.wall || !SLATTED_DOORS.has(sym.type)) return []
  const home = floor.rooms.find((r) => r.id === sym.wall!.roomId)
  if (!home) return []
  const pose = symbolPose(sym, floor.rooms)
  const t = pose.wallThickness ?? home.wallThickness
  const r = (pose.rotation * Math.PI) / 180
  const xAxis = { x: Math.cos(r), y: Math.sin(r) }
  const yAxis = { x: -Math.sin(r), y: Math.cos(r) }
  const e = sym.width / 2 + frameOf(sym)
  const doorTop = sym.height + frameOf(sym)
  const style = slatStyle(s)
  const faces = facesOf(s)
  const plain = panelOver(sym)
  const surface: WallSurface = plain ? { finish: 'slats', color: finishOf(sym)?.hex } : slatSurface(sym)
  return faces.map((face) => {
    // Just off that face of the wall: the room there, its ceiling, and its wall (the door's own, on its side).
    const probe = { x: pose.x + yAxis.x * face * (t / 2 + 15), y: pose.y + yAxis.y * face * (t / 2 + 15) }
    const room = face === 1 ? home : floor.rooms.find((x) => x.id !== home.id && pointInPolygon(probe, x.points))
    let edge: number | undefined = face === 1 ? sym.wall!.edge : undefined
    if (room && edge === undefined) {
      let best = Infinity
      room.points.forEach((a, i) => {
        const gap = projectOnSegment(pose, a, room.points[(i + 1) % room.points.length]).dist
        if (gap < best) [best, edge] = [gap, i]
      })
      if (best > t) edge = undefined
    }
    // As far beside it as asked, but no further than that wall goes (the door's own wall, outside).
    const wall = room && edge !== undefined ? room : home
    const we = room && edge !== undefined ? edge : sym.wall!.edge
    const a = wall.points[we]
    const b = wall.points[(we + 1) % wall.points.length]
    const along = (p: { x: number; y: number }) => (p.x - pose.x) * xAxis.x + (p.y - pose.y) * xAxis.y
    const [lo, hi] = [along(a), along(b)].sort((p, q) => p - q)
    const side = { face, room: room && edge !== undefined ? room : undefined, edge: room ? edge : undefined, surface, look: slatLook(sym), ...(plain && { panel: doorStuff(sym) }) }
    // What else is in that wall, and whether one of those doors has slats over the whole of it (the first one's, if
    // this one has too): this door's are those.
    const others = inWall(sym, floor, pose, t, face).filter(({ o, at }) => Math.abs(at - (lo + hi) / 2) < (hi - lo) / 2 + o.width / 2 + frameOf(o))
    const mine = floor.symbols.indexOf(sym)
    const whole = others.find(({ o, same }) => slatsOn(o, same, face) && slatStyle(o.slats!) === 'wall' && (style !== 'wall' || floor.symbols.indexOf(o) < mine))
    if (whole) return { ...side, pieces: [], stopped: false, covered: true }
    // How high the ceiling is just off that face, x along the wall.
    const ceilingAt = (x: number) => ceilingHeightAt(floor, { x: probe.x + xAxis.x * x, y: probe.y + xAxis.y * x })
    if (style === 'wall') {
      // From end to end, round the frames of what's in it: under a window and over it, over a door.
      const holes = [{ x0: -e, x1: e, y0: 0, y1: doorTop }]
      for (const { o, at } of others) {
        const f = frameOf(o)
        const sill = o.elevation ?? SYMBOL_MAP.get(o.type)?.sill ?? 0
        holes.push({ x0: at - o.width / 2 - f, x1: at + o.width / 2 + f, y0: Math.max(0, sill - f), y1: sill + o.height + f })
      }
      return { ...side, pieces: wholeWall(lo, hi, holes, ceilingAt), stopped: false, covered: false }
    }
    const beside = Math.max(0, s.width)
    // As far as asked, but not past the wall's ends, nor into what's next to it in the wall.
    const [x0, x1] = [Math.max(lo, -e - beside), Math.min(hi, e + beside)]
    let [from, to] = [x0, x1]
    let [hardFrom, hardTo] = [false, false]
    for (const stop of stopsBeside(others, face, e, beside, style === 'over')) {
      if (stop.side < 0 && stop.at > from) [from, hardFrom] = [stop.at, stop.hard]
      if (stop.side > 0 && stop.at < to) [to, hardTo] = [stop.at, stop.hard]
    }
    const top = Math.max(doorTop, ceilingAt(0))
    const pieces: SlatPiece[] = []
    // Only over it: inside its frame, which goes on up to the ceiling round them (where there's room for any).
    const wide = FRAME_FACE[doorFit(sym)]
    if (framedOver(sym) && top - wide - doorTop > 5) {
      const frame = { x0: -e, x1: e, wide, head: doorTop - wide, top }
      return { ...side, frame, pieces: [{ x0: wide - e, x1: e - wide, bottom: doorTop, top: top - wide }], stopped: false, covered: false }
    }
    const piece = (p: number, q: number, bottom: number) => {
      if (q - p > 0.5 && top - bottom > 0.5) pieces.push({ x0: p, x1: q, bottom, top })
    }
    if (style === 'over') piece(from, to, doorTop)
    else {
      piece(from, Math.min(-e, to), 0)
      if (style === 'round') piece(Math.max(from, -e), Math.min(to, e), doorTop)
      piece(Math.max(e, from), to, 0)
    }
    return { ...side, pieces, stopped: (hardFrom && from > x0 + 0.5) || (hardTo && to < x1 - 0.5), covered: false }
  })
}

/**
 * Where each slat goes on one face: its middle across the door, and from how low to how high it goes (in two, under a
 * window and over it). On a grid from the door's middle, so they're alike either side of it; only whole ones, where the
 * pieces are.
 */
export function slatsAlong(side: SlatSide): { x: number; bottom: number; top: number }[] {
  const { slat, gap, plain } = side.look
  const pitch = slat + gap
  if (!side.pieces.length || plain) return []
  const lo = Math.min(...side.pieces.map((p) => p.x0))
  const hi = Math.max(...side.pieces.map((p) => p.x1))
  const out: { x: number; bottom: number; top: number }[] = []
  for (let k = Math.ceil((lo + slat / 2) / pitch); k * pitch <= hi - slat / 2; k++) {
    const x = k * pitch
    const on = side.pieces.filter((p) => p.x1 > x - slat / 2 && p.x0 < x + slat / 2)
    // Up the slat, band by band: where the pieces cover the whole of its width.
    const ys = [...new Set(on.flatMap((p) => [p.bottom, p.top]))].sort((a, b) => a - b)
    let run: { x: number; bottom: number; top: number } | null = null
    for (let i = 0; i + 1 < ys.length; i++) {
      const m = (ys[i] + ys[i + 1]) / 2
      const covered = on.filter((p) => p.bottom < m && p.top > m).reduce((sum, p) => sum + Math.min(x + slat / 2, p.x1) - Math.max(x - slat / 2, p.x0), 0)
      if (covered < slat - 0.01) run = null
      else if (run) run.top = ys[i + 1]
      else out.push((run = { x, bottom: ys[i], top: ys[i + 1] }))
    }
  }
  return out
}

/** How thick a wall has to be for a pocket door's leaves to slide into it (cm): its cavity frame, plastered both sides. */
export const POCKET_WALL = 10

/** How far a pocket door's leaf goes into the wall: as far as it's wide (less the pull left in reach), and a few cm more. */
const pocketDepth = (sym: PlanSymbol) => (sym.leaves === 2 ? sym.width / 2 : sym.width) + 3

/**
 * Whether there's room in its wall for a pocket door's leaves to slide into: the wall's thick enough, and long enough
 * beside the opening (on its left, or right flipped; both, with two leaves), clear of the wall's ends and of the doors,
 * windows, openings and niches next to it. How much room there is (cm), on the side with least.
 */
export function pocketRoom(sym: PlanSymbol, floor: Floor): { thick: boolean; long: boolean; room: number; needs: number } {
  const home = floor.rooms.find((r) => r.id === sym.wall?.roomId)
  const needs = pocketDepth(sym)
  if (!home || !sym.wall) return { thick: true, long: true, room: needs, needs }
  const pose = symbolPose(sym, floor.rooms)
  const t = pose.wallThickness ?? home.wallThickness
  const r = (pose.rotation * Math.PI) / 180
  const along = (p: { x: number; y: number }) => (p.x - pose.x) * Math.cos(r) + (p.y - pose.y) * Math.sin(r)
  const a = home.points[sym.wall.edge]
  const b = home.points[(sym.wall.edge + 1) % home.points.length]
  const [lo, hi] = [along(a), along(b)].sort((p, q) => p - q)
  const others = [...inWall(sym, floor, pose, t, 1), ...inWall(sym, floor, pose, t, -1)]
  const free = (side: 1 | -1) => {
    let room = side < 0 ? -sym.width / 2 - lo : hi - sym.width / 2
    for (const { o, at } of others) if (side * at > 0) room = Math.min(room, side * at - o.width / 2 - frameOf(o) - sym.width / 2)
    return room
  }
  const sides: (1 | -1)[] = sym.leaves === 2 ? [-1, 1] : [sym.flipX ? 1 : -1]
  const room = Math.min(...sides.map(free))
  return { thick: t >= POCKET_WALL - 0.5, long: room >= needs - 0.5, room: Math.max(0, room), needs }
}

/** The room on the other face of a door's wall (none outside). */
export function roomBeyond(sym: PlanSymbol, floor: Floor): Room | undefined {
  if (!sym.wall) return undefined
  const pose = symbolPose(sym, floor.rooms)
  const r = (pose.rotation * Math.PI) / 180
  const t = pose.wallThickness ?? 10
  const probe = { x: pose.x + Math.sin(r) * (t / 2 + 15), y: pose.y - Math.cos(r) * (t / 2 + 15) }
  return floor.rooms.find((x) => x.id !== sym.wall!.roomId && pointInPolygon(probe, x.points))
}

/** What the two faces of a door's wall are called: by their rooms (outside, with none). */
export function slatSideNames(sym: PlanSymbol, floor: Floor) {
  const home = floor.rooms.find((r) => r.id === sym.wall?.roomId)
  const beyond = roomBeyond(sym, floor)
  return {
    home: t('{room} side', { room: home?.name ?? t('This room') }),
    other: beyond ? t('{room} side', { room: beyond.name }) : t('Outside'),
  }
}

/** A door's wood slats in a line: how they go, how far, which side, its wood (for its panel's summary). */
export function slatsSummary(sym: PlanSymbol, floor: Floor, units: Units) {
  const s = sym.slats
  if (!s) return t('None')
  const names = slatSideNames(sym, floor)
  const plain = panelOver(sym)
  const wood = plain ? finishOf(sym)?.name : FINISHES.slats.colors.find((c) => c.hex === (s.color ?? FINISHES.slats.colors[0].hex))?.name
  const style = slatStyle(s)
  const length = formatLength(s.width, units)
  return [
    { over: t('Over it'), beside: t('Either side'), round: t('Round it'), wall: t('Whole wall') }[style],
    plain ? t('Plain panel') : s.look && s.look !== 'plain' ? { battens: t('Open battens'), fluted: t('Fluted'), wide: t('Wide slats'), fine: t('Fine slats') }[s.look] : '',
    style === 'wall' ? '' : style !== 'over' ? t('{length} beside it', { length }) : s.width > 0.5 ? t('{length} past it', { length }) : '',
    s.side === 'both' ? t('Both sides') : s.side === 'other' ? names.other : names.home,
    wood ? t(wood) : t('Custom color'),
  ]
    .filter(Boolean)
    .join(' · ')
}
