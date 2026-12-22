import { ease } from './Easing.js';

// Timing and interpolation model adapted from ArtistModelStudio's parameter lanes.
export function timelineData( scene ) {

	return scene.userData.timeline || { fps: 30, clips: [] };

}

export function timelineEnd( data ) {

	return Math.max( 0, ...data.clips.map( clip => clip.start + clip.duration ) );

}

// Blender's scene frame range. frameStart and frameEnd are optional; without
// frameEnd the range ends with the last clip.
export function timelineFrameRange( data ) {

	const fps = data.fps || 30;
	const start = Number.isFinite( data.frameStart ) ? Math.max( 0, data.frameStart ) : 0;
	const end = Number.isFinite( data.frameEnd ) ? data.frameEnd : Math.ceil( timelineEnd( data ) * fps - 1e-6 );
	return { start, end: Math.max( start, end ) };

}

// The camera bound to the last marker at or before time (Bind Camera to
// Markers); before the first bound marker, that marker's camera.
export function markerCamera( data, time ) {

	const bound = ( data.markers || [] ).filter( marker => marker.camera ).sort( ( a, b ) => a.frame - b.frame );
	if ( ! bound.length ) return undefined;
	const frame = time * ( data.fps || 30 ) + 1e-6;
	return ( bound.findLast( marker => marker.frame <= frame ) || bound[ 0 ] ).camera;

}

export function targetId( target ) {

	const { kind, object, property, slot, scriptId, constraintId, index, map, bone, component } = target;
	// A bone channel is known by its bone's name; boneId only helps to find a renamed bone.
	const id = [ kind, object, property, slot, scriptId || constraintId || index, ...( map ? [ map ] : [] ), ...( bone ? [ bone ] : [] ) ];
	// component addresses one axis of a vector property, such as position.x.
	if ( Number.isInteger( component ) ) id.push( { component } );
	return JSON.stringify( id );

}

export function mixTimelineValues( a, b, u ) {

	if ( u >= 1 ) return b;
	if ( u <= 0 ) return a;
	if ( typeof a === 'number' && typeof b === 'number' ) return a + ( b - a ) * u;
	if ( Array.isArray( a ) && Array.isArray( b ) && a.length === b.length ) return a.map( ( value, i ) => mixTimelineValues( value, b[ i ], u ) );
	if ( /^#[\da-f]{6}$/i.test( a ) && /^#[\da-f]{6}$/i.test( b ) ) {

		const channels = [ 1, 3, 5 ].map( i => Math.round( mixTimelineValues( parseInt( a.slice( i, i + 2 ), 16 ), parseInt( b.slice( i, i + 2 ), 16 ), u ) ) );
		return '#' + channels.map( value => value.toString( 16 ).padStart( 2, '0' ) ).join( '' );

	}
	return u >= .5 ? b : a;

}

// Shortest-path slerp between two [ x, y, z, w ] arrays. t may leave 0..1, so
// slerpArrays( identity, q, t ) is q to the power t.
export function slerpArrays( a, b, t ) {

	let [ x, y, z, w ] = b;
	let cos = a[ 0 ] * x + a[ 1 ] * y + a[ 2 ] * z + a[ 3 ] * w;
	if ( cos < 0 ) [ x, y, z, w, cos ] = [ - x, - y, - z, - w, - cos ];
	let from = 1 - t, to = t;
	if ( cos < 1 - 1e-10 ) {

		const angle = Math.acos( cos ), sin = Math.sin( angle );
		from = Math.sin( ( 1 - t ) * angle ) / sin;
		to = Math.sin( t * angle ) / sin;

	}
	const mixed = [ a[ 0 ] * from + x * to, a[ 1 ] * from + y * to, a[ 2 ] * from + z * to, a[ 3 ] * from + w * to ];
	const length = Math.hypot( ...mixed ) || 1;
	return mixed.map( value => value / length );

}

