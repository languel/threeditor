import { MathUtils } from 'three';
import { movieMetadata, loadMovieMedia } from './MoviePlayback.js?v=planar-overlays';
import { movieSequence, setMovieSequence } from './MovieSequence.js?v=structure-solve';
import { defaultStabilization, insertMovieTrackPoint, MAX_MOVIE_TRACKS, mergeMovieTrackRun, sampleMovieTrack } from './MovieTrackingData.js?v=structure-solve';
import { matchMovieFeature, movieFeaturePattern } from './MovieFeatureMatching.js?v=structure-solve';

export function trackingSettings( settings = {} ) {

	const { pattern = 18, search = 40, threshold = .75, match = 'previous', frames = 300 } = settings;
	if ( ! Number.isInteger( pattern ) || pattern < 10 || pattern > 48 || ! Number.isInteger( search ) || search < 8 || search > 64 ||
		! Number.isInteger( frames ) || frames < 1 || frames > 1200 || ! Number.isFinite( threshold ) || threshold < 0 || threshold > 1 ||
		! [ 'previous', 'anchor' ].includes( match ) ) throw new Error( 'Invalid movie feature tracking settings.' );
	return { radius: Math.floor( pattern / 2 ), search, threshold, match, frames };

}

function seekFrame( video, time, signal ) {

	signal?.throwIfAborted();
	return new Promise( ( resolve, reject ) => {

		const timeout = setTimeout( () => finish( new Error( 'The video frame could not be decoded in time.' ) ), 10000 );
		const failed = () => finish( new Error( 'The video frame could not be decoded.' ) );
		const stopped = () => finish( signal.reason );
		function finish( error ) {

			clearTimeout( timeout );
			video.removeEventListener( 'seeked', ready );
			video.removeEventListener( 'loadeddata', ready );
			video.removeEventListener( 'error', failed );
			signal?.removeEventListener( 'abort', stopped );
			if ( error ) reject( error );
			else resolve();

		}
		function ready() {

			if ( ! video.seeking && video.readyState >= 2 && Math.abs( video.currentTime - time ) < .008 ) finish();

		}
		video.addEventListener( 'seeked', ready );
		video.addEventListener( 'loadeddata', ready );
		video.addEventListener( 'error', failed );
		signal?.addEventListener( 'abort', stopped, { once: true } );
		if ( Math.abs( video.currentTime - time ) >= .0005 ) video.currentTime = time;
		ready();

	} );

}

function frameSampler( video ) {

	const canvas = document.createElement( 'canvas' );
	const scale = Math.min( 1, 960 / Math.max( video.videoWidth, video.videoHeight ) );
	const width = canvas.width = Math.max( 1, Math.round( video.videoWidth * scale ) );
	const height = canvas.height = Math.max( 1, Math.round( video.videoHeight * scale ) );
	const context = canvas.getContext( '2d', { willReadFrequently: true } );
	const pixels = new Uint8Array( width * height );
	return () => {

		context.drawImage( video, 0, 0, width, height );
		const color = context.getImageData( 0, 0, width, height ).data;
		for ( let i = 0, k = 0; i < pixels.length; i ++, k += 4 ) {

			pixels[ i ] = .2126 * color[ k ] + .7152 * color[ k + 1 ] + .0722 * color[ k + 2 ];

		}
		return { pixels, width, height };

	};

}

