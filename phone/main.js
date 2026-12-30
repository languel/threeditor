import { bringsTransport, playApp, presentationSettings } from '../engine/index.js';
import { exampleCatalog } from '../editor/js/ExampleCatalog.js';
import { ProjectLibrary } from '../editor/js/ProjectLibrary.js';
import { field, h } from './dom.js';
import { Editing, scriptFields } from './edit.js';
import { fromRecord, mountFiles, readProjectFile, readProjectURL, toFile, toRecord } from './project.js';

// The phone view: open a project, play it full screen, look around, tune it
// and make light edits by touch. Playback is the engine's own playApp, so a
// piece behaves here as it does on its published page.

const $ = id => document.getElementById( id );
const editorBase = new URL( '../editor/', import.meta.url );
const library = new ProjectLibrary();
const details = { Low: 1, Medium: 1.5, High: 3 };
const stored = { get detail() { try { return localStorage.getItem( 'phone/detail' ); } catch { return null; } }, set detail( value ) { try { localStorage.setItem( 'phone/detail', value ); } catch { /* private browsing */ } } };
let detail = details[ stored.detail ] ? stored.detail : 'Medium';
let project = null, unsaved = false;
let opened = 0; // rises when a project is opened or left
let session = 0; // rises whenever the stage changes, so late loads give up
let player = null, mounted = null, editing = null, clock = null;
let messages = [];

let toastTimer;
function toast( text ) {

	$( 'toast' ).textContent = text;
	clearTimeout( toastTimer );
	toastTimer = setTimeout( () => { $( 'toast' ).textContent = ''; }, 4500 );

}

// A phone has no console, so keep what a piece reports for the ⋯ sheet.
const nativeError = console.error;
const note = text => { if ( project && messages.at( - 1 ) !== text ) messages = [ ...messages, text ].slice( - 30 ); };
console.error = ( ...values ) => {

	nativeError( ...values );
	note( values.map( value => value?.message ?? String( value ) ).join( ' ' ).slice( 0, 500 ) );

};
window.addEventListener( 'error', event => note( event.message ) );
window.addEventListener( 'unhandledrejection', event => note( event.reason?.message ?? String( event.reason ) ) );

// --- Projects ------------------------------------------------------------------

async function home() {

	const row = ( title, load ) => h( 'button', { class: 'row', onclick: () => open( load ) }, title );
	const folder = entries => entries.map( entry => entry.children ?
		h( 'details', { open: entry.title === 'Capture' }, h( 'summary', {}, entry.title[ 0 ].toUpperCase() + entry.title.slice( 1 ) ), ...folder( entry.children ) ) :
		row( entry.title, () => readProjectURL( new URL( entry.file, editorBase ), {
			title: entry.title, assets: ( entry.assets || [] ).map( asset => [ 'assets/' + asset.path, new URL( asset.file, editorBase ).href ] )
		} ) ) );
	const rank = entry => entry.children ? + ( entry.title === 'Capture' ) : 2; // single pieces, then Capture, then the other folders
	const examples = [ h( 'h2', {}, 'Examples' ), ...folder( [ ...exampleCatalog ].sort( ( a, b ) => rank( b ) - rank( a ) ) ) ];
	$( 'projects' ).replaceChildren( ...examples );
	try {

		const saved = await library.list();
		if ( saved.length ) $( 'projects' ).replaceChildren( h( 'h2', {}, 'Saved in this browser' ), ...saved.map( entry => row( entry.path, async () => {

			const record = await library.get( entry.path );
			if ( ! record ) throw new Error( 'This saved project is no longer here.' );
			return fromRecord( record );

		} ) ), ...examples );

	} catch { /* Private browsing may have no storage. The examples still open. */ }

}

async function open( load ) {

	const request = ++ opened;
	document.body.classList.add( 'playing' );
	$( 'home' ).hidden = true;
	$( 'stage' ).hidden = false;
	wait( 'Opening the project…' );
	try {

		const next = await load();
		if ( request !== opened ) return;
		project = next;
		unsaved = false;
		if ( ! history.state?.phone ) history.pushState( { phone: true }, '' ); // Back leaves the piece, not the page
		await play();

	} catch ( error ) {

		if ( request !== opened ) return;
		nativeError( error );
		leave();
		toast( error.message );

	}

}

