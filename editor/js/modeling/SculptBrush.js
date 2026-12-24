import { contourClosed, contourEdgeCount } from './Contour.js';

// Screen-space falloff and topology-aware smoothing adapted from the ThreeGrease and AMS brushes.
export const meshBrushes = [
	[ 'grab', 'Grab', 'sculptGrab' ], [ 'push', 'Push', 'sculptPush' ], [ 'smooth', 'Smooth', 'sculptSmooth' ],
	[ 'relax', 'Relax', 'sculptRelax' ], [ 'pinch', 'Pinch', 'sculptPinch' ], [ 'twist', 'Twist', 'sculptTwist' ]
];

// Curves (paths and shapes) also take brushes that change the point count; Pencil strokes add their brush attributes.
export const curveBrushes = [
	...meshBrushes, [ 'jitter', 'Jitter', 'sculptJitter' ], [ 'simplify', 'Simplify', 'sculptSimplify' ], [ 'resample', 'Resample', 'sculptResample' ]
];

export const strokeBrushes = [
	...curveBrushes, [ 'thickness', 'Stroke thickness', 'brushWidth' ], [ 'opacity', 'Stroke opacity', 'opacity' ]
];

// Cmd (or Ctrl, Blender's invert key) gives a brush's opposite: another brush where there is a natural pair
// (as in ArtistModelStudio), otherwise the same brush run backwards (as in Blender: Pinch magnifies). Shift
// smooths, as in Blender. Option is left for orbiting (Emulate 3 Button Mouse).
export const SCULPT_OPPOSITE = { simplify: 'resample', resample: 'simplify', smooth: 'jitter', jitter: 'smooth', relax: 'pinch' };
const SCULPT_REVERSES = new Set( [ 'pinch', 'twist', 'thickness', 'opacity' ] );

export function sculptModifiers( brush, event ) {

	if ( event.shiftKey ) return { tool: 'smooth', invert: 1 };
	if ( ! ( event.metaKey || event.ctrlKey ) ) return { tool: brush, invert: 1 };
	if ( SCULPT_OPPOSITE[ brush ] ) return { tool: SCULPT_OPPOSITE[ brush ], invert: 1 };
	return { tool: brush, invert: SCULPT_REVERSES.has( brush ) ? - 1 : 1 };

}

// What Cmd does to a brush, for tooltips.
export function sculptOppositeLabel( brush ) {

	if ( SCULPT_OPPOSITE[ brush ] ) return SCULPT_OPPOSITE[ brush ][ 0 ].toUpperCase() + SCULPT_OPPOSITE[ brush ].slice( 1 );
	return { pinch: 'Inflate', twist: 'twist back', thickness: 'thin', opacity: 'fade' }[ brush ] || '';

}

export function brushWeight( pixel, cursor, radius, strength ) {

	if ( ! pixel ) return 0;
	const t = Math.max( 0, 1 - Math.hypot( cursor[ 0 ] - pixel[ 0 ], cursor[ 1 ] - pixel[ 1 ] ) / radius );
	return strength * t * t * ( 3 - 2 * t );

}

// How far a brush moves a point, in pixels, for the brushes that move points on their own (all but Smooth and
// Relax). The 3D view, outlines and animation curves share it. step is the pointer's movement; invert is -1 for
// a brush that Cmd runs backwards.
export function brushOffset( tool, pixel, cursor, step, weight, radius, invert = 1 ) {

	if ( tool === 'pinch' ) return cursor.map( ( value, axis ) => ( value - pixel[ axis ] ) * weight * invert * .18 );
	if ( tool === 'jitter' ) return [ 0, 0 ].map( () => ( Math.random() - .5 ) * radius * .12 * weight );
	if ( tool === 'twist' ) {

		const angle = invert * weight * .035 * ( Math.hypot( ...step ) + 2 );
		const x = pixel[ 0 ] - cursor[ 0 ], y = pixel[ 1 ] - cursor[ 1 ];
		return [ x * ( Math.cos( angle ) - 1 ) - y * Math.sin( angle ), y * ( Math.cos( angle ) - 1 ) + x * Math.sin( angle ) ];

	}
	return step.map( value => value * weight );

}

