/** Beds with padded sides. By hand: 8 cm rails down the sides and across the foot, 10 at the head. */
import { describe, expect, it } from 'vitest'
import { headCloth } from './bedside'
import { paddedSides } from './beds'
import { chooseStyle } from './choices'
import { newSymbol } from './project'
import { resized, sizeRule } from './sizes'
import type { PlanSymbol } from './types'

const bed = (more: Partial<PlanSymbol> = {}): PlanSymbol => ({ ...newSymbol('bed-double', 0, 0), ...more })

describe('a bed with padded sides', () => {
  it('is as much bigger as its sides are thick, its mattress the same and its head where it was', () => {
    // 160 × 200, its head on a wall at 0.
    const was = bed({ x: 100, y: 100 })
    const s = structuredClone(was)
    chooseStyle(s, 'padded')
    // 160 + 2 × 8, 200 + 10 + 8; its middle half of 218 from the wall.
    expect(s).toMatchObject({ width: 176, depth: 218, x: 100, y: 109 })
    expect(paddedSides(s)?.mattress).toEqual({ width: 160, depth: 200 })
    // Chosen again, no bigger; and back as it was.
    chooseStyle(s, 'padded')
    expect(s.width).toBe(176)
    s.bed = { sides: { look: 'channels' } }
    chooseStyle(s, 'rails')
    expect(s).toEqual({ ...was, style: 'rails' })
  })

  it('takes the mattresses other beds do', () => {
    // 120 to 220 across and 180 to 230 long, and what's round them.
    expect(sizeRule(bed({ style: 'padded' }), 'width')).toMatchObject({ min: 136, max: 236 })
    expect(sizeRule(bed({ style: 'padded' }), 'depth')).toMatchObject({ min: 198, max: 248 })
    expect(resized(bed({ style: 'padded' }), { width: 100 }).width).toBe(136)
    expect(newSymbol('bed-padded', 0, 0)).toMatchObject({ type: 'bed-double', style: 'padded', width: 176, depth: 218 })
  })

  it('has its sides under the top of the mattress, plain or in pieces', () => {
    const s = bed({ style: 'padded', width: 176, depth: 218, height: 50 })
    expect(paddedSides(s)).toMatchObject({ look: 'plain', y1: 40, along: 1, across: 1 })
    // 200 in channels of about 25 along each side; 176 across the foot.
    expect(paddedSides({ ...s, bed: { sides: { look: 'channels', height: 45 } } })).toMatchObject({ y1: 45, along: 8, across: 7 })
    expect(paddedSides({ ...s, bed: { sides: { look: 'squares' } } })).toMatchObject({ along: 5, across: 4 })
    // Never over the mattress, nor so low that what's under it shows.
    expect(paddedSides({ ...s, bed: { sides: { height: 70 } } })?.y1).toBe(50)
    expect(paddedSides({ ...s, bed: { sides: { height: 5 } } })?.y1).toBe(25)
    expect(paddedSides(bed())).toBeUndefined()
  })

  it('is all in one fabric, and leaves a wooden frame behind', () => {
    const s = bed({ bed: { frame: 'wood:#6a4a32' } })
    chooseStyle(s, 'padded')
    expect(s.bed).toBeUndefined()
    expect(headCloth(s)).toBe('fabric:#8b7f6f')
    s.bed = { frame: 'fabric:#2c3a55' }
    expect(headCloth(s)).toBe('fabric:#2c3a55')
    // Another bed's headboard is in its own, whatever its frame is.
    expect(headCloth(bed({ bed: { frame: 'wood:#6a4a32' } }))).toBe('fabric:#8b7f6f')
  })
})
