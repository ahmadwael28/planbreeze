/**
 * Wall panelling (a bed wall, a TV wall): on part of a wall or all of it, in one flat panel, in a thicker lower part with
 * a ledge and a flat one over it, in a middle part with other sides, or only low; each part in its own look; a headboard on
 * it, and lines of light. What's built of it is worked out here once: its pieces, cut round the doors, windows and columns
 * in its wall, and clear of curtains and open doors' leaves. The 3D view, the plan, the takeoff and the skirting all build
 * from those, and what hangs on the wall sits on their face (see seated).
 */
import { t } from '@/i18n'
import { leavesOf } from './curtains'
import { frameRound } from './doors'
import { pointInPolygon } from './geometry'
import { CREAM, faceOf, FACES, OAK, rowOf, slatRelief, stuffOf, TAUPE, WALNUT, WHITE } from './joinery'
import type { FaceOf, StuffOf } from './joinery'
import { ceilingHeightAt } from './lighting'
import { isOpen, keepBack, symbolPose } from './project'
import { NICHES, SYMBOL_MAP } from './symbols'
import type { Face, Floor, PanelHead, PanelLight, Panelling, PlanSymbol, Point, Room } from './types'
import { wallBehind } from './walls'

export const PANEL = 'wall-panel'

/** What's as usual where it isn't said (cm). */
export const PANEL_USUAL = { ledge: 120, middle: 200, otherOut: 2 }
export const LAYOUTS: Record<'flat' | 'ledge' | 'middle' | 'low', { name: string; hint: string }> = {
  flat: { name: 'One flat panel', hint: 'The same from edge to edge' },
  ledge: { name: 'With a ledge', hint: 'A thicker lower part with a ledge, a flat one over it' },
  middle: { name: 'A middle and sides', hint: 'A middle part, behind the bed or the TV, with other sides' },
  low: { name: 'Low only', hint: 'A low panel, with a board along its top' },
}

/** A headboard's looks: how far each stands out, its usual channels or squares, and what it can be made of. */
export const HEADS: Record<PanelHead['look'], { name: string; out: number; n: number; kinds: ('fabric' | 'wood')[] }> = {
  channels: { name: 'Channels', out: 8, n: 8, kinds: ['fabric'] },
  squares: { name: 'Squares', out: 7, n: 5, kinds: ['fabric'] },
  plain: { name: 'Plain', out: 7, n: 1, kinds: ['fabric'] },
  wood: { name: 'Wood', out: 3, n: 1, kinds: ['wood'] },
}
export const HEAD_USUAL = { width: 200, height: 106 }
/** A headboard starts this far off the floor (the bed hides what's under it). */
export const HEAD_FROM = 12

/** The board along a ledge or a low panel's top: how thick, and how high the lip in front of it that hides its light. */
export const BOARD = 2
export const LIP = 3
/** The cornice a line of light under the top is up behind: how high, and how far it stands out past the face. */
export const CORNICE = { h: 6, out: 6 }
/** How wide an upright line of light is, set into the face. */
export const LINE = 1.4

/** From left to right (x) and from the floor up (y), seen from the room; the panelling's middle at x 0. */
export interface Rect {
  x0: number
  x1: number
  y0: number
  y1: number
}

export interface PanelPart extends Rect {
  id: 'main' | 'lower' | 'upper' | 'middle' | 'side'
  /** How far its face is from the wall. */
  out: number
  face: FaceOf
  /** What's there of it, round what's in its way. */
  pieces: Rect[]
}

/** A board along the top of a part: a ledge's, a low panel's, or the lip a line of light on top is behind. */
export interface PanelBoard {
  x0: number
  x1: number
  /** Its top. */
  y: number
  out: number
  /** Whether it has a lip in front, a line of light behind it. */
  lip: boolean
}

export interface PanelLine {
  id: PanelLight
  x: number
  y: number
  /** How far its middle is from the wall. */
  z: number
  len: number
  axis: 'x' | 'y'
  /** The way it shines: right, up, out. */
  way: [number, number, number]
}

export interface PanelBuilt {
  /** The wall it's on (none: it's nowhere near one). */
  room?: Room
  edge?: number
  /** How high it goes. */
  top: number
  parts: PanelPart[]
  head?: Rect & { back: number; out: number; look: PanelHead['look']; stuff: StuffOf; n: number }
  boards: PanelBoard[]
  /** Along the top, hiding a line of light that washes down. */
  cornice: { x0: number; x1: number; y: number; out: number }[]
  lines: PanelLine[]
  /** Light round the edges of something (`of`), on what's behind it: how far from the wall, how far it spreads, and where there's anything for it to fall on. */
  glows: { id: 'edges' | 'head'; of: Rect; z: number; spread: number; on: Rect[] }[]
  trim: StuffOf
  /** What stopped it short of where it was put. */
  stopped: Set<'end' | 'opening' | 'column' | 'curtain' | 'leaf'>
}

