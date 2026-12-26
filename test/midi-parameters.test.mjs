import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from '../build/three.module.js';
import { StreamRouter } from '../engine/streams/StreamRouter.js';
import { parameterBinding, parameterValue } from '../engine/streams/ParameterRoutes.js';
import { scriptText } from '../engine/scripting/ScriptParams.js';
import { formatTopic, guessRange } from '../editor/js/MidiParameters.js';

const knob = ( parameter, output, more = {} ) => ( { source: 'midi.cc.1.21', input: [ 0, 127 ], output, target: { kind: 'parameter', parameter, ...more } } );

function piece( routes ) {

	const bus = new StreamRouter(), scene = new THREE.Scene(), mesh = new THREE.Mesh( new THREE.BoxGeometry(), new THREE.MeshStandardMaterial( { color: '#406080' } ) );
	scene.add( mesh );
	const values = { speed: 1, on: false };
	const context = { scene, scripts: { [ mesh.uuid ]: [ { timelineId: 'a', source: 'const speed = 1; /* 0..5 */\n// @param on = false' } ] }, object: uuid => scene.getObjectByProperty( 'uuid', uuid ),
		getParam: ( uuid, index, name ) => values[ name ], setParam: ( uuid, index, name, value ) => { values[ name ] = value; return true; } };
	scene.userData.streamRoutes = routes( mesh.uuid );
	return { bus, scene, mesh, values, tick: () => bus.tick( scene, target => parameterBinding( context, target ) ) };

}

test( 'a knob moves any parameter over its range, and only once it moves', () => {

	const { bus, scene, mesh, values, tick } = piece( object => [
		knob( { object, kind: 'object', property: 'position', component: 1 }, [ - 5, 5 ] ),
		knob( { object, kind: 'material', slot: 0, property: 'roughness' }, [ 1, 0 ] ),
		knob( { object, kind: 'script', scriptId: 'a', property: 'speed' }, [ 0, 5 ] ),
		knob( { object: 'gone', kind: 'object', property: 'position', component: 1 }, [ 0, 1 ] )
	] );
	bus.publish( 'midi.cc.1.21', 127 );
	assert.equal( tick(), false, 'where the knob stood before does not count' );
	assert.equal( mesh.position.y, 0 );
	bus.publish( 'midi.cc.1.21', 127 );
	assert.equal( tick(), true );
	assert.deepEqual( mesh.position.toArray(), [ 0, 5, 0 ] );
	assert.equal( mesh.material.roughness, 0 );
	assert.equal( values.speed, 5 );
	mesh.position.y = 2;
	tick();
	assert.equal( mesh.position.y, 2, 'a hand can change it afterwards' );
	scene.userData.streamRoutes = [ ...scene.userData.streamRoutes ];
	tick();
	assert.equal( mesh.position.y, 2, 'editing the routes moves nothing' );
	bus.publish( 'midi.cc.1.21', 90 );
	bus.hold( scene );
	tick();
	assert.equal( mesh.position.y, 2, 'what a knob did in Play is not kept' );

} );

test( 'a pad turns a checkbox on and off, also between two frames', () => {

	const { bus, values, tick } = piece( object => [ { ...knob( { object, kind: 'script', scriptId: 'a', property: 'on' }, [ 0, 1 ], { as: 'toggle' } ), source: 'midi.note.1.36' } ] );
	tick();
	const hit = () => { bus.publish( 'midi.note.1.36', 90 ); bus.publish( 'midi.note.1.36', 0 ); };
	hit(); tick();
	assert.equal( values.on, true );
	tick();
	assert.equal( values.on, true );
	hit(); tick();
	assert.equal( values.on, false );
	bus.publish( 'midi.note.1.36', 90 ); tick();
	bus.publish( 'midi.note.1.36', 0 ); tick();
	assert.equal( values.on, true );

} );

test( 'numbers become choices, hues, switches and vectors', () => {

	assert.equal( parameterValue( { as: 'choice', values: [ 'a', 'b', 'c' ] }, 1.6, 'a' ), 'c' );
	assert.equal( parameterValue( { as: 'hue' }, 120, '#ff0000' ), '#00ff00' );
	assert.equal( parameterValue( { as: 'hue' }, 0, '#ffffff' ), '#ff0000' );
	assert.equal( parameterValue( { as: 'hue' }, 240, 0xff0000 ), 0x0000ff );
	assert.equal( parameterValue( { as: 'switch' }, .6, false ), true );
	assert.deepEqual( parameterValue( {}, 2, [ 1, 1, 1 ] ), [ 2, 2, 2 ] );
	assert.deepEqual( guessRange( 'roughness', .3, { min: 0, max: 1 } ), [ 0, 1 ] );
	assert.deepEqual( guessRange( 'intensity', 3, { min: 0, max: Infinity } ), [ 0, 6 ] );
	assert.deepEqual( guessRange( 'position', 2 ), [ - 3, 7 ] );
	assert.equal( formatTopic( 'midi.cc.2.21' ), 'MIDI CC 21, channel 2' );
	assert.equal( formatTopic( 'midi.bend.1' ), 'MIDI pitch bend, channel 1' );

} );

test( 'a script text with its values in it knows where everything was', () => {

	const source = 'const a = .6; /* 0..1 */\nconst name = "x"; /* x|long */\nplay( a, name );';
	const text = scriptText( { source, paramValues: { a: .4375, name: 'long' } } );
	assert.equal( text.source, 'const a = 0.4375; /* 0..1 */\nconst name = "long"; /* x|long */\nplay( a, name );' );
	assert.deepEqual( text.values, { a: .4375, name: 'long' } );
	for ( const word of [ 'const a', 'const name', 'play', 'name );' ] ) assert.equal( text.place( text.source.indexOf( word ) ), source.indexOf( word ) );
	const same = scriptText( { source } );
	assert.equal( same.source, source );
	assert.equal( same.place( 40 ), 40 );

} );
