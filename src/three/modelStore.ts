/**
 * Items' models, kept from one build of the scene to the next. Making them is most of the work of building a home, and
 * an edit changes one or two: the rest are used again, their geometry shared, so what's drawn from it can be kept too
 * (see Drawn).
 */
import * as THREE from 'three'
import { Materials } from './furniture'

/** Kept from one build to the next, so taking a scene apart leaves it be (see ModelStore). */
export const isKept = (geo: THREE.BufferGeometry) => geo.userData.kept === true

/** A list that says when it's looked at. */
function watched<T extends object>(list: T, looked: () => void): T {
  return new Proxy(list, {
    get(of, key, self) {
      looked()
      return Reflect.get(of, key, self) as unknown
    },
  })
}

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
  private kept = new Map<string, { model: THREE.Group; build: number }>()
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
      k.model.traverse((o) => {
        if (o instanceof THREE.Mesh) (o.geometry as THREE.BufferGeometry).dispose()
      })
    }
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
   * looks). One that's fitted to what's round it (it looks at `rooms` or `others`) is made afresh every time.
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
    if (!k) {
      let fitted = false
      let placed = false
      const looked = () => void (fitted = true)
      const model = make(standing(item, () => (placed = true)), watched(rooms, looked), watched(others, looked))
      if (fitted) return model
      if (placed) {
        this.placed.add(anywhere)
        key = here()
      }
      model.traverse((o) => {
        if (o instanceof THREE.Mesh) (o.geometry as THREE.BufferGeometry).userData.kept = true
      })
      this.kept.set(key, (k = { model, build: 0 }))
    }
    k.build = this.build
    return k.model.clone()
  }
}
