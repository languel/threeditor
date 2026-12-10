import { MathUtils, Quaternion, Vector3 } from 'three';
import { cameraFrameError, fitCameraFrame, fitLandmark, minimumSeedTracks, seedCameraPair } from './MultiViewGeometry.js?v=structure-solve';
import { mediaSourceTime, sampleMovieTrack } from '../../../engine/animation/MovieTrackingData.js';

const maxFrames = 3600;
const axes = new Quaternion( 1, 0, 0, 0 );
const direction = new Vector3( 1, -1, -1 );
const yieldFrame = () => new Promise( resolve => setTimeout( resolve, 0 ) );

function settingsFor( strip, request, defaultFPS ) {

	const {
		aspect, fov, baseline = 1, fps = defaultFPS, tolerance = .01, minimumConfidence = .35,
		start = strip.start, end = strip.start + strip.duration, keyframeA, keyframeB,
		shiftX = 0, shiftY = 0, k1 = 0, k2 = 0, k3 = 0, p1 = 0, p2 = 0
	} = request;
	const inRange = ( value, min, max ) => Number.isFinite( value ) && value >= min && value <= max;
	if ( ! inRange( aspect, .05, 20 ) || ! inRange( fov, 5, 170 ) || ! inRange( baseline, .0001, 1e6 ) ||
		! inRange( fps, 1, 60 ) || ! inRange( tolerance, .0001, .25 ) || ! inRange( minimumConfidence, 0, 1 ) ||
		! inRange( start, 0, end ) || ! Number.isFinite( end ) || ! [ shiftX, shiftY ].every( shift => inRange( shift, -.5, .5 ) ) ||
		! [ k1, k2, k3 ].every( coefficient => inRange( coefficient, -4, 4 ) ) ||
		! [ p1, p2 ].every( coefficient => inRange( coefficient, -1, 1 ) ) ) {

		throw new Error( 'Check the solve range, source aspect, vertical field of view, baseline, and lens settings.' );

	}
	if ( ( keyframeA !== undefined || keyframeB !== undefined ) &&
		( ! inRange( keyframeA, start, end ) || ! inRange( keyframeB, keyframeA, end ) || keyframeB <= keyframeA ) ) {

		throw new Error( 'Choose two different seed times inside the solve range, with A before B.' );

	}
	const tracks = strip.tracking?.tracks.filter( track => track.points.length >= 2 && ( request.tracks ? request.tracks.includes( track.id ) : track.solve !== false ) ) ?? [];
	if ( tracks.length < minimumSeedTracks ) throw new Error( 'Track at least eight static features at different depths.' );
	return { tracks, aspect, fov, baseline, fps, tolerance, minimumConfidence, start, end, keyframeA, keyframeB, shiftX, shiftY, k1, k2, k3, p1, p2 };

}

function normalizedMoviePoint( point, lens, fy ) {

	const targetX = ( point.x - .5 - lens.shiftX ) * 2 * lens.aspect;
	const targetY = ( .5 - point.y - lens.shiftY ) * 2;
	let x = targetX, y = targetY;
	if ( lens.k1 || lens.k2 || lens.k3 || lens.p1 || lens.p2 ) {

		for ( let iteration = 0; iteration < 12; iteration ++ ) {

			const xx = x * x, xy = x * y, yy = y * y, r2 = xx + yy;
			const radial = 1 + r2 * ( lens.k1 + r2 * ( lens.k2 + r2 * lens.k3 ) );
			const d = 2 * ( lens.k1 + r2 * ( 2 * lens.k2 + 3 * lens.k3 * r2 ) );
			const ex = x * radial + 2 * lens.p1 * xy + lens.p2 * ( r2 + 2 * xx ) - targetX;
			const ey = y * radial + lens.p1 * ( r2 + 2 * yy ) + 2 * lens.p2 * xy - targetY;
			if ( Math.hypot( ex, ey ) < 1e-7 ) return new Vector3( x / ( 2 * fy ), -y / ( 2 * fy ), 1 );
			const a = radial + xx * d + 2 * lens.p1 * y + 6 * lens.p2 * x;
			const b = xy * d + 2 * lens.p1 * x + 2 * lens.p2 * y;
			const c = radial + yy * d + 6 * lens.p1 * y + 2 * lens.p2 * x;
			const det = a * c - b * b;
			if ( det <= 1e-8 ) return;
			x -= MathUtils.clamp( ( c * ex - b * ey ) / det, -.5, .5 );
			y -= MathUtils.clamp( ( a * ey - b * ex ) / det, -.5, .5 );

		}
		return;

	}
	return new Vector3( x / ( 2 * fy ), -y / ( 2 * fy ), 1 );

}

