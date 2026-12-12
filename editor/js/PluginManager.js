import { appAlert, appConfirm, appPrompt } from './AppDialog.js?v=app-dialogs-2';
import { pluginTemplate } from './PluginTemplate.js?v=plugin-ui-2';

// Plugins → Plugin Manager: install, switch on, configure, reload and remove plugins.

let current = null;

export function openPluginManager( editor ) {

	if ( current?.open ) return current;
	const host = editor.plugins;
	const openOptions = new Set(); // keep Options sections open across redraws
	const dialog = current = document.createElement( 'dialog' );
	dialog.className = 'app-dialog plugin-manager';
	dialog.setAttribute( 'aria-label', 'Plugin Manager' );
	dialog.addEventListener( 'keydown', event => event.stopPropagation() );

	const heading = document.createElement( 'h2' );
	heading.textContent = 'Plugins';
	const intro = document.createElement( 'p' );
	intro.className = 'app-dialog-message';
	intro.textContent = 'Project plugins are saved with the project and run when it plays or is published. Browser plugins are editor tools for every project in this browser.';
	const list = document.createElement( 'div' );
	list.className = 'plugin-list';
	list.setAttribute( 'role', 'list' );

	const scope = document.createElement( 'select' );
	scope.setAttribute( 'aria-label', 'Add plugins to' );
	scope.innerHTML = '<option value="project">Add to project</option><option value="browser">Add to this browser</option>';
	const file = document.createElement( 'input' );
	file.type = 'file';
	file.accept = '.js,.mjs,text/javascript';
	file.hidden = true;

	const button = ( label, run, { primary = false, title = '' } = {} ) => {

		const element = document.createElement( 'button' );
		element.type = 'button';
		element.className = 'Button' + ( primary ? ' app-dialog-primary' : '' );
		element.textContent = label;
		if ( title ) element.title = title;
		element.addEventListener( 'click', () => guard( run ) );
		return element;

	};
	const guard = async run => {

		try { await run(); } catch ( error ) { console.error( error ); await appAlert( error.message, 'Plugins' ); }

	};

	const actions = document.createElement( 'div' );
	actions.className = 'app-dialog-actions plugin-manager-actions';
	actions.append(
		scope,
		button( 'From URL…', async () => {

			const url = await appPrompt( 'Plugin module URL (for example http://localhost:8000/plugins/shrinkwrap.js)', '', { title: 'Add plugin' } );
			if ( url ) await host.install( { url: url.trim(), scope: scope.value } );

		} ),
		button( 'From File…', () => file.click() ),
		button( 'New…', async () => {

			const id = await appPrompt( 'Plugin id (letters, digits, dots, dashes)', 'my.plugin', { title: 'New plugin' } );
			if ( ! id ) return;
			const name = id.split( '.' ).at( - 1 ).replace( /[-_]/g, ' ' ).replace( /^./, c => c.toUpperCase() );
			await host.install( { source: pluginTemplate( { id, name } ), scope: scope.value } );

		} ),
		button( 'Close', () => dialog.close(), { primary: true } )
	);
	file.addEventListener( 'change', () => guard( async () => {

		const chosen = file.files[ 0 ];
		file.value = '';
		if ( chosen ) await host.install( { source: await chosen.text(), scope: scope.value } );

	} ) );

	dialog.append( heading, intro, list, actions, file );

	function render() {

		list.replaceChildren();
		const plugins = host.list();
		if ( ! plugins.length ) {

			const empty = document.createElement( 'p' );
			empty.className = 'plugin-empty';
			empty.textContent = 'No plugins yet. Add one from a URL or file, or start a new one. Examples ship in plugins/ in the threeditor repository.';
			list.append( empty );

		}
		for ( const plugin of plugins ) list.append( row( plugin ) );

	}

	function row( plugin ) {

		const item = document.createElement( 'div' );
		item.className = 'plugin-row';
		item.setAttribute( 'role', 'listitem' );
		item.dataset.status = plugin.status;

		const top = document.createElement( 'div' );
		top.className = 'plugin-row-top';
		const toggle = document.createElement( 'input' );
		toggle.type = 'checkbox';
		toggle.checked = plugin.enabled;
		toggle.setAttribute( 'aria-label', 'Turn ' + plugin.name + ' on' );
		toggle.addEventListener( 'change', () => guard( () => host.update( plugin.id, { enabled: toggle.checked } ) ) );
		const name = document.createElement( 'strong' );
		name.textContent = plugin.name;
		const meta = document.createElement( 'span' );
		meta.className = 'plugin-meta';
		const parts = [ plugin.version && 'v' + plugin.version, plugin.scope === 'project' ? 'Project' : 'Browser',
			[ plugin.editor && 'editor', plugin.runtime && 'runtime' ].filter( Boolean ).join( ' + ' ), plugin.folder || '' ].filter( Boolean );
		meta.textContent = parts.join( ' · ' );
		const status = document.createElement( 'span' );
		status.className = 'plugin-status';
		status.textContent = { active: 'On', disabled: 'Off', untrusted: 'Waiting for permission', error: 'Error', inactive: 'Off' }[ plugin.status ] || plugin.status;
		top.append( toggle, name, meta, status );
		item.append( top );

		if ( plugin.description ) {

			const description = document.createElement( 'p' );
			description.textContent = plugin.description;
			item.append( description );

		}
		if ( plugin.error ) {

			const error = document.createElement( 'p' );
			error.className = 'plugin-error';
			error.textContent = plugin.error;
			item.append( error );

		}

		const specs = Object.entries( plugin.optionSpecs || {} );
		if ( specs.length ) item.append( optionsForm( plugin, specs ) );

		const tools = document.createElement( 'div' );
		tools.className = 'plugin-row-actions';
		if ( plugin.status === 'untrusted' ) tools.append( button( 'Allow', () => host.allow( plugin.id ), { primary: true, title: 'Run this plugin’s code in the editor' } ) );
		if ( plugin.url || plugin.folder ) {

			tools.append( button( 'Reload', () => host.reload( plugin.id ) ) );
			tools.append( button( plugin.watching ? 'Stop Watching' : 'Watch', () => host.watch( plugin.id, ! plugin.watching ),
				{ title: 'Reload automatically when the file changes' } ) );

		} else {

			tools.append( button( 'Reload', () => host.reload( plugin.id ) ) );

		}
		tools.append( button( plugin.scope === 'project' ? 'Move to Browser' : 'Move to Project',
			() => host.update( plugin.id, { scope: plugin.scope === 'project' ? 'browser' : 'project' } ) ) );
		tools.append( button( 'Download', () => {

			const source = host.get( plugin.id ).entry.source ?? '';
			const link = document.createElement( 'a' );
			link.href = URL.createObjectURL( new Blob( [ source ], { type: 'text/javascript' } ) );
			link.download = plugin.id + '.js';
			link.click();
			setTimeout( () => URL.revokeObjectURL( link.href ), 1000 );

		} ) );
		tools.append( button( 'Remove', async () => {

			if ( await appConfirm( `Remove ${ plugin.name }?`, { title: 'Remove plugin', ok: 'Remove', danger: true } ) ) await host.remove( plugin.id );

		} ) );
		item.append( tools );
		return item;

	}

	function optionsForm( plugin, specs ) {

		const details = document.createElement( 'details' );
		details.open = openOptions.has( plugin.id );
		details.addEventListener( 'toggle', () => details.open ? openOptions.add( plugin.id ) : openOptions.delete( plugin.id ) );
		const summary = document.createElement( 'summary' );
		summary.textContent = 'Options';
		details.append( summary );
		const grid = document.createElement( 'div' );
		grid.className = 'plugin-options';
		for ( const [ key, spec ] of specs ) {

			const label = document.createElement( 'label' );
			label.textContent = spec.label || key;
			let input;
			if ( spec.type === 'boolean' ) {

				input = document.createElement( 'input' );
				input.type = 'checkbox';
				input.checked = plugin.options[ key ] ?? spec.default ?? false;

			} else if ( Array.isArray( spec.choices ) ) {

				input = document.createElement( 'select' );
				for ( const choice of spec.choices ) input.add( new Option( String( choice ), String( choice ) ) );
				input.value = String( plugin.options[ key ] ?? spec.default ?? spec.choices[ 0 ] );

			} else {

				input = document.createElement( 'input' );
				input.type = spec.type === 'number' ? 'number' : 'text';
				for ( const attribute of [ 'min', 'max', 'step' ] ) if ( spec[ attribute ] !== undefined ) input[ attribute ] = spec[ attribute ];
				input.value = plugin.options[ key ] ?? spec.default ?? '';

			}
			input.addEventListener( 'change', () => guard( () => {

				const value = spec.type === 'boolean' ? input.checked : spec.type === 'number' ? Number( input.value ) : input.value;
				return host.update( plugin.id, { options: { ...plugin.options, [ key ]: value } } );

			} ) );
			label.append( input );
			grid.append( label );

		}
		details.append( grid );
		return details;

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
	return dialog;

}
