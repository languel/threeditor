// How a dance is written down, and how it becomes clips on threeditor's timeline.
//
// A part is a list of moves, in seconds of the television film (about 1968–70), so that every entry can be checked against it:
//
//   [ 54, 54.6, { R: UP, look: - 20 } ]        between 54 and 54.6 the right arm goes up and the head turns
//   [ 62, { turn: - 90 } ]                     it is so at 62 (a start, or a cut)
//   { path: [ [ 50, 0, - 3 ], [ 53, 0, .4 ] ], face: 'along' | null }   the way across the floor
//   { circle: [ 0, 0, 1.2 ], from: 0, to: - 360, time: [ 74, 82 ], face: 'along' }
//   { through: { turn: [ [ 70, 0 ], [ 70.4, - 25 ] ] } }   a smooth run through values read one by one
//
// Values are the figure's channels (see figure.js). arms sets both arms at once, L and R one of them.

import { valueAt } from '../../../engine/animation/TimelineData.js';
import { CHANNELS } from './figure.js';

export const channels = values => {

	const out = {};
	for ( const [ key, value ] of Object.entries( values ) ) {

		if ( key === 'arms' ) for ( const side of [ 'L', 'R' ] ) for ( const k in value ) out[ side + k ] = value[ k ];
		else if ( key === 'L' || key === 'R' ) for ( const k in value ) out[ key + k ] = value[ k ];
		else out[ key ] = value;

	}
	for ( const key in out ) if ( ! ( key in CHANNELS ) && ! [ 'x', 'z', 'turn' ].includes( key ) ) throw new Error( `A figure has no channel “${ key }”` );
	return out;

};

// moves => { channel: keys }, with times from the start of the section.
export function readPart( moves, start ) {

	const tracks = {};
	const key = ( name, time, value, interpolation ) => {

		const keys = tracks[ name ] ??= [], last = keys.at( - 1 ), at = Math.round( ( time - start ) * 1000 ) / 1000;
		if ( last && at < last.time - 1e-6 ) throw new Error( `${ name } at ${ time }: moves of one channel must follow each other` );
		if ( last && at - last.time < 1e-6 ) { last.value = value; if ( interpolation ) Object.assign( last, style( interpolation ) ); return; }
		keys.push( { time: at, value: Math.round( value * 1e4 ) / 1e4, ...style( interpolation ) } );

	};
	const style = interpolation => interpolation === 'bezier' ? { interpolation, handles: 'auto' } : { interpolation: interpolation ?? 'sine' };
	for ( const move of moves ) {

		if ( move.path || move.circle ) { readPath( move, key, tracks, start ); continue; }
		if ( move.through ) { for ( const name in move.through ) for ( const [ time, value ] of move.through[ name ] ) key( name, time, value, 'bezier' ); continue; }
		const [ from, to, values, interpolation ] = typeof move[ 1 ] === 'number' ? move : [ move[ 0 ], move[ 0 ], move[ 1 ] ];
		for ( const [ name, value ] of Object.entries( channels( values ) ) ) {

			// A move that begins before the last one is over takes over from there.
			const keys = tracks[ name ], at = from - start;
			if ( keys?.length && keys.at( - 1 ).time > at + 1e-6 ) {

				const value = valueAt( keys, at );
				while ( keys.length && keys.at( - 1 ).time > at - 1e-6 ) keys.pop();
				key( name, from, value, interpolation );

			}
			if ( to > from ) key( name, from, tracks[ name ]?.length ? valueAt( tracks[ name ], from - start ) : CHANNELS[ name ] ?? 0, interpolation );
			else if ( tracks[ name ]?.length ) key( name, from - .001, valueAt( tracks[ name ], from - start - .001 ) );
			key( name, to, value, interpolation );

		}

	}
	// Two keys a thousandth of a second apart are a cut: nothing lies between them, and neither side bends towards the other.
	for ( const keys of Object.values( tracks ) ) for ( let i = 1; i < keys.length; i ++ ) if ( keys[ i ].time - keys[ i - 1 ].time < .0015 ) {

		keys[ i - 1 ].interpolation = 'hold';
		delete keys[ i - 1 ].handles;
		delete keys[ i ].handles;

	}
	return tracks;

}

function readPath( { path, circle, from = 0, to = 360, time, face = null, ease = false }, key, tracks, start ) {

	let points = path;
	if ( circle ) {

		// x to the right and z to the front as seen from the house; angles from the front, to the right.
		const [ cx, cz, r0, r1 = r0 ] = circle, n = Math.max( 4, Math.ceil( Math.abs( to - from ) / 20 ) );
		points = Array.from( { length: n + 1 }, ( _, i ) => {

			const t = i / n, a = ( from + ( to - from ) * ( ease ? t * t * ( 3 - 2 * t ) : t ) ) * Math.PI / 180, r = r0 + ( r1 - r0 ) * t;
			return [ time[ 0 ] + ( time[ 1 ] - time[ 0 ] ) * t, cx + Math.sin( a ) * r, cz + Math.cos( a ) * r ];

		} );

	}
	let turn = tracks.turn?.length ? valueAt( tracks.turn, points[ 0 ][ 0 ] - start ) : 0;
	points.forEach( ( [ t, x, z ], i ) => {

		key( 'x', t, x, 'bezier' );
		key( 'z', t, z, 'bezier' );
		if ( face !== 'along' ) return;
		const a = points[ Math.max( 0, i - 1 ) ], b = points[ Math.min( points.length - 1, i + 1 ) ];
		let way = Math.atan2( b[ 1 ] - a[ 1 ], b[ 2 ] - a[ 2 ] ) * 180 / Math.PI;
		way += 360 * Math.round( ( turn - way ) / 360 );
		key( 'turn', t, turn = way, 'bezier' );

	} );

}

