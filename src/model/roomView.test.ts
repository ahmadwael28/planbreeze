import { describe, expect, it } from 'vitest'
import { pointInPolygon } from './geometry'
import { blockOf } from './itemView'
import { newFloor, newRoom, newSymbol, rectPoints } from './project'
import { roomViews } from './roomView'
import type { View } from './roomView'
import type { Floor, PlanSymbol, Point, Room } from './types'

const wide = Math.tan((37.5 * Math.PI) / 180)
/** A computer's picture, 75° across and 16 by 9; and a phone's held upright, 75° up and 40° across. */
const lens = { h: wide, v: (wide * 9) / 16 }
const phone = { h: wide * 0.475, v: wide }

const room = (pts: Point[]): Room => ({ ...newRoom(newFloor('Ground'), pts, 10), id: 'r' })
const plan = (r: Room, ...symbols: PlanSymbol[]): Floor => ({ ...newFloor('Ground'), rooms: [r], symbols })
const item = (type: string, x: number, y: number, more: Partial<PlanSymbol> = {}): PlanSymbol => ({ ...newSymbol(type, x, y), ...more })

/** How far a place is from an item's footprint (0: over it). */
const from = (p: Point, s: PlanSymbol, floor: Floor) => {
  const b = blockOf(s, floor)
  const [dx, dy] = [p.x - b.x, p.y - b.y]
  return Math.hypot(Math.max(0, Math.abs(dx * b.cos + dy * b.sin) - b.w), Math.max(0, Math.abs(dy * b.cos - dx * b.sin) - b.d))
}
/** How far to the side of the picture's middle a place is, in degrees. */
const aside = ({ eye, look }: View, p: Point) => {
  const d = Math.atan2(p.y - eye.y, p.x - eye.x) - Math.atan2(look.y - eye.y, look.x - eye.x)
  return Math.abs((Math.atan2(Math.sin(d), Math.cos(d)) * 180) / Math.PI)
}

describe('seeing a room', () => {
  it('is across it from near a corner, with nothing in it', () => {
    const r = room(rectPoints(0, 0, 500, 400))
    const [{ eye, look }] = roomViews(r, plan(r), lens)
    expect(Math.min(eye.x, 500 - eye.x)).toBeLessThan(110)
    expect(Math.min(eye.y, 400 - eye.y)).toBeLessThan(110)
    expect(aside({ eye, look }, { x: 250, y: 200 })).toBeLessThan(15)
    // At eye level, a little down.
    expect(eye.h).toBe(155)
    expect(look.h).toBeLessThan(eye.h)
  })

  it('is never in a curtain or a wardrobe, or up against one', () => {
    // Both of the farthest corners (where the camera used to stand) are taken, by a curtain and by a wardrobe.
    const r = room(rectPoints(0, 0, 500, 400))
    const all = [
      item('curtain', 250, 12, { width: 480, depth: 15, height: 250 }),
      item('wardrobe', 450, 320, { width: 100, depth: 150, height: 240 }),
      item('wardrobe', 40, 340, { width: 80, depth: 110, height: 240 }),
    ]
    const floor = plan(r, ...all)
    for (const l of [lens, phone]) {
      for (const { eye } of roomViews(r, floor, l)) for (const s of all) expect(from(eye, s, floor)).toBeGreaterThanOrEqual(34)
    }
  })

  it('has nobody standing right in front of the camera', () => {
    const r = room(rectPoints(0, 0, 500, 400))
    const people = [item('person', 90, 90), item('person', 410, 310), item('person', 250, 200)]
    const floor = plan(r, ...people)
    for (const l of [lens, phone]) {
      const [view] = roomViews(r, floor, l)
      for (const p of people) if (aside(view, p) < 40) expect(Math.hypot(p.x - view.eye.x, p.y - view.eye.y)).toBeGreaterThan(130)
    }
  })

  it("shows a bedroom's bed, from in front of it", () => {
    const r = room(rectPoints(0, 0, 420, 450))
    // Its head to the top wall.
    const bed = item('bed-double', 210, 105, { width: 180, depth: 200, height: 50 })
    for (const l of [lens, phone]) {
      const [view] = roomViews(r, plan(r, bed), l)
      expect(aside(view, bed)).toBeLessThan((Math.atan(l.h) * 180) / Math.PI)
      expect(view.eye.y).toBeGreaterThan(205)
    }
  })

  it('has another, for what the first one does not show', () => {
    const r = room(rectPoints(0, 0, 600, 400))
    const floor = plan(r, item('bed-double', 105, 200, { width: 180, depth: 200, height: 50, rotation: 270 }), item('desk', 560, 200, { width: 140, depth: 60, rotation: 90 }))
    const [first, other] = roomViews(r, floor, phone)
    expect(Math.hypot(first.eye.x - other.eye.x, first.eye.y - other.eye.y)).toBeGreaterThan(100)
    const seen = (v: View) => floor.symbols.filter((s) => aside(v, s) < 20).map((s) => s.type)
    expect(new Set([...seen(first), ...seen(other)]).size).toBe(2)
  })

  it('is not from behind a door that stands open, unless that was shut', () => {
    const r = room(rectPoints(0, 0, 180, 300))
    const door = { ...newSymbol('door', 90, 305), id: 'door', wall: { roomId: 'r', edge: 2, offset: 90 }, width: 90 }
    const [open] = roomViews(r, plan(r, door), lens)
    expect(open.eye.x > 125 && open.eye.y > 215).toBe(false)
    expect(roomViews(r, plan(r, door), lens, { door: true })).toHaveLength(2)
  })

  it('stays in a room of any shape, and works in one with no clear floor', () => {
    const l = room([
      { x: 0, y: 0 },
      { x: 600, y: 0 },
      { x: 600, y: 200 },
      { x: 250, y: 200 },
      { x: 250, y: 600 },
      { x: 0, y: 600 },
    ])
    for (const { eye } of roomViews(l, plan(l), lens)) expect(pointInPolygon(eye, l.points)).toBe(true)
    const wc = room(rectPoints(0, 0, 90, 130))
    const [{ eye }] = roomViews(wc, plan(wc, item('toilet', 45, 35), item('washbasin', 45, 110)), lens)
    expect(pointInPolygon(eye, wc.points)).toBe(true)
  })

  it('is quick in a big room full of things', () => {
    const r = room(rectPoints(0, 0, 1200, 900))
    const all = Array.from({ length: 80 }, (_, i) => item(i % 3 ? 'armchair' : 'wardrobe', 60 + (i % 12) * 95, 60 + Math.floor(i / 12) * 120))
    const t0 = performance.now()
    expect(roomViews(r, plan(r, ...all), lens).length).toBeGreaterThan(0)
    expect(performance.now() - t0).toBeLessThan(1000)
  })
})
