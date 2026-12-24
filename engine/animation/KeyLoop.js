import { multiplyQuaternions } from './StripBlend.js';
import { clipCycle, clipScale, clipTracks, putKey, slerpArrays, valueAt } from './TimelineData.js';
import { findStrip } from './TimelineEdit.js';

// Make strips repeat without a jump. Every keyed channel ends as it begins:
// positions, rotations, and any other value.

// 'end' moves the end to the start, 'start' the start to the end, 'middle'
// both halfway. 'mirror' leaves the motion alone and adds it again backwards.
export const LOOP_MODES = [ 'end', 'start', 'middle', 'mirror' ];

const TAU = 2 * Math.PI;
const numeric = value => Number.isFinite( value ) || Array.isArray( value ) && value.length > 0 && value.every( Number.isFinite );
const isTurn = track => track.target.property === 'quaternion';
const isAngle = track => track.target.property === 'rotation' && [ 'object', undefined ].includes( track.target.kind );
const inverse = ( [ x, y, z, w ] ) => [ - x, - y, - z, w ];
const same = ( a, b ) => JSON.stringify( a ) === JSON.stringify( b );

// A rotation as an axis times an angle, the short way round, and back.
function toVector( [ x, y, z, w ] ) {

	const sign = w < 0 ? - 1 : 1, length = Math.hypot( x, y, z ), scale = length > 1e-9 ? 2 * Math.atan2( length, w * sign ) / length * sign : 2 * sign;
	return [ x * scale, y * scale, z * scale ];

}

function fromVector( vector ) {

	const angle = Math.hypot( ...vector ), scale = angle > 1e-9 ? Math.sin( angle / 2 ) / angle : .5;
	return [ ...vector.map( item => item * scale ), Math.cos( angle / 2 ) ];

}

// blend is how many seconds of a recorded motion bend to meet the other end.
// Where a channel has only a few keys, just its first or last one changes.
export function loopStrips( doc, strips, { mode = 'end', blend = 1 } = {} ) {

	if ( ! LOOP_MODES.includes( mode ) ) throw new Error( `mode must be one of: ${ LOOP_MODES.join( ', ' ) }.` );
	if ( ! ( blend > 0 ) ) throw new Error( 'Choose a blend of more than 0 seconds.' );
	const done = new Set();
	let changed = 0;
	for ( const id of strips ) {

		const clip = findStrip( doc, id ), tracks = clipTracks( doc, clip ).filter( track => ! done.has( track ) && track.keys.length > 1 );
		const frame = 1 / ( doc.fps || 30 ) / clipScale( clip ), start = clip.sourceOffset ?? 0, end = start + clipCycle( clip );
		if ( mode === 'mirror' ) {

			if ( ! tracks.length ) continue;
			if ( clip.action && doc.clips.some( other => other !== clip && other.action === clip.action ) ) throw new Error( 'Other strips play this action. Make it single user first.' );
			for ( const track of tracks ) track.keys = mirrored( track.keys, end );
			if ( clip.sourceDuration > 0 ) clip.sourceDuration *= 2;
			clip.duration *= 2;

		} else for ( const track of tracks ) closeTrack( track, { mode, start, end, frame, blend: blend / clipScale( clip ) } );
		for ( const track of tracks ) done.add( track );
		changed += tracks.length;

	}
	return changed;

}

function mirrored( keys, end ) {

	const list = keys.filter( key => key.time < end + 1e-6 );
	// A recording stops a frame short of the end. It holds there, then turns back.
	const back = list.map( ( key, i ) => {

		const { inTangent, outTangent, easing, ...rest } = key, before = list[ i - 1 ], next = { ...rest, time: 2 * end - key.time };
		// A key's interpolation is that of the stretch after it, which here is the one before.
		if ( before ) {

			next.interpolation = before.interpolation;
			if ( before.easing ) next.easing = { in: 'out', out: 'in' }[ before.easing ] ?? before.easing;

		}
		const turn = slope => Array.isArray( slope ) ? slope.map( item => - item ) : - slope;
		if ( outTangent !== undefined ) next.inTangent = turn( outTangent );
		if ( inTangent !== undefined ) next.outTangent = turn( inTangent );
		return next;

	} ).reverse();
	return [ ...list, ...back.filter( key => key.time > list.at( - 1 ).time + 1e-6 ) ];

}

