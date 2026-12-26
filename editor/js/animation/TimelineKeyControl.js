import { icon } from '../Glyphs.js?v=physics';
import { targetId } from '../../../engine/animation/TimelineData.js';

const controls = new WeakMap();
const fields = new WeakMap();
let hovered;

export function addTimelineKey( editor, anchor, label, target, { field = anchor, display } = {} ) {

	const button = document.createElement( 'button' );
	button.type = 'button';
	button.className = 'timeline-key-dot';
	button.innerHTML = icon( 'keyframe' );
	button.setAttribute( 'aria-label', 'Keyframe ' + label );
	button.title = 'Keyframe ' + label + ' · Shift-click to arm for recording';
	( anchor.dom || anchor ).after( button );

	const node = field.dom || field;
	const caption = anchor.dom || anchor;
	const entry = { button, target, node, label: caption, display };
	// The parameter name drags, as in TouchDesigner: drop it on another parameter to reference it.
	if ( caption !== node ) caption.draggable = true;
	controls.set( button, entry );
	fields.set( node, entry );
	fields.set( anchor.dom || anchor, entry );
	fields.set( button, entry );
	watchDriverField( editor, entry );
	button.onclick = event => {

		const property = target();
		if ( event.shiftKey ) editor.timeline?.toggleArmed( property );
		else editor.timeline?.toggleKey( property );

	};
	refreshKeyControl( editor.timeline, entry );

}

// A parameter that can't be keyed, for its right-click menu.
export function addParameter( anchor, target, { field = anchor } = {} ) {

	const entry = { target, node: field.dom || field, label: anchor.dom || anchor, unkeyed: true };
	fields.set( entry.node, entry );
	fields.set( entry.label, entry );

}

// Show what a parameter is now, in every field that has it.
export function showParameter( { component, ...target }, read ) {

	const id = targetId( target );
	for ( const button of document.querySelectorAll( '.timeline-key-dot' ) ) {

		const { target: property, node, display } = controls.get( button ), shown = property();
		if ( ! display || ! shown || Array.isArray( shown ) || node.matches( ':focus-within' ) || targetId( shown ) !== id ) continue;
		const value = read( shown );
		if ( value !== undefined ) display( value );

	}

}

export function hoveredTimelineProperty() {

	return hovered?.isConnected ? fields.get( hovered )?.target() : undefined;

}

function refreshKeyControl( timeline, entry ) {

	const { button, target, node, display } = entry;

	const property = target();
	const state = property && timeline?.keyState( property );
	button.disabled = ! state?.available;
	button.dataset.keyState = state?.keyed ? 'key' : state?.animated ? 'animated' : 'unkeyed';
	button.classList.toggle( 'armed', !! state?.armed );
	button.setAttribute( 'aria-pressed', String( !! state?.keyed ) );
	const live = state?.animated || state?.driven;
	if ( ( live || entry.animated ) && display && ! node.matches( ':focus-within, :active' ) && state?.value !== undefined ) display( state.value );
	entry.animated = live;
	markDrivenInputs( timeline, entry, property );

}

export function refreshTimelineKeyControls( timeline ) {

	for ( const button of document.querySelectorAll( '.timeline-key-dot' ) ) {

		refreshKeyControl( timeline, controls.get( button ) );

	}

}

export function watchTimelineFields( root ) {

	root.addEventListener( 'pointerover', event => {

		hovered = event.target;
		while ( hovered && ! fields.has( hovered ) ) hovered = hovered.parentElement;

	} );
	root.addEventListener( 'pointerleave', () => { hovered = undefined; } );

}

// Blender-style drivers: typing #expression into a keyable number field drives
// it (one axis of a vector field), focusing a driven field shows its
// expression, #  alone or a plain number removes the driver.
function numberInputs( node ) {

	return node.matches?.( 'input.Number' ) ? [ node ] : [ ...node.querySelectorAll( 'input.Number' ) ];

}

function inputTarget( entry, input ) {

	const property = entry.target();
	if ( ! property || Array.isArray( property ) ) return undefined;
	const inputs = numberInputs( entry.node );
	const index = inputs.indexOf( input );
	if ( index < 0 ) return undefined;
	return inputs.length > 1 ? { ...property, component: index } : property;

}

