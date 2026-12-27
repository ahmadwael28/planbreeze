/** The furniture built to fit, at sizes worked out by hand: its tops as they're cut, what's under them, its looks. */
import { describe, expect, it } from 'vitest'
import { areaOf, DRESSING_LOOKS, dressingBuilt, fittedBuilt, fittedTop, keepCorner, looksOf, lookOfFitted, MEDIA_LOOKS, mediaBuilt, wearFitted } from './fitted'
import { newFloor, newRoom, newSymbol } from './project'
import { bottomUp } from './stacking'
import type { PlanSymbol } from './types'

const dressing = (more: Partial<PlanSymbol> = {}): PlanSymbol => ({ ...newSymbol('dressing-corner', 82, 73.5), width: 164, depth: 147, height: 76, ...more })
const media = (more: Partial<PlanSymbol> = {}): PlanSymbol => ({ ...newSymbol('tv-desk', 147, 35), width: 294, depth: 70, height: 75, ...more })

describe('a corner dressing table', () => {
  it('has an L of a top, its inside corner a curve', () => {
    const [top] = dressingBuilt(dressing()).tops
    // 164 × 45 and (147 − 45) × 45 = 11970, and in the corner a square of 43 less a quarter of a circle: 396.8.
    // (To the nearest few cm²: its curve is drawn in short straight lines.)
    expect(areaOf(top.pts) / 12366.8).toBeCloseTo(1, 3)
    // Along it: 164 − 45 − 43 = 76, 147 − 45 − 43 = 59, and the quarter circle, 67.5.
    expect(top.front).toBeCloseTo(202.5, 0)
    expect(top.y).toBe(76)
  })

  it('is cut round a column in the corner, an item or part of the room, with 3 mm to spare', () => {
    // Less 41.3 × 21.8 = 900.3.
    const cut = 12366.8 - 900.3
    const f = newFloor('Ground')
    f.rooms = [newRoom(f, [{ x: 0, y: 0 }, { x: 400, y: 0 }, { x: 400, y: 300 }, { x: 0, y: 300 }], 10)]
    const sym = dressing()
    f.symbols = [sym, { ...newSymbol('column', 20.5, 10.75), width: 41, depth: 21.5 }]
    expect(areaOf(fittedBuilt(sym, f).tops[0].pts) / cut).toBeCloseTo(1, 3)

    const g = newFloor('Ground')
    g.rooms = [newRoom(g, [{ x: 41, y: 0 }, { x: 400, y: 0 }, { x: 400, y: 300 }, { x: 0, y: 300 }, { x: 0, y: 21.5 }, { x: 41, y: 21.5 }], 10)]
    g.symbols = [sym]
    expect(areaOf(fittedBuilt(sym, g).tops[0].pts) / cut).toBeCloseTo(1, 3)
  })

  it('keeps its corner as its drawer side is made longer', () => {
    for (const [flipX, rotation, corner] of [[false, 0, { x: 0, y: 0 }], [true, 0, { x: 164, y: 0 }], [false, 90, { x: 155.5, y: -8.5 }]] as const) {
      const s = dressing({ flipX, rotation })
      keepCorner(s, 200)
      s.width = 200
      const [r, x, z] = [(rotation * Math.PI) / 180, (flipX ? 1 : -1) * 100, -73.5]
      expect(s.x + x * Math.cos(r) - z * Math.sin(r)).toBeCloseTo(corner.x)
      expect(s.y + x * Math.sin(r) + z * Math.cos(r)).toBeCloseTo(corner.y)
    }
  })

  it('has its mirror below the ceiling', () => {
    const m = dressingBuilt(dressing(), [], 160).mirror!
    expect(m.y + m.h / 2).toBeLessThanOrEqual(160)
    expect(dressingBuilt(dressing(), [], 250).mirror).toMatchObject({ w: 74, h: 74, y: 132 })
  })
})

describe('a TV unit with a desk', () => {
  it('is one top, curving from the desk’s depth to the TV part’s', () => {
    const b = mediaBuilt(media())
    // 98 × 70 = 6860, the curve 58 long and 56 deep on average 3248, and what’s left, 138 × 42 = 5796.
    expect(b.tops).toHaveLength(1)
    expect(areaOf(b.tops[0].pts)).toBeCloseTo(15904, 0)
    // Three sections 157 long in all, the drawers 40 wide, and a place 20 wide for a PC.
    const tv = b.cabinets.find((c) => c.id === 'tv')!
    expect([tv.w, tv.bays.length]).toEqual([157, 3])
    expect(b.cabinets.find((c) => c.id === 'desk')!.w).toBe(40)
    expect(b.desk!.pc!.w).toBe(20)
  })

  it('is two tops, the TV part’s lower', () => {
    const b = mediaBuilt(media({ media: { tvHeight: 45, tvDepth: 44 } }))
    expect(b.tops.map((t) => [t.y, Math.round(areaOf(t.pts))]).sort((a, z) => z[0] - a[0])).toEqual([[75, 111 * 70], [45, 183 * 44]])
  })

  it('is drawn under what stands on it, on its lower part too', () => {
    const f = newFloor('Ground')
    f.rooms = [newRoom(f, [{ x: 0, y: 0 }, { x: 400, y: 0 }, { x: 400, y: 300 }, { x: 0, y: 300 }], 10)]
    const unit = media({ media: { tvHeight: 45 } })
    const plant = { ...newSymbol('plant', 20, 20), height: 20, elevation: 45 }
    expect(bottomUp([plant, unit], f).map((s) => s.type)).toEqual(['tv-desk', 'plant'])
  })

  it('goes up to its low back, or its monitor’s top', () => {
    expect(fittedTop(media({ media: { monitor: false } }))).toBe(75 + 37)
    expect(fittedTop(media())).toBe(75 + 50)
  })
})

describe('ready-made looks', () => {
  it.each([...DRESSING_LOOKS.map((l) => ['dressing-corner', l] as const), ...MEDIA_LOOKS.map((l) => ['tv-desk', l] as const)])('of a %s, $id, keep its sizes and are known as themselves', (type, look) => {
    const s = type === 'tv-desk' ? media({ media: { desk: 110, pcW: 25 } }) : dressing({ dressing: { a: 50, unitW: 80 } })
    wearFitted(s, look)
    expect([s.width, s.depth, s.height]).toEqual(type === 'tv-desk' ? [294, 70, 75] : [164, 147, 76])
    if (type === 'tv-desk') expect(s.media).toMatchObject({ desk: 110, pcW: 25 })
    else expect(s.dressing).toMatchObject({ a: 50, unitW: 80 })
    expect(lookOfFitted(s)).toBe(look.id)
    // Another look over it leaves nothing of this one.
    const first = looksOf(type)[0]
    wearFitted(s, first)
    expect(lookOfFitted(s)).toBe(first.id)
  })
})
