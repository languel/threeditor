import { parse } from '../vendor/acorn/acorn.mjs';

// The controls a script declares in comments:
//
//   // @param speed = 1 (0..5 step:0.1)     read as params.speed
//   // @param tint = "#4488ff" (color)      also (box|sphere) for a menu
//   const speed = 1; /* 0..5 */             read as speed
//   let spin = true; /* toggle */           also /* color */ and /* box|sphere */
//   // @button drop = "Drop it"             calls the script's function drop()
//   // @panel open                          shows them all in the control stack
//
// Returns { fields, buttons, panel }. panel is 'open', 'hidden', 'off' or ''.
const number = '(-?(?:\\d+\\.?\\d*|\\.\\d+))';
const rangeFormat = new RegExp( `^${ number }\\s*(?:\\.{2,3}|…)\\s*${ number }(?:\\s+step\\s*:?\\s*${ number })?$` );

// What the words beside a value say about its control, or undefined when they
// are only a remark.
function controlHint( text, value ) {

	text = text.trim();
	const range = rangeFormat.exec( text );
	if ( range ) {

		const min = Number( range[ 1 ] ), max = Number( range[ 2 ] ), step = Number( range[ 3 ] );
		if ( typeof value !== 'number' || min > max ) return;
		return { min, max, ...( step > 0 && { step } ) };

	}
	if ( /^colou?r$/i.test( text ) ) return typeof value === 'number' || typeof value === 'string' ? { type: 'color' } : undefined;
	if ( /^(toggle|bool(ean)?|on\/off)$/i.test( text ) ) return typeof value === 'boolean' ? {} : undefined;
	const options = text.split( '|' ).map( option => option.trim() );
	if ( typeof value === 'string' && options.length > 1 && options.every( Boolean ) && options.includes( value ) ) return { options };

}

function paramValue( text ) {

	try {

		return JSON.parse( text );

	} catch {

		return /^'[^'\\]*'$/.test( text ) ? text.slice( 1, - 1 ) : undefined;

	}

}

