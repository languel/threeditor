// A host three.js app that owns its renderer, scene and loop, and uses the
// threeditor engine to run an imported project, a host script and a recorder.
import * as THREE from 'three';
import { Engine, Recorder, addClip, createCameraController, loadProject, takeToClip } from '../../engine/index.js';

const ui = Object.fromEntries( [ 'record', 'play', 'takes', 'download', 'status', 'error' ].map( id => [ id, document.getElementById( id ) ] ) );

// --- The host app: its own renderer, scene and props ------------------------
const renderer = new THREE.WebGLRenderer( { antialias: true } );
renderer.setPixelRatio( devicePixelRatio );
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.shadowMap.enabled = true;
document.body.prepend( renderer.domElement );

const world = new THREE.Scene();
const marker = new THREE.Mesh( new THREE.TorusGeometry( .7, .08, 12, 48 ), new THREE.MeshStandardMaterial( { color: 0xf2c14e, emissive: 0x6a4400 } ) );
marker.position.set( 0, 3.2, 0 );
world.add( marker );

try {

	// --- Import an editor project under the host scene -----------------------
	const project = await loadProject( '../fox-follow/scene.json' );
	world.add( project.scene );
	world.background = project.scene.background;
	world.fog = project.scene.fog;

	// Fly the project's director camera, so recorded moves target a camera
	// the editor knows. Its follow-camera script stays off: the host navigates.
	const camera = project.director;
	camera.position.set( 10, 7, 14 );
	camera.lookAt( 0, 1, 0 );
	const scripts = Object.fromEntries( Object.entries( project.scripts ).filter( ( [ uuid ] ) => uuid !== camera.uuid ) );
	const engine = new Engine( { scene: project.scene, camera, renderer } );
	await engine.load( { scripts, plugins: project.plugins } ); // the project's runtime plugins, if any

	const resize = () => {

		renderer.setSize( innerWidth, innerHeight );
		camera.aspect = innerWidth / innerHeight;
		camera.updateProjectionMatrix();

	};
	addEventListener( 'resize', resize );
	resize();

	// --- A host script, attached from code -----------------------------------
	engine.addScript( marker, {
		update( { time } ) {

			this.rotation.set( Math.PI / 2, 0, time / 900 );
			this.position.y = 3.2 + Math.sin( time / 600 ) * .25;

		}
	} );

	// --- Navigation: the engine's camera controller, driven by the host ------
	let controls = null;
	const navigate = on => {

		controls?.dispose();
		controls = on ? createCameraController( camera, renderer.domElement, { mode: 'orbit', target: [ 0, 1, 0 ] } ) : null;

	};
	navigate( true );

	// --- Recording and playback ----------------------------------------------
	const recorder = new Recorder( engine, { fps: 30 } ).track( camera, [ 'position', 'rotation', 'fov' ] );
	const takes = [];
	let playbackEnd = 0;

	ui.record.addEventListener( 'click', () => {

		if ( ! recorder.recording ) {

			recorder.start();
			ui.record.textContent = 'Stop';
			ui.record.classList.add( 'recording' );
			ui.play.disabled = true;
			ui.status.textContent = 'Recording the camera…';
			return;

		}
		const take = recorder.stop();
		const clip = takeToClip( take, { name: 'Camera take ' + ( takes.length + 1 ) } );
		takes.push( clip );
		const item = document.createElement( 'li' );
		item.textContent = `${ clip.name } · ${ take.duration.toFixed( 1 ) } s · ${ take.tracks.reduce( ( n, track ) => n + track.keys.length, 0 ) } keys`;
		ui.takes.append( item );
		ui.record.textContent = 'Record';
		ui.record.classList.remove( 'recording' );
		ui.play.disabled = ui.download.disabled = false;
		ui.status.textContent = 'Take saved. Play it back or record another.';

	} );

	// A take plays as a timeline clip placed at the current time. Navigation
	// pauses so the controller does not fight the clip for the camera.
	ui.play.addEventListener( 'click', () => {

		const take = takes.at( - 1 );
		const timeline = project.scene.userData.timeline;
		if ( timeline ) timeline.clips = timeline.clips.filter( clip => ! clip.replay );
		addClip( project.scene, { ...structuredClone( take ), id: crypto.randomUUID(), start: engine.time, replay: true } );
		navigate( false );
		playbackEnd = engine.time + take.duration;
		ui.record.disabled = ui.play.disabled = true;
		ui.status.textContent = 'Playing ' + take.name + '…';

	} );

	// Download the project with the takes laid end to end on its timeline.
	ui.download.addEventListener( 'click', () => {

		const json = structuredClone( project.source );
		const timeline = json.scene.object.userData.timeline ??= { fps: 30, clips: [] };
		let start = Math.max( 0, ...timeline.clips.map( clip => clip.start + clip.duration ) );
		for ( const take of takes ) {

			timeline.clips.push( { ...structuredClone( take ), start } );
			start += take.duration;

		}
		const link = document.createElement( 'a' );
		link.href = URL.createObjectURL( new Blob( [ JSON.stringify( json ) ], { type: 'application/json' } ) );
		link.download = 'scene.json';
		link.click();
		setTimeout( () => URL.revokeObjectURL( link.href ) );

	} );

	// --- The host loop ---------------------------------------------------------
	const clock = new THREE.Clock();
	engine.start();
	renderer.setAnimationLoop( () => {

		const delta = clock.getDelta();
		engine.update( delta );
		if ( playbackEnd && engine.time >= playbackEnd ) {

			playbackEnd = 0;
			navigate( true );
			ui.record.disabled = ui.play.disabled = false;
			ui.status.textContent = 'Done. Orbit again or record another take.';

		}
		controls?.update( delta );
		engine.render( () => renderer.render( world, camera ) );

	} );
	ui.status.textContent = 'Ready.';
	window.demo = { engine, recorder, project, camera, takes };

} catch ( error ) {

	console.error( error );
	ui.error.textContent = error.message;
	ui.error.hidden = false;

}
