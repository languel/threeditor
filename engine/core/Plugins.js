import * as THREE from 'three';

// Runtime plugins: ES modules that extend the engine in Play mode, published
// pages and host apps. See docs/plugins.md for the whole format.
//
// A project lists them as plugins: [ { id, name?, version?, source?, url?,
// options?, enabled? } ]. source holds the module text, so a saved project or
// published page needs nothing else. url is where the text came from (or
// where to load it when there is no source).
//
// The module's default export (or the module itself) may define
// runtime( context ). context is { engine, THREE, options, plugin, scene,
// camera, renderer, streams, player }. runtime returns nothing, a cleanup
// function, or a system ({ start, update, seek, stop, dispose }) for
// engine.use().

export const PLUGIN_API_VERSION = 1;

const ID = /^[a-z0-9][a-z0-9._-]{0,127}$/i;

export function validPluginId( id ) {

	return typeof id === 'string' && ID.test( id );

}

// Normalize one project entry. Throws when it can't be loaded at all.
export function pluginEntry( entry ) {

	if ( ! entry || typeof entry !== 'object' ) throw new Error( 'A plugin entry must be an object' );
	if ( ! validPluginId( entry.id ) ) throw new Error( `Invalid plugin id: ${ entry.id }` );
	if ( typeof entry.source !== 'string' && typeof entry.url !== 'string' ) throw new Error( `Plugin ${ entry.id } needs source or url` );
	return {
		id: entry.id,
		name: typeof entry.name === 'string' ? entry.name : entry.id,
		version: typeof entry.version === 'string' ? entry.version : '',
		source: typeof entry.source === 'string' ? entry.source : undefined,
		url: typeof entry.url === 'string' ? entry.url : undefined,
		options: entry.options && typeof entry.options === 'object' ? entry.options : {},
		enabled: entry.enabled !== false
	};

}

// A module URL for plugin source text. Bare specifiers such as 'three'
// resolve through the page's import map; relative imports have no base, so a
// plugin that needs other files should be loaded by url instead.
export function pluginModuleURL( source, id = 'plugin' ) {

	const text = source + `\n//# sourceURL=threeditor-plugin:${ id }.js\n`;
	if ( typeof Blob !== 'undefined' && typeof URL.createObjectURL === 'function' && typeof document !== 'undefined' ) {

		return URL.createObjectURL( new Blob( [ text ], { type: 'text/javascript' } ) );

	}
	return 'data:text/javascript;charset=utf-8,' + encodeURIComponent( text );

}

// Import a plugin module and return its definition object.
// resolve( url ) turns a relative url into an absolute one (published pages
// resolve against the page, projects against their folder).
const pageURL = url => typeof document !== 'undefined' ? new URL( url, document.baseURI ).href : url;

export async function importPlugin( entry, { resolve = pageURL, fresh = false } = {} ) {

	let module;
	if ( entry.source !== undefined ) {

		const url = pluginModuleURL( entry.source, entry.id );
		try {

			module = await import( /* @vite-ignore */ url );

		} finally {

			if ( url.startsWith( 'blob:' ) ) URL.revokeObjectURL( url );

		}

	} else {

		let url = resolve( entry.url );
		if ( fresh ) url += ( url.includes( '?' ) ? '&' : '?' ) + 't=' + Date.now();
		module = await import( /* @vite-ignore */ url );

	}
	return pluginDefinition( module );

}

export function pluginDefinition( module ) {

	const definition = module.default && typeof module.default === 'object' ? { ...module, ...module.default } : { ...module };
	delete definition.default;
	return definition;

}

// Run each enabled entry's runtime part against an engine. Returns
// { loaded, errors, dispose }. A plugin that fails is reported and skipped;
// it never stops the others.
export async function loadRuntimePlugins( engine, entries = [], { resolve = pageURL, onError = console.error } = {} ) {

	const disposers = [];
	const loaded = [];
	const errors = [];

	for ( const raw of entries ) {

		let entry;
		try {

			entry = pluginEntry( raw );
			if ( ! entry.enabled ) continue;
			const definition = await importPlugin( entry, { resolve } );
			if ( typeof definition.runtime !== 'function' ) continue;
			const options = { ...defaultOptions( definition ), ...entry.options };
			const result = await definition.runtime( {
				engine, THREE, options, plugin: entry,
				scene: engine.scene, camera: engine.camera, renderer: engine.renderer,
				streams: engine.streams, player: engine.player
			} );
			if ( typeof result === 'function' ) disposers.push( result );
			else if ( result && typeof result === 'object' ) disposers.push( engine.use( result ) );
			loaded.push( entry.id );

		} catch ( error ) {

			const id = entry?.id ?? raw?.id ?? '?';
			errors.push( { id, message: error.message } );
			onError( `Plugin ${ id }: ${ error.message }` );

		}

	}

	return {
		loaded, errors,
		dispose() {

			for ( const dispose of disposers.splice( 0 ).reverse() ) {

				try { dispose(); } catch ( error ) { onError( error ); }

			}

		}
	};

}

// options: { name: { type, default, ... } } declared by the plugin.
export function defaultOptions( definition ) {

	return Object.fromEntries( Object.entries( definition.options ?? {} )
		.filter( ( [ , spec ] ) => spec && typeof spec === 'object' && 'default' in spec )
		.map( ( [ key, spec ] ) => [ key, spec.default ] ) );

}
