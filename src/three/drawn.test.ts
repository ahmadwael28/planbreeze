import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { Drawn, GLOW_MOST, partsOf, weld } from './drawn'
import { ModelStore } from './modelStore'

/** A room of a box and a mirrored one in the same finish but another color, and a pane of glass; rooms by x. */
function scene(moved = 0) {
  const content = new THREE.Group()
  const solid = (color: string) => new THREE.MeshStandardMaterial({ color })
  const a = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), solid('#ff0000'))
  a.castShadow = a.receiveShadow = true
  const b = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), solid('#0000ff'))
  b.castShadow = b.receiveShadow = true
  b.position.x = 2
  b.scale.x = -1
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.2 }))
  const other = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), solid('#00ff00'))
  other.castShadow = other.receiveShadow = true
  other.position.x = 20 + moved
  content.add(a, b, glass, other)
  // (Away from where the plan starts: that's where what's in no room is.)
  for (const o of content.children) o.position.z = 3
  content.updateMatrixWorld(true)
  return content
}
const roomOf = (at: THREE.Vector3) => (at.x > 10 ? 'far' : 'near')
const surfaces = (d: Drawn) => d.group.children.flatMap((g) => g.children).filter((o) => (o as THREE.Mesh).material instanceof THREE.MeshStandardMaterial) as THREE.Mesh[]
/** How many m² of a mesh's stretch face away from `middle` (all of a closed box should). */
function facingOut(geo: THREE.BufferGeometry, from: number, middle: THREE.Vector3) {
  const p = geo.getAttribute('position')
  const index = geo.index!
  const [a, b, c] = [0, 1, 2].map(() => new THREE.Vector3())
  let area = 0
  for (let i = from; i < from + 36; i += 3) {
    a.fromBufferAttribute(p, index.getX(i))
    b.fromBufferAttribute(p, index.getX(i + 1))
    c.fromBufferAttribute(p, index.getX(i + 2))
    const n = b.sub(a).cross(c.sub(a))
    if (n.dot(a.sub(middle)) > 0) area += n.length() / 2
  }
  return area
}

