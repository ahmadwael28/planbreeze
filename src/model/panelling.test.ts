import { describe, expect, it } from 'vitest'
import { bedHead } from './bedside'
import { dist } from './geometry'
import { faceOf, rowOf } from './joinery'
import { clearWall, facePieces, lookOf, panelBuilt, PANEL_LOOKS, panels, seated, standClear, wearLook } from './panelling'
import { newFloor, newRoom, newSymbol } from './project'
import { skirtingRuns } from './skirting'
import type { Floor, PlanSymbol } from './types'

/** A plain room 400 × 300 cm, 250 high, with panelling in the middle of its top wall (at y 0). */
function room(more: Partial<PlanSymbol> = {}, others: PlanSymbol[] = []): { floor: Floor; sym: PlanSymbol } {
  const floor = newFloor('Ground')
  floor.height = 250
  floor.rooms = [newRoom(floor, [{ x: 0, y: 0 }, { x: 400, y: 0 }, { x: 400, y: 300 }, { x: 0, y: 300 }], 10)]
  const depth = more.depth ?? 4
  const sym: PlanSymbol = { ...newSymbol('wall-panel', 200, depth / 2), width: 300, depth, height: 200, ...more }
  floor.symbols = [sym, ...others]
  return { floor, sym }
}
const item = (type: string, x: number, y: number, more: Partial<PlanSymbol> = {}): PlanSymbol => ({ ...newSymbol(type, x, y), ...more })
const inWall = (floor: Floor, type: string, edge: number, offset: number, more: Partial<PlanSymbol> = {}) => item(type, 0, 0, { wall: { roomId: floor.rooms[0].id, edge, offset }, ...more })

describe('what is built of a panelling', () => {
  it('is one piece where nothing is in its way', () => {
    const { floor, sym } = room()
    const b = panelBuilt(sym, floor)
    expect(b.edge).toBe(0)
    expect(b.parts.map((p) => p.pieces)).toEqual([[{ x0: -150, x1: 150, y0: 0, y1: 200 }]])
    expect(b.stopped.size).toBe(0)
  })

  it('goes up to the ceiling there is over it, a gypsum one too', () => {
    const { floor, sym } = room({ toCeiling: true })
    expect(panelBuilt(sym, floor).top).toBe(250)
    const low = { ...floor, rooms: [{ ...floor.rooms[0], ceiling: { style: 'flat' as const, drop: 20, band: 40 } }] }
    expect(panelBuilt(sym, low).top).toBe(230)
  })

  it('stops at doors, goes round windows and stops at columns', () => {
    const { floor, sym } = room({ toCeiling: true })
    // A window 100 × 100 in the middle of it, its sill at 90.
    floor.symbols.push(inWall(floor, 'window', 0, 200, { width: 100, height: 100, elevation: 90 }))
    const [p] = panelBuilt(sym, floor).parts
    const over = (x: number) => p.pieces.filter((q) => q.x0 < x && q.x1 > x)
    expect(over(0)).toHaveLength(2)
    expect(over(0)[0].y1).toBeLessThanOrEqual(90)
    expect(over(0)[1].y0).toBeGreaterThanOrEqual(190)
    expect(over(-100)).toHaveLength(1)
    expect(panelBuilt(sym, floor).stopped).toEqual(new Set(['opening']))
    // A column 30 wide against the wall, from 300 to 330: from there on 100 to 130 along it.
    const { floor: f2, sym: s2 } = room({}, [item('wall-post', 315, 10, { width: 30, depth: 20, height: 250 })])
    const b2 = panelBuilt(s2, f2)
    expect(b2.parts[0].pieces.map((q) => [q.x0, q.x1])).toEqual([[-150, 100], [130, 150]])
    expect(b2.stopped).toEqual(new Set(['column']))
  })

  it('stops at the end of its wall', () => {
    const { floor, sym } = room({ x: 300 })
    // From 150 to 450 on a wall that ends at 400.
    expect(panelBuilt(sym, floor).parts[0].pieces.map((q) => [Math.round(q.x0), Math.round(q.x1)])).toEqual([[-150, 100]])
  })

  it('is clear of a door’s leaf standing open along its wall', () => {
    // A door at the end of the right-hand wall, hinged by the top wall, opening into the room: its leaf stands along it.
    const { floor, sym } = room({ width: 390, toCeiling: true })
    const plain = panelBuilt(sym, floor).parts[0].pieces
    expect(plain).toHaveLength(1)
    for (const flipX of [true, false]) {
      const f: Floor = { ...floor, symbols: [sym, inWall(floor, 'door', 1, 50, { width: 90, flipX })] }
      const b = panelBuilt(sym, f)
      if (b.stopped.has('leaf')) expect(Math.max(...b.parts[0].pieces.map((q) => q.x1))).toBeLessThan(120)
      else expect(b.parts[0].pieces).toHaveLength(1)
    }
  })

  it('has a ledge, and a lower part under it as thick as it stands out', () => {
    const { floor, sym } = room({ depth: 10, toCeiling: true, led: true, panel: { layout: 'ledge', ledge: 122, lights: ['ledge'] } })
    const b = panelBuilt(sym, floor)
    const [low, high] = b.parts
    expect([low.id, low.out, low.pieces[0].y1]).toEqual(['lower', 10, 120])
    expect([high.id, high.out, high.pieces[0].y0, high.pieces[0].y1]).toEqual(['upper', 2, 122, 250])
    expect(b.boards).toEqual([{ x0: -150, x1: 150, y: 122, out: 10, lip: true }])
    expect(b.lines.map((l) => [l.id, l.len])).toEqual([['ledge', 298]])
    // Its light's behind the lip, in front of the upper part's face.
    expect(b.lines[0].z).toBeGreaterThan(2)
    expect(b.lines[0].z).toBeLessThan(10 - 1)
  })

  it('has whole slats only, in the middle of it', () => {
    const { floor, sym } = room()
    const part = panelBuilt(sym, floor).parts[0]
    // 1.6 cm slats 1 cm apart over 300 cm: 115 of them, 298 cm in all.
    expect(rowOf(faceOf({ look: 'fine' }), 300)).toMatchObject({ n: 115, each: 1.6 })
    expect(facePieces(part)).toHaveLength(115)
    expect(facePieces(part)[0].x0).toBeCloseTo(-149, 5)
  })
})

