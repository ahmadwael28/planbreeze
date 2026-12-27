/**
 * Built-in joinery in 3D (see model/joinery and model/panelling): fronts and panels in every look they come in, wall
 * panelling with its headboard, and its lines of light. As in furniture.ts: cm, X across, Y up, Z out from the wall.
 */
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { bedsideOf, FLOATING } from '@/model/bedside'
import type { FaceOf, StuffOf } from '@/model/joinery'
import { rowOf, slatRelief, STRIP } from '@/model/joinery'
import { metalOf } from '@/model/metals'
import { BOARD, CORNICE, facePieces, LIP, partRelief } from '@/model/panelling'
import type { PanelBuilt, Rect } from '@/model/panelling'
import { SLAT_BACKING } from '@/model/doors'
import type { SlatSize } from '@/model/doors'
import type { PlanSymbol } from '@/model/types'
import { barHandle, books, box, compact, cylinder, haloMap, kitOf, knob, mesh, part, slab, tableLamp } from './furniture'
import type { CabinetLeds, Kit, Mat, Materials } from './furniture'
import { cushion } from './shapes'
import { laid } from './surfaces'

/** The dark felt (or board) slats are fixed on, and what shows in the joints between panels. */
const FELT = '#1d1c1b'

/** What something's made of, as a material: painted smooth and a little shiny, its wood's grain, its stone's veins… */
export function stuffMat(k: Kit, s: StuffOf): Mat {
  switch (s.kind) {
    case 'wood':
      return k.q(s.hex, 'veneer')
    case 'fabric':
      return k.q(s.hex, 'fabric')
    case 'stone':
      return k.top(s.id)
    case 'metal':
      return k.q(s.hex, s.metal!.look)
    default:
      return k.q(s.hex, 'satin')
  }
}

/** One slat's outline across, from its left foot over its face to its right one (x, out), and which way each point faces. */
function slatOutline(s: SlatSize): { at: [number, number][]; round: boolean } {
  const h = s.slat / 2
  if (s.round) return { at: Array.from({ length: 9 }, (_, i) => [-Math.cos((i / 8) * Math.PI) * h, Math.sin((i / 8) * Math.PI) * Math.min(h, s.depth)]), round: true }
  // Its corners eased.
  const e = Math.min(0.25, s.slat * 0.12)
  return { at: [[-h, 0], [-h, s.depth - e], [-h + e, s.depth], [h - e, s.depth], [h, s.depth - e], [h, 0]], round: false }
}

/** Slats standing out from z, each a rectangle (`across`: lying along it instead of upright), as one shape. */
function slatShape(rects: Rect[], s: SlatSize, across: boolean, z: number): THREE.BufferGeometry | null {
  const { at, round } = slatOutline(s)
  const bars = rects.map((r) => {
    const [c, a, b] = across ? [(r.y0 + r.y1) / 2, r.x0, r.x1] : [(r.x0 + r.x1) / 2, r.y0, r.y1]
    const pos: number[] = []
    const nor: number[] = []
    // (u: across the slat, v: along it.) Turned across, the other way round, so it still faces out.
    const put = (u: number, o: number, v: number, nu: number, no: number, nv: number) => {
      if (across) {
        pos.push(v, c + u, z + o)
        nor.push(nv, nu, no)
      } else {
        pos.push(c + u, v, z + o)
        nor.push(nu, nv, no)
      }
    }
    const tri = (...p: [number, number, number, number, number, number][]) => (across ? [p[0], p[2], p[1]] : p).forEach((q) => put(...q))
    for (let i = 0; i + 1 < at.length; i++) {
      const [[u0, o0], [u1, o1]] = [at[i], at[i + 1]]
      const len = Math.hypot(u1 - u0, o1 - o0) || 1
      const flat: [number, number] = [-(o1 - o0) / len, (u1 - u0) / len]
      const n = (k: number): [number, number] => {
        if (!round) return flat
        const t = Math.hypot(at[k][0], at[k][1]) || 1
        return [at[k][0] / t, at[k][1] / t]
      }
      const [n0, n1] = [n(i), n(i + 1)]
      const p = (u: number, o: number, v: number, m: [number, number]): [number, number, number, number, number, number] => [u, o, v, m[0], m[1], 0]
      tri(p(u0, o0, a, n0), p(u1, o1, a, n1), p(u1, o1, b, n1))
      tri(p(u0, o0, a, n0), p(u1, o1, b, n1), p(u0, o0, b, n0))
    }
    // Its two ends.
    for (const [v, s] of [[a, -1], [b, 1]] as const)
      for (let i = 1; i + 1 < at.length; i++) {
        const q = (k: number): [number, number, number, number, number, number] => [at[k][0], at[k][1], v, 0, 0, s]
        if (s > 0) tri(q(0), q(i), q(i + 1))
        else tri(q(0), q(i + 1), q(i))
      }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
    return g
  })
  return bars.length ? laid(bars) : null
}

