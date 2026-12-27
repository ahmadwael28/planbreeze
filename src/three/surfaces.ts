/**
 * What materials feel like close up: wood grain, woven cloth, brushed metal, plaster… as repeating textures drawn once
 * (color, relief and shine), laid on models at true size (their texture coordinates are in cm, see `cmUVs`), so one
 * material in any color reads as the real thing. (Drawn in drawTextures.)
 */
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { recipe, ROUGH_ONE } from './drawTextures'
import type { Feel } from './drawTextures'
import { drawn } from './textureStore'

export type { Feel }


export interface Maps {
  map: THREE.Texture | null
  normalMap: THREE.Texture
  roughnessMap: THREE.Texture | null
  /** How strong its relief is. */
  relief: number
}

function repeating(canvas: HTMLCanvasElement, cm: [number, number], color = false) {
  const t = new THREE.CanvasTexture(canvas)
  if (color) t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(1 / cm[0], 1 / cm[1])
  t.anisotropy = 8
  return t
}

const feels = new Map<Feel, Maps>()

/** A feel's textures: drawn once, shared by every material that has it. */
export function mapsOf(feel: Feel): Maps {
  const hit = feels.get(feel)
  if (hit) return hit
  const r = recipe(feel)
  const d = drawn({ feel })
  const out: Maps = {
    map: d.map && repeating(d.map, r.cm, true),
    normalMap: repeating(d.normal!, r.cm),
    roughnessMap: d.shine && repeating(d.shine, r.cm),
    relief: r.relief,
  }
  feels.set(feel, out)
  return out
}

/**
 * A texture's own copy, to lay another way. The picture's shared: it's on the graphics chip once, however many have it,
 * and stays there as long as one does.
 */
export function copyOf<T extends THREE.Texture>(from: T): T {
  const { version } = from.source
  const t = from.clone()
  // (Copying marks the picture as changed, and it'd be sent to the chip again. three.js keeps this count to itself.)
  ;(t.source as { version: number }).version = version
  return t
}

/** Give a material a feel: its textures at true size, its color and roughness kept as the middle of them. */
export function dress(m: THREE.MeshStandardMaterial, feel: Feel) {
  const maps = mapsOf(feel)
  if (maps.map) m.map = maps.map
  m.normalMap = maps.normalMap
  m.normalScale.setScalar(maps.relief)
  if (maps.roughnessMap) {
    m.roughnessMap = maps.roughnessMap
    m.roughness = Math.min(1, (m.roughness * 255) / ROUGH_ONE)
  }
  m.userData.cm = true
  return m
}

const _v = new THREE.Vector3()
const _n = new THREE.Vector3()

/** A round part's size round and along it (cm), its own texture coordinates going round and up (or lengthwise). */
export interface Round {
  around: number
  along: number
  lengthwise?: boolean
  /** Its ends too (else they're laid flat). */
  all?: boolean
}

/** How round a part is, if it's one of three.js's round shapes. */
export function roundOf(geo: THREE.BufferGeometry): Round | null {
  const p = (geo as THREE.BufferGeometry & { parameters?: Record<string, unknown> }).parameters
  if (!p) return null
  const n = (k: string) => (typeof p[k] === 'number' ? (p[k] as number) : 0)
  switch (geo.type) {
    case 'CylinderGeometry':
      return { around: Math.PI * (n('radiusTop') + n('radiusBottom')), along: n('height') }
    case 'SphereGeometry':
      return { around: 2 * Math.PI * n('radius'), along: Math.PI * n('radius'), all: true }
    case 'CapsuleGeometry':
      return { around: 2 * Math.PI * n('radius'), along: n('height') + Math.PI * n('radius'), all: true }
    case 'LatheGeometry': {
      const pts = p.points as THREE.Vector2[]
      return { around: 2 * Math.PI * Math.max(...pts.map((q) => q.x)), along: pts.slice(1).reduce((t, q, i) => t + q.distanceTo(pts[i]), 0), all: true }
    }
    case 'TubeGeometry':
      return { around: 2 * Math.PI * n('radius'), along: (p.path as THREE.Curve<THREE.Vector3>).getLength(), lengthwise: true, all: true }
  }
  return null
}

/**
 * Texture coordinates at true size (cm) for a part of a model, laid from the side each face looks to, and lengthwise
 * along the part (wood's grain runs along a board). `shift` starts each part elsewhere, so boards aren't alike. The
 * geometry mustn't share corners between faces (non-indexed).
 */
export function cmUVs(geo: THREE.BufferGeometry, shift: number, round?: Round | null) {
  const turned = round ? (geo.getAttribute('uv') as THREE.BufferAttribute) : null
  const pos = geo.getAttribute('position')
  const nor = geo.getAttribute('normal')
  geo.computeBoundingBox()
  const size = geo.boundingBox!.getSize(_v)
  const sizes = [size.x, size.y, size.z]
  const uv = new Float32Array(pos.count * 2)
  const du = (shift * 61.8) % 180
  const dv = (shift * 23.7) % 46
  for (let i = 0; i < pos.count; i += 3) {
    // Which way the triangle looks, mostly: the texture's laid from there.
    _n.set(0, 0, 0)
    for (let k = 0; k < 3; k++) _n.add(_v.fromBufferAttribute(nor, i + k))
    const ax = Math.abs(_n.x)
    const ay = Math.abs(_n.y)
    const az = Math.abs(_n.z)
    if (round && turned && (round.all || ay < 0.92 * (ax + ay + az))) {
      // Round it, and along it.
      for (let k = 0; k < 3; k++) {
        const [a, b] = round.lengthwise ? [turned.getX(i + k), turned.getY(i + k)] : [turned.getY(i + k), turned.getX(i + k)]
        uv[(i + k) * 2] = a * round.along + du
        uv[(i + k) * 2 + 1] = b * round.around + dv
      }
      continue
    }
    const facing = ay >= ax && ay >= az ? 1 : ax >= az ? 0 : 2
    const [a, b] = facing === 0 ? [2, 1] : facing === 1 ? [0, 2] : [0, 1]
    // Along the longer of the two.
    const [along, across] = sizes[a] >= sizes[b] ? [a, b] : [b, a]
    for (let k = 0; k < 3; k++) {
      const p = [pos.getX(i + k), pos.getY(i + k), pos.getZ(i + k)]
      uv[(i + k) * 2] = p[along] + du
      uv[(i + k) * 2 + 1] = p[across] + dv + facing * 7
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
}

/** Parts made of the same stuff, each laid at true size (see cmUVs), as one geometry. */
export function laid(parts: THREE.BufferGeometry[]) {
  const flat = parts.map((g, i) => {
    const out = g.index ? g.toNonIndexed() : g
    cmUVs(out, i + 1)
    return out
  })
  return mergeGeometries(flat)
}
