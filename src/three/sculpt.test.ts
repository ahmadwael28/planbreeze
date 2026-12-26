import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { bone, egg, lump, sculpt } from './sculpt'
import type { Field, P3 } from './sculpt'

/** How much is inside a closed surface (its triangles facing out), and how much surface it is. */
function measure(geo: THREE.BufferGeometry) {
  const p = geo.getAttribute('position')
  const i = geo.index!
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  let [volume, area] = [0, 0]
  for (let t = 0; t < i.count; t += 3) {
    a.fromBufferAttribute(p, i.getX(t))
    b.fromBufferAttribute(p, i.getX(t + 1))
    c.fromBufferAttribute(p, i.getX(t + 2))
    volume += a.dot(b.clone().cross(c)) / 6
    area += b.clone().sub(a).cross(c.clone().sub(a)).length() / 2
  }
  return { volume, area }
}
/** Edges with a triangle on one side only: none, if there's no hole in it. */
function open(geo: THREE.BufferGeometry) {
  const i = geo.index!.array
  const seen = new Set<string>()
  for (let t = 0; t < i.length; t += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) seen.add(`${i[t + a]}>${i[t + b]}`)
  return [...seen].filter((e) => !seen.has(e.split('>').reverse().join('>'))).length
}
const box = (r: number): [P3, P3] => [[-r, -r, -r], [r, r, r]]

describe('soft shapes', () => {
  it('has a ball as big as a ball is, all the way round, shaded as one', () => {
    const geo = sculpt(egg([0, 0, 0], [5, 5, 5]), ...box(6.3), 0.7)
    const { volume, area } = measure(geo)
    // 4/3 π 5³ = 523.6 and 4 π 5² = 314.2, less a little for being in flat squares.
    expect(volume).toBeGreaterThan(515)
    expect(volume).toBeLessThan(523.7)
    expect(area).toBeGreaterThan(310)
    expect(open(geo)).toBe(0)
    const p = geo.getAttribute('position')
    const n = geo.getAttribute('normal')
    for (let i = 0; i < p.count; i += 7) {
      const at = new THREE.Vector3().fromBufferAttribute(p, i)
      expect(at.length()).toBeCloseTo(5, 2)
      expect(at.normalize().dot(new THREE.Vector3().fromBufferAttribute(n, i))).toBeGreaterThan(0.999)
    }
  })

  it('has a limb round at both ends', () => {
    const f = bone([0, 0, 0], [0, 10, 0], 3, 2)
    expect(f(0, -3, 0)).toBeCloseTo(0)
    expect(f(0, 12, 0)).toBeCloseTo(0)
    expect(f(0, 14, 0)).toBeCloseTo(2)
    expect(f(0, 5, 0)).toBeLessThan(-2.4)
    // One end inside the other: just the bigger ball.
    expect(bone([0, 0, 0], [0, 0, 0], 3, 3)(5, 0, 0)).toBeCloseTo(2)
  })

  it('melts lumps together, with no seam or hole between', () => {
    const two: Field[] = [egg([-3, 0, 0], [4, 4, 4]), egg([3, 0, 0], [4, 4, 4])]
    const apart = measure(sculpt(lump(0.01, ...two), ...box(9), 0.6))
    const geo = sculpt(lump(3, ...two), ...box(9), 0.6)
    expect(open(geo)).toBe(0)
    expect(measure(geo).volume).toBeGreaterThan(apart.volume + 5)
  })
})
