// A placeholder for the music: a quiet percussion figure in the tempo of each dance, made here from sine waves and noise.
// It is not Erich Ferstl's score for the film, nor any of the pieces that were danced to in 1922, and quotes neither.
// DOSSIER.md lists what could take its place.

// Beats per minute were measured from the recording; a dance with no clear beat there gets a slow bell instead.
// beat: seconds of the film at which a beat falls.
export const TEMPO = {
	'yellow-1': { bpm: 123, beat: 50.06, voice: 'wood', bar: 4 },
	'yellow-2': { bpm: 121.5, beat: 145.1, voice: 'wood', bar: 4 },
	'yellow-3': { bpm: 121.3, beat: 277.91, voice: 'wood', bar: 4 },
	'yellow-4': { bpm: 62, beat: 391.2, voice: 'soft', bar: 4 },
	'yellow-5': { bpm: 124.3, beat: 505.47, voice: 'drum', bar: 4 },
	'rose-1': { bpm: 125.1, beat: 618.09, voice: 'glass', bar: 4 },
	'rose-2': { bpm: 110.8, beat: 702.55, voice: 'soft', bar: 4 },
	'rose-3': { bpm: 120.5, beat: 956, voice: 'drum', bar: 2 },
	'black-1': { bpm: 40, beat: 1140.4, voice: 'bell', bar: 4 },
	'black-2a': { bpm: 77, beat: 1217.6, voice: 'soft', bar: 2 },
	'black-2b': { bpm: 77, beat: 1229.9, voice: 'soft', bar: 2 },
	'black-3': { bpm: 118, beat: 1486.2, voice: 'glass', bar: 4 },
	'black-4': { bpm: 30, beat: 1656.6, voice: 'bell', bar: 4 }
};

// The notes of a voice for one beat, counted from the start of the dance: [ part of the beat, sound, pitch in Hz, loudness ].
const VOICES = {
	wood: n => [ [ 0, 'wood', n % 4 === 0 ? 420 : 560, n % 4 === 0 ? .5 : .28 ], ...( n % 4 === 2 ? [ [ .5, 'wood', 640, .16 ] ] : [] ), ...( n % 8 === 0 ? [ [ 0, 'drum', 92, .4 ] ] : [] ) ],
	drum: n => [ [ 0, n % 2 ? 'wood' : 'drum', n % 2 ? 700 : 98, n % 2 ? .22 : .6 ], ...( n % 4 === 3 ? [ [ .5, 'hiss', 0, .1 ] ] : [] ), ...( n % 2 ? [] : [ [ 0, 'hiss', 0, .07 ] ] ) ],
	soft: n => [ [ 0, 'drum', n % 2 ? 110 : 82, n % 2 ? .2 : .42 ] ],
	glass: n => [ [ 0, 'bell', [ 880, 1174, 1318, 1174 ][ n % 4 ], n % 4 ? .07 : .13 ], ...( n % 4 === 0 ? [ [ 0, 'drum', 82, .3 ] ] : [] ) ],
	bell: n => [ [ 0, 'bell', [ 220, 330, 294, 247 ][ n % 4 ], .22 ] ]
};

// Every sound of the whole reel as [ time, sound, pitch, loudness ], in reel seconds.
export function beats( sections ) {

	const out = [];
	for ( const { id, start, duration, film } of sections ) {

		const tempo = TEMPO[ id ];
		if ( ! tempo || ! film ) continue;
		const long = 60 / tempo.bpm, first = ( ( tempo.beat - film[ 0 ] ) % long + long ) % long;
		for ( let n = 0; first + n * long < duration - .05; n ++ ) for ( const [ part, ...note ] of VOICES[ tempo.voice ]( n ) ) if ( first + ( n + part ) * long < duration - .05 ) out.push( [ start + first + ( n + part ) * long, ...note ] );

	}
	return out.sort( ( a, b ) => a[ 0 ] - b[ 0 ] );

}

// Plays the beats, and is the clock that the picture follows. Where there is no sound (a test, a blocked browser) an
// ordinary clock takes over.
export class Music {

	constructor( sections ) {

		this.notes = beats( sections );
		this.duration = sections.length ? sections.at( - 1 ).start + sections.at( - 1 ).duration : 0;
		this.playing = false;
		this.at = 0; // where it stands while it rests
		this.next = 0;
		this.quiet = false;

	}

	get muted() { return this.quiet; }

	set muted( value ) { this.quiet = value; if ( this.out ) this.out.gain.setTargetAtTime( value ? 0 : .8, this.context.currentTime, .02 ); }

	now() { return this.running ? this.context.currentTime : performance.now() / 1000; }

	get time() {

		if ( ! this.playing ) return this.at;
		const time = this.now() - this.zero;
		if ( time >= this.duration ) { this.pause(); this.at = this.duration - .001; return this.at; }
		return Math.max( 0, time );

	}

