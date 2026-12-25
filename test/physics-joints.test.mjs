import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from '../build/three.module.js';
import { prepareArmaturePhysics } from '../engine/rigging/ArmaturePhysics.js';
import { physicsJointSettings, rigidBodySettings } from '../engine/rigging/ArmaturePhysicsConfig.js';
import { PhysicsTake } from '../engine/rigging/PhysicsTake.js';

function body( scene, mode, position, size = [ 1, 1, 1 ], settings = {} ) {

	const mesh = new THREE.Mesh( new THREE.BoxGeometry( ...size ) );
	mesh.position.set( ...position );
	mesh.userData.rigidBody = { mode, ...settings };
	scene.add( mesh );
	return mesh;

}

function joint( scene, type, a, b, position, settings = {} ) {

	const object = new THREE.Object3D();
	object.position.set( ...position );
	object.userData.physicsJoint = { type, a: a.uuid, b: b?.uuid ?? '', ...settings };
	scene.add( object );
	return object;

}

const pose = object => [ ...object.position.toArray(), ...object.quaternion.toArray() ];
const at = ( object, local = [ 0, 0, 0 ] ) => object.localToWorld( new THREE.Vector3( ...local ) );

async function run( scene, seconds, options, check ) {

	const physics = await prepareArmaturePhysics( THREE, scene, options );
	try {

		physics.advanceTo( seconds );
		scene.updateMatrixWorld( true );
		return await check( physics );

	} finally {

		physics.dispose();

	}

}

test( 'A hinge holds its pivot, a weld keeps its distance, and a rope only stops at its length', async () => {

	const scene = new THREE.Scene();
	const plank = body( scene, 'dynamic', [ 1, 5, 0 ], [ 2, .2, .2 ] );
	plank.rotation.z = .2;
	const pivot = [ 0, 5, 0 ];
	plank.updateMatrixWorld();
	const held = plank.worldToLocal( new THREE.Vector3( ...pivot ) ).toArray();
	joint( scene, 'hinge', plank, null, pivot );
	const glued = body( scene, 'dynamic', [ 1, 4, 3 ], [ .2, .2, .2 ] ), post = body( scene, 'fixed', [ 0, 4, 3 ], [ .2, .2, .2 ] );
	joint( scene, 'weld', glued, post, [ .5, 4, 3 ] );
	const weight = body( scene, 'dynamic', [ 0, 4, - 3 ], [ .2, .2, .2 ] );
	joint( scene, 'rope', weight, null, [ 0, 4, - 3 ], { end: [ 0, 1, 0 ], length: 2 } );
	await run( scene, 3, {}, () => {

		assert.ok( at( plank, held ).distanceTo( new THREE.Vector3( ...pivot ) ) < .02 );
		assert.ok( Math.abs( plank.position.z ) < .01 );
		assert.ok( glued.position.distanceTo( new THREE.Vector3( 1, 4, 3 ) ) < .02 );
		assert.ok( Math.abs( weight.position.y - 3 ) < .05, String( weight.position.y ) );

	} );

} );

test( 'Hinge angles start at zero, a position motor turns to its angle, and its target can change while it runs', async () => {

	const scene = new THREE.Scene();
	const arm = body( scene, 'dynamic', [ 1, 5, 0 ], [ 2, .2, .2 ], { gravity: 0 } );
	arm.rotation.set( .3, 0, .7 );
	const start = arm.quaternion.clone();
	const hinge = joint( scene, 'hinge', arm, null, [ 1, 5, 0 ], { motor: 'position', position: 40, strength: 1000 } );
	await run( scene, 2, {}, physics => {

		const turned = () => arm.quaternion.clone().multiply( start.clone().invert() );
		const expected = angle => new THREE.Quaternion().setFromAxisAngle( new THREE.Vector3( 0, 0, 1 ), angle * Math.PI / 180 );
		assert.ok( turned().angleTo( expected( 40 ) ) < .02, String( turned().angleTo( expected( 40 ) ) ) );
		hinge.userData.physicsJoint = { ...hinge.userData.physicsJoint, position: - 30 };
		physics.advanceTo( 4 );
		assert.ok( turned().angleTo( expected( - 30 ) ) < .02 );

	} );

} );

