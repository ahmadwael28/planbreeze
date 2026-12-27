/**
 * The lamps' light in the live 3D view, as lamps give it: every lamp that's on lights its own room, however many there
 * are, and nothing on the other side of a wall; what gets through a doorway (or an open door, or into the next part of
 * an open space) does so only through it.
 *
 * three.js's own lights are the same for everything drawn, and each is worked out for every spot of every surface:
 * fine for a few, but not for the fifty of a real lighting design, nor kept in by walls. So none are used for lamps.
 * Each room's lamps are a row of one table (`lampTable`), and its surfaces' shaders go over those of them that can reach
 * where they are (`lampCells`: see lampGrid). Switching one changes the tables, not the shaders.
 *
 * Three kinds: a spot (a cone of light), a point (all round, as a globe or a chandelier), and a strip (an LED profile
 * or a hidden strip: light all along a line, to one side of it). A strip's light on a wall, and its reflection in a
 * floor, are a strip's: long, not a spot's round one.
 *
 * Spots and points throw shadows, down: each has a tile of one shadow map (`lampShadows`), drawn when something near it
 * changes and kept until then.
 */
import * as THREE from 'three'
import { lampGrid } from './lampGrid'
import type { LampGrid } from './lampGrid'
import { LINES } from './oneSpace'
import type { Beside } from './oneSpace'
import type { LitRoom } from './roomLight'

export interface VirtualLight {
  kind: 'spot' | 'point' | 'rect'
  /**
   * Where the light is, inside its fixture. A spot shines down its anchor's own −y; a strip (rect) lies along its x (or
   * its y, if that's its longer side) and shines toward its −z, as three.js's own area lights do.
   */
  anchor: THREE.Object3D
  color: THREE.Color
  /** Intensity when on (spots, points: candela; strips: for each square meter of them), and now (0 when it's off). */
  base: number
  intensity: number
  /** Spots: cone half-angle and edge softness. */
  angle?: number
  penumbra?: number
  /** Strips: how long and how wide, in meters. */
  width?: number
  height?: number
  /** Spots, points: how big what glows is, from its middle (m): close to it, it's no brighter than it is itself; and how soft its shadows are. */
  size?: number
  /** The room it's in, if any. */
  room?: string
  /** How far it's any use (m): a strip in a niche or under a cabinet lights what's right there. As far as it goes if left out. */
  reach?: number
  /** Nothing nearer than this below it throws a shadow (m): its own fixture's parts. */
  clear?: number
  /** It stands for these (their numbers): what glows in the next room, taken together (see `glowThrough`). */
  stands?: string
}

/** A way for light to go straight from one room into another (m): an open side, a doorway, a door while it's open, a window between them. */
export interface Doorway {
  /** The rooms on its two sides (null: outside). */
  rooms: [string | null, string | null]
  /** Its two ends, seen from above, and its bottom and top. */
  a: { x: number; z: number }
  b: { x: number; z: number }
  bottom: number
  top: number
  /** What shuts it: open as far as the most open of these (always, with none). */
  leaves?: THREE.Object3D[]
  /** There's no wall at all: a side of one room open to the next, the two of them one space. */
  side?: boolean
  /** The door (or window, or opening) itself, as built: each side of a door is lit by the room it faces (see sides). */
  of?: THREE.Object3D
}

/** A room's lamps, as its surfaces' shaders read them. */
export interface RoomLamps {
  lampTable: { value: THREE.DataTexture }
  lampShadows: { value: THREE.DepthTexture }
  lampTurn: { value: THREE.Vector3 }
  /** Whether lamps' own glass shows its light (1, or 0: see drawn). */
  lampGlass: { value: number }
  lampCells: { value: THREE.DataTexture }
  /** Which row of the table they're in. */
  lampRow: { value: number }
  /** The room's cells: their corner, how many to a meter, how many there are, and where they start. */
  lampFrom: { value: THREE.Vector3 }
  lampPer: { value: THREE.Vector3 }
  lampGrid: { value: THREE.Vector4 }
  /** What gets everywhere in the room, bounced: roughly, where that isn't followed, or till it has been. */
  lampFill: { value: THREE.Color }
  /** Its open side, if it takes the next room's light there (see oneSpace): the lines, how many there are and how far in it goes; and that room's fill. */
  besideLines: { value: THREE.Vector4[] }
  besides: { value: THREE.Vector2 }
  besideFill: { value: THREE.Color }
}

/** How strong lamps are, against the daylight. */
export const LAMP_GAIN = 0.55
const CM = 0.01
/** Texels a lamp takes in the table. */
const TEXELS = 6
/** At most this many lamps light a room: the strongest. (As many as a cell has bits for.) */
const MOST = 96
/** How wide the table of cells is. */
const CELLS_WIDE = 256
/** As far as shadows go (m). */
const FAR = 7
/** The shadow map at its biggest (px), and how wide a view of what's below a point lamp has (the tangent of half of it). */
const ATLAS = 4096
const POINT_TAN = 2.75
/** A door open this far lets through all it would altogether open. */
const AJAR = 0.6
/** How much of the light on a room's surfaces goes on round it, where that isn't followed (yet). */
const BOUNCED = 0.55
/** What that comes to against what's found by following it (which goes on into the rooms round it, and back). */
const SETTLED = 1.27
/** How much light there is, roughly: from the sky, and in each room, of the day and of lamps. */
interface Strength {
  sky: number
  day: Map<string, number>
  lamps: Map<string | null, THREE.Color>
}

/** What each square meter open to the sky lets in, for each bit of the day's strength. */
const DAYLIGHT = 0.185
/** How much of what falls on a square meter of a room's surfaces they keep. */
const KEPT = 0.22

