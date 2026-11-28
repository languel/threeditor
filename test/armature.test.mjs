import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from '../build/three.module.js';
import { armatureBones, armatureOf, bonePoseOffsets, boneRestFrames, boneRestFromPoints, boneRestTail, createArmature, createBone, findBone, mirroredBoneName } from '../editor/js/rigging/Armature.js';
import { withArmatureDeformation } from '../editor/js/rigging/ArmatureDeformation.js';
import { stageBoneRest } from '../editor/js/rigging/ArmatureRestEditing.js';
import { LogicRuntime } from '../editor/js/nodes/LogicRuntime.js';
import { createLogicGraph, LOGIC_DOMAIN } from '../editor/js/nodes/LogicNodes.js';
import { addNode, connectNodes } from '../editor/js/nodes/NodeGraph.js';
import { mirroredBoneConstraint, mirroredBonePhysics, reflectBoneFrame } from '../editor/js/rigging/ArmatureMirror.js';
import { assignBonesToCollection, removeBoneCollection, setBoneCollection } from '../editor/js/rigging/BoneCollectionTools.js';
import { boneCollectionMembers, boneCollectionTree, boneVisibleInCollections, findBoneCollection } from '../editor/js/rigging/BoneCollections.js';
import { armaturePoseTransforms, capturePoseChannels } from '../editor/js/rigging/ArmaturePoseLibrary.js';

function chain() {

	const rig = createArmature( THREE );
	const root = rig.children[ 0 ];
	const tip = createBone( THREE, 'Tip', boneRestFromPoints( THREE, [ 0, 1, 0 ], [ 0, 2, 0 ], 0, true ) );
	root.add( tip );
	return { rig, root, tip };

}

test( 'Flipped saved poses reflect rig-space motion between bones with different rest rolls', () => {

	const rig = createArmature( THREE );
	const left = createBone( THREE, 'Arm.L', boneRestFromPoints( THREE, [ 1, 0, 0 ], [ 2, 1, .5 ], .4 ) );
	const right = createBone( THREE, 'Arm.R', boneRestFromPoints( THREE, [ -1, 0, 0 ], [ -2, 1, .5 ], -.9 ) );
	rig.add( left, right );
	left.position.add( new THREE.Vector3( .3, -.2, .4 ) );
	left.rotateOnAxis( new THREE.Vector3( .6, 0, .8 ), .7 );
	left.scale.set( 1.1, 1.2, .95 );
	const pose = { bones: capturePoseChannels( THREE, rig, [ left ] ) };
	const mirror = new THREE.Matrix4().makeScale( - 1, 1, 1 );
	const rest = bone => new THREE.Matrix4().makeRotationFromQuaternion( new THREE.Quaternion().fromArray( bone.userData.armatureBone.quaternion ) );
	const motion = ( bone, posed ) => new THREE.Matrix4().makeRotationFromQuaternion( posed ).multiply( rest( bone ).invert() );
	const target = armaturePoseTransforms( THREE, rig, pose, { flipped: true } ).get( right );
	const expected = mirror.clone().multiply( motion( left, left.quaternion ) ).multiply( mirror );
	const actual = motion( right, target.quaternion );
	assert.ok( actual.elements.every( ( number, index ) => Math.abs( number - expected.elements[ index ] ) < 1e-10 ) );
	assert.ok( target.position.distanceTo( new THREE.Vector3( -1.3, -.2, .4 ) ) < 1e-10 );
	assert.deepEqual( target.scale.toArray(), left.scale.toArray() );
	const halfway = armaturePoseTransforms( THREE, rig, pose, { flipped: true, factor: .5, bones: [ right ] } ).get( right );
	assert.ok( halfway.position.distanceTo( right.position.clone().lerp( target.position, .5 ) ) < 1e-10 );
	assert.ok( 1 - Math.abs( halfway.quaternion.dot( right.quaternion.clone().slerp( target.quaternion, .5 ) ) ) < 1e-10 );
	assert.equal( armaturePoseTransforms( THREE, rig, pose, { flipped: true, bones: [ left ] } ).size, 0 );

} );

