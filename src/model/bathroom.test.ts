/** What's in a bathroom besides its shower and toilet: mirrors, fittings, a vanity's rail, shelves, a heater. By hand. */
import { describe, expect, it } from 'vitest'
import { bathShelf } from './bathShelf'
import { fittingOf, otherFittings, setFittings } from './fittings'
import { chooseStyle } from './choices'
import { flueOf, GAS_HEATERS, heaterBottom, HEATERS, heaterSize } from './heater'
import { mirrorCut, mirrorPlace, moveMirror, wallMirrorLight, widenMirror } from './mirrors'
import { newFloor, newRoom, newSymbol, rectPoints } from './project'
import { resized } from './sizes'
import { flueRun, heaterHung, heightsOf } from './stacking'
import { vanityMirrors, vanityRail, WASHER_BAY } from './symbols'
import type { PlanSymbol } from './types'

const item = (type: string, more: Partial<PlanSymbol> = {}): PlanSymbol => ({ ...newSymbol(type, 0, 0), ...more })
/** A vanity 100 cm wide, 48 deep and 85 high, a plain mirror over it. */
const vanity = (more: Partial<PlanSymbol> = {}) => item('bath-vanity', { width: 100, depth: 48, height: 85, mirror: 'plain', ...more })

describe('a vanity’s mirror', () => {
  it('is as it was until it’s made wider or moved', () => {
    // 100 − 6 = 94 across, 3 cm in from each end.
    expect(mirrorPlace(vanity())).toEqual({ width: 94, left: 3, right: 3 })
  })

  it('goes to either end, or as far from one as asked, leaving room beside it for a cabinet', () => {
    const v = vanity()
    widenMirror(v, 60)
    expect(mirrorPlace(v)).toEqual({ width: 60, left: 20, right: 20 })
    moveMirror(v, 'left')
    expect(mirrorPlace(v)).toEqual({ width: 60, left: 0, right: 40 })
    expect(vanityMirrors(v)[0].x).toBe(-20)
    moveMirror(v, 'right', 5)
    expect(mirrorPlace(v)).toEqual({ width: 60, left: 35, right: 5 })
    // Wider, it keeps those 5 cm at the end it's nearer.
    widenMirror(v, 80)
    expect(mirrorPlace(v)).toEqual({ width: 80, left: 15, right: 5 })
    // Back over the sink, and as wide as usual: nothing left of it in the item.
    moveMirror(v)
    widenMirror(v)
    expect([v.mirrorShift, v.mirrorWidth]).toEqual([undefined, undefined])
  })

  it('never goes past the vanity’s ends, and wider than it, is over its middle', () => {
    const v = vanity({ mirrorWidth: 60 })
    moveMirror(v, 'left', 70)
    expect(mirrorPlace(v)).toEqual({ width: 60, left: 40, right: 0 })
    // And starts back from there.
    moveMirror(v, 'left', 30)
    expect(mirrorPlace(v)).toEqual({ width: 60, left: 30, right: 10 })
    expect(mirrorPlace(vanity({ mirrorWidth: 140, mirrorShift: 25 }))).toEqual({ width: 140, left: -20, right: -20 })
  })

  it('over the cabinet beside a washing machine, stays within the vanity however wide', () => {
    // 100 wide on a 140 cm vanity: it'd start past its left end, so it's at that end, with 40 cm to move in.
    const v = vanity({ width: 140, washer: 'right', mirrorWidth: 100 })
    expect(mirrorPlace(v)).toEqual({ width: 100, left: 0, right: 40 })
    moveMirror(v, 'right', 10)
    expect(mirrorPlace(v)).toEqual({ width: 100, left: 30, right: 10 })
  })

  it('one over each of two sinks is no wider than there’s room for', () => {
    // 70 cm each across a 140 cm vanity, 2 cm between them.
    const two = vanityMirrors(vanity({ width: 140, sinks: 2, mirrorShape: 'round', mirrorWidth: 80 }))
    expect(two.map((m) => [m.x, m.w, m.h])).toEqual([
      [-35, 68, 68],
      [35, 68, 68],
    ])
  })

  it('as a cabinet, can be made narrower and moved too', () => {
    const v = vanity({ mirror: undefined, mirrorWidth: 50 })
    moveMirror(v, 'right')
    expect(vanityMirrors(v)).toMatchObject([{ x: 25, w: 50, h: 70 }])
  })
})

