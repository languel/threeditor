import { clipCycle, clipScale, clipSourceTime, putKey } from '../../../engine/animation/TimelineData.js';
import { curveParts, fromCurve, keyCurves, trackValue } from '../../../engine/animation/TimelineCurves.js';
import { brushOffset, brushWeight, curveBrushes, resampleStations, sculptPoints, simplifyStations } from '../modeling/SculptBrush.js?v=curve-sculpt';

// The scene's curve brushes on animation curves. A curve here is a value over
// time, and the parts of a key (X, Y, Z) share its time, so brushes that move
// points move only their values. Relax spaces points along a curve, which
// would change the timing, so it is left out.
export const animationBrushes = curveBrushes.filter( ( [ id ] ) => id !== 'relax' );

// When keys show, in scene seconds, in the cycle of the strip under a scene
// time. Keys that a trim hides give undefined.
function keyTimes( clip, keys, near ) {

	const end = clip.start + clip.duration, at = Math.min( end - 1e-6, Math.max( clip.start, near ) );
	const direction = clipScale( clip ) * ( clip.reverse ? - 1 : 1 ), source = clipSourceTime( clip, at );
	const first = clip.sourceOffset ?? 0, last = clip.sourceDuration > 0 ? first + clipCycle( clip ) : Infinity;
	return keys.map( ( { time } ) => {

		const shown = at + ( time - source ) * direction;
		return shown < clip.start - 1e-6 || shown > end + 1e-6 || time < first - 1e-6 || time > last + 1e-6 ? undefined : shown;

	} );

}

// One pass of a brush over a track. parts lists the curves to shape. view maps
// between the curves and pixels: { x( at ), y( value ), time( x ), value( y ), fps }.
// Returns a new list of keys, or undefined where the brush changes nothing.
export function sculptTrack( track, clip, parts, view, { tool, invert = 1, cursor, step, radius, strength } ) {

	const { keys, target } = track, values = keyCurves( track ), at = keyTimes( clip, keys, view.time( cursor[ 0 ] ) );
	const pixelsOf = part => values.map( ( list, i ) => at[ i ] === undefined ? null : [ view.x( at[ i ] ), view.y( list[ part ?? 0 ] ) ] );
	if ( tool === 'simplify' ) return simplify( track, parts, pixelsOf, cursor, radius, strength );
	if ( tool === 'resample' ) return resample( track, clip, parts, pixelsOf, at, view.fps, cursor, radius, strength );
	const next = values.map( list => list.slice() ), changed = new Set(), smooth = tool === 'smooth';
	for ( const part of parts.map( part => part ?? 0 ) ) sculptPoints( keys.map( ( _, index ) => index ), pixelsOf( part ), cursor, radius, strength * ( smooth ? .5 : 1 ), { tool, move: ( index, pixel, weight ) => {

		const own = values[ index ][ part ];
		let value;
		if ( smooth ) {

			// Toward the line between the keys around it, wherever they are in time.
			const before = keys[ index - 1 ], after = keys[ index + 1 ];
			if ( ! before || ! after ) return index;
			const from = values[ index - 1 ][ part ], to = values[ index + 1 ][ part ];
			const line = from + ( to - from ) * ( keys[ index ].time - before.time ) / ( after.time - before.time );
			value = own + ( line - own ) * weight;

		} else {

			const [ , dy ] = brushOffset( tool, pixel, cursor, step, weight, radius, invert );
			value = own + view.value( dy ) - view.value( 0 );

		}
		if ( value !== own ) {

			next[ index ][ part ] = value;
			changed.add( index );

		}
		return index;

	} } );
	return changed.size ? keys.map( ( key, i ) => changed.has( i ) ? { ...key, value: fromCurve( target, next[ i ], key.value ) } : key ) : undefined;

}

// A key goes only when none of its curves needs it, hidden ones included. The
// keys left beside a gap become smooth, as a simplified stroke does.
function simplify( track, parts, pixelsOf, cursor, radius, strength ) {

	const { keys, target } = track, brushed = parts.map( pixelsOf ), kept = new Set();
	const near = index => brushed.some( pixels => brushWeight( pixels[ index ], cursor, radius, 1 ) >= .25 );
	for ( const part of curveParts( track ) ) {

		const stations = simplifyStations( pixelsOf( part ), cursor, radius, strength, false, near );
		if ( ! stations ) return;
		for ( const { index } of stations ) kept.add( index );

	}
	if ( kept.size === keys.length ) return;
	const curved = target.property !== 'quaternion';
	return keys.flatMap( ( key, i ) => {

		if ( ! kept.has( i ) ) return [];
		const beside = i > 0 && ! kept.has( i - 1 ) || i < keys.length - 1 && ! kept.has( i + 1 );
		return beside && curved && key.interpolation === 'linear' ? { ...key, interpolation: 'bezier', handles: 'auto' } : key;

	} );

}

// New keys land on frames and on the curve as it is.
function resample( track, clip, parts, pixelsOf, at, fps, cursor, radius, strength ) {

	const { keys } = track, splits = new Map();
	for ( const part of parts ) {

		const counts = new Map();
		for ( const { index, fraction } of resampleStations( pixelsOf( part ), cursor, radius, strength, false ) ?? [] ) if ( fraction ) counts.set( index, ( counts.get( index ) ?? 1 ) + 1 );
		for ( const [ index, count ] of counts ) splits.set( index, Math.max( count, splits.get( index ) ?? 1 ) );

	}
	const next = { ...track, modifiers: undefined, keys: keys.map( key => ( { ...key } ) ) }, plain = { ...track, modifiers: undefined };
	for ( const [ index, count ] of splits ) for ( let k = 1; k < count; k ++ ) {

		const frame = Math.round( ( at[ index ] + ( at[ index + 1 ] - at[ index ] ) * k / count ) * fps ) / fps;
		const time = keys[ index ].time + ( frame - at[ index ] ) / ( at[ index + 1 ] - at[ index ] ) * ( keys[ index + 1 ].time - keys[ index ].time );
		const gap = .5 / fps / clipScale( clip );
		if ( next.keys.some( key => Math.abs( key.time - time ) < gap ) ) continue;
		putKey( next, time, trackValue( plain, time ), keys[ index ].interpolation );
		if ( keys[ index ].interpolation === 'bezier' ) next.keys.find( key => key.time === time ).handles = 'auto';

	}
	return next.keys.length > keys.length ? next.keys : undefined;

}
