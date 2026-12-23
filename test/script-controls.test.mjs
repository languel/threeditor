import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Object3D, Scene } from 'three';
import { ScriptHost } from '../engine/core/ScriptHost.js';
import { starredControls, stackControls } from '../engine/player/Controls.js';
import { liveScript, scriptControls, scriptSourceForExecution, scriptValues } from '../engine/scripting/ScriptParams.js';

const source = `
// @param size = 1 (0.2..3 step:0.1)
// @param tint = #4488ff (color)
// @param shape = box (box|sphere)
// @param note = "hello (there)"
// @label size = "Size"
const speed = 1; /* 0..5 */
const back = -2 /* -4..0 */;
let spin = true; /* toggle */
const paint = 0xff8800; /* color */
const wave = 'sine'; /* sine | square */
const plain = 3; /* a remark */
// @button drop = "Drop it"
// @button missing
function drop() { this.userData.dropped = [ speed, spin, paint, wave, params.size ]; }
function update() { this.userData.speed = speed; }
`;

test( 'comments declare sliders, switches, colors, menus and buttons', () => {

	const { fields, buttons, panel } = scriptControls( source );
	const by = Object.fromEntries( fields.map( ( { initializer, name, ...field } ) => [ name, field ] ) );
	assert.deepEqual( by, {
		size: { value: 1, min: .2, max: 3, step: .1, label: 'Size' },
		tint: { value: '#4488ff', type: 'color' },
		shape: { value: 'box', options: [ 'box', 'sphere' ] },
		note: { value: 'hello (there)' },
		speed: { value: 1, min: 0, max: 5 },
		back: { value: - 2, min: - 4, max: 0 },
		spin: { value: true },
		paint: { value: 0xff8800, type: 'color' },
		wave: { value: 'sine', options: [ 'sine', 'square' ] }
	} );
	assert.deepEqual( buttons, [ { name: 'drop', label: 'Drop it' } ] );
	assert.equal( panel, '' );
	assert.equal( scriptControls( '// @panel' ).panel, 'open' );
	assert.equal( scriptControls( '// @panel hidden' ).panel, 'hidden' );

} );

test( 'saved values replace every kind of commented constant', () => {

	const script = { source, paramValues: { speed: 4, spin: false, wave: 'square', paint: 255 } };
	const executable = scriptSourceForExecution( script );
	assert.match( executable, /const speed = 4;/ );
	assert.match( executable, /let spin = false;/ );
	assert.match( executable, /const wave = "square";/ );
	assert.equal( scriptValues( script ).paint, 255 );
	new Function( 'params', liveScript( executable ).source );

} );

test( 'constants change and buttons run while a script plays', () => {

	const scene = new Scene(), object = new Object3D();
	scene.add( object );
	const host = new ScriptHost();
	host.load( { [ object.uuid ]: [ { source, parameters: { size: 1 } } ] }, { scene } );
	host.setParameters( object.uuid, 0, { speed: 3, spin: false, size: 2 } );
	host.dispatch( 'update', {} );
	assert.equal( object.userData.speed, 3 );
	assert.equal( host.getParam( object.uuid, 0, 'speed' ), 3 );
	assert.equal( host.setParam( object.uuid, 0, 'wave', 'square' ), true );
	assert.equal( host.runAction( object.uuid, 0, 'drop' ), true );
	assert.deepEqual( object.userData.dropped, [ 3, false, 0xff8800, 'square', 2 ] );
	assert.equal( host.runAction( object.uuid, 0, 'update' ), false );

} );

test( 'the stack shows starred controls, or all of a script that asks for a panel', () => {

	const names = scripts => stackControls( { a: scripts } ).flatMap( entry => [ ...entry.fields, ...entry.buttons ].map( control => control.name ) );
	assert.deepEqual( names( [ { source } ] ), [] );
	assert.deepEqual( names( [ { source, favoriteParams: [ 'drop', 'speed' ] } ] ), [ 'speed', 'drop' ] );
	assert.equal( names( [ { source: '// @panel\n' + source } ] ).length, 10 );
	assert.deepEqual( names( [ { source: '// @panel off\n' + source, favoriteParams: [ 'speed' ] } ] ), [] );
	assert.deepEqual( names( [ { source, favoriteParams: [ 'speed' ], enabled: false } ] ), [] );

} );

test( 'sections, separators, notes and watched variables keep the order of the source', () => {

	const laid = `// @panel
// @section Motion
let speed = 2; /* number */
// @separator
let title = 'one'; /* text */
// @section Live (closed)
// @note Two of them.
let energy = 1, name = 'a';
// @watch name
// @graph energy (0..4)
// @label energy = "Energy"
// @watch missing
// @section
// @button go
function go() { energy ++; name = 'b'; }`;
	const { layout } = scriptControls( laid );
	assert.deepEqual( layout.map( item => [ item.kind, item.control?.name ?? item.name ?? item.text ] ), [
		[ 'section', 'Motion' ], [ 'field', 'speed' ], [ 'separator', undefined ], [ 'field', 'title' ],
		[ 'section', 'Live' ], [ 'note', 'Two of them.' ], [ 'watch', 'name' ], [ 'graph', 'energy' ], [ 'section', '' ], [ 'button', 'go' ]
	] );
	assert.equal( layout[ 4 ].closed, true );
	assert.deepEqual( layout[ 7 ], { kind: 'graph', name: 'energy', min: 0, max: 4, label: 'Energy' } );
	assert.deepEqual( stackControls( { a: [ { source: laid.replace( '@panel', '' ), favoriteParams: [ 'title' ] } ] } )[ 0 ].layout.map( item => item.kind ), [ 'section', 'field', 'section', 'section' ] );

	const scene = new Scene(), object = new Object3D();
	scene.add( object );
	const host = new ScriptHost();
	host.load( { [ object.uuid ]: [ { source: laid } ] }, { scene } );
	assert.equal( host.readWatch( object.uuid, 0, 'energy' ), 1 );
	host.runAction( object.uuid, 0, 'go' );
	assert.equal( host.readWatch( object.uuid, 0, 'energy' ), 2 );
	assert.equal( host.readWatch( object.uuid, 0, 'name' ), 'b' );
	assert.equal( host.readWatch( object.uuid, 0, 'missing' ), undefined );

} );

test( 'stars show what is in the stack, whether code or a person put it there', () => {

	const source = '// @param a = 1\n// @param b = 2\n// @button go\nfunction go() {}';
	const panel = '// @panel\n' + source;
	const names = script => [ ...starredControls( script ) ];
	assert.deepEqual( names( { source } ), [] );
	assert.deepEqual( names( { source, favoriteParams: [ 'b' ] } ), [ 'b' ] );
	assert.deepEqual( names( { source: panel, favoriteParams: [ 'b' ] } ), [ 'a', 'b', 'go' ] );
	assert.deepEqual( names( { source: panel, hiddenParams: [ 'a' ] } ), [ 'b', 'go' ] );
	assert.deepEqual( names( { source: '// @panel off\n' + source, favoriteParams: [ 'b' ] } ), [] );
	const [ entry ] = stackControls( { x: [ { source: panel, hiddenParams: [ 'a' ] } ] } );
	assert.deepEqual( entry.layout.map( item => item.control.name ), [ 'b', 'go' ] );
	assert.deepEqual( stackControls( { x: [ { source: panel, hiddenParams: [ 'a', 'b', 'go' ] } ] } ), [] );

} );
