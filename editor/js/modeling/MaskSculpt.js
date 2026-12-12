import { atStations, resampleStations, sculptNeighbors, sculptPoints, simplifyStations } from './SculptBrush.js?v=stroke-brushes-2';
import { closestPointOnSegment, interpolatePoint, segmentCount } from './Contour.js';

// One pass of a brush over a 2D outline (points in pixels), with the same brushes and modifiers as
// Pencil strokes in the 3D view (SculptBrush.js). invert is -1 for a brush that Cmd runs backwards.
export function sculptMask( points, cursor, delta, radius, tool, strength = 1, closed = true, invert = 1 ) {

	strength = Math.max( 0, Math.min( 1, strength ) );
	if ( tool === 'simplify' || tool === 'resample' ) {

		const stations = tool === 'simplify' ? simplifyStations( points, cursor, radius, strength, closed ) :
			resampleStations( points, cursor, radius, strength, closed );
		return stations ? atStations( points, stations ).points : points;

	}
	// Extra points near the brush, so a sparse outline can bend.
	const count = segmentCount( points, closed );
	const refined = points.flatMap( ( start, i ) => {

		if ( i >= count ) return [ start ];
		const end = points[ ( i + 1 ) % points.length ];
		const length = Math.hypot( end[ 0 ] - start[ 0 ], end[ 1 ] - start[ 1 ] );
		const { distance } = closestPointOnSegment( cursor, start, end );
		const splits = distance < radius ? Math.min( 24, Math.ceil( length / ( radius / 3 ) ) ) : 1;
		return [ start, ...Array.from( { length: Math.max( 0, splits - 1 ) }, ( _, k ) => interpolatePoint( start, end, ( k + 1 ) / splits ) ) ];

	} );
	const smoothing = tool === 'smooth' || tool === 'relax';
	const neighbors = smoothing ? sculptNeighbors( { kind: 'shape', points: refined, closed } ) : null;
	const move = smoothing ? null : ( point, pixel, weight ) => {

		if ( tool === 'pinch' ) return point.map( ( value, axis ) => value + ( cursor[ axis ] - value ) * .25 * weight * invert );
		if ( tool === 'jitter' ) return point.map( value => value + ( Math.random() - .5 ) * radius * .12 * weight );
		if ( tool === 'twist' ) {

			const angle = invert * weight * .035 * ( Math.hypot( ...delta ) + 2 );
			const x = point[ 0 ] - cursor[ 0 ], y = point[ 1 ] - cursor[ 1 ];
			return [ cursor[ 0 ] + x * Math.cos( angle ) - y * Math.sin( angle ), cursor[ 1 ] + x * Math.sin( angle ) + y * Math.cos( angle ) ];

		}
		return point.map( ( value, axis ) => value + delta[ axis ] * weight );

	};
	return sculptPoints( refined, refined, cursor, radius, strength * ( smoothing ? .5 : 1 ), { tool, neighbors, move } );

}
