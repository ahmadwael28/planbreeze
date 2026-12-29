/** The kitchen's units: a sink's bowls, a gas hob's burners, a fridge's dispenser, a pull-out; what's offered at which size. */
import { describe, expect, it } from 'vitest'
import { choosePullOut, resizeItem } from './choices'
import { bowlsOf, DISPENSER, dispenserAt, dispenserFits, fridgeDoors, frontKnobs, frontsFit, gasHob, hobDrawers, pullOutBuilt, sinkOpening, twoBowlsFit } from './kitchen'
import { newSymbol } from './project'
import { resized, sizeRule } from './sizes'
import { startsShut } from './symbols'
import type { PlanSymbol } from './types'

const item = (type: string, more: Partial<PlanSymbol> = {}): PlanSymbol => ({ ...newSymbol(type, 0, 0), ...more })

describe('a sink', () => {
  it('has two equal bowls and a divider in the width of one', () => {
    // 90 wide, 10 of worktop at each end: a 70 opening. (70 − 2.5) ÷ 2 = 33.75 each, their middles (33.75 + 2.5) ÷ 2 out.
    const s = item('kitchen-sink', { width: 90, bowls: 2 })
    expect(sinkOpening(90, 60)).toEqual({ width: 70, depth: 40, z: 2 })
    expect(bowlsOf(s)).toEqual([{ x: -18.125, width: 33.75 }, { x: 18.125, width: 33.75 }])
    // From the opening's end to the divider, and from there to its other end.
    expect(-18.125 - 33.75 / 2).toBe(-35)
    expect(-18.125 + 33.75 / 2).toBe(-1.25)
    // Wider than 92, an opening's 72 as it always was: 34.75 each.
    expect(bowlsOf({ ...s, width: 200 }).map((b) => b.width)).toEqual([34.75, 34.75])
    expect(bowlsOf(item('kitchen-sink', { width: 90 }))).toEqual([{ x: 0, width: 70 }])
  })

  it('has two only where each is 28 wide or more', () => {
    // 2 × 28 + 2.5 = 58.5, and 20 of worktop: 78.5. The usual 80 has two of 28.75.
    expect([60, 78, 78.5, 80, 90].map(twoBowlsFit)).toEqual([false, false, true, true, true])
    expect(bowlsOf(item('kitchen-sink', { bowls: 2 })).map((b) => b.width)).toEqual([28.75, 28.75])
    // Made narrower it has one, and two again when there's room.
    const s = item('kitchen-sink', { width: 90, bowls: 2 })
    resizeItem(s, { width: 60 })
    expect(bowlsOf(s)).toEqual([{ x: 0, width: 40 }])
    resizeItem(s, { width: 90 })
    expect(bowlsOf(s)).toHaveLength(2)
  })
})