/** A panelling's choices, each settled. */
export function panelOf(sym: PlanSymbol) {
  const p: Panelling = sym.panel ?? {}
  const layout: keyof typeof LAYOUTS = p.layout ?? 'flat'
  const face: Face = p.face ?? { look: 'fine' }
  const main = faceOf(face)
  const other = faceOf(p.other ?? face)
  const ledge = Math.min(p.ledge ?? PANEL_USUAL.ledge, 400)
  const middle = Math.min(p.middle ?? PANEL_USUAL.middle, sym.width)
  const head = p.head && { look: p.head.look, width: p.head.width ?? HEAD_USUAL.width, height: p.head.height ?? HEAD_USUAL.height, n: p.head.n ?? HEADS[p.head.look].n, stuff: stuffOf(p.head.stuff ?? (p.head.look === 'wood' ? main.stuff.kind === 'wood' ? `wood:${main.stuff.id}` : FACES.fine.usual : TAUPE)) }
  // What its boards and ends are made of: what it is itself, or oak where that's cloth or metal.
  const own = main.stuff.kind === 'fabric' || main.stuff.kind === 'metal' ? stuffOf(FACES.fine.usual) : main.stuff
  return {
    layout,
    face: main,
    other,
    // No thinner than its look is.
    out: Math.max(sym.depth, main.def.relief),
    otherOut: Math.max(p.otherOut ?? PANEL_USUAL.otherOut, other.def.relief),
    ledge,
    middle,
    head,
    at: p.at ?? 0,
    trim: p.trim ? stuffOf(p.trim) : own,
    lights: new Set(sym.led ? (p.lights ?? ['top', 'ledge']) : []),
  }
}

/** Which lines of light a panelling can have, laid out as it is. */
export function panelLights(sym: PlanSymbol): PanelLight[] {
  const p = sym.panel ?? {}
  const layout = p.layout ?? 'flat'
  const face = faceOf(p.face ?? { look: 'fine' })
  const other = faceOf(p.other ?? p.face ?? { look: 'fine' })
  const jointed = (f: FaceOf) => !!f.def.size && !f.across && f.look !== 'squares'
  return [
    ...(layout === 'ledge' ? (['ledge'] as const) : []),
    ...(sym.toCeiling ? [] : (['top'] as const)),
    ...(layout === 'low' ? [] : (['under'] as const)),
    ...(jointed(face) || (layout !== 'flat' && layout !== 'low' && jointed(other)) ? (['joints'] as const) : []),
    'sides',
    'edges',
    ...(p.head ? (['head'] as const) : []),
  ]
}

/** What's in the way of panelling on its wall: over this much of it, this far from the wall (and nearer than that far). */
interface InWay extends Rect {
  z0: number
  z1: number
  why: 'end' | 'opening' | 'column' | 'curtain' | 'leaf'
}

/** A plan's points as an item against a wall sees them: x along it, z out from the wall behind it. */
function toLocal(sym: PlanSymbol, pose: { x: number; y: number; rotation: number }, depth: number) {
  const r = (pose.rotation * Math.PI) / 180
  const [c, s] = [Math.cos(r), Math.sin(r)]
  const f = sym.flipX ? -1 : 1
  return {
    back: (p: Point) => {
      const [dx, dy] = [p.x - pose.x, p.y - pose.y]
      return { x: f * (dx * c + dy * s), z: -dx * s + dy * c + depth / 2 }
    },
    out: (x: number, z: number): Point => {
      const [lx, ly] = [f * x, z - depth / 2]
      return { x: pose.x + lx * c - ly * s, y: pose.y + lx * s + ly * c }
    },
  }
}

const ALL = { y0: -1, y1: 1e4 }

