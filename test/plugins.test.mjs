import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { Engine, loadRuntimePlugins, pluginEntry, parseProject } from '../engine/index.js';
import { presentationSettings } from '../engine/player/Presentation.js';
import shrinkwrapPlugin, { shrinkwrap } from '../plugins/shrinkwrap.js';
import { pluginTemplate } from '../editor/js/PluginTemplate.js';
import { standalonePage } from '../editor/js/StandalonePage.js';

const counter = `export default {
	id: 'test.counter', name: 'Counter',
	options: { step: { type: 'number', default: 2 } },
	runtime( { engine, options, scene } ) {
		scene.userData.count = 0;
		return { update() { scene.userData.count += options.step; }, dispose() { scene.userData.disposed = true; } };
	}
};`;

test( 'pluginEntry validates ids and needs source or url', () => {

	assert.throws( () => pluginEntry( { id: 'bad id', source: '' } ), /Invalid plugin id/ );
	assert.throws( () => pluginEntry( { id: 'ok.id' } ), /needs source or url/ );
	assert.deepEqual( pluginEntry( { id: 'ok.id', url: 'x.js' } ).options, {} );

} );

test( 'runtime plugins load from source, run as systems and dispose with the engine', async () => {

	const engine = new Engine( { input: false } );
	await engine.load( { plugins: [ { id: 'test.counter', source: counter, options: { step: 3 } } ] } );
	assert.deepEqual( engine.plugins.loaded, [ 'test.counter' ] );
	engine.start();
	engine.update( 1 / 60 );
	engine.update( 1 / 60 );
	assert.equal( engine.scene.userData.count, 6 );
	engine.dispose();
	assert.equal( engine.scene.userData.disposed, true );

} );

test( 'a failing plugin is reported without stopping the others', async () => {

	const engine = new Engine( { input: false } );
	const errors = [];
	const result = await loadRuntimePlugins( engine, [
		{ id: 'test.broken', source: 'export default { runtime() { throw new Error( "boom" ); } };' },
		{ id: 'test.counter', source: counter },
		{ id: 'test.off', source: counter, enabled: false }
	], { onError: message => errors.push( message ) } );
	assert.deepEqual( result.loaded, [ 'test.counter' ] );
	assert.equal( result.errors[ 0 ].id, 'test.broken' );
	assert.match( errors[ 0 ], /boom/ );
	result.dispose();

} );

test( 'reloading an engine replaces its plugins', async () => {

	const engine = new Engine( { input: false } );
	const scene = engine.scene;
	await engine.load( { plugins: [ { id: 'test.counter', source: counter } ] } );
	await engine.load( { scene: new THREE.Scene() } );
	assert.equal( scene.userData.disposed, true );
	assert.equal( engine.plugins, null );

} );

test( 'parseProject keeps plugins and resolves relative urls against the project', () => {

	const scene = new THREE.Scene();
	const camera = new THREE.PerspectiveCamera();
	const project = parseProject( { scene: scene.toJSON(), camera: camera.toJSON(), plugins: [
		{ id: 'a.b', url: 'plugins/a.js' }, { id: 'c.d', source: counter, url: 'plugins/c.js' }
	] }, { resourcePath: 'https://example.com/show/' } );
	assert.equal( project.plugins[ 0 ].url, 'https://example.com/show/plugins/a.js' );
	assert.equal( project.plugins[ 1 ].url, 'plugins/c.js' );

} );

test( 'presentation modes merge defaults with typed overrides', () => {

	assert.equal( presentationSettings().mode, 'page' );
	assert.equal( presentationSettings( { mode: 'nope' } ).mode, 'page' );
	const installation = presentationSettings( { mode: 'installation', idleRestart: 90, hideCursor: 'x' } );
	assert.equal( installation.fullscreen, true );
	assert.equal( installation.wakeLock, true );
	assert.equal( installation.idleRestart, 90 );
	assert.equal( installation.hideCursor, 3 );
	assert.equal( presentationSettings( { mode: 'experience' } ).startOverlay, true );

} );

function sphereAndBox() {

	const sphere = new THREE.Mesh( new THREE.SphereGeometry( 2, 16, 8 ) );
	const box = new THREE.Mesh( new THREE.BoxGeometry( 1, 1, 1 ) );
	return { sphere, box };

}

test( 'shrinkwrap pulls every vertex onto the target surface', () => {

	const { sphere, box } = sphereAndBox();
	const world = shrinkwrap( THREE, sphere, box, { offset: 0 } );
	const v = new THREE.Vector3();
	for ( let i = 0; i < world.length / 3; i ++ ) {

		v.fromArray( world, i * 3 );
		const onFace = Math.max( Math.abs( v.x ), Math.abs( v.y ), Math.abs( v.z ) );
		assert.ok( Math.abs( onFace - .5 ) < 1e-5, `vertex ${ i } at ${ v.toArray() }` );

	}
	const relaxed = shrinkwrap( THREE, sphere, box, { offset: 0, smooth: 5 } );
	for ( let i = 0; i < relaxed.length / 3; i ++ ) {

		v.fromArray( relaxed, i * 3 );
		assert.ok( Math.abs( Math.max( Math.abs( v.x ), Math.abs( v.y ), Math.abs( v.z ) ) - .5 ) < 1e-5, 'smoothing stays on the surface' );

	}
	const half = shrinkwrap( THREE, sphere, box, { strength: .5 } );
	v.fromArray( half, 0 );
	assert.ok( v.length() > .5 && v.length() < 2 );

} );

