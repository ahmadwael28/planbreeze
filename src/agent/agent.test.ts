/**
 * What an AI agent can do in the editor (see tools.ts): rooms drawn beside each other, doors between them, furniture
 * against walls and beside other things, its options, what's wrong found, and each call one step back.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { newProject, newRoom, newSymbol, rectPoints, symbolPose } from '@/model/project'
import { SYMBOLS } from '@/model/symbols'
import type { PlanSymbol } from '@/model/types'
import { useEditor } from '@/store/editor'
import { choose, optionGuide, optionsOf } from './options'
import { run, Trouble } from './run'
import type { Host } from './run'
import { toolList } from './tools'
import type { Args, ToolName } from './tools'

const allowed = new Set<string>()
const host: Host = {
  look: () => Promise.resolve({ data: '', mimeType: 'image/jpeg', says: 'A picture' }),
  allowed: (id) => allowed.has(id),
  allow: (id) => void allowed.add(id),
  plans: () => Promise.resolve([]),
  open: () => Promise.resolve(),
  start: (p) => Promise.resolve(useEditor.getState().loadProject(p)),
  breathe: () => Promise.resolve(),
}
const ask = async <T extends ToolName>(name: T, args: Args<T>) => (await run(name, args, host)).text
const floor = () => useEditor.getState().project.floors.find((f) => f.id === useEditor.getState().floorId)!
const room = (name: string) => floor().rooms.find((r) => r.name === name)!
const of = (type: string) => floor().symbols.filter((s) => s.type === type)
const pose = (s: PlanSymbol) => symbolPose(s, floor().rooms)
const box = (name: string) => {
  const p = room(name).points
  return [Math.min(...p.map((q) => q.x)), Math.min(...p.map((q) => q.y)), Math.max(...p.map((q) => q.x)), Math.max(...p.map((q) => q.y))]
}

beforeEach(() => {
  const p = newProject('Test')
  allowed.clear()
  allowed.add(p.id)
  useEditor.getState().loadProject(p)
})

/** A living room 500 × 400 with a bedroom to its east and a bathroom south of that. */
const home = () =>
  ask('add_rooms', {
    rooms: [
      { name: 'Living', width: 500, length: 400, use: 'living' },
      { name: 'Bedroom', width: 350, beside: { room: 'Living', side: 'east' }, use: 'bedroom' },
      { name: 'Bath', length: 200, beside: { room: 'Bedroom', side: 'south' }, use: 'bathroom' },
    ],
  })

