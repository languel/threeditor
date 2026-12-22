import * as THREE from 'three';
import { ColorEnvironment } from 'three/addons/environments/ColorEnvironment.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Player } from './Player.js';
import { mountPlayerStreams } from '../streams/PlayerStreams.js';
import { applyPresentation } from './Presentation.js';

// Play an editor App export full-window (or inside options.container) and
// return the Player. Published pages call this from index.html.
// presentation overrides json.project.presentation (see Presentation.js);
// resolveAddon resolves relative add-on urls (default: against the page).
// autoplay: false loads the piece and leaves it still. player.close() ends it
// and releases everything, for pages that open one piece after another.
async function playApp( json, importModule, { container = document.body, fullWindow = container === document.body, controls = true, presentation = json.project?.presentation, autoplay = true, resolveAddon, resolvePlugin } = {} ) {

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
		player.presentation.dispose();
		player.dispose();
		player.dom.remove();

	};
	await player.presentation.started;
	if ( autoplay && ! closed ) player.play();
	return player;

}

export { playApp };
