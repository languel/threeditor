import { CanvasTexture, SRGBColorSpace } from 'three';
import { drawMovieFrame, loadMovieMedia, movieMetadata, sampleStripStabilization, seekMovieFrame } from '../animation/MovieMedia.js?v=movie-compositing';
import { mediaSourceTime } from '../animation/MovieTrackingData.js?v=structure-solve';

const seekTolerance = .008;

export function movieClipAt( scene, inputs, elapsed ) {

	const strip = scene?.userData.movieSequence?.strips.find( strip => strip.id === inputs.clip && strip.kind !== 'audio' );
	const time = inputs.time ?? elapsed;
	if ( ! strip || ! Number.isFinite( time ) ) return { strip, active: false, sourceTime: 0, opacity: 0 };
	const local = time - strip.start;
	if ( local < 0 || local >= strip.duration ) return { strip, active: false, sourceTime: 0, opacity: 0 };
	const fade = Math.min( 1, strip.fadeIn > 0 ? local / strip.fadeIn : 1,
		strip.fadeOut > 0 ? ( strip.duration - local ) / strip.fadeOut : 1 );
	return { strip, active: true, sourceTime: mediaSourceTime( strip, time ), opacity: strip.opacity * fade };

}

function videoTime( media, time ) {

	if ( ! Number.isFinite( media.duration ) || time < 0 || time >= media.duration ) return;
	return Math.min( time, Math.max( 0, media.duration - .001 ) );

}

export class CompositorClips {

	constructor( source, onReady ) {

		this.source = source;
		this.onReady = onReady;
		this.records = new Map();

	}

	record( key, strip ) {

		const source = this.source( strip.path );
		let record = this.records.get( key );
		if ( record?.source === source && record?.kind === strip.kind ) return record;
		if ( record ) this.remove( key );
		if ( ! source ) return;
		const local = typeof source !== 'string';
		const url = local ? URL.createObjectURL( source ) : source;
		const media = loadMovieMedia( strip.kind, url, true );
		record = { source, kind: strip.kind, media, url, local, abort: new AbortController() };
		const ready = () => this.onReady?.();
		const fail = () => {

			record.failed = true;
			console.warn( 'Could not decode compositor clip ' + strip.name + '.' );
			ready();

		};
		record.events = [ [ 'error', fail ], [ strip.kind === 'video' ? 'loadeddata' : 'load', ready ] ];
		if ( strip.kind === 'video' ) record.events.push( [ 'seeked', ready ], [ 'loadedmetadata', ready ] );
		for ( const [ event, listener ] of record.events ) media.addEventListener( event, listener );
		this.records.set( key, record );
		return record;

	}

	async prepare( key, { strip, active, sourceTime, opacity }, signal ) {

		if ( ! active || opacity <= 0 ) return;
		const record = this.record( key, strip );
		if ( ! record ) throw new Error( 'Missing compositor media for ' + strip.name + '.' );
		const { media, kind } = record;
		const abort = signal ?? record.abort.signal;
		try {

			await movieMetadata( media, kind, abort );
			if ( kind === 'video' ) {

				media.pause();
				const at = videoTime( media, sourceTime );
				if ( at !== undefined ) await seekMovieFrame( media, at, abort );

			}

		} catch ( error ) {

			if ( error.name === 'AbortError' ) throw error;
			throw new Error( 'Could not prepare ' + strip.name + ': ' + error.message, { cause: error } );

		}

	}

	frame( key, state, stabilized, playing, limit ) {

		const { strip, active, sourceTime, opacity } = state;
		if ( ! active || opacity <= 0 ) {

			this.records.get( key )?.media.pause?.();
			return;

		}
		const record = this.record( key, strip );
		if ( ! record || record.failed ) return;
		const { media, kind } = record;
		if ( kind === 'video' && ! this.updateVideo( record, strip.rate, sourceTime, playing ) ) return;
		const width = kind === 'video' ? media.videoWidth : media.naturalWidth;
		const height = kind === 'video' ? media.videoHeight : media.naturalHeight;
		if ( ! width || ! height || kind === 'image' && ! media.complete ) return;
		const aspect = width / height;
		const sizing = Math.min( 1, limit / Math.max( width, height ) );
		const w = Math.max( 1, Math.round( width * sizing ) ), h = Math.max( 1, Math.round( height * sizing ) );
		if ( ! record.texture ) {

			record.canvas = document.createElement( 'canvas' );
			record.context = record.canvas.getContext( '2d' );
			record.texture = new CanvasTexture( record.canvas );
			record.texture.generateMipmaps = false;
			record.texture.minFilter = record.texture.magFilter;
			record.texture.colorSpace = SRGBColorSpace;

		}
		const current = kind === 'video' ? media.currentTime : 0;
		const { context, canvas } = record;
		if ( canvas.width !== w || canvas.height !== h || record.drawnTime !== current ||
			record.drawnStrip !== strip || record.drawnStabilized !== stabilized ) {

			if ( canvas.width !== w ) canvas.width = w;
			if ( canvas.height !== h ) canvas.height = h;
			context.clearRect( 0, 0, w, h );
			drawMovieFrame( context, media, 0, 0, w, h, stabilized ? sampleStripStabilization( strip, record, aspect, current ) : undefined );
			record.drawnStrip = strip;
			record.drawnTime = current;
			record.drawnStabilized = stabilized;
			record.texture.needsUpdate = true;

		}
		return record.texture;

	}

	updateVideo( record, rate, sourceTime, playing ) {

		const { media } = record;
		const at = videoTime( media, sourceTime );
		if ( at === undefined || media.readyState < 1 ) {

			media.pause();
			return false;

		}
		if ( ! playing ) media.pause();
		const live = playing && ! record.playFailed;
		const drift = Math.abs( media.currentTime - at );
		const tolerance = live ? ( media.paused ? .03 : Math.max( .08, .08 * rate ) ) : seekTolerance;
		if ( ! media.seeking && drift > tolerance ) {

			media.currentTime = at;
			return false;

		}
		if ( media.seeking || media.readyState < 2 ) return false;
		if ( live && media.playbackRate !== rate ) {

			try { media.playbackRate = rate; }
			catch { record.playFailed = true; media.pause(); return drift <= seekTolerance; }

		}
		if ( live && media.paused && ! record.playPending ) {

			record.playPending = media.play().catch( error => {

				if ( error.name !== 'AbortError' ) record.playFailed = true;

			} ).finally( () => { record.playPending = null; } );

		}
		return true;

	}

	keep( keys ) {

		for ( const key of this.records.keys() ) if ( ! keys.has( key ) ) this.remove( key );

	}

	pause() {

		for ( const { media } of this.records.values() ) media.pause?.();

	}

	remove( key ) {

		const record = this.records.get( key );
		this.records.delete( key );
		const { media, events, url, local, abort, texture } = record;
		abort.abort();
		for ( const [ event, listener ] of events ) media.removeEventListener( event, listener );
		media.pause?.();
		media.removeAttribute( 'src' );
		media.load?.();
		texture?.dispose();
		if ( local ) URL.revokeObjectURL( url );

	}

	dispose() {

		for ( const key of this.records.keys() ) this.remove( key );

	}

}
