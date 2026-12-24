import test from 'node:test';
import assert from 'node:assert/strict';
import { Euler, Quaternion } from 'three';
import { clearFrames, nearestEuler, startEarlier, sweptFrames } from '../engine/animation/GestureKeys.js';
import { clipSceneTime } from '../engine/animation/TimelineData.js';

const range = { first: 0, last: 89 };

test( 'a gesture clears the frames it passed, across the loop and in reverse', () => {

	assert.deepEqual( sweptFrames( 10, 11, 1, range ), [] );
	assert.deepEqual( sweptFrames( 10, 14, 1, range ), [ [ 11, 13 ] ] );
	assert.deepEqual( sweptFrames( 87, 2, 1, range ), [ [ 88, 89 ], [ 0, 1 ] ] );
	assert.deepEqual( sweptFrames( 14, 10, - 1, range ), [ [ 11, 13 ] ] );
	assert.deepEqual( sweptFrames( 1, 88, - 1, range ), [ [ 0, 0 ], [ 89, 89 ] ] );

	const clip = { start: 1, duration: 3 };
	const track = { keys: [ 0, .1, .2, 1 ].map( time => ( { time } ) ) };
	clearFrames( track, clip, [ [ 32, 40 ] ], 30 );
	assert.deepEqual( track.keys.map( key => key.time ), [ 0, 1 ] );

} );

test( 'a strip can begin earlier without moving its keys', () => {

	const clip = { start: 1, duration: 2, scale: 2, tracks: [ { keys: [ { time: 0 }, { time: .5 } ] } ] };
	const before = clip.tracks[ 0 ].keys.map( key => clipSceneTime( clip, key.time ) );
	startEarlier( clip, 0 );
	assert.equal( clip.start, 0 );
	assert.equal( clip.duration, 3 );
	assert.deepEqual( clip.tracks[ 0 ].keys.map( key => clipSceneTime( clip, key.time ) ), before );

} );

test( 'recorded Euler angles stay near the previous key and keep the rotation', () => {

	for ( const order of [ 'XYZ', 'YXZ', 'ZXY' ] ) {

		const value = [ 3, 1.5, - 3 ], previous = [ - .1, 1.6, .2 ];
		const next = nearestEuler( value, previous, order );
		const a = new Quaternion().setFromEuler( new Euler( ...value, order ) ), b = new Quaternion().setFromEuler( new Euler( ...next, order ) );
		assert.ok( Math.abs( a.dot( b ) ) > 1 - 1e-9 );

	}
	assert.ok( Math.abs( nearestEuler( [ - 3.1, 0, 0 ], [ 3.1, 0, 0 ] )[ 0 ] - 3.183 ) < .01 );

} );
