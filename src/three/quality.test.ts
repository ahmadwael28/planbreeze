import type * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Governor, QUALITY, ratioFor, tierFor, TIERS, type Tier } from './quality'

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
      for (const k of ['ao', 'megapixels', 'sunMap', 'lampMap', 'env', 'still', 'mirrors'] as const) expect(hi[k], k).toBeGreaterThanOrEqual(lo[k])
      expect(hi.probes).toBeLessThanOrEqual(lo.probes)
    }
  })

  it('shows at least one mirror as it is, at any quality', () => {
    for (const tier of TIERS) expect(QUALITY[tier].mirrors, tier).toBeGreaterThanOrEqual(1)
  })

  it('goes between the upper qualities without making shaders again', () => {
    // They're made for so big a picture to reflect.
    const film = TIERS.map((t) => QUALITY[t]).filter((q) => q.film)
    expect(film).toHaveLength(3)
    expect(new Set(film.map((q) => q.env)).size).toBe(1)
  })
})

describe('the quality chosen by itself', () => {
  // A browser that found this tier the last time.
  const governor = (tier: Tier) => {
    const kept = new Map([['planbreeze.gpu2', JSON.stringify({ gpu: 'A chip', score: 5, tier })]])
    vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) })
    const gl = { RENDERER: 1, getExtension: () => null, getParameter: () => 'A chip' }
    return new Governor({ getContext: () => gl } as unknown as THREE.WebGLRenderer)
  }
  afterEach(() => vi.unstubAllGlobals())

  it('climbs a step at a time while frames are cheap, from the lowest too', () => {
    const g = governor('light')
    const seen: Tier[] = [g.tier]
    while (g.couldRise && g.timed(4)) seen.push(g.tier)
    expect(seen).toEqual(TIERS)
    expect(g.timed(4)).toBe(false)
  })

  it('stays where it is when there’s no room to spare', () => {
    const g = governor('balanced')
    expect(g.timed(14)).toBe(false)
    expect(g.tier).toBe('balanced')
  })

  it('goes down when moving is slow, and not back up to what was too slow', () => {
    const g = governor('high')
    let frames = 0
    while (!g.moved(60, true, () => 50) && frames < 500) frames++
    expect(g.tier).toBe('balanced')
    expect(g.couldRise).toBe(false)
    expect(g.timed(4)).toBe(false)
  })

  it('isn’t fooled by a screen that only shows thirty a second', () => {
    const g = governor('high')
    for (let i = 0; i < 500; i++) expect(g.moved(33, true, () => 6)).toBe(false)
    expect(g.tier).toBe('high')
  })
})
