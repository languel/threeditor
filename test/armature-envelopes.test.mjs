import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from '../build/three.module.js';
import { createArmature, createBone, boneRestFromPoints } from '../editor/js/rigging/Armature.js';
import { boneRestWithDeform, sampleBoneEnvelope, splitBoneEnvelope } from '../editor/js/rigging/BoneEnvelopes.js';
import { armatureVertexWeights, createArmatureBinding, weightsForVertexEdits, withArmatureDeformation } from '../editor/js/rigging/ArmatureDeformation.js';
import { createLogicGraph, LOGIC_DOMAIN } from '../editor/js/nodes/LogicNodes.js';
import { LogicRuntime } from '../editor/js/nodes/LogicRuntime.js';
import { addNode, connectNodes } from '../editor/js/nodes/NodeGraph.js';

const set = ( bone, patch ) => { bone.userData.armatureBone = boneRestWithDeform( bone.userData.armatureBone, patch ); };
const envelope = { headRadius: .4, tailRadius: .2, distance: .4, weight: 1 };

function meshGeometry() {

	return new THREE.BufferGeometry().setAttribute( 'position', new THREE.Float32BufferAttribute( [ 0, .5, 0, 2, .5, 0 ], 3 ) );

}

test( 'Bone envelopes taper, use spherical ends, and apply quadratic falloff', () => {

	const bone = createArmature( THREE ).children[ 0 ];
	set( bone, envelope );
	const rest = bone.userData.armatureBone;
	const sample = ( x, y ) => sampleBoneEnvelope( rest, new THREE.Vector3( x, y, 0 ) );
	assert.equal( sample( .25, .5 ), 1 );
	assert.ok( Math.abs( sample( .5, .5 ) - .75 ) < 1e-12 );
	assert.ok( Math.abs( sample( 0, -.6 ) - .75 ) < 1e-12 );
	assert.equal( sample( 0, -.81 ), 0 );
	assert.equal( sample( 0, 1.61 ), 0 );
	assert.equal( splitBoneEnvelope( rest, 0, .5 ).tailRadius, splitBoneEnvelope( rest, .5, 1 ).headRadius );
	assert.equal( boneRestWithDeform( rest, envelope ), rest );
	assert.throws( () => boneRestWithDeform( rest, { tailRadius: - 1 } ), /nonnegative/ );

} );

test( 'Live envelopes leave unweighted geometry alone and control bones preserve children and painted influences', () => {

	const scene = new THREE.Scene();
	const rig = createArmature( THREE );
	const root = rig.children[ 0 ];
	const other = createBone( THREE, 'Other', boneRestFromPoints( THREE, [ 0, 0, 0 ], [ 0, 1, 0 ] ) );
	rig.add( other );
	const attachment = new THREE.Object3D();
	root.add( attachment );
	scene.add( rig );
	set( root, { ...envelope, weight: .25 } );
	set( other, { ...envelope, weight: .75 } );
	for ( const ObjectType of [ THREE.Mesh, THREE.Line, THREE.Points ] ) {

		const object = new ObjectType( meshGeometry() );
		scene.add( object );
		object.userData.armatureBinding = createArmatureBinding( THREE, object, rig, 2, 'envelope' );
		const weights = index => armatureVertexWeights( THREE, scene, object ).at( index );
		assert.deepEqual( weights( 0 ), { [ root.uuid ]: .25, [ other.uuid ]: .75 } );
		assert.deepEqual( weights( 1 ), {} );
		root.position.x = 1;
		other.position.x = 3;
		withArmatureDeformation( THREE, scene, () => {

			assert.equal( object.geometry.attributes.position.getX( 0 ), 2.5 );
			assert.equal( object.geometry.attributes.position.getX( 1 ), 2 );

		} );
		assert.equal( object.geometry.attributes.position.getX( 0 ), 0 );
		const binding = object.userData.armatureBinding;
		const painted = weightsForVertexEdits( THREE, scene, object, root.uuid, [ 1 ], 1 );
		object.userData.armatureBinding = { ...binding, weightSamples: painted };
		assert.deepEqual( weights( 1 ), { [ root.uuid ]: 1 } );
		set( root, { enabled: false } );
		assert.deepEqual( weights( 0 ), { [ other.uuid ]: 1 } );
		assert.deepEqual( weights( 1 ), {} );
		assert.equal( attachment.getWorldPosition( new THREE.Vector3() ).x, 1 );
		set( root, { enabled: true } );
		assert.deepEqual( weights( 1 ), { [ root.uuid ]: 1 } );
		const erased = weightsForVertexEdits( THREE, scene, object, root.uuid, [ 1 ], 0 );
		object.userData.armatureBinding = { ...binding, weightSamples: erased };
		assert.deepEqual( weights( 1 ), {} );
		scene.remove( object );

	}

} );

test( 'Logic attaches an envelope binding and samples an evaluated bone in world space', () => {

	const scene = new THREE.Scene(), rig = createArmature( THREE );
	rig.scale.setScalar( 2 );
	rig.position.x = 2;
	const bone = rig.children[ 0 ];
	set( bone, envelope );
	const host = new THREE.Points( meshGeometry() );
	scene.add( rig, host );
	const graph = createLogicGraph();
	const bind = addNode( graph, 'logic.bindArmature', 80, 20 );
	Object.assign( bind.values, { armature: rig.uuid, mode: 'Bone Envelopes', influences: 1 } );
	connectNodes( graph, LOGIC_DOMAIN, { node: 'logic.start', socket: 'then' }, { node: bind.id, socket: 'run' } );
	host.userData.logicGraph = graph;
	const runtime = new LogicRuntime( THREE, scene, { on: () => () => {} } );
	runtime.start();
	const instance = { owner: host };
	assert.deepEqual( runtime.value( instance, 'logic.armatureBinding', {}, {} ), { armature: rig.uuid, bound: true, influences: 1, envelopes: true } );
	const at = () => runtime.value( instance, 'logic.boneEnvelope', { target: bone.uuid, point: [ 3, 1, 0 ] }, {} );
	assert.ok( Math.abs( at().influence - .75 ) < 1e-12 );
	runtime.objectAction( instance, { type: 'logic.setBoneDeform' }, { target: bone.uuid, channel: 'Deform', enabled: false } );
	assert.equal( at().influence, 0 );
	assert.equal( at().enabled, false );
	runtime.stop();

} );
