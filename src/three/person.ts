/**
 * A person, sculpted (see sculpt): a sweater, trousers and sneakers on a body of real proportions, standing, sitting or
 * lying. Every measure is an adult's (175 cm tall, 45 across the shoulders), scaled to who it is.
 */
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { laid } from './surfaces'
import { bone, egg, lump, melt, paired, placed, sculpt, within } from './sculpt'
import type { Field, P3 } from './sculpt'

export interface Figure {
  /** How tall, and how wide across the shoulders (cm). */
  height: number
  width: number
  pose: 'stand' | 'sit' | 'lie'
  longHair: boolean
  /** Sitting: how high the seat is (0: the floor), and how far they lean back; lying: how far the head's raised (radians). */
  seat: number
  lean: number
  /** In shoes, or in socks. */
  shoes: boolean
  /** Which of a few small differences between one person and the next (how the head's turned): any number. */
  vary: number
}

export type Stuff = 'skin' | 'lips' | 'hair' | 'top' | 'trousers' | 'shoes' | 'soles' | 'laces' | 'white' | 'iris' | 'pupil'
/** Those with nothing to them close up: no texture to lay. */
const SMOOTH = new Set<Stuff>(['skin', 'lips', 'white', 'iris', 'pupil'])

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const p3 = (v: THREE.Vector3): P3 => [v.x, v.y, v.z]
const lerp = THREE.MathUtils.lerp
const smooth = (a: number, b: number, x: number) => THREE.MathUtils.smoothstep(x, a, b)

/** Where a limb of two lengths bends, from `a` to `b`, its joint toward `pole`. */
function joint(a: THREE.Vector3, b: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3) {
  const to = b.clone().sub(a)
  const d = Math.min(to.length(), (l1 + l2) * 0.999)
  to.normalize()
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d)
  const off = Math.sqrt(Math.max(0, l1 * l1 - along * along))
  const side = pole.clone().addScaledVector(to, -pole.dot(to)).normalize()
  return a.clone().addScaledVector(to, along).addScaledVector(side, off)
}

/** Turned so its y runs along `y`, its z as near `z` as it can be, at `at`, `s` times the size. */
function frame(at: THREE.Vector3, y: THREE.Vector3, z: THREE.Vector3, s: number) {
  const Y = y.clone().normalize()
  const X = Y.clone().cross(z).normalize()
  const Z = X.clone().cross(Y)
  return new THREE.Matrix4().makeBasis(X, Y, Z).scale(V(s, s, s)).setPosition(at)
}

/** A body's outline going up: how wide and deep it is, and how far forward its middle, at each height. */
type Ring = [y: number, rx: number, rz: number, z: number]

/** A trunk through these rings (a little squarer than an ellipse), smooth between them, cut off at the ends. */
function trunk(rings: Ring[]): Field {
  const n = rings.length
  const slopes = [1, 2, 3].map((k) => rings.map((_, i) => {
    const [a, b] = [rings[Math.max(0, i - 1)], rings[Math.min(n - 1, i + 1)]]
    return (b[k] - a[k]) / (b[0] - a[0])
  }))
  const r = [0, 0, 0]
  return (x, y, z) => {
    const h = Math.max(rings[0][0], Math.min(rings[n - 1][0], y))
    let i = 0
    while (i < n - 2 && h > rings[i + 1][0]) i++
    const [a, b] = [rings[i], rings[i + 1]]
    const l = b[0] - a[0]
    const t = (h - a[0]) / l
    const [t2, t3] = [t * t, t * t * t]
    for (let k = 0; k < 3; k++)
      r[k] = (2 * t3 - 3 * t2 + 1) * a[k + 1] + (t3 - 2 * t2 + t) * l * slopes[k][i] + (3 * t2 - 2 * t3) * b[k + 1] + (t3 - t2) * l * slopes[k][i + 1]
    const u = Math.abs(x) / r[0]
    const v = Math.abs(z - r[2]) / r[1]
    const q = Math.pow(Math.pow(u, 2.3) + Math.pow(v, 2.3), 1 / 2.3)
    // (How far off it is, by how it's sloped there.)
    const round = q < 1e-6 ? -Math.min(r[0], r[1]) : (q - 1) * Math.min(Math.hypot(x, z - r[2]) / q, 1.4 * Math.min(r[0], r[1]))
    return Math.max(round, rings[0][0] - y, y - rings[n - 1][0])
  }
}

/** A face's outline at a height: how far forward it is in the middle, how wide (half) and where along it it's widest, and its back. */
type Slice = [y: number, front: number, half: number, widest: number, back: number]

/** The front of a head, brow to chin, through these slices (from the bottom up), smooth between them. */
function mask(slices: Slice[]): Field {
  const n = slices.length
  const slopes = [1, 2, 3, 4].map((k) => slices.map((_, i) => {
    const [a, b] = [slices[Math.max(0, i - 1)], slices[Math.min(n - 1, i + 1)]]
    return (b[k] - a[k]) / (b[0] - a[0])
  }))
  const r = [0, 0, 0, 0]
  return (x, y, z) => {
    const h = Math.max(slices[0][0], Math.min(slices[n - 1][0], y))
    let i = 0
    while (i < n - 2 && h > slices[i + 1][0]) i++
    const [a, b] = [slices[i], slices[i + 1]]
    const l = b[0] - a[0]
    const t = (h - a[0]) / l
    const [t2, t3] = [t * t, t * t * t]
    for (let k = 0; k < 4; k++)
      r[k] = (2 * t3 - 3 * t2 + 1) * a[k + 1] + (t3 - 2 * t2 + t) * l * slopes[k][i] + (3 * t2 - 2 * t3) * b[k + 1] + (t3 - t2) * l * slopes[k][i + 1]
    const [front, half, widest, back] = r
    const long = z > widest ? front - widest : widest - back
    const q = Math.pow(Math.pow(Math.abs(x) / half, 2.15) + Math.pow(Math.abs(z - widest) / long, 2.15), 1 / 2.15)
    const round = q < 1e-6 ? -Math.min(half, long) : (q - 1) * Math.min(Math.hypot(x, z - widest) / q, 1.3 * Math.min(half, long))
    return Math.max(round, slices[0][0] - y, y - slices[n - 1][0])
  }
}

