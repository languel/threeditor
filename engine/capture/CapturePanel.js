import { MediaStreams } from '../streams/MediaStreams.js';
import { CameraCapture } from './CameraCapture.js';
import { CaptureSession } from './CaptureSession.js';
import { BodyCapture } from './BodyCapture.js';
import { FaceCapture } from './FaceCapture.js';

// The controls of a capture project. A scene asks for them with
//
//   scene.userData.capture = { mode: 'face', head: uuid }
//   scene.userData.capture = { mode: 'body', rig: uuid }
//   scene.userData.capture = { mode: 'camera', camera: uuid }
//
// so the tool and the scene are one project, in the phone view and when published.

const modes = {
	face: { Driver: FaceCapture, name: 'Face', start: 'Start with my face', waiting: 'Hold the phone so your whole face shows.', calibrate: 'Face forward', countdown: 3, limits: [ 0, 10, 20 ] },
	body: { Driver: BodyCapture, name: 'Body', start: 'Start with my body', waiting: 'Stand the phone up and step back until your whole body shows.', calibrate: 'Stand here', countdown: 5, limits: [ 10, 20, 40, 0 ] },
	camera: { Driver: CameraCapture, name: 'Camera', start: 'Hold the camera', waiting: 'Waiting for the motion sensors…', calibrate: 'Back to start', countdown: 3, limits: [ 0, 10, 20 ],
		steadiness: [ [ 'Handheld', .04 ], [ 'Steady', .14 ], [ 'Floating', .45 ] ] }
};

