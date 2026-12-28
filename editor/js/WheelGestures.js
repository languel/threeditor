// Wheel and trackpad gestures for panels with a 2D view (timeline, node editors).
// A trackpad pinch arrives as a wheel event with ctrlKey set; a two-finger swipe as small pixel deltas.
// A mouse wheel arrives in lines, or as 120-unit wheelDelta steps.

// Browsers don't say which device a wheel event comes from, so this goes by the numbers. The setting
// Scroll input names the device where the guess is wrong.
let scrollInput = () => 'auto';
export function setScrollInput( read ) { scrollInput = read; }

let device = 'mouse';
let mouseUntil = 0;

// Whether a wheel event comes from a trackpad swipe rather than a mouse wheel.
export function isTrackpadWheel( event, now = performance.now() ) {

	const chosen = scrollInput();
	if ( chosen === 'trackpad' || chosen === 'mouse' ) return chosen === 'trackpad';
	device = wheelDevice( event, now ) || device;
	return device === 'trackpad';

}

// 'mouse', 'trackpad', or undefined when the event could come from either.
function wheelDevice( event, now ) {

	if ( event.deltaMode ) return 'mouse'; // lines or pages
	if ( event.deltaX && event.deltaY ) return 'trackpad';
	// Shift turns a mouse wheel sideways on a Mac.
	const sideways = ! event.deltaY;
	const delta = Math.abs( sideways ? event.deltaX : event.deltaY );
	const wheel = Math.abs( ( sideways ? event.wheelDeltaX : event.wheelDeltaY ) || 0 );
	if ( ! delta ) return;
	if ( ! wheel ) return 'trackpad'; // a browser without wheelDelta: only trackpads send pixels

	// Trackpads report wheelDelta as 3 × the pixels swiped. Page zoom divides the pixels but not
	// wheelDelta; it is part of devicePixelRatio, next to the 1 or 2 of the screen.
	const ratio = globalThis.devicePixelRatio || 1;
	const off = pixels => Math.abs( wheel - 3 * pixels );
	const pixels = [ 1, ratio, ratio / 2 ].map( zoom => delta * zoom ).reduce( ( a, b ) => off( b ) < off( a ) ? b : a );
	if ( off( pixels ) > 1.5 ) return 'mouse';
	if ( wheel % 120 === 0 ) return; // whole notches of a Mac mouse, or by chance a swipe of 40 pixels
	// A Mac mouse does the same, but counts in tenths of a line, which are not quite whole pixels (4.00024).
	const error = Math.abs( pixels - Math.round( pixels ) );
	if ( error > 1e-6 * Math.max( 10, pixels ) && error < 5e-4 ) {

		mouseUntil = now + 1000;
		return 'mouse';

	}
	return now < mouseUntil ? undefined : 'trackpad';

}

// What a wheel event asks of a 2D view: { zoom } (a factor, > 1 zooms in) or { x, y } (pixels to pan).
// The wheel, a pinch or Ctrl/⌘+wheel zooms; a two-finger swipe pans; Shift+wheel pans across.
// (Blender pans on Ctrl+wheel, but a trackpad pinch arrives as Ctrl+wheel and has to zoom.)
export function readWheel( event ) {

	const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1;
	const dx = event.deltaX * unit, dy = event.deltaY * unit;
	if ( event.ctrlKey || event.metaKey ) return { zoom: Math.exp( - Math.max( - 50, Math.min( 50, dy ) ) * 0.01 ) };
	const trackpad = isTrackpadWheel( event );
	if ( event.shiftKey ) return { x: dx || dy, y: 0 };
	if ( trackpad ) return { x: dx, y: dy };
	return { zoom: Math.exp( - dy * 0.002 ) };

}

// Keep a pinch or Ctrl+wheel from zooming the whole page. Panels that zoom handle the event themselves first.
export function preventPageZoom( target = window ) {

	target.addEventListener( 'wheel', event => { if ( event.ctrlKey ) event.preventDefault(); }, { passive: false } );
	// Safari's own pinch events.
	for ( const type of [ 'gesturestart', 'gesturechange', 'gestureend' ] ) target.addEventListener( type, event => event.preventDefault(), { passive: false } );

}
