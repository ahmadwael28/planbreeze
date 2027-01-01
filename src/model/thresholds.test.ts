/** Floors in doorways: one layout running on through them from room to room, and the strips there are to cover a joint. */
import { describe, expect, it } from 'vitest'
import { connectedRooms, floorOrigin, floorOrigins, placeTiles } from './divide'
import { newFloor, newRoom, newSymbol, rectPoints } from './project'
import { METALS, metalOf } from './metals'
import { coverWide, oneFloor, sameThreshold, stripOf, thresholdMaterial } from './thresholds'
import type { Floor, PlanSymbol, Point, RoomFloor, Threshold } from './types'

const OAK: RoomFloor = { finish: 'parquet', color: '#c09466', pattern: 'herringbone', size: [9, 60] }
const TILE: RoomFloor = { finish: 'porcelain', color: '#c6c5c1', size: [60, 60], mix: [{ color: '#222222' }] }

/** Rooms 10 cm apart in a row: a hall (100 … 400, its top at 50), a living room (410 … 810, at 20) and a bedroom (820 … 1020, at 0). */
function home(floors: RoomFloor[], ...thresholds: (Threshold | undefined)[]): Floor {
  const f = newFloor('Ground floor')
  for (const pts of [rectPoints(100, 50, 300, 200), rectPoints(410, 20, 400, 300), rectPoints(820, 0, 200, 300)].slice(0, floors.length)) f.rooms.push(newRoom(f, pts, 10))
  f.rooms.forEach((r, i) => (r.floor = structuredClone(floors[i])))
  // Each with a door in its right wall, to the next.
  thresholds.forEach((threshold, i) => f.symbols.push({ ...newSymbol('door', 0, 0), wall: { roomId: f.rooms[i].id, edge: 1, offset: 100 }, width: 90, ...(threshold && { threshold }) } as PlanSymbol))
  return f
}
const starts = (f: Floor) => f.rooms.map((r) => floorOrigins(f).get(r.id)).map((p) => [p!.x, p!.y])

const HALL = [100, 50]
const LIVING = [410, 20]
/** The corner of the two together. */
const BOTH = [100, 20]

describe('where a floor’s layout starts', () => {
  it('is one corner for the same floor through a doorway with nothing over the joint', () => {
    expect(starts(home([OAK, OAK], { kind: 'floor' }))).toEqual([BOTH, BOTH])
    // It's as usual there, so it needn't be chosen.
    expect(starts(home([OAK, OAK], undefined))).toEqual([BOTH, BOTH])
    const f = home([OAK, OAK], { kind: 'floor' })
    expect(floorOrigin(f.rooms[1], f)).toEqual({ x: 100, y: 20 })
  })

  it('is each room’s own corner with no door between them', () => {
    expect(starts(home([OAK, OAK]))).toEqual([HALL, LIVING])
  })

  it('is each room’s own corner where the floors differ', () => {
    for (const other of [{ ...OAK, color: '#5b3a1e' }, { ...OAK, size: [12, 60] as [number, number] }, { ...OAK, pattern: 'chevron' as const }, { ...OAK, turned: true }, { ...OAK, parallel: true }, TILE]) {
      const f = home([OAK, other], { kind: 'floor' })
      expect(starts(f)).toEqual([HALL, LIVING])
      // So the joint between them is drawn.
      expect(oneFloor(f.rooms[0], f.rooms[1], f)).toBe(false)
    }
  })

  it('is each room’s own corner with a strip or a slab between them', () => {
    for (const kind of ['strip', 'cover', 'slab'] as const) expect(starts(home([OAK, OAK], { kind }))).toEqual([HALL, LIVING])
  })

  it('goes on through one doorway after another', () => {
    const f = home([OAK, OAK, OAK], { kind: 'floor' }, { kind: 'floor' })
    expect(starts(f)).toEqual([[100, 0], [100, 0], [100, 0]])
    f.symbols[1].threshold = { kind: 'slab' }
    expect(starts(f)).toEqual([BOTH, BOTH, [820, 0]])
  })

  it('goes on through open edges too, and the rooms open to each other stay as they were', () => {
    // A dining area open to the living room, its top at 10.
    const f = home([OAK, OAK], { kind: 'floor' })
    f.rooms.push({ ...newRoom(f, rectPoints(810, 10, 200, 310), 10), floor: TILE, openEdges: [3] })
    f.rooms[1].openEdges = [1]
    expect(starts(f)).toEqual([[100, 10], [100, 10], [100, 10]])
    // Moving rooms and the lights go by these: no doors in it.
    expect(connectedRooms(f.rooms[0], f.rooms)).toEqual([f.rooms[0]])
    expect(connectedRooms(f.rooms[1], f.rooms).map((r) => r.id)).toEqual([f.rooms[1].id, f.rooms[2].id])
    f.symbols = []
    expect(starts(f)).toEqual([HALL, [410, 10], [410, 10]])
  })

  describe('with tiles placed one by one', () => {
    const placed = { ...TILE, cells: { '0,0': 1, '3,2': 1 } }

    it('stays at the room’s own corner, and the floor through the door runs on from it', () => {
      expect(starts(home([TILE, placed], { kind: 'floor' }))).toEqual([LIVING, LIVING])
      expect(starts(home([placed, TILE], { kind: 'floor' }))).toEqual([HALL, HALL])
    })

    it('stays at each one’s own, placed in both', () => {
      expect(starts(home([placed, placed], { kind: 'floor' }))).toEqual([HALL, LIVING])
    })

    it('stays where it was as the first is placed, with the room, and goes back as the last is taken up', () => {
      const plain: RoomFloor = { ...TILE, mix: undefined }
      const f = home([plain, plain], { kind: 'floor' })
      const living = f.rooms[1]
      expect(starts(f)).toEqual([BOTH, BOTH])
      placeTiles(living, f, () => Object.assign(living.floor!, { mix: TILE.mix, cells: { '6,1': 1 } }))
      // 310 left of its own corner. (It's another floor than the hall's now.)
      expect(living.floor!.from).toEqual({ x: -310, y: 0 })
      expect(starts(f)).toEqual([HALL, BOTH])
      placeTiles(living, f, () => (living.floor!.cells!['7,1'] = 1))
      expect(starts(f)).toEqual([HALL, BOTH])
      living.points = living.points.map((p: Point) => ({ x: p.x + 50, y: p.y }))
      expect(starts(f)[1]).toEqual([150, 20])
      placeTiles(living, f, () => {
        delete living.floor!.cells
        delete living.floor!.mix
      })
      expect(living.floor).not.toHaveProperty('from')
    })

    it('leaves nothing said where it starts at its own corner anyway', () => {
      const f = home([TILE])
      placeTiles(f.rooms[0], f, () => (f.rooms[0].floor!.cells = { '1,1': 1 }))
      expect(f.rooms[0].floor).not.toHaveProperty('from')
    })
  })
})

