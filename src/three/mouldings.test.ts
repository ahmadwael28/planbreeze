/** Railings as they're built: those from before there was a classic one just as they were; and the moulded stone and plaster, closed and the right way round. */
import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { newFloor, newOutdoor, newRoom, newSymbol, railingRuns, rectPoints } from '@/model/project'
import { CREAM_STONE } from '@/model/railing'
import { surroundBuilt } from '@/model/surround'
import type { Floor, PlanSymbol, Railing, Room } from '@/model/types'
import { railingModel } from './furniture'
import type { Materials } from './furniture'
import { surroundModel } from './mouldings'

// (A stone's picture takes a browser to draw.)
vi.mock('./worktops', async (real) => ({ ...(await real<object>()), worktopMaterial: () => new THREE.MeshStandardMaterial() }))

/** A balcony 344 × 84 along the bottom of a room as wide, its railing `t` thick. */
function plan(railing: Railing, t: number, more: Partial<Room> = {}): { f: Floor; b: Room } {
  const f = newFloor('G')
  f.rooms.push(newRoom(f, rectPoints(0, 0, 344, 300), 10))
  const b = { ...newOutdoor(f, rectPoints(0, 310, 344, 84), 'balcony'), wallThickness: t, railing, ...more }
  f.rooms.push(b)
  return { f, b }
}
/** Each of its shapes: its color and finish, how many corners it has, the box it's in, and where its corners are, all in all. */
function measured(railing: Railing, t: number, more: Partial<Room> = {}, symbols: PlanSymbol[] = []) {
  const { f, b } = plan(railing, t, more)
  f.symbols.push(...symbols)
  const made = new Map<string, THREE.Material>()
  const get = (color: string, _hl?: boolean, finish?: string) => {
    const name = `${color}/${finish}`
    return made.get(name) ?? made.set(name, new THREE.MeshStandardMaterial({ name })).get(name)!
  }
  const g = railingModel(b, railingRuns(b, f.rooms), { get, glass: () => get('glass') } as unknown as Materials, false, 0, f)
  const out: { name: string; corners: number; box: number[]; mean: number; geo: THREE.BufferGeometry }[] = []
  g.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return
    const p = o.geometry.getAttribute('position') as THREE.BufferAttribute
    const { min, max } = new THREE.Box3().setFromBufferAttribute(p)
    let sum = 0
    for (let i = 0; i < p.count; i++) sum += p.getX(i) * 1.1 + p.getY(i) * 1.7 + p.getZ(i) * 2.3
    out.push({ name: (o.material as THREE.Material).name, corners: p.count, box: [...min, ...max].map((v) => +v.toFixed(2)), mean: +(sum / p.count).toFixed(3), geo: o.geometry })
  })
  return out
}

/** What a closed shape holds (cm³): less than 0, or too little, where its faces look the wrong way. */
function holds(g: THREE.BufferGeometry) {
  const p = g.getAttribute('position') as THREE.BufferAttribute
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  let v = 0
  for (let i = 0; i < p.count; i += 3) v += a.fromBufferAttribute(p, i).dot(b.fromBufferAttribute(p, i + 1).cross(c.fromBufferAttribute(p, i + 2))) / 6
  return v
}

