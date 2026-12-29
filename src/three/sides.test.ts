import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { describe, expect, it } from 'vitest'
import { newFloor, newRoom, newSymbol, rectPoints } from '@/model/project'
import type { Floor, PlanSymbol, Room } from '@/model/types'
import { wayThrough } from './doorways'
import { Drawn, partsOf } from './drawn'
import type { Part } from './drawn'
import { poseDoor, symbolModel } from './furniture'
import { fanBuilt } from '@/model/fans'
import type { Materials } from './furniture'
import { middleOf, onSide, openingSides, roomFaced, sorted } from './sides'
import type { Sides } from './sides'

/** How big a stretch of a geometry's triangles is altogether, and the least and most of it along z. */
function measure(geo: THREE.BufferGeometry, from: number, to: number) {
  const p = geo.getAttribute('position')
  const [a, b, c] = [0, 1, 2].map(() => new THREE.Vector3())
  let area = 0
  let [lo, hi] = [Infinity, -Infinity]
  for (let i = from; i < to; i += 3) {
    ;[a, b, c].forEach((v, k) => {
      v.fromBufferAttribute(p, i + k)
      lo = Math.min(lo, v.z)
      hi = Math.max(hi, v.z)
    })
    area += b.sub(a).cross(c.sub(a)).length() / 2
  }
  return { area, lo, hi }
}
const box = (w: number, h: number, d: number, z = 0) => new THREE.BoxGeometry(w, h, d).toNonIndexed().translate(0, 0, z)
const Z: Sides['n'] = [0, 0, 1]

describe("a door's two sides", () => {
  it('of a frame are cut where the leaf shuts in it', () => {
    // 10 wide, 20 high, 12 deep (z −6 … 6), cut at 2: 4 deep in front, 8 behind.
    const { geo, front } = sorted(box(10, 20, 12), Z, 2)
    const all = geo.getAttribute('position').count
    const [f, b] = [measure(geo, 0, front), measure(geo, front, all)]
    // Its face, and round it: 2 × (10 + 20) = 60 for each cm deep.
    expect(f.area).toBeCloseTo(200 + 60 * 4)
    expect(b.area).toBeCloseTo(200 + 60 * 8)
    expect([f.lo, f.hi, b.lo, b.hi].map((v) => +v.toFixed(3))).toEqual([2, 6, -6, 2])
    // Cut through a triangle's side, its corners still have all they had (here, how far across the picture).
    expect(geo.getAttribute('uv').count).toBe(all)
  })

  it('of a leaf are its two faces, its outer edges all on the side it stands at', () => {
    const leaf = box(80, 200, 4, 3)
    const mid = middleOf([leaf], Z)
    expect(mid).toBeCloseTo(3)
    leaf.computeBoundingBox()
    const { geo, front } = sorted(leaf, Z, mid, 1, leaf.boundingBox!)
    const all = geo.getAttribute('position').count
    expect(all).toBe(36)
    expect(measure(geo, 0, front).area).toBeCloseTo(80 * 200 + 2 * (80 + 200) * 4)
    expect(measure(geo, front, all).area).toBeCloseTo(80 * 200)
    // A rail in it, with edges that aren't the leaf's: half of them each.
    const rail = sorted(box(60, 10, 4, 3), Z, mid, 1, leaf.boundingBox!)
    expect(measure(rail.geo, 0, rail.front).area).toBeCloseTo(60 * 10 + 2 * (60 + 10) * 2)
  })

  it('go by the way a thin pane faces, and by where a handle is', () => {
    // A pane of glass 0.8 thick, not quite in the middle; and a handle standing 6 off it, its back to the door.
    const pane = sorted(box(50, 100, 0.8, 1), Z, 0)
    expect(measure(pane.geo, pane.front, 36).hi).toBeCloseTo(0.6)
    expect(sorted(box(2, 2, 2, 6), Z, 0).front).toBe(36)
    expect(sorted(box(2, 2, 2, -6), Z, 0).front).toBe(0)
  })
})

