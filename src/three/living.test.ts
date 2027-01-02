/** The living room's furniture as it's built: with nothing chosen as it's always been, and in what it's given. */
import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { newSymbol } from '@/model/project'
import type { Joinery, PlanSymbol } from '@/model/types'
import { kitOf, ornaments, random, symbolModel } from './furniture'
import type { Materials } from './furniture'
import { ModelStore } from './modelStore'

// (A stone's picture takes a browser to draw.)
vi.mock('./worktops', async (real) => ({ ...(await real<object>()), worktopMaterial: () => new THREE.MeshStandardMaterial({ name: 'stone' }) }))

/** Finishes with no pictures on them, each named by its color and how it's finished. */
function plainMaterials() {
  const kept = new Map<string, THREE.Material>()
  const get = (name: string) => kept.get(name) ?? kept.set(name, new THREE.MeshStandardMaterial({ name })).get(name)!
  return { get: (color: string, _hl: boolean, finish: string) => get(`${color} ${finish}`), glass: () => get('glass'), tinted: () => get('tinted') } as unknown as Materials
}
const item = (type: string, width: number, joinery?: Joinery, more: Partial<PlanSymbol> = {}): PlanSymbol => ({ ...newSymbol(type, 0, 0), id: 'it', width, ...(joinery && { joinery }), ...more })

/** What it's built of: for each material, its box (x0, y0, z0, x1, y1, z1). */
function parts(s: PlanSymbol) {
  const g = symbolModel(s, plainMaterials(), false, 0, 270, true, [], 270, [s])
  g.updateMatrixWorld(true)
  const boxes = new Map<string, THREE.Box3>()
  g.traverse((m) => {
    if (!(m instanceof THREE.Mesh)) return
    const { name } = m.material as THREE.Material
    boxes.set(name, (boxes.get(name) ?? new THREE.Box3()).union(new THREE.Box3().setFromObject(m, true)))
  })
  return Object.fromEntries([...boxes].filter(([name]) => !name.endsWith('ceramic')).map(([name, { min, max }]) => [name, [...min, ...max].map((v) => +v.toFixed(2))]))
}
const madeOf = (s: PlanSymbol) => Object.keys(parts(s)).sort()

const OAK = 'wood:#c19a6b'
const HONEY = '#c19a6b wood'
const [DARK, MIDDLE, LIGHT] = ['#6f4c36 wood', '#b08968 wood', '#d2b48c wood']
const FRAMES = '#2b2a29 metal'
const BARS = '#c4c2bd brushed'

describe('living-room furniture with nothing chosen', () => {
  it('is built as it was before there was a choice', () => {
    // Measured as they were built then (but for the ornaments).
    expect(parts(item('tv-stand', 180))).toEqual({
      '#3f3f46 metal': [-85.4, 0, -18.9, 85.4, 10, 18.9],
      [DARK]: [-90, 10, -22.5, 90, 50, 21.5],
      [LIGHT]: [-89.6, 11.5, 20.95, 89.6, 48.5, 22.85],
      [BARS]: [-74.8, 42.45, 22.85, 74.8, 43.55, 26.09],
    })
    const legs = { '#3f3f46 metal': [-85.4, 0, -18.9, 85.4, 14, 18.9] }
    const top = { [DARK]: [-91, 82, -23.25, 91, 85, 23.25] }
    expect(parts(item('sideboard', 180))).toEqual({
      ...legs,
      ...top,
      [MIDDLE]: [-90, 14, -22.5, 90, 82, 20.5],
      [LIGHT]: [-89.6, 14.5, 20.55, 89.6, 81.5, 22.45],
      [BARS]: [-78.55, 75.45, 22.45, 78.55, 76.55, 25.69],
    })
    expect(parts(item('sideboard', 180, undefined, { glass: true }))).toEqual({
      ...legs,
      ...top,
      [MIDDLE]: [-90, 14, -22.5, 90, 82, 22.5],
      glass: [-88, 48.1, -20.5, 88, 48.9, 19.5],
      [FRAMES]: [-89.6, 14.5, 20.5, 89.6, 81.5, 22.5],
      tinted: [-87.6, 16.5, 21.3, 87.6, 79.5, 21.7],
    })
    const cabinet = { '#3f3f46 satin': [-59, 0, -21.5, 59, 8, 19.5], [DARK]: [-61.5, 8, -23, 61.5, 200, 24], '#b08d57 metal': [-31.45, 44.8, 22.45, 31.45, 47.7, 25.35] }
    expect(parts(item('display-cabinet', 120))).toEqual({
      ...cabinet,
      [LIGHT]: [-59.6, 9.5, 20.55, 59.6, 83, 22.45],
      glass: [-58, 122.37, -20.5, 58, 159.83, 19.5],
      [FRAMES]: [-59.6, 87, 20.5, 59.6, 196, 22.5],
      tinted: [-57.6, 89, 21.3, 57.6, 194, 21.7],
      '#e4e4e7 chrome': [-6.2, 125.3, 21.9, 6.2, 127.7, 24.3],
    })
    expect(parts(item('display-cabinet', 120, undefined, { glass: false }))).toEqual({ ...cabinet, [LIGHT]: [-59.6, 9.5, 20.55, 59.6, 196, 22.45], [BARS]: [-5.45, 123.5, 22.45, 5.45, 159.5, 25.69] })
  })

  it('is so too with an empty choice', () => {
    for (const type of ['tv-unit', 'tv-stand', 'display-cabinet', 'sideboard']) expect(parts(item(type, 160, {}))).toEqual(parts(item(type, 160)))
  })
})

