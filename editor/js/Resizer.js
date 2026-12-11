import { UIElement } from './libs/ui.js';

function Resizer( editor ) {

	const dom = document.createElement( 'div' );
	dom.id = 'resizer';
	dom.setAttribute( 'role', 'separator' );
	dom.setAttribute( 'aria-label', 'Resize right sidebar' );
	dom.setAttribute( 'aria-orientation', 'vertical' );
	dom.setAttribute( 'aria-controls', 'sidebar' );

	dom.addEventListener( 'pointerdown', ( event ) => {

		if ( event.isPrimary === false || event.button !== 0 ) return;
		dom.setPointerCapture( event.pointerId );

	} );

	dom.addEventListener( 'pointermove', ( event ) => {

		if ( ! dom.hasPointerCapture( event.pointerId ) ) return;

		const max = Math.max( 335, window.innerWidth - 100 );
		const width = Math.min( max, Math.max( 335, window.innerWidth - event.clientX ) );
		document.body.style.setProperty( '--sidebar-width', width + 'px' );
		editor.signals.windowResize.dispatch();

	} );

	// Span exactly the sidebar, whatever layout places it, so the handle
	// neither runs into the top bar nor down beside a full-width timeline.
	function place() {

		const sidebar = document.getElementById( 'sidebar' );
		const rect = sidebar?.getBoundingClientRect();
		if ( ! rect?.height ) {

			// Collapsed: the stylesheet keeps the handle along the window edge.
			dom.style.top = dom.style.bottom = '';
			return;

		}
		dom.style.top = rect.top + 'px';
		// Measured from the page body, which ends above the status bar.
		dom.style.bottom = Math.max( 0, document.body.getBoundingClientRect().bottom - rect.bottom ) + 'px';

	}
	const observer = new ResizeObserver( place );
	requestAnimationFrame( () => {

		const sidebar = document.getElementById( 'sidebar' );
		if ( sidebar ) observer.observe( sidebar );
		place();

	} );
	window.addEventListener( 'resize', place );
	editor.signals.windowResize.add( () => requestAnimationFrame( place ) );

	return new UIElement( dom );

}

export { Resizer };
