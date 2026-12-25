/**
 * What materials feel like close up: wood grain, woven cloth, brushed metal, plaster… as repeating textures drawn once
 * (color, relief and shine), laid on models at true size (their texture coordinates are in cm, see `cmUVs`), so one
 * material in any color reads as the real thing. Also the relief of laid finishes (tiles, planks), from their pieces.
 */
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export type Feel = 'wood' | 'weave' | 'knit' | 'brushed' | 'plaster' | 'lacquer' | 'leaf' | 'stoneware'

export interface Maps {
  map: THREE.Texture | null
  normalMap: THREE.Texture
  roughnessMap: THREE.Texture | null
  /** How strong its relief is. */
  relief: number
}

/** Repeating smooth noise: `noise(u, v, nu, nv)` over the unit square, on nu × nv cells, 0 … 1. */
function noiseField(seed: number) {
  const at = (x: number, y: number) => {
    let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 982451653)
    h = Math.imul(h ^ (h >>> 13), 1274126177)
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296
  }
  return (u: number, v: number, nu: number, nv: number) => {
    const x = u * nu
    const y = v * nv
    const x0 = Math.floor(x)
    const y0 = Math.floor(y)
    const fx = x - x0
    const fy = y - y0
    const sx = fx * fx * (3 - 2 * fx)
    const sy = fy * fy * (3 - 2 * fy)
    const wrap = (a: number, n: number) => ((a % n) + n) % n
    const xa = wrap(x0, nu)
    const xb = wrap(x0 + 1, nu)
    const ya = wrap(y0, nv)
    const yb = wrap(y0 + 1, nv)
    const top = at(xa, ya) * (1 - sx) + at(xb, ya) * sx
    const low = at(xa, yb) * (1 - sx) + at(xb, yb) * sx
    return top * (1 - sy) + low * sy
  }
}

interface Recipe {
  /** Its size in px, and what one repeat covers (cm). */
  px: [number, number]
  cm: [number, number]
  /** At (u, v) of a repeat: how high (0 … 1), how light its color, how rough it is (both about 1). */
  at: (u: number, v: number) => { h: number; tone: number; rough: number }
  /** No patch of it (this many px across) stands out from the rest, so its repeat never shows from further off. */
  even?: number
  /** Darker means warmer, as in wood. */
  warm?: boolean
  bump: number
  relief: number
}