test( 'Saved poses replay across rigs by name and Logic respects bone collections and Rapier ownership', () => {

	const { rig: source, root: from, tip: sourceTip } = chain();
	const { rig, root, tip } = chain();
	const scene = new THREE.Scene();
	scene.add( source, rig );
	from.position.x = 4;
	sourceTip.position.z = 2;
	const pose = { id: 'pose:example', name: 'Reach', bones: capturePoseChannels( THREE, source, [ from, sourceTip ] ) };
	source.userData.armature.poses = [ pose ];
	rig.userData.armature.collections = [ { id: 'controls', name: 'Controls', bones: [ root.uuid, tip.uuid ] } ];
	tip.userData.armaturePhysics = { mode: 'dynamic' };
	const graph = createLogicGraph();
	const apply = addNode( graph, 'logic.applyArmaturePose', 0, 0 );
	Object.assign( apply.values, { source: source.uuid, name: pose.id, factor: .5, collection: 'Controls' } );
	connectNodes( graph, LOGIC_DOMAIN, { node: 'logic.start', socket: 'then' }, { node: apply.id, socket: 'run' } );
	rig.userData.logicGraph = graph;
	const runtime = new LogicRuntime( THREE, scene, { on: () => () => {} } );
	runtime.start();
	assert.equal( root.position.x, 2 );
	assert.equal( tip.position.z, 0 );
	assert.deepEqual( runtime.value( { owner: rig }, 'logic.armaturePoseAsset', { armature: source.uuid, name: 'Reach' }, {} ), { found: true, count: 2 } );
	runtime.stop();
	from.name = 'Root renamed';
	assert.ok( armaturePoseTransforms( THREE, source, pose ).has( from ) );

} );

test( 'Bone collections inherit eye visibility and preserve overlapping memberships through solo, undo, and serialization', () => {

	const { rig, root, tip } = chain();
	const scene = new THREE.Scene();
	const prop = new THREE.Object3D();
	const unassigned = root.clone( false );
	scene.add( rig );
	rig.add( unassigned );
	tip.add( prop );
	const history = [];
	const editor = {
		strings: { getKey: key => key },
		signals: { objectChanged: { dispatch() {} } },
		streams: { playing: false },
		objectByUuid: id => scene.getObjectByProperty( 'uuid', id ),
		execute( command ) { history.push( command ); command.execute(); }
	};
	const body = setBoneCollection( editor, rig, null, { name: 'Body' } );
	const fingers = setBoneCollection( editor, rig, null, { name: 'Fingers', parent: body.id } );
	const controls = setBoneCollection( editor, rig, null, { name: 'Controls' } );
	assignBonesToCollection( editor, rig, body.id, [ root, tip ] );
	assignBonesToCollection( editor, rig, fingers.id, [ tip ] );
	assignBonesToCollection( editor, rig, controls.id, [ tip ] );
	assert.deepEqual( boneCollectionMembers( rig, findBoneCollection( rig, 'Body' ), true ), [ root, tip ] );
	assert.throws( () => setBoneCollection( editor, rig, body.id, { parent: fingers.id } ), /children/ );
	assert.throws( () => setBoneCollection( editor, rig, body.id, { name: 'Controls' } ), /unique/ );
	setBoneCollection( editor, rig, body.id, { visible: false } );
	assert.deepEqual( [ root, tip, unassigned, prop ].map( boneVisibleInCollections ), [ false, true, true, true ] );
	setBoneCollection( editor, rig, fingers.id, { solo: true } );
	assert.deepEqual( [ root, tip, unassigned, prop ].map( boneVisibleInCollections ), [ false, true, false, true ] );
	history.pop().undo();
	assert.equal( boneVisibleInCollections( unassigned ), true );
	assignBonesToCollection( editor, rig, fingers.id, [ tip ], 'move' );
	assert.equal( boneVisibleInCollections( tip ), false );
	history.pop().undo();
	assert.equal( boneVisibleInCollections( tip ), true );
	removeBoneCollection( editor, rig, body.id );
	assert.deepEqual( boneCollectionTree( rig ).map( ( { collection, depth } ) => [ collection.name, depth ] ), [ [ 'Fingers', 0 ], [ 'Controls', 0 ] ] );
	history.pop().undo();
	setBoneCollection( editor, rig, controls.id, { direction: 'up' } );
	const copy = new THREE.ObjectLoader().parse( JSON.parse( JSON.stringify( scene.toJSON() ) ) );
	const saved = copy.getObjectByProperty( 'uuid', rig.uuid );
	assert.deepEqual( boneCollectionTree( saved ).map( ( { collection, depth } ) => [ collection.name, depth ] ),
		[ [ 'Controls', 0 ], [ 'Body', 0 ], [ 'Fingers', 1 ] ] );
	assert.equal( findBoneCollection( saved, 'Fingers' ).id, fingers.id );
	assert.equal( boneVisibleInCollections( findBone( saved, tip.uuid ) ), true );

} );

