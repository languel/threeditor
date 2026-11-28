import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from '../build/three.module.js';
import { createArmature, createBone, boneRestFromPoints } from '../editor/js/rigging/Armature.js';
import { createArmatureBinding, withArmatureDeformation } from '../editor/js/rigging/ArmatureDeformation.js';
import { armaturePoseTransforms, capturePoseChannels } from '../editor/js/rigging/ArmaturePoseLibrary.js';
import { bendHandles, sampleBendyBone, updateBendHandle, updateBendSettings } from '../editor/js/rigging/BendyBones.js';
import { availableTargets, timelineBinding } from '../editor/js/animation/TimelineBindings.js';
import { autoKeySamples } from '../editor/js/animation/TimelineAutoKey.js';
import { LogicRuntime } from '../editor/js/nodes/LogicRuntime.js';
import { createLogicGraph, LOGIC_DOMAIN } from '../editor/js/nodes/LogicNodes.js';
import { addNode, connectNodes } from '../editor/js/nodes/NodeGraph.js';

const near = ( a, b ) => assert.ok( Math.abs( a - b ) < 1e-7, a + ' differs from ' + b );

function fixture( bend = { segments: 8 } ) {

	const scene = new THREE.Scene(), rig = createArmature( THREE );
	const bone = rig.children[ 0 ];
	bone.userData.armatureBone.bend = bend;
	const geometry = new THREE.BufferGeometry().setAttribute( 'position', new THREE.Float32BufferAttribute( [ 0, 0, 0, 0, .5, 0, 0, 1, 0 ], 3 ) );
	const cloud = new THREE.Points( geometry );
	scene.add( rig, cloud );
	cloud.userData.armatureBinding = createArmatureBinding( THREE, cloud, rig );
	const points = () => withArmatureDeformation( THREE, scene, () => Array.from( cloud.geometry.attributes.position.array ) );
	return { scene, rig, bone, geometry, cloud, points };

}

test( 'A Bendy Bone has an identity rest skin and poses the middle of the skin without moving its endpoints', () => {

	const { rig, bone, geometry, cloud, points } = fixture();
	assert.deepEqual( points(), Array.from( geometry.attributes.position.array ) );
	bone.userData.armatureBendPose = { curveInX: .8 };
	const sample = sampleBendyBone( THREE, bone, .5 );
	near( sample.point[ 0 ], .3 );
	const posed = points();
	near( posed[ 3 ], sample.point[ 0 ] );
	near( posed[ 4 ], sample.point[ 1 ] );
	assert.deepEqual( posed.slice( 0, 3 ), [ 0, 0, 0 ] );
	near( posed[ 6 ], 0 );
	near( posed[ 7 ], 1 );
	assert.equal( cloud.geometry, geometry );
	const channels = capturePoseChannels( THREE, rig, [ bone ] );
	bone.userData.armatureBendPose = {};
	const recovered = armaturePoseTransforms( THREE, rig, { bones: channels }, { factor: .5 } ).get( bone );
	near( recovered.bendPose.curveInX, .4 );

} );

test( 'Bendy skin observes a connected nondeforming handle and rest curves survive serialization', () => {

	const { scene, rig, bone, points } = fixture( { segments: 12, curveOutZ: .4, rollOut: .2 } );
	const handle = createBone( THREE, 'Handle', boneRestFromPoints( THREE, [ 0, 1, 0 ], [ 0, 2, 0 ], 0, true ) );
	handle.userData.armatureBone.deform = false;
	bone.add( handle );
	const start = points();
	start.forEach( ( value, index ) => near( value, [ 0, 0, 0, 0, .5, 0, 0, 1, 0 ][ index ] ) );
	handle.rotation.z = .8;
	assert.ok( Math.abs( points()[ 3 ] ) > .01 );
	near( bone.rotation.z, 0 );
	const copy = new THREE.ObjectLoader().parse( JSON.parse( JSON.stringify( scene.toJSON() ) ) );
	const saved = copy.getObjectByProperty( 'uuid', rig.uuid ).children[ 0 ];
	assert.deepEqual( saved.userData.armatureBone.bend, bone.userData.armatureBone.bend );
	const a = sampleBendyBone( THREE, saved, .5 ), b = sampleBendyBone( THREE, bone, .5 );
	for ( const key of [ 'point', 'tangent' ] ) a[ key ].forEach( ( value, index ) => near( value, b[ key ][ index ] ) );

} );

