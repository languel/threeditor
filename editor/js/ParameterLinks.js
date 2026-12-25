import { parameterAt, parameterInputs } from './animation/TimelineKeyControl.js?v=midiparams';
import { objectReference, referenceExpression } from './animation/ParameterPaths.js';

// Parameter references in the TouchDesigner style:
// - Right-click a parameter: Copy Parameter, then right-click another for
//   Paste Value or Paste Reference (a driver that reads the copied one).
// - Drag a parameter's name onto another parameter for the same choices.
// - Drag an Outliner row onto an object field to set it, onto a number to
//   reference that object's same parameter, or into a #driver being typed.
// - Blender's eyedropper: E over an object field or parameter (or Pick from
//   Scene in its menu), then click an object in the viewport or Outliner.

export const PARAMETER_MIME = 'application/x-threeditor-parameter';
export const OBJECT_MIME = 'application/x-threeditor-object';

export function ParameterLinks( editor ) {

	const timeline = () => editor.timeline;
	// The Director camera lives outside the scene.
	const byUuid = uuid => uuid && uuid === editor.camera.uuid ? editor.camera : editor.objectByUuid( uuid );
	let copied = null;
	let hovered = null;
	let picking = null;
	let dropTarget = null;

	const toast = document.createElement( 'div' );
	toast.className = 'parameter-toast';
	toast.setAttribute( 'role', 'status' );
	toast.hidden = true;
	document.body.appendChild( toast );
	let toastTimer;
	function say( text, sticky = false ) {

		toast.textContent = text;
		toast.hidden = false;
		clearTimeout( toastTimer );
		if ( ! sticky ) toastTimer = setTimeout( () => { toast.hidden = true; }, 2600 );

	}

	// --- Parameters -------------------------------------------------------

	const objectOf = uuid => timeline()?.objectOf( uuid );
	const read = target => timeline()?.read( target );
	const isVector = target => ! Number.isInteger( target.component ) && Array.isArray( read( target ) );
	const isNumber = value => Number.isFinite( value ) || typeof value === 'boolean';
	const axes = target => read( target ).map( ( value, component ) => ( { ...target, component } ) );

	function nameOf( target ) {

		const object = objectOf( target.object );
		const axis = Number.isInteger( target.component ) ? '.' + 'xyzw'[ target.component ] : '';
		return ( object?.name || object?.type || 'Missing' ) + ' · ' + ( target.label || target.property ) + axis;

	}

	function expressionOf( target ) {

		const object = objectOf( target.object );
		return object && referenceExpression( editor.scene, object, target );

	}

	// The source readings a destination takes: axis to axis for vectors, one
	// scalar into every axis, or the matching axis of a vector source.
	function pairs( destination, source ) {

		if ( isVector( destination ) ) {

			if ( isVector( source ) ) return axes( destination ).map( ( axis, index ) => [ axis, { ...source, component: index } ] ).filter( ( [ , from ] ) => isNumber( read( from ) ) );
			return isNumber( read( source ) ) ? axes( destination ).map( axis => [ axis, source ] ) : [];

		}
		if ( isVector( source ) ) return Number.isInteger( destination.component ) && isNumber( read( { ...source, component: destination.component } ) ) ?
			[ [ destination, { ...source, component: destination.component } ] ] : [];
		return isNumber( read( source ) ) && isNumber( read( destination ) ) ? [ [ destination, source ] ] : [];

	}

	function same( a, b ) {

		return a.object === b.object && a.kind === b.kind && a.property === b.property && ( a.slot ?? 0 ) === ( b.slot ?? 0 ) &&
			( a.scriptId || a.constraintId || a.index ) === ( b.scriptId || b.constraintId || b.index );

	}

	function pasteReference( hit, source ) {

		const links = pairs( hit.target, source ).filter( ( [ to, from ] ) => ! ( same( to, from ) && to.component === from.component ) );
		if ( ! links.length ) return say( 'These parameters cannot be linked.' );
		try {

			for ( const [ to, from ] of links ) timeline().setDriver( to, expressionOf( from ) );
			say( nameOf( hit.target ) + ' now references ' + nameOf( source ) );

		} catch ( error ) {

			say( error.message );

		}

	}

	// Values go through the field itself, so the inspector makes its usual
	// undoable command (and shows degrees for rotations).
	function pasteValue( hit, source ) {

		const { entry } = hit;
		const inputs = parameterInputs( entry );
		const links = pairs( hit.target, source );
		if ( ! entry.display || ! inputs.length || ! links.length ) return say( 'This value cannot be pasted here.' );
		const whole = entry.target();
		let value = read( whole );
		if ( Array.isArray( value ) ) {

			value = [ ...value ];
			for ( const [ to, from ] of links ) value[ to.component ] = Number( read( from ) );

		} else value = Number( read( links[ 0 ][ 1 ] ) );
		entry.display( value );
		( hit.input || inputs[ 0 ] ).dispatchEvent( new Event( 'change', { bubbles: true } ) );
		say( 'Pasted ' + nameOf( source ) );

	}

	function editDriver( hit ) {

		const input = hit.input;
		if ( ! input ) return;
		input.focus();
		if ( ! input.value.startsWith( '#' ) ) input.value = '#';
		input.setSelectionRange( input.value.length, input.value.length );

	}

	function referenceFromScene( hit ) {

		pick( 'Click an object to reference its ' + ( hit.target.label || hit.target.property ), object => {

			const source = { ...hit.target, object: object.uuid };
			if ( read( source ) === undefined ) return say( ( object.name || object.type ) + ' has no ' + ( hit.target.label || hit.target.property ) + '.' );
			pasteReference( hit, source );

		} );

	}

	function parameterMenu( hit, position, element ) {

		const whole = hit.entry.target();
		const state = timeline().keyState( whole );
		const scalar = ! isVector( hit.target );
		const driver = scalar && timeline().driverFor( hit.target );
		const driven = isVector( hit.target ) ? axes( hit.target ).filter( axis => timeline().driverFor( axis ) ) : driver ? [ hit.target ] : [];
		const from = copied && nameOf( copied );
		const title = nameOf( hit.target );
		const help = { label: 'Help', id: 'help', section: 'Help', run: () => editor.help.about( element ) };
		const controls = editor.midi?.parameters.actions( hit, position, title ) ?? [];
		if ( hit.entry.unkeyed ) return editor.contextMenu.show( title, [ ...controls, help ], position );
		editor.contextMenu.show( title, [
			{ label: state?.keyed ? 'Delete Keyframe' : 'Insert Keyframe', section: 'Keyframes', disabled: ! state?.available, run: () => timeline().toggleKey( whole ) },
			{ label: driver ? 'Edit Driver' : 'Add Driver', section: 'Driver', disabled: ! hit.input || ! scalar, run: () => editDriver( hit ) },
			{ label: driven.length > 1 ? 'Remove Drivers' : 'Remove Driver', section: 'Driver', disabled: ! driven.length, run: () => driven.forEach( target => timeline().setDriver( target ) ) },
			{ label: 'Show Drivers', section: 'Driver', run: () => timeline().setView( 'drivers' ) },
			{ label: 'Copy Parameter', section: 'Reference', run: () => { copied = hit.target; say( 'Copied ' + nameOf( copied ) ); } },
			{ label: from ? 'Paste Value · ' + from : 'Paste Value', section: 'Reference', disabled: ! copied || ! pairs( hit.target, copied ).length, run: () => pasteValue( hit, copied ) },
			{ label: from ? 'Paste Reference · ' + from : 'Paste Reference', section: 'Reference', disabled: ! copied || ! pairs( hit.target, copied ).length, run: () => pasteReference( hit, copied ) },
			{ label: 'Reference from Scene… (E)', section: 'Reference', run: () => referenceFromScene( hit ) },
			{ label: 'Copy Expression', section: 'Reference', run: () => copyText( expressionOf( hit.target ) ) },
			...controls, help
		], position );

	}

	function copyText( text ) {

		navigator.clipboard?.writeText( text ).then( () => say( 'Copied ' + text ), () => say( text, false ) );

	}

	// --- Object fields ----------------------------------------------------

	// Any dropdown whose choices are scene objects (Follow target, Streams,
	// Logic and Compositor object pickers…) is an object field.
	function objectField( element ) {

		const select = element?.closest?.( 'select' );
		return select && [ ...select.options ].some( option => option.value && byUuid( option.value ) ) ? select : undefined;

	}

	function setObjectField( select, object ) {

		if ( ! [ ...select.options ].some( option => option.value === object.uuid ) ) return say( ( object.name || object.type ) + ' cannot be used here.' );
		select.value = object.uuid;
		select.dispatchEvent( new Event( 'change', { bubbles: true } ) );
		say( 'Set to ' + ( object.name || object.type ) );

	}

	function pickInto( select ) {

		pick( 'Click an object to choose it', object => setObjectField( select, object ) );

	}

	function objectFieldMenu( select, position ) {

		const current = select.value && byUuid( select.value );
		editor.contextMenu.show( 'Object', [
			{ label: 'Pick from Scene (E)', section: 'Object', run: () => pickInto( select ) },
			{ label: 'Select ' + ( current?.name || 'Object' ), section: 'Object', disabled: ! current, run: () => editor.select( current ) },
			{ label: 'Copy Reference', section: 'Object', disabled: ! current, run: () => copyText( objectReference( editor.scene, current ) ) },
			{ label: 'Clear', section: 'Object', disabled: ! current || ! [ ...select.options ].some( option => option.value === '' ), run: () => {

				select.value = '';
				select.dispatchEvent( new Event( 'change', { bubbles: true } ) );

			} }
		], position );

	}

	// --- Eyedropper -------------------------------------------------------

	function resolveHit( object ) {

		if ( object.userData.nodeComponentOutput && object.parent ) return object.parent;
		return object.userData.object ?? object;

	}

	function pick( prompt, done ) {

		stopPicking();
		const onHits = intersects => {

			const object = intersects.length && resolveHit( intersects[ 0 ].object );
			stopPicking();
			if ( object && object !== editor.scene ) done( object );
			else say( 'Nothing picked.' );
			return false;

		};
		const onClick = event => {

			const option = event.target.closest?.( '#outliner .option' );
			if ( ! option ) return;
			event.preventDefault();
			event.stopImmediatePropagation();
			const id = Number( option.value );
			const object = id === editor.camera.id ? editor.camera : editor.scene.getObjectById( id );
			stopPicking();
			if ( object && object !== editor.scene ) done( object );

		};
		const onKey = event => {

			if ( event.key !== 'Escape' ) return;
			event.preventDefault();
			event.stopImmediatePropagation();
			stopPicking();
			say( 'Pick cancelled.' );

		};
		editor.signals.intersectionsDetected.add( onHits, null, 100 );
		document.addEventListener( 'click', onClick, true );
		window.addEventListener( 'keydown', onKey, true );
		document.body.classList.add( 'picking-object' );
		picking = { onHits, onClick, onKey };
		say( prompt + ' · Esc to cancel', true );

	}

	function stopPicking() {

		if ( ! picking ) return;
		editor.signals.intersectionsDetected.remove( picking.onHits );
		document.removeEventListener( 'click', picking.onClick, true );
		window.removeEventListener( 'keydown', picking.onKey, true );
		document.body.classList.remove( 'picking-object' );
		toast.hidden = true;
		picking = null;

	}

	// --- Events -----------------------------------------------------------

	document.addEventListener( 'contextmenu', event => {

		const hit = parameterAt( event.target );
		const select = ! hit && objectField( event.target );
		if ( ! hit && ! select ) return;
		event.preventDefault();
		event.stopPropagation();
		const position = { x: event.clientX, y: event.clientY };
		if ( hit ) parameterMenu( hit, position, event.target );
		else objectFieldMenu( select, position );

	}, true );

	document.addEventListener( 'pointerover', event => { hovered = event.target; } );
	window.addEventListener( 'keydown', event => {

		if ( event.code !== 'KeyE' || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || ! hovered?.isConnected ) return;
		const active = document.activeElement;
		if ( active?.matches?.( 'textarea, select, [contenteditable="true"], input:not([type="checkbox"]):not([type="radio"]):not([type="button"])' ) ) return;
		const select = objectField( hovered );
		const hit = ! select && parameterAt( hovered );
		if ( ! select && ! hit ) return;
		event.preventDefault();
		event.stopImmediatePropagation();
		if ( select ) pickInto( select );
		else referenceFromScene( hit );

	}, true );

	document.addEventListener( 'dragstart', event => {

		const hit = parameterAt( event.target );
		if ( ! hit || event.target !== hit.entry.label ) return;
		event.dataTransfer.setData( PARAMETER_MIME, JSON.stringify( hit.target ) );
		event.dataTransfer.setData( 'text/plain', expressionOf( hit.target ) ?? '' );
		event.dataTransfer.effectAllowed = 'copyLink';

	} );

	function driverText( element ) {

		return element?.matches?.( 'input.Number' ) && element === document.activeElement && element.value.trim().startsWith( '#' ) ? element : undefined;

	}

	function markDrop( element ) {

		if ( dropTarget === element ) return;
		dropTarget?.classList.remove( 'link-drop' );
		dropTarget = element;
		dropTarget?.classList.add( 'link-drop' );

	}

	document.addEventListener( 'dragover', event => {

		const types = event.dataTransfer?.types || [];
		const parameter = types.includes( PARAMETER_MIME ), object = types.includes( OBJECT_MIME );
		if ( ! parameter && ! object ) return;
		const text = driverText( event.target );
		const hit = ! text && parameterAt( event.target );
		const select = ! text && ! hit && object && objectField( event.target );
		const element = text || hit && ( hit.input || hit.entry.label ) || select;
		markDrop( element || null );
		if ( ! element ) return;
		event.preventDefault();
		event.dataTransfer.dropEffect = 'link';

	}, true );
	document.addEventListener( 'dragleave', event => { if ( event.target === dropTarget ) markDrop( null ); }, true );
	document.addEventListener( 'dragend', () => markDrop( null ), true );

	document.addEventListener( 'drop', event => {

		const types = event.dataTransfer?.types || [];
		if ( ! types.includes( PARAMETER_MIME ) && ! types.includes( OBJECT_MIME ) ) return;
		markDrop( null );
		let source, object;
		try {

			source = types.includes( PARAMETER_MIME ) ? JSON.parse( event.dataTransfer.getData( PARAMETER_MIME ) ) : undefined;

		} catch { source = undefined; }
		if ( ! source ) object = byUuid( event.dataTransfer.getData( OBJECT_MIME ) );
		if ( ! source && ! object ) return;
		const text = driverText( event.target );
		const hit = ! text && parameterAt( event.target );
		const select = ! text && ! hit && object && objectField( event.target );
		if ( ! text && ! hit && ! select ) return;
		event.preventDefault();
		event.stopPropagation();
		if ( text ) return insertText( text, source ? expressionOf( source ) : objectReference( editor.scene, object ) );
		if ( select ) return setObjectField( select, object );
		const position = { x: event.clientX, y: event.clientY };
		if ( source ) {

			const usable = pairs( hit.target, source ).length > 0;
			editor.contextMenu.show( 'Link ' + nameOf( source ), [
				{ label: 'Reference', section: nameOf( hit.target ), disabled: ! usable, run: () => pasteReference( hit, source ) },
				{ label: 'Paste Value', section: nameOf( hit.target ), disabled: ! usable, run: () => pasteValue( hit, source ) }
			], position );
			return;

		}
		const onObject = { ...hit.target, object: object.uuid };
		const name = object.name || object.type;
		const scalar = ! isVector( hit.target ) && isNumber( read( hit.target ) );
		editor.contextMenu.show( 'Link ' + name, [
			{ label: 'Reference ' + name + ' · ' + ( hit.target.label || hit.target.property ), section: nameOf( hit.target ),
				disabled: read( onObject ) === undefined || object.uuid === hit.target.object, run: () => pasteReference( hit, onObject ) },
			{ label: 'Distance to ' + name, section: nameOf( hit.target ), disabled: ! scalar || object.uuid === hit.target.object,
				run: () => setExpression( hit, 'dist(me, ' + objectReference( editor.scene, object ).slice( 3, - 1 ) + ')' ) },
			{ label: 'Insert ' + objectReference( editor.scene, object ) + ' in a driver', section: nameOf( hit.target ), disabled: ! hit.input || ! scalar,
				run: () => { editDriver( hit ); insertText( hit.input, objectReference( editor.scene, object ) ); } }
		], position );

	}, true );

	function setExpression( hit, expression ) {

		try {

			timeline().setDriver( hit.target, expression );
			say( nameOf( hit.target ) + ' = #' + expression );

		} catch ( error ) {

			say( error.message );

		}

	}

	function insertText( input, text ) {

		if ( ! text ) return;
		input.focus();
		const start = input.selectionStart ?? input.value.length, end = input.selectionEnd ?? start;
		input.value = input.value.slice( 0, start ) + text + input.value.slice( end );
		input.setSelectionRange( start + text.length, start + text.length );

	}

	return { pick, stopPicking, get copied() { return copied; } };

}