describe('a gas hob', () => {
  it('has four burners, five from 75 wide', () => {
    expect([45, 60, 74, 75, 90, 120].map((w) => gasHob(w, 60, true).burners.length)).toEqual([4, 4, 4, 5, 5, 5])
    // Knobs on itself over drawers, one for each; over an oven on the front, with the oven's.
    expect(gasHob(90, 60, true).knobs).toHaveLength(5)
    expect(gasHob(90, 60, false).knobs).toEqual([])
    expect([frontKnobs({ width: 60, hob: 'gas' }), frontKnobs({ width: 90, hob: 'gas' }), frontKnobs({ width: 90 })]).toEqual([5, 6, 5])
  })

  it('has them where a 90 one’s are, on 86 × 51 of steel', () => {
    // Over drawers: 51 − 3 − 8 = 40 of grates, their middle 4 back; three 83 ÷ 3 = 27.67 wide, a burner 10 each side of that.
    const { width, depth, burners, grates, knobs } = gasHob(90, 60, true)
    expect([width, depth, grates.length, grates[0].depth]).toEqual([86, 51, 3, 40])
    expect(burners.map((b) => [+b.x.toFixed(2), b.z])).toEqual([[-27.67, -14], [-27.67, 6], [0, -4], [27.67, -14], [27.67, 6]])
    // 8 apart, 5 in from its front edge.
    expect(knobs.map((k) => [k.x, k.z])).toEqual([[-16, 20.5], [-8, 20.5], [0, 20.5], [8, 20.5], [16, 20.5]])
  })

  it('keeps its burners apart, on its grates and clear of its knobs, at any size it comes in', () => {
    const [w, d] = [sizeRule('stove', 'width')!, sizeRule('stove', 'depth')!]
    for (const width of [w.min, 60, 74, 75, 90, w.max])
      for (const deep of [d.min, 60, d.max])
        for (const drawers of [true, false]) {
          const hob = gasHob(width, deep, drawers)
          hob.burners.forEach((a, i) => {
            for (const b of hob.burners.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(a.r + b.r + 2.4)
            const g = hob.grates.find((x) => x.over.includes(a))!
            expect(Math.abs(a.x - g.x) + a.r).toBeLessThan(g.width / 2)
            expect(Math.abs(a.z - g.z) + a.r).toBeLessThan(g.depth / 2)
          })
          for (const g of hob.grates) expect(Math.abs(g.x) + g.width / 2).toBeLessThan(hob.width / 2)
          for (const k of hob.knobs) {
            expect(k.z - 2.3).toBeGreaterThan(hob.grates[0].z + hob.grates[0].depth / 2)
            expect(k.z + 2.3).toBeLessThan(hob.depth / 2)
            expect(Math.abs(k.x) + 2.3).toBeLessThan(hob.width / 2)
          }
        }
  })

  it('has two deep drawers and a shallow one under it', () => {
    // 90 high: 75 of front. 16 on top, 29.5 each of the others, 0.6 between them.
    expect(hobDrawers(75)).toEqual([{ y: 0, height: 28.9 }, { y: 29.5, height: 28.9 }, { y: 59, height: 16 }])
  })
})

describe('a fridge’s dispenser', () => {
  it('is in its left door, or its only one, 115 up', () => {
    expect(dispenserAt(item('fridge', { width: 91, dispenser: true }))).toEqual({ x: -22.75, y: 115 })
    expect(dispenserAt(item('fridge', { dispenser: true }))).toEqual({ x: 0, y: 115 })
    expect(dispenserAt(item('fridge'))).toBeNull()
  })

  it('needs one 160 high, and is clear of its handles and its door’s edges at any size', () => {
    expect([80, 159, 160, 180].map(dispenserFits)).toEqual([false, false, true, true])
    expect(dispenserAt(item('fridge', { height: 150, dispenser: true }))).toBeNull()
    for (const width of [50, 70, 82, 83, 91, 120])
      for (const height of [160, 180, 220]) {
        const at = dispenserAt(item('fridge', { width, height, dispenser: true }))!
        const doors = fridgeDoors(width, height)
        const [x0, x1] = [at.x - DISPENSER.width / 2, at.x + DISPENSER.width / 2]
        // (A handle's 2 thick.)
        for (const x of doors.handles) expect(x < x0 ? x0 - x : x - x1).toBeGreaterThan(3)
        expect(x0).toBeGreaterThan(-width / 2 + 3)
        expect(at.y - DISPENSER.height / 2).toBeGreaterThan(doors.bottom + 3)
        // Its display, and the maker's plate over it, 12 from the top.
        expect(at.y + DISPENSER.height / 2 + DISPENSER.display.over + DISPENSER.display.height).toBeLessThan(height - 12)
      }
  })
})

describe('a pull-out', () => {
  it('is 15 to 45 wide; cupboards, 30 or more', () => {
    expect(sizeRule('counter', 'width')).toMatchObject({ min: 30, max: 1000 })
    expect(sizeRule({ type: 'counter', pullOut: true }, 'width')).toMatchObject({ min: 15, max: 45 })
    expect([14, 19, 30, 45, 46].map(frontsFit)).toEqual([
      { pullOut: false, cupboards: false },
      { pullOut: true, cupboards: false },
      { pullOut: true, cupboards: true },
      { pullOut: true, cupboards: true },
      { pullOut: false, cupboards: true },
    ])
    expect(resized(item('counter', { pullOut: true }), { width: 19 }).width).toBe(19)
    expect(resized(item('counter'), { width: 19 }).width).toBe(30)
  })

  it('is a base unit, from the library or chosen for one', () => {
    expect(newSymbol('pull-out', 0, 0)).toMatchObject({ type: 'counter', width: 20, depth: 60, height: 90, pullOut: true })
    const s = item('counter', { width: 40 })
    choosePullOut(s, true)
    expect([s.pullOut, s.width]).toEqual([true, 40])
    resizeItem(s, { width: 19 })
    choosePullOut(s, false)
    expect('pullOut' in s).toBe(false)
    expect(s.width).toBe(30)
  })

  it('has shelves inside it, a handle that suits it, and starts pushed in', () => {
    // 19 × 60 × 90: a front 75 high from 10.5; inside, 19 − 2 × 1.6 = 15.8; three shelves 23 apart; out by 60 − 14.
    const p = pullOutBuilt(19, 60, 90)
    expect(p.front).toEqual({ y: 10.5, height: 75 })
    expect(p.inside.width).toBeCloseTo(15.8)
    expect(p.shelves).toEqual([14.5, 37.5, 60.5])
    expect([p.handle, p.out]).toEqual(['upright', 46])
    // On its rails, the baskets stay in the box when it's pushed in.
    expect(p.basket.from).toBeGreaterThan(p.inside.from)
    expect(p.basket.to).toBeLessThan(p.inside.to)
    // 80 high, 65 of front: two. From 30 wide, a handle across it.
    expect(pullOutBuilt(19, 60, 80).shelves).toHaveLength(2)
    expect([29, 30].map((w) => pullOutBuilt(w, 60, 90).handle)).toEqual(['upright', 'across'])
    expect(startsShut(item('counter', { pullOut: true }))).toBe(true)
  })
})
