/** What's over the joint in a doorway, measured as it's built. */
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import type { Threshold } from '@/model/types'
import type { Materials } from './furniture'
import { thresholdMeshes } from './trim'

const mats = { get: (color: string) => new THREE.MeshStandardMaterial({ color, name: color }) } as unknown as Materials
const floor = new THREE.MeshStandardMaterial()
/** One half of a 90 cm doorway in a 10 cm wall, out along z from the joint. */
const half = (th: Threshold, joins = false) => thresholdMeshes(th, { joint: new THREE.Vector3(), out: new THREE.Vector3(0, 0, 1), wide: 90, deep: 5, floor, joins }, mats)
const size = (m: THREE.Mesh) => {
  const { max } = new THREE.Box3().setFromObject(m)
  return [max.x, max.y, max.z].map((v) => +v.toFixed(2))
}

describe('the floor in half a doorway', () => {
  it('has a line over the joint only between two floors', () => {
    expect(half({ kind: 'floor' }).map(size)).toEqual([[90, 0, 5]])
    expect(half({ kind: 'floor' }, true).map(size)).toEqual([[90, 0, 5], [90, 0.05, 0.12]])
  })

  it('has half of a strip over it, as wide and as high as it’s sold', () => {
    // (Each is 0.06 over the floor's face, not to flicker with it.)
    const strip = (width?: 1.4 | 2.5) => size(half({ kind: 'cover', ...(width && { width }) })[1])
    expect(strip()).toEqual([90, 0.46, 2])
    expect(strip(2.5)).toEqual([90, 0.18, 1.25])
    expect(strip(1.4)).toEqual([90, 0.18, 0.7])
    expect(size(half({ kind: 'strip' })[1])).toEqual([90, 0.06, 0.6])
  })
})
