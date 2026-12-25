// Colour on the dancer's body: garments with exact edges, and the face as Schlemmer draws it on his plan of 1926 — white, calm,
// straight thin brows, one of them running on into the line of the nose, a small dark mouth.

import { AdditiveBlending, BackSide, Color, DataTexture, DoubleSide, LinearFilter, LinearMipmapLinearFilter, MeshPhysicalMaterial, ShaderChunk, SRGBColorSpace, Vector3 } from 'three';
import { surface } from './materials.js';

const clamp = ( x, a = 0, b = 1 ) => Math.min( b, Math.max( a, x ) );
const hex = colour => new Color( colour );

// Light goes a little way into skin and comes out beside it, red furthest: shadows on it have a warm, soft edge. (After iz.)
const SOFT = ShaderChunk.lights_physical_pars_fragment.replace( 'vec3 irradiance = dotNL * directLight.color;', `
	vec3 far_ = vec3( .30, .16, .11 ), round_ = clamp( ( dot( geometryNormal, directLight.direction ) + far_ ) / ( 1. + far_ ), 0., 1. );
	vec3 irradiance = dotNL * directLight.color, wrapped = round_ * round_ * ( 1.5 - .5 * round_ ) * directLight.color;` )
	.replace( 'reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );', 'reflectedLight.directDiffuse += mix( irradiance, wrapped, .8 ) * diffuseBRDF * ( 1.0 - F );' );

export const FACE = { white: '#efeadf', lips: '#8e3b32', line: '#2a211e', shade: '#a08c80', eye: '#3c443e', nose: true, whole: 1 };

