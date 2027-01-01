import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { add, cutOut, dist, dot, inwardNormal, labelPoint, mul, normalize, pointInPolygon, projectOnSegment, signedArea, sub } from '@/model/geometry'
import { isSelected } from '@/model/items'
import { houseRuns, isCovered, isOpen, isOutdoor, railingRuns, roomOuter, SLAB, stairOpenings, symbolPose, wallEnds } from '@/model/project'
import { floorOrigins } from '@/model/divide'
import { CEILING_AC, NICHES, partitionTop, styleOf, SYMBOL_MAP } from '@/model/symbols'
import { heaterHung, upperCabinets, vanityCeiling } from '@/model/stacking'
import { bedAsBuilt } from '@/model/bedside'
import { PANEL, panelBuilt, seated } from '@/model/panelling'
import { panelLeds, panelMade, panelModel } from './joinery'
import { FITTED, fittedBuilt } from '@/model/fitted'
import { fittedLeds, fittedMade, fittedModel } from './fitted'
import { washerCabinetHeight } from '@/model/cabinets'
import { beamFinish, builtBox, halfWallBoxes, hangDepth } from '@/model/built'
import { leftToRight, skirtingOf, skirtingRuns } from '@/model/skirting'
import { surroundBuilt } from '@/model/surround'
import { doorwaySides, hasThreshold, oneFloor, thresholdOf } from '@/model/thresholds'
import { skirtingMeshes, thresholdMeshes } from './trim'
import type { Foot } from './trim'
import { HEATER } from '@/model/heater'
import { doorCasing, doorFit, doorSlats, HIDDEN_LEAF, panelOver, SLAT_BACKING, slatLook, slatsAlong, slatsOnFace, wallFaces } from '@/model/doors'
import type { SlatSize } from '@/model/doors'
import type { PlanTheme } from '@/model/theme'
import type { Floor, PlanSymbol, Point, Project, Room, Selection, Surface, WallSurface } from '@/model/types'
import { startsAtFloor, WALL_WHITE, wallBands, wallSurfaceAt } from '@/model/finishes'
import { aroundCuts, cutsFor, nicheDepth, wallBehind, wallOpenings, wallPatches } from '@/model/walls'
import { roomUVs } from './worktops'
import type { Opening } from '@/model/walls'
import { readyImage } from '@/lib/images'
import { surroundModel } from './mouldings'
import { laid } from './surfaces'
import { cabinetLeds, COLORS, doorFinish, personModel, railingModel, symbolModel, woodFinish } from './furniture'
import { isKept, ModelStore } from './modelStore'
import { personSupport } from '@/model/people'
import type { LeafFace, Materials } from './furniture'
import { onSide, openingSides, some } from './sides'
import type { Sides, Through } from './sides'
import { ceilingHeightAt } from '@/model/lighting'
import { floorMaterial, wallMaterial } from './finishTextures'
import type { Photos } from './finishTextures'
import { usualFloor } from '@/model/usualFloor'
import { hasMix, tileGrid } from '@/model/tiles'
import { aroundColumns, columnFaces, developed, wallColumns, wallSign } from '@/model/developed'
import type { WallColumn } from '@/model/developed'
import type { Photo } from './finishTextures'
import { bakeGlows, buildCeilings, buildFixture, cabinetLights } from './lighting3d'
import type { LightHandle, SwitchHandle } from './lighting3d'
import { openSides, wayThrough } from './doorways'
import type { Doorway } from './lamps'
import type { LitRoom } from './roomLight'

/*
 * Coordinate mapping: plan (x, y) in cm, y pointing down  →  three.js (X = x, Y = up, Z = y).
 * A plan rotation of θ degrees (clockwise on screen) is a rotation of -θ around the Y axis.
 */

export { SLAB }

export interface PickInfo {
  floorId: string
  kind: 'room' | 'symbol'
  id: string
}

export type FloorFilter = 'upToCurrent' | 'all' | 'current'

/** Extrude a plan polygon vertically between heights z0 and z1 (relative to `base`). */
function prism(poly: Point[], z0: number, z1: number, base: number, holes: Point[][] = []): THREE.BufferGeometry {
  const shape = new THREE.Shape(poly.map((p) => new THREE.Vector2(p.x, p.y)))
  for (const h of holes) shape.holes.push(new THREE.Path(h.map((p) => new THREE.Vector2(p.x, p.y))))
  const g = new THREE.ExtrudeGeometry(shape, { depth: z1 - z0, bevelEnabled: false })
  g.rotateX(Math.PI / 2) // (x, y, z) → (x, -z, y)
  g.translate(0, base + z1, 0)
  return g
}

/**
 * One slat in its look (see SLAT_LOOKS), from y0 up to y1, its middle `x` across, standing out from z0 toward `f` (±z):
 * square-edged, or a half-round flute.
 */
function slatGeo(look: SlatSize, x: number, y0: number, y1: number, z0: number, f: number): THREE.BufferGeometry {
  if (look.round) return new THREE.CylinderGeometry(look.slat / 2, look.slat / 2, y1 - y0, 10, 1, false, f > 0 ? -Math.PI / 2 : Math.PI / 2, Math.PI).translate(x, (y0 + y1) / 2, z0)
  return new THREE.BoxGeometry(look.slat, y1 - y0, look.depth).translate(x, (y0 + y1) / 2, z0 + (f * look.depth) / 2)
}

/**
 * Move a mesh's own origin to `at` (its geometry the other way, so it stays where it is): what's part of a room is
 * found in it, and lit by that room's light probes (see roomLight).
 */
function rooted(m: THREE.Mesh, at: THREE.Vector3) {
  m.geometry.translate(-at.x, -at.y, -at.z)
  m.position.copy(at)
  return m
}

/**
 * A room's walls in two: what shows from in the room (and in its doorways and windows), and the rest of them (their
 * outer faces and tops), which daylight falls on. `geo` isn't indexed.
 */
