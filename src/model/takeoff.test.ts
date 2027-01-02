/**
 * The takeoff against numbers worked out by hand: plain rooms, what's cut into their walls, what stands in them, stairs
 * through the floor above; and every kind of item in the library accounted for.
 */
import { describe, expect, it } from 'vitest'
import { newFloor, newRoom, newSymbol, rectPoints, SLAB, symbolPose } from './project'
import { panelTotals, roomSurfaces, skirting, skirtingTotals, stoneTotals, stripTotals, takeoff, unaccounted } from './takeoff'
import type { Floor, PlanSymbol, Point, Room } from './types'

/** cm² in m², to the nearest cm² as the takeoff's own rounding would show it. */
const m2 = (cm2: number) => Math.round(cm2) / 10000

/** A floor 250 cm high with these rooms (walls 10 cm thick). */
function floorOf(...rooms: Point[][]): Floor {
  const f = newFloor('Ground floor')
  f.height = 250
  for (const pts of rooms) f.rooms.push(newRoom(f, pts, 10))
  return f
}

/** An item on a room's wall: `offset` from the wall's start to its middle. */
function onWall(type: string, room: Room, edge: number, offset: number): PlanSymbol {
  return { ...newSymbol(type, 0, 0), wall: { roomId: room.id, edge, offset } }
}

/** A room's floor, walls and ceiling in m². */
function surfaces(floor: Floor, room = floor.rooms[0], below?: Floor, above = false) {
  const s = roomSurfaces(takeoff(floor, below, above), room.id)
  return { floor: m2(s.floor), walls: m2(s.walls), ceiling: m2(s.ceiling) }
}

