/**
 * An extractor fan's shapes in 3D, from what it is (see `fanBuilt` in model/fans): turned rings and curved blades, a grille
 * of rounded bars. In cm, round its own middle: x across, y up and z into the room, from where its two halves meet (or the
 * back of its face). Each is made once and shared by all that are alike: never change one in place.
 */
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { bladeAt, BLADES, FAN_KINDS, GLASS_T, hubOf, OPENING } from '@/model/fans'
import type { FanBuilt } from '@/model/fans'
import { sheet } from './shapes'

/** What a part's made of. */
export type FanStuff = 'white' | 'blades' | 'grey' | 'dark' | 'black' | 'steel'

export interface FanPart {
  geo: THREE.BufferGeometry
  stuff: FanStuff
  /** The side of the window it's on: the room's (1), or outside (-1). */
  side: 1 | -1
  /** Too small to matter to the light in the room. */
  small: boolean
}

/** The flaps outside a square one: one shape, hinged along its top at each of these heights, this far out; how far each swings out (radians). */
export interface FanFlaps {
  part: FanPart
  tops: number[]
  z: number
  angle: number
}

const made = new Map<string, { parts: FanPart[]; flaps?: FanFlaps }>()

/** A fan's parts, and its flaps if it has any. */
export function fanShapes(b: FanBuilt): { parts: FanPart[]; flaps?: FanFlaps } {
  const key = [b.kind, b.size, b.scale.toFixed(3), b.cord.toFixed(1)].join()
  let shapes = made.get(key)
  if (!shapes) {
    // (One that doesn't fit is a little smaller at every move of a window's edge: those aren't worth keeping.)
    if (made.size > 40) made.clear()
    made.set(key, (shapes = b.kind === 'round' ? round(b) : square(b)))
  }
  return shapes
}

// ---------------------------------------------------------------------------

/** A point of a turned shape's section: how far out from the middle, how far into the room, and (a square one) how rounded its corners are. */
type Step = [out: number, z: number, corner?: number]

/** Going round once: the points of a circle, or of a square with rounded corners, `out` from the middle, and the way each faces. */
function around(squared: boolean, n: number, out: number, corner = 0) {
  if (!squared) {
    return Array.from({ length: n + 1 }, (_, i) => {
      const a = (i / n) * Math.PI * 2
      return [Math.cos(a) * out, Math.sin(a) * out, Math.cos(a), Math.sin(a)]
    })
  }
  const r = Math.min(corner, out)
  const each = n / 4
  const points = [0, 1, 2, 3].flatMap((q) =>
    Array.from({ length: each + 1 }, (_, i) => {
      const a = ((q + i / each) * Math.PI) / 2
      const [sx, sy] = [q === 0 || q === 3 ? 1 : -1, q < 2 ? 1 : -1]
      return [sx * (out - r) + Math.cos(a) * r, sy * (out - r) + Math.sin(a) * r, Math.cos(a), Math.sin(a)]
    }),
  )
  return [...points, points[0]]
}

/**
 * A section swept round the axis through the window: a circle, or a square. Going into the room along it, it's seen from
 * outside; going out, from inside. A point given twice is an edge.
 */
function turned(section: Step[], { squared = false, n = squared ? 24 : 72 }: { squared?: boolean; n?: number } = {}): THREE.BufferGeometry {
  // The way each point of the section faces: out from the middle, and into the room.
  const facing = section.map((_, j) => {
    const sum = [0, 0]
    for (const k of [j - 1, j]) {
      const [a, b] = [section[k], section[k + 1]]
      if (!a || !b) continue
      const l = Math.hypot(b[0] - a[0], b[1] - a[1])
      // (At an edge, only what's on this side of it counts.)
      if (l < 1e-6) {
        if (k === j) break
        sum.fill(0)
        continue
      }
      sum[0] += (b[1] - a[1]) / l
      sum[1] -= (b[0] - a[0]) / l
    }
    const l = Math.hypot(sum[0], sum[1]) || 1
    return [sum[0] / l, sum[1] / l]
  })
  const [pos, nor, index]: number[][] = [[], [], []]
  let per = 0
  section.forEach(([out, z, corner], j) => {
    const ring = around(squared, n, out, corner)
    per = ring.length
    for (const [x, y, nx, ny] of ring) {
      pos.push(x, y, z)
      nor.push(nx * facing[j][0], ny * facing[j][0], facing[j][1])
    }
  })
  for (let j = 0; j + 1 < section.length; j++) {
    if (Math.hypot(section[j][0] - section[j + 1][0], section[j][1] - section[j + 1][1]) < 1e-6) continue
    for (let i = 0; i + 1 < per; i++) {
      const [a, c] = [j * per + i, (j + 1) * per + i]
      if (section[j][0] > 0) index.push(a, a + 1, c)
      if (section[j + 1][0] > 0) index.push(a + 1, c + 1, c)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2))
  g.setIndex(index)
  return g
}

