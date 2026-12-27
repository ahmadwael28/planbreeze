import * as THREE from 'three'
import * as tracer from 'three-gpu-pathtracer'
import { MeshBVH } from 'three-mesh-bvh'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BvhAnswer, BvhJob } from './bvh.worker'
import { PATCHES } from './render'

describe('the path tracer’s program', () => {
  it('has every line we change, once', () => {
    // A new version that words one differently would be drawn without any of the changes, and nothing would say so.
    const { fragmentShader } = new (tracer as unknown as { PhysicalPathTracingMaterial: new () => THREE.ShaderMaterial }).PhysicalPathTracingMaterial()
    for (const [line] of PATCHES) expect(fragmentShader.split(line).length - 1, line).toBe(1)
  })
})

describe('the BVH’s worker', () => {
  afterEach(() => vi.unstubAllGlobals())

  /** The worker as the page has it: what it answers a job with. */
  const worker = async () => {
    const answers: BvhAnswer[] = []
    const self = { onmessage: null as ((e: { data: BvhJob }) => void) | null, postMessage: (a: BvhAnswer) => answers.push(a) }
    vi.stubGlobal('self', self)
    vi.resetModules()
    await import('./bvh.worker')
    return { ask: (data: BvhJob) => self.onmessage!({ data }), answers }
  }

  it('answers with what’s where, and the triangles back', async () => {
    const { ask, answers } = await worker()
    // A box 2 m wide, from -1 to 1, with nothing else about.
    const box = new THREE.BoxGeometry(2, 2, 2)
    const position = box.attributes.position.array as Float32Array
    ask({ position, normalized: false, index: box.index!.array as Uint16Array, groups: box.groups, options: { indirect: true, targetLeafSize: 1 } })
    const last = answers.at(-1)!
    if (!('bvh' in last)) throw new Error('No BVH')
    expect(last.position).toBe(position)
    const bvh = MeshBVH.deserialize(last.bvh, box, { setIndex: false })
    // From 5 m up, looking down on it: its top's 4 m away.
    expect(bvh.raycastFirst(new THREE.Ray(new THREE.Vector3(0.3, 5, 0.2), new THREE.Vector3(0, -1, 0)), THREE.DoubleSide)?.distance).toBeCloseTo(4)
    expect(bvh.raycastFirst(new THREE.Ray(new THREE.Vector3(1.5, 5, 0), new THREE.Vector3(0, -1, 0)), THREE.DoubleSide) ?? null).toBeNull()
  })

  it('says what went wrong, not nothing', async () => {
    const { ask, answers } = await worker()
    ask({ position: null as unknown as Float32Array, normalized: false, index: null, groups: [], options: {} })
    expect(answers).toHaveLength(1)
    expect(answers[0]).toHaveProperty('error')
  })
})
