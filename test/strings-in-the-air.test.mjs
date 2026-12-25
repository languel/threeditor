import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import * as THREE from 'three';
import { Engine } from '../engine/index.js';
import { sortHands } from '../engine/streams/MediaStreams.js';
import { playerStreamNeeds } from '../engine/streams/PlayerStreams.js';
import { serializeScript } from '../engine/scripting/ScriptParams.js';
import { evaluateAssetScript } from '../editor/js/assets/AssetRuntime.js';
import { withoutRuntimeChildren } from '../engine/scene/ObjectRestrictions.js';

const json = JSON.parse( await readFile( new URL( '../editor/examples/streams/strings-in-the-air.app.json', import.meta.url ), 'utf8' ) );
const source = await readFile( new URL( '../tools/lesson-sources/strings-in-the-air.js', import.meta.url ), 'utf8' );

// An index finger pointing up, placed by its tip in stage units and mirrored like a webcam.
function hand( x, y, pinch = false ) {

	const tip = { x: .5 - x / 6.4, y: .5 - y / 3.6, z: 0 };
	const at = ( dx, dy ) => ( { x: tip.x + dx, y: tip.y + dy, z: 0 } );
	const points = Array.from( { length: 21 }, () => at( 0, .1 ) );
	points[ 0 ] = at( 0, .27 );
	points[ 4 ] = pinch ? at( 0, 0 ) : at( - .12, .14 );
	points[ 6 ] = at( 0, .08 );
	points[ 8 ] = at( 0, 0 );
	points[ 9 ] = at( 0, .13 );
	for ( const pip of [ 10, 14, 18 ] ) { points[ pip ] = at( 0, .11 ); points[ pip + 2 ] = at( 0, .15 ); }
	return points;

}

async function play() {

	const scene = new THREE.ObjectLoader().parse( json.scene );
	const engine = new Engine( { scene, input: false } );
	const scripts = Object.fromEntries( Object.entries( json.scripts ).map( ( [ uuid, list ] ) => [ uuid, list.map( serializeScript ) ] ) );
	await engine.load( { scripts } );
	const notes = [];
	for ( const name of [ 'string.pluck', 'pad.strike' ] ) engine.streams.on( name, ( detail, { preview } ) => notes.push( { ...detail, preview } ) );
	engine.start();
	// Hand samples carry wall-clock times. Pretend they are the 1/20 s of each frame.
	let now = 1000;
	const real = performance.now;
	const step = ( ...hands ) => {

		now += 50;
		performance.now = () => now;
		try {

			engine.streams.clear( 'vision.' );
			[ 'leftHand', 'rightHand' ].forEach( ( name, i ) => { if ( hands[ i ] ) engine.streams.publish( 'vision.' + name + '.landmarks', hands[ i ] ); } );
			engine.update( .05 );

		} finally { performance.now = real; }

	};
	return { engine, scene, notes, step };

}

test( 'The strings example is built from its source and offers hand tracking when published', () => {

	const [ [ script ] ] = Object.values( json.scripts );
	assert.equal( script.source, source );
	const needs = playerStreamNeeds( new THREE.ObjectLoader().parse( json.scene ) );
	assert.deepEqual( needs.media.get( '' ), { camera: true, microphone: false, trackers: new Set( [ 'hand' ] ) } );

} );

test( 'A fast fingertip plucks the string it crosses, even between samples, and a slow one does not', async () => {

	const { engine, notes, step } = await play();
	for ( const y of [ .6, .6, - .6, - .6 ] ) step( hand( 0, y ) );
	const played = notes.filter( note => ! note.preview );
	assert.deepEqual( played.map( note => note.name ), [ 'String 5' ] );
	assert.ok( played[ 0 ].value > .16 && played[ 0 ].value <= 1 );
	notes.length = 0;
	for ( let y = - .3; y < .2; y += .01 ) step( hand( 0, y ) );
	assert.deepEqual( notes.filter( note => ! note.preview ), [] );
	engine.dispose();

} );

