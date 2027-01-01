/** A balcony's railing: what it's made up of, worked out by hand. The balcony's 344 × 84 cm, along the bottom of a room as wide. */
import { describe, expect, it } from 'vitest'
import { newFloor, newOutdoor, newRoom, rectPoints } from './project'
import { changeRailing, classicRailing, CREAM_STONE, onRun, postOutline, railingOf, railingPosts, railingShuts } from './railing'
import type { Floor, Railing, Room } from './types'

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
    expect(railingPosts(b, f.rooms).map(box)).toEqual(expect.arrayContaining([[334, 384, 359, 409], [334, 310, 359, 335], [-15, 384, 10, 409], [-15, 310, 10, 335]]))
    expect(railingPosts(b, f.rooms)).toHaveLength(4)
    expect(classicRailing(b, f.rooms).posts.filter((p) => p.house)).toHaveLength(2)
    expect(railingPosts(plan({ posts: 0 }).b, f.rooms)).toEqual([])
  })

  it('has its balusters evenly between them', () => {
    const { f, b } = plan()
    const { runs } = classicRailing(b, f.rooms)
    // The long side: 344 less 10 at each end, 324 clear: 17 of them, 19.06 apart. The short ones: 84 less 10 and 25: 49, so 3.
    expect(runs.map((r) => r.balusters.length).sort((p, q) => p - q)).toEqual([3, 3, 17])
    const long = runs.find((r) => r.balusters.length === 17)!
    expect(long.balusters[1] - long.balusters[0]).toBeCloseTo(324 / 17, 3)
    expect(long.balusters[0]).toBeCloseTo(10 + 324 / 34, 3)
  })

  it('has its scrolls in the middle of a long side only, three balusters each side of them', () => {
    const { f, b } = plan({ scrolls: true })
    const { runs } = classicRailing(b, f.rooms)
    const long = runs.find((r) => r.scrolls)!
    expect(runs.filter((r) => r.scrolls)).toHaveLength(1)
    // 3 × 19 cm of balusters in from each post's face.
    expect(long.scrolls!.map((n) => +n.toFixed(2))).toEqual([67, 277])
    expect(long.balusters.map((n) => +n.toFixed(2))).toEqual([19.5, 38.5, 57.5, 286.5, 305.5, 324.5])
  })

  it('without posts, turns its corners whole', () => {
    const { f, b } = plan({ posts: 0 })
    const ends = classicRailing(b, f.rooms).runs.flatMap((r) => [onRun(r, r.from + r.turnFrom * 15, 15), onRun(r, r.to + r.turnTo * 15, 15)])
    // Each run's outer face ends where the next one's starts: at the corners of the slab, and at the house.
    for (const [x, y, n] of [[359, 409, 2], [-15, 409, 2], [359, 310, 1], [-15, 310, 1]]) expect(ends.filter((p) => Math.hypot(p.x - x, p.y - y) < 0.01)).toHaveLength(n)
  })

  it('stops at the house’s wall where the balcony’s drawn into it', () => {
    const { f, b } = plan()
    b.points = rectPoints(0, 300, 344, 94)
    const posts = classicRailing(b, f.rooms).posts.filter((p) => p.house)
    expect(posts.map((p) => box(postOutline(p))[1])).toEqual([310, 310])
  })

  it('lets the light in through all but what’s solid', () => {
    expect(railingShuts(plan().b)).toBe(20)
    expect(railingShuts(plan({ style: 'solid' }).b)).toBe(105)
    expect(railingShuts(plan({ style: 'glass' }).b)).toBe(0)
  })
})
