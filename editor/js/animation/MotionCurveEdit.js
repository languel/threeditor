import { Vector3 } from 'three';
import { clipCycle, clipScale, clipSourceTime, handleSlope, valueAt } from '../../../engine/animation/TimelineData.js';
import { redrawStretch, strokeFractions } from '../modeling/CurveRedraw.js?v=motion-curves';
import { smoothPencilStroke } from '../modeling/PencilStroke.js?v=pencil-placement';
import { brushOffset, brushWeight } from '../modeling/SculptBrush.js?v=round-simplify';
import { fitSlopes } from '../../../engine/animation/KeyRefine.js';
import { brushedKeys, keyTimes, redrawTrack, resampleKeys, simplifyKeys } from './CurveSculpt.js?v=key-menu';

// Editing a position track as a curve in space. There is no second curve: its
// points are the track's keys, placed in the world, and every edit returns a
// new list of keys for the same track.
//
// A motion is { track, clip, fps, near, held, toWorld( at ) }: near is a scene
// time in the cycle to edit, held the parts (0 to 2) that must not change, and
// toWorld the matrix from the track's values to the world at a scene time.
// A view is { project( point ), unproject( pixel, point ) }: a world point's
// pixel, if it has one, and the point under a pixel as far away as another.

const plain = track => ( { ...track, modifiers: undefined } );
const place = ( motion, at, value ) => new Vector3( ...value ).applyMatrix4( motion.toWorld( at ) );

function localize( motion, at, world, before ) {

	const value = world.clone().applyMatrix4( motion.toWorld( at ).clone().invert() ).toArray();
	return value.map( ( item, part ) => motion.held?.has( part ) || ! Number.isFinite( item ) ? before[ part ] : item );

}

// Each key as { index, at, world }, or undefined for one that a trim hides.
export function motionKeys( motion ) {

	const { track: { keys }, clip, near } = motion;
	return keyTimes( clip, keys, near ).map( ( at, index ) => at === undefined ? undefined : { index, at, world: place( motion, at, keys[ index ].value ) } );

}

// The cycle under motion.near, in scene seconds, and how its times map to the track's.
export function motionSpan( { track: { keys }, clip, near } ) {

	const end = clip.start + clip.duration, middle = Math.min( end - 1e-6, Math.max( clip.start, near ) );
	const direction = clipScale( clip ) * ( clip.reverse ? - 1 : 1 ), source = clipSourceTime( clip, middle );
	const first = clip.sourceOffset ?? 0, last = clip.sourceDuration > 0 ? first + clipCycle( clip ) : Infinity;
	const toScene = time => middle + ( time - source ) * direction, toSource = at => source + ( at - middle ) / direction;
	const ends = [ Math.max( first, keys[ 0 ].time ), Math.min( last, keys.at( - 1 ).time ) ].map( toScene ).sort( ( a, b ) => a - b );
	return { from: Math.max( clip.start, ends[ 0 ] ), to: Math.min( end, ends[ 1 ] ), toScene, toSource };

}

// The path, a point per frame, as { at, world }.
export function motionLine( motion ) {

	const { from, to, toSource } = motionSpan( motion ), { fps } = motion, times = [ from ];
	for ( let frame = Math.floor( from * fps + 1e-4 ) + 1; frame / fps < to - 1e-4; frame ++ ) times.push( frame / fps );
	if ( to > from ) times.push( to );
	return times.map( at => ( { at, world: place( motion, at, valueAt( motion.track.keys, toSource( at ) ) ) } ) );

}

// Move the keys at some source times by a distance on the screen.
export function moveMotion( motion, view, times, by ) {

	const places = motionKeys( motion );
	return motion.track.keys.map( ( key, i ) => {

		const pixel = times.has( key.time ) && places[ i ] && view.project( places[ i ].world );
		const world = pixel && view.unproject( pixel.map( ( value, axis ) => value + by[ axis ] ), places[ i ].world );
		return world ? { ...key, value: localize( motion, places[ i ].at, world, key.value ) } : key;

	} );

}

