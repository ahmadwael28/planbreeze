/**
 * Skirting: what runs along the foot of the walls, between them and the floor. Each room has its own (Room.skirting), or
 * what's usual, the same as its floor: strips cut from its tiles, long boards in its wood, its microcement carried on up;
 * and round a carpet, a white board. The 3D view builds it (see three/trim) and the takeoff counts it, from the same
 * stretches.
 */
import { FINISHES, finishOf, startsAtFloor, wallSurfaceAt } from './finishes'
import { add, dist, dot, mul, signedArea, sub } from './geometry'
import { metalOf } from './metals'
import type { Metal } from './metals'
import { panelBuilt, panelPoint, panels } from './panelling'
import { houseRuns, isOutdoor } from './project'
import { railingPosts } from './railing'
import { pilasterFeet } from './surround'
import { WORKTOPS } from './symbols'
import type { Worktop } from './symbols'
import type { Floor, Point, Room, Skirting, SkirtingStyle, Surface } from './types'
import { usualFloor } from './usualFloor'
import { cutsFor, roomFaces, wallOpenings } from './walls'
import type { Opening } from './walls'

export const SKIRTINGS: Record<SkirtingStyle, { name: string; hint: string }> = {
  on: { name: 'On the wall', hint: 'A board or strips of tile fixed on the wall, standing out from it a little: the usual kind.' },
  level: { name: 'Hidden, level with the wall', hint: 'Set into the wall, its face level with the plaster, under a fine shadow line: nothing stands out, and furniture goes right up to the wall.' },
  gap: { name: 'Hidden, with a shadow gap', hint: 'No skirting to be seen: the wall stops just short of the floor, over a recessed metal profile, and seems to float.' },
  none: { name: 'None', hint: 'The wall comes straight down to the floor.' },
}

export const SKIRTING_WHITE = '#fafaf9'
/** The woods it comes in. */
export const SKIRTING_WOODS = FINISHES.hdf.colors
/** How high it usually is (cm); a shadow gap. */
export const SKIRTING_HEIGHT = 8
export const GAP_HEIGHT = 2
/** How long a board of it is, in the finish of a floor of planks (cm): they're sold like that, not cut from the planks. */
export const SKIRTING_BOARD = 240
/** How far a board stands out from the wall, and the shadow line over one that's level with it (cm). */
export const SKIRTING_THICK = 1.2
export const SHADOW_LINE = 1

/** A room's skirting with everything about it settled. */
export interface SkirtingLook {
  style: SkirtingStyle
  of: NonNullable<Skirting['of']>
  height: number
  /** Painted or wood: its color. */
  color?: string
  stone?: Worktop
  metal?: Metal
  /** Of the floor's own finish: laid along the wall in strips, or boards. */
  surface?: Surface
}

/**
 * The floor's finish along the foot of the wall: its tile, the long way along, one after another; or, of planks, boards
 * as high as the skirting (but in a photo of the plank, that's as big as it is).
 */
function strips(s: Surface, height: number): Surface {
  const f = finishOf(s, 'floor')
  const size: [number, number] | undefined = f.def.kind === 'plank' && !s.image ? [height, SKIRTING_BOARD] : f.size
  return { finish: s.finish, color: f.color, ...(s.gloss && { gloss: s.gloss }), ...(s.image && { image: s.image }), ...(size && { size, pattern: 'straight' as const }) }
}

/** What a room's skirting is: as chosen, or as usual (see the top of this file). */
export function skirtingOf(room: Room, floor: Floor): SkirtingLook {
  const s = room.skirting ?? {}
  const style = s.style ?? 'on'
  const under = room.floor ?? usualFloor(room, floor)
  const of = style === 'gap' ? 'metal' : (s.of ?? (under.finish === 'carpet' ? 'paint' : 'floor'))
  const height = s.height ?? (style === 'gap' ? GAP_HEIGHT : SKIRTING_HEIGHT)
  return {
    style,
    of,
    height,
    ...(of === 'floor' && { surface: strips(under, height) }),
    ...(of === 'paint' && { color: s.color ?? SKIRTING_WHITE }),
    ...(of === 'wood' && { color: s.color ?? SKIRTING_WOODS[0].hex }),
    ...(of === 'stone' && { stone: WORKTOPS.find((w) => w.id === s.top) ?? WORKTOPS[0] }),
    ...(of === 'metal' && { metal: metalOf(s.metal, style === 'gap' ? 'black' : 'steel') }),
  }
}

