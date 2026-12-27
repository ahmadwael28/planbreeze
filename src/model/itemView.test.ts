import { describe, expect, it } from 'vitest'
import { pointInPolygon } from './geometry'
import { itemView } from './itemView'
import type { Spot } from './itemView'
import { newFloor, newRoom, newSymbol, rectPoints } from './project'
import type { Floor, PlanSymbol, Room } from './types'

/** A picture 75° across, 16 by 9. */
const lens = { h: Math.tan((37.5 * Math.PI) / 180), v: (Math.tan((37.5 * Math.PI) / 180) * 9) / 16 }
const room = (w: number, h: number): Room => ({ ...newRoom(newFloor('Ground'), rectPoints(0, 0, w, h), 10), id: 'r' })
const plan = (r: Room, ...symbols: PlanSymbol[]): Floor => ({ ...newFloor('Ground'), rooms: [r], symbols })
const item = (type: string, x: number, y: number, more: Partial<PlanSymbol> = {}): PlanSymbol => ({ ...newSymbol(type, x, y), ...more })
/** Whether a place is over an item's footprint (turned by quarters), with this much to spare. */
const over = (p: Spot, s: PlanSymbol, by = 0) => {
  const [w, d] = s.rotation % 180 ? [s.depth, s.width] : [s.width, s.depth]
  return Math.abs(p.x - s.x) < w / 2 + by && Math.abs(p.y - s.y) < d / 2 + by
}
/** How far round from straight in front of it (it faces down the plan), in degrees. */
const aside = (p: Spot, s: PlanSymbol) => Math.abs((Math.atan2(p.x - s.x, p.y - s.y) * 180) / Math.PI)

