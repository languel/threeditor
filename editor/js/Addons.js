import * as THREE from 'three';
import * as Commands from './commands/Commands.js?v=midiparams';
import { appConfirm } from './AppDialog.js?v=app-dialogs-2';
import { scriptText } from '../../engine/scripting/ScriptParams.js';
import { currentAddonURL, defaultOptions, importAddon, addonEntry, ADDON_API_VERSION } from '../../engine/core/Addons.js';
import { registerUserDataTargets } from '../../engine/animation/TimelineBindings.js';
import { fieldDefault, keyableField, addonFieldRow } from './AddonFields.js?v=midiparams';

// Editor add-ons. An add-on is one ES module (see docs/addons.md):
//
//   export default {
//     id: 'example.shrinkwrap', name: 'Shrinkwrap', version: '1.0.0',
//     options: { offset: { type: 'number', default: 0 } },
//     editor( ctx ) { ... },   // runs in the editor while the add-on is on
//     runtime( ctx ) { ... }   // runs in Play mode, published pages and engine hosts
//   };
//
// Add-ons live in one of two scopes. "project" add-ons are saved inside the
// project, travel with it and publish with it. "browser" add-ons are editor
// tools kept in this browser's settings, for every project. Only project
// add-ons have a runtime part that runs.

const USER_KEY = 'settings/addons';
const TRUST_KEY = 'settings/trustedAddons';

export function hashSource( text = '' ) {

	let hash = 0x811c9dc5;
	for ( let i = 0; i < text.length; i ++ ) hash = Math.imul( hash ^ text.charCodeAt( i ), 0x01000193 );
	return ( hash >>> 0 ).toString( 16 ).padStart( 8, '0' );

}

const toolName = text => String( text ).toLowerCase().replace( /[^a-z0-9_]+/g, '_' ).replace( /^_+|_+$/g, '' );

export class AddonHost {

	constructor( editor ) {

		this.editor = editor;
		this.records = new Map(); // id -> record
		this.listeners = new Set();
		this.contributions = new Set(); // menu items, commands and panels the add-ons contributed
		this.watchTimer = null;
		this.apiVersion = ADDON_API_VERSION;

	}

	// --- Listing ---------------------------------------------------------------

	list() {

		return [ ...this.records.values() ].map( record => this.describe( record ) );

	}

	describe( { entry, scope, status, error, definition, watch, folder } ) {

		return {
			id: entry.id, name: definition?.name ?? entry.name, version: definition?.version ?? entry.version,
			description: definition?.description ?? '', help: typeof definition?.help === 'string' ? definition.help : '', scope, status, error: error || '',
			enabled: entry.enabled, url: entry.url || '', folder: folder || '', watching: !! watch,
			editor: typeof definition?.editor === 'function', runtime: typeof definition?.runtime === 'function',
			options: entry.options, optionSpecs: definition?.options ?? {}
		};

	}

	get( id ) {

		const record = this.records.get( id );
		if ( ! record ) throw new Error( 'No add-on with id ' + id );
		return record;

	}

	changed() {

		for ( const listener of this.listeners ) listener();

	}

	// --- Install and remove -------------------------------------------------------

	// Add an add-on from module text or a URL. The module is imported once to
	// learn its id, name and version. Returns the description.
	async install( { source, url, folder, handle, options = {}, enabled = true, scope = 'project' } = {} ) {

		if ( source === undefined ) {

			if ( ! url ) throw new Error( 'Give source or url' );
			source = await fetchText( url );

		}
		const probe = await importAddon( { id: 'probe', source } );
		const id = probe.id;
		if ( ! id ) throw new Error( 'The add-on must export an id' );
		if ( this.records.has( id ) ) await this.remove( id );
		const entry = addonEntry( { id, name: probe.name, version: probe.version, source, url, options, enabled } );
		const record = { entry, scope: scope === 'browser' ? 'browser' : 'project', status: 'inactive', folder, handle };
		this.records.set( id, record );
		this.trust( source );
		await this.activate( record );
		this.persist();
		this.changed();
		return this.describe( record );

	}

	async remove( id ) {

		const record = this.get( id );
		this.deactivate( record );
		this.records.delete( id );
		this.persist();
		this.changed();
		return { removed: id };

	}

