/** Cabinets' shapes: an upper cabinet into a corner, and a washer cabinet up to the ceiling. */
import { describe, expect, it } from 'vitest'
import { setCorner, upperArm, washerCabinetHeight } from './cabinets'
import { newFloor, newRoom, newSymbol, rectPoints } from './project'
import { resized, sizeRule } from './sizes'
import { heightsOf } from './stacking'
import type { Floor, PlanSymbol } from './types'

/** A 300 × 200 cm room 250 cm high. */
function room(): Floor {
  const f = newFloor('Ground floor')
  f.height = 250
  f.rooms.push(newRoom(f, rectPoints(0, 0, 300, 200), 10))
  return f
}

describe('an upper cabinet into a corner', () => {
  it('is an L 65 cm along each wall, or as wide as it was, each side 35 deep', () => {
    const s: PlanSymbol = { ...newSymbol('wall-cabinet', 0, 0), width: 100, depth: 35 }
    setCorner(s, true, 35)
    expect([s.corner, s.width, s.depth]).toEqual([true, 100, 65])
    expect(upperArm(s.width, s.depth)).toBe(35)
    // Small, its sides 10 cm short of the other's end.
    expect(upperArm(50, 40)).toBe(30)
    setCorner(s, false, 35)
    expect([s.corner, s.width, s.depth]).toEqual([undefined, 100, 35])
  })

  it('can be as deep along the wall at its side as along the one at its back', () => {
    const corner = { ...newSymbol('wall-cabinet', 0, 0), corner: true }
    expect(sizeRule(corner, 'depth')).toMatchObject({ min: 50, max: 150 })
    expect(resized(corner, { depth: 90 }).depth).toBe(90)
    // Straight, as deep as an upper cabinet goes.
    expect(resized({ ...corner, corner: undefined }, { depth: 90 }).depth).toBe(45)
  })
})

describe('a washer cabinet up to the ceiling', () => {
  it('goes from the floor to just under the ceiling, a gypsum one where there is', () => {
    const f = room()
    const s: PlanSymbol = { ...newSymbol('washer-cabinet', 150, 32.5), toCeiling: true }
    f.symbols.push(s)
    expect(washerCabinetHeight(s, f)).toBe(249.5)
    expect(heightsOf(s, f).top).toBe(249.5)
    // As tall as it's made, otherwise.
    expect(washerCabinetHeight({ ...s, toCeiling: undefined }, f)).toBe(220)
    const g = room()
    g.rooms[0].ceiling = { style: 'flat', drop: 20, band: 0 }
    expect(washerCabinetHeight(s, g)).toBe(229.5)
  })
})
