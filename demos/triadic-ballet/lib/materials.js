// What the costumes are made of. Each is a physical material with a little unevenness worked in by the shader (weave,
// papier-mache, brushed metal, hand-laid gold), because perfectly even surfaces are what makes a picture look computed.

import { Color, DataTexture, DoubleSide, EquirectangularReflectionMapping, FloatType, LinearFilter, MeshPhysicalMaterial, RGBAFormat } from 'three';

const NOISE = /* glsl */`
varying vec3 vGrain;
float hash31( vec3 p ) { p = fract( p * vec3( .1031, .1030, .0973 ) ); p += dot( p, p.yxz + 33.33 ); return fract( ( p.x + p.y ) * p.z ); }
float grainNoise( vec3 p ) {
	vec3 i = floor( p ), f = fract( p ); f = f * f * ( 3. - 2. * f );
	return mix( mix( mix( hash31( i ), hash31( i + vec3( 1, 0, 0 ) ), f.x ), mix( hash31( i + vec3( 0, 1, 0 ) ), hash31( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
		mix( mix( hash31( i + vec3( 0, 0, 1 ) ), hash31( i + vec3( 1, 0, 1 ) ), f.x ), mix( hash31( i + vec3( 0, 1, 1 ) ), hash31( i + 1. ), f.x ), f.y ), f.z );
}
// Fades out where the grain is finer than a pixel, so that it never crawls.
float grainAt( vec3 p, vec3 scale ) {
	vec3 q = p * scale; float w = length( fwidth( q ) );
	return ( grainNoise( q ) - .5 ) * clamp( 1.6 - w * 1.4, 0., 1. );
}`;