describe('a metal strip', () => {
  it('over the tiles is 4 cm wide and 4 mm high, or a flat T profile 1.4 or 2.5 cm wide', () => {
    expect(stripOf({ kind: 'cover' })).toEqual({ wide: 4, proud: 0.4 })
    expect(stripOf({ kind: 'cover', width: 1.4 })).toEqual({ wide: 1.4, proud: 0.12 })
    expect(stripOf({ kind: 'cover', width: 2.5 })).toEqual({ wide: 2.5, proud: 0.12 })
    // Between them it's as it was.
    expect(stripOf({ kind: 'strip', metal: 'brass' })).toEqual({ wide: 1.2, proud: 0 })
  })

  it('comes in these metals, of steel unless another’s chosen', () => {
    expect(METALS.map((m) => m.id)).toEqual(['steel', 'steel-polished', 'aluminium', 'brass', 'champagne', 'rose-gold', 'bronze', 'black'])
    expect(metalOf(undefined).id).toBe('steel')
    expect(metalOf('champagne')).toMatchObject({ hex: '#c3a577', look: 'metal' })
    expect(metalOf('rose-gold')).toMatchObject({ hex: '#c48c78', look: 'metal' })
    expect(thresholdMaterial({ kind: 'cover', metal: 'rose-gold' })).toBe('Rose gold')
  })

  it('has its usual width left out', () => {
    expect(coverWide({ kind: 'cover', metal: 'brass' }, 2.5)).toEqual({ kind: 'cover', metal: 'brass', width: 2.5 })
    expect(coverWide({ kind: 'cover', metal: 'brass', width: 2.5 }, 4)).toStrictEqual({ kind: 'cover', metal: 'brass' })
  })

  it('is the same as another by its metal and width, whatever’s left out', () => {
    expect(sameThreshold({ kind: 'cover' }, { metal: 'steel', kind: 'cover' })).toBe(true)
    expect(sameThreshold({ kind: 'cover', width: 1.4, metal: 'brass' }, { kind: 'cover', metal: 'brass', width: 1.4 })).toBe(true)
    expect(sameThreshold({ kind: 'cover', width: 1.4 }, { kind: 'cover' })).toBe(false)
    expect(sameThreshold({ kind: 'cover' }, { kind: 'strip' })).toBe(false)
  })
})