	async update( id, { enabled, options, scope } = {} ) {

		const record = this.get( id );
		if ( scope !== undefined ) record.scope = scope === 'browser' ? 'browser' : 'project';
		if ( options !== undefined ) record.entry.options = { ...options };
		if ( enabled !== undefined ) record.entry.enabled = !! enabled;
		await this.activate( record );
		this.persist();
		this.changed();
		return this.describe( record );

	}

	// Fetch the add-on again from its file or URL and restart it.
	async reload( id ) {

		const record = this.get( id );
		const source = record.handle ? await ( await record.handle.getFile() ).text() :
			record.entry.url ? await fetchText( record.entry.url ) : record.entry.source;
		record.entry.source = source;
		this.trust( source );
		await this.activate( record );
		this.persist();
		this.changed();
		return this.describe( record );

	}

	// Poll the add-on's file or URL every second and reload it when it changes.
	watch( id, on = true ) {

		const record = this.get( id );
		if ( ! record.entry.url && ! record.handle ) throw new Error( 'Only add-ons loaded from a file or URL can be watched' );
		record.watch = on ? { last: record.entry.source } : null;
		this.scheduleWatch();
		this.changed();
		return this.describe( record );

	}

	scheduleWatch() {

		const watched = [ ...this.records.values() ].some( record => record.watch );
		if ( watched && ! this.watchTimer ) this.watchTimer = setInterval( () => this.poll(), 1000 );
		if ( ! watched && this.watchTimer ) {

			clearInterval( this.watchTimer );
			this.watchTimer = null;

		}

	}

	async poll() {

		if ( this.polling ) return;
		this.polling = true;
		try {

			for ( const record of this.records.values() ) {

				if ( ! record.watch ) continue;
				try {

					const text = record.handle ? await ( await record.handle.getFile() ).text() : await fetchText( record.entry.url );
					if ( text === record.watch.last ) continue;
					record.watch.last = text;
					await this.reload( record.entry.id );
					this.notify( `Reloaded add-on ${ record.entry.name }` );

				} catch ( error ) {

					record.error = error.message;
					this.changed();

				}

			}

		} finally {

			this.polling = false;

		}

	}

	// --- Trust -----------------------------------------------------------------------

	// Add-ons added in this browser are trusted. Add-ons that arrive inside an
	// opened project are not, until the user agrees to run them, unless their
	// code was just fetched from this site (sameSite): whoever can publish
	// there can already change the editor itself, so asking adds nothing.
	trusted( source ) {

		return ( this.editor.config.getKey( TRUST_KEY ) || [] ).includes( hashSource( source ) );

	}

	trust( source ) {

		const list = this.editor.config.getKey( TRUST_KEY ) || [];
		const hash = hashSource( source );
		if ( ! list.includes( hash ) ) this.editor.config.setKey( TRUST_KEY, [ ...list, hash ].slice( - 200 ) );

	}

	async allow( id ) {

		const record = this.get( id );
		this.trust( record.entry.source );
		await this.activate( record );
		this.changed();
		return this.describe( record );

	}

	// --- Activation -------------------------------------------------------------------

	async activate( record ) {

		this.deactivate( record );
		record.error = '';
		const { entry } = record;
		if ( ! entry.enabled ) {

			record.status = 'disabled';
			return;

		}
		if ( entry.source !== undefined && ! record.sameSite && ! this.trusted( entry.source ) ) {

			record.status = 'untrusted';
			return;

		}
		try {

			const definition = record.definition = await importAddon( entry );
			if ( definition.id && definition.id !== entry.id ) throw new Error( `The module's id is ${ definition.id }, not ${ entry.id }` );
			entry.name = definition.name || entry.name;
			entry.version = definition.version || entry.version;
			record.cleanups = [];
			if ( typeof definition.editor === 'function' ) {

				const result = await definition.editor( this.context( record ) );
				if ( typeof result === 'function' ) record.cleanups.push( result );

			}
			record.status = 'active';

		} catch ( error ) {

			this.deactivate( record );
			record.status = 'error';
			record.error = error.message;
			console.error( `Addon ${ entry.id }:`, error );

		}

	}

	deactivate( record ) {

		for ( const cleanup of ( record.cleanups || [] ).splice( 0 ).reverse() ) {

			try { cleanup(); } catch ( error ) { console.error( error ); }

		}
		if ( record.status === 'active' ) record.status = 'inactive';
		this.changed();

	}