// grain: size of the unevenness in metres (or [ x, y, z ] for brushed and woven surfaces), bump: its depth in metres,
// stain: how much the colour varies, wear: how much the shine varies. pencil: how far a form darkens where it turns away from
// the eye, with the grain of a soft pencil, as Schlemmer shades every figure on his plan of 1926. wash: how much water is in
// the colour, so that it stays as quiet under the lamps as his watercolours are.
export function surface( parameters, { grain = .003, bump = 0, wave = .05, waves = 0, stain = .04, wear = .08, pencil = .4, wash = 0 } = {} ) {

	const material = new MeshPhysicalMaterial( parameters );
	const fine = ( Array.isArray( grain ) ? grain : [ grain, grain, grain ] ).map( size => ( 1 / size ).toFixed( 3 ) ).join();
	const [ BUMP, WAVE, WAVES, STAIN, WEAR, PENCIL, WASH ] = [ bump, 1 / wave, waves, stain, wear, pencil, wash ].map( value => value.toFixed( 6 ) );
	material.onBeforeCompile = shader => {

		shader.vertexShader = shader.vertexShader
			.replace( '#include <common>', '#include <common>\nvarying vec3 vGrain;\n#ifdef GRAIN_ATTRIBUTE\nattribute vec3 grain;\n#endif' )
			.replace( '#include <begin_vertex>', `#include <begin_vertex>
#ifdef GRAIN_ATTRIBUTE
vGrain = grain;
#else
vGrain = position;
#endif` );
		shader.fragmentShader = shader.fragmentShader
			.replace( '#include <common>', '#include <common>\n' + NOISE )
			.replace( '#include <color_fragment>', `#include <color_fragment>
float grainFine = grainAt( vGrain, vec3( ${ fine } ) ), grainWide = grainNoise( vGrain * ${ WAVE } ) - .5, grainMid = grainNoise( vGrain * ${ WAVE } * 4.3 + 7. ) - .5;
diffuseColor.rgb = mix( diffuseColor.rgb, vec3( dot( diffuseColor.rgb, vec3( .3, .55, .15 ) ) ) * vec3( 1.06, 1., .9 ), ${ WASH } );
diffuseColor.rgb *= 1. + ${ STAIN } * ( grainWide * 1.4 + grainMid * .9 + grainFine * 1.2 );` )
			.replace( '#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = clamp( roughnessFactor + ${ WEAR } * ( grainMid * 1.6 + grainFine ), .03, 1. );` )
			.replace( '#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
	float high = grainFine * ${ BUMP } + ( grainWide + grainMid * .35 ) * ${ WAVES };
	vec3 sx = dFdx( - vViewPosition ), sy = dFdy( - vViewPosition );
	vec3 r1 = cross( sy, normal ), r2 = cross( normal, sx );
	float det = dot( sx, r1 );
	vec3 slope = sign( det ) * ( dFdx( high ) * r1 + dFdy( high ) * r2 );
	normal = normalize( abs( det ) * normal - slope );
}` )
			.replace( '#include <opaque_fragment>', `{
	float away = 1. - abs( dot( normalize( vNormal ), normalize( vViewPosition ) ) );
	outgoingLight *= mix( vec3( 1. ), vec3( .44, .39, .37 ), clamp( ${ PENCIL } * smoothstep( .30, 1., away ) * ( 1. + 1.6 * grainMid ), 0., 1. ) );
}
#include <opaque_fragment>` );

	};
	material.customProgramCacheKey = () => [ 'triadic', fine, BUMP, WAVE, WAVES, STAIN, WEAR, PENCIL, WASH ].join( '|' );
	return material;

}
const hex = value => value instanceof Color ? value : new Color( value );
// Vertex colours say what colour a part is when none is given.
const ink = colour => colour === undefined ? { vertexColors: true } : { color: hex( colour ) };
const limb = material => { ( material.defines ??= {} ).GRAIN_ATTRIBUTE = ''; return material; };

// Two broad lamps in front, left and right, warm floor below, a little light from behind: read from the highlights on the
// golden balls in the film's near views.
let room;
function goldRoom() {

	if ( room ) return room;
	const wide = 128, high = 64, data = new Float32Array( wide * high * 4 ), glow = ( azimuth, height, a, h, size ) => Math.exp( - ( ( ( azimuth - a + 540 ) % 360 - 180 ) ** 2 + ( height - h ) ** 2 ) / ( 2 * size * size ) );
	for ( let i = 0; i < wide * high; i ++ ) {

		// Azimuth 0 is the house, 90 picture right.
		const height = ( ( i / wide | 0 ) + .5 ) / high * 180 - 90, azimuth = 90 - ( ( i % wide + .5 ) / wide * 360 - 180 );
		const lamps = 5.6 * glow( azimuth, height, - 52, 14, 15 ) + 4.6 * glow( azimuth, height, 50, 16, 14 ) + 1.6 * glow( azimuth, height, 176, 34, 16 );
		const floor = Math.max( 0, Math.min( 1, ( - height - 8 ) / 24 ) ) * .85 * ( .45 + .55 * Math.cos( azimuth * Math.PI / 360 ) ** 2 ), air = .1 + .16 * Math.cos( azimuth * Math.PI / 360 ) ** 2;
		data.set( [ lamps * 1 + floor * 1 + air, lamps * .95 + floor * .9 + air * .92, lamps * .82 + floor * .7 + air * .85, 1 ], i * 4 );

	}
	room = new DataTexture( data, wide, high, RGBAFormat, FloatType );
	room.mapping = EquirectangularReflectionMapping;
	room.magFilter = room.minFilter = LinearFilter;
	room.needsUpdate = true;
	return room;

}

export const materials = {
	// Tricot over padding, felt and tights: no shine of its own, a soft edge against the light.
	cloth: ( colour, more ) => surface( { ...ink( colour ), roughness: .92, sheen: .5, sheenRoughness: .6, sheenColor: new Color( .32, .32, .32 ), side: DoubleSide, ...more }, { grain: [ .0013, .0019, .0013 ], bump: .00014, waves: .0009, stain: .09, wear: .1, pencil: .62, wash: .24 } ),
	// The same for soft limbs, whose grain has to stay with the cloth.
	sleeve: ( colour, more ) => limb( materials.cloth( colour, more ) ),
	// Painted papier-mache and wood: satin, with the hand of the maker in it.
	painted: ( colour, more ) => surface( { ...ink( colour ), roughness: .6, sheen: .2, sheenRoughness: .5, side: DoubleSide, ...more }, { grain: .006, bump: .00012, waves: .0007, stain: .1, wear: .16, pencil: .62, wash: .24 } ),
	// Papier-mache painted and waxed: a broad soft shine, never the hard dot of light that plastic has.
	lacquer: ( colour, more ) => surface( { ...ink( colour ), roughness: .5, clearcoat: .22, clearcoatRoughness: .42, side: DoubleSide, ...more }, { grain: .005, bump: .00008, waves: .0006, stain: .1, wear: .16, pencil: .66, wash: .2 } ),
	// The same with a clear varnish over clean colour, for a figure that has to stand out from its room.
	varnished: ( colour, more ) => surface( { ...ink( colour ), roughness: .42, clearcoat: .5, clearcoatRoughness: .24, sheen: .12, sheenRoughness: .5, side: DoubleSide, ...more }, { grain: .006, bump: .00005, waves: .0004, wave: .07, stain: .05, wear: .1, pencil: .4, wash: 0 } ),
	// Bronzed or silvered papier-mache and beaten metal.
	metal: ( colour, more ) => surface( { ...ink( colour ), metalness: 1, roughness: .42, side: DoubleSide, ...more }, { grain: .006, bump: .00005, wave: .06, waves: .0005, stain: .07, wear: .07, pencil: .5 } ),
	// Gold leaf. A mirror is only as good as what it sees, and a dark stage is nothing, so it gets a room of its own.
	gilt: ( colour, more ) => surface( { ...ink( colour ), metalness: 1, roughness: .3, envMap: goldRoom(), side: DoubleSide, ...more }, { grain: .012, bump: 0, wave: .09, waves: .0001, stain: .012, wear: .03, pencil: .3, wash: 0 } ),
	wire: ( colour, more ) => surface( { ...ink( colour ), metalness: 1, roughness: .28, ...more }, { grain: .02, stain: .06, wear: .1 } ),
	leather: ( colour, more ) => surface( { ...ink( colour ), roughness: .6, sheen: .2, side: DoubleSide, ...more }, { grain: .004, bump: .0001, waves: .0006, stain: .06 } ),
	skin: more => surface( { roughness: .55, sheen: .25, sheenRoughness: .5, sheenColor: new Color( .4, .3, .28 ), ...more }, { grain: .002, bump: .00003, stain: .03, wear: .1 } ),
	glass: colour => surface( { color: hex( colour ), roughness: .1, metalness: .15, clearcoat: 1, clearcoatRoughness: .03 }, { grain: .05, stain: .12, wear: .04 } )
};