function markDrivenInputs( timeline, entry, property ) {

	if ( ! timeline?.driverFor || ! property || Array.isArray( property ) ) return;
	for ( const input of numberInputs( entry.node ) ) {

		const driver = timeline.driverFor( inputTarget( entry, input ) );
		input.classList.toggle( 'driven', !! driver );
		input.classList.toggle( 'driver-error', !! driver?.error );
		if ( driver ) input.title = '#' + driver.expression + ( driver.error ? '\n' + driver.error : '' );
		else if ( input.dataset.driverTitle !== undefined ) input.title = input.dataset.driverTitle;
		if ( driver && input.dataset.driverTitle === undefined ) input.dataset.driverTitle = input.title === '#' + driver.expression ? '' : input.title;

	}

}

function watchDriverField( editor, entry ) {

	const { node } = entry;
	node.addEventListener( 'focusin', event => {

		const input = event.target;
		const driver = input.matches( 'input.Number' ) && editor.timeline?.driverFor?.( inputTarget( entry, input ) );
		if ( ! driver ) return;
		input.value = '#' + driver.expression;
		input.dataset.driverEditing = input.value;
		requestAnimationFrame( () => { if ( document.activeElement === input ) input.select(); } );

	} );
	// Capture runs before the field's own change handler, which would parse the text as a number.
	node.addEventListener( 'change', event => {

		const input = event.target;
		if ( ! input.matches?.( 'input.Number' ) ) return;
		const target = inputTarget( entry, input );
		const text = input.value.trim();
		const editing = input.dataset.driverEditing;
		if ( ! text.startsWith( '#' ) ) {

			// A plain number replaces the driver, as typing over a driven field would.
			if ( editing !== undefined && target ) {

				// Removing the driver refreshes the inspector; keep the typed number for the field's own handler.
				editor.timeline?.setDriver( target );
				input.value = text;

			}
			delete input.dataset.driverEditing;
			return;

		}
		event.stopImmediatePropagation();
		if ( text === editing ) return;
		if ( ! target ) return failDriver( input, text, 'This field cannot be driven.' );
		try {

			editor.timeline.setDriver( target, text.slice( 1 ) );
			delete input.dataset.driverEditing;
			input.classList.remove( 'driver-invalid' );

		} catch ( error ) {

			failDriver( input, text, error.message );

		}

	}, true );
	node.addEventListener( 'focusout', event => {

		const input = event.target;
		requestAnimationFrame( () => {

			if ( document.activeElement === input || ! input.isConnected ) return;
			input.classList.remove( 'driver-invalid' );
			if ( ! input.value.trim().startsWith( '#' ) ) return;
			delete input.dataset.driverEditing;
			const state = entry.target() && editor.timeline?.keyState( entry.target() );
			if ( state?.value !== undefined ) entry.display?.( state.value );
			refreshKeyControl( editor.timeline, entry );

		} );

	} );

}

function failDriver( input, text, message ) {

	input.classList.add( 'driver-invalid' );
	input.title = message;
	requestAnimationFrame( () => {

		input.focus();
		input.value = text;
		input.dataset.driverEditing = '';

	} );

}

// The parameter of a row, for a name or value that isn't tied to it itself.
function besideKey( element ) {

	if ( element?.closest?.( 'button, select' ) ) return undefined;
	const keys = element?.closest?.( '.Row' )?.querySelectorAll( '.timeline-key-dot' );
	return keys?.length === 1 ? controls.get( keys[ 0 ] ) : undefined;

}

// The parameter under an element: the field's entry, its Timeline target,
// and for one input of a vector field, that axis. A label or key button
// stands for the whole parameter.
export function parameterAt( element ) {

	let node = element;
	while ( node && ! fields.has( node ) ) node = node.parentElement;
	const entry = node ? fields.get( node ) : besideKey( element );
	if ( ! entry?.node.isConnected ) return undefined;
	const property = entry.target();
	if ( ! property || Array.isArray( property ) ) return undefined;
	const input = element.closest?.( 'input.Number' );
	const target = input && entry.node.contains( input ) ? inputTarget( entry, input ) : property;
	return target && { entry, target, input: input && entry.node.contains( input ) ? input : undefined };

}

export function parameterInputs( entry ) {

	return numberInputs( entry.node );

}