describe('a mirror by itself', () => {
  it('round, is as high as it’s wide', () => {
    const m = item('wall-mirror', { width: 60, height: 60, mirrorShape: 'round' })
    expect(resized(m, { width: 80 })).toMatchObject({ width: 80, height: 80 })
    expect(resized({ ...m, mirrorShape: 'cut' }, { width: 80 })).toMatchObject({ width: 80, height: 60 })
  })

  it('has its corners cut by a fifth of its shorter side, 14 cm at most', () => {
    expect([mirrorCut(60, 90), mirrorCut(100, 120)]).toEqual([12, 14])
  })

  it('is lit behind it unless its light is in its edge', () => {
    expect([{}, { led: true }, { led: true, mirrorLight: 'front' as const }].map(wallMirrorLight)).toEqual(['none', 'back', 'front'])
  })
})

describe('fittings', () => {
  it('are chrome unless given another metal, which is left out again with chrome', () => {
    const s = item('shower')
    expect(fittingOf(s).name).toBe('Chrome')
    setFittings(s, 'brass')
    expect([s.fittings, fittingOf(s).id]).toEqual(['brass', 'brass'])
    setFittings(s, 'chrome')
    expect('fittings' in s).toBe(false)
  })

  it('know the others on the floor that differ, and only what has fittings', () => {
    const floor = newFloor('Ground floor')
    const [v, rail, tub, bed] = [vanity({ fittings: 'black' }), item('towel-rail'), item('bathtub', { fittings: 'black' }), item('bed-double')]
    floor.symbols.push(v, rail, tub, bed)
    expect(otherFittings(v, floor)).toEqual([rail])
  })
})

describe('a vanity’s towel rail', () => {
  it('is out from its side, under its top, from its back to its front', () => {
    expect(vanityRail(vanity())).toBeNull()
    // 6 cm out from its end (−50), 10 under its top (85); from −24 + 1.25 = −22.75 to 24 − 3.25 = 20.75: 43.5 long.
    expect(vanityRail(vanity({ style: 'drawers', towelRail: { on: 'left' } }))).toEqual({ on: 'left', x: -56, y: 75, z: -1, len: 43.5, out: 6, towel: true })
    expect(vanityRail(vanity({ style: 'drawers', towelRail: { on: 'right', towel: false } }))).toMatchObject({ x: 56, towel: false })
  })

  it('along its front, stays clear of a washing machine under its top', () => {
    // 5 cm in from each end of the front: 90 long.
    expect(vanityRail(vanity({ style: 'drawers', towelRail: { on: 'front' } }))).toMatchObject({ x: 0, z: 29, len: 90 })
    // The machine's bay at the right end, the cabinet's the rest.
    const cabinet = 140 - WASHER_BAY
    expect(vanityRail(vanity({ style: 'drawers', width: 140, washer: 'right', towelRail: { on: 'front' } }))).toMatchObject({ x: -70 + cabinet / 2, len: cabinet - 10 })
  })
})

