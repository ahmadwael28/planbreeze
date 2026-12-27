import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { lampGrid } from './lampGrid'
import type { Placed } from './lampGrid'
import { fluxOf, glowThrough, Lamps, openness, reaches, sightLines } from './lamps'
import type { Doorway, VirtualLight } from './lamps'
import type { LitRoom } from './roomLight'

const at = (x: number, y: number, z: number, turn?: (o: THREE.Object3D) => void) => {
  const o = new THREE.Object3D()
  o.position.set(x, y, z)
  turn?.(o)
  o.updateMatrixWorld()
  return o
}
const lamp = (kind: VirtualLight['kind'], anchor: THREE.Object3D, more: Partial<VirtualLight> = {}): VirtualLight => ({ kind, anchor, color: new THREE.Color(1, 1, 1), base: 10, intensity: 10, ...more })
const room = (id: string, x: number): LitRoom => ({ id, y0: 0, y1: 250, points: [{ x, y: 0 }, { x: x + 400, y: 0 }, { x: x + 400, y: 400 }, { x, y: 400 }] })
const way = (a: string | null, b: string | null, x: number, more: Partial<Doorway> = {}): Doorway => ({ rooms: [a, b], a: { x, z: 1.5 }, b: { x, z: 2.5 }, bottom: 0, top: 2, ...more })
const leaf = (open: number) => {
  const o = new THREE.Object3D()
  o.userData.open = open
  return o
}

describe('lamps', () => {
  it('have a shadow map that is on the chip, with no lamp on or in the plan at all', () => {
    // Left to three, there's none, and nothing in any room is drawn.
    const lamps = new Lamps()
    const map = () => lamps.of('A').lampShadows.value
    expect(map().version).toBeGreaterThan(0)
    lamps.set([], [room('A', 0)], [], 256)
    lamps.update(13)
    expect(map().version).toBeGreaterThan(0)
    // One that's off: its map's not been drawn in, so it isn't there yet.
    lamps.set([lamp('spot', at(2, 2.4, 2), { intensity: 0, room: 'A' })], [room('A', 0)], [], 256)
    lamps.update(13)
    expect(map().version).toBeGreaterThan(0)
  })

  it('leave a room what daylight it has when they go off', () => {
    // A has a window, B only a door to A, C nothing.
    const rooms = [room('A', 0), room('B', 400), room('C', 800)]
    const all = rooms.map((r, i) => lamp('spot', at(2 + 4 * i, 2.4, 2), { room: r.id }))
    const lamps = new Lamps()
    lamps.set(all, rooms, [way('A', null, 0), way('A', 'B', 4)], 0)
    lamps.update(13)
    lamps.left()
    for (const l of all) l.intensity = 0
    lamps.update(13)
    const left = lamps.left()
    expect(left('A')).toBeGreaterThan(left('B') * 2)
    expect(left('B')).toBeGreaterThan(0)
    expect(left('C')).toBe(0)
    // And by night, none.
    for (const l of all) l.intensity = 10
    lamps.update(0)
    lamps.left()
    for (const l of all) l.intensity = 0
    lamps.update(0)
    expect(lamps.left()('A')).toBe(0)
  })

  it('take the open sky away as the roof goes on', () => {
    const lamps = new Lamps()
    lamps.set([], [room('A', 0), room('C', 800)], [way('A', null, 0)], 0)
    lamps.update(13, true)
    lamps.left()
    // (However often they're set before it's asked: a new scene's, then the place's.)
    lamps.update(13, false)
    lamps.update(13, false)
    const left = lamps.left()
    // A's window is 2 m² and its floor 16 m²: 2 of the 18 there were.
    expect(left('A')).toBeCloseTo(2 / 18, 5)
    expect(left('C')).toBe(0)
  })
})

