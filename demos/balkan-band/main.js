import { Vector3 } from 'three';
import { Player } from '../../engine/index.js';

// The page round the scene (balkan-skein, balkan-oneline and balkan-forms use it too): which tune, play and pause, and the camera's two views (the band, or one player).
// The band itself is the scene's own script (scene.json, "Band"), which puts its API on the stream bus as "band".

const $ = id => document.getElementById( id );
const player = new Player();
// (a phone's innerWidth widens to what lies on the page, this canvas too: the page's own box does not)
const wide = () => document.documentElement.clientWidth, tall = () => document.documentElement.clientHeight;
const fail = error => {

	console.error( error );
	$( 'error' ).textContent = error.message;
	$( 'error' ).hidden = false;

};

try {

	const response = await fetch( './scene.json' );
	if ( ! response.ok ) throw new Error( 'Could not load the band’s scene.' );
	const ready = new Promise( ( resolve, reject ) => {

		player.streams.on( 'band.ready', event => resolve( event.detail ?? event ) );
		player.streams.on( 'band.error', event => reject( event.detail ?? event ) );

	} );
	const json = await response.json();
	// The page opens its own tune, and never starts by itself.
	const asked = new URLSearchParams( location.hash.slice( 1 ) );
	const script = Object.values( json.scripts ).flat().find( s => s.name === 'Band' );
	script.parameters.autoplay = false;
	const usualLook = { Dust: 'dust', Instruments: 'forms' }[ script.parameters.look ] ?? 'stage', name = document.title.split( ' · ' ).at( - 1 );
	if ( asked.get( 'tune' ) ) script.parameters.tune = asked.get( 'tune' );
	await player.load( json );
	document.body.prepend( player.dom );
	const resize = () => {

		player.setSize( wide(), tall() );
		if ( ! theirs ) frame( focus, true );

	};
	// (theirs: the view has been moved by hand, and is not to be framed again until something is asked for)
	let focus = null, move = null, theirs = false;

	// ---- the camera
	const camera = () => player.engine.camera;
	const target = () => player.engine.controller?.target;
	let band = null;
	function frame( channel, now = false ) {

		focus = channel;
		theirs = false;
		$( 'wide' ).hidden = channel === null;
		const places = band?.places() ?? [];
		if ( ! places.length || ! target() ) return;
		const one = places.find( p => p.channel === channel );
		const cam = camera(), tan = Math.tan( cam.fov * Math.PI / 360 ), aspect = wide() / tall();
		const at = new Vector3(), from = new Vector3();
		if ( one ) {

			const facing = Math.atan2( - one.x, 9 - one.z );
			const far = Math.max( ( band.settings.closeups ? 1.95 : 1.4 ) / tan, .85 / ( tan * aspect ) );
			at.set( one.x, one.y + ( band.settings.closeups ? 1.2 : .74 ), one.z );
			from.set( Math.sin( facing ) * far, .25, Math.cos( facing ) * far ).add( at );

		} else {

			const alone = band.settings.look === 'forms', over = band.settings.closeups && ! alone;
			const half = Math.max( ...places.map( p => Math.abs( p.x ) ) ) + ( alone || places.some( p => p.id === 'choir' ) ? 1.15 : .8 );
			const back = Math.min( ...places.map( p => p.z ) ), front = Math.max( ...places.map( p => p.z ) );
			const far = Math.max( ( over ? ( back < - 1 ? 2.3 : 2.05 ) : 1.65 ) / tan, half / ( tan * aspect ) );
			at.set( 0, .8 + ( back < - 1 ? .2 : 0 ) + ( over ? ( back < - 1 ? .6 : .4 ) : 0 ), ( back + front ) / 2 );
			if ( alone ) {

				// (nobody stands on the floor: from the lowest to the highest of them)
				const low = Math.min( ...places.map( p => p.y ) ), high = Math.max( ...places.map( p => p.y ) ) + 1.8;
				at.y = ( low + high ) / 2;
				from.set( 0, .5, Math.max( ( ( high - low ) / 2 + .3 ) / tan, half / ( tan * aspect ) ) + ( front - back ) / 4 ).add( at );

			} else from.set( 0, .75, far + ( front - back ) / 2 ).add( at );

		}
		if ( now ) {

			move = null;
			cam.position.copy( from );
			target().copy( at );

		} else move = { from: cam.position.clone(), at0: target().clone(), to: from, at, t: 0 };

	}
	// The wheel goes to what is under the pointer: a hand on the strings, not the player's middle.
	player.canvas.addEventListener( 'wheel', e => {

		move = null;
		theirs = true;
		if ( ! target() ) return;
		// (as far as the orbit's own wheel is about to go: the same share of the way sideways)
		const steps = e.deltaY * [ 1, 16, 100 ][ e.deltaMode ] * ( e.ctrlKey ? 10 : 1 ) / 100, cam = camera();
		const ahead = cam.getWorldDirection( new Vector3() );
		const ray = new Vector3( 2 * e.clientX / wide() - 1, 1 - 2 * e.clientY / tall(), .5 ).unproject( cam ).sub( cam.position ).normalize();
		const under = ray.multiplyScalar( target().clone().sub( cam.position ).dot( ahead ) / ray.dot( ahead ) ).add( cam.position );
		const shift = under.sub( target() ).multiplyScalar( 1 - Math.pow( .95, - steps ) );
		cam.position.add( shift );
		target().add( shift );

	}, { capture: true, passive: true } );
	// One finger orbits, two pan, and a pinch zooms: the orbit controller's own gestures. A click on a player goes to them,
	// and on the floor back to everyone. A finger asks for that with two taps, so no touch meant for the view is taken for it.
	const fingers = new Map();
	let press = null, tap = null;
	// (a phone can lose the end of a touch while the page is busy. The orbit controller would hold that finger down for ever,
	// and take the next one for the second of a pinch: a new first finger ends whatever is left over)
	const release = player.canvas.releasePointerCapture;
	player.canvas.releasePointerCapture = id => { if ( player.canvas.hasPointerCapture( id ) ) release.call( player.canvas, id ); };
	addEventListener( 'pointerdown', e => {

		if ( e.isPrimary ) for ( const pointerId of [ ...fingers.keys() ] ) player.canvas.dispatchEvent( new PointerEvent( 'pointercancel', { pointerId, pointerType: fingers.get( pointerId ), bubbles: true } ) );

	}, true );
	player.canvas.addEventListener( 'pointerdown', e => {

		if ( ! fingers.size ) press = { x: e.clientX, y: e.clientY, at: e.timeStamp, still: true };
		else press.still = false;
		fingers.set( e.pointerId, e.pointerType );

	} );
	addEventListener( 'pointermove', e => {

		if ( ! fingers.has( e.pointerId ) ) return;
		if ( press.still && Math.hypot( e.clientX - press.x, e.clientY - press.y ) <= ( e.pointerType === 'touch' ? 12 : 6 ) ) return;
		press.still = false;
		move = null;
		theirs = true;

	}, true );
	addEventListener( 'pointercancel', e => { if ( fingers.delete( e.pointerId ) ) press.still = false; }, true );
	addEventListener( 'pointerup', e => {

		if ( ! fingers.delete( e.pointerId ) || fingers.size || ! press.still || ! band ) return;
		if ( e.pointerType === 'touch' ) {

			const first = tap;
			tap = e.timeStamp - press.at < 300 ? { x: e.clientX, y: e.clientY, at: e.timeStamp } : null;
			if ( ! tap || ! first || tap.at - first.at > 400 || Math.hypot( tap.x - first.x, tap.y - first.y ) > 40 ) return;
			tap = null;

		}
		const v = new Vector3(), up = new Vector3();
		let best = null, near = Infinity;
		for ( const p of band.places() ) {

			v.set( p.x, p.y + .9, p.z ).project( camera() );
			up.set( p.x, p.y + 1.75, p.z ).project( camera() );
			if ( v.z > 1 ) continue;
			const x = ( v.x + 1 ) / 2 * wide(), y = ( 1 - v.y ) / 2 * tall(), high = Math.abs( up.y - v.y ) * tall() / 2;
			const d = Math.max( Math.abs( e.clientX - x ) / ( .55 * high ), Math.abs( e.clientY - y ) / ( 1.1 * high ) );
			const depth = camera().position.distanceTo( new Vector3( p.x, p.y + .9, p.z ) );
			if ( d < 1 && depth < near ) ( near = depth, best = p.channel );

		}
		frame( best === focus ? null : best );

	}, true );
	addEventListener( 'keydown', e => { if ( e.key === 'Escape' ) frame( null ); } );
	$( 'wide' ).addEventListener( 'click', () => frame( null ) );

	// The orbit controller moves a camera of its own when the scene's is parented; free, they are one, and can be led.
	player.engine.camera.removeFromParent();
	player.play();
	band = await ready;
	window.balkanBand = band; // for the console

	// ---- the tune
	const list = $( 'tune' ), groups = new Map();
	for ( const tune of band.tunes ) {

		if ( ! groups.has( tune.group ) ) groups.set( tune.group, list.appendChild( Object.assign( document.createElement( 'optgroup' ), { label: tune.group } ) ) );
		groups.get( tune.group ).append( new Option( tune.title, tune.id ) );

	}
	const mine = asked.get( 'abc' );
	if ( mine ) {

		// A tune handed over by the Balkan player: ABC as base64url of UTF-8. It stays in the page.
		const bytes = Uint8Array.from( atob( mine.replace( /-/g, '+' ).replace( /_/g, '/' ) ), c => c.charCodeAt( 0 ) );
		await band.abc( new TextDecoder().decode( bytes ) );
		list.prepend( new Option( band.player.tune?.title || 'Your tune', '' ) );

	}
	const told = () => {

		const names = band.places().map( p => p.name );
		list.value = band.opened;
		$( 'title' ).textContent = band.player.tune?.title || name;
		$( 'who' ).textContent = names.join( ', ' );
		document.title = `${ $( 'title' ).textContent } · ${ name }`;

	};
	let seated = '';
	const changed = () => {

		told();
		const key = band.places().map( p => p.channel + p.id ).join();
		if ( key !== seated ) ( seated = key, frame( null, true ) );

	};
	band.onChange( changed );
	list.addEventListener( 'change', async () => {

		// (stopping tells the page, which shows the tune still open)
		const was = band.player.playing, tune = list.value;
		if ( ! tune ) return;
		try {

			band.stop();
			await band.open( tune );
			address();
			told();
			if ( was ) await band.play();

		} catch ( error ) { fail( error ); }

	} );

	// ---- what is shown: kept in the address with the tune
	const view = $( 'view' ), boxes = [ ...view.querySelectorAll( 'input[type=checkbox]' ) ], given = asked.get( 'view' )?.split( ',' );
	if ( given ) band.set( Object.fromEntries( boxes.map( b => [ b.name, typeof band.settings[ b.name ] === 'boolean' ? given.includes( b.name ) : Number( given.includes( b.name ) ) ] ) ) );
	const looks = [ ...view.querySelectorAll( '[name=look]' ) ];
	// (three of the boxes are the stage's alone: the dust has its own air)
	const wear = look => {

		band.set( { look } );
		for ( const l of looks ) l.checked = l.value === look;
		for ( const l of view.querySelectorAll( '.stage' ) ) l.hidden = look !== 'stage';

	};
	const address = () => {

		const usual = boxes.every( b => b.checked === b.defaultChecked );
		history.replaceState( null, '', '#tune=' + band.opened + ( band.settings.look === usualLook ? '' : '&look=' + band.settings.look ) + ( usual ? '' : '&view=' + boxes.filter( b => b.checked ).map( b => b.name ).join() ) );

	};
	for ( const box of boxes ) {

		box.defaultChecked = typeof band.settings[ box.name ] !== 'boolean';
		box.checked = Boolean( band.settings[ box.name ] );
		box.addEventListener( 'change', () => {

			band.set( { [ box.name ]: typeof band.settings[ box.name ] === 'boolean' ? box.checked : Number( box.checked ) } );
			if ( band.opened ) address();
			if ( box.name === 'closeups' ) frame( focus );

		} );

	}
	for ( const l of looks ) l.addEventListener( 'change', () => { wear( l.value ); if ( band.opened ) address(); } );
	wear( [ 'dust', 'stage', 'forms' ].includes( asked.get( 'look' ) ) ? asked.get( 'look' ) : usualLook );
	addEventListener( 'pointerdown', e => { if ( ! view.contains( e.target ) ) view.open = false; } );

	// ---- playing
	const button = $( 'play' ), seek = $( 'seek' ), clock = s => `${ Math.floor( s / 60 ) }:${ String( Math.floor( s % 60 ) ).padStart( 2, '0' ) }`;
	let starting = false, held = false;
	button.addEventListener( 'click', async () => {

		if ( band.player.playing ) return band.pause();
		starting = true;
		try { await band.play(); } catch ( error ) { fail( error ); } finally { starting = false; }

	} );
	seek.addEventListener( 'input', () => { held = true; } );
	seek.addEventListener( 'change', () => { held = false; band.player.seek( seek.value / 1000 * band.player.duration ); } );
	let last = performance.now();
	function refresh( now ) {

		requestAnimationFrame( refresh );
		const delta = now - last;
		last = now;
		const p = band.player;
		button.textContent = starting ? 'Tuning…' : p.playing ? 'Pause' : 'Play';
		button.disabled = starting;
		if ( ! held ) seek.value = p.duration ? Math.round( 1000 * p.position / p.duration ) : 0;
		$( 'time' ).textContent = `${ clock( p.position ) } / ${ clock( p.duration ) }`;
		if ( move ) {

			move.t = Math.min( 1, move.t + delta / 900 );
			const e = move.t * move.t * ( 3 - 2 * move.t );
			camera().position.lerpVectors( move.from, move.to, e );
			target().lerpVectors( move.at0, move.at, e );
			if ( move.t === 1 ) move = null;

		}

	}
	refresh( last );
	changed();
	addEventListener( 'resize', resize );
	resize();

} catch ( error ) {

	fail( error );

}