/** A head without its features, 23.3 from chin to crown, its middle at the eyes' height between the ears, looking toward z. */
function skullOf(her: boolean): Field {
  const skull = egg([0, 3.3, -1.2], [7.2, 8.4, 9.3])
  const front = mask(
    her
      ? [
          [-10.7, 7.4, 1.9, 6.0, 4.9],
          [-9.9, 8.2, 2.9, 4.9, 3.4],
          [-8.6, 8.05, 4.0, 3.2, 1.2],
          [-6.5, 8.35, 5.15, 1.2, -1.6],
          [-4.4, 8.1, 5.95, 0.6, -3.2],
          [-2.2, 7.85, 6.5, 0.5, -4],
          [0, 7.7, 6.55, 0.4, -4.4],
          [2, 8.2, 6.6, 0.2, -4.6],
          [5, 8.0, 6.3, 0, -4.6],
        ]
      : [
          [-10.8, 7.7, 2.4, 6.0, 4.8],
          [-9.9, 8.5, 3.6, 4.7, 3.0],
          [-8.5, 8.2, 4.8, 3.0, 0.8],
          [-6.5, 8.45, 5.75, 1.0, -1.8],
          [-4.4, 8.15, 6.3, 0.6, -3.2],
          [-2.2, 7.9, 6.65, 0.5, -4],
          [0, 7.8, 6.7, 0.4, -4.4],
          [2, 8.5, 6.75, 0.2, -4.6],
          [5, 8.0, 6.4, 0, -4.6],
        ],
  )
  return (x, y, z) => melt(skull(x, y, z), front(x, y, z), 1.8)
}

/** How the mouth curves, going out from its middle: its line, and the edges of the lips above and below it. */
const MOUTH = 2.4
const mouthAt = (x: number) => -6.5 + 0.24 * (x / MOUTH) ** 2
const lipTop = (x: number) => mouthAt(x) + 0.52 * Math.max(0, 1 - (x / MOUTH) ** 2) ** 0.75 - 0.09 * Math.exp(-((x / 0.4) ** 2))
const lipBottom = (x: number) => mouthAt(x) - 0.68 * Math.max(0, 1 - (x / (MOUTH * 0.9)) ** 2) ** 0.75

/** An eye's middle, and its radius. */
const EYE: P3 = [3.15, 0, 6.1]
const BALL = 1.22
/** How far open they are (half). */
const openTo = (her: boolean) => (her ? 0.58 : 0.52)

/** The same with its face, but for the ears. */
function faceOf(skull: Field, her: boolean): Field {
  const cheek = paired(egg([3.8, -3.1, 5.1], [2.3, 2.5, 2.0]))
  const brow = paired(bone([1.4, 2.1, 7.5], [4.5, 2.0, 6.0], her ? 0.5 : 0.7, her ? 0.45 : 0.6))
  const socket = paired(egg([3.0, 0.25, 9.05], [1.9, 1.1, her ? 1.75 : 1.85]))
  const n = her ? 0.88 : 1
  const nose = lump(
    0.8,
    bone([0, 0.9, 7.35], [0, -2.9, 9.2], 0.62 * n, 0.74 * n),
    egg([0, -3.5, 9.35], [0.98 * n, 0.84 * n, 0.95]),
    paired(egg([(her ? 0.92 : 1.05) * n, -3.9, 8.3], [0.56 * n, 0.55, 0.9])),
  )
  // Up into it from underneath, either side of the middle.
  const nostril = paired(egg([0.58 * n, -4.6, 8.95], [0.33 * n, 0.95, 0.5]))
  const upperLip = paired(bone([0.4, -6.18, 8.18], [1.9, -6.36, 7.55], 0.4, 0.16))
  const lowerLip = paired(bone([0, -6.88, 8.1], [1.6, -6.62, 7.6], 0.46, 0.18))
  // The lids, close round the ball, and the eye's opening in them.
  const lids = paired(egg(EYE, [1.62, 1.42, 1.4]))
  const slit = paired(egg([EYE[0], EYE[1] - 0.03, EYE[2] + 1.4], [1.42, openTo(her), 1.5]))
  return (x, y, z) => {
    let d = skull(x, y, z)
    // (Nothing on it stands out further, or goes deeper.)
    if (z < 2 || d > 4.5 || d < -3.5) return d
    d = melt(melt(d, cheek(x, y, z), 2.6), brow(x, y, z), 1.8)
    d = within(d, -socket(x, y, z), 1.7)
    d = melt(d, nose(x, y, z), 0.9)
    d = melt(d, melt(upperLip(x, y, z), lowerLip(x, y, z), 0.15), 0.7)
    // Where the lips meet.
    const m = Math.abs(x)
    if (z > 6 && m < 2.6) d += 0.16 * Math.exp(-(((y - mouthAt(m)) / 0.16) ** 2)) * (1 - smooth(1.4, 2.3, m))
    d = within(d, -nostril(x, y, z), 0.12)
    d = melt(d, lids(x, y, z), 0.8)
    return within(d, -slit(x, y, z), 0.1)
  }
}

const EAR: Field = (() => {
  const shell = egg([0, -0.9, 0], [0.66, 3.05, 1.8])
  const hollow = egg([0.8, -0.5, 0.25], [0.62, 1.9, 0.95])
  const lobe = egg([-0.1, -3.3, 0.55], [0.55, 0.95, 0.85])
  return (x, y, z) => {
    // (Turned out from the head, its top further back.)
    const a = x - 6.95 + 0.32 * (z + 0.6)
    const b = z + 0.6 + (y + 0.8) * 0.18
    return melt(within(shell(a, y, b), -hollow(a, y, b), 0.4), lobe(a, y, b), 0.5)
  }
})()

/** Parts of the head made finer than what's round them: a box, and how fine (cm). */
type Patch = [lo: P3, hi: P3, step: number]
const FEATURES: Patch = [[-5.1, -8.2, 4.0], [5.1, 1.9, 12], 0.42]
const EYES: Patch[] = [-1, 1].map((s) => [[s * EYE[0] - 1.8, -1.5, 5.0], [s * EYE[0] + 1.8, 1.5, 8.6], 0.23])
const NOSE: Patch = [[-2.1, -5.2, 7.2], [2.1, -2.8, 11], 0.21]

