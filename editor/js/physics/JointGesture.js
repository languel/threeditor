// What a stroke of the joint pen means, from its shape on screen in pixels:
//
//   a tap or a circle       a pin to turn around (more than a turn and a half: with a motor)
//   a scribble in place     glue
//   a zigzag or a coil      a spring
//   a straight line         a rod from body to body, or a rail into free space
//   a loose line            a rope, as long as it was drawn
//
// Returns { kind: 'pin' | 'glue' | 'spring' | 'line' | 'rope', turns, center, slack }.

const away = ( a, b ) => Math.hypot( a[ 0 ] - b[ 0 ], a[ 1 ] - b[ 1 ] );

function evenly( points, step ) {

	const result = [ points[ 0 ] ];
	let last = points[ 0 ];
	for ( const point of points ) {

		const distance = away( last, point );
		if ( distance < step ) continue;
		const from = last, count = Math.floor( distance / step );
		for ( let i = 1; i <= count; i ++ ) result.push( last = from.map( ( value, axis ) => value + ( point[ axis ] - value ) * i * step / distance ) );

	}
	return result;

}

export function readJointStroke( stroke ) {

	const size = axis => Math.max( ...stroke.map( point => point[ axis ] ) ) - Math.min( ...stroke.map( point => point[ axis ] ) );
	const extent = Math.hypot( size( 0 ), size( 1 ) );
	const center = [ 0, 1 ].map( axis => ( Math.max( ...stroke.map( point => point[ axis ] ) ) + Math.min( ...stroke.map( point => point[ axis ] ) ) ) / 2 );
	if ( extent < 10 ) return { kind: 'pin', turns: 0, center, slack: 1 };
	const points = evenly( stroke, Math.max( 3, extent / 60 ) );
	const path = points.slice( 1 ).reduce( ( sum, point, i ) => sum + away( point, points[ i ] ), 0 ), reach = away( points[ 0 ], points.at( - 1 ) );

	// Turning, over a few points at a time so that a shaky hand adds nothing.
	let turned = 0;
	const headings = [];
	for ( let i = 3; i < points.length; i ++ ) headings.push( Math.atan2( points[ i ][ 1 ] - points[ i - 3 ][ 1 ], points[ i ][ 0 ] - points[ i - 3 ][ 0 ] ) );
	for ( let i = 1; i < headings.length; i ++ ) turned += Math.atan2( Math.sin( headings[ i ] - headings[ i - 1 ] ), Math.cos( headings[ i ] - headings[ i - 1 ] ) );
	const turns = turned / ( 2 * Math.PI );

	// Swings to and fro along the direction in which it goes to and fro most.
	const swings = axis => {

		const values = points.map( point => point[ 0 ] * axis[ 0 ] + point[ 1 ] * axis[ 1 ] );
		const least = Math.max( 5, extent * .06 );
		let count = 0, heading = 0, low = values[ 0 ], high = values[ 0 ];
		for ( const value of values ) {

			low = Math.min( low, value );
			high = Math.max( high, value );
			if ( heading >= 0 && high - value > least ) { count += heading ? 1 : 0; heading = - 1; low = value; }
			else if ( heading <= 0 && value - low > least ) { count += heading ? 1 : 0; heading = 1; high = value; }

		}
		return count;

	};
	const across = reach > 0 ? [ - ( points.at( - 1 )[ 1 ] - points[ 0 ][ 1 ] ) / reach, ( points.at( - 1 )[ 0 ] - points[ 0 ][ 0 ] ) / reach ] : [ 0, 1 ];
	const travels = reach > extent * .5;
	const result = { turns, center, slack: path / Math.max( reach, 1 ) };
	if ( travels && ( Math.abs( turns ) >= 1.6 || swings( across ) >= 3 ) ) return { ...result, kind: 'spring' };
	if ( Math.abs( turns ) > .7 ) return { ...result, kind: 'pin' };
	if ( ! travels && Math.max( swings( [ 1, 0 ] ), swings( [ 0, 1 ] ) ) >= 3 ) return { ...result, kind: 'glue' };
	return { ...result, kind: result.slack < 1.04 ? 'line' : 'rope' };

}