describe('rooms', () => {
  it('go beside each other with the wall left between them, as long as what they’re beside', async () => {
    const said = await home()
    expect(box('Living')).toEqual([0, 0, 500, 400])
    expect(box('Bedroom')).toEqual([510, 0, 860, 400])
    expect(box('Bath')).toEqual([510, 410, 860, 610])
    expect(said).not.toContain('To put right')
  })

  it('are one step back, however many', async () => {
    await home()
    expect(useEditor.getState().past).toHaveLength(1)
    await ask('undo', {})
    expect(floor().rooms).toHaveLength(0)
    await ask('undo', { redo: true })
    expect(floor().rooms).toHaveLength(3)
  })

  it('line up, shift, and say when they’re too close or on top of each other', async () => {
    await ask('add_rooms', { rooms: [{ name: 'A', width: 400, length: 300 }] })
    await ask('add_rooms', { rooms: [{ name: 'B', width: 200, length: 100, beside: { room: 'A', side: 'west', align: 'end', shift: -20 } }] })
    expect(box('B')).toEqual([-210, 180, -10, 280])
    expect(await ask('add_rooms', { rooms: [{ name: 'C', width: 200, length: 100, x: 404, y: 0 }] })).toContain('C and A are 4 cm apart: leave 10 cm')
    expect(await ask('add_rooms', { rooms: [{ name: 'D', width: 200, length: 100, x: 100, y: 200 }] })).toContain('D and A overlap by 2.00 m²')
  })

  it('that can’t be drawn leave no trace, and the others are', async () => {
    const said = await ask('add_rooms', {
      rooms: [
        { name: 'A', width: 400, length: 300 },
        { name: 'B', width: 200, length: 300, beside: { room: 'Nowhere', side: 'east' } },
        { name: 'C', width: 200, length: 300, beside: { room: 'A', side: 'east' }, open_to: ['Elsewhere'] },
      ],
    })
    expect(floor().rooms.map((r) => r.name)).toEqual(['A'])
    expect(said).toContain('NOT done')
    expect(said).toContain('There\'s no room "Nowhere"')
    expect(said).toContain('There\'s no room "Elsewhere"')
    await expect(ask('edit_rooms', { changes: [{ room: 'A', name: 'Z', floor: { finish: 'velvet' } }] })).rejects.toThrow("can't be finished in \"velvet\"")
    expect(floor().rooms.map((r) => r.name)).toEqual(['A'])
  })

  it('are dressed: finishes, ceilings and their light', async () => {
    await home()
    await ask('edit_rooms', {
      changes: [
        { room: 'Bath', floor: { finish: 'porcelain', size: [60, 60] }, walls: { finish: 'ceramic', color: 'White', height: 210 } },
        { room: 'Living', ceiling: { style: 'cove', drop: 20 }, curtain_pockets: ['north'], wall_finishes: [{ wall: 'west', surface: { finish: 'slats' } }] },
      ],
    })
    expect(room('Bath').floor).toEqual({ finish: 'porcelain', size: [60, 60] })
    expect(room('Bath').walls).toMatchObject({ finish: 'ceramic', height: 210 })
    expect(room('Living').ceiling).toEqual({ style: 'cove', drop: 20, band: 60 })
    expect(of('cove-light')[0].room).toBe(room('Living').id)
    expect(room('Living').curtainPockets).toEqual([0])
    expect(room('Living').wallFinishes?.map((s) => s?.finish)).toEqual([undefined, undefined, undefined, 'slats'])
  })

  it('are balconies with a classic railing, and the building’s wall in a color', async () => {
    await home()
    await ask('add_rooms', { rooms: [{ name: 'Balcony', kind: 'balcony', width: 344, length: 84, beside: { room: 'Living', side: 'south' } }] })
    const dress = (look: object) => ask('edit_rooms', { changes: [{ room: 'Balcony', ...look }] })
    const said = await dress({ railing: { style: 'classic', coping: 30, scrolls: true }, outer_wall: { finish: 'paint', color: '#c9ad82' } })
    expect(room('Balcony')).toMatchObject({ wallThickness: 15, railing: { style: 'classic', height: 105, coping: 30, scrolls: true }, outerWall: { finish: 'paint', color: '#c9ad82' } })
    expect(said).not.toContain('To put right')
    expect(await ask('get_plan', {})).toContain('railing classic, 105 cm high, 15 thick, its coping 30 wide, posts 25 wide, iron scrolls')
    // A color by name or as #rrggbb; what's as usual is left out; and no wider than they come.
    await dress({ railing: { color: 'white', posts: 90, coping: 25, scrolls: false } })
    expect(room('Balcony').railing).toEqual({ style: 'classic', height: 105, posts: 40, color: '#f3f1ec' })
    await dress({ railing: { color: null, posts: 0 }, outer_wall: null })
    expect(room('Balcony').railing).toEqual({ style: 'classic', height: 105, posts: 0 })
    expect(room('Balcony').outerWall).toBeUndefined()
    await expect(dress({ railing: { color: 'mauve' } })).rejects.toThrow('Cream stone, White')
    await expect(dress({ railing: { style: 'glass', posts: 20 } })).rejects.toThrow('only a classic one does')
    await expect(ask('edit_rooms', { changes: [{ room: 'Living', outer_wall: { finish: 'paint' } }] })).rejects.toThrow('is a room')
  })

  it('open to each other and close again', async () => {
    await home()
    await ask('place_items', { items: [{ type: 'door', place: { between: ['Living', 'Bedroom'] } }] })
    expect(await ask('edit_rooms', { changes: [{ room: 'Living', open_to: ['Bedroom'] }] })).toContain('1 doors or windows')
    expect(of('door')).toHaveLength(0)
    expect(room('Living').openEdges).toHaveLength(1)
    expect(await ask('get_plan', {})).toContain('open to "Bedroom" (no wall)')
    await ask('edit_rooms', { changes: [{ room: 'Living', close_to: ['Bedroom'] }] })
    expect(room('Living').openEdges ?? []).toHaveLength(0)
    expect(room('Bedroom').openEdges ?? []).toHaveLength(0)
  })

  it('move with what’s in them, and their walls move', async () => {
    await home()
    await ask('place_items', { items: [{ type: 'bed-double', place: { room: 'Bedroom', wall: 'north' } }] })
    const before = of('bed-double')[0]
    await ask('edit_rooms', { changes: [{ room: 'Bedroom', move: { x: 100, y: 50 } }, { room: 'Living', move_walls: [{ wall: 'west', by: 30 }] }] })
    expect(box('Bedroom')).toEqual([610, 50, 960, 450])
    expect(of('bed-double')[0]).toMatchObject({ x: before.x + 100, y: before.y + 50 })
    expect(box('Living')).toEqual([-30, 0, 500, 400])
  })
})