/**
 * What the shaders read of it (see `lampAt`). The strip's light is worked out exactly (each bit of it as bright as it's
 * seen from the spot, its part under the horizon left out), its highlight from the bit of it nearest the reflection
 * (Karis), as strong as the part of it that's in that reflection.
 */
export const lampCode = /* glsl */ `
uniform highp sampler2D lampTable;
uniform highp usampler2D lampCells;
uniform highp sampler2DShadow lampShadows;
uniform int lampRow;
uniform vec3 lampFrom;
uniform vec3 lampPer;
uniform vec4 lampGrid;
uniform vec3 lampTurn;
uniform vec3 lampFill;

// The lamps that reach a spot, a bit for each; and the next of them (its number, taken off).
uvec4 lampsNear( vec3 at ) {
	vec3 c = clamp( floor( ( at - lampFrom ) * lampPer ), vec3( 0.0 ), lampGrid.xyz - 1.0 );
	int i = int( lampGrid.w + c.x + lampGrid.x * ( c.y + lampGrid.y * c.z ) + 0.5 );
	return texelFetch( lampCells, ivec2( i % CELLS_WIDE, i / CELLS_WIDE ), 0 );
}
int lampNext( inout uint bits ) {
	uint low = bits & ( ~ bits + 1u );
	bits ^= low;
	return int( log2( float( low ) ) + 0.5 );
}

// How much of a lamp's light (it's this big) gets through a doorway (its ends, seen from above; its bottom and top) to a spot.
float lampThrough( vec4 p, float bottom, float top, vec3 at, vec3 lamp, float size ) {
	vec2 u = p.zw - p.xy;
	float len = length( u );
	u /= len;
	vec2 n = vec2( - u.y, u.x );
	float s = dot( at.xz - p.xy, n );
	float t = dot( lamp.xz - p.xy, n );
	// In the doorway itself.
	float w = dot( at.xz - p.xy, u );
	if ( abs( s ) < 0.16 && w > 0.0 && w < len && at.y < top + 0.02 && at.y > bottom - 0.02 ) return 1.0;
	if ( s * t >= 0.0 ) return 0.0;
	vec3 c = mix( at, lamp, s / ( s - t ) );
	w = dot( c.xz - p.xy, u );
	float soft = 0.004 + max( 0.05, size ) * min( abs( s / t ), 3.0 );
	return smoothstep( - soft, soft, w ) * smoothstep( - soft, soft, len - w ) * smoothstep( - soft, soft, top - c.y ) * smoothstep( - soft, soft, c.y - bottom + 0.01 );
}

// How much of the light here is the next room's, by an open side (see oneSpace): all of it at the line, none further in.
// (Only in the shaders of what's by one: in all the others it'd take a tenth of their time for nothing.)
#ifdef BESIDE
uniform vec4 besideLines[ ${LINES} ];
uniform vec2 besides;
uniform vec3 besideFill;
float besideAt( vec3 at ) {
	float far = besides.y;
	for ( int i = 0; i < int( besides.x + 0.5 ); i ++ ) {
		vec4 l = besideLines[ i ];
		vec2 u = l.zw - l.xy;
		float len = length( u );
		u /= len;
		vec2 p = at.xz - l.xy;
		float along = dot( p, u );
		float s = dot( p, vec2( - u.y, u.x ) );
		// (Something that reaches over the line is in the other room there.)
		far = min( far, length( vec2( s < 0.0 ? max( 0.0, - s - 1.0 ) : s, max( 0.0, max( - along, along - len ) ) ) ) );
	}
	return 1.0 - smoothstep( 0.0, besides.y, far );
}
#endif

const vec2 lampTaps[ 5 ] = vec2[ 5 ]( vec2( 0.0 ), vec2( 0.86, 0.26 ), vec2( - 0.26, 0.86 ), vec2( - 0.86, - 0.26 ), vec2( 0.26, - 0.86 ) );

// How much of a lamp's light gets past what's under it. tile: where its picture is, and its near end.
float lampPast( vec4 tile, float wide, float size, vec3 at, vec3 n, vec3 lamp ) {
	vec3 r = at - lamp;
	float across = wide * max( - r.y, 0.0 );
	r += n * ( 0.006 + across * 0.007 );
	float z = - r.y;
	if ( z <= tile.w ) return 1.0;
	vec2 uv = vec2( r.x, - r.z ) / ( z * wide );
	if ( max( abs( uv.x ), abs( uv.y ) ) > 0.97 ) return 1.0;
	z -= 0.008;
	float d = LAMP_FAR / ( LAMP_FAR - tile.w ) * ( 1.0 - tile.w / z );
	vec2 mid = tile.xy + ( uv * 0.5 + 0.5 ) * tile.z;
	mat2 turn = mat2( lampTurn.x, lampTurn.y, - lampTurn.y, lampTurn.x ) * ( 0.5 * tile.z * lampTurn.z * size / across );
	float sum = 0.0;
	// (textureGrad, not textureLod: Direct3D makes that one a kind that can't be skipped, and works it out for every lamp.)
	for ( int k = 0; k < 5; k ++ ) sum += textureGrad( lampShadows, vec3( mid + turn * lampTaps[ k ], d ), vec2( 0.0 ), vec2( 0.0 ) );
	return sum * 0.2;
}

// The light one of the room's lamps gives a spot facing n, seen from "see": none (false), or which way it comes from and
// how strong it is that way, for its highlight; what falls on the surface altogether; and whether it's a strip's.
bool lampAt( int i, vec3 at, vec3 n, vec3 see, float alpha, out vec3 way, out vec3 shine, out vec3 falls, out bool strip ) {
	int x = i * ${TEXELS};
	vec4 a = texelFetch( lampTable, ivec2( x, lampRow.x ), 0 );
	int kind = int( a.w + 0.5 );
	vec3 to = a.xyz - at;
	strip = ( kind & 3 ) == 2;
	vec4 c = texelFetch( lampTable, ivec2( x + 2, lampRow.x ), 0 );
	vec4 b;
	if ( strip ) {
		vec4 e = texelFetch( lampTable, ivec2( x + 3, lampRow.x ), 0 );
		float mid = dot( to, e.xyz );
		vec3 h = to - e.xyz * mid;
		// Which side of it the spot's on, and where it is over the spot's horizon.
		float front = - dot( c.xyz, h );
		if ( front <= 0.0 ) return false;
		b = texelFetch( lampTable, ivec2( x + 1, lampRow.x ), 0 );
		float up = dot( n, h );
		float along = dot( n, e.xyz );
		float t0 = mid - b.w;
		float t1 = mid + b.w;
		if ( abs( along ) > 0.0001 ) {
			float z = - up / along;
			if ( along > 0.0 ) t0 = max( t0, z ); else t1 = min( t1, z );
		} else if ( up <= 0.0 ) return false;
		if ( t1 <= t0 ) return false;
		float h2 = max( dot( h, h ), c.w * c.w );
		float close = clamp( 0.0, t0, t1 );
		float fade = e.w > 0.0 ? 1.0 - smoothstep( 0.45, 1.0, sqrt( h2 + close * close ) / e.w ) : 1.0;
		if ( fade <= 0.0 ) return false;
		float q0 = 1.0 / ( h2 + t0 * t0 );
		float q1 = 1.0 / ( h2 + t1 * t1 );
		// How wide it is from here (an angle, over its sine: a close fit, as three.js has for its area lights).
		float qq = sqrt( q0 * q1 );
		float x01 = ( h2 + t0 * t1 ) * qq;
		float y01 = abs( x01 );
		float wide = ( 0.8543985 + ( 0.4965155 + 0.0145206 * y01 ) * y01 ) / ( 3.4175940 + ( 4.1616724 + y01 ) * y01 );
		if ( x01 <= 0.0 ) wide = 0.5 * inversesqrt( max( 1.0 - x01 * x01, 1e-7 ) ) - wide;
		float sum = up * ( ( t1 * q1 - t0 * q0 ) + 6.2831853 * wide * ( t1 - t0 ) * qq ) / ( 2.0 * h2 ) - along * ( q1 - q0 ) * 0.5;
		falls = b.rgb * ( fade * front * max( sum, 0.0 ) );
		#ifdef LAMP_SHINE
			vec3 back = reflect( - see, n );
			float r = dot( back, e.xyz );
			vec3 s = h + e.xyz * clamp( dot( back, h ) * r / max( 1.0 - r * r, 0.0001 ), t0, t1 );
			float d2 = max( dot( s, s ), c.w * c.w );
			float d = sqrt( d2 );
			way = s / d;
			float len = t1 - t0;
			float seen = 3.14159 * alpha * d;
			shine = b.rgb * ( fade * front * len * seen / ( ( seen + len ) * d2 * d ) );
		#else
			way = n;
			shine = falls;
		#endif
	} else {
		float d2 = max( dot( to, to ), 0.0025 );
		way = to * inversesqrt( d2 );
		float lit = dot( n, way );
		if ( lit <= 0.0 ) return false;
		b = texelFetch( lampTable, ivec2( x + 1, lampRow.x ), 0 );
		float f = 1.0;
		if ( ( kind & 3 ) == 0 ) {
			f = smoothstep( b.w, c.w, - dot( way, c.xyz ) );
			if ( f <= 0.0 ) return false;
		}
		vec4 g = texelFetch( lampTable, ivec2( x + 5, lampRow.x ), 0 );
		if ( ( kind & 8 ) != 0 ) f *= lampPast( texelFetch( lampTable, ivec2( x + 3, lampRow.x ), 0 ), g.y, g.z, at, n, a.xyz );
		shine = b.rgb * ( f / ( d2 + g.z * g.z ) );
		falls = shine * lit;
	}
	if ( ( kind & 4 ) != 0 ) {
		vec4 e = texelFetch( lampTable, ivec2( x + 5, lampRow.x ), 0 );
		float k = lampThrough( texelFetch( lampTable, ivec2( x + 4, lampRow.x ), 0 ), e.w, e.x, at, a.xyz, e.z );
		if ( k <= 0.0 ) return false;
		// (Several taken together have no highlight.)
		shine *= kind >= 16 ? 0.0 : k;
		falls *= k;
	}
	return true;
}`
  .replaceAll('LAMP_FAR', FAR.toFixed(1))
  .replaceAll('CELLS_WIDE', String(CELLS_WIDE))
  .replaceAll('lampRow.x', 'lampRow')