// How many pixels one unit of the track's values takes up near a key.
function unitPixels( motion, view, { at, world }, value ) {

	const pixel = view.project( world ), size = new Vector3().setFromMatrixScale( motion.toWorld( at ) );
	const aside = pixel && view.unproject( [ pixel[ 0 ] + 10, pixel[ 1 ] ], world );
	return aside && aside.distanceTo( world ) > 0 ? 10 / aside.distanceTo( world ) * ( size.x + size.y + size.z ) / 3 : undefined;

}

const PACE = 1000; // pixels a second: so wide that a line's distance from a key is all in its value

// One pass of a sculpt brush. Keys move in the plane of the view and keep
// their times. Smooth takes a key toward the line between its neighbors, and
// Relax only along that line, which evens the speed and leaves the shape.
export function sculptMotion( motion, view, { tool, invert = 1, cursor, step, radius, strength } ) {

	const { track, clip, fps } = motion, { keys } = track, places = motionKeys( motion );
	const pixels = places.map( place => place ? view.project( place.world ) ?? null : null );
	if ( tool === 'resample' ) return resampleKeys( track, clip, [ 0 ], () => pixels, places.map( place => place?.at ), fps, cursor, radius, strength );
	if ( tool === 'simplify' ) {

		// The key nearest the brush sets the scale. Comparing places at the same moment keeps the speed too.
		const middle = places.filter( ( place, i ) => pixels[ i ] ).sort( ( a, b ) => brushWeight( pixels[ b.index ], cursor, radius, 1 ) - brushWeight( pixels[ a.index ], cursor, radius, 1 ) )[ 0 ];
		const unit = middle && unitPixels( motion, view, middle );
		if ( ! unit ) return;
		return simplifyKeys( track, part => places.map( ( place, i ) => pixels[ i ] ? [ place.at * PACE, keys[ i ].value[ part ] * unit ] : null ), cursor, radius, strength, brushedKeys( [ pixels ], cursor, radius ) );

	}
	let changed = false;
	const next = keys.map( ( key, i ) => {

		const weight = brushWeight( pixels[ i ], cursor, radius, strength * ( tool === 'smooth' ? .5 : 1 ) );
		if ( ! weight ) return key;
		let value;
		if ( tool === 'smooth' || tool === 'relax' ) {

			const before = keys[ i - 1 ], after = keys[ i + 1 ];
			if ( ! before || ! after ) return key;
			const chord = after.value.map( ( value, part ) => value - before.value[ part ] ), t = ( key.time - before.time ) / ( after.time - before.time );
			let by = key.value.map( ( value, part ) => before.value[ part ] + chord[ part ] * t - value );
			if ( tool === 'relax' ) {

				const along = by.reduce( ( sum, value, part ) => sum + value * chord[ part ], 0 ) / ( Math.hypot( ...chord ) ** 2 || 1 );
				by = chord.map( value => value * along );

			}
			value = key.value.map( ( value, part ) => motion.held?.has( part ) ? value : value + by[ part ] * weight );

		} else {

			const offset = brushOffset( tool, pixels[ i ], cursor, step, weight, radius, invert );
			const world = view.unproject( pixels[ i ].map( ( value, axis ) => value + offset[ axis ] ), places[ i ].world );
			if ( ! world ) return key;
			value = localize( motion, places[ i ].at, world, key.value );

		}
		if ( value.every( ( item, part ) => item === key.value[ part ] ) ) return key;
		changed = true;
		return { ...key, value };

	} );
	return changed ? next : undefined;

}