function close() {

	session ++;
	editing?.dispose();
	editing = clock = null;
	const renderer = player?.renderer;
	player?.close();
	if ( renderer?.isWebGLRenderer ) renderer.forceContextLoss(); // phones allow only a few at a time
	player = null;
	mounted?.release();
	mounted = null;
	clearTimeout( idleTimer );
	$( 'stage' ).replaceChildren();
	$( 'stage' ).classList.remove( 'idle', 'editing' );

}

function leave() {

	opened ++;
	close();
	project = null;
	messages = [];
	$( 'stage' ).hidden = true;
	$( 'home' ).hidden = false;
	document.body.classList.remove( 'playing' );
	if ( document.fullscreenElement ) document.exitFullscreen();
	home();

}

const mayLeave = () => ! unsaved || confirm( 'Leave without saving your changes?' );
function back() {

	if ( ! mayLeave() ) return;
	unsaved = false;
	leave();
	if ( history.state?.phone ) history.back();

}
window.addEventListener( 'popstate', () => {

	if ( ! project ) return;
	if ( mayLeave() ) leave();
	else history.pushState( { phone: true }, '' );

} );
window.addEventListener( 'beforeunload', event => { if ( unsaved ) event.preventDefault(); } );

// --- Stage -----------------------------------------------------------------------

function wait( text ) {

	$( 'stage' ).querySelector( '.wait' )?.remove();
	if ( text ) $( 'stage' ).append( h( 'p', { class: 'wait', role: 'status' }, text ), h( 'div', { id: 'top', class: 'bar' }, h( 'button', { 'aria-label': 'Back to projects', onclick: back }, '‹' ) ) );
	else $( 'stage' ).querySelector( '#top' )?.remove();

}

// Load the project onto an empty stage. Returns false if the stage moved on.
async function load( options ) {

	close();
	const request = session;
	wait( 'Loading ' + project.title + '…' );
	const files = mounted = mountFiles( project );
	const container = h( 'div', { id: 'piece' } );
	$( 'stage' ).prepend( container );
	const next = await playApp( files.json, undefined, { container, ...options } );
	if ( request !== session ) {

		next.close();
		return false;

	}
	player = window.player = next;
	player.setPixelRatio( Math.min( devicePixelRatio, details[ detail ] ) );
	wait( null );
	return true;

}

let idleTimer;
function wake() {

	$( 'stage' ).classList.remove( 'idle' );
	clearTimeout( idleTimer );
	idleTimer = setTimeout( () => {

		if ( clock?.playing && ! $( 'stage' ).querySelector( '.sheet' ) && ! $( 'stage' ).querySelector( '.bar :focus-visible' ) ) $( 'stage' ).classList.add( 'idle' );

	}, 3500 );

}
// Gestures that move a virtual camera leave the bars hidden; a tap brings them back.
for ( const type of [ 'pointerdown', 'pointermove', 'click', 'keydown' ] ) window.addEventListener( type, event => {

	if ( clock && ( type === 'click' || ! event.target.closest?.( '.capture-touch' ) ) ) wake();

}, true );

function time( seconds ) {

	const s = Math.max( 0, Math.floor( seconds ) );
	return Math.floor( s / 60 ) + ':' + String( s % 60 ).padStart( 2, '0' );

}