/** A lamp where it is in the world: which way it shines, and a strip's length each side of its middle, along `axis`. */
export function placeOf(v: VirtualLight) {
  const m = v.anchor.matrixWorld
  const at = new THREE.Vector3().setFromMatrixPosition(m)
  const strip = v.kind === 'rect'
  const way = (strip ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(0, -1, 0)).transformDirection(m)
  const [w, h] = [v.width ?? 1, v.height ?? 1]
  const axis = (h > w ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)).transformDirection(m)
  return { at, way, axis, half: strip ? Math.max(w, h) / 2 : 0, breadth: strip ? Math.min(w, h) : 0 }
}

/** A strip's or a spot's or a point's light altogether, roughly (for which are strongest, and what a room has). */
export function fluxOf(v: VirtualLight) {
  if (v.stands) return v.intensity * Math.PI
  if (v.kind === 'spot') return v.intensity * 2 * Math.PI * (1 - Math.cos((v.angle ?? 0.5) * 0.8))
  if (v.kind === 'point') return v.intensity * 4 * Math.PI
  return v.intensity * Math.PI * (v.width ?? 1) * (v.height ?? 1)
}

/** Can a lamp's light get as far as a doorway, to go on through it? */
export function reaches(v: VirtualLight, d: Doorway) {
  const { at, way } = placeOf(v)
  const far = farFrom(v, d)
  if (at.y < d.bottom && v.kind === 'spot') return false
  // A strip that faces away from all of it (up, in a cove over the door).
  if (v.kind === 'rect' && ![d.a, d.b].some((p) => [d.bottom, d.top].some((y) => (p.x - at.x) * way.x + (y - at.y) * way.y + (p.z - at.z) * way.z > 0.01))) return false
  if (v.reach && far > v.reach) return false
  // A spot shining down gets as far across as its cone is wide on the floor.
  if (v.kind === 'spot' && way.y < -0.95) return far < Math.tan(Math.min(1.35, v.angle ?? 0.5)) * 2.6
  return far < 9
}