function insideOut(geo: THREE.BufferGeometry, room: Room): { inside: THREE.BufferGeometry | null; outside: THREE.BufferGeometry | null } {
  const pos = geo.getAttribute('position')
  const nor = geo.getAttribute('normal')
  const inn: number[] = []
  const out: number[] = []
  const pts = room.points
  for (let i = 0; i < pos.count; i += 3) {
    const c = { x: (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3, y: (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3 }
    let far = Infinity
    let d = { x: 0, y: 0 }
    for (let k = 0; k < pts.length; k++) {
      const p = projectOnSegment(c, pts[k], pts[(k + 1) % pts.length])
      if (p.dist < far) {
        far = p.dist
        d = sub(c, p.point)
      }
    }
    const away = d.x * nor.getX(i) + d.y * nor.getZ(i) > 0.5 * far
    const outer = nor.getY(i) > 0.7 || (far > room.wallThickness * 0.9 && away)
    ;(outer ? out : inn).push(i, i + 1, i + 2)
  }
  return { inside: inn.length ? some(geo, inn) : null, outside: out.length ? some(geo, out) : null }
}

/** Every face moved `by` back, the way it doesn't look. `geo` isn't indexed. */
function sunk(geo: THREE.BufferGeometry, by: number) {
  const pos = geo.getAttribute('position')
  const nor = geo.getAttribute('normal')
  for (let i = 0; i < pos.count; i++) pos.setXYZ(i, pos.getX(i) - nor.getX(i) * by, pos.getY(i) - nor.getY(i) * by, pos.getZ(i) - nor.getZ(i) * by)
  return geo
}

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, pick?: PickInfo) {
  const m = new THREE.Mesh(geo, mat)
  m.castShadow = true
  m.receiveShadow = true
  if (pick) m.userData.pick = pick
  return m
}

// ---------------------------------------------------------------------------
// Walls with openings

function roomWalls(room: Room, openings: Opening[], height: number, base: number): THREE.BufferGeometry[] {
  const pts = room.points
  const n = pts.length
  const t = room.wallThickness
  const ends = wallEnds(room)
  const sa = signedArea(pts)
  const geos: THREE.BufferGeometry[] = []

  for (let i = 0; i < n; i++) {
    if (isOpen(room, i)) continue // open to the next room
    const a = pts[i]
    const b = pts[(i + 1) % n]
    const L = dist(a, b)
    if (L < 0.5) continue
    const dir = normalize(sub(b, a))
    const out = mul(inwardNormal(a, b, sa), -1)
    const cuts = cutsFor(openings, a, dir, out, t, L)

    const inner = (s: number) => add(a, mul(dir, s))
    const outerAt = (s: number) => (s <= 0 ? ends[i][0] : s >= L ? ends[i][1] : add(inner(s), mul(out, t)))
    const piece = (s1: number, s2: number, z0: number, z1: number) => {
      if (s2 - s1 < 0.5 || z1 - z0 < 0.5) return
      geos.push(prism([inner(s1), inner(s2), outerAt(s2), outerAt(s1)], z0, z1, base))
    }

    let cur = 0
    for (const c of cuts) {
      if (c.s1 > cur) piece(cur, c.s1, 0, height)
      const s1 = Math.max(c.s1, cur)
      piece(s1, c.s2, 0, Math.min(c.bottom, height))
      piece(s1, c.s2, Math.min(c.top, height), height)
      // A niche goes only part way in: the rest of the wall stays, behind it (or in front, for the neighbor's wall).
      if (c.recess && c.s2 - s1 >= 0.5 && Math.min(c.top, height) - c.bottom >= 0.5) {
        const r = c.recess
        const quad =
          c.side === 'inner'
            ? [add(inner(s1), mul(out, r)), add(inner(c.s2), mul(out, r)), outerAt(c.s2), outerAt(s1)]
            : [inner(s1), inner(c.s2), sub(outerAt(c.s2), mul(out, r)), sub(outerAt(s1), mul(out, r))]
        geos.push(prism(quad, c.bottom, Math.min(c.top, height), base))
      }
      cur = Math.max(cur, c.s2)
    }
    piece(cur, L, 0, height)
  }
  return geos
}

/**
 * Between rooms drawn farther apart than their two walls are thick, there's nothing between those: what closes that round
 * the doors and windows going through a room's walls, either side of them, over them and under a window.
 */
function jambs(room: Room, floor: Floor, base: number): THREE.BufferGeometry[] {
  const T = 6
  const geos: THREE.BufferGeometry[] = []
  for (const sym of floor.symbols) {
    const def = SYMBOL_MAP.get(sym.type)
    if (sym.wall?.roomId !== room.id || !def?.wall || NICHES.has(sym.type)) continue
    const pose = symbolPose(sym, floor.rooms)
    const deep = pose.wallThickness ?? 0
    const across = deep > room.wallThickness + 0.5 && wallFaces(sym, floor)[1]?.room
    if (!across) continue
    // In the door's own frame, z out into its room: from the back of this room's wall to the back of the other's.
    const [z0, z1] = [across.wallThickness - deep / 2, deep / 2 - room.wallThickness]
    if (z1 - z0 < 0.5) continue
    const r = (pose.rotation * Math.PI) / 180
    const at = (x: number, z: number): Point => ({ x: pose.x + x * Math.cos(r) - z * Math.sin(r), y: pose.y + x * Math.sin(r) + z * Math.cos(r) })
    const w = sym.width / 2
    const bottom = sym.elevation ?? def.sill ?? 0
    const top = Math.min(floor.height, bottom + sym.height)
    const block = (x0: number, x1: number, y0: number, y1: number) => geos.push(prism([at(x0, z0), at(x1, z0), at(x1, z1), at(x0, z1)], y0, y1, base))
    block(-w - T, -w, bottom, top)
    block(w, w + T, bottom, top)
    if (floor.height - top >= T) block(-w - T, w + T, top, top + T)
    if (bottom >= T) block(-w - T, w + T, bottom - T, bottom)
  }
  return geos
}

/**
 * How far an item's back is from the wall behind it (less than 0: into the wall), if there's one within reach; else
 * nothing (0).
 */
function gapToWall(sym: PlanSymbol, pose: { x: number; y: number; rotation: number }, rooms: Room[]) {
  const at = wallBehind(pose, sym.depth, rooms)
  if (!at) return 0
  const pts = at.room.points
  const a = pts[at.edge]
  const b = pts[(at.edge + 1) % pts.length]
  const n = inwardNormal(a, b, signedArea(pts))
  const r = (pose.rotation * Math.PI) / 180
  const f = sym.flipY ? -1 : 1
  const back = { x: pose.x + Math.sin(r) * f * (sym.depth / 2), y: pose.y - Math.cos(r) * f * (sym.depth / 2) }
  const gap = dot(sub(back, a), n)
  return Math.abs(gap) < 30 ? gap : 0
}

/**
 * A rectangle from corner o along u (lu long) and up v (lv), unit vectors in cm, facing u × v, with texture
 * coordinates in cm from (u0, v0): for wall finishes on columns and in niches.
 */
function rectGeo(o: THREE.Vector3, u: THREE.Vector3, v: THREE.Vector3, lu: number, lv: number, u0 = 0, v0 = 0) {
  const p = [o, o.clone().addScaledVector(u, lu), o.clone().addScaledVector(u, lu).addScaledVector(v, lv), o.clone().addScaledVector(v, lv)]
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(p.flatMap((q) => [q.x, q.y, q.z]), 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([u0, v0, u0 + lu, v0, u0 + lu, v0 + lv, u0, v0 + lv], 2))
  geo.setIndex([0, 1, 2, 0, 2, 3])
  geo.computeVertexNormals()
  return geo
}

/**
 * A beam finished like the walls round it (`s`, see beamFinish): its four sides from its underside up to the slab (a
 * gypsum ceiling hides what's above it), and its underside, in the finish at each height (tiles to theirs, paint
 * above), just outside its own plain box; picked as the beam, casting no shadow (as the ceilings cast none).
 */
function beamCladding(sym: PlanSymbol, s: WallSurface, floor: Floor, base: number, wallMat: (s: Surface) => THREE.Material, pick: PickInfo): THREE.Group {
  const g = new THREE.Group()
  const pose = symbolPose(sym, floor.rooms)
  const top = floor.height
  const bottom = floor.height - hangDepth(sym)
  const w = sym.width
  const d = sym.depth
  const up = new THREE.Vector3(0, 1, 0)
  const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
  const faces: { A: [number, number]; B: [number, number]; u0: number }[] = [
    { A: [-w / 2, d / 2], B: [w / 2, d / 2], u0: 0 },
    { A: [w / 2, d / 2], B: [w / 2, -d / 2], u0: w },
    { A: [w / 2, -d / 2], B: [-w / 2, -d / 2], u0: w + d },
    { A: [-w / 2, -d / 2], B: [-w / 2, d / 2], u0: 2 * w + d },
  ]
  const bands = wallBands(s, floor.height)
  // Just outside the box, closed round it: each side a little past its corners, the lowest down to the underside.
  const T = 0.3
  for (const band of bands) {
    const z0 = band.z0 <= bottom ? bottom - T : band.z0
    const z1 = Math.min(band.z1, top)
    if (z1 - z0 < 0.5 || band.z1 <= bottom) continue
    for (const fc of faces) {
      const A = v3(fc.A[0], z0, fc.A[1])
      const along = v3(fc.B[0], z0, fc.B[1]).sub(A)
      const len = along.length()
      along.normalize()
      const out = along.clone().cross(up)
      g.add(mesh(rectGeo(A.addScaledVector(out, T).addScaledVector(along, -T), along, up, len + 2 * T, z1 - z0, fc.u0 - T, z0), wallMat(band.surface), pick))
    }
  }
  // Its underside, facing down, in the finish at its height.
  const low = bands.find((b) => bottom < b.z1) ?? bands[bands.length - 1]
  g.add(mesh(rectGeo(v3(-w / 2 - T, bottom - T, -d / 2 - T), v3(1, 0, 0), v3(0, 0, 1), w + 2 * T, d + 2 * T), wallMat(low.surface), pick))
  g.position.set(pose.x, base, pose.y)
  g.rotation.y = (-pose.rotation * Math.PI) / 180
  g.traverse((o) => (o.castShadow = false))
  return g
}

/** A triangle facing down (an underside), with texture coordinates in cm across it from (u0, 0). */
function undersideTri(ps: THREE.Vector3[], u0: number) {
  const [a, b, c] = ps
  const up = b.clone().sub(a).cross(c.clone().sub(a)).y > 0
  const pts = up ? [a, c, b] : [a, b, c]
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts.flatMap((p) => [p.x, p.y, p.z]), 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(pts.flatMap((p) => [u0 + p.x, p.z]), 2))
  geo.computeVertexNormals()
  return geo
}

/** The doors with a leaf on a floor, as ways through its walls (see `openingSides`), and the room on each side of them, their own first. */
function doorsThrough(floor: Floor, base: number) {
  return floor.symbols.flatMap((sym) => {
    if (!sym.wall || !sym.type.startsWith('door')) return []
    const faces = wallFaces(sym, floor)
    if (!faces.length) return []
    const pose = symbolPose(sym, floor.rooms)
    const r = (pose.rotation * Math.PI) / 180
    const deep = (pose.wallThickness ?? sym.depth) / 2 + 1
    const bottom = base + (sym.elevation ?? 0)
    // One that slides along the wall shuts at its face; the rest, in it.
    const plane = sym.type === 'door-barn' ? (sym.flipY ? -deep : deep) : 0
    const through: Through = { x: pose.x, z: pose.y, n: [-Math.sin(r), Math.cos(r)], width: sym.width, bottom, top: bottom + sym.height, deep, plane }
    return [{ through, rooms: faces.map((f) => (f.room && isCovered(f.room) ? f.room : null)) }]
  })
}

