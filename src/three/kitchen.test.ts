/** The kitchen's units as they're built: what's as usual, exactly as before there was a choice; and what each choice adds. */
import { renderToStaticMarkup } from 'react-dom/server'
import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { newSymbol } from '@/model/project'
import { SYMBOL_MAP } from '@/model/symbols'
import type { PlanSymbol } from '@/model/types'
import { symbolModel } from './furniture'
import type { DoorPart, Materials } from './furniture'

// (A stone's picture takes a browser to draw.)
const stone = vi.hoisted(() => ({}) as { made: THREE.Material })
vi.mock('./worktops', async (real) => ({ ...(await real<object>()), worktopMaterial: () => (stone.made ??= new THREE.MeshStandardMaterial()) }))

/** Finishes with no pictures on them, one for each color. */
function plainMaterials() {
  const kept = new Map<string, THREE.Material>()
  const get = (color: string) => kept.get(color) ?? kept.set(color, new THREE.MeshStandardMaterial({ color, name: color })).get(color)!
  return { get, glass: () => get('glass'), emissive: (color: string) => get(color) } as unknown as Materials
}
const item = (type: string, width: number, more: Partial<PlanSymbol> = {}): PlanSymbol => ({ ...newSymbol(type, 0, 0), id: 'it', width, ...more })
const built = (s: PlanSymbol) => {
  const g = symbolModel(s, plainMaterials(), false, 0, 270, true, [], 270, [s])
  g.updateMatrixWorld(true)
  return g
}

/** Every triangle of a model, or of what's in one material. */
function triangles(o: THREE.Object3D, of?: (m: THREE.Material) => boolean) {
  const out: THREE.Triangle[] = []
  o.traverse((m) => {
    if (!(m instanceof THREE.Mesh) || (of && !of(m.material as THREE.Material))) return
    const { index, attributes } = m.geometry as THREE.BufferGeometry
    const at = (i: number) => new THREE.Vector3().fromBufferAttribute(attributes.position, index ? index.getX(i) : i).applyMatrix4(m.matrixWorld)
    for (let i = 0; i < (index ?? attributes.position).count; i += 3) out.push(new THREE.Triangle(at(i), at(i + 1), at(i + 2)))
  })
  return out
}
const boxOf = (t: THREE.Triangle[]) => new THREE.Box3().setFromPoints(t.flatMap(({ a, b, c }) => [a, b, c]))
const colored = (hex: string) => (m: THREE.Material) => m.name === hex
/** How many triangles, how much there is of them (cm²), and the box they're in. */
const measured = (s: PlanSymbol) => {
  const t = triangles(built(s))
  const { min, max } = boxOf(t)
  return [t.length, Math.round(t.reduce((sum, x) => sum + x.getArea(), 0)), ...[...min, ...max].map((v) => +v.toFixed(2))]
}
const plan = (s: PlanSymbol) => renderToStaticMarkup(SYMBOL_MAP.get(s.type)!.render(s.width, s.depth, { fill: '#fff', fill2: '#eee', ink: '#111' } as never, s) as never)
const count = (text: string, what: string) => text.split(what).length - 1

describe('a kitchen unit with nothing chosen', () => {
  it('is built as it was before there was a choice', () => {
    // Measured as they were built then.
    expect(measured(item('counter', 120))).toEqual([1028, 89691, -60, 0, -30, 60, 90, 31.09])
    expect(measured(item('counter', 25))).toEqual([580, 26367, -12.5, 0, -30, 12.5, 90, 31.09])
    expect(measured(item('kitchen-sink', 80))).toEqual([4452, 67467, -40.25, 0, -30.25, 40.25, 128.14, 31.09])
    expect(measured(item('kitchen-sink', 90))).toEqual([4900, 74289, -45.25, 0, -30.25, 45.25, 128.14, 31.09])
    expect(measured(item('stove', 60))).toEqual([3192, 66083, -30, 0, -30, 30, 90.64, 31.38])
    expect(measured(item('stove', 90))).toEqual([3192, 94441, -45, 0, -30, 45, 90.64, 31.38])
    expect(measured(item('fridge', 70))).toEqual([1616, 108467, -35, 0, -35, 35, 180, 38.63])
    expect(measured(item('fridge', 91))).toEqual([2064, 135380, -45.5, 0, -35, 45.5, 180, 38.63])
    // An island's sink and hob, from the same shapes.
    expect(measured(item('kitchen-island', 200, { islandTop: 'sink' }))).toEqual([15860, 196389, -100.25, 0, -51.09, 100.25, 128.14, 78])
    expect(measured(item('kitchen-island', 200, { islandTop: 'hob' }))).toEqual([13704, 250368, -100, 0, -51.38, 100, 90.64, 78])
  })

  it('is so too with a choice that doesn’t fit it', () => {
    expect(measured(item('kitchen-sink', 70, { bowls: 2 }))).toEqual(measured(item('kitchen-sink', 70)))
    expect(measured(item('fridge', 70, { height: 150, dispenser: true }))).toEqual(measured(item('fridge', 70, { height: 150 })))
  })

  it('is drawn on the plan as it was', () => {
    // A stove's four rings; a sink's one bowl and its tap.
    expect([count(plan(item('stove', 90)), '<circle'), count(plan(item('stove', 90)), 'data-burner')]).toEqual([4, 0])
    expect(plan(item('kitchen-sink', 90))).toContain('<rect x="-36" y="-18" width="72" height="40" rx="6"')
    expect(count(plan(item('counter', 120)), '<rect')).toBe(1)
  })
})

