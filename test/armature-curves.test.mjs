import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from '../build/three.module.js';
import { createArmature, createBone, boneRestFromPoints } from '../editor/js/rigging/Armature.js';
import { withArmatureDeformation } from '../editor/js/rigging/ArmatureDeformation.js';
import { sampleArmatureCurves } from '../editor/js/nodes/ArmatureCurves.js';
import { createGeometryGraph, GEOMETRY_DOMAIN, GEOMETRY_MODIFIER, remapGeometryObjects } from '../editor/js/nodes/GeometryNodes.js';
import { GeometrySimulation } from '../editor/js/nodes/GeometrySimulation.js';
import { NodeComponentRuntime } from '../editor/js/nodes/NodeComponents.js';
import { addNode, connectNodes } from '../editor/js/nodes/NodeGraph.js';
import { releaseSceneGeometry } from '../editor/js/nodes/SceneGeometryNodes.js';

function graphFor( source, simulate = false ) {

	const graph = createGeometryGraph( ! simulate );
	const output = graph.nodes.find( node => node.type === 'geometry.output' ).id;
	function link( scope, domain, from, out, to, input ) {

		connectNodes( scope, domain, { node: from, socket: out }, { node: to, socket: input } );

	}
	const sim = simulate && addNode( graph, 'geometry.simulation', 120, 0, GEOMETRY_DOMAIN );
	if ( sim ) {

		link( graph, GEOMETRY_DOMAIN, 'geometry.input', 'geometry', sim.id, 'geometry' );
		link( graph, GEOMETRY_DOMAIN, sim.id, 'geometry', output, 'geometry' );

	}
	const scope = sim ? sim.body : graph;
	const domain = sim ? GEOMETRY_DOMAIN.nodes.get( sim.type ).bodyDomain() : GEOMETRY_DOMAIN;
	const rig = addNode( scope, 'geometry.armatureCurves', 0, 0 );
	rig.values.source = source;
	const profile = addNode( scope, 'curve.circle', 0, 120 );
	Object.assign( profile.values, { radius: .04, resolution: 8 } );
	const mesh = addNode( scope, 'curve.mesh', 220, 0 );
	link( scope, domain, rig.id, 'curve', mesh.id, 'curve' );
	link( scope, domain, profile.id, 'curve', mesh.id, 'profile' );
	link( scope, domain, mesh.id, 'geometry', sim ? 'geometry.simulation.output' : output, 'geometry' );
	return { graph, rig };

}

test( 'Armature paths are in host coordinates and filter nested collections and bone selection', () => {

	const scene = new THREE.Scene(), rig = createArmature( THREE );
	const root = rig.children[ 0 ];
	const tip = createBone( THREE, 'Tip', boneRestFromPoints( THREE, [ 0, 1, 0 ], [ 0, 2, 0 ], 0, true ) );
	root.add( tip );
	rig.userData.armature.collections = [ { id: 'a', name: 'Root section', bones: [ root.uuid ] }, { id: 'b', name: 'Tip section', parent: 'a', bones: [ tip.uuid ] } ];
	const host = new THREE.Object3D();
	host.position.x = 1;
	host.scale.setScalar( 2 );
	rig.position.x = 3;
	scene.add( rig, host );
	assert.deepEqual( sampleArmatureCurves( THREE, scene, host, { source: rig.uuid, collection: 'Root section', rest: true } ).map( c => c.points ),
		[ [ [ 1, 0, 0 ], [ 1, .5, 0 ] ], [ [ 1, .5, 0 ], [ 1, 1, 0 ] ] ] );
	assert.deepEqual( sampleArmatureCurves( THREE, scene, host, { source: tip.uuid } ).map( path => path.bone ), [ tip.uuid ] );
	assert.deepEqual( sampleArmatureCurves( THREE, scene, root, { source: '' } ).map( path => path.bone ), [ root.uuid ] );
	assert.deepEqual( sampleArmatureCurves( THREE, scene, host, { source: 'missing' } ), [] );

} );

test( 'Live Armature Curves follow Bendy Bone poses and constraints with scoped, reusable buffers', () => {

	const scene = new THREE.Scene(), rig = createArmature( THREE );
	const root = rig.children[ 0 ], host = new THREE.Group(), control = new THREE.Object3D();
	scene.add( rig, host, control );
	root.userData.armatureBone.bend = { segments: 8 };
	root.userData.armatureConstraints = [ { id: 'follow', name: 'Follow', type: 'copyLocation', target: control.uuid } ];
	const { graph, rig: input } = graphFor( root.uuid );
	host.userData.nodeComponents = { geometry: graph };
	const components = new NodeComponentRuntime( THREE );
	components.sync( host );
	const result = components.output( host ), original = result.geometry;
	const read = () => withArmatureDeformation( THREE, scene, () => result.geometry );
	const first = read();
	assert.notEqual( first, original );
	assert.equal( read(), first );
	assert.equal( result.geometry, original );
	control.position.x = 2;
	root.userData.armatureBendPose = { curveInX: .8 };
	const next = read();
	assert.notEqual( next, first );
	assert.ok( next.boundingBox.max.x > 2.27 );
	assert.equal( result.geometry, original );
	assert.equal( root.position.x, 0 );
	remapGeometryObjects( graph, id => id === root.uuid ? 'copy' : id );
	assert.equal( input.values.source, 'copy' );
	releaseSceneGeometry( scene );
	components.remove( host );

} );

test( 'Geometry simulation evaluates the current armature curve and retains ownership of its fixed-step buffer', () => {

	const scene = new THREE.Scene(), rig = createArmature( THREE );
	const root = rig.children[ 0 ];
	const mesh = new THREE.Mesh( new THREE.BoxGeometry() );
	scene.add( rig, mesh );
	const { graph } = graphFor( root.uuid, true );
	mesh.userData.modifierBase = mesh.geometry.toJSON();
	mesh.userData.modifiers = [ { id: 'simulation', type: GEOMETRY_MODIFIER, enabled: true, params: { graph } } ];
	const simulation = new GeometrySimulation( THREE, scene );
	const authored = mesh.geometry;
	root.position.x = 2;
	simulation.advanceTo( 1 / 60 );
	const computed = mesh.geometry;
	assert.ok( computed.boundingBox.max.x > 2 );
	root.position.x = 4;
	withArmatureDeformation( THREE, scene, () => assert.equal( mesh.geometry, computed ) );
	simulation.advanceTo( 2 / 60 );
	assert.ok( mesh.geometry.boundingBox.max.x > 4 );
	simulation.dispose();
	assert.equal( mesh.geometry, authored );
	releaseSceneGeometry( scene );

} );
