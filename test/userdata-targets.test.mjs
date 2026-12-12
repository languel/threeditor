import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { availableTargets, registerUserDataTargets, timelineBinding } from '../engine/animation/TimelineBindings.js';

const context = object => ( { object: uuid => uuid === object.uuid ? object : null } );

test( 'userData targets key a value inside userData without touching the old object', () => {

	const mesh = new THREE.Mesh();
	mesh.userData = { cloth: { pinAmount: 0.05, preset: 'silk' }, other: 1 };
	const before = mesh.userData;
	const binding = timelineBinding( context( mesh ), { object: mesh.uuid, kind: 'userData', property: 'cloth.pinAmount' } );
	assert.equal( binding.read(), 0.05 );
	binding.write( '0.2' );
	assert.equal( mesh.userData.cloth.pinAmount, 0.2, 'numbers stay numbers' );
	assert.equal( mesh.userData.cloth.preset, 'silk' );
	assert.equal( before.cloth.pinAmount, 0.05, 'undo snapshots keep the old userData' );
	assert.equal( timelineBinding( context( mesh ), { object: mesh.uuid, kind: 'userData', property: 'cloth.__proto__' } ), undefined );

} );

test( 'addons offer userData targets with defaults for values not stored yet', () => {

	const scene = new THREE.Scene();
	const remove = registerUserDataTargets( object => object.isScene ? [ { property: 'clothWorld.wind', label: 'Cloth World · Wind', default: 0 } ] : [] );
	try {

		const target = availableTargets( scene, {} ).find( item => item.kind === 'userData' );
		assert.deepEqual( target, { object: scene.uuid, kind: 'userData', property: 'clothWorld.wind', label: 'Cloth World · Wind' } );
		const binding = timelineBinding( context( scene ), target );
		assert.equal( binding.read(), 0, 'the default until it is set' );
		binding.write( 3 );
		assert.equal( scene.userData.clothWorld.wind, 3 );
		const mesh = new THREE.Mesh();
		assert.equal( availableTargets( mesh, {} ).some( item => item.kind === 'userData' ), false );

	} finally {

		remove();

	}
	assert.equal( availableTargets( scene, {} ).some( item => item.kind === 'userData' ), false, 'unregistering removes them' );

} );

test( 'editing an add-on field auto-keys it like a built-in property', async () => {

	const { autoKeySamples } = await import( '../editor/js/animation/TimelineAutoKey.js' );
	const scene = new THREE.Scene();
	const remove = registerUserDataTargets( object => object.isScene ? [ { property: 'clothWorld.wind', label: 'Wind', default: 0 } ] : [] );
	try {

		const command = { type: 'SetValueCommand', attributeName: 'userData', object: scene, oldValue: {}, newValue: { clothWorld: { wind: 8 } } };
		const samples = autoKeySamples( { scripts: {} }, command );
		assert.deepEqual( samples.map( sample => [ sample.target.property, sample.value ] ), [ [ 'clothWorld.wind', 8 ] ] );

	} finally {

		remove();

	}

} );

test( 'a path offered by two providers is one target', () => {

	const scene = new THREE.Scene();
	const offer = object => object.isScene ? [ { property: 'clothWorld.wind', label: 'Wind', default: 0 } ] : [];
	const removers = [ registerUserDataTargets( offer ), registerUserDataTargets( object => offer( object ) ) ];
	try {

		assert.equal( availableTargets( scene, {} ).filter( item => item.kind === 'userData' ).length, 1 );

	} finally {

		removers.forEach( remove => remove() );

	}

} );