/** Everything in the way on the wall behind an item: the wall's ends and corners, openings, columns, curtains, leaves. */
function inTheWay(sym: PlanSymbol, floor: Floor, room: Room, reach: number, across = sym.width): InWay[] {
  const pose = symbolPose(sym, floor.rooms)
  const { back, out } = toLocal(sym, pose, sym.depth)
  const way: InWay[] = []
  const w = across / 2
  // Where there's no wall right behind it, or the room turns in front of it (a corner, a column in its outline).
  const pts = room.points.map(back)
  const xs = [-w, w, ...pts.filter((p) => p.z > -3 && p.z < reach + 1).map((p) => p.x)].filter((x) => x >= -w && x <= w).sort((a, b) => a - b)
  for (let i = 0; i + 1 < xs.length; i++) {
    const [a, b] = [xs[i], xs[i + 1]]
    if (b - a < 0.05) continue
    const m = (a + b) / 2
    const inside = (z: number) => pointInPolygon(out(m, z), room.points)
    const wall = room.points.some((_, k) => {
      if (isOpen(room, k)) return false
      const [p, q] = [pts[k], pts[(k + 1) % pts.length]]
      return Math.abs(p.z) < 1.5 && Math.abs(q.z) < 1.5 && Math.min(p.x, q.x) < m && Math.max(p.x, q.x) > m
    })
    if (!wall) way.push({ x0: a, x1: b, ...ALL, z0: 0, z1: 1e4, why: 'end' })
    else if (!inside(Math.max(0.5, reach - 0.3)) && inside(0.3)) {
      // Something of the outline stands in front: as far as it leaves clear.
      let z = 0.3
      while (z < reach && inside(z)) z += 0.5
      way.push({ x0: a, x1: b, ...ALL, z0: z, z1: 1e4, why: 'end' })
    }
  }
  const box = (o: PlanSymbol) => {
    const p = symbolPose(o, floor.rooms)
    const r = (p.rotation * Math.PI) / 180
    const [hw, hd] = [o.width / 2, o.depth / 2]
    const cs = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([x, y]) => back({ x: p.x + x * Math.cos(r) - y * Math.sin(r), y: p.y + x * Math.sin(r) + y * Math.cos(r) }))
    return { x0: Math.min(...cs.map((c) => c.x)), x1: Math.max(...cs.map((c) => c.x)), z0: Math.min(...cs.map((c) => c.z)), z1: Math.max(...cs.map((c) => c.z)) }
  }
  for (const o of floor.symbols) {
    if (o.id === sym.id) continue
    const def = SYMBOL_MAP.get(o.type)
    if (def?.wall) {
      const p = symbolPose(o, floor.rooms)
      const turn = ((p.rotation - pose.rotation) * Math.PI) / 180
      if (Math.abs(Math.sin(turn)) < 0.02) {
        const deep = p.wallThickness ?? o.depth
        const c = back(p)
        // In this wall, round its frame. (A niche only where it's cut into this side of it.)
        if (Math.abs(c.z + deep / 2) < deep / 2 + 1 && !(NICHES.has(o.type) && (o.flipY ? -1 : 1) * Math.sign(Math.cos(turn)) < 0)) {
          const f = NICHES.has(o.type) ? 0 : frameRound(o)
          const sill = o.elevation ?? def.sill ?? 0
          way.push({ x0: c.x - o.width / 2 - f, x1: c.x + o.width / 2 + f, y0: sill > 0.5 ? sill - f : -1, y1: sill + o.height + f, z0: 0, z1: 1e4, why: 'opening' })
        }
      }
      // Open, its leaf (and the handle on it) mustn't meet it, either.
      for (const leaf of leavesOf(o, floor.rooms)) {
        const [h, f, tip] = [back(leaf.hinge), back(leaf.face), back(leaf.tip)]
        if (Math.abs(tip.z - h.z) > Math.abs(tip.x - h.x)) continue
        way.push({ x0: Math.min(h.x, tip.x) - 1, x1: Math.max(h.x, tip.x) + 1, ...ALL, z0: Math.min(h.z, f.z, tip.z) - 5, z1: Math.max(h.z, f.z, tip.z), why: 'leaf' })
      }
    } else if (o.type === 'wall-post' || o.type === 'column' || o.type === 'partition') {
      way.push({ ...box(o), y0: -1, y1: o.partial ? o.height : 1e4, why: 'column' })
    } else if (o.type === 'curtain' || o.type === 'blind') {
      const b = box(o)
      // (Its cloth hangs about the middle of its depth.)
      const slack = o.depth / 4
      way.push({ x0: b.x0 - 1, x1: b.x1 + 1, z0: b.z0 + slack, z1: b.z1 - slack, ...ALL, why: 'curtain' })
    }
  }
  return way.filter((b) => b.x1 > -w + 0.05 && b.x0 < w - 0.05 && b.z1 > 0.2)
}

/** What's left of a part round what's in its way, and up to the ceiling (`ceilingAt`, x along it), in upright pieces. */
function cut(r: Rect, holes: InWay[], ceilingAt: (x: number) => number): Rect[] {
  const steps: number[] = []
  let [x, h] = [r.x0 + 0.1, ceilingAt(r.x0 + 0.1)]
  while (x < r.x1 - 0.1) {
    const nx = Math.min(r.x1 - 0.1, x + 10)
    const nh = ceilingAt(nx)
    if (Math.abs(nh - h) > 0.01) {
      let [a, b] = [x, nx]
      while (b - a > 0.25) {
        const m = (a + b) / 2
        if (Math.abs(ceilingAt(m) - h) > 0.01) b = m
        else a = m
      }
      steps.push((a + b) / 2)
    }
    ;[x, h] = [nx, nh]
  }
  const xs = [r.x0, r.x1, ...steps, ...holes.flatMap((q) => [q.x0, q.x1])].filter((v) => v >= r.x0 && v <= r.x1).sort((a, b) => a - b)
  const out: Rect[] = []
  const piece = (x0: number, x1: number, y0: number, y1: number) => {
    if (y1 - y0 <= 0.5) return
    const next = out.find((p) => Math.abs(p.x1 - x0) < 0.01 && Math.abs(p.y0 - y0) < 0.01 && Math.abs(p.y1 - y1) < 0.01)
    if (next) next.x1 = x1
    else out.push({ x0, x1, y0, y1 })
  }
  for (let i = 0; i + 1 < xs.length; i++) {
    const [a, b] = [xs[i], xs[i + 1]]
    if (b - a < 0.01) continue
    const m = (a + b) / 2
    const top = Math.min(r.y1, ceilingAt(m))
    let y = r.y0
    for (const q of holes.filter((q) => q.x0 < m && q.x1 > m).sort((p, s) => p.y0 - s.y0)) {
      if (q.y0 > y) piece(a, b, y, Math.min(q.y0, top))
      y = Math.max(y, q.y1)
    }
    piece(a, b, y, top)
  }
  return out.filter((p) => p.x1 - p.x0 > 0.5)
}

/** The stretches along x of the pieces that come up to `y` (or down to it). */
const reaching = (pieces: Rect[], y: number, end: 'y0' | 'y1') => pieces.filter((p) => Math.abs(p[end] - y) < 0.6)