describe('doors and windows', () => {
  beforeEach(home)

  it('go in the wall two rooms share, opening into the one asked for', async () => {
    for (const into of ['Living', 'Bedroom']) {
      await ask('place_items', { items: [{ type: 'door', width: 90, place: { between: ['Living', 'Bedroom'], at: 100, opens_into: into } }] })
      const d = of('door')[0]
      expect(pose(d)).toMatchObject({ x: 505, y: 100 })
      expect(await ask('get_plan', {})).toContain(`door ${d.id} at 100 (90 wide, opens into "${into}")`)
      await ask('remove', { ids: [d.id] })
    }
  })

  it('are hinged at the end asked for', async () => {
    await ask('place_items', { items: [{ type: 'door', place: { between: ['Living', 'Bedroom'], hinge: 'north' } }, { type: 'door', place: { room: 'Living', wall: 'west', hinge: 'north' } }] })
    // (A door's hinges are on its left as it's drawn: on the right, flipped.)
    for (const d of of('door')) {
      const p = pose(d)
      const a = (p.rotation * Math.PI) / 180
      const hinge = p.y + Math.sin(a) * (d.width / 2) * (d.flipX ? 1 : -1)
      expect(hinge).toBeLessThan(p.y)
    }
  })

  it('stay clear of one another, and say where there’s room', async () => {
    await ask('place_items', { items: [{ type: 'window', width: 200, place: { room: 'Living', wall: 'north' } }] })
    await expect(ask('place_items', { items: [{ type: 'door', width: 90, place: { room: 'Living', wall: 'north', at: 200 } }] })).rejects.toThrow('0–150, 350–500')
    // With nowhere said, it goes where there's room.
    await ask('place_items', { items: [{ type: 'door', width: 90, place: { room: 'Living', wall: 'north' } }] })
    expect(pose(of('door')[0]).x).toBe(75)
  })

  it('a window goes in an outside wall, and a curtain on it, a little wider', async () => {
    await ask('place_items', { items: [{ type: 'window', width: 160, place: { room: 'Bedroom' } }, { type: 'curtain', place: { room: 'Bedroom' } }] })
    // (Of the bedroom's four walls, the east one's the longest that's outside.)
    expect(pose(of('window')[0])).toMatchObject({ x: 865, y: 200 })
    const c = of('curtain')[0]
    expect(c.width).toBe(200)
    expect(c.y).toBe(200)
    expect(c.x).toBeLessThan(860)
    expect(c.x).toBeGreaterThan(840)
  })
})

