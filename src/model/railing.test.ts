/** A balcony's railing: what it's made up of, worked out by hand. The balcony's 344 × 84 cm, along the bottom of a room as wide. */
import { describe, expect, it } from 'vitest'
import { wallSurfaceAt } from './finishes'
import { newFloor, newOutdoor, newRoom, newSymbol, rectPoints } from './project'
import { changeRailing, classicRailing, CREAM_STONE, onRun, postOutline, railingOf, railingPosts, railingShuts } from './railing'
import type { Floor, PlanSymbol, Railing, Room } from './types'
import { columnBack, columnWall } from './walls'

const plan = (railing: Partial<Railing> = {}, more: Partial<Room> = {}): { f: Floor; b: Room } => {
  const f = newFloor('G')
  f.rooms.push(newRoom(f, rectPoints(0, 0, 344, 300), 10))
  const b: Room = { ...newOutdoor(f, rectPoints(0, 310, 344, 84), 'balcony'), wallThickness: 15, railing: { style: 'classic', height: 105, ...railing }, ...more }
  f.rooms.push(b)
  return { f, b }
}
const box = (ring: { x: number; y: number }[]) => [Math.min(...ring.map((p) => p.x)), Math.min(...ring.map((p) => p.y)), Math.max(...ring.map((p) => p.x)), Math.max(...ring.map((p) => p.y))].map((n) => +n.toFixed(2))

describe('a railing', () => {
  it('is as it was where nothing’s chosen', () => {
    const old = (style: Railing['style'], wallThickness = 5) => railingOf({ wallThickness, railing: { style, height: 105 } })
    for (const style of ['glass', 'metal', 'none'] as const) expect(old(style)).toMatchObject({ style, height: 105, thick: 5, posts: 0, scrolls: false, color: undefined })
    expect(old('solid', 15)).toMatchObject({ coping: 20, posts: 0, color: undefined })
    expect(railingOf({ wallThickness: 5 })).toMatchObject({ style: 'glass', height: 105 })
  })

  it('in the classic style is cream stone, as the wall of the building where that’s been given a color', () => {
    expect(railingOf(plan().b)).toMatchObject({ coping: 25, posts: 25, scrolls: false, color: CREAM_STONE })
    const wall = { outerWall: { finish: 'paint' as const, color: '#c9ad82' } }
    expect(railingOf(plan({}, wall).b).color).toBe('#c9ad82')
    expect(railingOf(plan({ style: 'solid' }, wall).b).color).toBe('#c9ad82')
    expect(railingOf(plan({ color: '#ffffff' }, wall).b).color).toBe('#ffffff')
    // Metal stays metal, and glass has no color.
    expect(railingOf(plan({ style: 'metal' }, wall).b).color).toBeUndefined()
    expect(railingOf(plan({ style: 'glass', color: '#ffffff' }, wall).b).color).toBeUndefined()
  })

  it('leaves out what’s as usual when it’s changed, and is as thick as its style', () => {
    const { b } = plan({ style: 'glass' }, { wallThickness: 5 })
    changeRailing(b, { style: 'classic' })
    expect([b.railing, b.wallThickness]).toEqual([{ style: 'classic', height: 105 }, 15])
    changeRailing(b, { coping: 30, posts: 20, scrolls: true, color: '#ffffff' })
    expect(b.railing).toEqual({ style: 'classic', height: 105, coping: 30, posts: 20, scrolls: true, color: '#ffffff' })
    changeRailing(b, { coping: 25, posts: 25, scrolls: false, color: CREAM_STONE })
    expect(b.railing).toEqual({ style: 'classic', height: 105 })
    changeRailing(b, { style: 'metal' })
    expect(b.wallThickness).toBe(5)
  })

  it('has posts at its two corners and its two ends, level with its outer face, standing into the balcony', () => {
    const { f, b } = plan()
    // 15 cm of each post's 25 over the base, the other 10 in the balcony.
    expect(railingPosts(b, f).map(box)).toEqual(expect.arrayContaining([[334, 384, 359, 409], [334, 310, 359, 335], [-15, 384, 10, 409], [-15, 310, 10, 335]]))
    expect(railingPosts(b, f)).toHaveLength(4)
    expect(classicRailing(b, f).posts.filter((p) => p.house)).toHaveLength(2)
    expect(railingPosts(plan({ posts: 0 }).b, f)).toEqual([])
  })

  it('has its balusters evenly between them', () => {
    const { f, b } = plan()
    const { runs } = classicRailing(b, f)
    // The long side: 344 less 10 at each end, 324 clear: 17 of them, 19.06 apart. The short ones: 84 less 10 and 25: 49, so 3.
    expect(runs.map((r) => r.balusters.length).sort((p, q) => p - q)).toEqual([3, 3, 17])
    const long = runs.find((r) => r.balusters.length === 17)!
    expect(long.balusters[1] - long.balusters[0]).toBeCloseTo(324 / 17, 3)
    expect(long.balusters[0]).toBeCloseTo(10 + 324 / 34, 3)
  })

  it('has its scrolls in the middle of a long side only, three balusters each side of them', () => {
    const { f, b } = plan({ scrolls: true })
    const { runs } = classicRailing(b, f)
    const long = runs.find((r) => r.scrolls)!
    expect(runs.filter((r) => r.scrolls)).toHaveLength(1)
    // 3 × 19 cm of balusters in from each post's face.
    expect(long.scrolls!.map((n) => +n.toFixed(2))).toEqual([67, 277])
    expect(long.balusters.map((n) => +n.toFixed(2))).toEqual([19.5, 38.5, 57.5, 286.5, 305.5, 324.5])
  })

  it('without posts, turns its corners whole', () => {
    const { f, b } = plan({ posts: 0 })
    const ends = classicRailing(b, f).runs.flatMap((r) => [onRun(r, r.from + r.turnFrom * 15, 15), onRun(r, r.to + r.turnTo * 15, 15)])
    // Each run's outer face ends where the next one's starts: at the corners of the slab, and at the house.
    for (const [x, y, n] of [[359, 409, 2], [-15, 409, 2], [359, 310, 1], [-15, 310, 1]]) expect(ends.filter((p) => Math.hypot(p.x - x, p.y - y) < 0.01)).toHaveLength(n)
  })

  it('stops at the house’s wall where the balcony’s drawn into it', () => {
    const { f, b } = plan()
    b.points = rectPoints(0, 300, 344, 94)
    const posts = classicRailing(b, f).posts.filter((p) => p.house)
    expect(posts.map((p) => box(postOutline(p))[1])).toEqual([310, 310])
  })

  it('lets the light in through all but what’s solid', () => {
    expect(railingShuts(plan().b)).toBe(20)
    expect(railingShuts(plan({ style: 'solid' }).b)).toBe(105)
    expect(railingShuts(plan({ style: 'glass' }).b)).toBe(0)
  })
})

