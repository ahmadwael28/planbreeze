/**
 * The path tracer's BVH (what's where in the scene, for finding what each ray hits) built here, off the page's own
 * thread, so the page doesn't stop while a big plan's made ready for a render (see render.ts, bvhWorker).
 *
 * three-mesh-bvh has such a worker, but it can't be imported just to run: the library's marked as doing nothing by
 * being imported, so a build leaves it out, and the worker's an empty file that never answers.
 */
import * as THREE from 'three'
import { MeshBVH } from 'three-mesh-bvh'
import type { BVHOptions, SerializedBVH } from 'three-mesh-bvh'

/** A scene's triangles, handed over. */
export interface BvhJob {
  position: Float32Array
  normalized: boolean
  index: Uint16Array | Uint32Array | null
  groups: { start: number; count: number; materialIndex?: number }[]
  options: Omit<BVHOptions, 'onProgress'>
}
/** How far it's got (0 … 1), what went wrong, or its BVH, with the triangles back. */
export type BvhAnswer = { progress: number } | { error: string } | { bvh: SerializedBVH; position: Float32Array }

const page = self as unknown as { onmessage: ((e: MessageEvent<BvhJob>) => void) | null; postMessage: (a: BvhAnswer, handOver?: Transferable[]) => void }

page.onmessage = ({ data: { position, normalized, index, groups, options } }) => {
  try {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3, normalized))
    if (index) geometry.setIndex(new THREE.BufferAttribute(index, 1))
    for (const g of groups) geometry.addGroup(g.start, g.count, g.materialIndex)
    let told = -Infinity
    const onProgress = (p: number) => {
      const now = performance.now()
      if (now - told < 10 || p >= 1) return
      told = now
      page.postMessage({ progress: p })
    }
    const bvh = MeshBVH.serialize(new MeshBVH(geometry, { ...options, onProgress }), { cloneBuffers: false })
    const buffers = [position.buffer, ...bvh.roots, ...(bvh.index ? [bvh.index.buffer] : []), ...(bvh.indirectBuffer ? [bvh.indirectBuffer.buffer] : [])]
    page.postMessage({ bvh, position }, buffers as Transferable[])
  } catch (e) {
    page.postMessage({ error: e instanceof Error ? e.message : String(e) })
  }
}
