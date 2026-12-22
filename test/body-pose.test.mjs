import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { armatureBones, createArmature } from '../engine/rigging/Armature.js';
import { withArmaturePose } from '../engine/rigging/ArmaturePose.js';
import { BodyPoser, pinnableBones } from '../engine/rigging/BodyPoser.js';
import { humanoidParts } from '../engine/rigging/Humanoid.js';
import { fitQuickRig } from '../editor/js/rigging/QuickRig.js';

const offset = ( poser, handle, ...by ) => poser.point( handle ).add( new THREE.Vector3( ...by ) );
const near = ( a, b, tolerance, message ) => assert.ok( a.distanceTo( b ) < tolerance, ( message || 'distance' ) + ': ' + a.distanceTo( b ) );

function figure() {

	const rig = fitQuickRig( THREE, new THREE.Mesh( new THREE.BoxGeometry( 1.7, 1.7, .3 ) ), 'humanoid' );
	return { rig, parts: humanoidParts( rig ) };

}

test( 'A dragged hand reaches its target, and dragging back restores the pose', () => {

	const { rig, parts } = figure();
	const poser = new BodyPoser( rig ), handle = { bone: parts.l.hand, part: 'head' };
	const from = poser.point( handle ), target = offset( poser, handle, - .3, - .15, .25 );
	const before = armatureBones( rig ).map( bone => bone.quaternion.toArray() );
	const changes = poser.drag( handle, target );
	near( poser.point( handle ), target, .002 );
	assert.ok( changes.has( parts.l.upperArm ) && changes.has( parts.l.forearm ) );
	assert.ok( ! changes.has( parts.r.upperArm ) );
	assert.deepEqual( armatureBones( rig ).map( bone => bone.quaternion.toArray() ), before, 'the rig is not written to' );
	poser.drag( handle, from );
	for ( const bone of poser.bones ) assert.ok( poser.pose.get( bone ).quaternion.angleTo( poser.start.get( bone ).quaternion ) < .01, bone.name );

} );

test( 'Straight limbs fold the way elbows and knees do', () => {

	const { rig, parts } = figure();
	for ( const side of [ parts.l, parts.r ] ) {

		const arm = new BodyPoser( rig ), hand = { bone: side.hand, part: 'head' };
		arm.drag( hand, arm.head( side.upperArm ).lerp( arm.point( hand ), .7 ) );
		assert.ok( arm.head( side.forearm ).z < arm.head( side.upperArm ).z - .02, 'elbow points back' );
		const leg = new BodyPoser( rig ), foot = { bone: side.foot, part: 'head' };
		leg.drag( foot, leg.head( side.thigh ).lerp( leg.point( foot ), .7 ) );
		assert.ok( leg.head( side.shin ).z > leg.head( side.thigh ).z + .02, 'knee points forward' );

	}

} );

test( 'Hips move over standing feet, and a pinned hand stops the body', () => {

	const { rig, parts } = figure();
	const free = new BodyPoser( rig ), hips = { bone: parts.hips, part: 'head' };
	const feet = [ parts.l.foot, parts.r.foot ].map( foot => free.head( foot ) );
	const target = offset( free, hips, .05, - .2, 0 );
	free.drag( hips, target );
	near( free.point( hips ), target, 1e-6 );
	[ parts.l.foot, parts.r.foot ].forEach( ( foot, i ) => near( free.head( foot ), feet[ i ], .002, foot.name ) );

	const pinned = new BodyPoser( rig, { pins: [ parts.r.hand ] } );
	const hand = pinned.head( parts.r.hand );
	const far = offset( pinned, hips, .6, - .3, 0 );
	pinned.drag( hips, far );
	near( pinned.head( parts.r.hand ), hand, .006, 'pinned hand' );
	assert.ok( pinned.point( hips ).distanceTo( far ) > .1, 'the drag stops short' );

} );

test( 'A drag has no jumps, and joints past their range are not snapped back', () => {

	const { rig, parts } = figure();
	parts.l.hand.quaternion.multiply( new THREE.Quaternion().setFromAxisAngle( new THREE.Vector3( 1, 0, 0 ), 2 ) );
	const poser = new BodyPoser( rig ), handle = { bone: parts.l.hand, part: 'head' }, from = poser.point( handle );
	const goal = from.clone().add( new THREE.Vector3( - .35, .3, .3 ) );
	let previous;
	for ( let i = 0; i <= 60; i ++ ) {

		poser.drag( handle, from.clone().lerp( goal, i / 60 ) );
		const now = poser.bones.map( bone => poser.pose.get( bone ).quaternion.clone() );
		if ( i === 0 ) now.forEach( ( q, j ) => assert.ok( q.angleTo( poser.start.get( poser.bones[ j ] ).quaternion ) < .02, poser.bones[ j ].name ) );
		// The first step from a straight arm moves fastest.
		else if ( i > 1 ) now.forEach( ( q, j ) => assert.ok( q.angleTo( previous[ j ] ) < .3, poser.bones[ j ].name + ' at ' + i ) );
		previous = now;

	}

} );

test( 'Joint limits stop a leg from swinging far behind the body, and can be turned off', () => {

	const { rig, parts } = figure();
	const swing = limits => {

		const poser = new BodyPoser( rig, { limits } ), handle = { bone: parts.l.foot, part: 'head' };
		const hip = poser.head( parts.l.thigh ), length = hip.distanceTo( poser.point( handle ) );
		poser.drag( handle, hip.clone().add( new THREE.Vector3( 0, 0, - length * .98 ) ) );
		return poser.head( parts.l.shin ).sub( hip ).angleTo( new THREE.Vector3( 0, - 1, 0 ) ) * 180 / Math.PI;

	};
	assert.ok( swing( true ) < 40, String( swing( true ) ) );
	assert.ok( swing( false ) > 60, String( swing( false ) ) );

} );

test( 'Live IK keeps a dragged hand where it was put', () => {

	const { rig, parts } = figure();
	const scene = new THREE.Scene().add( rig );
	scene.updateMatrixWorld( true );
	const poser = withArmaturePose( THREE, scene, () => new BodyPoser( rig ) );
	const handle = { bone: parts.l.hand, part: 'head' }, target = offset( poser, handle, - .3, - .2, .2 );
	for ( const [ bone, { position, quaternion } ] of poser.drag( handle, target ) ) { bone.position.copy( position ); bone.quaternion.copy( quaternion ); }
	scene.updateMatrixWorld( true );
	withArmaturePose( THREE, scene, () => near( rig.worldToLocal( parts.l.hand.getWorldPosition( new THREE.Vector3() ) ), target, .01 ) );

} );

test( 'A rig that is not a humanoid still turns and moves, but has nothing to pin', () => {

	const rig = createArmature( THREE ), [ root ] = armatureBones( rig );
	assert.deepEqual( pinnableBones( rig ), [] );
	assert.throws( () => new BodyPoser( rig, { pins: [ root ] } ), /hands and feet/ );
	const poser = new BodyPoser( rig );
	poser.drag( { bone: root, part: 'tail' }, new THREE.Vector3( 1, 0, 0 ) );
	near( poser.point( { bone: root, part: 'tail' } ), new THREE.Vector3( 1, 0, 0 ), 1e-6 );
	poser.drag( { bone: root, part: 'head' }, new THREE.Vector3( 0, 2, 0 ) );
	near( poser.head( root ), new THREE.Vector3( 0, 2, 0 ), 1e-6 );

} );
