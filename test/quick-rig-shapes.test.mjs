import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from '../build/three.module.js';
import { vertexPoseAt, withVertexPoseKey } from '../editor/js/animation/VertexPoseKeys.js';
import { fitQuickRig } from '../editor/js/rigging/QuickRig.js';
import { createArmatureBinding, withArmatureDeformation } from '../editor/js/rigging/ArmatureDeformation.js';

test( 'quick rigs follow translated geometry inside a transformed parent and expose independent IK controls', () => {

	const mesh = new THREE.Mesh( new THREE.BoxGeometry( 4, 2, 1 ).translate( 3, 2, -1 ) );
	const parent = new THREE.Group();
	parent.position.set( 4, 3, 2 );
	mesh.scale.set( 2, .5, 2 );
	mesh.rotation.z = .4;
	parent.add( mesh );
	const rig = fitQuickRig( THREE, mesh, 'humanoid' );
	parent.add( rig );
	const left = rig.getObjectByName( 'Hand IK.L' ), right = rig.getObjectByName( 'Hand IK.R' );
	assert.equal( left.userData.armatureBone.deform, false );
	assert.equal( rig.getObjectByName( 'Forearm.L' ).userData.armatureIK.target, left.uuid );
	assert.equal( rig.userData.armature.collections[ 0 ].bones.length, 4 );
	assert.ok( Math.abs( left.position.x + right.position.x ) < 1e-6 );
	const center = mesh.localToWorld( new THREE.Vector3( 3, 2, -1 ) );
	assert.ok( rig.getWorldPosition( new THREE.Vector3() ).distanceTo( center ) < 1e-6 );
	const chain = fitQuickRig( THREE, mesh, 'chain' );
	assert.equal( chain.getObjectsByProperty( 'isBone', true ).length, 4 );
	assert.equal( chain.children[ 0 ].position.x, -2 );

} );

for ( const relative of [ true, false ] ) test( 'bone rotation follows changing shape weights with relative=' + relative, () => {

	const scene = new THREE.Scene();
	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute( 'position', new THREE.Float32BufferAttribute( [ 0, 0, 0, 1, 0, 0, 4, 0, 0 ], 3 ) );
	const mesh = new THREE.Mesh( geometry );
	const rig = fitQuickRig( THREE, mesh, 'chain' );
	scene.add( rig, mesh );
	const base = geometry.attributes.position;
	const target = base.clone();
	for ( let i = 0; i < base.count; i ++ ) target.setXYZ( i, relative ? 0 : base.getX( i ), 1, 0 );
	geometry.morphAttributes.position = [ target ];
	geometry.morphTargetsRelative = relative;
	mesh.updateMorphTargets();
	mesh.userData.armatureBinding = createArmatureBinding( THREE, mesh, rig, 1 );
	const root = rig.children[ 0 ];
	root.rotateOnWorldAxis( new THREE.Vector3( 0, 0, 1 ), Math.PI / 2 );
	for ( const weight of [ 0, .25, 1 ] ) {

		mesh.morphTargetInfluences[ 0 ] = weight;
		withArmatureDeformation( THREE, scene, () => {

			const point = mesh.getVertexPosition( 1, new THREE.Vector3() );
			assert.ok( point.distanceTo( new THREE.Vector3( -weight, 1, 0 ) ) < 1e-5 );

		} );
		assert.equal( mesh.geometry, geometry );
		assert.equal( base.getX( 1 ), 1 );

	}

} );

test( 'inserting an intermediate vertex pose crossfades snapshots and retains the earlier keys', () => {

	const scene = new THREE.Scene(), mesh = new THREE.Mesh();
	for ( const [ index, time ] of [ 0, 1, .5 ].entries() ) {

		scene.userData.timeline = withVertexPoseKey( scene, mesh, time, index, 'Pose ' + index, THREE.MathUtils.generateUUID );

	}
	const sample = at => vertexPoseAt( scene, mesh, at ).map( track => track.weight );
	assert.deepEqual( sample( 0 ), [ 1, 0, 0 ] );
	assert.deepEqual( sample( .25 ), [ .5, 0, .5 ] );
	assert.deepEqual( sample( .5 ), [ 0, 0, 1 ] );
	assert.deepEqual( sample( .75 ), [ 0, .5, .5 ] );
	assert.deepEqual( sample( 1 ), [ 0, 1, 0 ] );

} );
