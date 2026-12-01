/** Wood slats round a door, laid out piece by piece and slat by slat, against numbers worked out by hand. */
import { describe, expect, it } from 'vitest'
import { doorSlats, slatsAlong } from './doors'
import { newFloor, newRoom, newSymbol, rectPoints } from './project'
import type { Floor, PlanSymbol } from './types'

/** A 300 × 200 cm room 250 cm high (walls 10 cm thick). */
function room(): Floor {
  const f = newFloor('Ground floor')
  f.height = 250
  f.rooms.push(newRoom(f, rectPoints(0, 0, 300, 200), 10))
  return f
}

/** An item on the room's first wall (along y = 0), its middle `offset` from the wall's start. */
const onWall = (f: Floor, type: string, offset: number, more: Partial<PlanSymbol> = {}): PlanSymbol => ({
  ...newSymbol(type, 0, 0),
  wall: { roomId: f.rooms[0].id, edge: 0, offset },
  ...more,
})

/** A 90 × 210 cm door, its frame 6 cm round it: 51 cm either side of its middle, 216 high. */
const door = (f: Floor, offset: number, slats: NonNullable<PlanSymbol['slats']>) => onWall(f, 'door', offset, { width: 90, height: 210, slats })

describe('slats over a whole wall', () => {
  it('go from one end of the wall to the other, round the door, and under and over a window', () => {
    const f = room()
    const d = door(f, 150, { width: 40, style: 'wall' })
    // A 60 cm window, its middle 110 cm along from the door's: its frame 1 cm round it, 79…141 across the door, from
    // 89 (its 90 cm sill) up to 211.
    f.symbols.push(d, onWall(f, 'window', 260, { width: 60 }))
    const [side] = doorSlats(d, f)
    expect([Math.min(...side.pieces.map((p) => p.x0)), Math.max(...side.pieces.map((p) => p.x1))]).toEqual([-150, 150])
    // Slats 3 cm wide on a 4.5 cm grid from the door's middle: beside it, from the floor up; over it, from its frame;
    // where the window is, under it and over it.
    const at = (x: number) =>
      slatsAlong(side)
        .filter((s) => Math.abs(s.x - x) < 0.01)
        .map(({ bottom, top }) => [bottom, top])
    expect(at(-90)).toEqual([[0, 250]])
    expect(at(0)).toEqual([[216, 250]])
    // The last over the door (48…51), the first beside it (52.5…55.5).
    expect([at(49.5), at(54)]).toEqual([[[216, 250]], [[0, 250]]])
    // The first under and over the window (79.5…82.5), the last (138…141), and the one past it (142.5…145.5).
    const window = [
      [0, 89],
      [211, 250],
    ]
    expect([at(76.5), at(81), at(139.5), at(144)]).toEqual([[[0, 250]], window, window, [[0, 250]]])
  })

  it('stop at a step in the ceiling', () => {
    const f = room()
    // A gypsum box 20 cm deep along the last 100 cm of the wall, coming down 30 cm.
    f.symbols.push({ ...newSymbol('gypsum-box', 250, 10), width: 100, depth: 20, height: 30 })
    const d = door(f, 100, { width: 40, style: 'wall' })
    f.symbols.push(d)
    const tops = doorSlats(d, f)[0].pieces.map((p) => [Math.round(p.x0), Math.round(p.x1), p.top])
    // Up to 250 from the wall's start (−100 across the door) to 100 under the box's end (200 along), and 220 under it.
    expect(tops.filter(([, , top]) => top === 220).map(([x0, x1]) => [x0, x1])).toEqual([[100, 200]])
    expect(tops.filter(([, , top]) => top === 250).every(([, x1]) => x1 <= 100)).toBe(true)
  })

  it('cover another door’s slats on that face of the wall, the first door’s if both cover all of it', () => {
    const f = room()
    const other = door(f, 60, { width: 40 })
    const whole = door(f, 200, { width: 40, style: 'wall' })
    f.symbols.push(other, whole)
    expect(doorSlats(other, f).map((s) => [s.covered, s.pieces.length])).toEqual([[true, 0]])
    expect(doorSlats(whole, f)[0].covered).toBe(false)
    // Both over the whole wall: the first one's.
    other.slats = { width: 40, style: 'wall' }
    expect(doorSlats(other, f)[0].covered).toBe(false)
    expect(doorSlats(whole, f).map((s) => [s.covered, s.pieces.length])).toEqual([[true, 0]])
  })
})