describe('what the 3D view draws', () => {
  it('pours what stays put together, a room at a time, colors and all', () => {
    const d = new Drawn(scene(), roomOf, () => {})
    // Two boxes as one, the glass by itself, and the other room's box.
    expect(surfaces(d)).toHaveLength(3)
    const both = surfaces(d).find((m) => m.geometry.drawRange.count === 72)!
    const color = both.geometry.getAttribute('color')
    expect([color.getX(0), color.getY(0), color.getZ(0)]).toEqual([1, 0, 0])
    // (A box has 24 different corners: four for each face.)
    expect(both.geometry.getAttribute('position').count).toBe(48)
    expect([color.getX(24), color.getY(24), color.getZ(24)]).toEqual([0, 0, 1])
    expect(both.geometry.boundingBox!.max.x).toBeCloseTo(2.5)
  })

  it('turns a mirrored piece back the right way out', () => {
    const d = new Drawn(scene(), roomOf, () => {})
    const { geometry } = surfaces(d).find((m) => m.geometry.drawRange.count === 72)!
    // A box of 1 m has 6 m² of faces.
    expect(facingOut(geometry, 0, new THREE.Vector3(0, 0, 3))).toBeCloseTo(6)
    expect(facingOut(geometry, 36, new THREE.Vector3(2, 0, 3))).toBeCloseTo(6)
  })

  it('takes over the rooms that are still the same, and pours the others again', () => {
    const last = new Drawn(scene(), roomOf, () => {})
    const next = new Drawn(scene(1), roomOf, () => {}, last)
    const geo = (d: Drawn, corners: number, x: number) => surfaces(d).find((m) => m.geometry.drawRange.count === corners && m.geometry.boundingBox && m.geometry.boundingBox.max.x > x)!.geometry
    expect(geo(next, 72, 1)).toBe(geo(last, 72, 1))
    expect(geo(next, 36, 10)).not.toBe(geo(last, 36, 10))
    // Taken over: letting go of the last leaves it be.
    let gone = false
    geo(next, 72, 1).addEventListener('dispose', () => (gone = true))
    last.dispose()
    expect(gone).toBe(false)
    next.dispose()
    expect(gone).toBe(true)
  })

  it('lights each lamp by itself, though they are poured together', () => {
    const content = new THREE.Group()
    const lamps = [0, 1, 2].map((x) => {
      const m = new THREE.MeshStandardMaterial({ emissive: '#ffffff', emissiveIntensity: 0 })
      m.userData.lamp = true
      const o = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), m)
      o.position.set(x, 0, 3)
      content.add(o)
      return m
    })
    content.updateMatrixWorld(true)
    content.userData.lightHandles = [{ emissive: lamps }]
    lamps[0].emissiveIntensity = 2
    const d = new Drawn(content, roomOf, () => {})
    expect(surfaces(d)).toHaveLength(1)
    const glow = () => {
      const g = surfaces(d)[0].geometry.getAttribute('glow')
      return [0, 24, 48].map((i) => +(g.getX(i) * GLOW_MOST).toFixed(2))
    }
    expect(glow()).toEqual([2, 0, 0])
    lamps[0].emissiveIntensity = 0
    lamps[2].emissiveIntensity = 1
    d.sync()
    expect(glow()).toEqual([0, 0, 1])
    // One that's taken over goes on as they are now.
    lamps[1].emissiveIntensity = 1
    const next = new Drawn(content, roomOf, () => {}, d)
    const g = surfaces(next)[0].geometry.getAttribute('glow')
    expect([0, 24, 48].map((i) => +(g.getX(i) * GLOW_MOST).toFixed(2))).toEqual([0, 1, 1])
  })

  it('draws what moves or is see-through by itself', () => {
    const content = scene()
    content.children[0].userData.door = { angle: 1 }
    const parts = partsOf(content, roomOf)
    expect(parts.map((p) => p.loose)).toEqual([true, false, true, false])
  })

  it('counts what is in no room as outside', () => {
    const content = scene()
    const slab = new THREE.Mesh(new THREE.BoxGeometry(50, 1, 50), new THREE.MeshStandardMaterial())
    content.add(slab)
    content.updateMatrixWorld(true)
    expect(partsOf(content, roomOf).map((p) => p.room)).toEqual(['near', 'near', 'near', 'far', null])
  })

  it('leaves out rooms that are not seen, but for their doors, and they throw their shadows all the same', () => {
    const content = scene()
    // The far room's box is a door.
    content.children[3].userData.door = { angle: 1 }
    const d = new Drawn(content, roomOf, () => {})
    const seen = () => surfaces(d).filter((m) => m.parent!.visible).map((m) => m.geometry.drawRange.count)
    const all = seen()
    d.show(new Set(['far']))
    expect(seen()).toHaveLength(1)
    expect(d.casters.every((c) => c.visible)).toBe(true)
    d.show(null)
    expect(seen()).toEqual(all)
  })
})

describe('corners shared by triangles', () => {
  it('are found whether or not the geometry says so', () => {
    const box = new THREE.BoxGeometry(1, 1, 1)
    const loose = box.toNonIndexed()
    for (const [geo, start] of [[box, 0], [loose, 0]] as const) {
      const w = weld(geo, start, 36)
      expect(w.corners).toHaveLength(24)
      // Each triangle still has the corners it had, in the same order.
      const p = geo.getAttribute('position')
      const at = (i: number) => (geo.index ? geo.index.getX(i) : i)
      for (let i = 0; i < 36; i++) for (const k of ['getX', 'getY', 'getZ'] as const) expect(p[k](w.corners[w.index[i]])).toBe(p[k](at(i)))
    }
    // Just one face of it.
    expect(weld(loose, 6, 6).corners).toHaveLength(4)
  })
})

