import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import {
	decimateGeometry, polygonStats, readPolygonMesh, remeshGeometry, subdivideGeometry, unsubdivideGeometry
} from '../engine/modeling/MeshOperations.js';
import { evaluateModifierStack } from '../engine/modeling/ModifierEvaluation.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { readFile } from 'node:fs/promises';

function edgeUse( geometry ) {

	const mesh = readPolygonMesh( geometry );
	const edges = new Map();
	for ( const face of mesh.faces ) for ( let i = 0; i < face.points.length; i ++ ) {

		const a = face.points[ i ], b = face.points[ ( i + 1 ) % face.points.length ];
		const key = a < b ? a + '_' + b : b + '_' + a;
		edges.set( key, ( edges.get( key ) || 0 ) + 1 );

	}
	return { mesh, edges };

}

function signedVolume( geometry ) {

	const position = geometry.attributes.position, index = geometry.index;
	const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
	let volume = 0;
	for ( let i = 0; i < index.count; i += 3 ) {

		a.fromBufferAttribute( position, index.getX( i ) );
		b.fromBufferAttribute( position, index.getX( i + 1 ) );
		c.fromBufferAttribute( position, index.getX( i + 2 ) );
		volume += a.dot( b.cross( c ) ) / 6;

	}
	return volume;

}

test( 'Primitives read back as quads; sphere seams and poles weld', () => {

	assert.deepEqual( polygonStats( new THREE.BoxGeometry() ), { points: 8, faces: 6, quads: 6, triangles: 0 } );
	assert.deepEqual( polygonStats( new THREE.PlaneGeometry( 2, 2, 4, 4 ) ), { points: 25, faces: 16, quads: 16, triangles: 0 } );
	const sphere = polygonStats( new THREE.SphereGeometry( 1, 16, 8 ) );
	assert.equal( sphere.points, 16 * 7 + 2 );
	assert.equal( sphere.triangles, 32 );
	const { edges } = edgeUse( new THREE.SphereGeometry( 1, 16, 8 ) );
	assert.ok( [ ...edges.values() ].every( count => count === 2 ), 'the welded sphere is closed' );

} );

test( 'Catmull-Clark subdivision makes a smooth closed quad mesh and keeps UVs and material groups', () => {

	const box = new THREE.BoxGeometry();
	const level1 = subdivideGeometry( THREE, box, { level: 1 } );
	assert.deepEqual( polygonStats( level1 ), { points: 26, faces: 24, quads: 24, triangles: 0 } );
	assert.equal( level1.groups.length, 6 );
	assert.equal( level1.attributes.uv.count, level1.attributes.position.count );
	const level2 = subdivideGeometry( THREE, box, { level: 2 } );
	assert.deepEqual( polygonStats( level2 ), { points: 98, faces: 96, quads: 96, triangles: 0 } );
	// The limit surface pulls the cube's corners in towards a sphere.
	const corner = Math.max( ...Array.from( level2.attributes.position.array ).map( Math.abs ) );
	assert.ok( corner < .5 && corner > .3 );
	const { edges } = edgeUse( level2 );
	assert.ok( [ ...edges.values() ].every( count => count === 2 ) );
	assert.ok( signedVolume( level2 ) > 0 && signedVolume( level2 ) < 1 );
	// Face UVs stay inside each face's original [0, 1] range.
	assert.ok( Array.from( level2.attributes.uv.array ).every( v => v >= 0 && v <= 1 ) );

} );

test( 'Simple subdivision keeps the shape and flat normals', () => {

	const box = new THREE.BoxGeometry();
	const result = subdivideGeometry( THREE, box, { level: 2, smooth: false } );
	assert.equal( polygonStats( result ).faces, 96 );
	assert.deepEqual( result.boundingBox.max.toArray(), [ .5, .5, .5 ] );
	const normal = result.attributes.normal;
	for ( let i = 0; i < normal.count; i ++ ) assert.equal( [ normal.getX( i ), normal.getY( i ), normal.getZ( i ) ].filter( v => Math.abs( v ) === 1 ).length, 1 );
	// Triangles subdivide into three quads each.
	assert.deepEqual( polygonStats( subdivideGeometry( THREE, new THREE.TetrahedronGeometry(), { smooth: false } ) ), { points: 14, faces: 12, quads: 12, triangles: 0 } );

} );