/** From one point to another round a quarter of an ellipse, leaving the first along z (`up`) or square to it. */
function quarter([a, za]: Step, [b, zb]: Step, up: boolean, n = 8): Step[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = ((i / n) * Math.PI) / 2
    return up ? [b + (a - b) * Math.cos(t), za + (zb - za) * Math.sin(t)] : [a + (b - a) * Math.sin(t), zb + (za - zb) * Math.cos(t)]
  })
}

/** A bar rounded all along it, `long` from end to end: along x, or up. */
function bar(long: number, thick: number, deep: number, at: [number, number, number], upright = false) {
  const g = new THREE.CylinderGeometry(0.5, 0.5, long, 10, 1, true)
  if (upright) g.scale(thick, 1, deep)
  else {
    g.rotateZ(Math.PI / 2)
    g.scale(1, thick, deep)
  }
  return g.translate(...at)
}

const block = (w: number, h: number, d: number, at: [number, number, number], turn = 0) => {
  const g = new THREE.BoxGeometry(w, h, d)
  if (turn) g.rotateZ(turn)
  return g.translate(...at)
}

/** Several shapes as one, all as big as `scale` says. */
function whole(geos: THREE.BufferGeometry[], scale: number) {
  for (const g of geos) g.clearGroups()
  const g = mergeGeometries(geos)
  geos.forEach((x) => x.dispose())
  g.scale(scale, scale, scale)
  // Shared from one build to the next (see ModelStore).
  g.userData.kept = true
  return g
}

/** The blades on their hub, reaching `reach` out, `z` the middle of them, `front` how far the hub's dome comes out in front of that. */
function blades(kind: FanBuilt['kind'], reach: number, z: number, front: number) {
  const hub = hubOf(kind) * reach
  const deep = reach * 0.2
  const all: THREE.BufferGeometry[] = []
  for (let b = 0; b < BLADES; b++) {
    const turn = (b / BLADES) * Math.PI * 2 + Math.PI / 2
    all.push(
      sheet(12, 24, (u, v) => {
        // Round its section: along its front from one edge to the other, and back behind.
        const t = v * Math.PI * 2
        const s = -Math.cos(t)
        const { r, a } = bladeAt(kind, u, s)
        const out = r * reach
        // Twisted: steeper at the hub than at its tip, one edge nearer the room; and hollow in the middle.
        const steep = 1 - 0.42 * u
        const thin = 0.13 * Math.sin(t) * Math.sqrt(Math.max(0, 1 - u ** 24))
        return [Math.cos(a + turn) * out, Math.sin(a + turn) * out, z + deep * (s * steep + 0.3 * (1 - s * s) * (0.4 + 0.6 * u)) + thin]
      }),
    )
  }
  const top: Step = [hub, z + deep * 0.7]
  all.push(turned([[hub * 0.96, z - deep * 1.2], top, ...quarter(top, [hub * 0.42, z + front], true, 9).slice(1), [0, z + front + 0.12]], { n: 48 }))
  // The cap over its shaft.
  all.push(turned([[hub * 0.24, z + front], [hub * 0.24, z + front + 0.3], [hub * 0.24, z + front + 0.3], [0, z + front + 0.36]], { n: 24 }))
  return all
}

