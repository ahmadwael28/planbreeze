/**
 * The corner dressing table and the TV unit with a desk in 3D, from what model/fitted works out: the same outline, cabinets
 * and boards the plan and the takeoff go by. In the item's own frame: x across it, y up, z from its back (−) to its front.
 */
import * as THREE from 'three'
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'
import { SLAT_LOOKS } from '@/model/doors'
import { BACK_THICK, frontRelief } from '@/model/fitted'
import type { Cabinet, Fitted, FittedMirror, XZ } from '@/model/fitted'
import type { FaceOf } from '@/model/joinery'
import { facePieces } from '@/model/panelling'
import { metalOf } from '@/model/metals'
import type { PlanSymbol } from '@/model/types'
import { books, box, cylinder, haloMap, kitOf, leg, limb, mesh, mirrorOutline, mirrorRing, part, rbox, screen, seatPad, tableLamp } from './furniture'
import type { CabinetLeds, Kit, Mat, Materials } from './furniture'
import { drum, faceOn, frontOn, stuffMat } from './joinery'
import { cushion } from './shapes'

const DARK = '#1d1c1b'
/** How thick a cabinet's boards are, and the gap round a front. */
const BOARD = 1.8
const GAP = 0.15
/** How wide a cabinet's frame shows round slatted fronts. */
const RIM = 0.9

/** A board the shape of an outline, t thick up to y, its edges a little eased and its curves smooth. */
function board(pts: XZ[], y: number, t: number, mat: Mat) {
  const e = Math.min(0.25, t * 0.15)
  const shape = new THREE.Shape(pts.map((p) => new THREE.Vector2(p.x, -p.z)))
  const geo = new THREE.ExtrudeGeometry(shape, { depth: t - 2 * e, bevelEnabled: true, bevelThickness: e, bevelSize: e, bevelOffset: -e, bevelSegments: 2 })
  geo.rotateX(-Math.PI / 2)
  geo.translate(0, y - t + e, 0)
  return mesh(toCreasedNormals(geo, 0.4), mat)
}

/** One of these, built. `b`: see fittedBuilt. */
export function fittedModel(sym: PlanSymbol, mats: Materials, hl: boolean, b: Fitted): THREE.Group {
  const k = kitOf(sym, mats, hl)
  const g = new THREE.Group()
  const f = b.finish
  const back = -sym.depth / 2
  const top = stuffMat(k, f.top)
  const boards = stuffMat(k, f.boards)
  const body = stuffMat(k, f.body)
  const metalIs = metalOf(f.metal, 'brass')
  const metal = k.q(metalIs.hex, metalIs.look)
  for (const t of b.tops) g.add(board(t.pts, t.y, t.t, top))
  for (const c of b.cabinets) g.add(cabinet(k, c, b, body, metal))
  for (const s of b.boards) g.add(box(s.x1 - s.x0, s.y1 - s.y0, s.z1 - s.z0, (s.x0 + s.x1) / 2, s.y0, (s.z0 + s.z1) / 2, s.of === 'top' ? boards : body))
  for (const l of b.legs) g.add(leg(l.x, l.z, l.h, metal, 1.7, 1.2))
  // A low back: its front board up to the top, the one behind it a little lower, for the light between them.
  for (const q of b.back ?? []) {
    const [w, x] = [q.x1 - q.x0, (q.x0 + q.x1) / 2]
    g.add(box(w, q.y1 - q.y0, BACK_THICK - 1.3, x, q.y0, back + 1.3 + (BACK_THICK - 1.3) / 2, boards))
    g.add(box(w, q.y1 - q.y0 - 1.7, 1.3, x, q.y0, back + 0.65, boards))
  }
  if (b.mirror) g.add(mirror(k, b.mirror))
  if (b.stool) stool(k, g, b, metal)
  if (b.desk) deskThings(k, g, sym, b, metal)
  return g
}

