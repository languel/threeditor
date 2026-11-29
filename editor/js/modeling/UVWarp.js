const maxVertices = 65536;
const maxFileSize = 8 * 1024 * 1024;

export function validateUVWarp( warp ) {

	const { name, width, height, wrap = false, sourceAspect = 0, outputAspect = 0, vertices } = warp ?? {};
	if ( ! Number.isInteger( width ) || ! Number.isInteger( height ) || width < 2 || height < 2 ||
		width * height > maxVertices || ( wrap && width < 3 ) || typeof wrap !== 'boolean' ||
		! Array.isArray( vertices ) || vertices.length !== width * height ) {

		throw new Error( 'A calibration needs a grid with at least two rows and columns and up to 65,536 vertices.' );

	}
	if ( ! Number.isFinite( sourceAspect ) || ( sourceAspect !== 0 && ( sourceAspect < 1 / 16 || sourceAspect > 16 ) ) ) {

		throw new Error( 'Camera source aspect must be 0 (follow output), or between 1:16 and 16:1.' );

	}
	if ( ! Number.isFinite( outputAspect ) || outputAspect < 0 ) throw new Error( 'Output aspect must be 0 (follow source) or positive.' );
	const grid = vertices.map( vertex => {

		if ( ! Array.isArray( vertex ) || vertex.length !== 5 ||
			! vertex.every( value => Number.isFinite( value ) && Math.abs( value ) <= 1e6 ) ) {

			throw new Error( 'Each vertex needs five finite values: output U, output V, source U, source V, gain.' );

		}
		return [ ...vertex ];

	} );
	return { name: typeof name === 'string' && name.trim() ? name.trim().slice( 0, 128 ) : 'UV Calibration', width, height, wrap, sourceAspect, outputAspect, vertices: grid };

}

function bourkeGrid( type, width, height, count, vertexAt, aspect, name, sourceAspect ) {

	if ( ! Number.isFinite( aspect ) || aspect <= 0 ) throw new Error( 'Enter the positive output aspect ratio used to make the warp mesh.' );
	if ( ( type !== 1 && type !== 2 ) || ! Number.isInteger( width ) || ! Number.isInteger( height ) ||
		width < 2 || height < 2 || width * height > maxVertices || count !== width * height ) {

		throw new Error( 'Invalid Bourke warp mesh. Expected a type of 1 or 2, dimensions, and five values per vertex.' );

	}
	const vertices = Array.from( { length: count }, ( _, index ) => {

		const [ x, y, u, v, gain ] = vertexAt( index );
		return [ .5 + .5 * x / aspect, .5 + .5 * y, u, v, gain ];

	} );
	return validateUVWarp( { name, width, height, wrap: type === 1, sourceAspect, outputAspect: aspect, vertices } );

}

