import { describe, expect, it } from 'vitest'
import { QUALITY, ratioFor, tierFor, TIERS } from './quality'

describe('the 3D view’s quality', () => {
  it('goes up with how fast the graphics chip is, whatever the device', () => {
    const tiers = [1, 6, 20, 80].map(tierFor)
    expect(tiers).toEqual(TIERS)
  })

  it('draws no more pixels than the quality allows, nor more than the screen has', () => {
    // A phone's 3× screen, small: held by the quality's own limit.
    expect(ratioFor(QUALITY.balanced, 390, 700, 3)).toBe(2)
    // A big 2× screen at 2560 × 1440: 4.5 megapixels is √(4.5e6 / 3.6864e6) of it each way.
    expect(ratioFor(QUALITY.high, 2560, 1440, 2)).toBeCloseTo(1.1049, 3)
    // An ordinary screen isn't drawn finer than it can show.
    expect(ratioFor(QUALITY.ultra, 1280, 720, 1)).toBe(1)
  })

  it('never asks more of a lower quality than of a higher one', () => {
    for (let i = 1; i < TIERS.length; i++) {
      const [lo, hi] = [QUALITY[TIERS[i - 1]], QUALITY[TIERS[i]]]
      for (const k of ['ao', 'megapixels', 'sunMap', 'spotShadows', 'env', 'still', 'mirrors'] as const) expect(hi[k], k).toBeGreaterThanOrEqual(lo[k])
      expect(hi.probes).toBeLessThanOrEqual(lo.probes)
    }
  })

  it('leaves room for a material’s own textures among the sixteen a phone can read at once', () => {
    // The sun's shadow, area lights' two tables, reflections and their table, the light probes; color, relief, shine.
    for (const t of TIERS) expect(QUALITY[t].spotShadows + 6 + 3).toBeLessThanOrEqual(16)
  })
})
