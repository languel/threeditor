import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { StudioLight } from '../editor/js/StudioLight.js';

test( 'the studio light replaces the scene lighting only during the draw', () => {

	const scene = new THREE.Scene();
	const lamp = new THREE.PointLight();
	const shade = new THREE.Mesh();
	lamp.add( shade );
	scene.add( lamp );
	lamp.layers.set( 2 );
	const environment = scene.environment = new THREE.Texture();
	const fog = scene.fog = new THREE.Fog( 0x000000 );
	scene.environmentIntensity = .3;
	scene.environmentRotation.set( 0, 1, 0 );
	const mask = lamp.layers.mask;
	const studio = new StudioLight();

	assert.throws( () => studio.draw( scene, () => {

		const lights = [];
		scene.traverseVisible( object => object.isLight && object.layers.mask && lights.push( object ) );
		assert.deepEqual( lights, studio.lights );
		assert.equal( shade.layers.mask, 1 );
		assert.equal( scene.fog, null );
		assert.notEqual( scene.environment, environment );
		throw new Error( 'draw failed' );

	} ), /draw failed/ );

	assert.deepEqual( scene.children, [ lamp ] );
	assert.equal( lamp.layers.mask, mask );
	assert.equal( scene.environment, environment );
	assert.equal( scene.fog, fog );
	assert.equal( scene.environmentIntensity, .3 );
	assert.equal( scene.environmentRotation.y, 1 );

} );
