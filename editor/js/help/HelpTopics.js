import { formatCombo } from '../Keymap.js?v=midiparams';
import { exampleCatalog } from '../ExampleCatalog.js?v=glyphs';
import { EDITOR_GROUPS } from '../WorkspaceEditors.js?v=closearea';
import { GEOMETRY_DOMAIN } from '../../../engine/nodes/GeometryNodes.js';
import { SHADER_DOMAIN } from '../../../engine/nodes/ShaderNodes.js';
import { LOGIC_DOMAIN } from '../../../engine/nodes/LogicNodes.js';
import { COMPOSITOR_DOMAIN } from '../../../engine/nodes/CompositorNodes.js';
import { GUIDES, VIEW_TOPICS } from './HelpGuides.js?v=help';
import { parseGuide, plain } from './HelpText.js?v=help';

// Pages made from the editor itself, so that they always say what it has.

const DOMAINS = [ [ 'nodes', GEOMETRY_DOMAIN, 'Geometry nodes' ], [ 'shader', SHADER_DOMAIN, 'Shader nodes' ], [ 'logic', LOGIC_DOMAIN, 'Logic nodes' ], [ 'compositor', COMPOSITOR_DOMAIN, 'Compositor nodes' ] ];

export function element( tag, className = '', ...children ) {

	const node = document.createElement( tag );
	if ( className ) node.className = className;
	node.append( ...children );
	if ( tag === 'button' ) {

		node.type = 'button';
		node.dataset.uiRaw = 'keep';

	}
	return node;

}

// A button that reads like a link in the text.
export function linkButton( label, run, className = 'help-link' ) {

	const button = element( 'button', className, label );
	button.onclick = run;
	return button;

}

const page = ( id, section, title, body, render ) => ( { id, section, title, depth: 2, body, text: plain( body ).toLowerCase(), render } );

export function examples( entries = exampleCatalog, path = [] ) {

	return entries.flatMap( entry => entry.children ? examples( entry.children, [ ...path, entry.title ] ) : [ { entry, title: entry.title, path } ] );

}

function shortcutsPage( help ) {

	const { keymap } = help.editor, root = element( 'div' ), byCategory = new Map();
	for ( const action of keymap.actions ) {

		const combo = keymap.combo( action.id );
		if ( ! combo && ( action.category.startsWith( 'Menu · ' ) || action.category === 'Buttons' ) ) continue;
		if ( ! byCategory.has( action.category ) ) byCategory.set( action.category, [] );
		byCategory.get( action.category ).push( { action, combo } );

	}
	root.append( element( 'p', '', 'Every command, with the shortcut it has now. Click one to run it, find it on screen, or change its shortcut.' ) );
	for ( const [ category, commands ] of byCategory ) {

		const table = element( 'table', 'help-commands' );
		for ( const { action, combo } of commands ) {

			const name = linkButton( action.label, event => help.commandMenu( action, event.currentTarget ), 'help-command' );
			const row = element( 'tr', '', element( 'td', '', name ), element( 'td', '', ...( combo ? [ element( 'kbd', '', formatCombo( combo ) ) ] : [] ) ) );
			table.append( row );

		}
		root.append( element( 'h3', '', category ), table );

	}
	return root;

}

function editorsPage( help ) {

	const root = element( 'div' );
	root.append( element( 'p', '', 'The glyph at the start of an area\'s header chooses its editor. Open one here, or read about it.' ) );
	for ( const [ group, editors ] of EDITOR_GROUPS ) {

		const table = element( 'table', 'help-commands' );
		for ( const [ id, label, glyph ] of editors ) {

			const open = linkButton( '', () => help.editor.openEditor( id ), 'help-command' );
			open.innerHTML = help.icon( glyph );
			open.append( label );
			const read = VIEW_TOPICS[ id ] && linkButton( help.topic( VIEW_TOPICS[ id ] )?.title ?? 'Read', () => help.open( VIEW_TOPICS[ id ] ) );
			table.append( element( 'tr', '', element( 'td', '', open ), element( 'td', '', ...( read ? [ read ] : [] ) ) ) );

		}
		root.append( element( 'h3', '', group ), table );

	}
	return root;

}

function examplesPage( help ) {

	const root = element( 'div' ), folders = new Map();
	root.append( element( 'p', '', 'Projects to open, play and take apart. Opening one replaces the scene, and asks first.' ) );
	for ( const example of examples() ) {

		const folder = example.path.join( ' › ' );
		if ( ! folders.has( folder ) ) {

			const list = element( 'div', 'help-examples' );
			folders.set( folder, list );
			root.append( element( 'h3', '', folder[ 0 ].toUpperCase() + folder.slice( 1 ) ), list );

		}
		folders.get( folder ).append( linkButton( example.title, () => help.openExample( example.entry ), 'help-command' ) );

	}
	return root;

}

