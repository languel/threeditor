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
async function playApp( json, importModule, { container = document.body, fullWindow = container === document.body, controls = true, presentation = json.project?.presentation, resolveAddon, resolvePlugin } = {} ) {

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
	if ( controls ) mountPlayerStreams( container, scene, player.streams );
	player.presentation = applyPresentation( presentation, {
		container, title: json.project?.title || '',
		restart: () => { player.stop(); player.play(); }
	} );
	await player.presentation.started;
	player.play();
	if ( fullWindow ) window.addEventListener( 'resize', resize );
	else new ResizeObserver( resize ).observe( container );
	return player;

}

export { playApp };