	async prepare() {

		if ( ! this.context && typeof AudioContext !== 'undefined' ) {

			this.context = new AudioContext( { latencyHint: 'interactive' } );
			this.connect( this.quiet ? 0 : .8 );

		}
		if ( this.context?.state === 'suspended' ) await Promise.race( [ this.context.resume(), new Promise( done => setTimeout( done, 400 ) ) ] );

	}

	connect( loud ) {

		const { context } = this;
		this.out = context.createGain();
		this.out.gain.value = loud;
		this.out.connect( context.destination );
		const noise = this.noise = context.createBuffer( 1, context.sampleRate * .4, context.sampleRate ), data = noise.getChannelData( 0 );
		let seed = 7;
		for ( let i = 0; i < data.length; i ++ ) data[ i ] = ( ( seed = seed * 16807 % 2147483647 ) / 1073741823.5 - 1 );

	}

	// The whole sound at once, for a film: an AudioBuffer.
	async render( sampleRate = 48000 ) {

		const copy = Object.assign( Object.create( Music.prototype ), { context: new OfflineAudioContext( 2, Math.round( this.duration * sampleRate ), sampleRate ) } );
		copy.connect( .8 );
		for ( const note of this.notes ) copy.strike( ...note );
		return copy.context.startRendering();

	}

	async play() {

		if ( this.playing || this.starting ) return;
		this.starting = true;
		await this.prepare();
		this.starting = false;
		this.running = this.context?.state === 'running';
		if ( this.at >= this.duration - .1 ) this.at = 0;
		this.zero = this.now() - this.at + .04;
		this.playing = true;
		this.next = this.notes.findIndex( ( [ time ] ) => time >= this.at - .001 );
		if ( this.next < 0 ) this.next = this.notes.length;
		this.timer = setInterval( () => this.schedule(), 60 );
		this.schedule();

	}

	pause() {

		if ( ! this.playing ) return;
		this.at = Math.min( this.duration, Math.max( 0, this.now() - this.zero ) );
		this.playing = false;
		clearInterval( this.timer );
		for ( const source of this.live ?? [] ) try { source.stop(); } catch { /* it was over already */ }
		this.live = new Set();

	}

	seek( time ) {

		const was = this.playing;
		this.pause();
		this.at = Math.min( this.duration, Math.max( 0, time ) );
		if ( was ) this.play();

	}

	schedule() {

		if ( ! this.running ) return;
		const until = this.now() - this.zero + .25;
		while ( this.next < this.notes.length && this.notes[ this.next ][ 0 ] < until ) {

			const [ time, sound, pitch, loud ] = this.notes[ this.next ++ ];
			this.strike( Math.max( this.context.currentTime, this.zero + time ), sound, pitch, loud );

		}

	}

	strike( when, sound, pitch, loud ) {

		const { context } = this, live = this.live ??= new Set();
		const voice = ( source, level, decay, filter ) => {

			const gain = context.createGain();
			gain.gain.setValueAtTime( 0, when );
			gain.gain.linearRampToValueAtTime( level, when + .002 );
			gain.gain.exponentialRampToValueAtTime( 1e-4, when + decay );
			( filter ? source.connect( filter ) : source ).connect( gain ).connect( this.out );
			source.start( when );
			source.stop( when + decay + .02 );
			live.add( source );
			source.onended = () => { live.delete( source ); gain.disconnect(); };

		};
		const tone = ( frequency, to = frequency, time = .05 ) => {

			const source = context.createOscillator();
			source.frequency.setValueAtTime( frequency, when );
			if ( to !== frequency ) source.frequency.exponentialRampToValueAtTime( to, when + time );
			return source;

		};
		const hiss = ( type, frequency, q = 1 ) => {

			const source = context.createBufferSource(), filter = context.createBiquadFilter();
			source.buffer = this.noise;
			Object.assign( filter, { type, } );
			filter.frequency.value = frequency;
			filter.Q.value = q;
			return [ source, filter ];

		};
		if ( sound === 'wood' ) {

			voice( tone( pitch * 1.4, pitch, .02 ), loud * .6, .09 );
			voice( tone( pitch * 2.7 ), loud * .18, .045 );

		} else if ( sound === 'drum' ) {

			voice( tone( pitch * 1.7, pitch, .06 ), loud, .34 );
			const [ source, filter ] = hiss( 'lowpass', 900 );
			voice( source, loud * .18, .04, filter );

		} else if ( sound === 'hiss' ) {

			const [ source, filter ] = hiss( 'highpass', 6500 );
			voice( source, loud, .12, filter );

		} else for ( const [ ratio, level, decay ] of [ [ 1, 1, 2.6 ], [ 2.01, .4, 1.7 ], [ 3.02, .18, 1.1 ], [ 4.21, .09, .6 ] ] ) voice( tone( pitch * ratio ), loud * level, decay );

	}

	dispose() { this.pause(); this.context?.close(); this.context = null; this.running = false; }

}
