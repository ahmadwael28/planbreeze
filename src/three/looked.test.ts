import { describe, expect, it } from 'vitest'
import { Looked } from './looked'

const floor = () => ({
  height: 250,
  rooms: [
    { id: 'a', name: 'Hall', points: [{ x: 0, y: 0 }, { x: 300, y: 0 }] },
    { id: 'b', name: 'Kitchen', points: [{ x: 300, y: 0 }, { x: 600, y: 0 }] },
  ],
  symbols: [
    { id: '1', type: 'door', width: 90, frame: '#ffffff', wall: { roomId: 'a' } },
    { id: '2', type: 'sofa', width: 200, frame: '#000000', wall: undefined },
  ],
})

describe('what something was made from', () => {
  // As the walls are: how wide the doors are, and what room each is in.
  const doors = (f: ReturnType<typeof floor>) => f.symbols.filter((s) => s.type === 'door').map((s) => `${s.width} ${f.rooms.find((r) => r.id === s.wall?.roomId)?.points[1].x}`)

  it('reads just as the plan does', () => {
    const f = Object.freeze(floor())
    Object.freeze(f.rooms)
    Object.freeze(f.symbols)
    const l = new Looked(f, 3)
    expect(l.used).toBe(false)
    expect(doors(l.at)).toEqual(doors(f))
    expect(l.used).toBe(true)
    expect(l.at.rooms.length).toBe(2)
    expect([...l.at.rooms].map((r) => r.id)).toEqual(['a', 'b'])
    expect(l.at.rooms[0]).toBe(l.at.rooms[0])
    expect({ ...l.at.symbols[0] }).toEqual(f.symbols[0])
    expect(JSON.stringify(l.at)).toBe(JSON.stringify(f))
  })

  it('is the same while what was looked at is, whatever else changes', () => {
    const l = new Looked(floor(), 3)
    doors(l.at)
    const painted = floor()
    painted.symbols[0].frame = '#ff0000'
    painted.symbols[1].width = 180
    painted.rooms[1].name = 'Pantry'
    expect(l.same(painted)).toBe(true)
    // And of the next one, by what it was all along.
    const wider = floor()
    wider.symbols[0].width = 80
    expect(l.same(wider)).toBe(false)
  })

  it('is another when something looked at changes, comes or goes', () => {
    const change = (how: (f: ReturnType<typeof floor>) => void) => {
      const l = new Looked(floor(), 3)
      doors(l.at)
      const f = floor()
      how(f)
      return l.same(f)
    }
    expect(change(() => {})).toBe(true)
    expect(change((f) => (f.symbols[1].type = 'door'))).toBe(false)
    expect(change((f) => (f.rooms[0].points[1].x = 310))).toBe(false)
    expect(change((f) => (f.symbols[0].wall = { roomId: 'b' }))).toBe(false)
    expect(change((f) => f.symbols.push({ ...f.symbols[1], id: '3' }))).toBe(false)
    expect(change((f) => f.symbols.pop())).toBe(false)
    expect(change((f) => f.symbols.reverse())).toBe(false)
  })

  it('takes one that was copied whole', () => {
    const l = new Looked(floor(), 3)
    const copy = { ...l.at.symbols[1] }
    expect(copy.type).toBe('sofa')
    const f = floor()
    f.symbols[1].frame = '#ff0000'
    expect(l.same(f)).toBe(false)
  })
})
