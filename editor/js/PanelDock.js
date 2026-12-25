// Keep docked and collapsed states separate from the panel's size. A
// collapsed panel leaves its resize handle at the window edge: double-click
// it or drag it inward to reopen the panel, and drag it most of the way
// closed to collapse the panel again.
function PanelDock( editor, panel, handle, side, initiallyOpen = true, { collapseBelow = 0, openPast = 48, reopen } = {} ) {

	let state;
	let button;

	function setState( next ) {

		if ( next === state ) return;
		state = next;
		panel.dataset.dock = next;
		handle.dataset.dock = next === 'open' ? 'open' : 'collapsed';
		handle.title = next === 'open' ? 'Drag to resize · double-click to collapse' : 'Double-click or drag to reopen';
		button?.setAttribute( 'aria-pressed', String( next === 'open' ) );
		editor.signals.windowResize.dispatch();

	}

	// reopen: ( everything ) => whether a part of the panel that was closed came back.
	function toggle( open = state !== 'open' || !! reopen?.( true ) ) {

		if ( open ) reopen?.( state !== 'open' );
		setState( open ? 'open' : 'closed' );

	}

	// The handle's own listener resizes the panel; this one only opens or
	// collapses it as the drag crosses the thresholds.
	handle.addEventListener( 'pointermove', ( event ) => {

		if ( ! handle.hasPointerCapture( event.pointerId ) ) return;
		const size = side === 'right' ? window.innerWidth - event.clientX :
			side === 'left' ? event.clientX : document.body.getBoundingClientRect().bottom - event.clientY;
		if ( state === 'closed' && size > openPast ) toggle( true );
		else if ( state === 'open' && collapseBelow && size < collapseBelow ) toggle( false );

	} );
	handle.addEventListener( 'dblclick', () => toggle( state !== 'open' ) );
	setState( initiallyOpen ? 'open' : 'closed' );

	return {
		toggle,
		isVisible: () => state !== 'closed',
		bindToggle( element ) {

			button = element;
			button.setAttribute( 'aria-controls', panel.id );
			button.setAttribute( 'aria-pressed', String( state === 'open' ) );
			button.addEventListener( 'click', () => toggle() );

		}
	};

}

export { PanelDock };
