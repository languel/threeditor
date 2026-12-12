import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import plugin, { ClothWorld, clothMaterial, clothSettings, customMaterial, isMesh, pinTest, worldSettings } from '../plugins/cloth.js';
import { Drape, parseWeights } from '../plugins/vendor/three-drape/drape.module.js';

const bytes = await readFile( new URL( '../plugins/vendor/three-drape/nedo-48.bin', import.meta.url ) );
const library = { Drape, weights: parseWeights( bytes.buffer.slice( bytes.byteOffset, bytes.byteOffset + bytes.byteLength ) ) };

function sheet( size = 1, segments = 6, y = 2 ) {

	const geometry = new THREE.PlaneGeometry( size, size, segments, segments );
	geometry.rotateX( - Math.PI / 2 );
	const mesh = new THREE.Mesh( geometry );
	mesh.position.y = y;
	mesh.updateMatrixWorld();
	return mesh;

}

test( 'the cloth plugin declares its options and both halves', () => {

	assert.equal( plugin.id, 'example.cloth' );
	assert.equal( typeof plugin.editor, 'function' );
	assert.equal( typeof plugin.runtime, 'function' );
	assert.deepEqual( Object.keys( plugin.options ), [ 'preset', 'pin', 'wind', 'floor' ] );

} );

test( 'cloth settings fall back to safe values', () => {

	assert.equal( clothSettings( {} ), null );
	assert.deepEqual( clothSettings( { cloth: {} } ), { preset: 'cotton', pin: 'none', pinAmount: 0.05, contactRadius: undefined } );
	assert.deepEqual( clothSettings( { cloth: { preset: 'silk', pin: 'ends', pinAmount: 0.1 } } ), { preset: 'silk', pin: 'ends', pinAmount: 0.1, contactRadius: undefined } );
	assert.equal( clothSettings( { cloth: { preset: 'lava', pin: 'sideways' } } ).preset, 'cotton' );
	assert.equal( isMesh( new THREE.InstancedMesh( new THREE.BoxGeometry(), undefined, 2 ) ), false );

} );

test( 'pins pick the edges of a mesh or the ends of a stroke', () => {

	const mesh = new THREE.Mesh( new THREE.PlaneGeometry( 2, 1, 4, 4 ) ); // upright, wider than tall
	const count = mesh.geometry.getAttribute( 'position' ).count;
	const pinned = pin => {

		const test = pinTest( THREE, mesh, pin );
		const point = new THREE.Vector3();
		return Array.from( { length: count }, ( _, i ) => test( point.fromBufferAttribute( mesh.geometry.getAttribute( 'position' ), i ), i ) ).filter( Boolean ).length;

	};
	assert.equal( pinTest( THREE, mesh, 'none' ), undefined );
	assert.equal( pinned( 'top' ), 5 );
	assert.equal( pinned( 'bottom' ), 5 );
	assert.equal( pinned( 'left' ), 5 );
	assert.equal( pinned( 'ends' ), 4 );

} );

test( 'a sheet falls onto a collider and keeps its own geometry afterwards', async () => {

	const scene = new THREE.Scene();
	const cloth = sheet( 1, 6, 1.6 );
	cloth.userData.cloth = { preset: 'cotton', pin: 'none' };
	const original = cloth.geometry;
	const box = new THREE.Mesh( new THREE.BoxGeometry( 0.6, 1, 0.6 ) );
	box.position.y = 0.5;
	box.userData.clothCollider = { margin: 0.01 };
	scene.add( cloth, box );
	scene.updateMatrixWorld();

	const world = new ClothWorld( THREE, scene, { library, backend: 'cpu', floor: true } );
	assert.equal( await world.start(), 1 );
	assert.notEqual( cloth.geometry, original, 'the simulation writes into a private copy' );
	for ( let i = 0; i < 40; i ++ ) await world.step( 1 / 60 );

	const centre = new THREE.Vector3().fromBufferAttribute( cloth.geometry.getAttribute( 'position' ), 24 ).applyMatrix4( cloth.matrixWorld );
	assert.ok( centre.y < 1.5, `the sheet fell (${ centre.y })` );
	assert.ok( centre.y > 0.95, `and stopped on the box (${ centre.y })` );
	const [ { geometry } ] = world.baked();
	assert.equal( geometry.getAttribute( 'position' ).count, original.getAttribute( 'position' ).count );

	world.stop();
	assert.equal( cloth.geometry, original );
	assert.equal( original.getAttribute( 'position' ).getY( 24 ), 0, 'the original geometry was never touched' );

} );

