import { forEachUVWarpTriangle } from './UVWarp.js?v=optical-pointer';

const outputCache = new WeakMap();
const sourceCache = new WeakMap();
const binsPerAxis = 16;

function bin( value ) {

	return Math.max( 0, Math.min( binsPerAxis - 1, Math.floor( value * binsPerAxis ) ) );

}

function prepare( warp, offset, cache ) {

	const bins = Array.from( { length: binsPerAxis ** 2 }, () => [] );
	const broad = [];
	let order = 0;
	forEachUVWarpTriangle( warp, ( a, b, c ) => {

		const ax = a[ offset ], ay = a[ offset + 1 ];
		const bx = b[ offset ], by = b[ offset + 1 ];
		const cx = c[ offset ], cy = c[ offset + 1 ];
		const abX = bx - ax, abY = by - ay, acX = cx - ax, acY = cy - ay;
		const cross = abX * acY - abY * acX;
		if ( Math.abs( cross ) < Number.EPSILON ) return;
		const minX = Math.min( ax, bx, cx ), maxX = Math.max( ax, bx, cx );
		const minY = Math.min( ay, by, cy ), maxY = Math.max( ay, by, cy );
		if ( maxX < 0 || minX > 1 || maxY < 0 || minY > 1 ) return;
		const triangle = { a, b, c, ax, ay, abX, abY, acX, acY, cross, minX, maxX, minY, maxY, order: order ++ };
		const left = bin( minX ), right = bin( maxX ), bottom = bin( minY ), top = bin( maxY );
		if ( ( right - left + 1 ) * ( top - bottom + 1 ) > binsPerAxis ) {

			broad.push( triangle );
			return;

		}
		for ( let y = bottom; y <= top; y ++ ) {

			for ( let x = left; x <= right; x ++ ) bins[ y * binsPerAxis + x ].push( triangle );

		}

	} );
	const index = { bins, broad };
	cache.set( warp, index );
	return index;

}

function find( index, u, v, target, accept ) {

	const { bins, broad } = index;
	const local = bins[ bin( v ) * binsPerAxis + bin( u ) ];
	let i = local.length - 1, j = broad.length - 1;
	while ( i >= 0 || j >= 0 ) {

		const item = ( local[ i ]?.order ?? -1 ) > ( broad[ j ]?.order ?? -1 ) ? local[ i -- ] : broad[ j -- ];
		const { a, b, c, ax, ay, abX, abY, acX, acY, cross, minX, maxX, minY, maxY } = item;
		if ( u < minX || u > maxX || v < minY || v > maxY ) continue;
		const dx = u - ax, dy = v - ay;
		const wb = ( dx * acY - dy * acX ) / cross;
		const wc = ( abX * dy - abY * dx ) / cross;
		const wa = 1 - wb - wc;
		if ( Math.min( wa, wb, wc ) < -1e-7 ) continue;
		const x = wa * a[ target ] + wb * b[ target ] + wc * c[ target ];
		const y = wa * a[ target + 1 ] + wb * b[ target + 1 ] + wc * c[ target + 1 ];
		const value = accept( x, y );
		if ( value ) return value;

	}

}

// Use the same triangles and overlap order as the render pass.
export function sampleUVWarp( warp, u, v, output ) {

	const index = outputCache.get( warp ) ?? prepare( warp, 0, outputCache );
	return find( index, u, v, 2, ( x, y ) => output.set( x, y ).clampScalar( 0, 1 ) );

}

// A source point can occur more than once when the output mesh folds or repeats.
export function testUVWarpOutput( warp, u, v, accept ) {

	const index = sourceCache.get( warp ) ?? prepare( warp, 2, sourceCache );
	const outputIndex = outputCache.get( warp ) ?? prepare( warp, 0, outputCache );
	return find( index, u, v, 0, ( x, y ) => {

		if ( x < 0 || x > 1 || y < 0 || y > 1 || ! accept( x, y ) ) return false;
		// Folded cells covered by a later triangle are hidden in the output.
		const source = find( outputIndex, x, y, 2, ( fromU, fromV ) => ( { u: fromU, v: fromV } ) );
		return source && Math.abs( source.u - u ) <= 1e-7 && Math.abs( source.v - v ) <= 1e-7;

	} ) === true;

}