describe('the whole wall', () => {
  it('is from end to end, or as far as a door', () => {
    const { floor, sym } = room({ x: 150, width: 100 })
    expect(clearWall(sym, floor)).toEqual({ x: 200, y: 2, width: 400 })
    // A door 90 wide in the middle of the last 110 cm: its frame starts a little before 300.
    const f: Floor = { ...floor, symbols: [sym, inWall(floor, 'door', 0, 345, { width: 90 })] }
    const c = clearWall(sym, f)!
    expect(c.x - c.width / 2).toBeCloseTo(0, 5)
    expect(c.x + c.width / 2).toBeLessThanOrEqual(300)
    expect(c.x + c.width / 2).toBeGreaterThan(285)
  })
})

describe('what is on it and against it', () => {
  it('puts what hangs on the wall on its face, and leaves the plan as it is', () => {
    const { floor, sym } = room({ depth: 10, panel: { layout: 'ledge', ledge: 122 } })
    const low = item('switch', 100, 10, { height: 100 })
    const lamp = item('wall-light', 150, 7, { depth: 14, elevation: 180 })
    const off = item('switch', 380, 10, { height: 100 })
    floor.symbols = [sym, low, lamp, off]
    const seen = seated(floor)
    // On the lower part, 10 out; on the upper, 2 out; past its end, on the wall.
    expect(seen.symbols[1]).toMatchObject({ x: 100, y: 20 })
    expect(seen.symbols[2].y).toBeCloseTo(9, 5)
    expect(seen.symbols[3]).toBe(off)
    expect(floor.symbols[1]).toBe(low)
    // The same item again, so nothing's built again for it.
    expect(seated({ ...floor }).symbols[1]).toBe(seen.symbols[1])
  })

  it('moves a bed and nightstands off the wall as it is put up behind them, and back as it is taken down', () => {
    const { floor, sym } = room({ depth: 10, panel: { head: { look: 'channels' } } })
    const bed = item('bed-double', 200, 100, { width: 160, depth: 200 })
    const table = item('nightstand', 80, 20, { depth: 40 })
    const far = item('nightstand', 200, 280, { depth: 40 })
    const before: Floor = { ...floor, symbols: [bed, table, far] }
    const after = standClear(before, { ...before, symbols: [...before.symbols, sym] })
    // Against the headboard: 10 of panelling and 8 of channels; the table (from 57 to 103) against both, too, at 100.
    expect(after.symbols[0]).toMatchObject({ x: 200, y: 118 })
    expect(after.symbols[1].y).toBe(38)
    expect(after.symbols[2]).toBe(far)
    // Thinner, they follow it; gone, they're back at the wall.
    const thin = standClear(after, { ...after, symbols: after.symbols.map((s) => (s.id === sym.id ? { ...s, depth: 4, y: 2 } : s)) })
    expect(thin.symbols[0].y).toBe(112)
    expect(standClear(thin, { ...thin, symbols: thin.symbols.slice(0, 3) }).symbols[0].y).toBe(100)
  })

  it('leaves a bed without its own headboard where the wall has one', () => {
    const { floor, sym } = room({ depth: 10, panel: { head: { look: 'channels' } } })
    const bed = item('bed-double', 200, 118, { width: 160, depth: 200 })
    const f = { ...floor, symbols: [sym, bed] }
    expect(bedHead(bed, f)).toMatchObject({ off: true, onWall: true })
    expect(bedHead({ ...bed, bed: { head: true } }, f).off).toBe(false)
    expect(bedHead(bed, { ...floor, symbols: [bed] }).off).toBe(false)
  })

  it('breaks the skirting where it comes down to the floor', () => {
    const { floor, sym } = room()
    const total = (f: Floor) => skirtingRuns(f.rooms[0], f).reduce((t, r) => t + dist(r.a, r.b), 0)
    const bare = total({ ...floor, symbols: [] })
    expect(bare - total({ ...floor, symbols: [sym] })).toBeCloseTo(300, 0)
  })
})

describe('ready-made looks', () => {
  it.each(PANEL_LOOKS.map((l) => [l.id, l] as const))('%s is built, and is known as itself', (id, look) => {
    const { floor, sym } = room({ panel: { head: { look: 'plain', width: 160 } } })
    const worn = structuredClone(sym)
    wearLook(worn, look)
    expect(worn.width).toBe(300)
    expect(worn.panel!.head!.width).toBe(160)
    expect(lookOf(worn)).toBe(id)
    const f = { ...floor, symbols: [worn] }
    const b = panelBuilt(panels(f)[0], f)
    expect(b.parts.flatMap((p) => facePieces(p, b.lines)).length).toBeGreaterThan(0)
    expect(b.lines.length + b.glows.length > 0).toBe(!!look.panel.lights)
  })
})
