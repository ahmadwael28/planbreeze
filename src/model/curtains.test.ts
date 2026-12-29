import { describe, expect, it } from 'vitest'
import { crossings, doorsAcross, drawnClear, openNow } from './curtains'
import { newFloor, newRoom, newSymbol, rectPoints } from './project'
import type { Floor, PlanSymbol, Room } from './types'

const room: Room = { ...newRoom(newFloor('Ground'), rectPoints(0, 0, 400, 300), 10), id: 'r' }
/** An aluminium door 90 wide in the bottom wall (its middle at y 305), and a curtain over it inside, against the wall. */
const door = (more: Partial<PlanSymbol> = {}): PlanSymbol => ({ ...newSymbol('door-alu', 200, 305), id: 'd', width: 90, wall: { roomId: 'r', edge: 2, offset: 200 }, ...more })
const curtain = (more: Partial<PlanSymbol> = {}): PlanSymbol => ({ ...newSymbol('curtain', 200, 292.5), id: 'c', width: 200, depth: 15, rotation: 180, ...more })
const plan = (...symbols: PlanSymbol[]): Floor => ({ ...newFloor('Ground'), rooms: [room], symbols })

describe('a door that opens through a curtain', () => {
  it('stands across it at its hinge', () => {
    // Its frame's 5 in, so it's hinged 40 from the middle; 4.5 thick, and 1.5 clear either side of it.
    expect(doorsAcross(curtain(), [room], [door()])).toEqual([{ id: 'd', stands: [-41.5, -34], top: door().height }].map((a) => ({ ...a, stands: a.stands.map((x) => expect.closeTo(x) as number) })))
    // Hinged at the other side, mirrored.
    expect(doorsAcross(curtain(), [room], [door({ flipX: true })])[0].stands.map(Math.round)).toEqual([34, 42])
    // Two leaves, one at each side.
    expect(doorsAcross(curtain(), [room], [door({ type: 'door-alu-double', width: 160 })])).toHaveLength(2)
  })

  it('is one that opens to its side of the wall, behind it', () => {
    expect(doorsAcross(curtain(), [room], [door({ flipY: true })])).toEqual([])
    expect(doorsAcross(curtain({ x: 60, width: 100 }), [room], [door()])).toEqual([])
    expect(doorsAcross(curtain({ y: 100 }), [room], [door()])).toEqual([])
    expect(doorsAcross(curtain(), [room], [door({ type: 'door-alu-sliding' })])).toEqual([])
  })
})

describe('a divided window whose sash tilts into a curtain', () => {
  // 70 × 70, 140 up, in the same wall: its sash 58 wide between its frame's sides, 27 high.
  const win = (more: Partial<PlanSymbol> = {}): PlanSymbol => ({ ...newSymbol('window-divided', 200, 305), id: 'w', wall: { roomId: 'r', edge: 2, offset: 200 }, ...more })

  it('stands across it all along the sash, as high as its top', () => {
    // 29 either side and 1.5 clear; 140 + 6 + 27 × cos 15° = 172.08 high.
    const [across, ...rest] = doorsAcross(curtain(), [room], [win()])
    expect(rest).toEqual([])
    expect(across).toEqual({ id: 'w', stands: [expect.closeTo(-30.5), expect.closeTo(30.5)], top: expect.closeTo(172.08, 2) })
  })

  it('is one that reaches it: not fixed, nor a curtain hung further into the room', () => {
    expect(doorsAcross(curtain(), [room], [win({ divided: { lower: 'fixed' } })])).toEqual([])
    // Its top comes 3.25 + 6.99 = 10.24 in from the wall's middle, at y 294.76.
    expect(doorsAcross(curtain({ y: 288 }), [room], [win()])).toHaveLength(1)
    expect(doorsAcross(curtain({ y: 286 }), [room], [win()])).toEqual([])
    expect(doorsAcross(curtain(), [room], [win({ divided: undefined })])).toEqual([])
  })

  it('starts shut, the curtain as it was', () => {
    const f = plan(win(), curtain({ open: 0 }))
    const [w, c] = f.symbols
    expect([openNow(w, f, {}), openNow(c, f, {})]).toEqual([0, 0])
    expect([openNow(w, f, { w: false }), openNow(c, f, { w: false })]).toEqual([1, 2])
  })
})

