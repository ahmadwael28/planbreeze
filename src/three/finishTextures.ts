/**
 * Textures for floor and wall finishes, at true size: a layout block of tiles with their joints, planks with wood grain
 * or slats with grooves; a plain surface (carpet, microcement) or a wallpaper design; or a photo of the real thing, laid
 * tile by tile (or repeated, for wallpaper). Each is drawn once (see drawTextures) and shared; surfaces get their own copy, laid from their
 * corner at the finish's angle.
 */
import * as THREE from 'three'
import { bbox } from '@/model/geometry'
import { finishOf, surfaceLayout } from '@/model/finishes'
import type { Place } from '@/model/finishes'
import { cellRange, hasMix, tileGrid } from '@/model/tiles'
import type { TileGrid } from '@/model/tiles'
import type { Point, Room, Surface } from '@/model/types'
import { blockOf, drawMix } from './drawTextures'
import { copyOf, dress } from './surfaces'
import { canvases, drawn, finishKey } from './textureStore'

/** A photo to lay instead of a color (decoded; see lib/images). */
export type Photo = HTMLImageElement | undefined

/** The project's photos by id, decoded (for surfaces laid with several tiles). */
export type Photos = (id: string | undefined) => Photo

/** A finish drawn: its color, its relief and shine (if it's laid in pieces), and how much of it a repeat covers (cm). */
interface Finished {
  texture: THREE.Texture
  relief?: { normal: THREE.Texture; shine: THREE.Texture }
  block: [number, number]
}

const cache = new Map<string, Finished>()

/** A drawing as a texture that repeats. */
function repeated(canvas: HTMLCanvasElement, color = false) {
  const t = new THREE.CanvasTexture(canvas)
  if (color) t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = 8
  return t
}

/** A shared texture for a finish, and the size (cm) one repeat of it covers. Null for paint. */
export function surfaceTexture(s: Surface, place: Place = 'floor', photo?: Photo): Finished | null {
  const f = finishOf(s, place)
  if (f.def.kind === 'paint') return null
  const key = finishKey(s, place, !!photo)
  const hit = cache.get(key)
  if (hit) return hit
  const d = drawn({ surface: s, place, photo })
  const out: Finished = {
    texture: repeated(d.map!, true),
    block: blockOf(s, place),
    ...(d.normal && d.shine && { relief: { normal: repeated(d.normal), shine: repeated(d.shine) } }),
  }
  cache.set(key, out)
  return out
}

/**
 * A surface's own copy of its finish's texture, laid from (u0, v0) of its texture coordinates (cm) at the finish's
 * angle; disposed with it.
 */
function laidTexture(s: Surface, place: Place, photo: Photo, u0: number, v0: number, grid?: TileGrid | null) {
  const tex = surfaceTexture(s, place, photo)
  if (!tex) return null
  // Tiles laid from their grid's corner (on a wall, placed for its cut tiles).
  const o = grid ? cornerInFrame(grid) : { x: 0, y: 0 }
  const angle = surfaceLayout(s, place)?.angle ?? 0
  const copy = (from: THREE.Texture) => {
    const t = copyOf(from)
    t.userData.roomCopy = true
    return lay(t, angle, tex.block, u0, v0, o.x, o.y)
  }
  return { map: copy(tex.texture), normal: tex.relief && copy(tex.relief.normal), shine: tex.relief && copy(tex.relief.shine) }
}

type Laid = ReturnType<typeof laidTexture>

/** A finish's material: its textures, or how a plain one feels close up. */
function finished(s: Surface, place: Place, laid: Laid) {
  const f = finishOf(s, place)
  const m = new THREE.MeshStandardMaterial({ map: laid?.map ?? null, color: laid ? '#ffffff' : f.color, roughness: f.roughness, metalness: 0 })
  if (laid?.normal && laid.shine) {
    m.normalMap = laid.normal
    m.normalScale.setScalar(0.55)
    m.roughnessMap = laid.shine
    m.roughness = 1
  } else {
    const drawn = m.map
    dress(m, s.finish === 'carpet' ? 'knit' : f.def.kind === 'paper' ? 'weave' : s.finish === 'concrete' ? 'lacquer' : 'plaster')
    // Its own drawing, not the feel's color; a papered or painted wall, faintly.
    m.map = drawn
    if (s.finish !== 'carpet') m.normalScale.multiplyScalar(0.5)
  }
  return m
}

/** Where a grid's corner is in its frame turned about the surface's start (not its own corner), as `lay` takes it. */
function cornerInFrame(g: TileGrid) {
  const a = (g.angle * Math.PI) / 180
  const c = Math.cos(a)
  const s = Math.sin(a)
  return { x: c * g.origin.x + s * g.origin.y, y: -s * g.origin.x + c * g.origin.y }
}

