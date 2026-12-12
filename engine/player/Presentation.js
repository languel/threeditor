// How a published scene presents itself: as a page, an installable app, an
// unattended installation, or an experience that starts on a click.
// project.presentation stores { mode, ...overrides }; see docs/plugins.md.

export const PRESENTATION_MODES = [ 'page', 'app', 'installation', 'experience' ];

const defaults = {
	page: {},
	app: { fullscreenKey: true },
	installation: { fullscreen: true, hideCursor: 3, wakeLock: true, reloadOnError: true, contextMenu: false, fullscreenKey: true },
	experience: { startOverlay: true, fullscreen: true, fullscreenKey: true }
};

const base = {
	mode: 'page',
	startOverlay: false, // wait for a click (unlocks audio) before playing
	startLabel: 'Start',
	fullscreen: false, // enter fullscreen on the first interaction
	fullscreenKey: false, // F toggles fullscreen
	hideCursor: 0, // seconds of stillness before the cursor hides; 0 never
	wakeLock: false, // keep the screen on
	idleRestart: 0, // seconds without input before restarting from the top; 0 never
	reloadEvery: 0, // minutes between full page reloads; 0 never
	reloadOnError: false, // reload the page after an uncaught error
	contextMenu: true // allow the browser's right-click menu
};

export function presentationSettings( settings = {} ) {

	const mode = PRESENTATION_MODES.includes( settings?.mode ) ? settings.mode : 'page';
	const merged = { ...base, ...defaults[ mode ] };
	for ( const [ key, value ] of Object.entries( settings || {} ) ) {

		if ( key in base && typeof value === typeof base[ key ] ) merged[ key ] = value;

	}
	merged.mode = mode;
	return merged;

}

// Wire the settings to a page. Returns { started, dispose }; started resolves
// when playback may begin (after the start overlay, if any).
export function applyPresentation( settings, { container = document.body, title = '', restart = () => {} } = {} ) {

	const options = presentationSettings( settings );
	const cleanups = [];
	const listen = ( target, type, handler, capture ) => {

		target.addEventListener( type, handler, capture );
		cleanups.push( () => target.removeEventListener( type, handler, capture ) );

	};
	const root = document.documentElement;
	const fullscreen = () => {

		if ( ! document.fullscreenElement ) root.requestFullscreen?.().catch( () => {} );

	};

	if ( options.mode !== 'page' ) document.body.classList.add( 'threeditor-' + options.mode );

	if ( options.fullscreen && ! options.startOverlay ) {

		const first = () => { fullscreen(); window.removeEventListener( 'pointerdown', first, true ); };
		listen( window, 'pointerdown', first, true );

	}

	if ( options.fullscreenKey ) listen( window, 'keydown', event => {

		if ( event.code !== 'KeyF' || event.metaKey || event.ctrlKey || event.altKey || event.target.closest?.( 'input, textarea' ) ) return;
		if ( document.fullscreenElement ) document.exitFullscreen?.();
		else fullscreen();

	} );

	if ( ! options.contextMenu ) listen( window, 'contextmenu', event => event.preventDefault() );

	let lastInput = performance.now();
	const input = () => {

		lastInput = performance.now();
		container.style.cursor = '';

	};
	for ( const type of [ 'pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart' ] ) listen( window, type, input, true );

	if ( options.hideCursor > 0 || options.idleRestart > 0 ) {

		let restarted = false;
		const timer = setInterval( () => {

			const idle = ( performance.now() - lastInput ) / 1000;
			if ( options.hideCursor > 0 && idle > options.hideCursor ) container.style.cursor = 'none';
			if ( options.idleRestart > 0 && idle > options.idleRestart && ! restarted ) {

				restarted = true;
				restart();

			}
			if ( idle < 1 ) restarted = false;

		}, 500 );
		cleanups.push( () => clearInterval( timer ) );

	}

	if ( options.wakeLock && navigator.wakeLock ) {

		let lock = null;
		const request = () => navigator.wakeLock.request( 'screen' ).then( value => { lock = value; } ).catch( () => {} );
		request();
		listen( document, 'visibilitychange', () => { if ( document.visibilityState === 'visible' ) request(); } );
		cleanups.push( () => lock?.release() );

	}

	if ( options.reloadOnError ) {

		const reload = () => setTimeout( () => location.reload(), 5000 );
		listen( window, 'error', reload );
		listen( window, 'unhandledrejection', reload );

	}

	if ( options.reloadEvery > 0 ) {

		const timer = setTimeout( () => location.reload(), options.reloadEvery * 60000 );
		cleanups.push( () => clearTimeout( timer ) );

	}

	const started = options.startOverlay ? new Promise( resolve => {

		const overlay = document.createElement( 'button' );
		overlay.type = 'button';
		overlay.className = 'threeditor-start';
		overlay.style.cssText = 'position:fixed;inset:0;z-index:10;display:grid;place-content:center;gap:16px;border:0;' +
			'background:rgba(0,0,0,.72);color:#fff;font:600 18px system-ui,sans-serif;cursor:pointer;text-align:center';
		const heading = document.createElement( 'span' );
		heading.style.cssText = 'font-size:28px';
		heading.textContent = title;
		const label = document.createElement( 'span' );
		label.style.cssText = 'justify-self:center;padding:10px 28px;border:1px solid #fff;border-radius:24px';
		label.textContent = options.startLabel;
		if ( title ) overlay.append( heading );
		overlay.append( label );
		overlay.addEventListener( 'click', () => {

			if ( options.fullscreen ) fullscreen();
			overlay.remove();
			resolve();

		}, { once: true } );
		document.body.append( overlay );
		cleanups.push( () => overlay.remove() );

	} ) : Promise.resolve();

	return {
		options, started,
		dispose() {

			for ( const cleanup of cleanups.splice( 0 ) ) cleanup();
			document.body.classList.remove( 'threeditor-' + options.mode );

		}
	};

}