describe('furniture', () => {
  beforeEach(home)

  it('stands against walls, back to them, where along them it’s asked', async () => {
    await ask('place_items', {
      items: [
        { type: 'sofa', width: 220, depth: 90, place: { room: 'Living', wall: 'south', at: 'west' } },
        { type: 'bookshelf', width: 100, depth: 30, place: { room: 'Living', wall: 'east', at: 150, gap: 5 } },
      ],
    })
    expect(of('sofa')[0]).toMatchObject({ x: 110, y: 355, rotation: 180 })
    expect(of('bookshelf')[0]).toMatchObject({ x: 480, y: 150, rotation: 90 })
  })

  it('goes beside and over other things placed with it', async () => {
    await ask('place_items', {
      items: [
        { type: 'bed-double', ref: 'bed', width: 160, depth: 200, place: { room: 'Bedroom', wall: 'east' } },
        { type: 'nightstand', width: 45, depth: 40, place: { beside: 'bed', side: 'left' } },
        { type: 'nightstand', width: 45, depth: 40, place: { beside: 'bed', side: 'south', gap: 5 } },
      ],
    })
    // Its back to the east, the bed's own left is to the north; their backs are in line with its back.
    expect(of('bed-double')[0]).toMatchObject({ x: 760, y: 200, rotation: 90 })
    expect(of('nightstand').map((n) => [n.x, n.y, n.rotation])).toEqual([
      [840, 97.5, 90],
      [840, 307.5, 90],
    ])
  })

  it('chairs face the table they’re put at', async () => {
    await ask('place_items', {
      items: [
        { type: 'dining-table', ref: 'table', width: 160, depth: 90, place: { x: 250, y: 200 } },
        { type: 'chair', place: { beside: 'table', side: 'north' } },
        { type: 'chair', place: { beside: 'table', side: 'east' } },
      ],
    })
    // North of it, facing south (unturned); east of it, facing west.
    expect(of('chair').map((c) => c.rotation)).toEqual([0, 90])
    expect(of('chair')[0].y).toBeLessThan(155)
    expect(await ask('check_plan', {})).not.toContain('chair')
  })

  it('goes into a corner, turned the way that corner is', async () => {
    for (const [corner, flipX] of [['northwest', false], ['northeast', true]] as const) {
      await ask('place_items', { items: [{ type: 'sofa-corner', width: 260, depth: 200, place: { room: 'Living', corner } }] })
      const s = of('sofa-corner')[0]
      expect(s).toMatchObject({ x: corner === 'northwest' ? 130 : 370, y: 100, rotation: 0, flipX })
      await ask('remove', { ids: [s.id] })
    }
  })

  it('finds a place by itself, in nothing’s way', async () => {
    await ask('place_items', { items: [{ type: 'door', place: { between: ['Bedroom', 'Bath'] } }, { type: 'window', place: { room: 'Bath', wall: 'south' } }] })
    const said = await ask('place_items', { items: ['toilet', 'bath-vanity', 'shower'].map((type) => ({ type, place: { room: 'Bath' } })) })
    expect(said).not.toContain('To put right')
    expect(said).not.toContain('NOT done')
  })

  it('in the way of something is said', async () => {
    // (Not said: into the bedroom, not out into the living room, whichever's named first.)
    for (const between of [['Living', 'Bedroom'], ['Bedroom', 'Living']]) {
      await ask('place_items', { items: [{ type: 'door', place: { between } }] })
      expect(await ask('get_plan', {})).toContain('opens into "Bedroom"')
      await ask('undo', {})
    }
    await ask('place_items', { items: [{ type: 'door', place: { between: ['Living', 'Bedroom'], at: 200, opens_into: 'Living' } }] })
    const said = await ask('place_items', {
      items: [
        { type: 'wardrobe', place: { x: 470, y: 200, facing: 'west' } },
        { type: 'armchair', place: { x: 460, y: 210 } },
        { type: 'plant', place: { x: -20, y: 100 } },
      ],
    })
    const [wardrobe, chair, plant, door] = ['wardrobe', 'armchair', 'plant', 'door'].map((x) => `${x} ${of(x)[0].id}`)
    expect(said).toContain(`${wardrobe} is in the way of ${door}`)
    expect(said).toMatch(new RegExp(`(${wardrobe} overlaps ${chair}|${chair} overlaps ${wardrobe})`))
    expect(said).toContain(`${plant} isn't all inside a room`)
  })

  it('spots go in a grid, half the space between them from the walls, and a switch wires them', async () => {
    await ask('place_items', {
      items: [
        { type: 'spot', ref: 'spots', grid: { columns: 2, rows: 2 }, place: { room: 'Living' } },
        { type: 'switch', options: { controls: ['spots'] }, place: { room: 'Living', wall: 'west', at: 50 } },
      ],
    })
    expect(of('spot').map((s) => [s.x, s.y])).toEqual([[125, 100], [375, 100], [125, 300], [375, 300]])
    expect(of('switch')[0].controls).toEqual(of('spot').map((s) => s.id))
    expect(of('switch')[0].label).toContain('Living')
  })

  it('is changed: moved, turned, resized, its options set and put back', async () => {
    await ask('place_items', { items: [{ type: 'wardrobe', width: 200, depth: 60, place: { room: 'Bedroom', wall: 'north', at: 'west' } }] })
    const id = of('wardrobe')[0].id
    await ask('edit_items', { changes: [{ id, width: 180, options: { doors: 'sliding', glass: true }, place: { room: 'Bedroom', wall: 'south', at: 'east' } }] })
    expect(of('wardrobe')[0]).toMatchObject({ width: 180, x: 770, y: 370, rotation: 180, doors: 'sliding', glass: true })
    await ask('edit_items', { changes: [{ id, turn: 90, options: { doors: null } }] })
    expect(of('wardrobe')[0].rotation).toBe(270)
    expect(of('wardrobe')[0]).not.toHaveProperty('doors')
  })

  it('is a window with a fan in it, of either kind', async () => {
    const options = { fan: 'left', fanOf: { kind: 'square', size: 15 }, divided: { rail: 35, upper: 'fixed' } }
    await ask('place_items', { items: [{ type: 'window', width: 70, height: 70, options, place: { room: 'Bath', wall: 'north' } }] })
    const { id } = of('window')[0]
    expect(of('window')[0]).toMatchObject(options)
    // As usual, it's left out; and it goes with its fan.
    await ask('edit_items', { changes: [{ id, options: { fanOf: { kind: 'round' } } }] })
    expect(of('window')[0]).not.toHaveProperty('fanOf')
    await ask('edit_items', { changes: [{ id, options: { fanOf: { size: 30 } } }] })
    expect(of('window')[0]).toMatchObject({ fanOf: { size: 30 } })
    await ask('edit_items', { changes: [{ id, options: { fanOf: { kind: 'square' } } }] })
    await ask('edit_items', { changes: [{ id, options: { fan: null } }] })
    expect(of('window')[0]).not.toHaveProperty('fanOf')
    await expect(ask('edit_items', { changes: [{ id, options: { fanOf: { kind: 'square' } } }] })).rejects.toThrow('it has no fan')
  })

  it('is a window with plaster round it outside', async () => {
    await ask('place_items', { items: [{ type: 'window', options: { surround: { width: 30, fluted: true } }, place: { room: 'Living', wall: 'west' } }] })
    const { id } = of('window')[0]
    expect(of('window')[0].surround).toEqual({ width: 30, fluted: true })
    await ask('edit_items', { changes: [{ id, options: { surround: { width: 20, fluted: false, cornice: false } } }] })
    expect(of('window')[0].surround).toEqual({ cornice: false })
    await ask('edit_items', { changes: [{ id, options: { surround: null } }] })
    expect(of('window')[0]).not.toHaveProperty('surround')
  })

  it('is a door with a metal strip over the joint, as wide as it’s asked for', async () => {
    await ask('place_items', { items: [{ type: 'door', options: { threshold: { kind: 'cover', metal: 'brass', width: 1.4 } }, place: { between: ['Living', 'Bedroom'] } }] })
    const { id } = of('door')[0]
    expect(of('door')[0].threshold).toEqual({ kind: 'cover', metal: 'brass', width: 1.4 })
    expect(await ask('measure', {})).toContain('brass, over the tiles, 1.4 cm wide: 0.9 m in 1')
    // As usual, it's left out; and the other kinds have none.
    await ask('edit_items', { changes: [{ id, options: { threshold: { kind: 'cover', metal: 'brass', width: 4 } } }] })
    expect(of('door')[0].threshold).toStrictEqual({ kind: 'cover', metal: 'brass' })
    await expect(ask('edit_items', { changes: [{ id, options: { threshold: { kind: 'strip', width: 2.5 } } }] })).rejects.toThrow('only a strip over the tiles')
  })

  it('is a TV unit and a display cabinet in the doors’ oak', async () => {
    const oak = 'wood:#c19a6b'
    const said = await ask('describe_item', { type: 'tv-stand' })
    expect(said).toContain('- joinery: what it’s made of')
    expect(said).toContain('Materials, wood: ')
    expect(said).toContain('Materials, stone: ')
    // (A cornice isn't of stone.)
    expect(await ask('describe_item', { type: 'display-cabinet' })).not.toContain('Materials, stone: ')
    await ask('place_items', {
      items: [
        { type: 'tv-stand', width: 300, options: { joinery: { body: oak, front: { look: 'panels', stuff: oak } } }, place: { room: 'Living', wall: 'north' } },
        { type: 'display-cabinet', place: { room: 'Living', wall: 'south' } },
      ],
    })
    // (Its fronts are like its body, so that's all there is to say.)
    expect(of('tv-stand')[0].joinery).toEqual({ body: oak })
    const { id } = of('display-cabinet')[0]
    await ask('edit_items', { changes: [{ id, options: { joinery: { body: 'wood:#C19A6B', front: { look: 'fine', stuff: 'wood:Walnut' }, handle: 'bar', metal: 'black' } } }] })
    expect(of('display-cabinet')[0].joinery).toEqual({ body: oak, front: { look: 'fine', stuff: 'wood:#6a4a32' }, handle: 'bar', metal: 'black' })
    await expect(ask('edit_items', { changes: [{ id, options: { joinery: { top: 'stone:galala' } } }] })).rejects.toThrow('joinery: top')
    await expect(ask('edit_items', { changes: [{ id, options: { joinery: { base: 'legs' } } }] })).rejects.toThrow('base')
    await ask('edit_items', { changes: [{ id, options: { joinery: null } }] })
    expect(of('display-cabinet')[0]).not.toHaveProperty('joinery')
  })

  it('is trimmed in champagne or rose gold, as strips and skirting are', async () => {
    await ask('place_items', { items: [{ type: 'door', options: { threshold: { kind: 'strip', metal: 'champagne' } }, place: { between: ['Living', 'Bedroom'] } }] })
    expect(of('door')[0].threshold).toEqual({ kind: 'strip', metal: 'champagne' })
    await ask('edit_rooms', { changes: [{ room: 'Living', skirting: { of: 'metal', which: 'rose-gold' } }] })
    expect(room('Living').skirting).toEqual({ of: 'metal', metal: 'rose-gold' })
  })

  it('with a wrong option isn’t placed, and why is said', async () => {
    await expect(ask('place_items', { items: [{ type: 'sofa', options: { doors: 'sliding' }, place: { room: 'Living' } }] })).rejects.toThrow('sofa has no option "doors"')
    await expect(ask('place_items', { items: [{ type: 'toilet', options: { mount: 'ceiling' }, place: { room: 'Bath' } }] })).rejects.toThrow('"floor" | "wall" | "back"')
    await expect(ask('place_items', { items: [{ type: 'sofabed', place: { room: 'Bath' } }] })).rejects.toThrow(Trouble)
    expect(floor().symbols).toHaveLength(0)
    expect(useEditor.getState().past).toHaveLength(1)
  })
})

