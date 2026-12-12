import { appAlert, appConfirm } from './AppDialog.js?v=app-dialogs-2';
import { standalonePage } from './StandalonePage.js?v=plugins-4';

// A project kept in a folder on disk (File System Access API, Chromium):
//
//   my-project/
//     app.json        the editor project, playable by the engine
//     index.html      plays app.json standalone (written once, yours to edit)
//     plugins/*.js    project plugins, edited in any editor; the editor can watch them
//     assets/…        source files used by the scene and scripts
//
// The same folder opens in threeditor, runs as a page from any static server,
// and can live in git.

const textType = { type: 'text/plain' };

export class ProjectFolder {

	constructor( editor ) {

		this.editor = editor;
		this.handle = null;
		this.listeners = new Set();

	}

	get supported() {

		return typeof window.showDirectoryPicker === 'function';

	}

	get name() {

		return this.handle?.name || '';

	}

	changed() {

		for ( const listener of this.listeners ) listener();

	}

	async open() {

		if ( ! this.supported ) {

			await appAlert( 'Project folders need a Chromium browser (Chrome, Edge, Arc). You can still install plugins from a URL or a file.', 'Project folders' );
			return false;

		}
		let handle;
		try {

			handle = await window.showDirectoryPicker( { id: 'threeditor-project', mode: 'readwrite' } );

		} catch ( error ) {

			if ( error.name === 'AbortError' ) return false;
			throw error;

		}
		const app = await fileIn( handle, 'app.json' );
		if ( ! app ) {

			const create = await appConfirm( `"${ handle.name }" has no app.json. Save the current scene there as a new project folder?`,
				{ title: 'New project folder', ok: 'Save Here' } );
			if ( ! create ) return false;
			this.handle = handle;
			await this.save();
			this.changed();
			return true;

		}
		const json = JSON.parse( await ( await app.getFile() ).text() );
		if ( ! json.scene || ! json.camera ) throw new Error( 'app.json is not a threeditor project' );
		this.handle = handle;
		const assets = new Map();
		const assetDirectory = await directoryIn( handle, 'assets' );
		if ( assetDirectory ) await readTree( assetDirectory, '', assets );

		const editor = this.editor;
		editor.clear();
		editor.sourceFiles = assets;
		await editor.fromJSON( json, { pluginFiles: path => this.pluginFile( path ) } );
		if ( ! editor.config.getKey( 'project/title' ) ) editor.config.setKey( 'project/title', handle.name );
		this.changed();
		return true;

	}

	// Source text and file handle for a plugin saved by path in this folder.
	async pluginFile( path ) {

		if ( ! this.handle || /^[a-z]+:/i.test( path ) ) return null;
		const file = await fileAt( this.handle, path );
		return file ? { source: await ( await file.getFile() ).text(), handle: file } : null;

	}

	async save() {

		if ( ! this.handle ) throw new Error( 'Open a project folder first' );
		if ( await this.handle.requestPermission?.( { mode: 'readwrite' } ) === 'denied' ) throw new Error( 'Permission to write the folder was denied' );
		const editor = this.editor;
		const plugins = editor.plugins;

		// Project plugins become files in plugins/, so they can be edited outside.
		for ( const record of plugins.records.values() ) {

			if ( record.scope !== 'project' || record.folder ) continue;
			const path = `plugins/${ record.entry.id }.js`;
			record.handle = await writeAt( this.handle, path, new Blob( [ record.entry.source ], textType ) );
			record.folder = path;

		}

		const json = editor.toJSON();
		delete json.history;
		json.plugins = ( json.plugins || [] ).map( entry => {

			if ( ! entry.url || /^[a-z]+:/i.test( entry.url ) ) return entry;
			const { source, ...rest } = entry;
			return rest;

		} );
		await writeAt( this.handle, 'app.json', new Blob( [ JSON.stringify( json, null, '\t' ) ], { type: 'application/json' } ) );

		for ( const [ path, { file } ] of editor.sourceFiles || [] ) {

			const existing = await fileAt( this.handle, 'assets/' + path );
			if ( existing && ( await existing.getFile() ).size === file.size ) continue;
			await writeAt( this.handle, 'assets/' + path, file );

		}

		if ( ! await fileIn( this.handle, 'index.html' ) ) {

			const base = new URL( '../', document.baseURI.includes( '/editor/' ) ? document.baseURI : new URL( 'editor/', document.baseURI ) ).href;
			await writeAt( this.handle, 'index.html', new Blob( [ standalonePage( { title: editor.config.getKey( 'project/title' ) || this.handle.name, base } ) ], { type: 'text/html' } ) );

		}
		plugins.changed();
		this.changed();
		return { folder: this.handle.name };

	}

	close() {

		this.handle = null;
		this.changed();

	}

}

async function fileIn( directory, name ) {

	try { return await directory.getFileHandle( name ); } catch { return null; }

}

async function directoryIn( directory, name, create = false ) {

	try { return await directory.getDirectoryHandle( name, { create } ); } catch { return null; }

}

function parts( path ) {

	const list = path.replace( /^\.\//, '' ).split( '/' ).filter( Boolean );
	if ( list.some( part => part === '..' ) ) throw new Error( 'Paths must stay inside the project folder: ' + path );
	return list;

}

async function fileAt( root, path ) {

	const list = parts( path );
	let directory = root;
	for ( const name of list.slice( 0, - 1 ) ) {

		directory = await directoryIn( directory, name );
		if ( ! directory ) return null;

	}
	return fileIn( directory, list.at( - 1 ) );

}

async function writeAt( root, path, blob ) {

	const list = parts( path );
	let directory = root;
	for ( const name of list.slice( 0, - 1 ) ) directory = await directory.getDirectoryHandle( name, { create: true } );
	const file = await directory.getFileHandle( list.at( - 1 ), { create: true } );
	const writable = await file.createWritable();
	await writable.write( blob );
	await writable.close();
	return file;

}

async function readTree( directory, prefix, map ) {

	for await ( const [ name, handle ] of directory.entries() ) {

		if ( name.startsWith( '.' ) ) continue;
		const path = prefix + name;
		if ( handle.kind === 'directory' ) await readTree( handle, path + '/', map );
		else {

			const file = await handle.getFile();
			map.set( path, { file: new File( [ file ], path, { type: file.type } ), batch: [ path ] } );

		}

	}

}