/** Finishes with no pictures on them (drawing those takes a browser), one for each color. */
function plainMaterials() {
  const kept = new Map<string, THREE.Material>()
  const get = (key: string, look: THREE.MeshStandardMaterialParameters = {}) => kept.get(key) ?? kept.set(key, new THREE.MeshStandardMaterial(look)).get(key)!
  return { get: (color: string) => get(color, { color }), glass: () => get('glass', { transparent: true, opacity: 0.1 }) } as unknown as Materials
}
const room = (id: string, x: number, y: number, w: number, h: number): Room => ({ ...newRoom(newFloor('Ground'), rectPoints(x, y, w, h), 10), id })
/** Two rooms, one over the other, with a door between them in the wall at y 300 … 310; or, `out`, in the lower one's outer wall. */
function plan(type: string, more: Partial<PlanSymbol> = {}, out = false) {
  const floor: Floor = { ...newFloor('Ground'), rooms: [room('up', 0, 0, 400, 300), room('down', 0, 310, 400, 300)] }
  const door = { ...newSymbol(type, 200, 305), wall: { roomId: out ? 'down' : 'up', edge: 2, offset: 200 }, ...more }
  floor.symbols.push(door)
  const obj = symbolModel(door, plainMaterials(), false, 10, 270, true, floor.rooms, 270, floor.symbols)
  const way = wayThrough(door, floor, 0, obj)!
  obj.position.set(200, 0, out ? 615 : 305)
  obj.rotation.y = Math.PI
  obj.scale.set(door.flipX ? -1 : 1, 1, door.flipY ? -1 : 1)
  const world = new THREE.Group()
  world.scale.setScalar(0.01)
  world.add(obj)
  world.userData.doorways = [way]
  const pose = (open: number) => {
    obj.traverse((o) => {
      if (o.userData.door) poseDoor(o, open)
    })
    world.updateMatrixWorld(true)
  }
  return { world, door, way, pose }
}
/**
 * Which rooms what's seen of a door is lit by, looking at it from the room up the plan and from the one down it: straight
 * on, and at a slant from either side. (Round it there's the wall.)
 */
function seen({ world, door }: Pick<ReturnType<typeof plan>, 'world' | 'door'>, parts: Part[]) {
  const ray = new THREE.Raycaster()
  const [w, h] = [door.width / 100, door.height / 100]
  // (A hair over the door's edges, that are against it.)
  const wall: THREE.Object3D[] = [-1, 1].map((s) => new THREE.Mesh(new THREE.BoxGeometry(2.002, 4, 0.1).translate(2 + s * (1 + w / 2), 2, 3.05)))
  wall.push(new THREE.Mesh(new THREE.BoxGeometry(w, 1, 0.1).translate(2, h + 0.5, 3.05)))
  return [-1, 1].map((from) => {
    const rooms = new Set<string | null>()
    for (const slant of [-0.9, 0, 0.9]) {
      for (let x = 2 - w / 2 - 0.06; x <= 2 + w / 2 + 0.06; x += 0.043) {
        // (Not over the leaf, where there's a gap to see through.)
        for (const y of [0.05, 0.6, 1.01, 1.4, 1.97, h + 0.03]) {
          const way = new THREE.Vector3(slant, 0, -from).normalize()
          ray.set(new THREE.Vector3(x, y, 3.05).addScaledVector(way, -2), way)
          const hit = ray.intersectObjects([world, ...wall])[0]
          if (!hit || wall.includes(hit.object)) continue
          const at = hit.faceIndex! * 3
          rooms.add(parts.find((p) => p.mesh === hit.object && at >= p.start && at < p.start + p.count)!.room)
        }
      }
    }
    return [...rooms]
  })
}

const KINDS: [string, string, Partial<PlanSymbol>][] = [
  ['a hinged door', 'door', { style: 'panels' }],
  ['one opening the other way', 'door', { style: 'flush', flipY: true }],
  ['a mirrored one', 'door', { style: 'recessed', flipX: true }],
  ['a glazed one', 'door', { style: 'glazed' }],
  ['one flush to its frame', 'door', { style: 'flush-frame' }],
  ['one flush to the wall', 'door', { style: 'flush-wall' }],
  ['a double door', 'door-double', {}],
  ['a sliding door', 'door-sliding', {}],
  ['a barn door', 'door-barn', {}],
  ['a pocket door', 'door-pocket', {}],
  ['an aluminium door', 'door-alu', {}],
  ['a double aluminium one', 'door-alu-double', {}],
  ['a sliding aluminium one', 'door-alu-sliding', {}],
]

