import { EASING_DIRECTIONS } from './Easing.js';
import { fromCurve, keyCurves } from './TimelineCurves.js';
import { clipCycle, clipRepeat, clipScale, clipSceneTime, clipSourceTime, clipTracks, handleSlope, targetId } from './TimelineData.js';
import { findStrip, INTERPOLATIONS } from './TimelineEdit.js';

// Edits to many keys at once, as the Dope Sheet and agent tools make them.
// Keys are named by groups of { strip, channel, times }: a strip id, a
// targetId(), and a Set of key times in the strip's source seconds. The edits
// change the document they are given, and return the groups to select next.

// 'vector' handles point straight at the next key.
export const HANDLE_TYPES = [ 'auto', 'aligned', 'free', 'vector' ];
export const KEY_TYPES = [ 'keyframe', 'breakdown', 'movingHold', 'extreme', 'jitter', 'generated' ];

const stamp = time => Math.round( time * 1e6 );
// A strip that repeats or plays backwards has a fixed cycle. Others grow to hold their keys.
const fixedLength = clip => clip.reverse || clipRepeat( clip ) > 1 + 1e-6;
const sceneToSource = ( clip, by ) => by / clipScale( clip ) * ( clip.reverse ? - 1 : 1 );

// The tracks that groups name, each with its chosen keys. Strips that share an
// action share its keys, so each track is listed once, under the first strip.
export function chosenKeys( doc, groups ) {

	const found = new Map();
	for ( const { strip, channel, times } of groups ) {

		const clip = doc.clips.find( clip => clip.id === strip );
		const track = clip && clipTracks( doc, clip ).find( track => targetId( track.target ) === channel );
		if ( ! track ) continue;
		const keys = track.keys.filter( key => times.has( key.time ) );
		const known = found.get( track );
		if ( known ) for ( const key of keys ) known.keys.add( key );
		else if ( keys.length ) found.set( track, { clip, channel, track, keys: new Set( keys ) } );

	}
	return [ ...found.values() ];

}

// The keys of some strips, narrowed to channels and to a range of scene seconds.
export function findKeys( doc, { strips, channels, from = - Infinity, to = Infinity } ) {

	const groups = [];
	for ( const id of strips ) {

		const clip = findStrip( doc, id );
		for ( const track of clipTracks( doc, clip ) ) {

			const channel = targetId( track.target );
			if ( channels && ! channels.includes( channel ) ) continue;
			const times = new Set( track.keys.map( key => key.time ).filter( time => {

				const at = clipSceneTime( clip, time );
				return at >= from - 1e-6 && at <= to + 1e-6;

			} ) );
			if ( times.size ) groups.push( { strip: id, channel, times } );

		}

	}
	return groups;

}

export function keySpan( doc, groups ) {

	const times = chosenKeys( doc, groups ).flatMap( ( { clip, keys } ) => [ ...keys ].map( key => clipSceneTime( clip, key.time ) ) );
	return times.length ? { start: times.reduce( ( a, b ) => Math.min( a, b ) ), end: times.reduce( ( a, b ) => Math.max( a, b ) ), count: times.length } : undefined;

}

// Put keys on a track, replacing the ones already at those times.
function placeKeys( track, keys ) {

	const placed = new Map( keys.map( key => [ stamp( key.time ), key ] ) );
	track.keys = [ ...track.keys.filter( key => ! placed.has( stamp( key.time ) ) ), ...placed.values() ].sort( ( a, b ) => a.time - b.time );

}

function fitStrip( doc, clip, sourceTime ) {

	if ( fixedLength( clip ) || clipSceneTime( clip, sourceTime ) <= clip.start + clip.duration + 1e-6 ) return;
	clip.duration = clipSceneTime( clip, sourceTime ) - clip.start + 1 / ( doc.fps || 30 );
	if ( clip.sourceDuration > 0 ) clip.sourceDuration = Math.max( clip.sourceDuration, clip.duration / clipScale( clip ) + ( clip.phase ?? 0 ) );

}

