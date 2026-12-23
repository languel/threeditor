import * as THREE from 'three';
import { ColorEnvironment } from 'three/addons/environments/ColorEnvironment.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Player } from './Player.js';
import { mountPlayerStreams } from '../streams/PlayerStreams.js';
import { applyPresentation, presentationSettings } from './Presentation.js';
import { mountControls } from './Controls.js';

// Play an editor App export full-window (or inside options.container) and
// return the Player. Published pages call this from index.html.
// presentation overrides json.project.presentation (see Presentation.js);
// resolveAddon resolves relative add-on urls (default: against the page).
// onControl( { uuid, index, name, value } ) hears what a viewer sets in the
// control stack (see Controls.js).
// transport: false leaves a script's own play button and slider to the host.
// autoplay: false loads the piece and leaves it still. player.close() ends it
// and releases everything, for pages that open one piece after another.
async function playApp( json, importModule, { container = document.body, fullWindow = container === document.body, controls = true, presentation = json.project?.presentation, autoplay = true, transport = true, onControl, resolveAddon, resolvePlugin } = {} ) {

	resolveAddon ??= resolvePlugin; // the name before add-ons

	window.THREE ??= THREE; // for modules that scripts import themselves
	const player = new Player( { importModule, resolveAddon } );
	await player.load( json );
	const scene = player.getScene();
	const renderer = player.getRenderer();
	renderer.setClearColor( 0xaaaaaa );
	if ( json.environmentType === 'Default' && ! scene.environment && renderer.isWebGLRenderer ) {

		const pmrem = new THREE.PMREMGenerator( renderer );
		const environment = scene.background?.isColor ? new ColorEnvironment( scene.background ) : new RoomEnvironment();
		scene.environment = pmrem.fromScene( environment, 0.04 ).texture;
		environment.dispose();
		pmrem.dispose();

	}

	const resize = () => fullWindow ? player.setSize( window.innerWidth, window.innerHeight ) :
		player.setSize( container.clientWidth, container.clientHeight );
	resize();
	container.appendChild( player.dom );
	const closeInputs = controls && mountPlayerStreams( container, scene, player.streams );
	const { mountCapture } = controls && scene.userData.capture ? await import( '../capture/CapturePanel.js' ) : {};
	const closeCapture = mountCapture?.( container, player );
	// An unattended installation keeps its screen clean until someone asks.
	const stack = controls && mountControls( container, player, json.scripts, { onChange: onControl, transport, hidden: presentationSettings( presentation ).mode === 'installation' } );
	player.presentation = applyPresentation( presentation, {
		container, title: json.project?.title || '',
		restart: () => { player.stop(); player.play(); }
	} );
	const observer = fullWindow ? null : new ResizeObserver( resize );
	if ( fullWindow ) window.addEventListener( 'resize', resize );
	else observer.observe( container );
	let closed = false;
	player.close = () => {

		if ( closed ) return;
		closed = true;
		window.removeEventListener( 'resize', resize );
		observer?.disconnect();
		if ( closeInputs ) closeInputs();
		closeCapture?.();
		if ( stack ) stack.dispose();
		player.presentation.dispose();
		player.dispose();
		player.dom.remove();

	};
	await player.presentation.started;
	if ( autoplay && ! closed ) player.play();
	return player;

}

export { playApp };