function scriptControls( source ) {

	const comments = [];
	let program;
	try {

		program = parse( source, { ecmaVersion: 'latest', allowReturnOutsideFunction: true, allowImportExportEverywhere: true, onComment: comments } );

	} catch {

		return { fields: [], buttons: [], panel: '' };

	}

	const lines = comments.flatMap( comment => comment.value.split( '\n' ).map( line => line.replace( /^\s*\*?\s*/, '' ).trimEnd() ) );
	const fields = new Map();
	const buttons = new Map();
	let panel = '';
	const functions = new Set( program.body.filter( node => node.type === 'FunctionDeclaration' ).map( node => node.id.name ) );
	for ( const line of lines ) {

		const param = line.match( /^@param\s+([\w$]+)\s*=\s*(.+)$/ );
		if ( param ) {

			const [ , name, expression ] = param;
			const hinted = expression.match( /^(.*?)\s+\(([^()]*)\)$/ );
			// The words may be written without quotes when the hint says what they are.
			const hintedValue = hinted && ( paramValue( hinted[ 1 ] ) ?? hinted[ 1 ] );
			const hint = hinted && controlHint( hinted[ 2 ], hintedValue );
			const value = hint ? hintedValue : paramValue( expression );
			if ( [ 'number', 'boolean', 'string' ].includes( typeof value ) ) fields.set( name, { name, value, ...hint } );

		}
		const button = line.match( /^@button\s+([\w$]+)(?:\s*=\s*("(?:[^"\\]|\\.)*"))?$/ );
		if ( button && functions.has( button[ 1 ] ) ) buttons.set( button[ 1 ], { name: button[ 1 ], label: button[ 2 ] && paramValue( button[ 2 ] ) } );
		panel = line.match( /^@panel(?:\s+(open|hidden|off))?$/ ) ? line.split( /\s+/ )[ 1 ] || 'open' : panel;

	}
	const beside = new Map( comments.filter( comment => comment.type === 'Block' ).map( comment => [ comment.start, comment.value ] ) );
	const after = at => beside.get( at + source.slice( at ).match( /^[ \t]*/ )[ 0 ].length );
	for ( const statement of program.body ) {

		if ( statement.type !== 'VariableDeclaration' || statement.declarations.length !== 1 ) continue;
		const { id, init } = statement.declarations[ 0 ];
		if ( id.type !== 'Identifier' || ! init || fields.has( id.name ) ) continue;
		const literal = init.type === 'UnaryExpression' && [ '-', '+' ].includes( init.operator ) ? init.argument : init;
		if ( literal.type !== 'Literal' || literal !== init && typeof literal.value !== 'number' ) continue;
		const value = init.operator === '-' ? - literal.value : literal.value;
		const hint = controlHint( after( init.end ) ?? after( statement.end ) ?? '', value );
		if ( ! hint ) continue;
		fields.set( id.name, { name: id.name, value, ...hint, initializer: { start: init.start, end: init.end, declaration: statement.start, kind: statement.kind } } );

	}
	for ( const line of lines ) {

		const options = line.match( /^@options\s+([\w$]+)\s*=\s*(.+)$/ );
		if ( options && fields.has( options[ 1 ] ) ) {

			// Invalid choices leave a normal text field.
			const choices = paramValue( options[ 2 ] );
			if ( Array.isArray( choices ) && choices.every( value => typeof value === 'string' ) ) fields.get( options[ 1 ] ).options = choices;

		}
		const slider = line.match( /^@slider\s+([\w$]+)$/ );
		if ( slider && fields.get( slider[ 1 ] )?.min !== undefined ) fields.get( slider[ 1 ] ).slider = true;
		const label = line.match( /^@label\s+([\w$]+)\s*=\s*("(?:[^"\\]|\\.)*")$/ );
		const target = label && ( fields.get( label[ 1 ] ) || buttons.get( label[ 1 ] ) );
		if ( target ) target.label = paramValue( label[ 2 ] ) ?? target.label; // else keep the name

	}
	return { fields: [ ...fields.values() ], buttons: [ ...buttons.values() ], panel };

}

function scriptParams( source ) {

	return scriptControls( source ).fields;

}

function scriptSourceForExecution( script, source = script.source ) {

	if ( script.generated || ! source.includes( '/*' ) ) return source;
	const bindings = scriptParams( source ).filter( field => field.initializer ).reverse();
	for ( const field of bindings ) {

		const { start, end } = field.initializer;
		const value = scriptParamValue( script, field );
		if ( Object.is( value, field.value ) ) continue;
		const replacement = Object.is( value, - 0 ) ? '-0' : JSON.stringify( value );
		source = source.slice( 0, start ) + replacement + source.slice( end );

	}
	return source;

}

// Source whose commented constants can change while it runs, and the code for an
// object of their setters and one of the functions its buttons call.
function liveScript( source ) {

	const plain = { source, values: {}, setters: '{}', actions: '{}' };
	if ( ! source.includes( '/*' ) && ! source.includes( '@button' ) ) return plain;
	const { fields, buttons } = scriptControls( source );
	const inline = fields.filter( field => field.initializer );
	for ( const { initializer } of [ ...inline ].reverse() ) {

		if ( initializer.kind !== 'const' ) continue;
		source = source.slice( 0, initializer.declaration ) + 'let' + source.slice( initializer.declaration + 5 );

	}
	return {
		source,
		values: Object.fromEntries( inline.map( field => [ field.name, field.value ] ) ),
		setters: '{' + inline.map( ( { name } ) => `${ name }: __value => { ${ name } = __value; }` ).join( ',' ) + '}',
		actions: '{' + buttons.map( ( { name } ) => name ).join( ',' ) + '}'
	};

}

// Every control's value, by name.
function scriptValues( script ) {

	return Object.fromEntries( scriptParams( script.source ).map( field => [ field.name, scriptParamValue( script, field ) ] ) );

}

function scriptParamValue( script, field ) {

	const override = Object.hasOwn( script.paramValues || {}, field.name ) ? script.paramValues[ field.name ] : undefined;
	if ( typeof override !== typeof field.value ) return field.value;
	return typeof override === 'number' && ! Number.isFinite( override ) ? field.value : override;

}

function serializeScript( script ) {

	if ( script.generated ) return script;
	const fields = scriptParams( script.source ).filter( field => ! field.initializer );
	const output = { ...script };
	delete output.parameters;
	if ( fields.length ) output.parameters = Object.fromEntries( fields.map( field => [ field.name, scriptParamValue( script, field ) ] ) );
	return output;

}

export { liveScript, scriptControls, scriptParams, scriptParamValue, scriptSourceForExecution, scriptValues, serializeScript };
