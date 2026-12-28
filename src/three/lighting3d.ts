/**
 * 3D gypsum ceilings and light fixtures.
 *
 * Everything is built in plan centimeters (X = x, Y = up, Z = plan y); the viewer scales the
 * scene to meters so three.js' physically based light falloff behaves realistically.
 */
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { cutOut, inwardNormal, labelPoint, offsetEdges, pointInPolygon, rotate, signedArea } from '@/model/geometry'
import { bandEdge, CEILING_WHITE, ceilingColor, ceilingColorAt, ceilingDropAt, TRACK_HANG, trackProfile, ceilingHeightAt, ceilingLight, ceilingOutline, ceilingRoom, ceilingZones, COVE_LIP, COVE_WIDTH, coveRuns, PANEL_EDGE, gapDrops, gapOf, LED_OFF, lightHex, onCeilingJoin, openingSides, SHADOW_GAP } from '@/model/lighting'
import { isCovered, isOutdoor, overRailing, symbolPose } from '@/model/project'
import { frameOf, SPOT_FRAMES, styleOf } from '@/model/symbols'
import { insideOf, spotBuilt, spotHoles } from '@/model/spots'
import type { FixtureKind } from '@/model/symbols'
import type { Floor, PlanSymbol, Point, Room } from '@/model/types'
import type { CabinetLeds } from './furniture'
import type { VirtualLight } from './lamps'
import type { Shapes } from './modelStore'
import { spotShapes } from './spots'
import type { SpotPart } from './spots'

const CM = 0.01 // RectAreaLight sizes ignore parent scale, so they're given in meters

/** Lets the viewer switch a fixture on/off and dim it without rebuilding the scene. */
export interface LightHandle {
  floorId: string
  id: string
  /** Its lights (see lamps). */
  lights: VirtualLight[]
  emissive: (THREE.MeshStandardMaterial | THREE.MeshLambertMaterial)[]
  /** Glow halos while building; `bakeGlows` then turns them into points of one shared cloud (`glowAt`, with colors). */
  glows: THREE.Sprite[]
  glowAt: number[]
  glowColors: THREE.Color[]
}

export interface SwitchHandle {
  floorId: string
  id: string
  indicator: THREE.MeshStandardMaterial
}

// ---------------------------------------------------------------------------
// Ceilings

/** Gypsum board (or the slab), painted: white, or a room's ceiling color. */
const gypsum = (color = CEILING_WHITE) => new THREE.MeshStandardMaterial({ color, roughness: 0.95 })

/** Whether a point's under a gypsum box or a beam. */
function inBox(s: PlanSymbol, p: Point) {
  const q = rotate({ x: p.x - s.x, y: p.y - s.y }, -s.rotation)
  return Math.abs(q.x) <= s.width / 2 && Math.abs(q.y) <= s.depth / 2
}

/** Downward-facing plane (visible from below only) covering `outer` minus `inner`, at height y. */
function ceilingPlane(outer: Point[], holes: Point[][], y: number): THREE.BufferGeometry {
  const shape = new THREE.Shape(outer.map((p) => new THREE.Vector2(p.x, p.y)))
  for (const h of holes) shape.holes.push(new THREE.Path(h.map((p) => new THREE.Vector2(p.x, p.y))))
  const g = new THREE.ShapeGeometry(shape)
  g.deleteAttribute('uv') // match the vertical bands so everything merges into one mesh
  g.rotateX(Math.PI / 2) // normal now points down
  g.translate(0, y, 0)
  return g
}

/**
 * Vertical faces along a polygon between heights y0 and y1, facing into (or out of) the polygon; only along the sides
 * `keep` keeps, if given.
 */
function band(poly: Point[], y0: number, y1: number, facing: 'in' | 'out', keep?: (a: Point, b: Point) => boolean): THREE.BufferGeometry {
  const inward = signedArea(poly) >= 0
  const flip = (facing === 'in') !== inward
  const pos: number[] = []
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]
    const b = poly[(i + 1) % poly.length]
    if (keep && !keep(a, b)) continue
    const A0 = [a.x, y0, a.y]
    const B0 = [b.x, y0, b.y]
    const B1 = [b.x, y1, b.y]
    const A1 = [a.x, y1, a.y]
    const tris = flip ? [A0, B1, B0, A0, A1, B1] : [A0, B0, B1, A0, B1, A1]
    for (const v of tris) pos.push(...v)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.computeVertexNormals()
  return g
}

