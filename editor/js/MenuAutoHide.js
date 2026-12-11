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

	function update() {

		const value = collapsed();
		document.body.classList.toggle( 'menubar-auto-hide', value );
		handle.title = value ? 'Double-click or drag down to show the menu bar' : 'Double-click to collapse the menu bar';
		editor.signals.windowResize.dispatch();

	}

	editor.signals.menuAutoHideChanged.add( update );
	update();

}

export { MenuAutoHide };
