// Wheel and trackpad gestures for panels with a 2D view (timeline, node editors).
// A trackpad pinch arrives as a wheel event with ctrlKey set; a two-finger swipe as small pixel deltas.
// A mouse wheel arrives in lines, or as 120-unit wheelDelta steps.

// Whether a wheel event comes from a trackpad swipe rather than a mouse wheel.
export function isTrackpadWheel( event ) {

	if ( event.deltaX ) return true;
	if ( event.deltaMode !== 0 ) return false;
	// Chrome and Safari report wheelDeltaY as -3 × deltaY for trackpads, and in 120 steps for wheels.
	if ( event.wheelDeltaY ) return event.wheelDeltaY === - 3 * event.deltaY;
	return true;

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
