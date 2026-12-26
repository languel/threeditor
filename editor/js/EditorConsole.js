import { glyphButton } from './modeling/ModelControls.js?v=physics';

const entries = [];
const subscribers = new Set();
const levels = [ 'debug', 'log', 'info', 'warn', 'error' ];
let installed = false;
let nextID = 1;

function append( level, source, message, line, detail ) {

	entries.push( { id: nextID ++, time: Date.now(), level, source, message, line, detail } );
	if ( entries.length > 500 ) entries.shift();
	for ( const notify of subscribers ) notify();

}

function format( value ) {

	try {

		if ( value instanceof Error ) return value.stack ?? String( value );
		if ( typeof value === 'object' && value !== null ) {

			const visited = new WeakSet();
			return JSON.stringify( value, ( key, entry ) => {

				if ( typeof entry === 'bigint' ) return String( entry );
				if ( typeof entry !== 'object' || entry === null ) return entry;
				if ( visited.has( entry ) ) return '[Circular]';
				visited.add( entry );
				return entry;

			} )?.slice( 0, 4096 ) ?? String( value );

		}
		return String( value );

	} catch {

		return '[Unprintable value]';

	}

}

export function installEditorConsole() {

	if ( installed ) return;
	installed = true;
	for ( const level of levels ) {

		const original = console[ level ].bind( console );
		console[ level ] = ( ...args ) => {

			original( ...args );
			append( level, 'console.' + level, args.map( format ).join( ' ' ).slice( 0, 16384 ) );

		};

	}
	window.addEventListener( 'error', event => {

		append( 'error', event.filename || 'window', event.message || 'Resource failed to load', event.lineno, event.error?.stack );

	} );
	window.addEventListener( 'unhandledrejection', event => {

		append( 'error', 'promise', format( event.reason ) );

	} );

}

export function consoleEntries( level = 'all' ) {

	return entries.filter( entry => level === 'all' || entry.level === level ||
		level === 'errors' && ( entry.level === 'warn' || entry.level === 'error' ) ).map( entry => ( { ...entry } ) );

}

export function openEditorConsole( editor ) {

	installEditorConsole();
	const panel = document.createElement( 'div' );
	panel.className = 'node-domain-editor';
	const toolbar = document.createElement( 'div' );
	toolbar.className = 'node-graph-toolbar editor-2d-header';
	const level = document.createElement( 'select' );
	level.setAttribute( 'aria-label', 'Log level' );
	for ( const [ value, label ] of [ [ 'all', 'All messages' ], [ 'errors', 'Warnings and errors' ],
		[ 'error', 'Errors' ], [ 'warn', 'Warnings' ], [ 'info', 'Info' ], [ 'log', 'Logs' ], [ 'debug', 'Debug' ] ] ) {

		level.add( new Option( label, value ) );

	}
	const search = document.createElement( 'input' );
	search.type = 'search';
	search.placeholder = 'Filter messages';
	search.setAttribute( 'aria-label', 'Filter console messages' );
	const clear = document.createElement( 'button' );
	glyphButton( clear, 'Clear', 'delete', 'Clear messages' );
	toolbar.append( level, search, clear );
	const list = document.createElement( 'div' );
	list.className = 'editor-console-entries';
	list.tabIndex = 0;
	list.setAttribute( 'aria-label', 'Console messages' );
	panel.append( toolbar, list );
	const time = new Intl.DateTimeFormat( undefined, { timeStyle: 'medium' } );

	function sync() {

		const query = search.value.trim().toLowerCase();
		const bottom = list.scrollHeight - list.clientHeight - list.scrollTop < 8;
		const matching = consoleEntries( level.value ).filter( entry =>
			! query || ( entry.message + '\n' + entry.source ).toLowerCase().includes( query ) );
		list.replaceChildren( ...matching.map( entry => {

			const row = document.createElement( 'pre' );
			row.dataset.level = entry.level;
			row.textContent = time.format( entry.time ) + '  ' + entry.level.toUpperCase() + '  ' + entry.source +
				( entry.line ? ':' + entry.line : '' ) + '\n' + ( entry.detail || entry.message );
			return row;

		} ) );
		if ( ! matching.length ) list.textContent = 'No messages to display.';
		if ( bottom ) list.scrollTop = list.scrollHeight;

	}
	let pending;
	const notify = () => { pending ??= requestAnimationFrame( () => { pending = undefined; sync(); } ); };
	search.oninput = level.onchange = sync;
	clear.onclick = () => {

		entries.length = 0;
		for ( const update of subscribers ) update();

	};
	subscribers.add( notify );
	sync();
	editor.editWorkspace.mount( 'console', null, panel, () => {

		subscribers.delete( notify );
		if ( pending !== undefined ) cancelAnimationFrame( pending );

	} );

}
