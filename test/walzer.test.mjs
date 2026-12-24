import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { checkSong, layerGain, notationTokens, songClock, soundingCode, trackCode, trackLevels } from '../addons/walzer.js';
import * as library from '../addons/vendor/walzer/dist-lib/index.js';
import { rangeMapper } from '../editor/js/CodeLanguages.js';
import { parse } from '../engine/vendor/acorn/acorn.mjs';

const read = source => parse( source, { ecmaVersion: 'latest', sourceType: 'module' } );
const examples = new URL( '../addons/vendor/walzer/examples/', import.meta.url );

// What the compiler's sandbox does, without the sandbox.
async function compile( source ) {

	const { program, result } = await library.compileWithPacks( () => {

		const program = library.evaluate( source ), result = library.compileProgram( program );
		return { program, result, needs: result.needs, needsMaps: result.needsMaps };

	} );
	const { score, sources, deferred, warnings, locations } = result;
	return checkSong( library, { score, sources, deferred, warnings, bpm: program.bpm, spans: locations.map( list => ( list || [] ).map( ( { start, end } ) => [ start, end ] ) ) } );

}

const SONG = 'import { note, song, sound } from "walzerjs";\nconst drums = sound("kick snare");\nexport default song({ bpm: 120, bars: 1 }, { drums, lead: note("c4").sound("triangle") });';

test( 'every bundled example compiles and lights up its own notation', async () => {

	for ( const file of readdirSync( examples ) ) {

		const source = readFileSync( new URL( file, examples ), 'utf8' ), song = await compile( source ), sounds = soundingCode( song );
		assert.ok( song.score.events.length, file );
		let lit = 0;
		for ( let time = 0; time < song.score.seconds; time += song.score.seconds / 40 ) for ( const key of sounds( { position: time, looped: true } ).keys() ) {

			const [ from, to ] = key.split( ':' ).map( Number );
			assert.ok( from >= 0 && to <= source.length && to > from, file );
			lit ++;

		}
		assert.ok( lit > 40, file );
		assert.equal( trackCode( read( source ) ).length, song.score.tracks.length, file );

	}

} );

test( 'the code that sounds is the note under the playhead', async () => {

	const sounds = soundingCode( await compile( SONG ) );
	const words = options => [ ...sounds( options ).keys() ].map( key => SONG.slice( ...key.split( ':' ) ) );
	assert.deepEqual( words( { position: .01 } ).sort(), [ 'c4', 'kick' ] );
	assert.ok( words( { position: 1.01 } ).includes( 'snare' ) );
	assert.ok( ! words( { position: 1.01 } ).includes( 'kick' ) );

} );

test( 'a track is loudest as its note starts and quiet after it', () => {

	const at = trackLevels( { score: { tracks: [ { name: 'kick' }, { name: 'lead', intensity: .5 } ], events: [ { t: 0, d: .1, track: 0 }, { t: 1, d: .5, track: 1, note: 60 }, { t: 2, d: .1, track: 0 } ] } } );
	const kick = time => at( time )[ 0 ].level;
	assert.equal( kick( 0 ), 1 );
	assert.ok( kick( .05 ) < 1 && kick( .05 ) > kick( .3 ) );
	assert.equal( kick( 1.9 ), 0 );
	assert.equal( kick( 2 ), 1 );
	assert.deepEqual( at( .5 )[ 1 ], { level: 0, note: undefined } );
	assert.deepEqual( at( 1 )[ 1 ], { level: 1, note: 60 } );
	assert.equal( at( 1, .1 )[ 1 ].level, 0 );

} );

test( 'the example scenes have songs that compile, and connect only tracks they have', async () => {

	const folder = new URL( '../editor/examples/music/', import.meta.url );
	for ( const file of readdirSync( folder ) ) {

		const project = JSON.parse( readFileSync( new URL( file, folder ), 'utf8' ) );
		const { source } = Object.values( project.scripts ).flat().find( script => script.type === 'walzer' );
		const names = ( await compile( source ) ).score.tracks.map( track => 'music.' + track.name );
		for ( const route of project.scene.object.userData.streamRoutes || [] ) assert.ok( names.includes( route.source.replace( /\.note$/, '' ) ), route.source );

	}

} );