describe('a bathroom’s shelf cabinet', () => {
  const near = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i]))

  it('has a shelf every 30 cm or so, all of it open', () => {
    // 100 high, its boards 1.6 thick: three shelves, 98.4 / 3 = 32.8 apart.
    const s = bathShelf(item('bath-shelf', { height: 100 }))
    expect(s.door).toBe(0)
    near(s.boards, [0, 32.8, 65.6, 98.4])
    near(s.open.flat(), [1.6, 32.8, 34.4, 65.6, 67.2, 98.4])
  })

  it('or its upper half, over a door', () => {
    // The door 50 high, the board over it from 48.4; two shelves over that, 25 apart.
    const s = bathShelf(item('bath-shelf', { height: 100, style: 'half' }))
    expect(s.door).toBe(50)
    near(s.boards, [0, 48.4, 73.4, 98.4])
    near(s.open.flat(), [50, 73.4, 75, 98.4])
  })
})

describe('a water heater', () => {
  it('comes in the usual sizes, 50 litres to start with', () => {
    expect(HEATERS.map((h) => h.litres)).toEqual([30, 40, 50, 60, 80])
    expect(heaterSize(item('water-heater'))?.litres).toBe(50)
    expect(heaterSize(item('water-heater', { height: 90 }))).toBeUndefined()
    // Each is a size the item can be.
    for (const { width, depth, height } of HEATERS) expect(resized(item('water-heater'), { width, depth, height })).toMatchObject({ width, depth, height })
  })

  it('hangs where it’s put, its top 5 cm clear of the ceiling', () => {
    const tank = item('water-heater')
    expect(heaterBottom(tank, 165, 250)).toBe(165)
    // Under a gypsum ceiling at 220: 220 − 5 − 57.
    expect(heaterBottom(tank, 165, 220)).toBe(158)
  })
})