// Ramer–Douglas–Peucker over indices, by screen distance.
function rdp( indices, pixels, tolerance ) {

	if ( indices.length < 3 ) return indices;
	const a = pixels[ indices[ 0 ] ], b = pixels[ indices.at( - 1 ) ];
	const length = Math.hypot( b[ 0 ] - a[ 0 ], b[ 1 ] - a[ 1 ] );
	let far = 0, at = 0;
	for ( let i = 1; i < indices.length - 1; i ++ ) {

		const p = pixels[ indices[ i ] ];
		const distance = length < 1e-9 ? Math.hypot( p[ 0 ] - a[ 0 ], p[ 1 ] - a[ 1 ] ) :
			Math.abs( ( b[ 1 ] - a[ 1 ] ) * p[ 0 ] - ( b[ 0 ] - a[ 0 ] ) * p[ 1 ] + b[ 0 ] * a[ 1 ] - b[ 1 ] * a[ 0 ] ) / length;
		if ( distance > far ) { far = distance; at = i; }

	}
	if ( far <= tolerance ) return [ indices[ 0 ], indices.at( - 1 ) ];
	return [ ...rdp( indices.slice( 0, at + 1 ), pixels, tolerance ).slice( 0, - 1 ), ...rdp( indices.slice( at ), pixels, tolerance ) ];

}

// Where a reshaped stroke's points come from: { index, fraction } is the point that far from point index
// toward the next one. Points and their per-point brush samples (thickness, opacity) follow the same list.
//
// Simplify: fewer points under the brush, same shape. Where the brush is strong, runs of points are reduced
// with Ramer–Douglas–Peucker; the tolerance (in pixels) grows with the strength. Points without a pixel (behind
// the camera) and the ends of an open stroke are kept. near( index ) can say which points the brush is on.
export function simplifyStations( pixels, cursor, radius, strength, closed, near = index => brushWeight( pixels[ index ], cursor, radius, 1 ) >= .25 ) {

	const tolerance = radius * .12 * strength;
	const stations = [];
	let run = [];
	const flush = () => {

		if ( run.length ) stations.push( ...( run.length > 2 ? rdp( run, pixels, tolerance ) : run ) );
		run = [];

	};
	pixels.forEach( ( pixel, index ) => {

		const keep = ! pixel || ! closed && ( index === 0 || index === pixels.length - 1 ) || ! near( index );
		if ( keep ) { flush(); stations.push( index ); } else run.push( index );

	} );
	flush();
	const unique = stations.filter( ( index, i ) => index !== stations[ i - 1 ] );
	return unique.length >= 2 && unique.length < pixels.length ? unique.map( index => ( { index, fraction: 0 } ) ) : null;

}

// Resample: more, evenly spaced points under the brush. The spacing eases from radius / density at the
// center to the stroke's own spacing at the brush edge.
export function resampleStations( pixels, cursor, radius, strength, closed, density = 8 ) {

	const stations = [], count = pixels.length, segments = closed ? count : count - 1;
	let added = 0;
	for ( let index = 0; index < count; index ++ ) {

		stations.push( { index, fraction: 0 } );
		if ( index >= segments ) break;
		const a = pixels[ index ], b = pixels[ ( index + 1 ) % count ];
		if ( ! a || ! b ) continue;
		const length = Math.hypot( b[ 0 ] - a[ 0 ], b[ 1 ] - a[ 1 ] );
		const weight = brushWeight( [ ( a[ 0 ] + b[ 0 ] ) / 2, ( a[ 1 ] + b[ 1 ] ) / 2 ], cursor, radius, strength );
		if ( weight <= 0 ) continue;
		const target = length + ( radius / density - length ) * Math.min( 1, weight * 2 );
		const splits = Math.min( 24, Math.ceil( length / Math.max( 2, target ) - .2 ) );
		for ( let k = 1; k < splits; k ++ ) stations.push( { index, fraction: k / splits } );
		added += Math.max( 0, splits - 1 );

	}
	return added ? stations : null;

}

const mix = ( a, b, t ) => Array.isArray( a ) ? a.map( ( value, i ) => value + ( b[ i ] - value ) * t ) : a + ( b - a ) * t;

// Points (and samples, if given) at the stations.
// A point on the centripetal Catmull-Rom spline three.js draws for smooth outlines (CatmullRomCurve3,
// as in ModelGeometry.outlinePoints): segment index at fraction u, so new points sit on the drawn curve.
export function curvePoint( points, index, u, closed ) {

	const n = points.length;
	const get = i => {

		if ( closed ) return points[ ( ( i % n ) + n ) % n ];
		if ( i < 0 ) return points[ 0 ].map( ( value, axis ) => 2 * value - points[ 1 ][ axis ] );
		if ( i >= n ) return points[ n - 1 ].map( ( value, axis ) => 2 * value - points[ n - 2 ][ axis ] );
		return points[ i ];

	};
	const p0 = get( index - 1 ), p1 = get( index ), p2 = get( index + 1 ), p3 = get( index + 2 );
	const span = ( a, b ) => Math.pow( a.reduce( ( sum, value, axis ) => sum + ( value - b[ axis ] ) ** 2, 0 ), .25 );
	let dt0 = span( p0, p1 ), dt1 = span( p1, p2 ), dt2 = span( p2, p3 );
	if ( dt1 < 1e-4 ) dt1 = 1;
	if ( dt0 < 1e-4 ) dt0 = dt1;
	if ( dt2 < 1e-4 ) dt2 = dt1;
	return p1.map( ( x1, axis ) => {

		const x0 = p0[ axis ], x2 = p2[ axis ], x3 = p3[ axis ];
		const t1 = ( ( x1 - x0 ) / dt0 - ( x2 - x0 ) / ( dt0 + dt1 ) + ( x2 - x1 ) / dt1 ) * dt1;
		const t2 = ( ( x2 - x1 ) / dt1 - ( x3 - x1 ) / ( dt1 + dt2 ) + ( x3 - x2 ) / dt2 ) * dt1;
		const c2 = - 3 * x1 + 3 * x2 - 2 * t1 - t2, c3 = 2 * x1 - 2 * x2 + t1 + t2;
		return x1 + t1 * u + c2 * u * u + c3 * u * u * u;

	} );

}

