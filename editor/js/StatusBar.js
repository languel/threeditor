import { formatCombo } from './Keymap.js?v=midiparams';

// A Blender-style status bar along the bottom of the window. While a mode
// such as fly navigation or a modal transform is running, it shows that
// mode's hints (the viewports' .navigation-notice text, which the
// stylesheet hides in place). Otherwise it lists the everyday shortcuts.
function StatusBar( editor ) {

	const dom = document.createElement( 'footer' );
	dom.id = 'statusbar';
	dom.setAttribute( 'role', 'status' );
	dom.setAttribute( 'aria-live', 'polite' );
	const hints = document.createElement( 'div' );
	hints.className = 'statusbar-hints';
	const info = document.createElement( 'div' );
	info.className = 'statusbar-info';
	dom.append( hints, info );

	const idle = [
		[ 'help', 'Help' ], [ 'palette', 'Commands' ], [ 'focus', 'Frame' ], [ 'duplicate', 'Duplicate' ], [ 'delete', 'Delete' ],
		[ 'renameObject', 'Rename' ], [ 'groupObjects', 'Group' ], [ 'parentObject', 'Parent' ]
	];

	function key( text ) {

		const element = document.createElement( 'kbd' );
		element.textContent = text;
		return element;

	}

	function hint( keys, label ) {

		const item = document.createElement( 'span' );
		item.className = 'statusbar-hint';
		if ( keys ) item.append( key( keys ) );
		item.append( label );
		return item;

	}

	// "Enter/click accept" -> key "Enter/click", label "accept". A segment
	// whose first word isn't a key reads better as plain text.
	const keyWords = /^(Enter|Esc|Escape|Shift|Alt|Option|Ctrl|Cmd|⌘|⌥|Tab|Space|Backspace|Delete|wheel|click|drag|WASD|[A-Z](\/[A-Z])*|F\d+|Q\/E|[A-Z]\/[A-Z])/;
	function fromNotice( text ) {

		const [ title, ...parts ] = text.split( ' · ' );
		const items = [ Object.assign( document.createElement( 'strong' ), { className: 'statusbar-mode', textContent: title } ) ];
		for ( const part of parts ) {

			const space = part.indexOf( ' ' );
			const head = space === - 1 ? part : part.slice( 0, space );
			items.push( space !== - 1 && keyWords.test( head ) ? hint( head, part.slice( space + 1 ) ) : hint( '', part ) );

		}
		return items;

	}

	function idleHints() {

		return idle.filter( ( [ id ] ) => editor.keymap.combo( id ) )
			.map( ( [ id, label ] ) => hint( formatCombo( editor.keymap.combo( id ) ), label ) );

	}

	let shown = null;
	function refresh() {

		const notice = [ ...document.querySelectorAll( '.navigation-notice' ) ].find( element => ! element.hidden && element.textContent.trim() );
		const text = notice?.textContent.trim() || '';
		if ( text === shown ) return;
		shown = text;
		hints.replaceChildren( ...( text ? fromNotice( text ) : idleHints() ) );
		dom.classList.toggle( 'statusbar-active', !! text );

	}

	function refreshInfo() {

		const selection = editor.selector.selection;
		info.textContent = selection.length > 1 ? `${ selection.length } selected · ${ editor.selected?.name || '' }` :
			editor.selected ? editor.selected.name || editor.selected.type : '';

	}

	// Notices change text and visibility from several modules; watching the
	// document keeps them all in one place without each one knowing about us.
	let queued = false;
	const schedule = () => {

		if ( queued ) return;
		queued = true;
		requestAnimationFrame( () => { queued = false; refresh(); } );

	};
	new MutationObserver( schedule ).observe( document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [ 'hidden' ] } );
	editor.keymap.listeners?.add( () => { shown = null; refresh(); } );
	editor.signals.objectSelected.add( refreshInfo );
	editor.signals.objectChanged.add( refreshInfo );
	refresh();
	refreshInfo();

	return { dom, refresh };

}

export { StatusBar };
