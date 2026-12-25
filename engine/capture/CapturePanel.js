import { MediaStreams } from '../streams/MediaStreams.js';
import { CameraCapture, steering } from './CameraCapture.js';
import { CaptureSession } from './CaptureSession.js';
import { BodyCapture } from './BodyCapture.js';
import { FaceCapture } from './FaceCapture.js';
import { FigureCapture } from './FigureCapture.js';
import { filmTime, loadFilms } from './Films.js';

// The controls of a capture project. A scene asks for them with
//
//   scene.userData.capture = { mode: 'face', head: uuid }
//   scene.userData.capture = { mode: 'body', rig: uuid }
//   scene.userData.capture = { mode: 'figure', rig: uuid, face: uuid }
//   scene.userData.capture = { mode: 'camera', camera: uuid }
//
// A face, body or figure can also follow recorded film, with
//
//   films: { list: [ { title, url, credit, page, in, out } ], catalog: url }
//
// The first film starts by itself, unless autoplay is false. The scene can show what 'capture.video' holds.
// so the tool and the scene are one project: in the editor, in the phone view and when published.

const modes = {
	face: { Driver: FaceCapture, name: 'Face', start: 'Start with my face', waiting: 'Show your whole face to the camera.', calibrate: 'Face forward', countdown: 3, limits: [ 0, 10, 20 ] },
	body: { Driver: BodyCapture, name: 'Body', start: 'Start with my body', waiting: 'Show your shoulders and arms, or step back until your whole body shows.', calibrate: 'Set my pose', countdown: 5, limits: [ 10, 20, 40, 0 ] },
	figure: { Driver: FigureCapture, name: 'Figure', start: 'Start with my body and face', waiting: 'Show your face, shoulders and arms, or step back until your whole body shows.', calibrate: 'Set my pose', countdown: 5, limits: [ 10, 20, 40, 0 ] },
	camera: { Driver: CameraCapture, name: 'Camera', start: 'Hold the camera', waiting: 'Waiting for the motion sensors…', calibrate: 'Back to start', countdown: 3, limits: [ 0, 10, 20 ],
		steadiness: [ [ 'Handheld', .04 ], [ 'Steady', .14 ], [ 'Floating', .45 ] ] }
};

// A host page may color all its buttons. These lie over a picture and have to stay legible.
const css = `
.capture{position:absolute;left:0;right:0;bottom:calc(env(safe-area-inset-bottom,0px) + var(--player-bar,0px));z-index:19;box-sizing:border-box;padding:8px max(12px,env(safe-area-inset-right,0px)) 8px max(12px,env(safe-area-inset-left,0px));color:#fff;font:16px/1.35 system-ui,sans-serif;color-scheme:dark;-webkit-user-select:none;user-select:none}
.capture [hidden]{display:none!important}
.capture p{width:fit-content;margin:0 0 8px;padding:4px 10px;border-radius:8px;background:rgb(32 34 38/.8)}
.capture p:empty{display:none}
.capture div{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.capture :is(button,select){min-height:44px;padding:0 14px;border:1px solid #565a61;border-radius:8px;background:rgb(32 34 38/.86)!important;color:#fff!important;font:inherit}
.capture select{flex:none;align-items:center;width:auto;max-width:min(100%,340px)}
.capture a{color:inherit}
.capture button:disabled{opacity:.45}
.capture .main{border-color:#fff;background:#fff!important;color:#111!important;font-weight:600}
.capture .record{border-color:#e5484d;background:#e5484d!important;color:#fff!important;font-weight:600}
.capture video{position:absolute;right:max(12px,env(safe-area-inset-right,0px));bottom:100%;width:84px;max-height:112px;border-radius:8px;object-fit:cover;background:#000}
@media (min-width:700px){.capture video{width:176px;max-height:176px}}
.capture .count{position:fixed;inset:0;display:grid;place-content:center;font-size:min(50vw,40vh);font-weight:700;pointer-events:none}
.capture-touch{position:absolute;inset:0;z-index:5;touch-action:none;-webkit-user-select:none;user-select:none}
.capture-touch i{position:absolute;left:-28px;top:-28px;width:56px;height:56px;box-sizing:border-box;border:2px solid #fff;border-radius:50%;opacity:.6;pointer-events:none}
.capture-touch i[hidden]{display:none}
.capture .takes{flex-basis:100%}
.capture .takes button{min-width:44px}
.capture .takes [aria-pressed=true]{border-color:#fff}
`;

