import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { Outline } from './outline'

const thing = () => {
  const material = new THREE.MeshStandardMaterial({ color: '#c0392b' })
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material)
  mesh.updateMatrixWorld()
  return { mesh, material }
}

describe('what is selected', () => {
  it('keeps its own look: only its shape is drawn again, elsewhere', () => {
    const { mesh, material } = thing()
    const o = new Outline()
    o.set([mesh], true)
    expect(mesh.material).toBe(material)
    expect(material.emissive.getHex()).toBe(0)
    expect(o.shown.map((m) => m.geometry)).toEqual([mesh.geometry])
    expect(o.shown[0].material).not.toBe(material)
    expect(mesh.parent).toBe(null)
  })

  it('is followed as it moves', () => {
    const { mesh } = thing()
    const o = new Outline()
    o.set([mesh], false)
    mesh.position.set(3, 0, 1)
    mesh.updateMatrixWorld()
    expect(new THREE.Vector3().setFromMatrixPosition(o.shown[0].matrixWorld).toArray()).toEqual([3, 0, 1])
  })

  it('shows itself off when picked, not each time the scene is built', () => {
    const { mesh } = thing()
    const o = new Outline()
    o.set([mesh], false)
    expect(o.moving).toBe(false)
    o.set([mesh], true)
    expect(o.moving).toBe(true)
    // Nothing selected, there's nothing to draw.
    o.set([], true)
    expect(o.moving).toBe(false)
    expect(o.shown).toEqual([])
  })
})
