// Blender-style header popovers and menus in our panel style: one dialog
// that opens under (or above) the button that asked for it.

import { icon } from './Glyphs.js?v=asset-picker-glyphs';

function make( tag, className, text ) {

	const node = document.createElement( tag );
	if ( className ) node.className = className;
	if ( text !== undefined ) node.textContent = text;
	// Keep the shared .Button styling and its word-to-glyph swaps off popover controls.
	if ( tag === 'button' ) node.dataset.uiRaw = 'keep';
	return node;

}

export function createHeaderPopover() {

	const dialog = make( 'dialog', 'transform-pie transform-dropdown transform-panel-dialog header-popover' );
	const panel = make( 'div', 'transform-panel' );
	dialog.append( panel );
	document.body.append( dialog );
	let anchor = null, build = null;

	dialog.addEventListener( 'pointerdown', event => {

		const bounds = dialog.getBoundingClientRect();
		if ( event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom ) close();

	} );
	dialog.addEventListener( 'close', () => {

		anchor?.setAttribute( 'aria-expanded', 'false' );
		anchor = build = null;

	} );

	function close() {

		if ( dialog.open ) dialog.close();

	}

	function place() {

		const bounds = dialog.getBoundingClientRect();
		const target = anchor.getBoundingClientRect();
		dialog.style.left = Math.max( 4, Math.min( target.left, window.innerWidth - bounds.width - 4 ) ) + 'px';
		dialog.style.top = ( target.top - bounds.height - 4 >= 4 ? target.top - bounds.height - 4 :
			Math.min( target.bottom + 4, window.innerHeight - bounds.height - 4 ) ) + 'px';

	}

	function redraw() {

		if ( ! build ) return;
		const focused = [ ...panel.querySelectorAll( 'button, input, select' ) ].indexOf( document.activeElement );
		panel.replaceChildren();
		build( parts );
		if ( focused >= 0 ) panel.querySelectorAll( 'button, input, select' )[ focused ]?.focus( { preventScroll: true } );

	}

	// Clicking the same button again closes it, like Blender's headers.
	function open( button, builder, label ) {

		const same = dialog.open && anchor === button;
		close();
		if ( same ) return;
		anchor = button;
		build = builder;
		dialog.setAttribute( 'aria-label', label || button.getAttribute( 'aria-label' ) || '' );
		button.setAttribute( 'aria-expanded', 'true' );
		redraw();
		dialog.showModal();
		place();
		( panel.querySelector( '[aria-pressed="true"]' ) || panel.querySelector( 'button:not(:disabled), input, select' ) )?.focus( { preventScroll: true } );

	}

	const parts = {

		close, redraw,

		heading( text ) {

			panel.append( make( 'div', 'transform-panel-heading', text ) );

		},

		divider() {

			panel.append( make( 'hr', 'transform-panel-divider' ) );

		},

		// Rows: [ value, label, glyph, shortcut, disabled ]. A menu closes on choice.
		rows( options, active, apply, { menu = false } = {} ) {

			const group = make( 'div', 'transform-panel-list' );
			for ( const [ value, label, glyph, shortcut, disabled ] of options ) {

				const button = make( 'button', 'transform-pie-choice' );
				button.type = 'button';
				button.innerHTML = glyph ? icon( glyph ) : '';
				button.append( make( 'span', '', label ) );
				if ( shortcut ) button.append( make( 'kbd', '', shortcut ) );
				button.disabled = Boolean( disabled );
				if ( active ) button.setAttribute( 'aria-pressed', String( Boolean( active( value ) ) ) );
				button.onclick = () => {

					if ( menu ) close();
					apply( value );
					if ( ! menu ) redraw();

				};
				group.append( button );

			}
			panel.append( group );

		},

		segmented( options, active, apply, label ) {

			const group = make( 'div', 'transform-panel-segments' );
			group.setAttribute( 'role', 'group' );
			if ( label ) group.setAttribute( 'aria-label', label );
			for ( const [ value, text ] of options ) {

				const button = make( 'button', '', text );
				button.type = 'button';
				button.setAttribute( 'aria-pressed', String( Boolean( active( value ) ) ) );
				button.onclick = () => { apply( value ); redraw(); };
				group.append( button );

			}
			panel.append( group );

		},

		check( label, checked, apply ) {

			const row = make( 'label', 'transform-panel-check' );
			const input = make( 'input' );
			input.type = 'checkbox';
			input.checked = Boolean( checked );
			input.onchange = () => { apply( input.checked ); redraw(); };
			row.append( input, label );
			panel.append( row );

		},

		number( label, value, apply, { min = 0, max, step = 1, unit = '' } = {} ) {

			const row = make( 'label', 'transform-panel-number' );
			const input = make( 'input' );
			input.type = 'number';
			input.min = min;
			if ( max !== undefined ) input.max = max;
			input.step = step;
			input.value = String( value );
			input.setAttribute( 'aria-label', label );
			input.onchange = () => {

				const next = Number( input.value );
				if ( Number.isFinite( next ) && next >= min ) apply( max === undefined ? next : Math.min( max, next ) );
				redraw();

			};
			row.append( label, input, make( 'span', '', unit ) );
			panel.append( row );

		},

		buttons( items ) {

			const group = make( 'div', 'transform-panel-segments header-popover-buttons' );
			for ( const [ label, action, disabled ] of items ) {

				const button = make( 'button', '', label );
				button.type = 'button';
				button.disabled = Boolean( disabled );
				button.onclick = () => { action(); redraw(); };
				group.append( button );

			}
			panel.append( group );

		},

		note( text ) {

			panel.append( make( 'div', 'header-popover-note', text ) );

		}

	};

	return { open, close, redraw, dialog };

}