test( 'A Logic graph can drive a hidden bone by its collection index', () => {

	const { rig, root, tip } = chain();
	const scene = new THREE.Scene();
	scene.add( rig );
	rig.userData.armature.collections = [
		{ id: 'rig', name: 'Rig Controls', parent: null, visible: false, bones: [ root.uuid ] },
		{ id: 'fingers', name: 'Fingers', parent: 'rig', bones: [ root.uuid, tip.uuid ] }
	];
	const graph = createLogicGraph();
	const collection = addNode( graph, 'logic.boneCollection', 0, 0 );
	Object.assign( collection.values, { name: 'rig', index: 1 } );
	const pose = addNode( graph, 'logic.setBonePose', 200, 0 );
	pose.values.rotation = [ 0, 0, 35 ];
	connectNodes( graph, LOGIC_DOMAIN, { node: 'logic.start', socket: 'then' }, { node: pose.id, socket: 'run' } );
	connectNodes( graph, LOGIC_DOMAIN, { node: collection.id, socket: 'object' }, { node: pose.id, socket: 'target' } );
	rig.userData.logicGraph = graph;
	const runtime = new LogicRuntime( THREE, scene, { on: () => () => {} } );
	runtime.start();
	assert.equal( boneVisibleInCollections( tip ), false );
	assert.ok( Math.abs( tip.rotation.z - THREE.MathUtils.degToRad( 35 ) ) < 1e-7 );
	const inputs = { armature: rig.uuid, name: 'Rig Controls', index: 1 };
	assert.deepEqual( runtime.value( { owner: rig }, 'logic.boneCollection', { ...inputs, includeChildren: true }, {} ),
		{ object: tip.uuid, count: 2, found: true, collectionFound: true } );
	assert.deepEqual( runtime.value( { owner: rig }, 'logic.boneCollection', { ...inputs, includeChildren: false }, {} ),
		{ object: '#missing-bone', count: 1, found: false, collectionFound: true } );
	runtime.stop();

} );

test( 'Side names retain the subdivision suffix and preserve the naming convention', () => {

	for ( const [ left, right ] of [
		[ 'Arm.L', 'Arm.R' ], [ 'Wrist.L.001', 'Wrist.R.001' ], [ 'LeftHand', 'RightHand' ],
		[ 'FlapLeft', 'FlapRight' ], [ 'FlapLeft.003', 'FlapRight.003' ], [ 'l-foot', 'r-foot' ], [ 'foot LEFT', 'foot RIGHT' ]
	] ) {

		assert.deepEqual( mirroredBoneName( left ), { side: 'l', name: right } );
		assert.deepEqual( mirroredBoneName( right ), { side: 'r', name: left } );

	}
	assert.equal( mirroredBoneName( 'Spine.003' ), null );

} );