export function buildCeilings(floor: Floor, base: number, openings: Point[][] = []): THREE.Object3D[] {
  const H = base + floor.height
  // Each room's ceiling, in its color: its pieces merged into one mesh, rooted in the room (lit by its light probes).
  const painted = new Map<Room, THREE.BufferGeometry[]>()
  const gapGeos: THREE.BufferGeometry[] = []
  // The holes spotlights are set in: through the gypsum boxes (and beams) they're under, or else each room's ceiling.
  const boxes = floor.symbols.filter((s) => s.type === 'gypsum-box' || s.type === 'beam')
  const spots = floor.symbols.filter((s) => s.type === 'spot').map((s) => ({ at: { x: s.x, y: s.y }, holes: spotHoles(s) })).filter((s) => s.holes.length)
  const boxOver = (p: Point) => boxes.filter((s) => inBox(s, p)).sort((a, b) => (b.height || 30) - (a.height || 30))[0]
  let here: { y: number; holes: Point[][] }[] = []
  // A level of ceiling, less the stairs going up through it (`openings`), and the spotlights in it (`here`).
  const level = (outer: Point[], holes: Point[][], y: number) =>
    cutOut(outer, holes, [...openings, ...here.flatMap((s) => (Math.abs(s.y - y) < 0.3 ? s.holes : []))]).map((p) => ceilingPlane(p.outer, p.holes, y))
  for (const plain of floor.rooms) {
    // (A terrace is open to the sky, and a balcony that's set so.)
    if (plain.points.length < 3 || !isCovered(plain)) continue
    // Around the columns in its walls.
    const room = ceilingRoom(plain, floor)
    const c = room.ceiling
    const geos: THREE.BufferGeometry[] = []
    painted.set(plain, geos)
    here = spots.filter((s) => pointInPolygon(s.at, plain.points) && !boxOver(s.at)).map((s) => ({ y: H - ceilingDropAt(room, s.at), holes: s.holes }))
    // A balcony's slab goes on over its railing, to the edge of the one above.
    for (const strip of isOutdoor(plain) ? overRailing(plain, floor.rooms) : []) geos.push(...level(strip, [], H - 0.2))
    // Shadow gaps: the ceiling that meets the wall stops short of it, leaving a dark groove. Curtain pockets: it stops
    // further short, leaving a pocket up to the slab for the curtain track.
    const gaps = room.shadowGaps?.filter((i) => i < room.points.length) ?? []
    const wallCeiling = !c || c.style === 'floating' ? 'structure' : 'gypsum'
    // Curtain pockets and a hidden light's gap: open up to the slab.
    const pockets = wallCeiling === 'gypsum' ? [...new Set([...(room.curtainPockets ?? []), ...(room.hiddenGaps ?? [])])].filter((i) => i < room.points.length) : []
    const cut = wallCeiling === 'gypsum' ? ceilingOutline(room) : gaps.length ? offsetEdges(room.points, room.points.map((_, i) => (gaps.includes(i) ? -SHADOW_GAP.width : undefined))) : room.points
    geos.push(...level(wallCeiling === 'structure' ? cut : room.points, [], H - 0.2))
    if (gaps.length) {
      const surface = wallCeiling === 'structure' ? H - 0.2 : H - c!.drop
      const top = Math.min(surface + SHADOW_GAP.depth, H - 0.1)
      for (const i of gaps) {
        if (pockets.includes(i)) continue
        const j = (i + 1) % room.points.length
        gapGeos.push(ceilingPlane([room.points[i], room.points[j], cut[j], cut[i]], [], top))
        if (top > surface + 0.5) geos.push(band([cut[i], cut[j]], surface, top, 'in'))
      }
    }
    for (const i of pockets) {
      const j = (i + 1) % room.points.length
      geos.push(band([cut[i], cut[j]], H - c!.drop, H - 0.2, 'in'))
    }
    // Open to the next room: wherever its ceiling is lower along the line, a gypsum face closes the step up to the
    // other's (none where they're level: one ceiling).
    for (const i of room.openEdges ?? []) {
      const a = room.points[i]
      const b = room.points[(i + 1) % room.points.length]
      if (!a || !b) continue
      const n = inwardNormal(a, b, signedArea(room.points))
      const L = Math.hypot(b.x - a.x, b.y - a.y)
      const at = (t: number, side: number) => ({ x: a.x + ((b.x - a.x) * t) / L + n.x * side, y: a.y + ((b.y - a.y) * t) / L + n.y * side })
      const mid = at(L / 2, -1)
      const plainOther = floor.rooms.find((r) => r.id !== plain.id && !r.kind && r.points.length >= 3 && pointInPolygon(mid, r.points))
      const other = plainOther && ceilingRoom(plainOther, floor)
      // Each centimetre along it: how low each side's ceiling is; a face over each stretch where this side's is lower.
      let run: { t: number; mine: number; theirs: number } | null = null
      const close = (t: number) => {
        if (run && run.mine > run.theirs + 0.5 && t - run.t > 0.5) geos.push(band([at(run.t, 0), at(t, 0)], H - run.mine, H - run.theirs, 'in'))
      }
      for (let t = 0.5; t < L; t += 1) {
        const mine = ceilingDropAt(room, at(t, 1))
        const theirs = other ? ceilingDropAt(other, at(t, -1)) : 0
        if (!run || run.mine !== mine || run.theirs !== theirs) {
          close(Math.max(0, t - 0.5))
          run = { t: Math.max(0, t - 0.5), mine, theirs }
        }
      }
      close(L)
    }
    if (!c) continue
    ceilingZones(room).forEach((z) => geos.push(...level(z.outer, z.inner ? [z.inner] : [], H - z.drop)))
    // Round a stair opening through the gypsum: its faces from each lowered level up to the slab.
    for (const o of openings) for (const s of openingSides(room, o)) geos.push(band([s.a, s.b], H - s.drop, H, 'in'))
    const keep = (p: Point, q: Point) => !onCeilingJoin(room, p, q)
    switch (c.style) {
      case 'tray':
        geos.push(band(bandEdge(room), H - c.drop, H, 'in', keep))
        break
      case 'stepped':
        geos.push(band(bandEdge(room), H - c.drop, H - c.drop / 2, 'in', keep))
        geos.push(band(bandEdge(room, 2), H - c.drop / 2, H, 'in', keep))
        break
      case 'cove':
        // A lip at the edge of the band hides the LED; behind it the trough rises to the ceiling.
        geos.push(band(bandEdge(room), H - c.drop, H - c.drop + COVE_LIP, 'in', keep))
        geos.push(band(bandEdge(room, 1, -COVE_WIDTH), H - c.drop + 1, H, 'in', keep))
        break
      case 'floating':
        geos.push(band(bandEdge(room), H - c.drop, H - c.drop + PANEL_EDGE, 'out', keep))
        break
    }
  }
  const out: THREE.Object3D[] = []
  if (gapGeos.length) {
    const merged = mergeGeometries(gapGeos.map((g) => g.toNonIndexed()))
    gapGeos.forEach((g) => g.dispose())
    if (merged) out.push(new THREE.Mesh(merged, new THREE.MeshStandardMaterial({ color: '#1c1917', roughness: 1 })))
  }
  const paints = new Map<string, THREE.MeshStandardMaterial>()
  for (const [room, geos] of painted) {
    if (!geos.length) continue
    const merged = mergeGeometries(geos.map((g) => g.toNonIndexed()))
    geos.forEach((g) => g.dispose())
    if (merged) {
      merged.computeVertexNormals()
      const color = ceilingColor(room)
      if (!paints.has(color)) paints.set(color, gypsum(color))
      const c = labelPoint(room.points)
      merged.translate(-c.x, -(base + 120), -c.y)
      const m = new THREE.Mesh(merged, paints.get(color))
      m.position.set(c.x, base + 120, c.y)
      m.receiveShadow = true
      out.push(m)
    }
  }
  // Free-standing gypsum boxes (e.g. over a kitchen counter) and beams. The top is hidden so the view from above stays
  // clear.
  for (const s of boxes) {
    const drop = s.height || 30
    const hidden = new THREE.MeshBasicMaterial({ visible: false })
    const mat = gypsum(ceilingColorAt(floor, s))
    // With spotlights in it, its underside is a face of its own, with their holes.
    const set = spots.filter((x) => boxOver(x.at)?.id === s.id)
    const box = new THREE.Mesh(new THREE.BoxGeometry(s.width, drop, s.depth), [mat, mat, hidden, set.length ? hidden : mat, mat, mat])
    box.position.set(s.x, H - drop / 2, s.y)
    box.rotation.y = (-s.rotation * Math.PI) / 180
    const pick = { floorId: floor.id, kind: 'symbol', id: s.id }
    box.userData.pick = pick
    out.push(box)
    if (!set.length) continue
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => {
      const p = rotate({ x: (x * s.width) / 2, y: (y * s.depth) / 2 }, s.rotation)
      return { x: s.x + p.x, y: s.y + p.y }
    })
    const under = mergeGeometries(cutOut(corners, [], set.flatMap((x) => x.holes)).map((p) => ceilingPlane(p.outer, p.holes, H - drop)))
    if (!under) continue
    under.translate(-s.x, -(H - drop), -s.y)
    const m = new THREE.Mesh(under, mat)
    m.position.set(s.x, H - drop, s.y)
    m.receiveShadow = true
    m.userData.pick = pick
    out.push(m)
  }
  return out
}

// ---------------------------------------------------------------------------
// Fixtures

let glowTexture: THREE.Texture | null = null
function glowMap() {
  if (glowTexture) return glowTexture
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const ctx = c.getContext('2d')!
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.25, 'rgba(255,255,255,0.55)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 64, 64)
  glowTexture = new THREE.CanvasTexture(c)
  glowTexture.colorSpace = THREE.SRGBColorSpace
  return glowTexture
}

interface Ctx {
  color: THREE.Color
  brightness: number
  handle: LightHandle
  /** The room the fixture is in. */
  room?: string
}

function lens(ctx: Ctx, geo: THREE.BufferGeometry) {
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: ctx.color, emissiveIntensity: 0, roughness: 0.4 })
  m.userData.lens = true // lit by the light state, so it's left alone when highlighting a selection
  m.userData.lamp = true // its light is its lamp's: what it gives off isn't counted again
  ctx.handle.emissive.push(m)
  return new THREE.Mesh(geo, m)
}

/** A soft glow (`map`: where, and how it fades) on what's behind it, adding light, lit and coloured with the fixture. */
function halo(ctx: Ctx, geo: THREE.BufferGeometry, map: THREE.Texture) {
  // Not shiny (only its glow adds to what's behind).
  const m = new THREE.MeshLambertMaterial({
    color: '#000000',
    emissive: ctx.color,
    emissiveMap: map,
    emissiveIntensity: 0,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  })
  m.userData.lens = true
  ctx.handle.emissive.push(m)
  const mesh = new THREE.Mesh(geo, m)
  mesh.renderOrder = 1
  return mesh
}

function glow(ctx: Ctx, size: number, x: number, y: number, z: number) {
  const s = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: glowMap(), color: ctx.color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }),
  )
  s.scale.set(size, size, 1)
  s.position.set(x, y, z)
  ctx.handle.glows.push(s)
  return s
}

/** Overall calibration of fixture output against the day/night ambient light. */
const OUTPUT = 0.7

/** A fixture's light, as a virtual light at (x, y, z) in the group's frame (see lamps). */
function virtual(ctx: Ctx, g: THREE.Object3D, kind: VirtualLight['kind'], x: number, y: number, z: number, base: number, more: Partial<VirtualLight> = {}) {
  const anchor = new THREE.Object3D()
  anchor.position.set(x, y, z)
  g.add(anchor)
  const b = base * ctx.brightness * OUTPUT
  const v: VirtualLight = { kind, anchor, color: ctx.color, base: b, intensity: b, room: ctx.room, ...more }
  ctx.handle.lights.push(v)
  return v
}

/** Spot light shining straight down. `more`: how big it is, what of its own is under it… (m; see VirtualLight). */
function spotLight(ctx: Ctx, g: THREE.Object3D, x: number, y: number, z: number, intensity: number, angle: number, more: Partial<VirtualLight> = {}) {
  return virtual(ctx, g, 'spot', x, y, z, intensity, { angle, penumbra: 0.65, ...more })
}