test( 'Two hands play at once, and swapped tracker labels do not sound the strings between them', async () => {

	const { engine, notes, step } = await play();
	const left = hand( - 2.2, 1.5 ), right = hand( 2.2, 1.5 );
	step( left, right );
	step( right, left );
	step( left, right );
	assert.deepEqual( notes.filter( note => ! note.preview ), [] );
	step( hand( - 2.2, .4 ), hand( 2.2, .4 ) );
	step( hand( - 2.2, .4 ), hand( 2.2, .4 ) );
	assert.deepEqual( notes.map( note => note.name ).sort(), [ 'String 1', 'String 2' ] );
	engine.dispose();

} );

test( 'Holding a pinch moves a pad, and pinching the air with both hands adds a string', async () => {

	const { engine, scene, step } = await play();
	const pad = scene.getObjectByName( 'Pad 2' ), { x, y } = pad.position;
	for ( let i = 0; i < 20; i ++ ) step( hand( x, y, true ) );
	for ( let i = 0; i < 20; i ++ ) step( hand( x + .5, y, true ) );
	assert.ok( Math.abs( pad.position.x - x - .5 ) < .05 );
	step();
	for ( let i = 0; i < 40; i ++ ) step( hand( - .8, .9, true ), hand( .8, .9, true ) );
	const added = scene.getObjectByName( 'String 6' );
	assert.ok( added );
	assert.ok( Math.abs( added.scale.y - 1.6 ) < .1 );
	engine.dispose();

} );

test( 'The edit viewport preview leaves the saved scene untouched', () => {

	const scene = new THREE.ObjectLoader().parse( json.scene );
	const root = scene.children.find( child => child.isGroup );
	const [ [ script ] ] = Object.values( json.scripts );
	const values = () => withoutRuntimeChildren( scene, () => root.children.filter( child => child.isMesh ).map( child => ( { name: child.name, geometry: child.geometry.toJSON(), matrix: child.matrix.toArray(), hidden: ! child.visible } ) ) );
	const before = values(), string = scene.getObjectByName( 'String 5' ), rest = [ ...string.geometry.attributes.position.array ];
	const engine = new Engine( { scene, input: false } );
	const player = { streams: engine.streams, requestRender() {} };
	const runtime = evaluateAssetScript( root, script, player, scene, null );
	let moved = false;
	for ( let time = 0; time < 12000; time += 16 ) {

		runtime.update.call( root, { time, delta: 16 } );
		moved ||= string.geometry.attributes.position.array.some( ( value, i ) => Math.abs( value - rest[ i ] ) > .01 );

	}
	assert.ok( moved, 'the preview hand makes a string vibrate' );
	assert.deepEqual( values(), before );
	runtime.stop.call( root );
	assert.equal( root.getObjectByName( 'Air' ), undefined );
	assert.deepEqual( [ ...string.geometry.attributes.position.array ], rest );
	engine.dispose();

} );

test( 'Hand tracking names both hands and keeps vision.hand on the same one', () => {

	const a = [ { x: .2, y: .5 } ], b = [ { x: .8, y: .5 } ];
	const label = categoryName => [ { categoryName } ];
	const first = sortHands( { landmarks: [ a, b ], handedness: [ label( 'Left' ), label( 'Right' ) ] } );
	assert.equal( first.leftHand[ 0 ], a );
	assert.equal( first.rightHand[ 0 ], b );
	assert.equal( first.main[ 0 ], a );
	const reordered = sortHands( { landmarks: [ b, a ], handedness: [ label( 'Right' ), label( 'Left' ) ] }, a[ 0 ] );
	assert.equal( reordered.main[ 0 ], a );
	const same = sortHands( { landmarks: [ a, b ], handedness: [ label( 'Right' ), label( 'Right' ) ] } );
	assert.equal( same.leftHand[ 0 ], b );
	assert.deepEqual( sortHands( {} ).main, [] );

} );
