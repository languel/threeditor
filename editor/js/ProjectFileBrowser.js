import { glyphButton } from './modeling/ModelControls.js?v=physics';
import { isImportAsset, storeSourceFiles } from './ProjectAssets.js';

export function openProjectFileBrowser( editor ) {

	const panel = document.createElement( 'div' );
	panel.className = 'node-domain-editor';
	const bar = document.createElement( 'div' );
	bar.className = 'node-graph-toolbar editor-2d-header';
	const input = document.createElement( 'input' );
	input.type = 'file';
	input.multiple = true;
	input.hidden = true;
	const button = ( label, glyph, action ) => {

		const node = glyphButton( document.createElement( 'button' ), label, glyph );
		node.onclick = action;
		return node;

	};
	const add = button( 'Add Files…', 'add', () => input.click() );
	const search = document.createElement( 'input' );
	search.type = 'search';
	search.placeholder = 'Find files';
	search.setAttribute( 'aria-label', 'Find project files' );
	const path = document.createElement( 'output' );
	const up = button( 'Up', 'up', () => { directory = directory.split( '/' ).slice( 0, -2 ).map( segment => segment + '/' ).join( '' ); refresh(); } );
	const show = button( 'Open in Scene…', 'scene', openInScene );
	const download = button( 'Download File', 'export', downloadFile );
	path.className = 'editor-2d-target';
	bar.append( input, up, path, search, add, show, download );
	const list = document.createElement( 'div' );
	list.className = 'editor-data-table';
	const table = document.createElement( 'table' );
	list.append( table );
	const status = document.createElement( 'div' );
	status.className = 'node-graph-status';
	status.setAttribute( 'role', 'status' );
	panel.append( bar, list, status );
	let directory = '', selected, closed;
	const locale = new Intl.NumberFormat( undefined, { style: 'unit', unit: 'kilobyte', maximumFractionDigits: 1 } );

	function select( key ) {

		selected = key;
		refresh();

	}

	function openInScene() {

		const key = selected;
		const scene = editor.scene;
		try {

			Promise.resolve( editor.loader.loadAsset( key, { canCommit: () => editor.scene === scene } ) ).catch( error => {

				if ( ! closed ) status.textContent = error.message;

			} );

		} catch ( error ) {

			status.textContent = error.message;

		}

	}

	function downloadFile() {

		const file = editor.sourceFiles.get( selected )?.file;
		if ( ! file ) return;
		const link = document.createElement( 'a' );
		link.href = URL.createObjectURL( file );
		link.download = file.name;
		link.click();
		setTimeout( () => URL.revokeObjectURL( link.href ), 30000 );

	}

	function refresh() {

		if ( closed ) return;
		const query = search.value.trim().toLowerCase();
		const files = [ ...editor.sourceFiles ].sort( ( [ a ], [ b ] ) => a.localeCompare( b ) );
		const folders = new Set(), entries = [];
		for ( const [ key, entry ] of files ) {

			if ( query ) {

				if ( key.toLowerCase().includes( query ) ) entries.push( [ key, key, entry.file ] );
				continue;

			}
			if ( ! key.startsWith( directory ) ) continue;
			const relative = key.slice( directory.length );
			const slash = relative.indexOf( '/' );
			if ( slash === -1 ) entries.push( [ key, relative, entry.file ] );
			else folders.add( relative.slice( 0, slash ) );

		}
		path.textContent = query ? 'Search results' : '/' + directory;
		up.disabled = ! directory || !! query;
		const file = editor.sourceFiles.get( selected )?.file;
		show.disabled = ! file || ! isImportAsset( file );
		download.disabled = ! file;
		status.textContent = entries.length || folders.size ? '' : 'No files to display.';
		table.replaceChildren();
		const head = table.createTHead().insertRow();
		for ( const title of [ 'Name', 'Type', 'Size' ] ) {

			const cell = document.createElement( 'th' );
			cell.textContent = title;
			head.append( cell );

		}
		const body = table.createTBody();
		for ( const folder of folders ) {

			const row = body.insertRow();
			row.insertCell().append( button( folder + '/', () => {

				directory += folder + '/';
				select( null );

			} ) );
			row.insertCell().textContent = 'Folder';
			row.insertCell();

		}
		for ( const [ key, name, entry ] of entries ) {

			const row = body.insertRow();
			const choose = button( name, () => select( key ) );
			choose.setAttribute( 'aria-pressed', String( key === selected ) );
			row.insertCell().append( choose );
			row.insertCell().textContent = entry.type || name.split( '.' ).at( -1 ).toUpperCase();
			row.insertCell().textContent = locale.format( entry.size / 1024 );

		}

	}
	input.onchange = () => {

		const files = Object.fromEntries( [ ...input.files ].map( file => [ file.name, file ] ) );
		input.value = '';
		if ( Object.keys( files ).length ) storeSourceFiles( editor, files );

	};
	search.oninput = refresh;
	editor.signals.assetsChanged.add( refresh );
	refresh();
	editor.editWorkspace.mount( 'files', null, panel, () => {

		closed = true;
		editor.signals.assetsChanged.remove( refresh );

	} );

}
