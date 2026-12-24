import { clipSceneTimes } from './TimelineData.js';
import { trimStripStart } from './TimelineEdit.js';

// Keys for a gesture performed while the timeline plays: every pass of the
// loop writes over the last one, frame by frame.

// The frames playback went over between two keys, as inclusive [ from, to ]
// spans without the two keyed frames. A jump against the direction is a loop.
export function sweptFrames( from, to, direction, { first, last } ) {

	const spans = direction > 0 ?
		to >= from ? [ [ from + 1, to - 1 ] ] : [ [ from + 1, last ], [ first, to - 1 ] ] :
		to <= from ? [ [ to + 1, from - 1 ] ] : [ [ first, from - 1 ], [ to + 1, last ] ];
	return spans.filter( ( [ a, b ] ) => b >= a );

}

// Removes a track's keys on those frames.
export function clearFrames( track, clip, spans, fps ) {

	if ( ! spans.length ) return;
	track.keys = track.keys.filter( key => ! clipSceneTimes( clip, key.time ).some( at => {

		const frame = at * fps;
		return spans.some( ( [ from, to ] ) => frame > from - .5 && frame < to + .5 );

	} ) );

}

// Makes a strip begin earlier while its keys stay at the same scene times.
export function startEarlier( clip, time ) {

	const by = clip.start - time;
	if ( by <= 0 ) return clip;
	if ( clip.action || clip.animation || clip.reverse || clip.sourceDuration > 0 ) return trimStripStart( clip, time );
	const scale = clip.scale > 0 ? clip.scale : 1;
	for ( const track of clip.tracks ) for ( const key of track.keys ) key.time += by / scale;
	clip.start = time;
	clip.duration += by;
	return clip;

}

// The same rotation written with the Euler angles nearest to the previous
// ones, so that values between two keys do not spin the long way round.
export function nearestEuler( value, previous, order = 'XYZ' ) {

	const turn = 2 * Math.PI, middle = 'XYZ'.indexOf( order[ 1 ] );
	const near = angles => angles.map( ( angle, i ) => angle + Math.round( ( previous[ i ] - angle ) / turn ) * turn );
	const distance = angles => angles.reduce( ( sum, angle, i ) => sum + Math.abs( angle - previous[ i ] ), 0 );
	const same = near( value ), flipped = near( value.map( ( angle, i ) => i === middle ? Math.PI - angle : angle + Math.PI ) );
	return distance( flipped ) < distance( same ) - 1e-9 ? flipped : same;

}
