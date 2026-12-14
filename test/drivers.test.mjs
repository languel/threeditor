import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { TimelineRuntime } from '../engine/animation/TimelineRuntime.js';
import { targetId } from '../engine/animation/TimelineData.js';
import { compileDriver, driverScope, evaluateNumber } from '../engine/animation/DriverExpression.js';

function setup() {

	const scene = new THREE.Scene();
	const cube = new THREE.Mesh();
	cube.name = 'Cube';
	const fox = new THREE.Object3D();
	fox.name = 'Fox';
	fox.position.set( 3, 0, 4 );
	scene.add( cube, fox );
	const runtime = new TimelineRuntime( { scene, scripts: {}, object: uuid => scene.getObjectByProperty( 'uuid', uuid ) } );
	return { scene, cube, fox, runtime };

}

const axis = ( object, property, component ) => ( { object: object.uuid, kind: 'object', property, component } );

test( 'JS drivers read time, frame, value and other objects through op()', () => {

	const { cube, fox, runtime } = setup();
	const data = { fps: 24, clips: [], drivers: [
		{ target: axis( cube, 'position', 0 ), expression: "op( 'Fox' ).position.x * 2", language: 'js' },
		{ target: axis( cube, 'position', 1 ), expression: 'frame / 24 + clamp( value + 5 )', language: 'js' },
		{ target: axis( cube, 'scale', 2 ), expression: "dist( me, 'Fox' )", language: 'js' }
	] };
	runtime.apply( data, 2 );
	assert.deepEqual( cube.position.toArray(), [ 6, 3, 0 ] );
	assert.equal( cube.scale.z, Math.hypot( 3, 3, 4 ), 'drivers later in the list see earlier driven values' );
	fox.position.x = 1;
	runtime.apply( data, 2 );
	assert.equal( cube.position.x, 2, 'op() follows the referenced object live' );

} );

test( 'A failing driver keeps the value and reports why', () => {

	const { cube, runtime } = setup();
	const target = axis( cube, 'rotation', 2 );
	runtime.apply( { fps: 30, clips: [], drivers: [ { target, expression: "op( 'Nope' ).position.x", language: 'js' } ] }, 1 );
	assert.equal( cube.rotation.z, 0 );
	assert.match( runtime.driverErrors.get( targetId( target ) ), /No object named "Nope"/ );

} );

test( 'Older math-language drivers still use X, Y and Z', () => {

	const { cube, runtime } = setup();
	runtime.apply( { fps: 30, clips: [], drivers: [ { target: { object: cube.uuid, kind: 'object', property: 'renderOrder' }, expression: 'Y + 1' } ] }, 1 );
	assert.equal( cube.renderOrder, 31 );

} );

test( 'Axis targets get their own ids, and whole-vector ids are unchanged', () => {

	const { cube } = setup();
	const whole = { object: cube.uuid, kind: 'object', property: 'position' };
	assert.equal( targetId( whole ), JSON.stringify( [ 'object', cube.uuid, 'position', undefined, undefined ] ) );
	assert.notEqual( targetId( { ...whole, component: 0 } ), targetId( { ...whole, component: 1 } ) );

} );

test( 'The math vocabulary needs no Math. prefix and typed fields evaluate once', () => {

	const run = expression => compileDriver( expression )( driverScope( { time: .25 } ) );
	assert.equal( run( 'sin( time * tau )' ), 1 );
	assert.equal( run( 'remap( 5, 0, 10, 100, 200 )' ), 150 );
	assert.equal( run( 'mix( 2, 4, .5 ) + floor( 2.7 ) + pi * 0' ), 5 );
	assert.ok( Math.abs( run( 'noise( time )' ) ) <= 1 );
	assert.equal( evaluateNumber( '90 / 4' ), 22.5 );
	assert.equal( evaluateNumber( 'oops(' ), undefined );
	assert.throws( () => compileDriver( '1; 2' ), /single expression/ );

} );

test( 'Copied parameters become readable reference expressions', async () => {

	const { referenceExpression, objectReference } = await import( '../editor/js/animation/ParameterPaths.js' );
	const { scene, cube, fox } = setup();
	const twin = new THREE.Object3D();
	twin.name = 'Cube';
	scene.add( twin );
	assert.equal( referenceExpression( scene, fox, { object: fox.uuid, kind: 'object', property: 'position', component: 0 } ), "op('Fox').position.x" );
	assert.equal( objectReference( scene, cube ), "op('" + cube.uuid + "')", 'a shared name falls back to the uuid' );
	assert.equal( referenceExpression( scene, fox, { kind: 'userData', property: 'cloth.pin-amount' } ), 'op(\'Fox\').userData?.cloth?.["pin-amount"]' );
	assert.equal( referenceExpression( scene, scene, { kind: 'fog', property: 'density' } ), 'scene.fog.density' );
	const effect = referenceExpression( scene, scene, { object: scene.uuid, kind: 'effect', property: 'bloomStrength', label: 'Bloom' } );
	assert.equal( effect, 'param(scene, {"kind":"effect","property":"bloomStrength"})' );

} );

test( 'param() reads any Timeline target from a driver', () => {

	const { scene, cube, fox, runtime } = setup();
	fox.userData.speed = 7;
	runtime.apply( { fps: 30, clips: [], drivers: [
		{ target: axis( cube, 'position', 2 ), expression: 'param("Fox", { kind: "userData", property: "speed" }) * 2', language: 'js' }
	] }, 0 );
	assert.equal( cube.position.z, 14 );
	assert.equal( scene.getObjectByName( 'Fox' ), fox );

} );
