import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from '../build/three.module.js';
import { PhysicsTimeline } from '../editor/js/physics/PhysicsTimeline.js';

async function setup( ...modes ) {

	const scene = new THREE.Scene();
	scene.userData.physicsWorld = { gravity: - 10, ground: true };
	const bodies = modes.map( ( mode, i ) => {

		const mesh = new THREE.Mesh( new THREE.BoxGeometry() );
		mesh.position.set( i * 3, 4, 0 );
		mesh.userData.rigidBody = { mode };
		scene.add( mesh );
		return mesh;

	} );
	const data = { version: 1, fps: 24, clips: [] };
	const timeline = new PhysicsTimeline( { scene, scripts: {}, object: uuid => scene.getObjectByProperty( 'uuid', uuid ), getObject: uuid => scene.getObjectByProperty( 'uuid', uuid ) }, { active: () => true, changed: () => {} } );
	await timeline.load();
	const seek = time => { do timeline.apply( data, time ); while ( timeline.behind ); };
	return { scene, bodies, data, timeline, seek };

}

test( 'scrubbing shows the recording and leaves the start pose alone', async () => {

	const { bodies: [ box ], timeline, seek } = await setup( 'dynamic' );
	seek( .5 );
	const half = box.position.toArray();
	assert.ok( half[ 1 ] < 3 );
	seek( 2 );
	assert.ok( Math.abs( box.position.y - .5 ) < .02 );
	seek( .5 );
	assert.deepEqual( box.position.toArray(), half );
	assert.ok( timeline.recorded >= 2 );
	assert.equal( timeline.withBase( () => box.position.y ), 4 );
	assert.deepEqual( box.position.toArray(), half );
	timeline.clear();
	assert.equal( box.position.y, 4 );
	timeline.drop();

} );

test( 'an edit records again, and undoing it brings a thrown body back', async () => {

	const { bodies: [ box ], timeline, seek } = await setup( 'dynamic' );
	seek( .1 );
	const hand = timeline.grab( box, box.position.clone() );
	hand.move( new THREE.Vector3( 4, 6, 0 ) );
	seek( .6 );
	hand.end();
	seek( .8 );
	const thrown = box.position.toArray();
	assert.ok( thrown[ 0 ] > 2 );

	box.userData.rigidBody = { mode: 'dynamic', gravity: 0 };
	timeline.invalidate();
	seek( .8 );
	assert.ok( Math.abs( box.position.y - 4 ) < 1e-3 );
	box.userData.rigidBody = { mode: 'dynamic' };
	timeline.invalidate();
	seek( .8 );
	assert.deepEqual( box.position.toArray(), thrown );
	timeline.drop();

} );

test( 'keys follow the simulated motion', async () => {

	const { bodies: [ box, still ], timeline, seek } = await setup( 'dynamic', 'fixed' );
	seek( 0 );
	assert.equal( timeline.moves( still ), false );
	assert.equal( timeline.grab( still, still.position ), null );
	const [ { position } ] = timeline.keys( [ box ], 0, 1, 24 );
	for ( const { time, value } of position ) {

		seek( time );
		assert.ok( Math.abs( box.position.y - value[ 1 ] ) < 1e-4 );

	}
	assert.ok( position.length > 4 );
	timeline.drop();

} );