/** What an LED strip gives, straight out from it, for each meter of it (candela): about a downlight's light a meter. */
const STRIP = 2.2
/** How far a strip built into something lights (cm): what's right there; beyond it, what it's in is in the way. */
const STRIP_REACH = 110

/**
 * An LED strip's light: `len` cm of it along `axis` (its frame's x, y or z), shining to one side of it (`way`), as a strip
 * does: from all along it. `reach`: how far it lights at all (cm), all the way if left out.
 */
function stripLight(ctx: Ctx, g: THREE.Object3D, len: number, at: [number, number, number], axis: 'x' | 'y' | 'z', way: [number, number, number], candela = STRIP, reach?: number) {
  const wide = 1.2 * CM
  const v = virtual(ctx, g, 'rect', ...at, candela / wide, { width: Math.max(len, 1.5) * CM, height: wide, reach: reach && reach * CM })
  const x = new THREE.Vector3(+(axis === 'x'), +(axis === 'y'), +(axis === 'z'))
  const z = new THREE.Vector3(...way).normalize().negate()
  v.anchor.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z))
}

/** Area light facing down, `w` × `h` cm, centered at (x, y, z) in the group's frame. */
function areaLight(ctx: Ctx, g: THREE.Object3D, w: number, h: number, x: number, y: number, z: number, intensity: number) {
  const v = virtual(ctx, g, 'rect', x, y, z, intensity, { width: Math.max(w, 1) * CM, height: Math.max(h, 1) * CM })
  v.anchor.rotation.x = -Math.PI / 2
}

/** Light shining all around, from something `size` cm big (from its middle). */
function pointLight(ctx: Ctx, g: THREE.Object3D, x: number, y: number, z: number, intensity: number, size: number) {
  virtual(ctx, g, 'point', x, y, z, intensity, { size: size * CM, clear: (size + 2) * CM })
}

/**
 * A shape for a fixture's parts, by all it's made from: kept from one build to the next (see ModelStore.shape), as a home
 * has dozens of the same spots and switches, and an edit changes none of them. Never change one in place.
 */
let shape: Shapes = (_, make) => make()
const shapeOf =
  <A extends unknown[]>(name: string, make: new (...a: A) => THREE.BufferGeometry) =>
  (...a: A) =>
    shape(`${name} ${a.join()}`, () => new make(...a))
const cylinderOf = shapeOf('cylinder', THREE.CylinderGeometry)
const boxOf = shapeOf('box', THREE.BoxGeometry)
const sphereOf = shapeOf('sphere', THREE.SphereGeometry)
const torusOf = shapeOf('torus', THREE.TorusGeometry)
const coneOf = shapeOf('cone', THREE.ConeGeometry)
const roundedOf = shapeOf('rounded', RoundedBoxGeometry)

const dark = () => new THREE.MeshStandardMaterial({ color: '#27272a', roughness: 0.5, metalness: 0.3 })
const white = () => new THREE.MeshStandardMaterial({ color: '#fafafa', roughness: 0.6 })
/** The fixture's chosen frame finish (painted, or shiny metal), or `fallback` for fixtures without a choice. */
function frameMat(sym: PlanSymbol, fallback: () => THREE.MeshStandardMaterial) {
  const f = frameOf(sym)
  if (!f) return fallback()
  return new THREE.MeshStandardMaterial({ color: f.hex, roughness: f.metal ? 0.3 : 0.55, metalness: f.metal ? 0.85 : 0 })
}

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat)
  m.position.set(x, y, z)
  return m
}

/** Flat ring lying in the ceiling plane. */
function ring(r: number, tube: number, mat: THREE.Material, x: number, y: number, z: number) {
  const m = mesh(torusOf(r, tube, 8, 40), mat, x, y, z)
  m.rotation.x = Math.PI / 2
  return m
}

/** Thin rod from a to b. */
function rod(a: THREE.Vector3, b: THREE.Vector3, r: number, mat: THREE.Material) {
  const len = a.distanceTo(b)
  const m = mesh(cylinderOf(r, r, len, 8), mat)
  m.position.copy(a).add(b).multiplyScalar(0.5)
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize())
  return m
}

/**
 * A room's hidden LED strip, whichever it is (cove, hidden light, shadow gap or curtain pocket light): the same strip
 * and output, up over the ceiling from a cove, or down the wall below (a curtain, in a pocket) from the others.
 */
function stripFixture(ctx: Ctx, room: Room, floor: Floor, base: number, sym: PlanSymbol): THREE.Group {
  const g = new THREE.Group()
  const { runs, up, drop } = coveRuns(room, sym)
  const H = base + floor.height
  const y = H - drop
  // From a gap or pocket (or a hidden light's gap) the light comes out at its mouth, all across it.
  const gap = gapOf(room, sym)
  const mouth = gap ? gapDrops(room, sym).mouth : drop
  const area = signedArea(room.points)
  for (const { a, b } of runs) {
    const len = Math.hypot(b.x - a.x, b.y - a.y)
    if (len < 5) continue
    const seg = new THREE.Group()
    seg.position.set((a.x + b.x) / 2, y, (a.y + b.y) / 2)
    seg.rotation.y = -Math.atan2(b.y - a.y, b.x - a.x)
    if (gap) {
      // On the gypsum's side of the gap, facing the wall. (Its frame's z, seen from above, is to the left going from a to b.)
      const n = inwardNormal(a, b, area)
      const wall = n.x * (b.y - a.y) - n.y * (b.x - a.x) > 0 ? 1 : -1
      const mid = (gap / 2 - LED_OFF) * wall
      seg.add(lens(ctx, boxOf(len, 1.2, 0.8)))
      stripLight(ctx, seg, len, [0, -(mouth - drop) - 1, mid], 'x', [0, -1, 0])
      // And what it does inside: the wall, the slab and the gypsum's edge, seen from right under it.
      if (mouth - drop > 6) stripLight(ctx, seg, len, [0, -(mouth - drop) + 1, mid], 'x', [0, 1, 0], STRIP * 0.5, (mouth + 6) * 1.5)
    } else {
      seg.add(lens(ctx, boxOf(len, 1, 1.5)))
      stripLight(ctx, seg, len, [0, up ? 1 : -1, 0], 'x', [0, up ? 1 : -1, 0])
    }
    g.add(seg)
  }
  return g
}

/** A usual spotlight's light, straight down (candela), its beam 60° across; what it is for a narrower or wider one: as much light in all. */
const SPOT = 12
const halfBeam = (beam: number) => (beam / 60) * 0.5
const spread = (beam: number) => 1 - Math.cos(halfBeam(beam) * 0.8)
const candela = (beam: number) => Math.min(45, (SPOT * spread(60)) / spread(beam))

/** How big the glow round a lamp's face is, against its opening: next to none round one that's set back to not dazzle. */
const GLOW: Partial<Record<string, number>> = { fixed: 2.75, tilting: 2.4, panel: 1.7, linear: 1.6 }

/** A spotlight, as it's made (see model/spots), set into the ceiling at `top` (in the holes cut for it) or under it. */
function spotFixture(ctx: Ctx, g: THREE.Group, sym: PlanSymbol, floor: Floor, top: number) {
  const b = spotBuilt(sym)
  const can = b.kind === 'surface'
  const tall = can ? sym.height : 0
  const y = top - tall
  const metal = new Map(SPOT_FRAMES.map((f) => [f.hex, f.metal]))
  const inner = insideOf(sym, frameOf(sym)?.hex ?? '#fafafa')
  const shines = metal.get(inner)
  // Lit, the inside takes some of its lamp's light on itself.
  const inside = new THREE.MeshStandardMaterial({ color: inner, roughness: shines ? 0.3 : 0.55, metalness: shines ? 0.85 : 0, emissive: ctx.color.clone().multiply(new THREE.Color(inner)), emissiveIntensity: 0 })
  Object.assign(inside.userData, { lens: true, lamp: true, lit: 0.35 })
  ctx.handle.emissive.push(inside)
  const materials: Record<SpotPart, () => THREE.Material | null> = {
    frame: () => frameMat(sym, white),
    board: () => gypsum(ceilingColorAt(floor, sym)),
    inside: () => inside,
    glass: () => null,
  }
  const body = new THREE.Group()
  body.position.y = y
  body.scale.set(sym.flipX ? -1 : 1, 1, sym.flipY ? -1 : 1)
  g.add(body)
  // The parts are made together, and kept one by one: made only if one of them isn't there.
  const key = JSON.stringify([b, tall])
  let made: ReturnType<typeof spotShapes> | undefined
  for (const part of ['frame', 'board', 'inside', 'glass'] as const) {
    if (part === 'frame' ? !b.frame : part === 'board' && b.frame) continue
    const geo = shape(`spot ${part} ${key}`, () => (made ??= spotShapes(b, tall))[part] ?? new THREE.BufferGeometry())
    const mat = materials[part]()
    const m = mat ? new THREE.Mesh(geo, mat) : lens(ctx, geo)
    m.userData.small = true
    body.add(m)
  }
  const halo = GLOW[b.kind]
  if (halo) for (const { mouth } of b.lamps) g.add(glow(ctx, mouth.a * 2 * halo, mouth.x, y - 1.5, mouth.y))
  const lean = (-b.tilt * (sym.flipY ? -1 : 1) * Math.PI) / 180
  for (const { x, share } of b.lights) {
    const size = Math.max(b.lamps[0].face.a, b.kind === 'linear' ? 0 : (b.whole.a - b.whole.b) * 0.5) * CM
    spotLight(ctx, g, x, y - 1.5, 0, candela(b.beam) * share, halfBeam(b.beam), { size }).anchor.rotation.x = lean
  }
}

