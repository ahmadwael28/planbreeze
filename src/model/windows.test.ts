/** Windows that open: how many sashes, and which way they go. */
import { describe, expect, it } from 'vitest'
import { newSymbol } from './project'
import { frameOf, startsShut, SYMBOL_MAP, windowOpens, windowSashes } from './symbols'
import { resized } from './sizes'
import type { PlanSymbol } from './types'
import { canDivide, dividedPanes, hasPair, sashesIn, tiltOf, windowPanes, windowRail } from './windows'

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

describe('a hinged window’s sashes', () => {
  /** 120 × 120: 54 either side of its middle inside its 6 cm frame, 6 to 114 up. */
  const plain = (more: Partial<PlanSymbol> = {}) => window('window', 120, { height: 120, ...more })
  const across = (sym: PlanSymbol) => windowPanes(sym).map((p) => [p.x0, p.x1])

  it('have a post between them: 108 less 6, so 51 each', () => {
    expect(windowPanes(plain())).toEqual([
      { x0: -54, x1: -3, y0: 6, y1: 114, hinge: 'left' },
      { x0: 3, x1: 54, y0: 6, y1: 114, hinge: 'right' },
    ])
  })

  it('or close on each other, 54 each, one over the other', () => {
    expect(windowPanes(plain({ meet: true }))).toEqual([
      { x0: -54, x1: 0, y0: 6, y1: 114, hinge: 'left', meets: 'under' },
      { x0: 0, x1: 54, y0: 6, y1: 114, hinge: 'right', meets: 'over' },
    ])
  })

  it('keep a post where one’s hinged on it, or beside a fan', () => {
    // 300 wide: 288 inside, less the one post, is 94 each. The last two are both hinged at their right.
    expect(across(window('window', 300, { meet: true }))).toEqual([[-144, -50], [-50, 44], [50, 144]])
    expect(windowPanes(plain({ meet: true, fan: 'right' }))).toEqual([
      { x0: -54, x1: -3, y0: 6, y1: 114, hinge: 'left' },
      { x0: 3, x1: 54, y0: 6, y1: 114, fan: true },
    ])
    expect([hasPair(plain()), hasPair(plain({ fan: 'right' })), hasPair(window('window', 80)), hasPair(plain({ doors: 'sliding' }))]).toEqual([true, false, false, false])
  })

  it('close on each other over the rail of a divided one: 58 inside is 29 each', () => {
    expect(across(window('window', 70, { height: 70, divided: {}, meet: true })).slice(1)).toEqual([[-29, 0], [0, 29]])
  })

  it('turn into the room only if they’re set to', () => {
    expect(sashesIn(plain())).toEqual([])
    expect(sashesIn(plain({ swingIn: true })).map((p) => p.hinge)).toEqual(['left', 'right'])
    expect(sashesIn(plain({ swingIn: true, doors: 'sliding' }))).toEqual([])
    // (A divided one's: only those over its rail that open. The one under it tilts.)
    expect(sashesIn(window('window', 70, { height: 70, fan: 'left', divided: {}, swingIn: true })).map((p) => p.hinge)).toEqual(['right'])
  })
})