function closeTrack( track, { mode, start, end, frame, blend } ) {

	const { keys } = track, turned = isTurn( track ), near = 1.5 * frame;
	// Where the channel starts and stops moving. Before and after that it holds still.
	const from = Math.abs( keys[ 0 ].time - start ) < near ? start : keys[ 0 ].time, to = Math.abs( keys.at( - 1 ).time - end ) < near ? end : keys.at( - 1 ).time;
	const length = to - from, reach = Math.min( blend, mode === 'middle' ? length / 2 : length );
	const inside = ( a, b ) => keys.filter( key => key.time > a && key.time < b ).length;
	const dense = numeric( keys[ 0 ].value ) && keys.length > 6 && inside( from, to ) * 4 * frame > length && inside( to - reach, to ) > 2;
	if ( ! dense ) return closeKeys( track, mode );

	// The value and speed at each end. A recording can stop a frame short, so its end goes on a little.
	const read = time => [ valueAt( keys, time, turned ) ].flat(), step = Math.min( 3 * frame, length / 4 );
	const speed = ( a, b ) => turned ? toVector( multiplyQuaternions( inverse( read( a ) ), read( b ) ) ).map( item => item / ( b - a ) ) : read( b ).map( ( item, part ) => ( item - read( a )[ part ] ) / ( b - a ) );
	const move = ( value, change ) => turned ? multiplyQuaternions( value, fromVector( change ) ) : value.map( ( item, part ) => item + change[ part ] );
	const first = keys[ 0 ].time, last = keys.at( - 1 ).time, slow = speed( first, first + step ), fast = speed( last - step, last );
	const head = move( read( first ), slow.map( item => item * ( from - first ) ) ), tail = move( read( last ), fast.map( item => item * ( to - last ) ) );
	const apart = ( a, b ) => turned ? toVector( multiplyQuaternions( inverse( a ), b ) ) : b.map( ( item, part ) => {

		const away = item - a[ part ];
		return isAngle( track ) ? away - Math.round( away / TAU ) * TAU : away; // the nearest turn that looks the same

	} );
	const share = { end: 1, start: 0, middle: .5 }[ mode ], pace = slow.map( ( item, part ) => item * share + fast[ part ] * ( 1 - share ) );
	// A rotation's speed is about its own axes, which the change turns too.
	const carried = ( speed, change ) => turned ? multiplyQuaternions( multiplyQuaternions( inverse( fromVector( change ) ), [ ...speed, 0 ] ), fromVector( change ) ).slice( 0, 3 ) : speed;
	const change = ( at, way, value, goal, part, own ) => {

		const by = apart( value, goal ).map( item => item * part ), kept = carried( own, by );
		changes.push( { at, way, by, turn: pace.map( ( item, part ) => item - kept[ part ] ) } );

	};
	const changes = [];
	if ( share ) change( to, 1, tail, head, share, fast );
	if ( share < 1 ) change( from, - 1, head, tail, 1 - share, slow );
	const next = { ...track, keys: keys.map( key => ( { ...key } ) ) };
	for ( const [ time, value ] of [ [ from, head ], [ to, tail ] ] ) if ( ! next.keys.some( key => Math.abs( key.time - time ) < frame / 4 ) ) putKey( next, time, Array.isArray( keys[ 0 ].value ) ? value : value[ 0 ], keys.at( - 1 ).interpolation );
	for ( const { at, way, by, turn } of changes ) for ( const key of next.keys ) {

		// A cubic from nothing to the whole change, which also arrives at the other end's speed.
		const u = 1 - Math.abs( key.time - at ) / reach;
		if ( u <= 0 ) continue;
		const whole = u * u * ( 3 - 2 * u ), lean = u * u * ( u - 1 ) * reach * way;
		const value = move( [ key.value ].flat(), by.map( ( item, part ) => item * whole + turn[ part ] * lean ) );
		key.value = Array.isArray( key.value ) ? value : value[ 0 ];
		if ( ! turned && key.interpolation === 'bezier' ) {

			key.handles = 'auto';
			delete key.inTangent;
			delete key.outTangent;

		}

	}
	track.keys = next.keys;

}

// A few keys: the ends share one value, and one slope where the curve is smooth.
function closeKeys( track, mode ) {

	const { keys } = track, first = keys[ 0 ], last = keys.at( - 1 ), list = numeric( first.value ) && numeric( last.value );
	const near = ( value, to ) => isAngle( track ) ? value + Math.round( ( to - value ) / TAU ) * TAU : value;
	const each = ( value, to, change = near ) => Array.isArray( value ) ? value.map( ( item, part ) => change( item, to[ part ] ) ) : change( value, to );
	if ( same( first.value, last.value ) && first.interpolation !== 'bezier' ) return;
	if ( mode === 'middle' && list ) {

		const middle = isTurn( track ) ? slerpArrays( first.value, last.value, .5 ) : each( each( first.value, last.value ), last.value, ( a, b ) => ( a + b ) / 2 );
		last.value = middle;
		first.value = isTurn( track ) ? middle.slice() : each( middle, first.value );

	} else if ( mode === 'start' ) first.value = list && ! isTurn( track ) ? each( last.value, first.value ) : structuredClone( last.value );
	else last.value = list && ! isTurn( track ) ? each( first.value, last.value ) : structuredClone( first.value );
	if ( ! list || isTurn( track ) || keys.length < 3 || first.interpolation !== 'bezier' || keys.at( - 2 ).interpolation !== 'bezier' ) return;
	const slope = part => {

		const read = key => part === undefined ? key.value : key.value[ part ], before = keys.at( - 2 ), after = keys[ 1 ];
		const left = ( read( last ) - read( before ) ) / ( last.time - before.time ), right = ( read( after ) - read( first ) ) / ( after.time - first.time );
		return left * right <= 0 ? 0 : Math.sign( left ) * Math.min( Math.abs( left + right ) / 2, 3 * Math.min( Math.abs( left ), Math.abs( right ) ) );

	};
	const both = Array.isArray( first.value ) ? first.value.map( ( _, part ) => slope( part ) ) : slope();
	for ( const key of [ first, last ] ) Object.assign( key, { handles: 'aligned', inTangent: structuredClone( both ), outTangent: structuredClone( both ) } );

}
