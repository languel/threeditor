// The current tool's settings at the pointer (Option+right-click or
// Option+Control+click in the viewport). Brush tools show their full settings
// panel; other tools list their choices.

import { modelButton } from './modeling/ModelControls.js?v=asset-picker-glyphs';

export function addToolPopover( editor ) {

	const popover = document.createElement( 'div' );
	popover.className = 'tool-popover';
	popover.popover = 'auto';
	popover.setAttribute( 'role', 'dialog' );
	popover.setAttribute( 'aria-label', 'Tool settings' );
	document.body.append( popover );
	const tools = editor.viewTools;
	let showsProperties = false, borrowed = false;

	function build() {

		popover.replaceChildren();
		showsProperties = Boolean( tools.toolPropertiesMode );
		if ( showsProperties ) {

			tools.buildToolProperties( popover );
			borrowed = true;
			return;

		}
		const { label, choices } = tools.toolPie();
		const title = document.createElement( 'strong' );
		title.textContent = label;
		const list = document.createElement( 'div' );
		list.className = 'tool-popover-choices';
		popover.append( title, list );
		for ( const [ name, glyph, apply, active, disabled ] of choices ) {

			const button = modelButton( list, name, glyph, () => { apply(); build(); }, disabled );
			if ( active !== undefined ) button.setAttribute( 'aria-pressed', String( active ) );

		}

	}

	// The settings panel normally lives in the sidebar's Tool tab; while the
	// popover is open it builds here, and goes back to the sidebar on close.
	const updateSidebar = editor.updateToolProperties;
	if ( updateSidebar ) editor.updateToolProperties = ( force = false ) => {

		if ( popover.matches( ':popover-open' ) && showsProperties ) build();
		else updateSidebar( force );

	};
	popover.addEventListener( 'toggle', event => {

		if ( event.newState !== 'closed' ) return;
		popover.replaceChildren();
		if ( borrowed ) updateSidebar?.( true );
		showsProperties = borrowed = false;

	} );
	popover.addEventListener( 'keydown', event => {

		event.stopPropagation();
		if ( event.key === 'Escape' ) popover.hidePopover();

	} );

	editor.openToolPopover = ( { x, y } ) => {

		if ( popover.matches( ':popover-open' ) ) popover.hidePopover();
		build();
		popover.showPopover();
		const { width, height } = popover.getBoundingClientRect();
		popover.style.left = Math.max( 8, Math.min( x + 4, window.innerWidth - width - 8 ) ) + 'px';
		popover.style.top = Math.max( 8, Math.min( y + 4, window.innerHeight - height - 8 ) ) + 'px';

	};

}
