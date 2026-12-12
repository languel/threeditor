import {
	AnimationClip, BufferGeometry, Group, LineBasicMaterial, LineLoop, MathUtils, PerspectiveCamera,
	QuaternionKeyframeTrack, Vector3, VectorKeyframeTrack
} from 'three';
import { AddObjectCommand } from '../commands/AddObjectCommand.js';
import { MultiCmdsCommand } from '../commands/MultiCmdsCommand.js?v=user-data-section-2';
import { SetValueCommand } from '../commands/SetValueCommand.js';
import { movieSequence } from './MovieSequence.js?v=structure-solve';
import { resolveMoviePlane, sampleMoviePlane } from '../../../engine/animation/MoviePlanes.js';
import { mediaSourceTime } from '../../../engine/animation/MovieTrackingData.js';
import { estimatePlanarCameraFOV, solvePlanarCameraPose } from './PlanarCameraSolve.js?v=structure-solve';
import { solveMovieStructure } from './MovieStructureSolve.js?v=structure-solve';
import { createEmpty } from '../modeling/ReferenceObjects.js';
import { timelineData } from '../../../engine/animation/TimelineData.js';

const MAX_SAMPLES = 3600;
const MAX_SPANS = 96;

function calibration( request, defaultFPS ) {

	const { width, height, aspect, fov, fps = defaultFPS, tolerance = .015 } = request;
	if ( ! [ width, height, aspect, fps, tolerance ].every( Number.isFinite ) ||
		width < .0001 || height < .0001 || width > 1e6 || height > 1e6 || aspect < .05 || aspect > 20 ||
		fov !== undefined && ( ! Number.isFinite( fov ) || fov < 5 || fov > 170 ) ||
		fps < 1 || fps > 60 || tolerance < .0001 || tolerance > .25 ) {

		throw new Error( 'Enter the rectangle size, the source aspect ratio, and a vertical field of view from 5° to 170°.' );

	}
	return { width, height, aspect, fov, fps, tolerance };

}

function frameRange( strip, plane, fps, start, end ) {

	const tracks = plane.tracks.map( id => strip.tracking.tracks.find( item => item.id === id ) );
	if ( tracks.some( track => ! track?.points.length ) ) throw new Error( 'Each of the four features needs tracked frames.' );
	const sourceStart = Math.max( strip.offset, ...tracks.map( track => track.points[ 0 ].time ) );
	const sourceEnd = Math.min( strip.offset + strip.duration * strip.rate, ...tracks.map( track => track.points.at( -1 ).time ) );
	const toSequence = source => strip.start + ( source - strip.offset ) / strip.rate;
	const first = Math.ceil( Math.max( toSequence( sourceStart ), start ?? strip.start ) * fps - 1e-6 );
	const last = Math.floor( Math.min( toSequence( sourceEnd ), end ?? strip.start + strip.duration ) * fps + 1e-6 );
	const count = last - first + 1;
	if ( count < 1 ) throw new Error( 'The four tracks have no common frame in this range.' );
	if ( count > MAX_SAMPLES ) throw new Error( 'Choose a shorter range or lower the solve frame rate. A solve can sample up to 3,600 frames.' );
	return { first, count };

}

async function solveFrames( strip, plane, lens, range, onProgress, signal ) {

	const { fps, tolerance } = lens;
	const spans = [];
	let current, accepted = 0, squaredError = 0, peakError = 0, maxDistance = 0;
	for ( let index = 0; index < range.count; index ++ ) {

		signal?.throwIfAborted();
		const time = ( range.first + index ) / fps;
		const sample = sampleMoviePlane( strip.tracking, plane, mediaSourceTime( strip, time ) );
		const pose = sample && solvePlanarCameraPose( sample.corners, lens );
		if ( pose && pose.error <= tolerance ) {

			if ( ! current ) {

				if ( spans.length >= MAX_SPANS ) throw new Error( 'The solve has too many interrupted ranges. Repair the tracks or narrow the range.' );
				current = [];
				spans.push( current );

			}
			const last = current.at( -1 );
			if ( last && last.quaternion.dot( pose.quaternion ) < 0 ) {

				const { x, y, z, w } = pose.quaternion;
				pose.quaternion.set( -x, -y, -z, -w );

			}
			current.push( { ...pose, time } );
			accepted ++;
			squaredError += pose.error ** 2;
			peakError = Math.max( peakError, pose.error );
			maxDistance = Math.max( maxDistance, pose.position.length() );

		} else current = null;

		if ( index % 24 === 0 ) {

			onProgress?.( { solved: accepted, count: range.count, frame: index + 1 } );
			await new Promise( resolve => setTimeout( resolve, 0 ) );

		}

	}
	signal?.throwIfAborted();
	if ( ! accepted ) throw new Error( 'No camera poses passed the reprojection error limit. Check the rectangle size, lens, and plane corners.' );
	if ( accepted < 2 && range.count > 1 ) throw new Error( 'Only one frame passed the reprojection error limit.' );
	return { spans, accepted, error: Math.sqrt( squaredError / accepted ), peakError, maxDistance };

}

