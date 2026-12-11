// The top menu bar collapses like the side panels: double-click the handle
// along its lower edge to collapse it. Collapsed, the handle waits invisibly
// at the top of the window and peeks out on hover; double-click it or drag
// it down to bring the menu bar back. Keyboard focus still reveals the bar.
function MenuAutoHide( editor, menu ) {

	const handle = document.createElement( 'div' );
	handle.className = 'menubar-edge';
	handle.setAttribute( 'role', 'separator' );
	handle.setAttribute( 'aria-orientation', 'horizontal' );
	handle.setAttribute( 'aria-label', 'Collapse or reopen the top menu bar' );
	document.body.appendChild( handle );

	const collapsed = () => editor.config.getKey( 'settings/autoHideMenubar' ) === true;
	function setCollapsed( value ) {

		if ( value === collapsed() ) return;
		editor.config.setKey( 'settings/autoHideMenubar', value );
		editor.signals.menuAutoHideChanged.dispatch();

	}

	let startY = null;
	handle.addEventListener( 'pointerdown', event => {

		if ( event.isPrimary === false || event.button !== 0 ) return;
		startY = event.clientY;
		handle.setPointerCapture( event.pointerId );

	} );
	handle.addEventListener( 'pointermove', event => {

		if ( startY === null || ! handle.hasPointerCapture( event.pointerId ) ) return;
		const moved = event.clientY - startY;
		if ( collapsed() && moved > 24 ) setCollapsed( false );
		else if ( ! collapsed() && moved < - 12 ) setCollapsed( true );

	} );
	handle.addEventListener( 'pointerup', () => { startY = null; } );
	handle.addEventListener( 'pointercancel', () => { startY = null; } );
	handle.addEventListener( 'dblclick', () => setCollapsed( ! collapsed() ) );

	// Open, the handle runs along the bottom of the viewport toolbar row,
	// which collapses with the menu bar, across the width of that row.
	function place() {

		const header = document.querySelector( '#viewport .viewport-header' );
		const rect = header?.getBoundingClientRect();
		if ( collapsed() || ! rect?.width ) {

			handle.style.top = handle.style.left = handle.style.width = '';
			return;

		}
		const style = getComputedStyle( header );
		const rows = style.gridTemplateRows.split( ' ' ).map( parseFloat );
		const span = header.classList.contains( 'narrow' ) ? 2 : 1;
		const height = rows.slice( 0, span ).reduce( ( sum, row ) => sum + ( row || 0 ), 0 ) + ( span - 1 ) * ( parseFloat( style.rowGap ) || 0 );
		handle.style.top = rect.top + height + 'px';
		handle.style.left = rect.left + 'px';
		handle.style.width = rect.width + 'px';

	}

	function update() {

		const value = collapsed();
		document.body.classList.toggle( 'menubar-auto-hide', value );
		handle.title = value ? 'Double-click or drag down to show the toolbar and menu bar' : 'Double-click to collapse the toolbar and menu bar';
		editor.signals.windowResize.dispatch();
		requestAnimationFrame( place );

	}

	editor.signals.menuAutoHideChanged.add( update );
	editor.signals.windowResize.add( () => requestAnimationFrame( place ) );
	window.addEventListener( 'resize', place );
	requestAnimationFrame( () => {

		const header = document.querySelector( '#viewport .viewport-header' );
		if ( header ) new ResizeObserver( place ).observe( header );

	} );
	update();

}

export { MenuAutoHide };
