// Two ways of sewing that several costumes share: padded limbs pieced together from coloured panels, and cloth folded
// like a concertina.

import { Color, Mesh, Vector3 } from 'three';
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

// The skirt of the woman in green: fans of long pointed folds, one above the other, that all spring from one point before
// her and open behind.
export function fanSkirt( c, joint, { radius, low, open, folds, points = 17 }, cloth, inner ) {

	for ( let k = 0; k <= folds; k ++ ) {

		const turn = open * k / folds / DEG, per = 8, wide = 1.38;
		const leaf = sheet( ( u, v ) => {

			const f = ( u * points ) % 1, fold = f < .5 ? f * 2 : 2 - f * 2, a = ( u * 2 - 1 ) * wide;
			// All rims lie on a circle through the point; between two tips the edge runs straight.
			const long = 2 * radius * Math.cos( a ) ** .8 * ( .84 + .16 * fold ) * v, x = Math.sin( a ) * long, z = - Math.cos( a ) * long, y = ( fold - .5 ) * .034 * v + .01 * v * v;
			return [ x, low + y * Math.cos( turn ) - z * Math.sin( turn ), radius + y * Math.sin( turn ) + z * Math.cos( turn ) ];

		}, points * per, 18 );
		c.on( joint, new Mesh( leaf, k ? cloth : inner ) );

	}

}

// Her headdress: folded points that stand out from the crown and the back of the head on all sides, and leave the face free.
export function starburst( c, { reach, points }, cloth ) {

	const golden = Math.PI * ( 3 - Math.sqrt( 5 ) ), up = new Vector3( 0, 1, 0 );
	for ( let i = 0; i < points * 2; i ++ ) {

		const y = 1 - ( i + .5 ) / points, ring = Math.sqrt( 1 - y * y ), out = new Vector3( Math.cos( i * golden ) * ring, y, Math.sin( i * golden ) * ring );
		if ( out.z > .34 && out.y < .9 || out.y < - .28 ) continue;
		// A leaf with a keel: broad in the middle, sharp at its end.
		const long = reach * ( .82 + .18 * Math.sin( i * 2.4 ) ), leaf = sheet( ( u, v ) => { const w = .03 * Math.sin( Math.PI * Math.min( 1, .18 + v * .82 ) ) ** .9, x = u * 2 - 1; return [ x * w, .055 + v * long * .8, ( 1 - Math.abs( x ) ) * w * .55 ]; }, 8, 18 );
		const one = new Mesh( leaf, cloth );
		one.quaternion.setFromUnitVectors( up, out );
		c.on( 'head', one, 0, .088, .026 );

	}

}

