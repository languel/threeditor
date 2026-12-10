import { SetValueCommand } from '../commands/SetValueCommand.js';
import { mediaSourceTime, validateMovieTracking } from '../../../engine/animation/MovieTrackingData.js';
import { moviePlaneReference, parseMoviePlaneReference, resolveMoviePlane, validateMoviePlanes } from '../../../engine/animation/MoviePlanes.js';

export { mediaSourceTime };

const extensions = {
	image: /\.(avif|bmp|gif|jpe?g|png|svg|webp)$/i,
	video: /\.(mp4|m4v|mov|webm|ogv|mkv)$/i,
	audio: /\.(aac|flac|m4a|mp3|oga|ogg|opus|wav)$/i
};

export function movieMediaKind( file ) {

	return Object.keys( extensions ).find( kind => file.type.startsWith( kind + '/' ) || extensions[ kind ].test( file.name ) );

}

export function movieSequence( scene ) {

	return scene.userData.movieSequence ?? { width: 1280, height: 720, fps: 30, strips: [] };

}

export const movieEnd = sequence => Math.max( 0, ...sequence.strips.map( strip => strip.start + strip.duration ) );

export function validateMovieSequence( sequence ) {

	const { width, height, fps, strips } = sequence ?? {};
	if ( ! [ width, height, fps ].every( Number.isInteger ) || width < 64 || width > 3840 ||
		height < 64 || height > 2160 || fps < 1 || fps > 60 || ! Array.isArray( strips ) || strips.length > 200 ) {

		throw new Error( 'Choose an output size from 64×64 to 3840×2160, 1–60 FPS, and up to 200 strips.' );

	}
	const ids = new Set();
	for ( const strip of strips ) {

		const { id, name, path, kind, start, duration, offset, rate, channel, opacity, volume, fadeIn, fadeOut } = strip ?? {};
		if ( typeof id !== 'string' || ! id || ids.has( id ) || typeof name !== 'string' || ! name ||
			typeof path !== 'string' || ! path || path.startsWith( '/' ) || path.split( '/' ).includes( '..' ) ||
			! Object.hasOwn( extensions, kind ) || ! [ start, duration, offset, rate, opacity, volume, fadeIn, fadeOut ].every( Number.isFinite ) ||
			start < 0 || duration <= 0 || start + duration > 86400 || offset < 0 || rate < .125 || rate > 8 ||
			! Number.isInteger( channel ) || channel < 1 || channel > 32 || opacity < 0 || opacity > 1 ||
			volume < 0 || volume > 1 || fadeIn < 0 || fadeOut < 0 ) throw new Error( 'A media strip has invalid timing or settings.' );
		ids.add( id );
		if ( strip.plane && ( kind === 'audio' || ! parseMoviePlaneReference( strip.plane ) ) ) throw new Error( 'Invalid plane attachment on a media strip.' );
		if ( strip.tracking !== undefined ) {

			if ( kind !== 'video' ) throw new Error( 'Feature tracking requires a video strip.' );
			validateMovieTracking( strip.tracking );
			validateMoviePlanes( strip.tracking );

		}

	}
	for ( const strip of strips ) {

		const source = strip.plane && resolveMoviePlane( sequence, strip.plane )?.strip;
		if ( source === strip || source?.plane ) throw new Error( 'Attach a strip to a plane on a separate video without a plane attachment.' );

	}
	return sequence;

}

export function setMovieSequence( editor, sequence, label = 'Edit movie sequence' ) {

	validateMovieSequence( sequence );
	const command = new SetValueCommand( editor, editor.scene, 'userData', { ...editor.scene.userData, movieSequence: sequence } );
	command.updatable = false;
	editor.execute( command, label );

}

function cutMovieStrip( strip, edit, time, id ) {

	const start = strip.start, end = start + strip.duration;
	if ( edit === 'duplicate' ) return { ...structuredClone( strip ), id, start: time, name: strip.name + ' Copy' };
	if ( time < start + 1e-6 || time > end - 1e-6 ) throw new Error( 'Place the playhead inside the strip.' );
	if ( edit === 'trimEnd' ) {

		strip.duration = time - start;
		return strip;

	}
	const offset = mediaSourceTime( strip, time );
	const later = edit === 'split' ? { ...structuredClone( strip ), id, name: strip.name + ' B' } : strip;
	later.start = time;
	later.duration = end - time;
	later.offset = offset;
	if ( edit === 'split' ) {

		strip.duration = time - start;
		later.fadeIn = strip.fadeOut = 0;

	}
	return later;

}

export function editMovieStrip( sequence, source, operation, time, newID ) {

	const result = cutMovieStrip( source, operation, time, newID() );
	if ( result === source ) return result;
	sequence.strips.splice( sequence.strips.indexOf( source ) + 1, 0, result );
	if ( operation !== 'split' || ! source.tracking?.planes?.length ) return result;

	for ( const overlay of [ ...sequence.strips ] ) {

		const reference = parseMoviePlaneReference( overlay.plane );
		if ( reference?.[ 0 ] !== source.id || overlay.start + overlay.duration <= time + 1e-6 ) continue;
		const attachment = moviePlaneReference( result.id, reference[ 1 ] );
		if ( overlay.start >= time - 1e-6 ) overlay.plane = attachment;
		else {

			const tail = cutMovieStrip( overlay, 'split', time, newID() );
			tail.plane = attachment;
			sequence.strips.splice( sequence.strips.indexOf( overlay ) + 1, 0, tail );

		}

	}
	return result;

}