function recipe(feel: Feel): Recipe {
  const n = noiseField(feel.length * 31 + feel.charCodeAt(0))
  switch (feel) {
    case 'wood':
      return {
        px: [1024, 512],
        cm: [180, 46],
        warm: true,
        bump: 1.1,
        relief: 0.5,
        at: (u, v) => {
          // Growth rings cut lengthwise: long lines across the grain's width, wandering, tighter here and there.
          const drift = n(u, v, 2, 3) * 0.34 + n(u, v, 4, 7) * 0.09 + n(u, v, 3, 40) * 0.012
          const rings = 0.5 + 0.5 * Math.sin((v + drift) * Math.PI * 2 * 11)
          const line = Math.pow(rings, 4) * (0.35 + 0.65 * n(u, v, 3, 11))
          const fibre = n(u, v, 22, 200)
          const fine = n(u, v, 60, 256)
          const pore = Math.max(0, n(u + 0.31, v, 70, 230) - 0.72) * 3.2
          const cloud = n(u, v, 3, 4)
          return {
            h: 0.7 - line * 0.08 - pore * 0.55 + fibre * 0.16,
            tone: 1.0 - line * 0.11 - pore * 0.15 - (1 - fibre) * 0.09 - fine * 0.04 + (cloud - 0.5) * 0.16,
            rough: 0.92 + line * 0.12 + pore * 0.3 + (fibre - 0.5) * 0.14,
          }
        },
      }
    case 'weave':
    case 'knit': {
      // Threads over and under each other, each a little thicker or thinner, lighter or darker (a heathered cloth).
      const count = feel === 'weave' ? 128 : 64
      return {
        px: [1024, 1024],
        even: 256,
        cm: feel === 'weave' ? [19, 19] : [22, 22],
        bump: feel === 'weave' ? 0.55 : 0.8,
        relief: feel === 'weave' ? 0.6 : 0.8,
        at: (u, v) => {
          // Each thread round across it, passing over the next one it crosses and under the one after.
          const x = u * count
          const y = v * count
          const ix = Math.floor(x)
          const iy = Math.floor(y)
          const warp = Math.sqrt(Math.abs(Math.sin(Math.PI * x))) + 0.75 * Math.cos(Math.PI * (y - 0.5)) * (ix % 2 ? 1 : -1)
          const weft = Math.sqrt(Math.abs(Math.sin(Math.PI * y))) - 0.75 * Math.cos(Math.PI * (x - 0.5)) * (iy % 2 ? 1 : -1)
          const over = warp > weft
          const h = Math.max(0, Math.max(warp, weft)) / 1.75
          const thread = over ? n((ix + 0.5) / count, v, count, 14) : n(u, (iy + 0.5) / count, 14, count)
          return { h, tone: 0.78 + h * 0.17 + (thread - 0.5) * 0.24 + (n(u, v, 26, 26) - 0.5) * 0.06, rough: 1 }
        },
      }
    }
    case 'brushed':
      return {
        px: [512, 512],
        cm: [40, 20],
        bump: 0.35,
        relief: 0.25,
        at: (u, v) => {
          const a = n(u, v, 4, 256)
          const b = n(u, v, 9, 180)
          return { h: a, tone: 0.97 + (b - 0.5) * 0.05, rough: 0.82 + a * 0.36 }
        },
      }
    case 'plaster':
      return {
        px: [512, 512],
        cm: [90, 90],
        bump: 0.8,
        relief: 0.22,
        at: (u, v) => {
          // A rolled wall: soft swells, and the roller's fine stipple.
          const h = n(u, v, 6, 6) * 0.4 + n(u, v, 24, 24) * 0.25 + n(u, v, 96, 96) * 0.35
          return { h, tone: 1, rough: 0.94 + h * 0.12 }
        },
      }
    case 'lacquer':
      return {
        px: [256, 256],
        cm: [60, 60],
        bump: 0.25,
        relief: 0.12,
        at: (u, v) => {
          const h = n(u, v, 40, 40) * 0.6 + n(u, v, 90, 90) * 0.4
          return { h, tone: 1, rough: 0.9 + n(u, v, 7, 7) * 0.2 }
        },
      }
    case 'leaf':
      return {
        px: [256, 256],
        cm: [14, 14],
        bump: 0.9,
        relief: 0.4,
        at: (u, v) => {
          const h = n(u, v, 16, 16) * 0.6 + n(u, v, 50, 50) * 0.4
          return { h, tone: 0.86 + n(u, v, 6, 6) * 0.26, rough: 0.85 + h * 0.3 }
        },
      }
    case 'stoneware':
      return {
        px: [256, 256],
        cm: [40, 40],
        bump: 0.5,
        relief: 0.2,
        at: (u, v) => {
          const h = n(u, v, 20, 20) * 0.5 + n(u, v, 70, 70) * 0.5
          return { h, tone: 0.95 + n(u, v, 40, 40) * 0.07, rough: 0.9 + h * 0.2 }
        },
      }
  }
}

function canvasOf(w: number, h: number, fill: (data: Uint8ClampedArray) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  const img = ctx.createImageData(w, h)
  fill(img.data)
  ctx.putImageData(img, 0, 0)
  return canvas
}

/** Take out what varies over more than `size` px, leaving the middle level as it was. */
function evened(field: Float32Array, w: number, h: number, size: number) {
  const mean = field.reduce((s, v) => s + v, 0) / field.length
  const across = new Float32Array(w * h)
  const half = size / 2
  // A running mean along each row, then down each column, round the edges.
  for (let y = 0; y < h; y++) {
    let sum = 0
    for (let x = -half; x < half; x++) sum += field[y * w + ((x + w) % w)]
    for (let x = 0; x < w; x++) {
      across[y * w + x] = sum / size
      sum += field[y * w + ((x + half) % w)] - field[y * w + ((x - half + w) % w)]
    }
  }
  for (let x = 0; x < w; x++) {
    let sum = 0
    for (let y = -half; y < half; y++) sum += across[((y + h) % h) * w + x]
    for (let y = 0; y < h; y++) {
      const low = sum / size
      sum += across[((y + half) % h) * w + x] - across[((y - half + h) % h) * w + x]
      field[y * w + x] += mean - low
    }
  }
}

