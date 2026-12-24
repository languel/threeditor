import { clipCycle, clipScale, clipSourceTime, handleSlope, putKey } from '../../../engine/animation/TimelineData.js';
import { curveParts, fromCurve, keyCurves, toCurve, trackValue } from '../../../engine/animation/TimelineCurves.js';
import { meetEnds } from '../modeling/CurveRedraw.js?v=motion-curves';
import { simplifyPencilStroke, smoothPencilStroke } from '../modeling/PencilStroke.js?v=pencil-placement';
import { brushOffset, brushWeight, curveBrushes, resampleStations, sculptPoints, simplifyStations } from '../modeling/SculptBrush.js?v=round-simplify';

// The scene's curve brushes on animation curves. A curve here is a value over
// time, and the parts of a key (X, Y, Z) share its time, so brushes that move
// points move only their values. Relax spaces points along a curve, which
// would change the timing, so it is left out.
export const animationBrushes = curveBrushes.filter( ( [ id ] ) => id !== 'relax' );

// When keys show, in scene seconds, in the cycle of the strip under a scene
// time. Keys that a trim hides give undefined.
export function keyTimes( clip, keys, near ) {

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
	if ( tool === 'simplify' ) return simplifyKeys( track, pixelsOf, cursor, radius, strength, brushedKeys( parts.map( pixelsOf ), cursor, radius ) );
	if ( tool === 'resample' ) return resampleKeys( track, clip, parts, pixelsOf, at, view.fps, cursor, radius, strength );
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

// Which keys a brush is on, by where they show on any of the curves given.
export const brushedKeys = ( curves, cursor, radius ) => index => curves.some( pixels => brushWeight( pixels[ index ], cursor, radius, 1 ) >= .25 );

// A key goes only when none of its curves needs it, hidden ones included. The
// keys left beside a gap get handles that keep the direction the curve had there.
export function simplifyKeys( track, pixelsOf, cursor, radius, strength, near ) {

	const { keys, target } = track, kept = new Set();
	for ( const part of curveParts( track ) ) {

		const stations = simplifyStations( pixelsOf( part ), cursor, radius, strength, false, near );
		if ( ! stations ) return;
		for ( const { index } of stations ) kept.add( index );

	}
	if ( kept.size === keys.length ) return;
	if ( target.property === 'quaternion' ) return keys.filter( ( _, i ) => kept.has( i ) );
	const plain = { ...track, modifiers: undefined }, single = Number.isFinite( keys[ 0 ].value ), left = [ ...kept ].sort( ( a, b ) => a - b );
	const bends = i => [ 'linear', 'bezier' ].includes( keys[ i ].interpolation );
	// The slopes at both ends of a gap whose cubic best follows the curve that was there.
	const gaps = new Map();
	left.forEach( ( from, n ) => { if ( left[ n + 1 ] > from + 1 && bends( from ) ) gaps.set( from, fitSlopes( time => trackValue( plain, time ), keys[ from ].time, keys[ left[ n + 1 ] ].time ) ); } );
	return left.map( ( i, n ) => {

		const key = keys[ i ], before = gaps.get( left[ n - 1 ] ), after = gaps.get( i );
		if ( ! before && ! after ) return key;
		const own = side => ( single ? [ undefined ] : key.value.map( ( _, part ) => part ) ).map( part => handleSlope( keys, i, side, part ) );
		let incoming = before?.[ 1 ] ?? own( 'in' ), outgoing = after?.[ 0 ] ?? own( 'out' );
		// Handles that were there already stay as they are.
		if ( key.interpolation === 'bezier' ) [ incoming, outgoing ] = [ own( 'in' ), own( 'out' ) ];
		else if ( before && after ) incoming = outgoing = incoming.map( ( slope, part ) => ( slope + outgoing[ part ] ) / 2 );
		return { ...key, interpolation: after ? 'bezier' : key.interpolation, handles: 'free', inTangent: single ? incoming[ 0 ] : incoming, outTangent: single ? outgoing[ 0 ] : outgoing };

	} );

}

// The slopes at two times that make a cubic best follow valueOf( time ) between them.
export function fitSlopes( valueOf, from, to ) {

	const length = to - from, read = time => [ valueOf( time ) ].flat(), first = read( from ), last = read( to );
	let aa = 0, ab = 0, bb = 0;
	const a = first.map( () => 0 ), b = first.map( () => 0 ), count = 24;
	for ( let n = 1; n < count; n ++ ) {

		const u = n / count, out = u * ( 1 - u ) ** 2 * length, into = u * u * ( u - 1 ) * length, ease = u * u * ( 3 - 2 * u );
		aa += out * out; ab += out * into; bb += into * into;
		read( from + u * length ).forEach( ( value, part ) => {

			const rest = value - first[ part ] - ( last[ part ] - first[ part ] ) * ease;
			a[ part ] += out * rest;
			b[ part ] += into * rest;

		} );

	}
	const size = aa * bb - ab * ab;
	return [ a.map( ( value, part ) => ( value * bb - b[ part ] * ab ) / size ), b.map( ( value, part ) => ( value * aa - a[ part ] * ab ) / size ) ];

}

// New keys land on frames and on the curve as it is.
export function resampleKeys( track, clip, parts, pixelsOf, at, fps, cursor, radius, strength ) {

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

// Redraw one curve of a track. drawn is the line in pixels, left to right, and
// near is a scene time in the cycle being drawn on. Smoothing and simplify are
// the Pencil's. X, Y and Z share their keys, so new keys also carry the other
// curves, which keep their shape.
export function redrawTrack( track, clip, part, view, drawn, near, { smoothing = 0, simplify = 0 } = {} ) {

	const plain = { ...track, modifiers: undefined }, { keys, target } = track, index = part ?? 0;
	const end = clip.start + clip.duration, middle = Math.min( end - 1e-6, Math.max( clip.start, near ) );
	const direction = clipScale( clip ) * ( clip.reverse ? - 1 : 1 ), source = clipSourceTime( clip, middle );
	const first = clip.sourceOffset ?? 0, last = clip.sourceDuration > 0 ? first + clipCycle( clip ) : Infinity;
	const toSource = at => source + ( at - middle ) / direction, inside = time => time >= first - 1e-6 && time <= last + 1e-6;
	const chain = keyCurves( track );
	const valuesAt = time => toCurve( target, trackValue( plain, time ), chain[ Math.max( 0, keys.findLastIndex( key => key.time <= time + 1e-9 ) ) ] );

	// The line, on the frames it covers.
	let frames = [];
	const { fps } = view, left = drawn[ 0 ][ 0 ], right = drawn.at( - 1 )[ 0 ];
	for ( let frame = Math.ceil( view.time( left ) * fps - 1e-4 ), next = 0; frame <= view.time( right ) * fps + 1e-4; frame ++ ) {

		const at = frame / fps, x = view.x( at );
		if ( at < clip.start - 1e-6 || at > end + 1e-6 || ! inside( toSource( at ) ) ) continue;
		while ( next < drawn.length - 2 && drawn[ next + 1 ][ 0 ] < x ) next ++;
		const [ a, b ] = [ drawn[ next ], drawn[ next + 1 ] ?? drawn[ next ] ], t = b[ 0 ] > a[ 0 ] ? Math.min( 1, Math.max( 0, ( x - a[ 0 ] ) / ( b[ 0 ] - a[ 0 ] ) ) ) : 0;
		frames.push( { time: toSource( at ), pixel: [ x, a[ 1 ] + ( b[ 1 ] - a[ 1 ] ) * t ] } );

	}
	if ( ! frames.length ) return;
	const meet = ( { time, pixel } ) => [ pixel[ 0 ], view.y( valuesAt( time )[ index ] ) ];
	let line = frames.map( ( { pixel } ) => pixel );
	line = line.length > 2 ? meetEnds( smoothPencilStroke( line, smoothing ), meet( frames[ 0 ] ), meet( frames.at( - 1 ) ) ) : line;
	const joined = [ 0, frames.length - 1 ].map( i => line.length > 2 && Math.abs( line[ i ][ 1 ] - meet( frames[ i ] )[ 1 ] ) < .01 );
	if ( direction < 0 ) [ line, frames ] = [ line.slice().reverse(), frames.slice().reverse() ], joined.reverse();

	// Which keys to keep and add. A curve alone on its track loses the keys the
	// line replaces. Otherwise they stay for the other curves.
	const from = frames[ 0 ].time, to = frames.at( - 1 ).time, gap = .5 / fps / clipScale( clip );
	const within = time => time > from - 1e-6 && time < to + 1e-6, alone = chain[ 0 ].length === 1;
	const kept = keys.filter( key => ! within( key.time ) || ! alone );
	const covered = keys.filter( key => within( key.time ) ), before = keys.findLast( key => key.time <= from + 1e-6 ) ?? keys[ 0 ];
	const styles = new Set( [ before, ...covered ].map( key => key.interpolation ) );
	// Curves that bend in ways a Bézier can't follow get a key on every frame.
	const curved = target.property !== 'quaternion' && [ ...styles ].every( style => [ 'linear', 'bezier' ].includes( style ) );
	const fixed = alone ? [] : frames.flatMap( ( { time }, i ) => covered.some( key => Math.abs( key.time - time ) < gap ) ? [ i ] : [] );
	const stations = new Set( curved ? simplifyPencilStroke( line, point => point, Math.max( simplify, .5 ), false, fixed ) : line );
	const lineAt = time => {

		const i = Math.max( 0, Math.min( frames.length - 2, frames.findLastIndex( frame => frame.time <= time + 1e-9 ) ) ), next = Math.min( i + 1, frames.length - 1 );
		const t = next > i ? Math.min( 1, Math.max( 0, ( time - frames[ i ].time ) / ( frames[ next ].time - frames[ i ].time ) ) ) : 0;
		return view.value( line[ i ][ 1 ] + ( line[ next ][ 1 ] - line[ i ][ 1 ] ) * t );

	};
	const put = ( key, time ) => {

		const values = valuesAt( time );
		values[ index ] = lineAt( time );
		return { ...key, time, value: fromCurve( target, values, keys[ 0 ].value ) };

	};
	const next = kept.map( key => within( key.time ) ? put( key, key.time ) : key );
	const drawnKeys = new Set( next.filter( ( key, i ) => key !== kept[ i ] ) );
	frames.forEach( ( { time }, i ) => {

		if ( ! stations.has( line[ i ] ) || kept.some( key => Math.abs( key.time - time ) < gap ) ) return;
		const style = keys.findLast( key => key.time <= time + 1e-6 )?.interpolation;
		const key = put( { interpolation: curved ? 'linear' : style === 'hold' ? 'hold' : 'linear' }, time );
		next.push( key );
		drawnKeys.add( key );

	} );
	next.sort( ( a, b ) => a.time - b.time );
	if ( ! curved ) return next;

	// Handles: smooth along the drawn line, and exactly as before on everything
	// else, up to the first key on either side.
	const step = 1e-4, raw = time => [ trackValue( plain, time ) ].flat();
	const slopes = ( time, side ) => {

		const sign = side === 'in' ? - 1 : 1;
		if ( side === 'in' ? time <= keys[ 0 ].time + 1e-9 : time >= keys.at( - 1 ).time - 1e-9 ) return raw( time ).map( () => 0 );
		const [ a, b, c ] = [ 0, 1, 2 ].map( n => raw( time + sign * step * n ) );
		return a.map( ( value, i ) => sign * ( - 3 * value + 4 * b[ i ] - c[ i ] ) / ( 2 * step ) );

	};
	const single = Number.isFinite( keys[ 0 ].value ), ends = [ next.findIndex( key => drawnKeys.has( key ) ), next.findLastIndex( key => drawnKeys.has( key ) ) ];
	const auto = next.map( key => ( { ...key, handles: 'auto' } ) );
	const dense = i => next[ i + 1 ] && next[ i + 1 ].time - next[ i ].time < 1.5 / fps / clipScale( clip );
	const wasLinear = i => ( keys.findLast( key => key.time <= next[ i ].time + 1e-6 ) ?? keys[ 0 ] ).interpolation === 'linear';
	const straight = i => i < 0 || ! next[ i + 1 ] || ( alone || wasLinear( i ) ) && ( ! ( drawnKeys.has( next[ i ] ) && drawnKeys.has( next[ i + 1 ] ) ) ? wasLinear( i ) : dense( i ) );
	return next.map( ( key, i ) => {

		if ( i < ends[ 0 ] - 1 || i > ends[ 1 ] + 1 ) return key;
		const own = drawnKeys.has( key ), flat = [ straight( i - 1 ), straight( i ) ];
		if ( ! own && flat[ 0 ] && flat[ 1 ] ) return key;
		const { handles, inTangent, outTangent, ...rest } = key;
		if ( flat[ 0 ] && flat[ 1 ] ) return { ...rest, interpolation: 'linear' };
		const interpolation = own ? flat[ 1 ] ? 'linear' : 'bezier' : key.interpolation;
		if ( own && alone && i > ends[ 0 ] && i < ends[ 1 ] ) return { ...rest, interpolation, handles: 'auto' };
		const [ incoming, outgoing ] = [ 'in', 'out' ].map( side => {

			const list = slopes( key.time, side );
			// The line's own slope, except where it meets the curve it left.
			const keeps = ! own || side === 'in' && i === ends[ 0 ] && joined[ 0 ] || side === 'out' && i === ends[ 1 ] && joined[ 1 ];
			if ( ! keeps ) list[ index ] = handleSlope( auto, i, side, single ? undefined : index );
			return single ? list[ 0 ] : list;

		} );
		return { ...rest, interpolation, handles: 'free', inTangent: incoming, outTangent: outgoing };

	} );

}