async function play() {

	// The bars take the place of the page's own chrome; a start screen stays,
	// because sound and motion sensors need that first tap.
	const { startOverlay, startLabel } = presentationSettings( project.json.project.presentation );
	const onControl = ( { uuid, index, name, value } ) => {

		const script = project.json.scripts[ uuid ][ index ];
		script.paramValues = { ...script.paramValues, [ name ]: value };
		if ( script.parameters && name in script.parameters ) script.parameters = { ...script.parameters, [ name ]: value };
		unsaved = true;

	};
	if ( ! await load( { onControl, transport: false, presentation: { mode: 'page', startOverlay, startLabel, wakeLock: true } } ) ) return;

	const current = player;
	const own = clock = { time: 0, playing: true, changed: false };
	let last = performance.now(), frames = 0, counted = last;
	const run = () => player.follow( () => {

		const now = performance.now();
		const { transport } = player;
		if ( transport ) {

			// Music that a script plays keeps the time.
			own.time = transport.time;
			if ( own.playing !== transport.playing ) setPlaying( transport.playing );

		} else if ( own.playing ) own.time += Math.min( ( now - last ) / 1000, .1 );
		last = now;
		frames ++;
		if ( now - counted >= 500 ) {

			own.rate = Math.round( frames * 1000 / ( now - counted ) );
			frames = 0;
			counted = now;
			tick();

		}
		const { changed } = own;
		own.changed = false;
		return { time: own.time, playing: own.playing, changed };

	} );
	run();

	const brings = bringsTransport( project.json.scripts );
	const duration = () => player.transport?.duration || player.engine.duration;
	const layer = $( 'stage' );
	const pause = h( 'button', { onclick: () => {

		const { transport } = player;
		if ( transport ) transport.playing ? transport.pause() : transport.play();
		else setPlaying( ! own.playing );
		wake();

	} }, 'Pause' );
	function setPlaying( playing ) {

		own.playing = playing;
		pause.textContent = playing ? 'Pause' : 'Play';

	}
	const scrub = ( brings || duration() > 0 ) && h( 'input', { type: 'range', min: 0, max: duration() || 1, step: 'any', value: 0, 'aria-label': 'Time in the piece', oninput: () => {

		own.time = scrub.valueAsNumber;
		if ( ! player.transport ) own.changed = true;
		output.value = time( own.time );

	}, onchange: () => player.transport?.seek( scrub.valueAsNumber ) } );
	const output = h( 'output', {}, '0:00' );
	const title = h( 'span', { class: 'title' }, project.title );
	const tick = () => {

		const at = current.time;
		output.value = time( at );
		if ( scrub && ! scrub.matches( ':active' ) ) {

			scrub.max = duration() || 1;
			scrub.value = Math.min( at, duration() );

		}
		title.textContent = own.showRate ? `${ own.rate } frames a second` : project.title;

	};
	const look = h( 'button', { 'aria-pressed': 'false', onclick: () => {

		let surface = $( 'look' );
		if ( surface ) {

			surface.remove();
			player.look( null );

		} else {

			surface = h( 'div', { id: 'look', 'data-player-controls': '' } );
			layer.append( surface );
			player.look( surface );

		}
		look.setAttribute( 'aria-pressed', String( Boolean( $( 'look' ) ) ) );

	} }, 'Look around' );
	const tunable = Object.entries( project.json.scripts || {} ).some( ( [ , scripts ] ) => scriptFields( scripts ).length );
	const restart = () => {

		player.stop();
		own.time = 0;
		last = performance.now();
		player.play();
		run();

	};

	layer.append(
		h( 'div', { id: 'top', class: 'bar', 'data-player-controls': '' },
			h( 'button', { 'aria-label': 'Back to projects', onclick: back }, '‹' ), title,
			h( 'button', { onclick: () => edit().catch( failed ) }, 'Edit' ),
			h( 'button', { 'aria-label': 'More', onclick: () => more( own, restart, tick ) }, '⋯' ) ),
		h( 'div', { id: 'bottom', class: 'bar', 'data-player-controls': '' }, pause, scrub || h( 'span', { class: 'space' } ), output,
			// A piece with its own orbit camera already answers to touch.
			! player.engine.cameraOptions && ! player.opticalSource && look,
			tunable && h( 'button', { onclick: tune }, 'Tune' ) )
	);
	// A capture project records into the scene that is playing. Keep the takes in the project.
	player.streams.on( 'capture.play', () => { if ( ! own.playing ) pause.click(); } );
	player.streams.on( 'capture.change', ( { timeline } ) => {

		if ( ! project.json.scene.object.userData ) project.json.scene.object.userData = {};
		project.json.scene.object.userData.timeline = structuredClone( timeline );
		unsaved = true;
		if ( scrub ) scrub.max = player.engine.duration;

	} );
	const inputs = layer.querySelector( '.player-streams' );
	if ( inputs ) inputs.open = true;
	const failures = player.engine.addons?.errors || [];
	if ( failures.length ) toast( `Add-on ${ failures[ 0 ].id } did not start: ${ failures[ 0 ].message }` );
	wake();

}

async function edit() {

	if ( ! await load( { presentation: { mode: 'page' }, autoplay: false, controls: false } ) ) return;
	const layer = $( 'stage' );
	layer.classList.add( 'editing' );
	layer.append( h( 'div', { id: 'top', class: 'bar' },
		h( 'button', { 'aria-label': 'Back to projects', onclick: back }, '‹' ), h( 'span', { class: 'title' }, project.title ),
		h( 'button', { onclick: () => save().catch( failed ) }, 'Save' ),
		h( 'button', { class: 'primary', onclick: () => play().catch( failed ) }, 'Play' ) ) );
	editing = new Editing( { player, json: project.json, layer, onChange: () => { unsaved = true; } } );

}

