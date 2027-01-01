/** The plaster round a door or window outside, by hand-worked numbers: a 120 × 120 window, its sill at 90, over a 300 × 120 balcony. */
import { describe, expect, it } from 'vitest'
import { newFloor, newOutdoor, newRoom, newSymbol, rectPoints } from './project'
import { changeSurround, clearOfSurrounds, outerFace, surroundBuilt, surroundOutlines } from './surround'
import type { Floor, PlanSymbol, Surround } from './types'

const plan = (surround: Surround | undefined = {}, more: Partial<PlanSymbol> = {}): Floor => {
  const f = newFloor('G')
  f.height = 270
  f.rooms.push(newRoom(f, rectPoints(0, 0, 300, 200), 10))
  f.rooms.push(newOutdoor(f, rectPoints(0, 210, 300, 120), 'balcony'))
  f.symbols.push({ ...newSymbol('window', 0, 0), width: 120, height: 120, elevation: 90, wall: { roomId: f.rooms[0].id, edge: 2, offset: 150 }, surround, ...more })
  return f
}
const built = (f: Floor) => surroundBuilt(f.symbols[0], f)
const round = (ring: { x: number; y: number }[]) => [Math.min(...ring.map((p) => p.x)), Math.min(...ring.map((p) => p.y)), Math.max(...ring.map((p) => p.x)), Math.max(...ring.map((p) => p.y))].map((n) => +n.toFixed(2))

describe('a surround outside', () => {
  it('has a pilaster each side, from the floor, and a head over it with a cornice', () => {
    const b = built(plan())!
    expect(b).toMatchObject({ out: 5, fluted: false, cornice: 9, cornerOut: [7, 7], stopped: false, color: undefined })
    expect(b.pilasters).toEqual([{ x0: -80, x1: -60, y0: 0, y1: 210 }, { x0: 60, x1: 80, y0: 0, y1: 210 }])
    expect(b.head).toEqual({ x0: -80, x1: 80, y0: 210, y1: 237 })
  })

  it('is on the outer face, whichever way the window’s turned', () => {
    for (const flip of [{}, { flipX: true }, { flipY: true }]) {
      // The wall's outer face is at y 210; the window's middle at x 150.
      const turned = plan({}, flip)
      expect(surroundOutlines(turned.symbols[0], turned)!.pilasters.map(round).sort((p, q) => p[0] - q[0])).toEqual([[70, 210, 90, 215], [210, 210, 230, 215]])
    }
    const f = plan()
    expect(outerFace(f.symbols[0], f)).toMatchObject({ room: { kind: 'balcony' } })
    // With no balcony there, it's outside all the same; between two rooms, nowhere.
    const open = { ...f, rooms: [f.rooms[0]] }
    expect(outerFace(open.symbols[0], open)).toEqual({ face: -1 })
    expect(surroundBuilt(open.symbols[0], open)!.pilasters).toHaveLength(2)
    const inside = { ...f, rooms: [f.rooms[0], newRoom(f, rectPoints(0, 210, 300, 120), 10)] }
    expect(outerFace(inside.symbols[0], inside)).toBeNull()
    expect(surroundBuilt(inside.symbols[0], inside)).toBeNull()
  })

  it('keeps to the wall there is: its ends, what’s next to it, the ceiling', () => {
    // 40 cm of wall on the left as seen from inside, a railing's posts aside: 45 asked for.
    const wide = built(plan({ width: 45 }, { wall: { roomId: '', edge: 2, offset: 0 } }))
    expect(wide).toBeNull()
    const f = plan({ width: 45 })
    f.symbols[0].wall!.offset = 200
    const b = built(f)!
    // The middle's 100 from one end of the balcony: 40 past the window, its cornice no further.
    expect(b.pilasters.map((p) => +(p.x1 - p.x0).toFixed(1)).sort((p, q) => p - q)).toEqual([40, 45])
    expect(b.stopped).toBe(true)
    expect(Math.min(...b.cornerOut)).toBe(0)
    // Another window 30 cm along: one with its own round it takes half of that.
    const two = plan({ width: 20 }, { width: 60 })
    two.symbols.push({ ...two.symbols[0], id: 'other', wall: { ...two.symbols[0].wall!, offset: 60 } })
    expect(Math.min(...built(two)!.pilasters.map((p) => p.x1 - p.x0))).toBe(15)
    // A gypsum ceiling 50 down: 10 left over the window, no room for a cornice.
    const low = plan()
    low.rooms[1].ceiling = { style: 'flat', drop: 50, band: 0 } as never
    expect(built(low)).toMatchObject({ cornice: 0, head: { y0: 210, y1: 220 } })
    // And a door with wood slats on that face has none.
    const door = plan({}, { type: 'door', width: 90, height: 210, elevation: 0, slats: { width: 40, side: 'other' } })
    expect(built(door)).toBeNull()
    delete door.symbols[0].slats
    // (Clear of its architrave, 6 cm round it.)
    expect(built({ ...door, symbols: [{ ...door.symbols[0] }] })!.pilasters[1]).toMatchObject({ x0: 51, x1: 71, y1: 216 })
  })

  it('stays clear of a classic railing’s posts', () => {
    const f = plan({ width: 45 })
    f.rooms[1] = { ...f.rooms[1], wallThickness: 15, railing: { style: 'classic', height: 105, posts: 40 } }
    f.symbols[0].wall!.offset = 200
    // The end post stands 25 into the balcony: 15 of the 40 are left.
    expect(Math.min(...built(f)!.pilasters.map((p) => p.x1 - p.x0))).toBe(15)
  })

  it('leaves out what’s as usual', () => {
    const s = plan(undefined).symbols[0]
    changeSurround(s, { width: 20, out: 5, fluted: false, cornice: undefined })
    expect(s.surround).toEqual({})
    changeSurround(s, { width: 90, out: 1, fluted: true, cornice: false, color: '#ffffff' })
    expect(s.surround).toEqual({ width: 45, out: 3, fluted: true, cornice: false, color: '#ffffff' })
    changeSurround(s, null)
    expect('surround' in s).toBe(false)
  })

  it('has furniture stand clear of its pilasters, and go back as they do', () => {
    const before = plan(undefined)
    delete before.symbols[0].surround
    // A 40 × 30 cabinet against the wall where a pilaster goes, and another clear of both.
    const at = (id: string, x: number): PlanSymbol => ({ ...newSymbol('sideboard', x, 225), id, width: 40, depth: 30, height: 80, rotation: 0 })
    before.symbols.push(at('by', 220), at('clear', 275))
    const on = (f: Floor, surround?: Surround) => ({ ...f, symbols: f.symbols.map((s, i) => (i ? s : { ...s, surround })) })
    const where = (f: Floor) => f.symbols.slice(1).map((s) => s.y)
    const put = clearOfSurrounds(before, on(before, {}))
    // 5 cm out, and its plinth's 1.5.
    expect(where(put)).toEqual([231.5, 225])
    const more = clearOfSurrounds(put, on(put, { out: 10 }))
    expect(where(more)).toEqual([236.5, 225])
    expect(where(clearOfSurrounds(more, on(more, undefined)))).toEqual([225, 225])
    // Moved up against the wall there, it's put back off it.
    const moved = { ...put, symbols: put.symbols.map((s) => (s.id === 'clear' ? { ...s, x: 225 } : s)) }
    expect(where(clearOfSurrounds(put, moved))).toEqual([231.5, 231.5])
  })
})
