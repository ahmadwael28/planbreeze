/** Windows that open: how many sashes, and which way they go. */
import { describe, expect, it } from 'vitest'
import { newSymbol } from './project'
import { frameOf, startsShut, SYMBOL_MAP, windowSashes } from './symbols'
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