describe('what an agent may do', () => {
  it('leaves what the user changed themselves', async () => {
    await home()
    useEditor.getState().commit((d) => void d.floors[0].rooms.push(newRoom(d.floors[0], rectPoints(2000, 0, 300, 300), 10)))
    await expect(ask('undo', {})).rejects.toThrow('wasn’t yours')
    expect(floor().rooms).toHaveLength(4)
  })

  it('keeps to the plan it was let into, and those it makes', async () => {
    const other = newProject('Private')
    useEditor.getState().loadProject(other)
    await expect(ask('get_plan', {})).rejects.toThrow('another plan')
    await expect(ask('add_rooms', { rooms: [{ name: 'A', width: 300, length: 300 }] })).rejects.toThrow('another plan')
    await expect(ask('new_plan', { start: 'copy' })).rejects.toThrow('another plan')
    await ask('new_plan', { name: 'Mine', start: 'studio' })
    expect(await ask('get_plan', {})).toContain('Plan "Mine"')
  })

  it('changes nothing in a plan shared to view only', async () => {
    const p = { ...newProject('Shared'), access: { owner: 'x', role: 'viewer' as const } }
    allowed.add(p.id)
    useEditor.getState().loadProject(p)
    await expect(ask('add_rooms', { rooms: [{ name: 'A', width: 300, length: 300 }] })).rejects.toThrow('view only')
    expect(await ask('get_plan', {})).toContain('view only')
  })

  it('keeps what the user has picked', async () => {
    await home()
    const id = room('Living').id
    useEditor.getState().select({ kind: 'room', id })
    await ask('place_items', { items: [{ type: 'sofa', place: { room: 'Living' } }] })
    expect(useEditor.getState().selection).toEqual({ kind: 'room', id })
  })
})

