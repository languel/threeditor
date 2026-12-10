import { mediaSourceTime, movieEnd } from './MovieSequence.js?v=structure-solve';
import { drawMovieFrame, loadMovieMedia, sampleStripStabilization } from '../../../engine/animation/MovieMedia.js';
import { resolveMoviePlane, sampleMoviePlane } from '../../../engine/animation/MoviePlanes.js';
import { invertProjectiveMap, unitToQuad } from '../../../engine/animation/PlanarMapping.js';
import { MoviePlaneRenderer } from './MoviePlaneRenderer.js?v=planar-overlays';

export class MoviePlayback {

	constructor( canvas, onFrame, onError ) {

		this.canvas = canvas;
		this.ctx = canvas.getContext( '2d', { alpha: false } );
		this.onFrame = onFrame;
		this.onError = onError;
		this.records = new Map();
		this.time = 0;
		this.playing = false;

	}

	setSequence( sequence, sourceFiles ) {

		const entries = new Map();
		for ( const strip of sequence.strips ) {

			const file = sourceFiles.get( strip.path )?.file;
			const existing = this.records.get( strip.id );
			if ( existing && existing.file === file && existing.kind === strip.kind ) {

				entries.set( strip.id, existing );
				this.records.delete( strip.id );

			} else if ( file ) {

				const url = URL.createObjectURL( file );
				const media = loadMovieMedia( strip.kind, url );
				media.addEventListener( strip.kind === 'image' ? 'load' : 'loadeddata', () => this.draw() );
				media.addEventListener( 'seeked', () => {

					this.planeRenderer?.update( media );
					this.draw();

				} );
				media.addEventListener( 'error', () => this.onError( 'Could not decode ' + strip.name + '.' ) );
				entries.set( strip.id, { file, kind: strip.kind, media, url } );

			}

		}
		for ( const record of this.records.values() ) this.release( record );
		this.records = entries;
		this.sequence = sequence;
		this.strips = [ ...sequence.strips ].sort( ( a, b ) => a.channel - b.channel );
		if ( this.canvas.width !== sequence.width ) this.canvas.width = sequence.width;
		if ( this.canvas.height !== sequence.height ) this.canvas.height = sequence.height;
		this.seek( Math.min( this.time, Math.max( 5, movieEnd( sequence ) ) ) );

	}

	async enableAudio( recording = false ) {

		if ( ! this.audio ) this.audio = new AudioContext();
		if ( recording ) this.recordAudio ??= this.audio.createMediaStreamDestination();
		await this.audio.resume();

	}

	mixAudio( record, volume ) {

		if ( ! this.audio ) {

			record.media.volume = volume;
			return;

		}
		if ( ! record.gain ) {

			record.media.volume = 1;
			record.source = this.audio.createMediaElementSource( record.media );
			record.gain = this.audio.createGain();
			record.source.connect( record.gain );
			record.gain.connect( this.audio.destination );

		}
		if ( this.recordAudio && ! record.capturing ) {

			record.gain.connect( this.recordAudio );
			record.capturing = true;

		}
		record.gain.gain.value = volume;

	}