/** A column 30 × 30 (unless it's another size) with its middle there. */
const column = (x: number, y: number, more: Partial<PlanSymbol> = {}): PlanSymbol => ({ ...newSymbol('wall-post', x, y), width: 30, depth: 30, ...more })

describe('a classic railing and the columns by it', () => {
  // The right-hand side goes down from the house: from (344, 310) to (344, 394), its base out to 359.
  const built = (columns: PlanSymbol[], railing: Partial<Railing> = {}) => {
    const { f, b } = plan(railing)
    f.symbols.push(...columns)
    const r = classicRailing(b, f)
    return { ...r, f, b, side: r.runs.find((x) => x.a.x === 344 && x.a.y === 310) }
  }
  const spots = (r: { balusters: number[] } | undefined) => r?.balusters.map((n) => +n.toFixed(2))

  it('without one, has a post at each end', () => {
    const { side, posts, columns } = built([])
    // After the post, 25 of it: 49 clear up to the corner's (10 in from it).
    expect([side!.from, side!.to]).toEqual([24.4, 74.6])
    expect(spots(side)).toEqual([33.17, 49.5, 65.83])
    expect([posts.length, posts.filter((p) => p.house).length, columns.length]).toEqual([4, 2, 0])
  })

  it('ends at one standing there, with no post', () => {
    // Its middle's 7.5 past the balcony's edge, in line with the railing; its front's at 340.
    for (const type of ['wall-post', 'column', 'partition']) {
      const { side, posts, columns, f, b } = built([column(351.5, 325, { type, id: type })])
      expect([side!.from, side!.turnFrom, side!.to], type).toEqual([30, 0, 74.6])
      // 44 clear: two balusters.
      expect(spots(side)).toEqual([41, 63])
      expect(columns.map((c) => c.sym.id)).toEqual([type])
      // The corners' are still there, and the one at the other end.
      expect(posts.map((p) => box(postOutline(p))).sort((p, q) => p[0] - q[0] || p[1] - q[1])).toEqual([[-15, 310, 10, 335], [-15, 384, 10, 409], [334, 384, 359, 409]])
      expect(railingPosts(b, f)).toHaveLength(3)
    }
  })

  it('ends at one at the other end of a run, and at both', () => {
    const both = built([column(351.5, 325), column(-7.5, 325, { id: 'left' })])
    const left = both.runs.find((r) => r.a.x === 0 && r.a.y === 394)!
    // (That one's drawn up to the house: 84 long, 30 of it column.)
    expect(left.to).toBe(54)
    expect(both.posts.every((p) => !p.house)).toBe(true)
    expect(both.columns).toHaveLength(2)
  })

  it('stops at it with no posts chosen, too', () => {
    const { side, posts } = built([column(351.5, 325)], { posts: 0 })
    expect(side!.from).toBe(30)
    expect(posts).toEqual([])
  })

  it('takes no notice of one away from its end, beside it, or not up to the ceiling', () => {
    const plain = built([])
    for (const c of [
      column(351.5, 367), // half way along, 42 off the house
      column(300, 325), // on the building's wall, in the balcony
      column(325, 325), // beside the railing: its side's at the balcony's edge
      column(380, 325), // out past it
      column(351.5, 295), // in the house
      column(351.5, 325, { type: 'partition', partial: true }),
      column(351.5, 325, { type: 'sideboard' }),
    ]) {
      const { runs, posts, columns } = built([c])
      expect({ runs, posts, columns }).toEqual({ runs: plain.runs, posts: plain.posts, columns: [] })
    }
  })

  it('meets one that’s turned with no gap', () => {
    const { side } = built([column(351.5, 325, { rotation: 45 })])
    // Its corner's 21.21 from its middle: 36.21 from the house, and 28.9 by the railing's edges.
    expect(side!.from).toBeCloseTo(28.86, 1)
    expect(side!.balusters[0] - 6).toBeGreaterThan(36)
  })

  it('leaves the post at the corner where a wall stands all along a side', () => {
    const { side, posts } = built([column(351.5, 352, { type: 'partition', width: 84, depth: 15, rotation: 90 })])
    expect(side).toBeUndefined()
    expect(posts.map((p) => box(postOutline(p)))).toContainEqual([334, 384, 359, 409])
    expect(posts).toHaveLength(3)
  })

  it('is on the building’s wall with it, in its finish', () => {
    const outerWall = { finish: 'paint' as const, color: '#c9ad82' }
    // The house ends 10 past the balcony, or goes on well past it, its own wall then the nearest.
    for (const wide of [344, 600]) {
      const { f, b } = plan({}, { outerWall })
      f.rooms[0].points = rectPoints(0, 0, wide, 300)
      f.rooms[0].walls = { finish: 'paint', color: '#ffffff' }
      const on = (s: PlanSymbol) => columnWall(s, f.rooms)
      for (const s of [column(351.5, 325), column(359, 325), column(-7.5, 325), column(172, 325)]) {
        expect(on(s), `${s.x} of ${wide}`).toEqual({ room: b, edge: 0 })
        expect(wallSurfaceAt(on(s)!.room, on(s)!.edge)).toBe(outerWall)
      }
      // Its back shows past the end of the building (at 354), if that ends there.
      expect(columnBack(column(351.5, 325), f.rooms)).toBeCloseTo(wide === 344 ? 12.5 : 0, 3)
      expect(columnBack(column(172, 325), f.rooms)).toBe(0)
      // Well past it, or on the other side of the wall, it's the room's.
      expect(on(column(172, 285, { rotation: 180 }))?.room).toBe(f.rooms[0])
      if (wide === 600) expect(on(column(420, 325))?.room).toBe(f.rooms[0])
    }
  })
})
