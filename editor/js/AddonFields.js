import { UICheckbox, UIElement, UIInput, UINumber, UIRow, UISelect, UISpan, UIText } from './libs/ui.js';
import { addTimelineKey } from './animation/TimelineKeyControl.js?v=param-links';
import { SetValueCommand } from './commands/SetValueCommand.js';
import { readUserData, writeUserData } from '../../engine/animation/TimelineBindings.js';

// Property rows for add-on sections, built like the editor's own (script
// parameters, Object and Material properties): a label, a key diamond, and a
// control chosen from the field's type.
//
// A field: { path: 'cloth.pinAmount', label, default, type?,
//   min?, max?, step?, precision?, unit?, slider?,   numbers
//   options?: [ value ] | { value: label },          a choice
//   keyable?, visible?( object ), get?( object ), set?( object, value ), title? }
//
// The value lives at path inside object.userData and changes through an
// undoable SetValueCommand. Numbers, switches and choices with a path can be
// keyed and driven on the Timeline (kind 'userData'), unless keyable is false;
// make a field keyable only when the add-on reads it while it runs. get and
// set replace the path for values kept elsewhere; such fields are not keyable.
// default may be a function of the object, such as a preset's value; then give
// type ('number', 'switch', 'choice' or 'text').

export function fieldDefault( field, object ) {

	return typeof field.default === 'function' ? field.default( object ) : field.default;

}

export function fieldPath( field ) {

	return typeof field.path === 'string' ? field.path.split( '.' ) : null;

}

export function fieldValue( field, object ) {

	const value = field.get ? field.get( object ) : readUserData( object.userData, fieldPath( field ) );
	return value === undefined ? fieldDefault( field, object ) : value;

}

export function fieldType( field ) {

	if ( field.type ) return field.type;
	if ( field.options ) return 'choice';
	const sample = field.default;
	return typeof sample === 'boolean' ? 'switch' : typeof sample === 'number' ? 'number' : 'text';

}

export function keyableField( field ) {

	return field.keyable !== false && ! field.get && !! fieldPath( field ) && fieldType( field ) !== 'text';

}

function choices( options ) {

	return Array.isArray( options ) ? Object.fromEntries( options.map( value => [ value, String( value ) ] ) ) : options;

}

export function addonFieldRow( editor, field, getObject, keyLabel = field.label ) {

	const row = new UIRow().addClass( 'addon-field' );
	const caption = new UIText( field.label ).setClass( 'Label' );
	if ( field.title ) caption.dom.title = field.title;
	row.add( caption );
	const type = fieldType( field );
	let control;
	if ( type === 'choice' ) {

		control = new UISelect().setOptions( choices( field.options ) );

	} else if ( type === 'switch' ) {

		control = new UICheckbox( false ).addClass( 'script-param-toggle' );
		control.dom.setAttribute( 'role', 'switch' );

	} else if ( type === 'number' ) {

		control = new UINumber().setPrecision( field.precision ?? 2 ).setWidth( '60px' );
		if ( field.step !== undefined ) control.setStep( field.step ).setNudge( field.step );
		if ( field.unit ) control.setUnit( field.unit );
		control.setRange( field.min ?? - Infinity, field.max ?? Infinity );
		if ( typeof field.default === 'number' ) control.setScrubDefault( field.default );
		if ( field.min !== undefined && field.max !== undefined ) control.setScrubRange( field.min, field.max );

	} else {

		control = new UIInput( '' );

	}
	control.dom.setAttribute( 'aria-label', field.label );

	const object = () => getObject();
	let gesture;
	function change( value, dragging = false ) {

		const target = object();
		if ( ! target || Object.is( fieldValue( field, target ), value ) ) return;
		if ( field.set ) {

			field.set( target, value );
			return;

		}
		const next = writeUserData( target.userData, fieldPath( field ), value );
		// Revise only this drag's command, even after a pause. Other fields
		// also write userData, so time-based merging could join unrelated edits.
		if ( dragging && gesture?.object === target && editor.history.reviseLast( gesture, () => {

			gesture.newValue = next;
			gesture.execute();

		} ) ) return;

		const command = new SetValueCommand( editor, target, 'userData', next );
		command.updatable = false;
		editor.execute( command, `Set ${ field.label }` );
		if ( dragging ) gesture = command;

	}
	control.onChange( () => {

		let value = control.getValue();
		if ( type === 'choice' && typeof field.default === 'number' ) value = Number( value );
		change( value );

	} );

	// A slider next to the number, as script parameters have, for bounded numbers.
	let slider;
	let view = control;
	if ( type === 'number' && field.slider && field.min !== undefined && field.max !== undefined ) {

		slider = new UIElement( document.createElement( 'input' ) ).setClass( 'script-param-slider' );
		Object.assign( slider.dom, { type: 'range', min: field.min, max: field.max, step: field.step ?? 'any' } );
		slider.dom.setAttribute( 'aria-label', field.label + ' slider' );
		const finish = () => { gesture = undefined; };
		slider.onInput( () => {

			const value = Number( slider.dom.value );
			// Keep the readout live even when the row retains focus between clicks.
			control.setValue( value );
			change( value, true );

		} );
		slider.dom.addEventListener( 'pointerdown', finish );
		slider.dom.addEventListener( 'pointerup', finish );
		slider.onChange( finish );
		slider.dom.addEventListener( 'pointercancel', finish );
		slider.dom.addEventListener( 'blur', finish );
		// UINumber updates its value while captured but emits change on release.
		control.dom.addEventListener( 'pointermove', event => {

			if ( control.dom.hasPointerCapture( event.pointerId ) ) change( control.getValue(), true );

		} );
		control.dom.addEventListener( 'lostpointercapture', finish );
		control.dom.addEventListener( 'pointerup', finish );
		control.dom.addEventListener( 'pointercancel', () => {

			change( control.getValue(), true );
			finish();

		} );
		view = new UISpan().setClass( 'script-param-slider-group' ).add( slider, control );

	}
	view.addClass?.( 'script-param-value' );
	row.add( view );

	const show = value => {

		if ( value === undefined ) return;
		control.setValue( type === 'choice' ? String( value ) : value );
		if ( slider ) slider.dom.value = value;

	};
	if ( keyableField( field ) ) {

		addTimelineKey( editor, caption, keyLabel, () => object() && ( {
			object: object().uuid, kind: 'userData', property: field.path, label: keyLabel
		} ), { field: control, display: show } );

	}

	function update() {

		const target = object();
		const visible = !! target && ( field.visible?.( target ) ?? true );
		row.setDisplay( visible ? '' : 'none' );
		if ( visible ) {

			const value = fieldValue( field, target );
			if ( document.activeElement !== control.dom ) show( value );
			else if ( slider ) slider.dom.value = value;

		}

	}
	update();
	return { row, update };

}
