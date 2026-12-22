import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import * as THREE from 'three';
import { CaptureSession, Engine, FaceCapture } from '../engine/index.js';
import { facePoints, pose } from '../tools/capture-sources/face-points.mjs';

const example = JSON.parse( await readFile( new URL( '../editor/examples/phone/face-line.app.json', import.meta.url ) ) );

// What a tracker reports for a face turned by `turn`: image fractions of a 640 × 480 frame.
function look( streams, shapes, turn = new THREE.Euler() ) {

	const landmarks = Array.from( { length: 478 }, () => ( { x: .5, y: .5, z: 0 } ) ), size = .28;
	for ( const { landmark, place } of pose( shapes ) ) {

		const p = new THREE.Vector3( ...place ).applyEuler( turn ).multiplyScalar( size );
		landmarks[ landmark ] = { x: .5 + p.x * 480 / 640, y: .5 - p.y, z: - p.z * 480 / 640 };

	}
	streams.publish( 'vision.video', { width: 640, height: 480 } );
	streams.publish( 'vision.face.landmarks', landmarks );

}

function stage() {

	const scene = new THREE.ObjectLoader().parse( structuredClone( example.scene ) );
	const engine = new Engine( { input: false } );
	engine.setScene( scene );
	return { scene, engine, head: scene.getObjectByName( 'Face' ) };

}
const settle = ( driver, steps = 60 ) => { for ( let i = 0; i < steps; i ++ ) driver.update( 1 / 30 ); };
const close = ( a, b, tolerance, message ) => assert.ok( Math.abs( a - b ) < tolerance, `${ message }: ${ a } is not ${ b }` );

test( 'face capture places the landmarks and turns the head like a mirror', () => {

	const { scene, engine, head } = stage(), { streams } = engine;
	for ( const { name, place } of facePoints ) head.getObjectByName( name ).position.fromArray( place );
	const driver = new FaceCapture( { streams, scene, settings: { head: head.uuid } } );
	assert.equal( driver.ready, false );
	settle( driver, 1 );
	close( head.quaternion.w, 1, 1e-9, 'without a face nothing moves' );

	look( streams, {} );
	assert.ok( driver.calibrate() );
	settle( driver );
	close( head.quaternion.w, 1, 1e-6, 'a face looking ahead' );
	for ( const { name, place } of facePoints ) place.forEach( ( value, axis ) => close( head.getObjectByName( name ).position.getComponent( axis ), value, 1e-3, name ) );

	// A turn moves the head and leaves the features where they are on it.
	look( streams, {}, new THREE.Euler( .2, .5, .1 ) );
	settle( driver );
	const mirrored = new THREE.Quaternion().setFromEuler( new THREE.Euler( .2, .5, .1 ) );
	mirrored.y *= - 1; mirrored.z *= - 1;
	assert.ok( head.quaternion.angleTo( mirrored ) < 1e-3 );
	close( head.getObjectByName( 'tip' ).position.z, .78, 1e-3, 'nose' );

	driver.mirror = false;
	settle( driver );
	assert.ok( head.quaternion.angleTo( new THREE.Quaternion().setFromEuler( new THREE.Euler( .2, .5, .1 ) ) ) < 1e-3 );

} );

test( 'a wink moves to the other side in the mirror', () => {

	const { scene, engine, head } = stage();
	const driver = new FaceCapture( { streams: engine.streams, scene, settings: { head: head.uuid } } );
	look( engine.streams, {} );
	const landmarks = engine.streams.get( 'vision.face.landmarks' );
	landmarks[ 159 ].y += .03; // the person's right upper lid
	settle( driver );
	const lid = side => head.getObjectByName( 'lidUp.' + side ).position.y;
	assert.ok( lid( 'L' ) < lid( 'R' ) - .05 );

} );

test( 'a take is recorded over a playing one, plays back, and can be chosen or removed', () => {

	const { scene, engine, head } = stage(), { streams } = engine;
	const driver = new FaceCapture( { streams, scene, settings: { head: head.uuid } } ), changes = [];
	const original = scene.userData;
	const session = new CaptureSession( engine, driver, { name: 'Face', onChange: timeline => timeline && changes.push( timeline ) } );
	engine.use( session );
	engine.start();
	const run = seconds => { for ( let i = 0; i < seconds * 30; i ++ ) engine.update( 1 / 30 ); };
	const jaw = () => head.getObjectByName( 'lipInLow' ).position.y;
	run( .5 );

	look( streams, { jaw: 1 } );
	session.goLive();
	run( 1 );
	close( jaw(), - .535 - .34, .01, 'the live face wins over the take on the timeline' );
	assert.equal( original.timeline.clips[ 0 ].mute, undefined, 'the loaded project is not written to' );
	assert.equal( changes.length, 0, 'going live is not an edit' );

	session.record( 1 );
	run( .5 );
	look( streams, {} );
	run( .7 );
	assert.equal( session.recording, false, 'the take stops at its length' );
	const [ sample, take ] = session.takes;
	assert.equal( take.name, 'Face take 1' );
	assert.equal( sample.mute, true );
	assert.equal( changes.at( - 1 ).clips.length, 2 );
	assert.ok( take.tracks.every( track => track.keys.length > 1 ) );

	look( streams, { smile: 1 } ); // the camera no longer matters
	engine.seek( .3 );
	close( jaw(), - .535 - .34, .02, 'playback' );
	engine.seek( .95 );
	close( jaw(), - .535, .02, 'playback' );
	run( 1 );
	assert.ok( engine.time < take.duration + .3, 'playback loops' );

	session.choose( sample.id );
	assert.deepEqual( session.takes.map( clip => Boolean( clip.mute ) ), [ false, true ] );
	session.remove( sample.id );
	assert.deepEqual( session.takes.map( clip => [ clip.name, Boolean( clip.mute ) ] ), [ [ 'Face take 1', false ] ] );
	engine.stop();

} );