/** The middle of a room, at eye height: where what's part of it belongs. */
function middleOf(room: Room, floor: Floor, base: number) {
  const c = labelPoint(room.points)
  return new THREE.Vector3(c.x, base + Math.min(120, floor.height / 2), c.y)
}

/**
 * A floor's walls, a room's together; a balcony's railing instead (left off where it meets the building, whose walls there
 * are its own too, with a ceiling over it). What the walk-through camera collides with is `solid`. `picked`: rooms that are selected. (Kept from build to
 * build, so all they're made from is what's handed in: see ModelStore.part.)
 */
function wallsOf(floor: Floor, base: number, mats: Materials, unseen: THREE.Material, picked: Set<string>): THREE.Object3D[] {
  const out: THREE.Object3D[] = []
  const openings = wallOpenings(floor)
  const doors = doorsThrough(floor, base)
  for (const room of floor.rooms) {
    if (room.points.length < 3) continue
    const hl = picked.has(room.id)
    const pick: PickInfo = { floorId: floor.id, kind: 'room', id: room.id }
    if (isOutdoor(room)) {
      const railing = railingModel(room, railingRuns(room, floor.rooms), mats, hl, base, floor.rooms)
      const covered = isCovered(room)
      const middle = middleOf(room, floor, base)
      railing.traverse((o) => {
        o.userData.pick = pick
        o.userData.solid = true
        // (Under a ceiling, it's lit as the balcony is; else as all that's outside.)
        if (covered && o instanceof THREE.Mesh) rooted(o, middle)
      })
      out.push(railing)
      // (Given a finish there, they're built with it: see wallFinishMeshes.)
      const house = covered && !room.outerWall ? balconyWalls(room, floor, openings, base) : null
      if (house) {
        const w = rooted(mesh(house, mats.get(COLORS.wall, hl, 'plaster'), pick), middle)
        w.castShadow = false
        out.push(w)
      }
      continue
    }
    const geos = [...roomWalls(room, openings, floor.height, base), ...jambs(room, floor, base)]
    const merged = geos.length ? mergeGeometries(geos) : null
    geos.forEach((g) => g.dispose())
    if (!merged) continue
    const faces = insideOut(merged, room)
    const { outside } = faces
    let { inside } = faces
    // Round its doors, each side of the door is lit by the room there, as the door itself is (see sides).
    const beyond = new Map<Room | null, THREE.BufferGeometry[]>()
    for (const d of inside ? doors : []) {
      const cut = openingSides(inside!, d.through)
      if (!cut) continue
      inside!.dispose()
      inside = cut.rest
      cut.round.forEach((geo, k) => {
        if (geo.getAttribute('position').count) beyond.set(d.rooms[k], [...(beyond.get(d.rooms[k]) ?? []), geo])
      })
    }
    for (const [at, geos] of beyond) {
      const w = mesh(mergeGeometries(geos)!, mats.get(COLORS.wall, hl, 'plaster'), pick)
      geos.forEach((g) => g.dispose())
      w.castShadow = false
      w.userData.solid = true
      out.push(at ? rooted(w, middleOf(at, floor, base)) : w)
    }
    // What keeps the sun out: the walls again, unseen, every face a little inside the wall, so it closes the corners and
    // never shades the faces themselves.
    const blind = new THREE.Mesh(sunk(merged, 2), unseen)
    blind.userData.unseen = true
    blind.castShadow = true
    blind.raycast = () => {}
    out.push(blind)
    for (const part of [inside, outside]) {
      if (!part) continue
      // Behind the next room's own face of the wall they share.
      if (part === outside) sunk(part, 0.15)
      const w = mesh(part, mats.get(COLORS.wall, hl, 'plaster'), pick)
      w.castShadow = false
      w.userData.solid = true
      if (part === inside) rooted(w, middleOf(room, floor, base))
      out.push(w)
    }
  }
  return out
}

/**
 * The building's outer walls as a covered balcony sees them, in front of the walls' own outer faces: they're lit by what's
 * on the balcony, as the rest of it is, not as the walls outside are.
 */
function balconyWalls(room: Room, floor: Floor, openings: Opening[], base: number): THREE.BufferGeometry | null {
  const up = new THREE.Vector3(0, 1, 0)
  const geos: THREE.BufferGeometry[] = []
  for (const r of houseRuns(room, floor.rooms)) {
    const L = dist(r.a, r.b)
    const right = leftToRight(r)
    const out = new THREE.Vector3(r.inward.x, 0, r.inward.y)
    const along = up.clone().cross(out)
    for (const [s1, s2, z0, z1] of aroundCuts(cutsFor(openings, r.a, r.dir, mul(r.inward, -1), r.t, L), L, 0, floor.height)) {
      const p = add(add(r.a, mul(r.dir, right ? s1 : s2)), mul(r.inward, 0.1))
      geos.push(rectGeo(new THREE.Vector3(p.x, base + z0, p.y), along, up, s2 - s1, z1 - z0, 0, z0))
    }
  }
  const merged = geos.length ? mergeGeometries(geos) : null
  geos.forEach((g) => g.dispose())
  return merged
}

/** How far inside the walls their finishes sit (cm). */
const FINISH_INSET = 0.3

type Extent = { u0: number; u1: number; z0: number; z1: number }

/**
 * The finishes on the walls (paint, wallpaper, tiles…) just inside them, around their doors and windows and the
 * columns standing on them: one mesh per room and finish (tiles one per wall), picked as the room. Texture
 * coordinates run along the developed wall (left to right, seen from the room, on round its columns; see
 * model/developed) and up it, in cm. Also how far each tiled wall reaches, for its columns to be laid the same.
 */
function wallFinishMeshes(floor: Floor, openings: Opening[], base: number, material: (s: Surface, extent: Extent) => THREE.Material, pick: (room: Room) => PickInfo) {
  const groups = new Map<string, { room: Room; edge: number | null; s: Surface; pos: number[]; uv: number[]; idx: number[] }>()
  const columns = new Map<string, WallColumn[]>()
  for (const p of wallPatches(floor, () => floor.height, openings)) {
    // One mesh per room and finish; tiles one per wall, as each wall's are laid for its own cut tiles.
    const tiled = !!tileGrid(p.surface, 'wall')
    const key = `${p.room.id}|${tiled ? p.edge : ''}|${JSON.stringify(p.surface)}`
    let g = groups.get(key)
    if (!g) groups.set(key, (g = { room: p.room, edge: tiled ? p.edge : null, s: p.surface, pos: [], uv: [], idx: [] }))
    const ck = `${p.room.id}|${p.edge}`
    let cols = columns.get(ck)
    if (!cols) columns.set(ck, (cols = wallColumns(floor, p.room, p.edge)))
    // Seen from the room, does the wall run left to right? If not, flip the quads and their texture.
    const facing = p.dir.x * p.inward.y - p.dir.y * p.inward.x > 0
    const sign = facing ? 1 : -1
    const at = (d: number) => add(add(p.a, mul(p.dir, d)), mul(p.inward, FINISH_INSET))
    for (const [s1, s2, z0, z1] of p.parts) {
      // The stretches that show between the columns on it, each where it is on the developed wall.
      const [w1, w2] = [sign * s1, sign * s2].sort((x, y) => x - y)
      for (const [ua, ub] of aroundColumns(cols, w1, w2)) {
        const [sa, sb] = [sign * ua, sign * ub].sort((x, y) => x - y)
        const A = at(sa)
        const B = at(sb)
        const da = developed(cols, sign * sa)
        const db = developed(cols, sign * sb)
        const i0 = g.pos.length / 3
        g.pos.push(A.x, base + z0, A.y, B.x, base + z0, B.y, B.x, base + z1, B.y, A.x, base + z1, A.y)
        g.uv.push(da, z0, db, z0, db, z1, da, z1)
        if (facing) g.idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3)
        else g.idx.push(i0, i0 + 2, i0 + 1, i0, i0 + 3, i0 + 2)
      }
    }
  }
  const extents = new Map<string, Extent>()
  const meshes = [...groups.values()].map((g) => {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(g.pos, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(g.uv, 2))
    geo.setIndex(g.idx)
    geo.computeVertexNormals()
    // How far its texture coordinates reach (a wall laid with several tiles is drawn over just that).
    const us = g.uv.filter((_, i) => i % 2 === 0)
    const zs = g.uv.filter((_, i) => i % 2 === 1)
    const extent = { u0: Math.min(...us), u1: Math.max(...us), z0: Math.min(...zs), z1: Math.max(...zs) }
    if (g.edge !== null) extents.set(`${g.room.id}|${g.edge}|${JSON.stringify(g.s)}`, extent)
    const m = mesh(geo, material(g.s, extent), pick(g.room))
    m.castShadow = false
    return m
  })
  return { meshes, extents }
}