describe('living-room furniture in a wood of its own', () => {
  const usual = new Set([DARK, MIDDLE, LIGHT, FRAMES])

  it('is in it all over, its grain as the doors’ is, in the same shape', () => {
    for (const s of [item('tv-unit', 400), item('tv-stand', 400), item('display-cabinet', 120), item('display-cabinet', 120, undefined, { glass: false }), item('sideboard', 180)]) {
      const made = parts({ ...s, joinery: { body: OAK } })
      expect(Object.keys(made)).toContain(HONEY)
      expect(Object.keys(made).filter((m) => usual.has(m))).toEqual([])
      // As far as it all reached before, whatever it was of: its doors' faces are as far out.
      const [b, was] = [made[HONEY], Object.entries(parts(s)).filter(([m]) => usual.has(m)).map(([, x]) => x)]
      expect(b).toEqual([0, 1, 2, 3, 4, 5].map((i) => (i < 3 ? Math.min : Math.max)(...was.map((x) => x[i]))))
      // Saying the same of its fronts and its top changes nothing.
      expect(parts({ ...s, joinery: { body: OAK, front: { look: 'panels', stuff: OAK }, top: OAK } })).toEqual(made)
    }
  })

  it('keeps what isn’t chosen', () => {
    expect(madeOf(item('tv-stand', 180, { front: { look: 'panels', stuff: OAK } }))).toEqual(['#3f3f46 metal', BARS, DARK, HONEY].sort())
    expect(madeOf(item('sideboard', 180, { top: OAK }))).toEqual(['#3f3f46 metal', BARS, MIDDLE, LIGHT, HONEY].sort())
    // A cabinet's handles in brass: its glass doors' too, their frames dark as they were.
    expect(madeOf(item('display-cabinet', 120, { metal: 'brass' }))).toEqual(['#3f3f46 satin', DARK, LIGHT, FRAMES, '#c9a45c metal', 'glass', 'tinted'].sort())
  })

  it('has a top of stone as a board of its own, its fronts under it', () => {
    const s = parts(item('tv-stand', 180, { body: OAK, top: 'stone:galala' }))
    // 2 thick, half a centimetre past each side and 1 past its front; 2 + 0.5 less for the fronts.
    expect(s.stone).toEqual([-90.5, 48, -22.5, 90.5, 50, 23.5])
    expect(s[HONEY]).toEqual([-90, 10, -22.5, 90, 48, 22.85])
  })

  it('has slatted fronts no further out than flat ones, and its handles on them or none', () => {
    for (const [type, out] of [['tv-stand', 22.85], ['sideboard', 22.45], ['display-cabinet', 22.45]] as const)
      for (const look of ['fine', 'fluted', 'wide'] as const) {
        const s = parts(item(type, 180, { front: { look, stuff: OAK }, handle: 'none' }, { glass: false }))
        expect(s[HONEY][5]).toBeCloseTo(out, 1)
        expect(s[HONEY][5]).toBeLessThanOrEqual(out + 0.01)
        expect(Object.keys(s).filter((m) => m === BARS || m === '#b08d57 metal')).toEqual([])
      }
    const knobs = parts(item('tv-stand', 180, { front: { look: 'fine', stuff: OAK }, handle: 'knob', metal: 'black' }))['#26272a metal']
    expect(knobs[2]).toBeCloseTo(22.85, 1)
  })

  it('is made afresh when what it’s made of changes, and kept when it’s only moved', () => {
    const store = new ModelStore()
    const made = vi.fn(() => new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry())) as THREE.Group)
    const build = (s: PlanSymbol) => {
      store.begin()
      store.model(s, [], [], [], made)
      store.end()
      return made.mock.calls.length
    }
    const s = item('tv-unit', 400)
    expect(build(s)).toBe(1)
    expect(build({ ...s, x: 50 })).toBe(1)
    expect(build({ ...s, joinery: { body: OAK } })).toBe(2)
    expect(build({ ...s, joinery: { body: OAK, handle: 'none' } })).toBe(3)
    expect(build({ ...s, joinery: { body: OAK, handle: 'none' }, y: 9 })).toBe(3)
  })
})

