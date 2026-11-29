import { forEachUVWarpTriangle } from './UVWarp.js?v=optical-pointer';

const cache = new WeakMap();
const binsPerAxis = 16;

function bin( value ) {

	return Math.max( 0, Math.min( binsPerAxis - 1, Math.floor( value * binsPerAxis ) ) );

}

function prepare( warp ) {

	const bins = Array.from( { length: binsPerAxis ** 2 }, () => [] );
	forEachUVWarpTriangle( warp, ( a, b, c ) => {

		const abX = b[ 0 ] - a[ 0 ], abY = b[ 1 ] - a[ 1 ];
		const acX = c[ 0 ] - a[ 0 ], acY = c[ 1 ] - a[ 1 ];
		const cross = abX * acY - abY * acX;
		if ( Math.abs( cross ) < Number.EPSILON ) return;
		const minX = Math.min( a[ 0 ], b[ 0 ], c[ 0 ] ), maxX = Math.max( a[ 0 ], b[ 0 ], c[ 0 ] );
		const minY = Math.min( a[ 1 ], b[ 1 ], c[ 1 ] ), maxY = Math.max( a[ 1 ], b[ 1 ], c[ 1 ] );
		if ( maxX < 0 || minX > 1 || maxY < 0 || minY > 1 ) return;
		const triangle = { a, b, c, abX, abY, acX, acY, cross, minX, maxX, minY, maxY };
		const left = bin( minX ), right = bin( maxX ), bottom = bin( minY ), top = bin( maxY );
		for ( let y = bottom; y <= top; y ++ ) {

			for ( let x = left; x <= right; x ++ ) bins[ y * binsPerAxis + x ].push( triangle );

		}

	} );
	cache.set( warp, bins );
	return bins;

}

// Use the same triangles and overlap order as the render pass.
export function sampleUVWarp( warp, u, v, output ) {

	const bins = cache.get( warp ) ?? prepare( warp );
	const stack = bins[ bin( v ) * binsPerAxis + bin( u ) ];
	for ( let i = stack.length - 1; i >= 0; i -- ) {

		const { a, b, c, abX, abY, acX, acY, cross, minX, maxX, minY, maxY } = stack[ i ];
		if ( u < minX || u > maxX || v < minY || v > maxY ) continue;
		const dx = u - a[ 0 ], dy = v - a[ 1 ];
		const wb = ( dx * acY - dy * acX ) / cross;
		const wc = ( abX * dy - abY * dx ) / cross;
		const wa = 1 - wb - wc;
		if ( Math.min( wa, wb, wc ) < -1e-7 ) continue;
		return output.set( wa * a[ 2 ] + wb * b[ 2 ] + wc * c[ 2 ], wa * a[ 3 ] + wb * b[ 3 ] + wc * c[ 3 ] ).clampScalar( 0, 1 );

	}

}