// Draw a stretch of the path again. drawn is a list of pixels. The new stretch
// takes as long as the old one, with the same changes of speed along the way.
// With clock, the time of each pixel, the hand's speed takes their place.
// Returns { keys, from, to, drawn }, with places on motionLine().
export function redrawMotion( motion, view, drawn, { smoothing = 0, simplify = 0, clock } = {} ) {

	const line = motionLine( motion ), old = line.map( ( { world } ) => view.project( world ) );
	if ( line.length < 2 || drawn.length < 2 || old.some( pixel => ! pixel ) ) return;
	const { from, to, reversed, drawn: pixels } = redrawStretch( old, false, smoothPencilStroke( drawn, smoothing ) );
	if ( to - from < 1 ) return;
	const { toSource } = motionSpan( motion ), first = Math.ceil( from - 1e-6 ), last = Math.floor( to + 1e-6 );

	// How far along the line the object is at each frame.
	const lengths = [ 0 ];
	for ( let i = 1; i < old.length; i ++ ) lengths.push( lengths[ i - 1 ] + Math.hypot( old[ i ][ 0 ] - old[ i - 1 ][ 0 ], old[ i ][ 1 ] - old[ i - 1 ][ 1 ] ) );
	const lengthAt = place => {

		const i = Math.min( Math.floor( place ), old.length - 2 );
		return lengths[ i ] + ( lengths[ i + 1 ] - lengths[ i ] ) * ( place - i );

	};
	const fractions = strokeFractions( pixels ), start = lengthAt( from ), total = lengthAt( to ) - start;
	const handAt = clock && handPace( strokeFractions( drawn ), clock );
	const atFraction = fraction => {

		let i = fractions.findLastIndex( value => value <= fraction );
		i = Math.max( 0, Math.min( i, pixels.length - 2 ) );
		const gap = fractions[ i + 1 ] - fractions[ i ], t = gap > 0 ? Math.min( 1, ( fraction - fractions[ i ] ) / gap ) : 0;
		return pixels[ i ].map( ( value, axis ) => value + ( pixels[ i + 1 ][ axis ] - value ) * t );

	};
	const frames = [];
	for ( let i = first; i <= last; i ++ ) {

		const t = ( i - from ) / ( to - from ), { at, world } = line[ i ], before = valueAt( motion.track.keys, toSource( at ) );
		const fraction = handAt ? reversed ? 1 - handAt( 1 - t ) : handAt( t ) : total > 1 ? ( lengthAt( i ) - start ) / total : t;
		const moved = view.unproject( atFraction( Math.max( 0, Math.min( 1, fraction ) ) ), world );
		if ( ! moved ) return;
		frames.push( { at, value: localize( motion, at, moved, before ) } );

	}
	const unit = unitPixels( motion, view, line[ Math.round( ( first + last ) / 2 ) ] );
	if ( ! unit || frames.length < 2 ) return;

	// Each part is a curve over time, redrawn as in the Curve Editor.
	const flat = { x: at => at * PACE, y: value => - value * unit, time: x => x / PACE, value: y => - y / unit, fps: motion.fps };
	const middle = ( frames[ 0 ].at + frames.at( - 1 ).at ) / 2;
	let { track } = motion;
	for ( const part of [ 0, 1, 2 ] ) {

		if ( motion.held?.has( part ) ) continue;
		const keys = redrawTrack( track, motion.clip, part, flat, frames.map( ( { at, value } ) => [ flat.x( at ), flat.y( value[ part ] ) ] ), middle, { simplify } );
		if ( keys ) track = { ...track, keys };

	}
	// A path of a few keys stays one: of the new keys, only those that the shape or the speed needs.
	const before = motion.track.keys, [ began, ended ] = [ line[ first ].at, line[ last ].at ].map( toSource ).sort( ( a, b ) => a - b );
	const covered = before.filter( key => key.time >= began && key.time <= ended );
	if ( track !== motion.track && covered.length < ( last - first ) / 2.5 ) {

		const old = new Set( before.map( key => key.time ) ), { keys } = track;
		const spare = i => keys[ i ].time > began + 1e-6 && keys[ i ].time < ended - 1e-6 && ! old.has( keys[ i ].time );
		track = { ...track, keys: simplifyKeys( track, part => keys.map( key => [ key.time * PACE, key.value[ part ] * unit ] ), [ 0, 0 ], Math.max( 10, simplify ) / .12, 1, spare ) ?? keys };

	}
	return track === motion.track ? undefined : { keys: track.keys, from, to, drawn: pixels };

}