/** In a cabinet's own frame (its back's middle at z = 0, facing +z), put where it stands. */
function placed(at: XZ, turn: 0 | 1) {
  const g = new THREE.Group()
  g.position.set(at.x, 0, at.z)
  g.rotation.y = (turn * Math.PI) / 2
  return g
}

function cabinet(k: Kit, c: Cabinet, b: Fitted, body: Mat, metal: Mat) {
  const g = placed(c.at, c.turn)
  const f = b.finish
  // (A desk's drawers are in the unit's own material, flat.)
  const flat: FaceOf = { ...f.front, look: 'panels', slats: undefined, stuff: f.body }
  const face = c.own || c.id === 'slim' ? (c.id === 'slim' && !c.own ? { ...flat, stuff: f.boards } : flat) : f.front
  const handle = c.id === 'desk' && f.handle === 'none' ? 'bar' : f.handle
  const relief = frontRelief(face)
  const front = c.d - relief
  const L = -c.w / 2
  if (c.base === 'plinth') g.add(box(c.w - 1, c.y0, front - 5, 0, 0, (front - 5) / 2, k.q(DARK, 'satin')))
  if (c.base === 'legs') {
    const n = Math.max(2, Math.round(c.w / 85) + 1)
    for (let i = 0; i < n; i++) for (const z of [5, c.d - 6]) g.add(leg(L + 5 + ((c.w - 10) * i) / (n - 1), z, c.y0, metal, 1.5, 1.1))
  }
  const inside = k.q(DARK, 'matte')
  c.bays.forEach((bay, i) => {
    let [x0, x1, y0, y1] = [L + bay.x0, L + bay.x1, c.y0, c.y1]
    const [w, x] = [x1 - x0, (x0 + x1) / 2]
    const h = c.y1 - c.y0
    if (bay.kind === 'open' || bay.kind === 'vent') {
      // Hollow: its sides, floor, top and back, and its shelves.
      for (const s of [-1, 1]) g.add(box(BOARD, h, front, x + s * (w / 2 - BOARD / 2), c.y0, front / 2, body))
      g.add(box(w - 2 * BOARD, BOARD, front, x, c.y0, front / 2, body), box(w - 2 * BOARD, BOARD, front, x, c.y1 - BOARD, front / 2, body))
      g.add(box(w - 2 * BOARD, h - 2 * BOARD, 0.8, x, c.y0 + BOARD, 0.4, bay.kind === 'vent' ? inside : body))
      const clear = (h - 2 * BOARD - bay.n * BOARD) / (bay.n + 1)
      for (let s = 1; s <= bay.n; s++) g.add(box(w - 2 * BOARD, BOARD, front - 2, x, c.y0 + BOARD + s * clear + (s - 1) * BOARD, (front - 2) / 2, body))
      things(k, g, i, x, w - 2 * BOARD, c.y0 + BOARD, clear, bay.n, front, b.desk !== undefined)
      if (bay.kind === 'vent') {
        // Slats with nothing behind them, for the air: the fronts' own, or fine ones.
        const slats = { ...(f.front.slats ?? SLAT_LOOKS.fine), backing: false }
        const r = { x0: x0 + 0.6, x1: x1 - 0.6, y0: c.y0 + 0.6, y1: c.y1 - 0.6 }
        const open: FaceOf = { ...f.front, look: 'fine', slats, across: false }
        faceOn(k, g, open, facePieces({ id: 'main', ...r, out: 0, face: open, pieces: [r] }), [r], front - 0.6, relief)
      }
      return
    }
    g.add(box(w, h, front, x, c.y0, front / 2, body))
    // Slats are set into its frame: its sides, top and bottom come out round them, so what's behind them doesn't show.
    const rim = face.slats ? RIM : 0
    if (rim) {
      const [l, r] = [i ? rim * 0.35 : rim, i < c.bays.length - 1 ? rim * 0.35 : rim]
      g.add(box(l, h, relief, x0 + l / 2, c.y0, front + relief / 2, body), box(r, h, relief, x1 - r / 2, c.y0, front + relief / 2, body))
      for (const y of [c.y0, c.y1 - rim]) g.add(box(w - l - r, rim, relief, x + (l - r) / 2, y, front + relief / 2, body))
      x0 += l
      x1 -= r
      y0 += rim
      y1 -= rim
      // Dark between them.
      g.add(box(x1 - x0, y1 - y0, 0.3, (x0 + x1) / 2, y0, front + 0.15, inside))
    }
    if (bay.kind === 'door') {
      // Opening away from its neighbor: the first of two by its right, the last by its left.
      const pull = c.bays.length === 1 || i < c.bays.length / 2 ? 'right' : 'left'
      frontOn(k, g, face, { x0: x0 + GAP, x1: x1 - GAP, y0: y0 + GAP, y1: y1 - GAP }, front, handle, metal, pull)
      return
    }
    const each = (y1 - y0) / bay.n
    const gap = rim ? 0.4 : GAP
    for (let d = 0; d < bay.n; d++) frontOn(k, g, face, { x0: x0 + GAP, x1: x1 - GAP, y0: y0 + d * each + (d ? gap : GAP), y1: y0 + (d + 1) * each - (d < bay.n - 1 ? gap : GAP) }, front, handle, metal)
  })
  return g
}