function sampleFrames( strip, lens, fy ) {

	const first = Math.ceil( Math.max( strip.start, lens.start ) * lens.fps - 1e-6 );
	const last = Math.floor( Math.min( strip.start + strip.duration, lens.end ) * lens.fps + 1e-6 );
	const count = last - first + 1;
	if ( count < 2 || count > maxFrames ) throw new Error( 'Choose a range of 2 to 3,600 frames at the solve frame rate.' );
	const maxGap = Math.max( .05, 2.1 * strip.rate / lens.fps );
	return Array.from( { length: count }, ( _, index ) => {

		const time = ( first + index ) / lens.fps;
		const source = mediaSourceTime( strip, time );
		const observations = new Map();
		for ( const track of lens.tracks ) {

			const point = sampleMovieTrack( track, source, maxGap );
			if ( ! point || ! point.manual && point.confidence < lens.minimumConfidence ) continue;
			const position = normalizedMoviePoint( point, lens, fy );
			if ( position ) observations.set( track.id, position );

		}
		return { time, observations };

	} );

}

function seedCandidates( frames, lens ) {

	if ( lens.keyframeA !== undefined ) {

		const closest = time => frames.reduce( ( best, frame ) => Math.abs( frame.time - time ) < Math.abs( best.time - time ) ? frame : best );
		const a = closest( lens.keyframeA ), b = closest( lens.keyframeB );
		return a === b ? [] : [ { a, b } ];

	}
	const eligible = frames.filter( frame => frame.observations.size >= minimumSeedTracks );
	const count = Math.min( 18, eligible.length );
	const sampled = Array.from( { length: count }, ( _, index ) => eligible[ Math.round( index * ( eligible.length - 1 ) / Math.max( 1, count - 1 ) ) ] );
	const pool = [];
	for ( let i = 0; i < sampled.length; i ++ ) for ( let j = i + 1; j < sampled.length; j ++ ) {

		const a = sampled[ i ], b = sampled[ j ], changes = [];
		for ( const [ id, point ] of a.observations ) {

			const other = b.observations.get( id );
			if ( other ) changes.push( point.distanceTo( other ) );

		}
		if ( changes.length < minimumSeedTracks ) continue;
		changes.sort( ( x, y ) => x - y );
		const motion = changes[ changes.length >> 1 ];
		pool.push( { a, b, merit: changes.length * Math.sqrt( Math.min( .5, motion ) ) } );

	}
	return pool.sort( ( a, b ) => b.merit - a.merit ).slice( 0, 18 );

}

async function seedStructure( frames, lens, threshold, onProgress, signal ) {

	const candidates = seedCandidates( frames, lens );
	let seed;
	for ( const [ index, { a, b } ] of candidates.entries() ) {

		signal?.throwIfAborted();
		const result = seedCameraPair( a, b, threshold );
		if ( result && ( ! seed || result.score > seed.score ) ) seed = { ...result, a, b };
		onProgress?.( { phase: 'seed', frame: index + 1, count: candidates.length, solved: Number( !! seed ) * 2 } );
		await yieldFrame();

	}
	if ( ! seed ) throw new Error( 'Could not find two frames with eight matching features, parallax, and a non-planar layout. Try better seed frames or use the rectangular plane solve.' );
	seed.a.camera = seed.first;
	seed.b.camera = seed.second;
	return seed;

}

async function fitFrames( frames, seed, points, threshold, pass, onProgress, signal ) {

	const order = pass === 'backward' ? [ ...frames ].reverse() : frames;
	let previous = pass === 'backward' ? seed.second : seed.first;
	let solved = 0;
	for ( const [ index, frame ] of order.entries() ) {

		signal?.throwIfAborted();
		if ( ! frame.camera ) frame.camera = fitCameraFrame( frame, points, previous, threshold );
		else if ( pass === 'refine' && frame !== seed.a && frame !== seed.b ) {

			const candidate = fitCameraFrame( frame, points, frame.camera, threshold, false );
			if ( candidate ) {

				const before = cameraFrameError( frame, frame.camera, points, threshold );
				const after = cameraFrameError( frame, candidate, points, threshold );
				if ( after.inliers > before.inliers || after.inliers === before.inliers && after.loss < before.loss ) frame.camera = candidate;

			}

		}
		if ( frame.camera ) {

			previous = frame.camera;
			solved ++;

		}
		if ( index % 16 === 0 ) {

			onProgress?.( { phase: pass, frame: index + 1, count: order.length, solved } );
			await yieldFrame();

		}

	}

}