	// What an add-on's editor( ctx ) receives.
	context( record ) {

		const editor = this.editor;
		const host = this;
		const { entry } = record;
		const cleanup = fn => { record.cleanups.push( fn ); return fn; };
		const contribute = item => {

			const contribution = { addon: entry.id, addonName: entry.name, ...item };
			host.contributions.add( contribution );
			host.changed();
			return cleanup( () => { host.contributions.delete( contribution ); host.changed(); } );

		};

		const ctx = {
			editor, THREE, commands: Commands, signals: editor.signals,
			addon: { id: entry.id, name: entry.name, version: entry.version, scope: record.scope, url: entry.url && new URL( entry.url, document.baseURI ).href },
			get plugin() { return this.addon; }, // the name before add-ons
			apiVersion: ADDON_API_VERSION,
			get options() { return { ...defaultOptions( record.definition ), ...entry.options }; },
			setOptions: async options => { await host.update( entry.id, { options: { ...entry.options, ...options } } ); },

			selection: () => [ ...( editor.selector?.selection ?? ( editor.selected ? [ editor.selected ] : [] ) ) ],
			execute: ( command, label ) => editor.execute( command, label ),
			notify: message => host.notify( message ),
			onCleanup: cleanup,
			scriptText, // a script's text with the values of its controls in it
			on: ( signal, handler ) => {

				editor.signals[ signal ].add( handler );
				return cleanup( () => editor.signals[ signal ].remove( handler ) );

			},

			// An entry in the command palette (F3). Kept for older add-ons;
			// addCommand does the same and can take a key binding.
			addMenuItem: ( { label, run } ) => ctx.addCommand( { id: 'menu.' + label.toLowerCase().replace( /[^a-z0-9]+/g, '-' ), label, run } ),

			// A command in the command palette (F3) and keymap.
			addCommand: ( { id, label, run, binding = '', category = 'Add-ons' } ) => {

				const action = { id: `addon.${ entry.id }.${ id }`, label, category, defaults: { basic: binding, blender: binding }, run };
				editor.keymap.register( action );
				editor.keymap.changed();
				const remove = contribute( { kind: 'command', label, run, action: action.id } );
				return cleanup( () => {

					remove();
					const at = editor.keymap.actions.indexOf( action );
					if ( at !== - 1 ) editor.keymap.actions.splice( at, 1 );
					editor.keymap.changed();

				} );

			},

			// A panel in the viewport sidebar (N), as Blender add-ons have: in a tab
			// named after the add-on, or the tab you name, which panels from
			// several add-ons can share. render( element ) fills it the first time
			// it shows and may return a cleanup function. Its command opens the
			// sidebar on its tab. Without a viewport (tests, other
			// hosts) it opens as a floating window instead.
			addPanel: ( { id = 'panel', title, tab = entry.name, render, width = 260, open = true } ) => {

				const label = title || entry.name;
				const sidebar = editor.viewportSidebar;
				if ( ! sidebar ) {

					const panel = new AddonPanel( `${ entry.id }.${ id }`, label, render, width );
					const remove = contribute( { kind: 'panel', label, run: () => panel.open() } );
					cleanup( () => { remove(); panel.close(); } );
					return panel;

				}
				// render( element, ui ): ui.field( field, object?, parent? ) adds a
				// property row like a section's (AddonFields.js) for the selected
				// object, or the object you give, and keeps it current.
				const draw = element => {

					const rows = [], signals = [];
					const update = () => rows.forEach( row => row.update() );
					const ui = {
						field: ( field, object = () => editor.selected, parent = element ) => {

							const target = typeof object === 'function' ? object : () => object;
							const keyLabel = `${ tab } · ${ field.label }`;
							const made = addonFieldRow( editor, field, target, keyLabel );
							parent.append( made.row.dom );
							rows.push( made );
							if ( keyableField( field ) ) signals.push( registerUserDataTargets( object => object === target() && ( field.visible?.( object ) ?? true )
								? [ { property: field.path, label: keyLabel, default: fieldDefault( field, object ) } ] : [] ) );
							return made;

						},
						update
					};
					for ( const name of [ 'objectSelected', 'objectChanged', 'sceneGraphChanged' ] ) {

						editor.signals[ name ].add( update );
						signals.push( () => editor.signals[ name ].remove( update ) );

					}
					const result = render( element, ui );
					editor.timeline?.refreshKeyControls?.();
					return () => {

						signals.forEach( remove => remove() );
						typeof result === 'function' ? result() : result?.dispose?.();

					};

				};
				const tabId = 'addon:' + tab;
				const removeSection = sidebar.addSection( { tab: tabId, tabTitle: tab, id: `${ entry.id }.${ id }`, title: label, width, open, render: draw } );
				const remove = contribute( { kind: 'panel', label, run: () => sidebar.show( tabId ) } );
				cleanup( () => { remove(); removeSection(); } );
				return { open: () => sidebar.show( tabId ), close: removeSection };

			},

			// A section in the Properties panel's Add-ons tab, shown while the
			// selected object (or the Scene) matches. fields (an array, or a
			// function of the object) become standard property rows bound to
			// userData paths, keyable on the Timeline; see AddonFields.js.
			// render( element, object, ui ) may add more, with ui.field( field )
			// for more rows, and return a cleanup function or { update( object ),
			// dispose() } to refresh in place instead of being rebuilt.
			addObjectSection: ( { id = 'section', title, match, fields, render } ) => {

				const label = title || entry.name;
				const remove = contribute( { kind: 'section', id: `${ entry.id }.${ id }`, label, match, fields, render } );
				const unregister = registerUserDataTargets( object => {

					if ( ! match?.( object ) ) return [];
					const list = ( typeof fields === 'function' ? fields( object ) : fields ) || [];
					return list.filter( field => keyableField( field ) && ( field.visible?.( object ) ?? true ) )
						.map( field => ( { property: field.path, label: `${ label } · ${ field.label }`, default: fieldDefault( field, object ) } ) );

				} );
				return cleanup( () => { remove(); unregister(); } );

			},

			// A small glyph after an object's name in the Outliner, for objects
			// that match. glyph is an SVG or text; title may be a function of the object.
			addBadge: ( { id = 'badge', glyph, title = entry.name, match } ) =>
				contribute( { kind: 'badge', id: `${ entry.id }.${ id }`, label: entry.name, glyph, title, match } ),

			// An item in the right-click menu of the viewport and the Outliner. It
			// shows when match( objects ) is true for the selection (all of it).
			addContextMenuItem: ( { label, section = entry.name, match = () => true, run } ) =>
				contribute( { kind: 'contextMenu', label, section, match, run } ),

			// A button in the viewport's tool strip. visible() and pressed() are
			// read again whenever the add-on calls refresh().
			addToolbarButton: ( { id = 'button', title, glyph, run, visible = () => true, pressed } ) =>
				contribute( { kind: 'toolbar', id: `${ entry.id }.${ id }`, label: title || entry.name, glyph, run, visible, pressed } ),

			// A script language: scripts whose type is language.type are edited in the
			// Script panel in it, and left to the add-on to run. See docs/addons.md.
			// refresh() on the result shows the script's status and marks again.
			addScriptLanguage: language => {

				const remove = contribute( { kind: 'language', label: language.label, language } );
				return { refresh: () => editor.codePanel?.showLanguageStatus(), remove };

			},

			// Redraw the add-on's sections, badges and buttons after its state changed.
			refresh: () => host.changed(),

			// A tool for page scripts and agents (window.threeditor and WebMCP). The
			// full name is threeditor_addon_<add-on>_<name>.
			addTool: ( { name, description, inputSchema = { type: 'object', properties: {} }, run, readOnly = false } ) => {

				const full = `threeditor_addon_${ toolName( entry.id ) }_${ toolName( name ) }`.slice( 0, 64 );
				const remove = window.threeditor?.addTool?.( { name: full, description: `[${ entry.name }] ${ description }`, inputSchema, run, readOnly } );
				return cleanup( () => remove?.() );

			}
		};
		return ctx;

	}

