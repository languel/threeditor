import { UIPanel, UIRow, UIHorizontalRule } from './libs/ui.js';
import { appAlert } from './AppDialog.js?v=app-dialogs-2';
import { openPluginManager } from './PluginManager.js?v=plugin-ui-2';

// Plugins menu: the manager, the project folder, and whatever the active
// plugins contribute (commands, panels, menu items).
function MenubarPlugins( editor ) {

	const container = new UIPanel();
	container.setClass( 'menu' );

	const title = new UIPanel();
	title.setClass( 'title' );
	title.setTextContent( 'Plugins' );
	container.add( title );

	const options = new UIPanel();
	options.setClass( 'options' );
	container.add( options );

	const guard = run => async () => {

		try { await run(); } catch ( error ) { console.error( error ); appAlert( error.message, 'Plugins' ); }

	};
	const item = ( label, run, disabled = false ) => {

		const row = new UIRow().setTextContent( label ).setClass( 'option' );
		if ( disabled ) row.addClass( 'inactive' );
		else row.onClick( guard( run ) );
		options.add( row );
		return row;

	};

	function rebuild() {

		options.clear();
		item( 'Plugin Manager…', () => openPluginManager( editor ) );
		options.add( new UIHorizontalRule() );
		const folder = editor.projectFolder;
		item( 'Open Project Folder…', () => folder.open() );
		item( folder.handle ? `Save to “${ folder.name }”` : 'Save to Project Folder…', () => folder.handle ? folder.save().then( () => editor.plugins.notify( `Saved to ${ folder.name }` ) ) : folder.open() );
		const contributions = [ ...editor.plugins.contributions ].filter( contribution => [ 'menu', 'command', 'panel' ].includes( contribution.kind ) );
		if ( ! contributions.length ) return;
		options.add( new UIHorizontalRule() );
		for ( const contribution of contributions.sort( ( a, b ) => a.pluginName.localeCompare( b.pluginName ) || a.label.localeCompare( b.label ) ) ) {

			const row = item( contribution.label + ( contribution.kind === 'panel' ? '…' : '' ), contribution.run );
			row.dom.title = contribution.pluginName;

		}

	}

	editor.plugins.listeners.add( rebuild );
	editor.projectFolder.listeners.add( rebuild );
	rebuild();
	return container;

}

export { MenubarPlugins };