describe('the room each side of a door is lit by', () => {
  it.each(KINDS)('is the one it faces, for %s that is shut', (_, type, more) => {
    const p = plan(type, more)
    p.pose(0)
    // (Its frame, or the panel beside it, too.)
    expect(seen(p, partsOf(p.world, () => 'up'))).toEqual([['up'], ['down']])
  })

  it.each(KINDS.filter(([, type]) => /^door(-double|-alu|-alu-double)?$/.test(type)))('is the one it stands in, for %s that is open', (_, type, more) => {
    const { world, pose } = plan(type, more)
    pose(1)
    const into = more.flipY ? 'down' : 'up'
    // (By `faces`, not by where its hinge is.)
    expect(new Set(partsOf(world, () => 'elsewhere').filter((p) => p.moves).map((p) => p.room))).toEqual(new Set([into]))
  })

  it('is the one on the wall it slides over, for a barn door that is open', () => {
    const { world, pose } = plan('door-barn')
    pose(1)
    expect(new Set(partsOf(world, () => 'elsewhere').filter((p) => p.moves).map((p) => p.room))).toEqual(new Set(['up']))
  })

  it('is outside, on the outside of an outer door', () => {
    const { world, pose } = plan('door-alu', {}, true)
    pose(0)
    expect(new Set(partsOf(world, () => 'down').map((p) => p.room))).toEqual(new Set(['down', null]))
  })

  it('is left as it was for a door that is between no two rooms', () => {
    const { world, way, pose } = plan('door')
    pose(0)
    world.userData.doorways = []
    expect(way.rooms).toEqual(['up', 'down'])
    expect(new Set(partsOf(world, () => 'here').map((p) => p.room))).toEqual(new Set(['here']))
  })
})

describe('a door as it is drawn', () => {
  it('changes light as it is opened, and is drawn as one piece while it stands in one room', () => {
    const { world, pose } = plan('door')
    pose(0)
    const wears = new Map<THREE.Material, string | null>()
    const d = new Drawn(world, () => 'up', (m, r) => wears.set(m, r))
    const leaf = () =>
      d.casters
        .filter((o): o is THREE.Mesh => o instanceof THREE.Mesh && o.visible && d.parts.some((p) => p.moves && p.mesh.matrixWorld === o.matrixWorld))
        .map((m) => ({ room: wears.get(m.material as THREE.Material), corners: m.geometry.drawRange.count }))
    const shut = leaf()
    expect(new Set(shut.map((x) => x.room))).toEqual(new Set(['up', 'down']))
    const corners = shut.reduce((n, x) => n + x.corners, 0)
    // Nothing's another while it hasn't moved.
    expect(d.face()).toBe(false)

    pose(1)
    expect(d.face()).toBe(true)
    const open = leaf()
    expect(new Set(open.map((x) => x.room))).toEqual(new Set(['up']))
    expect(open.length).toBe(shut.length / 2)
    // All of it's still drawn.
    expect(open.reduce((n, x) => n + x.corners, 0)).toBe(corners)

    pose(0)
    d.refresh()
    expect(d.face()).toBe(true)
    expect(leaf()).toEqual(shut)
  })
})