describe('takeoff', () => {
  it('measures a plain 300 × 200 cm room with 250 cm walls', () => {
    expect(surfaces(floorOf(rectPoints(0, 0, 300, 200)))).toEqual({ floor: 6, walls: 25, ceiling: 6 })
  })

  it('leaves the walls whole behind what hangs on them in a bathroom', () => {
    const f = floorOf(rectPoints(0, 0, 300, 200))
    for (const type of ['wall-mirror', 'bath-shelf', 'hand-spray', 'paper-holder', 'water-heater', 'gas-heater']) f.symbols.push({ ...newSymbol(type, 150, 20) })
    expect(surfaces(f)).toEqual({ floor: 6, walls: 25, ceiling: 6 })
  })

  it('measures an L-shaped room', () => {
    // 500 × 200 and 250 × 200 under it: 15 m², 18 m round.
    const L = [
      { x: 0, y: 0 },
      { x: 500, y: 0 },
      { x: 500, y: 200 },
      { x: 250, y: 200 },
      { x: 250, y: 400 },
      { x: 0, y: 400 },
    ]
    expect(surfaces(floorOf(L))).toEqual({ floor: 15, walls: 45, ceiling: 15 })
  })

  it('takes a door off the walls', () => {
    const f = floorOf(rectPoints(0, 0, 300, 200))
    f.symbols.push(onWall('door', f.rooms[0], 0, 150))
    // 90 × 210 cm.
    expect(surfaces(f).walls).toBe(25 - 1.89)
  })

  it('takes a pocket door off the walls, its pocket inside the wall finished as it was', () => {
    const f = floorOf(rectPoints(0, 0, 300, 200))
    f.symbols.push({ ...onWall('door-pocket', f.rooms[0], 0, 150), width: 80, height: 210 })
    // 80 × 210 cm.
    expect(surfaces(f).walls).toBe(25 - 1.68)
  })

  it('takes a window off the walls and adds its reveals', () => {
    const f = floorOf(rectPoints(0, 0, 300, 200))
    f.symbols.push(onWall('window', f.rooms[0], 0, 150))
    // 120 × 120 cm off; its sides and head half the wall's 10 cm deep: 2 × 5 × 120 + 120 × 5 = 1800 cm².
    expect(surfaces(f).walls).toBe(25 - 1.44 + 0.18)
  })

  it('takes a window divided in height off the walls as any other, whatever is in its frame', () => {
    const f = floorOf(rectPoints(0, 0, 300, 200))
    f.symbols.push(onWall('window-divided', f.rooms[0], 0, 150))
    // 70 × 70 cm off; its sides and head 5 deep: 3 × 5 × 70 = 1050 cm². 25 − 0.49 + 0.105:
    expect(surfaces(f).walls).toBe(24.615)
  })

  it('leaves the surfaces whole round a shower with its corner cut off', () => {
    const f = floorOf(rectPoints(0, 0, 300, 200))
    f.symbols.push({ ...newSymbol('shower-neo', 60, 45), width: 120, cut: { width: 60, depth: 60 } })
    expect(surfaces(f)).toEqual({ floor: 6, walls: 25, ceiling: 6 })
  })

  it('takes a door off the walls of both rooms it joins', () => {
    const f = floorOf(rectPoints(0, 0, 300, 200), rectPoints(310, 0, 300, 200))
    f.symbols.push(onWall('door', f.rooms[0], 1, 100))
    expect(surfaces(f, f.rooms[0]).walls).toBe(23.11)
    expect(surfaces(f, f.rooms[1]).walls).toBe(23.11)
  })

  it('counts a column standing in a room', () => {
    const f = floorOf(rectPoints(0, 0, 300, 200))
    f.symbols.push(newSymbol('column', 150, 100))
    // 30 × 30 cm, floor to ceiling: off the floor and the ceiling, its four sides finished like the walls.
    expect(surfaces(f)).toEqual({ floor: 5.91, walls: 25 + 3, ceiling: 5.91 })
  })

  describe('stairs', () => {
    /** A ground floor with stairs `high` cm high in a 300 × 400 room, and a first floor the same over it. */
    function twoFloors(high: number) {
      const ground = floorOf(rectPoints(0, 0, 300, 400))
      ground.symbols.push({ ...newSymbol('stairs', 60, 150), height: high })
      return { ground, first: floorOf(rectPoints(0, 0, 300, 400)) }
    }

    it('cut their footprint out of the floor above and the ceiling below', () => {
      const { ground, first } = twoFloors(250 + SLAB)
      // 100 × 280 cm.
      expect(surfaces(first, first.rooms[0], ground).floor).toBe(12 - 2.8)
      expect(surfaces(ground, ground.rooms[0], undefined, true).ceiling).toBe(12 - 2.8)
    })

    it("cut nothing when they're a few steps", () => {
      const { ground, first } = twoFloors(100)
      expect(surfaces(first, first.rooms[0], ground).floor).toBe(12)
      expect(surfaces(ground, ground.rooms[0], undefined, true).ceiling).toBe(12)
    })
  })

  it('paints a ceiling in its room’s color: the gypsum, the slab where it shows, and a gypsum box', () => {
    const paint = (color?: string) => {
      const f = floorOf(rectPoints(0, 0, 300, 200))
      f.rooms[0].ceiling = { style: 'tray', drop: 25, band: 20 }
      if (color) f.rooms[0].ceilingColor = color
      f.symbols.push({ ...newSymbol('gypsum-box', 150, 100), width: 60, depth: 40, height: 40 })
      return takeoff(f).filter((p) => p.place === 'ceiling')
    }
    const navy = paint('#2f3d55')
    expect(new Set(navy.map((p) => p.surface?.color))).toEqual(new Set(['#2f3d55']))
    expect(new Set(paint().map((p) => p.surface?.color))).toEqual(new Set(['#f5f5f4']))
    // As much of it either way.
    const sum = (parts: { area: number }[]) => parts.reduce((t, p) => t + p.area, 0)
    expect(sum(navy)).toBe(sum(paint()))
  })

  it('runs skirting round the walls but in doorways', () => {
    const f = floorOf(rectPoints(0, 0, 300, 200))
    expect(skirting(f).get(f.rooms[0].id)).toBe(1000)
    const g = floorOf(rectPoints(0, 0, 300, 200))
    g.symbols.push(onWall('door', g.rooms[0], 0, 150))
    expect(skirting(g).get(g.rooms[0].id)).toBe(1000 - 90)
  })

  it('counts skirting by what it is, none in a room without', () => {
    // Side by side, 300 × 200 each: 10 m round. One like its tiled floor, one a board 12 cm high, one with none.
    const f = floorOf(rectPoints(0, 0, 300, 200), rectPoints(310, 0, 300, 200), rectPoints(620, 0, 300, 200))
    const [a, b, c] = f.rooms
    for (const r of f.rooms) r.floor = { finish: 'porcelain', color: '#c6c5c1' }
    b.skirting = { of: 'paint', height: 12 }
    c.skirting = { style: 'none' }
    expect(skirting(f).has(c.id)).toBe(false)
    expect(skirtingTotals(f).map(({ look, length }) => [look.of, look.style, look.height, length])).toEqual([
      ['floor', 'on', 8, 1000],
      ['paint', 'on', 12, 1000],
    ])
    // Two rooms of the same kind go together.
    c.skirting = undefined
    expect(skirtingTotals(f).map(({ look, length }) => [look.of, length])).toEqual([
      ['floor', 2000],
      ['paint', 1000],
    ])
    // A gap's a metal profile, whatever it was made of before.
    a.skirting = { style: 'gap', of: 'floor' }
    expect(skirtingTotals(f).find((x) => x.look.style === 'gap')?.look).toMatchObject({ of: 'metal', height: 2 })
  })

  it('has skirting like the floor, whatever the floor is, but round a carpet', () => {
    // 300 × 200 each: 10 m round.
    const f = floorOf(rectPoints(0, 0, 300, 200), rectPoints(310, 0, 300, 200), rectPoints(620, 0, 300, 200), rectPoints(930, 0, 300, 200))
    const [wood, parquet, cement, carpet] = f.rooms
    wood.floor = { finish: 'hdf', color: '#c9a27a', pattern: 'chevron' }
    parquet.floor = { finish: 'parquet', color: '#b88a5a' }
    parquet.skirting = { height: 12 }
    cement.floor = { finish: 'concrete', color: '#c9c7c2' }
    carpet.floor = { finish: 'carpet' }
    // Planks as boards 2.4 m long, as high as it is; microcement has no pieces.
    expect(skirtingTotals(f).map(({ look, length }) => [look.of, look.surface, look.color, length])).toEqual([
      ['floor', { finish: 'hdf', color: '#c9a27a', size: [8, 240], pattern: 'straight' }, undefined, 1000],
      ['floor', { finish: 'parquet', color: '#b88a5a', size: [12, 240], pattern: 'straight' }, undefined, 1000],
      ['floor', { finish: 'concrete', color: '#c9c7c2' }, undefined, 1000],
      ['paint', undefined, '#fafaf9', 1000],
    ])
    // Painted, where that's been chosen; and carpet, if it's wanted.
    wood.skirting = { of: 'paint' }
    carpet.skirting = { of: 'floor' }
    expect(skirtingTotals(f).map(({ look }) => look.surface?.finish ?? look.color)).toEqual(['#fafaf9', 'parquet', 'concrete', 'carpet'])
  })

  describe('the floor in a doorway', () => {
    /** Two rooms side by side, a 90 cm door in the 10 cm wall between them. */
    const joined = (more: Partial<PlanSymbol> = {}, same = false) => {
      const f = floorOf(rectPoints(0, 0, 300, 200), rectPoints(310, 0, 300, 200))
      f.rooms[0].floor = { finish: 'porcelain', color: '#c6c5c1' }
      f.rooms[1].floor = same ? { finish: 'porcelain', color: '#c6c5c1' } : { finish: 'hdf', color: '#c9a27a' }
      f.symbols.push({ ...onWall('door', f.rooms[0], 1, 100), width: 90, height: 210, ...more })
      return f
    }

    it('is each room’s own, up to the middle of the wall', () => {
      // 90 × 5 cm each.
      for (const kind of ['floor', 'strip', 'cover'] as const) {
        const f = joined({ threshold: { kind } })
        expect(f.rooms.map((r) => surfaces(f, r).floor)).toEqual([6.045, 6.045])
        expect(takeoff(f).filter((p) => p.what === 'In doorways').map((p) => p.surface?.finish).sort()).toEqual(['hdf', 'porcelain'])
        expect(stoneTotals(takeoff(f))).toEqual([])
      }
    })

    it('is a slab of stone as deep as the wall, where the floors differ and nothing’s chosen', () => {
      const f = joined()
      expect(f.rooms.map((r) => surfaces(f, r).floor)).toEqual([6, 6])
      // 90 × 10 cm, level: no edge to be seen.
      expect(stoneTotals(takeoff(f))).toEqual([{ stone: 'carrara', area: 900, length: 0 }])
      // Up over the floors, both its long edges show.
      expect(stoneTotals(takeoff(joined({ threshold: { kind: 'slab', top: 'carrara', raise: 2 } })))).toEqual([{ stone: 'carrara', area: 900, length: 180 }])
    })

    it('goes straight on where the floors are the same', () => {
      const f = joined({}, true)
      expect(f.rooms.map((r) => surfaces(f, r).floor)).toEqual([6.045, 6.045])
    })

    it('is all the room’s, at a door to the outside', () => {
      const f = floorOf(rectPoints(0, 0, 300, 200))
      f.symbols.push({ ...onWall('door', f.rooms[0], 0, 150), width: 90, height: 210, threshold: { kind: 'floor' } })
      expect(surfaces(f).floor).toBe(6.09)
    })

    it('counts the metal strips over the joints, by metal and kind', () => {
      const f = joined({ threshold: { kind: 'strip', metal: 'brass' } })
      f.symbols.push({ ...onWall('door', f.rooms[0], 0, 150), width: 80, height: 210, threshold: { kind: 'strip', metal: 'brass' } })
      f.symbols.push({ ...onWall('door', f.rooms[1], 0, 150), width: 70, height: 210, threshold: { kind: 'cover' } })
      expect(stripTotals(f).map((s) => [s.kind, s.metal.id, s.length, s.count])).toEqual([
        ['strip', 'brass', 170, 2],
        ['cover', 'steel', 70, 1],
      ])
    })

    it('counts each width of the strips over the tiles by itself', () => {
      // Two doors of 90 and 80 with one 1.4 wide, one of 70 with one 2.5 wide and one of 60 with the usual: all of steel.
      const f = joined({ threshold: { kind: 'cover', width: 1.4 } })
      f.symbols.push({ ...onWall('door', f.rooms[0], 0, 150), width: 80, height: 210, threshold: { kind: 'cover', metal: 'steel', width: 1.4 } })
      f.symbols.push({ ...onWall('door', f.rooms[1], 0, 150), width: 70, height: 210, threshold: { kind: 'cover', width: 2.5 } })
      f.symbols.push({ ...onWall('door', f.rooms[1], 2, 150), width: 60, height: 210, threshold: { kind: 'cover' } })
      expect(stripTotals(f).map((s) => [s.kind, s.metal.id, s.wide, s.length, s.count])).toEqual([
        ['cover', 'steel', 1.4, 170, 2],
        ['cover', 'steel', 2.5, 70, 1],
        ['cover', 'steel', 4, 60, 1],
      ])
    })

    it('has none under a window', () => {
      const f = floorOf(rectPoints(0, 0, 300, 200))
      f.symbols.push(onWall('window', f.rooms[0], 0, 150))
      expect(surfaces(f).floor).toBe(6)
    })

    it('reaches both rooms, drawn farther apart than their walls are thick', () => {
      const apart = (gap: number, more: Partial<PlanSymbol>) => {
        const f = floorOf(rectPoints(0, 0, 300, 200), rectPoints(300 + gap, 0, 300, 200))
        f.symbols.push({ ...onWall('door', f.rooms[0], 1, 100), width: 90, height: 210, ...more })
        return f
      }
      // 15 apart, walls 10 thick: 90 × 7.5 cm each; a slab of 90 × 15. The door's in the middle of it.
      const f = apart(15, { threshold: { kind: 'floor' } })
      expect(f.rooms.map((r) => surfaces(f, r).floor)).toEqual([6.0675, 6.0675])
      expect(symbolPose(f.symbols[0], f.rooms)).toMatchObject({ x: 307.5, y: 100, wallThickness: 15 })
      expect(stoneTotals(takeoff(apart(15, { threshold: { kind: 'slab', top: 'carrara' } })))).toEqual([{ stone: 'carrara', area: 1350, length: 0 }])
      // Its opening's cut out of both rooms' walls, however far apart: 90 × 210.
      for (const gap of [10, 15, 30]) {
        const g = apart(gap, {})
        expect(g.rooms.map((r) => surfaces(g, r).walls)).toEqual([25 - 1.89, 25 - 1.89])
      }
      // An open doorway's reveals are as deep: (2 × 210 + 90) × 15, less its opening.
      const open = apart(15, { type: 'opening' })
      expect(surfaces(open).walls).toBe(m2(250000 - 90 * 210 + 510 * 15))
      // Nearer than that, it stops where the other room's own floor starts.
      const near = apart(8, { threshold: { kind: 'floor' } })
      expect(near.rooms.map((r) => surfaces(near, r).floor)).toEqual([6.045, 6.027])
    })
  })

  describe('a balcony', () => {
    /** 300 × 120 cm along the bottom of a 300 × 200 room, its railing 5 cm thick on the other three sides. */
    const withBalcony = (more: Partial<Room> = {}) => {
      const f = floorOf(rectPoints(0, 0, 300, 200), rectPoints(0, 210, 300, 120))
      const b = f.rooms[1]
      b.kind = 'balcony'
      b.wallThickness = 5
      Object.assign(b, more)
      return { f, b }
    }

    it('has a ceiling: the slab over it, out over its railing', () => {
      const { f, b } = withBalcony()
      // 300 × 120, and 120 + 300 + 120 cm of railing, 5 cm thick, with its two corners: 36000 + 2700 + 2 × 25.
      expect(surfaces(f, b)).toEqual({ floor: 3.6, walls: 0, ceiling: 3.875 })
      // Its skirting only along the building.
      expect(skirting(f).get(b.id)).toBeCloseTo(300, 0)
    })

    it('has none when it’s open to the sky, nor has a terrace', () => {
      const ceiling = (more: Partial<Room>) => {
        const { f, b } = withBalcony(more)
        return surfaces(f, b).ceiling
      }
      expect(ceiling({ covered: false })).toBe(0)
      expect(ceiling({ kind: 'terrace' })).toBe(0)
      expect(ceiling({ kind: 'terrace', covered: true })).toBe(3.875)
    })

    it('with a classic railing, loses the floor its posts stand on, and the skirting there', () => {
      const { f, b } = withBalcony({ wallThickness: 15, railing: { style: 'classic', height: 105 } })
      // Posts 25 wide, 15 of it over the railing's base: 10 × 10 in each corner, 10 × 25 at each end: 700 off 36000.
      // The slab over it: 36000, and 540 cm of railing 15 thick with its two corners: 8100 + 450.
      expect(surfaces(f, b)).toEqual({ floor: 3.53, walls: 0, ceiling: 4.455 })
      expect(skirting(f).get(b.id)).toBeCloseTo(280, 0)
      const plain = withBalcony({ wallThickness: 15, railing: { style: 'classic', height: 105, posts: 0 } })
      expect(surfaces(plain.f, plain.b).floor).toBe(3.6)
    })

    it('with a railing that ends at a column, counts the column in place of a post there', () => {
      const outerWall = { finish: 'paint' as const, color: '#c9ad82' }
      const at = (type: string, x = 307.5) => {
        const made = withBalcony({ outerWall, wallThickness: 15, railing: { style: 'classic', height: 105 } })
        made.f.symbols.push({ ...newSymbol(type, x, 225), width: 30, depth: 30 })
        return made
      }
      // 30 × 30, in line with the railing: 7.5 of it in the balcony. With the posts at the corners and the other end
      // (100 + 100 + 250), 675 off 36000.
      // The wall: 320 × 250, less what the post's against (20 × 105) and the column (17.5 of it, all the way up); and the
      // column's front and two sides, and its back past the end of the building (at 310): 102.5 × 250.
      const post = at('wall-post')
      expect(surfaces(post.f, post.b)).toMatchObject({ floor: 3.5325, walls: 9.915 })
      expect(takeoff(post.f).find((p) => p.what === 'Column sides')).toMatchObject({ room: post.b.id, surface: outerWall, area: 25625 })
      // From the post (10 in) to the column (292.5), round its side (30), and along its front to the railing (7.5).
      expect(skirting(post.f).get(post.b.id)).toBeCloseTo(320, 0)
      // A column on its own there stands as much on the floor and against the wall; its middle's in no room, and it's in none's finish.
      const own = at('column')
      expect(surfaces(own.f, own.b)).toMatchObject({ floor: 3.5325, walls: 7.3525 })
      expect(skirting(own.f).get(own.b.id)).toBeCloseTo(282.5, 0)
      // With its middle in the balcony, 20 of it there, it's counted once: 600 and the posts' 450.
      const inside = at('column', 295)
      expect(surfaces(inside.f, inside.b).floor).toBe(3.495)
    })

    it('has skirting round a column on the building’s wall, and none behind it', () => {
      const { f, b } = withBalcony()
      f.symbols.push({ ...newSymbol('wall-post', 150, 220), width: 30, depth: 20 })
      // 300 less 30, and 20 + 30 + 20 round it.
      expect(skirting(f).get(b.id)).toBeCloseTo(340, 0)
    })

    it('counts the building’s wall where it’s given a finish there, on over the railing’s ends', () => {
      const outerWall = { finish: 'paint' as const, color: '#c9ad82' }
      const { f, b } = withBalcony({ outerWall })
      // 300 cm and the railing's 5 at each end, 250 high.
      expect(surfaces(f, b).walls).toBe(7.75)
      f.symbols.push({ ...onWall('opening', f.rooms[0], 2, 150), width: 90, height: 210 })
      // Less a doorway, 90 × 210.
      expect(surfaces({ ...f }, b).walls).toBe(5.86)
      // A classic one's 15 thick, but the building's wall ends 10 past the balcony: 320 × 250, less its two end posts (20 of each against it, 105 high).
      const classic = withBalcony({ outerWall, wallThickness: 15, railing: { style: 'classic', height: 105 } })
      expect(surfaces(classic.f, classic.b).walls).toBe(7.58)
      // A column on it, 30 × 20: in its finish, both sides and its front (70 × 250), in place of 30 cm of it.
      const post = withBalcony({ outerWall })
      post.f.symbols.push({ ...newSymbol('wall-post', 150, 220), width: 30, depth: 20 })
      expect(surfaces(post.f, post.b).walls).toBe(8.75)
      const column = takeoff(post.f).find((p) => p.what === 'Column sides')!
      expect([column.surface, column.area]).toEqual([outerWall, 17500])
    })

    it('counts the plaster round a window outside, in place of the wall there', () => {
      const { f, b } = withBalcony()
      const w = { ...onWall('window', f.rooms[0], 2, 150), width: 120, height: 120, elevation: 90, surround: {} }
      f.symbols.push(w)
      // Two pilasters 20 wide and 5 out, up to 210: 2 × 30 × 210. The head over all 160 of it, a band 18 high and a 9 cm
      // cornice: 170 × 27, and its underside over the window, 120 × 5.
      const plaster = 12600 + 4590 + 600
      expect(surfaces(f, b).walls).toBeCloseTo(plaster / 10000, 3)
      // The skirting's broken by both.
      expect(skirting(f).get(b.id)).toBeCloseTo(260, 0)
      // On a finish there: 310 × 250 less the window, and what's behind the pilasters and the head.
      const painted = { ...f, rooms: [f.rooms[0], { ...b, outerWall: { finish: 'paint' as const, color: '#c9ad82' } }] }
      expect(surfaces(painted, painted.rooms[1]).walls).toBeCloseTo((77500 - 14400 - 8400 - 4320 + plaster) / 10000, 3)
      expect(takeoff(painted).find((p) => p.what === 'Plaster round doors and windows, outside')!.surface!.color).toBe('#c9ad82')
      // None between two rooms.
      const inside = floorOf(rectPoints(0, 0, 300, 200), rectPoints(0, 210, 300, 200))
      inside.symbols.push({ ...w, wall: { ...w.wall!, roomId: inside.rooms[0].id } })
      expect(takeoff(inside).filter((p) => p.what.startsWith('Plaster'))).toEqual([])
    })
  })

  describe('a door flush to the wall', () => {
    /** Area of a room's parts that are something (cm²). */
    const what = (f: Floor, room: Room, w: string) =>
      takeoff(f)
        .filter((p) => p.room === room.id && p.what === w)
        .reduce((a, p) => a + p.area, 0)
    /** A 90 × 210 cm door between two rooms side by side, in a style. */
    const between = (style: string, more: Partial<PlanSymbol> = {}) => {
      const f = floorOf(rectPoints(0, 0, 300, 200), rectPoints(310, 0, 300, 200))
      f.symbols.push({ ...onWall('door', f.rooms[0], 1, 100), width: 90, height: 210, style, ...more })
      return f
    }

    it('has its leaf painted like the wall on each side', () => {
      const f = between('flush-wall')
      // Its leaf 1 cm in from each side and 1 cm off the floor to 0.5 cm under its head: 88 × 208.5 = 18348 on each face.
      expect(what(f, f.rooms[0], 'Door leaves finished like the wall')).toBe(18348)
      expect(what(f, f.rooms[1], 'Door leaves finished like the wall')).toBe(18348)
      // The opening off the walls as any door's, the leaf back on: 25 − 1.89 + 1.8348.
      expect(surfaces(f, f.rooms[0]).walls).toBe(24.9448)
    })

    it('in a frame with architraves, or flush to its frame, has nothing finished like the wall', () => {
      expect(what(between('flush'), between('flush').rooms[0], 'Door leaves finished like the wall')).toBe(0)
      const g = between('flush-frame')
      expect(what(g, g.rooms[0], 'Door leaves finished like the wall')).toBe(0)
    })

    it('integrated, is clad in its slats where it has them, the slats over it from the opening up', () => {
      const f = between('integrated', { slats: { width: 0, style: 'over' } })
      // No frame round it: over it 90 cm across from 210 up to 250 (3600), and its leaf (18348): 21948.
      expect(what(f, f.rooms[0], 'Wood slats round doors')).toBe(21948)
      expect(what(f, f.rooms[0], 'Door leaves finished like the wall')).toBe(0)
      // The other side, with no slats, clad like its wall (plain paint).
      expect(what(f, f.rooms[1], 'Door leaves finished like the wall')).toBe(18348)
    })

    it('lets another door’s slats come right up to its opening', () => {
      const f = floorOf(rectPoints(0, 0, 300, 200))
      f.symbols.push(
        { ...onWall('door', f.rooms[0], 0, 150), width: 90, height: 210, slats: { width: 40 } },
        { ...onWall('door', f.rooms[0], 0, 50), width: 70, height: 210, style: 'flush-wall' },
      )
      // Its opening 100 − 35 = 65 cm from the other's middle, that one's frame to 51: 14 cm beside it there, 40 the other
      // side. 54 × 250 + 3468 over its door = 16968.
      expect(
        takeoff(f)
          .filter((p) => p.what === 'Wood slats round doors')
          .reduce((a, p) => a + p.area, 0),
      ).toBe(16968)
    })
  })

  describe('wood slats round a door', () => {
    /** Area of a room's parts that are slats round doors (cm²). */
    const slatted = (f: Floor, room: Room) =>
      takeoff(f)
        .filter((p) => p.room === room.id && p.what === 'Wood slats round doors')
        .reduce((a, p) => a + p.area, 0)
    /** A 90 × 210 cm door on a wall, with slats 40 cm beside it. */
    const door = (room: Room, edge: number, offset: number, more: Partial<PlanSymbol> = {}) => ({ ...onWall('door', room, edge, offset), width: 90, height: 210, slats: { width: 40 }, ...more })

    it('go beside it from the floor and over its frame, up to the ceiling, in place of the paint there', () => {
      const f = floorOf(rectPoints(0, 0, 300, 200))
      f.symbols.push(door(f.rooms[0], 0, 150))
      // Its architrave 6 cm round it: 40 cm beside each side, 250 high (2 × 40 × 250 = 20000), and over its 45 + 6 = 51
      // either side of its middle (102 cm) from 216 up to 250 (102 × 34 = 3468): 23468 cm². The walls as a whole the
      // same: 25 − 1.89 for the door.
      expect(slatted(f, f.rooms[0])).toBe(23468)
      expect(surfaces(f).walls).toBe(23.11)
    })

    it('stop at the end of the wall', () => {
      const f = floorOf(rectPoints(0, 0, 300, 200))
      f.symbols.push(door(f.rooms[0], 0, 60))
      // 60 cm from the corner: 60 − 51 = 9 beside it on that side, 40 on the other. 49 × 250 + 3468 = 15718.
      expect(slatted(f, f.rooms[0])).toBe(15718)
    })

    it('go on the other room’s face of the wall, or both', () => {
      const two = (side: 'other' | 'both') => {
        const f = floorOf(rectPoints(0, 0, 300, 200), rectPoints(310, 0, 300, 200))
        f.symbols.push(door(f.rooms[0], 1, 100, { slats: { width: 40, side } }))
        return [slatted(f, f.rooms[0]), slatted(f, f.rooms[1])]
      }
      expect(two('other')).toEqual([0, 23468])
      expect(two('both')).toEqual([23468, 23468])
    })

    it('go only over it, inside its frame gone on up to the ceiling, or as far past it as asked', () => {
      const over = (width: number, more: Partial<PlanSymbol> = {}) => {
        const f = floorOf(rectPoints(0, 0, 300, 200))
        f.symbols.push(door(f.rooms[0], 0, 150, { slats: { width, style: 'over' }, ...more }))
        return [slatted(f, f.rooms[0]), surfaces(f).walls]
      }
      // Its frame's 102 cm across, 7 wide, from 216 up to 250: inside it 88 cm across, 216…243: 88 × 27 = 2376 cm². The
      // frame covers the rest of the wall there (102 × 34 = 3468, less 2376: 1092 cm²): 25 − 1.89 − 0.1092 = 23.0008.
      expect(over(0)).toEqual([2376, 23.0008])
      // Flush to a slim frame, 1 cm round the opening and 4 wide: 92 − 8 = 84 across, 211…246: 2940. The frame covers
      // 92 × 39 − 2940 = 648 cm².
      expect(over(0, { style: 'flush-frame' })).toEqual([2940, 23.0452])
      // Frameless, straight over its opening: 90 × 40.
      expect(over(0, { style: 'flush-wall' })[0]).toBe(3600)
      // 20 cm past it either side, on the wall: 142 × 34 = 4828.
      expect(over(20)).toEqual([4828, 23.11])
    })

    it('go only beside it, either side', () => {
      const f = floorOf(rectPoints(0, 0, 300, 200))
      f.symbols.push(door(f.rooms[0], 0, 150, { slats: { width: 40, style: 'beside' } }))
      // 2 × 40 × 250.
      expect(slatted(f, f.rooms[0])).toBe(20000)
    })

    it('stop at a door or window next to it, where there’s no wall', () => {
      const next = (window: boolean) => {
        const f = floorOf(rectPoints(0, 0, 300, 200))
        f.symbols.push(door(f.rooms[0], 0, 150), { ...onWall('door', f.rooms[0], 0, 50), width: 70, height: 210 })
        if (window) f.symbols.push({ ...onWall('window', f.rooms[0], 0, 260), width: 60 })
        return slatted(f, f.rooms[0])
      }
      // A 70 cm door 100 cm along from its middle, its frame 35 + 6 = 41 round its own: 100 − 41 = 59 from this one's
      // middle, 59 − 51 = 8 cm of slats on that side, 40 on the other: 48 × 250 + 3468 = 15468.
      expect(next(false)).toBe(15468)
      // And a 60 cm window 110 cm along the other way, 1 cm of frame round it: 110 − 31 = 79, so 79 − 51 = 28 cm there.
      // 36 × 250 + 3468 = 12468.
      expect(next(true)).toBe(12468)
    })

    it('meet another door’s slats halfway, where the two would overlap', () => {
      const f = floorOf(rectPoints(0, 0, 300, 200))
      f.symbols.push(door(f.rooms[0], 0, 80), door(f.rooms[0], 0, 220))
      // Their frames 29…131 and 169…271 along the wall: 38 cm between them, which both would cover (40 each), shared
      // 19 and 19; 29 cm to the wall's end beyond each. 96 × 250 and the two over their doors (2 × 3468): 30936.
      expect(slatted(f, f.rooms[0])).toBe(30936)
      // The other only over its door, 40 past it: this one's go on to its frame, 38 cm (29 + 38 = 67 × 250 + 3468 =
      // 20218); its own, from its frame to the wall's end 80 cm on (131 × 34 = 4454).
      const g = floorOf(rectPoints(0, 0, 300, 200))
      g.symbols.push(door(g.rooms[0], 0, 80), door(g.rooms[0], 0, 220, { slats: { width: 40, style: 'over' } }))
      expect(slatted(g, g.rooms[0])).toBe(20218 + 4454)
    })

    it('cover the whole wall, round the door and what else is in it', () => {
      const whole = (more: (f: Floor) => PlanSymbol[]) => {
        const f = floorOf(rectPoints(0, 0, 300, 200))
        f.symbols.push(door(f.rooms[0], 0, 150, { slats: { width: 40, style: 'wall' } }), ...more(f))
        return slatted(f, f.rooms[0])
      }
      // The wall, 300 × 250, less the door and its frame (102 × 216): 75000 − 22032 = 52968.
      expect(whole(() => [])).toBe(52968)
      // Less a 60 cm window 110 cm along and its frame, 62 × 122 (from 89 up to 211): 52968 − 7564 = 45404.
      expect(whole((f) => [{ ...onWall('window', f.rooms[0], 0, 260), width: 60 }])).toBe(45404)
    })

    it('over the whole wall, take in another door’s slats on that face, round it', () => {
      const f = floorOf(rectPoints(0, 0, 300, 200))
      // A 70 cm door with slats round it (its frame 82 × 216), and a door with slats over the whole wall: the wall less
      // both doors' frames, 75000 − 22032 − 17712 = 35256, and nothing more for the other's.
      f.symbols.push({ ...door(f.rooms[0], 0, 60), width: 70 }, door(f.rooms[0], 0, 200, { slats: { width: 40, style: 'wall' } }))
      expect(slatted(f, f.rooms[0])).toBe(35256)
    })

    it('as open battens, leave the wall’s finish between them; in any look, cover as much', () => {
      const look = (l?: 'battens' | 'fluted' | 'wide') => {
        const f = floorOf(rectPoints(0, 0, 300, 200))
        f.symbols.push(door(f.rooms[0], 0, 150, { slats: { width: 40, look: l } }))
        return { slats: slatted(f, f.rooms[0]), walls: surfaces(f).walls }
      }
      // 23468 cm² of slats either way; on their felt they take the paint's place (25 − 1.89 for the door), open battens
      // leave it there (+ 2.3468).
      expect(look()).toEqual({ slats: 23468, walls: 23.11 })
      expect(look('wide')).toEqual({ slats: 23468, walls: 23.11 })
      expect(look('battens')).toEqual({ slats: 23468, walls: 23.11 + 2.3468 })
    })

    it('or a plain panel in the door’s finish, counted as joinery by what it’s made of', () => {
      const over = (more: Partial<PlanSymbol> = {}) => {
        const f = floorOf(rectPoints(0, 0, 300, 200))
        f.symbols.push(door(f.rooms[0], 0, 150, { slats: { width: 0, style: 'over', look: 'plain' }, ...more }))
        const panels = takeoff(f).filter((p) => p.what === 'Panels over doors')
        return { slats: slatted(f, f.rooms[0]), panel: panels.reduce((a, p) => a + p.area, 0), of: [...new Set(panels.map((p) => p.stuff))], walls: surfaces(f).walls }
      }
      // Inside its frame, 88 × 27 = 2376 cm². It and the frame round it cover 102 × 34 = 3468 of the wall, and joinery
      // isn't counted with the walls: 25 − 1.89 − 0.3468 = 22.7632.
      expect(over()).toEqual({ slats: 0, panel: 2376, of: ['wood:#d6c3a5'], walls: 22.7632 })
      // Integrated, frameless: 90 × 40 = 3600 over its opening, and its leaf clad like it on that side, 88 × 208.5 =
      // 18348. The wall loses the opening and the panel: 25 − 1.89 − 0.36.
      expect(over({ style: 'integrated', frame: '#6e4b33' })).toEqual({ slats: 0, panel: 21948, of: ['wood:#6e4b33'], walls: 22.75 })
    })

    it('stop at a niche only on the face it’s cut into', () => {
      const two = (side?: 'other') => {
        const f = floorOf(rectPoints(0, 0, 300, 200), rectPoints(310, 0, 300, 200))
        f.symbols.push(door(f.rooms[0], 1, 100, { slats: { width: 40, side } }))
        // In the other room's face of the wall, 30 wide, its middle 70 cm along from the door's: from 70 − 16 = 54.
        f.symbols.push({ ...onWall('wall-niche', f.rooms[1], 3, 30), width: 30 })
        return slatted(f, f.rooms[side ? 1 : 0])
      }
      expect(two()).toBe(23468)
      // 54 − 51 = 3 cm on that side, 40 on the other: 43 × 250 + 3468 = 14218.
      expect(two('other')).toBe(14218)
    })
  })

  describe('a vanity built in and tiled', () => {
    /**
     * A 300 × 200 cm room tiled in porcelain to the ceiling, and a vanity 100 cm wide, 48 deep and 85 high hung on its
     * back wall, built in and tiled like it.
     */
    function tiledVanity(more: Partial<PlanSymbol> = {}) {
      const f = floorOf(rectPoints(0, 0, 300, 200))
      f.rooms[0].walls = { finish: 'porcelain' }
      f.symbols.push({ ...newSymbol('bath-vanity', 150, 24), width: 100, depth: 48, height: 85, style: 'tiled', ...more })
      const parts = takeoff(f)
      return { walls: surfaces(f).walls, stone: parts.filter((p) => p.place === 'stone').map((p) => [p.what, m2(p.area)]) }
    }

    it('on a stone top: its front, sides and underside tiled, the wall behind it not', () => {
      // A 35 cm box under the 3 cm top: its front and both sides 100 + 2 × 48 = 196 cm round × 35 = 6860 cm²; its
      // underside 100 × 48 = 4800; less the wall behind it, 100 × 35 = 3500. The top 100 × 48 in stone.
      expect(tiledVanity()).toEqual({ walls: 25.816, stone: [['Vanity tops', 0.48]] })
    })

    it('with its top tiled too, a basin of the same tiles sunk into it, and no stone', () => {
      // The box 35 cm high up to the top (85): 196 × 35 = 6860, its underside 4800, less 3500 behind it. The basin 60
      // wide (one faucet), 26 front to back, 12 deep: its opening 1560 off the top (4800 − 1560 = 3240), its sides
      // 2 × (60 + 26) × 12 = 2064 and its bottom 1560 lined. 6860 + 4800 − 3500 + 3240 + 2064 + 1560 = 15024 cm².
      expect(tiledVanity({ basin: 'tiled' })).toEqual({ walls: 26.5024, stone: [] })
    })

    it('with two faucets, a trough across it, 12 cm in from its ends', () => {
      // 76 wide: its opening 1976 (top 2824), its sides 2 × (76 + 26) × 12 = 2448, its bottom 1976.
      // 6860 + 4800 − 3500 + 2824 + 2448 + 1976 = 15408 cm².
      expect(tiledVanity({ basin: 'tiled', faucets: 2 })).toEqual({ walls: 26.5408, stone: [] })
    })
  })

  describe('joinery', () => {
    /** A 300 × 200 cm room, 250 high, with an item in it: its surfaces, what's of stone, and its panelling. */
    function withItem(sym: PlanSymbol) {
      const f = floorOf(rectPoints(0, 0, 300, 200))
      f.symbols.push(sym)
      const parts = takeoff(f)
      return {
        ...surfaces(f),
        stone: parts.filter((p) => p.place === 'stone').map((p) => [p.what, m2(p.area), Math.round(p.length ?? 0)]),
        panels: panelTotals(parts).map((p) => [p.look ?? 'boards', p.stuff, m2(p.area), Math.round(p.length)]),
      }
    }

    it('covers the wall behind it, and the floor it stands on', () => {
      // 200 × 122 = 24400 cm² of wall, 200 × 4 = 800 of floor.
      const sym = { ...newSymbol('wall-panel', 150, 2), width: 200, depth: 4, height: 122, panel: { face: { look: 'paint', stuff: 'paint:#ffffff' } } } as PlanSymbol
      expect(withItem(sym)).toEqual({ floor: 5.92, walls: 22.56, ceiling: 6, stone: [], panels: [['paint', 'paint:#ffffff', 2.44, 0]] })
    })

    it('of marble is counted with the stone', () => {
      const sym = { ...newSymbol('wall-panel', 150, 2), width: 200, depth: 4, height: 100, panel: { face: { look: 'stone', stuff: 'stone:galala' } } } as PlanSymbol
      expect(withItem(sym)).toMatchObject({ walls: 23, stone: [['Wall panelling', 2, 0]], panels: [] })
    })

    it('has a nightstand’s stone top less its rounded corner', () => {
      // 53 × 40 = 2120, less a square of 20 but for a quarter circle, 85.8.
      const sym = { ...newSymbol('nightstand', 150, 20), width: 53, depth: 40, height: 56, style: 'rounded', joinery: { top: 'stone:galala' } } as PlanSymbol
      expect(withItem(sym)).toMatchObject({ walls: 25, stone: [['Furniture tops', 0.2034, 53]] })
    })

    it('has a corner dressing table’s stone top, as it’s cut', () => {
      // 164 × 45 + 102 × 45 + 396.8 in the curve; 76 + 59 + 67.5 along its front.
      const sym = { ...newSymbol('dressing-corner', 82, 73.5), width: 164, depth: 147, joinery: { top: 'stone:galala' } } as PlanSymbol
      const { stone } = withItem(sym)
      expect(stone).toHaveLength(1)
      expect(stone[0][1]).toBeCloseTo(1.2367, 3)
      expect(stone[0][2]).toBe(203)
      expect(withItem({ ...sym, joinery: undefined }).stone).toEqual([])
    })

    it('has a TV table’s or a sideboard’s stone top, and nothing of wooden ones', () => {
      // 180 × 45 = 8100 cm².
      for (const type of ['tv-unit', 'tv-stand', 'sideboard']) {
        const sym = { ...newSymbol(type, 150, 22.5), width: 180, depth: 45, joinery: { body: 'wood:#c19a6b', top: 'stone:galala' } } as PlanSymbol
        expect(withItem(sym)).toEqual({ floor: 6, walls: 25, ceiling: 6, stone: [['Furniture tops', 0.81, 180]], panels: [] })
        expect(withItem({ ...sym, joinery: { body: 'wood:#c19a6b' } }).stone).toEqual([])
        expect(withItem({ ...sym, joinery: undefined }).stone).toEqual([])
      }
    })

    it('has both tops of a TV unit with a desk, one lower', () => {
      const sym = { ...newSymbol('tv-desk', 150, 35), width: 294, depth: 70, height: 75, joinery: { top: 'stone:galala' }, media: { tvHeight: 45, tvDepth: 44 } } as PlanSymbol
      // 111 × 70 = 7770 and 183 × 44 = 8052.
      expect(withItem(sym).stone.map(([what, a]) => [what, a]).sort()).toEqual([['Furniture tops', 0.777], ['Furniture tops', 0.8052]])
    })
  })

  it('has a kitchen’s worktop whole, whatever its sink, its hob and its fronts are', () => {
    // 90 of sink, 90 of hob and two pull-outs of 19 round a 60 dishwasher, 60 deep: 278 × 60 cm².
    const kitchen = (sink: Partial<PlanSymbol>, hob: Partial<PlanSymbol>, unit: Partial<PlanSymbol>) => {
      const f = floorOf(rectPoints(0, 0, 300, 200))
      for (const [type, x, width, more] of [['kitchen-sink', 45, 90, sink], ['counter', 99.5, 19, unit], ['dishwasher', 139, 60, {}], ['counter', 178.5, 19, unit], ['stove', 233, 90, hob]] as const)
        f.symbols.push({ ...newSymbol(type, x, 30), width, ...more })
      return f
    }
    const chosen = kitchen({ bowls: 2 }, { hob: 'gas', underHob: 'drawers' }, { pullOut: true })
    expect(stoneTotals(takeoff(chosen))).toEqual([{ stone: 'carrara', area: 16680, length: 278 }])
    expect(stoneTotals(takeoff(kitchen({}, {}, {})))).toEqual(stoneTotals(takeoff(chosen)))
    // A fridge touches nothing, with a dispenser or without.
    chosen.symbols.push({ ...newSymbol('fridge', 250, 150), dispenser: true })
    expect(surfaces(chosen)).toEqual({ floor: 6, walls: 25, ceiling: 6 })
  })

  it('has a rule for every kind of item in the library (or knows it does nothing to the surfaces)', () => {
    expect(unaccounted()).toEqual([])
  })
})