const brass = () => new THREE.MeshStandardMaterial({ color: '#b08d57', metalness: 0.8, roughness: 0.3 })
const twoSided = <T extends THREE.Mesh>(m: T) => {
  ;(m.material as THREE.Material).side = THREE.DoubleSide
  return m
}

/**
 * A wall light in one of its other styles (see WALL_LIGHT_STYLES): w wide, standing d out from the wall behind it (at
 * -d/2), h high from `hang` up.
 */
function wallLight(ctx: Ctx, g: THREE.Group, sym: PlanSymbol, w: number, d: number, h: number, hang: number) {
  const metal = frameMat(sym, dark)
  const wall = -d / 2
  const mid = hang + h / 2
  const rose = (r: number, y: number) => {
    const m = mesh(cylinderOf(r, r, 1.4, 28), metal, 0, y, wall + 0.7)
    m.rotation.x = Math.PI / 2
    g.add(m)
  }
  const to = (a: [number, number, number], b: [number, number, number], r = 0.5) => g.add(rod(new THREE.Vector3(...a), new THREE.Vector3(...b), r, metal))
  switch (styleOf(sym)) {
    case 'globe': {
      // A frosted glass globe on a short bracket.
      const r = Math.min(w, h, d - 1.5) / 2
      const z = d / 2 - r
      rose(Math.min(3, r * 0.6), mid - r * 0.45)
      to([0, mid - r * 0.45, wall + 1], [0, mid - r * 0.45, z], 0.6)
      g.add(mesh(cylinderOf(r * 0.42, r * 0.3, r * 0.5, 24), metal, 0, mid - r * 0.86, z))
      g.add(lens(ctx, sphereOf(r, 32, 22)).translateY(mid).translateZ(z))
      g.add(glow(ctx, r * 4, 0, mid, z))
      pointLight(ctx, g, 0, mid, z, 3.2, r)
      break
    }
    case 'updown': {
      // A short tube, open at both ends: a beam up the wall and one down it.
      const r = Math.min(w, d - 2) / 2
      const z = d / 2 - r
      g.add(mesh(cylinderOf(r, r, h, 32), metal, 0, mid, z))
      g.add(mesh(roundedOf(3, h * 0.4, Math.max(1, z - r - wall + 1), 2, 0.4), metal, 0, mid, (wall + z - r) / 2))
      for (const s of [-1, 1]) {
        g.add(lens(ctx, cylinderOf(r * 0.78, r * 0.78, 0.4, 24)).translateY(mid + s * (h / 2 + 0.1)).translateZ(z))
        const beam = spotLight(ctx, g, 0, mid + s * (h / 2 + 0.6), z, 5, 0.6, { penumbra: 0.8, size: r * CM, clear: 2 * CM })
        if (s > 0) beam.anchor.rotation.x = Math.PI
      }
      break
    }
    case 'reading': {
      // A small head on a jointed arm, turned down to a book.
      const y = hang + h * 0.3
      rose(Math.min(3.4, w * 0.4), y)
      const elbow: [number, number, number] = [0, hang + h - 3, wall + d * 0.45]
      const tip: [number, number, number] = [0, hang + h * 0.72, d / 2 - 5]
      to([0, y, wall + 1], elbow, 0.45)
      to(elbow, tip, 0.45)
      g.add(mesh(sphereOf(0.9, 14, 10), metal, ...elbow))
      const head = new THREE.Group()
      head.position.set(...tip)
      head.rotation.x = -0.45
      head.add(mesh(cylinderOf(1.6, 3.2, 7, 28), metal, 0, -2.5, 0))
      head.add(lens(ctx, cylinderOf(2.7, 2.7, 0.3, 24)).translateY(-6.1))
      g.add(head)
      const beam = spotLight(ctx, g, 0, tip[1] - 5.6, tip[2] + 2.7, 5, 0.62, { penumbra: 0.7, size: 2.5 * CM, clear: 3 * CM })
      beam.anchor.rotation.x = -0.45
      break
    }
    case 'bar': {
      // A slim bar held off the wall, lit all along: out into the room, and up and down the wall it's on.
      const z = d / 2 - 1.5
      rose(Math.min(4, w * 0.15), mid)
      to([0, mid, wall + 1], [0, mid, z - 1], 0.7)
      g.add(mesh(roundedOf(w, 2.6, 2.6, 2, 0.6), metal, 0, mid, z - 0.4))
      g.add(lens(ctx, boxOf(w - 1, 1.7, 0.7)).translateY(mid).translateZ(z + 1.2))
      for (const s of [-1, 1]) stripLight(ctx, g, w - 1, [0, mid + s * 1.6, z + 0.6], 'x', [0, s, 0.3], 3.2)
      break
    }
    default: {
      // A linen shade on a bracket, open above and below.
      const r = Math.min(w, d - 1) / 2
      const z = d / 2 - r
      const y = hang + h * 0.36
      rose(3.2, hang + 4)
      to([0, hang + 4, wall + 1], [0, hang + 4, z], 0.55)
      to([0, hang + 4, z], [0, y, z], 0.55)
      const shade = twoSided(lens(ctx, cylinderOf(r * 0.72, r, h * 0.62, 40, 1, true)))
      shade.position.set(0, y + h * 0.31, z)
      g.add(shade)
      g.add(glow(ctx, r * 3.4, 0, y + h * 0.3, z))
      stripLight(ctx, g, h * 0.5, [0, y + h * 0.31, z], 'y', [0, 0, 1], 3)
      const open = { penumbra: 1, size: 4 * CM, clear: h * CM }
      spotLight(ctx, g, 0, y + h * 0.5, z, 1.8, 1.05, open).anchor.rotation.x = Math.PI
      spotLight(ctx, g, 0, y + h * 0.1, z, 1.8, 1.05, open)
    }
  }
}

