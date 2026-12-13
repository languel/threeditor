import { Player } from '../../engine/index.js';

const player = new Player();
window.player = player; // for the console
const pause = document.querySelector( '#pause' );
let playing = false;

try {

	const response = await fetch( './scene.json' );
	if ( ! response.ok ) throw new Error( 'Could not load the ghost fox scene.' );
	await player.load( await response.json() );
	document.body.prepend( player.dom );
	const resize = () => player.setSize( innerWidth, innerHeight );
	addEventListener( 'resize', resize );
	resize();
	player.play();
	playing = true;
	pause.disabled = false;
	pause.addEventListener( 'click', () => {

		if ( playing ) player.stop();
		else player.play();
		playing = ! playing;
		pause.textContent = playing ? 'Pause' : 'Resume';

	} );

} catch ( error ) {

	console.error( error );
	const message = document.querySelector( '#error' );
	message.textContent = error.message;
	message.hidden = false;

}
