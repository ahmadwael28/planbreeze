/**
 * Draws the textures of materials and finishes, pixel by pixel: what a material feels like close up (wood grain, woven
 * cloth…) and laid finishes (tiles, planks, wallpaper), with their relief and shine. Slow work, so it's done off the
 * page's own thread where it can be (see textureStore), and nothing here needs the page: only canvases, which both have.
 */
import { finishOf, surfaceLayout } from '@/model/finishes'
import type { FloorPiece, Place } from '@/model/finishes'
import { cellKey, tileIndex, tileStyle } from '@/model/tiles'
import type { TileGrid } from '@/model/tiles'
import type { Surface } from '@/model/types'

export type Feel = 'wood' | 'weave' | 'knit' | 'brushed' | 'plaster' | 'lacquer' | 'leaf' | 'stoneware'

type Canvas = HTMLCanvasElement | OffscreenCanvas
type Ctx = CanvasRenderingContext2D
type Photo = HTMLImageElement | ImageBitmap | undefined

/** Pictures w × h px (red, green, blue, solid; rows from the top): its color, its relief as a normal map, and how rough it is. */
export interface Drawing {
  w: number
  h: number
  map: Uint8ClampedArray<ArrayBuffer> | null
  normal: Uint8ClampedArray<ArrayBuffer> | null
  shine: Uint8ClampedArray<ArrayBuffer> | null
}

/** Something to draw: a feel; a finish, one repeat of it; or a surface laid with several tiles, all over (see drawMix). */
export type Job = { feel: Feel } | { surface: Surface; place: Place; photo?: Photo }

export const drawJob = (job: Job): Drawing => ('feel' in job ? drawFeel(job.feel) : drawFinish(job.surface, job.place, job.photo))

function canvasOf(w: number, h: number): Canvas {
  if (typeof document === 'undefined') return new OffscreenCanvas(w, h)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  return canvas
}

/** What draws on a canvas: kept where it's quick to read back, as every one here is. */
const contextOf = (canvas: Canvas) => (canvas as HTMLCanvasElement).getContext('2d', { willReadFrequently: true })!

const pixelsOf = (canvas: Canvas) => contextOf(canvas).getImageData(0, 0, canvas.width, canvas.height).data as Uint8ClampedArray<ArrayBuffer>

const widthOf = (p: HTMLImageElement | ImageBitmap) => ('naturalWidth' in p ? p.naturalWidth : p.width)
const heightOf = (p: HTMLImageElement | ImageBitmap) => ('naturalHeight' in p ? p.naturalHeight : p.height)