test( 'Open surfaces keep their boundary under Catmull-Clark', () => {

	const plane = new THREE.PlaneGeometry( 2, 2, 2, 2 );
	const result = subdivideGeometry( THREE, plane, { level: 2 } );
	result.computeBoundingBox();
	assert.ok( Math.abs( result.boundingBox.max.x - 1 ) < 1e-6 ); // boundary midpoints stay on the edge
	assert.ok( Array.from( result.attributes.position.array ).filter( ( _, i ) => i % 3 === 2 ).every( z => z === 0 ) );

} );

test( 'Unsubdivide reverses one or more regular subdivision levels', () => {

	const box = new THREE.BoxGeometry();
	const smooth = unsubdivideGeometry( THREE, subdivideGeometry( THREE, box, { level: 2 } ), { level: 2 } );
	assert.deepEqual( polygonStats( smooth ), { points: 8, faces: 6, quads: 6, triangles: 0 } );
	assert.equal( smooth.userData.unsubdividedLevels, 2 );
	for ( const value of smooth.attributes.position.array ) assert.ok( Math.abs( Math.abs( value ) - .5 ) < 1e-4, 'corner ' + value );
	assert.equal( smooth.groups.length, 6 );

	const simple = unsubdivideGeometry( THREE, subdivideGeometry( THREE, box, { smooth: false } ), { smooth: false } );
	assert.deepEqual( simple.boundingBox.max.toArray(), [ .5, .5, .5 ] );
	assert.equal( polygonStats( simple ).faces, 6 );

	// Triangle faces come back from their three quads.
	const tetra = new THREE.TetrahedronGeometry();
	assert.deepEqual( polygonStats( unsubdivideGeometry( THREE, subdivideGeometry( THREE, tetra ) ) ), { points: 4, faces: 4, quads: 0, triangles: 4 } );

	// An open grid.
	const plane = new THREE.PlaneGeometry( 2, 1, 3, 2 );
	assert.deepEqual( polygonStats( unsubdivideGeometry( THREE, subdivideGeometry( THREE, plane, { level: 1 } ) ) ), { points: 12, faces: 6, quads: 6, triangles: 0 } );

	// Asking for more levels than exist stops at the last regular one.
	const partial = unsubdivideGeometry( THREE, subdivideGeometry( THREE, box, { level: 1 } ), { level: 3 } );
	assert.equal( partial.userData.unsubdividedLevels, 1 );

} );

test( 'An imported OBJ round-trips through subdivide and unsubdivide', async () => {

	const text = await readFile( new URL( '../test-models/knot.obj', import.meta.url ), 'utf8' );
	const knot = new OBJLoader().parse( text ).children[ 0 ].geometry;
	const before = polygonStats( knot );
	assert.ok( before.quads > 500 );
	for ( const smooth of [ true, false ] ) {

		const fine = subdivideGeometry( THREE, knot, { smooth } );
		assert.equal( polygonStats( fine ).quads, before.quads * 4 + before.triangles * 3 );
		// On a regular grid the vertex and face-center roles could swap; the
		// labeling that re-subdivides to this mesh wins.
		const back = unsubdivideGeometry( THREE, fine, { smooth } );
		assert.deepEqual( polygonStats( back ), before );
		back.computeBoundingBox(); knot.computeBoundingBox();
		assert.ok( back.boundingBox.min.distanceTo( knot.boundingBox.min ) < 1e-3 && back.boundingBox.max.distanceTo( knot.boundingBox.max ) < 1e-3, 'bounds match' );

	}
	// A remeshed surface can pinch into a non-manifold edge; it still reverses.
	const remeshed = remeshGeometry( THREE, knot, { voxelSize: .05 } );
	assert.deepEqual( polygonStats( unsubdivideGeometry( THREE, subdivideGeometry( THREE, remeshed ) ) ), polygonStats( remeshed ) );

} );

test( 'Unsubdivide explains topology it cannot reverse', () => {

	assert.throws( () => unsubdivideGeometry( THREE, new THREE.IcosahedronGeometry() ), /all-quad mesh, but 20 of 20 faces are not quads/ );
	assert.throws( () => unsubdivideGeometry( THREE, new THREE.BoxGeometry() ), /regular subdivision pattern near point/ );
	assert.throws( () => unsubdivideGeometry( THREE, new THREE.PlaneGeometry( 1, 1, 3, 3 ) ), /regular subdivision pattern/ );

} );