function cameraTrack( camera, span, fps, name ) {

	const first = span[ 0 ], last = span.at( -1 );
	const times = span.length === 1 ? [ 0, .5 / fps ] : span.map( pose => pose.time - first.time );
	const poses = span.length === 1 ? [ first, first ] : span;
	const clip = new AnimationClip( name, times.at( -1 ), [
		new VectorKeyframeTrack( '.position', times, poses.flatMap( pose => pose.position.toArray() ) ),
		new QuaternionKeyframeTrack( '.quaternion', times, poses.flatMap( pose => pose.quaternion.toArray() ) )
	] );
	camera.animations.push( clip );
	return {
		id: MathUtils.generateUUID(), name, start: first.time, duration: Math.max( clip.duration, last.time - first.time ),
		animation: { object: camera.uuid, clip: clip.uuid }, tracks: []
	};

}

export async function createMovieCamera( editor, request, onProgress, signal ) {

	const scene = editor.scene;
	const sequence = movieSequence( scene );
	const resolved = resolveMoviePlane( sequence, request.plane );
	if ( ! resolved ) throw new Error( 'Choose a saved plane on a tracked video strip.' );
	if ( editor.timeline?.recording ) throw new Error( 'Stop timeline recording before creating a solved camera.' );
	const { strip, plane } = resolved;
	const lens = calibration( request, sequence.fps );
	const range = frameRange( strip, plane, lens.fps, request.start, request.end );
	const estimatedLens = lens.fov === undefined;
	if ( estimatedLens ) {

		const samples = [];
		const count = Math.min( 64, range.count );
		for ( let i = 0; i < count; i ++ ) {

			const time = ( range.first + Math.round( ( range.count - 1 ) * i / Math.max( 1, count - 1 ) ) ) / lens.fps;
			const sample = sampleMoviePlane( strip.tracking, plane, mediaSourceTime( strip, time ) );
			if ( sample ) samples.push( sample.corners );

		}
		lens.fov = estimatePlanarCameraFOV( samples, lens );
		if ( ! lens.fov ) throw new Error( 'The plane needs more visible perspective to estimate the lens. Enter the vertical field of view.' );

	}
	const result = await solveFrames( strip, plane, lens, range, onProgress, signal );
	if ( editor.scene !== scene || movieSequence( scene ) !== sequence || editor.timeline?.recording ) {

		throw new Error( 'The project or movie sequence changed during the camera solve.' );

	}
	const scale = Math.max( lens.width, lens.height );
	const camera = new PerspectiveCamera( lens.fov, lens.aspect, scale * .001, Math.max( scale * 100, result.maxDistance * 4 ) );
	camera.name = request.name?.trim() || plane.name + ' Camera';
	const initial = result.spans[ 0 ][ 0 ];
	camera.position.copy( initial.position );
	camera.quaternion.copy( initial.quaternion );
	const clips = result.spans.map( ( span, index ) => cameraTrack( camera, span, lens.fps,
		result.spans.length > 1 ? camera.name + ' · ' + ( index + 1 ) : camera.name ) );
	camera.userData.movieCameraSolve = {
		plane: request.plane, ...lens, estimatedLens, accepted: result.accepted, rejected: range.count - result.accepted,
		error: result.error, peakError: result.peakError
	};
	const commands = [];
	let guide;
	if ( request.guide !== false ) {

		const x = lens.width / 2, y = lens.height / 2;
		const geometry = new BufferGeometry().setFromPoints( [ new Vector3( -x, y, 0 ), new Vector3( x, y, 0 ),
			new Vector3( x, -y, 0 ), new Vector3( -x, -y, 0 ) ] );
		guide = new LineLoop( geometry, new LineBasicMaterial( { color: 0x78deff, depthTest: false } ) );
		guide.name = plane.name + ' · Solve Surface';
		guide.userData.annotation = true;
		commands.push( new AddObjectCommand( editor, guide, null, false ) );

	}
	commands.push( new AddObjectCommand( editor, camera ) );
	const doc = structuredClone( timelineData( scene ) );
	doc.clips.push( ...clips );
	const data = { ...scene.userData, timeline: doc };
	if ( request.useForOutput ) data.mainCamera = camera.uuid;
	const timing = new SetValueCommand( editor, scene, 'userData', data );
	timing.updatable = false;
	commands.push( timing );
	editor.execute( new MultiCmdsCommand( editor, commands ), 'Solve movie camera' );
	return { camera: camera.uuid, guide: guide?.uuid ?? null, clips: clips.map( ( { id, start, duration } ) => ( { id, start, duration } ) ),
		...camera.userData.movieCameraSolve };

}