/** What's in an open bay: a console and a recorder by a television; or books and a box or two. */
function things(k: Kit, g: THREE.Group, i: number, x: number, w: number, y: number, clear: number, shelves: number, d: number, tv: boolean) {
  if (w < 26 || clear < 11) return
  const black = k.q('#1b1b1d', 'plastic')
  for (let s = 0; s <= shelves; s++) {
    const at = y + s * (clear + BOARD)
    if (tv && s === 0) {
      g.add(rbox(Math.min(36, w - 6), 7, Math.min(26, d - 8), 1.2, x, at, d * 0.52, black))
      g.add(box(Math.min(36, w - 6) - 2, 0.5, 0.3, x, at + 3.2, d * 0.52 + Math.min(26, d - 8) / 2, k.q('#e9edf2', 'plastic')))
    } else if ((i + s) % 2) g.add(rbox(Math.min(30, w * 0.6), Math.min(16, clear - 4), Math.min(24, d - 8), 0.8, x - w * 0.08, at, d * 0.52, k.q('#cdbfa8', 'knit')))
    else books(k, g, x - w * 0.12, at, d * 0.55, [[24, 3, 17, 2], [22, 2.4, 15.5, 5], [18, 1.8, 13, 6]], 0.08)
  }
}

/** A mirror on the wall: its glass, off the wall when it's lit from behind, its frame, and any bulbs round it. */
function mirror(k: Kit, m: FittedMirror) {
  const g = placed(m.at, m.turn)
  const off = mirrorOut(m)
  const flat = (shape: THREE.Shape, depth: number, z: number, mat: Mat) =>
    part(toCreasedNormals(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 48 }), 0.5), 0, m.y, z, mat)
  if (off > 1) g.add(flat(mirrorOutline(m.shape, m.w, m.h, -5), off, 0, k.q('#2a2a2a', 'satin')))
  // (Its size is over its frame.)
  const wide = m.light === 'bulbs' ? 7 : m.frame ? 1.6 : 0
  // Its glass is only its face, the one there's a room in front of (it may hang to the side of the unit: see mirrors.ts).
  const pane = mirrorOutline(m.shape, m.w, m.h, -wide + 0.3)
  g.add(flat(pane, 0.55, off, k.q('#9aa5a8', 'satin')), part(new THREE.ShapeGeometry(pane, 48), 0, m.y, off + 0.6, k.mirror()))
  const frame = m.frame ? stuffMat(k, m.frame) : k.q('#f4f3ef', 'satin')
  if (wide) g.add(flat(mirrorRing(m.shape, m.w, m.h, 0, -wide), 2.6, off - 0.5, frame))
  for (const p of bulbsOf(m)) g.add(part(new THREE.SphereGeometry(1.9, 20, 14), p.x, m.y + p.y, off + 3.4, k.q('#fff7e6', 'gloss')), cylinder(1.2, 1, p.x, m.y + p.y - 0.5, off + 2.1, frame))
  return g
}