describe('designing and measuring', () => {
  it('furnishes the rooms, as one step', async () => {
    await home()
    await ask('place_items', { items: [{ type: 'door', place: { between: ['Living', 'Bedroom'] } }, { type: 'door', place: { between: ['Bedroom', 'Bath'] } }, { type: 'door', place: { room: 'Living', wall: 'south' } }, { type: 'window', place: { room: 'Living', wall: 'north' } }, { type: 'window', place: { room: 'Bedroom', wall: 'north' } }] })
    const steps = useEditor.getState().past.length
    const said = await ask('design_rooms', { style: 'japandi' })
    expect(said).toContain('Living as a living')
    expect(of('bed-double').length + of('bed-single').length).toBeGreaterThan(0)
    expect(of('toilet')).toHaveLength(1)
    expect(useEditor.getState().past).toHaveLength(steps + 1)
  })

  it('measures a plain room', async () => {
    useEditor.getState().commit((d) => void (d.floors[0].height = 250))
    await ask('add_rooms', { rooms: [{ name: 'Plain', width: 300, length: 200 }] })
    expect(await ask('measure', {})).toContain('"Plain": area 6.0 m²; to finish: floor 6.0 m², walls 25.0 m², ceiling 6.0 m²')
  })

  it('adds, renames and removes floors', async () => {
    await home()
    await ask('floors', { action: 'add', name: 'Upstairs', height: 270 })
    expect(floor()).toMatchObject({ name: 'Upstairs', height: 270, rooms: [] })
    await ask('add_rooms', { rooms: [{ name: 'Loft', width: 300, length: 300 }] })
    expect(await ask('get_plan', { floor: useEditor.getState().project.floors[0].name })).toContain('"Living"')
    await ask('floors', { action: 'remove' })
    expect(useEditor.getState().project.floors).toHaveLength(1)
    await expect(ask('floors', { action: 'remove' })).rejects.toThrow('only floor')
  })
})

