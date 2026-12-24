// Sculpting with distance functions, for the forms that a lathe cannot turn: faces, hands, shoes, padded shapes.
// A form is a function ( x, y, z ) => distance to its surface in metres, negative inside. mesh() turns one into a
// smooth BufferGeometry with naive surface nets. No canvas or renderer is needed, so forms also build in Node.

import { BufferAttribute, BufferGeometry } from 'three';

export const sphere = ( cx, cy, cz, r ) => ( x, y, z ) => Math.hypot( x - cx, y - cy, z - cz ) - r;

export const ellipsoid = ( cx, cy, cz, rx, ry, rz ) => ( x, y, z ) => {

	const px = ( x - cx ) / rx, py = ( y - cy ) / ry, pz = ( z - cz ) / rz;
	const k = Math.hypot( px, py, pz );
	if ( k < 1e-6 ) return - Math.min( rx, ry, rz );
	return k * ( k - 1 ) / Math.hypot( px / rx, py / ry, pz / rz );

};

// A round bar from a to b whose radius goes from ra to rb.
export const bar = ( a, b, ra, rb = ra ) => {

	const dx = b[ 0 ] - a[ 0 ], dy = b[ 1 ] - a[ 1 ], dz = b[ 2 ] - a[ 2 ], l2 = dx * dx + dy * dy + dz * dz;
	return ( x, y, z ) => {

		const px = x - a[ 0 ], py = y - a[ 1 ], pz = z - a[ 2 ];
		const t = Math.min( 1, Math.max( 0, ( px * dx + py * dy + pz * dz ) / l2 ) );
		return Math.hypot( px - dx * t, py - dy * t, pz - dz * t ) - ( ra + ( rb - ra ) * t );

	};

};

// Joined with a fillet of about k metres.
export const smoothMin = ( a, b, k ) => {

	const h = Math.max( k - Math.abs( a - b ), 0 ) / k;
	return Math.min( a, b ) - h * h * k / 4;

};
export const join = ( k, ...forms ) => ( x, y, z ) => {

	let d = forms[ 0 ]( x, y, z );
	for ( let i = 1; i < forms.length; i ++ ) d = smoothMin( d, forms[ i ]( x, y, z ), k );
	return d;

};
export const carve = ( k, form, ...tools ) => ( x, y, z ) => {

	let d = form( x, y, z );
	for ( const tool of tools ) d = - smoothMin( - d, tool( x, y, z ), k );
	return d;

};
// The same form on both sides of the body.
export const mirror = form => ( x, y, z ) => form( Math.abs( x ), y, z );

