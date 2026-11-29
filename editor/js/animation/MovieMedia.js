import { mediaSourceTime, movieStabilization, movieStabilizationZoom } from './MovieTrackingData.js?v=structure-solve';

export function loadMovieMedia( kind, url, muted = false ) {

	const element = kind === 'image' ? new Image() : document.createElement( kind );
	if ( kind !== 'image' ) {

		element.preload = 'auto';
		element.playsInline = true;
		element.muted = muted;

	}
	element.src = url;
	return element;

}

export function movieMetadata( element, kind, signal ) {

	signal?.throwIfAborted();
	const ready = () => kind === 'image' ? element.complete && element.naturalWidth > 0 : element.readyState >= 1;
	if ( ready() ) return Promise.resolve();
	return new Promise( ( resolve, reject ) => {

		const event = kind === 'image' ? 'load' : 'loadedmetadata';
		const timeout = setTimeout( failed, 15000 );
		const aborted = () => { finish(); reject( signal.reason ); };
		function finish() {

			clearTimeout( timeout );
			element.removeEventListener( event, loaded );
			element.removeEventListener( 'error', failed );
			signal?.removeEventListener( 'abort', aborted );

		}
		function loaded() { finish(); resolve(); }
		function failed() { finish(); reject( new Error( 'The browser could not read this media file.' ) ); }
		element.addEventListener( event, loaded, { once: true } );
		element.addEventListener( 'error', failed, { once: true } );
		signal?.addEventListener( 'abort', aborted, { once: true } );
		if ( element.error ) failed();

	} );

}

export function seekMovieFrame( video, time, signal ) {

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
		if ( video.error ) { failed(); return; }
		try {

			if ( Math.abs( video.currentTime - time ) >= .0005 ) video.currentTime = time;
			ready();

		} catch ( error ) {

			finish( error );

		}

	} );

}

export function sampleStripStabilization( strip, record, aspect, sourceTime = record.media.currentTime ) {

	if ( ! strip.tracking?.stabilization?.enabled || ! strip.tracking.stabilization.influence ) return { zoom: 1 };
	const { media } = record;
	if ( record.stabilizedStrip !== strip || record.stabilizationAspect !== aspect ) {

		const end = Math.min( media.duration, mediaSourceTime( strip, strip.start + strip.duration ) );
		record.stabilizedStrip = strip;
		record.stabilizationAspect = aspect;
		record.stabilizationZoom = movieStabilizationZoom( strip.tracking, strip.offset, end, aspect );

	}
	return { motion: movieStabilization( strip.tracking, sourceTime, aspect ), zoom: record.stabilizationZoom };

}

export function drawMovieFrame( ctx, media, x, y, width, height, { motion, zoom = 1 } = {} ) {

	if ( ! motion && zoom === 1 ) {

		ctx.drawImage( media, x, y, width, height );
		return;

	}
	ctx.save();
	try {

		ctx.beginPath();
		ctx.rect( x, y, width, height );
		ctx.clip();
		ctx.translate( x + width / 2, y + height / 2 );
		ctx.scale( zoom, zoom );
		if ( motion ) {

			ctx.translate( motion.x * height, motion.y * height );
			ctx.rotate( motion.angle );
			ctx.scale( motion.scale, motion.scale );

		}
		ctx.drawImage( media, -width / 2, -height / 2, width, height );

	} finally {

		ctx.restore();

	}

}
