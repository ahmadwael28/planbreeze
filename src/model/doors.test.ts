/** Wood slats round a door, laid out piece by piece and slat by slat, against numbers worked out by hand. */
import { describe, expect, it } from 'vitest'
import { doorCasing, doorSlats, flushSide, panelOver, pocketRoom, slatsAlong } from './doors'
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

describe('a plain panel over a door', () => {
  const plain = { width: 0, style: 'over', look: 'plain' } as const

  it('fills its frame up to the ceiling in one piece, in the door’s own finish', () => {
    const f = room()
    const d = door(f, 150, { ...plain })
    f.symbols.push(d)
    const [side] = doorSlats(d, f)
    // Inside the frame: 102 − 2 × 7 = 88 across, from the top of its head, 216, up to 250 − 7 = 243.
    expect(side.pieces).toEqual([{ x0: -44, x1: 44, bottom: 216, top: 243 }])
    expect(slatsAlong(side)).toEqual([])
    expect(side.panel).toBe('wood:#d6c3a5')
    // Painted, it is too.
    expect(doorSlats({ ...d, frame: '#f4f3ef' }, f)[0].panel).toBe('paint:#f4f3ef')
  })

  it('is only over it, on a wooden door in a finish of its own', () => {
    const f = room()
    const d = door(f, 150, { ...plain })
    expect(panelOver(d)).toBe(true)
    expect(panelOver({ ...d, style: 'integrated' })).toBe(true)
    // Beside it, the slats it had; painted like the wall, or of aluminium, there's no finish to be in.
    expect(panelOver({ ...d, slats: { ...plain, style: 'beside' } })).toBe(false)
    expect(panelOver({ ...d, style: 'flush-wall' })).toBe(false)
    expect(panelOver({ ...d, type: 'door-alu' })).toBe(false)
    expect(doorSlats({ ...d, style: 'flush-wall' }, f)[0].look.slat).toBe(3)
  })
})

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

describe('a door flush to the wall', () => {
  it('is level with the side it opens into; integrated, with the side its slats are on', () => {
    const f = room()
    const hidden = (more: Partial<PlanSymbol>) => onWall(f, 'door', 150, { style: 'integrated', ...more })
    expect(flushSide(hidden({}))).toBe(1)
    expect(flushSide(hidden({ slats: { width: 40 } }))).toBe(1)
    // Slats only on the other side: level with them there; on both sides, with the side it opens into.
    expect(flushSide(hidden({ slats: { width: 40, side: 'other' } }))).toBe(-1)
    expect(flushSide(hidden({ slats: { width: 40, side: 'both' } }))).toBe(1)
    // Turned to open the other way, its slats on the side it opens into.
    expect(flushSide(hidden({ flipY: true, slats: { width: 40, side: 'other' } }))).toBe(1)
    // Painted like the wall, not integrated: the side it opens into.
    expect(flushSide(hidden({ style: 'flush-wall', slats: { width: 40, side: 'other' } }))).toBe(1)
  })
})

describe('a pocket door', () => {
  /** An 80 cm pocket door on the room's first wall (300 long), its middle `offset` along it. */
  const pocket = (f: Floor, offset: number, more: Partial<PlanSymbol> = {}) => onWall(f, 'door-pocket', offset, { width: 80, ...more })

  it('needs the wall beside it, on its left, as long as it is wide and a few cm more', () => {
    const f = room()
    // Its opening 110…190: 110 cm to the wall's start, of the 83 it needs.
    expect(pocketRoom(pocket(f, 150), f)).toEqual({ thick: true, long: true, room: 110, needs: 83 })
    // Near the wall's start, 20 cm; flipped, into the 200 cm on its right.
    expect(pocketRoom(pocket(f, 60), f)).toMatchObject({ long: false, room: 20 })
    expect(pocketRoom(pocket(f, 60, { flipX: true }), f)).toMatchObject({ long: true, room: 200 })
    // Two leaves, 43 each side.
    expect(pocketRoom(pocket(f, 150, { leaves: 2 }), f)).toMatchObject({ long: true, needs: 43 })
  })

  it('can’t slide into a window beside it, nor into a wall too thin for its cavity', () => {
    const f = room()
    const d = pocket(f, 150)
    // A 40 cm window, its middle 120 cm to the left, its frame 1 cm round it: 120 − 20 − 1 − 40 = 59 cm.
    f.symbols.push(d, onWall(f, 'window', 30, { width: 40 }))
    expect(pocketRoom(d, f)).toMatchObject({ long: false, room: 59 })
    const thin = newFloor('Ground floor')
    thin.rooms.push(newRoom(thin, rectPoints(0, 0, 300, 200), 8))
    expect(pocketRoom(pocket(thin, 150), thin).thick).toBe(false)
  })
})

describe('a wooden door’s frame', () => {
  it('is in the door’s own finish, whatever its style, unless it’s been given another', () => {
    const f = room()
    for (const style of ['panels', 'flush', 'glazed', 'flush-frame']) {
      expect(doorCasing(onWall(f, 'door', 150, { style, frame: '#6e4b33' }))).toBe('#6e4b33')
      expect(doorCasing(onWall(f, 'door', 150, { style, frame: '#6e4b33', casing: '#f5f5f4' }))).toBe('#f5f5f4')
    }
    // (Light oak, as doors are to start with.)
    expect(doorCasing(onWall(f, 'door', 150))).toBe('#d6c3a5')
  })

  it('goes on up to the ceiling round slats over it, a gypsum one’s where there is', () => {
    const f = room()
    const d = door(f, 150, { width: 0, style: 'over' })
    f.symbols.push(d)
    const at = () => {
      const [side] = doorSlats(d, f)
      return { frame: side.frame, pieces: side.pieces }
    }
    // Its architraves, 7 cm wide and 51 either side of its middle: its head 209…216, its top under the ceiling.
    expect(at()).toEqual({ frame: { x0: -51, x1: 51, wide: 7, head: 209, top: 250 }, pieces: [{ x0: -44, x1: 44, bottom: 216, top: 243 }] })
    // Asked to go past it, they're on the wall over it, and the frame's as it was.
    d.slats!.width = 20
    expect(at()).toEqual({ frame: undefined, pieces: [{ x0: -71, x1: 71, bottom: 216, top: 250 }] })
    // Under a ceiling with no room for any over it, neither.
    d.slats!.width = 0
    f.height = 225
    expect(at().frame).toBeUndefined()
  })
})

describe('door slats in their look', () => {
  it('are laid on a grid of their own width and gap from the door’s middle', () => {
    const f = room()
    const at = (look?: 'battens' | 'fluted' | 'wide') => {
      const d = door(f, 150, { width: 40, look })
      const [side] = doorSlats(d, f)
      return slatsAlong(side)
        .filter((s) => s.bottom === 0 && s.x < 0)
        .map((s) => s.x)
        .slice(-2)
    }
    // Beside it (51…91 cm from its middle, to its left): the last two whole ones nearest its frame.
    expect(at()).toEqual([-58.5, -54])
    expect(at('wide')).toEqual([-64, -56])
    expect(at('battens')).toEqual([-63, -56])
    // Flutes 2.5 cm, touching: the last at −52.5 ends at −51.25, clear of its frame at −51.
    expect(at('fluted')).toEqual([-55, -52.5])
  })
})