export function dancerMaterials( body, garments, { skin = '#d9b9a2', paint = {} } = {} ) {

	const { eye } = body.marks, mark = paint === null ? null : { ...FACE, ...paint };
	const map = mark && facePicture( body, mark ), KINDS = [ 0, 1, 2, 3, 4, 5, 6, 7 ], tone = ( k, side ) => { const c = garments[ k ]?.colour ?? '#000'; return hex( Array.isArray( c ) ? c[ side ] : c ); }, inks = KINDS.flatMap( k => [ tone( k, 0 ), tone( k, 1 ) ] ), count = garments.length;
	const main = surface( { color: '#ffffff', roughness: .58, sheen: .3, sheenRoughness: .5, sheenColor: hex( '#6b5f58' ) }, { grain: .0022, bump: .00004, stain: .03, wear: .08, pencil: .55 } ), before = main.onBeforeCompile;
	const uniforms = { bodyInk: { value: hex( skin ) }, whiteness: { value: hex( mark?.white ?? '#fff' ) }, inks: { value: inks }, gloss: { value: KINDS.map( k => garments[ k ]?.rough ?? .8 ) }, face: { value: map?.texture ?? null }, frame: { value: map ? new Vector3( map.left, map.low, map.size ) : new Vector3() }, eyeAt: { value: new Vector3( ...eye.centre ) }, line: { value: hex( mark?.line ?? '#000' ) }, ...( garments.ribbons && { ribbonInk: { value: hex( garments.ribbons.colour ) }, ankleAt: { value: garments.ribbons.at } } ) };
	main.side = DoubleSide;
	main.shadowSide = BackSide; // the lit side must not shade itself
	main.userData.ownTextures = map ? [ map.texture ] : [];
	main.onBeforeCompile = shader => {

		before( shader );
		Object.assign( shader.uniforms, uniforms );
		shader.vertexShader = shader.vertexShader.replace( '#include <common>', '#include <common>\nattribute vec4 edge, edge2; varying vec4 vEdge, vEdge2;' ).replace( '#include <begin_vertex>', '#include <begin_vertex>\nvEdge = edge; vEdge2 = edge2;' );
		shader.fragmentShader = shader.fragmentShader.replace( '#include <common>', '#include <common>\nvarying vec4 vEdge, vEdge2; uniform vec3 bodyInk, whiteness, inks[ 16 ], eyeAt, line, frame; ' + ( garments.ribbons ? 'uniform vec3 ribbonInk, ankleAt;' : '' ) + ' uniform float gloss[ 8 ]; uniform sampler2D face; float bodyGloss = .58;' )
			.replace( '#include <color_fragment>', `#include <color_fragment>
{
	vec3 ink = bodyInk;
	${ mark ? `
	vec2 at = ( vGrain.xy - frame.xy ) / frame.z;
	vec4 painted = texture2D( face, at );
	float front = smoothstep( ${ ( eye.centre[ 2 ] - .085 ).toFixed( 4 ) }, ${ ( eye.centre[ 2 ] - .06 ).toFixed( 4 ) }, vGrain.z );
	// White goes round the ears to the nape, and thins out under the jaw.
	float whole = ${ mark.whole.toFixed( 2 ) } * smoothstep( - .118, - .092, vGrain.y - eyeAt.y + max( 0., eyeAt.z - .03 - vGrain.z ) * .35 );
	ink = mix( ink, whiteness, whole );
	ink = mix( ink, painted.rgb, painted.a * front );
	bodyGloss = mix( .55, .66, painted.a * front );
	// The rim of the lids, wherever they touch the eye.
	float lid = length( vec3( abs( vGrain.x ), vGrain.yz ) - eyeAt ) - ${ eye.radius.toFixed( 5 ) }, high = smoothstep( - .004, .002, vGrain.y - eyeAt.y );
	ink = mix( ink, line, smoothstep( mix( .0014, .0030, high ), mix( .0007, .0016, high ), lid ) * smoothstep( .0, .004, vGrain.z - eyeAt.z ) * mix( .5, .92, high ) );` : '' }
	${ garments.map( ( _, k ) => `{ float d = vEdge${ k > 3 ? 2 : '' }[ ${ k % 4 } ], w = max( fwidth( d ), .00012 ), a = smoothstep( w * .7, - w * .7, d );
		ink *= 1. - .30 * ( 1. - a ) * exp( - max( d, 0. ) / .0016 ); // the little shadow beside its edge
		ink = mix( ink, ( vGrain.x > 0. ? inks[ ${ k * 2 } ] : inks[ ${ k * 2 + 1 } ] ) * ( 1. - .16 * exp( min( d, 0. ) / .0012 ) ), a ); bodyGloss = mix( bodyGloss, gloss[ ${ k } ], a ); }` ).join( '\n' ) }
	${ garments.ribbons ? `
	// Ribbons: two bands cross over the instep, and one goes round the ankle.
	if ( vGrain.y < .2 ) { vec2 way = normalize( vec2( abs( vGrain.x ) - ankleAt.x, vGrain.z - ankleAt.z ) ); float d = abs( vGrain.y - .134 - .003 * way.y );
		if ( way.y > -.1 ) d = min( d, min( abs( vGrain.y - .106 - .029 * way.x ), abs( vGrain.y - .106 + .029 * way.x ) ) );
		float w = max( fwidth( vGrain.y ), .0003 ), a = smoothstep( .0052 + w, .0052 - w, d ) * smoothstep( .066, .070, vGrain.y );
		ink *= 1. - .22 * exp( - max( d - .0052, 0. ) / .0014 ); ink = mix( ink, ribbonInk, a ); bodyGloss = mix( bodyGloss, .42, a ); }` : '' }
	// Seen from inside, as the nostrils are, it is dark.
	if ( ! gl_FrontFacing ) ink *= .06;
	diffuseColor.rgb = ink;
}` )
			.replace( '#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = bodyGloss;' )
			.replace( '#include <lights_physical_pars_fragment>', SOFT );

	};
	const own = main.customProgramCacheKey();
	main.customProgramCacheKey = () => [ own, 'dancer', count, Boolean( mark ), Boolean( garments.ribbons ), eye.radius, eye.centre[ 2 ] ].join( '|' );
	( main.defines ??= {} ).GRAIN_ATTRIBUTE = '';
	return { skin: main, eye: eyeMaterial( eye, mark?.eye ?? '#3c443e' ), cornea: new MeshPhysicalMaterial( { color: '#000', roughness: .04, ior: 1.376, blending: AdditiveBlending, transparent: true, depthWrite: false } ) };

}