test( 'the Shrinkwrap plugin keeps a linked mesh wrapped while its target moves', async () => {

	const scene = new THREE.Scene();
	const { sphere, box } = sphereAndBox();
	scene.add( sphere, box );
	sphere.userData.shrinkwrap = { target: box.uuid, mode: 'nearest', offset: 0, strength: 1 };
	const source = await readFile( new URL( '../plugins/shrinkwrap.js', import.meta.url ), 'utf8' );
	const engine = new Engine( { scene, input: false } );
	await engine.load( { plugins: [ { id: shrinkwrapPlugin.id, source } ] } );
	assert.deepEqual( engine.plugins.loaded, [ 'example.shrinkwrap' ] );
	engine.start();
	engine.update( 1 / 60 );
	const position = sphere.geometry.getAttribute( 'position' );
	const first = new THREE.Vector3().fromBufferAttribute( position, 0 );
	assert.ok( Math.abs( Math.max( ...first.toArray().map( Math.abs ) ) - .5 ) < 1e-5 );

	box.position.x = 3;
	engine.update( 1 / 60 );
	const moved = new THREE.Vector3().fromBufferAttribute( position, 0 ).applyMatrix4( sphere.matrixWorld );
	assert.ok( moved.x > 2, 'follows the target' );

	engine.stop();
	assert.ok( Math.abs( new THREE.Vector3().fromBufferAttribute( position, 0 ).length() - 2 ) < 1e-5, 'restores rest shape' );
	engine.dispose();

} );

test( 'the plugin template runs in the engine', async () => {

	const scene = new THREE.Scene();
	const box = new THREE.Mesh( new THREE.BoxGeometry() );
	box.userData.spin = true;
	scene.add( box );
	const engine = new Engine( { scene, input: false } );
	await engine.load( { plugins: [ { id: 'my.plugin', source: pluginTemplate( { id: 'my.plugin', name: 'Mine' } ) } ] } );
	engine.start();
	engine.update( .25 );
	assert.ok( Math.abs( box.rotation.y - Math.PI / 2 ) < 1e-6 );
	engine.stop();
	assert.equal( box.rotation.y, 0 );

} );

test( 'the standalone page plays app.json with the hosted engine', () => {

	const html = standalonePage( { title: 'A <show>', base: 'https://example.com/te' } );
	assert.match( html, /A &lt;show&gt;/ );
	assert.match( html, /"three": "https:\/\/example.com\/te\/build\/three.module.js"/ );
	assert.match( html, /import \{ playApp \} from 'https:\/\/example.com\/te\/engine\/index.js'/ );

} );

test( 'create-project scaffolds a folder whose scene and plugin load in the engine', async () => {

	const { execFileSync } = await import( 'node:child_process' );
	const { mkdtempSync, readFileSync, rmSync } = await import( 'node:fs' );
	const { tmpdir } = await import( 'node:os' );
	const { join } = await import( 'node:path' );
	const dir = join( mkdtempSync( join( tmpdir(), 'threeditor-' ) ), 'show' );
	try {

		execFileSync( process.execPath, [ 'tools/create-project.mjs', dir, '--mode', 'installation', '--title', 'Show' ] );
		const app = JSON.parse( readFileSync( join( dir, 'app.json' ), 'utf8' ) );
		assert.equal( app.project.presentation.mode, 'installation' );
		const project = parseProject( app );
		assert.equal( project.scene.getObjectByName( 'Cube' ).position.y, 0.5 );
		assert.ok( project.camera.position.z > 3 );
		const source = readFileSync( join( dir, app.plugins[ 0 ].url ), 'utf8' );
		const engine = new Engine( { scene: project.scene, input: false } );
		await engine.load( { plugins: [ { ...app.plugins[ 0 ], source } ] } );
		assert.deepEqual( engine.plugins.loaded, [ 'project.show' ] );
		engine.dispose();

	} finally {

		rmSync( join( dir, '..' ), { recursive: true, force: true } );

	}

} );

test( 'drape rests a sheet on top of a box and lets its edges fall to the floor', () => {

	const box = new THREE.Mesh( new THREE.BoxGeometry( 1, 1, 1 ) );
	box.position.y = .5;
	const sheet = new THREE.Mesh( new THREE.PlaneGeometry( 4, 4, 20, 20 ).rotateX( - Math.PI / 2 ) );
	sheet.position.y = 3;
	const world = shrinkwrap( THREE, sheet, box, { mode: 'drape', offset: 0, smooth: 10 } );
	const v = new THREE.Vector3();
	let centre = - 1;
	const corner = world[ 1 ]; // vertex 0 is a corner of the sheet
	for ( let i = 0; i < world.length / 3; i ++ ) {

		v.fromArray( world, i * 3 );
		if ( Math.abs( v.x ) < .1 && Math.abs( v.z ) < .1 ) centre = Math.max( centre, v.y );
		if ( Math.abs( v.x ) < .5 && Math.abs( v.z ) < .5 ) assert.ok( v.y >= 1 - 1e-6, 'never inside the box' );

	}
	assert.ok( Math.abs( centre - 1 ) < 1e-6, 'rests on the top face' );
	assert.ok( corner < .2, 'corners fall to the floor' );

} );
