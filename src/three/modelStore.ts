/**
 * Items' models, kept from one build of the scene to the next. Making them is most of the work of building a home, and
 * an edit changes one or two: the rest are used again, their geometry shared, so what's drawn from it can be kept too
 * (see Drawn).
 */
import * as THREE from 'three'
import { Materials } from './furniture'
import { Looked } from './looked'

/** Kept from one build to the next, so taking a scene apart leaves it be (see ModelStore). */
export const isKept = (geo: THREE.BufferGeometry) => geo.userData.kept === true

/** A model that's kept, and what of what's round it it's fitted to, if anything. */
interface Kept {
  model: THREE.Group
  build: number
  round?: [Looked<object>, Looked<object>]
}

/** Something built of the whole floor (its walls): the objects themselves, and what they were built from. */
interface Part {
  objects: THREE.Object3D[]
  of: Looked<object>
  build: number
}

const geometries = (o: THREE.Object3D, each: (geo: THREE.BufferGeometry) => void) =>
  o.traverse((x) => {
    if (x instanceof THREE.Mesh) each(x.geometry as THREE.BufferGeometry)
  })

/** An item that says when where it stands is looked at. */
function standing<T extends object>(item: T, looked: () => void): T {
  return new Proxy(item, {
    get(of, key, self) {
      if (key === 'x' || key === 'y' || key === 'rotation') looked()
      return Reflect.get(of, key, self) as unknown
    },
  })
}

/** Gives the shape for a key (all it's made from), made if it isn't kept. */
export type Shapes = (key: string, make: () => THREE.BufferGeometry) => THREE.BufferGeometry

export class ModelStore {
  /** Everything's materials: the same ones from build to build, as the models are. */
  readonly mats = new Materials()
  private kept = new Map<string, Kept>()
  private parts = new Map<string, Part>()
  /** Keys of the models that are made by where their item stands. */
  private placed = new Set<string>()
  private shapes = new Map<string, { geo: THREE.BufferGeometry; build: number }>()
  private build = 0

  /** A scene's about to be built. */
  begin() {
    this.build++
  }

  /** It's built: models and shapes it didn't need go. */
  end() {
    for (const [key, s] of this.shapes) {
      if (s.build === this.build) continue
      this.shapes.delete(key)
      s.geo.dispose()
    }
    for (const [key, k] of this.kept) {
      if (k.build === this.build) continue
      this.kept.delete(key)
      geometries(k.model, (g) => g.dispose())
    }
    for (const [key, p] of this.parts) {
      if (p.build === this.build) continue
      this.parts.delete(key)
      for (const o of p.objects) geometries(o, (g) => g.dispose())
    }
  }

  /**
   * What `make` builds of `of` (a floor), under a key for all else it's built from: made again only when something it
   * looked at there has changed. They're the same objects each time, moved out of the last scene into the new one: leave
   * them as they are.
   */
  part<T extends object>(key: string, of: T, make: (of: T) => THREE.Object3D[]): THREE.Object3D[] {
    let p = this.parts.get(key)
    if (!p?.of.same(of)) {
      for (const o of p?.objects ?? []) geometries(o, (g) => g.dispose())
      // (The floor, its lists, and each room and item in them.)
      const looked = new Looked(of, 3)
      const objects = make(looked.at)
      for (const o of objects) geometries(o, (g) => (g.userData.kept = true))
      this.parts.set(key, (p = { objects, of: looked, build: 0 }))
    }
    p.build = this.build
    return p.objects
  }

  /** A shape many things may be made of (a spot's ring), shared by them all: never change it in place. */
  readonly shape: Shapes = (key, make) => {
    let s = this.shapes.get(key)
    if (!s) {
      this.shapes.set(key, (s = { geo: make(), build: 0 }))
      s.geo.userData.kept = true
    }
    s.build = this.build
    return s.geo
  }

  /**
   * The model for `item`, by all it's made from (`rest`, besides the item) but for what's round it: made if it isn't kept,
   * and yours to pose, add to and color. Moved or turned, it's still the same one, unless it's made by where it stands (it
   * looks). One that's fitted to what's round it (it looks at `rooms` or `others`) is made afresh when what it looked at
   * there has changed.
   */
  model<T extends { x: number; y: number; rotation: number }, R extends object, S extends object>(
    item: T,
    rest: unknown[],
    rooms: R,
    others: S,
    make: (item: T, rooms: R, others: S) => THREE.Group,
  ): THREE.Group {
    const anywhere = JSON.stringify([{ ...item, x: 0, y: 0, rotation: 0 }, ...rest])
    const here = () => JSON.stringify([item, ...rest])
    let key = this.placed.has(anywhere) ? here() : anywhere
    let k = this.kept.get(key)
    if (k?.round && !(k.round[0].same(rooms) && k.round[1].same(others))) {
      geometries(k.model, (g) => g.dispose())
      k = undefined
    }
    if (!k) {
      let placed = false
      const round: Kept['round'] = [new Looked<object>(rooms, 2), new Looked<object>(others, 2)]
      const model = make(standing(item, () => (placed = true)), round[0].at as R, round[1].at as S)
      if (placed) {
        this.placed.add(anywhere)
        key = here()
      }
      geometries(model, (g) => (g.userData.kept = true))
      this.kept.set(key, (k = { model, build: 0, ...(round.some((r) => r.used) && { round }) }))
    }
    k.build = this.build
    return k.model.clone()
  }
}