test( 'Mirroring reflects the bone frame, signed limits and cardinal world-space offsets', () => {

	const { rig, root } = chain();
	root.userData.armatureBone = boneRestFromPoints( THREE, [ .6, 0, .3 ], [ 1, .7, .6 ], .4 );
	const frame = boneRestFrames( THREE, rig ).get( root );
	const mirrored = reflectBoneFrame( THREE, frame );
	const axis = new THREE.Vector3( 0, 1, 0 ).applyQuaternion( mirrored.quaternion );
	assert.ok( axis.distanceTo( mirrored.tail.clone().sub( mirrored.head ).normalize() ) < 1e-9 );
	assert.deepEqual( mirrored.head.toArray(), [ -.6, 0, .3 ] );
	assert.equal( mirroredBonePhysics( { mode: 'dynamic', joint: 'hinge', axis: 'Z', min: -20, max: 85 } ).min, -85 );
	assert.equal( mirroredBonePhysics( { mode: 'dynamic', joint: 'hinge', axis: 'X', min: -20, max: 85 } ).min, -20 );
	const worldReflection = new THREE.Matrix4().makeScale( -1, 1, 1 ).setPosition( 6, 0, 0 );
	const next = mirroredBoneConstraint( {
		id: 'limit', name: 'World box', type: 'limitLocation', ownerSpace: 'world', min: [ 4, null, 0 ], max: [ 5, null, 2 ]
	}, worldReflection, '', 'opposite' );
	assert.deepEqual( next.min, [ 1, null, 0 ] );
	assert.deepEqual( next.max, [ 2, null, 2 ] );

} );

test( 'A mirrored edit keeps the shared head on the center plane and mirrors a paired roll', () => {

	const rig = createArmature( THREE );
	const root = rig.children[ 0 ];
	const makeArm = ( name, x ) => createBone( THREE, name, boneRestFromPoints( THREE, [ 0, 1, 0 ], [ x, 1.4, 0 ], 0, true ) );
	const left = makeArm( 'Arm.L', .8 ), right = makeArm( 'Arm.R', -.8 );
	root.add( left, right );
	const result = stageBoneRest( THREE, rig, new Map( [
		[ left, { head: new THREE.Vector3( .4, 1.1, 0 ), tail: new THREE.Vector3( 1.2, 1.5, 0 ), roll: .3 } ]
	] ), true );
	for ( const [ bone, rest ] of result ) bone.userData.armatureBone = rest;
	const frames = boneRestFrames( THREE, rig );
	assert.ok( frames.get( root ).tail.distanceTo( new THREE.Vector3( 0, 1.1, 0 ) ) < 1e-9 );
	assert.ok( frames.get( right ).tail.distanceTo( new THREE.Vector3( -1.2, 1.5, 0 ) ) < 1e-9 );
	assert.equal( right.userData.armatureBone.roll, -.3 );

} );

function bind( rig, object, influences ) {

	rig.updateWorldMatrix( true, false );
	object.updateWorldMatrix( true, false );
	const objectToRig = rig.matrixWorld.clone().invert().multiply( object.matrixWorld ).toArray();
	object.userData.armatureBinding = { rig: rig.uuid, objectToRig, influences };

}

function vertex( object, index ) {

	return new THREE.Vector3().fromBufferAttribute( object.geometry.attributes.position, index );

}