// Move keys by offset seconds, after scaling them around pivot. Keys stop
// together at the start of their strip, and at the end of one that repeats; a
// strip that plays once grows to hold them. snap keeps scaled keys on frames.
export function moveKeys( doc, groups, { offset = 0, scale = 1, pivot = 0, snap = false } ) {

	if ( ! [ offset, scale, pivot ].every( Number.isFinite ) || scale < 0 ) throw new Error( 'Choose a finite offset and a scale of zero or more.' );
	const chosen = chosenKeys( doc, groups ), fps = doc.fps || 30;
	let share = 1; // how much of the change fits
	for ( const item of chosen ) {

		const { clip } = item, first = clip.sourceOffset ?? 0;
		const last = fixedLength( clip ) ? first + clipCycle( clip ) : Infinity;
		item.moves = [ ...item.keys ].map( key => {

			const at = clipSceneTime( clip, key.time );
			const by = sceneToSource( clip, pivot + ( at - pivot ) * scale + offset - at );
			const room = by > 0 ? last - key.time : key.time - first;
			if ( Math.abs( by ) > 1e-9 ) share = Math.min( share, Math.max( 0, room ) / Math.abs( by ) );
			return { key, by };

		} );
		item.range = [ first, last ];

	}
	return chosen.map( ( { clip, channel, track, keys, moves, range } ) => {

		const moved = moves.map( ( { key, by } ) => {

			let time = key.time + by * share;
			if ( snap && by ) time += sceneToSource( clip, Math.round( clipSceneTime( clip, time ) * fps ) / fps - clipSceneTime( clip, time ) );
			// Leave keys that a trim hid outside the strip where they are.
			if ( key.time >= range[ 0 ] && key.time <= range[ 1 ] ) time = Math.min( range[ 1 ], Math.max( range[ 0 ], time ) );
			return { ...key, time };

		} );
		track.keys = track.keys.filter( key => ! keys.has( key ) );
		placeKeys( track, moved );
		fitStrip( doc, clip, moved.reduce( ( end, key ) => Math.max( end, key.time ), - Infinity ) );
		return { strip: clip.id, channel, times: new Set( moved.map( key => key.time ) ) };

	} );

}

export function deleteKeys( doc, groups ) {

	for ( const { clip, track, keys } of chosenKeys( doc, groups ) ) {

		track.keys = track.keys.filter( key => ! keys.has( key ) );
		if ( track.keys.length ) continue;
		const tracks = clipTracks( doc, clip );
		tracks.splice( tracks.indexOf( track ), 1 );

	}
	return [];

}

// Bézier handles only change numbers and vectors; rotations keep to slerp.
// Slopes for every part of a key, one number or a list, as they are now.
function slopes( track, key, side ) {

	const index = track.keys.indexOf( key );
	return Array.isArray( key.value ) ? key.value.map( ( _, part ) => handleSlope( track.keys, index, side, part ) ) : handleSlope( track.keys, index, side );

}

function setHandles( track, key, handles ) {

	const before = slopes( track, key, 'in' ), after = slopes( track, key, 'out' );
	if ( handles === 'auto' || handles === 'vector' ) {

		delete key.inTangent;
		delete key.outTangent;
		if ( handles === 'auto' ) key.handles = handles;
		else delete key.handles;
		return;

	}
	const middle = ( a, b ) => ( a + b ) / 2;
	const shared = Array.isArray( after ) ? after.map( ( value, i ) => middle( before[ i ], value ) ) : middle( before, after );
	key.handles = handles;
	key.inTangent = handles === 'aligned' ? shared : before;
	key.outTangent = handles === 'aligned' ? structuredClone( shared ) : after;

}

// Turn one handle of a key to a slope in source units per second. An aligned
// key turns both; an automatic one becomes aligned.
export function setHandleSlope( track, key, side, slope, part ) {

	const free = key.handles === 'free' || key.handles === undefined;
	const values = { in: slopes( track, key, 'in' ), out: slopes( track, key, 'out' ) };
	for ( const name of free ? [ side ] : [ 'in', 'out' ] ) {

		if ( part === undefined ) values[ name ] = slope;
		else values[ name ][ part ] = slope;

	}
	key.handles = free ? 'free' : 'aligned';
	key.inTangent = values.in;
	key.outTangent = values.out;

}