describe('a window that opens into the room, through a curtain', () => {
  // 120 × 120, 90 up, in the same wall: its sashes 51 wide, hinged 54 from its middle.
  const win = (more: Partial<PlanSymbol> = {}): PlanSymbol => ({ ...newSymbol('window', 200, 305), id: 'w', width: 120, height: 120, elevation: 90, swingIn: true, wall: { roomId: 'r', edge: 2, offset: 200 }, ...more })

  it('has a sash standing across it at each side, as high as its top', () => {
    // 4.5 thick and 1.5 clear either side: from 48 to 55.5; 90 + 114 = 204 high.
    const found = doorsAcross(curtain(), [room], [win()]).sort((a, b) => a.stands[0] - b.stands[0])
    expect(found).toEqual([
      { id: 'w', stands: [expect.closeTo(-55.5), expect.closeTo(-48)], top: 204 },
      { id: 'w', stands: [expect.closeTo(48), expect.closeTo(55.5)], top: 204 },
    ])
  })

  it('isn’t in its way if it opens out, or slides', () => {
    expect(doorsAcross(curtain(), [room], [win({ swingIn: undefined })])).toEqual([])
    expect(doorsAcross(curtain(), [room], [win({ doors: 'sliding' })])).toEqual([])
  })

  it('starts shut, and has the curtain drawn clear once it’s opened', () => {
    const f = plan(win(), curtain({ open: 0 }))
    const [w, c] = f.symbols
    expect([openNow(w, f, {}), openNow(c, f, {})]).toEqual([0, 0])
    expect([openNow(w, f, { w: false }), openNow(c, f, { w: false })]).toEqual([1, 2])
  })
})

describe('drawn clear of the door', () => {
  const across = [{ stands: [-41.5, -34] as [number, number] }]
  it('a panel is gathered beyond the leaf, where the curtain goes on past it', () => {
    // A pair on 200: each 100 wide, 20 gathered. The leaf's 58.5 from the left end.
    expect(drawnClear(-1, 100, 200, across)).toEqual({ offset: 0, width: 20 })
    expect(drawnClear(1, 100, 200, across)).toEqual({ offset: 0, width: 20 })
    // On 112, only 14.5 is left beside the leaf: a stack of 14 just fits; on 104, 10.5 does.
    expect(drawnClear(-1, 56, 112, across)).toEqual({ offset: 0, width: 14 })
    expect(drawnClear(-1, 52, 104, across)).toEqual({ offset: 0, width: 10.5 })
  })

  it('or beside it in the doorway, where there is no room', () => {
    // On 90, 3.5 is left there: past the leaf's other side, 11 from the end.
    expect(drawnClear(-1, 45, 90, across)).toEqual({ offset: 11, width: 14 })
  })
})

describe('how they are in 3D', () => {
  it('a curtain is drawn clear while the door is open, and back as it was after', () => {
    const f = plan(door(), curtain({ open: 0.5 }))
    const [d, c] = f.symbols
    expect(crossings(f).doors.get('c')).toEqual(['d'])
    // Doors start open.
    expect([openNow(d, f, {}), openNow(c, f, {})]).toEqual([1, 2])
    expect([openNow(d, f, { d: true }), openNow(c, f, { d: true })]).toEqual([0, 1])
    expect(openNow(c, f, { d: true, c: true })).toBe(0)
    expect(openNow(c, f, { d: false, c: true })).toBe(2)
  })

  it('a door behind a curtain that starts drawn starts shut', () => {
    const f = plan(door(), curtain({ open: 0 }))
    const [d, c] = f.symbols
    expect([openNow(d, f, {}), openNow(c, f, {})]).toEqual([0, 0])
    expect([openNow(d, f, { d: false }), openNow(c, f, { d: false })]).toEqual([1, 2])
  })

  it('others are as they were', () => {
    const f = plan(door({ flipY: true }), curtain({ open: 0 }), { ...newSymbol('shower', 50, 50), id: 's' })
    expect(f.symbols.map((s) => openNow(s, f, {}))).toEqual([1, 0, 0])
  })
})
