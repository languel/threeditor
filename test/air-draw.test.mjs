import test from 'node:test';
import assert from 'node:assert/strict';
import { BONES, PinchDetector, handSize, pinchPoint, pinchRatio, previewHand, smooth, toWorld } from '../demos/air-draw/hand.js';

test( 'the hand skeleton connects all 21 landmarks', () => {

	assert.equal( BONES.length, 21 );
	assert.deepEqual( [ ...new Set( BONES.flat() ) ].sort( ( a, b ) => a - b ), [ ...Array( 21 ).keys() ] );

} );

test( 'pinch ratio does not depend on how far the hand is from the camera', () => {

	const hand = previewHand( 0 );
	const far = hand.map( p => ( { x: .5 + ( p.x - .5 ) * .5, y: .5 + ( p.y - .5 ) * .5, z: 0 } ) );
	assert.ok( Math.abs( pinchRatio( hand ) - pinchRatio( far ) ) < 1e-9 );
	assert.ok( Math.abs( handSize( far ) - handSize( hand ) / 2 ) < 1e-9 );

} );

test( 'the pinch detector only switches past its thresholds', () => {

	const pinch = new PinchDetector( { close: .25, open: .4 } );
	assert.deepEqual( [ .5, .3, .2, .3, .39, .41, .3 ].map( ratio => pinch.update( ratio ) ), [ false, false, true, true, true, false, false ] );

} );

test( 'the preview hand pinches and opens', () => {

	const ratios = Array.from( { length: 200 }, ( _, i ) => pinchRatio( previewHand( i / 10 ) ) );
	assert.ok( Math.min( ...ratios ) < .1, 'closes' );
	assert.ok( Math.max( ...ratios ) > .5, 'opens' );

} );

test( 'world mapping mirrors x and brings bigger hands closer', () => {

	const [ x, y ] = toWorld( { x: .25, y: .25, z: 0 }, .2 );
	assert.ok( x > 0 && y > 0 );
	assert.ok( toWorld( { x: .5, y: .5, z: 0 }, .3 )[ 2 ] > toWorld( { x: .5, y: .5, z: 0 }, .12 )[ 2 ] );
	assert.deepEqual( pinchPoint( [ 0, 0, 0, 0, { x: 0, y: 0, z: 0 }, 0, 0, 0, { x: 1, y: 1, z: 1 } ] ), { x: .5, y: .5, z: .5 } );
	assert.deepEqual( smooth( [ 0, 0, 0 ], [ 1, 2, 4 ], .5 ), [ .5, 1, 2 ] );

} );

test( 'the editor version of the pinch pen draws tubes from hand landmarks', async () => {

	const THREE = await import( 'three' );
	const { readFile } = await import( 'node:fs/promises' );
	const { Engine } = await import( '../engine/index.js' );
	const source = await readFile( new URL( '../demos/air-draw/pinch-pen.editor.js', import.meta.url ), 'utf8' );
	const scene = new THREE.Scene();
	const pen = new THREE.Mesh( new THREE.SphereGeometry( .1 ) );
	scene.add( pen );
	const engine = new Engine( { scene, input: false } );
	await engine.load( { scripts: { [ pen.uuid ]: [ { name: 'Pinch pen', source } ] } } );
	engine.start();
	for ( let frame = 0; frame < 240; frame ++ ) {

		engine.streams.publish( 'vision.hand.landmarks', previewHand( frame / 30 ) );
		engine.update( 1 / 30 );

	}
	const strokes = scene.children.filter( child => child.name === 'Stroke' );
	assert.ok( strokes.length >= 1 );
	assert.ok( strokes.some( stroke => stroke.geometry.type === 'TubeGeometry' ) );
	engine.dispose();

} );

test( 'the preview dancer fills all 33 pose landmarks and moves its wrists', async () => {

	const { JOINTS, POSE_BONES, bodyToWorld, previewPose } = await import( '../demos/air-draw/pose.js' );
	const a = previewPose( 0 ), b = previewPose( 1 );
	assert.equal( a.length, 33 );
	assert.ok( a.every( p => [ p.x, p.y, p.z ].every( Number.isFinite ) && p.x > 0 && p.x < 1 && p.y > 0 && p.y < 1 ) );
	assert.ok( POSE_BONES.flat().every( index => index < 33 ) );
	assert.ok( Object.values( JOINTS ).every( index => index < 33 ) );
	const moved = ( name ) => Math.hypot( a[ JOINTS[ name ] ].x - b[ JOINTS[ name ] ].x, a[ JOINTS[ name ] ].y - b[ JOINTS[ name ] ].y );
	assert.ok( moved( 'leftWrist' ) > .02 && moved( 'rightWrist' ) > .02 );

} );