// How far along its line a hand was, from 0 to 1, at a fraction of its time.
function handPace( along, clock ) {

	const start = clock[ 0 ], total = clock.at( - 1 ) - start || 1, times = clock.map( time => ( time - start ) / total );
	const read = t => {

		const i = Math.max( 0, Math.min( times.findLastIndex( time => time <= t ), times.length - 2 ) ), gap = times[ i + 1 ] - times[ i ];
		return along[ i ] + ( along[ i + 1 ] - along[ i ] ) * ( gap > 0 ? Math.min( 1, ( t - times[ i ] ) / gap ) : 1 );

	};
	// Pointer events come in bunches, so take the pace from a short stretch around each moment.
	const reach = .04, side = t => Math.min( reach, t, 1 - t );
	return t => t <= 0 ? 0 : t >= 1 ? 1 : [ - 1, - .5, 0, .5, 1 ].reduce( ( sum, n ) => sum + read( t + n * side( t ) ) / 5, 0 );

}

// Recorded motion has keys on every frame or so, too close to handle one by one.
export function isDense( { track: { keys }, clip, fps }, index ) {

	const reach = 2.5 / fps / clipScale( clip ), close = other => keys[ other ] && Math.abs( keys[ other ].time - keys[ index ].time ) < reach;
	return Boolean( ( close( index - 1 ) || ! keys[ index - 1 ] ) && ( close( index + 1 ) || ! keys[ index + 1 ] ) && keys.length > 2 );

}

// Slide a key along the path: at its own moment, the object is where it used to
// be at the scene time at. The path keeps its course, and what changes is the
// speed on either side. Between recorded keys, the ones around make room.
export function slideMotion( motion, index, at ) {

	const { track, fps, clip } = motion, { keys } = track, key = keys[ index ], frame = 1 / fps / clipScale( clip );
	const read = time => valueAt( plain( track ).keys, time );
	let to = motionSpan( motion ).toSource( at );
	const keep = ( value, before ) => value.map( ( item, part ) => motion.held?.has( part ) ? before[ part ] : item );
	if ( isDense( motion, index ) ) {

		const [ left, right ] = [ key.time - keys[ 0 ].time, keys.at( - 1 ).time - key.time ];
		// Time must keep running forward on both sides.
		const by = Math.max( left ? - left / 1.7 : 0, Math.min( right ? right / 1.7 : 0, to - key.time ) );
		if ( ! by ) return keys;
		const reach = Math.max( 6 * frame, 2.5 * Math.abs( by ) );
		return keys.map( other => {

			const away = other.time - key.time, side = Math.min( reach, away < 0 ? left : right ), t = side ? Math.min( 1, Math.abs( away ) / side ) : away ? 1 : 0;
			return t < 1 ? { ...other, value: keep( read( other.time + by * ( 1 + Math.cos( Math.PI * t ) ) / 2 ), other.value ) } : other;

		} );

	}
	const before = keys[ index - 1 ], after = keys[ index + 1 ];
	to = Math.max( before ? before.time + frame / 2 : key.time, Math.min( after ? after.time - frame / 2 : key.time, to ) );
	if ( to === key.time ) return keys;
	const next = keys.slice();
	next[ index ] = { ...key, value: keep( read( to ), key.value ) };
	// Bézier handles that take the same way as before, faster or slower.
	const bends = other => other?.interpolation === 'bezier';
	const between = ( from, until ) => time => {

		const t = ( time - from.time ) / ( until.time - from.time ), [ a, b ] = [ from === key ? to : from.time, until === key ? to : until.time ];
		return keep( read( a + ( b - a ) * t ), read( time ) );

	};
	const free = ( i, side, slope ) => {

		const { handles, ...rest } = next[ i ], other = side === 'in' ? 'out' : 'in';
		const own = keys[ i ].value.map( ( _, part ) => handleSlope( keys, i, other, part ) );
		next[ i ] = { ...rest, handles: 'free', [ side + 'Tangent' ]: slope, [ other + 'Tangent' ]: next[ i ].handles === 'free' && next[ i ][ other + 'Tangent' ] || own };

	};
	if ( bends( before ) ) fitSlopes( between( before, key ), before.time, key.time ).forEach( ( slope, n ) => free( index - 1 + n, n ? 'in' : 'out', slope ) );
	if ( bends( key ) && after ) fitSlopes( between( key, after ), key.time, after.time ).forEach( ( slope, n ) => free( index + n, n ? 'in' : 'out', slope ) );
	return next;

}
