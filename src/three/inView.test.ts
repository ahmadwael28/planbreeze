import { describe, expect, it } from 'vitest'
import { coneOf, filledBy, narrow, roomsInView, roomStoodIn } from './inView'
import type { Doorway } from './lamps'
import type { LitRoom } from './roomLight'

const room = (id: string, x: number, y: number, y0 = 0): LitRoom => ({ id, y0, y1: y0 + 250, points: [{ x, y }, { x: x + 400, y }, { x: x + 400, y: y + 400 }, { x, y: y + 400 }] })
const door = (a: string | null, b: string | null, x0: number, z0: number, x1: number, z1: number): Doorway => ({ rooms: [a, b], a: { x: x0, z: z0 }, b: { x: x1, z: z1 }, bottom: 0, top: 2.1 })

// Three rooms of 4 × 4 m in a row, A B C, with doors in the middle of the walls between them; D under B (its door's in the
// corner by C); and upstairs, E.
const rooms = [room('A', 0, 0), room('B', 400, 0), room('C', 800, 0), room('D', 400, 400), room('E', 0, 0, 300)]
const doors = [door('A', 'B', 4, 1.6, 4, 2.4), door('B', 'C', 8, 1.6, 8, 2.4), door('B', 'D', 7, 4, 7.8, 4)]
const see = (x: number, z: number, from: string, cone: Parameters<typeof roomsInView>[2] = null, ways = doors) => [...roomsInView({ x, z }, from, cone, ways, rooms)].filter((r) => r !== 'E').sort().join('')

describe('the rooms in view', () => {
  it('goes through doors in line with one another', () => {
    // From the middle of A's far wall, both doors are straight ahead.
    expect(see(0.5, 2, 'A')).toBe('ABC')
    // From nearer its corner, what's seen through the first door slants down to B's lower wall: from 0.8 across for 1 down
    // (1.2 m down in 1.5 m), it gets there at 2.5 + 3.8 / 0.8 = 7.25 m, in D's door; and C's is out of it.
    expect(see(2.5, 0.2, 'A')).toBe('ABD')
    // Nearer still (2 down for 1 across), at 3.4 + 3.8 / 2 = 5.3 m: short of it.
    expect(see(3.4, 0.2, 'A')).toBe('AB')
  })

  it('leaves out what is behind, and what is behind walls', () => {
    // Looking the other way, from A.
    expect(see(0.5, 2, 'A', [{ x: -1, z: 0.8 }, { x: -1, z: -0.8 }])).toBe('A')
    expect(see(10, 3.8, 'C')).toBe('BC')
  })

  it('sees all that is through a door it stands in', () => {
    expect(see(4.1, 2, 'B', [{ x: 1, z: -0.5 }, { x: 1, z: 0.5 }])).toContain('A')
  })

  it('looks out of one window and in at another', () => {
    const windows = [door('A', null, 1, 4, 3, 4), door('D', null, 4, 5, 4, 7)]
    // Down and to the right, out of A's window and in at D's.
    expect(see(1, 1, 'A', null, windows)).toBe('AD')
    expect(see(3.5, 1, 'A', null, windows)).toBe('A')
  })

  it('always counts other storeys', () => {
    expect(roomsInView({ x: 10, z: 2 }, 'C', null, [], rooms)).toContain('E')
  })
})

