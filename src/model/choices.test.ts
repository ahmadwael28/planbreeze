/** The choices that change more than one thing about an item, as the panel and the agents' tools both make them. */
import { describe, expect, it } from 'vitest'
import { freshSymbol } from '@/store/editor'
import { addDryer, chooseStyle, chooseTankBox, deepenTankBox, mountToilet, raiseLedge, resizeItem, setUpperKind, shapeMirror, shapeUpper, shapeWasherCabinet, TOILET_SIZES, upperKind, washerUnder } from './choices'
import type { PlanSymbol } from './types'

/** One facing south, its back at y = 0. */
const make = (type: string) => {
  const s = freshSymbol(type, { x: 100, y: 0 })
  s.y = s.depth / 2
  return s
}
const back = (s: PlanSymbol) => s.y - s.depth / 2

describe('choices', () => {
  it('resize what stands against a wall from its back', () => {
    const s = make('wardrobe')
    resizeItem(s, { depth: 70 })
    expect(s.depth).toBe(70)
    expect(back(s)).toBeCloseTo(0)
  })

  it('mount a toilet, with its box and without, its back on the wall', () => {
    const s = make('toilet')
    mountToilet(s, 'wall')
    // A box 20 deep, and a bowl of 54.
    expect([s.width, s.depth, s.mount]).toEqual([60, 74, 'wall'])
    expect(back(s)).toBeCloseTo(0)
    deepenTankBox(s, 30)
    expect([s.depth, s.tankDepth]).toEqual([84, 30])
    expect(raiseLedge(s, 1000)).toBeLessThan(1000)
    chooseTankBox(s, 'none')
    expect([s.width, s.depth]).toEqual(TOILET_SIZES.wall)
    mountToilet(s, 'back')
    expect(s.panOnFloor).toBe(true)
    mountToilet(s, 'floor')
    expect([s.width, s.depth, s.mount, s.tankBox, s.panOnFloor]).toEqual([...TOILET_SIZES.floor, undefined, undefined, undefined])
    expect(back(s)).toBeCloseTo(0)
  })

  it('make room for a washing machine and a dryer', () => {
    const c = make('washer-cabinet')
    shapeWasherCabinet(c, 'side')
    expect([c.style, c.width >= 130]).toEqual(['side', true])
    shapeWasherCabinet(c, 'column')
    expect([c.style, c.width]).toEqual([undefined, 70])
    c.height = 90
    addDryer(c, true)
    expect([c.dryer, c.height]).toEqual([true, 220])
    addDryer(c, false)
    expect('dryer' in c).toBe(false)

    const v = make('bath-vanity')
    washerUnder(v, 'left')
    expect(v.washer).toBe('left')
    expect(v.width).toBeGreaterThanOrEqual(120)
    expect(v.depth).toBeGreaterThanOrEqual(55)
    expect(back(v)).toBeCloseTo(0)
    washerUnder(v, 'none')
    expect('washer' in v).toBe(false)
  })

  it('change an upper cabinet’s run and shape, and back', () => {
    const s = make('wall-cabinet')
    const { height, depth } = s
    for (const kind of ['tall', 'both', 'top', 'upper'] as const) {
      setUpperKind(s, kind)
      expect(upperKind(s)).toBe(kind)
    }
    expect(s.height).toBe(height)
    shapeUpper(s, true)
    expect(s.corner).toBe(true)
    expect(back(s)).toBeCloseTo(0)
    shapeUpper(s, false)
    expect([!!s.corner, s.depth]).toEqual([false, depth])
  })

  it('make a round mirror as high as it’s wide', () => {
    const s = make('wall-mirror')
    shapeMirror(s, 'round')
    expect(s.width).toBe(s.height)
    shapeMirror(s, 'rect')
    expect(s.mirrorShape).toBeUndefined()
  })

  it('take on a style’s own size', () => {
    const s = make('range-hood')
    chooseStyle(s, 'mantel')
    expect(s.style).toBe('mantel')
  })
})