const built = new WeakMap<Floor, Map<string, PanelBuilt>>()

/** Everything there is of a panelling where it stands. */
export function panelBuilt(sym: PlanSymbol, floor: Floor): PanelBuilt {
  let known = built.get(floor)
  if (!known) built.set(floor, (known = new Map()))
  const at = floor.symbols.includes(sym) ? known.get(sym.id) : undefined
  if (at) return at
  const made = build(sym, floor)
  if (floor.symbols.includes(sym)) known.set(sym.id, made)
  return made
}

function build(sym: PlanSymbol, floor: Floor): PanelBuilt {
  const p = panelOf(sym)
  const pose = symbolPose(sym, floor.rooms)
  const on = wallBehind(pose, sym.depth, floor.rooms)
  const { out } = toLocal(sym, pose, sym.depth)
  const w = sym.width / 2
  // Up to the ceiling or as high as it's set, but never through it.
  const wanted = sym.toCeiling && p.layout !== 'low' ? Infinity : sym.height
  const ceilingAt = (z: number) => (x: number) => ceilingHeightAt(floor, out(x, z / 2))
  const mid = ceilingAt(p.out)(0)
  const top = Math.min(wanted, mid)
  const { lights } = p
  const under = lights.has('under') && p.layout !== 'low'
  const capped = !(sym.toCeiling && p.layout !== 'low') && (lights.has('top') || p.layout === 'low')
  // Its parts, as if there were nothing in the way.
  const whole = { x0: -w, x1: w, y0: 0, y1: Math.min(wanted, floor.height) }
  // (Under the board along its top, where it has one.)
  if (capped) whole.y1 -= BOARD
  const raw: Omit<PanelPart, 'pieces'>[] =
    p.layout === 'ledge' && p.ledge < top - 5
      ? [
          { id: 'lower', ...whole, y1: p.ledge - BOARD, out: p.out, face: p.face },
          { id: 'upper', ...whole, y0: p.ledge, out: p.otherOut, face: p.other },
        ]
      : p.layout === 'middle' && p.middle < sym.width - 2
        ? (() => {
            const [a, b] = [Math.max(-w, p.at - p.middle / 2), Math.min(w, p.at + p.middle / 2)]
            const side = { id: 'side' as const, ...whole, out: p.otherOut, face: p.other }
            return [
              { id: 'middle' as const, ...whole, x0: a, x1: b, out: p.out, face: p.face },
              ...(a > -w + 1 ? [{ ...side, x1: a }] : []),
              ...(b < w - 1 ? [{ ...side, x0: b }] : []),
            ]
          })()
        : [{ id: 'main', ...whole, out: p.out, face: p.face }]
  const deepest = Math.max(...raw.map((r) => r.out))
  const way = on ? inTheWay(sym, floor, on.room, deepest) : []
  const stopped: PanelBuilt['stopped'] = new Set()
  const parts: PanelPart[] = raw.map((r) => {
    const holes = way.filter((b) => b.z0 < r.out - 0.2)
    for (const b of holes) if (b.y0 < r.y1 && b.y1 > r.y0 && !(b.why === 'column' && b.z1 < 0.5)) stopped.add(b.why)
    return { ...r, pieces: cut(r, holes, ceilingAt(r.out)) }
  })

  // The boards along its ledge and its top, over what comes up to them.
  const boards: PanelBoard[] = []
  const lower = parts.find((r) => r.id === 'lower')
  if (lower) for (const q of reaching(lower.pieces, lower.y1, 'y1')) boards.push({ x0: q.x0, x1: q.x1, y: p.ledge, out: p.out, lip: lights.has('ledge') })
  if (capped)
    for (const r of parts) if (r.id !== 'lower') for (const q of reaching(r.pieces, r.y1, 'y1')) boards.push({ x0: q.x0, x1: q.x1, y: r.y1 + BOARD, out: lights.has('top') ? Math.max(r.out, 4) : r.out, lip: lights.has('top') })

  // A cornice along the top, for the light behind it.
  const cornice: PanelBuilt['cornice'] = []
  if (under)
    for (const r of parts)
      if (r.id !== 'lower') {
        const high = Math.max(0, ...r.pieces.map((q) => q.y1))
        for (const q of r.pieces) if (q.y1 > high - 40) cornice.push({ x0: q.x0, x1: q.x1, y: q.y1, out: r.out + CORNICE.out })
      }

  // Its headboard, on the part that's behind it, up to as high as it's set.
  let head: PanelBuilt['head']
  if (p.head) {
    const [a, b] = [Math.max(-w, p.at - p.head.width / 2), Math.min(w, p.at + p.head.width / 2)]
    const y1 = Math.min(p.head.height, top)
    const behind = parts.filter((r) => r.pieces.some((q) => q.x1 > a + 1 && q.x0 < b - 1 && q.y1 > HEAD_FROM + 5 && q.y0 < y1 - 1))
    if (b - a > 20 && y1 > HEAD_FROM + 10 && behind.length) {
      const at = Math.max(...behind.map((r) => r.out))
      const floated = lights.has('head') ? 2.5 : 0
      head = { x0: a, x1: b, y0: HEAD_FROM, y1, back: at + floated, out: at + floated + HEADS[p.head.look].out, look: p.head.look, stuff: p.head.stuff, n: Math.max(1, Math.round(p.head.n)) }
    }
  }

  // Its lines of light.
  const lines: PanelLine[] = []
  for (const b of boards)
    if (b.lip) lines.push({ id: b.y === p.ledge && lower ? 'ledge' : 'top', x: (b.x0 + b.x1) / 2, y: b.y + 0.6, z: b.out - 2.6, len: b.x1 - b.x0 - 2, axis: 'x', way: [0, 1, -0.25] })
  for (const c of cornice) lines.push({ id: 'under', x: (c.x0 + c.x1) / 2, y: c.y - 1.6, z: c.out - 3.2, len: c.x1 - c.x0 - 2, axis: 'x', way: [0, -1, -0.2] })
  const upright = (id: 'joints' | 'sides', x: number, from: PanelPart[]) => {
    for (const r of from)
      for (const q of r.pieces)
        if (q.x0 < x - LINE / 2 && q.x1 > x + LINE / 2 && q.y1 - q.y0 > 12) lines.push({ id, x, y: (q.y0 + q.y1 - (under ? CORNICE.h : 0)) / 2, z: r.out, len: q.y1 - q.y0 - (under ? CORNICE.h : 0) - 2, axis: 'y', way: [0, 0, 1] })
  }
  if (lights.has('joints'))
    for (const r of parts) {
      if (!r.face.def.size || r.face.across || r.face.look === 'squares') continue
      const row = rowOf(r.face, r.x1 - r.x0)
      for (let i = 1; i < row.n; i++) upright('joints', r.x0 + i * (row.each + row.gap) - row.gap / 2, [r])
    }
  if (lights.has('sides')) {
    const half = p.layout === 'middle' ? p.middle / 2 - LINE * 2 : (p.head?.width ?? PANEL_USUAL.middle) / 2 + 4
    for (const s of [-1, 1]) upright('sides', p.at + s * half, parts.filter((r) => r.id !== 'side'))
  }
  // Its glows, round its edges on the wall, and round its headboard on its face.
  const glows: PanelBuilt['glows'] = []
  const pieces = parts.flatMap((r) => r.pieces)
  if (lights.has('edges') && pieces.length) {
    const of = { x0: Math.min(...pieces.map((q) => q.x0)), x1: Math.max(...pieces.map((q) => q.x1)), y0: Math.min(...pieces.map((q) => q.y0)), y1: Math.max(...pieces.map((q) => q.y1)) }
    const spread = 34
    const round = { x0: of.x0 - spread, x1: of.x1 + spread, y0: 0, y1: Math.min(of.y1 + spread, floor.height) }
    const holes = on ? inTheWay(sym, floor, on.room, 1, 2 * Math.max(-round.x0, round.x1)).filter((b) => b.z0 < 0.8) : []
    glows.push({ id: 'edges', of, z: 0.4, spread, on: cut(round, holes, ceilingAt(1)) })
  }
  if (head && lights.has('head')) {
    const spread = 22
    const back = head.back - 2.5
    const r = { x0: head.x0 - spread, x1: head.x1 + spread, y0: 0, y1: head.y1 + spread }
    const onto = parts.filter((q) => Math.abs(q.out - back) < 0.1).flatMap((q) => q.pieces)
    glows.push({ id: 'head', of: head, z: back + 0.4, spread, on: onto.map((q) => ({ x0: Math.max(q.x0, r.x0), x1: Math.min(q.x1, r.x1), y0: Math.max(q.y0, r.y0), y1: Math.min(q.y1, r.y1) })).filter((q) => q.x1 - q.x0 > 1 && q.y1 - q.y0 > 1) })
  }
  return { room: on?.room, edge: on?.edge, top: Math.max(0, ...parts.flatMap((r) => r.pieces.map((q) => q.y1))) + (capped ? BOARD : 0), parts, head, boards, cornice, lines, glows, trim: p.trim, stopped }
}

