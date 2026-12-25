// Clothes cut to the dancer's own body: a bodice that follows the ribs and the waist, quilted pads that lie on it, balls sewn
// to it. All of them are made on the body as it stands in the file and then woven to it, so they breathe and bend with it.
// Heights are metres on that body; turn is the place round the trunk, 0 the front, towards the dancer's left.

import { Color, Float32BufferAttribute, Quaternion, SphereGeometry, Vector3 } from 'three';
import { ramp } from './dancer.js';
import { sheet } from './kit.js';
import { surface } from './materials.js';

const TAU = Math.PI * 2;

// Stuffed cloth, painted by hand: a soft sheen, a fine weave, no hard highlight.
export const quilt = more => surface( { vertexColors: true, roughness: .68, sheen: .5, sheenRoughness: .5, sheenColor: new Color( '#6f6256' ), side: 2, ...more }, { grain: [ .0009, .004, .0009 ], bump: .00005, waves: .0003, wave: .03, stain: .13, wear: .1, pencil: .62, wash: .24 } );

// Gives a geometry colours: ink( point index ) => [ colour, light ].
export function tint( geometry, ink ) {

	const { count } = geometry.attributes.position, out = new Float32Array( count * 3 ), c = new Color();
	for ( let i = 0; i < count; i ++ ) { const [ colour, light = 1 ] = ink( i ); c.set( colour ).multiplyScalar( light ).toArray( out, i * 3 ); }
	geometry.setAttribute( 'color', new Float32BufferAttribute( out, 3 ) );
	return geometry;

}

// A place on the trunk, so far off the skin. Above the breast the trunk goes on as it is there, and leaves the shoulders alone.
const on = ( { reach, middle }, y, turn, off, waist = 0 ) => {

	const t = Math.PI / 2 - turn, laced = 1 - waist * Math.exp( - (( ( y - 1.085 ) / .085 ) ** 2) ), r = reach( y < 1.3 ? y : 1.3 + .05 * Math.tanh( ( y - 1.3 ) / .05 ), t ) * laced + off;
	return [ Math.cos( t ) * r, y, middle( y ) + Math.sin( t ) * r ];

};
const finish = ( dancer, geometry, material, name ) => { geometry.setAttribute( 'grain', geometry.attributes.position ); const mesh = dancer.wear( geometry, material ); mesh.name = name; return mesh; };

// top, low: heights, or functions of the turn. off: how far it stands from the body, metres or ( share of the height, turn, y ).
// Its upper edge is rolled inwards. paint( turn, share, y ) => [ colour, light ].
export function bodice( dancer, { top, low, off = .006, thick = .007, waist = 0, paint, material = quilt(), across = 160, along = 72 } ) {

	const line = f => typeof f === 'function' ? f : () => f, [ up, down, far ] = [ top, low, off ].map( line ), body = dancer.body, LIP = .08;
	const place = ( u, v ) => { const turn = ( u - .5 ) * TAU, s = Math.min( 1, v / ( 1 - LIP ) ); return { turn, s, y: down( turn ) + ( up( turn ) - down( turn ) ) * s, roll: Math.max( 0, v - 1 + LIP ) / LIP * Math.PI }; };
	const geometry = sheet( ( u, v ) => { const { turn, s, y, roll } = place( u, v ); return on( body.girth, y + Math.sin( roll ) * thick, turn, far( s, turn, y ) - ( 1 - Math.cos( roll ) ) * thick, waist ); }, across, along );
	// The seam at the back does not show: both of its edges face the same way.
	const { normal, uv } = geometry.attributes, a = new Vector3(), b = new Vector3();
	for ( let j = 0; j <= along; j ++ ) { const i = j * ( across + 1 ), k = i + across; a.fromBufferAttribute( normal, i ).add( b.fromBufferAttribute( normal, k ) ).normalize(); normal.setXYZ( i, a.x, a.y, a.z ); normal.setXYZ( k, a.x, a.y, a.z ); }
	tint( geometry, i => { const { turn, s, y, roll } = place( uv.getX( i ), uv.getY( i ) ), [ colour, light = 1 ] = paint( turn, s, y ); return [ colour, light * ( 1 - .45 * roll / Math.PI ) ]; } );
	return finish( dancer, geometry, material, 'Bodice' );

}

// A quilted leaf, pointed or round at its ends. turn, wide: functions of the share of its length from above, in radians.
export function pad( dancer, { top, low, turn, wide, puff = .02, off = .006, waist = 0, colour, material = quilt() } ) {

	const geometry = sheet( ( u, s ) => {

		const v = .5 - .5 * Math.cos( Math.PI * s ), a = u * TAU, out = Math.sin( a ), w = wide( v );
		return on( dancer.body.girth, top + ( low - top ) * v, turn( v ) + Math.cos( a ) * w, off + ( out > 0 ? puff * Math.min( 1, w * 5 ) * out ** .75 : out * .004 ), waist );

	}, 40, 72 ), { uv } = geometry.attributes;
	tint( geometry, n => { const out = Math.sin( uv.getX( n ) * TAU ); return [ colour, out > 0 ? .46 + .54 * out ** .45 : .4 ]; } );
	return finish( dancer, geometry, material, 'Pad' );

}

// Half a ball sewn to the breast.
export function dome( dancer, { turn, y, radius, high = .62, colour, waist = 0, material = quilt() } ) {

	const { girth } = dancer.body, at = new Vector3( ...on( girth, y, turn, 0, waist ) ), side = new Vector3( ...on( girth, y, turn + .1, 0, waist ) ).sub( at ), up = new Vector3( ...on( girth, y + .015, turn, 0, waist ) ).sub( at ), out = side.cross( up ).normalize();
	const geometry = new SphereGeometry( radius, 48, 20, 0, TAU, 0, Math.PI * .56 );
	geometry.scale( 1, high, 1 );
	geometry.applyQuaternion( new Quaternion().setFromUnitVectors( new Vector3( 0, 1, 0 ), out ) ).translate( at.x, at.y, at.z );
	tint( geometry, i => [ colour, .55 + .45 * ramp( 0, .35, geometry.attributes.uv.getY( i ) ) ] );
	return finish( dancer, geometry, material, 'Dome' );

}