describe('a window divided in height', () => {
  /** The bathroom's: 70 × 70, the fan in its upper left pane. */
  const seventy = (more: Partial<PlanSymbol> = {}) => window('window', 70, { height: 70, fan: 'left', divided: {}, ...more })

  it('has a sash as wide as it under the rail, and the fan and a pane that opens over it', () => {
    // Its frame's 6 all round, so 58 inside. The 4 cm rail's middle is 35 up: 27 of sash under it, 27 over it, with a
    // 4 cm post between two panes of (58 − 4) / 2 = 27.
    expect(dividedPanes(seventy())).toEqual([
      { x0: -29, x1: 29, y0: 6, y1: 33, hinge: 'bottom' },
      { x0: -29, x1: -2, y0: 37, y1: 64, fan: true },
      { x0: 2, x1: 29, y0: 37, y1: 64, hinge: 'right' },
    ])
  })

  it('has its fan on the other side, or none, and its lower sash fixed', () => {
    expect(dividedPanes(seventy({ fan: 'right' })).map((p) => p.fan ?? p.hinge)).toEqual(['bottom', 'left', true])
    expect(dividedPanes(seventy({ fan: undefined })).map((p) => p.fan ?? p.hinge)).toEqual(['bottom', 'left', 'right'])
    expect(dividedPanes(seventy({ divided: { lower: 'fixed' } })).map((p) => p.fan ?? p.hinge)).toEqual([undefined, true, 'right'])
    // Too narrow for two over the rail (under 50): the fan has all of it, and only the sash under it opens.
    const narrow = seventy({ width: 45 })
    expect(dividedPanes(narrow).slice(1)).toEqual([{ x0: -16.5, x1: 16.5, y0: 37, y1: 64, fan: true }])
    expect([windowOpens(narrow), windowOpens({ ...narrow, divided: { lower: 'fixed' } })]).toEqual([true, false])
  })

  it('has one fixed pane over the rail, as wide as it’s inside, or beside the fan', () => {
    // 70 × 80, its rail's middle at 35: 6 to 33 under it, 37 to 74 over it, 29 either side of the middle.
    const eighty = (more: Partial<PlanSymbol> = {}) => window('window', 70, { height: 80, divided: { rail: 35, upper: 'fixed' }, ...more })
    const low = { x0: -29, x1: 29, y0: 6, y1: 33, hinge: 'bottom' }
    expect(dividedPanes(eighty())).toEqual([low, { x0: -29, x1: 29, y0: 37, y1: 74 }])
    // (A 4 cm post by the fan leaves (58 − 4) / 2 = 27 each.)
    expect(dividedPanes(eighty({ fan: 'left' }))).toEqual([low, { x0: -29, x1: -2, y0: 37, y1: 74, fan: true }, { x0: 2, x1: 29, y0: 37, y1: 74 }])
    // Without it, as ever: two that open.
    expect(dividedPanes(eighty({ divided: { rail: 35 } }))).toEqual([low, { x0: -29, x1: -2, y0: 37, y1: 74, hinge: 'left' }, { x0: 2, x1: 29, y0: 37, y1: 74, hinge: 'right' }])
    // How sashes at a side open is nothing to it.
    expect(dividedPanes(eighty({ meet: true, swingIn: true }))).toEqual(dividedPanes(eighty()))
    expect(dividedPanes(eighty({ meet: true, fan: 'left' }))).toEqual(dividedPanes(eighty({ fan: 'left' })))
    expect([hasPair(eighty()), sashesIn(eighty({ swingIn: true })).length]).toEqual([false, 0])
    expect([windowOpens(eighty()), windowOpens(eighty({ fan: 'left' })), windowOpens(eighty({ divided: { upper: 'fixed', lower: 'fixed' } }))]).toEqual([true, true, false])
  })

  it('has that one pane at any width it can be, whichever window it is', () => {
    for (const type of ['window', 'window-wide']) {
      for (const width of type === 'window' ? [40, 49, 50, 110, 180, 240] : [60, 110, 240]) {
        const over = dividedPanes(window(type, width, { height: 80, divided: { upper: 'fixed' } })).slice(1)
        expect(over).toEqual([{ x0: 6 - width / 2, x1: width / 2 - 6, y0: 42, y1: 74 }])
      }
    }
  })

  it('has its rail where it’s put, with 15 cm at least left inside the frame on both sides of it', () => {
    expect(windowRail(seventy({ divided: { rail: 30 } }))).toBe(30)
    // 6 of frame, 15 of pane and half the rail: from 23 up to 70 − 23 = 47.
    expect([5, 65].map((rail) => windowRail(seventy({ divided: { rail } })))).toEqual([23, 47])
  })

  it('tilts in 15° at its top, or less for a tall sash: 12 cm at most', () => {
    // 27 high: 27 × sin 15° = 6.99 into the room, 6 + 27 × cos 15° = 32.08 up.
    const low = tiltOf(seventy())!
    expect([low.angle, low.out, low.top]).toEqual([Math.PI / 12, 6.99, 32.08].map((v) => expect.closeTo(v, 2)))
    // 200 high: a sash of 100 − 2 − 6 = 92, which 15° would bring 23.8 in.
    expect(tiltOf(seventy({ height: 200 }))!.out).toBeCloseTo(12)
    expect(tiltOf(seventy({ divided: { lower: 'fixed' } }))).toBeNull()
    expect(tiltOf(window('window', 120))).toBeNull()
  })

  it('stays big enough for its panes, and only one that is can be divided', () => {
    expect(resized(seventy(), { width: 20, height: 30 })).toMatchObject({ width: 40, height: 50 })
    expect(resized(window('window', 70, { height: 70 }), { width: 30, height: 30 })).toMatchObject({ width: 30, height: 30 })
    expect([canDivide(window('window', 70, { height: 70 })), canDivide(window('window', 70, { height: 40 })), canDivide(window('window', 300))]).toEqual([true, false, false])
  })

  it('is a window like any other once placed, that starts shut and doesn’t slide', () => {
    const placed = newSymbol('window-divided', 0, 0)
    expect(placed).toMatchObject({ type: 'window', width: 70, height: 70, elevation: 140, frosted: true, fan: 'left', divided: {} })
    expect(startsShut(placed)).toBe(true)
    expect(windowSashes({ ...placed, doors: 'sliding' })).toEqual({ sliding: false, n: 2, fan: 0 })
  })
})
