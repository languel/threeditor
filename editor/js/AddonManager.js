import { appAlert, appConfirm, appPrompt } from './AppDialog.js?v=app-dialogs-2';
import { addonTemplate } from './AddonTemplate.js?v=addons-r1';
import { icon } from './Glyphs.js?v=physics';

// File → Add-on Manager, laid out like Blender's Add-ons preferences: a
// search bar, then one collapsible line per add-on with its checkbox. The
// description, details, preferences and actions are in the expanded line,
// so the collapsed list stays a list of names.

// Add-ons that ship with threeditor. They are always listed; ticking one adds it.
export const BUNDLED_ADDONS = [
	{ id: 'example.cloth', name: 'Cloth', url: 'addons/cloth.js' },
	{ id: 'threeditor.gnm-character', name: 'GNM Character', url: 'addons/gnm-character.js' },
	{ id: 'threeditor.motion-director', name: 'Motion Director', url: 'addons/motion-director.js' },
	{ id: 'threeditor.painterly-splat', name: 'Painterly Splat', url: 'addons/painterly-splat.js' },
	{ id: 'example.shrinkwrap', name: 'Shrinkwrap', url: 'addons/shrinkwrap.js' },
	{ id: 'threeditor.walzer', name: 'Walzer', url: 'addons/walzer.js' }
];
const bundledUrl = addon => new URL( '../../' + addon.url, import.meta.url ).href;
const SCOPE_KEY = 'settings/addonScope';