export function parseBourkeUVWarp( source, aspect, name, sourceAspect ) {

	if ( typeof source === 'string' ) {

		if ( source.length > maxFileSize ) throw new Error( 'The warp mesh must be under 8 MB.' );
		const values = source.replaceAll( /#[^\r\n]*/g, '' ).trim().split( /\s+/ );
		const [ type, width, height ] = values.slice( 0, 3 ).map( Number );
		return bourkeGrid( type, width, height, ( values.length - 3 ) / 5,
			index => values.slice( 3 + index * 5, 8 + index * 5 ).map( Number ), aspect, name, sourceAspect );

	}
	if ( source.byteLength > maxFileSize ) throw new Error( 'The warp mesh must be under 8 MB.' );
	const view = new DataView( source );
	if ( view.byteLength >= 6 && ( view.getUint8( 0 ) === 0 || view.getUint8( 1 ) === 0 ) ) {

		// The 16-bit mesh type identifies which byte order the file uses.
		const little = view.getUint16( 0, true ) <= 2;
		const type = view.getUint16( 0, little );
		const width = view.getUint16( 2, little ), height = view.getUint16( 4, little );
		return bourkeGrid( type, width, height, ( view.byteLength - 6 ) / 20,
			index => Array.from( { length: 5 }, ( _, component ) => view.getFloat32( 6 + index * 20 + component * 4, little ) ),
			aspect, name, sourceAspect );

	}
	return parseBourkeUVWarp( new TextDecoder().decode( source ), aspect, name, sourceAspect );

}

export function resolveUVWarp( scene, id ) {

	const registry = scene?.userData.uvWarps;
	return id && registry && Object.hasOwn( registry, id ) ? registry[ id ] : undefined;

}

export function forEachUVWarpTriangle( warp, visit, width = 1, height = 1 ) {

	const vertices = warp.vertices.map( ( [ x, y, u, v, gain ] ) =>
		u >= 0 && u <= 1 && v >= 0 && v <= 1 && gain >= 0 && gain <= 1 ? [ x * width, y * height, u, v, gain ] : null );
	const triangle = ( a, b, c ) => { if ( a && b && c ) visit( a, b, c ); };
	const columns = warp.wrap ? warp.width : warp.width - 1;
	for ( let row = 0; row < warp.height - 1; row ++ ) {

		for ( let column = 0; column < columns; column ++ ) {

			const left = row * warp.width + column;
			const right = row * warp.width + ( column + 1 ) % warp.width;
			const a = vertices[ left ], b = vertices[ right ];
			const c = vertices[ left + warp.width ], d = vertices[ right + warp.width ];
			// Pick the diagonal that preserves a triangle when one corner is masked.
			if ( a && d ) {

				triangle( a, b, d );
				triangle( a, d, c );

			} else {

				triangle( a, b, c );
				triangle( b, d, c );

			}

		}

	}

}

export function rasterizeUVWarp( warp, width, height ) {

	const output = new Float32Array( width * height * 4 );

	function triangle( a, b, c ) {

		const abX = b[ 0 ] - a[ 0 ], abY = b[ 1 ] - a[ 1 ];
		const acX = c[ 0 ] - a[ 0 ], acY = c[ 1 ] - a[ 1 ];
		const cross = abX * acY - abY * acX;
		if ( Math.abs( cross ) < 1e-8 ) return;
		const minX = Math.max( 0, Math.ceil( Math.min( a[ 0 ], b[ 0 ], c[ 0 ] ) - .5 ) );
		const maxX = Math.min( width - 1, Math.floor( Math.max( a[ 0 ], b[ 0 ], c[ 0 ] ) - .5 ) );
		const minY = Math.max( 0, Math.ceil( Math.min( a[ 1 ], b[ 1 ], c[ 1 ] ) - .5 ) );
		const maxY = Math.min( height - 1, Math.floor( Math.max( a[ 1 ], b[ 1 ], c[ 1 ] ) - .5 ) );
		for ( let y = minY; y <= maxY; y ++ ) {

			const dy = y + .5 - a[ 1 ];
			for ( let x = minX; x <= maxX; x ++ ) {

				const dx = x + .5 - a[ 0 ];
				const wb = ( dx * acY - dy * acX ) / cross;
				const wc = ( abX * dy - abY * dx ) / cross;
				const wa = 1 - wb - wc;
				if ( Math.min( wa, wb, wc ) < -1e-7 ) continue;
				const pixel = ( y * width + x ) * 4;
				output[ pixel ] = wa * a[ 2 ] + wb * b[ 2 ] + wc * c[ 2 ];
				output[ pixel + 1 ] = wa * a[ 3 ] + wb * b[ 3 ] + wc * c[ 3 ];
				output[ pixel + 2 ] = wa * a[ 4 ] + wb * b[ 4 ] + wc * c[ 4 ];
				output[ pixel + 3 ] = 1;

			}

		}

	}

	forEachUVWarpTriangle( warp, triangle, width, height );
	return output;

}
