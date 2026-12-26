import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { figure } from './person'
import type { Figure } from './person'

const adult: Figure = { height: 175, width: 45, pose: 'stand', longHair: false, seat: 0, lean: 0, shoes: true, vary: 3 }

function boundsOf(of: Figure) {
  const box = new THREE.Box3()
  for (const geo of figure(of).values()) {
    geo.computeBoundingBox()
    box.union(geo.boundingBox!)
  }
  return box
}
const triangles = (of: Figure) => [...figure(of).values()].reduce((n, g) => n + (g.index ?? g.getAttribute('position')).count / 3, 0)

// (Each new figure takes a moment to sculpt.)
describe('a person', { timeout: 30_000 }, () => {
  it('stands exactly as tall as they are, on the floor', () => {
    for (const [height, width] of [[90, 24], [175, 45], [220, 70]]) {
      for (const longHair of [false, true]) {
        const b = boundsOf({ ...adult, height, width, longHair })
        expect(Math.abs(b.max.y - height)).toBeLessThan(1)
        expect(Math.abs(b.min.y)).toBeLessThan(0.6)
        // Their arms hang by their shoulders, no further out than that.
        expect(Math.abs(b.max.x - b.min.x - width)).toBeLessThan(width * 0.2)
      }
    }
  })

  it('sits on the seat, with their feet on the floor or hanging above it', () => {
    for (const height of [115, 175, 215]) {
      for (const seat of [0, 44, 66]) {
        const b = boundsOf({ ...adult, height, width: height * 0.257, pose: 'sit', seat })
        expect(b.min.y).toBeGreaterThan(-2)
        // About as high as someone sits: a bit over half their height above the seat.
        expect((b.max.y - seat) / height).toBeGreaterThan(0.48)
        expect((b.max.y - seat) / height).toBeLessThan(0.6)
      }
    }
  })

  it('lies flat, full length, the head at the back', () => {
    const of: Figure = { ...adult, pose: 'lie', lean: 0.17, shoes: false }
    const b = boundsOf(of)
    expect(b.min.y).toBeGreaterThan(-2)
    expect(b.max.y).toBeLessThan(45)
    expect(Math.abs(b.min.z + 87.5)).toBeLessThan(4)
    expect(Math.abs(b.max.z - 87.5)).toBeLessThan(8)
    const hair = figure(of).get('hair')!
    hair.computeBoundingBox()
    expect(hair.boundingBox!.max.z).toBeLessThan(-55)
  })

  it('has a shape for everything they wear, light enough to draw, and keeps it', () => {
    const parts = figure(adult)
    for (const stuff of ['skin', 'lips', 'hair', 'top', 'trousers', 'shoes', 'soles', 'laces', 'white', 'iris', 'pupil'] as const) {
      const p = parts.get(stuff)!.getAttribute('position')
      expect(p.count).toBeGreaterThan(0)
      expect([...p.array].every(Number.isFinite)).toBe(true)
    }
    expect(triangles(adult)).toBeLessThan(60_000)
    // Someone alike is the same shape: a color changed isn't sculpted again.
    expect(figure({ ...adult })).toBe(parts)
  })
})
