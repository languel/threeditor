import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { CaptureSession, Engine, FigureCapture, armatureFromSkeleton } from '../engine/index.js';
import { boneRestFrames } from '../engine/rigging/Armature.js';
import { body, landmarks as bodyLandmarks } from '../tools/capture-sources/body-points.mjs';
import { facePoints, pose as expression } from '../tools/capture-sources/face-points.mjs';

const digits = [ 'thumb', 'index', 'middle', 'ring', 'pinky' ];

// A character with the joints of GNM Body, whose face has three shapes.
function figure() {

	const root = new THREE.Group(), made = {};
	const add = ( name, parent, x, y, z = 0 ) => {

		made[ name ] = Object.assign( new THREE.Bone(), { name } );
		made[ name ].position.set( x, y, z );
		( made[ parent ] ?? root ).add( made[ name ] );

	};
	add( 'hips', null, 0, .95 );
	add( 'spine_1', 'hips', 0, .1 ); add( 'spine_2', 'spine_1', 0, .12 ); add( 'spine_3', 'spine_2', 0, .12 );
	add( 'neck', 'spine_3', 0, .16 ); add( 'head', 'neck', 0, .1 );
	add( 'left_eye', 'head', .03, .07, .08 ); add( 'right_eye', 'head', - .03, .07, .08 );
	for ( const [ side, s ] of [ [ 'left', 1 ], [ 'right', - 1 ] ] ) {

		add( side + '_shoulder', 'spine_3', s * .03, .1 ); add( side + '_arm', side + '_shoulder', s * .14, 0 );
		add( side + '_elbow', side + '_arm', s * .2, - .2 ); add( side + '_hand', side + '_elbow', s * .18, - .18 );
		digits.forEach( ( digit, i ) => {

			for ( let n = 1; n < 5; n ++ ) add( `${ side }_hand_${ digit }_${ n }`, n > 1 ? `${ side }_hand_${ digit }_${ n - 1 }` : side + '_hand',
				...( n > 1 ? [ s * .02, - .022, i ? 0 : .015 ] : i ? [ s * .055, - .06, .045 - .02 * i ] : [ s * .015, - .025, .03 ] ) );

		} );
		add( side + '_leg', 'hips', s * .09, - .05 ); add( side + '_knee', side + '_leg', 0, - .42 );
		add( side + '_foot', side + '_knee', 0, - .42 ); add( side + '_toe_base', side + '_foot', 0, - .05, .13 );

	}
	const { rig } = armatureFromSkeleton( THREE, root );
	const geometry = new THREE.BoxGeometry( .1, .1, .1 );
	const names = [ 'jawOpen', 'mouthSmileLeft', 'mouthSmileRight' ];
	geometry.morphAttributes.position = names.map( name => Object.assign( geometry.getAttribute( 'position' ).clone(), { name } ) );
	const face = new THREE.Mesh( geometry );
	rig.add( face );
	const scene = new THREE.Scene(), engine = new Engine( { input: false } );
	scene.add( rig );
	engine.setScene( scene );
	const rest = boneRestFrames( THREE, rig );
	const driver = new FigureCapture( { streams: engine.streams, scene, settings: { rig: rig.uuid, face: face.uuid } } );
	driver.mirror = false;
	const place = name => { rig.updateWorldMatrix( true, true ); return made[ name ].getWorldPosition( new THREE.Vector3() ); };
	const shape = name => face.morphTargetInfluences[ face.morphTargetDictionary[ name ] ];
	return { scene, engine, rig, rest, bones: made, driver, place, shape, settle: ( steps = 90 ) => { for ( let i = 0; i < steps; i ++ ) driver.update( 1 / 30 ); } };

}

function see( { streams }, { pose = {}, face = {}, turn = new THREE.Euler(), shapes = {}, hands = {} } = {} ) {

	const { world, image } = bodyLandmarks( body( pose ) );
	streams.publish( 'vision.pose.world', world );
	streams.publish( 'vision.pose.landmarks', image );
	streams.publish( 'vision.video', { width: 640, height: 480 } );
	if ( face ) {

		const points = Array.from( { length: 478 }, () => ( { x: .5, y: .5, z: 0 } ) );
		for ( const { landmark, place } of expression( face ) ) {

			const p = new THREE.Vector3( ...place ).applyEuler( turn ).multiplyScalar( .1 );
			points[ landmark ] = { x: .5 + p.x * .75, y: .5 - p.y, z: - p.z * .75 };

		}
		streams.publish( 'vision.face.landmarks', points );

	} else streams.clear( 'vision.face.' );
	for ( const [ name, value ] of Object.entries( shapes ) ) streams.publish( 'vision.face.blendshape.' + name, value );
	for ( const name of [ 'leftHand', 'rightHand' ] ) hands[ name ] ? streams.publish( `vision.${ name }.world`, hands[ name ].map( p => ( { x: p.x, y: - p.y, z: - p.z } ) ) ) : streams.clear( `vision.${ name }.` );

}