// The slope of a Bézier key's handle, in units per second. part picks one
// number of a vector. 'auto' handles follow the keys around them without
// overshooting; a handle without a slope points straight at the next key.
export function handleSlope( keys, index, side, part ) {

	const key = keys[ index ], before = keys[ index - 1 ], after = keys[ index + 1 ];
	const read = key => part === undefined ? key.value : key.value[ part ];
	const slope = ( a, b ) => ( read( b ) - read( a ) ) / ( b.time - a.time );
	if ( key.handles === 'auto' ) {

		if ( ! before || ! after ) return 0;
		const left = slope( before, key ), right = slope( key, after );
		if ( left * right <= 0 ) return 0;
		const middle = slope( before, after ), limit = 3 * Math.min( Math.abs( left ), Math.abs( right ) );
		return Math.sign( middle ) * Math.min( Math.abs( middle ), limit );

	}
	const set = side === 'in' ? key.inTangent : key.outTangent;
	const own = Array.isArray( set ) ? set[ part ] : part === undefined ? set : undefined;
	if ( Number.isFinite( own ) ) return own;
	return side === 'in' ? before ? slope( before, key ) : 0 : after ? slope( key, after ) : 0;

}

const vector = value => Array.isArray( value ) && value.every( Number.isFinite );

// Quaternion keys ([ x, y, z, w ]) need slerp; pass quaternion = true for them.
export function valueAt( keys, time, quaternion = false ) {

	if ( ! keys.length ) return undefined;
	if ( time <= keys[ 0 ].time ) return keys[ 0 ].value;
	if ( time >= keys.at( -1 ).time ) return keys.at( -1 ).value;
	let lo = 0, hi = keys.length - 1;
	while ( hi - lo > 1 ) {

		const middle = ( lo + hi ) >> 1;
		if ( keys[ middle ].time <= time ) lo = middle;
		else hi = middle;

	}
	const a = keys[ lo ], b = keys[ hi ];
	if ( a.interpolation === 'hold' ) return a.value;
	const length = b.time - a.time;
	const t = ( time - a.time ) / length;
	if ( a.interpolation === 'bezier' && ! quaternion ) {

		const curve = ( from, to, part ) => {

			const u = 1 - t;
			return u ** 3 * from + 3 * u * u * t * ( from + handleSlope( keys, lo, 'out', part ) * length / 3 ) +
				3 * u * t * t * ( to - handleSlope( keys, hi, 'in', part ) * length / 3 ) + t ** 3 * to;

		};
		if ( Number.isFinite( a.value ) && Number.isFinite( b.value ) ) return curve( a.value, b.value );
		if ( vector( a.value ) && vector( b.value ) && a.value.length === b.value.length ) return a.value.map( ( value, part ) => curve( value, b.value[ part ], part ) );

	}
	if ( typeof a.value !== 'number' && ! Array.isArray( a.value ) && ! /^#[\da-f]{6}$/i.test( a.value ) ) return a.value;
	const u = ease( a.interpolation, a.easing, t );
	if ( quaternion ) return slerpArrays( a.value, b.value, u );
	// Easing can overshoot, which numbers can follow and colors can't.
	const beyond = ( from, to ) => from + ( to - from ) * u;
	if ( Number.isFinite( a.value ) && Number.isFinite( b.value ) ) return beyond( a.value, b.value );
	if ( vector( a.value ) && vector( b.value ) && a.value.length === b.value.length ) return a.value.map( ( value, part ) => beyond( value, b.value[ part ] ) );
	return mixTimelineValues( a.value, b.value, u );

}

export function putKey( track, time, value, interpolation = 'linear' ) {

	const key = track.keys.find( key => Math.abs( key.time - time ) < 1e-6 );
	if ( key ) key.value = value;
	else track.keys.push( { time, value, interpolation } );
	track.keys.sort( ( a, b ) => a.time - b.time );

}

// The keyed tracks a strip plays: its action's when it names one (several
// strips can share an action), otherwise its own.
export function clipTracks( data, clip ) {

	return ( clip.action ? data.actions?.find( action => action.id === clip.action )?.tracks : clip.tracks ) || [];

}

// Strip time, as in Blender's NLA. A strip plays from start for duration
// seconds. scale stretches it (2 is half speed). sourceDuration is the length
// of one cycle in source seconds: a strip longer than its cycle repeats, and
// reverse plays each cycle backwards. phase is how far into a cycle it starts.
export const clipScale = clip => clip.scale > 0 ? clip.scale : 1;
export const clipCycle = clip => clip.sourceDuration > 0 ? clip.sourceDuration : clip.duration / clipScale( clip );
export const clipRepeat = clip => clip.duration / clipScale( clip ) / clipCycle( clip );

export function clipSourceTime( clip, time ) {

	let local = ( time - clip.start ) / clipScale( clip ) + ( clip.phase ?? 0 );
	const cycle = clipCycle( clip );
	if ( clip.sourceDuration > 0 && ( local < 0 || local >= cycle - 1e-9 ) ) {

		const wrapped = local - Math.floor( local / cycle + 1e-9 ) * cycle;
		// The strip's own end shows the end of its last cycle, not the start of the next.
		const last = time >= clip.start + clip.duration - 1e-9;
		local = last && wrapped < 1e-6 ? cycle : Math.max( 0, wrapped );

	}
	return ( clip.reverse ? cycle - local : local ) + ( clip.sourceOffset ?? 0 );

}

// The scene time that shows a source time, in the strip's first cycle.
export function clipSceneTime( clip, time ) {

	const local = time - ( clip.sourceOffset ?? 0 );
	return clip.start + ( ( clip.reverse ? clipCycle( clip ) - local : local ) - ( clip.phase ?? 0 ) ) * clipScale( clip );

}

// Every scene time inside the strip that shows a source time.
export function clipSceneTimes( clip, time ) {

	const first = clipSceneTime( clip, time ), end = clip.start + clip.duration;
	const inside = at => at >= clip.start - 1e-6 && at <= end + 1e-6;
	if ( ! ( clip.sourceDuration > 0 ) ) return inside( first ) ? [ first ] : [];
	const local = time - ( clip.sourceOffset ?? 0 );
	if ( local < - 1e-6 || local > clip.sourceDuration + 1e-6 ) return []; // trimmed out of the cycle
	const step = clip.sourceDuration * clipScale( clip ), times = [];
	// A cycle that would only start as the strip ends does not show.
	let cycle = clip.start - ( clip.phase ?? 0 ) * clipScale( clip );
	for ( let at = first; at <= end + 1e-6 && cycle < end - 1e-6; at += step, cycle += step ) if ( inside( at ) ) times.push( at );
	return times;

}

export function clipInfluence( clip, localTime ) {

	const fadeIn = clip.fadeIn > 0 ? localTime / clip.fadeIn : 1;
	const fadeOut = clip.fadeOut > 0 ? ( clip.duration - localTime ) / clip.fadeOut : 1;
	return Math.max( 0, Math.min( 1, fadeIn, fadeOut ) * Math.min( 1, clip.influence ?? 1 ) );

}

export function editTimelineClip( clip, edit, time, id, fps ) {

	const start = clip.start, end = start + clip.duration, min = 1 / fps;
	if ( edit === 'duplicate' ) return { ...structuredClone( clip ), id, name: clip.name + ' Copy', start: time };
	if ( time < start + min - 1e-6 || time > end - min + 1e-6 ) throw new Error( 'Place the playhead inside the clip.' );
	if ( edit === 'trimEnd' ) {

		clip.duration = time - start;
		return clip;

	}
	const offset = clip.sourceDuration > 0 ? undefined : clipSourceTime( clip, time );
	const later = edit === 'split' ? { ...structuredClone( clip ), id, name: clip.name + ' B' } : clip;
	// A strip with a cycle keeps it and starts part of the way through.
	if ( offset === undefined ) later.phase = ( ( clip.phase ?? 0 ) + ( time - start ) / clipScale( clip ) ) % clip.sourceDuration;
	else later.sourceOffset = offset;
	later.start = time;
	later.duration = end - time;
	if ( edit === 'split' ) {

		clip.duration = time - start;
		later.fadeIn = clip.fadeOut = 0;

	}
	return later;

}
