import { formatControl } from './MidiSync.js?v=midiparams';
import { comboFromEvent, formatCombo } from './Keymap.js?v=midiparams';

// Right-click a button, menu item or command panel entry to keep it in Quick
// Favorites (Q) or to give it a shortcut, as in Blender.

const FAVORITES_KEY = 'settings/quickFavorites';
const BUTTONS_KEY = 'settings/buttonCommands';
const SCOPES = [ '#viewport', '#toolbar', '#sidebar', '#animation', '#menubar', '#script-window' ];
// Lists of things, not commands.
const NOT_COMMANDS = '#player, #outliner, dialog, .shortcut-list, .command-popup, .CodeMirror';

// Buttons and menu items that do what a command of another name does, so that
// they show and share its shortcut.
const STANDS_FOR = {
	'#viewport|Pencil': 'pencilTool', '#viewport|Translate': 'translate', '#viewport|Box select': 'selectionBox',
	'#viewport|Circle select': 'selectionCircle', '#viewport|Lasso select': 'selectionLasso', '#viewport|Select': 'selectionCycle',
	'#viewport|Polybuild (6)': 'topologyPen', '#viewport|Viewport Sidebar': 'viewportSidebar',
	'#viewport|Show Viewport Toolbar': 'viewportToolbar', '#viewport|Exit Local View': 'localView',
	'#toolbar|Proportional Editing (O)': 'proportional', '#toolbar|Toggle snapping': 'toggleSnap',
	'#animation|Insert keyframe': 'timelineInsertKey', '#animation|Play timeline': 'animationPlay',
	'#animation|Play Reverse': 'animationPlayReverse', '#animation|Stop timeline': 'animationStop',
	'#menubar|Add': 'addMenu', '#menubar|Restore Area (Ctrl+Space)': 'maximizeArea', '#menubar|Settings': 'settings',
	'#menubar|Toggle right sidebar': 'sidebar', '#menubar|Toggle animation timeline': 'timeline',
	'#menubar|Undo': 'undo', '#menubar|Redo': 'redo', '#menubar|Delete': 'delete', '#menubar|Join': 'joinMeshes'
};
// Keys that are wired to a tool and are not commands that can be rebound.
const BUILT_IN = { 'Knife (K)': 'K' };

const scopeOf = item => SCOPES.find( selector => item.closest( selector ) ) ?? 'body';

function standsFor( item ) {

	// The selection tool button is named after the tool in hand.
	const name = nameOf( item );
	if ( name.endsWith( '· Selection tools' ) ) return 'selectionCycle';
	// A menu item's name is its text without the shortcut beside it.
	const key = item.querySelector( '.key' );
	return STANDS_FOR[ scopeOf( item ) + '|' + ( key ? item.textContent.replace( key.textContent, '' ).trim() : name ) ];

}

// Menu items and buttons often share a short name, so say where each one is.
const whereIs = ( { id, category } ) => category.startsWith( 'Menu · ' ) ? ' · ' + category.slice( 7 ) :
	category === 'Buttons' ? ' · ' + id.slice( 8, id.indexOf( '|' ) ).replace( 'animation', 'timeline' ) : '';

const nameOf = button => ( button.getAttribute( 'aria-label' ) || button.title || button.textContent || '' ).trim().replace( /\s+/g, ' ' );

function namedButtons( scope, name ) {

	const root = document.querySelector( scope ) ?? document.body;
	return [ ...root.querySelectorAll( 'button' ) ].filter( button => nameOf( button ) === name && ! button.closest( NOT_COMMANDS ) && ! button.closest( '.context-menu' ) );

}