/** A pendant light in one of its styles (see PENDANT_STYLES): radius r, shade height h, its bottom at `hang`. */
function pendant(ctx: Ctx, g: THREE.Group, style: string, r: number, h: number, hang: number, top: number) {
  const cord = (y: number, x = 0, z = 0) => g.add(mesh(cylinderOf(0.3, 0.3, Math.max(1, top - y), 6), dark(), x, (top + y) / 2, z))
  const metal = style === 'drum' || style === 'lantern' || style === 'bell' ? brass() : dark()
  g.add(mesh(cylinderOf(5, 5, 2, 24), metal, 0, top - 1, 0)) // ceiling canopy
  switch (style) {
    case 'dome': {
      // A smooth metal half sphere, open at the bottom.
      cord(hang + h)
      const shell = twoSided(mesh(sphereOf(r, 40, 14, 0, Math.PI * 2, 0, Math.PI / 2), metal, 0, hang, 0))
      shell.scale.y = h / r
      g.add(shell)
      g.add(lens(ctx, sphereOf(3.5, 16, 12)).translateY(hang + h * 0.3))
      g.add(glow(ctx, r * 2.2, 0, hang + 1, 0))
      // (Its shade's solid: all of it comes out under it.)
      spotLight(ctx, g, 0, hang + h * 0.25, 0, 11, 1, { size: 0.035, clear: (h * 0.25 + 3) * CM })
      break
    }
    case 'globe': {
      // A frosted glass sphere glowing all over, on a small cap.
      cord(hang + 2 * r)
      g.add(mesh(cylinderOf(2.5, 3.5, 3, 20), brass(), 0, hang + 2 * r - 1, 0))
      g.add(lens(ctx, sphereOf(r, 32, 20)).translateY(hang + r))
      g.add(glow(ctx, r * 3, 0, hang + r, 0))
      pointLight(ctx, g, 0, hang + r, 0, 5, r)
      break
    }
    case 'ring': {
      // A glowing ring on three thin wires.
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2
        g.add(rod(new THREE.Vector3(0, top - 2, 0), new THREE.Vector3(Math.cos(a) * (r - 1.5), hang + 1.5, Math.sin(a) * (r - 1.5)), 0.12, dark()))
      }
      g.add(ring(r - 1.5, 1.6, dark(), 0, hang + 1.5, 0))
      const glowRing = lens(ctx, torusOf(r - 1.5, 0.9, 10, 64))
      glowRing.rotation.x = Math.PI / 2
      glowRing.position.y = hang + 0.6
      g.add(glowRing)
      g.add(glow(ctx, r * 2.4, 0, hang, 0))
      spotLight(ctx, g, 0, hang, 0, 9, 1.45, { penumbra: 1, size: r * CM * 0.7 })
      pointLight(ctx, g, 0, hang + 1, 0, 1, r)
      break
    }
    case 'cluster': {
      // Small globes on cords of different lengths.
      const drops = [0, 14, 6, 22, 10]
      drops.forEach((drop, i) => {
        const a = (i / drops.length) * Math.PI * 2
        const x = Math.cos(a) * r * 0.55
        const z = Math.sin(a) * r * 0.55
        const b = Math.max(6, r * 0.25)
        const y = hang + drop
        cord(y + 2 * b, x, z)
        g.add(lens(ctx, sphereOf(b, 20, 14)).translateX(x).translateY(y + b).translateZ(z))
        g.add(glow(ctx, b * 3, x, y + b, z))
      })
      pointLight(ctx, g, 0, hang + 15, 0, 7, r * 0.6)
      break
    }
    case 'drum': {
      // A fabric drum shade lit from inside, with rims at the top and bottom.
      cord(hang + h)
      g.add(twoSided(lens(ctx, cylinderOf(r, r, h, 48, 1, true)).translateY(hang + h / 2)))
      for (const y of [hang, hang + h]) g.add(ring(r, 0.4, metal, 0, y, 0))
      g.add(glow(ctx, r * 2.6, 0, hang + h / 2, 0))
      pointLight(ctx, g, 0, hang + h / 2, 0, 4, r)
      spotLight(ctx, g, 0, hang + 2, 0, 7, 0.9, { size: r * CM * 0.5 })
      break
    }
    case 'lantern': {
      // A square frame with glass panes and a pointed cap, a light inside.
      cord(hang + h + 8)
      const s = r * 1.6
      for (const [x, z] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ]) {
        g.add(mesh(boxOf(1.2, h, 1.2), metal, (x * s) / 2, hang + h / 2, (z * s) / 2))
      }
      g.add(mesh(boxOf(s + 2, 1.5, s + 2), metal, 0, hang, 0))
      const cap = mesh(coneOf(s * 0.78, 9, 4), metal, 0, hang + h + 4.5, 0)
      cap.rotation.y = Math.PI / 4
      g.add(cap)
      g.add(lens(ctx, boxOf(s - 1.5, h - 3, s - 1.5)).translateY(hang + h / 2))
      g.add(glow(ctx, s * 2, 0, hang + h / 2, 0))
      pointLight(ctx, g, 0, hang + h / 2, 0, 4, s / 2)
      break
    }
    case 'bell': {
      // A glass bell with a brass cap, the bulb showing through.
      cord(hang + h + 3)
      const profile = [
        [r, 0],
        [r * 0.96, h * 0.12],
        [r * 0.78, h * 0.4],
        [r * 0.5, h * 0.75],
        [r * 0.32, h * 0.95],
        [r * 0.3, h],
      ].map(([x, y]) => new THREE.Vector2(x, y))
      g.add(twoSided(lens(ctx, new THREE.LatheGeometry(profile, 40)).translateY(hang)))
      g.add(mesh(cylinderOf(r * 0.3, r * 0.34, 4, 24), metal, 0, hang + h + 1, 0))
      g.add(ring(r, 0.35, metal, 0, hang, 0))
      g.add(glow(ctx, r * 2.4, 0, hang + h * 0.4, 0))
      spotLight(ctx, g, 0, hang + h * 0.4, 0, 9, 0.85, { size: 0.03, clear: (h * 0.4 + 3) * CM })
      pointLight(ctx, g, 0, hang + h * 0.45, 0, 3, r)
      break
    }
    default: {
      // Cone: an industrial metal cone, the bulb inside.
      cord(hang + h)
      g.add(twoSided(mesh(cylinderOf(4, r, h, 32, 1, true), dark(), 0, hang + h / 2, 0)))
      g.add(lens(ctx, sphereOf(4, 16, 12)).translateY(hang + h * 0.35))
      g.add(glow(ctx, r * 2.2, 0, hang + 2, 0))
      spotLight(ctx, g, 0, hang + h * 0.3, 0, 12, 0.9, { size: 0.04, clear: (h * 0.3 + 3) * CM })
    }
  }
}

/**
 * A light fixture (or switch) with its three.js lights. Returns the object in world position,
 * or null for things that have no 3D form.
 */