// The 21 landmarks of a hand shaped like the figure's own at rest, turned, with its fingers bent at every joint.
function hand( rest, bones, side, turn, bend = 0 ) {

	const wrist = rest.get( bones[ side + '_hand' ] ).head, points = [ new THREE.Vector3() ];
	const across = rest.get( bones[ side + '_hand_index_1' ] ).head.clone().sub( rest.get( bones[ side + '_hand_pinky_1' ] ).head ).normalize();
	const curl = new THREE.Quaternion();
	for ( const digit of digits ) {

		const joints = [ 1, 2, 3, 4 ].map( n => rest.get( bones[ `${ side }_hand_${ digit }_${ n }` ] ).head );
		points.push( joints[ 0 ].clone().sub( wrist ) );
		for ( let n = 1; n < 4; n ++ ) points.push( points.at( - 1 ).clone().add( joints[ n ].clone().sub( joints[ n - 1 ] ).applyQuaternion( curl.setFromAxisAngle( across, bend * n ) ) ) );

	}
	return points.map( point => point.applyQuaternion( turn ) );

}

const close = ( a, b, tolerance, message ) => assert.ok( Math.abs( a - b ) < tolerance, `${ message }: ${ a } is not ${ b }` );
const angle = ( a, b ) => THREE.MathUtils.radToDeg( a.angleTo( b ) );

test( 'the palm and fingers follow the hand landmarks', () => {

	const f = figure();
	see( f.engine, {} );
	assert.ok( f.driver.calibrate() );
	const turn = new THREE.Quaternion().setFromEuler( new THREE.Euler( .5, .9, .4 ) );
	const pose = { armL: [ 60, 20, 60, 20 ], armR: [ 60, 20, 60, 20 ] };
	const hands = { leftHand: hand( f.rest, f.bones, 'left', turn, .5 ), rightHand: hand( f.rest, f.bones, 'right', turn.clone().invert(), .3 ) };
	see( f.engine, { pose, hands } );
	f.settle();
	for ( const side of [ 'left', 'right' ] ) {

		const points = hands[ side + 'Hand' ];
		digits.forEach( ( digit, i ) => {

			const joints = [ 1, 2, 3, 4 ].map( n => f.place( `${ side }_hand_${ digit }_${ n }` ) );
			for ( let n = 0; n < 3; n ++ ) assert.ok( angle( joints[ n + 1 ].clone().sub( joints[ n ] ), points[ 2 + i * 4 + n ].clone().sub( points[ 1 + i * 4 + n ] ) ) < 1, `${ side } ${ digit } ${ n + 1 }` );

		} );
		const palm = f.place( side + '_hand_index_1' ).sub( f.place( side + '_hand_pinky_1' ) );
		assert.ok( angle( palm, points[ 5 ].clone().sub( points[ 17 ] ) ) < 1, side + ' palm' );

	}

	// In the mirror the performer's left hand moves the figure's right one.
	f.driver.mirror = true;
	see( f.engine, { pose, hands: { leftHand: hands.leftHand } } );
	f.settle();
	const mirrored = hands.leftHand[ 8 ].clone().sub( hands.leftHand[ 5 ] );
	mirrored.x *= - 1;
	assert.ok( angle( f.place( 'right_hand_index_4' ).sub( f.place( 'right_hand_index_1' ) ), mirrored ) < 1 );

} );

test( 'the forearm shares the roll of the palm and still points at the wrist', () => {

	const f = figure(), pose = { armL: [ 90, 0, 90, 0 ] };
	see( f.engine, {} );
	f.driver.calibrate();
	// Fingers along the arm, palm level and then turned by 80 degrees.
	const flat = facingArm( f, 0 ), rolled = facingArm( f, 80 );
	const roll = hands => {

		see( f.engine, { pose, hands: { leftHand: hands } } );
		f.settle();
		return { elbow: f.bones.left_elbow.getWorldQuaternion( new THREE.Quaternion() ), arm: f.place( 'left_hand' ).sub( f.place( 'left_elbow' ) ) };

	};
	const a = roll( flat ), b = roll( rolled );
	assert.ok( angle( a.arm, b.arm ) < .5 );
	close( THREE.MathUtils.radToDeg( a.elbow.angleTo( b.elbow ) ), 40, 2, 'half of the roll' );

} );

