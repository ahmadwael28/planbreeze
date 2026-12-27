/** Spotlights: their sizes from the hole they need, and what's left when something about one is changed. */
import { describe, expect, it } from 'vitest'
import { newFloor, newRoom, newSymbol, rectPoints } from './project'
import { fixSizes, resized, sizeRule } from './sizes'
import { area } from './geometry'
import { likeSpot, remade, sameSpot, SPOT_KINDS, spotBuilt, spotHoles, spotOf, spotSize } from './spots'
import type { SpotChange } from './spots'
import { SYMBOLS } from './symbols'
import type { PlanSymbol, Project } from './types'

const spot = (more: Partial<PlanSymbol> = {}, type = 'spot'): PlanSymbol => ({ ...newSymbol(type, 100, 100), ...more })
/** One with these changed, one after another. */
const made = (...to: SpotChange[]) => to.reduce<PlanSymbol>((s, c) => ({ ...s, ...remade(s, c) }), spot())

describe('spotlights', () => {
  it('are put in for a 7 cm hole, 9 cm across with their frame', () => {
    const s = spot()
    expect([s.width, s.depth, s.style, s.spot]).toEqual([9, 9, undefined, undefined])
    expect(spotOf(s)).toMatchObject({ kind: 'fixed', lamps: 1, shape: 'round', rim: 'standard', hole: 7 })
  })

  it('come in the sizes of their holes and frames', () => {
    // 7 cm and no frame; 7 cm and 3.5 mm round it.
    expect(made({ rim: 'none' }).width).toBe(7)
    expect(made({ rim: 'slim' }).width).toBe(7.7)
    // Two 7 cm holes, 1.5 cm between them, 1 cm round them: 17.5 × 9. Three: 26 × 9. Four in a square: 17.5 each way.
    expect(made({ lamps: 2 })).toMatchObject({ width: 17.5, depth: 9 })
    expect(made({ lamps: 3 })).toMatchObject({ width: 26, depth: 9 })
    expect(made({ lamps: 4 })).toMatchObject({ width: 17.5, depth: 17.5 })
    // Five cells in a 3 cm slot, 2.76 cm each: 13.8, and 0.7 round it.
    expect(made({ kind: 'linear' })).toMatchObject({ width: 15.2, depth: 4.4 })
  })

  it('keep their hole whatever else is changed', () => {
    const s = made({ hole: 9 }, { lamps: 3 }, { rim: 'none' }, { kind: 'deep' }, { shape: 'square' })
    expect(spotOf(s)).toMatchObject({ kind: 'deep', lamps: 3, shape: 'square', rim: 'none', hole: 9 })
    // And back to usual, nothing's left of it.
    const back = { ...s, ...remade(s, { kind: 'fixed', lamps: 1, shape: 'round', rim: 'standard', hole: 7 }) }
    expect([back.style, back.spot, back.width]).toEqual([undefined, undefined, 9])
  })

  it('take what a kind comes in', () => {
    // A linear one's slot is narrow, and it has cells: another kind again, it's a usual one.
    const linear = made({ lamps: 3 }, { kind: 'linear' })
    expect(spotOf(linear)).toMatchObject({ lamps: 5, hole: 3 })
    expect(spotOf({ ...linear, ...remade(linear, { kind: 'fixed' }) })).toMatchObject({ lamps: 1, hole: 7 })
    // One lamp only in a wall washer; a can under the ceiling is as tall as it's made, the others' housing isn't seen.
    expect(spotOf(made({ lamps: 4 }, { kind: 'washer' })).lamps).toBe(1)
    const can = made({ kind: 'surface' })
    expect(can.height).toBe(10)
    expect(made({ kind: 'surface' }, { kind: 'deep' }).height).toBe(8)
  })

  it('say the same back for every kind they come in', () => {
    for (const k of SPOT_KINDS)
      for (const lamps of k.lamps)
        for (const shape of k.shapes)
          for (const rim of k.rims)
            for (const hole of [...k.range, ...k.holes]) {
              const s = made({ kind: k.id, lamps, shape, rim, hole })
              expect(spotOf(s)).toMatchObject({ kind: k.id, lamps, shape, rim, hole })
              expect({ width: s.width, depth: s.depth }).toEqual(spotSize(spotOf(s)))
            }
  })

  it('stretch by their hole, to half a centimeter, within what they come in', () => {
    expect(resized(spot(), { width: 11.2 })).toMatchObject({ width: 11, depth: 11 })
    // A double, dragged longer: both its lamps grow. 21.5 is two 9 cm holes, 1.5 between and 2 for the frame.
    expect(resized(made({ lamps: 2 }), { width: 21.5 })).toMatchObject({ width: 21.5, depth: 11 })
    expect(resized(spot(), { width: 500 }).width).toBe(30)
    expect(sizeRule(spot(), 'height')?.fixed).toBe(true)
    expect(sizeRule(made({ kind: 'surface' }), 'height')?.fixed).toBe(false)
  })

  it('are put right when saved at a size that isn’t one', () => {
    const f = newFloor('Ground')
    const can = made({ kind: 'surface' }, { hole: 12 })
    f.symbols.push({ ...spot(), width: 11, depth: 20 }, { ...can, height: 25 })
    const [a, b] = fixSizes({ floors: [f] } as unknown as Project).floors[0].symbols
    expect([a.width, a.depth]).toEqual([11, 11])
    // (And a can stays as tall as it was made.)
    expect([b.width, b.height]).toEqual([12, 25])
  })

  it('need holes in the ceiling as big as they say', () => {
    const size = (s: PlanSymbol) => spotHoles(s).reduce((t, h) => t + area(h), 0)
    // A circle 7 cm across, near enough: 38.5 cm². Two of them. A square, 49.
    expect(size(made({}))).toBeGreaterThan(37.5)
    expect(size(made({}))).toBeLessThan(38.5)
    expect(spotHoles(made({ lamps: 2 }))).toHaveLength(2)
    expect(size(made({ shape: 'square' }))).toBeCloseTo(49, 0)
    // None for a can under the ceiling.
    expect(spotHoles(made({ kind: 'surface' }))).toHaveLength(0)
    // Turned a quarter, a double's holes are one over the other.
    const [a, b] = spotHoles({ ...made({ lamps: 2 }), rotation: 90 })
    expect(Math.abs(a[0].x - b[0].x)).toBeLessThan(0.01)
    expect(Math.abs(a[0].y - b[0].y)).toBeCloseTo(8.5, 5)
  })

  it('have every part inside their outline', () => {
    for (const k of SPOT_KINDS)
      for (const lamps of k.lamps)
        for (const rim of k.rims) {
          const b = spotBuilt(made({ kind: k.id, lamps, rim }))
          for (const { mouth, face } of b.lamps) {
            expect(Math.abs(mouth.x) + mouth.a).toBeLessThanOrEqual(b.whole.a + 0.01)
            expect(Math.abs(mouth.y) + mouth.b).toBeLessThanOrEqual(b.whole.b + 0.01)
            expect(face.a).toBeLessThan(mouth.a)
          }
        }
  })

  it('can be made like another, wherever they are and whatever way they point', () => {
    const f = newFloor('Ground')
    f.rooms.push(newRoom(f, rectPoints(0, 0, 400, 300), 10))
    const one = { ...made({ kind: 'deep', rim: 'none', lamps: 2 }), frame: '#1c1c1f' }
    const two: PlanSymbol = { ...spot(), x: 300, rotation: 45, light: { color: 'cool', brightness: 0.4 } }
    expect(sameSpot(one, two)).toBe(false)
    const now = { ...two, ...likeSpot(two, one) }
    expect(sameSpot(one, now)).toBe(true)
    expect(now).toMatchObject({ x: 300, rotation: 45, light: { color: 'cool', brightness: 0.4 }, width: 15.5, depth: 7 })
    // How far an adjustable one's tilted is its own.
    const [a, b] = [made({ kind: 'tilting', tilt: 10 }), made({ kind: 'tilting', tilt: 30 })]
    expect(sameSpot(a, b)).toBe(true)
    expect(spotOf({ ...b, ...likeSpot(b, a) }).tilt).toBe(30)
  })

  it('are in the library as they’re named', () => {
    const of = (type: string) => spotOf(newSymbol(type, 0, 0))
    expect(SYMBOLS.filter((d) => d.type.startsWith('spot'))).toHaveLength(6)
    expect(of('spot-frameless')).toMatchObject({ kind: 'deep', rim: 'none', hole: 7 })
    expect(of('spot-double').lamps).toBe(2)
    expect(of('spot-triple').lamps).toBe(3)
    expect(of('spot-linear')).toMatchObject({ kind: 'linear', lamps: 5 })
    expect(of('spot-surface')).toMatchObject({ kind: 'surface', hole: 8 })
    expect(newSymbol('spot-double', 0, 0).type).toBe('spot')
  })
})
