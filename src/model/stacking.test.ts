/** How tall items are as they're built: an upper cabinet up to the ceiling, under a gypsum one where there is. */
import { describe, expect, it } from 'vitest'
import { newFloor, newRoom, newSymbol, rectPoints } from './project'
import { builtHeight, heightsOf } from './stacking'
import type { Floor, PlanSymbol } from './types'

/** A 300 × 200 cm kitchen 250 cm high, and an upper cabinet 100 wide and 35 deep on its first wall, hung at 145 cm. */
function kitchen(more: Partial<PlanSymbol> = {}): { f: Floor; cab: PlanSymbol } {
  const f = newFloor('Ground floor')
  f.height = 250
  f.rooms.push(newRoom(f, rectPoints(0, 0, 300, 200), 10))
  const cab = { ...newSymbol('wall-cabinet', 150, 17.5), width: 100, depth: 35, elevation: 145, toCeiling: true, ...more }
  f.symbols.push(cab)
  return { f, cab }
}

describe('an upper cabinet up to the ceiling', () => {
  it('goes from where it’s hung to just under the ceiling', () => {
    const { f, cab } = kitchen()
    // 250 − 0.5 − 145.
    expect(builtHeight(cab, f)).toBe(104.5)
    expect(heightsOf(cab, f).top).toBe(249.5)
    // Not up to the ceiling: as tall as it's made.
    expect(builtHeight({ ...cab, toCeiling: undefined }, f)).toBe(70)
  })

  it('stops under a gypsum ceiling lowered along the wall it’s on', () => {
    const { f, cab } = kitchen()
    // A tray ceiling 25 cm down in a band 20 cm wide along the walls: over its back, not its front.
    f.rooms[0].ceiling = { style: 'tray', drop: 25, band: 20 }
    expect(builtHeight(cab, f)).toBe(79.5)
  })

  it('stops under a gypsum box over any of it', () => {
    // A box 30 cm down, 10 cm wide, over the cabinet's right end (190…200 of its 100…200).
    const { f, cab } = kitchen()
    f.symbols.push({ ...newSymbol('gypsum-box', 195, 20), width: 10, depth: 40, height: 30 })
    expect(builtHeight(cab, f)).toBe(74.5)
  })
})