function facingArm( { rest, bones }, degrees ) {

	const points = hand( rest, bones, 'left', new THREE.Quaternion() );
	const x = points[ 9 ].clone().normalize(), z = points[ 5 ].clone().sub( points[ 17 ] ).addScaledVector( x, - points[ 5 ].clone().sub( points[ 17 ] ).dot( x ) ).normalize();
	const turn = new THREE.Quaternion().setFromRotationMatrix( new THREE.Matrix4().makeBasis( x, z.clone().cross( x ), z ) ).invert();
	const roll = new THREE.Quaternion().setFromAxisAngle( new THREE.Vector3( 1, 0, 0 ), THREE.MathUtils.degToRad( degrees ) );
	return points.map( point => point.applyQuaternion( turn ).applyQuaternion( roll ) );

}

test( 'the face moves its shapes from the resting expression and swaps sides in the mirror', () => {

	const f = figure();
	see( f.engine, { shapes: { jawOpen: .2, mouthSmileLeft: 0, mouthSmileRight: 0 } } );
	f.driver.calibrate();
	f.settle();
	close( f.shape( 'jawOpen' ), 0, 1e-6, 'the resting face is neutral' );
	see( f.engine, { shapes: { jawOpen: .6, mouthSmileLeft: .8 } } );
	f.settle();
	close( f.shape( 'jawOpen' ), .5, 1e-3, 'jaw' );
	close( f.shape( 'mouthSmileLeft' ), .8, 1e-3, 'smile' );
	f.driver.mirror = true;
	f.settle();
	close( f.shape( 'mouthSmileLeft' ), 0, 1e-3, 'mirrored' );
	close( f.shape( 'mouthSmileRight' ), .8, 1e-3, 'mirrored' );
	see( f.engine, { face: null } );
	f.settle();
	close( f.shape( 'mouthSmileRight' ), .8, 1e-3, 'a face out of view holds its expression' );

} );

test( 'the head turns with the face, by the same angle as in a mirror', () => {

	const f = figure(), turn = new THREE.Euler( .2, .5, .1 );
	const head = () => f.rest.get( f.bones.head ).quaternion.clone().invert().premultiply( f.bones.head.getWorldQuaternion( new THREE.Quaternion() ) );
	see( f.engine );
	f.driver.calibrate();
	f.settle();
	f.rig.updateWorldMatrix( true, true );
	close( head().angleTo( new THREE.Quaternion() ), 0, 1e-3, 'ahead' );
	see( f.engine, { turn } );
	f.settle();
	f.rig.updateWorldMatrix( true, true );
	const goal = new THREE.Quaternion().setFromEuler( turn );
	close( head().angleTo( goal ), 0, 1e-2, 'turned' );
	f.driver.mirror = true;
	f.driver.calibrate();
	see( f.engine );
	f.driver.calibrate();
	see( f.engine, { turn } );
	f.settle();
	f.rig.updateWorldMatrix( true, true );
	close( head().angleTo( new THREE.Quaternion( goal.x, - goal.y, - goal.z, goal.w ) ), 0, 1e-2, 'mirrored' );

} );

test( 'one take holds the body, the fingers and the face', () => {

	const f = figure(), { engine } = f, session = new CaptureSession( engine, f.driver, { name: 'Figure' } );
	engine.use( session );
	engine.start();
	const run = seconds => { for ( let i = 0; i < seconds * 30; i ++ ) engine.update( 1 / 30 ); };
	const straight = hand( f.rest, f.bones, 'left', new THREE.Quaternion() );
	see( engine, { shapes: { jawOpen: 0 }, hands: { leftHand: straight } } );
	f.driver.calibrate();
	session.goLive();
	run( 1 );
	session.record();
	see( engine, { pose: { armL: [ 90, 0, 90, 0 ] }, shapes: { jawOpen: 1 }, hands: { leftHand: hand( f.rest, f.bones, 'left', new THREE.Quaternion(), .8 ) } } );
	run( 1.5 );
	const wrist = f.place( 'left_hand' ), finger = f.bones.left_hand_index_2.quaternion.clone();
	const clip = session.stop();
	const kinds = new Set( clip.tracks.map( track => track.target.kind ) );
	assert.deepEqual( [ ...kinds ].sort(), [ 'bone', 'morph' ] );
	engine.seek( 0 );
	close( f.shape( 'jawOpen' ), 0, .05, 'the start of the take' );
	engine.seek( 1.4 );
	close( f.shape( 'jawOpen' ), 1, .02, 'jaw' );
	assert.ok( f.place( 'left_hand' ).distanceTo( wrist ) < .01 );
	assert.ok( f.bones.left_hand_index_2.quaternion.angleTo( finger ) < .02 );
	engine.stop();

} );