function eyeMaterial( { centre, radius }, colour ) {

	const material = new MeshPhysicalMaterial( { color: '#ffffff', roughness: .35 } );
	material.onBeforeCompile = shader => {

		Object.assign( shader.uniforms, { iris: { value: hex( colour ) }, eyeAt: { value: new Vector3( ...centre ) } } );
		shader.vertexShader = shader.vertexShader.replace( '#include <common>', '#include <common>\nattribute vec3 grain; varying vec3 vAt;' ).replace( '#include <begin_vertex>', '#include <begin_vertex>\nvAt = grain;' );
		shader.fragmentShader = shader.fragmentShader.replace( '#include <common>', '#include <common>\nvarying vec3 vAt; uniform vec3 iris, eyeAt;' ).replace( '#include <color_fragment>', `#include <color_fragment>
{
	vec2 p = vec2( abs( vAt.x ), vAt.y ) - eyeAt.xy; float r = length( p ), a = atan( p.y, p.x ), w = fwidth( r );
	vec3 white = mix( vec3( .80, .77, .72 ), vec3( .52, .40, .36 ), smoothstep( .007, .0125, r ) );
	vec3 ring = iris * ( .75 + .5 * smoothstep( .0022, .0052, r ) + .12 * sin( a * 23. ) + .1 * sin( a * 41. + 1. ) );
	vec3 c = mix( ring, iris * .12, smoothstep( .0047, .0058, r ) );
	c = mix( c, white, smoothstep( .0056 - w, .0062 + w, r ) );
	c = mix( vec3( .004 ), c, smoothstep( .0021 - w, .0024 + w, r ) );
	// The lid and its lashes shade the top of the eye.
	diffuseColor.rgb = c * mix( .22, 1., smoothstep( .0052, .0004, p.y ) );
}` );

	};
	material.customProgramCacheKey = () => 'triadic eye';
	return material;

}