describe('a window that opens', () => {
  const sashes = (more: Partial<PlanSymbol>) => {
    const win = { ...newSymbol('window', 0, 0), id: 'w', width: 120, height: 120, ...more }
    const obj = symbolModel(win, plainMaterials(), false, 10, 270, true, [], 270, [win])
    const doors: THREE.Object3D[] = []
    obj.traverse((o) => void (o.userData.door && doors.push(o)))
    // Where each reaches, shut and open.
    const box = (o: THREE.Object3D, open: number) => {
      poseDoor(o, open)
      obj.updateMatrixWorld(true)
      return new THREE.Box3().setFromObject(o, true)
    }
    return doors.map((o) => ({ shut: box(o, 0), open: box(o, 1) }))
  }

  it('turns its sashes out of the room, clear of what hangs in front of it', () => {
    const two = sashes({})
    expect(two).toHaveLength(2)
    for (const { shut, open } of two) {
      // (The room's on the front of it, z over 0. Shut, a handle sticks out there.)
      expect(shut.max.z).toBeLessThan(10)
      expect(open.max.z).toBeLessThan(10)
      // About 50 cm wide, turned nearly square to the wall.
      expect(open.min.z).toBeLessThan(-40)
      expect(open.max.x - open.min.x).toBeLessThan(20)
    }
  })

  it('keeps the pane with a fan in it still, the other opening beside it', () => {
    // Hinged, 80 wide, the fan in its right pane: only the left one turns.
    const [one, ...rest] = sashes({ width: 80, fan: 'right' })
    expect(rest).toHaveLength(0)
    expect(one.shut.max.x).toBeLessThan(2)
    expect(one.open.min.z).toBeLessThan(-25)
    // Sliding, the one that runs is the one without it, to the right, up to the fan: its glass is from 2.2 − 4.4 + 4.4 =
    // 2.2 to 55.5 − 4.4 = 51.1, and its 29 ring 4 from the end of that, so from 18.1. The sash stops half a cm before it.
    const [run, ...more] = sashes({ fan: 'right', doors: 'sliding' })
    expect(more).toHaveLength(0)
    expect([run.shut.max.x, run.open.max.x]).toEqual([expect.closeTo(2.2), expect.closeTo(17.6)])
    // Too narrow for two: nothing opens.
    expect(sashes({ width: 40, fan: 'left' })).toHaveLength(0)
  })

  it('tilts the lower sash of a divided one into the room, and turns the pane beside the fan out of it', () => {
    // 70 × 70 with its rail half way up: the sash under it, and the pane over it on the right.
    const [low, up, ...rest] = sashes({ width: 70, height: 70, fan: 'left', divided: {} })
    expect(rest).toHaveLength(0)
    // The sash: 58 wide, from 6 to 33 up. Its top comes 27 × sin 15° = 6.99 into the room (and its handle, 1.6 out of it).
    expect([low.shut.min.x, low.shut.max.x, low.shut.min.y, low.shut.max.y].map(Math.round)).toEqual([-29, 29, 6, 33])
    expect(low.open.max.z).toBeGreaterThan(3.25 + 6.99 - 0.1)
    expect(low.open.max.z).toBeLessThan(3.25 + 6.99 + 1.7)
    // Its foot stays in the frame, and it's still under the rail.
    expect(low.open.min.y).toBeGreaterThan(5.9)
    expect(low.open.min.z).toBeGreaterThan(-3.5)
    expect(low.open.max.y).toBeLessThan(33.5)
    // The pane: 27 wide, turned out by 80°.
    expect([up.shut.min.x, up.shut.max.x, up.shut.min.y, up.shut.max.y].map(Math.round)).toEqual([2, 29, 37, 64])
    expect(up.open.min.z).toBeLessThan(-25)
    expect(up.open.max.z).toBeLessThan(5)
    // Fixed, only the pane opens.
    expect(sashes({ width: 70, height: 70, fan: 'left', divided: { lower: 'fixed' } })).toHaveLength(1)
  })

  it('opens only the sash under the rail where what’s over it is fixed', () => {
    const eighty = { width: 70, height: 80, divided: { rail: 35, upper: 'fixed' as const } }
    const [low, ...rest] = sashes(eighty)
    expect(rest).toHaveLength(0)
    expect([low.shut.min.y, low.shut.max.y].map(Math.round)).toEqual([6, 33])
    expect(sashes({ ...eighty, fan: 'left' })).toHaveLength(1)
    expect(sashes({ ...eighty, divided: { rail: 35, upper: 'fixed', lower: 'fixed' } })).toHaveLength(0)
  })

  it('swings out the flaps of a square fan as it opens, on one that does', () => {
    // 70 × 70, the fan's body 19 from 13.5 … and its back 4.1 out from the middle of the wall.
    const [low, ...flaps] = sashes({ width: 70, height: 70, fan: 'left', fanOf: { kind: 'square' }, divided: { upper: 'fixed' } })
    expect(low.shut.max.y).toBeLessThan(33.1)
    expect(flaps).toHaveLength(3)
    for (const { shut, open } of flaps) {
      expect(shut.max.z).toBeCloseTo(-4.1)
      expect(shut.min.z).toBeGreaterThan(-5)
      // Each about 6 high: out by 6 × sin 40° ≈ 4 at its foot, and not into the room.
      expect(open.min.z).toBeLessThan(-7.5)
      expect(open.max.z).toBeLessThan(-3.5)
      expect(shut.max.x - shut.min.x).toBeCloseTo(18.4)
    }
    // Nothing opens, so they stay shut.
    expect(sashes({ width: 70, height: 70, fan: 'left', fanOf: { kind: 'square' }, divided: { upper: 'fixed', lower: 'fixed' } })).toHaveLength(0)
  })

  it('has its fans as big and as deep as the model says, each part on its side of the window', () => {
    for (const fanOf of [undefined, { kind: 'square' as const }]) {
      const win = { ...newSymbol('window', 0, 0), id: 'w', width: 100, height: 100, fan: 'left' as const, fanOf }
      const obj = symbolModel(win, plainMaterials(), false, 10, 270, true, [], 270, [win])
      const doors: THREE.Object3D[] = []
      obj.traverse((o) => void (o.userData.door && doors.push(o)))
      for (const o of doors) poseDoor(o, 0)
      obj.updateMatrixWorld(true)
      const parts: THREE.Mesh[] = []
      obj.traverse((o) => void (o instanceof THREE.Mesh && o.userData.shared && parts.push(o)))
      expect(parts.length).toBeGreaterThan(6)
      const all = new THREE.Box3()
      for (const m of parts) {
        const b = new THREE.Box3().setFromObject(m, true)
        all.union(b)
        // What faces out is outside the glass, or behind the face.
        if (m.userData.shared < 0) expect(b.max.z).toBeLessThan(2.5)
        expect((m.userData.sides as Sides).front).toBe(m.userData.shared > 0 ? m.geometry.index?.count ?? m.geometry.getAttribute('position').count : 0)
        // Its faces turn the way its corners do.
        const [p, n, ix] = [m.geometry.getAttribute('position'), m.geometry.getAttribute('normal'), m.geometry.index]
        const at = (i: number) => new THREE.Vector3().fromBufferAttribute(p, ix ? ix.getX(i) : i)
        let wrong = 0
        const count = ix?.count ?? p.count
        for (let i = 0; i < count; i += 3) {
          const face = at(i + 1).sub(at(i)).cross(at(i + 2).sub(at(i)))
          if (face.length() > 1e-3 && face.normalize().dot(new THREE.Vector3().fromBufferAttribute(n, ix ? ix.getX(i) : i)) < -0.2) wrong++
        }
        expect(wrong / (count / 3)).toBeLessThan(0.02)
      }
      const fan = fanBuilt(win)!
      expect([all.min.x, all.max.x, all.max.y]).toEqual([fan.x - fan.across / 2, fan.x + fan.across / 2, fan.y + fan.across / 2].map((v) => expect.closeTo(v, 1)))
      // (Its screws, its guard and its flaps stand a little further.)
      expect(Math.abs(all.max.z - fan.inside)).toBeLessThan(0.3)
      expect(Math.abs(all.min.z - fan.outside)).toBeLessThan(0.8)
    }
  })

  it('slides the one in front over the other, within its frame', () => {
    const [one, ...rest] = sashes({ doors: 'sliding' })
    expect(rest).toHaveLength(0)
    expect(one.shut.min.x).toBeGreaterThan(-10)
    expect(one.open.min.x).toBeGreaterThan(-60)
    expect(one.open.max.x).toBeLessThan(10)
    expect(one.open.max.z).toBeCloseTo(one.shut.max.z)
  })
})

