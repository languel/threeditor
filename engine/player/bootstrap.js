import * as THREE from 'three';
import { ColorEnvironment } from 'three/addons/environments/ColorEnvironment.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Player } from './Player.js';
import { mountPlayerStreams } from '../streams/PlayerStreams.js';

// Play an editor App export full-window (or inside options.container) and
// return the Player. Published pages call this from index.html.
async function playApp( json, importModule, { container = document.body, fullWindow = container === document.body, controls = true } = {} ) {

	window.THREE ??= THREE; // for modules that scripts import themselves
	const player = new Player( { importModule } );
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
	player.play();
	if ( fullWindow ) window.addEventListener( 'resize', resize );
	else new ResizeObserver( resize ).observe( container );
	return player;

}

export { playApp };
