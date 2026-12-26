import { describe, expect, it } from 'vitest'
import { newFloor, newRoom, newSymbol, rectPoints } from './project'
import { switchesByRoom, unswitchedLights } from './switches'
import type { Floor, PlanSymbol, Room } from './types'

const room = (id: string, name: string, x: number): Room => ({ ...newRoom(newFloor('Ground'), rectPoints(x, 0, 300, 300), 10), id, name })
const sw = (id: string, more: Partial<PlanSymbol>): PlanSymbol => ({ ...newSymbol('switch', 0, 0), id, ...more })
const floor = (...symbols: PlanSymbol[]): Floor => ({ ...newFloor('Ground'), rooms: [room('a', 'Reception', 0), room('b', 'Hallway', 310), room('c', 'Store', 620)], symbols })

describe('switches by room', () => {
  it('are under the room whose wall they are on, in the order of the rooms', () => {
    const list = switchesByRoom(
      floor(sw('1', { wall: { roomId: 'b', edge: 0, offset: 50 } }), sw('2', { wall: { roomId: 'a', edge: 0, offset: 50 } }), sw('3', { wall: { roomId: 'b', edge: 1, offset: 50 } })),
    )
    expect(list.map((g) => [g.room?.name, g.switches.map((s) => s.sym.id)])).toEqual([
      ['Reception', ['2']],
      ['Hallway', ['1', '3']],
    ])
    // Each still the one it is on the floor, as its wire's color goes by that.
    expect(list[1].switches.map((s) => s.n)).toEqual([0, 2])
  })

  it('off any wall are in the room they stand in, or in none', () => {
    const list = switchesByRoom(floor(sw('1', { wall: undefined, x: 700, y: 100 }), sw('2', { wall: undefined, x: 5000, y: 100 })))
    expect(list.map((g) => g.room?.id ?? null)).toEqual(['c', null])
  })

  it("don't say their room's name again", () => {
    const wall = { roomId: 'b', edge: 0, offset: 50 }
    const list = switchesByRoom(floor(sw('1', { wall, label: 'Hallway Cove' }), sw('2', { wall, label: 'Mirror' }), sw('3', { wall, label: 'Hallway' }), sw('4', { wall, label: '' })))
    expect(list[0].switches.map((s) => s.name)).toEqual(['Cove', 'Mirror', 'Hallway', undefined])
  })
})

describe('lights without a switch', () => {
  it('are those no switch has', () => {
    const lights = ['x', 'y'].map((id) => ({ ...newSymbol('light', 100, 100), id }))
    expect(unswitchedLights(floor(...lights, sw('1', { controls: ['x'] }))).map((l) => l.id)).toEqual(['y'])
  })
})
