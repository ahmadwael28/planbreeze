/**
 * The floor in a doorway. A door, an opening or a window down to the floor stands in a gap in the wall, as deep as the
 * wall is, that's in neither room: their floors run on into it, each up to where the door shuts, with or without a metal
 * strip over the joint; or a slab lies across it (a marble threshold).
 */
import { finishOf } from './finishes'
import { metalOf } from './metals'
import { roomAcross, symbolPose } from './project'
import { SYMBOL_MAP, WORKTOPS } from './symbols'
import { wallFaces } from './doors'
import { inwardNormal, signedArea } from './geometry'
import type { Floor, PlanSymbol, Room, Threshold, ThresholdKind } from './types'
import { usualFloor } from './usualFloor'

export const THRESHOLDS: Record<ThresholdKind, { name: string; hint: string }> = {
  floor: { name: 'The floors meet', hint: 'Each room’s floor runs on into the doorway, up to where the door shuts: a plain joint there, nothing over it.' },
  slab: { name: 'Stone threshold', hint: 'A slab of marble, granite or wood across the doorway, as deep as the wall: level with the floors, or standing up a little (against water, or where one floor’s higher).' },
  strip: { name: 'Metal strip between the tiles', hint: 'A slim profile set in the joint, level with the tiles: only its edge shows.' },
  cover: { name: 'Metal strip over the tiles', hint: 'A flat bar fixed over the joint, on top of both floors: it hides cut edges, and can go on after the tiles.' },
}

/** How wide the metal that shows is, and how high it stands over the floors (cm). */
export const STRIPS: Record<'strip' | 'cover', { wide: number; proud: number }> = { strip: { wide: 1.2, proud: 0 }, cover: { wide: 4, proud: 0.4 } }

/** What a slab's of, unless another's chosen. */
export const THRESHOLD_STONE = 'carrara'

/** Whether there's a floor in it: a door, an opening or a window in a wall, down to the floor. */
export function hasThreshold(sym: PlanSymbol) {
  const def = SYMBOL_MAP.get(sym.type)
  return !!sym.wall && !!def?.wall && def.category === 'Doors & Windows' && (sym.elevation ?? def.sill ?? 0) < 1
}

/** A room's floor as it's seen: its finish, or what's usual there. */
export const floorSeen = (room: Room, floor: Floor) => room.floor ?? usualFloor(room, floor)

/** What tells one floor from another. */
function sameFloor(a: Room, b: Room, floor: Floor) {
  const of = (r: Room) => {
    const s = floorSeen(r, floor)
    const f = finishOf(s, 'floor')
    return JSON.stringify([s.finish, s.image ?? f.color, f.size, f.pattern, !!s.turned, s.mix])
  }
  return of(a) === of(b)
}

/** What's usual in a doorway: the floor going straight on through it where it's the same on both sides, else a marble threshold (and always at a door to the outside). */
export function usualThreshold(sym: PlanSymbol, floor: Floor): Threshold {
  const [mine, theirs] = wallFaces(sym, floor)
  return mine?.room && theirs?.room && sameFloor(mine.room, theirs.room, floor) ? { kind: 'floor' } : { kind: 'slab' }
}

export const thresholdOf = (sym: PlanSymbol, floor: Floor): Threshold => sym.threshold ?? usualThreshold(sym, floor)

/** The slab a threshold's cut from. */
export const thresholdStone = (th: Threshold) => WORKTOPS.find((w) => w.id === (th.top ?? THRESHOLD_STONE)) ?? WORKTOPS[0]

/** What a doorway's floor is, in short: a slab's stone, a strip's metal. */
export function thresholdMaterial(th: Threshold): string | undefined {
  if (th.kind === 'slab') return thresholdStone(th).name
  return th.kind === 'floor' ? undefined : metalOf(th.metal).name
}

/**
 * The two halves of a doorway's floor: which room's floor goes on into each (where there's no room, the other's), the room
 * it's in, and how far it reaches from the middle of the wall: right up to that room's own floor, however far apart the
 * two rooms are drawn.
 */
export function doorwaySides(sym: PlanSymbol, floor: Floor): { face: 1 | -1; room?: Room; floorOf: Room; reach: number }[] {
  const faces = wallFaces(sym, floor)
  const any = faces.find((f) => f.room)?.room
  if (!any) return []
  const pose = symbolPose(sym, floor.rooms)
  const half = (pose.wallThickness ?? sym.depth) / 2
  return faces.map(({ face, room }) => ({ face, room, floorOf: room ?? any, reach: face === 1 ? half : beyond(sym, floor, pose, half) }))
}

/** From the middle of a doorway's wall to the floor of the room on the other side (or the wall's face, with none there). */
function beyond(sym: PlanSymbol, floor: Floor, pose: { x: number; y: number }, half: number) {
  const home = floor.rooms.find((r) => r.id === sym.wall?.roomId)
  if (!home || !sym.wall) return half
  const pts = home.points
  const inward = inwardNormal(pts[sym.wall.edge], pts[(sym.wall.edge + 1) % pts.length], signedArea(pts))
  const across = roomAcross(home, { x: pose.x + inward.x * half, y: pose.y + inward.y * half }, inward, floor.rooms)
  return across ? across.gap - half : half
}

/** How deep a doorway's floor is: from one room's to the other's (cm). */
export const doorwayDepth = (sym: PlanSymbol, floor: Floor) => Math.max(0, doorwaySides(sym, floor).reduce((d, s) => d + s.reach, 0))