// ---------------------------------------------------------------------------

export interface BuildOptions {
  floorId: string
  filter: FloorFilter
  selection: Selection | null
  theme: PlanTheme
  showCeilings: boolean
}

/** Build a three.js group for the visible floors of the project, with the `models` kept from the last time, if any. */
export function buildProjectGroup(project: Project, opts: BuildOptions, models?: ModelStore): THREE.Group {
  const steps = buildSteps(project, opts, models)
  for (;;) {
    const { done, value } = steps.next()
    if (done) return value
  }
}

/**
 * Make the models a project needs, a few at a time, without the page stopping for them: building it's quick after that.
 * The first time takes a while, with everything still to be made.
 */
export async function modelsAhead(project: Project, opts: BuildOptions, models: ModelStore): Promise<void> {
  const steps = buildSteps(project, opts, models)
  for (;;) {
    const until = performance.now() + 12
    while (performance.now() < until) {
      const { done, value } = steps.next()
      if (done) return value.userData.dispose()
    }
    await new Promise((r) => setTimeout(r))
  }
}

/** Builds it an item at a time. */
function* buildSteps(project: Project, opts: BuildOptions, models = new ModelStore()): Generator<void, THREE.Group> {
  const root = new THREE.Group()
  const { mats } = models
  models.begin()
  const handles: { lights: LightHandle[]; switches: SwitchHandle[] } = { lights: [], switches: [] }
  const walls: THREE.Mesh[] = []
  // For the light that bounces round each room (see roomLight), and what keeps the sun out of them seen from inside.
  const litRooms: LitRoom[] = []
  // And how lamps shine from one into another.
  const doorways: Doorway[] = []
  const roofs: THREE.Mesh[] = []
  // Photos of real tiles and wallpapers (decoded beforehand; see loadImages), and a material per wall finish.
  const images = new Map((project.images ?? []).map((i) => [i.id, i]))
  const photoOf = (s: Surface): Photo => (s.image ? readyImage(images.get(s.image)) : undefined)
  const photos: Photos = (id) => (id ? readyImage(images.get(id)) : undefined)
  const wallMats = new Map<string, THREE.Material>()
  // What only throws a shadow.
  const unseen = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide })
  /** A wall finish's material; laid with several tiles, its own for the stretch of wall it covers (`extent`). */
  const wallMat = (s: Surface, extent?: { u0: number; u1: number; z0: number; z1: number }) => {
    // Tiles depend on how far the wall reaches (where they're cut, the whole surface when several are laid).
    const sized = !!extent && (hasMix(s) || !!tileGrid(s, 'wall'))
    const key = JSON.stringify(s) + (sized ? JSON.stringify(extent) : '')
    let m = wallMats.get(key)
    if (!m) wallMats.set(key, (m = wallMaterial(s, photoOf(s), sized ? extent : undefined, photos)))
    return m
  }
  const currentIdx = Math.max(
    0,
    project.floors.findIndex((f) => f.id === opts.floorId),
  )

  let base = 0
  for (const [idx, asPlanned] of project.floors.entries()) {
    // (What hangs on a wall with panelling on it, on the panelling.)
    const floor = seated(asPlanned)
    const visible =
      opts.filter === 'all' ||
      (opts.filter === 'upToCurrent' && idx <= currentIdx) ||
      (opts.filter === 'current' && idx === currentIdx)
    const floorBase = base
    base += floor.height + SLAB
    if (!visible) continue

    const isCurrent = floor.id === opts.floorId
    const sel = isCurrent ? opts.selection : null
    const group = new THREE.Group()
    group.name = floor.name

    // Stairs on the floor below come up through this one's slab and floor; this floor's go on up through its ceiling
    // (if there's a floor above).
    const below = idx > 0 ? stairOpenings(project.floors[idx - 1]) : []
    const above = idx < project.floors.length - 1 ? stairOpenings(floor) : []

    const middle = (room: Room) => middleOf(room, floor, floorBase)

    // Slab under every room (outer outline) and colored floor surfaces.
    const slabGeos = floor.rooms
      .filter((r) => r.points.length >= 3)
      .flatMap((r) => cutOut(roomOuter(r), [], below).map((piece) => prism(piece.outer, -SLAB, 0, floorBase, piece.holes)))
    if (slabGeos.length) {
      const merged = mergeGeometries(slabGeos)
      slabGeos.forEach((g) => g.dispose())
      if (merged) group.add(mesh(merged, mats.get(COLORS.slab)))
    }
    // (Each room's floor, for the doorways it runs on into.)
    const floorMats = new Map<string, THREE.Material>()
    const origins = floorOrigins(floor)
    for (const room of floor.rooms) {
      if (room.points.length < 3) continue
      // Facing up: the outline mirrored (plan y runs down the screen, three.js z toward the viewer), laid flat. Its
      // texture coordinates are then the plan's x and -y, in cm.
      const flat = (pts: Point[]) => pts.map((p) => new THREE.Vector2(p.x, -p.y))
      const shapes = cutOut(room.points, [], below).map((piece) => {
        const shape = new THREE.Shape(flat(piece.outer))
        for (const h of piece.holes) shape.holes.push(new THREE.Path(flat(h)))
        return shape
      })
      const geo = new THREE.ShapeGeometry(shapes)
      geo.rotateX(-Math.PI / 2)
      geo.translate(0, floorBase + 0.3, 0)
      // Its finish (tiles, planks…), or what's usual there.
      const mat = room.floor
        ? floorMaterial(room, photoOf(room.floor), origins.get(room.id), photos)
        : floorMaterial({ ...room, floor: usualFloor(room, floor) }, undefined, origins.get(room.id))
      floorMats.set(room.id, mat)
      const top = mesh(geo, mat, { floorId: floor.id, kind: 'room', id: room.id })
      top.userData.floorOf = room.id
      group.add(isCovered(room) ? rooted(top, middle(room)) : top)
    }

    for (const room of floor.rooms) {
      if (room.points.length < 3 || !isCovered(room)) continue
      const drop = opts.showCeilings && room.ceiling && room.ceiling.style !== 'floating' ? room.ceiling.drop : 0
      litRooms.push({ id: room.id, points: room.points, y0: floorBase, y1: floorBase + floor.height - drop })
    }
    doorways.push(...openSides(floor, floorBase))

    // A roof that isn't seen: it only throws a shadow, when the camera's in under it (see the viewer).
    const roofGeos = floor.rooms
      .filter((r) => r.points.length >= 3 && isCovered(r))
      .flatMap((r) => cutOut(roomOuter(r), [], above).map((piece) => prism(piece.outer, floor.height, floor.height + 4, floorBase, piece.holes)))
    if (roofGeos.length && opts.showCeilings) {
      const merged = mergeGeometries(roofGeos)
      roofGeos.forEach((g) => g.dispose())
      if (merged) {
        const roof = new THREE.Mesh(merged, unseen)
        roof.userData.unseen = true
        roof.raycast = () => {}
        roof.visible = false
        roofs.push(roof)
        group.add(roof)
      }
    }

    // Walls (merged per room so each room stays pickable).
    const picked = floor.rooms.filter((r) => isSelected(sel, 'room', r.id)).map((r) => r.id)
    for (const o of models.part(`walls|${floor.id}|${floorBase}|${picked.join()}`, floor, (f) => wallsOf(f, floorBase, mats, unseen, new Set(picked)))) {
      group.add(o)
      // The walk-through camera collides with these.
      o.traverse((x) => {
        if (x instanceof THREE.Mesh && x.userData.solid) walls.push(x)
      })
    }

    // Paint, wallpaper and tiles on the walls.
    const walled = wallFinishMeshes(floor, wallOpenings(floor), floorBase, wallMat, (room) => ({ floorId: floor.id, kind: 'room', id: room.id }))
    for (const m of walled.meshes) {
      const room = floor.rooms.find((r) => r.id === (m.userData.pick as PickInfo).id)
      group.add(room ? rooted(m, middle(room)) : m)
    }

    // The skirting along the foot of them, each room's in its own look, with that round the columns standing on them.
    const posts = new Map<string, Foot[]>()
    for (const sym of floor.symbols) {
      if (sym.type !== 'wall-post') continue
      const pose = symbolPose(sym, floor.rooms)
      const at = wallBehind(pose, sym.depth, floor.rooms)
      if (!at || startsAtFloor(wallSurfaceAt(at.room, at.edge))) continue
      const r = (pose.rotation * Math.PI) / 180
      const x = new THREE.Vector3(Math.cos(r), 0, Math.sin(r))
      const out = new THREE.Vector3(-Math.sin(r), 0, Math.cos(r))
      const o = new THREE.Vector3(pose.x, floorBase, pose.y)
      const spot = (dx: number, dz: number) => o.clone().addScaledVector(x, dx).addScaledVector(out, dz)
      const [w, d] = [sym.width / 2, sym.depth / 2]
      posts.set(at.room.id, [
        ...(posts.get(at.room.id) ?? []),
        { at: spot(-w, -d), out: x.clone().negate(), len: sym.depth, u0: 0, round: [false, true] },
        { at: spot(-w, d), out, len: sym.width, u0: sym.depth, round: [true, true] },
        { at: spot(w, d), out: x, len: sym.depth, u0: sym.depth + sym.width, round: [true, false] },
      ])
    }
    const openings = wallOpenings(floor)
    for (const room of floor.rooms) {
      const look = skirtingOf(room, floor)
      if (look.style === 'none') continue
      const feet = skirtingRuns(room, floor, openings).map((run): Foot => {
        const right = leftToRight(run)
        const p = right ? run.a : run.b
        return {
          at: new THREE.Vector3(p.x, floorBase, p.y),
          out: new THREE.Vector3(run.inward.x, 0, run.inward.y),
          len: run.s2 - run.s1,
          u0: right ? run.s1 : -run.s2,
          round: right ? run.round : [run.round[1], run.round[0]],
        }
      })
      for (const m of skirtingMeshes(look, [...feet, ...(posts.get(room.id) ?? [])], mats, (s) => wallMat(s))) {
        m.userData.pick = { floorId: floor.id, kind: 'room', id: room.id } satisfies PickInfo
        group.add(isCovered(room) ? rooted(m, middle(room)) : m)
      }
    }

    // Gypsum ceilings (seen from inside the rooms).
    if (opts.showCeilings) {
      group.add(...models.part(`ceilings|${floor.id}|${floorBase}|${JSON.stringify(above)}`, floor, (f) => buildCeilings(f, floorBase, above)))
    }

    // Doors, windows, furniture and light fixtures.
    for (const sym of floor.symbols) {
      yield
      const def = SYMBOL_MAP.get(sym.type)
      if (def?.fixture) {
        const obj = buildFixture(sym, def.fixture, floor, floorBase, handles, models.shape)
        if (obj) group.add(obj)
        continue
      }
      // A beam's built with the ceilings (see buildCeilings); finished like the walls round it, it's clad here.
      if (sym.type === 'beam' && opts.showCeilings) {
        const s = beamFinish(sym, floor)
        if (s) group.add(beamCladding(sym, s, floor, floorBase, (x) => wallMat(x), { floorId: floor.id, kind: 'symbol', id: sym.id }))
      }
      if (sym.type === 'gypsum-box' || sym.type === 'beam' || def?.ceilingStyle) continue
      const pose = symbolPose(sym, floor.rooms)
      const hl = isSelected(sel, 'symbol', sym.id)
      // Curtains and blinds hang from the ceiling above them (up in a curtain pocket if there's one), air conditioning
      // is set into it, and a wall-hung toilet's tank box can go up to it. A door sliding on a track in the ceiling, from
      // the ceiling just in front of the wall, on its side.
      const hangs = ['curtain', 'blind', 'range-hood', 'toilet', 'partition', 'shower', 'shower-quadrant', 'shower-neo', 'alcove-niche'].includes(sym.type) || CEILING_AC.has(sym.type)
      const slider = (() => {
        if (sym.type !== 'door-barn') return null
        const r = (pose.rotation * Math.PI) / 180
        const out = (sym.flipY ? -1 : 1) * ((pose.wallThickness ?? sym.depth) / 2 + 10)
        return ceilingHeightAt(floor, { x: pose.x - Math.sin(r) * out, y: pose.y + Math.cos(r) * out })
      })()
      // People sit or lie on whatever they're on, at its height.
      const on = sym.type === 'person' ? personSupport(sym, floor.symbols) : null
      // A vanity's mirror goes on the wall behind it, however far its back is from it.
      const wallGap = sym.type === 'bath-vanity' ? gapToWall(sym, pose, floor.rooms) : 0
      // A water heater's clear of the ceiling, and a gas one's flue goes up to it, or stays under it.
      const heater = sym.type === HEATER ? heaterHung(sym, floor) : null
      const model = (s: PlanSymbol) => {
        const wallT = pose.wallThickness ?? sym.depth
        const top = slider ?? heater?.ceiling ?? (hangs ? ceilingHeightAt(floor, pose) : sym.type === 'bath-vanity' ? vanityCeiling(sym, floor, wallGap) : floor.height)
        const make = (s: PlanSymbol, rooms: Room[], others: PlanSymbol[]) => symbolModel(s, mats, hl, wallT, floor.height, !!def, rooms, top, others, wallGap)
        return models.model(s, [hl, wallT, floor.height, top, wallGap], floor.rooms, floor.symbols, make)
      }
      // An upper cabinet as it's built: up to the ceiling, or one up there alone (another over it comes after). A washer
      // cabinet up to the ceiling.
      const run = sym.type === 'wall-cabinet' ? upperCabinets(sym, floor) : null
      const made = run ? { ...sym, height: run[0].y1 - run[0].y0, elevation: run[0].y0 } : heater ? { ...sym, elevation: heater.bottom } : sym.toCeiling ? { ...sym, height: washerCabinetHeight(sym, floor) } : bedAsBuilt(sym, floor)
      const seat = on ? { height: on.height, type: on.item.type } : undefined
      const panelled = sym.type === PANEL ? panelBuilt(sym, floor) : null
      const fitted = FITTED.has(sym.type) ? fittedBuilt(sym, floor, ceilingHeightAt(floor, pose)) : null
      const obj = fitted ? models.model(sym, [hl, fittedMade(fitted)], [], [], (s) => fittedModel(s, mats, hl, fitted)) : panelled ? models.model(sym, [hl, panelMade(panelled)], [], [], (s) => panelModel(s, mats, hl, panelled)) : sym.type === 'person' ? models.model(sym, [hl, seat], [], [], (s) => personModel(s, mats, hl, seat)) : model(made)
      const way = wayThrough(sym, floor, floorBase, obj)
      if (way) doorways.push(way)
      // The floor in a doorway, either side of where its door shuts (or of the middle of its wall): each room's own, going on
      // into it, with what's over the joint, or its half of a slab; lit by the room there, not as outside, as the slab is.
      if (hasThreshold(sym)) {
        const th = thresholdOf(sym, floor)
        const sides = doorwaySides(sym, floor)
        const r = (pose.rotation * Math.PI) / 180
        const [mine, theirs] = [sides[0]?.reach ?? 0, sides[1]?.reach ?? 0]
        const shutAt = Math.max(-theirs, Math.min(mine, ((obj.userData.shutAt as number | undefined) ?? 0) * (sym.flipY ? -1 : 1)))
        const joins = sides.length > 1 && !oneFloor(sides[0].floorOf, sides[1].floorOf, floor)
        for (const { face, room, floorOf, reach } of sides) {
          const deep = reach - shutAt * face
          const floorMat = floorMats.get(floorOf.id)
          if (deep < 0.5 || !floorMat) continue
          const along = new THREE.Vector3(Math.cos(r) * face, 0, Math.sin(r) * face)
          const out = new THREE.Vector3(-Math.sin(r) * face, 0, Math.cos(r) * face)
          const joint = new THREE.Vector3(pose.x, floorBase + 0.3, pose.y).addScaledVector(along, -sym.width / 2).addScaledVector(out, shutAt * face)
          for (const m of thresholdMeshes(th, { joint, out, wide: sym.width, deep, floor: floorMat, joins }, mats)) {
            m.userData.pick = { floorId: floor.id, kind: 'symbol', id: sym.id } satisfies PickInfo
            group.add(room && isCovered(room) ? rooted(m, middle(room)) : m)
          }
        }
      }
      if (!obj.children.length) continue
      const up = new THREE.Vector3(0, 1, 0)
      const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
      /**
       * Boxes standing on the floor, x0…x1 across and z0…z1 deep as seen (round the piece's middle), finished like a
       * room's walls (`s`) up to `top` on all four faces, the finish carrying on round each: in a group undoing the
       * piece's flips.
       */
      const cladBoxes = (boxes: { x0: number; x1: number; z0: number; z1: number }[], s: WallSurface, top: number) => {
        const clad = new THREE.Group()
        clad.scale.set(sym.flipX ? -1 : 1, 1, sym.flipY ? -1 : 1)
        for (const { x0, x1, z0, z1 } of boxes) {
          const w = x1 - x0
          const d = z1 - z0
          // Each face from A to B left to right as seen (x along it, z across), and where it starts along the finish.
          const faces: { A: [number, number]; B: [number, number]; u0: number }[] = [
            { A: [x0, z1], B: [x1, z1], u0: 0 },
            { A: [x1, z1], B: [x1, z0], u0: w },
            { A: [x1, z0], B: [x0, z0], u0: w + d },
            { A: [x0, z0], B: [x0, z1], u0: 2 * w + d },
          ]
          for (const band of wallBands(s, floor.height)) {
            const b1 = Math.min(band.z1, top)
            if (b1 - band.z0 < 0.5) continue
            for (const fc of faces) {
              const A = v3(fc.A[0], band.z0, fc.A[1])
              const along = v3(fc.B[0], band.z0, fc.B[1]).sub(A)
              const len = along.length()
              along.normalize()
              const out = along.clone().cross(up)
              clad.add(mesh(rectGeo(A.addScaledVector(out, 0.3), along, up, len, b1 - band.z0, fc.u0, band.z0), wallMat(band.surface)))
            }
          }
        }
        return clad
      }
      // A column in a wall is finished like the wall it's on (tiles to their height, paint, wallpaper…): its sides
      // and front, the finish carrying on round it as laid on the developed wall (tiles on round its corners, and its
      // own in a layout of several). Its skirting's its room's (see above).
      if (sym.type === 'wall-post') {
        const at = wallBehind(pose, sym.depth, floor.rooms)
        const s = at && wallSurfaceAt(at.room, at.edge)
        if (s && at) {
          const w = sym.width
          const d = sym.depth
          const cols = wallColumns(floor, at.room, at.edge)
          const col = cols.find((c) => c.id === sym.id)
          const dev = col ? columnFaces(cols, col) : { left: [0, d], front: [d, d + w], right: [d + w, 2 * d + w] }
          // (Outside, they meet at its corners, or the plaster under them shows as a white line in the sun.)
          const c = isOutdoor(at.room) ? 0.3 : 0
          const faces = [
            { o: v3(-w / 2 - 0.3, 0, -d / 2), n: v3(-1, 0, 0), len: d + c, u0: dev.left[0] },
            { o: v3(-w / 2 - c, 0, d / 2 + 0.3), n: v3(0, 0, 1), len: w + 2 * c, u0: dev.front[0] - c },
            { o: v3(w / 2 + 0.3, 0, d / 2 + c), n: v3(1, 0, 0), len: d + c, u0: dev.right[0] - c },
          ]
          for (const band of wallBands(s, floor.height)) {
            // The same material as its wall's, so the tiles line up with the wall's.
            const extent = walled.extents.get(`${at.room.id}|${at.edge}|${JSON.stringify(band.surface)}`)
            for (const f of faces) {
              const geo = rectGeo(f.o.clone().setY(band.z0), up.clone().cross(f.n), up, f.len, band.z1 - band.z0, f.u0, band.z0)
              obj.add(mesh(geo, wallMat(band.surface, extent)))
            }
          }
        }
      }
      // A door flush to the wall: its hidden frame and its leaf's two faces finished like the wall on each side. Painted
      // as the wall is (white where it isn't painted); or, integrated, clad like it: its tiles, wallpaper or paint at
      // each height, or the door's slats where it has them on that side (on the same grid as the wall's, so they run on).
      /** A wooden door's own finish, for a plain panel over it. */
      const doorMat = () => {
        const { color, finish } = doorFinish(sym)
        return mats.get(color, hl, finish)
      }
      if (sym.wall && doorFit(sym) === 'wall') {
        const integrated = styleOf(sym) === 'integrated'
        const faces = wallFaces(sym, floor)
        const flipZ = sym.flipY ? -1 : 1
        const surfaceOf = (face: 1 | -1): WallSurface => {
          const f = faces.find((x) => x.face === face)
          return (f?.room && f.edge !== undefined && wallSurfaceAt(f.room, f.edge)) || { finish: 'paint', color: WALL_WHITE }
        }
        const paintOf = (face: 1 | -1): Surface => {
          const paint = wallBands(surfaceOf(face), floor.height).find((b) => b.surface.finish === 'paint')?.surface
          return paint ?? { finish: 'paint', color: WALL_WHITE }
        }
        const plates: THREE.Mesh[] = []
        obj.traverse((o) => {
          if (o.userData.wallLining) (o as THREE.Mesh).material = wallMat(paintOf(flipZ as 1 | -1))
          if (o.userData.wallFace) plates.push(o as THREE.Mesh)
        })
        const sx = sym.flipX ? -1 : 1
        for (const plate of plates) {
          const lf = plate.userData.wallFace as LeafFace
          const face = (lf.face * flipZ) as 1 | -1
          if (!integrated) {
            plate.material = wallMat(paintOf(face))
            continue
          }
          const parent = plate.parent!
          // (All it's clad in is on that side of the door: see sides.)
          const sides = plate.userData.sides as Sides | undefined
          const clad = (m: THREE.Mesh) => {
            if (sides) onSide(m, lf.face, sides)
            parent.add(m)
          }
          // Seen from outside it, left to right; just off the plate.
          const along = v3(0, 0, -lf.out)
          const at = (y: number) => v3(lf.x + lf.out * 0.02, y, lf.out < 0 ? lf.z0 : lf.z1)
          const look = sym.slats && slatsOnFace(sym, face) ? slatLook(sym) : null
          if (look) {
            // The door's slats on it, in their look: on a backing (dark felt, or a fluted panel's board), and slats where
            // the wall's grid (across the door, seen) crosses it.
            const woodMat = panelOver(sym) ? doorMat() : mats.get(sym.slats?.color ?? '#c09466', hl, 'wood')
            const xb = lf.x + lf.out * (look.backing ? SLAT_BACKING : 0)
            if (look.backing) {
              const board = new THREE.BoxGeometry(SLAT_BACKING, lf.y1 - lf.y0, lf.z1 - lf.z0).translate((lf.x + xb) / 2, (lf.y0 + lf.y1) / 2, (lf.z0 + lf.z1) / 2)
              clad(mesh(laid([board]), look.round ? woodMat : mats.get('#1d1c1b', hl, 'matte')))
            }
            // One plain panel, like the one over the door.
            if (look.plain) clad(mesh(laid([new THREE.BoxGeometry(look.depth, lf.y1 - lf.y0, lf.z1 - lf.z0).translate(xb + (lf.out * look.depth) / 2, (lf.y0 + lf.y1) / 2, (lf.z0 + lf.z1) / 2)]), woodMat))
            // Where the leaf is across the door, shut: its hinge (z 0) at hx, reaching `side` (out = -side on its own room's face).
            const side = lf.face === 1 ? -lf.out : lf.out
            const hx = sym.type === 'door' || side > 0 ? -sym.width / 2 + HIDDEN_LEAF.side : sym.width / 2 - HIDDEN_LEAF.side
            const pitch = look.slat + look.gap
            const wood: THREE.BufferGeometry[] = []
            for (let k = Math.ceil(-sym.width / 2 / pitch); !look.plain && k * pitch <= sym.width / 2; k++) {
              const z = side * (sx * k * pitch - hx)
              // Laid as on the wall (across, and out along z), turned to stand out along the leaf's x.
              if (z - look.slat / 2 >= lf.z0 && z + look.slat / 2 <= lf.z1) wood.push(slatGeo(look, 0, lf.y0, lf.y1, 0, lf.out).rotateY(Math.PI / 2).translate(xb, 0, z))
            }
            if (wood.length) clad(mesh(laid(wood), woodMat))
          }
          // Clad like the wall, with no slats; with open battens, the wall's finish between them.
          if (!look || !look.backing) {
            for (const band of wallBands(surfaceOf(face), floor.height)) {
              const y0 = Math.max(band.z0, lf.y0)
              const y1 = Math.min(band.z1, lf.y1)
              if (y1 - y0 >= 0.5) clad(mesh(rectGeo(at(y0), along, up, lf.z1 - lf.z0, y1 - y0, 0, y0), wallMat(band.surface)))
            }
          }
          plate.visible = false
        }
      }
      // Wood slats round a door, on the faces of its wall they're on, in their look (on a dark backing, open battens, or
      // flutes on a board): beside it from the floor, over its frame, both, or over the whole wall round what's in it, up to the ceiling (see doorSlats). Laid
      // as seen, undoing its flips.
      if (sym.slats && sym.wall) {
        const sides = doorSlats(sym, floor)
        if (sides.length) {
          const t = pose.wallThickness ?? sym.depth
          const slats = new THREE.Group()
          slats.scale.set(sym.flipX ? -1 : 1, 1, sym.flipY ? -1 : 1)
          const block = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) =>
            new THREE.BoxGeometry(x1 - x0, y1 - y0, Math.abs(z1 - z0)).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
          for (const sd of sides) {
            const f = sd.face
            const look = sd.look
            const wallZ = (f * t) / 2
            // (Lit by the room on that side: see sides.)
            const add = (m: THREE.Mesh) => {
              onSide(m, f, { n: [0, 0, 1], at: [0, 0, 0], fixed: true })
              slats.add(m)
            }
            // On their backing (a dark felt, or a fluted panel's board in their wood); open battens, straight on the wall.
            const back = look.backing ? sd.pieces.map((p) => block(p.x0, p.x1, p.bottom, p.top, wallZ, wallZ + f * SLAT_BACKING)) : []
            const z0 = wallZ + f * (look.backing ? SLAT_BACKING : 0)
            // Slats on a grid from the door's middle, so they're alike either side of it: over the door, only above it.
            // Or a plain panel over it, in the door's finish, its backing a dark line all round it.
            const line = 0.3
            const wood = sd.panel
              ? sd.pieces.map((p) => block(p.x0 + line, p.x1 - line, p.bottom + line, p.top - line, z0, z0 + f * look.depth))
              : slatsAlong(sd).map(({ x, bottom, top }) => slatGeo(look, x, bottom, top, z0, f))
            const woodMat = sd.panel ? doorMat() : mats.get(sd.surface.color ?? '#c09466', hl, 'wood')
            // The door's frame gone on up to the ceiling round them, on this face: its legs from the floor, its head
            // over the door and its top, all standing out a little further than the slats inside it.
            const fr = sd.frame
            if (fr) {
              const casing = doorCasing(sym) ?? '#d6c3a5'
              const z1 = z0 + f * (look.depth + 0.5)
              // (A hair past the frame that's behind it.)
              const [xa, xb] = [fr.x0 - 0.1, fr.x1 + 0.1]
              const inner = [xa + fr.wide + 0.1, xb - fr.wide - 0.1]
              const parts = [
                block(xa, inner[0], 0, fr.top, wallZ, z1),
                block(inner[1], xb, 0, fr.top, wallZ, z1),
                block(inner[0], inner[1], fr.head, fr.head + fr.wide, wallZ, z1),
                block(inner[0], inner[1], fr.top - fr.wide, fr.top, wallZ, z1),
              ]
              add(mesh(laid(parts), mats.get(casing, hl, woodFinish(casing) ? 'wood' : 'satin')))
            }
            if (back.length) add(mesh(laid(back), look.round ? woodMat : mats.get('#1d1c1b', hl, 'matte')))
            if (wood.length) add(mesh(laid(wood), woodMat))
          }
          obj.add(slats)
        }
      }
      // The plaster round a door or window outside (see surroundBuilt), lit by what's on that side; as seen, too.
      const surround = surroundBuilt(sym, floor)
      if (surround) {
        const geo = surroundModel(surround, pose.wallThickness ?? sym.depth, -(sym.elevation ?? def?.sill ?? 0))
        if (geo) {
          const m = mesh(geo, mats.get(surround.color ?? COLORS.wall, hl, 'plaster'))
          onSide(m, surround.face, { n: [0, 0, 1], at: [0, 0, 0], fixed: true })
          const as = new THREE.Group()
          as.scale.set(sym.flipX ? -1 : 1, 1, sym.flipY ? -1 : 1)
          as.add(m)
          obj.add(as)
        }
      }
      // What's built against a wall (a wall-hung toilet's tank box, a shower bench) is finished like the wall behind
      // it: its front lined up with the wall's tiles, which turn its corners onto its sides.
      const built = builtBox(sym, ceilingHeightAt(floor, pose))
      if (built) {
        const at = wallBehind(pose, sym.depth, floor.rooms)
        const s = at && wallSurfaceAt(at.room, at.edge)
        if (s && at) {
          const w = sym.width
          const d = sym.depth
          const a = at.room.points[at.edge]
          const b = at.room.points[(at.edge + 1) % at.room.points.length]
          const u = wallSign(at.room, at.edge) * dot(sub(pose, a), normalize(sub(b, a)))
          const uL = developed(wallColumns(floor, at.room, at.edge), u - w / 2)
          const zf = -d / 2 + built.depth
          // Its faces as seen (x across, z out from the wall), each from A to B left to right: across a corner, only
          // its front, from the side wall to the back one.
          const flip = sym.flipX ? -1 : 1
          const faces: { A: [number, number]; B: [number, number]; u0: number }[] = built.corner
            ? [{ A: [-w / 2, (flip * d) / 2], B: [w / 2, (-flip * d) / 2], u0: uL }]
            : [
                { A: [-w / 2, -d / 2], B: [-w / 2, zf], u0: uL - built.depth },
                { A: [-w / 2, zf], B: [w / 2, zf], u0: uL },
                { A: [w / 2, zf], B: [w / 2, -d / 2], u0: uL + w },
              ]
          // Laid as seen, even when it's mirrored.
          const clad = new THREE.Group()
          clad.scale.x = flip
          const bands = wallBands(s, floor.height)
          const matAt = (surface: Surface) => wallMat(surface, walled.extents.get(`${at.room.id}|${at.edge}|${JSON.stringify(surface)}`))
          for (const band of bands) {
            for (const [s0, s1] of built.spans ?? [[built.y0, built.y1]]) {
              const z0 = Math.max(band.z0, s0)
              const z1 = Math.min(band.z1, s1)
              if (z1 - z0 < 0.5) continue
              for (const f of faces) {
                const A = v3(f.A[0], z0, f.A[1])
                const along = v3(f.B[0], z0, f.B[1]).sub(A)
                const len = along.length()
                along.normalize()
                const out = along.clone().cross(up)
                clad.add(mesh(rectGeo(A.addScaledVector(out, 0.3), along, up, len, z1 - z0, f.u0, z0), matAt(band.surface)))
              }
            }
          }
          // The sills and tops of its niches, in the finish at their height; a top with a basin sunk into it, round it.
          // Laid as seen: a basin's opening mirrored with the item.
          const sunk = built.basin && {
            ...built.basin,
            x0: flip > 0 ? built.basin.x0 : -built.basin.x1,
            x1: flip > 0 ? built.basin.x1 : -built.basin.x0,
          }
          // A flat face from x0 to x1 and z0 (back) to z1 (front) at y, facing up, the tiles laid on from its front.
          const flat = (x0: number, x1: number, z0: number, z1: number, y: number, surface: Surface) => {
            if (x1 - x0 < 0.1 || z1 - z0 < 0.1) return
            clad.add(mesh(rectGeo(v3(x0, y, z1), v3(1, 0, 0), v3(0, 0, -1), x1 - x0, z1 - z0, uL + x0 + w / 2, zf - z1), matAt(surface)))
          }
          for (const cap of built.caps ?? []) {
            const band = bands.find((x) => cap.y >= x.z0 && cap.y < x.z1) ?? bands[bands.length - 1]
            if (!band) continue
            const y = cap.y + (cap.up ? 0.3 : -0.3)
            if (sunk && cap.up && cap.y === built.y1) {
              flat(-w / 2, w / 2, -d / 2, sunk.z0, y, band.surface)
              flat(-w / 2, w / 2, sunk.z1, zf, y, band.surface)
              flat(-w / 2, sunk.x0, sunk.z0, sunk.z1, y, band.surface)
              flat(sunk.x1, w / 2, sunk.z0, sunk.z1, y, band.surface)
              continue
            }
            const geo = cap.up
              ? rectGeo(v3(-w / 2, y, zf), v3(1, 0, 0), v3(0, 0, -1), w, built.depth, uL, 0)
              : rectGeo(v3(-w / 2, y, -d / 2), v3(1, 0, 0), v3(0, 0, 1), w, built.depth, uL, 0)
            clad.add(mesh(geo, matAt(band.surface)))
          }
          // The basin lined with the same finish: its four sides, facing in, and its bottom.
          if (sunk) {
            const yb = built.y1 - sunk.depth
            const band = bands.find((x) => yb >= x.z0 && yb < x.z1) ?? bands[bands.length - 1]
            if (band) {
              const sides: { A: [number, number]; B: [number, number] }[] = [
                { A: [sunk.x0, sunk.z0], B: [sunk.x1, sunk.z0] },
                { A: [sunk.x1, sunk.z1], B: [sunk.x0, sunk.z1] },
                { A: [sunk.x0, sunk.z1], B: [sunk.x0, sunk.z0] },
                { A: [sunk.x1, sunk.z0], B: [sunk.x1, sunk.z1] },
              ]
              for (const f of sides) {
                const A = v3(f.A[0], yb, f.A[1])
                const along = v3(f.B[0], yb, f.B[1]).sub(A)
                const len = along.length()
                along.normalize()
                const out = along.clone().cross(up)
                clad.add(mesh(rectGeo(A.addScaledVector(out, 0.3), along, up, len, sunk.depth, uL + f.A[0] + w / 2, yb), matAt(band.surface)))
              }
              flat(sunk.x0, sunk.x1, sunk.z0, sunk.z1, yb + 0.3, band.surface)
            }
          }
          // A floating bench's underside, in the finish it has at its bottom (across a corner, a triangle).
          const low = built.under && (bands.find((band) => built.y0 < band.z1) ?? bands[0])
          if (low) {
            const y = built.y0 - 0.3
            const geo = built.corner
              ? undersideTri([v3((-flip * w) / 2, y, -d / 2), v3((flip * w) / 2, y, -d / 2), v3((-flip * w) / 2, y, d / 2)], uL + w / 2)
              : rectGeo(v3(-w / 2, y, -d / 2), v3(1, 0, 0), v3(0, 0, 1), w, built.depth, uL, 0)
            clad.add(mesh(geo, matAt(low.surface)))
          }
          obj.add(clad)
        }
      }
      // A wall standing on its own is finished like its room's walls (tiles to their height, paint above…) on both its
      // faces and its ends, the finish carrying on round it; unless it's painted.
      if (sym.type === 'partition' && !sym.frame) {
        const s = floor.rooms.find((r) => pointInPolygon(pose, r.points))?.walls
        if (s) obj.add(cladBoxes([{ x0: -sym.width / 2, x1: sym.width / 2, z0: -sym.depth / 2, z1: sym.depth / 2 }], s, partitionTop(sym, floor.height)))
      }
      // So is a column standing on its own, up to the ceiling.
      if (sym.type === 'column') {
        const s = floor.rooms.find((r) => pointInPolygon(pose, r.points))?.walls
        if (s) obj.add(cladBoxes([{ x0: -sym.width / 2, x1: sym.width / 2, z0: -sym.depth / 2, z1: sym.depth / 2 }], s, ceilingHeightAt(floor, pose)))
      }
      // So is the half wall a shower's fixed glass stands on (its model's mirrored by its flips; the finish isn't).
      if (sym.type === 'shower' && sym.halfWall) {
        const s = floor.rooms.find((r) => pointInPolygon(pose, r.points))?.walls
        if (s) obj.add(cladBoxes(halfWallBoxes(sym, floor), s, sym.halfWall))
      }
      // A shower niche is lined with the wall's finish (where the wall has one): its back, sides, top and sill.
      if (NICHES.has(sym.type) && sym.wall) {
        const room = floor.rooms.find((r) => r.id === sym.wall!.roomId)
        const s = room && wallSurfaceAt(room, sym.wall.edge)
        if (s) {
          const t = pose.wallThickness ?? sym.depth
          const r = nicheDepth(t)
          const w = sym.width
          const h = sym.height
          const sill = sym.elevation ?? def?.sill ?? 0
          const band = wallBands(s, floor.height).find((b) => sill + h / 2 <= b.z1) ?? wallBands(s, floor.height)[0]
          const mat = wallMat(band.surface)
          const zb = t / 2 - r
          const lining = [
            rectGeo(v3(-w / 2, 0, zb + 0.3), v3(1, 0, 0), up, w, h, 0, sill),
            rectGeo(v3(-w / 2, h - 0.3, zb), v3(1, 0, 0), v3(0, 0, 1), w, r),
            rectGeo(v3(-w / 2, 0.3, t / 2), v3(1, 0, 0), v3(0, 0, -1), w, r),
            rectGeo(v3(-w / 2 + 0.3, 0, t / 2), v3(0, 0, -1), up, r, h, 0, sill),
            rectGeo(v3(w / 2 - 0.3, 0, zb), v3(0, 0, 1), up, r, h, 0, sill),
          ]
          for (const geo of lining) obj.add(mesh(geo, mat))
        }
      }
      let elevation = def?.wall ? (sym.elevation ?? def.sill ?? 0) : (made.elevation ?? 0)
      // A wall split air conditioner stays a hand's width under the ceiling there (a gypsum one may be lower).
      if (sym.type === 'ac-split') elevation = Math.max(0, Math.min(elevation, ceilingHeightAt(floor, pose) - sym.height - 10))
      // A range hood stays under the ceiling.
      if (sym.type === 'range-hood') elevation = Math.max(0, Math.min(elevation, ceilingHeightAt(floor, pose) - sym.height))
      // Niches in an alcove are built up from the floor: how high is their sill's.
      if (sym.type === 'alcove-niche') elevation = 0
      obj.position.set(pose.x, floorBase + elevation, pose.y)
      obj.rotation.y = (-pose.rotation * Math.PI) / 180
      obj.scale.set(sym.flipX ? -1 : 1, 1, sym.flipY ? -1 : 1)
      // Worktops laid by where they are, so units side by side share one slab's veins.
      roomUVs(obj)
      const pick: PickInfo = { floorId: floor.id, kind: 'symbol', id: sym.id }
      obj.traverse((o) => (o.userData.pick = pick))
      group.add(obj)
      // The cabinet over an upper cabinet, from its top up to the ceiling: doors (whatever the upper's fronts), built
      // and placed as it is.
      const over = run?.[1]
      if (over) {
        const o = model({ ...sym, height: over.y1 - over.y0, elevation: over.y0, fronts: undefined, led: undefined })
        o.position.set(pose.x, floorBase + over.y0, pose.y)
        o.rotation.copy(obj.rotation)
        o.scale.copy(obj.scale)
        roomUVs(o)
        o.traverse((x) => (x.userData.pick = pick))
        group.add(o)
      }
      // Cabinets with LEDs inside: their lights, placed like the cabinet.
      const ledsUnder =
        sym.type === 'alcove-niche' || sym.type === 'toilet' ? ceilingHeightAt(floor, pose) : sym.type === 'bath-vanity' ? vanityCeiling(sym, floor, wallGap) : undefined
      // (A niche in a wall is as deep as the wall.)
      const leds = fitted ? (sym.led ? fittedLeds(fitted) : null) : panelled ? (sym.led ? panelLeds(sym, panelled) : null) : sym.led ? cabinetLeds(pose.wallThickness ? { ...sym, depth: pose.wallThickness } : sym, wallGap, ledsUnder) : null
      if (leds) {
        // (What's set into a wall is in the room it faces.)
        const r = (pose.rotation * Math.PI) / 180
        const out = (sym.flipY ? -1 : 1) * (sym.depth / 2 + 8)
        const front = { x: pose.x - Math.sin(r) * out, y: pose.y + Math.cos(r) * out }
        const lit = cabinetLights(sym, leds, floor, [pose, front].map((p) => floor.rooms.find((x) => pointInPolygon(p, x.points))?.id).find(Boolean), handles, models.shape)
        lit.position.copy(obj.position)
        lit.rotation.copy(obj.rotation)
        lit.scale.copy(obj.scale)
        lit.traverse((o) => (o.userData.pick = pick))
        group.add(lit)
      }
    }

    root.add(group)
  }

  models.end()
  bakeGlows(root, handles.lights)
  root.userData.walls = walls
  root.userData.lightHandles = handles.lights
  root.userData.switchHandles = handles.switches
  root.userData.litRooms = litRooms
  root.userData.doorways = doorways
  root.userData.roofs = roofs
  root.userData.dispose = () => {
    root.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        if (!isKept(o.geometry)) o.geometry.dispose()
        const m = o.material as THREE.Material | THREE.Material[]
        if (Array.isArray(m)) m.forEach((x) => x.dispose())
        else {
          // A room's own copies of its finish's textures.
          const s = m as THREE.MeshStandardMaterial
          for (const map of [s.map, s.normalMap, s.roughnessMap, s.emissiveMap]) if (map?.userData.roomCopy) map.dispose()
          m.dispose()
        }
      } else if (o instanceof THREE.Points) o.geometry.dispose()
    })
  }
  return root
}
