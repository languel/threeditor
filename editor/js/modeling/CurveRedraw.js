import { closestPointOnSegment, interpolatePoint, segmentCount } from './Contour.js';

// Drawing over a curve to replace that stretch, for the Pencil in the 3D view
// and in the Curve Editor. Everything here is in screen pixels. A place on a
// curve is a number: 2.5 is halfway from its point 2 to its point 3.

const JOIN = 24; // a stroke that starts or ends this near the curve meets it

export function nearestPlace( line, closed, pixel ) {

	let place = 0, distance = Infinity;
	for ( let i = 0, count = segmentCount( line, closed ); i < count; i ++ ) {

		const from = line[ i ], to = line[ ( i + 1 ) % line.length ];
		if ( ! from || ! to ) continue;
		const near = closestPointOnSegment( pixel, from, to );
		if ( near.distance < distance ) ( { distance } = near ), place = i + near.fraction;

	}
	return { place, distance };

}

export function pointAt( line, closed, place ) {

	const count = segmentCount( line, closed );
	if ( closed ) place = ( place % count + count ) % count;
	const index = Math.min( Math.floor( place ), count - 1 );
	return interpolatePoint( line[ index ], line[ ( index + 1 ) % line.length ], place - index );

}

// How far along a drawn line each of its points is, from 0 to 1.
export function strokeFractions( points ) {

	const lengths = [ 0 ];
	for ( let i = 1; i < points.length; i ++ ) lengths.push( lengths[ i - 1 ] + Math.hypot( ...points[ i ].map( ( value, axis ) => value - points[ i - 1 ][ axis ] ) ) );
	return lengths.map( length => length / ( lengths.at( - 1 ) || 1 ) );

}

// Bend the ends of a drawn line so that they meet the points given, and leave
// the rest of it as drawn. An end without a point, or too far from it, stays.
export function meetEnds( points, start, end ) {

	const total = points.slice( 1 ).reduce( ( sum, point, i ) => sum + Math.hypot( ...point.map( ( value, axis ) => value - points[ i ][ axis ] ) ), 0 );
	const fractions = strokeFractions( points );
	const bends = [ [ start, points[ 0 ], fraction => fraction ], [ end, points.at( - 1 ), fraction => 1 - fraction ] ].flatMap( ( [ target, own, along ] ) => {

		const by = target?.map( ( value, axis ) => value - own[ axis ] ), size = by ? Math.hypot( ...by ) : Infinity;
		return size > 0 && size <= JOIN ? [ { by, along, reach: Math.min( total / 2, Math.max( JOIN, size * 3 ) ) || 1 } ] : [];

	} );
	return points.map( ( point, i ) => bends.reduce( ( point, { by, along, reach } ) => {

		const t = Math.min( 1, along( fractions[ i ] ) * total / reach ), weight = 1 - t * t * ( 3 - 2 * t );
		return point.map( ( value, axis ) => value + by[ axis ] * weight );

	}, point ) );

}

// The stretch of a curve that a drawn line replaces: from the place nearest its
// start to the place nearest its end, never more. Past the end of an open curve
// the line makes it longer. drawn comes back in the curve's direction, and on a
// closed curve to can pass the last point.
export function redrawStretch( line, closed, drawn ) {

	const count = segmentCount( line, closed ), backward = drawn.slice().reverse();
	const first = nearestPlace( line, closed, drawn[ 0 ] ), last = nearestPlace( line, closed, drawn.at( - 1 ) );
	let from = first.place, to = last.place, reversed = to < from;
	if ( closed ) {

		// The stroke can go around either way. Take the way it stays closest to.
		const ahead = ( ( to - from ) % count + count ) % count, turn = count - ahead, near = count * .1, tries = [ [ from, ahead, drawn ], [ to, turn, backward ] ];
		if ( ahead < near ) tries.push( [ from, count, drawn ] );
		if ( turn < near ) tries.push( [ to, count, backward ] );
		const cost = ( [ start, length, points ] ) => {

			const fractions = strokeFractions( points );
			return points.reduce( ( sum, point, i ) => {

				const other = pointAt( line, closed, start + length * fractions[ i ] );
				return sum + Math.hypot( point[ 0 ] - other[ 0 ], point[ 1 ] - other[ 1 ] );

			}, 0 );

		};
		const [ start, length, points ] = tries.map( item => [ cost( item ), item ] ).sort( ( a, b ) => a[ 0 ] - b[ 0 ] )[ 0 ][ 1 ];
		[ from, to, reversed ] = [ start, start + length, points === backward ];

	} else if ( to - from === 0 && ( from === 0 || from === count ) ) {

		// Beyond an end: the side of the stroke nearer the curve joins it.
		reversed = ( from === 0 ) === ( first.distance < last.distance );

	} else if ( reversed ) [ from, to ] = [ to, from ];
	const points = reversed ? backward : drawn, open = place => ! closed && ( place === 0 || place === count );
	return { from, to, drawn: meetEnds( points, open( from ) ? undefined : pointAt( line, closed, from ), open( to ) ? undefined : pointAt( line, closed, to ) ) };

}

// Put new points in place of a stretch. Points beside it stay as they are.
export function spliceStretch( points, closed, { from, to }, added ) {

	const count = points.length;
	if ( ! closed ) return [ ...points.filter( ( _, i ) => i < from - 1e-6 ), ...added, ...points.filter( ( _, i ) => i > to + 1e-6 ) ];
	const kept = [];
	for ( let i = Math.floor( to + 1e-6 ) + 1; i < from + count - 1e-6; i ++ ) kept.push( points[ i % count ] );
	return [ ...( kept.length ? added : added.slice( 0, - 1 ) ), ...kept ]; // a full turn ends where it began

}
