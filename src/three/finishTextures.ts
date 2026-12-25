/**
 * Textures for floor and wall finishes, at true size: a layout block of tiles with their joints, planks with wood grain
 * or slats with grooves; a plain surface (carpet, microcement) or a wallpaper design; or a photo of the real thing, laid
 * tile by tile (or repeated, for wallpaper). Each is drawn once and shared; surfaces get their own copy, laid from their
 * corner at the finish's angle.
 */
import * as THREE from 'three'
import { bbox } from '@/model/geometry'
import { finishOf, surfaceLayout } from '@/model/finishes'
import type { FloorPiece, Place } from '@/model/finishes'
import { cellKey, cellRange, hasMix, tileGrid, tileIndex, tileStyle } from '@/model/tiles'
import type { TileGrid } from '@/model/tiles'
import type { Point, Room, Surface } from '@/model/types'
import { dress, reliefOf } from './surfaces'

/** A photo to lay instead of a color (decoded; see lib/images). */
export type Photo = HTMLImageElement | undefined

/** The project's photos by id, decoded (for surfaces laid with several tiles). */
export type Photos = (id: string | undefined) => Photo

/** A finish drawn: its color, its relief and shine (if it's laid in pieces), and how much of it a repeat covers (cm). */
interface Drawn {
  texture: THREE.Texture
  relief?: { normal: THREE.Texture; shine: THREE.Texture }
  block: [number, number]
}