describe('looking at an item', () => {
  const bed = item('bed-double', 250, 105, { width: 160, depth: 200, height: 50 })

  it('is from clear floor in front of it, a little to one side, down at it', () => {
    const r = room(500, 450)
    const { eye, look } = itemView(bed, plan(r, bed), lens)!
    expect(pointInPolygon(eye, r.points)).toBe(true)
    expect(over(eye, bed, 20)).toBe(false)
    expect(aside(eye, bed)).toBeGreaterThan(10)
    expect(aside(eye, bed)).toBeLessThan(60)
    expect([look.x, look.y]).toEqual([250, 105])
    // From standing height, down at the middle of it.
    expect(eye.h).toBeGreaterThanOrEqual(130)
    expect(look.h).toBeLessThan(60)
  })

  it('is never from in a wardrobe, or from behind one', () => {
    // Wardrobes down both sides of the foot of the bed, where one would stand; and one across, out in the room.
    const r = room(500, 450)
    const tall = [item('wardrobe', 80, 330, { width: 150, depth: 200, height: 240 }), item('wardrobe', 420, 330, { width: 150, depth: 200, height: 240 })]
    const { eye } = itemView(bed, plan(r, bed, ...tall), lens)!
    for (const w of tall) expect(over(eye, w, 20)).toBe(false)
    // In the gap between the two (155 … 345), seeing out of it.
    expect(eye.x).toBeGreaterThan(155)
    expect(eye.x).toBeLessThan(345)
  })

  it('is over the top of something low, not through something tall', () => {
    const r = room(500, 700)
    const tv = item('tv', 250, 8, { width: 140, depth: 8, height: 80, elevation: 100 })
    const screen = item('wardrobe', 250, 260, { width: 300, depth: 40, height: 230 })
    const { eye } = itemView(tv, plan(r, tv, screen), lens)!
    // On the TV's side of it.
    expect(eye.y).toBeLessThan(240)
    const table = item('coffee-table', 250, 260, { width: 300, depth: 40, height: 40 })
    expect(over(itemView(tv, plan(r, tv, table), lens)!.eye, table)).toBe(false)
  })

  it('is under a hanging lamp, whose wires hide nothing', () => {
    const r = room(500, 600)
    const ac = item('ac-split', 250, 11, { width: 90, depth: 22, height: 30, elevation: 210 })
    // Close by it: seen past, over the lamp (170 to 178) and between its wires.
    const lamp = item('linear-pendant', 250, 60, { width: 300 })
    expect(itemView(ac, plan(r, ac, lamp), lens)).toEqual(itemView(ac, plan(r, ac), lens))
  })

  it("is in front of a window, whatever's drawn over it", () => {
    const r = room(500, 600)
    const window = item('window', 250, 0, { wall: { roomId: 'r', edge: 0, offset: 250 } })
    const blind = item('blind', 250, 4, { width: 130, depth: 8, height: 160 })
    expect(itemView(window, plan(r, window, blind), lens)).toEqual(itemView(window, plan(r, window), lens))
    // (The window's side of the room is up the plan: it's looked at from below it.)
    expect(aside(itemView(window, plan(r, window, blind), lens)!.eye, window)).toBeLessThan(50)
  })

  it('is not from behind a door that stands open', () => {
    const r = room(160, 220)
    const toilet = item('toilet', 80, 40)
    const door = { ...newSymbol('door', 80, 225), wall: { roomId: 'r', edge: 2, offset: 80 }, width: 80 }
    const { eye } = itemView(toilet, plan(r, toilet, door), lens)!
    // Hinged 37 from its middle, at x 117 as it's turned; it stands open there, from the wall 74 in.
    expect(Math.abs(eye.x - 117) < 10 && eye.y > 146).toBe(false)
    expect(eye.y).toBeGreaterThan(90)
  })

  it("is as far as it takes for all of it to fit, and close to what's small", () => {
    const r = room(800, 800)
    const wide = item('wardrobe', 400, 30, { width: 360, depth: 60, height: 240 })
    const outlet = item('outlet', 400, 2)
    const far = (s: PlanSymbol) => {
      const { eye } = itemView(s, plan(r, s), lens)!
      return Math.hypot(eye.x - s.x, eye.y - s.y)
    }
    // Half of 360 and some, in 0.6 of a picture that's 0.767 to a side at 1 away: 390 or so.
    expect(far(wide)).toBeGreaterThan(300)
    expect(far(outlet)).toBeLessThan(200)
  })

  it('works in a room hardly bigger than what is in it, on the ceiling, in a wall and out of doors', () => {
    const wc = room(90, 130)
    const toilet = item('toilet', 45, 35)
    expect(pointInPolygon(itemView(toilet, plan(wc, toilet), lens)!.eye, wc.points)).toBe(true)
    const r = room(400, 400)
    const light = item('light', 200, 200)
    const up = itemView(light, plan(r, light), lens)!
    expect(up.look.h).toBeGreaterThan(up.eye.h)
    const window = item('window', 200, 0, { wall: { roomId: 'r', edge: 0, offset: 200 } })
    expect(pointInPolygon(itemView(window, plan(r, window), lens)!.eye, r.points)).toBe(true)
    const tree = item('plant', 2000, 200)
    expect(pointInPolygon(itemView(tree, plan(r, tree), lens)!.eye, r.points)).toBe(false)
  })

  it('takes in all of a panelling, up its wall, and a TV unit with its back', () => {
    const r = room(500, 500)
    const panel = item('wall-panel', 250, 5, { width: 300, depth: 10, height: 240 })
    const seen = itemView(panel, plan(r, panel), lens)!
    // Looked at half way up it, from far enough for 300 cm across to fit.
    expect(seen.look.h).toBe(120)
    expect(seen.eye.y).toBeGreaterThan(200)
    const unit = item('tv-desk', 250, 35, { width: 294, depth: 70, height: 75 })
    expect(itemView(unit, plan(r, unit), lens)!.look.h).toBe(62.5)
  })

  it('is quick in a big room full of things', () => {
    const r = room(1200, 900)
    const all = Array.from({ length: 80 }, (_, i) => item(i % 3 ? 'armchair' : 'wardrobe', 60 + (i % 12) * 95, 60 + Math.floor(i / 12) * 120))
    const t0 = performance.now()
    expect(itemView(all[40], plan(r, ...all), lens)).not.toBeNull()
    expect(performance.now() - t0).toBeLessThan(1000)
  })
})