function failed( error ) {

	console.error( error );
	toast( error.message );

}

// --- Sheets ---------------------------------------------------------------------

function sheet( title, ...content ) {

	$( 'stage' ).querySelector( '.sheet' )?.remove();
	const box = h( 'section', { class: 'sheet', 'aria-label': title, 'data-player-controls': '' },
		h( 'header', {}, h( 'h2', {}, title ), h( 'button', { onclick: () => { box.remove(); wake(); } }, 'Close' ) ), ...content );
	$( 'stage' ).append( box );
	return box;

}

function tune() {

	const groups = Object.entries( project.json.scripts ).flatMap( ( [ uuid, scripts ] ) => {

		const fields = scriptFields( scripts, ( index, name, value ) => {

			unsaved = true;
			player.setScriptParameters( uuid, index, { [ name ]: value } );

		} );
		const object = player.scene.getObjectByProperty( 'uuid', uuid );
		return fields.length ? [ h( 'h3', {}, object?.name || object?.type || 'Script' ), ...fields ] : [];

	} );
	sheet( 'Tune', ...groups );

}

function more( own, restart, tick ) {

	const root = document.documentElement;
	sheet( project.title,
		h( 'div', { class: 'buttons' },
			h( 'button', { onclick: restart }, 'Restart' ),
			root.requestFullscreen && h( 'button', { onclick: () => ( document.fullscreenElement ? document.exitFullscreen() : root.requestFullscreen() ).catch( failed ) }, 'Full screen' ),
			h( 'button', { onclick: () => save().catch( failed ) }, 'Save in this browser' ),
			h( 'button', { onclick: () => share().catch( failed ) }, 'Send a copy' ) ),
		field( { label: 'Detail', value: detail, options: Object.keys( details ) }, value => {

			stored.detail = detail = value;
			player.setPixelRatio( Math.min( devicePixelRatio, details[ detail ] ) );

		} ),
		field( { label: 'Show frame rate', value: Boolean( own.showRate ) }, value => { own.showRate = value; tick(); } ),
		! root.requestFullscreen && ! navigator.standalone && h( 'p', {}, 'For full screen on this phone, use Share, then Add to Home Screen, and open threeditor from there.' ),
		h( 'h3', {}, 'Messages' ),
		...( messages.length ? messages.map( text => h( 'p', {}, text ) ) : [ h( 'p', {}, 'No errors so far.' ) ] )
	);

}

async function save() {

	let { path } = project;
	if ( ! path ) {

		const name = prompt( 'Save in this browser as', project.title );
		if ( ! name ) return;
		path = name.trim().replace( /[\\/]+/g, '-' );
		if ( ( await library.list() ).some( entry => entry.path === path ) && ! confirm( `Replace the saved project “${ path }”?` ) ) return;

	}
	await library.save( await toRecord( project, path ) );
	project.path = path;
	project.title = path.split( '/' ).at( - 1 );
	unsaved = false;
	navigator.storage?.persist?.();
	toast( 'Saved in this browser.' );

}

let copy = null;
async function share() {

	const file = await toFile( project );
	if ( navigator.canShare?.( { files: [ file ] } ) ) {

		try { return await navigator.share( { files: [ file ] } ); } catch ( error ) { if ( error.name === 'AbortError' ) return; }

	}
	if ( copy ) URL.revokeObjectURL( copy );
	copy = URL.createObjectURL( file );
	h( 'a', { href: copy, download: file.name } ).click();

}

// --- Start ------------------------------------------------------------------------

$( 'file' ).onchange = () => {

	const [ file ] = $( 'file' ).files;
	$( 'file' ).value = '';
	if ( file ) open( () => readProjectFile( file ) );

};

// A project runs its own scripts, so one from another site waits for a yes.
function openLink( address ) {

	const url = new URL( address, location.href );
	if ( ! /^https?:$/.test( url.protocol ) ) return toast( 'Use a link that starts with https.' );
	if ( url.origin !== location.origin && ! confirm( `This project runs code from ${ url.host }, with access to the projects saved in this browser. Open it?` ) ) return;
	open( () => readProjectURL( url ) );

}
$( 'link' ).onsubmit = event => {

	event.preventDefault();
	openLink( new FormData( event.target ).get( 'url' ) );

};

home();
const linked = new URLSearchParams( location.search ).get( 'project' );
if ( linked ) openLink( linked );