/** How far a lamp is from a doorway at least, seen from above (m). */
function farFrom(v: VirtualLight, d: Doorway) {
  const { at, half } = placeOf(v)
  const ux = d.b.x - d.a.x
  const uz = d.b.z - d.a.z
  const k = THREE.MathUtils.clamp(((at.x - d.a.x) * ux + (at.z - d.a.z) * uz) / Math.max(1e-6, ux * ux + uz * uz), 0, 1)
  return Math.max(0, Math.hypot(at.x - d.a.x - ux * k, at.z - d.a.z - uz * k) - half)
}

/** Nearer an open side than this (m), each lamp shines in by itself; those further off as one glow, as through a door. */
const BY_ONE = 2.5

/**
 * What glows in a room (strips, shades), as it shines through a doorway: one soft light, where they are on the whole, as
 * strong in the doorway as they are together. Through a door there's one patch of light on the floor, not one from each.
 */
export function glowThrough(lights: VirtualLight[], d: Doorway): VirtualLight | null {
  const mid = new THREE.Vector3((d.a.x + d.b.x) / 2, (d.bottom + d.top) / 2, (d.a.z + d.b.z) / 2)
  const color = new THREE.Color(0, 0, 0)
  const at = new THREE.Vector3()
  const bits: { p: THREE.Vector3; k: number }[] = []
  let all = 0
  for (const v of lights) {
    const { at: from, way, axis, half, breadth } = placeOf(v)
    const n = v.kind === 'rect' ? 5 : 1
    for (let i = 0; i < n; i++) {
      const p = from.clone().addScaledVector(axis, half * ((2 * i + 1) / n - 1))
      const to = mid.clone().sub(p)
      const far = Math.max(0.1, to.length())
      const k = (v.kind === 'rect' ? (v.intensity * breadth * 2 * half * Math.max(0, to.dot(way) / far)) / n : v.intensity) / (far * far)
      if (k <= 0) continue
      bits.push({ p, k })
      at.addScaledVector(p, k)
      color.r += v.color.r * k
      color.g += v.color.g * k
      color.b += v.color.b * k
      all += k
    }
  }
  if (all <= 0) return null
  at.divideScalar(all)
  color.multiplyScalar(1 / all)
  // As big as they're spread out.
  const size = Math.min(1.5, Math.sqrt(bits.reduce((s, b) => s + b.k * b.p.distanceToSquared(at), 0) / all))
  const anchor = new THREE.Object3D()
  anchor.position.copy(at)
  anchor.updateMatrixWorld()
  const intensity = all * (mid.distanceToSquared(at) + size * size)
  return { kind: 'point', anchor, color, base: intensity, intensity, size }
}

/** Whether some of a lamp's light goes on through one open side (`by`) and the next (`on`), seen from above. */
export function goesOn(v: VirtualLight, by: Doorway, on: Doorway) {
  const { at, axis, half } = placeOf(v)
  const cross = (ax: number, az: number, bx: number, bz: number) => ax * bz - az * bx
  for (const s of half ? [-0.95, 0, 0.95] : [0]) {
    const p = { x: at.x + axis.x * half * s, z: at.z + axis.z * half * s }
    for (const k of [0.05, 0.5, 0.95]) {
      const q = { x: on.a.x + (on.b.x - on.a.x) * k, z: on.a.z + (on.b.z - on.a.z) * k }
      const side = (e: { x: number; z: number }) => cross(q.x - p.x, q.z - p.z, e.x - p.x, e.z - p.z)
      const end = (e: { x: number; z: number }) => cross(by.b.x - by.a.x, by.b.z - by.a.z, e.x - by.a.x, e.z - by.a.z)
      if (side(by.a) * side(by.b) < 0 && end(p) * end(q) < 0) return true
    }
  }
  return false
}

/** Its tile of the shadow map. */
interface Tile {
  key: string
  index: number
  lamp: VirtualLight
  at: THREE.Vector3
  wide: number
  near: number
  /** Something under it changed since it was drawn; and it's never been. */
  due: boolean
  fresh: boolean
}

/** The rooms that can be seen from each: next door, and on through open sides and openings from there. */
export function sightLines(doorways: Doorway[]) {
  const next = new Map<string, { to: string; open: boolean }[]>()
  for (const d of doorways)
    for (const [from, to] of [d.rooms, [...d.rooms].reverse()])
      if (from && to) next.set(from, [...(next.get(from) ?? []), { to, open: !d.leaves?.length }])
  return (room: string) => {
    const seen = new Set([room])
    for (const { to } of next.get(room) ?? []) {
      seen.add(to)
      for (const on of next.get(to) ?? []) if (on.open) seen.add(on.to)
    }
    return seen
  }
}