// The face from the front, one pixel to a quarter of a millimetre.
const pictures = new Map();
function facePicture( body, mark ) {

	const key = body.who + JSON.stringify( mark );
	if ( pictures.has( key ) ) return pictures.get( key );
	const N = 1024, size = .25, { eye, lips, nose } = body.marks, [ ex, ey ] = eye.centre, left = - size / 2, low = ey - .115, data = new Uint8Array( N * N * 4 ), pixel = size / N;
	const ink = Object.fromEntries( [ 'white', 'lips', 'line', 'shade' ].map( name => [ name, hex( mark[ name ] ).getRGB( {}, SRGBColorSpace ) ] ) );
	const curve = points => x => { let i = 1; while ( i < points.length - 1 && x > points[ i ][ 0 ] ) i ++; const [ x0, y0 ] = points[ i - 1 ], [ x1, y1 ] = points[ i ]; return y0 + ( y1 - y0 ) * clamp( ( x - x0 ) / ( x1 - x0 ) ); };
	const even = points => points.map( ( [ x ], i ) => [ x, [ - 2, - 1, 0, 1, 2 ].reduce( ( sum, k ) => sum + points[ clamp( Math.abs( i + k ), 0, points.length - 1 ) ][ 1 ], 0 ) / 5 ] );
	const top = curve( even( lips.top ) ), bottom = curve( even( lips.bottom ) ), meet = curve( even( lips.meet ) ), wide = lips.top.at( - 1 )[ 0 ];
	const cover = ( d, soft ) => clamp( .5 - d / soft );
	const stroke = ( x, y, points, width ) => { // distance to a drawn line, thin at both ends

		let best = 1;
		for ( let i = 1; i < points.length; i ++ ) {

			const [ ax, ay ] = points[ i - 1 ], [ bx, by ] = points[ i ], t = clamp( ( ( x - ax ) * ( bx - ax ) + ( y - ay ) * ( by - ay ) ) / ( ( bx - ax ) ** 2 + ( by - ay ) ** 2 ) ), s = ( i - 1 + t ) / ( points.length - 1 );
			best = Math.min( best, Math.hypot( x - ax - ( bx - ax ) * t, y - ay - ( by - ay ) * t ) - width( s ) );

		}
		return best;

	};
	const soft = ( points, n = 24 ) => Array.from( { length: n + 1 }, ( _, k ) => { const u = k / n * ( points.length - 1 ), i = Math.min( points.length - 2, Math.floor( u ) ), t = u - i, p = m => points[ clamp( m, 0, points.length - 1 ) ], mix = c => .5 * ( 2 * p( i )[ c ] + ( p( i + 1 )[ c ] - p( i - 1 )[ c ] ) * t + ( 2 * p( i - 1 )[ c ] - 5 * p( i )[ c ] + 4 * p( i + 1 )[ c ] - p( i + 2 )[ c ] ) * t * t + ( 3 * p( i )[ c ] - p( i - 1 )[ c ] - 3 * p( i + 1 )[ c ] + p( i + 2 )[ c ] ) * t ** 3 ); return [ mix( 0 ), mix( 1 ) ]; } );
	const brow = soft( [ [ ex - .0165, ey + .0195 ], [ ex - .006, ey + .0225 ], [ ex + .008, ey + .0245 ], [ ex + .0215, ey + .0195 ] ] ), crease = soft( [ [ ex - .0125, ey + .0045 ], [ ex - .004, ey + .0102 ], [ ex + .006, ey + .0104 ], [ ex + .0165, ey + .004 ] ] );
	const ridge = soft( [ [ - ( ex - .0165 ), ey + .0195 ], [ - .0088, ey + .008 ], [ - .0078, ey - .012 ], [ - .0105, nose[ 1 ] + .006 ], [ - .0145, nose[ 1 ] - .003 ] ] ), out = [ 0, 0, 0 ];
	const lay = ( { r, g, b }, a ) => { out[ 0 ] += ( r - out[ 0 ] ) * a; out[ 1 ] += ( g - out[ 1 ] ) * a; out[ 2 ] += ( b - out[ 2 ] ) * a; };
	for ( let j = 0; j < N; j ++ ) for ( let i = 0; i < N; i ++ ) {

		const own = left + ( i + .5 ) * pixel, x = Math.abs( own ), y = low + ( j + .5 ) * pixel, n = ( j * N + i ) * 4;
		out[ 0 ] = ink.white.r; out[ 1 ] = ink.white.g; out[ 2 ] = ink.white.b;
		// Colour is rubbed thin into the sockets and under the cheekbones.
		const socket = Math.hypot( ( x - ex ) / 1.5, ( y - ey - .003 ) );
		lay( ink.shade, .30 * clamp( 1 - socket / .017 ) );
		lay( ink.shade, .10 * clamp( 1 - Math.hypot( ( x - .052 ) / 1.0, ( y - ey + .055 ) / 1.6 ) / .022 ) );
		if ( Math.abs( y - ey - .012 ) < .03 ) {

			lay( ink.line, .88 * cover( stroke( x, y, brow, s => .00125 * Math.sin( Math.PI * ( .12 + .80 * s ) ) ), .0009 ) );
			lay( ink.line, .42 * cover( stroke( x, y, crease, s => .00045 * Math.sin( Math.PI * ( .1 + .8 * s ) ) ), .0011 ) );

		}
		if ( mark.nose && own < 0 && own > - .03 && y < ey + .03 && y > nose[ 1 ] - .01 ) lay( ink.line, .34 * cover( stroke( own, y, ridge, () => .00035 ), .0014 ) );
		if ( x < wide && y < ey - .03 ) {

			// The painted mouth is smaller than the lips.
			const t = x / ( wide * .80 ), high = meet( x ) + ( top( x ) - meet( x ) ) * .92 * Math.sqrt( Math.max( 0, 1 - t ** 2.6 ) ), deep = meet( x ) - ( meet( x ) - bottom( x ) ) * .84 * Math.sqrt( Math.max( 0, 1 - t ** 2 ) );
			if ( t < 1 ) lay( ink.lips, .9 * cover( Math.max( y - high, deep - y ), .0011 ) );
			lay( ink.line, .62 * cover( Math.abs( y - meet( x ) ) - .00035, .0009 ) * clamp( ( .96 - x / wide ) * 8 ) );

		}
		const edge = Math.hypot( x / .078, ( y - ey + .012 ) / ( y > ey - .012 ? .115 : .092 ) ), a = clamp( ( 1.03 - edge ) / .10 ) * mark.whole;
		for ( let k = 0; k < 3; k ++ ) data[ n + k ] = out[ k ] * 255 + .5;
		data[ n + 3 ] = a * 255 + .5;

	}
	const texture = new DataTexture( data, N, N );
	Object.assign( texture, { colorSpace: SRGBColorSpace, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, anisotropy: 8, needsUpdate: true } );
	const made = { texture, left, low, size };
	pictures.set( key, made );
	return made;

}