export function buildFixture(
  sym: PlanSymbol,
  kind: FixtureKind,
  floor: Floor,
  base: number,
  handles: { lights: LightHandle[]; switches: SwitchHandle[] },
  shapes: Shapes,
): THREE.Object3D | null {
  shape = shapes
  const pose = symbolPose(sym, floor.rooms)
  const pick = { floorId: floor.id, kind: 'symbol' as const, id: sym.id }
  // (In the shade of the ceiling, like all in the room: or the sun would shine on it straight through the roof.)
  const own = (o: THREE.Object3D) => {
    o.userData.pick = pick
    o.receiveShadow = true
  }

  if (kind === 'switch') {
    const g = new THREE.Group()
    const plate = mesh(roundedOf(8.5, 12.5, 1.2, 2, 0.45), white())
    const indicator = new THREE.MeshStandardMaterial({ color: '#22c55e', emissive: '#22c55e', emissiveIntensity: 1 })
    plate.add(mesh(roundedOf(5.2, 7.6, 1, 2, 0.35), white(), 0, -0.8, 0.5)) // rocker
    plate.add(mesh(boxOf(1.2, 1.2, 0.6), indicator, 0, 4.6, 0.8))
    g.add(plate)
    g.position.set(pose.x, base + (sym.height || 110), pose.y)
    // Local +Z is the symbol's local +y, which points into the room; the plate sits on the wall behind.
    g.rotation.y = (-pose.rotation * Math.PI) / 180
    plate.position.z = -(sym.depth / 2 - 0.6)
    g.traverse(own)
    handles.switches.push({ floorId: floor.id, id: sym.id, indicator })
    return g
  }

  const handle: LightHandle = { floorId: floor.id, id: sym.id, lights: [], emissive: [], glows: [], glowAt: [], glowColors: [] }
  const ctx: Ctx = {
    color: new THREE.Color(lightHex(sym.light)),
    brightness: sym.light?.brightness ?? 1,
    handle,
    room: kind === 'cove' || kind === 'gap' ? sym.room : floor.rooms.find((r) => pointInPolygon(pose, r.points))?.id,
  }
  handles.lights.push(handle)

  if (kind === 'cove' || kind === 'gap') {
    const plain = floor.rooms.find((r) => r.id === sym.room)
    if (!plain) return null
    const room = ceilingRoom(plain, floor)
    const g = stripFixture(ctx, room, floor, base, ceilingLight(sym, room))
    g.traverse(own)
    return g
  }

  const top = base + ceilingHeightAt(floor, pose)
  const g = new THREE.Group()
  g.position.set(pose.x, 0, pose.y)
  g.rotation.y = (-pose.rotation * Math.PI) / 180
  const w = sym.width
  const d = sym.depth
  const hang = base + (sym.elevation ?? 170)

  switch (kind) {
    case 'spot':
      // (Against the slab, its ceiling's drawn a hair under it.)
      spotFixture(ctx, g, sym, floor, Math.min(top, base + floor.height - 0.2))
      break
    case 'profile': {
      g.add(mesh(boxOf(w, 2, d), new THREE.MeshStandardMaterial({ color: '#a1a1aa', metalness: 0.6, roughness: 0.35 }), 0, top - 1, 0))
      g.add(lens(ctx, boxOf(w - 2, 0.4, d - 2)).translateY(top - 2.2))
      areaLight(ctx, g, w, d, 0, top - 2.6, 0, 40)
      break
    }
    case 'track': {
      // Track and module housings in the track's color, its profile as chosen (see TRACK_PROFILES); installed on the
      // ceiling, set into it (with a trim round it, or plastered in), or hung below it on wires. Its modules on its
      // underside (y0).
      const body = frameMat(sym, dark)
      const style = styleOf(sym)
      const p = trackProfile(sym)
      let y0 = top - p.h
      if (style === 'recessed' || style === 'trimless') {
        // Its channel up in the ceiling: its open underside (and a trim round it) at the ceiling.
        y0 = top - 0.3
        if (style === 'recessed') g.add(mesh(boxOf(w + 2, 0.25, p.w + 2.4), body, 0, top - 0.125, 0))
        g.add(mesh(boxOf(w, 0.3, p.w), body, 0, top - 0.15, 0))
        g.add(mesh(boxOf(w - 0.4, 0.31, p.w * 0.45), dark(), 0, top - 0.15, 0))
      } else {
        if (style === 'suspended') y0 = Math.min(top - p.h - 5, base + (sym.elevation ?? TRACK_HANG))
        g.add(mesh(boxOf(w, p.h, p.w), body, 0, y0 + p.h / 2, 0))
        if (style === 'suspended') {
          // On fine wires from a small canopy on the ceiling, near each end (and the middle of a long one).
          const xs = w > 300 ? [-w / 2 + 15, 0, w / 2 - 15] : [-w / 2 + 15, w / 2 - 15]
          for (const x of xs) {
            g.add(mesh(cylinderOf(0.1, 0.1, top - y0 - p.h, 6), dark(), x, (top + y0 + p.h) / 2, 0))
            g.add(mesh(cylinderOf(2.5, 2.5, 1, 16), body, x, top - 0.5, 0))
          }
        }
      }
      for (const m of sym.modules ?? []) {
        const x = m.offset - w / 2
        if (m.kind === 'spot') {
          g.add(mesh(cylinderOf(3, 3, 11, 20), body, x, y0 - 6, 0))
          g.add(lens(ctx, cylinderOf(2.4, 2.4, 0.4, 20)).translateX(x).translateY(y0 - 11.7))
          g.add(glow(ctx, 16, x, y0 - 13, 0))
          spotLight(ctx, g, x, y0 - 12, 0, 14, 0.38)
        } else if (m.kind === 'linear') {
          g.add(mesh(boxOf(36, 4, 5), body, x, y0 - 2, 0))
          g.add(lens(ctx, boxOf(34, 0.4, 3.6)).translateX(x).translateY(y0 - 4.2))
          areaLight(ctx, g, 34, 3.6, x, y0 - 4.5, 0, 45)
        } else if (m.kind === 'folding') {
          // A linear head on a hinge below the track, folded over to one side.
          g.add(mesh(boxOf(3, 5, 2), body, x, y0 - 2.5, 0))
          const head = new THREE.Group()
          head.position.set(x, y0 - 6, 0)
          head.rotation.x = 0.6
          head.add(mesh(boxOf(24, 2.5, 5), body, 0, 0, 0))
          head.add(lens(ctx, boxOf(22, 0.4, 3.6)).translateY(-1.4))
          areaLight(ctx, head, 22, 3.6, 0, -1.8, 0, 60)
          g.add(head)
        } else if (m.kind === 'washer') {
          // A housing off to one side of the track, its lens slanted to light the wall beside it.
          g.add(mesh(boxOf(30, 6, 4), body, x, y0 - 3, p.w / 2 + 2))
          const slant = lens(ctx, boxOf(28, 4, 0.4))
          slant.position.set(x, y0 - 4, p.w / 2 + 4.3)
          slant.rotation.x = -0.6
          g.add(slant)
          spotLight(ctx, g, x, y0 - 6, p.w / 2 + 6, 12, 1).anchor.rotation.x = -0.7
        } else if (m.kind === 'pendant') {
          // A small cylinder shade on its cord, half a metre below the track.
          const drop = 50
          g.add(mesh(cylinderOf(0.2, 0.2, drop, 6), dark(), x, y0 - drop / 2, 0))
          g.add(mesh(cylinderOf(3.5, 5, 12, 24), body, x, y0 - drop - 6, 0))
          g.add(lens(ctx, cylinderOf(4.6, 4.6, 0.4, 24)).translateX(x).translateY(y0 - drop - 12.2))
          g.add(glow(ctx, 18, x, y0 - drop - 13, 0))
          spotLight(ctx, g, x, y0 - drop - 13, 0, 12, 0.7)
        } else {
          g.add(mesh(boxOf(28, 6, 8), body, x, y0 - 3, 0))
          for (const o of [-8, 0, 8]) g.add(lens(ctx, cylinderOf(2, 2, 0.4, 16)).translateX(x + o).translateY(y0 - 6.2))
          spotLight(ctx, g, x, y0 - 7, 0, 16, 0.6)
        }
      }
      break
    }
    case 'pendant':
      pendant(ctx, g, sym.style ?? 'cone', w / 2, sym.height || 30, hang, top)
      break
    case 'linear-pendant': {
      const h = sym.height || 8
      for (const x of [-w / 2 + 10, w / 2 - 10]) {
        g.add(mesh(cylinderOf(3, 3, 1.5, 16), dark(), x, top - 0.75, 0))
        g.add(mesh(cylinderOf(0.25, 0.25, Math.max(1, top - (hang + h)), 6), dark(), x, (top + hang + h) / 2, 0))
      }
      g.add(mesh(boxOf(w, h, d), dark(), 0, hang + h / 2, 0))
      g.add(lens(ctx, boxOf(w - 4, 0.4, d - 4)).translateY(hang - 0.2))
      areaLight(ctx, g, w - 4, d - 4, 0, hang - 0.5, 0, 45)
      break
    }
    case 'chandelier': {
      const h = sym.height || 60
      const style = styleOf(sym)
      if (style !== 'classic') {
        chandelier(ctx, g, style, w / 2, h, hang, top)
        break
      }
      const r = (w / 2) * 0.75
      const brass = new THREE.MeshStandardMaterial({ color: '#b08d57', metalness: 0.8, roughness: 0.3 })
      g.add(mesh(cylinderOf(0.6, 0.6, Math.max(1, top - (hang + h)), 8), brass, 0, (top + hang + h) / 2, 0))
      g.add(mesh(cylinderOf(6, 6, 2, 24), brass, 0, top - 1, 0)) // canopy
      g.add(mesh(sphereOf(3, 16, 12), brass, 0, hang + h * 0.3, 0)) // hub
      g.add(mesh(coneOf(2, 5, 12), brass, 0, hang + h * 0.3 - 5, 0).rotateX(Math.PI)) // finial
      g.add(mesh(cylinderOf(0.8, 0.8, h * 0.7, 8), brass, 0, hang + h * 0.55, 0))
      const ring = mesh(torusOf(r, 0.8, 8, 48), brass, 0, hang + h * 0.3, 0)
      ring.rotation.x = Math.PI / 2
      g.add(ring)
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2
        const x = Math.cos(a) * r
        const z = Math.sin(a) * r
        // Curved-looking arm from the hub, a candle cup and a bulb.
        const hub = new THREE.Vector3(0, hang + h * 0.3, 0)
        const elbow = new THREE.Vector3(x * 0.55, hang + h * 0.3 - 6, z * 0.55)
        g.add(rod(hub, elbow, 0.5, brass), rod(elbow, new THREE.Vector3(x, hang + h * 0.3, z), 0.5, brass))
        g.add(mesh(cylinderOf(2.4, 1.4, 3, 12), brass, x, hang + h * 0.3 + 1.5, z))
        g.add(lens(ctx, sphereOf(3, 12, 10)).translateX(x).translateY(hang + h * 0.3 + 5).translateZ(z))
        g.add(glow(ctx, 18, x, hang + h * 0.3 + 5, z))
      }
      pointLight(ctx, g, 0, hang + h * 0.35, 0, 9, r * 0.5)
      break
    }
    case 'ceiling': {
      g.add(mesh(cylinderOf(w / 2, w / 2, 5, 32), white(), 0, top - 2.5, 0))
      g.add(ring(w / 2 - 0.6, 0.7, white(), 0, top - 5, 0)) // rim
      g.add(lens(ctx, cylinderOf(w / 2 - 2, w / 2 - 2, 0.4, 32)).translateY(top - 5.2))
      g.add(glow(ctx, w * 1.6, 0, top - 8, 0))
      // Flat on the ceiling: down and out, none of it back up.
      spotLight(ctx, g, 0, top - 5.5, 0, 11, 1.5, { penumbra: 1, size: (w / 2) * CM })
      break
    }
    case 'wall': {
      const h = sym.height || 25
      if (styleOf(sym) !== 'half') {
        wallLight(ctx, g, sym, w, d, h, hang)
        break
      }
      g.add(mesh(roundedOf(w * 0.6, h, 4, 2, 1), sym.frame ? frameMat(sym, dark) : dark(), 0, hang + h / 2, -d / 2 + 2))
      // Half cylinder bulging into the room (+Z).
      g.add(lens(ctx, cylinderOf(w / 2, w / 2, h * 0.8, 24, 1, false, -Math.PI / 2, Math.PI)).translateY(hang + h / 2).translateZ(-d / 2 + 3))
      g.add(glow(ctx, 40, 0, hang + h / 2, 4))
      // Out into the room through its shade, and out of its top and bottom, up and down the wall it's on.
      stripLight(ctx, g, h * 0.8, [0, hang + h / 2, 4 - d / 2], 'y', [0, 0, 1], 420 / Math.max(10, h))
      const open = { penumbra: 1, size: 4 * CM, clear: h * CM }
      spotLight(ctx, g, 0, hang + h * 0.8, 9 - d / 2, 1.6, 1.15, open).anchor.rotation.x = Math.PI
      spotLight(ctx, g, 0, hang + h * 0.2, 9 - d / 2, 1.6, 1.15, open)
      break
    }
  }
  g.traverse(own)
  return g
}

