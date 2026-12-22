import { clipInfluence, clipSourceTime, clipTracks } from './TimelineData.js';

// Strips outside their own time still show when they hold: 'hold' keeps the
// first frame before the strip and the last one after it, 'holdForward' only
// the last one. A strip that sets neither shows nothing outside its time.
export const EXTRAPOLATION = [ 'nothing', 'hold', 'holdForward' ];

export function trackSettings( data, layer = 0 ) {

	return data.tracks?.find( track => track.layer === layer ) ?? { layer };

}

const subjects = new WeakMap(); // tracks -> object ids

function stripSubjects( data, clip ) {

	if ( clip.target ) return new Set( [ clip.target ] );
	const tracks = clipTracks( data, clip );
	let ids = subjects.get( tracks );
	if ( ! ids || ids.count !== tracks.length ) {

		ids = new Set( tracks.map( track => track.target.object ) );
		ids.count = tracks.length;
		subjects.set( tracks, ids );

	}
	return clip.animation ? new Set( [ ...ids, clip.animation.object ] ) : ids;

}

function sharesSubject( data, a, b ) {

	const other = stripSubjects( data, b );
	return [ ...stripSubjects( data, a ) ].some( id => other.has( id ) );

}

// The strips that show at a time, lowest layer first, each with the source
// time to read and its weight. Muted strips and tracks are left out, and while
// any track is solo only solo tracks play.
export function activeStrips( data, time ) {

	const solo = data.tracks?.some( track => track.solo );
	const playing = [];
	for ( const clip of data.clips ) {

		const track = data.tracks && trackSettings( data, clip.layer ?? 0 );
		if ( ! clip.mute && ! track?.mute && ( ! solo || track.solo ) ) playing.push( clip );

	}
	const strips = [];
	playing.forEach( ( clip, order ) => {

		const end = clip.start + clip.duration;
		let at = time, held = 0;
		if ( time < clip.start || time > end ) {

			const mode = clip.extrapolate ?? 'nothing';
			if ( mode === 'nothing' || time < clip.start && mode !== 'hold' ) return;
			// On one track, a strip holds only until the next one that animates the same thing.
			const blocked = playing.some( other => other !== clip && ( other.layer ?? 0 ) === ( clip.layer ?? 0 ) &&
				( time < clip.start ? other.start < clip.start : other.start <= time && other.start >= clip.start && other.start + other.duration > end ) &&
				sharesSubject( data, clip, other ) );
			if ( blocked ) return;
			at = time < clip.start ? clip.start : end;
			held = 1;

		}
		const weight = clipInfluence( clip, at - clip.start );
		if ( weight ) strips.push( { clip, sourceTime: clipSourceTime( clip, at ), weight, held, order } );

	} );
	return strips.sort( ( a, b ) => ( a.clip.layer ?? 0 ) - ( b.clip.layer ?? 0 ) || b.held - a.held || a.order - b.order );

}
