import { clipSceneTime, clipSourceTime, putKey, timelineData, valueAt } from '../../../engine/animation/TimelineData.js';

function poseClip( timeline, object, time ) {

	const clips = timeline.clips.filter( clip => clip.tracks?.some( track => track.vertexPose && track.target.object === object.uuid ) );
	return clips.findLast( clip => time >= clip.start && time <= clip.start + clip.duration ) ||
		clips.filter( clip => clip.start <= time ).sort( ( a, b ) => b.start - a.start )[ 0 ];

}

export function vertexPoseAt( scene, object, time ) {

	const clip = poseClip( timelineData( scene ), object, time );
	if ( ! clip ) return [];
	const local = clipSourceTime( clip, time );
	return clip.tracks.filter( track => track.target.kind === 'morph' && track.target.object === object.uuid && track.vertexPose )
		.map( track => ( {
			index: Number( track.target.property ), weight: valueAt( track.keys, local ) || 0,
			keyed: track.keys.some( key => key.value === 1 && Math.abs( key.time - local ) < 1e-6 )
		} ) );

}

// Pose keys are ordinary morph tracks. At each captured frame exactly one pose
// has unit weight, so the timeline crossfades neighboring vertex snapshots.
export function withVertexPoseKey( scene, object, time, index, name, makeId ) {

	const timeline = structuredClone( timelineData( scene ) );
	let clip = poseClip( timeline, object, time );
	if ( ! clip ) {

		clip = { id: makeId(), name: ( object.name || 'Mesh' ) + ' · Vertex Poses',
			start: 0, duration: 1 / timeline.fps, tracks: [] };
		timeline.clips.push( clip );

	}
	const local = clipSourceTime( clip, time );
	const targets = clip.tracks.filter( track => track.vertexPose && track.target.object === object.uuid );
	let channel = targets.find( track => track.target.property === String( index ) );
	if ( ! channel ) {

		channel = { vertexPose: true, target: { kind: 'morph', object: object.uuid, property: String( index ), label: 'Morph · ' + name }, keys: [] };
		const times = new Set( [ clipSourceTime( clip, clip.start ) ] );
		for ( const track of targets ) for ( const key of track.keys ) times.add( key.time );
		channel.keys = [ ...times ].sort( ( a, b ) => a - b ).map( time => ( { time, value: 0, interpolation: 'linear' } ) );
		clip.tracks.push( channel );

	}
	for ( const track of targets ) if ( track !== channel ) putKey( track, local, 0 );
	putKey( channel, local, 1 );
	clip.duration = Math.max( clip.duration, clipSceneTime( clip, local ) - clip.start + 1 / timeline.fps );
	return timeline;

}