/**
 * Lays a texture covering `block` (cm) at a layout's `angle` (degrees) from (u0, v0) of the texture coordinates; drawn
 * from (x0, y0) of the layout's frame. Turned the way the plan turns it (see model/tiles), so both agree.
 */
function lay(t: THREE.Texture, angleDeg: number, block: [number, number], u0: number, v0: number, x0 = 0, y0 = 0) {
  const angle = (-angleDeg * Math.PI) / 180
  const c = Math.cos(angle)
  const sn = Math.sin(angle)
  const sx = 1 / block[0]
  const sy = 1 / block[1]
  t.repeat.set(sx, sy)
  t.rotation = angle
  // From (x0, y0) of the frame (the canvas's rows run down while the texture's run up; a whole repeat makes no odds).
  t.offset.set(-sx * (c * u0 + sn * v0) - sx * x0, -sy * (-sn * u0 + c * v0) + sy * y0)
  return t
}

/** The last few surfaces laid with several tiles, as they were drawn. */
const mixed = new Map<string, { map: THREE.Texture; normal: THREE.Texture; shine: THREE.Texture }>()
const MIXED = 12

/**
 * A texture for a surface laid with several tiles (see model/tiles), drawn once over its whole extent `pts` (surface
 * coordinates, y down; from the surface's origin): each tile in its own photo or color, laid from (u0, v0) of the
 * texture coordinates. Not shared: disposed with the surface.
 */
function mixedTexture(s: Surface, place: Place, g: TileGrid, pts: Point[], photos: Photos, u0: number, v0: number) {
  const range = cellRange(g, pts)
  const { c0, c1, r0, r1 } = range
  const x0 = c0 * g.len
  const y0 = r0 * g.w
  const Wcm = (c1 - c0 + 2) * g.len
  const Hcm = (r1 - r0 + 1) * g.w
  // Fine enough for a tile's photo, and within what phones take.
  const ppcm = Math.min(4, 2048 / Math.max(Wcm, Hcm))
  // The same tiles on the same stretch as last time (something else in the plan changed): as they were drawn then.
  const key = JSON.stringify([s, place, g, range, s.mix?.map((m) => !!photos(m.image)), !!photos(s.image)])
  let d = mixed.get(key)
  if (!d) {
    const c = canvases(drawMix(s, place, g, range, ppcm, photos))
    d = { map: repeated(c.map!, true), normal: repeated(c.normal!), shine: repeated(c.shine!) }
  }
  mixed.delete(key)
  mixed.set(key, d)
  if (mixed.size > MIXED) mixed.delete(mixed.keys().next().value!)
  const o = cornerInFrame(g)
  const place1 = (from: THREE.Texture) => {
    const t = copyOf(from)
    t.userData.roomCopy = true
    return lay(t, g.angle, [Wcm, Hcm], u0, v0, x0 + o.x, y0 + o.y)
  }
  return { map: place1(d.map), normal: place1(d.normal), shine: place1(d.shine) }
}

/**
 * A room's floor material: its finish's texture laid from the room's corner (texture coordinates are the plan's x and
 * -y, in cm).
 */
export function floorMaterial(room: Room, photo?: Photo, origin?: Point, photos?: Photos): THREE.MeshStandardMaterial {
  const floor = room.floor!
  // Laid from the room's corner (or the corner of the whole space it's open to, so it runs on across).
  const o = origin ?? (({ minX, minY }) => ({ x: minX, y: minY }))(bbox(room.points))
  const g = photos && hasMix(floor) ? tileGrid(floor, 'floor') : null
  const laid = g
    ? mixedTexture(floor, 'floor', g, room.points.map((p) => ({ x: p.x - o.x, y: p.y - o.y })), photos!, o.x, -o.y)
    : laidTexture(floor, 'floor', photo, o.x, -o.y)
  return finished(floor, 'floor', laid)
}

/**
 * A material for a wall finish, whose texture coordinates are the distance along the wall and the height up it (cm),
 * so tiles start at the floor.
 */
export function wallMaterial(s: Surface, photo?: Photo, extent?: { u0: number; u1: number; z0: number; z1: number }, photos?: Photos): THREE.MeshStandardMaterial {
  // Tiles on a wall are laid for its cut tiles, over the stretch of wall it is (`extent`).
  const grid = extent ? tileGrid(s, 'wall', extent) : null
  const g = grid && photos && hasMix(s) ? grid : null
  // Surface coordinates run along the wall and down from the floor (minus the height).
  const laid = g
    ? mixedTexture(s, 'wall', g, [
        { x: extent!.u0, y: -extent!.z0 },
        { x: extent!.u1, y: -extent!.z0 },
        { x: extent!.u1, y: -extent!.z1 },
        { x: extent!.u0, y: -extent!.z1 },
      ], photos!, 0, 0)
    : laidTexture(s, 'wall', photo, 0, 0, grid)
  return finished(s, 'wall', laid)
}
