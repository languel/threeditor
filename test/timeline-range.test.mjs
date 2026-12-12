import assert from 'node:assert/strict';
import { test } from 'node:test';
import { markerCamera, timelineFrameRange } from '../engine/animation/TimelineData.js';

const clip = { id: 'a', start: 0, duration: 2, tracks: [] };

test( 'the frame range follows the clips until an end frame is set', () => {

	assert.deepEqual( timelineFrameRange( { fps: 30, clips: [ clip ] } ), { start: 0, end: 60 } );
	assert.deepEqual( timelineFrameRange( { fps: 30, clips: [ clip ], frameStart: 10, frameEnd: 40 } ), { start: 10, end: 40 } );
	assert.deepEqual( timelineFrameRange( { fps: 30, clips: [], frameStart: 10 } ), { start: 10, end: 10 } );

} );

test( 'bound markers choose the camera at or before the current frame', () => {

	const data = { fps: 10, clips: [], markers: [
		{ id: '1', frame: 20, name: 'B', camera: 'b' }, { id: '2', frame: 5, name: 'A', camera: 'a' }, { id: '3', frame: 30, name: 'plain' }
	] };
	assert.equal( markerCamera( data, 0 ), 'a' );
	assert.equal( markerCamera( data, 1.9 ), 'a' );
	assert.equal( markerCamera( data, 2 ), 'b' );
	assert.equal( markerCamera( data, 5 ), 'b' );
	assert.equal( markerCamera( { fps: 10, clips: [] }, 1 ), undefined );

} );
