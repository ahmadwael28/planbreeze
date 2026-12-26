/**
 * Which of a room's lamps reach where in it: the room cut into cells of half a meter or so, each with the lamps that can
 * light anything in it (a bit for each). A surface's shader goes over those alone (see lamps), a few instead of fifty.
 *
 * Generous: a lamp left out of a cell gives it nothing that can be seen.
 */

/** A lamp, where it is: as `placeOf` gives it (see lamps). */
export interface Placed {
  kind: 'spot' | 'point' | 'rect'
  at: { x: number; y: number; z: number }
  way: { x: number; y: number; z: number }
  axis: { x: number; y: number; z: number }
  /** Strips: half their length (m); and how far any of it's any use (0: all the way). */
  half: number
  reach: number
  /** Spots: half their cone's angle. */
  angle: number
  /** How big what glows is, from its middle. */
  size: number
  /** How strong it is: candela, or for each meter of a strip. */
  strength: number
  /** What it shines in through, if it's in the next room. */
  through: { a: { x: number; z: number }; b: { x: number; z: number }; bottom: number; top: number } | null
}

export interface LampGrid {
  /** Its corner (m), how many cells to a meter each way, and how many cells there are. */
  from: [number, number, number]
  per: [number, number, number]
  cells: [number, number, number]
  /** Four words a cell (x first, then y, then z): bit n is lamp n (up to 96: the last word isn't used). */
  bits: Uint32Array
}

/** Less light than this on a surface can't be told from none. */
const FAINT = 0.002
const CELL = 0.55
const MOST = [16, 6, 16]
/** Doors and windows are in the walls round a room: that far out from it (m). */
const ROUND = 0.45

export function lampGrid(lo: [number, number, number], hi: [number, number, number], lamps: Placed[]): LampGrid {
  const from = lo.map((v) => v - ROUND) as LampGrid['from']
  const size = hi.map((v, i) => v + ROUND - from[i])
  const cells = size.map((s, i) => Math.max(1, Math.min(MOST[i], Math.round(s / CELL)))) as LampGrid['cells']
  const each = size.map((s, i) => s / cells[i])
  const half = each.map((s) => s / 2)
  const [hx, hy, hz] = half
  const round = Math.hypot(hx, hy, hz)
  const flat = Math.hypot(hx, hz)
  const bits = new Uint32Array(cells[0] * cells[1] * cells[2] * 4)
  lamps.forEach((l, n) => {
    const word = n >> 5
    const bit = (1 << (n & 31)) >>> 0
    const sin = Math.sin(l.angle)
    const cos = Math.cos(l.angle)
    const door = l.through && doorOf(l)
    let o = word
    for (let k = 0; k < cells[2]; k++) {
      const z = from[2] + (k + 0.5) * each[2] - l.at.z
      for (let j = 0; j < cells[1]; j++) {
        const y = from[1] + (j + 0.5) * each[1] - l.at.y
        for (let i = 0; i < cells[0]; i++, o += 4) {
          const x = from[0] + (i + 0.5) * each[0] - l.at.x
          // The cell's middle, from the lamp.
          let away: number
          if (l.kind === 'rect') {
            if (x * l.way.x + y * l.way.y + z * l.way.z + Math.abs(l.way.x) * hx + Math.abs(l.way.y) * hy + Math.abs(l.way.z) * hz <= 0) continue
            const t = Math.max(-l.half, Math.min(l.half, x * l.axis.x + y * l.axis.y + z * l.axis.z))
            away = Math.max(0.02, Math.hypot(x - l.axis.x * t, y - l.axis.y * t, z - l.axis.z * t) - round)
            if (l.reach && away > l.reach) continue
            if (l.strength * Math.min(2 / away, (2 * l.half) / (away * away)) < FAINT) continue
          } else {
            const d = Math.hypot(x, y, z)
            away = Math.max(0.05, d - round)
            if (l.strength / (away * away) < FAINT) continue
            if (l.kind === 'spot') {
              const along = x * l.way.x + y * l.way.y + z * l.way.z
              if (along < -round || Math.sqrt(Math.max(0, d * d - along * along)) * cos - along * sin > round) continue
            }
          }
          if (door && !door(x, y, z, flat, hy)) continue
          bits[o] |= bit
        }
      }
    }
  })
  return { from, per: each.map((s) => 1 / s) as LampGrid['per'], cells, bits }
}

/**
 * Whether light can get through a lamp's doorway to somewhere in a cell: its middle, from the lamp; how far its corners
 * are from that seen from above, and half its height.
 */
function doorOf(l: Placed) {
  const { a, b, top } = l.through!
  const [ax, az, bx, bz] = [a.x - l.at.x, a.z - l.at.z, b.x - l.at.x, b.z - l.at.z]
  const len = Math.hypot(bx - ax, bz - az) || 1
  // Square to the doorway, away from the lamp; how far off it is.
  let [nx, nz] = [-(bz - az) / len, (bx - ax) / len]
  let t = ax * nx + az * nz
  if (t < 0) [nx, nz, t] = [-nx, -nz, -t]
  const la = Math.hypot(ax, az) || 1
  const lb = Math.hypot(bx, bz) || 1
  // Which side of the line from the lamp by one end the other's on.
  const side = Math.sign(ax * bz - az * bx) || 1
  const rise = top - l.at.y
  return (x: number, y: number, z: number, flat: number, tall: number) => {
    const s = x * nx + z * nz - t
    // Not on this side of it (but in the doorway itself).
    if (s < -flat - 0.2) return false
    if (t < 0.05) return true
    const on = Math.max(0, s) / t
    // Its edges are soft, more the further.
    const soft = (0.01 + Math.max(0.05, l.size) * Math.min(on, 3)) * (1 + on) + 0.02
    if (s > flat + 0.2) {
      if (((ax * z - az * x) / la) * side < -flat - soft) return false
      if (((x * bz - z * bx) / lb) * side < -flat - soft) return false
    }
    // Over the light that gets in under its top.
    const high = rise + rise * (rise > 0 ? on + flat / t : Math.max(0, on - flat / t))
    return y - tall <= high + soft
  }
}