describe('what is added to a side', () => {
  it('is all on it', () => {
    const { way } = plan('door')
    const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1))
    onSide(m, 1, { n: [0, 0, 1], at: [0, 0, 0], fixed: true })
    expect((m.userData.sides as Sides).front).toBe(36)
    onSide(m, -1, { n: [0, 0, 1], at: [0, 0, 0], fixed: true })
    expect((m.userData.sides as Sides).front).toBe(0)
    // Its front toward the door's own room (up the plan), as the door's turned.
    const turned = new THREE.Matrix4().makeRotationY(Math.PI).setPosition(2, 0, 3.05)
    expect(roomFaced(way, m.userData.sides as Sides, 1, turned)).toBe('up')
    expect(roomFaced(way, m.userData.sides as Sides, -1, turned)).toBe('down')
  })
})

describe("the wall's faces round a door", () => {
  // Two stretches of wall 10 thick (z −5 … 5) and 250 high, 80 apart, and what's over the door between them, from 210 up.
  const piece = (x0: number, x1: number, y0: number, y1: number) => new THREE.BoxGeometry(x1 - x0, y1 - y0, 10).toNonIndexed().translate((x0 + x1) / 2, (y0 + y1) / 2, 0)
  const wall = () => mergeGeometries([piece(-140, -40, 0, 250), piece(40, 140, 0, 250), piece(-40, 40, 210, 250)])!
  const door = { x: 0, z: 0, n: [0, 1] as [number, number], width: 80, bottom: 0, top: 210, deep: 6 }
  const size = (g: THREE.BufferGeometry) => measure(g, 0, g.getAttribute('position').count)

  it('are parted where it shuts, and the rest of the wall is left', () => {
    const all = size(wall()).area
    const cut = openingSides(wall(), { ...door, plane: 1 })!
    // Its two ends, as high as the wall (and those of what's over the door, against them), and under what's over it: for each cm deep.
    const each = 2 * 250 + 2 * 40 + 80
    expect(size(cut.round[0]).area).toBeCloseTo(each * 4)
    expect(size(cut.round[1]).area).toBeCloseTo(each * 6)
    expect(size(cut.rest).area).toBeCloseTo(all - each * 10)
  })

  it('are all on the other side of one that slides along the wall', () => {
    const { round } = openingSides(wall(), { ...door, plane: 6 })!
    expect(round.map((g) => g.getAttribute('position').count > 0)).toEqual([false, true])
  })

  it('are left alone in a wall with no door', () => {
    expect(openingSides(wall(), { ...door, x: 90, width: 60, plane: 0 })).toBeNull()
  })
})