/**
 * The pieces a part's face is made of (its slats, panels, channels…), each cut to what there is of the part; slats only
 * where they're whole, and clear of the lines of light set into it.
 */
export function facePieces(r: PanelPart, lines: PanelLine[] = []): Rect[] {
  const f = r.face
  const row = rowOf(f, f.across ? r.y1 - r.y0 : r.x1 - r.x0)
  const grooves = lines.filter((l) => l.axis === 'y' && l.x > r.x0 && l.x < r.x1 && Math.abs(l.z - r.out) < 0.1).map((l) => [l.x - LINE / 2 - 0.3, l.x + LINE / 2 + 0.3])
  const out: Rect[] = []
  // Across, too: squares as high as they're wide, near enough.
  const cols = f.look === 'squares' ? rowOf(f, r.y1 - r.y0) : null
  for (let i = 0; i < row.n; i++) {
    const a = (f.across ? r.y0 : r.x0) + row.from + i * (row.each + row.gap)
    const b = a + row.each
    for (const q of r.pieces) {
      if (f.across) {
        const [y0, y1] = [Math.max(a, q.y0), Math.min(b, q.y1)]
        if (y1 - y0 < (f.slats ? row.each - 0.05 : 0.5)) continue
        let x = q.x0
        for (const [g0, g1] of grooves.filter(([g0, g1]) => g1 > q.x0 && g0 < q.x1).sort((m, n) => m[0] - n[0])) {
          if (g0 - x > 0.5) out.push({ x0: x, x1: g0, y0, y1 })
          x = Math.max(x, g1)
        }
        if (q.x1 - x > 0.5) out.push({ x0: x, x1: q.x1, y0, y1 })
        continue
      }
      let [x0, x1] = [Math.max(a, q.x0), Math.min(b, q.x1)]
      if (x1 - x0 < (f.slats ? row.each - 0.05 : 0.5)) continue
      if (f.slats && grooves.some(([g0, g1]) => g1 > x0 && g0 < x1)) continue
      // (A panel ends where a line of light beside it starts.)
      const cuts: [number, number][] = []
      for (const [g0, g1] of grooves.filter(([g0, g1]) => g1 > x0 && g0 < x1).sort((m, n) => m[0] - n[0])) {
        if (g0 - x0 > 0.5) cuts.push([x0, g0])
        x0 = Math.max(x0, g1)
      }
      if (x1 - x0 > 0.5) cuts.push([x0, x1])
      for (const [c0, c1] of cuts)
        for (let k = 0; k < (cols?.n ?? 1); k++) {
          const y0 = cols ? Math.max(q.y0, r.y0 + k * cols.each) : q.y0
          const y1 = cols ? Math.min(q.y1, r.y0 + (k + 1) * cols.each) : q.y1
          if (y1 - y0 > 0.5) out.push({ x0: c0, x1: c1, y0, y1 })
        }
      x1 = b
    }
  }
  return out
}