/** Round, clamped in the glass. */
function round(b: FanBuilt): { parts: FanPart[] } {
  const { inside, outside } = FAN_KINDS[0]
  const R = b.across / b.scale / 2
  const reach = b.size / 2
  const open = reach * OPENING
  const g = GLASS_T / 2
  const face = g + inside
  // The ring: up from the glass and over in one soft curve, fuller toward its opening, and back in.
  const crest: Step = [open + (R - open) * 0.46, face]
  const lip: Step = [open, g + inside * 0.7]
  const ring = turned([[R - 0.15, g], [R, g + 0.3], ...quarter([R, g + 0.3], crest, true, 14).slice(1), ...quarter(crest, lip, false, 9).slice(1), [open + 0.12, g + 1]])
  // Dark behind the blades, down to where it narrows outside.
  const back = -g - outside + 0.5
  const well = turned([[open + 0.12, g + 1.1], [open + 0.12, -2.4], [R * 0.56, back], [R * 0.56, back], [0, back]], { n: 48 })
  const arms = [0, 1, 2].map((i) => {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 2
    return block(open * 0.75, 1, 0.8, [Math.cos(a) * open * 0.62, Math.sin(a) * open * 0.62, -2.7], a)
  })
  // Outside: the other half, narrowing to its cowl, and its guard over the opening there.
  const [mouth, end] = [R * 0.57, -g - outside]
  const shell = turned([[mouth - 0.7, end + 0.9], [mouth - 0.7, end + 0.15], [mouth - 0.55, end], [mouth - 0.1, end], [mouth + 0.25, end + 0.2], [R * 0.9, -g - 2.5], [R * 0.97, -g - 1.9], [R, -g - 1.2], [R, -g - 0.25], [R - 0.2, -g]])
  const wire = 0.17
  const guard = [
    ...[0.3, 0.5, 0.7, 0.9].map((q) => new THREE.TorusGeometry((mouth - 0.6) * q, wire, 6, 48).translate(0, 0, end + 0.3)),
    ...[0, 1, 2, 3].map((i) => bar(2 * mouth - 1.2, wire * 2, wire * 2, [0, 0, 0]).rotateZ((i * Math.PI) / 4).translate(0, 0, end + 0.45)),
    turned([[mouth * 0.2, end + 0.5], [mouth * 0.2, end + 0.1], [mouth * 0.2, end + 0.1], [0, end + 0.1]].map(([o, z]): Step => [o, z]), { n: 24 }),
  ]
  // The cord that turns it on, from under its ring.
  const cord = b.cord / b.scale
  const hang = g + inside * 0.86
  const string = [
    bar(cord + 1.2, 0.16, 0.16, [0, -R + 1.2 - (cord + 1.2) / 2, hang], true),
    turned([[0, -0.75], [0.3, -0.7], [0.36, -0.3], [0.2, 0.55], [0, 0.6]], { n: 14 }).rotateX(-Math.PI / 2).translate(0, -R - cord + 0.6, hang),
  ]
  const s = b.scale
  return {
    parts: [
      { geo: whole([ring], s), stuff: 'white', side: 1, small: false },
      { geo: whole([well], s), stuff: 'dark', side: 1, small: false },
      { geo: whole(blades('round', reach, 0.5, reach * 0.3), s), stuff: 'blades', side: 1, small: true },
      { geo: whole(arms, s), stuff: 'grey', side: 1, small: true },
      { geo: whole(string, s), stuff: 'white', side: 1, small: true },
      { geo: whole([shell], s), stuff: 'white', side: -1, small: false },
      { geo: whole([turned([[0, end + 0.8], [mouth - 0.65, end + 0.8]], { n: 32 })], s), stuff: 'dark', side: -1, small: false },
      { geo: whole(guard, s), stuff: 'white', side: -1, small: true },
    ],
  }
}

