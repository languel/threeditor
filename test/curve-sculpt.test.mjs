import assert from 'node:assert/strict';
import { test } from 'node:test';
import { trackValue } from '../engine/animation/TimelineCurves.js';
import { sculptTrack } from '../editor/js/animation/CurveSculpt.js';

// 10 frames a second, 10 pixels a frame and 100 pixels a unit, with y down.
const view = { x: at => at * 100, y: value => - value * 100, time: x => x / 100, value: y => - y / 100, fps: 10 };
const clip = { id: 'a', start: 0, duration: 2, tracks: [] };
const track = ( value, extra = {} ) => ( { target: { kind: 'object', property: 'position', object: 'o' },
	keys: Array.from( { length: 21 }, ( _, i ) => ( { time: i / 10, value: value( i ), interpolation: 'linear', ...extra } ) ) } );
const brush = ( tool, cursor, more = {} ) => ( { tool, cursor, step: [ 0, 0 ], radius: 45, strength: 1, ...more } );

test( 'Grab moves the values under the brush, only on the curves given, and never the times', () => {

	const flat = track( () => [ 0, 0, 5 ] );
	const keys = sculptTrack( flat, clip, [ 1 ], view, brush( 'grab', [ 100, 0 ], { step: [ 30, - 50 ] } ) );
	assert.ok( Math.abs( keys[ 10 ].value[ 1 ] - .5 ) < 1e-9 );
	assert.equal( keys[ 10 ].value[ 0 ], 0 );
	assert.equal( keys[ 0 ], flat.keys[ 0 ] );
	assert.deepEqual( keys.map( key => key.time ), flat.keys.map( key => key.time ) );
	assert.equal( flat.keys[ 10 ].value[ 1 ], 0 );

} );

test( 'Smooth flattens a spike and leaves a ramp with uneven keys alone', () => {

	const spike = track( i => i === 10 ? 1 : 0 );
	const keys = sculptTrack( spike, clip, [ undefined ], view, brush( 'smooth', [ 100, - 50 ], { radius: 200 } ) );
	assert.ok( keys[ 10 ].value < .8 );
	const ramp = track( i => i / 10 );
	ramp.keys = ramp.keys.filter( ( _, i ) => ! [ 8, 9, 13 ].includes( i ) );
	const same = sculptTrack( ramp, clip, [ undefined ], view, brush( 'smooth', [ 100, - 100 ], { radius: 200 } ) );
	for ( const key of same ?? ramp.keys ) assert.ok( Math.abs( key.value - key.time ) < 1e-9 );

} );

test( 'Simplify drops keys no curve needs, hidden ones too, and smooths beside the gap', () => {

	const keys = sculptTrack( track( () => [ 0, 9, 0 ] ), clip, [ 0 ], view, brush( 'simplify', [ 100, 0 ] ) );
	assert.ok( keys.length < 21 );
	assert.deepEqual( keys.find( key => key.interpolation === 'bezier' ).outTangent.map( slope => Math.round( slope * 1e6 ) + 0 ), [ 0, 0, 0 ] );
	const busy = track( i => [ 0, i % 2 * 5, 0 ] );
	assert.equal( sculptTrack( busy, clip, [ 0 ], view, brush( 'simplify', [ 100, 0 ] ) ), undefined );

} );

test( 'Simplify keeps the direction a curve had at the keys that stay', () => {

	const wave = track( i => Math.sin( i / 3 ) );
	let keys = wave.keys;
	for ( let pass = 0; pass < 6; pass ++ ) for ( let x = 0; x <= 200; x += 10 ) keys = sculptTrack( { ...wave, keys }, clip, [ undefined ], view, brush( 'simplify', [ x, - 100 * trackValue( wave, x / 100 ) ], { radius: 70 } ) ) ?? keys;
	assert.ok( keys.length < 11 );
	for ( let time = 0; time <= 2; time += .02 ) assert.ok( Math.abs( trackValue( { ...wave, keys }, time ) - trackValue( wave, time ) ) < .05 );
	for ( const key of keys.slice( 1, - 1 ) ) if ( key.handles ) assert.ok( Math.abs( key.outTangent - Math.cos( key.time * 10 / 3 ) * 10 / 3 ) < .5 );

} );

test( 'Resample adds keys on frames without moving the curve', () => {

	const line = track( i => i / 10 );
	line.keys = [ line.keys[ 0 ], line.keys[ 20 ] ];
	const keys = sculptTrack( line, clip, [ undefined ], view, brush( 'resample', [ 100, - 100 ], { radius: 80 } ) );
	assert.ok( keys.length > 4 );
	for ( const { time, value } of keys ) {

		assert.ok( Math.abs( time * 10 - Math.round( time * 10 ) ) < 1e-6 );
		assert.ok( Math.abs( value - time ) < 1e-6 );

	}

} );

test( 'A brush over a later cycle or a reversed strip shapes the keys shown there', () => {

	const short = track( () => 0 );
	short.keys = short.keys.slice( 0, 11 );
	const looped = { ...clip, start: 1, duration: 3, sourceDuration: 1 };
	const keys = sculptTrack( short, looped, [ undefined ], view, brush( 'push', [ 250, 0 ], { step: [ 0, - 10 ] } ) );
	assert.ok( Math.abs( keys[ 5 ].value - .1 ) < 1e-9 );
	assert.equal( keys[ 0 ].value, 0 );
	const back = sculptTrack( short, { ...clip, duration: 1, sourceDuration: 1, reverse: true }, [ undefined ], view, brush( 'push', [ 20, 0 ], { step: [ 0, - 10 ], radius: 15 } ) );
	assert.ok( back[ 8 ].value > .09 && back[ 2 ].value === 0 );

} );

test( 'Rotations keep their other angles', () => {

	const s = Math.sin( .25 ), c = Math.cos( .25 );
	const turned = track( () => [ s, 0, 0, c ] );
	turned.target = { kind: 'object', property: 'quaternion', object: 'o' };
	const degrees = { ...view, y: value => - value, value: y => - y };
	const keys = sculptTrack( turned, clip, [ 1 ], degrees, brush( 'grab', [ 100, 0 ], { step: [ 0, - 20 ] } ) );
	const [ x, y, z, w ] = keys[ 10 ].value;
	assert.ok( Math.abs( Math.asin( 2 * ( x * z + w * y ) ) * 180 / Math.PI - 20 ) < 1e-6 );
	assert.ok( Math.abs( Math.hypot( x, y, z, w ) - 1 ) < 1e-9 );

} );
