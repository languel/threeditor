import { Player } from '../../engine/index.js';
import { canFilm, film } from './lib/film.js';
import { PIECES } from './lib/pieces.js';

// The page round the highlights and the whole dances: play, scrub, look around, record. The dance is the timeline of a
// project file, ?dance=yellow-1 for one, and the costumes and sets are made by its script (ballet.editor.js), which says "ballet.ready" on the stream bus when they are done.

const $ = id => document.getElementById( id );
const player = new Player();
const fail = error => {

	console.error( error );
	$( 'note' ).hidden = true;
	$( 'error' ).textContent = error.message;
	$( 'error' ).hidden = false;

};
const wanted = new URLSearchParams( location.search ).get( 'dance' ), piece = PIECES.find( one => one.id === wanted ) ?? PIECES[ 0 ];
for ( const { id, title } of PIECES ) $( 'piece' ).add( new Option( title, id, false, id === piece.id ) );
$( 'piece' ).addEventListener( 'change', () => { location.search = $( 'piece' ).value === PIECES[ 0 ].id ? '' : `?dance=${ $( 'piece' ).value }`; } );
$( 'edit' ).href = `../../editor/#file=../demos/triadic-ballet/${ piece.file }`;
const ROWS = { yellow: '#f2c40f', rose: '#f29fae', black: '#6d6675', title: '#e9e4d8' };

try {

	const response = await fetch( `./${ piece.file }` );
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
	const toggle = () => recording ? null : transport.playing ? transport.pause() : transport.play();
	$( 'play' ).disabled = false;
	$( 'play' ).addEventListener( 'click', toggle );
	addEventListener( 'keydown', event => {

		if ( event.target.closest?.( 'button, a, select, input:not(#seek)' ) || event.metaKey || event.ctrlKey ) return;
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

	// Writes the reel to a file, picture by picture.
	$( 'record' ).disabled = ! canFilm();
	$( 'record' ).addEventListener( 'click', async () => {

		if ( recording ) return recording.abort();
		recording = new AbortController();
		$( 'record' ).textContent = 'Stop · 0 %';
		transport.pause();
		player.renderer.setAnimationLoop( null ); // the film draws its own pictures
		player.setPixelRatio( 1 );
		player.setSize( 1440, 1080 );
		Object.assign( player.canvas.style, { width: '100%', height: '100%' } );
		try {

			const { blob } = await film( {
				canvas: player.canvas, draw: time => player.render( time ), duration, signal: recording.signal,
				sound: ballet.music.muted ? null : await ballet.music.render(),
				progress: part => { $( 'record' ).textContent = `Stop · ${ Math.round( part * 100 ) } %`; }
			} );
			const link = document.createElement( 'a' );
			link.href = URL.createObjectURL( blob );
			link.download = piece === PIECES[ 0 ] ? 'triadic-ballet.mp4' : `triadic-ballet-${ piece.id }.mp4`;
			link.click();
			setTimeout( () => URL.revokeObjectURL( link.href ), 60000 );

		} catch ( error ) {

			if ( error.name !== 'AbortError' ) { console.error( error ); $( 'note' ).textContent = `The video could not be made: ${ error.message }`; $( 'note' ).hidden = false; }

		}
		recording = null;
		$( 'record' ).textContent = 'Record video';
		resize();
		player.play();

	} );

	function refresh() {

		requestAnimationFrame( refresh );
		const { time } = transport, here = sections.findLast( one => time >= one.start ) ?? sections[ 0 ];
		$( 'play' ).textContent = transport.playing ? 'Pause' : 'Play';
		$( 'title' ).textContent = here.title;
		$( 'time' ).textContent = `${ clock( time ) } / ${ clock( duration ) }${ here.film ? ` · film ${ clock( here.film[ 0 ] + time - here.start ) }` : '' }`;
		$( 'head' ).style.left = `${ time / duration * 100 }%`;
		if ( document.activeElement !== $( 'seek' ) || transport.playing ) $( 'seek' ).value = time;

	}
	refresh();

} catch ( error ) { fail( error ); }