/** A stretch of it: from `a` to `b` along the foot of a wall that looks `inward`, into the room. */
export interface SkirtRun {
  a: Point
  b: Point
  inward: Point
  /** The room's wall it's on, and how far along it `a` and `b` are, from `from` (as laid: see WallFace). */
  edge: number
  from: Point
  dir: Point
  s1: number
  s2: number
  /** Whether the wall turns away from the room at `a`, and at `b`: a corner standing into it, for the two to meet round. */
  round: [boolean, boolean]
}

/** The stretches of a wall that panelling comes down to the floor in front of. */
const coveredBy = (floor: Floor) => {
  const list = panels(floor).flatMap((p) => {
    const b = panelBuilt(p, floor)
    const at = panelPoint(p, floor)
    return b.parts.flatMap((r) => r.pieces.filter((q) => q.y0 < 1).map((q) => ({ room: b.room?.id, a: at(q.x0, 0), b: at(q.x1, 0) })))
  })
  return (room: Room, a: Point, dir: Point, inward: Point) =>
    list
      .filter((c) => c.room === room.id && Math.abs(dot(sub(c.a, a), inward)) < 3 && Math.abs(dot(sub(c.b, a), inward)) < 3)
      .map((c) => [dot(sub(c.a, a), dir), dot(sub(c.b, a), dir)].sort((p, q) => p - q))
      .map(([s1, s2]) => ({ s1, s2 }))
}

/** The stretches of the building's wall that a balcony's own things stand against: its railing's posts, and the pilasters round its doors and windows. */
const stoodOn = (floor: Floor, room: Room) => {
  const feet = [...railingPosts(room, floor.rooms), ...pilasterFeet(floor, room).map((p) => [p.a, p.b])]
  return (a: Point, dir: Point, inward: Point) =>
    feet.flatMap((ring) => {
      const off = ring.map((p) => dot(sub(p, a), inward))
      if (Math.min(...off) > 1 || Math.max(...off) < -1) return []
      const along = ring.map((p) => dot(sub(p, a), dir))
      return [{ s1: Math.min(...along), s2: Math.max(...along) }]
    })
}

/** Where a room's skirting runs: along its walls but where they're tiled (or slatted) down to the floor, broken at doorways and panelling. On a balcony, along the building's. */
export function skirtingRuns(room: Room, floor: Floor, openings: Opening[] = wallOpenings(floor)): SkirtRun[] {
  const pts = room.points
  if (pts.length < 3) return []
  const sa = signedArea(pts)
  const corners = pts.filter((p, i) => {
    const u = sub(p, pts[(i - 1 + pts.length) % pts.length])
    const v = sub(pts[(i + 1) % pts.length], p)
    return (u.x * v.y - u.y * v.x) * sa < -1
  })
  const faces = isOutdoor(room)
    ? (startsAtFloor(room.outerWall) ? [] : houseRuns(room, floor.rooms)).map((r) => ({ edge: r.edge, a: r.a, dir: r.dir, inward: r.inward, s1: 0, s2: dist(r.a, r.b), t: r.t }))
    : roomFaces(room, floor.rooms).filter((f) => !startsAtFloor(wallSurfaceAt(room, f.edge)))
  const out: SkirtRun[] = []
  const covered = coveredBy(floor)
  const stood = isOutdoor(room) ? stoodOn(floor, room) : () => []
  for (const f of faces) {
    if (f.s2 - f.s1 < 5) continue
    const piece = (s1: number, s2: number) => {
      if (s2 - s1 < 2) return
      const [a, b] = [s1, s2].map((s) => add(f.a, mul(f.dir, s)))
      const turns = (p: Point) => corners.some((c) => dist(c, p) < 3)
      out.push({ a, b, inward: f.inward, edge: f.edge, from: f.a, dir: f.dir, s1, s2, round: [turns(a), turns(b)] })
    }
    let cur = f.s1
    // What it's broken at: doorways (windows don't reach the floor), panelling down to the floor, and what stands on a balcony's.
    const gaps = [...cutsFor(openings, f.a, f.dir, mul(f.inward, -1), f.t, f.s2).filter((c) => c.bottom <= 1), ...covered(room, f.a, f.dir, f.inward), ...stood(f.a, f.dir, f.inward)].sort((p, q) => p.s1 - q.s1)
    for (const c of gaps) {
      if (c.s1 >= f.s2) break
      piece(cur, c.s1)
      cur = Math.max(cur, c.s2)
    }
    piece(cur, f.s2)
  }
  return out
}

/** Whether a stretch, looked at from the room, runs left to right from `a` to `b`. */
export const leftToRight = (r: Pick<SkirtRun, 'dir' | 'inward'>) => dot({ x: -r.dir.y, y: r.dir.x }, r.inward) > 0
