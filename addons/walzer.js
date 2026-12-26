// Walzer — a threeditor add-on that plays songs written as code.
//
// Walzer (https://github.com/DominikScholz/walzer, MIT) is Dominik Scholz's
// music language and sound engine. Its library is bundled in vendor/walzer/ and
// loads the first time a project has a song. The sounds it names are fetched
// from Walzer's repository when a song uses them, and kept by the browser.
//
// - A song is a script of type 'walzer' on any object. The Script panel edits
//   it in Walzer's own colors, and the notes light up in the code as they sound.
// - Songs play with the timeline: they start, pause, loop and scrub with it,
//   and follow its tempo when it has one. An edit takes over at the next bar.
// - In Play mode and on published pages the runtime half plays them, and gives
//   the page a play button.
// - While they play, objects can follow a song: streams named music.<track>.
// - Intensity and Volume are properties of the object, so they can be keyed.
//
// The highlighting and the colors follow Walzer's editor (src/ui/editor.ts,
// src/ui/mini-tokens.ts, web/main.ts and web/style.css there).

export const TYPE = 'walzer';
const HOSTED = 'https://languel.github.io/threeditor/addons/walzer.js';
const DEFAULTS = { intensity: .7, volume: 1 };

// One hue for each track, stepping round the circle so that neighbors differ.
export const TRACK_COLORS = [ '#f06262', '#e9cb47', '#82d64e', '#3fd3a6', '#4cabf2', '#8f78f4', '#e25fd2', '#f5944a', '#c4e04a', '#5f86f2' ];

const TEMPLATE = `// A song in Walzer. Strings are bars: spaces split them into steps.
// Press play, then change something: it takes over at the next bar.
import { note, song, sound, stack } from "walzerjs";

const drums = stack(
  sound("kick ~ kick ~"),
  sound("~ snare ~ snare").gain(0.5),
  sound("hh*8").gain(0.25).pan("0.4 0.6"),
);

const bass = note("<c2 c2 ab1 bb1>*4").sound("triangle").lpf(700).gain(0.7);

const melody = note("<[c4 eb4 g4 bb4] [g4 eb4 c4 ~] [ab4 c5 eb5 c5] [d5 bb4 f4 ~]>")
  .sound("pluck").room(0.3).gain(0.5);

export default song({ title: "New song", bpm: 100, bars: 4 }, {
  drums,
  bass,
  melody,
});
`;

const EXAMPLES = [
	[ 'Dahoam', 'dahoam-astra' ], [ 'Kanal', 'kanal-fable' ], [ 'Krampus', 'krampus-neon' ],
	[ 'Melange', 'melange-fable' ], [ 'Servus', 'servus-astra' ], [ 'Wolkerl', 'wolkerl-neon' ]
];

// --- The library -------------------------------------------------------------

// What both halves share on a page: one audio context, and who plays.
const shared = globalThis[ Symbol.for( 'threeditor.walzer' ) ] ??= { context: null, playing: null };

let library = null;

// { module, base }, from beside this add-on, or else from the hosted copy, for
// an add-on that was pasted in as source or published without its files.
function loadLibrary( addon ) {

	library ??= ( async () => {

		const page = typeof document !== 'undefined' ? document.baseURI : undefined;
		const own = /^https?:|^file:/.test( import.meta.url ) ? import.meta.url : addon?.url ? new URL( addon.url, page ).href : HOSTED;
		let failure;
		for ( const from of new Set( [ own, HOSTED ] ) ) {

			const base = new URL( 'vendor/walzer/', from ).href;
			try { return { base, module: await import( /* @vite-ignore */ base + 'dist-lib/index.js' ) }; }
			catch ( error ) { failure ??= error; }

		}
		throw new Error( 'Walzer could not be loaded: ' + failure.message );

	} )();
	library.catch( () => { library = null; } );
	return library;

}

// --- Compiling ---------------------------------------------------------------

// A song is JavaScript, and opening a project must not run code. So songs are
// compiled in a frame without access to the page, in a worker that can be
// stopped, as Walzer's own editor does (web/sandbox.ts). Only the score, which
// is data, comes back.
const FRAME = `
const workers = new Map();
let script;
onmessage = ( { source, data, ports } ) => {
	if ( source !== parent ) return;
	if ( data.script !== undefined ) script = URL.createObjectURL( new Blob( [ data.script ], { type: 'text/javascript' } ) );
	else if ( data.stop !== undefined ) { workers.get( data.stop )?.terminate(); workers.delete( data.stop ); }
	else {
		const worker = new Worker( script );
		worker.onerror = event => { event.preventDefault(); parent.postMessage( { failed: data.start, message: event.message || 'The compiler did not start' }, '*' ); };
		worker.postMessage( {}, [ ports[ 0 ] ] );
		workers.set( data.start, worker );
	}
};
parent.postMessage( { ready: true }, '*' );`;

const WORKER = `
const __packs = new Map();
let __next = 0;
const __pack = name => new Promise( ( resolve, reject ) => { __packs.set( ++ __next, { resolve, reject } ); __port.postMessage( { pack: name, id: __next } ); } );
let __port;
self.onmessage = event => {
	__port = event.ports[ 0 ];
	__port.onmessage = async ( { data } ) => {
		if ( data.pack ) {
			const waiting = __packs.get( data.pack );
			return data.value ? waiting.resolve( { default: data.value } ) : waiting.reject( new Error( 'A sound list could not be loaded' ) );
		}
		try {
			const { program, own, result } = await compileWithPacks( () => {
				const program = evaluate( data.source ), own = program.bpm;
				if ( data.tempo || data.signature || data.speed !== 1 ) {
					const { numerator, denominator } = data.signature || { numerator: 4, denominator: 4 };
					program.bpm = ( data.tempo || own ) * data.speed * denominator / numerator;
				}
				const result = compileProgram( program );
				return { program, own, result, needs: result.needs, needsMaps: result.needsMaps };
			} );
			const { score, sources, deferred, warnings, locations } = result;
			__port.postMessage( { song: { score, sources, deferred, warnings, bpm: own, spans: locations.map( list => ( list || [] ).map( ( { start, end } ) => [ start, end ] ) ) } } );
		} catch ( error ) {
			__port.postMessage( { error: { message: String( error?.message ?? error ).replace( /^Line \\d+: /, '' ), line: error?.line } } );
		}
	};
};
`;

let sandbox = null, workerCount = 0;
const workerFailed = new Map();