/** The surface of a field, without what's in `but` (made by itself, finer). */
function around(f: Field, [lo, hi, step]: Patch, but: Patch[]) {
  const g = sculpt(f, lo, hi, step)
  const p = g.getAttribute('position').array
  const inside = (i: number, [a, b]: Patch) => {
    for (let k = 0; k < 3; k++) if (p[i * 3 + k] < a[k] + 0.3 || p[i * 3 + k] > b[k] - 0.3) return false
    return true
  }
  const [from, to] = [g.index!.array, [] as number[]]
  for (let i = 0; i < from.length; i += 3) {
    const [a, b, c] = [from[i], from[i + 1], from[i + 2]]
    if (!but.some((q) => inside(a, q) && inside(b, q) && inside(c, q))) to.push(a, b, c)
  }
  g.setIndex(to)
  return g
}

/** A coat over a face, `thick`, inside an outline seen from the front. */
const coat = (face: Field, outline: (x: number, y: number) => number, thick: number): Field => (x, y, z) => {
  const o = outline(Math.abs(x), y)
  return o > 1.5 || z < 3 ? Math.max(o, 3 - z, 0.5) : within(face(x, y, z) - thick, o, thick)
}
const lipsOn = (face: Field) => coat(face, (x, y) => Math.max(y - lipTop(x), lipBottom(x) - y, x - 2.25) * 0.85, 0.075)
const browsOn = (face: Field, her: boolean) => coat(face, (x, y) => {
  const t = Math.min(1, Math.max(0, (x - 1.35) / 3.7))
  const middle = 2.35 + 0.3 * Math.sin(t * 2.6) - 0.2 * t
  const half = (her ? 0.19 : 0.27) * smooth(-0.12, 0.12, t) * (1 - 0.7 * smooth(0.4, 1, t))
  return Math.max(Math.abs(y - middle) - half, 1.35 - x, x - 5.05)
}, 0.09)

interface Head {
  skull: Field
  face: Field
}
const heads = new Map<boolean, Head>()
function headOf(her: boolean): Head {
  let h = heads.get(her)
  if (!h) {
    const skull = skullOf(her)
    heads.set(her, (h = { skull, face: faceOf(skull, her) }))
  }
  return h
}

/** Something that goes from value to value round the head, `a` from the front (0) to the back (π). */
const round = (list: [a: number, v: number][]) => (a: number) => {
  let i = 1
  while (i < list.length - 1 && a > list[i][0]) i++
  const [p, q] = [list[i - 1], list[i]]
  return lerp(p[1], q[1], smooth(p[0], q[0], a))
}

/** Grooves between locks of hair, falling from the crown. */
function locks(x: number, y: number, z: number, deep: number) {
  const a = Math.atan2(x + 0.8, z + 3.5)
  const far = smooth(4, 9, Math.hypot(x + 0.8, z + 3.5))
  return deep * far * (Math.sin(a * 13 + 2 * Math.sin(a * 4 + y * 0.12)) * 0.65 + Math.sin(a * 22 + 1.5 * Math.sin(a * 7 - y * 0.2)) * 0.35)
}

/** Where hair starts, going round the head: over the forehead, down to a sideburn, round the ear, down the nape. */
const HAIRLINE = round([[0, 6.3], [0.55, 6.7], [0.95, 4.6], [1.2, 0.2], [1.36, -1.6], [1.5, 0.9], [1.75, 1.9], [2.05, 0.2], [2.35, -4.6], [2.7, -7.2], [3.15, -7.8]])
const short = (skull: Field): Field => {
  const front = egg([-0.4, 8.7, 1.8], [6.0, 2.75, 5.2])
  return (x, y, z) => {
    const d = skull(x, y, z)
    if (d > 7 || d < -2.5) return d - 1.5
    // Short at its edges, longer up.
    const h = y - HAIRLINE(Math.atan2(Math.abs(x), z + 1))
    const thick = h < 0 ? h * 0.45 : 0.1 + 0.6 * smooth(0, 5, h) + 0.2 * smooth(0, 1.2, h)
    const e = d - thick
    return melt(e, front(x, y, z), 2.4) + locks(x, y, z, 0.24 * smooth(0.3, 3, h))
  }
}

/** `drop`: how far below the eyes it falls, behind the shoulders. */
const long = (skull: Field, drop: number): Field => {
  const line = round([[0, 6.6], [0.5, 6.2], [0.9, 3.0], [1.15, -3], [1.4, -9], [3.15, -12]])
  const top = egg([0, 8.6, 0.6], [6.6, 3.1, 6.8])
  const fall = trunk([
    [-drop, 6.2, 2.6, -6.2],
    [-drop * 0.75, 7.7, 3.8, -5.4],
    [-drop * 0.4, 8.3, 5.6, -3.7],
    [0, 8.5, 7.6, -2.2],
    [4, 8.3, 8.6, -1.8],
    [7, 6.9, 7.8, -1.6],
  ])
  return (x, y, z) => {
    const d = skull(x, y, z)
    const h = y - line(Math.atan2(Math.abs(x), z + 1))
    const thick = h < 0 ? h * 0.45 : 0.15 + 0.95 * smooth(0, 3, h)
    let e = melt(d - thick, top(x, y, z), 2)
    // Off the face: further back the lower it is.
    const face = z - (y > 0 ? 3.6 + y * 0.45 : 3.6 + y * 0.26)
    e = melt(e, within(fall(x, y, z), face, 1.6), 1.6)
    // A parting, off to one side.
    if (z > -3 && y > 5) e += 0.4 * Math.exp(-(((x - 1.6) / 0.6) ** 2)) * smooth(-3, 0, z)
    return e + locks(x, y, z, 0.26 * smooth(0, 3, h))
  }
}