test( 'Voxel remesh builds an even closed quad or triangle surface at the voxel size', () => {

	const sphere = new THREE.SphereGeometry( 1, 48, 24 );
	const quads = remeshGeometry( THREE, sphere, { voxelSize: .1 } );
	const { mesh, edges } = edgeUse( quads );
	assert.ok( mesh.faces.every( face => face.points.length === 4 ) );
	assert.ok( [ ...edges.values() ].every( count => count === 2 ), 'manifold and closed' );
	assert.equal( mesh.points.length - edges.size + mesh.faces.length, 2, 'genus 0' );
	const volume = signedVolume( quads );
	assert.ok( Math.abs( volume - 4 / 3 * Math.PI ) < .2, 'volume ' + volume );
	// Edge lengths stay near the voxel size.
	let longest = 0;
	for ( const key of edges.keys() ) {

		const [ a, b ] = key.split( '_' ).map( Number );
		longest = Math.max( longest, Math.hypot( ...mesh.points[ a ].map( ( v, c ) => v - mesh.points[ b ][ c ] ) ) );

	}
	assert.ok( longest < .2, 'longest edge ' + longest );

	const triangles = remeshGeometry( THREE, new THREE.TorusGeometry( 1, .4, 16, 32 ), { voxelSize: .08, quads: false } );
	const stats = polygonStats( triangles );
	assert.equal( stats.quads, 0 );
	assert.equal( stats.points * 2, stats.faces, 'a torus has genus 1' );

	assert.throws( () => remeshGeometry( THREE, sphere, { voxelSize: .001 } ), /Increase the voxel size/ );
	assert.throws( () => remeshGeometry( THREE, sphere, { voxelSize: 0 } ), /greater than zero/ );

} );

test( 'Remesh turns an open surface into a thin closed shell', () => {

	const result = remeshGeometry( THREE, new THREE.PlaneGeometry( 2, 2 ), { voxelSize: .1 } );
	const { edges } = edgeUse( result );
	assert.ok( [ ...edges.values() ].every( count => count === 2 ) );
	assert.ok( result.boundingBox.max.z > 0 && result.boundingBox.max.z < .1 );

} );

test( 'Decimate reaches the target ratio, keeps boundaries and does not flip faces', () => {

	const sphere = new THREE.SphereGeometry( 1, 32, 16 );
	const before = polygonStats( sphere );
	const result = decimateGeometry( THREE, sphere, { ratio: .25 } );
	const stats = polygonStats( result );
	const triangles = before.quads * 2 + before.triangles;
	assert.ok( stats.faces <= Math.ceil( triangles * .25 ) + 2 && stats.faces > triangles * .2, stats.faces + ' of ' + triangles );
	const volume = signedVolume( result );
	assert.ok( volume > 3.6 && volume < 4.2, 'volume ' + volume );

	// The outline of an open grid survives.
	const plane = decimateGeometry( THREE, new THREE.PlaneGeometry( 2, 2, 8, 8 ), { ratio: .1 } );
	assert.deepEqual( plane.boundingBox.min.toArray(), [ - 1, - 1, 0 ] );
	assert.deepEqual( plane.boundingBox.max.toArray(), [ 1, 1, 0 ] );
	assert.ok( polygonStats( plane ).faces < 20 );
	const normal = plane.attributes.normal;
	for ( let i = 0; i < normal.count; i ++ ) assert.equal( normal.getZ( i ), 1 );

	// Collapses keep a closed mesh closed, even across UV seams and material borders.
	const box = decimateGeometry( THREE, new THREE.BoxGeometry(), { ratio: .5 } );
	assert.equal( box.index.count / 3, 6 );
	assert.ok( [ ...edgeUse( box ).edges.values() ].every( count => count === 2 ) );
	assert.ok( signedVolume( box ) > 0 );
	assert.equal( decimateGeometry( THREE, sphere, { ratio: 1 } ).index.count / 3, triangles );

} );

test( 'Mesh modifiers evaluate in the stack without changing the source', () => {

	const source = new THREE.BoxGeometry();
	const before = JSON.stringify( source.toJSON() );
	const stack = [
		{ id: 'a', type: 'SUBDIVIDE', enabled: true, params: { level: 2 } },
		{ id: 'b', type: 'DECIMATE', enabled: true, params: { ratio: .5 } },
		{ id: 'c', type: 'REMESH', enabled: false, params: { voxelSize: .05 } }
	];
	const result = evaluateModifierStack( THREE, source, stack );
	assert.ok( result.index.count / 3 <= 96 && result.index.count / 3 > 60 );
	assert.equal( JSON.stringify( source.toJSON() ), before );
	stack[ 2 ].enabled = true;
	const remeshed = evaluateModifierStack( THREE, source, stack );
	assert.ok( polygonStats( remeshed ).quads > 0 );
	assert.ok( remeshed.hasAttribute( 'normal' ) );

} );