	// The languages that add-ons brought, and the one for a script type.
	scriptLanguages() {

		return [ ...this.contributions ].filter( item => item.kind === 'language' ).map( item => item.language );

	}

	scriptLanguage( type ) {

		return type ? this.scriptLanguages().find( language => language.type === type ) : undefined;

	}

	// Context menu actions add-ons added for these objects (ctx.addContextMenuItem).
	contextActions( objects ) {

		const actions = [];
		for ( const item of this.contributions ) {

			if ( item.kind !== 'contextMenu' ) continue;
			try {

				if ( item.match( objects ) ) actions.push( { label: item.label, section: item.section, run: () => {

					try { const result = item.run( objects ); if ( result?.catch ) result.catch( error => this.notify( error.message ) ); }
					catch ( error ) { this.notify( error.message ); }

				} } );

			} catch ( error ) {

				console.warn( `Add-on menu item ${ item.label }:`, error );

			}

		}
		return actions;

	}

	notify( message ) {

		console.info( message );
		const toast = document.createElement( 'div' );
		toast.className = 'addon-toast';
		toast.setAttribute( 'role', 'status' );
		toast.textContent = message;
		document.body.append( toast );
		setTimeout( () => toast.remove(), 2600 );

	}

	// --- Persistence ---------------------------------------------------------------------