/** A right hand, 18.5 long, its wrist at 0, fingers along y, its palm facing −z and its thumb at +x; `curl`: how bent. */
function hand(curl: number): Field {
  const palm: Field[] = []
  const fingers: Field[] = []
  const at: [knuckle: P3, length: number, r: number, spread: number][] = [
    [[2.85, 8.5, 0], 7.0, 0.84, 0.05],
    [[0.95, 9.0, 0.15], 7.9, 0.87, 0.01],
    [[-0.95, 8.7, 0.1], 7.2, 0.82, -0.04],
    [[-2.7, 7.9, -0.15], 5.6, 0.72, -0.1],
  ]
  at.forEach(([k, length, r, spread], i) => {
    palm.push(bone([k[0] * 0.55, 0.6, 0], k, 1.45, r + 0.22))
    const bend = curl * (0.8 + i * 0.18)
    let [a, p] = [bend * 0.55, V(...k)]
    for (const [part, thick] of [[0.46, 0.94], [0.3, 0.86], [0.24, 0.74]]) {
      const q = p.clone().add(V(Math.sin(spread) * length * part, Math.cos(a) * length * part, -Math.sin(a) * length * part))
      fingers.push(bone(p3(p), p3(q), r * (thick + 0.06), r * thick))
      p = q
      a += bend * 0.6
    }
  })
  const thumb = lump(0.5, bone([1.5, 1.8, -0.5], [4.0, 5.2, -1.5], 1.6, 1.12), bone([4.0, 5.2, -1.5], [4.95, 8.0, -2.3], 1.05, 0.92), bone([4.95, 8.0, -2.3], [5.1, 10.0, -2.9], 0.9, 0.7))
  const whole = lump(1.1, ...palm, bone([0, -2, 0], [0, 1.2, 0], 2.25, 2.35))
  return (x, y, z) => {
    let d = fingers[0](x, y, z)
    for (let i = 1; i < fingers.length; i++) d = melt(d, fingers[i](x, y, z), 0.14)
    // (A hand's flat: thinner front to back than its bones are round.)
    d = melt(d, whole(x, y, z * 1.22), 0.8)
    return melt(d, thumb(x, y, z), 0.9)
  }
}

/** A foot's outline from above, `r` in from its edge, heel to toe along z, its ankle at 0. */
const print = (r: number): Field => {
  const heel = bone([0, 0, -2.6], [0.2, 0, 6], 3.6 - r, 3.9 - r)
  const ball = bone([0.2, 0, 6], [0.5, 0, 14.6], 3.9 - r, 4.7 - r)
  return (x, _, z) => melt(heel(x, 0, z), ball(x, 0, z), 2)
}
const slab = (outline: Field, y0: number, y1: number, k: number): Field => (x, y, z) => within(outline(x, y, z), Math.abs(y - (y0 + y1) / 2) - (y1 - y0) / 2, k)

/** A left sneaker (its little toe at +x): the ankle at 0, 9.2 off the ground. */
const SHOE: Field = (() => {
  const body = lump(2.2, egg([0, -4.0, -2.4], [3.55, 4.6, 4.0]), bone([0, -2.2, 0.6], [0.2, -5.2, 10.5], 3.55, 2.9), egg([0.45, -6.3, 13.6], [4.35, 2.9, 5.2]))
  const collar = bone([0, -2, -1.0], [0, 1.4, -1.6], 3.7, 3.85)
  const tongue = bone([0, 0.2, 2.4], [0.1, -2.4, 6.6], 1.7, 1.5)
  const inside = egg([0, 3.2, -1.2], [2.9, 3.4, 3.4])
  const base = print(0.1)
  return (x, y, z) => {
    let d = melt(body(x, y, z), collar(x, y, z), 1.6)
    d = within(d, 0.6 + (y - 0.6) - 0.12 * z, 0.4)
    d = melt(d, tongue(x, y, z), 0.5)
    d = within(d, -inside(x, y, z), 0.5)
    return within(d, base(x, y, z), 1.6)
  }
})()
const SOLE: Field = (() => {
  const plate = slab(print(-0.35), -9.2, -6.5, 0.7)
  const toe = slab((x, y, z) => within(print(-0.45)(x, y, z), 14.8 - z, 0.5), -9.2, -5.4, 0.9)
  return (x, y, z) => Math.min(plate(x, y, z), toe(x, y, z))
})()
const LACES: Field = (() => {
  const rows = [0, 1, 2, 3].map((i) => {
    const z = 3.6 + i * 1.75
    const y = 1.35 - (z - 1) * 0.36
    return paired(bone([0, y + 0.18, z + 0.2], [1.9, y - 0.72, z - 0.35], 0.3, 0.26))
  })
  const knot = paired(bone([0.2, 1.35, 3.0], [1.9, 1.0, 3.7], 0.3, 0.24))
  return (x, y, z) => Math.min(knot(x, y, z), ...rows.map((f) => f(x, y, z)))
})()
/** A foot in a sock. */
const SOCK: Field = lump(2, egg([0, -5.0, -2.6], [3.2, 3.7, 3.7]), bone([0, -2.4, 0.4], [0.2, -5.9, 10], 3.5, 2.6), egg([0.4, -6.5, 13.2], [4.1, 2.1, 5.0]), bone([0, 6, -0.6], [0, -2, -0.4], 3.7, 3.6))

/** Folds in cloth where a limb bends or it bunches up: `at` cm along the limb from there, going round it at `turn`. */
const fold = (at: number, turn: number, wide: number, deep: number, seed: number) =>
  deep * Math.exp(-(at * at) / (wide * wide)) * Math.sin(at * 1.05 + 1.5 * Math.sin(turn * 2 + seed) + seed) * (0.65 + 0.35 * Math.sin(turn + seed * 2))

/** `f`, with folds near `at` along the limb from `a` to `b`. */
function folded(f: Field, a: THREE.Vector3, b: THREE.Vector3, at: number, wide: number, deep: number, seed: number): Field {
  const d = b.clone().sub(a).normalize()
  const u = Math.abs(d.y) < 0.9 ? V(0, 1, 0).cross(d).normalize() : V(1, 0, 0).cross(d).normalize()
  const v = d.clone().cross(u)
  return (x, y, z) => {
    const e = f(x, y, z)
    if (e > 3 || e < -3) return e
    const [px, py, pz] = [x - a.x, y - a.y, z - a.z]
    const t = px * d.x + py * d.y + pz * d.z - at
    if (t > wide * 2.5 || t < -wide * 2.5) return e
    return e + fold(t, Math.atan2(px * v.x + py * v.y + pz * v.z, px * u.x + py * u.y + pz * u.z), wide, deep, seed)
  }
}