/** A moulding round a rectangle, standing out from z: a wide outer step and a fine one inside it. */
function moulding(r: Rect, z: number, mat: Mat, g: THREE.Group) {
  const ring = (inset: number, wide: number, t: number) => {
    const [w, h] = [r.x1 - r.x0 - 2 * inset, r.y1 - r.y0 - 2 * inset]
    if (w < 3 * wide || h < 3 * wide) return
    const rect = (into: THREE.Shape | THREE.Path, a: number, b: number) => {
      into.moveTo(-a, -b)
      into.lineTo(a, -b)
      into.lineTo(a, b)
      into.lineTo(-a, b)
      into.closePath()
      return into
    }
    const s = rect(new THREE.Shape(), w / 2, h / 2) as THREE.Shape
    s.holes.push(rect(new THREE.Path(), w / 2 - wide, h / 2 - wide))
    const e = Math.min(wide, t) * 0.42
    const geo = new THREE.ExtrudeGeometry(s, { depth: t - e, bevelEnabled: true, bevelThickness: e, bevelSize: -e, bevelOffset: 0, bevelSegments: 3 })
    const m = mesh(geo, mat)
    m.position.set((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, z)
    g.add(m)
  }
  ring(0, 2.4, 1.5)
  ring(3.4, 0.9, 0.7)
}

/**
 * The front of something: `pieces` of it (see facePieces, or a drawer's front on its own) in its look, from z out by
 * `relief`, over `areas` (the whole of what they're on, for its backing).
 */
export function faceOn(k: Kit, g: THREE.Group, f: FaceOf, pieces: Rect[], areas: Rect[], z: number, relief: number) {
  const mat = stuffMat(k, f.stuff)
  const flat = (r: Rect, z0: number, t: number, m: Mat, inset = 0) => box(r.x1 - r.x0 - inset, r.y1 - r.y0 - inset, t, (r.x0 + r.x1) / 2, r.y0 + inset / 2, z0 + t / 2, m)
  const soft = (r: Rect, look: Parameters<typeof cushion>[3]) => g.add(part(cushion(r.x1 - r.x0 - 0.2, r.y1 - r.y0 - 0.2, relief - 0.6, { thin: 'z', ...look }), (r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, z + 0.3 + relief / 2, mat))
  if (f.slats) {
    const from = f.slats.backing ? SLAT_BACKING : 0
    // (Flutes are on a board in their own wood, slats on dark felt.)
    if (from) for (const a of areas) g.add(flat(a, z, from, f.slats.round ? mat : k.q(FELT, 'matte')))
    const geo = slatShape(pieces, f.slats, f.across, z + from)
    if (geo) {
      const m = mesh(geo, mat)
      m.userData.laid = true
      g.add(m)
    }
    return
  }
  switch (f.look) {
    case 'channels':
    case 'squares': {
      for (const a of areas) g.add(flat(a, z, 0.6, mat))
      pieces.forEach((r, i) => soft(r, { round: Math.min(2.6, relief * 0.42), crown: Math.min(1.5, relief * 0.3), crease: 0.08, seed: 50 + (i % 7) }))
      return
    }
    case 'plain':
      pieces.forEach((r) => soft(r, { round: Math.min(2, relief * 0.4), crown: 0.5, crease: 0.08, seed: 41 }))
      return
    case 'frames': {
      for (const a of areas) g.add(flat(a, z, 1, mat))
      for (const r of pieces) {
        const inset = Math.min(8, (r.x1 - r.x0) * 0.13, (r.y1 - r.y0) * 0.13)
        const cell = { x0: r.x0 + inset, x1: r.x1 - inset, y0: r.y0 + inset, y1: r.y1 - inset }
        // A tall one in two, a low frame under a high one, as rooms are panelled.
        const high = cell.y1 - cell.y0
        const cells = high > 165 ? [{ ...cell, y1: cell.y0 + 70 }, { ...cell, y0: cell.y0 + 70 + inset }] : [cell]
        for (const c of cells) if (c.x1 - c.x0 > 12 && c.y1 - c.y0 > 12) moulding(c, z + 1, mat, g)
      }
      return
    }
    case 'panels':
    case 'strips': {
      for (const a of areas) g.add(flat(a, z, 0.5, k.q(FELT, 'matte'), 0.2))
      for (const r of pieces) g.add(f.stuff.kind === 'fabric' ? part(cushion(r.x1 - r.x0, r.y1 - r.y0, relief - 0.6, { thin: 'z', round: 0.7, crown: 0.3, crease: 0.04 }), (r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, z + 0.4 + (relief - 0.6) / 2, mat) : flat(r, z + 0.5, relief - 0.5, mat))
      if (f.look === 'strips') {
        // The metal strips between them: wherever one panel ends and the next starts.
        const metal = k.q(f.metal.hex, f.metal.look)
        const [lo, hi] = f.across ? (['y0', 'y1'] as const) : (['x0', 'x1'] as const)
        for (const r of pieces) {
          const next = pieces.find((q) => Math.abs(q[lo] - r[hi] - STRIP) < 0.05 && (f.across ? q.x0 < r.x1 && q.x1 > r.x0 : q.y0 < r.y1 && q.y1 > r.y0))
          if (!next) continue
          const s = f.across ? { x0: Math.max(r.x0, next.x0), x1: Math.min(r.x1, next.x1), y0: r.y1, y1: next.y0 } : { x0: r.x1, x1: next.x0, y0: Math.max(r.y0, next.y0), y1: Math.min(r.y1, next.y1) }
          g.add(flat(s, z + 0.5, relief - 0.35, metal))
        }
      }
      return
    }
    default:
      for (const r of pieces) g.add(flat(r, z, relief, mat))
  }
}

/** What of a panelling its model is made from (its key, too: see ModelStore). */
export const panelMade = (b: PanelBuilt) => ({
  parts: b.parts.map((p) => ({ ...p, face: { ...p.face, def: undefined, look: p.face.look } })),
  head: b.head,
  boards: b.boards,
  cornice: b.cornice,
  lines: b.lines.filter((l) => l.axis === 'y'),
  trim: b.trim,
})

/** Wall panelling as it's built where it stands (see panelBuilt): its parts, its headboard, the boards along its ledge and top. */
export function panelModel(sym: PlanSymbol, mats: Materials, hl: boolean, b: PanelBuilt): THREE.Group {
  const k = kitOf(sym, mats, hl)
  const g = new THREE.Group()
  const wall = -sym.depth / 2
  const trim = stuffMat(k, b.trim)
  for (const p of b.parts) {
    const relief = partRelief(p)
    const body = p.out - relief
    // What it's built out on, its ends showing.
    if (body > 0.3) for (const q of p.pieces) g.add(box(q.x1 - q.x0, q.y1 - q.y0, body, (q.x0 + q.x1) / 2, q.y0, wall + body / 2, trim))
    faceOn(k, g, p.face, facePieces(p, b.lines), p.pieces, wall + Math.max(0, body), relief)
  }
  for (const l of b.boards) {
    const [w, x] = [l.x1 - l.x0, (l.x0 + l.x1) / 2]
    g.add(box(w, BOARD, l.out + 0.6, x, l.y - BOARD, wall + (l.out + 0.6) / 2, trim))
    // Its lip, hiding the light along it; and its two ends, shut.
    if (l.lip) {
      g.add(box(w, LIP, 1.4, x, l.y, wall + l.out + 0.6 - 0.7, trim))
      for (const s of [-1, 1]) g.add(box(1, LIP, 3.4, x + s * (w / 2 - 0.5), l.y, wall + l.out - 2.5, trim))
    }
  }
  for (const c of b.cornice) {
    const [w, x] = [c.x1 - c.x0, (c.x0 + c.x1) / 2]
    g.add(box(w, 1.4, c.out, x, c.y - 1.4, wall + c.out / 2, trim))
    g.add(box(w, CORNICE.h - 1.4, 1.4, x, c.y - CORNICE.h, wall + c.out - 0.7, trim))
  }
  if (b.head) headboard(k, g, b.head, wall)
  return compact(g)
}

/** A headboard on a face (`wall`: where the wall is): in upright channels, in squares, plain, or a board of wood. */
export function headboard(k: Kit, g: THREE.Group, h: NonNullable<PanelBuilt['head']>, wall: number) {
  const mat = stuffMat(k, h.stuff)
  const [w, high, x, t] = [h.x1 - h.x0, h.y1 - h.y0, (h.x0 + h.x1) / 2, h.out - h.back]
  if (h.look === 'wood') {
    g.add(box(w, high, t, x, h.y0, wall + h.back + t / 2, mat))
    return
  }
  // A board behind, and the padding on it.
  g.add(box(w - 1.5, high - 1, 2, x, h.y0, wall + h.back + 1, mat))
  const pad = t - 1.6
  const rows = h.look === 'squares' ? Math.max(1, Math.round(high / (w / h.n))) : 1
  const cols = h.look === 'plain' ? 1 : h.n
  const [cw, ch] = [w / cols, high / rows]
  for (let i = 0; i < cols; i++)
    for (let j = 0; j < rows; j++)
      g.add(
        part(
          cushion(cw - 0.3, ch - 0.3, pad, { thin: 'z', round: Math.min(3.2, pad * 0.48, cw * 0.4), crown: h.look === 'plain' ? 0.9 : 1.7, crease: 0.12, seed: 50 + i + 11 * j }),
          h.x0 + cw * (i + 0.5),
          h.y0 + ch * (j + 0.5),
          wall + h.back + 1.4 + pad / 2,
          mat,
        ),
      )
}

/** A panelling's lines of light and glows, in its own frame. */
export function panelLeds(sym: PlanSymbol, b: PanelBuilt): CabinetLeds {
  const wall = -sym.depth / 2
  const strips: CabinetLeds['strips'] = b.lines.map((l) => ({
    x: l.x,
    y: l.y,
    z: wall + l.z + (l.axis === 'y' ? -0.15 : 0),
    len: l.len,
    axis: l.axis,
    way: l.way,
    // A profile in its face lights the room, not strongly; a hidden one washes what's over it or under it.
    ...(l.axis === 'y' ? { candela: 1.1, reach: 260 } : { candela: 4.2, reach: 210 }),
  }))
  const halos: NonNullable<CabinetLeds['halos']> = []
  for (const s of b.glows) {
    const [w, h] = [s.of.x1 - s.of.x0, s.of.y1 - s.of.y0]
    const [cx, cy] = [(s.of.x0 + s.of.x1) / 2, (s.of.y0 + s.of.y1) / 2]
    const [W, H] = [w + 2 * s.spread, h + 2 * s.spread]
    const map = haloMap('rect', w, h, s.spread)
    for (const r of s.on) {
      const geo = new THREE.PlaneGeometry(r.x1 - r.x0, r.y1 - r.y0).translate((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, wall + s.z)
      // Its part of the whole glow.
      const pos = geo.getAttribute('position')
      const uv = geo.getAttribute('uv')
      for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) - cx) / W + 0.5, (pos.getY(i) - cy) / H + 0.5)
      halos.push({ geo, map })
    }
    // And what light it gives the room.
    for (const side of [-1, 1]) strips.push({ x: cx + side * (w / 2 + 1), y: cy, z: wall + s.z + 1.4, len: h * 0.9, axis: 'y', way: [side, 0, 0.35], candela: 0.8, reach: 160, unseen: true })
  }
  return { strips, spots: [], halos }
}

// ---------- Doors and drawers ----------

/**
 * A door's or a drawer's front, x0…x1 across and y0…y1 up, from z out: in any look, with a knob, a bar or nothing (pushed
 * open). `pullAt`: where a bar or knob is (a drawer's in its middle, a door's by its free side).
 */
export function frontOn(k: Kit, g: THREE.Group, f: FaceOf, r: Rect, z: number, handle: 'none' | 'knob' | 'bar' = 'none', metal: Mat = k.q('#b08d55', 'metal'), pullAt: 'top' | 'left' | 'right' = 'top') {
  const [w, h] = [r.x1 - r.x0, r.y1 - r.y0]
  if (w < 1 || h < 1) return
  const relief = f.slats ? partReliefOf(f) : 1.9
  const mat = stuffMat(k, f.stuff)
  if (f.look === 'frames' || f.look === 'cane') {
    // A frame of four rails round a panel set into it: wood, or woven cane.
    const s = Math.min(5.5, w * 0.2, h * 0.24)
    for (const x of [r.x0 + s / 2, r.x1 - s / 2]) g.add(box(s, h, relief, x, r.y0, z + relief / 2, mat))
    for (const y of [r.y0, r.y1 - s]) g.add(box(w - 2 * s, s, relief, (r.x0 + r.x1) / 2, y, z + relief / 2, mat))
    g.add(box(w - 2 * s, h - 2 * s, 0.8, (r.x0 + r.x1) / 2, r.y0 + s, z + 0.6, f.look === 'cane' ? k.q('#d8bd8c', 'knit') : mat))
  } else if (f.slats) {
    const pieces = facePieces({ id: 'main', ...r, out: 0, face: f, pieces: [r] })
    faceOn(k, g, f, pieces, [r], z, relief)
  } else faceOn(k, g, { ...f, look: f.look === 'strips' ? 'panels' : f.look }, [r], [r], z, relief)
  handleOn(k, g, handle, r, z + relief, metal, pullAt)
}

/** A front's handle, on its face at z: a drawer's in its middle, a door's by its free side. */
export function handleOn(k: Kit, g: THREE.Group, handle: 'none' | 'knob' | 'bar', r: Rect, front: number, metal: Mat, pullAt: 'top' | 'left' | 'right' = 'top') {
  if (handle === 'none') return
  const [w, h] = [r.x1 - r.x0, r.y1 - r.y0]
  const [cx, cy] = [(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2]
  const side = pullAt === 'left' ? r.x0 + 4 : pullAt === 'right' ? r.x1 - 4 : cx
  if (handle === 'knob') knob(k, g, side, pullAt === 'top' ? cy : Math.max(cy, r.y1 - 12), front, metal)
  else if (pullAt === 'top') barHandle(k, g, Math.min(w * 0.45, 28), cx, h > 26 ? r.y1 - 6 : cy, front, false, metal)
  else barHandle(k, g, Math.min(h * 0.4, 28), side, cy, front, true, metal)
}

const partReliefOf = (f: FaceOf) => (f.slats ? slatRelief(f.slats) : f.def.relief)

/** Slats (or flutes) all round a drum of radius r, from y0 to y1, its middle at (x, z). */
export function drum(k: Kit, g: THREE.Group, f: FaceOf, r: number, y0: number, y1: number, x: number, z: number) {
  const mat = stuffMat(k, f.stuff)
  if (!f.slats) {
    g.add(cylinder(r, y1 - y0, x, y0, z, mat, 1, r, 64))
    return
  }
  const relief = slatRelief(f.slats)
  const inner = r - relief
  g.add(cylinder(inner + (f.slats.backing ? SLAT_BACKING : 0), y1 - y0, x, y0, z, f.slats.round ? mat : k.q(FELT, 'matte'), 1, inner + (f.slats.backing ? SLAT_BACKING : 0), 64))
  const n = Math.max(12, Math.round((2 * Math.PI * (r - f.slats.depth / 2)) / (f.slats.slat + f.slats.gap)))
  const bars: THREE.BufferGeometry[] = []
  for (let i = 0; i < n; i++) {
    const geo = slatShape([{ x0: -f.slats.slat / 2, x1: f.slats.slat / 2, y0, y1 }], f.slats, false, r - f.slats.depth)
    if (geo) bars.push(geo.rotateY((i / n) * Math.PI * 2).translate(x, 0, z))
  }
  const m = mesh(mergeGeometries(bars)!, mat)
  m.userData.laid = true
  g.add(m)
}

/** A point on a front seen from above, and the way it faces there. */
export interface FrontPoint {
  x: number
  z: number
  nx: number
  nz: number
}

/** A line of fronts seen from above, as points close enough together to look round, each facing out of it (to the left of the way it goes). */
export function frontPath(pts: { x: number; z: number }[]): FrontPoint[] {
  return pts.map((p, i) => {
    const [a, b] = [pts[Math.max(0, i - 1)], pts[Math.min(pts.length - 1, i + 1)]]
    const len = Math.hypot(b.x - a.x, b.z - a.z) || 1
    return { ...p, nx: -(b.z - a.z) / len, nz: (b.x - a.x) / len }
  })
}

/** Where `s` along a line of fronts is. */
function along(path: FrontPoint[], s: number): FrontPoint {
  let left = s
  for (let i = 0; i + 1 < path.length; i++) {
    const [a, b] = [path[i], path[i + 1]]
    const len = Math.hypot(b.x - a.x, b.z - a.z)
    if (left <= len || i + 2 === path.length) {
      const t = len ? Math.min(1, left / len) : 0
      const [nx, nz] = [a.nx + (b.nx - a.nx) * t, a.nz + (b.nz - a.nz) * t]
      const n = Math.hypot(nx, nz) || 1
      return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, nx: nx / n, nz: nz / n }
    }
    left -= len
  }
  return path[path.length - 1]
}
export const pathLength = (path: { x: number; z: number }[]) => path.slice(1).reduce((t, p, i) => t + Math.hypot(p.x - path[i].x, p.z - path[i].z), 0)

/** A front in any look along a line that may bend, from y0 to y1, standing out from it: slats each turned as it goes, the rest one bent board. */
export function frontAlong(k: Kit, g: THREE.Group, f: FaceOf, path: FrontPoint[], y0: number, y1: number) {
  const mat = stuffMat(k, f.stuff)
  const ribbon = (t0: number, t1: number, m: Mat) => {
    const out = path.map((p) => ({ x: p.x + p.nx * t1, z: p.z + p.nz * t1 }))
    const back = path.map((p) => ({ x: p.x + p.nx * t0, z: p.z + p.nz * t0 })).reverse()
    const shape = new THREE.Shape([...out, ...back].map((p) => new THREE.Vector2(p.x, -p.z)))
    const geo = new THREE.ExtrudeGeometry(shape, { depth: y1 - y0, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, y0, 0)
    g.add(mesh(geo, m))
  }
  if (!f.slats) return ribbon(0, 1.9, mat)
  const back = f.slats.backing ? SLAT_BACKING : 0
  if (back) ribbon(0, back, f.slats.round ? mat : k.q(FELT, 'matte'))
  const len = pathLength(path)
  const row = rowOf(f, len)
  const bars: THREE.BufferGeometry[] = []
  for (let i = 0; i < row.n; i++) {
    const p = along(path, row.from + i * (row.each + row.gap) + row.each / 2)
    const geo = slatShape([{ x0: -row.each / 2, x1: row.each / 2, y0, y1 }], f.slats, false, back)
    if (geo) bars.push(geo.rotateY(Math.atan2(p.nx, p.nz)).translate(p.x, 0, p.z))
  }
  if (!bars.length) return
  const m = mesh(mergeGeometries(bars)!, mat)
  m.userData.laid = true
  g.add(m)
}

/** A quarter round from one way to another, r across, round (cx, cz): from angle a0 to a1 (0 along x, 90° along z). */
export const arcPoints = (cx: number, cz: number, r: number, a0: number, a1: number, n = 12) =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = a0 + ((a1 - a0) * i) / n
    return { x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r }
  })

