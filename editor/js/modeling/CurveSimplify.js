import { closestPointOnSegment } from './Contour.js';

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

// Simplify for curves drawn smooth. Points go one at a time, the least needed first, while the smooth curve
// through the others stays within tolerance (in pixels) of the original. Comparing the drawn curves, rather
// than the straight lines between points, keeps bends round and the direction of the curve at each point.

const SAMPLES = 8;

// The curve to stay close to, and where each point is on it. smooth: the line's points are drawn as a smooth curve.
export function curveOrigin( line, closed, smooth ) {

	if ( ! smooth || line.length < 3 ) return { path: line, at: line.map( ( _, i ) => i ) };
	const path = [], count = closed ? line.length : line.length - 1;
	for ( let i = 0; i < count; i ++ ) for ( let k = 0; k < SAMPLES; k ++ ) path.push( curvePoint( line, i, k / SAMPLES, closed ) );
	if ( ! closed ) path.push( line.at( - 1 ) );
	return { path, at: line.map( ( _, i ) => i * SAMPLES ) };

}

// Infinity as soon as a point is out of reach.
function farthest( points, path, reach ) {

	let far = 0;
	for ( const point of points ) {

		let nearest = Infinity;
		for ( let i = 1; i < path.length; i ++ ) nearest = Math.min( nearest, closestPointOnSegment( point, path[ i - 1 ], path[ i ] ).distance );
		if ( nearest > reach ) return Infinity;
		far = Math.max( far, nearest );

	}
	return far;

}

// The indices of the points to keep. removable( index ) limits which can go; open ends always stay.
export function simplifyCurve( line, { tolerance, closed = false, origin = curveOrigin( line, closed, false ), removable = () => true } ) {

	const count = line.length, { path, at } = origin;
	const next = line.map( ( _, i ) => i + 1 < count ? i + 1 : closed ? 0 : - 1 ), previous = line.map( ( _, i ) => i || ! closed ? i - 1 : count - 1 );
	const reflect = ( a, b ) => a.map( ( value, axis ) => 2 * value - b[ axis ] );
	const original = ( from, to ) => at[ to ] > at[ from ] ? path.slice( at[ from ], at[ to ] + 1 ) : [ ...path.slice( at[ from ] ), ...path.slice( 0, at[ to ] + 1 ) ];
	// How far the curve from point b to c strays from the original, given the points around it.
	const stray = ( a, b, c, d ) => {

		const around = [ a < 0 ? reflect( line[ b ], line[ c ] ) : line[ a ], line[ b ], line[ c ], d < 0 ? reflect( line[ c ], line[ b ] ) : line[ d ] ];
		const samples = Math.max( 2, Math.min( SAMPLES, Math.ceil( Math.hypot( line[ c ][ 0 ] - line[ b ][ 0 ], line[ c ][ 1 ] - line[ b ][ 1 ] ) / 6 ) ) );
		const drawn = Array.from( { length: samples + 1 }, ( _, i ) => curvePoint( around, 1, i / samples, false ) ), wanted = original( b, c );
		return Math.max( farthest( wanted, drawn, tolerance ), farthest( drawn, wanted, tolerance ) );

	};
	const step = ( list, i ) => i < 0 ? - 1 : list[ i ];
	const costOf = i => {

		const b = previous[ i ], c = next[ i ];
		if ( b < 0 || c < 0 || ! removable( i ) ) return Infinity;
		const a = previous[ b ], d = next[ c ];
		return Math.max( stray( a, b, c, d ), a < 0 ? 0 : stray( step( previous, a ), a, b, c ), d < 0 ? 0 : stray( b, c, d, step( next, d ) ) );

	};
	const costs = line.map( ( _, i ) => costOf( i ) ), gone = new Set(), least = closed ? 4 : 2;
	while ( count - gone.size > least ) {

		let at = - 1, cost = tolerance;
		costs.forEach( ( value, i ) => { if ( value <= cost && ( at < 0 || value < cost ) ) { at = i; cost = value; } } );
		if ( at < 0 ) break;
		const before = previous[ at ], after = next[ at ];
		next[ before ] = after;
		previous[ after ] = before;
		costs[ at ] = Infinity;
		gone.add( at );
		for ( const [ list, start ] of [ [ previous, before ], [ next, after ] ] ) for ( let i = start, n = 0; n < 3 && i >= 0; n ++, i = list[ i ] ) costs[ i ] = costOf( i );

	}
	return line.map( ( _, i ) => i ).filter( i => ! gone.has( i ) );

}

// Whether drawing a line as a smooth curve would keep its shape, to within a pixel. A square's would not.
export function looksSmooth( line, closed ) {

	if ( line.length < 3 ) return false;
	return line.every( ( point, i ) => {

		if ( ! closed && i === line.length - 1 ) return true;
		const chord = [ point, line[ ( i + 1 ) % line.length ] ];
		return farthest( [ .25, .5, .75 ].map( u => curvePoint( line, i, u, closed ) ), chord, 1 ) <= 1;

	} );

}