/** What's the same on everyone, made the first time it's needed. */
const parts = new Map<string, THREE.BufferGeometry>()
function once(name: string, make: () => THREE.BufferGeometry) {
  let g = parts.get(name)
  if (!g) parts.set(name, (g = make()))
  return g
}

/** The last few made, by what they were made from (a color changed is a look, not a shape). */
function kept<T>(all: Map<string, T>, key: string, make: () => T): T {
  const it = all.get(key) ?? make()
  all.delete(key)
  all.set(key, it)
  if (all.size > 12) all.delete(all.keys().next().value!)
  return it
}
const made = new Map<string, Map<Stuff, THREE.BufferGeometry>>()
/** (People of a size in the same pose are alike but for their heads.) */
const bodies = new Map<string, Body>()

/**
 * The person, a shape for each thing they're made of (cm; kept, so never to be changed in place): feet on y = 0 facing +z, the middle of the body at x = z = 0. Lying,
 * on their back on y = 0, their feet toward +z and the crown of the head at z = −height / 2.
 */
export function figure(of: Figure): Map<Stuff, THREE.BufferGeometry> {
  return kept(made, JSON.stringify(of), () => {
    const body = kept(bodies, JSON.stringify({ ...of, vary: 0 }), () => bodyOf(of))
    const parts = new Map([...body.parts].map(([stuff, list]) => [stuff, [...list]]))
    addHead(of, body, (stuff, geo) => void (parts.get(stuff) ?? parts.set(stuff, []).get(stuff)!).push(geo))
    const whole = new Map<Stuff, THREE.BufferGeometry>()
    for (const [stuff, list] of parts) {
      // Laid on their back: what was behind them is under them.
      const g = SMOOTH.has(stuff) ? mergeGeometries(list) : laid(list)
      whole.set(stuff, of.pose === 'lie' ? g.applyMatrix4(new THREE.Matrix4().makeRotationX(-Math.PI / 2).setPosition(0, 12.2 * body.kd, of.height / 2)) : g)
    }
    return whole
  })
}

/** Someone up to their neck, and what a head needs to know to go on it. */
interface Body {
  parts: Map<Stuff, THREE.BufferGeometry[]>
  /** A point of the upper body: across (cm), how far up from the hips to the neck (0–1), and forward (cm). */
  upper: (x: number, t: number, z: number) => THREE.Vector3
  tilt: number
  kd: number
  /** How big the head is, next to an adult's. */
  ks: number
}

