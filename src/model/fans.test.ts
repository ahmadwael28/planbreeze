/** Extractor fans in windows, by hand-worked numbers: which fit, where they are, and what's round them. */
import { describe, expect, it } from 'vitest'
import { FAN_KINDS, fanBuilt, fanChanged, fanPane, fanSize, fanSizes, fanTooBig, slidesBy } from './fans'
import type { FanBuilt, Rect } from './fans'
import { upgrade } from './migrate'
import { newProject, newSymbol } from './project'
import { sizeRule } from './sizes'
import type { PlanSymbol } from './types'
import { slidingSashes, WINDOW_BAR, WINDOW_FRAME, windowPanes, windowRail } from './windows'

const window = (width: number, height: number, more: Partial<PlanSymbol> = {}): PlanSymbol => ({ ...newSymbol('window', 0, 0), width, height, fan: 'left', ...more })
const square = (size?: 15 | 20 | 25 | 30): Partial<PlanSymbol> => ({ fanOf: { kind: 'square', ...(size && { size }) } })
/** The bathroom's: divided, 70 × 70, its rail half way up. */
const seventy = (more: Partial<PlanSymbol> = {}) => window(70, 70, { divided: { rail: 35 }, ...more })

describe('the fan that fits', () => {
  it('is a 15, of either kind, over the rail of a 70 × 70 window', () => {
    // Its pane's 27 each way (58 inside, less a 4 cm post, in two), and 24 of glass shows inside the 1.5 cm bead.
    const pane = fanPane(seventy())!
    expect(pane).toMatchObject({ x0: -29, x1: -2, y0: 37, y1: 64, glass: { x0: -27.5, x1: -3.5, y0: 38.5, y1: 62.5 } })
    // 22.5 of ring in 24 of glass, 25 of face in 27; the next are 29 and 30.
    expect([fanSizes(seventy()), fanSizes(seventy(square()))]).toEqual([[15], [15]])
    expect(fanBuilt(seventy())).toMatchObject({ kind: 'round', size: 15, scale: 1, across: 22.5, through: 18.6, x: -15.5, y: 50.5 })
    expect(fanBuilt(seventy(square()))).toMatchObject({ kind: 'square', size: 15, scale: 1, across: 25, through: 19, x: -15.5 })
  })

  it('is the biggest that fits, up to 20, unless it’s asked to be another', () => {
    // 100 × 100: two panes of (88 − 6) / 2 = 41 by 88. 38 of glass takes the biggest ring, 38; 41 takes the biggest face, 40.
    expect([fanSizes(window(100, 100)), fanSizes(window(100, 100, square()))]).toEqual([[15, 20, 25, 30], [15, 20, 25, 30]])
    expect([fanSize(window(100, 100)), fanSize(window(100, 100, square())), fanSize(window(100, 100, square(30)))]).toEqual([20, 20, 30])
    expect(fanBuilt(window(100, 100, { fanOf: { size: 30 } }))).toMatchObject({ kind: 'round', size: 30, scale: 1, across: 38, through: 33.7 })
    expect(fanSize(window(100, 100, { fanOf: { size: 15 } }))).toBe(15)
    // Asked for one that doesn't fit, the biggest under it that does: 90 wide has panes of 36, 33 of it glass, just short
    // of a 25's ring; 91 has 33.5.
    expect(fanSize(window(90, 100, square(30)))).toBe(25)
    expect([90, 91].map((w) => fanSize(window(w, 100, { fanOf: { size: 30 } })))).toEqual([20, 25])
  })

  it('says how big a pane the next one up needs', () => {
    // The 70 × 70 one's pane is 27 each way: a 20's ring is 29, and 3 of bead round it; its face is 30, over the bead.
    expect(fanTooBig(seventy())).toEqual({ size: 20, need: 32, wide: 27, high: 27 })
    expect(fanTooBig(seventy(square()))).toEqual({ size: 20, need: 30, wide: 27, high: 27 })
    // 36 by 88: a 25's ring is 33.5, and 3. Where all of them fit, there's none.
    expect(fanTooBig(window(90, 100))).toEqual({ size: 25, need: 36.5, wide: 36, high: 88 })
    expect([fanTooBig(window(100, 100)), fanTooBig(window(100, 100, square())), fanTooBig(window(100, 100, { fan: undefined }))]).toEqual([null, null, null])
  })

  it('is drawn smaller where none does', () => {
    // 50 × 60: panes of (38 − 6) / 2 = 16, 13 of glass.
    const [round, face] = [fanBuilt(window(50, 60))!, fanBuilt(window(50, 60, square()))!]
    expect([fanSizes(window(50, 60)), fanSizes(window(50, 60, square()))]).toEqual([[], []])
    expect([round.size, round.across, face.size, face.across]).toEqual([15, expect.closeTo(13), 15, expect.closeTo(16)])
    expect(round.scale).toBeCloseTo(13 / 22.5)
  })

  it('keeps only what isn’t as usual', () => {
    const w = window(100, 100)
    expect([fanChanged(w, { size: 20 }), fanChanged(w, { size: 15 }), fanChanged(w, { kind: 'square' })]).toEqual([undefined, { size: 15 }, { kind: 'square' }])
    const big = window(100, 100, square(30))
    expect([fanChanged(big, { size: 20 }), fanChanged(big, { kind: 'round' })]).toEqual([{ kind: 'square' }, { size: 30 }])
    expect(fanChanged(window(100, 100, { fanOf: { size: 15 } }), { kind: 'square' })).toEqual({ kind: 'square', size: 15 })
  })

  it('is round, on the same side, in a plan from before there were two', () => {
    const p = newProject()
    p.floors[0].symbols.push(newSymbol('window-bath', 100, 100), { ...newSymbol('window-divided', 300, 100), id: 'd' })
    const saved = JSON.parse(JSON.stringify(p)) as typeof p
    const [bath, divided] = upgrade(saved).floors[0].symbols
    expect([bath.fan, bath.fanOf, divided.fan, divided.fanOf]).toEqual(['right', undefined, 'left', undefined])
    expect([fanBuilt(bath)!.kind, fanBuilt(divided)!.kind]).toEqual(['round', 'round'])
    expect([Math.sign(fanBuilt(bath)!.x), Math.sign(fanBuilt(divided)!.x)]).toEqual([1, -1])
  })
})

