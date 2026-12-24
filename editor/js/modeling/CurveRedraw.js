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

// Every place where the curve comes near a pixel and goes away again. Curves
// that turn back or almost close have several.
function nearPlaces( line, closed, pixel ) {

	const count = segmentCount( line, closed );
	const near = Array.from( { length: count }, ( _, i ) => {

		const { fraction, distance } = closestPointOnSegment( pixel, line[ i ], line[ ( i + 1 ) % line.length ] );
		return { place: closed ? ( i + fraction ) % count : i + fraction, distance };

	} );
	const away = i => ( closed ? near[ ( i + count ) % count ] : near[ i ] )?.distance ?? Infinity;
	const places = near.filter( ( { distance }, i ) => distance < away( i - 1 ) && distance <= away( i + 1 ) );
	return places.length ? places : [ nearestPlace( line, closed, pixel ) ]; // the middle of a circle is near nothing more than the rest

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

// The stretch of a curve that a drawn line replaces: the one the line stays
// closest to from start to end. Being near another part of the curve is not
// enough, so a line drawn at one end of an almost closed curve doesn't jump to
// the other end. Past the end of an open curve the line makes it longer. drawn
// comes back in the curve's direction, and on a closed curve to can pass the
// last point. reversed tells that the line was drawn against that direction.
export function redrawStretch( line, closed, drawn ) {

	const count = segmentCount( line, closed ), backward = drawn.slice().reverse(), open = place => ! closed && ( place === 0 || place === count );
	const forwardAt = strokeFractions( drawn ), backwardAt = strokeFractions( backward );
	// Joining the curve from far away costs. Going past an open end doesn't.
	const reach = pixel => nearPlaces( line, closed, pixel ).map( ( { place, distance } ) => ( { place, distance, cost: open( place ) ? 0 : 3 * Math.max( 0, distance - JOIN / 2 ) } ) )
		.sort( ( a, b ) => a.cost - b.cost || a.distance - b.distance ).slice( 0, 8 );
	const starts = reach( drawn[ 0 ] ), ends = reach( drawn.at( - 1 ) ), near = Math.min( ...starts.map( start => start.distance ) );
	let best, lowest = Infinity;
	const consider = ( from, to, reversed, cost ) => {

		const points = reversed ? backward : drawn, fractions = reversed ? backwardAt : forwardAt;
		cost += points.reduce( ( sum, point, i ) => {

			const other = pointAt( line, closed, from + ( to - from ) * fractions[ i ] );
			return sum + Math.hypot( point[ 0 ] - other[ 0 ], point[ 1 ] - other[ 1 ] );

		}, 0 ) / points.length;
		if ( cost < lowest ) [ lowest, best ] = [ cost, { from, to, points, reversed } ];

	};
	for ( const start of starts ) for ( const end of ends ) {

		if ( start.distance > near + JOIN ) continue;
		const { place: a } = start, { place: b } = end, cost = start.cost + end.cost;
		if ( closed ) {

			// Either way around, or all of it.
			const ahead = ( ( b - a ) % count + count ) % count, turn = count - ahead;
			consider( a, a + ahead, false, cost );
			consider( b, b + turn, true, cost );
			if ( ahead < count * .1 ) consider( a, a + count, false, cost );
			if ( turn < count * .1 ) consider( b, b + count, true, cost );

		} else if ( a === b && open( a ) ) consider( a, a, ( a === 0 ) === ( start.distance < end.distance ), cost ); // the nearer side joins the end
		else consider( Math.min( a, b ), Math.max( a, b ), b < a, cost );

	}
	const { from, to, points, reversed } = best;
	return { from, to, reversed, drawn: meetEnds( points, open( from ) ? undefined : pointAt( line, closed, from ), open( to ) ? undefined : pointAt( line, closed, to ) ) };

}

// Put new points in place of a stretch. Points beside it stay as they are.
export function spliceStretch( points, closed, { from, to }, added ) {

	const count = points.length;
	if ( ! closed ) return [ ...points.filter( ( _, i ) => i < from - 1e-6 ), ...added, ...points.filter( ( _, i ) => i > to + 1e-6 ) ];
	const kept = [];
	for ( let i = Math.floor( to + 1e-6 ) + 1; i < from + count - 1e-6; i ++ ) kept.push( points[ i % count ] );
	return [ ...( kept.length ? added : added.slice( 0, - 1 ) ), ...kept ]; // a full turn ends where it began

}