describe('light through a doorway', () => {
  it('is as much as the door is open', () => {
    expect(openness(way('A', 'B', 4))).toBe(1)
    expect(openness(way('A', 'B', 4, { leaves: [leaf(0)] }))).toBe(0)
    expect(openness(way('A', 'B', 4, { leaves: [leaf(0), leaf(1)] }))).toBe(1)
  })

  it('comes from strips that face it, near enough', () => {
    const along = (y: number) => (o: THREE.Object3D) => o.rotation.set(0, y, 0)
    // A strip 2 m from the doorway: it shines to −z as made; turned a quarter, to −x or +x.
    const strip = (turn: number, more: Partial<VirtualLight> = {}) => lamp('rect', at(2, 1, 2, along(turn)), { width: 1, height: 0.01, ...more })
    expect(reaches(strip(-Math.PI / 2), way('A', 'B', 4))).toBe(true)
    expect(reaches(strip(Math.PI / 2), way('A', 'B', 4))).toBe(false)
    expect(reaches(strip(-Math.PI / 2, { reach: 1.1 }), way('A', 'B', 4))).toBe(false)
    // A spot under the ceiling lights as far across as its cone is wide: tan 0.5 × 2.6 = 1.42 m.
    expect(reaches(lamp('spot', at(3, 2.4, 2), { angle: 0.5 }), way('A', 'B', 4))).toBe(true)
    expect(reaches(lamp('spot', at(2, 2.4, 2), { angle: 0.5 }), way('A', 'B', 4))).toBe(false)
  })

  it('goes on as one glow, as strong there as they were', () => {
    // Two points 3 m from the doorway's middle (4, 1, 2), 1 m each side of the line to it: 10 / 10 each there.
    const d = way('A', 'B', 4)
    const one = glowThrough([lamp('point', at(1, 1, 1)), lamp('point', at(1, 1, 3))], d)!
    expect(one.anchor.position.toArray().map((v) => +v.toFixed(6))).toEqual([1, 1, 2])
    expect(one.size).toBeCloseTo(1)
    // From 3 m, as big as 1 m: what gets there is I / (3² + 1²).
    expect(one.intensity / 10).toBeCloseTo(2)
    expect(glowThrough([], d)).toBeNull()
  })

  it('comes from each strip by itself at an open side, but for those far off', () => {
    // A's strips are 0.5, 1 and 3 and 3.5 m from its open side.
    const down = (o: THREE.Object3D) => void (o.rotation.x = -Math.PI / 2)
    const strips = [3.5, 3, 1, 0.5].map((x) => lamp('rect', at(x, 2.4, 2, down), { room: 'A', width: 0.2, height: 0.01 }))
    const seenIn = (side: boolean) => {
      const lamps = new Lamps()
      lamps.set(strips, [room('A', 0), room('B', 400)], [way('A', 'B', 4, side ? { side, a: { x: 4, z: 0 }, b: { x: 4, z: 4 } } : {})], 0)
      lamps.update(0)
      const { lampTable, lampRow } = lamps.of('B')
      const { data, width } = lampTable.value.image as { data: Float32Array; width: number }
      // Each lamp's first four numbers end with its kind: 2 for a strip, 1 for a glow; 4 and 16 say how it got here.
      const row = Array.from({ length: width }, (_, i) => data[(lampRow.value * width + i) * 4 + 3])
      return row.filter((_, i) => i % (width / strips.length) === 0).map((k) => k & 3)
    }
    expect(seenIn(true).sort()).toEqual([0, 1, 2, 2])
    expect(seenIn(false).sort()).toEqual([0, 0, 0, 1])
  })

  it('is looked for in the rooms in line, and those next to them', () => {
    const near = sightLines([way('A', 'B', 4), way('B', 'C', 8), way('C', 'D', 12)])
    expect(near('A').has('B')).toBe(true)
    expect(near('A').has('D')).toBe(false)
  })
})

describe('the cells of a room', () => {
  it('have every lamp that lights anything in them', () => {
    // Numbers that look random, the same every time.
    let seed = 7
    const some = (from: number, to: number) => {
      seed = (seed * 16807) % 2147483647
      return from + ((to - from) * seed) / 2147483647
    }
    const lamps: Placed[] = Array.from({ length: 40 }, (_, i) => {
      // (A strip shines square to its length.)
      const down = { x: i % 3 === 2 ? 0 : some(-0.3, 0.3), y: -1, z: some(-0.3, 0.3) }
      const l = Math.hypot(down.x, down.y, down.z)
      return { kind: (['spot', 'point', 'rect'] as const)[i % 3], at: { x: some(0, 5), y: some(1, 2.5), z: some(0, 4) }, way: { x: down.x / l, y: down.y / l, z: down.z / l }, axis: { x: 1, y: 0, z: 0 }, half: i % 3 === 2 ? some(0.2, 1) : 0, reach: 0, angle: some(0.3, 0.9), size: 0.03, strength: some(0.5, 8), through: null }
    })
    const { from, per, cells, bits } = lampGrid([0, 0, 0], [5, 2.5, 4], lamps)
    let lit = 0
    let left = 0
    for (let n = 0; n < 4000; n++) {
      const p = [some(0, 5), some(0, 2.5), some(0, 4)]
      const c = p.map((v, i) => Math.min(cells[i] - 1, Math.max(0, Math.floor((v - from[i]) * per[i]))))
      const o = (c[0] + cells[0] * (c[1] + cells[1] * c[2])) * 4
      lamps.forEach((l, i) => {
        const t = Math.max(-l.half, Math.min(l.half, (p[0] - l.at.x) * l.axis.x))
        const to = [p[0] - l.at.x - t * l.axis.x, p[1] - l.at.y, p[2] - l.at.z]
        const d = Math.hypot(...to)
        const along = (to[0] * l.way.x + to[1] * l.way.y + to[2] * l.way.z) / d
        const seen = l.kind === 'spot' ? along > Math.cos(l.angle) : l.kind === 'rect' ? along > 0 : true
        if (!seen || l.strength / (d * d) < 0.05) return
        lit++
        if (!(bits[o + (i >> 5)] & (1 << (i & 31)))) left++
      })
    }
    expect(lit).toBeGreaterThan(10000)
    expect(left).toBe(0)
    // And not simply all of them everywhere.
    const set = bits.reduce((s, b) => s + b.toString(2).replaceAll('0', '').length, 0)
    expect(set / (cells[0] * cells[1] * cells[2])).toBeLessThan(30)
  })
})

it('counts a lamp by all it gives', () => {
  expect(fluxOf(lamp('point', at(0, 0, 0)))).toBeCloseTo(40 * Math.PI)
  expect(fluxOf(lamp('rect', at(0, 0, 0), { width: 2, height: 0.01 }))).toBeCloseTo(0.2 * Math.PI)
})