function openSandbox( { base } ) {

	sandbox ??= ( async () => {

		const url = base + 'dist-lib/index.js', response = await fetch( url );
		if ( ! response.ok ) throw new Error( `The compiler could not be loaded (HTTP ${ response.status })` );
		// A worker in such a frame can't be a module, so what is one about the library goes.
		const script = '"use strict";' + ( await response.text() ).replace( /^export \{[^}]*\};?\s*$/m, '' ).replaceAll( 'import.meta.url', JSON.stringify( url ) ).replaceAll( 'import.meta', '({})' ).replace( /\bimport\((["'])\.\//g, '__pack($1' ) + WORKER;
		const frame = document.createElement( 'iframe' );
		frame.sandbox.add( 'allow-scripts' );
		frame.hidden = true;
		frame.title = 'Song compiler';
		const policy = "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:; connect-src https:";
		frame.srcdoc = `<!doctype html><meta http-equiv="Content-Security-Policy" content="${ policy }"><script>${ FRAME }<\/script>`;
		await new Promise( ( resolve, reject ) => {

			addEventListener( 'message', ( { source, data } ) => {

				if ( source !== frame.contentWindow ) return;
				if ( data?.ready ) resolve();
				else if ( data?.failed ) workerFailed.get( data.failed )?.( new Error( String( data.message ).slice( 0, 300 ) ) );

			} );
			setTimeout( () => reject( new Error( 'The compiler did not start' ) ), 10000 );
			document.body.append( frame );

		} );
		frame.contentWindow.postMessage( { script }, '*' );
		return ( message, ports = [] ) => frame.contentWindow.postMessage( message, '*', ports );

	} )();
	sandbox.catch( () => { sandbox = null; } );
	return sandbox;

}

let spare = null; // a worker that has started already, for the next edit

function startWorker( post ) {

	const id = ++ workerCount, { port1, port2 } = new MessageChannel();
	const failed = new Promise( ( _, reject ) => workerFailed.set( id, reject ) );
	failed.catch( () => {} );
	post( { start: id }, [ port2 ] );
	return { port: port1, failed, stop() { workerFailed.delete( id ); port1.close(); post( { stop: id } ); } };

}

// Song text to { score, sources, deferred, warnings, spans, bpm }. tempo and
// signature replace the song's own, and speed (1) plays it slower or faster at the
// same pitch. Errors have a line when it is known.
async function compile( walzer, { speed = 1, ...request } ) {

	const post = await openSandbox( walzer );
	const worker = spare || startWorker( post );
	spare = null;
	let timer;
	try {

		const song = await Promise.race( [ worker.failed, new Promise( ( resolve, reject ) => {

			timer = setTimeout( () => reject( new Error( 'The song takes too long to read. Does a loop never end?' ) ), 15000 );
			worker.port.onmessage = async ( { data } ) => {

				if ( data.pack ) {

					let value;
					if ( /^[\w-]+\.js$/.test( data.pack ) ) value = await import( /* @vite-ignore */ walzer.base + 'dist-lib/' + data.pack ).then( module => module.default, () => undefined );
					worker.port.postMessage( { pack: data.id, value } );

				} else if ( data.error ) reject( Object.assign( new Error( String( data.error.message ).slice( 0, 2000 ) ), { line: Number( data.error.line ) || undefined } ) );
				else resolve( data.song );

			};
			worker.port.postMessage( { ...request, speed } );

		} ) ] );
		return checkSong( walzer.module, song );

	} finally {

		clearTimeout( timer );
		worker.stop();
		spare = startWorker( post );

	}

}

// What the sandbox returns came from the song's code, so it is checked: a score
// the engine accepts, and sounds from the web or from Walzer's own folder.
export function checkSong( { validateScore }, song ) {

	validateScore( song.score );
	const web = url => typeof url === 'string' && /^https?:\/\/\S+$/i.test( url );
	const sources = {};
	for ( const [ id, source ] of Object.entries( song.sources || {} ) ) {

		const { url, manifests, ...rest } = source;
		if ( url !== undefined && ( source.bundled === true ? /^audio\/[\w.-]+$/.test( url ) : web( url ) ) ) rest.url = url;
		if ( Array.isArray( manifests ) ) rest.manifests = manifests.filter( web );
		sources[ id ] = rest;

	}
	return { score: song.score, sources, deferred: song.deferred, bpm: Number( song.bpm ) || 120, spans: song.spans, warnings: ( song.warnings || [] ).map( String ) };

}

// --- What sounds -------------------------------------------------------------

// A layer with an intensity threshold fades in around it, as in Walzer's engine.
export function layerGain( threshold, intensity ) {

	if ( ! threshold ) return 1;
	const x = Math.max( 0, Math.min( 1, ( intensity - threshold + .12 ) / .24 ) );
	return x * x * ( 3 - 2 * x );

}

// A function from the place in the loop to the pieces of code that sound there:
// ( { position, looped, since, intensity } ) => Map of 'from:to' -> track index.
export function soundingCode( { score, spans } ) {

	const { events, seconds, tracks } = score, shortest = .09; // drum hits stay lit long enough to see
	const reach = events.reduce( ( most, event ) => Math.max( most, Math.min( event.d, seconds ) ), shortest );
	const wrapping = events.flatMap( ( event, i ) => event.t + event.d > seconds ? [ i ] : [] );
	return ( { position, looped = false, since = 0, held = true, intensity = 1 } ) => {

		const lit = new Map();
		const light = i => {

			const { track } = events[ i ];
			if ( layerGain( tracks[ track ]?.intensity, intensity ) < .05 ) return;
			for ( const [ from, to ] of spans[ i ] || [] ) if ( to > from && ! lit.has( from + ':' + to ) ) lit.set( from + ':' + to, track );

		};
		let low = 0, high = events.length;
		while ( low < high ) {

			const middle = low + high >> 1;
			if ( events[ middle ].t < position - reach ) low = middle + 1;
			else high = middle;

		}
		for ( let i = low; i < events.length && events[ i ].t <= position; i ++ ) {

			const { t, d } = events[ i ];
			if ( ! looped && t < since - 1e-6 && ! ( held && t + d > since ) ) continue;
			if ( position < t + Math.max( d, shortest ) ) light( i );

		}
		if ( looped ) for ( const i of wrapping ) if ( position < events[ i ].t + events[ i ].d - seconds ) light( i );
		return lit;

	};

}

// A function from the place in the loop to what each track does there:
// ( position, intensity ) => [ { level, note } ]. level jumps to 1 when a note
// starts, falls while it rings and goes to 0 after it; note is its MIDI number.
export function trackLevels( { score } ) {

	const tracks = score.tracks.map( ( track, i ) => ( { threshold: track.intensity, events: score.events.filter( event => event.track === i ) } ) );
	return ( position, intensity = 1 ) => tracks.map( ( { threshold, events } ) => {

		let low = 0, high = events.length;
		while ( low < high ) {

			const middle = low + high >> 1;
			if ( events[ middle ].t <= position ) low = middle + 1;
			else high = middle;

		}
		const event = events[ low - 1 ];
		if ( ! event ) return { level: 0, note: undefined };
		const age = position - event.t, held = Math.max( event.d, .06 );
		const level = ( .3 + .7 * Math.exp( - age / .16 ) ) * Math.exp( - Math.max( 0, age - held ) / .12 ) * layerGain( threshold, intensity );
		return { level: level < .001 ? 0 : level, note: event.note };

	} );

}

const FADE = 300, FADE_STEPS = 12; // milliseconds a note takes to go dark, and how finely

// One song: its code, what it compiled to, and the player that sounds it.
class Song {

	constructor( deck, key ) {

		this.deck = deck;
		this.key = key;
		this.name = '';
		this.source = '';
		this.request = '';
		this.compiled = null; // the newest version that compiled
		this.sounding = null; // the version that plays now
		this.error = null;
		this.loading = '';
		this.player = null;
		this.running = false;
		this.waiting = []; // versions that take over at the next bar
		this.lit = new Map();
		this.fading = new Map();

	}

	// In seconds of the timeline, which a slower speed fills with more seconds of sound.
	get duration() { return this.compiled ? this.compiled.score.seconds * this.compiled.speed : 0; }

	get loop() { return this.compiled ? this.compiled.score.loop !== false : true; }

	// Compile this text at the timeline's tempo, or its own when it has none.
	// text is what to compile: { source, place }, the text with the values of its
	// controls in it and where its positions are in source.
	async write( source, { tempo, signature, speed = 1 } = {}, text = { source, place: position => position } ) {

		const request = JSON.stringify( [ source, text.source, tempo, signature, speed ] );
		if ( request === this.request ) return;
		this.request = request;
		this.source = source;
		// Another speed doesn't wait for the next bar: the sound stops, and picks up where the piece is.
		if ( this.speed !== speed ) this.pause();
		this.speed = speed;
		// A knob asks for many versions. Only the newest is compiled after the one at work.
		while ( this.compiling ) await this.compiling;
		if ( this.request !== request || this.disposed ) return;
		let finished;
		this.compiling = new Promise( resolve => { finished = resolve; } );
		try {

			const walzer = await loadLibrary( this.deck.addon );
			const compiled = await compile( walzer, { source: text.source, tempo, signature, speed } );
			if ( this.request !== request ) return;
			compiled.source = source;
			compiled.speed = speed;
			if ( text.source !== source ) compiled.spans = compiled.spans.map( list => list.map( ( [ from, to ] ) => [ text.place( from ), text.place( to ) ] ) );
			compiled.sounds = soundingCode( compiled );
			this.compiled = compiled;
			this.name = compiled.score.title || 'Song';
			this.error = null;

		} catch ( error ) {

			if ( this.request !== request ) return;
			// The engine names the statement; a misspelled name is found more closely.
			const name = /^([\w$]+) is not defined/.exec( error.message )?.[ 1 ], at = name ? source.search( new RegExp( '(?<![\\w$])' + name.replaceAll( '$', '\\$' ) + '(?![\\w$])' ) ) : - 1;
			if ( at >= 0 ) error.line = source.slice( 0, at ).split( '\n' ).length;
			this.error = error;

		} finally {

			this.compiling = null;
			finished();

		}
		this.deck.changed( this );
		if ( ! this.error && ( this.player || this.loading ) ) await this.load();

	}

	// Give the newest version to the player. Versions that arrive meanwhile are
	// taken up when this one is in.
	async load() {

		if ( this.loader ) return this.loader;
		this.loader = ( async () => {

			while ( this.compiled && this.compiled !== this.loaded && ! this.disposed ) {

				const version = this.loaded = this.compiled;
				try {

					const { module, base } = await loadLibrary( this.deck.addon );
					if ( this.disposed ) return;
					if ( ! this.player ) {

						this.output = shared.context.createGain();
						this.output.connect( shared.context.destination );
						const player = new module.Player( { base: base + 'public/', context: shared.context, output: this.output, onProgress: progress => {

							this.loading = progress.total > 1 ? `Loading sounds ${ progress.done ?? progress.loaded ?? 0 } of ${ progress.total }` : 'Loading sounds';
							this.deck.changed( this );

						} } );
						this.loading = 'Loading sounds';
						this.deck.changed( this );
						await player.load( version );
						if ( this.disposed ) return player.dispose();
						this.player = player;
						this.sounding = version;

					} else if ( this.running ) {

						const update = await this.player.update( version );
						this.waiting.push( { id: update.version, version } );

					} else {

						await this.player.load( version );
						this.running = false;
						this.waiting = [];
						this.sounding = version;

					}
					this.missing = this.player.missing;

				} catch ( error ) {

					if ( this.disposed ) return;
					if ( this.compiled === version ) {

						this.error = error;
						this.failed = version;

					}

				}
				this.loading = '';
				this.deck.changed( this );

			}

		} )().finally( () => { this.loader = null; } );
		return this.loader;

	}

	// Called on every frame with the time the piece is at.
	follow( time, playing, { intensity = DEFAULTS.intensity, volume = DEFAULTS.volume } = {} ) {

		const now = performance.now();
		if ( ! playing || ! this.compiled ) {

			if ( this.compiled ) this.at = ( this.loop ? time % this.duration : time ) / this.compiled.speed;
			return this.pause();

		}
		if ( ! this.player || this.loaded !== this.compiled ) {

			if ( this.compiled !== this.failed ) this.load();
			if ( ! this.player || ! this.sounding ) return;

		}
		if ( this.sounding.speed !== this.speed ) return this.pause();
		time /= this.speed;
		const { score } = this.takeOver(), { seconds } = score, loops = score.loop !== false;
		if ( ! loops && time >= seconds + ( score.tail || 0 ) ) return this.pause();
		if ( this.player.intensity !== intensity ) this.player.setIntensity( intensity );
		if ( this.level !== volume ) this.output.gain.setTargetAtTime( this.level = Math.max( 0, volume ), shared.context.currentTime, .02 );
		const at = loops ? time % seconds : time;
		this.at = at;
		this.followed = now;
		if ( ! this.running ) {

			this.running = true;
			this.settled = now + 500;
			this.player.seek( Math.max( 0, at + ( shared.master ? this.lead || 0 : 0 ) ) % seconds ).catch( () => {} );
			this.player.resume().catch( () => {} );
			this.deck.changed( this );

		} else if ( now > this.settled && ! this.waiting.length && Math.abs( this.gap() ) > ( shared.master ? .04 : .15 ) ) {

			// The playhead jumped, or the sound fell behind. Next to other
			// instruments that is heard sooner, so what a jump misses by is made up for.
			const gap = this.gap();
			if ( shared.master && Math.abs( gap ) < .3 ) this.lead = Math.min( .3, Math.max( - .3, ( this.lead || 0 ) - gap ) );
			this.settled = now + 500;
			this.player.seek( Math.max( 0, at + ( shared.master ? this.lead || 0 : 0 ) ) % seconds ).catch( () => {} );

		}

	}

	pause() {

		if ( ! this.running ) return;
		this.running = false;
		this.player.pause().catch( () => {} );
		this.deck.changed( this );

	}

	takeOver() {

		const active = this.player.engine?.version?.() ?? Infinity;
		while ( this.waiting.length && this.waiting[ 0 ].id <= active ) this.sounding = this.waiting.shift().version;
		return this.sounding;

	}

	// Seconds that the sound is ahead of the piece, the short way round the loop.
	gap() {

		const { seconds, loop } = this.sounding.score;
		const gap = this.player.position() - this.at - ( performance.now() - this.followed ) / 1000;
		return loop === false ? gap : gap - Math.round( gap / seconds ) * seconds;

	}

	// For the clock that this song keeps; undefined while there is nothing to go by.
	drift() {

		// A MIDI clock keeps the time instead.
		if ( shared.master || ! this.running || shared.context?.state !== 'running' || performance.now() < this.settled - 350 ) return undefined;
		const gap = this.gap();
		return Math.abs( gap ) < .15 ? gap * this.speed : undefined;

	}

	// The code to light up: { source, spans: [ { from, to, className, css } ] }.
	highlight() {

		const now = performance.now(), version = this.sounding;
		if ( ! version ) return null;
		if ( this.shown !== version ) {

			this.shown = version;
			this.lit.clear();
			this.fading.clear();

		}
		const engine = this.player?.engine;
		const lit = ! this.running || shared.context.state !== 'running' ? new Map() : version.sounds( {
			position: this.player.position(), looped: this.player.loops() > 0, since: engine?.since?.() ?? 0, held: engine?.pickedUp?.() ?? true, intensity: this.player.intensity
		} );
		for ( const [ span, track ] of this.lit ) if ( ! lit.has( span ) ) this.fading.set( span, { track, at: now } );
		this.lit = lit;
		const spans = [];
		const add = ( span, track, level ) => {

			const [ from, to ] = span.split( ':' ).map( Number );
			spans.push( { from, to, className: level < 1 ? 'walzer-fade' : 'walzer-live', css: `--live:${ trackColor( track ) };--lit:${ level }` } );

		};
		for ( const [ span, track ] of lit ) add( span, track, 1 );
		for ( const [ span, { track, at } ] of this.fading ) {

			const t = ( now - at ) / FADE, level = Math.round( ( 1 - t * t * ( 3 - 2 * t ) ) * FADE_STEPS ) / FADE_STEPS;
			if ( lit.has( span ) || t >= 1 || level <= 0 ) this.fading.delete( span );
			else add( span, track, Math.min( level, .99 ) );

		}
		return { source: version.source, spans };

	}

	// Tell a running piece what the song does, so that objects, Logic Nodes and
	// scripts can follow it: see docs/addons.md, Walzer.
	publish( streams, topics ) {

		const version = this.sounding || this.compiled;
		if ( ! version || this.at === undefined ) return;
		const { score } = version, send = ( topic, value ) => { topics.add( topic ); streams.publish( topic, value ); };
		if ( this.published !== version ) {

			this.published = version;
			version.levels ??= trackLevels( version );
			send( 'music.score', { title: this.name, seconds: score.seconds, bpm: version.bpm,
				tracks: score.tracks.map( ( { name, intensity }, i ) => ( { name, intensity, color: trackColor( i ) } ) ),
				notes: score.events.map( ( { t, d, track, note } ) => ( { time: t, duration: d, track, note } ) ) } );

		}
		const position = this.running && this.player ? this.player.position() : this.at;
		const { intensity } = songSettings( this.object );
		send( 'music.time', position );
		version.levels( position, intensity ).forEach( ( { level, note }, i ) => {

			const topic = 'music.' + score.tracks[ i ].name;
			send( topic, level );
			if ( note !== undefined ) send( topic + '.note', note );

		} );

	}

	dispose() {

		this.disposed = true;
		this.running = false;
		this.request = '';
		this.player?.dispose();
		this.output?.disconnect();
		this.player = null;

	}

}

const trackColor = index => TRACK_COLORS[ index % TRACK_COLORS.length ];

// The songs of a project, by script.
class Deck {

	constructor( addon, changed = () => {} ) {

		this.addon = addon;
		this.changed = changed;
		this.songs = new Map();

	}

	// entries: [ { key, source, text?, object } ]. meter: { tempo?, signature? } of the timeline.
	sync( entries, meter ) {

		const keys = new Set( entries.map( entry => entry.key ) );
		for ( const [ key, song ] of this.songs ) if ( ! keys.has( key ) ) {

			song.dispose();
			this.songs.delete( key );
			this.changed( song, true );

		}
		for ( const { key, source, text, object } of entries ) {

			let song = this.songs.get( key );
			if ( ! song ) this.songs.set( key, song = new Song( this, key ) );
			song.object = object;
			song.write( source, meter, text );

		}

	}

	// Sound starts only after a click or a key, so a context that waits is asked again.
	wake() {

		shared.context ??= new AudioContext( { latencyHint: 'interactive' } );
		const now = performance.now();
		if ( shared.context.state !== 'running' && ! ( now - this.asked < 500 ) ) {

			this.asked = now;
			shared.context.resume().catch( () => {} );

		}

	}

	follow( time, playing ) {

		if ( ! this.songs.size ) return;
		if ( playing ) this.wake();
		for ( const song of this.songs.values() ) song.follow( time, playing, songSettings( song.object ) );

	}

	get busy() { return [ ...this.songs.values() ].some( song => ! song.error && ( ! song.compiled || ! song.player ) ); }

	drift() {

		for ( const song of this.songs.values() ) {

			const drift = song.drift();
			if ( drift !== undefined ) return drift;

		}

	}

	dispose() { for ( const song of this.songs.values() ) song.dispose(); this.songs.clear(); }

}

function songSettings( object ) {

	const { intensity, volume } = object?.userData?.walzer || {};
	return { intensity: Number.isFinite( intensity ) ? intensity : DEFAULTS.intensity, volume: Number.isFinite( volume ) ? volume : DEFAULTS.volume };

}

const isSong = script => script?.type === TYPE && ! script.generated && script.enabled !== false && typeof script.source === 'string';
const timelineTempo = scene => ( { tempo: shared.tempo ?? scene?.userData.timeline?.tempo, signature: scene?.userData.timeline?.signature } );

// --- Play mode and published pages -------------------------------------------

// The clock of a piece with music: steady, a little faster or slower when the
// sound says so, and back to the start after duration. It waits for the songs
// to load, for ten seconds at most.
export function songClock( deck, { duration, now = () => performance.now() / 1000 } ) {

	let time = 0, playing = false, last = now(), waited = 0;
	function read() {

		const at = now(), delta = Math.max( 0, at - last );
		last = at;
		if ( playing ) {

			if ( deck.busy && waited < 10 && time === 0 ) {

				waited += delta;
				deck.follow( 0, true );
				return time;

			}
			const drift = deck.drift();
			time += Number.isFinite( drift ) ? delta + Math.min( delta / 2, Math.max( - delta / 2, drift / 10 ) ) : delta;
			const end = duration();
			if ( end > 0 && time >= end ) time %= end;

		}
		deck.follow( time, playing );
		return time;

	}
	return {
		get time() { return read(); },
		get duration() { return duration(); },
		get playing() { return playing; },
		get busy() { return deck.busy; },
		play() { read(); playing = true; },
		pause() { read(); playing = false; deck.follow( time, false ); },
		seek( to ) { read(); time = Math.max( 0, to ); deck.follow( time, playing ); },
		// A little on or back, to keep up with another clock.
		nudge( by ) { time = Math.max( 0, time + by ); }
	};

}

function runtime( { engine, player, addon, scriptText, streams = engine.streams } ) {

	const entries = Object.entries( engine.scriptSources || {} ).flatMap( ( [ uuid, scripts ] ) => scripts.flatMap( ( script, index ) => {

		const object = engine.camera?.uuid === uuid ? engine.camera : engine.scene.getObjectByProperty( 'uuid', uuid );
		return isSong( script ) && object ? [ { key: uuid + ':' + index, source: script.source, text: scriptText?.( script ), script, object } ] : [];

	} ) );
	if ( ! entries.length ) return;
	const deck = new Deck( addon, () => shared.playing === deck && shared.refresh?.() );
	const sync = () => deck.sync( entries, timelineTempo( engine.scene ) );
	const name = () => [ ...deck.songs.values() ].map( song => song.name || 'Song' ).join( ', ' );
	const duration = () => Math.max( 0, engine.duration || 0, ...[ ...deck.songs.values() ].map( song => song.duration ) );
	const clock = songClock( deck, { duration } );
	const transport = Object.defineProperties( {}, { ...Object.getOwnPropertyDescriptors( clock ), name: { get: name } } );
	const topics = new Set();
	let own = false;
	// The controls that a song declares beside its constants, for the control
	// stack, MIDI and other scripts.
	for ( const entry of entries ) if ( Object.keys( entry.text?.values ?? {} ).length ) engine.scripts.parameters.set( entry.key, {
		inline: entry.text.values, actions: {}, watches: {}, object: entry.object,
		get values() { return entry.text.values; },
		apply( next ) { entry.text = scriptText( { ...entry.script, source: entry.source }, { ...entry.script.paramValues, ...entry.text.values, ...next } ); this.inline = entry.text.values; }
	} );
	// An edit in the Script panel is heard while the piece plays.
	deck.write = ( key, source ) => {

		const entry = entries.find( entry => entry.key === key );
		if ( ! entry || entry.source === source ) return;
		entry.source = source;
		entry.text = scriptText?.( { ...entry.script, source }, { ...entry.script.paramValues, ...entry.text?.values } );
		sync();

	};
	sync();
	return {
		start() {

			shared.playing = deck;
			// Another script's music, if there is any, keeps the time instead.
			own = Boolean( player?.setTransport ) && ! player.transport;
			if ( ! own ) return;
			clock.play();
			player.setTransport( transport );

		},
		update( engine, time ) {

			sync();
			if ( ! own ) deck.follow( time, true );
			for ( const song of deck.songs.values() ) song.publish( streams, topics );

		},
		seek( engine, time ) { sync(); if ( ! own ) deck.follow( time, false ); },
		stop() {

			clock.pause();
			deck.follow( 0, false );
			for ( const topic of topics ) streams.clear( topic );
			topics.clear();
			for ( const song of deck.songs.values() ) song.published = null;
			if ( shared.playing === deck ) shared.playing = null;

		},
		dispose() {

			if ( player?.transport === transport ) player.setTransport( null );
			if ( shared.playing === deck ) shared.playing = null;
			deck.dispose();

		}
	};

}

// --- The language in the Script panel ----------------------------------------

const PLAIN = /[^\s[\]<>,|*/@!?%()]/;
const MODIFIERS = '!@?*/%';

// The pieces of a notation string, as [ from, to, kind ]. It follows Walzer's
// miniTokens closely enough to color each symbol; it never decides what plays.
export function notationTokens( text, use = '' ) {

	if ( use === 'during' ) return [ ...text.matchAll( /\d+(?:\.\d+)?|\.\d+|-/g ) ].map( match => [ match.index, match.index + match[ 0 ].length, match[ 0 ] === '-' ? 'span' : 'bar' ] );
	const tokens = [], sound = use === 'sound' || use === 'bank';
	for ( let i = 0; i < text.length; ) {

		const c = text[ i ], from = i ++;
		if ( /[\s)]/.test( c ) ) continue;
		if ( '[]'.includes( c ) || ',|'.includes( c ) ) tokens.push( [ from, i, 'group' ] );
		else if ( '<>'.includes( c ) ) tokens.push( [ from, i, 'alt' ] );
		else if ( c === '(' ) {

			const close = text.indexOf( ')', from );
			i = close < 0 ? text.length : close + 1;
			tokens.push( [ from, i, 'repeat' ] );

		} else if ( c === '/' && /[A-G]/.test( text[ i ] ?? '' ) && tokens.at( - 1 )?.[ 1 ] === from ) {

			// The bass of a chord symbol, as in D/F#.
			while ( i < text.length && PLAIN.test( text[ i ] ) ) i ++;
			tokens.at( - 1 )[ 1 ] = i;

		} else if ( MODIFIERS.includes( c ) ) {

			i += /^(?:\d+\.?\d*|\.\d+)?/.exec( text.slice( i ) )[ 0 ].length;
			tokens.push( [ from, i, 'repeat' ] );

		} else {

			while ( i < text.length && PLAIN.test( text[ i ] ) ) i ++;
			const word = text.slice( from, i );
			if ( /^[~.-]$/.test( word ) ) tokens.push( [ from, i, 'rest' ] );
			else if ( word === '_' ) tokens.push( [ from, i, 'repeat' ] );
			else if ( /^-?(?:\d+\.?\d*|\.\d+)$/.test( word ) ) tokens.push( [ from, i, 'degree' ] );
			else {

				const colon = word.indexOf( ':' ), end = colon > 0 ? from + colon : i;
				tokens.push( [ from, end, sound ? 'sound' : 'note' ] );
				if ( end < i ) tokens.push( [ end, i, 'quality' ] );

			}

		}

	}
	return tokens;

}

const BUILDERS = new Set( [ 'seq', 'cat', 'stack', 'weight' ] );

// JavaScript with Walzer's names, methods and notation told apart. Strings are
// notation where they are given to a call or kept in a constant.
export function songMode( CodeMirror, config ) {

	const js = CodeMirror.getMode( config, 'javascript' );
	const copy = state => ( { ...state, js: CodeMirror.copyState( js, state.js ), calls: state.calls.slice(), queue: state.queue.slice() } );

	function use( { calls, assigned } ) {

		for ( let i = calls.length - 1; i >= 0; i -- ) {

			const { bracket, name } = calls[ i ];
			if ( bracket === '{' ) return undefined;
			if ( bracket === '(' && ! BUILDERS.has( name ) ) return name;

		}
		return assigned ? '' : undefined;

	}

	return {
		startState: base => ( { js: CodeMirror.startState( js, base ), calls: [], queue: [], word: '', assigned: false, before: '' } ),
		copyState: copy,
		blankLine: state => js.blankLine?.( state.js ),
		indent: ( state, after, line ) => js.indent( state.js, after, line ),
		innerMode: state => ( { mode: js, state: state.js } ),
		electricInput: js.electricInput, lineComment: js.lineComment, blockCommentStart: js.blockCommentStart, blockCommentEnd: js.blockCommentEnd, fold: js.fold, closeBrackets: js.closeBrackets, helperType: js.helperType,
		token( stream, state ) {

			if ( state.queue.length ) {

				const [ end, style ] = state.queue.shift();
				stream.pos = end;
				return style;

			}
			const style = js.token( stream, state.js ), text = stream.current();
			if ( ! style && /^\s*$/.test( text ) ) return style;
			if ( /^string/.test( style || '' ) ) {

				const name = use( state );
				state.before = 'string';
				if ( name === undefined || text.includes( '${' ) ) return style;
				// Hand the string out again, piece by piece.
				const start = stream.start;
				let at = start;
				for ( const [ from, to, kind ] of notationTokens( text.replace( /["'`]/g, ' ' ), name ) ) {

					if ( start + from > at ) state.queue.push( [ start + from, style ] );
					state.queue.push( [ at = start + to, style + ' mn-' + kind ] );

				}
				if ( at < stream.pos ) state.queue.push( [ stream.pos, style ] );
				const [ end, first ] = state.queue.shift();
				stream.pos = end;
				return first;

			}
			if ( style === 'comment' ) return style;
			let own = style;
			if ( '([{'.includes( text ) && text ) {

				state.calls.push( { bracket: text, name: state.word } );
				state.word = '';

			} else if ( ')]}'.includes( text ) && text ) state.calls.pop();
			else if ( text === '=' && ! state.calls.length ) state.assigned = true;
			else if ( text === ';' || style === 'keyword' ) state.assigned = false;
			if ( /^(variable|property|def)/.test( style || '' ) ) {

				const next = stream.string.slice( stream.pos );
				if ( state.before === '.' ) own = 'song-method';
				else if ( style.startsWith( 'property' ) ) own = 'song-key';
				else if ( /^\s*\(/.test( next ) ) own = 'song-call';
				else own = 'song-name';
				state.word = text;

			} else if ( text !== '(' ) state.word = '';
			if ( ! style || style === 'operator' ) own = /[=+*/<>!&|?-]/.test( text ) ? 'song-operator' : 'song-punctuation';
			state.before = text;
			return own;

		}
	};

}

// Where each track's own code is: its entry in song() and the constant it names.
// Returns [ { name, ranges: [ [ from, to ] ] } ] in the order they are written.
export function trackCode( program ) {

	let tracks;
	const constants = new Map(), counts = new Map();
	( function visit( node ) {

		if ( ! node || typeof node.type !== 'string' ) return;
		if ( node.type === 'VariableDeclaration' && node.declarations.length === 1 && node.declarations[ 0 ].id.type === 'Identifier' ) constants.set( node.declarations[ 0 ].id.name, node );
		if ( node.type === 'CallExpression' && node.callee.name === 'song' && node.arguments[ 1 ]?.type === 'ObjectExpression' ) tracks = node.arguments[ 1 ];
		for ( const value of Object.values( node ) ) {

			if ( Array.isArray( value ) ) value.forEach( visit );
			else if ( value && typeof value === 'object' ) visit( value );

		}

	} )( program );
	const found = [];
	const read = object => {

		for ( const property of object.properties ) {

			if ( property.type !== 'Property' ) continue;
			if ( property.value.type === 'ObjectExpression' ) read( property.value );
			else {

				const constant = property.value.type === 'Identifier' ? property.value.name : undefined;
				if ( constant ) counts.set( constant, ( counts.get( constant ) || 0 ) + 1 );
				found.push( { name: String( property.key.name ?? property.key.value ), constant, ranges: [ [ property.start, property.end ] ] } );

			}

		}

	};
	if ( tracks ) read( tracks );
	return found.map( ( { name, constant, ranges } ) => {

		const declaration = counts.get( constant ) === 1 && constants.get( constant );
		return { name, ranges: declaration ? [ ...ranges, [ declaration.start, declaration.end ] ] : ranges };

	} );

}

const STYLE = `
.walzer-code { --base: 0; --lift: 1; --syn-text: oklch(.86 .004 270); --syn-comment: oklch(.6 .006 270); --syn-call: oklch(.96 .004 270); --syn-method: oklch(.76 .032 175); --syn-key: oklch(.7 .026 240);
	--syn-string: oklch(.89 .038 82); --syn-number: oklch(.85 .045 50); --syn-keyword: oklch(.7 .038 0); --syn-name: oklch(.9 .012 270); --syn-operator: oklch(.66 .012 270); --syn-punctuation: oklch(.58 .006 270);
	--mn-note: oklch(.88 .038 78); --mn-number: oklch(.85 .045 50); --mn-sound: oklch(.85 .042 168); --mn-quality: oklch(.8 .032 220); --mn-rest: oklch(.6 .006 270); --mn-group: oklch(.76 .042 15); --mn-alt: oklch(.77 .042 290); --mn-repeat: oklch(.78 .032 175); }
:root[data-theme="light"] .walzer-code { --base: -.3; --lift: -.5; --syn-text: oklch(.3 .004 270); --syn-comment: oklch(.55 .006 270); --syn-call: oklch(.2 .004 270); --syn-method: oklch(.42 .06 175); --syn-key: oklch(.45 .05 240);
	--syn-string: oklch(.4 .06 82); --syn-number: oklch(.42 .08 50); --syn-keyword: oklch(.45 .06 0); --syn-name: oklch(.3 .012 270); --syn-operator: oklch(.48 .012 270); --syn-punctuation: oklch(.55 .006 270);
	--mn-note: oklch(.4 .06 78); --mn-number: oklch(.42 .08 50); --mn-sound: oklch(.4 .07 168); --mn-quality: oklch(.42 .06 220); --mn-rest: oklch(.6 .006 270); --mn-group: oklch(.45 .09 15); --mn-alt: oklch(.45 .09 290); --mn-repeat: oklch(.42 .06 175); }
.walzer-code .walzer-track { --hue: oklch(from var(--track) calc(l + var(--base)) c h);
	--syn-call: var(--hue); --syn-string: oklch(from var(--hue) calc(l + .14 * var(--lift)) calc(c * .8) calc(h + 12)); --syn-number: oklch(from var(--hue) calc(l + .09 * var(--lift)) c calc(h - 12));
	--syn-method: oklch(from var(--hue) calc(l - .08 * var(--lift)) calc(c * .7) calc(h - 6)); --syn-key: oklch(from var(--hue) calc(l - .04 * var(--lift)) calc(c * .85) calc(h + 8));
	--syn-keyword: oklch(from var(--hue) calc(l - .18 * var(--lift)) calc(c * .6) calc(h - 15)); --syn-name: oklch(from var(--hue) calc(l + .17 * var(--lift)) calc(c * .45) calc(h + 4));
	--syn-operator: oklch(from var(--hue) calc(l - .16 * var(--lift)) calc(c * .4) calc(h + 6)); --syn-punctuation: oklch(from var(--hue) calc(l - .19 * var(--lift)) calc(c * .35) h);
	--syn-text: oklch(from var(--hue) calc(l + .1 * var(--lift)) calc(c * .55) h);
	--mn-note: var(--syn-string); --mn-number: var(--syn-number); --mn-sound: var(--hue); --mn-quality: oklch(from var(--hue) calc(l + .06 * var(--lift)) calc(c * .75) calc(h + 15)); --mn-rest: var(--syn-punctuation);
	--mn-group: oklch(from var(--hue) calc(l - .1 * var(--lift)) c calc(h - 15)); --mn-alt: oklch(from var(--hue) calc(l - .1 * var(--lift)) c calc(h + 15)); --mn-repeat: var(--syn-method); }
:root[data-theme] .walzer-code .cm-s-editor .CodeMirror-line > span { color: var(--syn-text); }
${ Object.entries( { comment: 'comment', keyword: 'keyword', atom: 'number', number: 'number', string: 'string', 'string-2': 'string', 'song-call': 'call', 'song-method': 'method', 'song-key': 'key', 'song-name': 'name', 'song-operator': 'operator', 'song-punctuation': 'punctuation' } )
		.map( ( [ token, color ] ) => `:root[data-theme] .walzer-code .cm-s-editor .cm-${ token } { color: var(--syn-${ color }); }` ).join( '\n' ) }
${ Object.entries( { note: 'note', degree: 'number', bar: 'number', sound: 'sound', quality: 'quality', rest: 'rest', group: 'group', alt: 'alt', repeat: 'repeat', span: 'repeat' } )
		.map( ( [ token, color ] ) => `:root[data-theme] .walzer-code .cm-s-editor .cm-mn-${ token } { color: var(--mn-${ color }); }` ).join( '\n' ) }
.walzer-code .cm-mn-sound { font-weight: 600; }
.walzer-code :is(.cm-mn-group, .cm-mn-alt) { font-weight: 700; }
:root[data-theme] .walzer-code .cm-s-editor :is(.walzer-live, .walzer-fade) { --glow: color-mix(in srgb, var(--live) calc(var(--lit) * 100%), transparent);
	color: color-mix(in oklab, #0b0c0f calc(clamp(0, (var(--lit) - .35) / .3, 1) * 100%), var(--syn-text)); background: var(--glow);
	box-shadow: 0 1px 0 var(--glow), 0 -1px 0 var(--glow), 0 0 12px color-mix(in srgb, var(--live) calc(var(--lit) * 55%), transparent); }
.walzer-code :is(.walzer-live-start, .walzer-fade-start) { border-top-left-radius: 3px; border-bottom-left-radius: 3px; }
.walzer-code :is(.walzer-live-end, .walzer-fade-end) { border-top-right-radius: 3px; border-bottom-right-radius: 3px; }`;

const count = ( number, word ) => `${ Number( number.toFixed( 2 ) ) } ${ word }${ number === 1 ? '' : 's' }`;

function editorHalf( ctx ) {

	const { editor, signals, addon } = ctx;
	const style = document.createElement( 'style' );
	style.textContent = STYLE;
	document.head.append( style );
	ctx.onCleanup( () => style.remove() );

	const rows = new Map(); // song -> its row on the timeline
	let words = null, panel = null;
	const deck = new Deck( addon, ( song, removed ) => {

		if ( removed ) {

			rows.get( song )?.remove();
			rows.delete( song );

		} else showOnTimeline( song );
		panel?.refresh();

	} );
	ctx.onCleanup( () => {

		for ( const row of rows.values() ) row.remove();
		deck.dispose();
		shared.refresh = shared.tempo = null;
		shared.master = false;

	} );
	shared.refresh = () => panel?.refresh();

	const scriptAt = key => {

		const [ uuid, id ] = JSON.parse( key );
		return ( editor.scripts[ uuid ] || [] ).find( ( script, index ) => ( script.timelineId ?? index ) === id );

	};
	const keyOf = ( object, script ) => JSON.stringify( [ object.uuid, script.timelineId ?? editor.scripts[ object.uuid ].indexOf( script ) ] );

	function showOnTimeline( song ) {

		if ( ! song.compiled ) return;
		const facts = JSON.stringify( [ song.name, song.duration, song.compiled.bpm, song.loop ] );
		if ( ! rows.has( song ) ) rows.set( song, editor.timeline.addMusic( {
			get name() { return song.name; }, get duration() { return song.duration; }, get loop() { return song.loop; }, get tempo() { return song.compiled.bpm; },
			follow( time, playing ) {

				// What a MIDI clock says goes for the songs here and in Play.
				const { master, clockTempo } = editor.timeline;
				shared.master = master;
				if ( shared.tempo !== clockTempo || editor.timeline.speed !== speed ) {

					shared.tempo = clockTempo;
					speed = editor.timeline.speed;
					queue();

				}
				if ( playing ) deck.wake(); song.follow( time, playing, songSettings( song.object ) );

			},
			error: () => song.drift(),
			open() { editor.select( song.object ); signals.editScript.dispatch( song.object, scriptAt( song.key ) ); }
		} ) );
		else if ( song.facts !== facts ) rows.get( song ).changed();
		song.facts = facts;

	}

	let queued = false, speed = editor.timeline.speed ?? 1;
	function sync() {

		queued = false;
		const entries = [];
		for ( const [ uuid, scripts ] of Object.entries( editor.scripts ) ) {

			const object = editor.camera.uuid === uuid ? editor.camera : editor.objectByUuid( uuid );
			if ( ! object ) continue;
			scripts.forEach( ( script, index ) => {

				if ( ! isSong( script ) ) return;
				entries.push( { key: keyOf( object, script ), source: script.source, text: ctx.scriptText?.( script ), object } );
				shared.playing?.write( uuid + ':' + index, script.source );

			} );

		}
		deck.sync( entries, { ...timelineTempo( editor.scene ), speed } );

	}
	const queue = () => {

		if ( queued ) return;
		queued = true;
		queueMicrotask( sync );

	};
	for ( const name of [ 'scriptAdded', 'scriptChanged', 'scriptRemoved', 'objectAdded', 'objectRemoved', 'projectLoaded', 'editorCleared' ] ) ctx.on( name, queue );
	ctx.on( 'objectChanged', object => { if ( object === editor.scene ) queue(); } );

	// The song that sounds for a script: in Play it is the one of the running copy.
	const songOf = ( object, script ) => shared.playing && editor.streams.playing ?
		shared.playing.songs.get( object.uuid + ':' + editor.scripts[ object.uuid ]?.indexOf( script ) ) : deck.songs.get( keyOf( object, script ) );

	loadLibrary( addon ).then( ( { module } ) => {

		const methods = new Set();
		for ( let proto = module.Part.prototype; proto && proto !== Object.prototype; proto = Object.getPrototypeOf( proto ) ) for ( const name of Object.getOwnPropertyNames( proto ) ) if ( /^[a-z]\w*$/i.test( name ) && name !== 'constructor' ) methods.add( name );
		words = { methods: [ ...methods ].sort(), names: Object.keys( module ).filter( name => /^[a-z]/.test( name ) && ! /^(compile|load|evaluate|expand|play|validate)/.test( name ) ).sort() };

	}, () => {} );

	const base = async () => ( await loadLibrary( addon ) ).base;
	const script = ( name, source ) => ( { name, type: TYPE, transport: true, source } );
	panel = ctx.addScriptLanguage( {
		type: TYPE, label: 'Walzer', className: 'walzer-code',
		mode: songMode,
		words: ( source, position ) => source[ position - 1 ] === '.' ? words?.methods ?? [] : words?.names ?? [],
		marks( source, { parse, object, script } ) {

			const order = songOf( object, script )?.compiled?.score.tracks.map( track => track.name ) ?? [];
			return trackCode( parse( source ) ).flatMap( ( { name, ranges }, i ) => {

				const known = order.indexOf( name );
				return ranges.map( ( [ from, to ] ) => ( { from, to, className: 'walzer-track', css: '--track:' + trackColor( known < 0 ? i : known ) } ) );

			} );

		},
		live: ( object, script ) => songOf( object, script )?.highlight() ?? null,
		playing: () => editor.timeline.playing,
		run: () => editor.timeline.togglePlayback(),
		status( object, script ) {

			const song = songOf( object, script );
			if ( ! song ) return { message: 'This song is turned off.' };
			if ( song.error ) return { errors: [ { line: song.error.line, message: song.error.message } ] };
			if ( ! song.compiled ) return { message: 'Reading the song…' };
			const { score, bpm, warnings } = song.compiled, notes = [ ...warnings ];
			if ( song.missing?.length ) notes.unshift( 'Not found: ' + song.missing.join( ', ' ) );
			const own = timelineTempo( editor.scene ), at = own.tempo ? `${ Number( own.tempo.toFixed( 2 ) ) } BPM from the ${ shared.tempo ? 'MIDI clock' : 'timeline' }` : `${ Number( bpm.toFixed( 2 ) ) } BPM`;
			return { message: song.loading || [ song.name, at, count( score.cycles, 'bar' ), count( score.tracks.length, 'track' ), ...notes ].join( ' · ' ) };

		},
		templates: [
			{ label: 'New Walzer song', script: () => script( 'song.music.js', TEMPLATE ) },
			...EXAMPLES.map( ( [ label, file ] ) => ( { label: label + ' · Walzer example', section: 'Songs', script: async () => {

				const response = await fetch( await base() + 'examples/' + file + '.music.js' );
				if ( ! response.ok ) throw new Error( `The example could not be loaded (HTTP ${ response.status })` );
				return script( file + '.music.js', await response.text() );

			} } ) )
		]
	} );

	ctx.addObjectSection( {
		id: 'song', title: 'Walzer', match: object => ( editor.scripts[ object?.uuid ] || [] ).some( isSong ),
		fields: [
			{ path: 'walzer.intensity', label: 'Intensity', type: 'number', default: DEFAULTS.intensity, min: 0, max: 1, step: .01, slider: true, title: 'Which layers of song() play: a group such as 0.5: { lead } enters at 0.5' },
			{ path: 'walzer.volume', label: 'Volume', type: 'number', default: DEFAULTS.volume, min: 0, max: 1.5, step: .01, slider: true }
		]
	} );
	queue();

}

export default {
	id: 'threeditor.walzer',
	name: 'Walzer',
	version: '1.0.0',
	description: 'Write songs as code. They play with the timeline, and the notes light up as they sound.',
	editor: editorHalf,
	runtime
};