	serializeEntry( { entry, folder } ) {

		// An add-on from a project folder keeps its file path as url. ProjectFolder
		// drops the source when it writes app.json, because the file holds it.
		if ( folder ) return { id: entry.id, name: entry.name, version: entry.version, source: entry.source, url: folder, options: entry.options, enabled: entry.enabled };
		return { id: entry.id, name: entry.name, version: entry.version, source: entry.source, url: entry.url, options: entry.options, enabled: entry.enabled };

	}

	// Project add-ons, for Editor.toJSON().
	toJSON() {

		return [ ...this.records.values() ].filter( record => record.scope === 'project' ).map( record => this.serializeEntry( record ) );

	}

	persist() {

		const user = [ ...this.records.values() ].filter( record => record.scope === 'browser' ).map( record => this.serializeEntry( record ) );
		this.editor.config.setKey( USER_KEY, user );

	}

	// An add-on installed from this site's own files (addons/*.js) is updated
	// with the editor, so a saved copy of its code is replaced by the current
	// file. If the saved copy was allowed to run, so is the update. Other
	// add-ons, and any fetch that fails (offline), keep their saved code.
	async freshSource( source, url, fetched = {} ) {

		if ( source === undefined || ! url ) return source;
		try {

			if ( ! sameSite( url ) ) return source;
			const latest = await fetchText( url );
			if ( latest !== source && this.trusted( source ) ) this.trust( latest );
			fetched.sameSite = true;
			return latest;

		} catch {

			return source;

		}

	}

	// Start the browser's add-ons once at startup.
	async loadUser() {

		for ( const raw of this.editor.config.getKey( USER_KEY ) || [] ) {

			try {

				const entry = addonEntry( { ...raw, source: await this.freshSource( raw.source, raw.url ) } );
				const record = { entry, scope: 'browser', status: 'inactive' };
				this.records.set( entry.id, record );
				await this.activate( record );

			} catch ( error ) {

				console.error( 'Add-on:', error );

			}

		}
		this.changed();

	}

	// Replace the project add-ons with a loaded project's. files( path ) can
	// return the source of an add-on saved by path in a project folder; base
	// resolves relative add-on urls (a project opened from a URL). deferTrust
	// keeps the question for askPendingTrust(): a play link presents first, and
	// Play runs only the runtime half, which needs no permission.
	async loadProject( list = [], { files, base, deferTrust = false } = {} ) {

		this.clearProject();
		const untrusted = [];
		for ( const raw of list ) {

			try {

				let source = raw.source;
				let handle;
				let url = raw.url;
				if ( source === undefined && files && url ) ( { source, handle } = await files( url ) ?? {} );
				if ( url && base && ! handle ) url = new URL( url, base ).href;
				// Fetch url-only add-ons now, so they wait for permission like any other code.
				const fetched = {};
				if ( source === undefined && url ) {

					source = await fetchText( url );
					fetched.sameSite = sameSite( url );

				} else if ( ! handle && ! base ) source = await this.freshSource( source, url, fetched );
				const entry = addonEntry( { ...raw, url, source } );
				if ( this.records.has( entry.id ) ) continue; // a browser add-on of the same id wins
				const record = { entry, scope: 'project', status: 'inactive', handle, folder: handle ? raw.url : undefined, sameSite: fetched.sameSite === true };
				this.records.set( entry.id, record );
				await this.activate( record );
				if ( record.status === 'untrusted' ) untrusted.push( record );

			} catch ( error ) {

				console.error( 'Add-on:', error );

			}

		}
		this.changed();
		this.pendingTrust = deferTrust ? untrusted : [];
		if ( untrusted.length && ! deferTrust ) this.askTrust( untrusted );

	}

