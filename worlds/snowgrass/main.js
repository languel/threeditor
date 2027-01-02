import * as THREE from 'three';
import { APP } from '../../editor/js/libs/app.js';

window.THREE = THREE;
const player = window.player = new APP.Player();

try {

	const response = await fetch( './scene.json', { cache: 'no-cache' } );
	if ( ! response.ok ) throw new Error( 'Could not load the snowgrass scene.' );
	await player.load( await response.json() );
	document.body.prepend( player.dom );
	const resize = () => player.setSize( innerWidth, innerHeight );
	addEventListener( 'resize', resize );
	resize();
	player.play();

} catch ( error ) {

	console.error( error );
	const message = document.querySelector( '#error' );
	message.textContent = error.message;
	message.hidden = false;

}
