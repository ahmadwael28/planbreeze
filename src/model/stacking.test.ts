/**
 * Upper cabinets as they're built: up to the ceiling, with another over them, or one alone up at the ceiling; under a
 * gypsum ceiling where there is.
 */
import { describe, expect, it } from 'vitest'
import { newFloor, newRoom, newSymbol, rectPoints } from './project'
import { heightsOf, upperCabinets } from './stacking'
import type { Floor, PlanSymbol } from './types'

/** A 300 × 200 cm kitchen 250 cm high, and an upper cabinet 100 wide, 35 deep and 70 tall on its first wall, hung at 145 cm. */
function kitchen(more: Partial<PlanSymbol> = {}): { f: Floor; cab: PlanSymbol } {
  const f = newFloor('Ground floor')
  f.height = 250
  f.rooms.push(newRoom(f, rectPoints(0, 0, 300, 200), 10))
  const cab = { ...newSymbol('wall-cabinet', 150, 17.5), width: 100, depth: 35, height: 70, elevation: 145, ...more }
  f.symbols.push(cab)
  return { f, cab }
}

/** Where each of its cabinets is, bottom to top: [from, to, whether it's the one at the ceiling]. */
const run = (cab: PlanSymbol, f: Floor) => upperCabinets(cab, f).map((c) => [c.y0, c.y1, c.top])

describe('an upper cabinet', () => {
  it('is as tall as it’s made, where it’s hung', () => {
    const { f, cab } = kitchen()
    expect(run(cab, f)).toEqual([[145, 215, false]])
  })

  it('up to the ceiling, goes from where it’s hung to just under it', () => {
    const { f, cab } = kitchen({ toCeiling: true })
    // 250 − 0.5.
    expect(run(cab, f)).toEqual([[145, 249.5, false]])
    expect(heightsOf(cab, f).top).toBe(249.5)
  })

  it('up to the ceiling, stops under a gypsum ceiling lowered along the wall it’s on', () => {
    const { f, cab } = kitchen({ toCeiling: true })
    // A tray ceiling 25 cm down in a band 20 cm wide along the walls: over its back, not its front.
    f.rooms[0].ceiling = { style: 'tray', drop: 25, band: 20 }
    expect(run(cab, f)).toEqual([[145, 224.5, false]])
  })

  it('up to the ceiling, stops under a gypsum box over any of it', () => {
    // A box 30 cm down, 10 cm wide, over the cabinet's right end (190…200 of its 100…200).
    const { f, cab } = kitchen({ toCeiling: true })
    f.symbols.push({ ...newSymbol('gypsum-box', 195, 20), width: 10, depth: 40, height: 30 })
    expect(run(cab, f)).toEqual([[145, 219.5, false]])
  })

  it('has another over it, from its top up to the ceiling (a gypsum one), if there’s room', () => {
    const { f, cab } = kitchen({ ceilingCabinet: 'over' })
    // Under a gypsum ceiling 10 cm down: 24.5 cm over it.
    f.rooms[0].ceiling = { style: 'flat', drop: 10, band: 0 }
    expect(run(cab, f)).toEqual([
      [145, 215, false],
      [215, 239.5, true],
    ])
    expect(heightsOf(cab, f)).toEqual({ top: 239.5, bottom: 145 })
    // One 20 cm down leaves 14.5 cm over it: too little for one.
    const low = kitchen({ ceilingCabinet: 'over' })
    low.f.rooms[0].ceiling = { style: 'flat', drop: 20, band: 0 }
    expect(run(low.cab, low.f)).toEqual([[145, 215, false]])
  })

  it('alone at the ceiling, hangs from it, as tall as it’s made', () => {
    const { f, cab } = kitchen({ ceilingCabinet: 'only', height: 40 })
    expect(run(cab, f)).toEqual([[209.5, 249.5, true]])
    expect(heightsOf(cab, f)).toEqual({ top: 249.5, bottom: 209.5 })
  })
})