describe('where a fan is', () => {
  it('stands out of the glass, or of what it’s screwed to', () => {
    // The glass's 0.8 thick, in the middle of the wall: 4.5 in from its face, 7.5 out from its back.
    const round = fanBuilt(seventy())!
    expect([round.inside, round.outside]).toEqual([expect.closeTo(4.9), expect.closeTo(-7.9)])
    // The bead's face is 2.4 in from the middle: 4 on in, 6.5 out.
    const face = fanBuilt(seventy(square()))!
    expect([face.inside, face.outside]).toEqual([expect.closeTo(6.4), expect.closeTo(-4.1)])
  })

  it('is near the top of a tall pane', () => {
    // 80 × 150: panes of 31 by 138, 6 to 144 up; 28 of glass, up to 142.5. The ring's 8 under that: 142.5 − 8 − 11.25.
    expect(fanBuilt(window(80, 150))!.y).toBeCloseTo(123.25)
    // A 20's face, 30, half a cm under the frame.
    expect(fanBuilt(window(80, 150, square()))!.y).toBeCloseTo(144 - 0.5 - 15)
  })

  it('is held by a bar where there’s glass past it, and closed up to the frame where there isn’t', () => {
    // That one: its face is half a cm from the frame beside it and over it. Under it, a bar across from its body (24, so
    // from 128.5 − 12 = 116.5) to 1 past its face (128.5 − 15 − 1 = 112.5), and glass from there down.
    const { bars, glass } = fanBuilt(window(80, 150, square()))!
    expect(glass).toEqual([{ x0: -32.5, x1: -4.5, y0: 7.5, y1: 112.5 }])
    expect(bars).toEqual([
      { x0: -32.5, x1: -4.5, y0: 112.5, y1: 116.5 },
      { x0: -32.5, x1: -4.5, y0: 140.5, y1: 142.5 },
      { x0: -32.5, x1: -30.5, y0: 116.5, y1: 140.5 },
      { x0: -6.5, x1: -4.5, y0: 116.5, y1: 140.5 },
    ])
    // All closed, in the 27 of the divided one: no glass at all.
    expect(fanBuilt(seventy(square()))!.glass).toEqual([])
    // Wide and tall: glass under it and on both sides.
    expect(fanBuilt(window(200, 150, square()))!.glass).toHaveLength(3)
  })
})

/** What of a window isn't its panes: its frame, rail and posts (a sliding one's frame, and the other sashes). */
function solid(sym: PlanSymbol): Rect[] {
  const half = sym.width / 2
  const f = sym.doors === 'sliding' && !sym.divided ? 4.5 : WINDOW_FRAME
  const frame = [
    { x0: -half, x1: f - half, y0: 0, y1: sym.height },
    { x0: half - f, x1: half, y0: 0, y1: sym.height },
    { x0: -half, x1: half, y0: 0, y1: f },
    { x0: -half, x1: half, y0: sym.height - f, y1: sym.height },
  ]
  const panes = windowPanes(sym)
  const over = sym.divided ? panes.slice(1) : panes
  const posts = over.slice(1).map((p, i) => ({ x0: over[i].x1, x1: p.x0, y0: p.y0, y1: p.y1 }))
  const rail = sym.divided ? [{ x0: -half, x1: half, y0: windowRail(sym) - WINDOW_BAR / 2, y1: windowRail(sym) + WINDOW_BAR / 2 }] : []
  const slid = slidingSashes(sym).flatMap((s) => (s.runs ? [{ x0: s.x0, x1: s.x1, y0: f, y1: sym.height - f }] : []))
  return [...frame, ...posts, ...rail, ...slid]
}
const HAIR = 1e-6
const overlap = (a: Rect, b: Rect) => a.x0 < b.x1 - HAIR && b.x0 < a.x1 - HAIR && a.y0 < b.y1 - HAIR && b.y0 < a.y1 - HAIR
const boxOf = (f: FanBuilt): Rect => ({ x0: f.x - f.across / 2, x1: f.x + f.across / 2, y0: f.y - f.across / 2, y1: f.y + f.across / 2 })
const area = (r: Rect) => (r.x1 - r.x0) * (r.y1 - r.y0)