	draw() {

		if ( ! this.sequence || this.closed ) return;
		const { ctx, canvas, time, playing } = this;
		ctx.globalAlpha = 1;
		ctx.fillStyle = '#000000';
		ctx.fillRect( 0, 0, canvas.width, canvas.height );
		if ( this.previewStrip ) {

			this.drawTrackingFrame();
			return;

		}
		for ( const strip of this.strips ) {

			const record = this.records.get( strip.id );
			if ( ! record ) continue;
			const { media } = record;
			const local = time - strip.start;
			const active = local >= 0 && local < strip.duration;
			if ( ! active ) {

				if ( strip.kind !== 'image' ) {

					media.pause();
					if ( ! playing || local > -.5 && local < 0 ) this.seekMedia( strip, media, strip.offset, .03 );

				}
				continue;

			}
			const weight = Math.min( 1, strip.fadeIn > 0 ? local / strip.fadeIn : 1,
				strip.fadeOut > 0 ? ( strip.duration - local ) / strip.fadeOut : 1 );
			if ( strip.kind !== 'image' ) {

				const at = mediaSourceTime( strip, time );
				if ( Number.isFinite( media.duration ) && at >= media.duration ) { media.pause(); continue; }
				this.seekMedia( strip, media, at, playing && ! media.paused ? .2 : .025 );
				if ( playing && media.readyState >= 1 ) {

					media.playbackRate = strip.rate;
					this.mixAudio( record, strip.volume * weight );
					if ( media.paused && ! record.pending && ! record.playFailed ) {

						record.pending = media.play().catch( error => {

							if ( error.name !== 'AbortError' ) {

								record.playFailed = true;
								this.onError( error.message );

							}

						} ).finally( () => { record.pending = null; } );

					}

				} else media.pause();

			}
			if ( strip.kind === 'audio' ) continue;
			const width = strip.kind === 'image' ? media.naturalWidth : media.videoWidth;
			const height = strip.kind === 'image' ? media.naturalHeight : media.videoHeight;
			if ( ! width || ! height || strip.kind === 'video' && media.readyState < 2 ) continue;
			const scale = Math.min( canvas.width / width, canvas.height / height );
			const w = width * scale, h = height * scale;
			ctx.globalAlpha = strip.opacity * weight;
			if ( strip.plane ) this.drawAttachedStrip( strip, media );
			else this.drawStrip( strip, record, w, h );

		}
		ctx.globalAlpha = 1;

	}

	drawStrip( strip, record, width, height ) {

		const { media } = record;
		const { ctx, canvas } = this;
		const x = ( canvas.width - width ) / 2, y = ( canvas.height - height ) / 2;
		drawMovieFrame( ctx, media, x, y, width, height, this.stabilization( strip, record, width / height ) );

	}

	stabilization( strip, record, aspect ) {

		return sampleStripStabilization( strip, record, aspect );

	}

	preparePlaneRendering() {

		if ( ! this.sequence?.strips.some( strip => strip.plane ) ) return;
		if ( this.planeError ) throw this.planeError;
		try {

			this.planeRenderer ??= new MoviePlaneRenderer();

		} catch {

			this.planeError = new Error( 'Plane attachments need a WebGL 2 renderer.' );
			throw this.planeError;

		}

	}

	drawAttachedStrip( strip, media ) {

		const resolved = resolveMoviePlane( this.sequence, strip.plane );
		const source = resolved?.strip;
		if ( ! source || source === strip || source.plane || this.time < source.start || this.time >= source.start + source.duration ) return;
		const record = this.records.get( source.id );
		const video = record?.media;
		if ( ! video || video.readyState < 2 || ! video.videoWidth || mediaSourceTime( source, this.time ) >= video.duration ) return;
		const sample = sampleMoviePlane( source.tracking, resolved.plane, video.currentTime );
		if ( ! sample ) return;
		const { canvas, ctx } = this;
		const fit = Math.min( canvas.width / video.videoWidth, canvas.height / video.videoHeight );
		const width = video.videoWidth * fit, height = video.videoHeight * fit;
		const { motion, zoom } = this.stabilization( source, record, width / height );
		const cos = Math.cos( motion?.angle ?? 0 ), sin = Math.sin( motion?.angle ?? 0 );
		const scale = motion?.scale ?? 1;
		const dx = ( motion?.x ?? 0 ) * height, dy = ( motion?.y ?? 0 ) * height;
		const corners = sample.corners.map( ( [ x, y ] ) => {

			const mx = ( x - .5 ) * width, my = ( y - .5 ) * height;
			return [
				.5 + zoom * ( dx + scale * ( cos * mx - sin * my ) ) / canvas.width,
				.5 + zoom * ( dy + scale * ( sin * mx + cos * my ) ) / canvas.height
			];

		} );
		const mapping = unitToQuad( corners );
		const inverse = mapping && invertProjectiveMap( mapping );
		if ( ! inverse || this.planeError ) return;
		try {

			this.preparePlaneRendering();
			const overlay = this.planeRenderer.render( media, inverse, canvas.width, canvas.height );
			ctx.save();
			try {

				ctx.beginPath();
				ctx.rect( ( canvas.width - width ) / 2, ( canvas.height - height ) / 2, width, height );
				ctx.clip();
				ctx.drawImage( overlay, 0, 0 );

			} finally {

				ctx.restore();

			}

		} catch ( error ) {

			this.planeError = error;
			this.onError( error.message );

		}

	}