// A bundled add-on's own description, read from its source without running
// it (its definition's first description: '…').
const descriptions = new Map();
function bundledDescription( addon ) {

	if ( ! descriptions.has( addon.id ) ) descriptions.set( addon.id, fetch( bundledUrl( addon ) ).then( response => response.ok ? response.text() : '' )
		.then( source => source.match( /^\tdescription:\s*(['"`])((?:\\.|(?!\1).)*)\1/m )?.[ 2 ].replace( /\\(.)/g, '$1' ) ?? '' ).catch( () => '' ) );
	return descriptions.get( addon.id );

}

let current = null;

export function openAddonManager( editor ) {

	if ( current?.open ) return current;
	const host = editor.addons;
	const config = editor.config;
	const expanded = new Set(); // lines kept open across redraws
	const dialog = current = document.createElement( 'dialog' );
	dialog.className = 'app-dialog addon-manager';
	dialog.setAttribute( 'aria-label', 'Add-on Manager' );
	dialog.addEventListener( 'keydown', event => event.stopPropagation() );

	const element = ( tag, className, text ) => {

		const node = document.createElement( tag );
		if ( className ) node.className = className;
		if ( text !== undefined ) node.textContent = text;
		return node;

	};
	const guard = async run => {

		try { await run(); } catch ( error ) { console.error( error ); await appAlert( error.message, 'Add-ons' ); }

	};
	const button = ( label, run, { primary = false, title = '' } = {} ) => {

		const node = element( 'button', 'Button' + ( primary ? ' app-dialog-primary' : '' ), label );
		node.type = 'button';
		if ( title ) node.title = title;
		node.addEventListener( 'click', () => guard( run ) );
		return node;

	};
	const glyphButton = ( label, glyph, run ) => {

		const node = button( '', run, { title: label } );
		node.classList.add( 'addon-glyph' );
		node.innerHTML = icon( glyph );
		node.setAttribute( 'aria-label', label );
		return node;

	};
	const scope = () => config.getKey( SCOPE_KEY ) || 'project';
	const scopeName = value => value === 'browser' ? 'This browser' : 'Project';

	// Header: search, Enabled Only, and a menu for adding add-ons.
	const header = element( 'div', 'addon-manager-header' );
	const search = element( 'input', 'addon-search' );
	search.type = 'search';
	search.placeholder = 'Search Add-ons';
	search.setAttribute( 'aria-label', 'Search add-ons' );
	search.addEventListener( 'input', render );
	const enabledOnly = element( 'label', 'addon-enabled-only' );
	const enabledBox = element( 'input' );
	enabledBox.type = 'checkbox';
	enabledBox.addEventListener( 'change', render );
	enabledOnly.append( enabledBox, ' Enabled Only' );
	const menu = element( 'details', 'addon-manager-menu' );
	const menuSummary = element( 'summary' );
	menuSummary.innerHTML = icon( 'add' );
	menuSummary.title = 'Add an add-on';
	menuSummary.setAttribute( 'aria-label', 'Add an add-on' );
	const menuList = element( 'div', 'addon-manager-menu-list' );
	menu.append( menuSummary, menuList );
	const file = element( 'input' );
	file.type = 'file';
	file.accept = '.js,.mjs,text/javascript';
	file.hidden = true;
	file.addEventListener( 'change', () => guard( async () => {

		const chosen = file.files[ 0 ];
		file.value = '';
		if ( chosen ) await host.install( { source: await chosen.text(), scope: scope() } );

	} ) );
	const menuItem = ( label, run, { checked } = {} ) => {

		const node = element( 'button', 'addon-manager-menu-item' + ( checked ? ' checked' : '' ), label );
		node.type = 'button';
		if ( checked !== undefined ) node.setAttribute( 'aria-pressed', String( checked ) );
		node.addEventListener( 'click', () => { menu.open = false; guard( run ); } );
		return node;

	};
	function drawMenu() {

		menuList.replaceChildren(
			menuItem( 'From URL…', async () => {

				const url = await appPrompt( 'Module URL', '', { title: 'Add add-on' } );
				if ( url ) await host.install( { url: url.trim(), scope: scope() } );

			} ),
			menuItem( 'From File…', () => file.click() ),
			menuItem( 'New…', async () => {

				const id = await appPrompt( 'Id', 'my.addon', { title: 'New add-on' } );
				if ( ! id ) return;
				const name = id.split( '.' ).at( - 1 ).replace( /[-_]/g, ' ' ).replace( /^./, c => c.toUpperCase() );
				await host.install( { source: addonTemplate( { id, name } ), scope: scope() } );

			} ),
			element( 'hr' ),
			element( 'div', 'addon-manager-menu-caption', 'Add to' ),
			...[ 'project', 'browser' ].map( value => menuItem( scopeName( value ), () => { config.setKey( SCOPE_KEY, value ); drawMenu(); }, { checked: scope() === value } ) )
		);
		menuList.lastChild.title = 'An editor tool in every project';
		menuList.lastChild.previousSibling.title = 'Saved with the project, and runs when it plays or is published';

	}
	drawMenu();
	header.append( search, enabledOnly, menu );

	const list = element( 'div', 'addon-list' );
	list.setAttribute( 'role', 'list' );
	const actions = element( 'div', 'app-dialog-actions' );
	actions.append( button( 'Close', () => dialog.close(), { primary: true } ) );
	const heading = element( 'h2', 'addon-manager-title', 'Add-ons' );
	const about = element( 'span', 'info-glyph', '?' );
	about.title = 'Add-ons extend the editor with tools, panels and behaviour in the scene. Tick one to turn it on, or add your own with + (from a URL, a .js file, or a new one from the template).';
	about.setAttribute( 'aria-label', about.title );
	about.tabIndex = 0;
	heading.append( about );
	dialog.append( heading, header, list, actions, file );

	// Every add-on, installed or bundled, by name.
	function entries() {

		const installed = host.list();
		const bundled = BUNDLED_ADDONS.filter( addon => ! installed.some( record => record.id === addon.id ) )
			.map( addon => ( { id: addon.id, name: addon.name, bundled: addon, enabled: false, available: true } ) );
		return [ ...installed.map( record => ( { ...record, bundled: BUNDLED_ADDONS.find( addon => addon.id === record.id ) } ) ), ...bundled ]
			.sort( ( a, b ) => a.name.localeCompare( b.name ) );

	}

	function render() {

		const query = search.value.trim().toLowerCase();
		list.replaceChildren();
		const shown = entries().filter( entry => ( ! enabledBox.checked || entry.enabled ) &&
			( ! query || `${ entry.name } ${ entry.description ?? '' }`.toLowerCase().includes( query ) ) );
		for ( const entry of shown ) list.append( line( entry ) );
		if ( ! shown.length ) list.append( element( 'p', 'addon-empty', 'No add-ons' ) );

	}

	function line( entry ) {

		const item = element( 'div', 'addon-row' );
		item.setAttribute( 'role', 'listitem' );
		item.dataset.status = entry.available ? 'available' : entry.status;
		item.classList.toggle( 'off', ! entry.enabled );
		const open = expanded.has( entry.id );

		const top = element( 'div', 'addon-row-top' );
		const chevron = element( 'button', 'addon-chevron' );
		chevron.type = 'button';
		chevron.setAttribute( 'aria-expanded', String( open ) );
		chevron.innerHTML = '<svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true"><path d="M3.5 2 L6.5 5 L3.5 8" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
		chevron.setAttribute( 'aria-label', ( open ? 'Collapse ' : 'Expand ' ) + entry.name );
		chevron.onclick = () => { if ( open ) expanded.delete( entry.id ); else expanded.add( entry.id ); render(); };
		const toggle = element( 'input' );
		toggle.type = 'checkbox';
		toggle.checked = entry.enabled;
		toggle.setAttribute( 'aria-label', 'Turn ' + entry.name + ' on' );
		toggle.title = entry.available ? `Add to ${ scopeName( scope() ).toLowerCase() } and turn on` : '';
		toggle.addEventListener( 'change', () => guard( () => entry.available
			? host.install( { url: bundledUrl( entry.bundled ), scope: scope() } )
			: host.update( entry.id, { enabled: toggle.checked } ) ) );
		const name = element( 'span', 'addon-name', entry.name );
		name.onclick = chevron.onclick;
		const status = element( 'span', 'addon-row-status', { untrusted: '⚠ Needs permission', error: '⚠ Error' }[ entry.status ] ?? '' );
		const kind = element( 'span', 'addon-kind', entry.bundled ? 'Built-in' : scopeName( entry.scope ) );
		top.append( chevron, toggle, name, status, kind );
		item.append( top );
		if ( open ) item.append( details( entry ) );
		return item;

	}

	function details( entry ) {

		const body = element( 'div', 'addon-details' );
		const description = element( 'p', 'addon-description', entry.description || '' );
		if ( entry.available ) bundledDescription( entry.bundled ).then( text => { description.textContent = text; } );
		body.append( description );
		if ( entry.error ) body.append( element( 'p', 'addon-error', entry.error ) );

		const facts = element( 'dl', 'addon-facts' );
		const fact = ( label, value ) => { if ( value ) facts.append( element( 'dt', '', label ), element( 'dd', '', value ) ); };
		fact( 'Version', entry.version );
		fact( 'Runs in', [ entry.editor && 'Editor', entry.runtime && 'Play and published pages' ].filter( Boolean ).join( ', ' ) );
		fact( 'Source', entry.bundled?.url || entry.folder || ( entry.url ? entry.url.replace( /^https?:\/\//, '' ) : entry.available ? '' : 'Pasted source' ) );
		if ( ! entry.available ) {

			const where = element( 'select', 'Select' );
			where.setAttribute( 'aria-label', 'Saved in' );
			for ( const value of [ 'project', 'browser' ] ) where.add( new Option( scopeName( value ), value ) );
			where.value = entry.scope;
			where.title = 'Project: saved with the project, and runs when it plays or is published. This browser: an editor tool in every project.';
			where.onchange = () => guard( () => host.update( entry.id, { scope: where.value } ) );
			const cell = element( 'dd', 'addon-fact-select' );
			cell.append( where );
			facts.append( element( 'dt', '', 'Saved in' ), cell );

		}
		body.append( facts );

		// Only add-on-wide settings (a source URL, an engine) belong here; an
		// option marks itself with preference: true. Scene settings stay in
		// the add-on's own panels.
		const specs = Object.entries( entry.optionSpecs || {} ).filter( ( [ , spec ] ) => spec.preference );
		if ( specs.length ) body.append( element( 'h3', 'addon-caption', 'Preferences' ), optionsForm( entry, specs ) );

		if ( entry.available ) return body;
		const tools = element( 'div', 'addon-row-actions' );
		if ( entry.status === 'untrusted' ) tools.append( button( 'Allow', () => host.allow( entry.id ), { primary: true, title: 'Run this add-on’s code in the editor' } ) );
		tools.append( glyphButton( 'Reload', 'refresh', () => host.reload( entry.id ) ) );
		if ( entry.url || entry.folder ) {

			const watch = glyphButton( entry.watching ? 'Stop reloading on save' : 'Reload on save', 'autosave', () => host.watch( entry.id, ! entry.watching ) );
			watch.setAttribute( 'aria-pressed', String( !! entry.watching ) );
			tools.append( watch );

		}
		tools.append( glyphButton( 'Download source', 'export', () => {

			const source = host.get( entry.id ).entry.source ?? '';
			const link = document.createElement( 'a' );
			link.href = URL.createObjectURL( new Blob( [ source ], { type: 'text/javascript' } ) );
			link.download = entry.id + '.js';
			link.click();
			setTimeout( () => URL.revokeObjectURL( link.href ), 1000 );

		} ) );
		tools.append( glyphButton( 'Remove', 'delete', async () => {

			if ( await appConfirm( `Remove ${ entry.name }?`, { title: 'Remove add-on', ok: 'Remove', danger: true } ) ) await host.remove( entry.id );

		} ) );
		body.append( tools );
		return body;

	}

	function optionsForm( addon, specs ) {

		const grid = document.createElement( 'div' );
		grid.className = 'addon-options';
		for ( const [ key, spec ] of specs ) {

			const label = document.createElement( 'label' );
			label.textContent = spec.label || key;
			let input;
			if ( spec.type === 'boolean' ) {

				input = document.createElement( 'input' );
				input.type = 'checkbox';
				input.checked = addon.options[ key ] ?? spec.default ?? false;

			} else if ( Array.isArray( spec.choices ) ) {

				input = document.createElement( 'select' );
				for ( const choice of spec.choices ) input.add( new Option( String( choice ), String( choice ) ) );
				input.value = String( addon.options[ key ] ?? spec.default ?? spec.choices[ 0 ] );

			} else {

				input = document.createElement( 'input' );
				input.type = spec.type === 'number' ? 'number' : 'text';
				for ( const attribute of [ 'min', 'max', 'step' ] ) if ( spec[ attribute ] !== undefined ) input[ attribute ] = spec[ attribute ];
				input.value = addon.options[ key ] ?? spec.default ?? '';

			}
			input.addEventListener( 'change', () => guard( () => {

				const value = spec.type === 'boolean' ? input.checked : spec.type === 'number' ? Number( input.value ) : input.value;
				return host.update( addon.id, { options: { ...addon.options, [ key ]: value } } );

			} ) );
			label.append( input );
			grid.append( label );

		}
		return grid;

	}


	host.listeners.add( render );
	dialog.addEventListener( 'close', () => {

		host.listeners.delete( render );
		dialog.remove();
		current = null;

	} );
	render();
	document.body.append( dialog );
	dialog.showModal();
	search.focus();
	return dialog;

}
