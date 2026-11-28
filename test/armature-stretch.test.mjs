import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from '../build/three.module.js';
import { createArmature, createBone, boneRestFromPoints } from '../editor/js/rigging/Armature.js';
import { constraintSettings } from '../editor/js/rigging/ArmatureConstraints.js';
import { stretchLengthBeforeConstraint, withArmaturePose } from '../editor/js/rigging/ArmaturePose.js';
import { LogicRuntime } from '../editor/js/nodes/LogicRuntime.js';
import { createLogicGraph, LOGIC_DOMAIN } from '../editor/js/nodes/LogicNodes.js';
import { addNode, connectNodes } from '../editor/js/nodes/NodeGraph.js';

function fixture( settings = {} ) {

	const scene = new THREE.Scene(), rig = createArmature( THREE );
	const bone = rig.children[ 0 ];
	const target = new THREE.Object3D();
	target.position.y = 4;
	scene.add( rig, target );
	bone.userData.armatureConstraints = [ { id: 'reach', name: 'Stretch To', type: 'stretchTo', target: target.uuid, ...settings } ];
	return { scene, rig, bone, target };

}

const near = ( a, b ) => assert.ok( Math.abs( a - b ) < 1e-7, a + ' differs from ' + b );

test( 'Stretch To reaches bone head-tail targets under a nonuniform parent and restores authored transforms', () => {

	const { scene, rig, bone } = fixture( { headTail: .35, rotation: 'keepZ' } );
	rig.scale.set( 1.3, .7, 1.5 );
	rig.rotateY( .7 );
	bone.scale.set( 2, .85, 1.4 );
	const other = createBone( THREE, 'Target', boneRestFromPoints( THREE, [ 0, 4, 1 ], [ 1, 4, 1 ] ) );
	rig.add( other );
	bone.userData.armatureConstraints[ 0 ].target = other.uuid;
	const expectedVolume = bone.scale.x * bone.scale.y * bone.scale.z;
	withArmaturePose( THREE, scene, () => {

		const tip = bone.localToWorld( new THREE.Vector3( 0, 1, 0 ) );
		const goal = other.localToWorld( new THREE.Vector3( 0, .35, 0 ) );
		assert.ok( tip.distanceTo( goal ) < 1e-7 );
		near( bone.scale.x * bone.scale.y * bone.scale.z, expectedVolume );

	} );
	assert.deepEqual( bone.scale.toArray(), [ 2, .85, 1.4 ] );
	near( bone.quaternion.w, 1 );

} );

test( 'Stretch To can preserve one axis or neither and softens optional bulge bounds', () => {

	const { scene, bone, target } = fixture( { volume: 'x' } );
	const scale = () => withArmaturePose( THREE, scene, () => bone.scale.toArray() );
	assert.deepEqual( scale(), [ .25, 4, 1 ] );
	const entry = bone.userData.armatureConstraints[ 0 ];
	entry.volume = 'none';
	assert.deepEqual( scale(), [ 1, 4, 1 ] );
	entry.volume = 'xz';
	entry.bulgeMin = .64;
	assert.deepEqual( scale(), [ .8, 4, .8 ] );
	entry.smooth = 1;
	assert.ok( scale()[ 0 ] > .8 && scale()[ 0 ] < 1 );
	target.position.y = .1;
	entry.bulgeMax = 2;
	assert.ok( scale()[ 0 ] > 1 && scale()[ 0 ] < Math.sqrt( 2 ) );
	target.position.y = 0;
	assert.ok( scale().every( Number.isFinite ) );
	assert.equal( constraintSettings( { ...entry, bulge: 0 } ), null );

} );

test( 'Capture and Logic nodes read the length before stretching and later constraint entries', () => {

	const { scene, bone, target } = fixture();
	const control = new THREE.Object3D();
	control.position.set( 0, 1, 0 );
	scene.add( control );
	bone.scale.y = 2;
	bone.userData.armatureConstraints.unshift( { id: 'before', name: 'First', type: 'copyLocation', target: control.uuid } );
	bone.userData.armatureConstraints.push( { id: 'after', name: 'Last', type: 'limitScale', max: [ 1, .8, 1 ] } );
	near( stretchLengthBeforeConstraint( THREE, scene, bone, 'reach' ), 1.5 );
	const graph = createLogicGraph();
	const set = addNode( graph, 'logic.setStretchTo', 0, 0 );
	Object.assign( set.values, { target: bone.uuid, channel: 'Capture Length' } );
	connectNodes( graph, LOGIC_DOMAIN, { node: 'logic.start', socket: 'then' }, { node: set.id, socket: 'run' } );
	target.userData.logicGraph = graph;
	const runtime = new LogicRuntime( THREE, scene, { on: () => () => {} } );
	runtime.start();
	const instance = { owner: target };
	const state = () => runtime.value( instance, 'logic.stretchState', { target: bone.uuid, name: 'Stretch To' }, {} );
	assert.deepEqual( state(), { found: true, ready: true, length: 1.5, originalLength: 1.5, ratio: 1 } );
	target.position.y = 7;
	assert.equal( state().ratio, 2 );
	runtime.stop();

} );

test( 'Stretch To also scales non-bone owners with a partially blended influence', () => {

	const scene = new THREE.Scene();
	const owner = new THREE.Line(), target = new THREE.Object3D();
	owner.position.x = 1;
	target.position.set( 1, 6, 0 );
	scene.add( owner, target );
	owner.userData.armatureConstraints = [ { id: 'reach', name: 'Stretch', type: 'stretchTo', target: target.uuid,
		originalLength: 2, volume: 'none', influence: .5 } ];
	withArmaturePose( THREE, scene, () => assert.deepEqual( owner.scale.toArray(), [ 1, 2, 1 ] ) );
	assert.deepEqual( owner.scale.toArray(), [ 1, 1, 1 ] );

} );
