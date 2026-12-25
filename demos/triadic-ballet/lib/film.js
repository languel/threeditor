// Writes the ballet to a video file one picture at a time, so that nothing is dropped however slow the computer is.
// The browser encodes (WebCodecs: H.264 and AAC); the MP4 container round it is made here.

const text = new TextEncoder();
const join = parts => { const out = new Uint8Array( parts.reduce( ( sum, part ) => sum + part.length, 0 ) ); let at = 0; for ( const part of parts ) { out.set( part, at ); at += part.length; } return out; };
const u8 = ( ...values ) => new Uint8Array( values );
const u16 = value => u8( value >> 8 & 255, value & 255 );
const u32 = ( ...values ) => { const out = new DataView( new ArrayBuffer( values.length * 4 ) ); values.forEach( ( value, i ) => out.setUint32( i * 4, value ) ); return new Uint8Array( out.buffer ); };
const box = ( type, ...parts ) => { const body = join( parts ); return join( [ u32( body.length + 8 ), text.encode( type ), body ] ); };
const full = ( type, flags, ...parts ) => box( type, u32( flags ), ...parts );
const MATRIX = u32( 0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000 );
const CLOCK = 1000; // the film's own ticks a second

// tracks: { samples: [ { data, key } ], ticks (of one sample), rate (ticks a second), skip (ticks to leave out at the start),
// entry (its sample description), width, height } — a track without a width is sound.
export function mp4( tracks ) {

	// A second of one track, then a second of the next, so that a player never has to look far.
	const runs = [], length = Math.max( ...tracks.map( track => track.samples.length * track.ticks / track.rate ) );
	for ( let second = 0; second < length; second ++ ) for ( const track of tracks ) {

		const per = track.rate / track.ticks, samples = track.samples.slice( Math.ceil( second * per ), Math.ceil( ( second + 1 ) * per ) );
		if ( samples.length ) runs.push( { track, samples, size: samples.reduce( ( sum, one ) => sum + one.data.length, 0 ) } );

	}
	const size = runs.reduce( ( sum, run ) => sum + run.size, 0 );
	const head = box( 'ftyp', text.encode( 'isom' ), u32( 512 ), text.encode( 'isomiso2avc1mp41' ) );
	const index = first => {

		const longest = Math.round( Math.max( ...tracks.map( one => ( one.samples.length * one.ticks - ( one.skip ?? 0 ) ) / one.rate ) ) * CLOCK );
		let at = first;
		for ( const run of runs ) { run.at = at; at += run.size; }
		return box( 'moov', full( 'mvhd', 0, u32( 0, 0, CLOCK, longest, 0x10000 ), u16( 0x100 ), new Uint8Array( 10 ), MATRIX, new Uint8Array( 24 ), u32( tracks.length + 1 ) ), ...tracks.map( ( track, i ) => {

			const { samples, ticks, rate, skip = 0, entry, width = 0, height = 0 } = track, own = runs.filter( run => run.track === track ), shown = Math.round( ( samples.length * ticks - skip ) / rate * CLOCK ), keys = samples.flatMap( ( { key }, n ) => key ? [ n + 1 ] : [] );
			return box( 'trak',
				full( 'tkhd', 3, u32( 0, 0, i + 1, 0, shown, 0, 0 ), u16( 0 ), u16( 0 ), u16( width ? 0 : 0x100 ), u16( 0 ), MATRIX, u32( width * 65536, height * 65536 ) ),
				box( 'edts', full( 'elst', 0, u32( 1, shown, skip, 0x10000 ) ) ),
				box( 'mdia',
					full( 'mdhd', 0, u32( 0, 0, rate, samples.length * ticks ), u16( 0x55c4 ), u16( 0 ) ),
					full( 'hdlr', 0, u32( 0 ), text.encode( width ? 'vide' : 'soun' ), new Uint8Array( 12 ), text.encode( width ? 'Picture\0' : 'Sound\0' ) ),
					box( 'minf', width ? full( 'vmhd', 1, new Uint8Array( 8 ) ) : full( 'smhd', 0, u32( 0 ) ), box( 'dinf', full( 'dref', 0, u32( 1 ), full( 'url ', 1 ) ) ),
						box( 'stbl', full( 'stsd', 0, u32( 1 ), entry ), full( 'stts', 0, u32( 1, samples.length, ticks ) ),
							...( width ? [ full( 'stss', 0, u32( keys.length, ...keys ) ) ] : [] ),
							full( 'stsc', 0, u32( own.length, ...own.flatMap( ( run, n ) => [ n + 1, run.samples.length, 1 ] ) ) ),
							full( 'stsz', 0, u32( 0, samples.length, ...samples.map( one => one.data.length ) ) ),
							full( 'stco', 0, u32( own.length, ...own.map( run => run.at ) ) ) ) ) ) );

		} ) );

	};
	const before = head.length + index( 0 ).length + 8;
	return [ head, index( before ), u32( size + 8 ), text.encode( 'mdat' ), ...runs.flatMap( run => run.samples.map( one => one.data ) ) ];

}