export async function createStructureMovieCamera( editor, request, onProgress, signal ) {

	const scene = editor.scene, sceneId = scene.uuid;
	const sequence = movieSequence( scene );
	const strip = sequence.strips.find( item => item.id === request.strip && item.kind === 'video' );
	if ( ! strip ) throw new Error( 'Choose a tracked video strip.' );
	if ( editor.timeline?.recording ) throw new Error( 'Stop timeline recording before creating a solved camera.' );
	const result = await solveMovieStructure( strip, request, sequence.fps, onProgress, signal );
	if ( editor.scene !== scene || scene.uuid !== sceneId || movieSequence( scene ) !== sequence || editor.timeline?.recording ) {

		throw new Error( 'The project or movie sequence changed during the camera solve.' );

	}
	const { spans, landmarks, ...report } = result;
	const { fov, aspect, baseline, fps, distortion } = report;
	const extent = Math.max( baseline, ...landmarks.map( point => point.position.length() ) );
	const travel = spans.reduce( ( distance, span ) => Math.max( distance, ...span.map( frame => frame.position.length() ) ), 0 );
	const camera = new PerspectiveCamera( fov, aspect, baseline * .0005, Math.max( baseline * 100, ( extent + travel ) * 4 ) );
	camera.name = request.name?.trim() || strip.name + ' Camera';
	camera.position.copy( spans[ 0 ][ 0 ].position );
	camera.quaternion.copy( spans[ 0 ][ 0 ].quaternion );
	if ( distortion.shiftX || distortion.shiftY ) {

		camera.setViewOffset( aspect, 1, - distortion.shiftX * aspect, distortion.shiftY, aspect, 1 );

	}
	const clips = spans.map( ( span, index ) => cameraTrack( camera, span, fps,
		spans.length > 1 ? camera.name + ' · ' + ( index + 1 ) : camera.name ) );
	const group = new Group();
	group.name = strip.name + ' Reconstruction';
	group.add( camera );
	let guides;
	const locations = [];
	if ( request.guide !== false ) {

		guides = new Group();
		guides.name = 'Tracked Landmarks';
		guides.userData.annotation = true;
		group.add( guides );
		for ( const point of landmarks ) {

			const locator = createEmpty( 'axes' );
			locator.name = point.name;
			locator.userData.emptyDisplay.size = baseline * .04;
			locator.userData.movieFeature = { strip: strip.id, track: point.id, samples: point.samples, error: point.error };
			locator.position.copy( point.position );
			guides.add( locator );
			locations.push( { uuid: locator.uuid, track: point.id, position: point.position.toArray(), samples: point.samples, error: point.error } );

		}

	}
	camera.userData.movieCameraSolve = { method: 'structure', strip: strip.id, ...report };
	group.userData.movieReconstruction = { camera: camera.uuid, guide: guides?.uuid ?? null, strip: strip.id };
	const doc = structuredClone( timelineData( scene ) );
	doc.clips.push( ...clips );
	const data = { ...scene.userData, timeline: doc };
	if ( request.useForOutput ) data.mainCamera = camera.uuid;
	const timing = new SetValueCommand( editor, scene, 'userData', data );
	timing.updatable = false;
	editor.execute( new MultiCmdsCommand( editor, [ new AddObjectCommand( editor, group ), timing ] ), 'Solve 3D movie camera' );
	editor.select( camera );
	return {
		camera: camera.uuid, group: group.uuid, guide: guides?.uuid ?? null,
		clips: clips.map( ( { id, start, duration } ) => ( { id, start, duration } ) ),
		landmarks: locations, landmarkCount: landmarks.length, ...camera.userData.movieCameraSolve
	};

}