/** The slopes of a repeating height field, as a normal map. */
function normalsOf(height: Float32Array, w: number, h: number, bump: number) {
  return canvasOf(w, h, (d) => {
    for (let y = 0; y < h; y++) {
      const up = ((y + h - 1) % h) * w
      const dn = ((y + 1) % h) * w
      for (let x = 0; x < w; x++) {
        const l = height[y * w + ((x + w - 1) % w)]
        const r = height[y * w + ((x + 1) % w)]
        const nx = (l - r) * bump
        // The canvas's rows run down, the texture's up.
        const ny = (height[dn + x] - height[up + x]) * bump
        const k = 1 / Math.sqrt(nx * nx + ny * ny + 1)
        const i = (y * w + x) * 4
        d[i] = (nx * k * 0.5 + 0.5) * 255
        d[i + 1] = (ny * k * 0.5 + 0.5) * 255
        d[i + 2] = (k * 0.5 + 0.5) * 255
        d[i + 3] = 255
      }
    }
  })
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
  const [w, h] = r.px
  const height = new Float32Array(w * h)
  const tone = new Float32Array(w * h)
  const rough = new Float32Array(w * h)
  let tones = false
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      const p = r.at((x + 0.5) / w, (y + 0.5) / h)
      height[i] = p.h
      tone[i] = p.tone
      rough[i] = p.rough
      if (p.tone !== 1) tones = true
    }
  }
  if (r.even) {
    evened(height, w, h, r.even)
    evened(tone, w, h, r.even)
  }
  const map = tones
    ? canvasOf(w, h, (d) => {
        for (let i = 0; i < w * h; i++) {
          const t = tone[i]
          d[i * 4] = t * 255
          d[i * 4 + 1] = (r.warm ? Math.pow(t, 1.18) : t) * 255
          d[i * 4 + 2] = (r.warm ? Math.pow(t, 1.4) : t) * 255
          d[i * 4 + 3] = 255
        }
      })
    : null
  // Roughness is read from green (metalness from blue): 200 stands for 1, so it can go over.
  const shine = canvasOf(w, h, (d) => {
    for (let i = 0; i < w * h; i++) {
      d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = Math.min(255, rough[i] * ROUGH_ONE)
      d[i * 4 + 3] = 255
    }
  })
  const out: Maps = {
    map: map && repeating(map, r.cm, true),
    normalMap: repeating(normalsOf(height, w, h, r.bump * (w / 256)), r.cm),
    roughnessMap: feel === 'weave' || feel === 'knit' ? null : repeating(shine, r.cm),
    relief: r.relief,
  }
  feels.set(feel, out)
  return out
}

/** The level in a roughness map that leaves a material's roughness as it is. */
const ROUGH_ONE = 200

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

/**
 * The relief and shine of a laid finish, from a drawing of how high each spot is (`heights`: light is high; its color
 * drawing's grain and veins, faintly, in `from`), the size and layout of the color's. `soft` rounds the edges over.
 */
export function reliefOf(heights: HTMLCanvasElement, bump: number, rough: (height: number) => number) {
  const { width: w, height: h } = heights
  const data = heights.getContext('2d')!.getImageData(0, 0, w, h).data
  const field = new Float32Array(w * h)
  for (let i = 0; i < w * h; i++) field[i] = data[i * 4] / 255
  const normal = new THREE.CanvasTexture(normalsOf(field, w, h, bump))
  const shine = new THREE.CanvasTexture(
    canvasOf(w, h, (d) => {
      for (let i = 0; i < w * h; i++) {
        d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = Math.min(255, rough(field[i]) * 255)
        d[i * 4 + 3] = 255
      }
    }),
  )
  for (const t of [normal, shine]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.anisotropy = 8
  }
  return { normal, shine }
}
