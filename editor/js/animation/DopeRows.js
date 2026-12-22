import { clipSceneTimes, clipTracks, targetId } from '../../../engine/animation/TimelineData.js';

// The Dope Sheet's rows: a summary, then strip, object, bone and channel.
// Captured motion can hold hundreds of thousands of keys, so key times are
// typed arrays, worked out only for the rows that are drawn.

const sourceTimes = new WeakMap(); // track -> typed array

function timesOf( track ) {

	let times = sourceTimes.get( track );
	if ( ! times ) sourceTimes.set( track, times = track.times ?? Float64Array.from( track.keys, key => key.time ) );
	return times;

}

// Where source times show in the scene: at, sorted, and source, the time each came from.
export function sceneTimes( clip, times ) {

	const pairs = [];
	for ( const source of times ) for ( const at of clipSceneTimes( clip, source ) ) pairs.push( [ at, source ] );
	for ( let i = 1; i < pairs.length; i ++ ) if ( pairs[ i ][ 0 ] < pairs[ i - 1 ][ 0 ] ) {

		pairs.sort( ( a, b ) => a[ 0 ] - b[ 0 ] );
		break;

	}
	return { at: Float64Array.from( pairs, pair => pair[ 0 ] ), source: Float64Array.from( pairs, pair => pair[ 1 ] ) };

}

function equal( a, b ) {

	if ( a === b ) return true;
	if ( a.length !== b.length ) return false;
	for ( let i = 0; i < a.length; i ++ ) if ( a[ i ] !== b[ i ] ) return false;
	return true;

}

// Sorted times without repeats. The channels of a capture mostly share theirs.
export function mergeTimes( lists ) {

	const distinct = [];
	for ( const list of lists ) if ( list.length && ! distinct.slice( - 4 ).some( other => equal( other, list ) ) ) distinct.push( list );
	if ( ! distinct.length ) return new Float64Array();
	const once = list => list.some( ( value, i ) => i && value - list[ i - 1 ] <= 1e-6 ) ? list.filter( ( value, i ) => ! i || value - list[ i - 1 ] > 1e-6 ) : list;
	if ( distinct.length < 2 ) return once( distinct[ 0 ] );
	const all = new Float64Array( distinct.reduce( ( sum, list ) => sum + list.length, 0 ) );
	let offset = 0;
	for ( const list of distinct ) {

		all.set( list, offset );
		offset += list.length;

	}
	all.sort();
	return once( all );

}

// The first index at or after a time.
export function firstAt( times, time ) {

	let low = 0, high = times.length;
	while ( low < high ) {

		const middle = ( low + high ) >> 1;
		if ( times[ middle ] < time ) low = middle + 1;
		else high = middle;

	}
	return low;

}

export const groupId = ( strip, channel ) => strip + '\n' + channel;

// known holds the strip's last few lists of times, because the channels of a capture mostly share theirs.
function channelRow( clip, track, name, known ) {

	const { target } = track, channel = target ? targetId( target ) : track.name;
	const row = { kind: 'channel', id: groupId( clip.id, channel ), clip, channel, track, captured: ! target, ...name };
	Object.defineProperty( row, 'times', { configurable: true, get() {

		const source = timesOf( track );
		let value = known.find( item => equal( item.source, source ) )?.value;
		if ( ! value ) {

			known.unshift( { source, value: value = sceneTimes( clip, source ) } );
			known.length = Math.min( known.length, 4 );

		}
		Object.defineProperty( row, 'times', { value } );
		return value;

	} } );
	return row;

}

function groupRow( kind, id, label, children, extra ) {

	const row = { kind, id, label, children, leaves: children.flatMap( child => child.leaves ?? [ child ] ), ...extra };
	Object.defineProperty( row, 'times', { configurable: true, get() {

		const value = { at: mergeTimes( children.map( child => child.times.at ) ) };
		Object.defineProperty( row, 'times', { value } );
		return value;

	} } );
	return row;

}

const gather = ( items, key ) => {

	const groups = new Map();
	for ( const item of items ) groups.set( key( item ), [ ...( groups.get( key( item ) ) ?? [] ), item ] );
	return [ ...groups ];

};

// describe( clip, track ) names a track: { object, objectName, bone, property }.
// capture( clip ) gives the AnimationClip a captured strip plays.
export function buildRows( doc, { describe, capture, filter = '', only } ) {

	const words = filter.toLowerCase().split( /\s+/ ).filter( Boolean ), strips = [];
	for ( const clip of doc.clips ) {

		const tracks = clip.animation ? capture( clip )?.tracks ?? [] : clipTracks( doc, clip );
		const known = [], leaves = tracks.map( track => channelRow( clip, track, describe( clip, track ), known ) ).filter( row => {

			if ( only && ! only.has( row.object ) ) return false;
			const text = [ clip.name, row.objectName, row.bone, row.property ].join( ' ' ).toLowerCase();
			return words.every( word => text.includes( word ) );

		} );
		if ( ! leaves.length && ( only || words.length ) ) continue;
		const objects = gather( leaves, row => row.object ).map( ( [ object, rows ] ) => {

			const children = gather( rows, row => row.bone ?? '' ).flatMap( ( [ bone, channels ] ) => {

				for ( const row of channels ) row.label = bone && channels.length < 2 ? bone + ' · ' + row.property : row.property;
				return bone && channels.length > 1 ? [ groupRow( 'bone', groupId( clip.id, object + '\n' + bone ), bone, channels ) ] : channels;

			} );
			return groupRow( 'object', groupId( clip.id, object ), rows[ 0 ].objectName, children );

		} );
		// A strip that animates one object needs no row for it.
		const label = clip.name + ( objects.length === 1 ? ' · ' + objects[ 0 ].label : '' );
		strips.push( groupRow( 'strip', clip.id, label, objects.length === 1 ? objects[ 0 ].children : objects, { clip, captured: !! clip.animation } ) );

	}
	return groupRow( 'summary', 'summary', 'Summary', strips );

}

// The rows that show, given the ids of the open ones.
export function visibleRows( root, isOpen ) {

	const rows = [];
	const add = ( row, depth ) => {

		rows.push( Object.assign( row, { depth } ) );
		if ( row.children && isOpen( row ) ) for ( const child of row.children ) add( child, depth + 1 );

	};
	add( root, 0 );
	return rows;

}