/** A board seen from above, its front right corner rounded by r, t thick from y: from the back wall at z0 to its front at z1. */
function cornered(x0: number, x1: number, z0: number, z1: number, r: number, t: number, y: number, mat: Mat) {
  const pts: { x: number; z: number }[] = [{ x: x0, z: z0 }, { x: x1, z: z0 }]
  for (let i = 0; i <= 14; i++) {
    const a = (i / 14) * (Math.PI / 2)
    pts.push({ x: x1 - r + Math.cos(a) * r, z: z1 - r + Math.sin(a) * r })
  }
  pts.push({ x: x0, z: z1 })
  const e = Math.min(0.25, t * 0.15)
  // (Its edges eased inside its size.)
  const mid = { x: (x0 + x1) / 2, z: (z0 + z1) / 2 }
  const inner = pts.map((p) => ({ x: p.x - Math.sign(p.x - mid.x) * e, z: p.z - Math.sign(p.z - mid.z) * e }))
  return slab(inner, [], t, e, y, 0, mat)
}

/** A nightstand in any style but the usual one (see bedsideOf), its free corner on its right. */
export function bedside(k: Kit, sym: PlanSymbol): THREE.Group {
  const g = new THREE.Group()
  const b = bedsideOf(sym)
  const [w, d, h] = [sym.width, sym.depth, sym.height]
  const back = -d / 2
  const body = stuffMat(k, b.body)
  const topMat = stuffMat(k, b.topOf)
  const metal = k.q(metalOf(sym.joinery?.metal, 'brass').hex, metalOf(sym.joinery?.metal, 'brass').look)
  const handle = sym.joinery?.handle ?? 'none'
  if (b.style === 'pedestal') {
    const r = b.corner
    g.add(cylinder(r * 0.7, b.y0, 0, 0, 0, k.q('#1d1c1b', 'satin'), 1, r * 0.7, 48))
    drum(k, g, b.front, r * 0.86, b.y0, b.y1, 0, 0)
    g.add(cylinder(r, b.top, 0, b.y1, 0, topMat, 1, r, 64))
  } else {
    if (b.style === 'shelf') g.add(cornered(-w / 2, w / 2, back, d / 2, 1.5, b.top, b.y1, topMat))
    else {
      const x1 = w / 2 - b.inset * (b.corner ? 1 : 0)
      const x0 = -w / 2
      const relief = b.front.slats ? slatRelief(b.front.slats) : 1.9
      const face = d / 2 - b.inset - relief
      const r = b.corner ? Math.max(0, b.corner - b.inset) : 0
      if (!FLOATING.has(b.style)) g.add(box(w - 6, b.y0, d - 6, 0, 0, -1, k.q('#1d1c1b', 'satin')))
      // Its box; one round the free corner, its fronts going round it and a little way back along its side.
      const ri = Math.max(1, r - relief)
      if (r) g.add(cornered(x0, x1 - relief, back, face, ri, b.y1 - b.y0, b.y0, body))
      else g.add(box(x1 - x0, b.y1 - b.y0, face - back, (x0 + x1) / 2, b.y0, (back + face) / 2, body))
      const line = r ? frontPath([...arcPoints(x1 - relief - ri, face - ri, ri, 0, Math.PI / 2), { x: x0 + 0.2, z: face }].reverse()) : null
      const n = Math.max(1, b.drawers)
      const each = (b.y1 - b.y0 - 0.4) / n
      for (let i = 0; i < n; i++) {
        const [y0, y1] = [b.y0 + 0.2 + i * each + 0.15, b.y0 + 0.2 + (i + 1) * each - 0.15]
        if (!line) frontOn(k, g, b.front, { x0: x0 + 0.2, x1: x1 - 0.2, y0, y1 }, face, handle, metal)
        else {
          frontAlong(k, g, b.front, line, y0, y1)
          handleOn(k, g, handle, { x0, x1: x1 - r, y0, y1 }, face + relief, metal)
        }
      }
      if (b.top) g.add(b.corner ? cornered(-w / 2, w / 2, back, d / 2, b.corner, b.top, b.y1, topMat) : cornered(-w / 2, w / 2, back, d / 2, 0.6, b.top, b.y1, topMat))
    }
  }
  if (b.lamp) tableLamp(k, g, b.style === 'pedestal' ? 0 : -w * 0.1, h, -d * 0.12, 40)
  books(k, g, w * (b.lamp ? 0.22 : 0.05), h, d * (b.style === 'pedestal' ? 0.05 : 0.08), [[15, 2.4, 10.5, 5], [13.5, 1.8, 10, 4]], 0.25)
  return g
}