const css = `
.capture{position:absolute;left:0;right:0;bottom:calc(env(safe-area-inset-bottom,0px) + var(--player-bar,0px));z-index:19;box-sizing:border-box;padding:8px max(12px,env(safe-area-inset-right,0px)) 8px max(12px,env(safe-area-inset-left,0px));color:#fff;font:16px/1.35 system-ui,sans-serif;color-scheme:dark;-webkit-user-select:none;user-select:none}
.capture [hidden]{display:none!important}
.capture p{width:fit-content;margin:0 0 8px;padding:4px 10px;border-radius:8px;background:rgb(32 34 38/.8)}
.capture p:empty{display:none}
.capture div{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.capture button,.capture select{min-height:44px;padding:0 14px;border:1px solid #565a61;border-radius:8px;background:rgb(32 34 38/.86);color:inherit;font:inherit}
.capture select{flex:none;width:auto}
.capture button:disabled{opacity:.45}
.capture .main{border-color:#fff;background:#fff;color:#111;font-weight:600}
.capture .record{border-color:#e5484d;background:#e5484d;color:#fff;font-weight:600}
.capture video{position:absolute;right:max(12px,env(safe-area-inset-right,0px));bottom:100%;width:84px;max-height:112px;border-radius:8px;object-fit:cover;background:#000}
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
	let calibrated = false, seen = 0, opened = false;
	let phase = 'idle', message = '', timer, frame, limit = mode.limits[ 0 ], facing = driver.facing, rate = 0;

	const style = el( document.head, 'style', css );
	const panel = el( container, 'section', '', { class: 'capture', 'data-player-controls': '', 'aria-label': mode.name + ' capture' } );
	const video = el( panel, 'video', '', { playsinline: '', 'aria-label': 'Your camera' } );
	video.muted = video.playsInline = true;
	const status = el( panel, 'p', '', { role: 'status' } );
	const count = el( panel, 'output', '', { class: 'count' } );
	const row = el( panel, 'div' );
	const button = ( parent, text, action, kind ) => {

		const control = el( parent, 'button', text, { type: 'button', ...( kind && { class: kind } ) } );
		control.onclick = action;
		return control;

	};
	const start = button( row, mode.start, () => begin(), 'main' );
	const record = button( row, 'Record', () => phase === 'live' ? countdown() : session.stop(), 'record' );
	const rest = button( row, mode.calibrate, () => { if ( ! calibrate() ) say( mode.waiting ); } );
	const length = el( row, 'select', '', { 'aria-label': 'Length of the take' } );
	for ( const seconds of mode.limits ) length.add( new Option( seconds ? seconds + ' seconds' : 'Until I stop', seconds ) );
	length.onchange = () => { limit = Number( length.value ); };
	const flip = button( row, 'Other camera', () => { facing = facing === 'user' ? 'environment' : 'user'; begin(); } );
	const steady = mode.steadiness && el( row, 'select', '', { 'aria-label': 'Steadiness' } );
	for ( const [ name, seconds ] of mode.steadiness ?? [] ) steady.add( new Option( name, seconds, false, seconds === driver.steadiness ) );
	if ( steady ) steady.onchange = () => { driver.steadiness = Number( steady.value ); };
	const takes = el( row, 'div', '', { class: 'takes' } );

	const session = new CaptureSession( engine, driver, { name: mode.name, onChange: timeline => {

		// The host keeps the project file; tell it what a take added.
		if ( timeline ) streams.emit( 'capture.change', { timeline } );
		if ( phase === 'recording' && ! session.recording ) {

			phase = 'review';
			message = '';

		}
		show();

	} } );
	const detach = engine.use( session );

	function say( text ) { message = text; show(); }

	function show() {

		const tracking = [ 'live', 'counting', 'recording' ].includes( phase );
		if ( driver.surface ) driver.surface.hidden = ! tracking;
		video.hidden = ! tracking || ! driver.tracker;
		video.style.transform = facing === 'user' ? 'scaleX(-1)' : '';
		start.hidden = tracking || phase === 'opening';
		start.textContent = phase === 'review' || session.takes.length && opened ? 'Go live again' : mode.start;
		record.hidden = ! [ 'live', 'recording' ].includes( phase );
		record.textContent = phase === 'recording' ? 'Stop' : 'Record';
		record.disabled = phase === 'live' && ! driver.ready;
		rest.hidden = length.hidden = phase !== 'live';
		flip.hidden = phase !== 'live' || ! driver.tracker;
		if ( steady ) steady.hidden = phase !== 'live';
		takes.hidden = [ 'opening', 'counting', 'recording' ].includes( phase );
		const list = session.takes;
		takes.replaceChildren();
		for ( const take of list ) button( takes, take.name.replace( mode.name + ' take', 'Take' ), () => { phase = 'review'; session.choose( take.id ); } ).setAttribute( 'aria-pressed', String( ! take.mute && ! session.live ) );
		const playing = ! session.live && list.find( take => ! take.mute );
		if ( playing ) button( takes, 'Delete', () => { if ( confirm( `Delete ${ playing.name }?` ) ) session.remove( playing.id ); } );
		status.textContent = message || ( phase === 'recording' ? 'Recording ' + session.recorder.now().toFixed( 0 ) + ' s' + ( limit ? ' of ' + limit : '' ) :
			phase === 'live' ? driver.ready ? driver.status ?? `Tracking ${ rate } times a second` : mode.waiting :
				phase === 'review' && playing ? `Playing ${ playing.name }.` : phase === 'idle' ? settings.intro || '' : '' );

	}

	async function begin() {

		streams.emit( 'capture.play' ); // a paused host has to run again
		if ( opened && driver.facing === facing ) return live();
		phase = 'opening';
		say( driver.tracker ? 'Waiting for the camera…' : mode.waiting );
		try {

			if ( ! driver.tracker ) {

				await driver.open( container );
				if ( closed ) return driver.close();
				opened = true;
				return live();

			}
			if ( ! navigator.mediaDevices?.getUserMedia ) throw new Error( 'The camera needs a secure (https) page.' );
			driver.facing = facing;
			await media.start( video, { camera: true, facingMode: facing } );
			if ( ! media.tracker ) {

				say( 'Loading the tracker. The first time takes a moment…' );
				await media.track( driver.tracker );

			}
			if ( closed ) return media.stop();
			opened = true;
			live();

		} catch ( error ) {

			phase = session.takes.length ? 'review' : 'idle';
			say( error.name === 'NotAllowedError' ? driver.permission ?? 'The camera is blocked. Allow it for this site in your browser settings, then try again.' : 'Could not start: ' + error.message );

		}

	}

	function live() {

		driver.mirror = facing === 'user';
		phase = 'live';
		session.goLive();
		say( '' );

	}

	// Scripts can take the pose of this moment as neutral too.
	function calibrate() {

		if ( ! driver.calibrate() ) return false;
		calibrated = true;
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
		if ( ! opened || ! session.live ) return;
		if ( media.tracker ) try { media.tick( now ); } catch ( error ) { console.error( error ); }
		if ( now - since > 500 ) {

			rate = Math.round( ( media.tracked - counted ) * 1000 / ( now - since ) ) || 0;
			counted = media.tracked;
			since = now;
			// Begin from the way the performer first looks at the phone.
			seen = driver.neutral ?? driver.ready ? seen + 1 : 0;
			if ( ! calibrated && phase === 'live' && seen > 2 ) calibrate();
			show();

		}

	} )();
	show();

	return () => {

		closed = true;
		clearTimeout( timer );
		cancelAnimationFrame( frame );
		detach();
		driver.close?.();
		void media.track( '' );
		media.stop();
		panel.remove();
		style.remove();

	};

}