describe('a sink with two bowls', () => {
  const s = item('kitchen-sink', 90, { bowls: 2 })

  it('has the same hole in its worktop', () => {
    const area = (x: PlanSymbol) => Math.round(triangles(built(x), (m) => m === stone.made).reduce((sum, t) => sum + t.getArea(), 0))
    // Its top and underside alone are more than twice 90 × 60, less a 70 × 40 hole.
    expect(area(s)).toBeGreaterThan(2 * (90 * 60 - 70 * 40))
    expect(area(s)).toBe(area(item('kitchen-sink', 90)))
  })

  it('has a divider 2.5 thick, 1.5 under the worktop, and a drain in each', () => {
    // What's straight down from over its middle: the divider, at 90 − 4 − 1.5 = 84.5. Beside it, a bowl's floor 20 down.
    const g = built(s)
    const down = (x: number, z: number) => new THREE.Raycaster(new THREE.Vector3(x, 88, z), new THREE.Vector3(0, -1, 0)).intersectObject(g, true)[0]
    expect(down(0, 10).point.y).toBeCloseTo(84.5)
    expect(down(1.1, 10).point.y).toBeGreaterThan(84)
    for (const x of [-1.5, 1.5]) expect(down(x, 10).point.y).toBeLessThan(83)
    for (const x of [-18.125, 18.125]) {
      // (A little off its middle, which is a pinhole.)
      const drain = down(x + 0.5, 2)
      expect(drain.point.y).toBeCloseTo(70.85, 1)
      expect(((drain.object as THREE.Mesh).material as THREE.Material).name).not.toBe('#bcbdbf')
      expect(down(x, 14).point.y).toBeCloseTo(70.2, 0)
    }
    // Two bowls 33.75 wide on the plan, from 35 out to 1.25.
    expect(plan(s)).toContain('<rect x="-35" y="-18" width="33.75" height="40"')
    expect(plan(s)).toContain('<rect x="1.25" y="-18" width="33.75" height="40"')
  })
})

describe('a gas hob', () => {
  it('is drawn with as many burners as it has', () => {
    for (const [width, n] of [[60, 4], [74, 4], [75, 5], [90, 5]]) expect(count(plan(item('stove', width, { hob: 'gas' })), 'data-burner')).toBe(n)
  })

  it('has its grates over the worktop, and no oven over drawers', () => {
    const iron = '#1c1c1d'
    const glass = '#0c0c0d'
    const over = built(item('stove', 90, { hob: 'gas' }))
    // 1 of steel, feet 3.6 high, a bar 1 thick.
    expect(boxOf(triangles(over, colored(iron))).max.y).toBeCloseTo(95.6)
    expect(triangles(over, colored(glass)).length).toBeGreaterThan(0)
    for (const hob of ['gas', undefined] as const) expect(triangles(built(item('stove', 90, { hob, underHob: 'drawers' })), colored(glass))).toEqual([])
    // Electric over drawers has no knobs at all; gas has them on the hob, none on its front.
    expect(triangles(built(item('stove', 90, { underHob: 'drawers' })), colored('#2b2b2d'))).toEqual([])
    expect(boxOf(triangles(built(item('stove', 90, { hob: 'gas', underHob: 'drawers' })), colored('#2b2b2d'))).min.y).toBeCloseTo(91)
  })
})

describe('a fridge with a dispenser', () => {
  it('has a recess in its left door, its middle 115 up', () => {
    for (const [width, x] of [[91, -22.75], [70, 0]]) {
      const g = built(item('fridge', width, { dispenser: true }))
      const into = (dx: number, y: number) => new THREE.Raycaster(new THREE.Vector3(x + dx, y, 100), new THREE.Vector3(0, 0, -1)).intersectObject(g, true)[0].point.z
      // Its face at 35; 5 deep in its corners, clear of the lever; the door round it, 10 either side and 17.5 up and down.
      for (const dx of [-8, 8]) for (const y of [102, 128]) expect(into(dx, y)).toBeLessThan(31)
      for (const [dx, y] of [[-11, 115], [11, 115], [0, 97], [0, 133]]) expect(into(dx, y)).toBeCloseTo(35, 1)
    }
  })
})

describe('a pull-out', () => {
  it('comes out in one, front and shelves, and is in its box pushed in', () => {
    const g = built(item('counter', 19, { pullOut: true }))
    const moving = g.children.filter((c) => c.userData.door)
    expect(moving).toHaveLength(1)
    expect((moving[0].userData.door as DoorPart).slideZ).toBe(46)
    const { min, max } = boxOf(triangles(moving[0]))
    expect(max.x - min.x).toBeCloseTo(18.4)
    expect(min.z).toBeGreaterThan(-30)
    // Its shelves clear of the box's sides (1.6 thick), all but its front.
    const wires = boxOf(triangles(moving[0], colored('#c9cbce')))
    expect(wires.max.x).toBeLessThan(9.5 - 1.6)
    // Out of the same height and depth as the unit beside it.
    expect(boxOf(triangles(g)).max.y).toBe(90)
    expect(boxOf(triangles(g)).max.z).toBeCloseTo(31.09)
  })

  it('is cupboards again as it was', () => {
    expect(built(item('counter', 40)).children.some((c) => c.userData.door)).toBe(false)
  })
})
