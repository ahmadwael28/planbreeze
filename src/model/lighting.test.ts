import { describe, expect, it } from 'vitest'
import { alongWalls, covePath, coveRuns, gapOf, LED_OFF, lightsOn, OTHER_LIGHTS } from './lighting'
import { newFloor, newRoom, newSymbol, rectPoints } from './project'
import type { Floor, PlanSymbol, Room } from './types'

const room = (id: string, x: number, more: Partial<Room> = {}): Room => ({ ...newRoom(newFloor('Ground'), rectPoints(x, 0, 400, 300), 10), id, ...more })
const at = (p: { x: number; y: number }) => [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10]

describe('what runs along the walls', () => {
  it('keeps off every wall', () => {
    expect(alongWalls(room('A', 0), 10).map(at)).toEqual([[10, 10], [390, 10], [390, 290], [10, 290]])
  })

  it('runs up to an open side, to go on in the next room', () => {
    // A's right side is open to B: nothing there to keep off.
    expect(alongWalls(room('A', 0, { openEdges: [1] }), 10).map(at)).toEqual([[10, 10], [400, 10], [400, 290], [10, 290]])
    // And B's takes it up from the same places.
    expect(alongWalls(room('B', 400, { openEdges: [3] }), 10).map(at)).toEqual([[400, 10], [790, 10], [790, 290], [400, 290]])
  })
})

describe('a hidden light in a gap', () => {
  const led = (more: Partial<PlanSymbol>): PlanSymbol => ({ ...newSymbol('cove-light', 0, 0), room: 'A', ...more })
  // 12 cm between the gypsum and the wall at the top.
  const A = room('A', 0, { ceiling: { style: 'flat', drop: 15 } as Room['ceiling'], hiddenGaps: [0] })
  const sym = led({ cove: { gap: 12 } as PlanSymbol['cove'] })

  it('is stuck to the gypsum, not hanging in the middle of the gap', () => {
    expect(gapOf(A, sym)).toBe(12)
    const { path, up } = covePath(A, sym)
    expect(up).toBe(false)
    // As far from the wall as the gap's wide, less the strip's own half.
    expect(path[0].y).toBeCloseTo(12 - LED_OFF)
    expect(coveRuns(A, sym).runs.every((r) => r.edge !== 0 || Math.abs(r.a.y - (12 - LED_OFF)) < 1e-6)).toBe(true)
  })

  it('is in none where it shines up into a cove', () => {
    expect(gapOf(room('A', 0, { ceiling: { style: 'cove', drop: 15 } as Room['ceiling'] }), sym)).toBe(0)
  })
})

describe('lights on', () => {
  const light = (id: string): PlanSymbol => ({ ...newSymbol('light', 100, 100), id })
  const floor: Floor = { ...newFloor('Ground'), rooms: [room('A', 0)], symbols: [light('x'), light('y'), light('z'), { ...newSymbol('switch', 0, 0), id: 's', controls: ['x'] }] }

  it('go by their switch, or by themselves with none', () => {
    expect(['x', 'y', 'z'].map(lightsOn(floor, {}))).toEqual([true, true, true])
    expect(['x', 'y', 'z'].map(lightsOn(floor, { s: false }))).toEqual([false, true, true])
    // One of those with no switch, off by itself.
    expect(['x', 'y', 'z'].map(lightsOn(floor, { y: false }))).toEqual([true, false, true])
  })

  it('with no switch go all together, but for those set by themselves', () => {
    expect(['x', 'y', 'z'].map(lightsOn(floor, { [OTHER_LIGHTS]: false }))).toEqual([true, false, false])
    expect(['x', 'y', 'z'].map(lightsOn(floor, { [OTHER_LIGHTS]: false, y: true }))).toEqual([true, true, false])
    // What it's set to by itself doesn't count for one with a switch.
    expect(lightsOn(floor, { x: true, s: false })('x')).toBe(false)
  })
})
