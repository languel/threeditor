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

	const { kind, object, property, slot, scriptId, constraintId, index, map, component } = target;
	const id = [ kind, object, property, slot, scriptId || constraintId || index, ...( map ? [ map ] : [] ) ];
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

export function valueAt( keys, time ) {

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
	if ( a.interpolation === 'bezier' && Number.isFinite( a.value ) && Number.isFinite( b.value ) ) {

		const slope = ( b.value - a.value ) / length;
		const outgoing = Number.isFinite( a.outTangent ) ? a.outTangent : slope;
		const incoming = Number.isFinite( b.inTangent ) ? b.inTangent : slope;
		const u = 1 - t;
		return u ** 3 * a.value + 3 * u * u * t * ( a.value + outgoing * length / 3 ) +
			3 * u * t * t * ( b.value - incoming * length / 3 ) + t ** 3 * b.value;

	}
	if ( typeof a.value !== 'number' && ! Array.isArray( a.value ) && ! /^#[\da-f]{6}$/i.test( a.value ) ) return a.value;
	return mixTimelineValues( a.value, b.value, a.interpolation === 'ease' ? t * t * ( 3 - 2 * t ) : t );

}

export function putKey( track, time, value, interpolation = 'linear' ) {

	const key = track.keys.find( key => Math.abs( key.time - time ) < 1e-6 );
	if ( key ) key.value = value;
	else track.keys.push( { time, value, interpolation } );
	track.keys.sort( ( a, b ) => a.time - b.time );

}

export const clipSourceTime = ( clip, time ) => time - clip.start + ( clip.sourceOffset ?? 0 );
export const clipSceneTime = ( clip, time ) => time + clip.start - ( clip.sourceOffset ?? 0 );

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
	const offset = clipSourceTime( clip, time );
	const later = edit === 'split' ? { ...structuredClone( clip ), id, name: clip.name + ' B' } : clip;
	later.start = time;
	later.duration = end - time;
	later.sourceOffset = offset;
	if ( edit === 'split' ) {

		clip.duration = time - start;
		later.fadeIn = clip.fadeOut = 0;

	}
	return later;

}