function bodyOf(of: Figure): Body {
  const { height: H, width: W, pose } = of
  const kh = H / 175
  const kw = W / 45
  const kd = Math.pow(kw, 0.7) * Math.pow(kh, 0.3)
  /** How thick limbs are. */
  const kr = Math.sqrt(kw * kh)
  // Children have bigger heads for their size.
  const ks = kh * (H < 150 ? 1 + (150 - H) / 170 : 1)
  const out = new Map<Stuff, THREE.BufferGeometry[]>()
  const add = (stuff: Stuff, geo: THREE.BufferGeometry) => void (out.get(stuff) ?? out.set(stuff, []).get(stuff)!).push(geo)
  const sculpted = (stuff: Stuff, f: Field, lo: P3, hi: P3, step: number, m?: THREE.Matrix4) => {
    const g = sculpt(f, lo, hi, step)
    add(stuff, m ? g.applyMatrix4(m) : g)
  }

  // ---- the skeleton
  /** How big their feet are, and how high their ankles. */
  const footSize = kr * Math.pow(kh / kw, 0.25)
  const sole = 9.2 * footSize
  const lying = pose === 'lie'
  const sitting = pose === 'sit'
  // (Sunk into a seat a little, as on a cushion; not into the floor.)
  const hipY = sitting ? of.seat + (of.seat < 15 ? 10.4 : 8.4) * kr : H * 0.52
  /** From the hips to the bottom of the neck. */
  const spine = H - 26.2 * ks - 3.2 * kh - H * 0.52
  const tilt = lying ? of.lean : -of.lean
  const up = V(0, Math.cos(tilt), Math.sin(tilt))
  const ahead = V(0, -Math.sin(tilt), Math.cos(tilt))
  const hips = V(0, hipY, 0)
  const body = new THREE.Matrix4().makeBasis(V(1, 0, 0), up, ahead).setPosition(hips)
  /** A point of the upper body: across (cm), how far up from the hips to the neck (0–1), and forward (cm). */
  const upper = (x: number, t: number, z: number) => V(x, t * spine, z).applyMatrix4(body)

  interface Leg {
    hip: THREE.Vector3
    knee: THREE.Vector3
    ankle: THREE.Vector3
    foot: THREE.Matrix4
  }
  const shin = 40.5 * kh
  const thigh = 41 * kh
  const legs: Leg[] = [-1, 1].map((side) => {
    const hip = V(side * 8.6 * kw, hipY, sitting ? 1 * kd : 0)
    let knee: THREE.Vector3
    let ankle: THREE.Vector3
    let [turn, pitch] = [side * 0.16, 0]
    if (sitting) {
      const onFloor = of.seat < 15
      const kz = H * 0.264
      if (onFloor) {
        knee = V(side * 10.5 * kw, hipY + 5 * kr, kz)
        ankle = V(side * 11 * kw, sole, kz + Math.sqrt(shin * shin - (hipY + 5 * kr - sole) ** 2))
        pitch = -1.25
      } else {
        // Feet flat on the floor, out in front if the seat's low; off it, on a high one.
        knee = V(side * (10.2 + (side > 0 ? 0.8 : 0)) * kw, hipY + 0.6 * kr, kz)
        const ankleY = Math.max(sole, knee.y - shin)
        const dy = knee.y - ankleY
        ankle = V(knee.x + side * 0.6 * kw, ankleY, kz + Math.min(26 * kh, Math.sqrt(Math.max(0, shin * shin - dy * dy))) + (side > 0 ? 2 : 0) * kh)
        // (Toes down where the feet hang, no lower than the floor.)
        pitch = Math.min(0.25, (ankleY - sole) / (21 * footSize))
      }
      turn = side * 0.12
    } else if (lying) {
      knee = V(side * 8.8 * kw, hipY - thigh, 1.4)
      ankle = V(side * 9.6 * kw, hipY - thigh - shin, -0.6)
      turn = side * 0.36
      pitch = 0.42
    } else {
      // Weight on one leg; the other a little ahead, its knee eased.
      const eased = side > 0
      ankle = V(side * (eased ? 11.2 : 9.4) * kw, sole, (eased ? 2.4 : -1.4) * kh)
      knee = joint(hip, ankle, thigh * 1.004, shin * 1.004, V(side * 0.12, 0, 1))
      turn = side * (eased ? 0.3 : 0.12)
    }
    const f = V(Math.sin(turn), 0, Math.cos(turn)).applyAxisAngle(V(Math.cos(turn), 0, -Math.sin(turn)), pitch)
    const y = f.clone().cross(V(Math.cos(turn), 0, -Math.sin(turn)))
    return { hip, knee, ankle, foot: frame(ankle, y, f, footSize) }
  })

  const shoulderX = W / 2 - 5.2 * kr
  const armR = { top: 5.1 * kr, elbow: 4.35 * kr, wrist: 3.35 * kr }
  const [l1, l2] = [29.5 * kh, 25 * kh]
  const arms = [-1, 1].map((side) => {
    const shoulder = upper(side * shoulderX, 0.835, -0.6 * kd)
    let wrist: THREE.Vector3
    let pole = V(side * 0.35, -0.2, -1)
    let palm: THREE.Vector3
    let fingers: THREE.Vector3
    if (sitting) {
      const { hip, knee } = legs[side < 0 ? 0 : 1]
      const on = hip.clone().lerp(knee, side < 0 ? 0.56 : 0.64)
      wrist = V(on.x + side * 0.6 * kw, on.y + 10.6 * kr, on.z - 7 * kh)
      pole = V(side * 0.85, -0.25, -0.75)
      palm = V(0, -1, 0.12)
      fingers = V(-side * 0.22, -0.2, 1)
    } else if (lying) {
      const rests = -7.4 * kd
      if (side > 0) {
        // One hand on the stomach.
        wrist = upper(6.5 * kw, 0.34, 14.2 * kd)
        pole = V(1, -0.2, -0.75)
        palm = V(-0.12, -0.12, -1)
        fingers = V(-1, 0.12, -0.12)
      } else {
        wrist = V(side * (W / 2 + 5.5 * kw), hipY - 3 * kh, rests + 1)
        pole = V(side, 0, 0.12)
        palm = V(0.25, 0, -1)
        fingers = V(side * 0.06, -1, -0.05)
      }
    } else {
      wrist = V(side * (W / 2 - 0.4 * kw), shoulder.y - (l1 + l2) * 0.98, 4.4 * kd)
      pole = V(side * 0.12, 0, -1)
      palm = V(-side * 0.95, 0, -0.42)
      fingers = V(-side * 0.04, -1, 0.14)
    }
    const elbow = joint(shoulder, wrist, l1, l2, pole)
    return { side, shoulder, elbow, wrist, palm, fingers }
  })

  // ---- the trousers
  const pelvis = placed(lump(4 * kr, egg([0, 1 * kh, -0.2 * kd], [16.2 * kw, 12 * kh, 10.4 * kd]), paired(egg([7.6 * kw, -3.5 * kh, -4.6 * kd], [8.0 * kw, 8.4 * kh, 7.0 * kd]))), sitting ? new THREE.Matrix4().makeRotationX(tilt * 0.5).setPosition(hips) : body)
  const cloth = legs.map(({ hip, knee, ankle }, i) => {
    const hem = knee.clone().lerp(ankle, 0.93)
    const way = ankle.clone().sub(knee).normalize()
    const a = folded(bone(p3(hip), p3(knee), 8.6 * kr, 5.9 * kr), hip, knee, sitting ? 7 * kh : thigh - 2, sitting ? 7 * kh : 6 * kh, 0.22 * kr, 0.7 + i)
    const b = folded(folded(bone(p3(knee), p3(hem.clone().addScaledVector(way, 6 * kr)), 5.9 * kr, 5.6 * kr), knee, ankle, shin * 0.86, 5 * kh, 0.36 * kr, 2 + i * 1.7), knee, ankle, 3, 6 * kh, 0.17 * kr, 5 + i)
    const end = hem.dot(way) + 1.2 * kr
    return ((x, y, z) => within(melt(a(x, y, z), b(x, y, z), 2.2 * kr), x * way.x + y * way.y + z * way.z - end, 0.9)) as Field
  })
  const trousers: Field = (x, y, z) => {
    const d = melt(cloth[0](x, y, z), cloth[1](x, y, z), 0.9 * kr)
    return melt(pelvis(x, y, z), d, 5 * kr)
  }

  // ---- the sweater
  const her = of.longHair
  const grown = smooth(135, 160, H)
  const rings: Ring[] = [
    [-0.17, 16.6, 11.2, -0.3],
    [-0.13, 17.0, 11.6, -0.3],
    [0.06, 17.1, 11.5, -0.2],
    [0.33, her ? lerp(15.4, 13.9, grown) : 15.6, 10.6, 0.4],
    [0.55, her ? lerp(15.8, 14.8, grown) : 16.2, 11.0, 0.4],
    [0.72, 16.4, 11.4, 0.3],
    [0.84, 15.4, 10.2, -0.3],
    [0.93, 11.2, 8.6, -0.9],
    [0.98, 8.0, 7.3, -1.0],
    [1.03, 6.4, 6.4, -0.9],
  ].map(([t, x, z, c]) => [t * spine, x * kw, z * kd, c * kd])
  const torso = trunk(rings)
  const chest = her ? paired(egg([7.4 * kw, 0.66 * spine, lerp(3.6, 6.4, grown) * kd], [6.6 * kw, 6.4 * kh, 6.2 * kd])) : paired(egg([7.0 * kw, 0.71 * spine, 3.9 * kd], [8.4 * kw, 9 * kh, 7.9 * kd]))
  const waist = (t: number, x: number, z: number) => fold(t - 0.02 * spine, Math.atan2(x, z), 9 * kh, 0.2 * kr, 1.3) + fold(t - 0.3 * spine, Math.atan2(x, z) * 0.9, 8 * kh, 0.16 * kr, 4.1)
  // From the neck out to the shoulders.
  const slope = paired(bone([3.8 * kw, 0.985 * spine, -1.7 * kd], [shoulderX * 0.94, 0.86 * spine, -1.0 * kd], 3.0 * kd, 4.3 * kr))
  const collar: Field = (x, y, z) => {
    // Round the bottom of the neck, lower in front.
    const [cy, cz] = [y - (1.035 * spine - 0.12 * z), z + 0.9 * kd]
    return Math.hypot(Math.hypot(x, cz) - 6.1 * kd, cy * 0.42) - 1.15 * kr
  }
  const intoBody = body.clone().invert().elements
  /** The sweater's bottom edge: straight round the hips, and across the lap. */
  const edge = -0.135 * spine
  const lap = 8.5 * kd
  const sleeves = arms.map(({ shoulder, elbow, wrist, side }) => {
    const top = folded(bone(p3(shoulder), p3(elbow), armR.top, armR.elbow), shoulder, elbow, l1 - 2 * kh, 5 * kh, 0.26 * kr, 1 + side)
    const cuffAt = elbow.clone().lerp(wrist, 0.93)
    const fore = folded(bone(p3(elbow), p3(cuffAt), armR.elbow, armR.wrist * 1.05), elbow, wrist, l2 * 0.66, 7 * kh, 0.24 * kr, 2.4 - side)
    const way = wrist.clone().sub(elbow).normalize()
    const cuff = bone(p3(cuffAt.clone().addScaledVector(way, -1.2 * kr)), p3(cuffAt.clone().addScaledVector(way, 2.2 * kr)), armR.wrist * 0.98)
    const end = cuffAt.clone().addScaledVector(way, 2.6 * kr).dot(way)
    return ((x, y, z) => {
      const t = top(x, y, z)
      if (t > 40) return t
      // The cuff, gathered in, cut square.
      const f = within(melt(fore(x, y, z), cuff(x, y, z), 0.6), x * way.x + y * way.y + z * way.z - end, 0.5)
      return melt(t, f, 1.2 * kr)
    }) as Field
  })
  // The tops of the arms are one with the body, as far as the seams of the sleeves.
  const seam = 11 * kh
  const shoulders = arms.map(({ shoulder, elbow }) => {
    const way = elbow.clone().sub(shoulder).normalize()
    const end = shoulder.dot(way) + seam
    const top = bone(p3(shoulder), p3(elbow), armR.top + 0.1 * kr, armR.elbow + 0.1 * kr)
    return ((x, y, z) => {
      // (Its end's inside the sleeve, so there's no edge to see.)
      const past = x * way.x + y * way.y + z * way.z - end
      return within(top(x, y, z) + 0.6 * kr * smooth(-6 * kh, 0, past), past, 0.4)
    }) as Field
  })
  const sweater: Field = (wx, wy, wz) => {
    const e = intoBody
    const [x, y, z] = [wx + e[12], e[1] * wx + e[5] * wy + e[9] * wz + e[13], e[2] * wx + e[6] * wy + e[10] * wz + e[14]]
    let d = melt(torso(x, y, z), chest(x, y, z), 5)
    d = melt(d, slope(x, y, z), 4.5 * kr)
    if (d < 3 && d > -3) d += waist(y, x, z)
    // Over the top of the trousers.
    if (y < 0.24 * spine) {
      const hem = sitting ? Math.max(edge - y, z - lap - 2.2 * Math.max(0, y - 0.09 * spine)) : edge - y
      d = within(melt(d, trousers(wx, wy, wz) - 1.15 * kr, 1.5), hem, 1.3)
    }
    for (const s of shoulders) d = melt(d, s(wx, wy, wz), 4.2 * kr)
    return d
  }
  const box = (pts: THREE.Vector3[], by: number): [P3, P3] => {
    const b = new THREE.Box3().setFromPoints(pts).expandByScalar(by)
    return [p3(b.min), p3(b.max)]
  }
  sculpted('trousers', trousers, ...box([...legs.flatMap((l) => [l.hip, l.knee, l.ankle]), upper(9 * kw, 0.1, 5 * kd), upper(-9 * kw, 0.1, -5 * kd)], 10.5 * kr), 2.1 * kr)
  arms.forEach((a, i) => {
    const from = a.shoulder.clone().lerp(a.elbow, 0.3 * (seam / l1))
    const way = a.elbow.clone().sub(a.shoulder).normalize()
    const start = from.dot(way)
    sculpted('top', (x, y, z) => within(sleeves[i](x, y, z), start - (x * way.x + y * way.y + z * way.z), 0.4), ...box([from, a.elbow, a.wrist], 6 * kr), 1.7 * kr)
  })
  const ring = 8 * kd
  sculpted('top', collar, [-ring, spine * 1.03 - 4 * kr, -ring - kd], [ring, spine * 1.03 + 5 * kr, ring], 0.75 * kr, body)
  sculpted('top', sweater, ...box([...arms.flatMap((a) => [a.shoulder, a.shoulder.clone().lerp(a.elbow, seam / l1)]), ...[-0.17, 0.8].flatMap((t) => [upper(18 * kw, t, 8 * kd), upper(-18 * kw, t, -8 * kd)]), upper(0, 1.08, 0)], 7 * kr), 2 * kr)

  // ---- feet
  const foot = new Map<Stuff, THREE.BufferGeometry>()
  if (of.shoes) {
    foot.set('shoes', once('shoe', () => sculpt(SHOE, [-6, -9, -8], [6.5, 3, 20.5], 1.05)))
    foot.set('soles', once('sole', () => sculpt(SOLE, [-6, -10, -8], [6.5, -4.5, 21], 1.1)))
    foot.set('laces', once('laces', () => sculpt(LACES, [-2.8, -2.6, 2], [2.8, 2.6, 10.5], 0.38)))
  } else foot.set('laces', once('sock', () => sculpt(SOCK, [-6, -9.8, -8], [6.5, 4, 20], 0.9)))
  legs.forEach(({ foot: m }, i) => {
    for (const [stuff, g] of foot) add(stuff, i ? g.clone().applyMatrix4(m) : mirrored(g).applyMatrix4(m))
  })

  // ---- hands
  const hands = [sitting ? 0.3 : 0.42, lying ? 0.22 : sitting ? 0.34 : 0.52].map((curl) => once(`hand${curl}`, () => sculpt(hand(curl), [-5.5, -4.5, -8], [7.5, 18.5, 3.5], 0.76)))
  arms.forEach(({ side, wrist, fingers, palm }, i) => {
    const s = 0.98 * Math.pow(kh, 0.75) * Math.pow(kw, 0.25)
    const m = frame(wrist, fingers, palm.clone().negate(), s)
    // (The thumb's side: toward the middle, hanging or on a leg.)
    const x = new THREE.Vector3().setFromMatrixColumn(m, 0)
    const inward = sitting ? -side : 0
    const thumb = sitting ? Math.sign(x.x) === Math.sign(inward) : lying && side > 0 ? x.y > 0 : lying ? Math.sign(x.x) !== side : x.z > 0
    add('skin', thumb ? hands[i].clone().applyMatrix4(m) : mirrored(hands[i]).applyMatrix4(m))
  })

  return { parts: out, upper, tilt, kd, ks }
}

