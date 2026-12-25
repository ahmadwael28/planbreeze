/**
 * Changes to three.js's own shaders, for light that belongs to the room it's in (see roomLight):
 *
 * - Where a room has light probes, light from all round comes from them alone, not from the reflections' picture of
 *   another room as well.
 * - Reflections are laid out in the room they were taken in: a floor shows the window over where it stands, not one
 *   infinitely far away. Elsewhere, and in corners and under things, they're as bright as the light that gets there.
 *
 * Applied once, before anything's compiled. Scenes without light probes (the realistic render) aren't touched.
 */
import * as THREE from 'three'

let done = false

/** Added to a probe grid's resolution to say it's the room the reflections were taken in (see RoomLight). */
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
