import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import * as THREE from 'three';
import { BodyCapture, CameraCapture, CaptureSession, Engine, FaceCapture } from '../engine/index.js';
import { deviceRotation } from '../engine/streams/MotionSensors.js';
import { body, landmarks as bodyLandmarks } from '../tools/capture-sources/body-points.mjs';
import { facePoints, pose as expression } from '../tools/capture-sources/face-points.mjs';

const load = async name => JSON.parse( await readFile( new URL( `../editor/examples/capture/${ name }.app.json`, import.meta.url ) ) );
const example = await load( 'face-line' ), bodyExample = await load( 'body-line' ), cameraExample = await load( 'camera-walk' );

// What a tracker reports for a face turned by `turn`: image fractions of a 640 × 480 frame.
function look( streams, shapes, turn = new THREE.Euler() ) {

	const landmarks = Array.from( { length: 478 }, () => ( { x: .5, y: .5, z: 0 } ) ), size = .28;
	for ( const { landmark, place } of expression( shapes ) ) {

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

function dancer() {

	const scene = new THREE.ObjectLoader().parse( structuredClone( bodyExample.scene ) ), engine = new Engine( { input: false } );
	engine.setScene( scene );
	const rig = scene.getObjectByName( 'Figure' ), driver = new BodyCapture( { streams: engine.streams, scene, settings: { rig: rig.uuid } } );
	const see = ( pose, camera ) => {

		const { world, image, video } = bodyLandmarks( body( pose ), camera );
		engine.streams.publish( 'vision.pose.world', world );
		engine.streams.publish( 'vision.pose.landmarks', image );
		engine.streams.publish( 'vision.video', video );
		return world;

	};
	const joint = ( name, along = 0 ) => {

		const bone = scene.getObjectByName( name );
		rig.updateWorldMatrix( true, true );
		return new THREE.Vector3( 0, bone.userData.armatureBone.length * along, 0 ).applyMatrix4( bone.matrixWorld );

	};
	return { scene, engine, rig, driver, see, joint, limb: name => joint( name, 1 ).sub( joint( name ) ).normalize() };

}
const pose = { armL: [ 100, 20, 130, 40 ], armR: [ 30, 50, 10, 95 ], legL: [ 30, 10, 28, - 20 ], legR: [ 5, 40, 5, - 35 ], bow: 20, twist: 25, yaw: 30, x: .3 };
const limbs = { UpperArm: [ 11, 13 ], Forearm: [ 13, 15 ], Thigh: [ 23, 25 ], Shin: [ 25, 27 ], Foot: [ 27, 31 ] };

test( 'body capture gives the limbs of the figure the directions of the body', () => {

	for ( const mirror of [ false, true ] ) {

		const { driver, see, limb, joint } = dancer();
		driver.mirror = mirror;
		see( {} );
		assert.ok( driver.neutral );
		assert.ok( driver.calibrate() );
		const world = see( pose );
		assert.equal( driver.neutral, 0 );
		settle( driver, 120 );
		for ( const [ name, [ from, to ] ] of Object.entries( limbs ) ) for ( const [ side, n ] of [ [ '.L', 0 ], [ '.R', 1 ] ] ) {

			const other = mirror ? 1 - n : n, p = world[ from + other ], q = world[ to + other ];
			const expected = new THREE.Vector3( ( q.x - p.x ) * ( mirror ? - 1 : 1 ), p.y - q.y, p.z - q.z ).normalize();
			assert.ok( limb( name + side ).angleTo( expected ) < .03, `${ name + side } is ${ limb( name + side ).angleTo( expected ) } off` );

		}
		const floor = Math.min( ...[ 'Foot.L', 'Foot.R' ].flatMap( name => [ joint( name ).y, joint( name, 1 ).y ] ) );
		close( floor, .01, .002, 'the lower foot stands on the floor' );
		close( joint( 'Hips' ).x, mirror ? - .3 : .3, .03, 'the figure steps aside with the performer' );

	}

} );

test( 'a leaning phone does not lean the figure, and hidden limbs hold still', () => {

	const { engine, driver, see, limb } = dancer(), lean = new THREE.Euler( .35, 0, 0 );
	const tilted = pose => {

		const { world } = bodyLandmarks( body( pose ) );
		see( pose );
		engine.streams.publish( 'vision.pose.world', world.map( p => {

			const { x, y, z } = new THREE.Vector3( p.x, p.y, p.z ).applyEuler( lean );
			return { x, y, z, visibility: 1 };

		} ) );

	};
	tilted( {} );
	driver.calibrate();
	settle( driver );
	assert.ok( limb( 'Chest' ).angleTo( new THREE.Vector3( 0, 1, 0 ) ) < .02 );

	const before = limb( 'Forearm.L' );
	const world = bodyLandmarks( body( { armL: [ 90, 0, 90, 0 ], armR: [ 90, 0, 90, 0 ] } ) ).world;
	for ( const index of [ 13, 14, 15, 16 ] ) world[ index ].visibility = .1;
	see( {} );
	engine.streams.publish( 'vision.pose.world', world );
	driver.level.identity();
	settle( driver );
	assert.ok( limb( 'Forearm.L' ).angleTo( before ) < .05 );

} );

test( 'a body take is bone keys that repeat the performance', () => {

	const { engine, driver, see, limb, scene } = dancer();
	driver.mirror = false;
	const session = new CaptureSession( engine, driver, { name: 'Body' } );
	engine.use( session );
	engine.start();
	see( {} );
	driver.calibrate();
	session.record();
	const run = seconds => { for ( let i = 0; i < seconds * 30; i ++ ) engine.update( 1 / 30 ); };
	run( .5 );
	see( pose );
	run( 1 );
	const arm = limb( 'Forearm.L' );
	session.stop();
	const take = session.takes.at( - 1 );
	assert.ok( take.tracks.every( ( { target } ) => target.kind === 'bone' && scene.getObjectByName( target.bone ) ) );
	assert.ok( limb( 'Forearm.L' ).angleTo( arm ) > .5, 'playback starts from the beginning' );
	engine.seek( 1.45 );
	assert.ok( limb( 'Forearm.L' ).angleTo( arm ) < .02 );
	engine.stop();

} );

test( 'a held phone turns into the view out of its back', () => {

	const view = ( alpha, beta, gamma, screen = 0 ) => {

		const rotation = deviceRotation( { alpha, beta, gamma }, screen );
		return [ [ 0, 0, - 1 ], [ 0, 1, 0 ] ].map( axis => new THREE.Vector3( ...axis ).applyQuaternion( rotation ).toArray().map( value => Math.round( value * 100 ) / 100 + 0 ) );

	};
	assert.deepEqual( view( 0, 0, 0 ), [ [ 0, - 1, 0 ], [ 0, 0, - 1 ] ], 'flat on a table it looks down' );
	assert.deepEqual( view( 0, 90, 0 ), [ [ 0, 0, - 1 ], [ 0, 1, 0 ] ], 'upright it looks ahead' );
	assert.deepEqual( view( 90, 90, 0 ), [ [ - 1, 0, 0 ], [ 0, 1, 0 ] ], 'turning left turns the view left' );
	assert.deepEqual( view( 0, 0, - 90, 90 )[ 1 ], [ 0, 1, 0 ], 'on its side the picture stays upright' );

} );

test( 'a held camera starts from the shot, walks, and its take repeats the move', () => {

	const scene = new THREE.ObjectLoader().parse( structuredClone( cameraExample.scene ) ), engine = new Engine( { input: false } );
	engine.setScene( scene );
	const camera = scene.getObjectByName( 'Director' ), start = camera.clone(), driver = new CameraCapture( { streams: engine.streams, scene, engine, settings: { camera: camera.uuid } } );
	driver.steer = 'tilt';
	const session = new CaptureSession( engine, driver, { name: 'Camera' } );
	engine.use( session );
	engine.start();
	const run = seconds => { for ( let i = 0; i < seconds * 30; i ++ ) engine.update( 1 / 30 ); };
	const ahead = () => new THREE.Vector3( 0, 0, - 1 ).applyQuaternion( camera.quaternion );
	const hold = ( alpha, beta ) => { deviceRotation( { alpha, beta, gamma: 0 }, 0, driver.sensors.rotation ); driver.sensors.active = true; };

	hold( 200, 90 ); // whatever the compass says
	assert.ok( driver.calibrate() );
	session.goLive();
	run( 2 );
	const flat = ahead().setY( 0 ).normalize(), home = new THREE.Vector3( 0, 0, - 1 ).applyQuaternion( start.quaternion ).setY( 0 ).normalize();
	assert.ok( flat.angleTo( home ) < .01, 'the camera looks into the scene' );
	assert.ok( camera.position.distanceTo( start.position ) < 1e-6 );

	session.record();
	driver.stick.y = 1;
	hold( 230, 80 );
	run( 1.5 );
	driver.millimetres = 50;
	driver.stick.y = 0;
	run( 1.5 );
	const end = camera.clone();
	assert.ok( camera.position.distanceTo( start.position ) > 1.5, 'pushing walks' );
	close( camera.position.y, start.position.y, 1e-6, 'over the ground' );
	close( ahead().y, - Math.sin( 10 * Math.PI / 180 ), .01, 'tilt' );
	session.stop();
	assert.ok( camera.position.distanceTo( start.position ) < .05 );
	engine.seek( 2.98 );
	assert.ok( camera.position.distanceTo( end.position ) < .01 );
	assert.ok( camera.quaternion.angleTo( end.quaternion ) < .01 );
	close( camera.fov, end.fov, .1, 'lens' );
	assert.equal( scene.userData.timeline.clips.find( clip => clip.name === 'Dance' ).mute, undefined, 'the performance goes on' );
	engine.stop();

} );

function cameraman( steer ) {

	const scene = new THREE.ObjectLoader().parse( structuredClone( cameraExample.scene ) ), engine = new Engine( { input: false } );
	engine.setScene( scene );
	const camera = scene.getObjectByName( 'Director' ), start = camera.clone(), driver = new CameraCapture( { streams: engine.streams, scene, engine, settings: { camera: camera.uuid } } );
	driver.steer = steer;
	const settle = seconds => { for ( let i = 0; i < seconds * 30; i ++ ) driver.update( 1 / 30 ); };
	// Where something `offset` from the first shot's place lies in the first picture.
	const inShot = vector => vector.clone().applyQuaternion( start.quaternion.clone().invert() );
	const ahead = () => inShot( new THREE.Vector3( 0, 0, - 1 ).applyQuaternion( camera.quaternion ) );
	return { engine, camera, start, driver, settle, ahead, moved: () => inShot( camera.position.clone().sub( start.position ) ) };

}

test( 'a head in front of a webcam looks and leans with the camera', () => {

	const { engine, camera, start, driver, settle, ahead, moved } = cameraman( 'head' ), { streams } = engine;
	assert.equal( driver.tracker, 'face' );
	assert.equal( driver.ready, false );
	assert.equal( driver.calibrate(), false, 'not without a face' );
	const tilted = new THREE.Euler( .2, .1, 0 ); // the webcam sits above the screen
	look( streams, {}, tilted );
	assert.ok( driver.calibrate() );
	settle( 2 );
	assert.ok( camera.quaternion.angleTo( start.quaternion ) < .01 );

	// Toward the person's own left is the right of the image, +x.
	look( streams, {}, new THREE.Euler( .2, .4, 0 ) );
	settle( 2 );
	assert.ok( ahead().x < - .4, 'turning left looks left' );
	look( streams, {}, new THREE.Euler( - .1, .1, 0 ) );
	settle( 2 );
	assert.ok( ahead().y > .3, 'looking up looks up' );

	look( streams, {}, tilted );
	for ( const point of streams.get( 'vision.face.landmarks' ) ) point.x += .1;
	settle( 2 );
	assert.ok( moved().x < - .1, 'leaning left moves left' );
	look( streams, {}, tilted );
	for ( const point of streams.get( 'vision.face.landmarks' ) ) for ( const axis of [ 'x', 'y', 'z' ] ) point[ axis ] = ( axis === 'z' ? 0 : .5 ) + ( point[ axis ] - ( axis === 'z' ? 0 : .5 ) ) * 1.3;
	settle( 2 );
	assert.ok( moved().z < - .1, 'leaning in moves closer' );

	const held = camera.quaternion.clone();
	streams.clear( 'vision.face.' );
	settle( 1 );
	assert.ok( camera.quaternion.angleTo( held ) < .02, 'without a face the shot holds' );
	assert.ok( driver.ready, 'and a take goes on' );

} );

test( 'keys walk the camera, and the first calibration leaves it where it went', () => {

	const { camera, start, driver, settle, moved } = cameraman( 'hand' );
	assert.equal( driver.tracker, null );
	assert.ok( driver.ready );
	driver.pressed.add( 'ahead' ).add( 'right' );
	settle( 1 );
	driver.pressed.clear();
	settle( 1 );
	assert.ok( moved().z < - .5 && moved().x > .5 );
	assert.ok( camera.position.distanceTo( start.position ) < driver.speed * 1.1, 'diagonals are no faster' );
	driver.pressed.add( 'up' );
	settle( 1 );
	driver.pressed.clear();
	assert.ok( camera.position.y > start.position.y + .3 );
	driver.calibrate( true );
	settle( 1 );
	assert.ok( moved().length() > .5 );
	driver.calibrate();
	settle( 1 );
	assert.ok( moved().length() < .01, 'back to start' );

} );

test( 'at a desk the upper body moves and the rest of the figure stands', () => {

	const { engine, driver, see, limb, joint } = dancer();
	driver.mirror = false;
	const desk = pose => {

		const world = see( pose ).map( ( point, index ) => ( { ...point, visibility: index < 23 ? 1 : .05 } ) );
		engine.streams.publish( 'vision.pose.world', world );

	};
	desk( {} );
	assert.equal( driver.neutral, 1 );
	assert.ok( driver.calibrate() );
	settle( driver );
	const hips = joint( 'Hips' ), foot = joint( 'Foot.L' );
	desk( { armL: [ 90, 0, 90, 0 ] } );
	settle( driver );
	const arm = limb( 'Forearm.L' );
	see( { armL: [ 90, 0, 90, 0 ] } );
	const world = engine.streams.get( 'vision.pose.world' );
	assert.ok( arm.angleTo( new THREE.Vector3( world[ 15 ].x - world[ 13 ].x, world[ 13 ].y - world[ 15 ].y, world[ 13 ].z - world[ 15 ].z ) ) < .2, 'the arm follows' );
	assert.ok( joint( 'Hips' ).distanceTo( hips ) < .02 );
	assert.ok( joint( 'Foot.L' ).distanceTo( foot ) < .02 );
	see( {} );
	assert.equal( driver.neutral, 2, 'stepping back is a better moment to calibrate' );

} );