describe('the door of a shower with its corner cut off', () => {
  /** 120 × 90 with 60 cut off each way: across the cut from (0, 45) to (60, −15), x + z = 45 on it. How far out of it a corner is. */
  const beyond = (p: THREE.Vector3) => (p.x + p.z - 45) * Math.SQRT1_2
  function door(more: Partial<PlanSymbol> = {}) {
    const sym = { ...newSymbol('shower-neo', 0, 0), id: 's', width: 120, cut: { width: 60, depth: 60 }, ...more }
    const obj = symbolModel(sym, plainMaterials(), false, 0, 270, true, [], 270, [sym])
    const doors: THREE.Object3D[] = []
    obj.traverse((o) => void (o.userData.door && doors.push(o)))
    const corners = (open: number) => {
      const out: THREE.Vector3[] = []
      for (const o of doors) poseDoor(o, open)
      obj.updateMatrixWorld(true)
      for (const o of doors)
        o.traverse((m) => {
          if (!(m instanceof THREE.Mesh)) return
          const p = m.geometry.getAttribute('position')
          for (let i = 0; i < p.count; i++) out.push(new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld))
        })
      return out
    }
    return { doors, shut: corners(0), open: corners(1) }
  }

  it('fills the cut, and swings out of the shower', () => {
    for (const hingeFar of [undefined, true]) {
      const { doors, shut, open } = door({ hingeFar })
      expect(doors).toHaveLength(1)
      // Shut, along the cut, its pull 3 or so out of it; open, most of its 84 out at 80°, and none of it far inside.
      for (const p of shut) expect(Math.abs(beyond(p) + 1.25)).toBeLessThan(4)
      expect(Math.max(...open.map(beyond))).toBeGreaterThan(75)
      expect(Math.min(...open.map(beyond))).toBeGreaterThan(-6)
    }
  })

  it('slides along the cut, over the glass beside it', () => {
    const { doors, shut, open } = door({ doors: 'sliding' })
    expect(doors).toHaveLength(1)
    for (const p of [...shut, ...open]) expect(Math.abs(beyond(p) + 1.25)).toBeLessThan(5)
    // Along it from its start: from its middle to its end, then from its start.
    const along = (p: THREE.Vector3) => (p.x - (p.z - 45)) * Math.SQRT1_2
    const from = (ps: THREE.Vector3[]) => Math.min(...ps.map(along))
    expect(from(shut)).toBeGreaterThan(35)
    expect(from(open)).toBeGreaterThan(0)
    expect(from(open)).toBeLessThan(5)
    expect(Math.max(...open.map(along))).toBeLessThan(48)
  })
})