test( 'stopping during a step frees the solver afterwards and leaves the mesh alone', async () => {

	// A stand-in for three-drape: a step reads results back later, then writes
	// into the mesh's current geometry, and fails if the solver was disposed.
	let disposed = false, finish;
	const fake = {
		Drape: { create: async () => ( {
			addPlane() {}, addMesh() {}, dispose() { disposed = true; },
			async addCloth( mesh ) {

				return { mesh, reset() {}, write() { this.mesh.geometry.getAttribute( 'position' ).setY( 0, 99 ); } };

			},
			step() {

				return new Promise( ( resolve, reject ) => { finish = () => disposed ? reject( new Error( 'Buffer was destroyed' ) ) : ( this.cloth?.write(), resolve() ); } );

			}
		} ) },
		weights: null
	};
	const scene = new THREE.Scene();
	const cloth = sheet( 1, 2, 1 );
	cloth.userData.cloth = { preset: 'cotton', pin: 'none' };
	const original = cloth.geometry;
	scene.add( cloth );
	const world = new ClothWorld( THREE, scene, { library: fake, floor: false } );
	await world.start();
	world.drape.cloth = world.cloths[ 0 ].cloth;
	const step = world.step( 1 / 60 );
	world.stop();
	assert.equal( disposed, false, 'the solver waits for the step in flight' );
	finish();
	await step; // no 'Buffer was destroyed' error
	await new Promise( resolve => setTimeout( resolve ) );
	assert.equal( disposed, true );
	assert.equal( cloth.geometry, original );
	assert.notEqual( original.getAttribute( 'position' ).getY( 0 ), 99, 'the late step did not write into the original' );

} );

test( 'scene-wide settings come from the Scene and change while running, with each cloth\'s material', () => {

	const scene = new THREE.Scene();
	const plain = worldSettings( scene, { wind: 2, floor: false } );
	assert.equal( plain.wind, 2 );
	assert.equal( plain.floor, false );
	assert.equal( plain.iterations, 15 );
	assert.equal( plain.selfContact, true );
	scene.userData.clothWorld = { wind: 4, windAngle: 90, gravity: 5, damping: 2, iterations: 7.6, stepsPerSecond: 600, maxSubsteps: 12, selfContact: false, frictionStick: 'yes' };
	const settings = worldSettings( scene, { wind: 2 } );
	assert.equal( settings.frictionStick, false, 'a switch ignores values that are not true or false' );
	const mesh = new THREE.Mesh( new THREE.PlaneGeometry() );
	mesh.userData.cloth = { preset: 'silk', bendStiffness: 0.02, contactRadius: 0.01 };
	const world = new ClothWorld( THREE, scene );
	const cloth = { material: null };
	world.drape = { params: {}, maxSubsteps: 8 };
	world.cloths = [ { mesh, cloth } ];
	world.setParams( settings );
	const { params } = world.drape;
	assert.ok( Math.abs( params.wind[ 0 ] ) < 1e-9 && Math.abs( params.wind[ 2 ] - 4 ) < 1e-9, 'wind blows along +Z at 90°' );
	assert.deepEqual( params.gravity, [ 0, - 5, 0 ] );
	assert.equal( params.damping, 2 );
	assert.equal( params.iterations, 8, 'iterations are whole' );
	assert.equal( params.dt, 1 / 600 );
	assert.equal( params.selfContact, false );
	assert.equal( world.drape.maxSubsteps, 12 );
	assert.deepEqual( cloth.material, { ...clothMaterial( { cloth: { preset: 'silk' } } ), bendStiffness: 0.02 } );
	assert.equal( cloth.contactRadius, 0.01 );
	assert.equal( customMaterial( mesh.userData ), true );
	assert.equal( customMaterial( { cloth: { preset: 'silk' } } ), false );

	mesh.userData = { cloth: { preset: 'silk', bendStiffness: 0.05 } }; // keyed
	world.setParams();
	assert.equal( cloth.material.bendStiffness, 0.05, 'materials are read again each frame' );
	assert.equal( cloth.contactRadius, undefined );

} );