describe('models kept between builds', () => {
  const box = () => new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1)))
  const geoOf = (g: THREE.Group) => (g.children[0] as THREE.Mesh).geometry
  const at = (type: string, x = 0) => ({ type, x, y: 0, rotation: 0 })

  it('makes a model once, and shares its geometry with each copy', () => {
    const store = new ModelStore()
    let made = 0
    const get = () => store.model(at('sofa'), [], [], [], () => (made++, box()))
    store.begin()
    const first = get()
    first.position.x = 5
    store.end()
    store.begin()
    const second = get()
    expect(made).toBe(1)
    expect(second.position.x).toBe(0)
    expect(geoOf(second)).toBe(geoOf(first))
  })

  it("lets go of what a build didn't need", () => {
    const store = new ModelStore()
    store.begin()
    let gone = false
    geoOf(store.model(at('sofa'), [], [], [], box)).addEventListener('dispose', () => (gone = true))
    store.end()
    store.begin()
    store.end()
    expect(gone).toBe(true)
  })

  it("makes one that's fitted to what's round it afresh when that changes, and not when anything else does", () => {
    const store = new ModelStore()
    let made = 0
    const get = (others: { type: string; width: number }[]) =>
      store.model(at('shower'), [], [], others, (_, __, near) => {
        made++
        return new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry(near.find((o) => o.type === 'post')?.width ?? 1, 1, 1)))
      })
    const first = get([{ type: 'post', width: 20 }, { type: 'sofa', width: 200 }])
    expect(geoOf(get([{ type: 'post', width: 20 }, { type: 'sofa', width: 180 }]))).toBe(geoOf(first))
    expect(made).toBe(1)
    expect(geoOf(get([{ type: 'post', width: 30 }, { type: 'sofa', width: 180 }]))).not.toBe(geoOf(first))
    expect(made).toBe(2)
  })

  it('keeps what is built of a whole floor while all it looked at is the same', () => {
    const store = new ModelStore()
    let gone = 0
    const walls = (doors: { width: number; color: string }[]) => {
      store.begin()
      const [o] = store.part('walls', { doors }, (f) => [new THREE.Mesh(new THREE.BoxGeometry(f.doors[0].width, 1, 1))])
      store.end()
      return o as THREE.Mesh
    }
    const first = walls([{ width: 90, color: 'white' }])
    first.geometry.addEventListener('dispose', () => gone++)
    expect(walls([{ width: 90, color: 'red' }])).toBe(first)
    expect(gone).toBe(0)
    expect(walls([{ width: 80, color: 'red' }])).not.toBe(first)
    expect(gone).toBe(1)
  })

  it("keeps one that's moved, but not one made by where it stands", () => {
    const store = new ModelStore()
    let made = 0
    const sofa = (x: number) => store.model(at('sofa', x), [], [], [], (s) => (made++, s.type === 'sofa' ? box() : new THREE.Group()))
    expect(geoOf(sofa(10))).toBe(geoOf(sofa(200)))
    expect(made).toBe(1)
    made = 0
    const worktop = (x: number) => store.model(at('worktop', x), [], [], [], (s) => (made++, new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry(1 + s.x, 1, 1)))))
    const [a, b, again] = [worktop(10), worktop(200), worktop(10)].map(geoOf)
    expect(a).not.toBe(b)
    expect(again).toBe(a)
    expect(made).toBe(2)
  })

  it('shares a shape between all that ask for it, for as long as any does', () => {
    const store = new ModelStore()
    let gone = 0
    const get = () => store.shape('ring 5', () => new THREE.TorusGeometry(5))
    store.begin()
    const ring = get()
    ring.addEventListener('dispose', () => gone++)
    expect(get()).toBe(ring)
    store.end()
    store.begin()
    expect(get()).toBe(ring)
    store.end()
    expect(gone).toBe(0)
    store.begin()
    store.end()
    expect(gone).toBe(1)
  })
})