test( 'Native bone parenting, endpoints, rest state and pose survive scene serialization', () => {

	const { rig, root, tip } = chain();
	const lamp = new THREE.PointLight();
	lamp.position.y = 1;
	tip.add( lamp );
	root.rotation.z = Math.PI / 2;
	const scene = new THREE.Scene();
	scene.add( rig );
	scene.updateMatrixWorld( true );
	const copy = new THREE.ObjectLoader().parse( JSON.parse( JSON.stringify( scene.toJSON() ) ) );
	const savedRig = copy.getObjectByProperty( 'uuid', rig.uuid );
	const savedTip = findBone( savedRig, tip.uuid );
	assert.equal( savedTip.parent.uuid, root.uuid );
	assert.equal( armatureOf( savedTip ), savedRig );
	assert.deepEqual( armatureBones( savedRig ).map( bone => bone.isBone ), [ true, true ] );
	assert.deepEqual( boneRestTail( THREE, savedTip.userData.armatureBone ), [ 0, 2, 0 ] );
	assert.ok( savedTip.children[ 0 ].getWorldPosition( new THREE.Vector3() ).distanceTo( new THREE.Vector3( - 2, 0, 0 ) ) < 1e-7 );

} );

test( 'Mesh, pencil-style triangle buffers and curves share a weighted pose without altering editable geometry', () => {

	const { rig, tip } = chain();
	const scene = new THREE.Scene();
	rig.position.set( 3, 1, - 4 );
	scene.add( rig );
	const mesh = new THREE.Mesh( new THREE.BufferGeometry().setAttribute( 'position', new THREE.Float32BufferAttribute( [
		0, .2, 0, 0, 1.8, 0, .1, 1.8, 0
	], 3 ) ) );
	mesh.geometry.computeVertexNormals();
	const pencil = new THREE.Mesh( mesh.geometry, new THREE.MeshBasicMaterial() );
	pencil.userData.pencilStroke = true;
	const line = new THREE.Line( mesh.geometry, new THREE.LineBasicMaterial() );
	const objects = [ mesh, pencil, line ];
	for ( const object of objects ) {

		object.position.copy( rig.position );
		scene.add( object );
		bind( rig, object, 2 );

	}
	const original = mesh.geometry;
	tip.rotation.z = Math.PI / 2;
	const scratch = withArmatureDeformation( THREE, scene, () => {

		assert.ok( objects.every( object => object.geometry !== original ) );
		assert.ok( objects.every( object => vertex( object, 0 ).distanceTo( new THREE.Vector3( 0, .2, 0 ) ) < .004 ) );
		assert.ok( objects.every( object => vertex( object, 1 ).distanceTo( new THREE.Vector3( - .8, 1, 0 ) ) < .004 ) );
		return mesh.geometry;

	} );
	assert.ok( objects.every( object => object.geometry === original ) );
	assert.ok( vertex( mesh, 1 ).distanceTo( new THREE.Vector3( 0, 1.8, 0 ) ) < 1e-7 );
	assert.throws( () => withArmatureDeformation( THREE, scene, () => {

		assert.equal( mesh.geometry, scratch );
		throw new Error( 'draw failed' );

	} ), /draw failed/ );
	assert.equal( mesh.geometry, original );
	withArmatureDeformation( THREE, scene, () => assert.equal( mesh.geometry, original ), mesh );

	scene.remove( rig );
	withArmatureDeformation( THREE, scene, () => assert.equal( mesh.geometry, original ) );

} );

test( 'Armature Bone passes a typed target and does not turn the host when a bone is missing', () => {

	const { rig, tip } = chain();
	const scene = new THREE.Scene();
	scene.add( rig );
	const graph = createLogicGraph();
	const target = addNode( graph, 'logic.bone', 0, 0 );
	const rotate = addNode( graph, 'logic.rotate', 4, 0 );
	target.values.name = 'Tip';
	rotate.values.z = 90;
	function link( from, out, to, input ) {

		connectNodes( graph, LOGIC_DOMAIN, { node: from, socket: out }, { node: to, socket: input } );

	}
	link( 'logic.start', 'then', rotate.id, 'run' );
	link( target.id, 'object', rotate.id, 'target' );
	rig.userData.logicGraph = graph;
	const streams = { on: () => () => {} };
	const runtime = new LogicRuntime( THREE, scene, streams );
	runtime.start();
	assert.ok( Math.abs( tip.rotation.z - Math.PI / 2 ) < 1e-7 );
	runtime.stop();

	target.values.name = 'Missing';
	tip.rotation.z = 0;
	const missing = new LogicRuntime( THREE, scene, streams );
	missing.start();
	assert.equal( rig.rotation.z, 0 );
	assert.equal( tip.rotation.z, 0 );
	missing.stop();

} );