function pixels(w: number, h: number, fill: (data: Uint8ClampedArray) => void) {
  const data = new Uint8ClampedArray(w * h * 4)
  fill(data)
  return data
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

export interface Recipe {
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

export function recipe(feel: Feel): Recipe {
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
  return pixels(w, h, (d) => {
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

/** The level in a roughness map that leaves a material's roughness as it is. */
export const ROUGH_ONE = 200

function drawFeel(feel: Feel): Drawing {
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
    ? pixels(w, h, (d) => {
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
  const shine = () =>
    pixels(w, h, (d) => {
      for (let i = 0; i < w * h; i++) {
        d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = Math.min(255, rough[i] * ROUGH_ONE)
        d[i * 4 + 3] = 255
      }
    })
  return { w, h, map, normal: normalsOf(height, w, h, r.bump * (w / 256)), shine: feel === 'weave' || feel === 'knit' ? null : shine() }
}

/**
 * The relief and shine of a laid finish, from a drawing of how high each spot is (`heights`: light is high; its color
 * drawing's grain and veins, faintly, in `from`), the size and layout of the color's. `soft` rounds the edges over.
 */
function reliefOf(heights: Canvas, bump: number, rough: (height: number) => number) {
  const { width: w, height: h } = heights
  const data = contextOf(heights).getImageData(0, 0, w, h).data
  const field = new Float32Array(w * h)
  for (let i = 0; i < w * h; i++) field[i] = data[i * 4] / 255
  const normal = normalsOf(field, w, h, bump)
  const shine = pixels(w, h, (d) => {
    for (let i = 0; i < w * h; i++) {
      d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = Math.min(255, rough(field[i]) * 255)
      d[i * 4 + 3] = 255
    }
  })
  return { normal, shine }
}

function random(seed: number) {
  let s = (seed * 2654435761) >>> 0 || 1
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296
}

/** A hex color made lighter (f > 0) or darker. */
function shade(hex: string, f: number) {
  const n = parseInt(hex.slice(1), 16)
  const ch = (v: number) => Math.round(Math.min(255, Math.max(0, v * (1 + f))))
    .toString(16)
    .padStart(2, '0')
  return `#${ch(n >> 16)}${ch((n >> 8) & 255)}${ch(n & 255)}`
}

const lightness = (hex: string) => {
  const n = parseInt(hex.slice(1), 16)
  return (0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255
}

/** Fine noise over the whole canvas: carpet pile, cement, paper. */
function grain(ctx: Ctx, W: number, H: number, amount: number, seed: number) {
  const rand = random(seed)
  const img = ctx.getImageData(0, 0, W, H)
  for (let i = 0; i < img.data.length; i += 4) {
    const k = 1 + (rand() - 0.5) * 2 * amount
    img.data[i] *= k
    img.data[i + 1] *= k
    img.data[i + 2] *= k
  }
  ctx.putImageData(img, 0, 0)
}

/** Draw something at every copy of the block around (0, 0), so it carries on across the block's edges. */
function wrapped(W: number, H: number, draw: (dx: number, dy: number) => void) {
  for (const dx of [-W, 0, W]) for (const dy of [-H, 0, H]) draw(dx, dy)
}

/** A wallpaper design in its color, over a whole repeat (ppcm pixels per cm). */
function wallpaper(ctx: Ctx, design: string, base: string, W: number, H: number, ppcm: number) {
  const dark = lightness(base) < 0.4
  const ink = dark ? shade(base, 0.55) : shade(base, -0.28)
  const soft = dark ? shade(base, 0.25) : shade(base, -0.1)
  ctx.fillStyle = base
  ctx.fillRect(0, 0, W, H)
  const rand = random(design.length * 31)
  if (design === 'linen') {
    // A woven look: fine threads both ways.
    for (let i = 0; i < 1400; i++) {
      const vertical = rand() < 0.5
      ctx.strokeStyle = rand() < 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.07)'
      ctx.lineWidth = 0.6 + rand()
      const x = rand() * W
      const y = rand() * H
      const l = (2 + rand() * 6) * ppcm
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(vertical ? x : x + l, vertical ? y + l : y)
      ctx.stroke()
    }
  } else if (design === 'stripes') {
    // Wide stripes with a pinstripe between.
    const n = 4
    const sw = W / n
    for (let i = 0; i < n; i++) {
      if (i % 2) {
        ctx.fillStyle = soft
        ctx.fillRect(i * sw, 0, sw, H)
      }
      ctx.fillStyle = ink
      ctx.fillRect(i * sw - 0.15 * ppcm, 0, 0.3 * ppcm, H)
    }
  } else if (design === 'geometric') {
    // An art deco lattice of diamonds, with a fan in each.
    ctx.strokeStyle = ink
    ctx.lineWidth = 0.35 * ppcm
    const cells = 2
    const cw = W / cells
    const ch = H / cells
    for (let i = 0; i <= cells; i++) {
      for (let j = 0; j <= cells; j++) {
        const cx = i * cw
        const cy = j * ch
        ctx.beginPath()
        ctx.moveTo(cx, cy - ch / 2)
        ctx.lineTo(cx + cw / 2, cy)
        ctx.lineTo(cx, cy + ch / 2)
        ctx.lineTo(cx - cw / 2, cy)
        ctx.closePath()
        ctx.stroke()
        for (let k = 1; k <= 3; k++) {
          ctx.beginPath()
          ctx.arc(cx, cy + ch / 2, (k * ch) / 9, Math.PI * 1.25, Math.PI * 1.75)
          ctx.stroke()
        }
      }
    }
  } else {
    // Botanical: leaves on stems, scattered over the repeat.
    for (let i = 0; i < 26; i++) {
      const x = rand() * W
      const y = rand() * H
      const a = rand() * Math.PI * 2
      const l = (4 + rand() * 5) * ppcm
      const color = rand() < 0.5 ? ink : soft
      wrapped(W, H, (dx, dy) => {
        ctx.save()
        ctx.translate(x + dx, y + dy)
        ctx.rotate(a)
        ctx.fillStyle = color
        ctx.strokeStyle = color
        ctx.lineWidth = 0.25 * ppcm
        ctx.beginPath()
        ctx.moveTo(0, 0)
        ctx.lineTo(0, -l * 1.5)
        ctx.stroke()
        for (let k = 0; k < 4; k++) {
          const t = -l * (0.35 + k * 0.3)
          for (const side of [-1, 1]) {
            ctx.beginPath()
            ctx.ellipse(side * l * 0.22, t, l * 0.24, l * 0.1, side * 0.6, 0, Math.PI * 2)
            ctx.fill()
          }
        }
        ctx.restore()
      })
    }
  }
  grain(ctx, W, H, 0.02, 11)
}

/** How one piece looks: its color, or a photo of the real thing (a tile in a mix of several has its own). */
interface PieceStyle {
  color: string
  photo: Photo
}

/**
 * Draws a finish's pieces onto a canvas of W × H px at `ppcm` px per cm: each in its style (color or photo), with a
 * touch of variation from piece to piece, wood grain, marble veins… and the joint around it. `joint` is what goes
 * between them (fill the canvas with it first).
 */
function piecePainter(ctx: Ctx, s: Surface, place: Place, f: ReturnType<typeof finishOf>, ppcm: number, W: number, H: number) {
  const kind = f.def.kind
  const tile = kind === 'tile'
  const slats = kind === 'slats'
  const dark0 = lightness(f.color) < 0.35
  const joint = tile ? (dark0 ? '#2b2b2c' : shade(f.color, -0.16)) : slats ? shade(f.color, dark0 ? -0.5 : -0.62) : 'rgba(30,20,12,0.55)'
  const draw = (piece: FloorPiece, dx: number, dy: number, { color: base, photo }: PieceStyle) => {
    const dark = lightness(base) < 0.35
    // Wood-look porcelain gets wood grain, not a stone's speckle.
    const woody = /wood/i.test(f.def.colors.find((c) => c.hex === base)?.name ?? '')
    const vein = s.finish === 'marble' ? (dark ? 'rgba(235,235,235,0.55)' : base === '#f3eee5' ? 'rgba(176,140,80,0.5)' : 'rgba(120,112,104,0.32)') : ''
    const pts = piece.pts.map((p) => ({ x: p.x * ppcm + dx, y: p.y * ppcm + dy }))
    const xs = pts.map((p) => p.x)
    const ys = pts.map((p) => p.y)
    if (Math.max(...xs) < 0 || Math.min(...xs) > W || Math.max(...ys) < 0 || Math.min(...ys) > H) return
    const rand = random(piece.id * 131 + 17)
    const outline = () => {
      ctx.beginPath()
      pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)))
      ctx.closePath()
    }
    ctx.save()
    outline()
    ctx.clip()
    // The piece's extent along its length and across, around its middle.
    const a = piece.axis
    const nrm = { x: -a.y, y: a.x }
    const along = pts.map((p) => p.x * a.x + p.y * a.y)
    const across = pts.map((p) => p.x * nrm.x + p.y * nrm.y)
    const len = Math.max(...along) - Math.min(...along)
    const wid = Math.max(...across) - Math.min(...across)
    const ma = (Math.max(...along) + Math.min(...along)) / 2
    const mn = (Math.max(...across) + Math.min(...across)) / 2
    const cx = a.x * ma + nrm.x * mn
    const cy = a.y * ma + nrm.y * mn
    if (photo) {
      // The photo along the piece (its long side along the piece's), each a touch lighter or darker; on floors some
      // are turned round as a tiler would, on walls they stay the right way up.
      ctx.translate(cx, cy)
      ctx.rotate(Math.atan2(a.y, a.x) + (place === 'floor' && rand() < 0.5 ? Math.PI : 0))
      if (heightOf(photo) > widthOf(photo) * 1.05) {
        ctx.rotate(Math.PI / 2)
        ctx.drawImage(photo, -wid / 2, -len / 2, wid, len)
      } else ctx.drawImage(photo, -len / 2, -wid / 2, len, wid)
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      const v = (rand() - 0.5) * 0.08
      ctx.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`
      ctx.fill()
    } else {
      const spread = tile ? (s.finish === 'marble' ? 0.03 : 0.045) : s.finish === 'spc' ? 0.06 : slats ? 0.05 : 0.1
      ctx.fillStyle = shade(base, (rand() - 0.5) * 2 * spread)
      ctx.fill()
      if (tile && !woody) {
        if (s.finish === 'marble') {
          // Veins wandering across the slab, and soft clouds.
          for (let i = 0; i < 5; i++) {
            const r = Math.max(len, wid) * (0.3 + rand() * 0.5)
            const g = ctx.createRadialGradient(cx + (rand() - 0.5) * len, cy + (rand() - 0.5) * wid, 0, cx, cy, r)
            g.addColorStop(0, dark ? 'rgba(255,255,255,0.04)' : 'rgba(120,110,100,0.06)')
            g.addColorStop(1, 'rgba(0,0,0,0)')
            ctx.fillStyle = g
            ctx.fillRect(cx - len, cy - len, len * 2, len * 2)
          }
          ctx.strokeStyle = vein
          for (let i = 0; i < 2 + Math.floor(rand() * 3); i++) {
            ctx.lineWidth = 0.6 + rand() * 2.2
            ctx.beginPath()
            const p0 = { x: cx - (a.x * len) / 2 + nrm.x * (rand() - 0.5) * wid * 1.4, y: cy - (a.y * len) / 2 + nrm.y * (rand() - 0.5) * wid * 1.4 }
            const at = (t: number, o: number) => ({ x: cx + a.x * t * len + nrm.x * o * wid, y: cy + a.y * t * len + nrm.y * o * wid })
            const c1 = at(-1 / 6, rand() - 0.5)
            const c2 = at(1 / 6, rand() - 0.5)
            const p1 = at(0.55, (rand() - 0.5) * 1.4)
            ctx.moveTo(p0.x, p0.y)
            ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, p1.x, p1.y)
            ctx.stroke()
          }
        } else if (s.finish === 'ceramic') {
          // A fine speckle in the glaze.
          for (let i = 0; i < 50; i++) {
            ctx.fillStyle = rand() < 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.06)'
            ctx.beginPath()
            ctx.arc(cx + (rand() - 0.5) * len * a.x + (rand() - 0.5) * wid * nrm.x, cy + (rand() - 0.5) * len * a.y + (rand() - 0.5) * wid * nrm.y, 0.6 + rand() * 1.2, 0, Math.PI * 2)
            ctx.fill()
          }
        } else {
          // Porcelain: a gentle clouding, a little lighter here and darker there, with no edges to it.
          for (let i = 0; i < 6; i++) {
            const x = cx + (rand() - 0.5) * len * a.x + (rand() - 0.5) * wid * nrm.x
            const y = cy + (rand() - 0.5) * len * a.y + (rand() - 0.5) * wid * nrm.y
            const r = Math.max(len, wid) * (0.25 + rand() * 0.35)
            const g = ctx.createRadialGradient(x, y, 0, x, y, r)
            const tone = rand() < 0.5 ? '0,0,0' : '255,255,255'
            g.addColorStop(0, `rgba(${tone},0.035)`)
            g.addColorStop(1, `rgba(${tone},0)`)
            ctx.fillStyle = g
            ctx.fillRect(x - r, y - r, r * 2, r * 2)
          }
        }
      } else {
        if (slats) {
          // Rounded off: lighter down the middle, shaded toward the grooves.
          const g = ctx.createLinearGradient(cx - (nrm.x * wid) / 2, cy - (nrm.y * wid) / 2, cx + (nrm.x * wid) / 2, cy + (nrm.y * wid) / 2)
          g.addColorStop(0, 'rgba(0,0,0,0.22)')
          g.addColorStop(0.35, 'rgba(255,255,255,0.06)')
          g.addColorStop(0.65, 'rgba(255,255,255,0.03)')
          g.addColorStop(1, 'rgba(0,0,0,0.3)')
          ctx.fillStyle = g
          ctx.fill()
        }
        // Wood grain along the plank, and a knot now and then.
        const lines = Math.max(slats ? 3 : 6, Math.round(wid / 1.6))
        const grained = !slats || !['#2a2a2b', '#ecebe7', '#8e8b86'].includes(base)
        for (let i = 0; grained && i < lines; i++) {
          const off = (rand() - 0.5) * wid
          const amp = 0.4 + rand() * 1.6
          const freq = 1 + rand() * 3
          const ph = rand() * 6
          ctx.strokeStyle = rand() < 0.8 ? `rgba(60,35,15,${0.05 + rand() * 0.1})` : `rgba(255,240,220,${0.05 + rand() * 0.07})`
          ctx.lineWidth = 0.5 + rand() * 1.1
          ctx.beginPath()
          for (let t = -0.55; t <= 0.551; t += 0.05) {
            const o = off + Math.sin(t * freq * Math.PI * 2 + ph) * amp
            const x = cx + a.x * t * len + nrm.x * o
            const y = cy + a.y * t * len + nrm.y * o
            if (t === -0.55) ctx.moveTo(x, y)
            else ctx.lineTo(x, y)
          }
          ctx.stroke()
        }
        if (!slats && !tile && s.finish !== 'spc' && rand() < 0.18) {
          const t = (rand() - 0.5) * 0.7
          const kx = cx + a.x * t * len + nrm.x * (rand() - 0.5) * wid * 0.5
          const ky = cy + a.y * t * len + nrm.y * (rand() - 0.5) * wid * 0.5
          for (const [r, al] of [
            [wid * 0.18, 0.12],
            [wid * 0.1, 0.25],
          ]) {
            ctx.fillStyle = `rgba(55,30,12,${al})`
            ctx.beginPath()
            ctx.ellipse(kx, ky, r * 2.2, r, Math.atan2(a.y, a.x), 0, Math.PI * 2)
            ctx.fill()
          }
        }
      }
    }
    ctx.restore()
    if (slats) return
    // The joint around it.
    outline()
    ctx.strokeStyle = joint
    ctx.lineWidth = tile ? Math.max(1.2, (f.def.grout ?? 0.2) * ppcm) : Math.max(0.8, 0.12 * ppcm)
    ctx.stroke()
  }
  return Object.assign(draw, { joint: tile || slats ? joint : f.color })
}

/**
 * How high each spot of a laid finish is, as greys: its joints low, each piece a touch higher or lower than the next, a
 * plank's or a tile's edges eased, slats rounded; and on it, faintly, the grain and veins of its drawing.
 */
class Heights {
  readonly canvas: Canvas
  private ctx: Ctx
  private joint: number
  private slats: boolean

  constructor(W: number, H: number, ppcm: number, f: ReturnType<typeof finishOf>) {
    this.canvas = canvasOf(W, H)
    this.ctx = contextOf(this.canvas)
    this.slats = f.def.kind === 'slats'
    this.joint = f.def.kind === 'tile' ? Math.max(1.6, (f.def.grout ?? 0.2) * ppcm) : Math.max(1.2, 0.14 * ppcm)
    this.ctx.fillStyle = grey(JOINT)
    this.ctx.fillRect(0, 0, W, H)
  }

  piece(piece: FloorPiece, ppcm: number, dx: number, dy: number) {
    const { ctx } = this
    const pts = piece.pts.map((p) => ({ x: p.x * ppcm + dx, y: p.y * ppcm + dy }))
    ctx.beginPath()
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)))
    ctx.closePath()
    const level = 0.78 + (random(piece.id * 131 + 17)() - 0.5) * 0.1
    if (this.slats) {
      // Round across it.
      const n = { x: -piece.axis.y, y: piece.axis.x }
      const across = pts.map((p) => p.x * n.x + p.y * n.y)
      const lo = Math.min(...across)
      const hi = Math.max(...across)
      const g = ctx.createLinearGradient(n.x * lo, n.y * lo, n.x * hi, n.y * hi)
      for (const [t, h] of [[0, 0.35], [0.12, 0.66], [0.5, 0.82], [0.88, 0.66], [1, 0.35]]) g.addColorStop(t, grey(h))
      ctx.fillStyle = g
      ctx.fill()
      return
    }
    ctx.fillStyle = grey(level)
    ctx.fill()
    // Down to the joint in two steps: an eased edge.
    ctx.lineWidth = this.joint * 2.1
    ctx.strokeStyle = grey((level + JOINT) / 2 + 0.12)
    ctx.stroke()
    ctx.lineWidth = this.joint
    ctx.strokeStyle = grey(JOINT)
    ctx.stroke()
  }

  /** Relief and shine, with the drawing's (`color`) own grain in them: `rough`, the finish's roughness. */
  done(color: Canvas, rough: number, wood: boolean) {
    const { width: w, height: h } = this.canvas
    const drawn = contextOf(color).getImageData(0, 0, w, h).data
    const img = this.ctx.getImageData(0, 0, w, h)
    const k = wood ? 0.22 : 0.05
    for (let i = 0; i < img.data.length; i += 4) {
      if (img.data[i] < 120) continue
      img.data[i] = Math.max(120, Math.min(255, img.data[i] + (drawn[i + 1] - 128) * k))
    }
    this.ctx.putImageData(img, 0, 0)
    return reliefOf(this.canvas, wood || this.slats ? 1.5 : 1.8, (v) => (v < 0.42 ? 0.92 : Math.min(1, rough * (1.28 - (v - 0.42) * (wood ? 0.85 : 0.5)))))
  }
}

const JOINT = 0.3
const grey = (v: number) => {
  const c = Math.round(v * 255)
  return `rgb(${c},${c},${c})`
}

/** How much of a finish (cm) one repeat of its drawing covers. */
export function blockOf(s: Surface, place: Place): [number, number] {
  return surfaceLayout(s, place)?.block ?? finishOf(s, place).size ?? [200, 200]
}

/** One repeat of a finish. */
function drawFinish(s: Surface, place: Place, photo: Photo): Drawing {
  const f = finishOf(s, place)
  const layout = surfaceLayout(s, place)
  const block = blockOf(s, place)
  const res = 1024
  const ppcm = res / Math.max(...block)
  const canvas = canvasOf(Math.max(8, Math.round(block[0] * ppcm)), Math.max(8, Math.round(block[1] * ppcm)))
  const ctx = contextOf(canvas)
  const W = canvas.width
  const H = canvas.height
  const base = f.color

  let heights: Heights | null = null
  if (!layout) {
    if (photo) {
      // A photo of a wallpaper or carpet: one repeat.
      ctx.drawImage(photo, 0, 0, W, H)
    } else if (f.def.kind === 'paper') {
      wallpaper(ctx, f.design?.id ?? 'linen', base, W, H, ppcm)
    } else {
      ctx.fillStyle = base
      ctx.fillRect(0, 0, W, H)
      const rand = random(7)
      if (s.finish === 'concrete') {
        // Soft clouds of lighter and darker trowel marks.
        for (let i = 0; i < 70; i++) {
          const x = rand() * W
          const y = rand() * H
          const r = (0.05 + rand() * 0.2) * W
          const g = ctx.createRadialGradient(x, y, 0, x, y, r)
          g.addColorStop(0, rand() < 0.5 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.06)')
          g.addColorStop(1, 'rgba(0,0,0,0)')
          ctx.fillStyle = g
          wrapped(W, H, (dx, dy) => ctx.fillRect(dx, dy, W, H))
        }
      }
      grain(ctx, W, H, s.finish === 'carpet' ? 0.08 : 0.025, 7)
    }
  } else {
    const draw = piecePainter(ctx, s, place, f, ppcm, W, H)
    ctx.fillStyle = draw.joint
    ctx.fillRect(0, 0, W, H)
    const style = { color: base, photo }
    heights = new Heights(W, H, ppcm, f)
    for (const p of layout.pieces)
      wrapped(W, H, (dx, dy) => {
        draw(p, dx, dy, style)
        heights!.piece(p, ppcm, dx, dy)
      })
  }
  const relief = heights?.done(canvas, f.roughness, f.def.kind === 'plank')
  return { w: W, h: H, map: pixelsOf(canvas), normal: relief?.normal ?? null, shine: relief?.shine ?? null }
}

/**
 * A surface laid with several tiles (see model/tiles), all of it: columns c0 to c1 and rows r0 to r1 of its grid, each
 * tile in its own photo or color, at `ppcm` px per cm.
 */
export function drawMix(s: Surface, place: Place, g: TileGrid, { c0, c1, r0, r1 }: { c0: number; c1: number; r0: number; r1: number }, ppcm: number, photos: (id: string | undefined) => Photo): Drawing {
  const f = finishOf(s, place)
  const x0 = c0 * g.len
  const y0 = r0 * g.w
  const canvas = canvasOf(Math.max(8, Math.round((c1 - c0 + 2) * g.len * ppcm)), Math.max(8, Math.round((r1 - r0 + 1) * g.w * ppcm)))
  const ctx = contextOf(canvas)
  const draw = piecePainter(ctx, s, place, f, ppcm, canvas.width, canvas.height)
  const heights = new Heights(canvas.width, canvas.height, ppcm, f)
  ctx.fillStyle = draw.joint
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  const styles = Array.from({ length: (s.mix?.length ?? 0) + 1 }, (_, k) => {
    const st = tileStyle(s, k)
    return { color: st.color ?? f.color, photo: st.image ? photos(st.image) : undefined }
  })
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const sh = g.offset && ((r % 2) + 2) % 2 === 1 ? g.len / 2 : 0
      const x = c * g.len + sh
      const y = r * g.w
      const piece = {
        pts: [
          { x, y },
          { x: x + g.len, y },
          { x: x + g.len, y: y + g.w },
          { x, y: y + g.w },
        ],
        axis: { x: 1, y: 0 },
        id: (((r * 31 + c * 17) % 97) + 97) % 97,
      }
      draw(piece, -x0 * ppcm, -y0 * ppcm, styles[tileIndex(s, cellKey({ c, r }))])
      heights.piece(piece, ppcm, -x0 * ppcm, -y0 * ppcm)
    }
  }
  const relief = heights.done(canvas, f.roughness, f.def.kind === 'plank')
  return { w: canvas.width, h: canvas.height, map: pixelsOf(canvas), normal: relief.normal, shine: relief.shine }
}