test( 'Pose bend offsets are timeline targets and Auto Key records changes', () => {

	const { bone } = fixture();
	const scripts = {};
	const target = availableTargets( bone, scripts ).find( entry => entry.kind === 'boneBend' && entry.property === 'easeIn' );
	const binding = timelineBinding( { object: () => bone }, target );
	assert.equal( binding.read(), 0 );
	binding.write( .6 );
	assert.equal( binding.read(), .6 );
	const previous = bone.userData;
	const next = { ...previous, armatureBendPose: updateBendSettings( previous.armatureBendPose, { easeIn: 1.2 }, true ) };
	assert.deepEqual( autoKeySamples( { scripts }, { type: 'SetValueCommand', attributeName: 'userData', object: bone, oldValue: previous, newValue: next } ),
		[ { target, value: 1.2 } ] );
	assert.equal( bone.userData.armatureBone.bend.easeIn, undefined );

} );

test( 'Logic graph actions drive the skin and can read the evaluated bend', () => {

	const { scene, bone, cloud, points } = fixture();
	const graph = createLogicGraph();
	const bend = addNode( graph, 'logic.setBendyBonePose', 20, 20 );
	Object.assign( bend.values, { target: bone.uuid, channel: 'Curve In X', value: .8 } );
	connectNodes( graph, LOGIC_DOMAIN, { node: 'logic.start', socket: 'then' }, { node: bend.id, socket: 'run' } );
	cloud.userData.logicGraph = graph;
	const runtime = new LogicRuntime( THREE, scene, { on: () => () => {} } );
	runtime.start();
	const state = runtime.value( { owner: cloud }, 'logic.bendyBone', { target: bone.uuid, factor: .5 }, {} );
	assert.equal( state.segments, 8 );
	assert.equal( state.curveInX, .8 );
	near( points()[ 3 ], state.point[ 0 ] );
	runtime.stop();

} );

test( 'Custom handles use absolute position, relative movement, or orientation in the armature', () => {

	const { rig, bone, points } = fixture();
	const ctrl = createBone( THREE, 'Controller', boneRestFromPoints( THREE, [ -.5, -.5, 0 ], [ -.5, .5, 0 ] ) );
	ctrl.userData.armatureBone.deform = false;
	rig.add( ctrl );
	const place = mode => { bone.userData.armatureBone = updateBendHandle( bone, 'startHandle', mode, ctrl ); };
	const midpoint = () => sampleBendyBone( THREE, bone, .5 ).point;
	assert.throws( () => updateBendHandle( bone, 'startHandle', 'tangent', bone ), /different authored bone/ );
	assert.throws( () => updateBendHandle( bone, 'startHandle', 'absolute', createArmature( THREE ).children[ 0 ] ), /same armature/ );
	place( 'absolute' );
	assert.ok( midpoint()[ 0 ] > .08 );
	ctrl.position.x = .5;
	assert.ok( midpoint()[ 0 ] < -.08 );
	ctrl.position.x = -.5;
	place( 'relative' );
	near( midpoint()[ 0 ], 0 );
	ctrl.position.x = 0;
	near( midpoint()[ 0 ], .125 );
	near( points()[ 3 ], .125 );
	rig.position.set( 2, 3, 4 );
	rig.rotation.z = .33;
	rig.scale.set( 1.2, .8, .6 );
	const local = rig.worldToLocal( new THREE.Vector3().fromArray( midpoint() ) );
	near( local.x, .125 );
	place( 'tangent' );
	ctrl.rotateZ( - Math.PI / 2 );
	const first = midpoint();
	ctrl.position.x += 2;
	midpoint().forEach( ( value, index ) => near( value, first[ index ] ) );
	bone.userData.armatureBone = updateBendHandle( bone, 'startHandle', 'tangent', null );
	assert.equal( bendHandles( bone )[ 0 ].bone, null );
	near( rig.worldToLocal( new THREE.Vector3().fromArray( midpoint() ) ).x, 0 );

} );

test( 'Logic can assign and inspect a Bendy Bone handle on scene start', () => {

	const { scene, rig, bone, cloud, points } = fixture();
	const ctrl = createBone( THREE, 'Controller', boneRestFromPoints( THREE, [ 0, 0, 0 ], [ 0, 1, 0 ] ) );
	ctrl.userData.armatureBone.deform = false;
	rig.add( ctrl );
	ctrl.position.x = 1;
	const graph = createLogicGraph();
	const set = addNode( graph, 'logic.setBendyBoneHandle', 50, 50 );
	Object.assign( set.values, { target: bone.uuid, mode: 'Relative', handle: ctrl.uuid } );
	connectNodes( graph, LOGIC_DOMAIN, { node: 'logic.start', socket: 'then' }, { node: set.id, socket: 'run' } );
	cloud.userData.logicGraph = graph;
	const runtime = new LogicRuntime( THREE, scene, { on: () => () => {} } );
	runtime.start();
	assert.deepEqual( runtime.value( { owner: cloud }, 'logic.bendyBoneHandle', { target: bone.uuid, end: 'Start' }, {} ),
		{ bone: ctrl.uuid, mode: 'Relative', found: true } );
	near( points()[ 3 ], .125 );
	runtime.stop();

} );
