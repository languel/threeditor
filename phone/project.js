import { DefaultLoadingManager } from 'three';
import { strFromU8, strToU8, unzipSync, zipSync } from 'three/addons/libs/fflate.module.js';
import { serializeScript } from '../engine/scripting/ScriptParams.js';

// A project the phone view can play: { title, json, files, base, path? }.
// files maps paths inside the project folder ('assets/scan.spz') to a Blob or
// to an address. base is the folder other relative addresses resolve against.
// path is set for projects kept in this browser's project library.

const types = {
	js: 'text/javascript', mjs: 'text/javascript', json: 'application/json', css: 'text/css', wasm: 'application/wasm',
	png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml', avif: 'image/avif',
	mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm',
	mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg'
};
const typeOf = path => types[ path.split( '.' ).at( - 1 ).toLowerCase() ] ?? 'application/octet-stream';
const relative = url => typeof url === 'string' && url !== '' && ! /^([a-z][a-z\d+.-]*:|\/)/i.test( url );
const clean = path => path.replace( /^(\.\/)+/, '' );

function check( json ) {

	if ( ! json?.scene || ! json?.camera ) throw new Error( 'This file is not a threeditor project.' );
	json.project ??= {};
	return json;

}

// Read a .json project, or a .zip of a project folder or a playable scene.
export async function readProjectFile( file ) {

	const bytes = new Uint8Array( await file.arrayBuffer() );
	const name = file.name.replace( /\.(app\.)?(json|zip)$/i, '' );
	const files = new Map();
	let json;
	if ( bytes[ 0 ] === 0x50 && bytes[ 1 ] === 0x4b ) {

		// The page brings its own engine, so the copy in a playable scene stays packed.
		const packed = unzipSync( bytes, { filter: entry => ! /(^|\/)(__MACOSX|\.git|node_modules|engine|build|examples)\//.test( entry.name ) && ! entry.name.endsWith( '/' ) } );
		const app = Object.keys( packed ).filter( path => /(^|\/)app\.json$/.test( path ) ).sort( ( a, b ) => a.length - b.length )[ 0 ];
		if ( ! app ) throw new Error( 'This zip has no app.json. Zip the whole project folder.' );
		json = JSON.parse( strFromU8( packed[ app ] ) );
		const root = app.slice( 0, - 'app.json'.length );
		for ( const [ path, data ] of Object.entries( packed ) ) {

			if ( path !== app && path.startsWith( root ) ) files.set( path.slice( root.length ), new Blob( [ data ], { type: typeOf( path ) } ) );

		}

	} else {

		try { json = JSON.parse( strFromU8( bytes ) ); } catch { throw new Error( 'This file is not a threeditor project.' ); }

	}
	check( json );
	for ( const addon of json.addons || [] ) {

		const code = addon.source === undefined && relative( addon.url ) && files.get( clean( addon.url ) );
		if ( code ) addon.source = await code.text();

	}
	return { title: json.project.title || name, json, files, base: null };

}

export async function readProjectURL( url, { title, assets = [] } = {} ) {

	const address = new URL( url, location.href );
	const response = await fetch( address, { cache: 'no-cache' } );
	if ( ! response.ok ) throw new Error( `Could not load the project (HTTP ${ response.status }).` );
	let json;
	try { json = await response.json(); } catch { throw new Error( 'This link does not lead to a project file.' ); }
	check( json );
	const base = new URL( './', response.url || address ).href;
	for ( const addon of json.addons || [] ) if ( addon.source === undefined && relative( addon.url ) ) addon.url = new URL( addon.url, base ).href;
	return { title: json.project.title || title || address.pathname.split( '/' ).at( - 1 ), json, base, files: new Map( assets ) };

}

export function fromRecord( { path, title, project, sourceFiles } ) {

	return { title, path, json: check( project ), base: null, files: new Map( ( sourceFiles || [] ).map( ( [ name, { file } ] ) => [ 'assets/' + name, file ] ) ) };

}

// Serve the project's own files to everything a piece may load them with:
// fetch, three.js loaders, and addresses written into the scene or a script.
// Returns { json, release }; json is a copy to play.
export function mountFiles( project ) {

	const { files, base } = project;
	const urls = new Map();
	const tag = base ? document.createElement( 'base' ) : null;
	if ( tag ) {

		tag.href = base;
		document.head.prepend( tag );

	}
	const root = new URL( './', document.baseURI ).href;

	function locate( path ) {

		const file = files.get( path );
		if ( ! file ) return null;
		if ( typeof file === 'string' ) return file;
		if ( ! urls.has( path ) ) urls.set( path, URL.createObjectURL( file ) );
		return urls.get( path );

	}
	function inside( url ) {

		let href;
		try { href = new URL( url, document.baseURI ).href; } catch { return null; }
		if ( ! href.startsWith( root ) ) return null;
		try { return decodeURIComponent( href.slice( root.length ).split( /[?#]/ )[ 0 ] ); } catch { return null; }

	}
	const resolve = url => {

		const path = typeof url === 'string' || url instanceof URL ? inside( url ) : null;
		return path && locate( path );

	};

	const nativeFetch = window.fetch;
	const servedFetch = async ( input, init ) => {

		const served = resolve( input );
		if ( served ) return nativeFetch.call( window, served, init );
		const response = await nativeFetch.call( window, input, init );
		// Remember what the piece used from its folder, so a saved copy has it too.
		const path = base && response.ok && ( typeof input === 'string' || input instanceof URL ) && inside( input );
		if ( path ) files.set( path, new URL( input, root ).href );
		return response;

	};
	window.fetch = servedFetch;
	DefaultLoadingManager.setURLModifier( url => resolve( url ) || url );

	const json = structuredClone( project.json );
	// Projects saved by hand or by a tool may leave out the values scripts read from params.
	for ( const scripts of Object.values( json.scripts || {} ) ) scripts.forEach( ( script, i ) => {

		if ( typeof script.source === 'string' && ( script.paramValues || ! script.parameters ) ) scripts[ i ] = serializeScript( script );

	} );
	if ( files.size ) {

		const literals = [ ...files.keys() ].flatMap( path => [ `"${ path }"`, `'${ path }'` ] );
		const code = text => literals.reduce( ( source, literal ) => source.includes( literal ) ? source.replaceAll( literal, () => JSON.stringify( locate( literal.slice( 1, - 1 ) ) ) ) : source, text );
		for ( const scripts of Object.values( json.scripts || {} ) ) for ( const script of scripts ) if ( typeof script.source === 'string' ) script.source = code( script.source );
		for ( const part of [ json.scene, json.camera ] ) for ( const image of part?.images || [] ) {

			const swap = url => typeof url === 'string' && relative( url ) ? locate( clean( url ) ) || url : url;
			image.url = Array.isArray( image.url ) ? image.url.map( swap ) : swap( image.url );

		}

	}

	return { json, release() {

		if ( window.fetch === servedFetch ) window.fetch = nativeFetch;
		DefaultLoadingManager.setURLModifier( undefined );
		tag?.remove();
		for ( const url of urls.values() ) URL.revokeObjectURL( url );

	} };

}

async function blobs( project ) {

	const { files } = project;
	return Promise.all( [ ...files ].map( async ( [ path, file ] ) => {

		if ( typeof file !== 'string' ) return [ path, file ];
		const response = await fetch( file );
		if ( ! response.ok ) throw new Error( `Could not copy ${ path } (HTTP ${ response.status }).` );
		return [ path, new Blob( [ await response.arrayBuffer() ], { type: typeOf( path ) } ) ];

	} ) );

}

// The library keeps files under assets/, as the editor does.
export async function toRecord( project, path ) {

	const json = structuredClone( project.json );
	json.project.libraryPath = path;
	json.project.title = path.split( '/' ).at( - 1 );
	const sourceFiles = ( await blobs( project ) ).filter( ( [ name ] ) => name.startsWith( 'assets/' ) ).map( ( [ name, blob ] ) => {

		const key = name.slice( 'assets/'.length );
		return [ key, { file: new File( [ blob ], key.split( '/' ).at( - 1 ), { type: blob.type } ), batch: [ key ] } ];

	} );
	return { path, title: json.project.title, updatedAt: Date.now(), project: json, sourceFiles };

}

// One file to send elsewhere: .json when that holds everything, else .zip.
export async function toFile( project ) {

	const name = project.title.replace( /[^\p{L}\p{N} ._-]+/gu, '-' ).trim() || 'project';
	const text = JSON.stringify( project.json );
	const files = await blobs( project );
	if ( ! files.length ) return new File( [ text ], name + '.json', { type: 'application/json' } );
	const packed = { 'app.json': strToU8( text ) };
	for ( const [ path, blob ] of files ) packed[ path ] = new Uint8Array( await blob.arrayBuffer() );
	return new File( [ zipSync( packed, { level: 1 } ) ], name + '.zip', { type: 'application/zip' } );

}
