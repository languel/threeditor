// h( 'button', { onclick, class: 'x' }, 'text', child ) builds an element.
export function h( tag, props = {}, ...children ) {

	const element = document.createElement( tag );
	for ( const [ key, value ] of Object.entries( props ) ) {

		if ( value === undefined || value === false ) continue;
		if ( key.startsWith( 'on' ) ) element[ key ] = value;
		else element.setAttribute( key, value === true ? '' : value );

	}
	element.append( ...children.filter( child => child !== null && child !== undefined && child !== false ) );
	return element;

}

const show = value => Number.isInteger( value ) ? String( value ) : value.toFixed( Math.abs( value ) < 10 ? 2 : 1 );

// One labelled control. input( value ) runs while it moves, change( value,
// before ) once it settles.
export function field( { label, value, min, max, options, type = typeof value }, input, change = () => {} ) {

	let before = value;
	const settle = next => { const from = before; before = next; if ( next !== from ) change( next, from ); };
	const row = ( ...controls ) => h( 'label', { class: 'field' }, h( 'span', {}, label ), ...controls );
	if ( type === 'boolean' ) {

		const box = h( 'input', { type: 'checkbox', onchange: () => { input( box.checked ); settle( box.checked ); } } );
		box.checked = value;
		return row( box );

	}
	if ( type === 'color' ) {

		const swatch = h( 'input', { type: 'color', value, oninput: () => input( swatch.value ), onchange: () => { input( swatch.value ); settle( swatch.value ); } } );
		return row( swatch );

	}
	if ( options || type === 'string' ) {

		const control = options ? h( 'select', {}, ...options.map( option => new Option( option, option ) ) ) : h( 'input', { type: 'text' } );
		control.value = value;
		control.onchange = () => { input( control.value ); settle( control.value ); };
		return row( control );

	}
	if ( min !== undefined ) {

		const output = h( 'output', {}, show( value ) );
		const slider = h( 'input', { type: 'range', min, max, step: 'any' } );
		slider.value = value;
		const whole = Number.isInteger( value ) && Number.isInteger( min ) && Number.isInteger( max ) && max - min > 2;
		const read = () => whole ? Math.round( slider.valueAsNumber ) : slider.valueAsNumber;
		slider.oninput = () => { output.value = show( read() ); input( read() ); };
		slider.onchange = () => settle( read() );
		return row( slider, output );

	}
	const number = h( 'input', { type: 'number', step: 'any', inputmode: 'text', value } );
	number.onchange = () => { if ( Number.isFinite( number.valueAsNumber ) ) { input( number.valueAsNumber ); settle( number.valueAsNumber ); } };
	return row( number );

}