// A piece of a dance that is written in full, as a passage of its own.
export function excerpt( dance, [ from, to ] ) {

	const { camera } = dance, mix = t => {

		const next = camera.findIndex( key => key.t > t ), a = camera.at( next < 0 ? - 1 : next - 1 ), b = next < 0 || camera[ next ].cut ? a : camera[ next ], k = b === a ? 0 : ( t - a.t ) / ( b.t - a.t );
		return { t, from: a.from.map( ( v, i ) => v + ( b.from[ i ] - v ) * k ), to: a.to.map( ( v, i ) => v + ( b.to[ i ] - v ) * k ), fov: camera.findLast( key => key.fov && key.t <= t ).fov };

	};
	const inside = camera.filter( key => key.t > from + .02 && key.t < to - .02 );
	return { ...dance, film: [ from, to ], whole: dance.film, camera: [ mix( from ), ...inside, ...( inside.at( - 1 )?.cut ? [] : [ mix( to ) ] ) ] };

}

// The keys between two times, counted from the first of them.
export function cutTracks( tracks, from, to ) {

	const out = {};
	for ( const [ name, keys ] of Object.entries( tracks ) ) {

		const before = keys.findLast( key => key.time <= from ) ?? keys[ 0 ], own = keys.filter( key => key.time > from + 1e-3 && key.time < to - 1e-3 ), round = value => Math.round( value * 1e4 ) / 1e4;
		out[ name ] = [ { ...before, time: 0, value: round( valueAt( keys, from ) ) }, ...own.map( key => ( { ...key, time: Math.round( ( key.time - from ) * 1000 ) / 1000 } ) ), { ...( own.at( - 1 ) ?? before ), time: Math.round( ( to - from ) * 1000 ) / 1000, value: round( valueAt( keys, to ) ) } ];

	}
	return out;

}

// A part is there for the whole passage, or only from and to a time: { from, to, moves }. Gives its clip's start and end
// in film seconds and its tracks, cut to the passage; null when it has no share in it.
export function readShare( part, film, whole = film ) {

	const { from = whole[ 0 ], to = whole[ 1 ], moves } = Array.isArray( part ) ? { moves: part } : part;
	const start = Math.max( from, film[ 0 ] ), end = Math.min( to, film[ 1 ] );
	if ( end <= start ) return null;
	const tracks = readPart( moves, from );
	return { start, end, tracks: from === start && to === end && whole === film ? tracks : cutTracks( tracks, start - from, end - from ) };

}

// The clip that carries a part: tracks on the performer object.
export function partClip( { id, name, object, start, duration, tracks, layer } ) {

	const list = [], RAD = Math.PI / 180, x = tracks.x ?? [ { time: 0, value: 0 } ], z = tracks.z ?? [ { time: 0, value: 0 } ], turn = tracks.turn ?? [ { time: 0, value: 0 } ];
	const times = [ ...new Set( [ ...x, ...z ].map( key => key.time ) ) ].sort( ( a, b ) => a - b );
	const at = ( keys, time ) => keys.find( key => key.time === time );
	list.push( { target: { kind: 'object', object, property: 'position' }, keys: times.map( time => {

		const known = at( x, time ) ?? at( z, time );
		return { ...known, value: [ valueAt( x, time ), 0, valueAt( z, time ) ].map( v => Math.round( v * 1e4 ) / 1e4 ) };

	} ) } );
	list.push( { target: { kind: 'object', object, property: 'rotation' }, keys: turn.map( key => ( { ...key, value: [ 0, Math.round( key.value * RAD * 1e5 ) / 1e5, 0 ] } ) ) } );
	for ( const name in tracks ) if ( ! [ 'x', 'z', 'turn' ].includes( name ) ) list.push( { target: { kind: 'userData', object, property: 'dance.' + name }, keys: tracks[ name ] } );
	return { id, name, start, duration, ...( layer ? { layer } : {} ), tracks: list };

}

// The other way round: what a figure is asked to do, read from the clip's keys at any time. The timeline stays the only
// place where the dance is kept, and what is edited there is what is danced.
export function clipScore( clip, object ) {

	const tracks = clip.tracks.filter( ( { target } ) => target.object === object.uuid ), named = [], find = property => tracks.find( ( { target } ) => target.kind !== 'userData' && target.property === property )?.keys;
	for ( const { target, keys } of tracks ) if ( target.kind === 'userData' && target.property.startsWith( 'dance.' ) && keys.length ) named.push( [ target.property.slice( 6 ), keys ] );
	const position = find( 'position' ), rotation = find( 'rotation' ), DEG = 180 / Math.PI;
	return {
		start: clip.start, end: clip.start + clip.duration,
		sample( time ) {

			const local = Math.min( clip.duration, Math.max( 0, time - clip.start ) ), out = { ...CHANNELS };
			const p = position?.length ? valueAt( position, local ) : object.position.toArray(), r = rotation?.length ? valueAt( rotation, local )[ 1 ] : object.rotation.y;
			out.x = p[ 0 ];
			out.z = p[ 2 ];
			out.turn = r * DEG;
			for ( const [ name, keys ] of named ) out[ name ] = valueAt( keys, local );
			return out;

		}
	};

}
