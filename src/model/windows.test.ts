/** Windows that open: how many sashes, and which way they go. */
import { describe, expect, it } from 'vitest'
import { newSymbol } from './project'
import { fanSize, frameOf, startsShut, SYMBOL_MAP, windowOpens, windowSashes } from './symbols'
import type { PlanSymbol } from './types'

const window = (type: string, width: number, more: Partial<PlanSymbol> = {}): PlanSymbol => ({ ...newSymbol(type, 0, 0), width, ...more })

describe('a window’s sashes', () => {
  it('are one or a pair on hinges, and about a meter each across a wide one', () => {
    expect([80, 120, 180, 300].map((w) => windowSashes(window('window', w)))).toEqual([1, 2, 2, 3].map((n) => ({ sliding: false, n })))
    // A double window is two, however narrow.
    expect(windowSashes(window('window-wide', 100)).n).toBe(2)
  })

  it('slide in twos, or fours across a wide one', () => {
    expect([80, 150, 300].map((w) => windowSashes(window('window', w, { doors: 'sliding' })))).toEqual([2, 2, 4].map((n) => ({ sliding: true, n })))
  })

  it('with a fan in one, have another beside it that opens, unless there’s no room for one', () => {
    expect(windowSashes(window('window', 80, { fan: 'right' }))).toEqual({ sliding: false, n: 2, fan: 1 })
    expect(windowSashes(window('window', 150, { fan: 'left', doors: 'sliding' }))).toEqual({ sliding: true, n: 2, fan: 0 })
    expect(windowSashes(window('window', 300, { fan: 'right' }))).toEqual({ sliding: false, n: 3, fan: 2 })
    const [small, wide] = [window('window', 40, { fan: 'left' }), window('window', 80, { fan: 'left' })]
    expect(windowSashes(small)).toEqual({ sliding: false, n: 1, fan: 0 })
    expect([windowOpens(small), windowOpens(wide), windowOpens(window('window', 40))]).toEqual([false, true, true])
    // 22 cm across, or as big as fits: 18 − 2 in a pane 18 wide.
    expect([fanSize(33, 47), fanSize(18, 40)]).toEqual([22, 16])
  })

  it('for a bathroom, are frosted, high up, with a fan: a window like any other once placed', () => {
    expect(newSymbol('window-bath', 0, 0)).toMatchObject({ type: 'window', width: 80, height: 60, elevation: 150, frosted: true, fan: 'right' })
  })

  it('are shut to begin with', () => {
    expect(startsShut(window('window', 120))).toBe(true)
    expect(startsShut(window('window-wide', 180, { doors: 'sliding' }))).toBe(true)
  })

  it('are the color they always were, unless they are given another', () => {
    const [white, other] = SYMBOL_MAP.get('window')!.frames!
    expect(frameOf(window('window', 120))).toBe(white)
    expect(white.name).toBe('White')
    expect(frameOf(window('window', 120, { frame: other.hex }))).toBe(other)
  })
})