export function QuickFavorites( editor ) {

	const { keymap, config } = editor;
	const list = key => Array.isArray( config.getKey( key ) ) ? config.getKey( key ) : [];
	const find = id => keymap.actions.find( action => action.id === id );

	// A button that no command stands for becomes one, found again by its name.
	const onScreen = ( { scope, name } ) => namedButtons( scope, name ).find( button => button.getClientRects().length && ! button.disabled );
	const buttonAction = command => ( {
		id: command.id, label: command.name, category: 'Buttons', defaults: { basic: '', blender: '' },
		available: () => !! onScreen( command ),
		run: () => onScreen( command )?.click()
	} );
	for ( const command of list( BUTTONS_KEY ) ) keymap.register( buttonAction( command ) );

	// Menu item IDs count their position, so the label finds one that has moved.
	const resolve = ( { id, label } ) => keymap.actions.find( action => action.id === id && action.label === label ) ??
		keymap.actions.find( action => action.label === label ) ?? find( id );
	const favoriteIndex = action => list( FAVORITES_KEY ).findIndex( favorite => resolve( favorite )?.id === action.id );

	keymap.register( {
		id: 'quickFavorites', label: 'Quick Favorites', category: 'Workspace', defaults: { basic: 'q', blender: 'q' },
		available: () => ! keymap.pointerTarget?.closest( '#player' ), // a piece may use the key
		run: () => open()
	} );

	function open() {

		const actions = list( FAVORITES_KEY ).map( resolve ).filter( Boolean ).map( action => ( {
			id: action.id, label: action.label + whereIs( action ), disabled: ! ( keymap.actionAvailable( action.id ) && keymap.inArea( action ) ), run: () => action.run()
		} ) );
		if ( ! actions.length ) actions.push( { label: 'Right-click a button or command to add it', disabled: true } );
		editor.contextMenu.show( 'Quick Favorites', actions, keymap.pointer );

	}

	// What a right-clicked element stands for, or nothing.
	function target( element ) {

		const item = element.closest?.( '[data-action-id], [data-keymap-action], .option, button' );
		if ( ! item || item.closest( NOT_COMMANDS ) ) return;
		const id = item.dataset.actionId || item.dataset.keymapAction;
		const other = ( ! id || id.startsWith( 'menu.' ) ) && find( standsFor( item ) );
		if ( other ) return { action: other, item };
		if ( id ) return find( id ) && { action: find( id ), item };
		if ( item.tagName !== 'BUTTON' || item.closest( '.context-menu' ) ) return;
		const name = nameOf( item );
		if ( ! name || name.length > 60 ) return;
		const same = keymap.actions.find( action => action.category !== 'Buttons' && action.label.toLowerCase() === name.toLowerCase() );
		if ( same ) return { action: same, item };
		const scope = scopeOf( item );
		if ( namedButtons( scope, name ).length !== 1 ) return; // no telling which one to press later
		const command = { id: 'button:' + scope + '|' + name, scope, name };
		return { action: find( command.id ) ?? buttonAction( command ), command, item };

	}

	// Keep a button's command once it has a favorite or a shortcut.
	function keep( { action, command } ) {

		if ( ! command || find( action.id ) ) return;
		config.setKey( BUTTONS_KEY, [ ...list( BUTTONS_KEY ).filter( other => other.id !== command.id ), command ] );
		keymap.register( action );

	}

	const popup = document.createElement( 'div' );
	popup.className = 'context-menu command-popup';
	popup.hidden = true;
	popup.setAttribute( 'role', 'dialog' );
	document.body.append( popup );
	let previousFocus = null, stopRecording = null;

	function close() {

		if ( popup.hidden ) return;
		stopRecording?.();
		popup.hidden = true;
		if ( previousFocus?.isConnected ) previousFocus.focus( { preventScroll: true } );

	}

	function place( position ) {

		popup.hidden = false;
		popup.style.left = Math.max( 4, Math.min( position.x, window.innerWidth - popup.offsetWidth - 4 ) ) + 'px';
		popup.style.top = Math.max( 4, Math.min( position.y, window.innerHeight - popup.offsetHeight - 4 ) ) + 'px';

	}

	function fill( title, ...children ) {

		const heading = document.createElement( 'div' );
		heading.className = 'context-menu-title';
		heading.textContent = title;
		popup.setAttribute( 'aria-label', title );
		popup.replaceChildren( heading, ...children );

	}

	function entry( label, run, key = '' ) {

		const button = document.createElement( 'button' );
		button.type = 'button';
		button.className = 'context-menu-item';
		button.dataset.uiRaw = 'keep';
		button.textContent = label;
		if ( key ) {

			const hint = document.createElement( 'span' );
			hint.className = 'context-menu-key';
			hint.textContent = key;
			button.append( hint );

		}
		button.addEventListener( 'click', run );
		return button;

	}

	// first: entries to put before the others, as [ label, run, key ].
	function menu( found, position, first = [] ) {

		const { action } = found;
		const index = favoriteIndex( action ), combo = keymap.combo( action.id );
		const entries = [
			...first.map( ( [ label, run, key ] ) => entry( label, () => { close(); run(); }, key ) ),
			entry( index < 0 ? 'Add to Quick Favorites' : 'Remove from Quick Favorites', () => {

				const favorites = [ ...list( FAVORITES_KEY ) ];
				if ( index < 0 ) {

					keep( found );
					favorites.push( { id: action.id, label: action.label } );

				} else {

					favorites.splice( index, 1 );
					if ( found.item.closest( '.context-menu' )?.getAttribute( 'aria-label' ) === 'Quick Favorites' ) found.item.remove();

				}
				config.setKey( FAVORITES_KEY, favorites );
				close();

			}, index < 0 ? '' : formatCombo( keymap.combo( 'quickFavorites' ) ) ),
			entry( combo ? 'Change Shortcut…' : 'Assign Shortcut…', () => record( found, position ), combo ? formatCombo( combo ) : '' )
		];
		if ( combo ) entries.push( entry( 'Remove Shortcut', () => { keymap.rebind( action.id, '' ); close(); } ) );
		if ( editor.midi?.available ) {

			const control = editor.midi.controlFor( action.id );
			entries.push( entry( control ? 'Change MIDI Control…' : 'Assign MIDI Control…', () => learn( found, position ), control ? formatControl( control ) : '' ) );
			if ( control ) entries.push( entry( 'Remove MIDI Control', () => { editor.midi.assign( action.id ); close(); } ) );

		}
		const builtIn = ! combo && BUILT_IN[ nameOf( found.item ) ];
		if ( builtIn ) {

			const note = document.createElement( 'div' );
			note.className = 'command-popup-note';
			note.textContent = 'Built-in key: ' + builtIn;
			fill( action.label, note, ...entries );

		} else fill( action.label, ...entries );
		place( position );
		entries[ 0 ].focus( { preventScroll: true } );

	}

	function record( found, position ) {

		const { action } = found;
		const note = document.createElement( 'div' );
		note.className = 'command-popup-note';
		note.setAttribute( 'role', 'status' );
		note.textContent = 'Press the keys. Escape cancels.';
		const cancel = entry( 'Cancel', close );
		fill( 'Shortcut for ' + action.label, note, cancel );
		place( position );
		let taken = '';
		const capture = event => {

			event.preventDefault();
			event.stopImmediatePropagation();
			if ( event.key === 'Escape' ) return close();
			const combo = comboFromEvent( event );
			if ( ! combo || event.repeat ) return;
			const others = keymap.actions.filter( other => other.id !== action.id && keymap.combo( other.id ) === combo );
			// Taking a shortcut from another command asks for the same keys again.
			if ( others.length && taken !== combo ) {

				taken = combo;
				note.textContent = formatCombo( combo ) + ' is used by ' + others.map( other => other.label ).join( ', ' ) + '. Press it again to move it here.';
				return;

			}
			keep( found );
			keymap.rebind( action.id, combo );
			close();

		};
		stopRecording?.();
		keymap.recording = true;
		window.addEventListener( 'keydown', capture, true );
		stopRecording = () => {

			stopRecording = null;
			keymap.recording = false;
			window.removeEventListener( 'keydown', capture, true );

		};
		cancel.focus( { preventScroll: true } );

	}

	// Connect to a MIDI controller for the popup, asking which one when there are
	// several. True when it can be listened to and the popup is still open.
	async function controller( note, before, position, again ) {

		const { midi } = editor;
		try {

			await midi.connect();
			if ( ! midi.device.input && midi.ports( 'input' ).length === 1 ) midi.choose( 'input', midi.ports( 'input' )[ 0 ].id );

		} catch ( error ) { note.textContent = error.message; return false; }
		if ( ! note.isConnected || popup.hidden ) return false;
		if ( midi.device.input ) return true;
		const ports = midi.ports( 'input' );
		note.textContent = ports.length ? 'Which controller?' : 'No MIDI controller is connected.';
		before.before( ...ports.map( port => entry( port.name || port.id, () => { midi.choose( 'input', port.id ); again(); } ) ) );
		place( position );
		return false;

	}

	// The popup, for others that ask something on the spot; see MidiParameters.js.
	const dialog = {
		entry, close, controller,
		note( text ) {

			const note = document.createElement( 'div' );
			note.className = 'command-popup-note';
			note.setAttribute( 'role', 'status' );
			note.textContent = text;
			return note;

		},
		number( label, value, change ) {

			const row = document.createElement( 'label' ), input = document.createElement( 'input' );
			row.className = 'command-popup-number';
			Object.assign( input, { type: 'number', step: 'any', value, className: 'Input' } );
			input.onchange = () => { if ( Number.isFinite( input.valueAsNumber ) ) change( input.valueAsNumber ); };
			row.append( label, input );
			return row;

		},
		open( title, position, ...children ) {

			close();
			previousFocus = document.activeElement;
			fill( title, ...children );
			place( position );

		},
		// heard gets the topic of each control that moves, until the popup closes.
		listen( heard ) {

			stopRecording?.();
			stopRecording = () => { stopRecording = editor.midi.learnTopic = null; };
			editor.midi.learnTopic = heard;

		}
	};

	// The next pad, key, knob or button that is pressed runs the command from then on.
	async function learn( found, position ) {

		const { action } = found, { midi } = editor;
		const note = document.createElement( 'div' );
		note.className = 'command-popup-note';
		note.setAttribute( 'role', 'status' );
		const cancel = entry( 'Cancel', close );
		fill( 'MIDI control for ' + action.label, note, cancel );
		place( position );
		stopRecording?.();
		stopRecording = () => { stopRecording = midi.learn = null; };
		cancel.focus( { preventScroll: true } );
		if ( ! await controller( note, cancel, position, () => learn( found, position ) ) ) return;
		note.textContent = 'Press a pad, key or button on ' + ( midi.device.input.name || 'the controller' ) + '.';
		let taken = '';
		midi.learn = control => {

			const other = keymap.actions.find( other => other.id === midi.commands[ control ] && other.id !== action.id );
			if ( other && taken !== control ) {

				taken = control;
				note.textContent = formatControl( control ) + ' is used by ' + other.label + '. Press it again to move it here.';
				return;

			}
			keep( found );
			midi.assign( action.id, control );
			close();

		};

	}

	// Fields and areas with a right-click menu of their own handle it first.
	document.addEventListener( 'contextmenu', event => {

		if ( event.defaultPrevented ) return;
		if ( popup.contains( event.target ) ) return event.preventDefault();
		const found = target( event.target );
		if ( ! found || found.action.id === 'quickFavorites' ) return;
		event.preventDefault();
		close();
		previousFocus = found.item.closest( '.context-menu' )?.querySelector( '.context-menu-search' ) ?? document.activeElement;
		const { item } = found;
		menu( found, { x: event.clientX, y: event.clientY }, [ [ 'Help', () => editor.help.about( item ), formatCombo( keymap.combo( 'help' ) ) ] ] );

	} );
	document.addEventListener( 'pointerdown', event => {

		if ( ! popup.contains( event.target ) ) close();

	}, true );
	popup.addEventListener( 'keydown', event => {

		event.stopPropagation();
		if ( event.key === 'Escape' ) return close();
		if ( event.key !== 'ArrowDown' && event.key !== 'ArrowUp' ) return;
		event.preventDefault();
		const buttons = [ ...popup.querySelectorAll( 'button' ) ];
		buttons[ ( buttons.indexOf( document.activeElement ) + ( event.key === 'ArrowDown' ? 1 : buttons.length - 1 ) ) % buttons.length ].focus();

	} );

	keymap.changed();
	return { open, close, menu, target, dialog };

}