/** How big a way through is (m²). */
const areaOf = (d: Doorway) => Math.hypot(d.b.x - d.a.x, d.b.z - d.a.z) * Math.max(0, d.top - d.bottom)

/** A room's floor, and all its surfaces (m²). */
function surfaces(r: LitRoom) {
  let floor = 0
  let round = 0
  r.points.forEach((p, i) => {
    const q = r.points[(i + 1) % r.points.length]
    floor += (p.x * q.y - q.x * p.y) / 2
    round += Math.hypot(q.x - p.x, q.y - p.y)
  })
  floor = Math.abs(floor) * 1e-4
  return { floor, all: 2 * floor + round * (r.y1 - r.y0) * 1e-4 }
}

/** How open a doorway is: 0 shut … 1. */
export function openness(d: Doorway) {
  if (!d.leaves?.length) return 1
  const open = Math.max(...d.leaves.map((p) => (p.userData.open as number | undefined) ?? 1))
  return THREE.MathUtils.smoothstep(open, 0, AJAR)
}

export class Lamps {
  /** What the lamps' colors are turned by, where the picture itself isn't balanced (see film). */
  readonly tint = new THREE.Color(1, 1, 1)
  /** Light's followed as it bounces (see roomLight); or each room's lamps also light it evenly, a little. */
  followed = true
  private shared = {
    lampTable: { value: table(1, 1) },
    lampCells: { value: cellTable(CELLS_WIDE) },
    lampShadows: { value: noShadows() },
    lampTurn: { value: new THREE.Vector3(1, 0, 1) },
    lampGlass: { value: 1 },
  }
  /** What's read for shadows till some are drawn. */
  private unshadowed = this.shared.lampShadows.value
  private rooms = new Map<string | null, RoomLamps>()
  private lights: VirtualLight[] = []
  private known: LitRoom[] = []
  private doorways: Doorway[] = []
  /** Windows, and doors to outside. */
  private windows: Doorway[] = []
  private tiles = new Map<VirtualLight, Tile>()
  private target: THREE.WebGLRenderTarget | null = null
  /** A tile's side (px), and how many go across the map. */
  private side = 0
  private across = 1
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera()
  /** Each room's cells, for the lamps it had then (by number, and which doorway they shine in through). */
  private grids = new Map<string | null, { of: string; grid: LampGrid }>()
  private numbers = new Map<object, number>()
  private strength: Strength | null = null
  /** The same, when what's left of it was last asked for (see `left`). */
  private counted: Strength | null = null
  /** What's bounced of what was turned on, till that's been followed. */
  private extra = new Map<string | null, THREE.Color>()

