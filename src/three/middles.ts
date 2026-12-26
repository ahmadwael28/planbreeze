/**
 * The middle color of pictures: what a surface with one on it sends on round the room, to light bouncing off it (see
 * bounce). Known as a picture's drawn, or read from it once.
 */
import * as THREE from 'three'

/** Its color (linear, where it's solid), and what it gives off as light (as strong as it's solid). */
export interface Middle {
  color: number[]
  glow: number[]
}

const PLAIN: Middle = { color: [1, 1, 1], glow: [1, 1, 1] }
const middles = new WeakMap<object, Middle>()

const LINEAR = Float32Array.from({ length: 256 }, (_, i) => {
  const v = i / 255
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
})

/** The middle of some pixels (red, green, blue, solid), every `step`-th of them. */
export function middleOfPixels(d: ArrayLike<number>, step = 1, srgb = true): Middle {
  const color = [0, 0, 0]
  let solid = 0
  let n = 0
  for (let i = 0; i + 3 < d.length; i += 4 * step) {
    const a = d[i + 3] / 255
    solid += a
    n++
    for (let k = 0; k < 3; k++) color[k] += (srgb ? LINEAR[d[i + k]] : d[i + k] / 255) * a
  }
  return { color: color.map((v) => v / Math.max(solid, 1e-6)), glow: color.map((v) => v / Math.max(n, 1)) }
}

/** A picture (in sRGB) drawn from these pixels. */
export function knowMiddle(picture: object, pixels: ArrayLike<number>) {
  middles.set(picture, middleOfPixels(pixels, 37))
}

export function middleOf(t: THREE.Texture | null | undefined): Middle {
  const image = t?.image as (CanvasImageSource & { width: number; height: number }) | undefined
  if (!t || !image) return PLAIN
  const hit = middles.get(image)
  if (hit) return hit
  let out = PLAIN
  try {
    const N = 32
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = N
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(image, 0, 0, N, N)
    out = middleOfPixels(ctx.getImageData(0, 0, N, N).data, 1, t.colorSpace === THREE.SRGBColorSpace)
  } catch {
    // A picture that can't be read: as if it were plain.
  }
  middles.set(image, out)
  return out
}