const mirrorOut = (m: FittedMirror) => (m.light === 'behind' ? 3 : 0.5)

/** Where a mirror's bulbs are, from its middle: all round it, but for its foot. */
function bulbsOf(m: FittedMirror): { x: number; y: number }[] {
  if (m.light !== 'bulbs') return []
  const line = mirrorOutline(m.shape, m.w, m.h, -3.5).getSpacedPoints(200)
  const round = line.slice(1).reduce((t, p, i) => t + p.distanceTo(line[i]), 0)
  const n = Math.max(8, Math.round(round / 17))
  return Array.from({ length: n }, (_, i) => line[Math.round((i / n) * 200)]).filter((p) => p.y > -m.h * 0.42)
}

function stool(k: Kit, g: THREE.Group, b: Fitted, metal: Mat) {
  const s = b.stool!
  const cloth = k.q('#ece4d6', 'fabric')
  const seat = new THREE.Group()
  // Its round seat, stuffed.
  const pad = new THREE.ExtrudeGeometry(new THREE.Shape().absarc(0, 0, 20, 0, Math.PI * 2, false), { depth: 4.4, bevelEnabled: true, bevelThickness: 2.8, bevelSize: 2.8, bevelOffset: -2.8, bevelSegments: 7, curveSegments: 48 })
  seat.add(mesh(toCreasedNormals(pad.rotateX(-Math.PI / 2).translate(0, 36 + 2.8, 0), 0.6), cloth))
  if (s.kind === 'round') drum(k, seat, { ...b.finish.front, look: 'panels', slats: undefined, stuff: b.finish.boards }, 17.5, 0.4, 36, 0, 0)
  else {
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2
      seat.add(limb(new THREE.Vector3(Math.cos(a) * 17, 0, Math.sin(a) * 17), new THREE.Vector3(Math.cos(a) * 13, 36, Math.sin(a) * 13), 1, metal, 1.4))
    }
  }
  seat.position.set(s.x, 0, s.z)
  g.add(seat)
}