describe('a gas water heater', () => {
  /** 10 litres a minute: 33 × 20 × 59, its flue 11 across. */
  const gas = (more: Partial<PlanSymbol> = {}) => item('gas-heater', more)

  it('is a kind of water heater, in sizes of its own by the litres it heats a minute', () => {
    expect(gas()).toMatchObject({ type: 'water-heater', style: 'gas', width: 33, depth: 20, height: 59 })
    expect(heaterSize(gas())?.litres).toBe(10)
    expect(GAS_HEATERS.map((h) => h.litres)).toEqual([6, 10, 13, 16])
    for (const { width, depth, height } of GAS_HEATERS) expect(resized(gas(), { width, depth, height })).toMatchObject({ width, depth, height })
    // As flat as it is, an electric one can't be: 30 deep at least.
    expect(resized(item('water-heater'), { depth: 20 }).depth).toBe(30)
  })

  it('takes an electric one’s place on the wall, and leaves nothing behind when it’s changed back', () => {
    const was = item('water-heater', { x: 100, y: 23.5 })
    const s = { ...was }
    chooseStyle(s, 'gas')
    // Its back still at 0: half of 20 out from it.
    expect(s).toMatchObject({ style: 'gas', x: 100, y: 10, width: 33, depth: 20, height: 59 })
    s.flue = 'ceiling'
    chooseStyle(s, 'electric')
    expect(s).toEqual(was)
  })

  it('has a flue up from its top, and back through the wall 5 cm clear of the ceiling, or on up to it', () => {
    // Hung at 145, its top's at 204. Under a ceiling at 270 there's room for all 50 cm of it: 204 + 50, and half of 11.
    expect(flueOf(gas(), 145, 270)).toEqual({ to: 'wall', d: 11, up: 50, top: 259.5 })
    // Under one at 250: 250 − 5 − 5.5 − 204.
    expect(flueOf(gas(), 145, 250)).toEqual({ to: 'wall', d: 11, up: 35.5, top: 245 })
    expect(flueOf(gas({ flue: 'ceiling' }), 145, 270)).toEqual({ to: 'ceiling', d: 11, up: 66, top: 270 })
    expect(flueOf(item('water-heater'), 145, 270)).toBeUndefined()
  })

  it('is hung low enough for its flue, under a gypsum ceiling or a beam over any of it', () => {
    // 250 − 35 − 59.
    expect(heaterBottom(gas(), 165, 250)).toBe(156)
    const floor = { ...newFloor('Ground'), height: 270 }
    const room = newRoom(floor, rectPoints(0, 0, 300, 200), 10)
    // In the middle of the wall along the top, its back on it.
    const s = gas({ x: 150, y: 10, elevation: 165 })
    const plain = { ...floor, rooms: [room], symbols: [s] }
    expect(heaterHung(s, plain)).toEqual({ bottom: 165, ceiling: 270 })
    // Up to 224, and 270 − 224 − 5 of flue under the ceiling.
    expect(heightsOf(s, plain)).toEqual({ bottom: 165, top: 265 })
    // A gypsum ceiling 20 cm down: 250 − 35 − 59, and its flue up to 5 under that.
    const lower = { ...plain, rooms: [{ ...room, ceiling: { style: 'flat' as const, drop: 20, band: 0 } }] }
    expect(heaterHung(s, lower)).toEqual({ bottom: 156, ceiling: 250 })
    expect(heightsOf(s, lower)).toEqual({ bottom: 156, top: 245 })
    // A beam 30 cm down, along the wall, 5 cm out from it: only over its back, but that's where its flue turns.
    const beam = item('beam', { x: 150, y: 2.5, width: 300, depth: 5, height: 30 })
    expect(heaterHung(s, { ...plain, symbols: [s, beam] })).toEqual({ bottom: 146, ceiling: 240 })
  })

  it('has its flue along to the wall beside it, on the side it’s given, as it’s seen', () => {
    const floor = { ...newFloor('Ground'), height: 270 }
    const room = newRoom(floor, rectPoints(0, 0, 300, 200), 10)
    // On the wall along the top, 40 from the one on its left as you face it, 260 from the one on its right.
    const s = gas({ x: 40, y: 10, flue: 'left' })
    expect(flueRun(s, [room])).toBe(40)
    expect(flueRun({ ...s, flue: 'right' }, [room])).toBe(260)
    expect(flueRun({ ...s, flipX: true }, [room])).toBe(260)
    // On the wall along the bottom, facing up the plan, its left is the plan's right.
    expect(flueRun({ ...s, y: 190, rotation: 180 }, [room])).toBeCloseTo(260)
    expect(flueRun({ ...s, flue: undefined }, [room])).toBeUndefined()
    expect(flueRun({ ...s, flue: 'ceiling' }, [room])).toBeUndefined()
    // As high as one going back through the wall behind it: 204 + 50, and half of 11.
    expect(flueOf(s, 145, 270, 40)).toEqual({ to: 'left', d: 11, up: 50, top: 259.5, run: 40 })
    // With no wall there (the room open on that side), it's back through that.
    const open = { ...room, openEdges: [3] }
    expect(flueRun(s, [open])).toBeUndefined()
    expect(flueOf(s, 145, 270, undefined)).toEqual({ to: 'wall', d: 11, up: 50, top: 259.5 })
    // A balcony's railing isn't one either.
    expect(flueRun(s, [{ ...room, kind: 'balcony' as const }])).toBeUndefined()
  })

  it('keeps its flue under a beam it goes by on its way there', () => {
    const floor = { ...newFloor('Ground'), height: 270 }
    const room = newRoom(floor, rectPoints(0, 0, 300, 200), 10)
    // A beam 40 cm down across the room, from 190 to 210 along the wall: clear of the heater, over its way to the right.
    const beam = item('beam', { x: 200, y: 100, width: 200, depth: 20, height: 40, rotation: 90 })
    const s = gas({ x: 40, y: 10, elevation: 165 })
    const of = (flue?: 'left' | 'right') => heaterHung({ ...s, flue }, { ...floor, rooms: [room], symbols: [beam] })
    expect(of()).toEqual({ bottom: 165, ceiling: 270 })
    expect(of('left')).toEqual({ bottom: 165, ceiling: 270 })
    // 230 − 35 − 59.
    expect(of('right')).toEqual({ bottom: 136, ceiling: 230 })
  })
})
