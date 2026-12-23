import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { Engine, Player, Recorder, TakePlayback, addClip, parseProject, reduceKeys, takeToClip } from '../engine/index.js';

function stage() {

	const scene = new THREE.Scene();
	const box = new THREE.Mesh( new THREE.BoxGeometry(), new THREE.MeshBasicMaterial() );
	box.name = 'Box';
	scene.add( box );
	const camera = new THREE.PerspectiveCamera();
	return { scene, box, camera };

}

test( 'scripts run against their object and receive THREE without a global', async () => {

	assert.equal( globalThis.THREE, undefined );
	const { scene, box, camera } = stage();
	const engine = new Engine( { scene, camera, input: false } );
	await engine.load( { scripts: { [ box.uuid ]: [ { name: 'Drift', source: `
		const axis = new THREE.Vector3( 1, 0, 0 );
		function update( event ) { this.position.addScaledVector( axis, event.delta / 1000 ); }
	` } ] } } );
	engine.start();
	engine.update( .25 );
	engine.update( .25 );
	assert.ok( Math.abs( box.position.x - .5 ) < 1e-9 );
	engine.stop();

} );

test( 'host listeners and systems follow the engine lifecycle', async () => {

	const { scene, camera } = stage();
	const engine = new Engine( { scene, camera, input: false } );
	const calls = [];
	engine.on( 'update', event => calls.push( 'update ' + event.time ) );
	await engine.load( { scripts: {} } ); // reloading keeps host listeners
	engine.use( { start: () => calls.push( 'start' ), update: ( e, time ) => calls.push( 'system ' + time ), stop: () => calls.push( 'stop' ) } );
	const removeLater = engine.use( { stop: () => calls.push( 'second stop' ) } );
	engine.start();
	engine.update( .5 );
	engine.stop();
	removeLater();
	assert.deepEqual( calls, [ 'start', 'update 500', 'system 0.5', 'stop', 'second stop' ] );

} );

test( 'timeline clips in scene.userData drive properties during playback', async () => {

	const { scene, box, camera } = stage();
	scene.userData.timeline = { fps: 30, clips: [ {
		id: 'c', name: 'Move', start: 0, duration: 2,
		tracks: [ { target: { kind: 'object', object: box.uuid, property: 'position' }, keys: [
			{ time: 0, value: [ 0, 0, 0 ], interpolation: 'linear' }, { time: 2, value: [ 4, 0, 0 ], interpolation: 'linear' }
		] } ]
	} ] };
	const engine = new Engine( { scene, camera, input: false } );
	await engine.load();
	assert.equal( engine.duration, 2 );
	engine.start();
	engine.update( 1 );
	assert.deepEqual( box.position.toArray(), [ 2, 0, 0 ] );
	engine.seek( 1.5 );
	assert.deepEqual( box.position.toArray(), [ 3, 0, 0 ] );
	engine.stop();
	assert.deepEqual( box.position.toArray(), [ 0, 0, 0 ], 'stopping restores authored values' );

} );

test( 'a recorded take becomes a timeline clip that plays the motion back', async () => {

	const { scene, box, camera } = stage();
	const engine = new Engine( { scene, camera, input: false } );
	await engine.load();
	engine.on( 'update', ( { time } ) => box.position.set( time / 1000, 0, 0 ) );
	const recorder = new Recorder( engine, { fps: 10 } ).track( box, [ 'position' ] );
	engine.start();
	recorder.start();
	for ( let i = 0; i < 20; i ++ ) engine.update( .05 );
	const take = recorder.stop();
	engine.stop();

	assert.ok( Math.abs( take.duration - 1 ) < 1e-9 );
	assert.equal( take.tracks.length, 1 );
	assert.equal( take.tracks[ 0 ].keys.length, 2, 'linear motion reduces to its end keys' );

	addClip( scene, takeToClip( take, { name: 'Take 1', start: 1 } ) );
	const replay = new Engine( { scene, camera, input: false } );
	await replay.load();
	box.position.set( 0, 0, 0 );
	replay.seek( 1.5 );
	assert.ok( Math.abs( box.position.x - .5 ) < 1e-6, 'halfway through the clip' );
	assert.equal( scene.userData.timeline.clips[ 0 ].name, 'Take 1' );

} );

