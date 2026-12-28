import { pointInPolygon } from '@/model/geometry'
import { isOutdoor } from '@/model/project'
import type { Floor, Room } from '@/model/types'

/** Where water's used: these rooms' floors are tiled till they've a finish of their own. */
const WET = new Set(['toilet', 'washbasin', 'bath-vanity', 'bathtub', 'shower', 'shower-quadrant', 'shower-neo', 'counter', 'kitchen-sink', 'kitchen-corner', 'kitchen-island', 'stove', 'fridge', 'washing-machine', 'washer-cabinet'])

/**
 * What a floor with no finish chosen looks like: tiles where water's used and outdoors, else oak. (Its room's color is
 * for telling rooms apart on the plan.) Only how it's shown: the takeoff still has it with no finish.
 */
export function usualFloor(room: Room, floor: Floor): NonNullable<Room['floor']> {
  if (isOutdoor(room)) return { finish: 'porcelain', color: '#c6c5c1' }
  const wet = floor.symbols.some((s) => WET.has(s.type) && pointInPolygon(s, room.points))
  return wet ? { finish: 'porcelain', color: '#e5dbca' } : { finish: 'hdf', color: '#c9a27a' }
}
