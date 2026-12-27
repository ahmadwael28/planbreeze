/**
 * Changes to three.js's own shaders, for light that belongs to the room it's in (see roomLight):
 *
 * - Where a room has light probes, light from all round comes from them alone, not from the reflections' picture of
 *   another room as well.
 * - A room's things reflect that room, and not the one the camera's in. Reflections are laid out in the room they were taken in: a floor shows the window over where it stands, not one
 *   infinitely far away. Elsewhere, and in corners and under things, they're as bright as the light that gets there.
 *
 * - By an open side, with no wall between two rooms, one's light turns into the other's by degrees (see oneSpace).
 * - A room's things are lit by its own lamps, all of them, read from a table (see lamps).
 * - Where the sun doesn't reach, its light isn't worked out only to be nothing. The picture's the same.
 * - Cloth whose color comes with its corners (see drawn) has its bright edge in that color.
 *
 * Applied once, before anything's compiled. Scenes without light probes (the realistic render) look as they did.
 */
import * as THREE from 'three'
import { probesCode } from './bounce'
import { GLOW_MOST, SHEEN_OWN } from './drawn'
import { lampCode } from './lamps'

let done = false

/** Added to a probe grid's resolution to say the reflections are the room's own, taken in it (see RoomLight). */
export const HERE = 1 / 4096

/** The probes start this far in from a room's walls (m): the box its reflections are laid out in is as much bigger. */
export const INSET = 0.17

/**
 * Patches three.js's shaders. It says which of its lines weren't found as they were (none, or a new version of it has
 * changed them and this has to follow): nothing else would, the scene only looks wrong. See shaderPatches.test.
 */
