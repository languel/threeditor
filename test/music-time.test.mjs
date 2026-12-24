import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Object3D, Scene } from 'three';
import { barSeconds, barTicks, beatSeconds, clampTempo, formatBars, formatSignature, lastLaunch, launchSeconds, nextLaunch, parseBars, readSignature, steerClock, timelineMeter } from '../engine/animation/MusicTime.js';
import { ScriptHost } from '../engine/core/ScriptHost.js';
import { hasMusic } from '../engine/player/Controls.js';

const waltz = { tempo: 90, signature: '3/4' }, near = ( a, b ) => assert.ok( Math.abs( a - b ) < 1e-9, `${ a } is not ${ b }` );

test( 'tempo and signature read as beats and bars', () => {

	near( beatSeconds( { tempo: 120 } ), .5 );
	near( barSeconds( { tempo: 120 } ), 2 );
	near( barSeconds( waltz ), 2 );
	near( beatSeconds( { tempo: 120, signature: '6/8' } ), .25 );
	near( barSeconds( { tempo: 120, signature: '6/8' } ), 1.5 );
	assert.equal( clampTempo( 1 ), 20 );
	assert.equal( clampTempo( 'fast' ), 120 );
	assert.deepEqual( readSignature( 'x' ), { numerator: 4, denominator: 4 } );
	assert.equal( formatSignature( { numerator: 7, denominator: 8 } ), '7/8' );

} );

test( 'the timeline follows a song until it has a tempo of its own', () => {

	const song = { tempo: 96, signature: '3/4' };
	assert.deepEqual( timelineMeter( {}, song ), { tempo: 96, signature: { numerator: 3, denominator: 4 } } );
	assert.equal( timelineMeter( { tempo: 140 }, song ).tempo, 140 );
	assert.deepEqual( timelineMeter(), { tempo: 120, signature: { numerator: 4, denominator: 4 } } );

} );

test( 'positions are written and read as bar, beat and quarter', () => {

	assert.equal( formatBars( 0, waltz ), '1.1.1' );
	assert.equal( formatBars( 2, waltz ), '2.1.1' );
	for ( const text of [ '1.1.1', '3.2.1', '7.3.4' ] ) assert.equal( formatBars( parseBars( text, waltz ), waltz ), text );
	near( parseBars( '3', waltz ), 4 );
	for ( const text of [ '', '0', 'a', '1.2.3.4', '1.5e' ] ) assert.equal( parseBars( text, waltz ), undefined, text );

} );

test( 'the ruler keeps to beats and bars at every zoom', () => {

	const meter = { tempo: 120, signature: '4/4' };
	assert.equal( barTicks( 0, 60, meter ).step, 8 ); // seconds: four bars
	assert.deepEqual( barTicks( 0, 4, meter ).ticks.map( tick => tick.label ), [ '1', '1.2', '1.3', '1.4', '2', '2.2', '2.3', '2.4', '3' ] );
	assert.ok( barTicks( 0, 1e4, meter, 10 ).ticks.length <= 11 );
	assert.ok( barTicks( 3, 9, meter ).ticks.every( tick => tick.time >= 3 && tick.time <= 9 ) );

} );

test( 'a clock steers toward the music and never stops or turns back', () => {

	assert.equal( steerClock( .016, undefined ), .016 );
	near( steerClock( .02, 1 ), .03 );
	near( steerClock( .02, - 1 ), .01 );
	let clock = 0, music = .1;
	for ( let i = 0; i < 600; i ++ ) {

		clock += steerClock( 1 / 60, music - clock );
		music += 1 / 60;

	}
	assert.ok( Math.abs( music - clock ) < .003 );

} );

test( 'a script in another language is left to its add-on, and gives the page a play button', () => {

	const scene = new Scene(), object = new Object3D(), warned = [], error = console.error;
	scene.add( object );
	const song = { name: 'song.music.js', type: 'walzer', transport: true, source: 'export default nothing(' };
	console.error = ( ...args ) => warned.push( args );
	try { new ScriptHost().load( { [ object.uuid ]: [ song ] }, { scene } ); }
	finally { console.error = error; }
	assert.deepEqual( warned, [] );
	assert.equal( hasMusic( { [ object.uuid ]: [ song ] } ), true );
	assert.equal( hasMusic( { [ object.uuid ]: [ { ...song, enabled: false } ] } ), false );
	assert.equal( hasMusic( { [ object.uuid ]: [ { source: '' } ] } ), false );

} );

test( 'starting and stopping wait for the next beat or bar', () => {

	const meter = { tempo: 120, signature: { numerator: 3, denominator: 4 } };
	assert.equal( launchSeconds( 'off', meter ), 0 );
	assert.equal( launchSeconds( 'half', meter ), .25 );
	assert.equal( launchSeconds( 'beat', meter ), .5 );
	assert.equal( launchSeconds( '2bars', meter ), 3 );
	assert.equal( nextLaunch( 1.6, 1.5 ), 3 );
	assert.equal( nextLaunch( 1.5, 1.5 ), 3 ); // on a bar line, the next one
	assert.equal( nextLaunch( 1.5 - 1e-9, 1.5 ), 3 );
	assert.equal( lastLaunch( 1.6, 1.5 ), 1.5 );

} );