export function setKeyStyle( doc, groups, { interpolation, easing, handles, type } ) {

	if ( easing !== undefined && ! EASING_DIRECTIONS.includes( easing ) ) throw new Error( `easing must be one of: ${ EASING_DIRECTIONS.join( ', ' ) }.` );
	if ( handles !== undefined && ! HANDLE_TYPES.includes( handles ) ) throw new Error( `handles must be one of: ${ HANDLE_TYPES.join( ', ' ) }.` );

	if ( interpolation !== undefined && ! INTERPOLATIONS.includes( interpolation ) ) throw new Error( `interpolation must be one of: ${ INTERPOLATIONS.join( ', ' ) }.` );
	if ( type !== undefined && ! KEY_TYPES.includes( type ) ) throw new Error( `type must be one of: ${ KEY_TYPES.join( ', ' ) }.` );
	for ( const { track, keys } of chosenKeys( doc, groups ) ) for ( const key of keys ) {

		if ( type === 'keyframe' ) delete key.type;
		else if ( type ) key.type = type;
		const curved = track.target.property !== 'quaternion' && ( Number.isFinite( key.value ) || Array.isArray( key.value ) && key.value.every( Number.isFinite ) );
		if ( easing === 'inOut' ) delete key.easing;
		else if ( easing ) key.easing = easing;
		if ( handles && curved ) setHandles( track, key, handles );
		if ( ! interpolation ) continue;
		// Names and switches can only hold.
		const mixes = Number.isFinite( key.value ) || Array.isArray( key.value ) || /^#[\da-f]{6}$/i.test( key.value );
		if ( ! mixes || interpolation === 'bezier' && ! curved ) continue;
		key.interpolation = interpolation;
		if ( interpolation === 'bezier' && ! handles && ! key.handles && key.inTangent === undefined && key.outTangent === undefined ) key.handles = 'auto';

	}
	return groups;

}

// A copy that outlives the document: times count from the first copied key.
export function copyKeys( doc, groups ) {

	const span = keySpan( doc, groups );
	if ( ! span ) return;
	return { length: span.end - span.start, start: span.start, tracks: chosenKeys( doc, groups ).map( ( { clip, track, keys } ) => ( {
		strip: clip.id, target: structuredClone( track.target ),
		keys: [ ...keys ].map( key => ( { ...structuredClone( key ), time: clipSceneTime( clip, key.time ) - span.start } ) )
	} ) ) };

}

// Paste with the first key at a scene time: onto the strips the keys came
// from, or all onto one strip. object plays them on another rig or object.
export function pasteKeys( doc, copied, at, { strip, object } = {} ) {

	const groups = [];
	for ( const { strip: origin, target, keys } of copied.tracks ) {

		const clip = doc.clips.find( clip => clip.id === ( strip ?? origin ) );
		if ( ! clip || clip.animation ) continue;
		const { boneId, ...rest } = target;
		const aim = object && object !== target.object ? { ...rest, object } : target;
		const loops = fixedLength( clip ), end = clip.start + clip.duration;
		const placed = keys.filter( key => at + key.time >= clip.start - 1e-6 && ( ! loops || at + key.time <= end + 1e-6 ) )
			.map( key => ( { ...structuredClone( key ), time: loops ? clipSourceTime( clip, at + key.time ) : ( at + key.time - clip.start ) / clipScale( clip ) + ( clip.phase ?? 0 ) + ( clip.sourceOffset ?? 0 ) } ) );
		if ( ! placed.length ) continue;
		const channel = targetId( aim ), tracks = clipTracks( doc, clip );
		let track = tracks.find( track => targetId( track.target ) === channel );
		if ( ! track ) tracks.push( track = { target: structuredClone( aim ), keys: [] } );
		placeKeys( track, placed );
		fitStrip( doc, clip, placed.reduce( ( last, key ) => Math.max( last, key.time ), - Infinity ) );
		groups.push( { strip: clip.id, channel, times: new Set( placed.map( key => key.time ) ) } );

	}
	return groups;

}

// Raise the values of keys by an amount in curve units, which are degrees for
// rotations. partsOf( strip, channel, time ) can name the parts to change.
export function raiseKeys( doc, groups, by, partsOf ) {

	for ( const { clip, channel, track, keys } of chosenKeys( doc, groups ) ) {

		const values = keyCurves( track );
		const next = track.keys.map( ( key, i ) => {

			if ( ! keys.has( key ) || ! values[ i ].every( Number.isFinite ) ) return key;
			const parts = partsOf?.( clip.id, channel, key.time );
			return { ...key, value: fromCurve( track.target, values[ i ].map( ( value, part ) => ! parts || parts.has( part ) ? value + by : value ), key.value ) };

		} );
		track.keys = next; // a new list, because curve values are remembered by list

	}
	return groups;

}