async function reconstructPoints( frames, tracks, points, threshold, signal ) {

	const observations = new Map( tracks.map( track => [ track.id, [] ] ) );
	for ( const frame of frames ) {

		if ( ! frame.camera ) continue;
		for ( const [ id, position ] of frame.observations ) observations.get( id ).push( { camera: frame.camera, position } );

	}
	for ( const [ id, samples ] of observations ) {

		signal?.throwIfAborted();
		const result = fitLandmark( samples, points.get( id ), threshold );
		if ( result ) points.set( id, result );
		await yieldFrame();

	}

}

export async function solveMovieStructure( strip, request, defaultFPS, onProgress, signal ) {

	const lens = settingsFor( strip, request, defaultFPS );
	const fy = .5 / Math.tan( MathUtils.degToRad( lens.fov ) * .5 );
	const threshold = lens.tolerance / fy, frames = sampleFrames( strip, lens, fy );
	const seed = await seedStructure( frames, lens, threshold, onProgress, signal );
	const points = seed.points;
	await fitFrames( frames, seed, points, threshold, 'forward', onProgress, signal );
	await reconstructPoints( frames, lens.tracks, points, threshold, signal );
	await fitFrames( frames, seed, points, threshold, 'backward', onProgress, signal );
	await reconstructPoints( frames, lens.tracks, points, threshold, signal );
	await fitFrames( frames, seed, points, threshold, 'refine', onProgress, signal );
	await reconstructPoints( frames, lens.tracks, points, threshold, signal );
	signal?.throwIfAborted();

	const spans = [], diagnostics = new Map();
	let span, accepted = 0, acceptedSeeds = 0, markers = 0, squaredError = 0, peakError = 0;
	for ( const frame of frames ) {

		const camera = frame.camera, samples = [];
		const error = camera && cameraFrameError( frame, camera, points, threshold, ( id, value ) => samples.push( [ id, value ] ) );
		if ( ! error || error.inliers < 6 || error.inliers < error.total * .55 ) {

			span = undefined;
			continue;

		}
		if ( ! span ) spans.push( span = [] );
		const orientation = axes.clone().multiply( camera.inverse ).multiply( axes );
		if ( span.length && orientation.dot( span.at( -1 ).quaternion ) < 0 ) orientation.set( -orientation.x, -orientation.y, -orientation.z, -orientation.w );
		span.push( { time: frame.time, position: camera.center.clone().multiply( direction ).multiplyScalar( lens.baseline ), quaternion: orientation } );
		accepted ++;
		if ( frame === seed.a || frame === seed.b ) acceptedSeeds ++;
		markers += error.inliers;
		squaredError += error.loss;
		peakError = Math.max( peakError, error.peak );
		for ( const [ id, value ] of samples ) {

			let detail = diagnostics.get( id );
			if ( ! detail ) diagnostics.set( id, detail = { samples: 0, squaredError: 0 } );
			detail.samples ++;
			detail.squaredError += value * value;

		}

	}
	if ( acceptedSeeds !== 2 ) throw new Error( 'The seed frames did not hold after refinement. Choose a different pair or repair the tracks.' );
	if ( spans.length > 96 ) throw new Error( 'The solve has too many gaps. Repair the tracks or shorten the range.' );
	const landmarks = lens.tracks.flatMap( track => {

		const point = points.get( track.id );
		const detail = diagnostics.get( track.id );
		return point && detail?.samples >= 2 ? [ {
			id: track.id, name: track.name, position: point.clone().multiply( direction ).multiplyScalar( lens.baseline ),
			samples: detail.samples, error: Math.sqrt( detail.squaredError / detail.samples ) * fy
		} ] : [];

	} );
	const { aspect, fov, baseline, fps, tolerance, minimumConfidence, shiftX, shiftY, k1, k2, k3, p1, p2 } = lens;
	return {
		spans, landmarks, accepted, rejected: frames.length - accepted, observations: markers,
		error: Math.sqrt( squaredError / markers ) * fy, peakError: peakError * fy,
		seedTimes: [ seed.a.time, seed.b.time ], aspect, fov, baseline, fps, tolerance, minimumConfidence,
		distortion: { shiftX, shiftY, k1, k2, k3, p1, p2 }
	};

}