function agentPage() {

	const root = element( 'div' ), table = element( 'table' );
	root.append( element( 'p', '', 'What page scripts and agents can call, as window.threeditor.call( name, input ) or through WebMCP.' ) );
	for ( const tool of window.threeditor?.list() ?? [] ) table.append( element( 'tr', '', element( 'td', '', element( 'code', '', tool.name.replace( /^threeditor_/, '' ) ) ), element( 'td', '', tool.description ) ) );
	root.append( table );
	return root;

}

function nodeTopics( [ mode, domain, title ], help ) {

	const nodes = [ ...domain.nodes ].filter( ( [ , def ] ) => ! def.hidden && def.label ), id = 'nodes:' + mode;
	const sockets = specs => Object.values( specs || {} ).map( spec => {

		const range = Number.isFinite( spec.min ) && Number.isFinite( spec.max ) && Math.abs( spec.max ) < 1e5 ? ', ' + spec.min + ' to ' + spec.max : '';
		const choices = Array.isArray( spec.options ) ? ': ' + spec.options.map( option => Array.isArray( option ) ? option.at( - 1 ) : option?.label ?? option ).slice( 0, 12 ).join( ', ' ) : '';
		return '- ' + spec.label + ' (' + spec.type + range + ')' + choices;

	} ).join( '\n' );
	const pages = nodes.map( ( [ type, def ] ) => ( {
		...page( id + ':' + type, domain.label, def.label, [
			def.category + ' node in ' + domain.label + '.', def.inputs && Object.keys( def.inputs ).length ? '**Inputs**\n\n' + sockets( def.inputs ) : '',
			def.outputs && Object.keys( def.outputs ).length ? '**Outputs**\n\n' + sockets( def.outputs ) : ''
		].filter( Boolean ).join( '\n\n' ) + ( def.keywords ? '\n' : '' ) ), node: def.label, mode, hidden: true, parent: id
	} ) );
	const index = page( id, 'Reference', title, title + ': ' + nodes.map( ( [ , def ] ) => def.label ).join( ', ' ), () => {

		const root = element( 'div' ), categories = Map.groupBy( nodes, ( [ , def ] ) => def.category );
		root.append( element( 'p', '', 'Every node in ' + domain.label + '. ', linkButton( 'How they work', () => help.open( VIEW_TOPICS[ mode ] ) ) ) );
		for ( const [ category, members ] of [ ...categories ].sort( ( [ a ], [ b ] ) => String( a ).localeCompare( b ) ) ) {

			root.append( element( 'h3', '', category ), element( 'div', 'help-examples', ...members.map( ( [ type, def ] ) => linkButton( def.label, () => help.open( id + ':' + type ), 'help-command' ) ) ) );

		}
		return root;

	} );
	return [ index, ...pages ];

}

// sources: the text of each guide by file name.
export function createTopics( help, sources ) {

	const topics = [
		page( 'commands', 'Reference', 'Commands and shortcuts', 'Every command and its keyboard shortcut. Keys, hotkeys, keymap.', () => shortcutsPage( help ) ),
		page( 'editors', 'Reference', 'Editors', 'Every editor type: ' + EDITOR_GROUPS.flatMap( ( [ , editors ] ) => editors.map( ( [ , label ] ) => label ) ).join( ', ' ), () => editorsPage( help ) ),
		page( 'examples', 'Reference', 'Examples and lessons', 'Projects to open: ' + examples().map( ( { title } ) => title ).join( ', ' ), () => examplesPage( help ) ),
		...DOMAINS.flatMap( domain => nodeTopics( domain, help ) ),
		page( 'tools', 'Reference', 'Agent tools', 'Tools that scripts and agents call through window.threeditor and WebMCP.', agentPage )
	];
	return [ ...GUIDES.flatMap( ( [ file, section ] ) => sources[ file ] ? parseGuide( file, section, sources[ file ] ) : [] ), ...topics ];

}

// An add-on's own help: Markdown in its definition.
export function addonTopics( host ) {

	return ( host?.list() ?? [] ).filter( addon => addon.help && addon.status === 'active' ).flatMap( addon =>
		parseGuide( 'addon:' + addon.id, 'Installed add-ons', /^# /.test( addon.help.trim() ) ? addon.help.trim() : '# ' + addon.name + '\n\n' + addon.help.trim() ) );

}
