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

  /** What a ray meets first of them: what it is, and where. */
  const first = (of: Figure, from: THREE.Vector3, way: THREE.Vector3) => {
    const ray = new THREE.Raycaster(from, way.clone().normalize())
    const hits = [...figure(of)].flatMap(([stuff, geo]) => ray.intersectObject(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))).map((h) => ({ stuff, d: h.distance, at: h.point, out: h.face!.normal.dot(ray.ray.direction) < 0 })))
    return hits.sort((a, b) => a.d - b.d)[0]
  }

  it('has a back, sitting back too: no way in through it', () => {
    for (const of of [adult, { ...adult, pose: 'sit' as const, seat: 45, lean: 0.12 }, { ...adult, pose: 'sit' as const, seat: 42, lean: 0.3 }, { ...adult, height: 115, width: 30 }]) {
      const top = figure(of).get('top')!
      top.computeBoundingBox()
      const { min, max } = top.boundingBox!
      for (const x of [-7, 0, 7]) {
        for (const t of [0.35, 0.55, 0.75, 0.86]) {
          const hit = first(of, new THREE.Vector3((x * of.width) / 45, min.y + (max.y - min.y) * t, -200), new THREE.Vector3(0, 0, 1))
          expect([hit.stuff, hit.out], `${of.pose} ${of.height} at ${x}, ${t}`).toEqual(['top', true])
        }
      }
    }
  })

  it('has its nostrils under its nose, not in the sides of it', () => {
    for (const longHair of [false, true]) {
      // (Facing straight ahead.)
      const of = { ...adult, longHair, vary: 26 }
      const eyes = figure(of).get('pupil')!
      eyes.computeBoundingBox()
      const y = (eyes.boundingBox!.min.y + eyes.boundingBox!.max.y) / 2
      const skin = figure(of).get('skin')!
      skin.computeBoundingBox()
      const tip = skin.boundingBox!.max.z
      const up = (x: number) => first(of, new THREE.Vector3(x, y - 5.3, tip - 1.35), new THREE.Vector3(0, 1, 0)).at.y
      // From below, there's a way up into it either side of its middle.
      expect(Math.max(up(0.5), up(-0.5)) - up(0)).toBeGreaterThan(0.25)
      // From the side it's whole, over them too.
      for (const side of [-1, 1]) {
        const out = [-3.4, -3.8, -4.1].map((dy) => first(of, new THREE.Vector3(side * 20, y + dy, tip - 1.6), new THREE.Vector3(-side, 0, 0)))
        for (const h of out) expect(Math.abs(h.at.x), `${side}`).toBeGreaterThan(0.75)
      }
    }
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