/** How far a part's front stands out over what it's fixed on: its board or cushion, or its slats and their backing. */
export const partRelief = (r: PanelPart) => (r.face.slats ? slatRelief(r.face.slats) : r.face.def.relief)

/** How far from the wall the panelling's face is over an area of it (0: none of it there). */
export function faceOutAt(b: PanelBuilt, r: Rect): number {
  const over = (q: Rect) => q.x0 < r.x1 - 0.5 && q.x1 > r.x0 + 0.5 && q.y0 < r.y1 - 0.5 && q.y1 > r.y0 + 0.5
  let out = 0
  for (const p of b.parts) if (p.out > out && p.pieces.some(over)) out = p.out
  if (b.head && b.head.out > out && over(b.head)) out = b.head.out
  return out
}

/** Where on the plan a point of a panelling is: x along it, z out from the wall. */
export const panelPoint = (sym: PlanSymbol, floor: Floor) => toLocal(sym, symbolPose(sym, floor.rooms), sym.depth).out

/** The panellings on a floor. */
export const panels = (floor: Floor) => floor.symbols.filter((s) => s.type === PANEL)

// ---------- What hangs on it ----------

/** Things on a wall that panelling isn't put behind: what it stops at. */
const NOT_ON = new Set(['curtain', 'blind', 'wall-post', PANEL])

/** Whether something hangs on the wall, so panelling there comes behind it. */
const hangs = (s: PlanSymbol) => !s.wall && !s.room && !NOT_ON.has(s.type) && (!!SYMBOL_MAP.get(s.type)?.wallMount || (s.type === 'tv' && (s.elevation ?? 100) > 1))

const seatedFloors = new WeakMap<Floor, Floor>()
const seatedItems = new WeakMap<PlanSymbol, PlanSymbol[]>()

/**
 * A floor as it's seen: what hangs on a wall under panelling, out on its face instead of behind it. In the plan each stays
 * where it was put, on the wall, so it's back there when the panelling goes. (The same floor where there's none; and an
 * item moved as far as before is the same one, so nothing's built again for it.)
 */
export function seated(floor: Floor): Floor {
  const list = panels(floor)
  if (!list.length) return floor
  const known = seatedFloors.get(floor)
  if (known) return known
  const on = list.map((p) => ({ p, b: panelBuilt(p, floor), pose: symbolPose(p, floor.rooms) }))
  let moved = false
  const symbols = floor.symbols.map((s) => {
    if (!hangs(s)) return s
    let best: { x: number; y: number } | null = null
    let far = 0
    for (const { p, b, pose } of on) {
      const turn = ((s.rotation - pose.rotation) * Math.PI) / 180
      if (Math.cos(turn) < 0.99) continue
      const local = toLocal(p, pose, p.depth)
      const c = local.back(s)
      const gap = c.z - s.depth / 2
      const y0 = s.elevation ?? SYMBOL_MAP.get(s.type)?.elevation ?? 0
      const out = faceOutAt(b, { x0: c.x - s.width / 2, x1: c.x + s.width / 2, y0, y1: y0 + Math.max(1, s.height) })
      const by = out - gap
      if (gap < -3 || gap > out || by < 0.1 || by <= far) continue
      far = by
      best = local.out(c.x, c.z + by)
    }
    if (!best) return s
    moved = true
    const { x, y } = best
    const before = seatedItems.get(s)?.find((q) => Math.abs(q.x - x) < 0.01 && Math.abs(q.y - y) < 0.01)
    if (before) return before
    const item = { ...s, x, y }
    seatedItems.set(s, [...(seatedItems.get(s) ?? []), item])
    return item
  })
  const next = moved ? { ...floor, symbols } : floor
  seatedFloors.set(floor, next)
  return next
}