test( 'Editing a shared head moves the entire joint without shifting other rest endpoints', () => {

	const { rig, root, tip } = chain();
	const branch = createBone( THREE, 'Branch', boneRestFromPoints( THREE, [ 0, 1, 0 ], [ 1, 2, 0 ], .37, true ) );
	const offset = createBone( THREE, 'Offset', boneRestFromPoints( THREE, [ 0, 2, 1 ], [ 0, 3, 1 ] ) );
	root.add( branch, offset );
	root.rotation.z = Math.PI / 2;
	const before = boneRestFrames( THREE, rig );
	const joint = new THREE.Vector3( .5, 1.2, 0 );
	const changes = stageBoneRest( THREE, rig, new Map( [ [ tip, { head: joint } ], [ root, { roll: .3 } ] ] ) );
	assert.ok( root.userData.armatureBone.length === 1 );
	assert.throws( () => stageBoneRest( THREE, rig, new Map( [ [ tip, { head: before.get( tip ).tail } ] ] ) ), /different head and tail/ );
	for ( const [ bone, rest ] of changes ) bone.userData.armatureBone = rest;
	const after = boneRestFrames( THREE, rig );

	assert.ok( after.get( root ).tail.distanceTo( joint ) < 1e-7 );
	assert.equal( root.userData.armatureBone.roll, .3 );
	for ( const bone of [ tip, branch ] ) {

		assert.ok( bone.userData.armatureBone.connected );
		assert.ok( after.get( bone ).head.distanceTo( joint ) < 1e-7 );
		assert.ok( after.get( bone ).tail.distanceTo( before.get( bone ).tail ) < 1e-7 );

	}
	assert.ok( after.get( offset ).head.distanceTo( before.get( offset ).head ) < 1e-7 );
	assert.ok( after.get( offset ).tail.distanceTo( before.get( offset ).tail ) < 1e-7 );
	assert.equal( root.rotation.z, Math.PI / 2 );

} );

test( 'Set Bone Pose writes offsets in the bone rest frame and Bone Pose reads them in degrees', () => {

	const { rig, root } = chain();
	root.userData.armatureBone = boneRestFromPoints( THREE, [ 0, 0, 0 ], [ 1, 0, 0 ] );
	const scene = new THREE.Scene();
	scene.add( rig );
	const graph = createLogicGraph();
	const bone = addNode( graph, 'logic.bone', 0, 0 );
	const set = addNode( graph, 'logic.setBonePose', 0, 0 );
	const read = addNode( graph, 'logic.bonePose', 0, 0 );
	const move = addNode( graph, 'logic.setPositionVector', 0, 0 );
	set.values.location = [ 0, 2, 0 ];
	set.values.rotation = [ 0, 0, 60 ];
	function link( from, out, to, input ) {

		connectNodes( graph, LOGIC_DOMAIN, { node: from, socket: out }, { node: to, socket: input } );

	}
	link( 'logic.start', 'then', set.id, 'run' );
	link( bone.id, 'object', set.id, 'target' );
	link( bone.id, 'object', read.id, 'target' );
	link( set.id, 'then', move.id, 'run' );
	link( read.id, 'rotation', move.id, 'vector' );
	rig.userData.logicGraph = graph;
	const runtime = new LogicRuntime( THREE, scene, { on: () => () => {} } );
	runtime.start();
	assert.ok( root.position.distanceTo( new THREE.Vector3( 2, 0, 0 ) ) < 1e-7 );
	assert.ok( Math.abs( bonePoseOffsets( THREE, root ).location[ 1 ] - 2 ) < 1e-7 );
	assert.ok( Math.abs( rig.position.z - 60 ) < 1e-7 );
	runtime.stop();

} );