// curve: { closed } to place new points on the smooth curve rather than the straight segment.
export function atStations( points, stations, samples, curve = null ) {

	const at = ( list, { index, fraction }, blend ) => {

		const a = list[ index ];
		if ( ! fraction ) return blend ? { ...a } : a.slice();
		const b = list[ ( index + 1 ) % list.length ];
		if ( blend ) return blend( a, b, fraction );
		return curve && list.length > 2 ? curvePoint( list, index, fraction, curve.closed ) : mix( a, b, fraction );

	};
	const blendSample = ( a, b, t ) => ( { ...a, radius: mix( a.radius, b.radius, t ), opacity: mix( a.opacity ?? 1, b.opacity ?? 1, t ) } );
	return {
		points: stations.map( station => at( points, station ) ),
		samples: samples && stations.map( station => at( samples, station, blendSample ) )
	};

}

export function sculptPoints( points, pixels, cursor, radius, strength, { tool, move, neighbors, normals } ) {

	return points.map( ( point, index ) => {

		const pixel = pixels[ index ];
		if ( ! pixel ) return point;
		const t = Math.max( 0, 1 - Math.hypot( cursor[ 0 ] - pixel[ 0 ], cursor[ 1 ] - pixel[ 1 ] ) / radius );
		const weight = strength * t * t * ( 3 - 2 * t );
		if ( ! weight ) return point;
		if ( move ) return move( point, pixel, weight );
		const adjacent = neighbors[ index ];
		if ( adjacent.size < 2 ) return point;
		const delta = [ 0, 0, 0 ];
		for ( const neighbor of adjacent ) points[ neighbor ].forEach( ( value, axis ) => { delta[ axis ] += ( value - point[ axis ] ) / adjacent.size; } );
		if ( tool === 'relax' ) {

			const normal = normals?.[ index ];
			if ( normal?.lengthSq() ) {

				const alongNormal = normal.toArray().reduce( ( dot, value, axis ) => dot + value * delta[ axis ], 0 );
				normal.toArray().forEach( ( value, axis ) => { delta[ axis ] -= alongNormal * value; } );

			} else if ( adjacent.size === 2 ) {

				const [ a, b ] = [ ...adjacent ].map( index => points[ index ] );
				const chord = b.map( ( value, axis ) => value - a[ axis ] );
				const scale = chord.reduce( ( dot, value, axis ) => dot + value * delta[ axis ], 0 ) / ( Math.hypot( ...chord ) ** 2 || 1 );
				chord.forEach( ( value, axis ) => { delta[ axis ] = value * scale; } );

			}

		}
		return point.map( ( value, axis ) => value + delta[ axis ] * weight );

	} );

}

export function sculptNeighbors( data, geometry ) {

	const neighbors = data.points.map( () => new Set() );
	function link( a, b ) {

		if ( a === b || ! neighbors[ a ] || ! neighbors[ b ] ) return;
		neighbors[ a ].add( b );
		neighbors[ b ].add( a );

	}
	if ( data.faces ) {

		for ( const face of data.faces ) face.forEach( ( index, i ) => link( index, face[ ( i + 1 ) % face.length ] ) );

	} else if ( ! data.vertices ) {

		for ( let i = 0, count = contourEdgeCount( data.points, contourClosed( data ) ); i < count; i ++ ) link( i, ( i + 1 ) % data.points.length );

	} else {

		const welded = [];
		data.vertices.forEach( ( vertices, index ) => vertices.forEach( vertex => { welded[ vertex ] = index; } ) );
		const index = geometry.index;
		const vertex = i => welded[ index ? index.getX( i ) : i ];
		for ( let i = 0; i + 2 < ( index?.count ?? welded.length ); i += 3 ) {

			link( vertex( i ), vertex( i + 1 ) );
			link( vertex( i + 1 ), vertex( i + 2 ) );
			link( vertex( i + 2 ), vertex( i ) );

		}

	}
	return neighbors;

}