/** A panelling's faces for something `h` high from `y0` up to stand against: each from a to b along it, its way into the room. */
export function panelFaces(floor: Floor, room: Room, y0: number, h: number): { a: Point; b: Point }[] {
  return panels(floor).flatMap((p) => {
    const b = panelBuilt(p, floor)
    if (b.room?.id !== room.id) return []
    const { out } = toLocal(p, symbolPose(p, floor.rooms), p.depth)
    const over = (q: Rect) => q.y0 < y0 + h - 1 && q.y1 > y0 + 1
    const faces = b.parts.flatMap((r) => r.pieces.filter(over).map((q) => ({ x0: q.x0, x1: q.x1, z: r.out })))
    if (b.head && over(b.head)) faces.push({ x0: b.head.x0, x1: b.head.x1, z: b.head.out })
    return faces.map((f) => ({ a: out(f.x0, f.z), b: out(f.x1, f.z) }))
  })
}

/**
 * The clear stretch of wall round a panelling: between the wall's ends, its doors and windows, its columns and curtains.
 * Where it goes to cover the whole of it.
 */
export function clearWall(sym: PlanSymbol, floor: Floor): { x: number; y: number; width: number } | null {
  const pose = symbolPose(sym, floor.rooms)
  const on = wallBehind(pose, sym.depth, floor.rooms)
  if (!on) return null
  const wide = 5000
  const holes = inTheWay(sym, floor, on.room, Math.max(sym.depth, panelOf(sym).otherOut), wide)
    .filter((b) => b.z0 < sym.depth - 0.2)
    .sort((a, b) => a.x0 - b.x0)
  const free: [number, number][] = []
  let x = -wide / 2
  for (const b of holes) {
    if (b.x0 - x > 10) free.push([x, b.x0])
    x = Math.max(x, b.x1)
  }
  if (wide / 2 - x > 10) free.push([x, wide / 2])
  if (!free.length) return null
  const off = ([a, b]: [number, number]) => Math.max(0, a, -b)
  const [a, b] = free.reduce((p, q) => (off(q) < off(p) ? q : p))
  const c = toLocal(sym, pose, sym.depth).out((a + b) / 2, sym.depth / 2)
  const r1 = (n: number) => Math.round(n * 100) / 100
  return { x: r1(c.x), y: r1(c.y), width: r1(b - a) }
}

/** What stopped a panelling, for a line under its size. */
export function stoppedBy(b: PanelBuilt): string {
  const what = [
    b.stopped.has('opening') && t('a door or window'),
    b.stopped.has('column') && t('a column'),
    b.stopped.has('curtain') && t('a curtain'),
    b.stopped.has('leaf') && t('an open door’s leaf'),
    b.stopped.has('end') && t('the end of the wall'),
  ].filter(Boolean)
  return what.length ? t('It stops at {what}.', { what: what.join(t(', ')) }) : ''
}

// ---------- What stands against it ----------

/** Whether something stands on the floor, so it can't be where panelling is. */
export function stands(s: PlanSymbol): boolean {
  const def = SYMBOL_MAP.get(s.type)
  return !!def && !s.wall && !s.room && !def.wall && !def.fixture && !hangs(s) && !NOT_ON.has(s.type) && !['label', 'person', 'column', 'partition', 'beam', 'gypsum-box'].includes(s.type)
}

/** How near and how far from the wall behind a panelling an item is, and what it's over there. */
function reachOf(p: PlanSymbol, floor: Floor, s: PlanSymbol): Rect & { z0: number } {
  const { back } = toLocal(p, symbolPose(p, floor.rooms), p.depth)
  const r = (s.rotation * Math.PI) / 180
  const cs = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => {
    const [x, y] = [(i * s.width) / 2, (j * s.depth) / 2]
    return back({ x: s.x + x * Math.cos(r) - y * Math.sin(r), y: s.y + x * Math.sin(r) + y * Math.cos(r) })
  })
  const y0 = s.elevation ?? SYMBOL_MAP.get(s.type)?.elevation ?? 0
  return { x0: Math.min(...cs.map((c) => c.x)), x1: Math.max(...cs.map((c) => c.x)), y0, y1: y0 + Math.max(1, s.height), z0: Math.min(...cs.map((c) => c.z)) }
}

/**
 * A floor after a change to its panellings (one put up, made thicker, given a headboard, taken down), with what stands
 * against them where it can be: off the wall where panelling's come between, and still up against its face as that moves.
 */
