import { describe, expect, it } from 'vitest'
import { newFloor, newRoom, newSymbol, rectPoints } from '@/model/project'
import type { Floor, Room } from '@/model/types'
import { openSides, wayThrough } from './doorways'

const box = (id: string, x: number, y: number, w: number, h: number, more: Partial<Room> = {}): Room => ({ ...newRoom(newFloor('Ground'), rectPoints(x, y, w, h), 10), id, ...more })
const plan = (...rooms: Room[]): Floor => ({ ...newFloor('Ground'), rooms })
const round = (p: { x: number; z: number }) => [+p.x.toFixed(2), +p.z.toFixed(2)]

describe('open sides', () => {
  it('are ways into each room across', () => {
    // A's right side is open, along B (from the top to 2 m down) and C (on to 4 m).
    const floor = plan(box('A', 0, 0, 400, 400, { openEdges: [1] }), box('B', 400, 0, 300, 200), box('C', 400, 200, 300, 200))
    const ways = openSides(floor, 0)
    // (Their outer walls run straight on past the open side, so it reaches a little into them.)
    expect(ways.map((w) => [w.rooms, round(w.a), round(w.b), w.side])).toEqual([
      [['A', 'B'], [4, -0.1], [4, 2], true],
      [['A', 'C'], [4, 2], [4, 4.1], true],
    ])
    expect(ways[0].top).toBeCloseTo(floor.height / 100)
  })

  it('end at a wall that stops there', () => {
    // B's narrower than the side: its walls meet A's own, which run across.
    const ways = openSides(plan(box('A', 0, 0, 400, 400, { openEdges: [1] }), box('B', 400, 100, 300, 200)), 0)
    const w = ways.find((x) => x.rooms.includes('B'))!
    expect([round(w.a), round(w.b)]).toEqual([[4, 1], [4, 3]])
  })

  it('open on nothing are a way outside', () => {
    expect(openSides(plan(box('A', 0, 0, 400, 400, { openEdges: [1] })), 0).map((w) => w.rooms)).toEqual([['A', null]])
  })
})

describe('doors and windows', () => {
  it('are ways outside in an outer wall, as high as they are', () => {
    const floor = plan(box('A', 0, 0, 400, 400))
    const win = { ...newSymbol('window', 200, 0), wall: { roomId: 'A', edge: 0, offset: 200 }, width: 128, height: 120, elevation: 90 }
    floor.symbols.push(win)
    const w = wayThrough(win, floor, 300)!
    expect(w.rooms).toContain('A')
    expect(w.rooms).toContain(null)
    expect(Math.hypot(w.a.x - w.b.x, w.a.z - w.b.z)).toBeCloseTo(1.2)
    expect(w.bottom).toBeCloseTo(3.9)
    expect(w.top).toBeCloseTo(5.1)
  })

  it('are no way through off the wall', () => {
    expect(wayThrough(newSymbol('window', 200, 200), plan(box('A', 0, 0, 400, 400)), 0)).toBeNull()
  })
})
