import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../build/three.module.js';
import { frameCamera } from '../engine/camera/Framing.js';

for ( const camera of [ new T.PerspectiveCamera( 45, 1, .01, 100 ), new T.OrthographicCamera( - 2, 2, 2, - 2, .01, 100 ) ] ) {

	test( camera.type + ' tracks without rotating, honours margin and releases on deletion', () => {

		const scene = new T.Scene(), parent = new T.Group(), target = new T.Group();
		parent.position.x = 2;
		parent.rotation.y = 0.4;
		parent.add( camera );
		camera.position.z = 4;
		scene.add( parent, target );
		target.position.y = 1;
		target.getFramingTargets = () => ( { point: { position: new T.Vector3( 0, 1, 0 ), height: 2 } } );
		const spec = camera.userData.framing = { target: target.uuid, part: 'point', mode: 'free' };
		const rotation = camera.quaternion.clone();
		assert.ok( ! frameCamera( scene, camera ) );
		assert.ok( frameCamera( scene, camera, true ) );
		const projected = new T.Vector3( 0, 2, 0 ).project( camera );
		assert.ok( Math.abs( projected.x ) < 1e-6 && Math.abs( projected.y ) < 1e-6 );
		const before = camera.position.clone();
		spec.mode = 'steady';
		target.position.x += .1;
		frameCamera( scene, camera );
		assert.ok( before.distanceTo( camera.position ) < 1e-6 );
		spec.mode = 'follow';
		frameCamera( scene, camera );
		assert.ok( before.distanceTo( camera.position ) > .09 );
		assert.ok( rotation.equals( camera.quaternion ) );
		scene.remove( target );
		assert.ok( ! frameCamera( scene, camera ) );

	} );

}