export async function trackMovieFeature( editor, request, onProgress, signal ) {

	const scene = editor.scene;
	const sequence = movieSequence( scene );
	const strip = sequence.strips.find( entry => entry.id === request.strip );
	if ( strip?.kind !== 'video' ) throw new Error( 'Choose a video strip to track.' );
	const file = editor.sourceFiles.get( strip.path )?.file;
	if ( ! file ) throw new Error( 'Restore the video source file before tracking.' );
	const track = strip.tracking?.tracks.find( item => item.id === request.track );
	if ( request.track && ! track ) throw new Error( 'The feature track was not found.' );
	if ( ! track && strip.tracking?.tracks.length >= MAX_MOVIE_TRACKS ) throw new Error( 'The strip already has the maximum number of tracks.' );
	const settings = trackingSettings( request.settings );
	const fps = request.fps ?? sequence.fps;
	const direction = request.direction === 'backward' ? -1 : 1;
	const time = request.time;
	if ( ! Number.isFinite( time ) || ! Number.isFinite( fps ) || fps < 1 || fps > 60 ) throw new Error( 'Choose a source time and a sample rate between 1 and 60 FPS.' );
	const fromTrack = sampleMovieTrack( track, time );
	const x = request.x ?? fromTrack?.x, y = request.y ?? fromTrack?.y;
	if ( ! Number.isFinite( x ) || ! Number.isFinite( y ) || x < 0 || x > 1 || y < 0 || y > 1 ) throw new Error( 'Place a feature marker on the source frame first.' );
	const seed = { time, x, y, manual: request.x !== undefined || request.y !== undefined || !! fromTrack?.manual, confidence: fromTrack?.confidence ?? 1 };
	const url = URL.createObjectURL( file );
	const video = loadMovieMedia( 'video', url );
	video.muted = true;
	const samples = [];
	let reason = 'End of strip';

	try {

		await movieMetadata( video, 'video', signal );
		const min = strip.offset, max = Math.min( strip.offset + strip.duration * strip.rate, video.duration - .001 );
		if ( ! Number.isFinite( max ) || max < min || time < min - 1e-5 || time > max + .001 ) throw new Error( 'The playhead is outside the source footage.' );
		const at = Math.max( min, Math.min( time, max ) );
		await seekFrame( video, at, signal );
		const capture = frameSampler( video );
		let frame = capture();
		let px = x * frame.width - .5, py = y * frame.height - .5;
		let pattern = movieFeaturePattern( frame, px, py, settings.radius );
		if ( ! pattern ) throw new Error( 'Choose a textured feature farther from the frame edge.' );
		const anchors = ( track?.points ?? [] ).filter( point => point.manual && ( point.time - time ) * direction > 1e-5 );
		const limit = direction > 0 ? Math.min( max, anchors[ 0 ]?.time ?? max ) : Math.max( min, anchors.at( -1 )?.time ?? min );
		const steps = Math.min( settings.frames, Math.floor( Math.abs( limit - at ) * fps + 1e-6 ) );
		if ( ! steps ) throw new Error( 'There are no frames to track in this direction.' );
		for ( let step = 1; step <= steps; step ++ ) {

			const next = at + direction * step / fps;
			await seekFrame( video, next, signal );
			frame = capture();
			const match = matchMovieFeature( frame, pattern, px, py, settings.search );
			if ( ! match || match.confidence < settings.threshold ) {

				reason = 'Feature lost';
				break;

			}
			px = match.x;
			py = match.y;
			const point = {
				time: next, x: ( px + .5 ) / frame.width, y: ( py + .5 ) / frame.height,
				confidence: match.confidence, manual: false
			};
			samples.push( point );
			onProgress?.( { step, steps, point } );
			if ( settings.match === 'previous' ) {

				pattern = movieFeaturePattern( frame, px, py, settings.radius );
				if ( ! pattern ) {

					reason = 'Feature reached the frame edge';
					break;

				}

			}

		}
		if ( samples.length === settings.frames ) reason = 'Frame limit reached';
		else if ( anchors.length && samples.length === steps ) reason = 'Next manual marker reached';
		signal?.throwIfAborted();
		if ( editor.scene !== scene || movieSequence( scene ) !== sequence || editor.sourceFiles.get( strip.path )?.file !== file ) {

			throw new Error( 'The video sequence changed while tracking.' );

		}
		if ( ! samples.length ) return { strip: strip.id, track: track?.id ?? null, frames: 0, time, reason };
		const next = structuredClone( sequence );
		const target = next.strips.find( entry => entry.id === strip.id );
		target.tracking ??= { tracks: [], stabilization: defaultStabilization( time ) };
		target.tracking.stabilization ??= defaultStabilization( time );
		const output = target.tracking.tracks.find( item => item.id === track?.id ) ??
			{ id: MathUtils.generateUUID(), name: 'Track ' + ( target.tracking.tracks.length + 1 ), stabilize: true, points: [] };
		if ( ! track ) target.tracking.tracks.push( output );
		const authored = output.points.find( point => Math.abs( point.time - time ) < 1e-5 );
		if ( ! authored || request.x !== undefined || request.y !== undefined ) insertMovieTrackPoint( output, seed );
		mergeMovieTrackRun( output, time, samples );
		setMovieSequence( editor, next, 'Track video feature' );
		return { strip: strip.id, track: output.id, frames: samples.length, time: samples.at( -1 ).time, reason };

	} finally {

		video.pause();
		video.removeAttribute( 'src' );
		video.load();
		URL.revokeObjectURL( url );

	}

}