const cache = new Map<string, Drawn>()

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
function grain(ctx: CanvasRenderingContext2D, W: number, H: number, amount: number, seed: number) {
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
function wallpaper(ctx: CanvasRenderingContext2D, design: string, base: string, W: number, H: number, ppcm: number) {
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
function piecePainter(ctx: CanvasRenderingContext2D, s: Surface, place: Place, f: ReturnType<typeof finishOf>, ppcm: number, W: number, H: number) {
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
      if (photo.naturalHeight > photo.naturalWidth * 1.05) {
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
  readonly canvas = document.createElement('canvas')
  private ctx: CanvasRenderingContext2D
  private joint: number
  private slats: boolean

  constructor(W: number, H: number, ppcm: number, f: ReturnType<typeof finishOf>) {
    this.canvas.width = W
    this.canvas.height = H
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true })!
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
  done(color: HTMLCanvasElement, rough: number, wood: boolean) {
    const { width: w, height: h } = this.canvas
    const drawn = color.getContext('2d')!.getImageData(0, 0, w, h).data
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

/** A shared texture for a finish, and the size (cm) one repeat of it covers. Null for paint. */
export function surfaceTexture(s: Surface, place: Place = 'floor', photo?: Photo): Drawn | null {
  const f = finishOf(s, place)
  if (f.def.kind === 'paint') return null
  const key = JSON.stringify([place, s.finish, f.color, f.size, f.pattern, f.design?.id, photo ? s.image : ''])
  const hit = cache.get(key)
  if (hit) return hit
  const layout = surfaceLayout(s, place)
  const block: [number, number] = layout ? layout.block : (f.size ?? [200, 200])
  const res = 1024
  const ppcm = res / Math.max(...block)
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(8, Math.round(block[0] * ppcm))
  canvas.height = Math.max(8, Math.round(block[1] * ppcm))
  const ctx = canvas.getContext('2d')!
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
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.anisotropy = 8
  const out: Drawn = { texture, block, ...(heights && { relief: heights.done(canvas, f.roughness, f.def.kind === 'plank') }) }
  cache.set(key, out)
  return out
}

/**
 * A surface's own copy of its finish's texture, laid from (u0, v0) of its texture coordinates (cm) at the finish's
 * angle; disposed with it.
 */
function laidTexture(s: Surface, place: Place, photo: Photo, u0: number, v0: number, grid?: TileGrid | null) {
  const tex = surfaceTexture(s, place, photo)
  if (!tex) return null
  // Tiles laid from their grid's corner (on a wall, placed for its cut tiles).
  const o = grid ? cornerInFrame(grid) : { x: 0, y: 0 }
  const angle = surfaceLayout(s, place)?.angle ?? 0
  const copy = (from: THREE.Texture) => {
    const t = from.clone()
    t.userData.roomCopy = true
    return lay(t, angle, tex.block, u0, v0, o.x, o.y)
  }
  return { map: copy(tex.texture), normal: tex.relief && copy(tex.relief.normal), shine: tex.relief && copy(tex.relief.shine) }
}

type Laid = ReturnType<typeof laidTexture>

/** A finish's material: its textures, or how a plain one feels close up. */
function finished(s: Surface, place: Place, laid: Laid) {
  const f = finishOf(s, place)
  const m = new THREE.MeshStandardMaterial({ map: laid?.map ?? null, color: laid ? '#ffffff' : f.color, roughness: f.roughness, metalness: 0 })
  if (laid?.normal && laid.shine) {
    m.normalMap = laid.normal
    m.normalScale.setScalar(0.55)
    m.roughnessMap = laid.shine
    m.roughness = 1
  } else {
    const drawn = m.map
    dress(m, s.finish === 'carpet' ? 'knit' : f.def.kind === 'paper' ? 'weave' : s.finish === 'concrete' ? 'lacquer' : 'plaster')
    // Its own drawing, not the feel's color; a papered or painted wall, faintly.
    m.map = drawn
    if (s.finish !== 'carpet') m.normalScale.multiplyScalar(0.5)
  }
  return m
}

/** Where a grid's corner is in its frame turned about the surface's start (not its own corner), as `lay` takes it. */
function cornerInFrame(g: TileGrid) {
  const a = (g.angle * Math.PI) / 180
  const c = Math.cos(a)
  const s = Math.sin(a)
  return { x: c * g.origin.x + s * g.origin.y, y: -s * g.origin.x + c * g.origin.y }
}

/**
 * Lays a texture covering `block` (cm) at a layout's `angle` (degrees) from (u0, v0) of the texture coordinates; drawn
 * from (x0, y0) of the layout's frame. Turned the way the plan turns it (see model/tiles), so both agree.
 */
function lay(t: THREE.Texture, angleDeg: number, block: [number, number], u0: number, v0: number, x0 = 0, y0 = 0) {
  const angle = (-angleDeg * Math.PI) / 180
  const c = Math.cos(angle)
  const sn = Math.sin(angle)
  const sx = 1 / block[0]
  const sy = 1 / block[1]
  t.repeat.set(sx, sy)
  t.rotation = angle
  // From (x0, y0) of the frame (the canvas's rows run down while the texture's run up; a whole repeat makes no odds).
  t.offset.set(-sx * (c * u0 + sn * v0) - sx * x0, -sy * (-sn * u0 + c * v0) + sy * y0)
  t.needsUpdate = true
  return t
}

/**
 * A texture for a surface laid with several tiles (see model/tiles), drawn once over its whole extent `pts` (surface
 * coordinates, y down; from the surface's origin): each tile in its own photo or color, laid from (u0, v0) of the
 * texture coordinates. Not shared: disposed with the surface.
 */
function mixedTexture(s: Surface, place: Place, g: TileGrid, pts: Point[], photos: Photos, u0: number, v0: number) {
  const f = finishOf(s, place)
  const { c0, c1, r0, r1 } = cellRange(g, pts)
  const x0 = c0 * g.len
  const y0 = r0 * g.w
  const Wcm = (c1 - c0 + 2) * g.len
  const Hcm = (r1 - r0 + 1) * g.w
  // Fine enough for a tile's photo, and within what phones take.
  const ppcm = Math.min(4, 2048 / Math.max(Wcm, Hcm))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(8, Math.round(Wcm * ppcm))
  canvas.height = Math.max(8, Math.round(Hcm * ppcm))
  const ctx = canvas.getContext('2d')!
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
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.anisotropy = 8
  const relief = heights.done(canvas, f.roughness, f.def.kind === 'plank')
  const o = cornerInFrame(g)
  const place1 = (t: THREE.Texture) => {
    t.userData.roomCopy = true
    return lay(t, g.angle, [Wcm, Hcm], u0, v0, x0 + o.x, y0 + o.y)
  }
  return { map: place1(texture), normal: place1(relief.normal), shine: place1(relief.shine) }
}

/**
 * A room's floor material: its finish's texture laid from the room's corner (texture coordinates are the plan's x and
 * -y, in cm).
 */
export function floorMaterial(room: Room, photo?: Photo, origin?: Point, photos?: Photos): THREE.MeshStandardMaterial {
  const floor = room.floor!
  // Laid from the room's corner (or the corner of the whole space it's open to, so it runs on across).
  const o = origin ?? (({ minX, minY }) => ({ x: minX, y: minY }))(bbox(room.points))
  const g = photos && hasMix(floor) ? tileGrid(floor, 'floor') : null
  const laid = g
    ? mixedTexture(floor, 'floor', g, room.points.map((p) => ({ x: p.x - o.x, y: p.y - o.y })), photos!, o.x, -o.y)
    : laidTexture(floor, 'floor', photo, o.x, -o.y)
  return finished(floor, 'floor', laid)
}

/**
 * A material for a wall finish, whose texture coordinates are the distance along the wall and the height up it (cm),
 * so tiles start at the floor.
 */
export function wallMaterial(s: Surface, photo?: Photo, extent?: { u0: number; u1: number; z0: number; z1: number }, photos?: Photos): THREE.MeshStandardMaterial {
  // Tiles on a wall are laid for its cut tiles, over the stretch of wall it is (`extent`).
  const grid = extent ? tileGrid(s, 'wall', extent) : null
  const g = grid && photos && hasMix(s) ? grid : null
  // Surface coordinates run along the wall and down from the floor (minus the height).
  const laid = g
    ? mixedTexture(s, 'wall', g, [
        { x: extent!.u0, y: -extent!.z0 },
        { x: extent!.u1, y: -extent!.z0 },
        { x: extent!.u1, y: -extent!.z1 },
        { x: extent!.u0, y: -extent!.z1 },
      ], photos!, 0, 0)
    : laidTexture(s, 'wall', photo, 0, 0, grid)
  return finished(s, 'wall', laid)
}