/** What's on a desk and by it: a monitor on an arm, a keyboard and mouse, a lamp at its end, a PC beside it, its chair. */
function deskThings(k: Kit, g: THREE.Group, sym: PlanSymbol, b: Fitted, metal: Mat) {
  const d = b.desk!
  const y = sym.height
  const back = -sym.depth / 2 + (b.back?.length ? BACK_THICK : 0)
  const right = sym.width / 2
  if (d.monitor) {
    const w = Math.min(61, d.w + 14)
    const black = k.q('#232326', 'metal')
    g.add(cylinder(3.4, 1.2, d.x, y, back + 7, black), cylinder(1.5, 26, d.x, y + 1, back + 7, black))
    g.add(limb(new THREE.Vector3(d.x, y + 25, back + 7), new THREE.Vector3(d.x, y + 27, back + 15), 1.3, black))
    screen(k, g, w, w * 0.57, d.x, y + 10, back + 18.5)
  }
  if (d.keyboard) {
    const z = Math.min(sym.depth / 2 - 11, back + 45)
    const [alu, key] = [k.q('#d8d6d1', 'plastic'), k.q('#f1efea', 'plastic')]
    g.add(rbox(42, 1, 12.5, 0.4, d.x - 4, y, z, alu))
    for (let r = 0; r < 5; r++) {
      if (r < 4) for (let c = 0; c < 15; c++) g.add(box(2.3, 0.5, 1.9, d.x - 4 - 19.2 + c * 2.74, y + 0.95, z - 4.8 + r * 2.4, key))
      else for (const [x, w] of [[-15.8, 9], [0, 19], [15.8, 9]]) g.add(box(w, 0.5, 1.9, d.x - 4 + x, y + 0.95, z + 4.8, key))
    }
    const mouse = part(new THREE.SphereGeometry(1, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2), d.x + 25, y, z + 1, key)
    mouse.scale.set(3, 3, 5.4)
    g.add(mouse)
  }
  if (d.lamp) tableLamp(k, g, right - 13, y, back + 15, 36)
  if (d.pc) {
    // A tower: its front with a line of vents, its feet.
    const [w, h, l] = [Math.min(21, d.pc.w - 0.6), Math.min(45, sym.height - 14), Math.min(42, sym.depth - 12)]
    const z = -sym.depth / 2 + 5 + l / 2
    const [shell, vent] = [k.q('#19191b', 'plastic'), k.q('#0b0b0c', 'matte')]
    g.add(rbox(w, h, l, 0.8, d.pc.x, 1.6, z, shell))
    for (const s of [-1, 1]) g.add(box(2.5, 1.6, l - 6, d.pc.x + s * (w / 2 - 2.5), 0, z, vent))
    for (let i = 0; i < 9; i++) g.add(box(w - 5, 0.9, 0.3, d.pc.x, 7 + i * 2.4, z + l / 2, vent))
    g.add(cylinder(0.7, 0.3, d.pc.x + w / 2 - 3, 1.6 + h, z + l / 2 - 4, metal))
  }
  if (d.chair) g.add(officeChair(k, d.x, sym.depth / 2 + 17))
}

/** A desk chair, its back to the room: a seat and a back in cloth, armrests, on a column and five castors. */
function officeChair(k: Kit, x: number, z: number) {
  const g = new THREE.Group()
  const black = k.q('#1c1c1e', 'plastic')
  const cloth = k.q('#e6e0d5', 'fabric')
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.3
    const [c, s] = [Math.cos(a), Math.sin(a)]
    g.add(limb(new THREE.Vector3(c * 3, 10, s * 3), new THREE.Vector3(c * 29, 7, s * 29), 2.1, black, 1.5))
    for (const o of [-1.5, 1.5]) {
      const wheel = cylinder(2.8, 1.7, 0, -0.85, 0, black)
      wheel.rotation.set(Math.PI / 2, 0, 0)
      const at = new THREE.Group()
      at.add(wheel)
      at.position.set(c * 29 - s * o, 2.8, s * 29 + c * o)
      at.rotation.y = -a
      g.add(at)
    }
  }
  g.add(cylinder(2.7, 18, 0, 8, 0, black), cylinder(1.6, 14, 0, 26, 0, k.q('#8f9094', 'metal')))
  g.add(rbox(22, 3, 24, 1, 0, 39, 0, black))
  seatPad(g, 49, 8, 47, 0, 41.5, 0, cloth, { crown: 1.6, round: 3, seed: 21 })
  // Its back, leaning a little, held by an arm behind it.
  const tilt = new THREE.Group()
  tilt.add(part(cushion(46, 54, 6.5, { thin: 'z', round: 2.8, crown: 1, crease: 0.12, seed: 22 }), 0, 33, 0, cloth))
  tilt.add(box(7, 30, 1.6, 0, -2, 4.4, black))
  tilt.position.set(0, 48, 22)
  tilt.rotation.x = 0.13
  g.add(tilt)
  g.add(limb(new THREE.Vector3(0, 40.5, 6), new THREE.Vector3(0, 47, 26), 2, black))
  for (const s of [-1, 1]) {
    g.add(limb(new THREE.Vector3(s * 9, 41, 4), new THREE.Vector3(s * 28, 44, 4), 1.4, black), limb(new THREE.Vector3(s * 28, 44, 4), new THREE.Vector3(s * 28, 64, 4), 1.4, black))
    g.add(rbox(6.5, 2.6, 26, 1.1, s * 28, 64, 2, black))
  }
  g.position.set(x, 0, z)
  g.rotation.y = 0.16
  return g
}