  constructor() {
    this.scene.overrideMaterial = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide })
    this.scene.matrixWorldAutoUpdate = false
    this.camera.matrixAutoUpdate = this.camera.matrixWorldAutoUpdate = false
  }

  /** A room's lamps (null: outside), as shaders read them: always the same ones, whatever's in them. */
  of(room: string | null): RoomLamps {
    let r = this.rooms.get(room)
    if (!r) this.rooms.set(room, (r = { ...this.shared, lampRow: { value: 0 }, lampFrom: { value: new THREE.Vector3() }, lampPer: { value: new THREE.Vector3(1, 1, 1) }, lampGrid: { value: new THREE.Vector4(1, 1, 1, 0) }, lampFill: { value: new THREE.Color(0, 0, 0) }, besideLines: { value: Array.from({ length: LINES }, () => new THREE.Vector4(0, 0, 1, 0)) }, besides: { value: new THREE.Vector2() }, besideFill: { value: new THREE.Color(0, 0, 0) } }))
    return r
  }

  /** Which rooms take the next one's light at an open side, and where (see oneSpace). */
  setBesides(beside: Map<string, Beside>) {
    for (const id of new Set([...this.rooms.keys(), ...beside.keys()])) {
      const r = this.of(id)
      const b = id ? beside.get(id) : undefined
      r.besides.value.set(b?.lines.length ?? 0, b?.wide ?? 0)
      b?.lines.forEach((l, i) => r.besideLines.value[i].set(l.a.x, l.a.z, l.b.x, l.b.z))
      // (That room's own, so it's always as it is there.)
      if (b) r.besideFill.value = this.of(b.to).lampFill.value
    }
  }

  /**
   * A new scene's lamps, its rooms, and the ways between them. `size`: how finely shadows are drawn (0: none); `same`: they're
   * all where they were, and as they were, so where in a room each reaches is too.
   */
  set(lights: VirtualLight[], rooms: LitRoom[], doorways: Doorway[], size: number, same = false) {
    this.lights = lights
    this.known = rooms
    // (Not those to outside: what gets out of a window by night is hardly seen from in here.)
    this.doorways = doorways.filter((d) => d.rooms[0] && d.rooms[1])
    this.windows = doorways.filter((d) => !d.rooms[0] || !d.rooms[1])
    if (!same) this.grids.clear()
    this.numbers = new Map([...lights, ...doorways].map((x, i) => [x, i]))
    this.layOut(size)
  }

  /** Give each lamp that throws shadows a tile; one that was there before keeps its own, to show till it's drawn again. */
  private layOut(size: number) {
    const was = new Map([...this.tiles.values()].map((t) => [t.key, t]))
    this.tiles.clear()
    const casting = size ? this.lights.filter((v) => v.kind === 'point' || (v.kind === 'spot' && placeOf(v).way.y < -0.5)) : []
    let side = size
    while (casting.length > (ATLAS / Math.max(1, side)) ** 2 && side > 64) side /= 2
    // Room for more to be added without starting over.
    const need = casting.length ? Math.min(ATLAS, 2 ** Math.ceil(Math.log2(Math.sqrt(casting.length * 1.3) * side))) : 0
    if (!this.target || side !== this.side || need > this.target.width) {
      this.target?.depthTexture?.dispose()
      this.target?.dispose()
      this.target = null
      this.shared.lampShadows.value = this.unshadowed
      was.clear()
      if (need) {
        this.side = side
        this.across = Math.floor(need / side)
        const depth = new THREE.DepthTexture(need, need, THREE.UnsignedIntType)
        depth.compareFunction = THREE.LessEqualCompare
        depth.minFilter = depth.magFilter = THREE.LinearFilter
        this.target = new THREE.WebGLRenderTarget(need, need, { format: THREE.RedFormat, depthTexture: depth, generateMipmaps: false })
        this.target.scissorTest = true
      }
    }
    if (!this.target) return
    const taken = new Set<number>()
    const fresh: Tile[] = []
    for (const lamp of casting.slice(0, this.across ** 2)) {
      const { at, way } = placeOf(lamp)
      // (Tilted, it's still what's under it: to one side of that.)
      const wide = lamp.kind === 'point' || way.y > -0.999 ? POINT_TAN : Math.min(POINT_TAN, Math.tan(Math.min(1.35, (lamp.angle ?? 0.5) + 0.04)))
      const near = Math.max(0.05, lamp.clear ?? 0.14)
      const key = [at.x, at.y, at.z, wide, near].map((n) => n.toFixed(3)).join()
      const old = was.get(key)
      const tile: Tile = { key, index: old?.index ?? -1, lamp, at, wide, near, due: true, fresh: !old || old.fresh }
      if (old) {
        was.delete(key)
        taken.add(old.index)
      } else fresh.push(tile)
      this.tiles.set(lamp, tile)
    }
    let next = 0
    for (const t of fresh) {
      while (taken.has(next)) next++
      t.index = next++
    }
  }

  /**
   * The lamps as they are now, switched on or off, and the doors open or shut. `day`: how strong the daylight is; `open`:
   * whether there's no roof over the rooms (seen from above, or their ceilings hidden).
   */
  update(day: number, open = false) {
    const on = this.lights.filter((v) => v.intensity > 0)
    const own = new Map<string | null, VirtualLight[]>()
    const inside = new Set(this.known.map((r) => r.id))
    for (const v of on) {
      // (A terrace's things, under the open sky, are lit with all that's outside.)
      const room = v.room && inside.has(v.room) ? v.room : null
      const list = own.get(room)
      if (list) list.push(v)
      else own.set(room, [v])
    }
    // Each room's own; then those next door that shine in.
    const all = new Map<string | null, { v: VirtualLight; through: Doorway | null; part: number }[]>()
    for (const [room, list] of own) all.set(room, list.map((v) => ({ v, through: null, part: 1 })))
    for (const d of this.doorways) {
      const part = openness(d)
      if (part < 0.02) continue
      for (const [to, from] of [d.rooms, [...d.rooms].reverse()] as [string | null, string | null][]) {
        if (to === from) continue
        let more = (own.get(from) ?? []).filter((v) => reaches(v, d))
        // (An open side's as wide as the room: each strip along a wall is seen to go on, or to end, by itself, all but those
        // far off. And what's in the room beyond that one, open to it in turn, gets here too.)
        const glows = more.filter((v) => v.kind !== 'spot' && !(d.side && farFrom(v, d) < BY_ONE))
        if (glows.length > 1) {
          const one = glowThrough(glows, d)
          more = more.filter((v) => !glows.includes(v))
          if (one) more.push({ ...one, stands: glows.map((v) => this.numbers.get(v)).join('+') })
        }
        if (d.side) {
          for (const e of this.doorways) {
            const k = e.side && e !== d ? e.rooms.indexOf(from) : -1
            const beyond = k < 0 ? null : e.rooms[1 - k]
            if (beyond && beyond !== to) more.push(...(own.get(beyond) ?? []).filter((v) => reaches(v, e) && goesOn(v, e, d)))
          }
        }
        if (more.length) all.set(to, [...(all.get(to) ?? []), ...more.map((v) => ({ v, through: d, part }))])
      }
    }
    for (const [room, list] of all) if (list.length > MOST) all.set(room, list.sort((a, b) => fluxOf(b.v) - fluxOf(a.v)).slice(0, MOST))

    const most = Math.max(1, ...[...all.values()].map((l) => l.length))
    const [w, h] = [most * TEXELS, Math.max(1, all.size)]
    let t = this.shared.lampTable.value
    if (t.image.width !== w || t.image.height !== h) {
      t.dispose()
      this.shared.lampTable.value = t = table(w, h)
    }
    const data = t.image.data as Float32Array
    // (A room with none has the first cell, which is empty.)
    for (const r of this.rooms.values()) r.lampGrid.value.set(1, 1, 1, 0)
    let row = 0
    let start = 1
    const grids: LampGrid[] = []
    for (const [room, list] of all) {
      list.forEach(({ v, through, part }, i) => this.put(data, (row * w + i * TEXELS) * 4, v, through, part))
      const grid = this.gridOf(room, list)
      const r = this.of(room)
      r.lampRow.value = row++
      r.lampFrom.value.set(...grid.from)
      r.lampPer.value.set(...grid.per)
      r.lampGrid.value.set(...grid.cells, start)
      grids.push(grid)
      start += grid.bits.length / 4
    }
    t.needsUpdate = true
    let cells = this.shared.lampCells.value
    if (cells.image.width * cells.image.height < start) {
      cells.dispose()
      this.shared.lampCells.value = cells = cellTable(start * 1.3)
    }
    let o = 4
    for (const g of grids) {
      ;(cells.image.data as unknown as Uint32Array).set(g.bits, o)
      o += g.bits.length
    }
    cells.needsUpdate = true

    // What each room gets of it altogether, bounced round its walls.
    const had = this.strength
    const has = (this.strength = { sky: day, day: this.daylit(day, open), lamps: new Map([...all].map(([room, list]) => [room, this.bounced(room, list)])) })
    const none = new THREE.Color(0, 0, 0)
    for (const [room, r] of this.rooms) {
      const now = has.lamps.get(room) ?? none
      if (!this.followed) {
        r.lampFill.value.copy(now)
        continue
      }
      // More of it than there was: that much at once, till it's been followed (see `followedFor`).
      const was = had?.lamps.get(room) ?? (had ? none : now)
      const extra = this.extra.get(room) ?? new THREE.Color(0, 0, 0)
      extra.setRGB(...(['r', 'g', 'b'] as const).map((k) => Math.max(0, r.lampFill.value[k] + now[k] - was[k])) as [number, number, number])
      this.extra.set(room, extra)
      r.lampFill.value.copy(extra)
    }
  }

  /** How much of the light each room had when this was last asked is left (1 for all of it, or more than before). */
  left(): (room: string | null) => number {
    const [had, has] = [this.counted, this.strength]
    this.counted = has
    const lum = (c?: THREE.Color) => (c ? 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b : 0)
    const of = (s: Strength, room: string | null) => (room ? (s.day.get(room) ?? 0) : s.sky) + lum(s.lamps.get(room))
    return (room) => (had && has && of(had, room) > 0 ? Math.min(1, of(has, room) / of(had, room)) : 1)
  }

  /** Which of a room's lamps (as they are in its row) reach where in it: worked out again only when it's others. */
  private gridOf(room: string | null, list: { v: VirtualLight; through: Doorway | null }[]): LampGrid {
    const of = list.map(({ v, through }) => `${v.stands ?? this.numbers.get(v)}${through ? `:${this.numbers.get(through)}` : ''}`).join()
    const had = this.grids.get(room)
    if (had?.of === of) return had.grid
    const r = this.known.find((x) => x.id === room)
    let grid: LampGrid
    if (r) {
      const xs = r.points.map((p) => p.x * CM)
      const zs = r.points.map((p) => p.y * CM)
      const placed = list.map(({ v, through }) => {
        const { at, way, axis, half, breadth } = placeOf(v)
        return { kind: v.kind, at, way, axis, half, reach: v.reach ?? 0, angle: v.angle ?? 0.5, size: v.size ?? 0.03, strength: v.base * LAMP_GAIN * (v.kind === 'rect' ? breadth : 1), through }
      })
      grid = lampGrid([Math.min(...xs), r.y0 * CM, Math.min(...zs)], [Math.max(...xs), r.y1 * CM, Math.max(...zs)], placed)
    } else {
      // Outside: all of them, everywhere.
      grid = { from: [0, 0, 0], per: [1, 1, 1], cells: [1, 1, 1], bits: new Uint32Array(4) }
      list.forEach((_, n) => (grid.bits[n >> 5] |= 1 << (n & 31)))
    }
    this.grids.set(room, { of, grid })
    return grid
  }

  /** How much of a room's light, as it was when it last changed, hasn't been followed yet (1: none of it has … 0). */
  followedFor(room: string | null, rest: number) {
    const extra = this.extra.get(room)
    if (extra && this.followed) this.of(room).lampFill.value.copy(extra).multiplyScalar(rest)
  }

  private put(d: Float32Array, o: number, v: VirtualLight, through: Doorway | null, part: number) {
    const { at, way, axis, half, breadth } = placeOf(v)
    const tile = this.tiles.get(v)
    const kind = v.kind === 'spot' ? 0 : v.kind === 'point' ? 1 : 2
    // A strip's, for each metre of it.
    const k = v.intensity * LAMP_GAIN * (kind === 2 ? breadth : 1) * part
    const angle = v.angle ?? 0.5
    const cone = Math.cos(angle)
    d.set([at.x, at.y, at.z, kind + (through ? 4 : 0) + (tile ? 8 : 0) + (v.stands ? 16 : 0)], o)
    d.set([v.color.r * this.tint.r * k, v.color.g * this.tint.g * k, v.color.b * this.tint.b * k, kind === 2 ? half : cone], o + 4)
    d.set([way.x, way.y, way.z, kind === 2 ? Math.max(0.006, breadth / 2) : Math.max(Math.cos(angle * (1 - (v.penumbra ?? 0.65))), cone + 1e-4)], o + 8)
    if (kind === 2) d.set([axis.x, axis.y, axis.z, v.reach ?? 0], o + 12)
    else if (tile) d.set([(tile.index % this.across) / this.across, Math.floor(tile.index / this.across) / this.across, 1 / this.across, tile.near], o + 12)
    if (through) d.set([through.a.x, through.a.z, through.b.x, through.b.z], o + 16)
    d.set([through?.top ?? 0, tile?.wide ?? 1, v.size ?? 0.03, through?.bottom ?? 0], o + 20)
  }

  /**
   * How much daylight each room has, roughly: what comes in at its windows (and at the top, with its roof off), and what
   * goes in and out by its doorways, against what its walls take. Within half as much again of what it comes to once
   * it's followed; a room with no window has far less than one with, which is what matters.
   */
  private daylit(day: number, open: boolean) {
    const rooms = this.known.map((r) => {
      const { floor, all } = surfaces(r)
      const ways: [string, number][] = []
      for (const d of this.doorways) if (d.rooms.includes(r.id)) ways.push([(d.rooms[0] === r.id ? d.rooms[1] : d.rooms[0])!, areaOf(d) * openness(d)])
      const sky = this.windows.reduce((n, d) => n + (d.rooms.includes(r.id) ? areaOf(d) * openness(d) : 0), open ? floor : 0)
      return { id: r.id, takes: all * KEPT + ways.reduce((n, w) => n + w[1], 0), ways, gets: sky * day * DAYLIGHT }
    })
    const light = new Map(rooms.map((r) => [r.id, r.gets / r.takes]))
    for (let i = 0; i < 8; i++) for (const r of rooms) light.set(r.id, r.ways.reduce((n, [to, area]) => n + (light.get(to) ?? 0) * area, r.gets) / r.takes)
    return light
  }

  /** What of its lamps' light gets everywhere in a room, roughly: all they give, bounced round its walls. */
  private bounced(id: string | null, lights: { v: VirtualLight; through: Doorway | null; part: number }[]) {
    const to = new THREE.Color(0, 0, 0)
    const r = this.known.find((x) => x.id === id)
    if (!r) return to
    const area = surfaces(r).all
    for (const { v, through, part } of lights) {
      // (Through an open side, what falls on it, of all there is round its lamp's room.)
      const from = through?.side && this.known.find((x) => x.id === v.room)
      const gets = !through ? 1 : from ? Math.min(0.15, (2 * areaOf(through)) / Math.max(1, surfaces(from).all)) : 0.15
      const k = (fluxOf(v) * LAMP_GAIN * BOUNCED * gets * part) / ((1 - BOUNCED) * Math.max(1, area)) * (this.followed ? SETTLED : 1)
      to.r += v.color.r * this.tint.r * k
      to.g += v.color.g * this.tint.g * k
      to.b += v.color.b * this.tint.b * k
    }
    return to
  }

  /** Something moved: near these spots (m), or (left out) maybe anywhere. */
  moved(near?: THREE.Vector3[]) {
    for (const t of this.tiles.values()) {
      if (near && !near.some((p) => Math.hypot(p.x - t.at.x, p.z - t.at.z) < 1.2 + Math.min(4, t.wide * 2.6))) continue
      t.due = true
    }
  }

  /** Shadows still to be drawn. */
  get due() {
    for (const t of this.tiles.values()) if (t.due && t.lamp.intensity > 0) return true
    return false
  }

  /**
   * Draw the shadows that are due, of `casters`: those never drawn at once, of the others at most `most`, nearest `eye`
   * first. True if any were.
   */
  draw(renderer: THREE.WebGLRenderer, casters: THREE.Object3D[], most: number, eye: THREE.Vector3): boolean {
    if (!this.target) return false
    const due = [...this.tiles.values()].filter((t) => t.due && t.lamp.intensity > 0)
    if (!due.length) return false
    const fresh = due.filter((t) => t.fresh)
    const again = due.filter((t) => !t.fresh).sort((a, b) => a.at.distanceToSquared(eye) - b.at.distanceToSquared(eye))
    this.scene.children = casters
    const target = this.target
    const c = this.camera
    for (const t of [...fresh, ...again.slice(0, Math.max(0, most - fresh.length))]) {
      const [x, y] = [(t.index % this.across) * this.side, Math.floor(t.index / this.across) * this.side]
      target.viewport.set(x, y, this.side, this.side)
      target.scissor.copy(target.viewport)
      const half = t.wide * t.near
      c.projectionMatrix.makePerspective(-half, half, half, -half, t.near, FAR, renderer.coordinateSystem)
      c.projectionMatrixInverse.copy(c.projectionMatrix).invert()
      // Looking straight down, the plan's up at the top.
      c.matrixWorld.makeRotationX(-Math.PI / 2).setPosition(t.at)
      c.matrixWorldInverse.copy(c.matrixWorld).invert()
      renderer.setRenderTarget(target)
      renderer.render(this.scene, c)
      t.due = t.fresh = false
    }
    renderer.setRenderTarget(null)
    this.scene.children = []
    // (Only now is it on the chip: see `noShadows`.)
    this.shared.lampShadows.value = target.depthTexture!
    return true
  }

  /** Lamps' own glass is lit, or (in the pictures reflections come from) not: their light's counted already. */
  glass(lit: boolean) {
    this.shared.lampGlass.value = lit ? 1 : 0
  }

  /** Look for shadows a little to the side, for a frame of a still picture (0 … 1 each way; null: where they are). */
  turn(at: { u: number; v: number } | null) {
    const a = at ? at.v * Math.PI * 2 : 0
    this.shared.lampTurn.value.set(Math.cos(a), Math.sin(a), at ? 0.35 + 1.15 * Math.sqrt(at.u) : 1)
  }

  dispose() {
    this.shared.lampTable.value.dispose()
    this.shared.lampCells.value.dispose()
    this.unshadowed.dispose()
    this.target?.depthTexture?.dispose()
    this.target?.dispose()
    ;(this.scene.overrideMaterial as THREE.Material).dispose()
    this.tiles.clear()
  }
}

/**
 * An empty shadow map. A shader that reads one has to have one, even with no lamp on, or in the plan: without it nothing
 * that uses the shader is drawn, and three's own for that (or one not drawn in yet) isn't put on the chip.
 */
export function noShadows() {
  const t = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType)
  t.compareFunction = THREE.LessEqualCompare
  t.needsUpdate = true
  return t
}

/** Room for this many cells. */
function cellTable(n: number) {
  const h = Math.ceil(n / CELLS_WIDE)
  const t = new THREE.DataTexture(new Uint32Array(CELLS_WIDE * h * 4) as unknown as Uint8Array<ArrayBuffer>, CELLS_WIDE, h, THREE.RGBAIntegerFormat, THREE.UnsignedIntType)
  t.internalFormat = 'RGBA32UI'
  t.needsUpdate = true
  return t
}

function table(w: number, h: number) {
  const t = new THREE.DataTexture(new Float32Array(w * h * 4), w, h, THREE.RGBAFormat, THREE.FloatType)
  t.needsUpdate = true
  return t
}