test( 'layers fade in around their intensity', () => {

	assert.equal( layerGain( undefined, 0 ), 1 );
	assert.equal( layerGain( .5, .2 ), 0 );
	assert.equal( layerGain( .5, .5 ), .5 );
	assert.equal( layerGain( .5, .9 ), 1 );

} );

test( 'only web addresses and bundled sounds leave the sandbox', () => {

	const { sources } = checkSong( { validateScore() {} }, { score: {}, sources: {
		a: { url: 'https://example.com/a.wav' }, b: { url: 'javascript:alert(1)' }, c: { url: 'audio/kick.flac', bundled: true }, d: { url: '../secret', bundled: true }, e: { manifests: [ 'https://example.com/m.json', 'file:///x' ] }
	} } );
	assert.deepEqual( Object.values( sources ).map( source => source.url ), [ 'https://example.com/a.wav', undefined, 'audio/kick.flac', undefined, undefined ] );
	assert.deepEqual( sources.e.manifests, [ 'https://example.com/m.json' ] );

} );

test( 'notation is told apart by what it is', () => {

	const kinds = ( text, use ) => notationTokens( text, use ).map( ( [ from, to, kind ] ) => text.slice( from, to ) + ' ' + kind );
	assert.deepEqual( kinds( 'kick:2*4 ~', 'sound' ), [ 'kick sound', ':2 quality', '*4 repeat', '~ rest' ] );
	assert.deepEqual( kinds( '<c4 [eb4 7]>' ), [ '< alt', 'c4 note', '[ group', 'eb4 note', '7 degree', '] group', '> alt' ] );
	assert.deepEqual( kinds( 'bd(3,8)', 'sound' ), [ 'bd sound', '(3,8) repeat' ] );
	assert.deepEqual( kinds( '0-8', 'during' ), [ '0 bar', '- span', '8 bar' ] );

} );

test( 'a track owns its entry and the constant that only it uses', () => {

	const [ drums, lead ] = trackCode( read( SONG ) );
	assert.deepEqual( [ drums.name, lead.name ], [ 'drums', 'lead' ] );
	assert.deepEqual( drums.ranges.map( range => SONG.slice( ...range ) ), [ 'drums', 'const drums = sound("kick snare");' ] );
	assert.equal( lead.ranges.length, 1 );

} );

test( 'lit code keeps its place while the text around it is edited', () => {

	const before = 'sound("kick snare hh")', after = 'sound("kick clap hh")', map = rangeMapper( before, after );
	const at = ( text, word ) => ( { from: text.indexOf( word ), to: text.indexOf( word ) + word.length } );
	assert.deepEqual( map( at( before, 'kick' ) ), at( after, 'kick' ) );
	assert.deepEqual( map( at( before, 'hh' ) ), at( after, 'hh' ) );
	assert.equal( map( at( before, 'snare' ) ), undefined );
	assert.deepEqual( rangeMapper( 'aa', 'aaa' )( { from: 0, to: 2 } ), { from: 0, to: 2 } );

} );

test( 'the clock of a piece waits for its sounds, steers to them and loops', () => {

	let at = 0, busy = true, drift;
	const deck = { get busy() { return busy; }, drift: () => drift, follow() {} };
	const clock = songClock( deck, { duration: () => 4, now: () => at } );
	clock.play();
	at = 1;
	assert.equal( clock.time, 0 );
	busy = false;
	at = 2;
	assert.equal( clock.time, 1 );
	drift = .5;
	at = 2.1;
	assert.ok( Math.abs( clock.time - 1.15 ) < 1e-9 );
	drift = undefined;
	at = 5.1;
	assert.ok( Math.abs( clock.time - .15 ) < 1e-9 );
	clock.pause();
	at = 9;
	assert.ok( Math.abs( clock.time - .15 ) < 1e-9 );
	clock.seek( 3 );
	assert.equal( clock.time, 3 );

} );