test( 'A body follows its animation until it is let go, then carries its speed on', async () => {

	const scene = new THREE.Scene();
	const ball = body( scene, 'dynamic', [ 0, 3, 0 ], [ .5, .5, .5 ], { release: 1, damping: 0, gravity: 0 } );
	const evaluate = time => { if ( time <= 1 ) ball.position.set( time * 2, 3, 0 ); };
	await run( scene, .5, { evaluate }, physics => {

		assert.ok( Math.abs( ball.position.x - 1 ) < 1e-6 );
		physics.advanceTo( 2 );
		assert.ok( Math.abs( ball.position.x - 4 ) < .1, String( ball.position.x ) );

	} );

} );

test( 'A take shows its past exactly, goes on from it, and repeats what hands did', async () => {

	const scene = new THREE.Scene();
	scene.userData.physicsWorld = { ground: true };
	const boxes = Array.from( { length: 6 }, ( _, i ) => body( scene, 'dynamic', [ i * .1, 1 + i * 1.1, 0 ] ) );
	const physics = await prepareArmaturePhysics( THREE, scene );
	const take = new PhysicsTake( physics );
	take.reach( 90 );
	take.show( 1 );
	const second = boxes.map( pose );
	take.show( 1.5 );
	const later = boxes.map( pose );
	assert.notDeepEqual( second, later );
	take.show( 1 );
	assert.deepEqual( boxes.map( pose ), second );
	// A cut in the past that changes nothing ends the same.
	take.cut( 47 );
	assert.equal( take.last, 47 );
	take.reach( 90 );
	take.show( 1.5 );
	assert.deepEqual( boxes.map( pose ), later );
	// Pull one up, let go, and step through all of it again from the first state.
	take.cut( 60 );
	take.show( 1 );
	const grip = physics.grip( boxes[ 5 ], at( boxes[ 5 ] ) );
	physics.hands.set( 0, { object: boxes[ 5 ], local: grip, target: [ 0, 12, 0 ] } );
	take.reach( 120 );
	physics.hands.clear();
	take.show( 2 );
	assert.ok( Math.abs( boxes[ 5 ].position.y - 12 ) < .2, String( boxes[ 5 ].position.y ) );
	take.reach( 200 );
	const pulled = take.poses[ 200 ];
	physics.restore( take.states.get( 0 ) );
	while ( physics.frame < 199 ) take.step();
	take.poses.length = 200;
	take.reach( 200 );
	assert.deepEqual( take.poses[ 200 ], pulled );
	take.dispose();
	assert.deepEqual( boxes[ 3 ].position.toArray(), [ 3 * .1, 1 + 3 * 1.1, 0 ] );

} );

test( 'Concave shapes fall apart into solid parts, and old settings still read the same', async () => {

	const scene = new THREE.Scene();
	scene.userData.physicsWorld = { ground: true };
	const ring = new THREE.Mesh( new THREE.TorusGeometry( 1, .2, 8, 24 ) );
	ring.rotation.x = Math.PI / 2;
	ring.position.y = 1;
	ring.userData.rigidBody = { mode: 'dynamic', shape: 'parts' };
	scene.add( ring );
	const peg = body( scene, 'dynamic', [ 0, 3, 0 ], [ .3, .3, .3 ] );
	await run( scene, 3, {}, () => {

		assert.ok( Math.abs( peg.position.y - .15 ) < .06, String( peg.position.y ) ); // through the hole
		assert.ok( Math.abs( ring.position.y - .2 ) < .08, String( ring.position.y ) );

	} );
	assert.equal( rigidBodySettings( { mode: 'fixed' } ).shape, 'box' );
	assert.equal( rigidBodySettings( { mode: 'fixed', shape: 'cube' } ), null );
	assert.equal( physicsJointSettings( { type: 'hinge', min: 10, max: 0 } ), null );
	assert.equal( physicsJointSettings( { type: 'slider' } ).max, 1 );

} );
