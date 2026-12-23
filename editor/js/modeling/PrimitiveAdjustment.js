import { UICheckbox, UINumber } from '../libs/ui.js';

const OPEN_KEY = 'settings/adjustPanelOpen';
const DEGREES = 180 / Math.PI;

// Where an added object stands, next to the settings that built it.
function placementFields( object ) {

	const axes = [ 'x', 'y', 'z' ];
	const row = ( part, name, scale, options ) => axes.map( ( axis, index ) => ( {
		id: part + '.' + axis, label: index ? axis.toUpperCase() : name + ' X', group: ! index, ...options,
		value: object[ part ][ axis ] * scale, place: value => { object[ part ][ axis ] = value / scale; }
	} ) );
	return [
		...row( 'position', 'Location', 1, { min: - Infinity, max: Infinity, step: 'any' } ),
		...row( 'rotation', 'Rotation', DEGREES, { min: - Infinity, max: Infinity, step: 'any', unit: '°', drag: 45 } )
	];

}

function numberInput( field, live ) {

	const whole = field.step === 1;
	const span = field.max - field.min;
	const input = new UINumber( field.value ).setRange( field.min, field.max )
		.setPrecision( whole ? 0 : field.unit ? 2 : field.step === 'any' ? ( field.value && Math.abs( field.value ) < .1 ? 4 : 3 ) : 2 )
		.setStep( field.drag ?? ( whole ? 5 : field.step === 'any' ? 1 : span / 2 ) )
		.setNudge( whole ? 1 : field.unit ? 1 : field.step === 'any' ? .1 : field.step );
	if ( field.unit ) input.setUnit( field.unit );
	// Operations that rewrite a whole mesh wait for the end of a drag.
	if ( ! live ) input.setScrubDefault( field.value );
	return input.setValue( field.value );

}

// The settings of the last operation, in a panel at the corner of the viewport.
// It folds to its title, and stays until something else happens.
export function PrimitiveAdjustment( editor, viewport ) {

	const panel = document.createElement( 'details' );
	panel.className = 'adjust-panel';
	panel.hidden = true;
	panel.open = editor.config.getKey( OPEN_KEY ) === true;
	const title = document.createElement( 'summary' );
	const body = document.createElement( 'div' );
	body.className = 'adjust-panel-fields';
	const feedback = document.createElement( 'output' );
	feedback.setAttribute( 'role', 'status' );
	panel.append( title, body, feedback );
	viewport.append( panel );
	for ( const type of [ 'pointerdown', 'wheel', 'dblclick' ] ) panel.addEventListener( type, event => event.stopPropagation() );
	panel.addEventListener( 'toggle', () => {

		editor.config.setKey( OPEN_KEY, panel.open );
		if ( ! panel.open ) panel.classList.remove( 'summoned' );

	} );
	new ResizeObserver( () => viewport.style.setProperty( '--adjust-panel-shift', Math.max( 0, panel.offsetHeight - 34 ) + 'px' ) ).observe( panel );
	let current;

	function available() {

		return !! current && editor.history.undos.at( -1 ) === current.command && ! editor.history.historyDisabled &&
			! editor.editWorkspace.exclusive && ! editor.viewTools.mode && ! editor.modalTransform.active && current.available();

	}

	function refresh() {

		panel.hidden = ! available();

	}

	function apply( operation, field, input ) {

		if ( operation !== current || ! available() ) return;
		const previous = operation.values[ field.id ];
		let value = input.getValue();
		if ( field.type !== 'boolean' && field.step === 1 ) value = Math.round( value );
		if ( Number.isNaN( value ) ) { input.setValue( previous ); return; }
		if ( value === previous ) return;
		const values = { ...operation.values, [ field.id ]: value };
		try {

			editor.history.reviseLast( operation.command, () => {

				if ( field.place ) {

					field.place( value );
					operation.placement.updateMatrixWorld( true );
					editor.signals.objectChanged.dispatch( operation.placement );

				} else operation.replace( operation.build( values ) );

			} );
			operation.values = values;
			feedback.textContent = '';

		} catch ( error ) {

			input.setValue( previous );
			feedback.textContent = error.message;

		}

	}

	function record( label, fields, build, operation ) {

		if ( ! operation ) return;
		const all = operation.placement ? [ ...fields, ...placementFields( operation.placement ) ] : fields;
		current = { ...operation, build, values: Object.fromEntries( all.map( field => [ field.id, field.value ] ) ) };
		const target = current;
		title.textContent = label;
		feedback.textContent = '';
		panel.classList.remove( 'summoned' );
		body.replaceChildren( ...all.map( field => {

			const row = document.createElement( 'label' );
			const name = document.createElement( 'span' );
			name.textContent = field.label;
			const boolean = field.type === 'boolean';
			const input = boolean ? new UICheckbox( !! field.value ) : numberInput( field, operation.live !== false );
			row.classList.toggle( 'adjust-panel-check', boolean );
			row.classList.toggle( 'adjust-panel-group', !! field.group );
			input.onChange( () => apply( target, field, input ) );
			if ( field.place ) input.dom.setAttribute( 'aria-label', ( field.id.startsWith( 'position' ) ? 'Location ' : 'Rotation ' ) + field.id.at( -1 ).toUpperCase() );
			row.append( ...( boolean ? [ input.dom, name ] : [ name, input.dom ] ) );
			return row;

		} ) );
		refresh();

	}

	// F9 and the Edit menu: unfold and start typing, or fold again.
	function open() {

		if ( ! available() ) return;
		const show = ! panel.open || getComputedStyle( panel ).display === 'none';
		panel.classList.toggle( 'summoned', show );
		panel.open = show;
		if ( ! show ) return;
		const first = body.querySelector( 'input.Number' ) || body.querySelector( 'input' );
		first?.focus();
		first?.select();

	}

	const { signals } = editor;
	signals.historyChanged.add( refresh );
	signals.objectSelected.add( refresh );
	signals.startPlayer.add( refresh );
	for ( const signal of [ signals.editorCleared, signals.projectLoaded ] ) signal.add( () => { current = null; refresh(); } );
	return { available, refresh, open, record };

}