function addHead(of: Figure, { upper, tilt, kd, ks }: Body, add: (stuff: Stuff, geo: THREE.BufferGeometry) => void) {
  const { height: H, pose, longHair } = of
  // (Children's faces are softer, as hers is.)
  const her = longHair || H < 150
  const lying = pose === 'lie'
  const turn = (((of.vary >>> 3) % 7) - 3) * 0.07 * (lying ? 0.6 : 1)
  const nod = lying ? 0.02 : 0.05
  const face = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(tilt * (lying ? 1 : 0.35) + nod, turn, ((of.vary % 5) - 2) * 0.012, 'YXZ'))
  const neck = upper(0, 0.98, -1.2 * kd)
  const mid = neck.clone().add(V(0, (12.2 + 5.6) * ks * 0.98, 1.6 * ks).applyAxisAngle(V(1, 0, 0), tilt * (lying ? 1 : 0.6)))
  // (Exactly as tall as they are, hair and all.)
  if (pose === 'stand') mid.y = H - 12.9 * ks
  const head = face.clone().scale(V(ks, ks, ks)).setPosition(mid)
  const inHead = head.clone().invert()
  const n0 = p3(upper(0, 0.93, -1.6 * kd).applyMatrix4(inHead))
  const headIs = headOf(her)
  const who = her ? 'hers' : 'his'
  // (Down in the collar, it's as wide as the body under it, whatever the head's size.)
  const kn = kd / ks
  const throat = lump(2.5, bone(n0, [0, -4.6, -2.4], (her ? 4.6 : 5.2) * kn, her ? 4.3 : 4.9), paired(bone([3.7, -5.2, -3], [(her ? 3.4 : 4.1) * kn, n0[1] + 1, n0[2] - 0.8 * kn], 1.5, 1.7 * kn)))
  const skin: Field = (x, y, z) => melt(headIs.face(x, y, z), throat(x, y, z), 2)
  add('skin', around(skin, [[-10, n0[1] - 3, -11.5], [10, 12.6, 12], 0.95], [FEATURES]).applyMatrix4(head))
  const on = (stuff: Stuff, name: string, make: () => THREE.BufferGeometry) => add(stuff, once(name, make).clone().applyMatrix4(head))
  on('skin', `features ${who}`, () => around(headIs.face, FEATURES, [...EYES, NOSE]))
  on('skin', `nose ${who}`, () => sculpt(headIs.face, ...NOSE))
  EYES.forEach((q, i) => on('skin', `eye ${who} ${i}`, () => sculpt(headIs.face, ...q)))
  on('lips', `lips ${who}`, () => sculpt(lipsOn(headIs.face), [-2.7, -7.7, 6.2], [2.7, -5.5, 9.6], 0.22))
  on('hair', `brows ${who}`, () => sculpt(browsOn(headIs.face, her), [-5.4, 1.5, 4.4], [5.4, 3.7, 9.2], 0.18))
  if (!longHair) for (const side of [-1, 1]) on('skin', `ear ${side}`, () => { const g = sculpt(EAR, [5.6, -5, -3.4], [9.6, 3.2, 2.2], 0.4); return side > 0 ? g : mirrored(g) })
  const drop = 13 + (of.vary % 3) * 3
  if (longHair) on('hair', `long ${drop}`, () => sculpt(long(headIs.skull, drop), [-11, -drop - 2, -13.5], [11, 14, 10], 0.9))
  else on('hair', `short ${who}`, () => sculpt(short(headIs.skull), [-10, -10, -13], [10, 14, 10.5], 0.75))
  for (const side of [-1, 1]) {
    // Looking a little to the side, both the same way.
    const eye = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(Math.PI / 2 + 0.03, 0, turn * 0.5)).premultiply(new THREE.Matrix4().makeTranslation(side * EYE[0], EYE[1], EYE[2]))
    const ball = (r: number, a: number) => new THREE.SphereGeometry(r, 20, 10, 0, Math.PI * 2, 0, a).applyMatrix4(eye).applyMatrix4(head)
    add('white', ball(BALL, 1.5))
    add('iris', ball(BALL + 0.02, 0.5))
    add('pupil', ball(BALL + 0.03, 0.22))
    // The dark line of the lashes, along the upper lid.
    const arc = Array.from({ length: 9 }, (_, i) => {
      const a = lerp(-1, 1, i / 8)
      const [x, y] = [a * 1.36, (openTo(her) - 0.06) * Math.sqrt(1 - a * a * 0.97) - 0.03]
      return V(side * EYE[0] + x, y, EYE[2] + 1.36 * Math.sqrt(Math.max(0.05, 1 - (x / 1.6) ** 2 - (y / 1.4) ** 2)))
    })
    add('pupil', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(arc), 14, her ? 0.085 : 0.06, 5).applyMatrix4(head))
  }
}

/** The same the other way round (a right hand from a left one). */
function mirrored(g: THREE.BufferGeometry) {
  const m = g.clone()
  const [p, n] = [m.getAttribute('position'), m.getAttribute('normal')]
  for (let i = 0; i < p.count; i++) {
    p.setX(i, -p.getX(i))
    n.setX(i, -n.getX(i))
  }
  const index = m.index!
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i + 1)
    index.setX(i + 1, index.getX(i + 2))
    index.setX(i + 2, a)
  }
  return m
}