export function standClear(before: Floor, after: Floor): Floor {
  if (before === after) return after
  const [was, now] = [panels(before), panels(after)]
  const changed = [...new Set([...was, ...now].map((p) => p.id))].map((id) => ({ from: was.find((p) => p.id === id), to: now.find((p) => p.id === id) })).filter((c) => c.from !== c.to)
  if (!changed.length) return after
  const to = new Map<string, Point>()
  for (const s of after.symbols) {
    if (!stands(s)) continue
    const old = before.symbols.find((q) => q.id === s.id)
    // (Moved in the same change, it's where it was meant to be, but for what's now in its way.)
    const still = !!old && old.x === s.x && old.y === s.y && old.rotation === s.rotation
    for (const c of changed) {
      const [a, b] = [c.from && { r: reachOf(c.from, before, old ?? s), built: panelBuilt(c.from, before) }, c.to && { r: reachOf(c.to, after, s), built: panelBuilt(c.to, after) }]
      const face = a ? faceOutAt(a.built, a.r) : 0
      const against = still && !!a && face > 0 && Math.abs(a.r.z0 - face) < 1
      const next = b ? faceOutAt(b.built, b.r) : 0
      const move = (p: PlanSymbol, floor: Floor, z: number) => {
        const local = toLocal(p, symbolPose(p, floor.rooms), p.depth)
        const at = local.back(s)
        const { x, y } = local.out(at.x, at.z + z)
        const r1 = (n: number) => Math.round(n * 100) / 100
        to.set(s.id, { x: r1(x), y: r1(y) })
      }
      if (next > 0 && b!.r.z0 > -3 && (b!.r.z0 < next - 0.1 || (against && b!.r.z0 < next + 60 && c.from!.rotation === c.to!.rotation && b!.r.z0 - next > 0.1))) move(c.to!, after, next - b!.r.z0)
      else if (!next && against) move(c.from!, before, -a!.r.z0)
    }
  }
  return to.size ? { ...after, symbols: after.symbols.map((s) => (to.has(s.id) ? { ...s, ...to.get(s.id)! } : s)) } : after
}

// ---------- Ready-made looks ----------

export interface PanelLook {
  id: string
  name: string
  /** What it sets (its width, where it is and its headboard's size stay). */
  depth: number
  /** Up to the ceiling, or this high. */
  height: number | 'ceiling'
  panel: Omit<Panelling, 'head' | 'at' | 'middle' | 'lights'> & { lights?: PanelLight[] }
  /** Its headboard's look, where it has one. */
  head: PanelHead['look']
  headStuff: string
}

export const PANEL_LOOKS: PanelLook[] = [
  { id: 'low', name: 'Oak slats with a line of light', depth: 10, height: 122, panel: { layout: 'low', face: { look: 'fine' }, lights: ['top'] }, head: 'channels', headStuff: TAUPE },
  { id: 'ledge', name: 'Up to the ceiling, a lit ledge', depth: 10, height: 'ceiling', panel: { layout: 'ledge', face: { look: 'fine' }, lights: ['ledge'] }, head: 'channels', headStuff: TAUPE },
  { id: 'glow', name: 'Walnut, a glow round it', depth: 4, height: 210, panel: { face: { look: 'panels', stuff: WALNUT, size: 80 }, lights: ['edges'] }, head: 'plain', headStuff: 'fabric:#d9cfbf' },
  { id: 'brass', name: 'Upholstered, with brass', depth: 5, height: 'ceiling', panel: { face: { look: 'strips', stuff: 'fabric:#d9cfbf', size: 55, metal: 'brass' }, lights: ['under'] }, head: 'plain', headStuff: TAUPE },
  { id: 'lines', name: 'Flat panels, upright lines of light', depth: 5, height: 'ceiling', panel: { face: { look: 'panels', stuff: OAK, size: 85 }, lights: ['joints'] }, head: 'channels', headStuff: 'fabric:#ece4d6' },
  { id: 'fluted', name: 'White fluted', depth: 4, height: 'ceiling', panel: { face: { look: 'fluted', stuff: WHITE }, lights: ['under'] }, head: 'squares', headStuff: 'fabric:#d9cfbf' },
  { id: 'classic', name: 'Classic frames', depth: 3, height: 'ceiling', panel: { face: { look: 'frames', stuff: CREAM } }, head: 'squares', headStuff: 'fabric:#8f8f8d' },
  { id: 'marble', name: 'Marble, slatted sides', depth: 6, height: 'ceiling', panel: { layout: 'middle', face: { look: 'stone' }, other: { look: 'fine', stuff: WALNUT }, otherOut: 3, lights: ['sides'] }, head: 'plain', headStuff: 'fabric:#48494b' },
]

/** Put a ready-made look on a panelling: all of how it looks at once, its place, width and headboard's size kept. */
export function wearLook(s: PlanSymbol, look: PanelLook) {
  const { head, at, middle } = s.panel ?? {}
  // (Its back stays on the wall.)
  keepBack(s, look.depth)
  s.depth = look.depth
  if (look.height === 'ceiling') s.toCeiling = true
  else {
    delete s.toCeiling
    s.height = look.height
  }
  s.panel = structuredClone({
    ...look.panel,
    ...(middle && { middle }),
    ...(at && { at }),
    ...(head && { head: { look: look.head, stuff: look.headStuff, ...(head.width && { width: head.width }), ...(head.height && { height: head.height }) } }),
  })
  if (look.panel.lights) s.led = true
  else delete s.led
}

/** The look a panelling's wearing, if it's just as one of them is. */
export function lookOf(sym: PlanSymbol): string | undefined {
  const same = (l: PanelLook) => {
    const worn = { ...structuredClone(sym) } as PlanSymbol
    wearLook(worn, l)
    const key = (s: PlanSymbol) => JSON.stringify([s.depth, s.toCeiling ? 0 : s.height, !!s.toCeiling, !!s.led, panelKey(s)])
    return key(worn) === key(sym)
  }
  return PANEL_LOOKS.find(same)?.id
}
const panelKey = (s: PlanSymbol) => {
  const p = panelOf(s)
  return [p.layout, p.face, p.layout === 'flat' || p.layout === 'low' ? 0 : p.other, p.head, [...p.lights].sort()]
}