describe('cones', () => {
  it('keep what two have in common', () => {
    const eye = { x: 0, z: 0 }
    const cone = narrow(null, eye, { x: 1, z: -1 }, { x: 1, z: 1 })!
    expect(narrow(cone, eye, { x: 2, z: 0 }, { x: 2, z: 5 })).toEqual([{ x: 2, z: 0 }, { x: 1, z: 1 }])
    expect(narrow(cone, eye, { x: 1, z: 3 }, { x: -1, z: 3 })).toBeUndefined()
    // Behind.
    expect(narrow(cone, eye, { x: -3, z: -1 }, { x: -3, z: 1 })).toBeUndefined()
    // One that has all of it.
    expect(narrow(cone, eye, { x: 1, z: -4 }, { x: 1, z: 4 })).toEqual(cone)
  })

  it('are all round, looking down at the floor', () => {
    const level = [[1, 0.5, 1], [1, 0.5, -1], [1, -0.5, 1], [1, -0.5, -1]].map(([x, y, z]) => ({ x, y, z }))
    const [from, to] = coneOf(level)!
    expect([from.z, to.z]).toEqual([-1, 1])
    expect(coneOf([[0.2, -1, 1], [0.2, -1, -1], [-0.4, -1, 1], [-0.4, -1, -1]].map(([x, y, z]) => ({ x, y, z })))).toBeNull()
  })
})

describe('how much of a picture each room fills', () => {
  // Three looks: straight ahead, and as far to either side as ahead.
  const ways = [{ x: 1, z: -1 }, { x: 1, z: 0 }, { x: 1, z: 1 }]
  const fill = (x: number, z: number, from: string, across = ways, by = doors) => Object.fromEntries(filledBy({ x, z }, across, from, by))

  it('is by where looks end, through one door after another', () => {
    // From A's middle, only the middle one meets a door, and then the next one.
    expect(fill(2, 2, 'A')).toEqual({ A: expect.closeTo(2 / 3), C: expect.closeTo(1 / 3) })
    // From 0.3 m before the first door, all of them get through: one goes on, and the others end at B's walls (z = 0 and 4,
    // at x = 5.7: short of D's door).
    expect(fill(3.7, 2, 'A')).toEqual({ B: expect.closeTo(2 / 3), C: expect.closeTo(1 / 3) })
  })

  it('goes from one room to the next without a jump at the door', () => {
    expect(fill(3.99, 2, 'A')).toEqual(fill(4.01, 2, 'B'))
  })

  it('ends at a shut door', () => {
    const shut = [{ ...doors[0], leaves: [{ userData: { open: 0 } }] as unknown as Doorway['leaves'] }, ...doors.slice(1)]
    expect(fill(2, 2, 'A', ways, shut)).toEqual({ A: expect.closeTo(1) })
  })

  it('counts what is seen of outside as that', () => {
    expect(fill(2, 2, 'A', [{ x: 0, z: 1 }], [door('A', null, 1, 4, 3, 4)])).toEqual({ null: 1 })
  })
})

describe('the room stood in', () => {
  // Two rooms with a 20 cm wall between them (x from 400 to 420).
  const box = (id: string, x: number) => ({ id, points: [{ x, y: 0 }, { x: x + 400, y: 0 }, { x: x + 400, y: 400 }, { x, y: 400 }] })
  const flat = [box('hall', 0), box('bath', 420)]
  const stand = (x: number, last: string | null, y = 200) => roomStoodIn({ x, y }, flat, last)

  it('is never outside on the way through a door', () => {
    let at: string | null = 'hall'
    const seen: (string | null)[] = []
    for (let x = 380; x <= 440; x += 5) if ((at = stand(x, at)) !== seen.at(-1)) seen.push(at)
    expect(seen).toEqual(['hall', 'bath'])
    at = 'bath'
    seen.length = 0
    for (let x = 440; x >= 380; x -= 5) if ((at = stand(x, at)) !== seen.at(-1)) seen.push(at)
    expect(seen).toEqual(['bath', 'hall'])
  })

  it('is the nearer of the two, arriving in a doorway from elsewhere', () => {
    expect(stand(405, null)).toBe('hall')
    expect(stand(416, 'attic')).toBe('bath')
  })

  it('is none once out of the home, or beside it all along', () => {
    // Out by a door to the garden: 60 cm of doorway, and then it's outside.
    expect(stand(200, 'hall', 430)).toBe('hall')
    expect(stand(200, 'hall', 470)).toBe(null)
    // By its outer wall, near both rooms, but between neither.
    expect(stand(410, null, 425)).toBe(null)
  })
})
