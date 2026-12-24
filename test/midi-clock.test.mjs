import assert from 'node:assert/strict';
import test from 'node:test';

import { CLOCK, MidiClockReader, MidiClockWriter } from '../engine/streams/MidiClock.js';
import { controlOf, formatControl } from '../editor/js/MidiSync.js';

const near = ( a, b, by ) => assert.ok( Math.abs( a - b ) < by, a + ' is not ' + b );

test( 'a MIDI clock gives tempo and position though its ticks waver', () => {

	const reader = new MidiClockReader(), step = 2500 / 97;
	let time = 1000;
	const tick = ( count, each = step ) => { for ( let i = 0; i < count; i ++ ) { reader.message( [ CLOCK.tick ], time + ( i % 3 - 1 ) ); time += each; } };
	tick( 100 );
	near( reader.tempo, 97, .2 );
	assert.equal( reader.running( time ), false );
	reader.message( [ CLOCK.start ], time - 5 );
	assert.equal( reader.position( time ), 0 );
	tick( 49 );
	assert.equal( reader.running( time ), true );
	near( reader.position( time - step ), 2, .03 );
	near( reader.position( time - step / 2 ), 2 + .5 / 24, .03 );
	tick( 120, 2500 / 131 );
	near( reader.tempo, 131, .5 );
	reader.message( [ CLOCK.stop ], time );
	const held = reader.position( time );
	assert.equal( reader.running( time ), false );
	assert.equal( reader.position( time + 200 ), held );
	reader.message( [ CLOCK.position, 16, 0 ], time );
	reader.message( [ CLOCK.continue ], time );
	tick( 1, 2500 / 131 );
	near( reader.position( time - 2500 / 131 ), 4, .05 );
	assert.equal( reader.alive( time + 1000 ), false );

} );

test( 'the clock that is sent reads back as the same time, through loops and jumps', () => {

	const reader = new MidiClockReader(), queue = [], sent = [];
	const writer = new MidiClockWriter( ( message, time ) => { queue.push( [ message, time ] ); sent.push( message[ 0 ] ); } );
	const quarter = 500, loop = 16;
	let now = 0;
	const run = ( ms, from, playing = true ) => {

		for ( const end = now + ms, began = now; now < end; now += 20 ) {

			const quarters = playing ? ( from + ( now - began ) / quarter ) % loop : from;
			writer.update( now, { tempo: 120, quarters, playing, bar: 4 } );
			while ( queue.length && queue[ 0 ][ 1 ] <= now ) reader.message( ...queue.shift() );

		}

	};
	run( 1000, 0, false );
	assert.ok( ! sent.includes( CLOCK.start ) );
	near( reader.tempo, 120, .1 );
	run( 9000, 0 );
	near( reader.position( now ), 18, .05 ); // went on through the loop
	assert.equal( sent.filter( status => status !== CLOCK.tick ).join(), String( CLOCK.start ) );
	run( 1000, 9.1 );
	assert.deepEqual( sent.filter( status => status !== CLOCK.tick ).slice( 1 ), [ CLOCK.stop, CLOCK.position, CLOCK.continue ] );
	near( reader.position( now ), 11.1, .05 );
	run( 200, 11.1, false );
	assert.equal( reader.running( now ), false );

} );

test( 'pads, keys, knobs and transport buttons name one press each', () => {

	const held = new Map();
	assert.equal( controlOf( [ 0x99, 36, 100 ], held ), 'note.10.36' );
	assert.equal( controlOf( [ 0x99, 36, 0 ], held ), undefined );
	assert.deepEqual( [ 20, 70, 90, 10, 127 ].map( value => controlOf( [ 0xb0, 7, value ], held ) ), [ undefined, 'cc.1.7', undefined, undefined, 'cc.1.7' ] );
	assert.equal( controlOf( [ 0xfa ], held ), 'start' );
	assert.equal( controlOf( [ 0xf8 ], held ), undefined );
	assert.equal( formatControl( 'note.10.36' ), 'MIDI note 36, channel 10' );

} );