describe('a fan in any window that can have one', () => {
  const windows: PlanSymbol[] = []
  for (const type of ['window', 'window-wide', 'window-divided']) {
    const [w, h] = (['width', 'height'] as const).map((dim) => sizeRule(type, dim)!)
    for (const width of [w.min, 45, 50, 70, 100, 150, 240, w.max]) {
      for (const height of [h.min, 60, 100, h.max]) {
        if (width < w.min || width > w.max) continue
        const kinds: Partial<PlanSymbol>[] = type === 'window-divided' ? [{ divided: {} }, { divided: { upper: 'fixed' } }, { divided: { rail: 10 } }, { divided: { rail: 290, lower: 'fixed' } }] : [{}, { doors: 'sliding' }, { meet: true }]
        for (const more of kinds) for (const fan of ['left', 'right'] as const) windows.push({ ...newSymbol(type === 'window-divided' ? 'window' : type, 0, 0), width, height, fan, ...more })
      }
    }
  }

  it('never overlaps its frame, rail, posts or another sash, whatever its kind and size', () => {
    expect(windows.length).toBeGreaterThan(300)
    for (const win of windows) {
      for (const { id, sizes } of FAN_KINDS) {
        for (const size of [undefined, ...sizes.map((s) => s.size)]) {
          const sym: PlanSymbol = { ...win, fanOf: { ...(id === 'square' && { kind: 'square' }), ...(size && { size }) } }
          const fan = fanBuilt(sym)!
          const at = `${sym.width} × ${sym.height} ${sym.doors ?? ''} ${JSON.stringify(sym.divided)} ${id} ${size}`
          expect(fan.across, at).toBeGreaterThan(0)
          expect(solid(sym).filter((r) => overlap(r, boxOf(fan))), at).toEqual([])
          // On its own side, with some more of the pane or none: glass, bars and its opening are all there is in it.
          const { glass, bars, pane } = fan
          const all = [...glass, ...bars].reduce((n, r) => n + area(r), 0) + (id === 'square' ? fan.through ** 2 : 0)
          expect(all, at).toBeCloseTo(area(pane.glass), 3)
          expect(glass.flatMap((g) => bars.filter((b) => overlap(g, b))), at).toEqual([])
        }
      }
    }
  })

  it('is never run into by a sash that slides', () => {
    const sliding = windows.filter((w) => w.doors === 'sliding')
    expect(sliding.length).toBeGreaterThan(50)
    for (const win of sliding) {
      for (const fanOf of [undefined, { size: 30 as const }, { kind: 'square' as const }, { kind: 'square' as const, size: 30 as const }]) {
        const sym = { ...win, fanOf }
        const by = slidesBy(sym)
        slidingSashes(sym).forEach((s, i) => {
          if (!s.runs) return expect(by[i]).toBe(0)
          const open = { x0: s.x0 + by[i], x1: s.x1 + by[i], y0: 0, y1: sym.height }
          expect(overlap(open, boxOf(fanBuilt(sym)!)), `${sym.width} × ${sym.height}`).toBe(false)
        })
      }
    }
  })

  it('lets a sash slide up to it: half a cm from its ring', () => {
    // 150 wide: two sashes over (150 − 9) / 2 = 70.5 each, 2.2 more where they lap. The fan's in the glass of the first,
    // −70.5 + 4.4 = −66.1 to 2.2 − 4.4 = −2.2; its 29 ring 4 from the end of that, so to −66.1 + 4 + 29 = −33.1.
    const sym = window(150, 120, { doors: 'sliding' })
    const fan = fanBuilt(sym)!
    expect(fan.x + fan.across / 2).toBeCloseTo(-33.1)
    // The other's edge is at −2.2, shut: 30.9 from it, less that half.
    expect(slidesBy(sym)).toEqual([0, expect.closeTo(-30.4)])
    // With none, all the way but for what they lap: 70.5 − 2.2.
    expect(slidesBy({ ...sym, fan: undefined })).toEqual([0, expect.closeTo(-68.3)])
  })
})
