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
// Plain numbers and words take /* number */ and /* text */. These lay the stack out:
//
//   // @section Motion (closed)             a folder for what follows; no name ends it
//   // @separator                           a line
//   // @note Drag to look around.           words
//   // @watch energy                        shows a variable of the script as it changes
//   // @graph energy (0..1)                 draws it
//
// Returns { fields, buttons, panel, layout }. panel is 'open', 'hidden', 'off'
// or ''. layout lists everything in the order of the source, as { kind, ... };
// fields and buttons there are the same objects, under control.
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
	if ( /^number$/i.test( text ) ) return typeof value === 'number' ? {} : undefined;
	if ( /^text$/i.test( text ) ) return typeof value === 'string' ? {} : undefined;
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

		return { fields: [], buttons: [], panel: '', layout: [] };

	}

	const lines = comments.flatMap( comment => {

		let at = comment.start;
		return comment.value.split( '\n' ).map( line => {

			const start = at;
			at += line.length + 1;
			return { at: start, line: line.replace( /^\s*\*?\s*/, '' ).trimEnd() };

		} );

	} );
	const fields = new Map();
	const buttons = new Map();
	const layout = [];
	let panel = '';
	const variables = new Set( program.body.filter( node => node.type === 'VariableDeclaration' )
		.flatMap( node => node.declarations ).filter( node => node.id.type === 'Identifier' ).map( node => node.id.name ) );
	const place = ( at, kind, item ) => layout.push( { at, item: { kind, ...item } } );
	const addField = ( at, field ) => {

		fields.set( field.name, field );
		place( at, 'field', { control: field } );

	};
	const functions = new Set( program.body.filter( node => node.type === 'FunctionDeclaration' ).map( node => node.id.name ) );
	for ( const { at, line } of lines ) {

		const param = line.match( /^@param\s+([\w$]+)\s*=\s*(.+)$/ );
		if ( param ) {

			const [ , name, expression ] = param;
			const hinted = expression.match( /^(.*?)\s+\(([^()]*)\)$/ );
			// The words may be written without quotes when the hint says what they are.
			const hintedValue = hinted && ( paramValue( hinted[ 1 ] ) ?? hinted[ 1 ] );
			const hint = hinted && controlHint( hinted[ 2 ], hintedValue );
			const value = hint ? hintedValue : paramValue( expression );
			if ( [ 'number', 'boolean', 'string' ].includes( typeof value ) ) {

				const again = layout.findIndex( ( { item } ) => item.control?.name === name );
				if ( again !== - 1 ) layout.splice( again, 1 );
				addField( at, { name, value, ...hint } );

			}

		}
		const button = line.match( /^@button\s+([\w$]+)(?:\s*=\s*("(?:[^"\\]|\\.)*"))?$/ );
		if ( button && functions.has( button[ 1 ] ) && ! buttons.has( button[ 1 ] ) ) {

			buttons.set( button[ 1 ], { name: button[ 1 ], label: button[ 2 ] && paramValue( button[ 2 ] ) } );
			place( at, 'button', { control: buttons.get( button[ 1 ] ) } );

		}
		const section = line.match( /^@section(?:\s+(.*?))?(?:\s*\((open|closed)\))?$/ );
		if ( section ) place( at, 'section', { text: section[ 1 ] || '', closed: section[ 2 ] === 'closed' } );
		if ( /^@separator$/.test( line ) ) place( at, 'separator' );
		const note = line.match( /^@note\s+(.+)$/ );
		if ( note ) place( at, 'note', { text: note[ 1 ] } );
		const watch = line.match( /^@(watch|graph)\s+([\w$]+)(?:\s+\(([^()]*)\))?$/ );
		if ( watch && variables.has( watch[ 2 ] ) ) {

			const { min, max } = controlHint( watch[ 3 ] || '', 0 ) || {};
			place( at, watch[ 1 ], { name: watch[ 2 ], ...( min < max && { min, max } ) } );

		}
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
		addField( statement.start, { name: id.name, value, ...hint, initializer: { start: init.start, end: init.end, declaration: statement.start, kind: statement.kind } } );

	}
	layout.sort( ( a, b ) => a.at - b.at );
	for ( const { line } of lines ) {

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
		if ( label ) for ( const { item } of layout ) if ( item.name === label[ 1 ] ) item.label = paramValue( label[ 2 ] );

	}
	return { fields: [ ...fields.values() ], buttons: [ ...buttons.values() ], panel, layout: layout.map( entry => entry.item ) };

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

// A script's text with the values of its commented constants written in, for
// languages that read the text themselves. place( position ) says where a
// position in it was in the script's own text. values overrides the script's.
function scriptText( script, values = script.paramValues ) {

	const { source } = script, parts = [], controls = {};
	if ( ! source.includes( '/*' ) ) return { source, values: controls, place: position => position };
	let text = '', at = 0;
	for ( const field of scriptParams( source ).filter( field => field.initializer ) ) {

		const { start, end } = field.initializer, value = controls[ field.name ] = scriptParamValue( { paramValues: values }, field );
		if ( Object.is( value, field.value ) ) continue;
		text += source.slice( at, start );
		const from = text.length;
		text += Object.is( value, - 0 ) ? '-0' : JSON.stringify( value );
		parts.push( { from, to: text.length, start, end } );
		at = end;

	}
	return { source: text + source.slice( at ), values: controls, place( position ) {

		const part = parts.findLast( part => part.from <= position );
		if ( ! part ) return position;
		return position < part.to ? Math.min( part.end, part.start + position - part.from ) : part.end + position - part.to;

	} };

}

// Source whose commented constants can change while it runs, and the code for an
// object of their setters, one of the functions its buttons call and one that
// reads the variables it shows.
function liveScript( source ) {

	const plain = { source, values: {}, setters: '{}', actions: '{}', watches: '{}' };
	if ( ! /\/\*|@(button|watch|graph)/.test( source ) ) return plain;
	const { fields, buttons, layout } = scriptControls( source );
	const inline = fields.filter( field => field.initializer );
	for ( const { initializer } of [ ...inline ].reverse() ) {

		if ( initializer.kind !== 'const' ) continue;
		source = source.slice( 0, initializer.declaration ) + 'let' + source.slice( initializer.declaration + 5 );

	}
	return {
		source,
		values: Object.fromEntries( inline.map( field => [ field.name, field.value ] ) ),
		setters: '{' + inline.map( ( { name } ) => `${ name }: __value => { ${ name } = __value; }` ).join( ',' ) + '}',
		actions: '{' + buttons.map( ( { name } ) => name ).join( ',' ) + '}',
		watches: '{' + layout.filter( item => item.kind === 'watch' || item.kind === 'graph' ).map( ( { name } ) => `${ name }: () => ${ name }` ).join( ',' ) + '}'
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

export { liveScript, scriptControls, scriptParams, scriptParamValue, scriptSourceForExecution, scriptText, scriptValues, serializeScript };
