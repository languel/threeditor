import { Player } from '../../engine/index.js';

// The page round the highlights: play, scrub, look around, record. The dance is scene.json's timeline, and the costumes
// and sets are made by its script (ballet.editor.js), which says "ballet.ready" on the stream bus when they are done.

const $ = id => document.getElementById( id );
const player = new Player();
const fail = error => {

	console.error( error );
	$( 'note' ).hidden = true;
	$( 'error' ).textContent = error.message;
	$( 'error' ).hidden = false;

};
const ROWS = { yellow: '#f2c40f', rose: '#f29fae', black: '#6d6675', title: '#e9e4d8' };

try {

	const response = await fetch( './scene.json' );
	if ( ! response.ok ) throw new Error( 'Could not load the ballet’s scene.' );
	const ready = new Promise( ( resolve, reject ) => {

		player.streams.on( 'ballet.ready', event => resolve( event.detail ?? event ) );
		player.streams.on( 'ballet.error', event => reject( event.detail ?? event ) );

	} );
	const json = await response.json();
	await player.load( json );
	$( 'screen' ).prepend( player.dom );
	const ballet = await ready, { sections } = ballet;
	const duration = sections.at( - 1 ).start + sections.at( - 1 ).duration;
	window.triadic = { player, ballet }; // for the console

	// The film's own shape, 4:3, as large as the window allows.
	let recording = null;
	const resize = () => {

		if ( recording ) return;
		const { clientWidth: w, clientHeight: h } = document.querySelector( 'main' ), width = Math.floor( Math.min( w, h * 4 / 3 ) );
		player.setPixelRatio( Math.min( devicePixelRatio, 2 ) );
		player.setSize( width, Math.floor( width * 3 / 4 ) );

	};
	addEventListener( 'resize', resize );
	resize();
	player.play();
	$( 'note' ).hidden = true;

	const { transport } = ballet;
	for ( const { id, title, duration: long } of sections ) {

		const part = document.createElement( 'i' );
		part.style.flex = `${ long } 1 0`;
		part.style.background = ROWS[ id.split( '-' )[ 0 ] ];
		part.title = title;
		$( 'rows' ).append( part );

	}
	const clock = s => `${ Math.floor( s / 60 ) }:${ String( Math.floor( s % 60 ) ).padStart( 2, '0' ) }`;
	const toggle = () => transport.playing ? transport.pause() : transport.play();
	$( 'play' ).disabled = false;
	$( 'play' ).addEventListener( 'click', toggle );
	addEventListener( 'keydown', event => {

		if ( event.target.closest?.( 'button, a, input:not(#seek)' ) || event.metaKey || event.ctrlKey ) return;
		if ( event.code === 'Space' ) { event.preventDefault(); toggle(); }

	} );
	$( 'seek' ).max = duration;
	$( 'seek' ).addEventListener( 'input', () => transport.seek( Number( $( 'seek' ).value ) ) );
	$( 'sound' ).addEventListener( 'click', () => {

		ballet.music.muted = ! ballet.music.muted;
		$( 'sound' ).setAttribute( 'aria-pressed', ! ballet.music.muted );

	} );
	$( 'look' ).addEventListener( 'click', () => {

		const on = $( 'hand' ).hidden;
		$( 'hand' ).hidden = ! on;
		player.look( on ? $( 'hand' ) : null, { target: [ 0, 1, 0 ] } );
		$( 'look' ).setAttribute( 'aria-pressed', on );

	} );

	// Records what is played, picture and sound, from the start to the end.
	$( 'record' ).addEventListener( 'click', async () => {

		if ( recording ) return recording.stop();
		const type = [ 'video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm' ].find( one => MediaRecorder.isTypeSupported( one ) );
		player.setPixelRatio( 1 );
		player.setSize( 1440, 1080 );
		Object.assign( player.canvas.style, { width: '100%', height: '100%' } );
		await ballet.music.prepare();
		transport.pause();
		transport.seek( 0 );
		const picture = player.canvas.captureStream( 60 ), chunks = [];
		if ( ! ballet.music.muted ) for ( const track of ballet.music.stream.getAudioTracks() ) picture.addTrack( track );
		recording = new MediaRecorder( picture, { mimeType: type, videoBitsPerSecond: 24e6 } );
		recording.ondataavailable = event => chunks.push( event.data );
		recording.onstop = () => {

			recording = null;
			transport.pause();
			$( 'record' ).textContent = 'Record video';
			const link = document.createElement( 'a' );
			link.href = URL.createObjectURL( new Blob( chunks, { type } ) );
			link.download = `triadic-ballet.${ type.includes( 'mp4' ) ? 'mp4' : 'webm' }`;
			link.click();
			setTimeout( () => URL.revokeObjectURL( link.href ), 60000 );
			resize();

		};
		$( 'record' ).textContent = 'Stop recording';
		recording.start( 1000 );
		transport.play();

	} );

	function refresh() {

		requestAnimationFrame( refresh );
		const { time } = transport, here = sections.findLast( one => time >= one.start ) ?? sections[ 0 ];
		$( 'play' ).textContent = transport.playing ? 'Pause' : 'Play';
		$( 'title' ).textContent = here.title;
		$( 'time' ).textContent = `${ clock( time ) } / ${ clock( duration ) }${ here.film ? ` · film ${ clock( here.film[ 0 ] + time - here.start ) }` : '' }`;
		$( 'head' ).style.left = `${ time / duration * 100 }%`;
		if ( document.activeElement !== $( 'seek' ) || transport.playing ) $( 'seek' ).value = time;
		if ( recording && ! transport.playing && time >= duration - .05 ) recording.stop();

	}
	refresh();

} catch ( error ) { fail( error ); }