	askPendingTrust() {

		const records = ( this.pendingTrust || [] ).filter( record => this.records.get( record.entry.id ) === record && record.status === 'untrusted' );
		this.pendingTrust = [];
		if ( records.length ) return this.askTrust( records );

	}

	async askTrust( records ) {

		const names = records.map( record => record.entry.name ).join( ', ' );
		const ok = await appConfirm( `This project includes add-ons that run code in the editor: ${ names }. Turn them on? You can do it later under File → Add-on Manager.`,
			{ title: 'Run project add-ons?', ok: 'Turn On', cancel: 'Not Now' } );
		if ( ! ok ) return;
		for ( const record of records ) if ( this.records.get( record.entry.id ) === record ) await this.allow( record.entry.id );

	}

	clearProject() {

		for ( const [ id, record ] of this.records ) {

			if ( record.scope !== 'project' ) continue;
			this.deactivate( record );
			this.records.delete( id );

		}
		this.scheduleWatch();
		this.changed();

	}

}

// Served from the editor's own site (same origin), as fetchText fetches it.
function sameSite( url ) {

	return new URL( currentAddonURL( url ), document.baseURI ).origin === location.origin;

}

async function fetchText( url ) {

	const response = await fetch( new URL( currentAddonURL( url ), document.baseURI ), { cache: 'no-store' } );
	if ( ! response.ok ) throw new Error( `Could not load ${ url } (HTTP ${ response.status })` );
	return response.text();

}

// A small floating window for add-on UI. Not a <dialog>, so editor shortcuts keep working.
class AddonPanel {

	constructor( id, title, render, width ) {

		this.id = id;
		this.title = title;
		this.render = render;
		this.width = width;
		this.dom = null;
		this.dispose = null;

	}

	open() {

		if ( this.dom ) {

			this.dom.querySelector( '.addon-panel-body' )?.focus();
			return this;

		}
		const dom = this.dom = document.createElement( 'section' );
		dom.className = 'addon-panel';
		dom.style.width = this.width + 'px';
		dom.setAttribute( 'aria-label', this.title );
		const bar = document.createElement( 'header' );
		const heading = document.createElement( 'h2' );
		heading.textContent = this.title;
		const close = document.createElement( 'button' );
		close.type = 'button';
		close.className = 'addon-panel-close';
		close.setAttribute( 'aria-label', 'Close ' + this.title );
		close.textContent = '×';
		close.onclick = () => this.close();
		bar.append( heading, close );
		const body = document.createElement( 'div' );
		body.className = 'addon-panel-body';
		body.tabIndex = - 1;
		dom.append( bar, body );
		document.body.append( dom );
		dragBy( bar, dom );
		try {

			const result = this.render( body );
			if ( typeof result === 'function' ) this.dispose = result;

		} catch ( error ) {

			body.textContent = error.message;

		}
		return this;

	}

	close() {

		this.dispose?.();
		this.dispose = null;
		this.dom?.remove();
		this.dom = null;

	}

}

function dragBy( handle, element ) {

	handle.addEventListener( 'pointerdown', event => {

		if ( event.target.closest( 'button' ) ) return;
		const rect = element.getBoundingClientRect();
		const dx = event.clientX - rect.left, dy = event.clientY - rect.top;
		handle.setPointerCapture( event.pointerId );
		const move = next => {

			element.style.left = Math.max( 0, Math.min( innerWidth - 60, next.clientX - dx ) ) + 'px';
			element.style.top = Math.max( 0, Math.min( innerHeight - 30, next.clientY - dy ) ) + 'px';
			element.style.right = 'auto';

		};
		const up = () => { handle.removeEventListener( 'pointermove', move ); handle.removeEventListener( 'pointerup', up ); };
		handle.addEventListener( 'pointermove', move );
		handle.addEventListener( 'pointerup', up );

	} );

}