/**
 * A cabinet's LED lighting (display cabinet, sideboard, coffee corner, niche, mirror): its strips and lamps, in the
 * cabinet's frame, switched like any light (see applyLightState).
 */
export function cabinetLights(
  sym: PlanSymbol,
  leds: CabinetLeds,
  floor: Floor,
  room: string | undefined,
  handles: { lights: LightHandle[] },
  shapes: Shapes,
): THREE.Group {
  shape = shapes
  const handle: LightHandle = { floorId: floor.id, id: sym.id, lights: [], emissive: [], glows: [], glowAt: [], glowColors: [] }
  const ctx: Ctx = { color: new THREE.Color(lightHex(sym.light)), brightness: sym.light?.brightness ?? 1, handle, room }
  handles.lights.push(handle)
  const g = new THREE.Group()
  for (const s of leds.strips) {
    if (!s.unseen) {
      const geo = s.axis === 'x' ? boxOf(s.len, 0.6, 1) : s.axis === 'z' ? boxOf(1, 0.6, s.len) : boxOf(1, s.len, 0.6)
      g.add(lens(ctx, geo).translateX(s.x).translateY(s.y).translateZ(s.z))
    }
    if (s.candela !== 0) stripLight(ctx, g, s.len, [s.x, s.y, s.z], s.axis, s.way ?? [0, -1, 0], s.candela, s.reach ?? STRIP_REACH)
  }
  for (const geo of leds.lenses ?? []) g.add(lens(ctx, geo))
  if (leds.trims) for (const geo of leds.trims) g.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: leds.trim ?? '#c9c7c3', metalness: leds.trim ? 0 : 0.55, roughness: 0.5 })))
  for (const h of leds.halos ?? []) g.add(halo(ctx, h.geo, h.map))
  for (const p of leds.spots) spotLight(ctx, g, p.x, p.y, p.z, p.intensity, p.angle)
  return g
}

/**
 * A chandelier in one of its other styles (see CHANDELIER_STYLES): radius r, h tall, its bottom at `hang`. Many small
 * parts (crystals, tubes) are merged into one mesh each, to keep it cheap to draw.
 */
