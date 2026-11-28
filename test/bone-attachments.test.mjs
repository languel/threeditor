import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from '../build/three.module.js';
import { createArmature } from '../editor/js/rigging/Armature.js';
import { attachObjectToBone, boneAttachment } from '../editor/js/rigging/BoneAttachments.js';
import { withArmaturePose } from '../editor/js/rigging/ArmaturePose.js?v=bone-attachments';
import { createLogicGraph, LOGIC_DOMAIN } from '../editor/js/nodes/LogicNodes.js';
import { LogicRuntime } from '../editor/js/nodes/LogicRuntime.js';
import { addNode, connectNodes } from '../editor/js/nodes/NodeGraph.js';

function fixture() {

	const scene = new THREE.Scene(), rig = createArmature( THREE );
	const bone = rig.children[ 0 ];
	const group = new THREE.Group();
	const lamp = new THREE.PointLight();
	const camera = new THREE.PerspectiveCamera();
	const guide = new THREE.Line().translateY( 1 );
	group.add( lamp, camera, guide );
	group.position.set( 2, 3, - 1 );
	scene.add( rig, group );
	return { scene, rig, bone, group, lamp, camera, guide };

}

const world = ( scene, object ) => withArmaturePose( THREE, scene, () => object.getWorldPosition( new THREE.Vector3() ).toArray() );

test( 'Bone attachments preserve evaluated transforms when catching and releasing a group', () => {

	const { scene, rig, bone, group, lamp, camera, guide } = fixture();
	const control = new THREE.Object3D();
	control.position.x = 4;
	scene.add( control );
	bone.userData.armatureConstraints = [ { id: 'follow', name: 'Follow', type: 'copyLocation', target: control.uuid, targetSpace: 'world', ownerSpace: 'world' } ];
	assert.deepEqual( world( scene, bone ), [ 4, 0, 0 ] );
	const previous = world( scene, group );
	attachObjectToBone( THREE, scene, group, bone );
	assert.deepEqual( world( scene, group ), previous );
	assert.deepEqual( boneAttachment( group ), { bone, rig, direct: true } );
	for ( const child of [ lamp, camera, guide ] ) assert.deepEqual( boneAttachment( child ), { bone, rig, direct: false } );
	control.position.x = 6;
	assert.deepEqual( world( scene, group ), [ 4, 3, - 1 ] );
	const released = world( scene, group );
	attachObjectToBone( THREE, scene, group, null );
	assert.equal( group.parent, scene );
	assert.deepEqual( world( scene, group ), released );
	assert.equal( boneAttachment( camera ), undefined );

} );

test( 'Dependency and shear failures preserve the hierarchy, child order, and transforms', () => {

	const { scene, rig, bone, group, lamp } = fixture();
	const children = scene.children.slice();
	bone.userData.armatureIK = { target: lamp.uuid, chainLength: 1 };
	let removals = 0;
	group.addEventListener( 'removed', () => removals ++ );
	assert.throws( () => attachObjectToBone( THREE, scene, group, bone, false ), /invalidate an IK target/ );
	assert.deepEqual( scene.children, children );
	assert.equal( group.parent, scene );
	assert.equal( removals, 0 );
	delete bone.userData.armatureIK;
	bone.userData.armatureConstraints = [ { id: 'track', name: 'Track', type: 'copyLocation', target: lamp.uuid } ];
	assert.throws( () => attachObjectToBone( THREE, scene, group, bone, false ), /constraint cycle/ );
	assert.equal( group.parent, scene );
	delete bone.userData.armatureConstraints;
	rig.scale.x = 2;
	group.rotateZ( .4 );
	const initial = group.position.toArray();
	assert.throws( () => attachObjectToBone( THREE, scene, group, bone ), /shear/ );
	assert.deepEqual( group.position.toArray(), initial );
	assert.deepEqual( scene.children, children );
	assert.equal( removals, 0 );

} );

test( 'Logic events attach and release a host, and read its bone relationship', () => {

	const { scene, rig, bone, group, lamp } = fixture();
	const graph = createLogicGraph();
	const attach = addNode( graph, 'logic.attachToBone', 50, 20 );
	const detach = addNode( graph, 'logic.detachFromBone', 50, 100 );
	const receive = addNode( graph, 'logic.receive', 0, 100 );
	attach.values.bone = bone.uuid;
	receive.values.name = 'release';
	connectNodes( graph, LOGIC_DOMAIN, { node: 'logic.start', socket: 'then' }, { node: attach.id, socket: 'run' } );
	connectNodes( graph, LOGIC_DOMAIN, { node: receive.id, socket: 'then' }, { node: detach.id, socket: 'run' } );
	group.userData.logicGraph = graph;
	const listeners = new Map();
	const streams = { on: ( name, callback ) => { listeners.set( name, callback ); return () => listeners.delete( name ); } };
	const runtime = new LogicRuntime( THREE, scene, streams );
	runtime.start();
	const read = () => runtime.value( { owner: lamp }, 'logic.boneAttachment', {}, {} );
	assert.deepEqual( read(), { bone: bone.uuid, armature: rig.uuid, found: true, direct: false } );
	bone.position.x = 3;
	const released = world( scene, lamp );
	listeners.get( '*' )( {}, { name: 'release', detail: {} } );
	runtime.tick( 1, 1 / 60 );
	assert.deepEqual( world( scene, lamp ), released );
	assert.equal( read().found, false );
	assert.equal( group.parent, scene );
	runtime.stop();

} );
