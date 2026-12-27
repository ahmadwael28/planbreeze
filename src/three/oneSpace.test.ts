import { describe, expect, it } from 'vitest'
import type { Doorway } from './lamps'
import { besides, comesBeside } from './oneSpace'
import type { LitRoom } from './roomLight'

const room = (id: string, x: number, w = 400): LitRoom => ({ id, y0: 0, y1: 250, points: [{ x, y: 0 }, { x: x + w, y: 0 }, { x: x + w, y: 400 }, { x, y: 400 }] })
const side = (a: string, b: string, x: number, more: Partial<Doorway> = {}): Doorway => ({ rooms: [a, b], a: { x, z: 0 }, b: { x, z: 4 }, bottom: 0, top: 2.5, side: true, ...more })

describe('rooms that are one space', () => {
  it('have one of the two take the other’s light at the line, and only one', () => {
    const b = besides([room('A', 0), room('B', 400)], [side('A', 'B', 4)])
    expect(b.size).toBe(1)
    const [[id, of]] = b
    expect([id, of.to].sort()).toEqual(['A', 'B'])
    expect(of.lines).toHaveLength(1)
    expect(of.wide).toBeCloseTo(1.6)
  })

  it('know which side of the line each is on, however it was drawn', () => {
    for (const flip of [false, true]) {
      const d = side('A', 'B', 4, flip ? { a: { x: 4, z: 4 }, b: { x: 4, z: 0 } } : {})
      const [[id, { lines: [{ a, b }] }]] = besides([room('A', 0), room('B', 400)], [d])
      // The room's middle is on the left of the line (seen from above, y down the plan): the same side as the way it's turned for.
      const middle = { x: id === 'A' ? 2 : 6, z: 2 }
      expect((b.x - a.x) * (middle.z - a.z) - (b.z - a.z) * (middle.x - a.x)).toBeGreaterThan(0)
    }
  })

  it('pass it on along a row of them, each its own again before the next line', () => {
    // B is 1 m wide between A and C.
    const b = besides([room('A', 0), room('B', 400, 100), room('C', 500)], [side('A', 'B', 4), side('B', 'C', 5)])
    expect(b.size).toBe(2)
    for (const { to, wide } of b.values()) {
      expect(to).toBe('B')
      expect(wide).toBeLessThanOrEqual(1.6)
    }
  })

  it('mix their light in what comes near the line only', () => {
    // The line's at x 4, z 0 … 4; the light's back to the room's own 1.6 m in from it.
    const [[id, of]] = besides([room('A', 0), room('B', 400)], [side('A', 'B', 4)])
    const into = id === 'A' ? -1 : 1
    const box = (from: number, to: number, z0 = 1, z1 = 2) => {
      const [p, q] = [4 + into * from, 4 + into * to]
      return comesBeside(of, { x: Math.min(p, q), z: z0 }, { x: Math.max(p, q), z: z1 })
    }
    expect([box(0, 4), box(1.5, 3), box(1.7, 3)]).toEqual([true, true, false])
    // Something that reaches a little over the line does as well; what's far along it doesn't.
    expect([box(-1, -0.2), box(0, 1, 5.7, 7)]).toEqual([true, false])
  })

  it('are only those with no wall between: not through a door', () => {
    expect(besides([room('A', 0), room('B', 400)], [side('A', 'B', 4, { side: undefined })]).size).toBe(0)
    expect(besides([room('A', 0)], [{ ...side('A', 'B', 4), rooms: ['A', null] }]).size).toBe(0)
  })
})