const pictureEntry = ( width, height, config ) => box( 'avc1', new Uint8Array( 6 ), u16( 1 ), new Uint8Array( 16 ), u16( width ), u16( height ), u32( 0x480000, 0x480000, 0 ), u16( 1 ), new Uint8Array( 32 ), u16( 24 ), u8( 255, 255 ), box( 'avcC', config ) );
function soundEntry( channels, rate, config ) {

	const part = ( tag, ...parts ) => { const body = join( parts ); return join( [ u8( tag, body.length ), body ] ); };
	const stream = part( 3, u16( 0 ), u8( 0 ), part( 4, u8( 0x40, 0x15, 0, 0, 0 ), u32( 192000, 192000 ), part( 5, config ) ), part( 6, u8( 2 ) ) );
	return box( 'mp4a', new Uint8Array( 6 ), u16( 1 ), new Uint8Array( 8 ), u16( channels ), u16( 16 ), u32( 0 ), u32( rate * 65536 ), full( 'esds', 0, stream ) );

}

// An encoder that keeps what it makes, and never lets more than a few pictures wait.
function encoder( Kind, config ) {

	const samples = [];
	let description, failed;
	const own = new Kind( { output: ( chunk, meta ) => {

		const data = new Uint8Array( chunk.byteLength );
		chunk.copyTo( data );
		samples.push( { data, key: chunk.type === 'key' } );
		const made = meta?.decoderConfig?.description;
		if ( made ) description ??= new Uint8Array( ArrayBuffer.isView( made ) ? made.buffer.slice( made.byteOffset, made.byteOffset + made.byteLength ) : made.slice( 0 ) );

	}, error: error => { failed = error; } } );
	own.configure( config );
	return {
		samples, get description() { return description; },
		async encode( data, options ) {

			if ( failed ) throw failed;
			own.encode( data, options );
			data.close();
			while ( own.encodeQueueSize > 4 && ! failed ) await new Promise( done => own.addEventListener( 'dequeue', done, { once: true } ) );

		},
		async finish() { await own.flush(); if ( failed ) throw failed; own.close(); },
		stop() { if ( own.state !== 'closed' ) own.close(); }
	};

}

export const canFilm = () => typeof VideoEncoder !== 'undefined';

// draw( time ) puts the picture for a time on the canvas; sound is an AudioBuffer or null.
export async function film( { canvas, draw, duration, sound = null, fps = 50, bitrate = 14e6, progress = () => {}, signal } ) {

	const { width, height } = canvas, video = { codec: 'avc1.640032', width, height, bitrate, framerate: fps, avc: { format: 'avc' } };
	if ( ! ( await VideoEncoder.isConfigSupported( video ) ).supported ) throw new Error( 'This browser cannot write H.264 video at this size.' );
	const tracks = [], pictures = encoder( VideoEncoder, video ), count = Math.round( duration * fps );
	let tones;
	try {

		for ( let i = 0; i < count; i ++ ) {

			signal?.throwIfAborted();
			draw( i / fps );
			await pictures.encode( new VideoFrame( canvas, { timestamp: Math.round( i / fps * 1e6 ), duration: Math.round( 1e6 / fps ) } ), { keyFrame: i % ( fps * 2 ) === 0 } );
			if ( i % 10 === 0 ) { progress( i / count ); await new Promise( done => { const { port1, port2 } = new MessageChannel(); port1.onmessage = done; port2.postMessage( 0 ); } ); }

		}
		await pictures.finish();
		tracks.push( { samples: pictures.samples, ticks: 1000, rate: fps * 1000, width, height, entry: pictureEntry( width, height, pictures.description ) } );
		const audio = sound && { codec: 'mp4a.40.2', sampleRate: sound.sampleRate, numberOfChannels: sound.numberOfChannels, bitrate: 192000 };
		if ( audio && typeof AudioEncoder !== 'undefined' && ( await AudioEncoder.isConfigSupported( audio ) ).supported ) {

			tones = encoder( AudioEncoder, audio );
			const { sampleRate, numberOfChannels, length } = sound, step = 1024;
			for ( let at = 0; at < length; at += step ) {

				const frames = Math.min( step, length - at ), data = new Float32Array( frames * numberOfChannels );
				for ( let c = 0; c < numberOfChannels; c ++ ) data.set( sound.getChannelData( c ).subarray( at, at + frames ), c * frames );
				await tones.encode( new AudioData( { format: 'f32-planar', sampleRate, numberOfChannels, numberOfFrames: frames, timestamp: Math.round( at / sampleRate * 1e6 ), data } ) );

			}
			await tones.finish();
			tracks.push( { samples: tones.samples, ticks: 1024, rate: sampleRate, skip: Math.max( 0, tones.samples.length * 1024 - length > 1024 ? 2112 : 0 ), entry: soundEntry( numberOfChannels, sampleRate, tones.description ) } );

		}
		return { blob: new Blob( mp4( tracks ), { type: 'video/mp4' } ), sound: tracks.length > 1 };

	} finally { pictures.stop(); tones?.stop(); }

}