describe('ornaments on a shelf', () => {
  const k = kitOf({} as PlanSymbol, plainMaterials(), false)
  const shelf = (seed: string, x0: number, x1: number, maxH: number) => {
    const g = new THREE.Group()
    ornaments(k, g, random(seed), x0, x1, 0, 41, maxH)
    g.updateMatrixWorld(true)
    return g.children.map((c) => new THREE.Box3().setFromObject(c))
  }

  it('are all between its ends, whatever they are and however long it is', () => {
    let pieces = 0
    // (Put together and looked at once: thousands of `expect`s take longer than making what they're about.)
    let [over, smallest] = [-Infinity, Infinity]
    for (let seed = 0; seed < 80; seed++)
      for (const w of [14, 25, 37.5, 56, 76, 96, 116, 156.3, 196, 296])
        for (const maxH of [20, 31]) {
          const on = shelf(`seed ${seed}`, 10 - w / 2, 10 + w / 2, maxH)
          pieces += on.length
          for (const b of on) {
            over = Math.max(over, 10 - w / 2 - b.min.x, b.max.x - (10 + w / 2))
            smallest = Math.min(smallest, b.max.x - b.min.x)
          }
        }
    expect(over).toBeLessThan(1e-6)
    // None so small it's a toy of what it is (the smallest's a figure's head).
    expect(smallest).toBeGreaterThan(3.5)
    expect(pieces).toBeGreaterThan(8000)
  })

  it('still fill it: no more than a plate’s room is left at its end', () => {
    for (let seed = 0; seed < 150; seed++) {
      const on = shelf(`seed ${seed}`, -58, 58, 31)
      expect(58 - Math.max(...on.map((b) => b.max.x))).toBeLessThan(22)
    }
  })

  it('in a cabinet as wide as they come are inside its sides', () => {
    for (let i = 0; i < 24; i++)
      for (const width of [60, 120, 200]) {
        const s = item('display-cabinet', width, undefined, { id: `cabinet ${i}` })
        const g = symbolModel(s, plainMaterials(), false, 0, 270, true, [], 270, [s])
        g.updateMatrixWorld(true)
        g.traverse((m) => {
          if (!(m instanceof THREE.Mesh) || !(m.material as THREE.Material).name.endsWith('ceramic')) return
          const b = new THREE.Box3().setFromObject(m)
          // (Its sides are 1.8 thick.)
          expect(b.min.x).toBeGreaterThan(1.8 - width / 2)
          expect(b.max.x).toBeLessThan(width / 2 - 1.8)
        })
      }
  })
})