	setTrackingPreview( strip ) {

		if ( strip === this.previewStrip ) return;
		this.pause();
		this.previewStrip = strip;
		this.draw();

	}

	drawTrackingFrame() {

		const strip = this.strips.find( item => item.id === this.previewStrip );
		const media = this.records.get( this.previewStrip )?.media;
		if ( ! strip || ! media || ! media.videoWidth || ! Number.isFinite( media.duration ) ) {

			this.onTrackingFrame?.();
			return;

		}
		const at = Math.max( strip.offset, mediaSourceTime( strip, this.time ) );
		this.seekMedia( strip, media, at, .001 );
		const { ctx, canvas } = this;
		const scale = Math.min( canvas.width / media.videoWidth, canvas.height / media.videoHeight );
		const width = media.videoWidth * scale, height = media.videoHeight * scale;
		const x = ( canvas.width - width ) / 2, y = ( canvas.height - height ) / 2;
		if ( media.readyState >= 2 ) ctx.drawImage( media, x, y, width, height );
		const ready = media.readyState >= 2 && ! media.seeking && at <= media.duration;
		this.onTrackingFrame?.( { x, y, width, height, time: media.currentTime, ready } );

	}

	seekMedia( strip, media, time, tolerance ) {

		if ( media.readyState < 1 || media.seeking ) return;
		const next = Math.max( 0, Math.min( time, strip.duration * strip.rate + strip.offset, media.duration - .001 ) );
		if ( Number.isFinite( next ) && Math.abs( media.currentTime - next ) > tolerance ) media.currentTime = next;

	}

	seek( time ) {

		this.time = time;
		if ( this.playing ) this.started = performance.now() - time * 1000;
		this.draw();
		this.onFrame();

	}

	play( done ) {

		const end = movieEnd( this.sequence );
		if ( ! end || this.playing ) return;
		for ( const record of this.records.values() ) record.playFailed = false;
		if ( this.time >= end ) this.seek( 0 );
		this.started = performance.now() - this.time * 1000;
		this.playing = true;
		const tick = now => {

			if ( ! this.playing ) return;
			this.time = Math.min( end, ( now - this.started ) / 1000 );
			if ( this.time >= end ) {

				this.pause();
				this.onFrame();
				done?.();
				return;

			}
			this.draw();
			this.onFrame();
			this.frame = requestAnimationFrame( tick );

		};
		this.draw();
		this.onFrame();
		this.frame = requestAnimationFrame( tick );

	}

	pause() {

		this.playing = false;
		cancelAnimationFrame( this.frame );
		for ( const { media, kind } of this.records.values() ) if ( kind !== 'image' ) media.pause();

	}

	release( record ) {

		const { media, kind, source, gain, url } = record;
		if ( kind !== 'image' ) {

			media.pause();
			media.removeAttribute( 'src' );
			media.load();

		}
		source?.disconnect();
		gain?.disconnect();
		this.planeRenderer?.remove( media );
		URL.revokeObjectURL( url );

	}

	dispose() {

		this.closed = true;
		this.pause();
		for ( const record of this.records.values() ) this.release( record );
		this.records.clear();
		this.planeRenderer?.dispose();
		this.audio?.close().catch( () => {} );

	}

}
