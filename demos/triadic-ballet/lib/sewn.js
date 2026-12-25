// Two ways of sewing that several costumes share: padded limbs pieced together from coloured panels, and cloth folded
// like a concertina.

import { Color, Mesh } from 'three';
import { domed, picture, profile, sheet } from './kit.js';
import { materials as M } from './materials.js';

const DEG = 180 / Math.PI;

// A padded limb (or the trunk) of coloured panels, drawn in along every seam.
//
// shape( s ) => radius or [ across, deep, forward ], before the seams draw it in.
// parts: [ { to, seams, colours, spots } ], from the top down. A seam is a line down the limb, [ [ s, degrees ], ... ];
// colours[ i ] fills from seams[ i ] to the next one. Degrees run from the outside (0) over the front (90) to the inside
// (180) and the back (270); on the trunk, from the dancer's left. spots: [ { s, at, radius, colour } ], round pads on top.
// tight: how far the inner side of a leg may reach, so that two thick legs stand beside each other.
export function patchwork( c, joints, { side = 'L', shape, parts, start = 0, end = 1, long, seam = '#33241f', deep = .075, rings = 72, sides = 72, fillet = .1, tight = null } ) {

	const inks = new Map(), ink = colour => { if ( ! inks.has( colour ) ) inks.set( colour, new Color( colour ) ); return inks.get( colour ); };
	const made = parts.map( part => ( { ...part, lines: part.seams.map( line => typeof line === 'number' ? () => line : profile( line ) ) } ) );
	const girth = s => { const r = shape( s ); return Array.isArray( r ) ? ( r[ 0 ] + r[ 1 ] ) / 2 : r; };
	// The panel at a place and how far away its nearest seam is, in metres.
	const row = s => {

		const i = Math.max( 0, made.findIndex( part => s <= part.to ) ), part = made[ i ], lines = part.lines.map( line => line( s ) ), r = girth( Math.max( 0, s ) );
		const cut = Math.min( i ? Math.abs( s - made[ i - 1 ].to ) * long : 1, i < made.length - 1 ? Math.abs( s - part.to ) * long : 1 );
		return angle => {

			const a = ( ( side === 'R' ? 180 - angle * DEG : angle * DEG ) % 360 + 360 ) % 360;
			let colour = part.colours.at( - 1 ), near = cut;
			lines.forEach( ( line, k ) => {

				if ( a >= line ) colour = part.colours[ k ];
				const off = Math.abs( a - line );
				near = Math.min( near, Math.min( off, 360 - off ) / DEG * r );

			} );
			for ( const spot of part.spots ?? [] ) {

				const off = Math.abs( a - spot.at ), d = Math.hypot( Math.min( off, 360 - off ) / DEG * r, ( s - spot.s ) * long ) - spot.radius;
				if ( d < 0 ) { colour = spot.colour; near = - d; } else near = Math.min( near, d );

			}
			return { colour, near };

		};

	};
	let last, look;
	const at = s => { if ( s !== last ) { last = s; look = row( s ); } return look; };
	const thread = new Color( seam ), out = new Color();
	const paint = picture( M.sleeve( '#ffffff' ), 384, 768, ( u, v ) => {

		const { colour, near } = at( v )( u * Math.PI * 2 );
		return out.copy( ink( colour ) ).lerp( thread, .8 * Math.min( 1, Math.max( 0, 1.5 - near / .0022 ) ) );

	} );
	const s0 = side === 'L' ? 1 : - 1;
	return c.tube( joints, { material: paint, start, end, rings, sides, fillet, dome: start < 0, shape: ( s, angle ) => {

		const base = shape( Math.max( 0, s ) ), cap = start < 0 && s < 0 ? domed( () => 1, s, start ) : 1, { near } = at( s )( angle );
		const k = cap * ( 1 - deep * Math.exp( - (( near / .017 ) ** 2) ) );
		let [ across, front, forward = 0 ] = Array.isArray( base ) ? base : [ base, base ];
		if ( tight !== null && Math.cos( angle ) * s0 < 0 ) across = Math.min( across, tight );
		return [ across * k, front * k, forward ];

	} } );

}

// Cloth folded to and fro about a hinge: ridges and valleys alternate, and every fold is a surface of its own, so that
// its edges stay sharp. point( u, turn, reach ) gives a place on a leaf that is turned so far; reach is 1 on a ridge.
export function concertina( { folds, from, to, valley, point, across = 72 } ) {

	const leaves = [];
	for ( let i = 0; i < folds * 2; i ++ ) {

		const at = k => [ from + ( to - from ) * k / ( folds * 2 ), k % 2 ? 1 : valley ], [ t0, r0 ] = at( i ), [ t1, r1 ] = at( i + 1 );
		leaves.push( sheet( ( u, v ) => point( u, t0 + ( t1 - t0 ) * v, r0 + ( r1 - r0 ) * v ), across, 6 ) );

	}
	return leaves;

}

// The skirt of the woman in green: discs that all meet at one point before her and open behind like a fan.
export function fanSkirt( c, joint, { radius, low, open, folds }, cloth, inner ) {

	const rim = ( u, turn, reach ) => { // seen from the point where the folds meet

		const a = u * Math.PI * 2, r = radius * reach, y = 0, z = r * Math.cos( a ) - r, t = turn / DEG;
		return [ r * Math.sin( a ), low + y * Math.cos( t ) - z * Math.sin( t ), radius + y * Math.sin( t ) + z * Math.cos( t ) ];

	};
	const tip = [ 0, low, radius ];
	for ( const leaf of concertina( { folds, from: 0, to: open, valley: .84, point: rim, across: 128 } ) ) c.on( joint, new Mesh( leaf, cloth ) );
	// The lowest and the highest disc close it; their pleats run to the point.
	for ( const [ turn, material ] of [ [ 0, inner ], [ open, cloth ] ] ) c.on( joint, new Mesh( sheet( ( u, v ) => rim( u, turn, .84 ).map( ( value, k ) => tip[ k ] + ( value - tip[ k ] ) * v + ( k === 1 ? .006 * Math.sin( v * Math.PI ) * Math.cos( u * Math.PI * 52 ) : 0 ) ), 320, 20 ), material ) );

}

// Her bonnet: folds that run over the head from ear to ear, with points along their ridges.
export function fanBonnet( c, { reach, wide, folds, from, to }, cloth ) {

	for ( const leaf of concertina( { folds, from, to, valley: .74, across: 48, point( u, turn, r ) {

		const a = u * Math.PI, up = Math.sin( a ), t = turn / DEG, k = reach * ( r + ( 1 - r ) * ( 1 - up ) ** 2 ) * up ** .8;
		return [ wide * Math.cos( a ), .062 + Math.sin( t ) * k * 1.04, - .012 + Math.cos( t ) * k ];

	} } ) ) c.on( 'head', new Mesh( leaf, cloth ) );

}

// A round skirt in one stiff plane, pleated from the middle outwards.
export function pleatedDisc( radius, inner, pleats, high ) {

	return sheet( ( u, v ) => {

		const a = u * Math.PI * 2, r = inner + ( radius - inner ) * v, wave = Math.abs( ( u * pleats ) % 1 - .5 ) * 4 - 1;
		return [ Math.sin( a ) * r, wave * high * ( .25 + .75 * v ), Math.cos( a ) * r ];

	}, pleats * 8, 14 );

}