test( 'recorded rotations unwrap across ±π so playback turns the short way', async () => {

	const { scene, box, camera } = stage();
	const engine = new Engine( { scene, camera, input: false } );
	await engine.load();
	engine.on( 'update', ( { time } ) => box.rotation.set( 0, THREE.MathUtils.euclideanModulo( 3 + time / 1000 + Math.PI, Math.PI * 2 ) - Math.PI, 0 ) );
	const recorder = new Recorder( engine, { fps: 20 } ).track( box, [ 'rotation' ] );
	engine.start();
	box.rotation.set( 0, 3, 0 );
	recorder.start();
	for ( let i = 0; i < 10; i ++ ) engine.update( .05 );
	const keys = recorder.stop( { reduce: false } ).tracks[ 0 ].keys;
	for ( let i = 1; i < keys.length; i ++ ) assert.ok( Math.abs( keys[ i ].value[ 1 ] - keys[ i - 1 ].value[ 1 ] ) < .2 );
	assert.ok( keys.at( - 1 ).value[ 1 ] > Math.PI, 'continues past π instead of jumping to -π' );

} );

test( 'stream events replay at their recorded times without being re-recorded', async () => {

	const { scene, camera } = stage();
	const engine = new Engine( { scene, camera, input: false } );
	await engine.load();
	const recorder = new Recorder( engine, { topics: [ 'osc.' ] } );
	engine.start();
	recorder.start();
	engine.update( .2 );
	engine.streams.emit( 'clap', { strength: 2 } );
	engine.streams.publish( 'osc.fader', .75 );
	engine.update( .3 );
	const take = recorder.stop();
	engine.stop();
	assert.deepEqual( take.events.map( e => [ e.name, e.time, e.detail ] ), [ [ 'clap', .2, { strength: 2 } ] ] );
	assert.deepEqual( take.samples.map( s => [ s.topic, s.value ] ), [ [ 'osc.fader', .75 ] ] );

	const heard = [];
	engine.streams.on( 'clap', ( detail ) => heard.push( [ engine.time, detail.strength ] ) );
	const echo = new Recorder( engine );
	engine.use( new TakePlayback( take ) );
	engine.start();
	echo.start();
	engine.update( .1 );
	assert.deepEqual( heard, [] );
	engine.update( .15 );
	assert.deepEqual( heard, [ [ .25, 2 ] ] );
	assert.equal( engine.streams.get( 'osc.fader' ), .75 );
	assert.deepEqual( echo.stop().events, [], 'replayed events are not captured again' );

} );

test( 'reduceKeys keeps holds for discrete values', () => {

	const keys = [ 0, 1, 2, 3 ].map( time => ( { time, value: time < 2, interpolation: 'linear' } ) );
	assert.deepEqual( reduceKeys( keys ).map( key => [ key.time, key.value ] ), [ [ 0, true ], [ 2, false ], [ 3, false ] ] );

} );

test( 'parseProject reads an editor export without a renderer', () => {

	const { scene, box, camera } = stage();
	scene.userData.mainCamera = camera.uuid;
	scene.add( camera );
	const json = { project: { renderer: 'WebGLRenderer' }, scene: scene.toJSON(), camera: new THREE.PerspectiveCamera().toJSON(), scripts: { [ box.uuid ]: [] } };
	const project = parseProject( json );
	assert.equal( project.camera.uuid, camera.uuid );
	assert.ok( project.director.isCamera );
	assert.ok( project.scene.getObjectByName( 'Box' ) );
	assert.deepEqual( project.timeline, { fps: 30, clips: [] } );

} );