function el( parent, tag, text = '', attributes = {} ) {

	const element = document.createElement( tag );
	element.textContent = text;
	for ( const [ key, value ] of Object.entries( attributes ) ) element.setAttribute( key, value );
	parent.append( element );
	return element;

}

export function mountCapture( container, player ) {

	const { engine, scene, streams } = player;
	const settings = scene.userData.capture, mode = modes[ settings?.mode ];
	if ( ! mode ) return () => {};
	const driver = new mode.Driver( { engine, player, scene, streams, settings } );
	const media = new MediaStreams( streams );
	media.interval = 30;
	const touch = matchMedia( '(pointer: coarse)' ).matches;
	let calibrated = 0, seen = 0, opened = '', cameras = [], deviceId = '';
	let phase = 'idle', message = '', timer, frame, limit = mode.limits[ 0 ], facing = driver.facing, rate = 0;

	const style = el( document.head, 'style', css );
	const panel = el( container, 'section', '', { class: 'capture', 'data-player-controls': '', 'aria-label': mode.name + ' capture' } );
	const video = el( panel, 'video', '', { playsinline: '', 'aria-label': 'Your camera' } );
	video.muted = video.playsInline = true;
	const status = el( panel, 'p', '', { role: 'status' } );
	const count = el( panel, 'output', '', { class: 'count' } );
	const row = el( panel, 'div' );
	const films = driver.tracker && settings.films, sources = films && el( row, 'select', '', { 'aria-label': 'Performer' } );
	let film = films?.list?.[ 0 ] ?? null, shown = '', request = 0, before = - 1;
	const button = ( parent, text, action, kind ) => {

		const control = el( parent, 'button', text, { type: 'button', ...( kind && { class: kind } ) } );
		control.onclick = action;
		return control;

	};
	const start = button( row, mode.start, () => begin(), 'main' );
	const record = button( row, 'Record', () => phase !== 'live' ? session.stop() : film ? recordFilm() : countdown(), 'record' );
	const rest = button( row, mode.calibrate, () => { if ( ! calibrate() ) say( driver.waiting ?? mode.waiting ); } );
	const length = el( row, 'select', '', { 'aria-label': 'Length of the take' } );
	for ( const seconds of mode.limits ) length.add( new Option( seconds ? seconds + ' seconds' : 'Until I stop', seconds ) );
	length.onchange = () => { limit = Number( length.value ); length.blur(); };
	// A phone has a front and a back camera. A computer may have several webcams.
	const flip = button( row, 'Other camera', () => { facing = facing === 'user' ? 'environment' : 'user'; begin(); } );
	const webcam = el( row, 'select', '', { 'aria-label': 'Webcam' } );
	webcam.onchange = () => { deviceId = webcam.value; webcam.blur(); begin(); };
	const steer = driver.steer && el( row, 'select', '', { 'aria-label': 'Steer with' } );
	const ways = { tilt: 'Steer by tilting', head: 'Steer with my head', hand: touch ? 'Steer by dragging' : 'Steer with mouse and keys' };
	if ( steer ) {

		for ( const way of steering() ) steer.add( new Option( ways[ way ], way ) );
		steer.value = driver.steer;
		steer.onchange = () => {

			driver.steer = steer.value;
			calibrated = 0;
			steer.blur(); // so the keys walk again
			if ( phase === 'live' ) begin();
			else show();

		};

	}
	const steady = mode.steadiness && el( row, 'select', '', { 'aria-label': 'Steadiness' } );
	for ( const [ name, seconds ] of mode.steadiness ?? [] ) steady.add( new Option( name, seconds, false, seconds === driver.steadiness ) );
	if ( steady ) steady.onchange = () => { driver.steadiness = Number( steady.value ); steady.blur(); };
	const takes = el( row, 'div', '', { class: 'takes' } );

	const session = new CaptureSession( engine, driver, { name: mode.name, onChange: timeline => {

		// The host keeps the project file; tell it what a take added.
		if ( timeline ) streams.emit( 'capture.change', { timeline } );
		if ( phase === 'recording' && ! session.recording ) {

			phase = 'review';
			message = '';

		}
		if ( ! session.live ) void showTake();
		show();

	} } );
	const detach = engine.use( session );

	function say( text ) { message = text; show(); }

	function show() {

		const tracking = [ 'live', 'counting', 'recording' ].includes( phase );
		if ( driver.surface ) driver.surface.hidden = ! tracking;
		video.hidden = ! tracking || ! driver.tracker || Boolean( film );
		video.style.transform = facing === 'user' && ! film ? 'scaleX(-1)' : '';
		start.hidden = tracking || phase === 'opening';
		start.textContent = phase === 'review' || session.takes.length && opened ? film ? 'Track the film again' : 'Go live again' : film ? 'Track the film' : mode.start;
		if ( sources ) sources.disabled = phase === 'recording' || phase === 'counting';
		record.hidden = ! [ 'live', 'recording' ].includes( phase );
		record.textContent = phase === 'recording' ? 'Stop' : 'Record';
		record.disabled = phase === 'live' && ! driver.ready;
		rest.hidden = length.hidden = phase !== 'live' || Boolean( film );
		const choice = phase === 'live' && ! film && driver.tracker && cameras.length > 1;
		flip.hidden = ! choice || ! touch || Boolean( steer );
		webcam.hidden = ! choice || touch;
		if ( steer ) steer.hidden = tracking && phase !== 'live' || phase === 'opening';
		if ( steady ) steady.hidden = phase !== 'live';
		takes.hidden = [ 'opening', 'counting', 'recording' ].includes( phase );
		const list = session.takes;
		takes.replaceChildren();
		for ( const take of list ) button( takes, take.name.replace( mode.name + ' take', 'Take' ), () => { phase = 'review'; session.choose( take.id ); } ).setAttribute( 'aria-pressed', String( ! take.mute && ! session.live ) );
		const playing = ! session.live && list.find( take => ! take.mute );
		if ( playing ) button( takes, 'Delete', () => { if ( confirm( `Delete ${ playing.name }?` ) ) session.remove( playing.id ); } );
		status.textContent = message || ( phase === 'recording' ? 'Recording ' + session.recorder.now().toFixed( 0 ) + ' s' + ( limit ? ' of ' + Math.round( limit ) : '' ) :
			phase === 'live' ? driver.ready ? driver.status ?? `Tracking ${ rate } times a second` : film ? 'Looking for the performer…' : driver.waiting ?? mode.waiting :
				phase === 'review' && playing ? `Playing ${ playing.name }.` : phase === 'idle' ? settings.intro || '' : '' );
		if ( film?.credit ) {

			status.append( status.textContent && ' · ' );
			if ( /^https?:/.test( film.page ) ) el( status, 'a', film.credit, { href: film.page, target: '_blank', rel: 'noopener' } );
			else status.append( film.credit );

		}

	}

	// --- Film ---

	const own = films && el( panel, 'input', '', { type: 'file', accept: 'video/*', hidden: '' } );
	const offered = [];
	function offer( parent, item ) { parent.append( new Option( item.title, offered.push( item ) - 1 ) ); }
	if ( films ) {

		video.loop = true;
		for ( const item of films.list ?? [] ) offer( sources, item );
		sources.add( new Option( 'My camera', 'camera' ) );
		sources.add( new Option( 'A video of mine…', 'file' ) );
		if ( films.catalog ) loadFilms( films.catalog ).then( found => {

			const known = new Set( offered.map( item => item.url ) ), more = found.filter( item => ! known.has( item.url ) );
			if ( ! more.length || closed ) return;
			const group = el( sources, 'optgroup', '', { label: films.catalogTitle || 'More films' } );
			for ( const item of more ) offer( group, item );

		} ).catch( error => console.warn( 'The film catalog could not be read:', error.message ) );
		sources.onchange = () => {

			const { value } = sources;
			sources.blur();
			if ( value === 'file' ) { own.click(); return pick(); }
			follow( value === 'camera' ? null : offered[ value ] );

		};
		own.onchange = () => {

			const [ file ] = own.files;
			own.value = '';
			if ( ! file ) return;
			const item = { title: file.name, url: URL.createObjectURL( file ), local: true };
			offer( sources, item );
			follow( item );

		};

	}
	// Show the performer that is in use.
	function pick() { if ( sources ) sources.value = film ? offered.findIndex( item => item.url === film.url ) : 'camera'; }

	function follow( next ) {

		film = next;
		pick();
		return begin();

	}

	async function openFilm() {

		if ( shown === film.url ) return;
		const { url, in: from = 0 } = film, mine = ++ request;
		streams.clear( 'vision.' );
		shown = url;
		try { await media.start( video, { url } ); }
		catch ( error ) {

			if ( mine === request ) shown = '';
			throw new Error( error.name === 'NotAllowedError' ? 'press the button to let the film play.' : 'the film could not be loaded.' );

		}
		if ( mine !== request || closed ) return;
		if ( from ) video.currentTime = from;
		streams.publish( 'capture.video', video );

	}

	// A take plays with the film it follows.
	async function showTake() {

		const take = session.playing;
		if ( ! films || ! take?.film || take.film.url === film?.url && shown === film.url ) return;
		opened = '';
		film = offered.find( item => item.url === take.film.url ) ?? take.film;
		if ( ! offered.includes( film ) ) offer( sources, film );
		pick();
		try { await openFilm(); } catch ( error ) { say( 'This take plays without its film: ' + error.message ); }

	}

	function runFilm() {

		if ( ! film || ! video.videoWidth || shown !== film.url ) return;
		const { in: from = 0, out = video.duration } = film, take = session.playing;
		if ( take?.film?.url === film.url ) {

			const moving = engine.time !== before, time = filmTime( take, engine.time, from, out );
			before = engine.time;
			if ( moving === video.paused ) moving ? video.play().catch( () => {} ) : video.pause();
			if ( ! video.seeking && Math.abs( video.currentTime - time ) > ( moving ? .25 : .02 ) ) video.currentTime = time;

		} else {

			if ( video.paused ) video.play().catch( () => {} );
			if ( ! video.seeking && ( video.currentTime < from - .1 || video.currentTime > out ) ) video.currentTime = from;

		}

	}

	// The whole film, from its first frame.
	function recordFilm() {

		const { in: from = 0, out = video.duration } = film;
		phase = 'counting';
		say( '' );
		video.addEventListener( 'seeked', () => {

			if ( closed || phase !== 'counting' ) return;
			phase = 'recording';
			const { title, url, credit, page, local } = film;
			session.about = local ? {} : { film: { title, url, credit, page, in: from, out } };
			limit = Math.max( 1, out - from - .05 );
			session.record( limit );
			show();

		}, { once: true } );
		video.currentTime = from;

	}

	async function begin() {

		streams.emit( 'capture.play' ); // a paused host has to run again
		const wanted = film, source = film ? film.url : [ driver.steer, driver.tracker && facing, driver.tracker && deviceId ].join();
		if ( opened === source ) return live();
		phase = 'opening';
		say( film ? 'Opening the film…' : driver.tracker ? 'Waiting for the camera…' : driver.waiting ?? mode.waiting );
		try {

			await driver.open?.( container );
			if ( closed ) return driver.close?.();
			if ( film ) await openFilm();
			else if ( driver.tracker ) await openCamera();
			else media.stop();
			if ( closed ) return media.stop();
			if ( film !== wanted ) return; // another performer was chosen meanwhile
			if ( driver.tracker && ! media.tracker ) await openTracker();
			if ( closed || film !== wanted ) return;
			opened = source;
			live();

		} catch ( error ) {

			if ( closed || film !== wanted ) return;
			if ( ! film ) media.stop();
			opened = '';
			const reason = error.name === 'NotAllowedError' ? driver.permission ?? 'The camera is blocked. Allow it for this site in your browser settings, then try again.' : 'Could not start: ' + error.message;
			// The virtual camera needs no webcam.
			if ( driver.steer === 'head' ) {

				driver.steer = steer.value = 'hand';
				await begin();
				return say( reason + ' Until then, steer with ' + ( touch ? 'a finger.' : 'the mouse and W A S D.' ) );

			}
			phase = session.takes.length ? 'review' : 'idle';
			say( reason );

		}

	}

	async function openCamera() {

		if ( ! navigator.mediaDevices?.getUserMedia ) throw new Error( 'The camera needs a secure (https) page.' );
		driver.facing = facing;
		shown = '';
		request ++;
		streams.clear( 'capture.video' );
		await media.start( video, { camera: true, deviceId, facingMode: facing } );
		// Their names are known once one is allowed.
		cameras = ( await navigator.mediaDevices.enumerateDevices?.() ?? [] ).filter( device => device.kind === 'videoinput' );
		webcam.replaceChildren( ...cameras.map( ( camera, index ) => new Option( camera.label || 'Webcam ' + ( index + 1 ), camera.deviceId ) ) );
		webcam.value = media.stream?.getVideoTracks()[ 0 ]?.getSettings().deviceId ?? deviceId;
		if ( films ) streams.publish( 'capture.video', video );

	}

	async function openTracker() {

		say( 'Loading the tracker. The first time takes a moment…' );
		await media.track( driver.tracker );

	}

	function live() {

		driver.mirror = facing === 'user' && ! film;
		if ( films ) {

			driver.film = Boolean( film );
			driver.reset?.();
			session.about = {};
			limit = Number( length.value );
			calibrated = 0;

		}
		phase = 'live';
		session.goLive();
		say( '' );

	}

	// Scripts can take the pose of this moment as neutral too.
	function calibrate( first = false ) {

		if ( ! driver.calibrate( first ) ) return false;
		calibrated ||= 1;
		streams.emit( 'capture.calibrate' );
		return true;

	}

	function countdown() {

		let left = mode.countdown;
		phase = 'counting';
		say( '' );
		( function next() {

			count.textContent = left || '';
			if ( left -- ) timer = setTimeout( next, 1000 );
			else {

				phase = 'recording';
				session.record( limit || Infinity );
				show();

			}

		} )();

	}

	// Tracking runs beside the scene, so a take also follows a paused view.
	let counted = 0, since = performance.now(), closed = false;
	( function tick( now = performance.now() ) {

		frame = requestAnimationFrame( tick );
		runFilm();
		if ( ! session.live && media.tracked > counted ) {

			// What was seen last is over.
			counted = media.tracked;
			streams.clear( 'vision.' );

		}
		if ( ! opened || ! session.live ) return;
		if ( media.tracker && driver.tracker ) try { media.tick( now ); } catch ( error ) { console.error( error ); }
		if ( now - since > 500 ) {

			rate = Math.round( ( media.tracked - counted ) * 1000 / ( now - since ) ) || 0;
			counted = media.tracked;
			since = now;
			// Begin from the way the performer first faces the camera, and again
			// once a better pose shows, such as the whole body after the shoulders.
			const pose = Number( driver.neutral ?? driver.ready );
			seen = pose > calibrated ? seen + 1 : 0;
			if ( phase === 'live' && ! film && seen > 2 && calibrate( true ) ) calibrated = pose;
			show();

		}

	} )();
	show();
	if ( film ) void ( films.autoplay !== false ? begin() : openFilm().catch( error => say( 'Could not start: ' + error.message ) ) );

	return () => {

		closed = true;
		clearTimeout( timer );
		cancelAnimationFrame( frame );
		detach();
		driver.close?.();
		void media.track( '' );
		media.stop();
		streams.clear( 'capture.video' );
		for ( const item of offered ) if ( item.local ) URL.revokeObjectURL( item.url );
		panel.remove();
		style.remove();

	};

}