/** Its lines of light, and its mirror's. */
export function fittedLeds(b: Fitted): CabinetLeds | null {
  const strips: CabinetLeds['strips'] = b.lines.map((l) => ({
    x: l.x,
    y: l.y,
    z: l.z,
    len: l.len,
    axis: l.axis,
    way: l.way,
    ...(l.id === 'back' ? { candela: 3.6, reach: 200 } : l.id === 'under' ? { candela: 2, reach: 130 } : { candela: 1.8, reach: 90 }),
  }))
  // In a bay, behind the front of its profile: only its light is seen.
  const trims = b.lines.filter((l) => l.id === 'bays').map((l) => new THREE.BoxGeometry(l.len + 1, 1.8, 0.3).translate(l.x, l.y - 0.4, l.z + 0.9))
  const m = b.mirror
  if (!m || m.light === 'none') return strips.length ? { strips, spots: [], trims } : null
  // Out from the wall it's on: into the room, or to the right for one on the left.
  const out = (z: number, along = 0): [number, number] => (m.turn ? [m.at.x + z, m.at.z - along] : [m.at.x + along, m.at.z + z])
  const way = (up: number, o: number): [number, number, number] => (m.turn ? [o, up, 0] : [0, up, o])
  const axis = m.turn ? ('z' as const) : ('x' as const)
  const put = (geo: THREE.BufferGeometry, z: number) => {
    if (m.turn) geo.rotateY(Math.PI / 2)
    const [x, zz] = out(z)
    return geo.translate(x, m.y, zz)
  }
  const line = (y: number, z: number, len: number, w: [number, number, number], candela: number) => {
    const [x, zz] = out(z)
    strips.push({ x, y, z: zz, len, axis, way: w, candela, reach: 400, unseen: true })
  }
  // What it gives the top, from under it (none in front of its glass, where it would show in it as a bright patch).
  line(m.y - m.h / 2 - 1, 2, m.w * 0.6, way(-1, 0.5), 1.4)
  if (m.light === 'behind') {
    const spread = 34
    return { strips, spots: [], halos: [{ geo: put(new THREE.PlaneGeometry(m.w + 2 * spread, m.h + 2 * spread), 1.2), map: haloMap(m.shape, m.w, m.h, spread) }] }
  }
  const z = mirrorOut(m) + 0.7
  if (m.light === 'in') {
    line(m.y + m.h / 2 - 5, z + 0.5, m.w * 0.7, way(0, 1), 1.6)
    return { strips, spots: [], lenses: [put(new THREE.ShapeGeometry(mirrorRing(m.shape, m.w, m.h, -4, -5.8), 48), z)] }
  }
  // (Its bulbs shine as one line down each side.)
  for (const s of [-1, 1]) {
    const [x, zz] = out(z + 4, s * (m.w / 2 - 3.5))
    strips.push({ x, y: m.y, z: zz, len: m.h * 0.75, axis: 'y', way: way(0, 1), candela: 1.8, reach: 400, unseen: true })
  }
  return {
    strips,
    spots: [],
    lenses: bulbsOf(m).map((p) => {
      const geo = new THREE.SphereGeometry(2, 20, 14)
      const [x, zz] = out(z + 2.8, p.x)
      return geo.translate(x, m.y + p.y, zz)
    }),
  }
}

/** What its model's made from (its key, too: see ModelStore). */
export const fittedMade = (b: Fitted) => ({ tops: b.tops, cabinets: b.cabinets, boards: b.boards, legs: b.legs, back: b.back, mirror: b.mirror && { ...b.mirror, at: b.mirror.at }, stool: b.stool, desk: b.desk })

