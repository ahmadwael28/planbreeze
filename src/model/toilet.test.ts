/** A cabinet on the wall over a wall-hung toilet: where it hangs, how big it is, and what it leaves the surfaces. */
import { describe, expect, it } from 'vitest'
import { newFloor, newRoom, newSymbol, rectPoints } from './project'
import { heightsOf } from './stacking'
import { roomSurfaces, takeoff } from './takeoff'
import { toiletCabinet, toiletCabinetBottom } from './toilet'
import type { Floor, PlanSymbol } from './types'

/** A wall-hung toilet, its tank in a box 20 cm deep and 60 wide (a ledge 110 cm high, under a 2 cm shelf). */
const toilet = (more: Partial<PlanSymbol> = {}): PlanSymbol => ({ ...newSymbol('toilet', 150, 37), mount: 'wall', width: 60, depth: 74, ...more })

/** A cabinet over it where one first goes, 60 cm tall. */
const cabinet = (sym: PlanSymbol, more: Partial<NonNullable<PlanSymbol['toiletCabinet']>> = {}) => ({ bottom: toiletCabinetBottom(sym), height: 60, ...more })

describe('a cabinet over a wall-hung toilet', () => {
  it('first goes 30 cm over its box’s shelf, as wide and deep as the box', () => {
    const t = toilet()
    expect(toiletCabinet({ ...t, toiletCabinet: cabinet(t) }, 250)).toEqual({ y0: 142, y1: 202, w: 60, d: 20, open: 0, mirror: false, color: '#f4f3ef' })
    expect(toiletCabinet({ ...t, toiletCabinet: cabinet(t, { mirror: true }) }, 250)?.mirror).toBe(true)
  })

  it('with a shelf, has it open in its bottom, 24 cm high', () => {
    const t = toilet()
    expect(toiletCabinet({ ...t, toiletCabinet: cabinet(t, { shelf: true }) }, 250)?.open).toBe(24)
  })

  it('goes up to the ceiling, or stops under it', () => {
    const t = toilet()
    expect(toiletCabinet({ ...t, toiletCabinet: cabinet(t, { toCeiling: true }) }, 240)?.y1).toBe(240)
    expect(toiletCabinet({ ...t, toiletCabinet: cabinet(t, { height: 200 }) }, 240)?.y1).toBe(240)
    // No room for it: from 230 under a 240 cm ceiling.
    expect(toiletCabinet({ ...t, toiletCabinet: cabinet(t, { bottom: 230 }) }, 240)).toBeNull()
  })

  it('stays clear of its box’s shelf: 5 cm over it at the least', () => {
    const t = toilet()
    expect(toiletCabinet({ ...t, toiletCabinet: cabinet(t, { bottom: 100 }) }, 250)?.y0).toBe(117)
  })

  it('with its tank in the wall, goes over its flush plate, 80 cm wide', () => {
    const t = toilet({ tankBox: 'none', width: 38, depth: 54 })
    expect(toiletCabinet({ ...t, toiletCabinet: cabinet(t) }, 250)).toMatchObject({ y0: 130, y1: 190, w: 80, d: 20 })
  })

  it('has none over a box up to the ceiling, nor a toilet with its own tank', () => {
    const t = toilet()
    expect(toiletCabinet({ ...t, tankBox: 'full', toiletCabinet: cabinet(t) }, 250)).toBeNull()
    expect(toiletCabinet({ ...t, mount: undefined, toiletCabinet: cabinet(t) }, 250)).toBeNull()
  })

  it('is what reaches highest of it, seen from above', () => {
    const f = newFloor('Ground floor')
    f.height = 250
    const t = toilet()
    expect(heightsOf({ ...t, toiletCabinet: cabinet(t) }, f).top).toBe(202)
    expect(heightsOf(t, f).top).toBe(112)
  })

  it('leaves the surfaces as they are: it’s hung on the finished wall', () => {
    const walls = (cab: boolean) => {
      const f: Floor = newFloor('Ground floor')
      f.height = 250
      f.rooms.push(newRoom(f, rectPoints(0, 0, 300, 200), 10))
      const t = toilet()
      f.symbols.push(cab ? { ...t, toiletCabinet: cabinet(t, { shelf: true }) } : t)
      return roomSurfaces(takeoff(f), f.rooms[0].id)
    }
    expect(walls(true)).toEqual(walls(false))
  })
})
