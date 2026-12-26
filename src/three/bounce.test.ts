import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { gather } from './bounce'
import { partsOf } from './drawn'
import { middleOfPixels } from './middles'

const partOf = (geo: THREE.BufferGeometry) => {
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial())
  mesh.updateMatrixWorld(true)
  return partsOf(mesh, () => null)[0]
}

describe('the simple copy light bounces round', () => {
  it('keeps a plain shape as it is, and says what kind of surface it is', () => {
    const soup = { position: [] as number[], kind: [] as number[], index: [] as number[] }
    gather(partOf(new THREE.BoxGeometry(2, 1, 1)), 7, soup)
    // Six faces of two triangles; eight corners, three numbers each.
    expect(soup.index).toHaveLength(6 * 2 * 3)
    expect(soup.position).toHaveLength(8 * 3)
    expect(soup.kind.filter((_, i) => i % 2 === 0)).toEqual(Array(8).fill(7))
    // One after another, each part has corners of its own.
    gather(partOf(new THREE.BoxGeometry(1, 1, 1)), 3, soup)
    expect(soup.kind.filter((_, i) => i % 2 === 0)).toEqual([...Array(8).fill(7), ...Array(8).fill(3)])
    expect(Math.min(...soup.index.slice(36))).toBe(8)
  })

  it('takes a finely made shape in fewer triangles, still its size', () => {
    const soup = { position: [] as number[], kind: [] as number[], index: [] as number[] }
    const ball = partOf(new THREE.SphereGeometry(0.1, 64, 48))
    gather(ball, 1, soup)
    expect(soup.index.length / 3).toBeLessThan(ball.count / 3 / 4)
    const size = new THREE.Box3().setFromArray(soup.position).getSize(new THREE.Vector3())
    // (To within the 5.5 cm it's rounded to.)
    for (const v of size.toArray()) expect(Math.abs(v - 0.2)).toBeLessThan(0.055)
  })
})

describe("a picture's middle color", () => {
  it('is taken in light, not in the numbers a picture stores', () => {
    // Half black, half white: half the light.
    expect(middleOfPixels([0, 0, 0, 255, 255, 255, 255, 255]).color).toEqual([0.5, 0.5, 0.5])
  })

  it("leaves out what's see-through, but not from what it gives off", () => {
    const m = middleOfPixels([255, 255, 255, 255, 0, 0, 0, 0])
    expect(m.color).toEqual([1, 1, 1])
    expect(m.glow).toEqual([0.5, 0.5, 0.5])
  })
})
