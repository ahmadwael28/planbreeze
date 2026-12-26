/**
 * Changes to three.js's own shaders, for light that belongs to the room it's in (see roomLight):
 *
 * - Where a room has light probes, light from all round comes from them alone, not from the reflections' picture of
 *   another room as well.
 * - A room's things reflect that room, and not the one the camera's in. Reflections are laid out in the room they were taken in: a floor shows the window over where it stands, not one
 *   infinitely far away. Elsewhere, and in corners and under things, they're as bright as the light that gets there.
 *
 * - A room's things are lit by its own lamps, all of them, read from a table (see lamps).
 * - Where the sun doesn't reach, its light isn't worked out only to be nothing. The picture's the same.
 * - Cloth whose color comes with its corners (see drawn) has its bright edge in that color.
 *
 * Applied once, before anything's compiled. Scenes without light probes (the realistic render) look as they did.
 */
import * as THREE from 'three'
import { GLOW_MOST, SHEEN_OWN } from './drawn'
import { lampCode } from './lamps'

let done = false

/** Added to a probe grid's resolution to say the reflections are the room's own, taken in it (see RoomLight). */
export const HERE = 1 / 4096

export function patchShaders() {
  if (done) return
  done = true
  const chunk = THREE.ShaderChunk as unknown as Record<string, string>
  const swap = (name: string, from: string, to: string) => {
    if (!chunk[name].includes(from)) {
      console.warn(`three.js's ${name} has changed: the 3D view's reflections are its own.`)
      return
    }
    chunk[name] = chunk[name].replace(from, to)
  }

  // The probes' uniforms come before the reflections that use them, and only once.
  chunk.lightprobes_pars_fragment = `#ifndef PROBES_AT_HAND\n#define PROBES_AT_HAND\n${chunk.lightprobes_pars_fragment}\n#endif`
  chunk.envmap_physical_pars_fragment = `#include <lightprobes_pars_fragment>\n${chunk.envmap_physical_pars_fragment}`
  // What a room's things reflect is that room, wherever it's seen from (see RoomLight); not the one picture three.js has for all.
  chunk.envmap_physical_pars_fragment = `#ifdef USE_LIGHT_PROBES_GRID\nuniform sampler2D roomEnv;\n#define ROOM_ENV roomEnv\n#else\n#define ROOM_ENV envMap\n#endif\n${chunk.envmap_physical_pars_fragment.replaceAll('textureCubeUV( envMap,', 'textureCubeUV( ROOM_ENV,')}`
  const lit = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );'
  if (!chunk.lights_fragment_begin.includes(lit)) console.warn('three.js’s lights have changed: the sun’s worked out where it doesn’t reach all the same.')
  chunk.lights_fragment_begin = chunk.lights_fragment_begin.replaceAll(lit, `if ( directLight.visible && dot( geometryNormal, directLight.direction ) > 0.0 ) { ${lit} }`)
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
		irradiance += lampFill;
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
			#ifdef USE_LIGHT_PROBES_GRID
				if ( fract( probesResolution.x ) > 0.0001 ) {
					vec3 at = ( ( vec4( - vViewPosition, 1.0 ) - viewMatrix[ 3 ] ) * viewMatrix ).xyz;
					vec3 lo = probesMin - 0.17;
					vec3 hi = probesMax + 0.17;
					vec3 dir = reflectVec + vec3( 1e-5 );
					vec3 far = max( ( hi - at ) / dir, ( lo - at ) / dir );
					float reach = max( 0.0, min( min( far.x, far.y ), far.z ) );
					// Blurred ones hardly show where they are.
					reflectVec = mix( normalize( at + dir * reach - 0.5 * ( lo + hi ) ), reflectVec, roughness * roughness );
				}
			#endif`,
  )
  swap(
    'lights_fragment_maps',
    'iblIrradiance += getIBLIrradiance( geometryNormal );',
    `#ifndef USE_LIGHT_PROBES_GRID
				iblIrradiance += getIBLIrradiance( geometryNormal );
			#endif`,
  )
  swap(
    'lights_fragment_maps',
    'radiance += iblRadiance;',
    `#ifdef USE_LIGHT_PROBES_GRID
		// As bright as the light that gets here, against what gets to the middle of the room the picture's of.
		float lightHere = dot( irradiance, vec3( 0.2126, 0.7152, 0.0722 ) );
		float lightThere = dot( getIBLIrradiance( geometryNormal ), vec3( 0.2126, 0.7152, 0.0722 ) );
		float reflected = clamp( ( lightHere + 0.004 ) / ( lightThere + 0.004 ), 0.0, 1.5 );
		iblRadiance *= mix( mix( reflected, 1.0, 0.35 * step( 0.0001, fract( probesResolution.x ) ) ), reflected, material.roughness );
	#endif
	radiance += iblRadiance;`,
  )
}