function chandelier(ctx: Ctx, g: THREE.Group, style: string, r: number, h: number, hang: number, top: number) {
  const chrome = new THREE.MeshStandardMaterial({ color: '#d4d4d8', metalness: 0.9, roughness: 0.2 })
  const gold = brass()
  const black = dark()
  const merged = (geos: THREE.BufferGeometry[]) => {
    const geo = mergeGeometries(geos.map((x) => (x.index ? x.toNonIndexed() : x)))
    geos.forEach((x) => x.dispose())
    return geo!
  }
  const at = (geo: THREE.BufferGeometry, x: number, y: number, z: number) => geo.translate(x, y, z)
  switch (style) {
    case 'crystal': {
      // Tiers of crystal drops hanging from chrome rings, candle bulbs on top.
      g.add(mesh(cylinderOf(6, 6, 2, 24), chrome, 0, top - 1, 0))
      g.add(mesh(cylinderOf(0.5, 0.5, Math.max(1, top - (hang + h)), 8), chrome, 0, (top + hang + h) / 2, 0))
      g.add(mesh(cylinderOf(0.8, 0.8, h, 8), chrome, 0, hang, 0))
      const crystal = new THREE.MeshStandardMaterial({ color: '#f8fafc', metalness: 0.1, roughness: 0.02, transparent: true, opacity: 0.75, emissive: ctx.color, emissiveIntensity: 0 })
      // (Full of its candles' light, while they're on.)
      crystal.userData.lens = crystal.userData.lamp = true
      crystal.userData.lit = 0.15
      ctx.handle.emissive.push(crystal)
      const tiers = [
        [1, h * 0.75],
        [0.72, h * 0.45],
        [0.42, h * 0.15],
      ] as const
      for (const [f, y] of tiers) g.add(ring(r * f, 0.5, chrome, 0, hang + y, 0))
      const drops = () => {
        const all: THREE.BufferGeometry[] = []
        for (const [f, y] of tiers) {
          const rr = r * f
          const n = Math.max(10, Math.round(rr * 0.9))
          for (let i = 0; i < n; i++) {
            const a = (i / n) * Math.PI * 2
            const len = 6 + (i % 3) * 3
            all.push(at(new THREE.OctahedronGeometry(1.4), Math.cos(a) * rr, hang + y - len, Math.sin(a) * rr))
            all.push(at(new THREE.CylinderGeometry(0.15, 0.15, len, 4), Math.cos(a) * rr, hang + y - len / 2, Math.sin(a) * rr))
          }
        }
        return merged(all)
      }
      g.add(mesh(shape(`drops ${r} ${h} ${hang}`, drops), crystal))
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2
        const x = Math.cos(a) * r
        const z = Math.sin(a) * r
        g.add(mesh(cylinderOf(1.2, 1.2, 6, 10), chrome, x, hang + h * 0.75 + 3, z))
        g.add(lens(ctx, sphereOf(2.2, 10, 8)).translateX(x).translateY(hang + h * 0.75 + 8).translateZ(z))
        g.add(glow(ctx, 14, x, hang + h * 0.75 + 8, z))
      }
      pointLight(ctx, g, 0, hang + h * 0.5, 0, 9, r * 0.6)
      break
    }
    case 'led-rings':
    case 'led-tilted': {
      // Glowing rings on thin wires: stacked level, or tilted around one another.
      g.add(mesh(cylinderOf(7, 7, 1.5, 32), black, 0, top - 0.75, 0))
      const rings = [
        [1, 0, 0, 0],
        [0.72, h * 0.35, 0.5, 0.2],
        [0.46, h * 0.65, -0.4, 0.6],
      ] as const
      rings.forEach(([f, dy, tx, tz], i) => {
        const rr = r * f
        const y = hang + (style === 'led-rings' ? dy : h * 0.4)
        const holder = new THREE.Group()
        holder.position.y = y
        if (style === 'led-tilted') holder.rotation.set(tx, i * 1.1, tz)
        const band = new THREE.Mesh(torusOf(rr, 1.1, 10, 72), gold)
        band.rotation.x = Math.PI / 2
        holder.add(band)
        const lit = lens(ctx, torusOf(rr, 0.7, 8, 72))
        lit.rotation.x = Math.PI / 2
        lit.position.y = -0.9
        holder.add(lit)
        g.add(holder)
        // Wires up to the canopy from three points of the ring.
        holder.updateMatrix()
        for (let k = 0; k < 3; k++) {
          const a = (k / 3) * Math.PI * 2 + i
          const p = new THREE.Vector3(Math.cos(a) * rr, 0, Math.sin(a) * rr).applyMatrix4(holder.matrix)
          g.add(rod(new THREE.Vector3(Math.cos(a) * 5, top - 1, Math.sin(a) * 5), p, 0.08, black))
        }
      })
      g.add(glow(ctx, r * 2.4, 0, hang + h * 0.3, 0))
      pointLight(ctx, g, 0, hang + h * 0.3, 0, 9, r * 0.6)
      break
    }
    case 'led-cascade': {
      // Glowing tubes of different lengths hanging from a round plate, in a spiral.
      g.add(mesh(cylinderOf(r, r, 2, 48), gold, 0, top - 1, 0))
      const n = Math.max(12, Math.round(r * 0.6))
      const span = top - hang
      const runs = Array.from({ length: n }, (_, i) => {
        const a = i * 2.4
        const rr = r * 0.9 * Math.sqrt((i + 0.5) / n)
        const x = Math.cos(a) * rr
        const z = Math.sin(a) * rr
        // Longest in the middle, shorter outward.
        const len = Math.max(20, h * (1 - rr / r) + 15)
        return { x, z, len, bottom: top - Math.min(span, h + 20) + (h - len) * 0.6 }
      })
      const tubes = () => merged(runs.map(({ x, z, len, bottom }) => at(new THREE.CylinderGeometry(0.9, 0.9, len, 8), x, bottom + len / 2, z)))
      const wires = () => merged(runs.map(({ x, z, len, bottom }) => at(new THREE.CylinderGeometry(0.06, 0.06, top - 2 - (bottom + len), 3), x, (top - 2 + bottom + len) / 2, z)))
      g.add(lens(ctx, shape(`tubes ${r} ${h} ${hang} ${top}`, tubes)))
      g.add(mesh(shape(`wires ${r} ${h} ${hang} ${top}`, wires), black))
      g.add(glow(ctx, r * 2.2, 0, hang + h * 0.5, 0))
      pointLight(ctx, g, 0, hang + h * 0.5, 0, 9, r * 0.6)
      break
    }
    default: {
      // Sputnik: rods out in all directions from a ball, a bulb on each end.
      const cy = hang + h / 2
      g.add(mesh(cylinderOf(6, 6, 2, 24), gold, 0, top - 1, 0))
      g.add(mesh(cylinderOf(0.6, 0.6, Math.max(1, top - cy), 8), gold, 0, (top + cy) / 2, 0))
      g.add(mesh(sphereOf(4, 20, 14), gold, 0, cy, 0))
      const n = 14
      const ways = Array.from({ length: n }, (_, i) => {
        // Spread evenly over a sphere.
        const yy = 1 - (2 * (i + 0.5)) / n
        const rad = Math.sqrt(1 - yy * yy) * 0.9
        const a = i * 2.4
        return new THREE.Vector3(Math.cos(a) * rad, yy * 0.6, Math.sin(a) * rad).normalize()
      })
      const rods = () =>
        merged(
          ways.map((dir) => {
            const geo = new THREE.CylinderGeometry(0.4, 0.4, r - 6, 6)
            geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir))
            const mid = dir.clone().multiplyScalar((r - 6) / 2).add(new THREE.Vector3(0, cy, 0))
            return at(geo, mid.x, mid.y, mid.z)
          }),
        )
      for (const dir of ways) {
        const end = dir.clone().multiplyScalar(r - 4).add(new THREE.Vector3(0, cy, 0))
        g.add(lens(ctx, sphereOf(2.2, 10, 8)).translateX(end.x).translateY(end.y).translateZ(end.z))
      }
      g.add(mesh(shape(`rods ${r} ${cy}`, rods), gold))
      g.add(glow(ctx, r * 2.2, 0, cy, 0))
      pointLight(ctx, g, 0, cy, 0, 8, r * 0.6)
    }
  }
}

const glowVertex = `
attribute float size;
attribute vec3 color;
uniform float halfHeight;
varying vec3 vColor;
void main() {
  vColor = color;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  // Sized in model units, like the sprites these replace.
  gl_PointSize = size * length(modelMatrix[0].xyz) * projectionMatrix[1][1] * halfHeight / -mv.z;
}`

const glowFragment = `
uniform float opacity;
varying vec3 vColor;
void main() {
  float d = length(gl_PointCoord - vec2(0.5)) * 2.0;
  if (d >= 1.0 || dot(vColor, vColor) == 0.0) discard;
  float a = d < 0.25 ? mix(1.0, 0.55, d / 0.25) : mix(0.55, 0.0, (d - 0.25) / 0.75);
  gl_FragColor = vec4(vColor, a * opacity);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

let glowMaterial: THREE.ShaderMaterial | undefined

/**
 * All the fixtures' glow halos as one cloud of points: one draw call instead of one per sprite. Each light handle
 * keeps the indices of its points and their colors, to switch them with its lights (see applyLightState).
 */
export function bakeGlows(root: THREE.Object3D, handles: LightHandle[]) {
  root.updateMatrixWorld(true)
  const pos: number[] = []
  const size: number[] = []
  const p = new THREE.Vector3()
  const inv = root.matrixWorld.clone().invert()
  for (const h of handles) {
    for (const s of h.glows) {
      s.getWorldPosition(p).applyMatrix4(inv)
      h.glowAt.push(size.length)
      h.glowColors.push((s.material as THREE.SpriteMaterial).color.clone())
      pos.push(p.x, p.y, p.z)
      size.push(s.scale.x)
      s.removeFromParent()
      ;(s.material as THREE.Material).dispose()
    }
    h.glows = []
  }
  if (!size.length) return
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(size.length * 3), 3))
  geo.setAttribute('size', new THREE.Float32BufferAttribute(size, 1))
  // The same one for every scene: thrown away with the last, its shader would be compiled again at every edit.
  const material = (glowMaterial ??= new THREE.ShaderMaterial({
    uniforms: { opacity: { value: 0.5 }, halfHeight: { value: 400 } },
    vertexShader: glowVertex,
    fragmentShader: glowFragment,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  }))
  const cloud = new THREE.Points(geo, material)
  const buf = new THREE.Vector2()
  // By what it is drawn to: the exposure is read from a tiny picture, which they would fill at the size they are on screen.
  cloud.onBeforeRender = (renderer) => (material.uniforms.halfHeight.value = (renderer.getRenderTarget() ?? renderer.getDrawingBufferSize(buf)).height / 2)
  root.add(cloud)
  root.userData.glowCloud = cloud
}

/** Apply on/off states and the daylight level to the lights in a built scene. */
export function applyLightState(
  root: THREE.Object3D,
  isOn: (floorId: string, id: string) => boolean,
  switchOn: (id: string) => boolean,
  daylight: number,
) {
  const lights = (root.userData.lightHandles ?? []) as LightHandle[]
  const switches = (root.userData.switchHandles ?? []) as SwitchHandle[]
  const glowOpacity = 0.25 + 0.6 * (1 - daylight)
  const cloud = root.userData.glowCloud as THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> | undefined
  const colors = cloud?.geometry.getAttribute('color') as THREE.BufferAttribute | undefined
  for (const h of lights) {
    const on = isOn(h.floorId, h.id)
    for (const v of h.lights) v.intensity = on ? v.base : 0
    for (const m of h.emissive) m.emissiveIntensity = on ? ((m.userData.lit as number | undefined) ?? 2.2) : 0
    h.glowAt.forEach((i, k) => {
      const c = h.glowColors[k]
      if (on) colors?.setXYZ(i, c.r, c.g, c.b)
      else colors?.setXYZ(i, 0, 0, 0)
    })
  }
  if (cloud && colors) {
    colors.needsUpdate = true
    cloud.material.uniforms.opacity.value = glowOpacity
  }
  for (const s of switches) {
    const on = switchOn(s.id)
    s.indicator.color.set(on ? '#22c55e' : '#71717a')
    s.indicator.emissive.set(on ? '#22c55e' : '#000000')
  }
}