// bounds: [ x0, y0, z0, x1, y1, z1 ], cell: edge of a grid cell in metres.
export function mesh( form, bounds, cell ) {

	const [ x0, y0, z0, x1, y1, z1 ] = bounds;
	const nx = Math.ceil( ( x1 - x0 ) / cell ) + 1, ny = Math.ceil( ( y1 - y0 ) / cell ) + 1, nz = Math.ceil( ( z1 - z0 ) / cell ) + 1;
	const field = new Float32Array( nx * ny * nz ).fill( 1 ), at = ( i, j, k ) => i + nx * ( j + ny * k );
	// Whole blocks far from the surface are settled by one sample at their middle.
	const B = 6, reach = Math.sqrt( 3 ) * ( B / 2 + 1 ) * cell * 1.6;
	for ( let k0 = 0; k0 < nz; k0 += B ) for ( let j0 = 0; j0 < ny; j0 += B ) for ( let i0 = 0; i0 < nx; i0 += B ) {

		const middle = form( x0 + ( i0 + B / 2 ) * cell, y0 + ( j0 + B / 2 ) * cell, z0 + ( k0 + B / 2 ) * cell );
		const far = Math.abs( middle ) > reach;
		for ( let k = k0; k < Math.min( nz, k0 + B ); k ++ ) for ( let j = j0; j < Math.min( ny, j0 + B ); j ++ ) for ( let i = i0; i < Math.min( nx, i0 + B ); i ++ )
			field[ at( i, j, k ) ] = far ? middle : form( x0 + i * cell, y0 + j * cell, z0 + k * cell );

	}
	const index = new Int32Array( nx * ny * nz ).fill( - 1 ), positions = [], faces = [];
	const corner = new Float32Array( 8 );
	for ( let k = 0; k < nz - 1; k ++ ) for ( let j = 0; j < ny - 1; j ++ ) for ( let i = 0; i < nx - 1; i ++ ) {

		let mask = 0;
		for ( let c = 0; c < 8; c ++ ) {

			corner[ c ] = field[ at( i + ( c & 1 ), j + ( c >> 1 & 1 ), k + ( c >> 2 ) ) ];
			if ( corner[ c ] < 0 ) mask |= 1 << c;

		}
		if ( mask === 0 || mask === 255 ) continue;
		let sx = 0, sy = 0, sz = 0, n = 0;
		for ( let c = 0; c < 8; c ++ ) for ( let axis = 0; axis < 3; axis ++ ) {

			if ( c >> axis & 1 ) continue;
			const d = c | 1 << axis, a = corner[ c ], b = corner[ d ];
			if ( a < 0 === b < 0 ) continue;
			const t = a / ( a - b );
			sx += ( c & 1 ) + ( axis === 0 ? t : 0 );
			sy += ( c >> 1 & 1 ) + ( axis === 1 ? t : 0 );
			sz += ( c >> 2 ) + ( axis === 2 ? t : 0 );
			n ++;

		}
		index[ at( i, j, k ) ] = positions.length / 3;
		positions.push( x0 + ( i + sx / n ) * cell, y0 + ( j + sy / n ) * cell, z0 + ( k + sz / n ) * cell );

	}
	const quad = ( a, b, c, d, flip ) => flip ? faces.push( a, c, b, a, d, c ) : faces.push( a, b, c, a, c, d );
	for ( let k = 1; k < nz - 1; k ++ ) for ( let j = 1; j < ny - 1; j ++ ) for ( let i = 1; i < nx - 1; i ++ ) {

		const inside = field[ at( i, j, k ) ] < 0;
		if ( inside !== field[ at( i + 1, j, k ) ] < 0 )
			quad( index[ at( i, j - 1, k - 1 ) ], index[ at( i, j, k - 1 ) ], index[ at( i, j, k ) ], index[ at( i, j - 1, k ) ], ! inside );
		if ( inside !== field[ at( i, j + 1, k ) ] < 0 )
			quad( index[ at( i - 1, j, k - 1 ) ], index[ at( i - 1, j, k ) ], index[ at( i, j, k ) ], index[ at( i, j, k - 1 ) ], ! inside );
		if ( inside !== field[ at( i, j, k + 1 ) ] < 0 )
			quad( index[ at( i - 1, j - 1, k ) ], index[ at( i, j - 1, k ) ], index[ at( i, j, k ) ], index[ at( i - 1, j, k ) ], ! inside );

	}
	// Settle each vertex on the true surface and take the normal from the form itself: smoother than the grid.
	const count = positions.length / 3, position = new Float32Array( positions ), normal = new Float32Array( count * 3 ), e = cell * .35;
	for ( let v = 0; v < count; v ++ ) {

		let x = position[ v * 3 ], y = position[ v * 3 + 1 ], z = position[ v * 3 + 2 ], gx, gy, gz;
		for ( let pass = 0; pass < 2; pass ++ ) {

			gx = form( x + e, y, z ) - form( x - e, y, z );
			gy = form( x, y + e, z ) - form( x, y - e, z );
			gz = form( x, y, z + e ) - form( x, y, z - e );
			const l = Math.hypot( gx, gy, gz ) || 1;
			gx /= l; gy /= l; gz /= l;
			if ( pass ) break;
			const d = Math.max( - cell, Math.min( cell, form( x, y, z ) ) ) * .8;
			x -= gx * d; y -= gy * d; z -= gz * d;

		}
		position.set( [ x, y, z ], v * 3 );
		normal.set( [ gx, gy, gz ], v * 3 );

	}
	const geometry = new BufferGeometry();
	geometry.setAttribute( 'position', new BufferAttribute( position, 3 ) );
	geometry.setAttribute( 'normal', new BufferAttribute( normal, 3 ) );
	geometry.setIndex( faces );
	return geometry;

}