describe('the library, for an agent', () => {
  it('is found by words, and every kind can be described', async () => {
    expect(await ask('search_library', { query: 'corner sofa' })).toContain('- sofa-corner:')
    expect(await ask('search_library', { query: 'ceiling light' })).toContain('- spot:')
    for (const d of SYMBOLS) if (!d.ceilingStyle) expect(await ask('describe_item', { type: d.type })).toContain(d.name)
    // What it can be made of, where that's asked for; and not elsewhere.
    const wood = 'Materials, wood: '
    expect(await ask('describe_item', { type: 'wall-panel' })).toContain(wood)
    expect(await ask('describe_item', { type: 'chair' })).not.toContain(wood)
  })

  it('puts everything it has somewhere', async () => {
    await ask('add_rooms', { rooms: [{ name: 'Hall', width: 1200, length: 1000 }] })
    const failed: string[] = []
    for (const d of SYMBOLS) {
      if (d.ceilingStyle) continue
      const place = d.wall && !d.type.startsWith('window') ? { room: 'Hall', wall: 'north' as const } : d.type === 'curtain' || d.type === 'blind' ? { room: 'Hall', wall: 'east' as const } : { room: 'Hall' }
      await ask('place_items', { items: [{ type: d.type, place }] }).then(
        (said) => said.includes('To put right') && failed.push(said),
        (e: Error) => failed.push(`${d.type}: ${e.message}`),
      )
      await ask('remove', { ids: floor().symbols.map((s) => s.id) })
    }
    expect(failed).toEqual([])
  })

  it('puts a pull-out as narrow as they come beside a dishwasher', async () => {
    await home()
    await ask('place_items', {
      items: [
        { type: 'dishwasher', place: { room: 'Living', wall: 'north', at: 200 } },
        { type: 'counter', width: 19, options: { pullOut: true }, place: { room: 'Living', wall: 'north', at: 160.5 } },
        { type: 'pull-out', place: { room: 'Living', wall: 'north', at: 240 } },
      ],
    })
    expect(of('counter').map((s) => [s.width, s.pullOut])).toEqual([[19, true], [20, true]])
  })

  it('says what every option can be, and each kind’s options are its own', () => {
    for (const d of SYMBOLS) {
      if (d.ceilingStyle || d.preset) continue
      for (const [k, v] of Object.entries(optionGuide(d.type))) expect(v, `${d.type} ${k}`).not.toMatch(/undefined|\. $/)
    }
    expect(optionsOf('sofa')).toEqual(expect.arrayContaining(['flipX', 'label']))
    expect(optionsOf('sofa')).not.toContain('basin')
    const s = { type: 'spot', width: 9, depth: 9 } as PlanSymbol
    expect(choose(s, { spot: { hole: 40 } })[0]).toContain('spot:')
    // A water heater's litres are its kind's: what a tank holds, or what a gas one heats a minute.
    const heater = newSymbol('water-heater', 0, 0)
    expect(() => choose(heater, { litres: 10 })).toThrow('30, 40, 50, 60, 80')
    expect(choose(heater, { flue: 'ceiling', litres: 13, style: 'gas' })).toEqual([])
    expect(heater).toMatchObject({ style: 'gas', flue: 'ceiling', width: 35, depth: 23, height: 66 })
    choose(heater, { style: null })
    expect(heater).toMatchObject({ width: 45, depth: 47, height: 57 })
    expect([heater.style, heater.flue]).toEqual([undefined, undefined])
    choose(heater, { style: 'gas', flue: 'right' })
    expect(heater.flue).toBe('right')
    choose(heater, { flue: 'wall' })
    expect(heater.flue).toBeUndefined()
    // Kitchen units': only where they fit, and what's usual is left out.
    const sink = { ...newSymbol('kitchen-sink', 0, 0), width: 90 }
    expect(choose(sink, { bowls: 2 })).toEqual([])
    expect(sink.bowls).toBe(2)
    choose(sink, { bowls: 1 })
    expect('bowls' in sink).toBe(false)
    expect(() => choose({ ...sink, width: 78 }, { bowls: 2 })).toThrow('78.5')
    const stove = newSymbol('stove', 0, 0)
    expect(choose(stove, { hob: 'gas', underHob: 'drawers' })).toEqual([])
    expect(stove).toMatchObject({ hob: 'gas', underHob: 'drawers' })
    choose(stove, { hob: 'electric', underHob: null })
    expect(['hob' in stove, 'underHob' in stove]).toEqual([false, false])
    expect(() => choose({ ...newSymbol('fridge', 0, 0), height: 150 }, { dispenser: true })).toThrow('160')
    const unit = newSymbol('counter', 0, 0)
    choose(unit, { pullOut: true })
    expect([unit.pullOut, unit.width]).toEqual([true, 45])
    // A bed's padded sides go with that style, and the bed's as it was without it.
    const bed = newSymbol('bed-double', 0, 0)
    expect(() => choose({ ...bed }, { bed: { sides: { look: 'channels' } } })).toThrow('padded')
    expect(choose(bed, { bed: { sides: { look: 'channels', height: 35 }, frame: 'fabric:Navy' }, style: 'padded' })).toEqual([])
    expect(bed).toMatchObject({ style: 'padded', width: 176, depth: 218, bed: { sides: { look: 'channels', height: 35 }, frame: 'fabric:#2c3a55' } })
    choose(bed, { bed: { sides: { look: 'plain' } } })
    expect(bed.bed).toEqual({})
    choose(bed, { style: null })
    expect(bed).toMatchObject({ width: 160, depth: 200 })
    expect(bed.style).toBeUndefined()
  })

  it('has tools any agent’s app can read', () => {
    const tools = toolList()
    expect(tools).toHaveLength(17)
    for (const t of tools) {
      expect(t.name).toMatch(/^[a-z_]{1,64}$/)
      expect(t.inputSchema.type).toBe('object')
      // (Some take no tuples, nor schemas that refer to each other.)
      expect(JSON.stringify(t.inputSchema)).not.toMatch(/\$ref|prefixItems/)
    }
  })
})
