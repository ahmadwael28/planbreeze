/**
 * A spotlight's shapes in 3D, from what it's made of (see `spotBuilt` in model/spots). It's really set into the ceiling:
 * `buildCeilings` cuts its holes, and here's what's in them. All in centimeters, its underside at 0 and up from there.
 */
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { around, grown, polygonOf } from '@/model/spots'
import type { Outline, SpotBuilt } from '@/model/spots'

/** How far a frame stands out under the ceiling, and the gypsum's edge that shows in a hole with no frame. */
const FRAME = 0.35
const BOARD = 0.6

/** A flat face looking down at height y: an outline, open at `holes`. */
function face(o: Outline, holes: Outline[], y: number): THREE.BufferGeometry {
  const at = (p: { x: number; y: number }) => new THREE.Vector2(p.x, p.y)
  const shape = new THREE.Shape(polygonOf(o).map(at))
  for (const h of holes) shape.holes.push(new THREE.Path(polygonOf(h).map(at)))
  const g = new THREE.ShapeGeometry(shape)
  g.deleteAttribute('uv')
  g.rotateX(Math.PI / 2)
  g.translate(0, y, 0)
  return g
}

/** The side from one outline up to another, seen from inside it (a well) or from outside (a can, a frame's edge). */
function side(from: Outline, y0: number, to: Outline, y1: number, seen: 'inside' | 'outside'): THREE.BufferGeometry {
  const [a, b] = [around(from), around(to)]
  const n = a.length
  const out = seen === 'outside' ? 1 : -1
  // How much wider it gets on the way up: its faces lean by that.
  const lean = to.a - from.a
  const long = Math.hypot(lean, y1 - y0) || 1
  const [flat, up] = [((y1 - y0) / long) * out, (-lean / long) * out]
  const pos: number[] = []
  const nor: number[] = []
  const index: number[] = []
  for (const [ring, y] of [
    [a, y0],
    [b, y1],
  ] as const) {
    for (const p of ring) {
      pos.push(p.x, y, p.y)
      nor.push(p.nx * flat, up, p.ny * flat)
    }
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    // (A round one's corners meet: nothing between them.)
    if (Math.hypot(a[i].x - a[j].x, a[i].y - a[j].y) < 1e-4 && Math.hypot(b[i].x - b[j].x, b[i].y - b[j].y) < 1e-4) continue
    if (seen === 'inside') index.push(i, j, n + i, j, n + j, n + i)
    else index.push(i, n + i, j, j, n + i, n + j)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setIndex(index)
  return g
}

function merged(geos: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (!geos.length) return null
  const g = mergeGeometries(geos)
  geos.forEach((x) => x.dispose())
  return g
}

export type SpotPart = 'frame' | 'board' | 'inside' | 'glass'

/**
 * A spot's parts: its frame (or a surface-mounted one's can, `tall`), the gypsum's edge in its holes, what's inside them,
 * and what glows. An adjustable one's lamps are tilted in their holes.
 */
export function spotShapes(b: SpotBuilt, tall: number): Record<SpotPart, THREE.BufferGeometry | null> {
  const parts: Record<SpotPart, THREE.BufferGeometry[]> = { frame: [], board: [], inside: [], glass: [] }
  const can = b.kind === 'surface'
  // The underside the lamps' openings are in: a frame's, just under the ceiling.
  let mouths = 0
  if (b.frame) {
    const { outer, holes } = b.frame
    // Its edge is eased a little.
    const y = can ? 0 : -FRAME
    const lip = grown(outer, -0.12)
    parts.frame.push(face(lip, holes, y), side(lip, y, outer, y + 0.12, 'outside'), side(outer, y + 0.12, outer, can ? tall : 0, 'outside'))
    mouths = y
  } else {
    for (const c of b.cuts) parts.board.push(side(c, 0, c, BOARD, 'inside'))
    mouths = BOARD
  }
  if (b.plate) {
    const { outer, up } = b.plate
    if (up > mouths) parts.inside.push(side(outer, mouths, outer, up, 'inside'))
    parts.inside.push(face(outer, b.lamps.map((l) => l.mouth), up))
    mouths = up
  }
  for (const { mouth, face: glass, up } of b.lamps) {
    if (b.kind === 'tilting') {
      // A dark cup behind, and in it the lamp in its ring, turned about the middle of the opening.
      const deep = mouths + 2.2 + mouth.a * 0.75
      parts.inside.push(side(mouth, mouths, mouth, deep, 'inside'), face(mouth, [], deep))
      const ring = { ...grown(mouth, -0.18 - mouth.a * 0.05), x: 0, y: 0 }
      const lamp = { ...glass, x: 0, y: 0 }
      const turn = new THREE.Matrix4()
        .makeTranslation(mouth.x, 0.15, mouth.y)
        .multiply(new THREE.Matrix4().makeRotationX((-b.tilt * Math.PI) / 180))
      const ringParts = [face(ring, [lamp], 0), side(ring, 0, ring, 1.6, 'outside'), side(lamp, 0, lamp, up, 'inside')]
      parts.inside.push(...ringParts.map((g) => g.applyMatrix4(turn)))
      parts.glass.push(face(lamp, [], up).applyMatrix4(turn))
      continue
    }
    parts.inside.push(side(mouth, mouths, glass, mouths + up, 'inside'))
    parts.glass.push(face(glass, [], mouths + up))
  }
  if (b.lid !== null) {
    // A wall washer's lid: the back of its opening, closed.
    const { mouth } = b.lamps[0]
    const back = polygonOf(mouth).filter((p) => p.y < b.lid!)
    const x = b.shape === 'square' ? mouth.a : Math.sqrt(Math.max(0, mouth.a ** 2 - b.lid ** 2))
    const shape = new THREE.Shape([new THREE.Vector2(-x, b.lid), ...back.sort((p, q) => p.x - q.x).map((p) => new THREE.Vector2(p.x, p.y)), new THREE.Vector2(x, b.lid)])
    const g = new THREE.ShapeGeometry(shape)
    g.deleteAttribute('uv')
    g.rotateX(Math.PI / 2)
    g.translate(0, Math.min(mouths, 0) + 0.05, 0)
    ;(b.frame ? parts.frame : parts.inside).push(g)
  }
  return { frame: merged(parts.frame), board: merged(parts.board), inside: merged(parts.inside), glass: merged(parts.glass) }
}