/** Square, screwed on in place of the glass. */
function square(b: FanBuilt): { parts: FanPart[]; flaps: FanFlaps } {
  const { inside: face, outside } = FAN_KINDS[1]
  const [H, body] = [b.across / b.scale / 2, b.through / b.scale / 2]
  const reach = b.size / 2
  const open = reach * OPENING
  // Its frame, eased all round its front; the grille's in it, `rim` in from its edge.
  const [ease, corner, rim] = [0.9, 1.6, 1.95]
  const inset = (out: number, z: number): Step => [out, z, Math.max(0.2, corner - (H - out))]
  const over = quarter([H, face - ease], [H - ease, face], true, 7).map(([o, z]) => inset(o, z))
  const frame = turned([inset(H - 0.1, 0), inset(H, 0.12), ...over, inset(H - rim + 0.25, face), inset(H - rim, face - 0.25), inset(H - rim - 0.1, 0.9)], { squared: true, n: 32 })
  // Behind the grille: a plate, curving in to the opening its blades turn in.
  const ring = open + 1
  const plate = new THREE.Shape([new THREE.Vector2(-1, -1), new THREE.Vector2(1, -1), new THREE.Vector2(1, 1), new THREE.Vector2(-1, 1)].map((p) => p.multiplyScalar(H - rim)))
  plate.holes.push(new THREE.Path(around(false, 72, ring).map(([x, y]) => new THREE.Vector2(x, y)).reverse()))
  const flat = new THREE.ShapeGeometry(plate).translate(0, 0, 0.95)
  const inlet = turned(quarter([ring, 0.95], [open, -0.2], false, 6))
  const end = -outside
  const well = turned([[open, -0.15], [open, end + 1], [open, end + 1], [0, end + 1]], { n: 48 })
  const across = 2 * (H - rim) + 0.2
  const n = 20
  const pitch = (2 * (H - rim)) / (n + 0.4)
  const bars = Array.from({ length: n }, (_, i) => bar(across, pitch * 0.4, 0.75, [0, (i - (n - 1) / 2) * pitch, face - 0.6]))
  const ribs = [-0.62, 0, 0.62].map((x) => bar(across, 0.5, 0.8, [x * (H - rim), 0, face - 0.72], true))
  const at = H - 1.15
  const corners = [-1, 1].flatMap((x) => [-1, 1].map((y): [number, number] => [x * at, y * at]))
  const heads = corners.map(([x, y]) => turned([[0.44, face - 0.05], [0.42, face + 0.08], [0.26, face + 0.17], [0, face + 0.2]], { n: 18 }).translate(x, y, 0))
  const slots = corners.flatMap(([x, y], i) => [0, Math.PI / 2].map((a) => block(0.46, 0.09, 0.06, [x, y, face + 0.185], a + 0.4 + i * 0.7)))
  // Outside: its black body, and the flaps over the end of it.
  const box = (out: number, z: number): Step => [out, z, Math.max(0.2, 1 - (body - out))]
  const shell = turned([box(body - 0.9, end + 1), box(body - 0.9, end), box(body - 0.9, end), box(body - 0.35, end), box(body, end + 0.35), box(body, 0)], { squared: true })
  const backing = turned([[0, end + 0.9, 0], [body - 0.85, end + 0.9, 0.2]], { squared: true, n: 8 })
  const s = b.scale
  const flapH = (2 * body - 0.5) / 3
  return {
    parts: [
      { geo: whole([frame, flat, inlet], s), stuff: 'white', side: 1, small: false },
      { geo: whole([well], s), stuff: 'dark', side: 1, small: false },
      { geo: whole(blades('square', reach, -1, reach * 0.24), s), stuff: 'blades', side: 1, small: true },
      { geo: whole([...bars, ...ribs], s), stuff: 'white', side: 1, small: true },
      { geo: whole(heads, s), stuff: 'steel', side: 1, small: true },
      { geo: whole(slots, s), stuff: 'dark', side: 1, small: true },
      { geo: whole([shell], s), stuff: 'black', side: -1, small: false },
      { geo: whole([backing], s), stuff: 'dark', side: -1, small: false },
    ],
    flaps: {
      part: { geo: whole([flap(2 * body - 0.6, flapH - 0.1)], s), stuff: 'black', side: -1, small: true },
      tops: [0, 1, 2].map((i) => (body - 0.25 - i * flapH) * s),
      z: end * s,
      angle: (40 * Math.PI) / 180,
    },
  }
}

/** A flap hanging from its hinge at the origin, its inner face at z 0: a thin wedge, thickest at its hinge, a lip along its foot. */
function flap(w: number, h: number) {
  const g = new THREE.BoxGeometry(w, h, 1).toNonIndexed()
  const p = g.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    const top = p.getY(i) > 0
    p.setXYZ(i, p.getX(i), p.getY(i) - h / 2, p.getZ(i) > 0 ? 0 : top ? -0.75 : -0.25)
  }
  g.computeVertexNormals()
  const lip = new THREE.BoxGeometry(w, 0.3, 0.5).toNonIndexed().translate(0, -h + 0.15, -0.25)
  g.clearGroups()
  lip.clearGroups()
  return mergeGeometries([g, lip])
}
