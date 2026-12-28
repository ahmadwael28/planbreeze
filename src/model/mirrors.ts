/**
 * Mirrors on a bathroom's walls: one hung by itself (a `wall-mirror`, as wide and high as it's made) and a vanity's, over
 * it. Their shapes, frames and light are the same, and so is how they're drawn, built and lit; a vanity's go where
 * `vanityMirrors` says, by itself or as it's been made wider or moved here.
 */
import { vanityMirrors } from './symbols'
import type { PlanSymbol } from './types'

/** A mirror hung on the wall by itself. */
export const WALL_MIRROR = 'wall-mirror'

/** A mirror's frame: what it's called, and its color. */
export const MIRROR_FRAMES: Record<NonNullable<PlanSymbol['mirrorFrame']>, { name: string; hex: string; look: 'metal' | 'wood' | 'satin' }> = {
  black: { name: 'Black', hex: '#1f1f22', look: 'metal' },
  brass: { name: 'Brass', hex: '#b8913f', look: 'metal' },
  wood: { name: 'Wood', hex: '#a07850', look: 'wood' },
  white: { name: 'White', hex: '#f4f3ef', look: 'satin' },
}

/** How far a mirror's cut corners are cut along each side (cm), `w` wide and `h` high. */
export const mirrorCut = (w: number, h: number) => Math.min(14, Math.min(w, h) * 0.2)

/** Where a mirror hung by itself is lit (with its light on): behind it unless it's in its edge. */
export const wallMirrorLight = (sym: Pick<PlanSymbol, 'led' | 'mirrorLight'>): 'back' | 'front' | 'none' => (!sym.led ? 'none' : sym.mirrorLight === 'front' ? 'front' : 'back')

/** How wide a vanity's mirror can be made (cm). */
export const MIRROR_WIDTH = [20, 300] as const

const round1 = (v: number) => Math.round(v * 10) / 10

/** A vanity's mirror, or all of them together: how wide one is, and how far they start and end from the vanity's own ends (cm). */
export function mirrorPlace(sym: PlanSymbol) {
  const list = vanityMirrors(sym)
  if (!list.length) return null
  const from = Math.min(...list.map((m) => m.x - m.w / 2))
  const to = Math.max(...list.map((m) => m.x + m.w / 2))
  return { width: list[0].w, left: from + sym.width / 2, right: sym.width / 2 - to }
}

/** Move a vanity's mirror (changing `sym`) to `gap` from one of its ends; back over its sink, with no end given. */
export function moveMirror(sym: PlanSymbol, end?: 'left' | 'right', gap = 0) {
  // Where it is unmoved, and how much room it has to move in.
  const from = mirrorPlace({ ...sym, mirrorShift: 0 })
  const room = from ? from.left + from.right : 0
  if (!end || !from || room <= 0) return void delete sym.mirrorShift
  const left = Math.min(room, Math.max(0, end === 'left' ? gap : room - gap))
  sym.mirrorShift = round1(left - from.left)
  if (Math.abs(sym.mirrorShift) < 0.05) delete sym.mirrorShift
}

/** Make a vanity's mirror this wide (changing `sym`), or as wide as usual: one that's been moved keeps its gap at the end it's nearer. */
export function widenMirror(sym: PlanSymbol, width?: number) {
  const before = sym.mirrorShift !== undefined ? mirrorPlace(sym) : null
  if (width === undefined) delete sym.mirrorWidth
  else sym.mirrorWidth = Math.min(MIRROR_WIDTH[1], Math.max(MIRROR_WIDTH[0], width))
  if (before) moveMirror(sym, before.left <= before.right ? 'left' : 'right', Math.min(before.left, before.right))
}
