/**
 * A slim cabinet hung on a bathroom's wall: open shelves from its bottom to its top, or in its upper half, the lower half
 * behind a door. The 3D view builds it from this, and its lights go in under each of its shelves by it.
 */
import { styleOf } from './symbols'
import type { PlanSymbol } from './types'

export const BATH_SHELF = 'bath-shelf'

/** How thick its boards are (cm). */
export const SHELF_BOARD = 1.6

/** How far apart its shelves are, or a little more or less (cm). */
const APART = 30

/** Its boards across it, how high each is underneath; its open shelves, each from a up to b; and how high its door goes, if it has one. */
export function bathShelf(sym: PlanSymbol) {
  const h = sym.height
  const t = SHELF_BOARD
  const door = styleOf(sym) === 'half' ? h / 2 : 0
  // The bottom of the open part: its own, or the board over the door's half.
  const from = door ? door - t : 0
  const n = Math.max(1, Math.round((h - t - from) / APART))
  const step = (h - t - from) / n
  const boards = Array.from({ length: n + 1 }, (_, i) => from + i * step)
  return {
    boards: door ? [0, ...boards] : boards,
    open: boards.slice(0, -1).map((y, i): [number, number] => [y + t, boards[i + 1]]),
    door,
  }
}