describe('railings', () => {
  it('are as they were, for plans from before', () => {
    const was = (style: Railing['style'], t: number, height = 105) => measured({ style, height }, t).map(({ name, corners, box, mean }) => [name, corners, box, mean])
    // (Measured before there was a classic one, or a color to choose.)
    expect(was('glass', 5)).toEqual([
      ['#3f3f46/metal', 396, [-5, 0, 310, 349, 8, 399], 1039.717],
      ['glass/undefined', 396, [-3.1, 8, 310.25, 347.1, 100, 397.1], 1124.717],
      ['#e4e4e7/chrome', 8748, [-5.5, 100, 310, 349.5, 104.5, 399.5], 1206.742],
    ])
    expect(was('metal', 5)).toEqual([['#3f3f46/metal', 15216, [-5.5, 0, 310, 349.5, 105, 399.5], 1184.531]])
    expect(was('solid', 15, 90)).toEqual([
      ['#f4f4f5/undefined', 396, [-15, 0, 310, 359, 85, 409], 1109],
      ['#d6d3d1/satin', 2700, [-17.5, 85, 309.5, 361.5, 90, 411.5], 1185.5],
    ])
    expect(was('none', 5)).toEqual([])
  })

  it('in a color are all in it, but for glass', () => {
    const names = (style: Railing['style'], more: Partial<Room> = {}, color?: string) => [...new Set(measured({ style, height: 105, ...(color && { color }) }, 15, more).map((m) => m.name.split('/')[0]))]
    expect(names('solid', {}, '#b9b6b0')).toEqual(['#b9b6b0'])
    expect(names('metal', {}, '#f3f1ec')).toEqual(['#f3f1ec'])
    expect(names('classic')).toEqual([CREAM_STONE])
    const outerWall = { finish: 'paint' as const, color: '#c9ad82' }
    expect(names('classic', { outerWall })).toEqual(['#c9ad82'])
    expect(names('metal', { outerWall })).toEqual(['#3f3f46'])
  })

  it('in the classic style are one shape of stone, and one of iron', () => {
    const [stone, ...none] = measured({ style: 'classic', height: 105 }, 15)
    expect(none).toEqual([])
    // Out to the coping's edge, 5 over the base's 15; back to the end posts' caps, 3.5 over them, into the house's wall at 310.
    expect(stone.box).toEqual([-20, 0, 306.5, 364, 113, 414])
    // As light as bars of metal, give or take (15216 of them, above).
    expect(stone.corners).toBeLessThan(16000)
    // The base and the coping alone are more than 25 × 7 and 10 × 20 cm along 512 less its posts: all of it solid, none inside out.
    expect(holds(stone.geo)).toBeGreaterThan(150000)
    const both = measured({ style: 'classic', height: 105, scrolls: true }, 15)
    expect(both).toHaveLength(2)
    const iron = both[1]
    // In its own stretch of the long side, in the middle of its thickness.
    expect(iron.box[0]).toBeGreaterThan(67)
    expect(iron.box[3]).toBeLessThan(277)
    expect((iron.box[2] + iron.box[5]) / 2).toBeCloseTo(394 + 7.5, 1)
    expect(both[0].corners + iron.corners).toBeLessThan(25000)
  })

  it('in the classic style stop at a column at their end, and close there', () => {
    // 30 × 30 in line with the right-hand side, its front at 340.
    const [stone] = measured({ style: 'classic', height: 105 }, 15, {}, [{ ...newSymbol('wall-post', 351.5, 325), width: 30, depth: 30 }])
    const p = stone.geo.getAttribute('position')
    const right = Array.from({ length: p.count }, (_, i) => i).filter((i) => p.getX(i) > 330)
    expect(Math.min(...right.map((i) => p.getZ(i)))).toBeCloseTo(340, 3)
    // The left-hand one's still got its post, and nothing else has moved.
    expect(stone.box).toEqual([-20, 0, 306.5, 364, 113, 414])
    expect(holds(stone.geo)).toBeGreaterThan(130000)
  })
})

describe('a surround', () => {
  it('stands on the floor on its wall’s outer face, its faces outward', () => {
    const { f } = plan({ style: 'glass', height: 105 }, 5)
    for (const surround of [{}, { fluted: true }, { cornice: false as const }]) {
      const w = { ...newSymbol('window', 0, 0), width: 120, height: 120, elevation: 90, wall: { roomId: f.rooms[0].id, edge: 2, offset: 172 }, surround }
      const b = surroundBuilt(w, { ...f, symbols: [w] })!
      const g = surroundModel(b, 10, -90)!
      const { min, max } = new THREE.Box3().setFromBufferAttribute(g.getAttribute('position') as THREE.BufferAttribute)
      const cornice = surround.cornice !== false
      // From the floor (90 under its sill) to the top of its head, at 210 + 27 (or the band alone, 18); its wall's face is 5 from the middle.
      expect([min.y, max.y].map((v) => +v.toFixed(2))).toEqual([-90, cornice ? 147 : 138])
      expect([min.x, max.x].map((v) => +v.toFixed(2))).toEqual(cornice ? [-87, 87] : [-81.5, 81.5])
      const far = 5 + 5 + (cornice ? 7 : 1.5)
      expect(Math.abs(b.face < 0 ? min.z : max.z)).toBeCloseTo(far, 1)
      expect(b.face < 0 ? max.z : min.z).toBeCloseTo(b.face * 5, 1)
      // (Open only at its back, on the wall: from there, it holds 2 × 20 × 5 × 210 and its head.)
      expect(holds(g.clone().translate(0, 0, -b.face * 5))).toBeGreaterThan(40000)
    }
  })
})