test( 'addScript attaches source or handlers to objects outside the loaded scene', async () => {

	const { scene, camera } = stage();
	const host = new THREE.Object3D();
	const engine = new Engine( { scene, camera, input: false } );
	await engine.load();
	const log = [];
	const removeSource = engine.addScript( host, { source: `
		let spins = 0;
		function start() { spins = 0; }
		function update( event ) { this.rotation.y += event.delta / 1000; spins ++; }
		function stop() { this.userData.spins = spins; }
	` } );
	engine.start();
	const removeHandlers = engine.addScript( host, { start() { log.push( 'start ' + this.uuid.length ); }, update() { log.push( 'tick' ); } } );
	engine.update( .5 );
	removeHandlers();
	engine.update( .5 );
	assert.ok( Math.abs( host.rotation.y - 1 ) < 1e-9 );
	assert.deepEqual( log, [ 'start 36', 'tick' ] );
	removeSource();
	assert.equal( host.userData.spins, 2, 'detaching while playing runs stop' );
	engine.update( .5 );
	assert.ok( Math.abs( host.rotation.y - 1 ) < 1e-9 );
	engine.stop();

} );

test( 'parseProject keeps source independent of runtime edits', () => {

	const { scene } = stage();
	const project = parseProject( { scene: scene.toJSON(), camera: new THREE.PerspectiveCamera().toJSON() } );
	addClip( project.scene, { id: 'x', name: 'Live', start: 0, duration: 1, tracks: [] } );
	project.scene.userData.note = 'runtime';
	assert.equal( project.source.scene.object.userData?.timeline, undefined );
	assert.equal( project.source.scene.object.userData?.note, undefined );

} );

test( 'a script’s own music keeps the time, and its picture lives on while it rests', async () => {

	const { scene, camera } = stage();
	const engine = new Engine( { scene, camera, input: false } );
	await engine.load( {} );
	engine.start();
	const heard = [], player = Object.assign( Object.create( Player.prototype ), { engine, transport: null, onTransport: transport => heard.push( transport ) } );
	const rests = [], music = { time: 0, playing: false, still: delta => rests.push( delta ) };
	player.setTransport( music );
	player.advance( music, .016 );
	player.advance( music, .016 );
	Object.assign( music, { time: .1, playing: true } );
	player.advance( music, .016 );
	assert.equal( engine.time, .1 );
	music.time = 20;
	player.advance( music, .016 );
	assert.equal( engine.time, 20 );
	assert.deepEqual( rests, [ .016 ] );
	player.setTransport( null );
	assert.deepEqual( heard, [ music, null ] );
	engine.stop();

} );

test( 'a followed clock plays small steps and seeks jumps, steps back and edits', async () => {

	const { scene, camera } = stage();
	const engine = new Engine( { scene, camera, input: false } );
	const calls = [];
	engine.use( { update: ( e, time, delta ) => calls.push( [ 'update', time, delta ] ), seek: ( e, time ) => calls.push( [ 'seek', time ] ) } );
	await engine.load( {} );
	engine.start();
	const player = { engine }, advance = clock => Player.prototype.advance.call( player, clock, .016 );
	advance( { time: 4, playing: false } );
	advance( { time: 4, playing: false } );
	advance( { time: 4.125, playing: true } );
	advance( { time: 1, playing: true } );
	advance( { time: 1, playing: false, changed: true } );
	assert.deepEqual( calls, [ [ 'seek', 4 ], [ 'update', 4.125, .125 ], [ 'seek', 1 ], [ 'seek', 1 ] ] );

	// A system that loops by seeking the engine back is not pulled forward again.
	engine.use( { update: ( e, time ) => { if ( time >= 2 ) e.seek( time - 2 ); } } );
	advance( { time: 1.9, playing: false } );
	calls.length = 0;
	for ( const time of [ 2.1, 2.2, 2.3 ] ) advance( { time, playing: true } );
	assert.ok( Math.abs( engine.time - .3 ) < 1e-9 );
	assert.deepEqual( calls.map( call => call[ 0 ] ), [ 'update', 'seek', 'update', 'update' ] );
	engine.stop();

} );
