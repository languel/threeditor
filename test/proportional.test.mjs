import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../build/three.module.js';
import { falloff, pointAdjacency, proportionalWeights, selectedIslands, weightedMatrix } from '../editor/js/modeling/Proportional.js';

const settings = { size: 2, falloff: 'linear', connected: false, projected: false };
const line = [ 0, 1, 2, 3 ].map( x => new THREE.Vector3( x, 0, 0 ) );

test( 'falloff curves run from 1 at the selection to 0 at the size', () => {

	for ( const kind of [ 'smooth', 'sphere', 'root', 'inverseSquare', 'sharp', 'linear' ] ) {

		assert.equal( falloff( kind, 1 ), 1 );
		assert.equal( falloff( kind, 0 ), 0 );

	}
	assert.equal( falloff( 'constant', .2 ), 1 );
	assert.equal( falloff( 'smooth', .5 ), .5 );

} );

test( 'proportional weights reach unselected points inside the size', () => {

	const weights = proportionalWeights( line, new Set( [ 0 ] ), settings );
	assert.deepEqual( [ ...weights ], [ [ 1, .5 ] ] );

} );

test( 'connected proportional weights follow edges', () => {

	// Point 3 sits next to point 0 but is only joined to it through 1 and 2.
	const points = [ new THREE.Vector3( 0, 0, 0 ), new THREE.Vector3( 1, 0, 0 ), new THREE.Vector3( 1, 1, 0 ), new THREE.Vector3( 0, .5, 0 ) ];
	const adjacency = pointAdjacency( { points: [ [], [], [], [] ] } );
	const near = proportionalWeights( points, new Set( [ 0 ] ), settings );
	const connected = proportionalWeights( points, new Set( [ 0 ] ), { ...settings, connected: true }, { adjacency } );
	assert.ok( near.has( 3 ) );
	assert.ok( ! connected.has( 3 ) );
	assert.equal( connected.get( 1 ), .5 );

} );

test( 'a weighted transform moves, turns and scales partway', () => {

	const pivot = new THREE.Vector3();
	const move = new THREE.Matrix4().makeTranslation( 2, 0, 0 );
	assert.deepEqual( new THREE.Vector3( 1, 0, 0 ).applyMatrix4( weightedMatrix( move, pivot, .5, 'translate' ) ).toArray(), [ 2, 0, 0 ] );
	const turn = new THREE.Matrix4().makeRotationY( Math.PI / 2 );
	const turned = new THREE.Vector3( 1, 0, 0 ).applyMatrix4( weightedMatrix( turn, pivot, .5, 'rotate' ) );
	assert.ok( Math.abs( turned.length() - 1 ) < 1e-9 );
	assert.ok( Math.abs( Math.atan2( - turned.z, turned.x ) - Math.PI / 4 ) < 1e-9 );
	const scale = new THREE.Matrix4().makeScale( 3, 3, 3 );
	assert.ok( new THREE.Vector3( 1, 0, 0 ).applyMatrix4( weightedMatrix( scale, pivot, .5, 'scale' ) ).distanceTo( new THREE.Vector3( 2, 0, 0 ) ) < 1e-9 );

} );

test( 'selected islands group points joined by edges', () => {

	const adjacency = pointAdjacency( { points: [ [], [], [], [], [], [] ], faces: [ [ 0, 1, 2 ], [ 3, 4, 5 ] ] } );
	const islands = selectedIslands( new Set( [ 0, 1, 3, 4 ] ), adjacency ).map( island => island.sort() );
	assert.deepEqual( islands, [ [ 0, 1 ], [ 3, 4 ] ] );

} );