export function patchShaders(): string[] {
  if (done) return []
  done = true
  const lost: string[] = []
  const chunk = THREE.ShaderChunk as unknown as Record<string, string>
  const swap = (name: string, from: string, to: string) => {
    if (!chunk[name].includes(from)) return void lost.push(`${name}: ${from}`)
    chunk[name] = chunk[name].replaceAll(from, to)
  }

  const probes = probesCode()
  if (!/^vec3 getLightProbeGridIrradiance\( highp sampler3D \w+, vec3 \w+, vec3 \w+, vec3 \w+, vec3 worldPos, vec3 worldNormal \) \{[^]*\n\}$/.test(probes)) lost.push('lightprobes_pars_fragment')
  // What a room's things reflect is that room, wherever it's seen from (see RoomLight); not the one picture three.js has for
  // all. (How much of its light is left goes with it: see RoomLight.invalidate.)
  swap('envmap_physical_pars_fragment', 'textureLod( envMap,', 'textureLod( ROOM_ENV,')
  swap('envmap_physical_pars_fragment', 'envMapColor.rgb * envMapIntensity', 'envMapColor.rgb * ( envMapIntensity * ENV_LEFT )')
  // Its probes are its own too, given with its materials: three.js would light a thing by every grid in the scene.
  chunk.envmap_physical_pars_fragment = `#ifdef ROOM_PROBES
uniform highp sampler3D probesSH;
uniform vec3 probesMin;
uniform vec3 probesMax;
uniform vec3 probesResolution;
uniform samplerCube roomEnv;
uniform float roomEnvLeft;
#define ROOM_ENV roomEnv
#define ENV_LEFT roomEnvLeft
#ifdef BESIDE
uniform highp sampler3D besideSH;
uniform vec3 besideMin;
uniform vec3 besideMax;
uniform vec3 besideResolution;
uniform samplerCube besideEnv;
uniform float besideEnvLeft;
#endif
${probes}
#else
#define ROOM_ENV envMap
#define ENV_LEFT 1.0
#endif
${chunk.envmap_physical_pars_fragment}`
  // (The sky's light is in that picture already.)
  swap(
    'lights_pars_begin',
    'vec3 getIndirectLightRadiance( const in vec3 lookupVec, const in vec3 lookupNormal, const in float roughness ) {',
    `vec3 getIndirectLightRadiance( const in vec3 lookupVec, const in vec3 lookupNormal, const in float roughness ) {
	#ifdef ROOM_PROBES
		return vec3( 0.0 );
	#endif`,
  )
  const lit = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );'
  swap('lights_fragment_begin', lit, `if ( directLight.visible && dot( geometryNormal, directLight.direction ) > 0.0 ) { ${lit} }`)
  // A room's own lamps, all of them (see lamps).
  // What gives off light itself says so at its corners (see drawn). What has no such corners reads as none.
  chunk.color_pars_vertex += '\n#ifdef ROOM_LAMPS\nattribute vec4 glow;\nuniform float lampGlass;\nvarying vec3 vGlow;\n#endif\n'
  chunk.color_vertex += `\n#ifdef ROOM_LAMPS\nvGlow = glow.rgb * ( ${GLOW_MOST.toFixed(1)} * mix( 1.0, lampGlass, glow.a ) );\n#endif\n`
  chunk.color_pars_fragment += '\n#ifdef ROOM_LAMPS\nvarying vec3 vGlow;\n#endif\n'
  chunk.emissivemap_fragment += '\n#ifdef ROOM_LAMPS\ntotalEmissiveRadiance += vGlow;\n#endif\n'
  chunk.lights_pars_begin += `\n#if defined( ROOM_LAMPS ) && defined( STANDARD )\n#define LAMP_SHINE\n${lampCode}\n#endif\n`
  swap(
    'lights_fragment_begin',
    '#if ( NUM_RECT_AREA_LIGHTS > 0 )',
    `#if defined( ROOM_LAMPS ) && defined( STANDARD )
	vec3 lampSpot = ( ( vec4( geometryPosition, 1.0 ) - viewMatrix[ 3 ] ) * viewMatrix ).xyz;
	vec3 lampNormal = transformNormalByInverseViewMatrix( geometryNormal, viewMatrix );
	vec3 lampSee = normalize( cameraPosition - lampSpot );
	float lampAlpha = pow2( material.roughness );
	// What three.js does for each light (RE_Direct_Physical), with what's the same for all of them done once: before, and after.
	float lampA2 = pow2( lampAlpha );
	float lampNV = saturate( dot( lampNormal, lampSee ) );
	float lampGV = sqrt( lampA2 + ( 1.0 - lampA2 ) * lampNV * lampNV );
	vec3 lampFalls = vec3( 0.0 );
	vec3 lampShine = vec3( 0.0 );
	vec3 lampEdge = vec3( 0.0 );
	vec3 lampFuzz = vec3( 0.0 );
	uvec4 lampBits = lampsNear( lampSpot );
	for ( int w = 0; w < 3; w ++ ) for ( uint bits = lampBits[ w ]; bits != 0u; ) {
		vec3 way; vec3 shine; vec3 falls; bool strip;
		if ( ! lampAt( w * 32 + lampNext( bits ), lampSpot, lampNormal, lampSee, lampAlpha, way, shine, falls, strip ) ) continue;
		vec3 between = normalize( way + lampSee );
		float vh = saturate( dot( lampSee, between ) );
		float edge = exp2( ( - 5.55473 * vh - 6.98316 ) * vh );
		// (A strip's highlight comes from the one bit of it, what falls here from all of it.)
		lampFalls += strip ? falls : falls * ( 1.0 - edge );
		float nl = saturate( dot( lampNormal, way ) );
		float nh = saturate( dot( lampNormal, between ) );
		shine *= nl;
		#ifdef USE_SHEEN
			lampFuzz += shine * ( D_Charlie( material.sheenRoughness, nh ) * V_Neubelt( lampNV, nl ) );
		#endif
		float k = nh * nh * ( lampA2 - 1.0 ) + 1.0;
		shine *= 0.5 * lampA2 / ( k * k * max( nl * lampGV + lampNV * sqrt( lampA2 + ( 1.0 - lampA2 ) * nl * nl ), EPSILON ) );
		lampShine += shine * ( 1.0 - edge );
		lampEdge += shine * edge;
	}
	#ifdef USE_SHEEN
		sheenSpecularDirect += lampFuzz * material.sheenColor;
		float lampLeft = 1.0 - max3( material.sheenColor ) * IBLSheenBRDF( lampNormal, lampSee, material.sheenRoughness );
		lampFalls *= lampLeft;
		lampShine *= lampLeft;
		lampEdge *= lampLeft;
	#endif
	reflectedLight.directDiffuse += lampFalls * ( 1.0 - material.specularColor ) * BRDF_Lambert( material.diffuseContribution );
	reflectedLight.directSpecular += ( lampShine * material.specularColorBlended + lampEdge * material.specularF90 ) * RECIPROCAL_PI * material.multiScatteringCompensation;
#endif

#if ( NUM_RECT_AREA_LIGHTS > 0 )`,
  )
  swap(
    'lights_fragment_begin',
    'vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );',
    `vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );
	#if defined( ROOM_LAMPS ) && defined( STANDARD )
		#ifdef BESIDE
			float beside = besideAt( lampSpot );
			irradiance += mix( lampFill, besideFill, beside );
		#else
			irradiance += lampFill;
		#endif
	#endif
	#ifdef ROOM_PROBES
		vec3 probesAt = ( ( vec4( geometryPosition, 1.0 ) - viewMatrix[ 3 ] ) * viewMatrix ).xyz;
		vec3 probesWay = transformNormalByInverseViewMatrix( geometryNormal, viewMatrix );
		// By an open side, the next room's light too: read as its own is, but from that room's.
		#if defined( BESIDE ) && defined( STANDARD )
			if ( beside < 1.0 ) irradiance += getLightProbeGridIrradiance( probesSH, probesMin, probesMax, probesResolution, probesAt, probesWay ) * ( 1.0 - beside );
			if ( beside > 0.0 ) irradiance += getLightProbeGridIrradiance( besideSH, besideMin, besideMax, besideResolution, probesAt, probesWay ) * beside;
		#else
			irradiance += getLightProbeGridIrradiance( probesSH, probesMin, probesMax, probesResolution, probesAt, probesWay );
		#endif
	#endif`,
  )
  swap(
    'lights_physical_fragment',
    'material.sheenColor = sheenColor;',
    `material.sheenColor = sheenColor;
	#ifdef USE_COLOR_ALPHA
		material.sheenColor *= mix( vec3( 1.0 ), vColor.rgb, ${SHEEN_OWN} );
	#endif`,
  )
  swap(
    'envmap_physical_pars_fragment',
    'reflectVec = transformDirectionByInverseViewMatrix( reflectVec, viewMatrix );',
    `reflectVec = transformDirectionByInverseViewMatrix( reflectVec, viewMatrix );
			#ifdef ROOM_PROBES
				if ( fract( probesResolution.x ) > 0.0001 ) {
					vec3 at = ( ( vec4( - vViewPosition, 1.0 ) - viewMatrix[ 3 ] ) * viewMatrix ).xyz;
					// The room: its first probes, half a cell in, are INSET from its walls.
					vec3 wall = 0.5 * ( probesMax - probesMin ) / floor( probesResolution ) - ${INSET};
					vec3 lo = probesMin + wall;
					vec3 hi = probesMax - wall;
					vec3 dir = reflectVec + vec3( 1e-5 );
					vec3 far = max( ( hi - at ) / dir, ( lo - at ) / dir );
					float reach = max( 0.0, min( min( far.x, far.y ), far.z ) );
					// Blurred ones hardly show where they are.
					reflectVec = mix( normalize( at + dir * reach - 0.5 * ( lo + hi ) ), reflectVec, roughness * roughness );
				}
			#endif`,
  )
  // (Now that they're as they should be: the same two, of the next room.)
  const theirs = (code: string) => code.replace(/\bprobes(Min|Max|Resolution)\b/g, 'beside$1').replaceAll('ROOM_ENV', 'besideEnv').replaceAll('ENV_LEFT', 'besideEnvLeft')
  const env = chunk.envmap_physical_pars_fragment
  const body = (name: string) => {
    const at = env.indexOf(`vec3 ${name}(`)
    return env.slice(at, env.indexOf('\n\t}', at) + 3)
  }
  chunk.envmap_physical_pars_fragment = `${env}
#if defined( BESIDE ) && defined( USE_ENVMAP ) && defined( ROOM_PROBES )
${theirs(body('getIBLIrradiance')).replace('getIBLIrradiance', 'besideIBLIrradiance')}
${theirs(body('getIBLRadiance')).replace('getIBLRadiance', 'besideIBLRadiance')}
#endif
`
  swap(
    'lights_fragment_maps',
    'irradiance += getIBLIrradiance( geometryNormal );',
    `#ifndef ROOM_PROBES
				irradiance += getIBLIrradiance( geometryNormal );
			#endif`,
  )
  swap(
    'lights_fragment_maps',
    'radiance += iblRadiance;',
    `#ifdef ROOM_PROBES
		// As bright as the light that gets here, against what gets to the middle of the room the picture's of.
		float lightHere = dot( irradiance, vec3( 0.2126, 0.7152, 0.0722 ) );
		float lightThere = dot( getIBLIrradiance( geometryNormal ), vec3( 0.2126, 0.7152, 0.0722 ) );
		float reflected = clamp( ( lightHere + 0.004 ) / ( lightThere + 0.004 ), 0.0, 1.5 );
		iblRadiance *= mix( mix( reflected, 1.0, 0.35 * step( 0.0001, fract( probesResolution.x ) ) ), reflected, material.roughness );
		#if defined( BESIDE ) && defined( STANDARD )
			if ( beside > 0.0 ) {
				float besideThere = dot( besideIBLIrradiance( geometryNormal ), vec3( 0.2126, 0.7152, 0.0722 ) );
				float besideReflected = clamp( ( lightHere + 0.004 ) / ( besideThere + 0.004 ), 0.0, 1.5 );
				vec3 besideRadiance = besideIBLRadiance( geometryViewDir, geometryNormal, material.roughness );
				besideRadiance *= mix( mix( besideReflected, 1.0, 0.35 * step( 0.0001, fract( besideResolution.x ) ) ), besideReflected, material.roughness );
				iblRadiance = mix( iblRadiance, besideRadiance, beside );
			}
		#endif
	#endif
	radiance += iblRadiance;`,
  )
  if (lost.length) console.warn(`three.js's shaders have changed: the 3D view's light is wrong till shaderPatches.ts follows.\n${lost.join('\n')}`)
  return lost
}
