/**
 * What the 3D view's light needs of three.js, that neither the types nor anything else would notice a new version of it
 * changing: the lines of its shaders that are patched, and where its probes are.
 */
import * as THREE from 'three'
import { beforeAll, describe, expect, it } from 'vitest'
import type { Bounce } from './bounce'
import type { Lamps } from './lamps'
import { RoomLight } from './roomLight'
import { INSET, patchShaders } from './shaderPatches'

/** A shader with all it includes. */
const whole = (code: string): string => code.replace(/^[ \t]*#include +<([\w.]+)>/gm, (_, name: string) => whole((THREE.ShaderChunk as unknown as Record<string, string>)[name]))

describe('three.js’s shaders', () => {
  let lost: string[]
  let code: string
  beforeAll(() => {
    lost = patchShaders()
    code = whole(THREE.ShaderLib.physical.fragmentShader)
  })

  it('has every line that’s patched', () => {
    expect(lost).toEqual([])
  })

  it('reads a room’s own probes and reflections, once each', () => {
    const read = (what: string) => code.split(what).length - 1
    expect(read('irradiance += getLightProbeGridIrradiance( probesSH, probesMin, probesMax, probesResolution, probesAt, probesWay );')).toBe(1)
    expect(read('irradiance += getLightProbeGridIrradiance( besideSH,')).toBe(1)
    // (Rough or not, and back the way it came, if it does.)
    expect(read('textureLod( ROOM_ENV,')).toBe(3)
    expect(read('textureLod( besideEnv,')).toBe(2)
    expect(read('textureLod( envMap,')).toBe(0)
  })

  it('declares things before they’re used, and ends every #if', () => {
    expect(code.indexOf('uniform highp sampler3D probesSH;')).toBeLessThan(code.indexOf('fract( probesResolution.x )'))
    expect(code.indexOf('float roughnessToMip(')).toBeLessThan(code.indexOf('roughnessToMip( roughness )'))
    let deep = 0
    for (const [, word] of code.matchAll(/^[ \t]*#[ \t]*(if|ifdef|ifndef|endif)\b/gm)) {
      deep += word === 'endif' ? -1 : 1
      expect(deep).toBeGreaterThanOrEqual(0)
    }
    expect(deep).toBe(0)
  })
})

describe('a room’s probes', () => {
  // 4 × 3 m, 2.5 m high.
  const points = [
    { x: 100, y: 200 },
    { x: 500, y: 200 },
    { x: 500, y: 500 },
    { x: 100, y: 500 },
  ]
  const copy = {} as Bounce
  const light = new RoomLight({} as THREE.WebGLRenderer, new THREE.Scene(), copy, {} as Lamps, true)
  light.setRooms([{ id: 'a', points, y0: 0, y1: 250 }], new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(6, 3, 6)), 1, 256)
  const { grid } = (light as unknown as { grids: { id: string; grid: { resolution: THREE.Vector3; getProbePosition: (x: number, y: number, z: number, at: THREE.Vector3) => THREE.Vector3 } }[] }).grids.find((g) => g.id === 'a')!

  /** (No -0.) */
  const round = (v: THREE.Vector3) => v.toArray().map((x) => Math.round(x * 1e4) / 1e4 + 0)

  it('go from just inside one wall to just inside the other', () => {
    const { x, y, z } = grid.resolution
    const first = grid.getProbePosition(0, 0, 0, new THREE.Vector3())
    const last = grid.getProbePosition(x - 1, y - 1, z - 1, new THREE.Vector3())
    expect(round(first)).toEqual([1.17, 0.17, 2.17])
    expect(round(last)).toEqual([4.83, 2.33, 4.83])
  })

  it('tell the shader where the walls are', () => {
    const p = copy.probes('a')!
    const [lo, hi, n] = [p.probesMin.value, p.probesMax.value, p.probesResolution.value]
    // (As the shader works it out: see `wall`.)
    const wall = hi.clone().sub(lo).divide(n).multiplyScalar(0.5).subScalar(INSET)
    expect(round(lo.clone().add(wall))).toEqual([1, 0, 2])
    expect(round(hi.clone().sub(wall))).toEqual([5, 2.5, 5])
  })
})
