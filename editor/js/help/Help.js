import { icon } from '../Glyphs.js?v=launch';
import { formatCombo } from '../Keymap.js?v=midiparams';
import { glyphButton } from '../modeling/ModelControls.js?v=launch';
import { GUIDES, TOUR, VIEW_TOPICS } from './HelpGuides.js?v=help';
import { excerpt, findByKeys, findPassages, renderMarkdown, searchTopics } from './HelpText.js?v=help';
import { addonTopics, createTopics, element, examples, linkButton } from './HelpTopics.js?v=midiparams';

// The built-in help. It shows the guides from docs/ and pages made from the
// commands, nodes and examples there are, and connects them to the editor:
// F1 explains what is under the pointer, and names in the text are live.
// It opens as an editor in a split beside the others. Only where there is no
// room for a split does it cover part of the window.

const LAST = 'settings/helpTopic';
const DOCS = new URL( '../../../docs/', import.meta.url ).href;
const SOURCE = 'https://github.com/languel/threeditor/blob/main/';
// Where a copy of the editor has no docs folder beside it.
const ELSEWHERE = 'https://raw.githubusercontent.com/languel/threeditor/main/docs/';
const NARROW = 700; // too small for two editors side by side
const NOT_NAMES = /^(on|off|x|y|z|w|none|auto|play|add|·)$/i;

export function Help( editor ) {

	const { keymap } = editor;
	const help = {
		editor, icon, open, about, contents, search, topic, start, tour, showControl, commandMenu, openExample, mount, toggle, preload: load, paletteActions,
		get isOpen() { return dom.isConnected; }
	};

	// --- The view ----------------------------------------------------------------

	const dom = element( 'div', 'help-view' );
	dom.setAttribute( 'role', 'region' );
	dom.setAttribute( 'aria-label', 'Help' );
	const header = element( 'div', 'editor-2d-header help-header' ), mark = element( 'span', 'help-mark' );
	mark.innerHTML = icon( 'help' );
	const listButton = headerButton( 'Contents', 'menu', () => contents() );
	const backButton = headerButton( 'Back', 'left', () => go( - 1 ) );
	const forwardButton = headerButton( 'Forward', 'right', () => go( 1 ) );
	const field = element( 'input' );
	field.type = 'search';
	field.placeholder = 'Search help and commands';
	field.setAttribute( 'aria-label', 'Search help and commands' );
	const areaButton = headerButton( 'Open in an Area', 'editorTypes', () => editor.openEditor( 'help' ) );
	const closeButton = headerButton( 'Close Help', 'remove', close );
	header.append( mark, listButton, backButton, forwardButton, field, areaButton, closeButton );
	const list = element( 'nav', 'help-contents' ), article = element( 'article', 'help-article' );
	list.setAttribute( 'aria-label', 'Help contents' );
	article.tabIndex = - 1;
	const main = element( 'div', 'help-main', list, article );
	dom.append( header, main );
	const drawer = element( 'section', 'help-drawer' );

	function headerButton( label, glyph, run ) {

		const button = element( 'button' );
		glyphButton( button, label, glyph );
		button.onclick = run;
		return button;

	}

	const workspace = editor.editWorkspace;
	let placing = false;

	// As an editor in an area: from the editor picker, or placed by reveal.
	function mount() {

		drawer.remove();
		dom.classList.remove( 'in-drawer' );
		workspace.mount( 'help', null, dom, () => dom.remove() );
		if ( ! placing ) start();

	}

	function openSplit() {

		if ( innerWidth < NARROW ) return false;
		editor.workspaceArea.restore();
		const area = editor.splitWorkspace.beside();
		if ( ! area ) return false;
		placing = true;
		try { return workspace.openIn( 'help', area ); } finally { placing = false; }

	}

	function reveal( near ) {

		if ( ! dom.isConnected && ! openSplit() ) {

			drawer.append( dom );
			dom.classList.add( 'in-drawer' );
			document.body.append( drawer );

		}
		// Beside what was asked about, not over it.
		if ( drawer.isConnected ) {

			const box = near?.getClientRects().length && near.getBoundingClientRect(), width = drawer.offsetWidth;
			drawer.style.right = box && box.right > innerWidth - width && box.left > width + 8 ? innerWidth - Math.max( width, box.left - 8 ) + 'px' : '0';

		}

	}

	function close() {

		if ( drawer.isConnected ) {

			drawer.remove();
			dom.remove();

		} else workspace.closeMode( 'help' );

	}

	function toggle() {

		if ( dom.isConnected ) close();
		else start();

	}

	dom.addEventListener( 'keydown', event => {

		if ( event.key !== 'Escape' ) return;
		if ( field.value ) {

			field.value = '';
			dom.classList.remove( 'shows-contents' );
			showContents();

		} else if ( drawer.isConnected ) close();
		else return;
		event.stopPropagation();

	} );

	// --- Topics --------------------------------------------------------------------

	let topics = [], loading = null, addons = '';

	function load() {

		return loading ??= ( async () => {

			const sources = {};
			await Promise.all( GUIDES.map( async ( [ file ] ) => {

				for ( const base of [ DOCS, ELSEWHERE ] ) try {

					const response = await fetch( base + file, { cache: 'no-cache' } );
					if ( ! response.ok ) continue;
					sources[ file ] = await response.text();
					return;

				} catch { /* Offline, or not published there. */ }

			} ) );
			topics = createTopics( help, sources );
			if ( ! sources[ GUIDES[ 0 ][ 0 ] ] ) loading = null; // try again next time

		} )();

	}

	const signature = () => ( editor.addons?.list() ?? [] ).filter( addon => addon.help ).map( addon => addon.id + addon.version + addon.status ).join();

	function current() {

		const now = signature();
		if ( now !== addons || now && ! topics.some( topic => topic.file?.startsWith( 'addon:' ) ) ) {

			addons = now;
			topics = [ ...topics.filter( topic => ! topic.file?.startsWith( 'addon:' ) ), ...addonTopics( editor.addons ) ];

		}
		return topics;

	}

	function topic( id ) { return current().find( topic => topic.id === id ); }

	// Links between the guides stay in the help. Others go to the web.
	const linksFrom = file => ( address, image ) => {

		if ( /^https?:/.test( address ) ) return { href: address };
		if ( image ) return { href: new URL( address, DOCS ).href };
		const id = address.startsWith( '#' ) ? file + address : address;
		if ( topic( id ) ) return { topic: id };
		if ( topic( id.split( '#' )[ 0 ] ) || GUIDES.some( ( [ guide ] ) => guide === id ) ) return { topic: topics.find( topic => topic.file === id.split( '#' )[ 0 ] )?.id };
		if ( address.startsWith( '../editor/examples/' ) ) return { href: SOURCE + address.slice( 3 ) };
		return { href: SOURCE + new URL( address, 'http://x/docs/' ).pathname.slice( 1 ) };

	};

	// --- History -------------------------------------------------------------------

	const visited = [];
	let at = - 1;

	function visit( page ) {

		if ( at >= 0 ) visited[ at ].scroll = article.scrollTop;
		visited.splice( at + 1, Infinity, page );
		at = visited.length - 1;
		show( page );

	}

	function go( by ) {

		if ( ! visited[ at + by ] ) return;
		visited[ at ].scroll = article.scrollTop;
		at += by;
		show( visited[ at ] );
		article.scrollTop = visited[ at ].scroll ?? 0;

	}

	function show( page ) {

		backButton.disabled = at < 1;
		forwardButton.disabled = at >= visited.length - 1;
		dom.classList.remove( 'shows-contents' );
		article.replaceChildren();
		page.render();
		article.scrollTop = 0;
		field.value = '';
		showContents();

	}

	// --- Pages ---------------------------------------------------------------------

	async function open( id, { find, near } = {} ) {

		reveal( near );
		await load();
		const found = topic( id ) ?? topics.find( topic => topic.file === id );
		if ( ! found ) return start();
		editor.config.setKey( LAST, found.id );
		visit( { id: found.id, render: () => renderTopic( found, find ) } );
		return found;

	}

	async function start() {

		reveal();
		if ( visited[ at ] ) return;
		await load();
		if ( ! topics.some( topic => topic.file ) ) return void article.replaceChildren( element( 'p', '', 'The guides could not be loaded. Check the connection and open the help again.' ) );
		open( topic( editor.config.getKey( LAST ) )?.id ?? 'start.md#what-threeditor-is' );

	}

	function trail( topic ) {

		const parent = topic.parent && help.topic( topic.parent );
		return element( 'div', 'help-trail', topic.section, ...( parent && parent.title !== topic.section ? [ ' › ', linkButton( parent.title, () => open( parent.id ) ) ] : [] ) );

	}

	function renderTopic( topic, find ) {

		article.append( trail( topic ), element( 'h2', '', topic.title ) );
		if ( topic.id === 'start.md#what-threeditor-is' ) article.append( element( 'div', 'help-actions',
			linkButton( 'Take the Quick Tour', tour, 'help-action' ), linkButton( 'Examples and Lessons', () => open( 'examples' ), 'help-action' ) ) );
		const body = element( 'div', 'help-body' );
		if ( topic.render ) body.append( topic.render() );
		else {

			body.innerHTML = renderMarkdown( topic.body, linksFrom( topic.file ) );
			enliven( body );

		}
		article.append( body );
		if ( topic.node ) said( findPassages( topics, topic.node, { prefer: VIEW_TOPICS[ topic.mode ] } ).filter( passage => ! passage.topic.node ), topic.node );
		const below = topics.filter( other => other.parent === topic.id && ! other.hidden );
		if ( below.length ) article.append( element( 'h3', '', 'More' ), element( 'ul', 'help-more', ...below.map( other => element( 'li', '', linkButton( other.title, () => open( other.id ) ) ) ) ) );
		if ( find ) point( body, find );

	}

	// Bring the place that names something into view and mark it for a moment.
	function point( body, name ) {

		const wanted = name.toLowerCase();
		const place = [ ...body.querySelectorAll( 'strong, code' ) ].find( bold => bold.textContent.toLowerCase().replace( /[:.…]+$/, '' ).split( '→' ).at( - 1 ).trim() === wanted ) ??
			[ ...body.querySelectorAll( 'p, li, td' ) ].findLast( block => block.textContent.toLowerCase().includes( wanted ) );
		const block = place?.closest( 'li, p, tr, pre' );
		if ( ! block ) return;
		block.classList.add( 'help-found' );
		requestAnimationFrame( () => block.scrollIntoView( { block: 'center' } ) );

	}

	function said( passages, name ) {

		for ( const { topic, text } of passages ) {

			const quote = element( 'div', 'help-body help-passage' );
			quote.innerHTML = renderMarkdown( text, linksFrom( topic.file ) );
			enliven( quote );
			quote.append( linkButton( topic.title + ' ›', () => open( topic.id, { find: name } ) ) );
			article.append( quote );

		}
		return passages.length;

	}

	// --- Live names ------------------------------------------------------------------

	const commandNamed = name => {

		const wanted = name.toLowerCase().replace( /[:.…]+$/, '' ).split( /\s*[→›]\s*/ ).at( - 1 ).trim();
		if ( wanted.length < 3 || NOT_NAMES.test( wanted ) ) return;
		const matches = keymap.actions.filter( action => action.label.toLowerCase().replace( /…$/, '' ) === wanted );
		const menu = /[→›]/.test( name ) && matches.find( action => action.category.startsWith( 'Menu · ' ) );
		return menu || matches.find( action => ! action.category.startsWith( 'Menu · ' ) && action.category !== 'Buttons' ) || matches[ 0 ];

	};

	// Names of commands, controls and examples in the text can be clicked.
	function enliven( body ) {

		const named = new Map( examples().map( example => [ example.title.toLowerCase(), example ] ) );
		for ( const strong of body.querySelectorAll( 'strong' ) ) {

			const name = strong.textContent, example = named.get( name.toLowerCase() );
			const action = ! example && commandNamed( name );
			if ( ! example && ! action && ! controlNamed( name ) ) continue;
			const button = linkButton( name, event => example ? openExample( example.entry ) : action ? commandMenu( action, event.currentTarget ) : showControl( controlNamed( name ), name ), 'help-command' );
			button.title = example ? 'Open this example' : action ? 'Run it, find it, or change its shortcut' : 'Show where it is';
			strong.replaceWith( element( 'strong', '', button ) );

		}

	}

	article.addEventListener( 'click', event => {

		const link = event.target.closest( 'a[data-topic]' );
		if ( ! link ) return;
		event.preventDefault();
		open( link.dataset.topic );

	} );

	const visible = item => item.getClientRects().length > 0 && getComputedStyle( item ).visibility !== 'hidden';
	const nameOf = item => ( item.getAttribute( 'aria-label' ) || item.title || item.textContent || '' ).trim().replace( /\s+/g, ' ' );

	// A button or field on screen with this name.
	function controlNamed( name ) {

		const wanted = name.toLowerCase().replace( /[:.…]+$/, '' ).split( /\s*[→›]\s*/ ).at( - 1 ).trim();
		if ( wanted.length < 4 || NOT_NAMES.test( wanted ) ) return;
		return [ ...document.querySelectorAll( ':is(#viewport, #toolbar, #sidebar, .sidebar-inspector, #animation, #menubar, #script-window, .viewport-edit-workspace) :is(button, input, select, summary, .Label)' ) ]
			.find( item => ! item.closest( '.help-view, .options' ) && nameOf( item ).toLowerCase().split( ' · ' )[ 0 ] === wanted && visible( item ) );

	}

	function controlOf( action ) {

		const direct = document.querySelector( `#menubar [data-keymap-action="${ CSS.escape( action.id ) }"]` );
		if ( direct ) return visible( direct ) ? direct : direct.closest( '.menu' )?.querySelector( ':scope > .title' );
		return [ ...document.querySelectorAll( ':is(#viewport, #toolbar, #sidebar, #animation, #menubar, #script-window) button' ) ]
			.find( item => visible( item ) && ! item.closest( '.help-view' ) && editor.quickFavorites.target( item )?.action.id === action.id ) ?? controlNamed( action.label );

	}

	// What can be done with a command: run it, find it, give it a shortcut.
	function commandMenu( action, item ) {

		const box = item.getBoundingClientRect(), control = controlOf( action );
		const first = [];
		if ( keymap.actionAvailable( action.id ) ) first.push( [ 'Run', () => action.run(), keymap.combo( action.id ) ? formatCombo( keymap.combo( action.id ) ) : '' ] );
		if ( control ) first.push( [ 'Show Me', () => showControl( control, action.label ) ] );
		editor.quickFavorites.menu( { action, item }, { x: box.left, y: box.bottom + 4 }, first );

	}

	const pointer = element( 'div', 'help-pointer' );
	let pointing = 0;

	// Draw the eye to a control.
	function showControl( control, label = '', keep = false ) {

		clearTimeout( pointing );
		pointer.remove();
		if ( ! control ) return false;
		control.scrollIntoView( { block: 'nearest', inline: 'nearest' } );
		const box = control.getBoundingClientRect();
		// The drawer steps aside when it is over the control.
		if ( drawer.isConnected ) reveal( control );
		Object.assign( pointer.style, { left: box.left - 4 + 'px', top: box.top - 4 + 'px', width: box.width + 8 + 'px', height: box.height + 8 + 'px' } );
		pointer.dataset.label = keep ? '' : label;
		pointer.classList.toggle( 'is-high', box.top < 40 );
		document.body.append( pointer );
		if ( ! keep ) pointing = setTimeout( () => pointer.remove(), 2600 );
		return true;

	}

	// Loading a project closes its editors. The help stays, to read along.
	async function openExample( entry ) {

		const reading = dom.isConnected;
		await editor.exampleLibrary.open( entry );
		if ( reading && ! document.body.classList.contains( 'presenting' ) ) reveal();

	}

	// --- What is under the pointer -----------------------------------------------------

	const areaOf = item => {

		const slot = item.closest?.( '.workspace-editor-slot' );
		if ( slot ) return slot.dataset.paneEditor || ( slot.dataset.editor === 'timeline' ? editor.timeline.view : slot.dataset.editor );
		return item.closest?.( '#viewport, #toolbar' ) ? 'viewport' : item.closest?.( '#animation' ) ? editor.timeline.view : item.closest?.( '.sidebar-inspector' ) ? 'properties' : '';

	};

	// The names a person could mean, the closest first.
	function namesAt( item ) {

		const names = [];
		const add = text => {

			const name = ( text || '' ).trim().replace( /\s+/g, ' ' ).split( ' · ' )[ 0 ].replace( / \([^)]*\)$/, '' );
			if ( name.length > 1 && name.length < 60 && ! names.includes( name ) ) names.push( name );

		};
		for ( let node = item, steps = 0; node && node !== document.body && steps < 7; node = node.parentElement, steps ++ ) {

			if ( node.matches( '.workspace-editor-slot, #viewport, #animation, .viewport-edit-workspace' ) ) break;
			add( node.getAttribute( 'aria-label' ) );
			add( node.getAttribute( 'title' ) );
			if ( node.matches( 'button, label, summary, option, .Label, .option' ) ) add( node.textContent );
			if ( node.matches( '.Row' ) ) add( node.querySelector( '.Label' )?.textContent );
			if ( node.labels?.length ) add( node.labels[ 0 ].textContent );
			if ( node.matches( 'details' ) ) add( node.querySelector( 'summary' )?.textContent );

		}
		return names;

	}

	function wordAt( item, typing ) {

		const code = ( item?.closest?.( '.CodeMirror' ) ?? null )?.CodeMirror;
		if ( ! code ) return;
		if ( code.somethingSelected() ) return code.getSelection().trim().slice( 0, 60 );
		const place = typing || ! keymap.pointer ? code.getCursor() : code.coordsChar( { left: keymap.pointer.x, top: keymap.pointer.y }, 'window' );
		const { anchor, head } = code.findWordAt( place ), word = code.getRange( anchor, head );
		return /^[\w$@]+$/.test( word ) ? word : undefined;

	}

	// Explain an element of the editor.
	async function about( item, { typing = false } = {} ) {

		if ( ! item || item.closest?.( '.help-view' ) ) return start();
		// Names are read first: the help covers part of the window, and menus close.
		const found = editor.quickFavorites.target( item ), names = namesAt( item ), area = areaOf( item ), word = wordAt( item, typing );
		const card = item.closest( '.node-graph-card' ), node = card?.querySelector( '.node-graph-card-title' )?.textContent;
		const control = item.closest( 'button, input, select, label, summary, .Row' ) ?? item;
		reveal( control );
		await load();
		if ( node ) {

			const page = topics.find( topic => topic.node === node && topic.mode === area ) ?? topics.find( topic => topic.node === node );
			if ( page ) return open( page.id );

		}
		const prefer = VIEW_TOPICS[ area ];
		if ( word ) return aboutWord( word );
		// The glyph that chooses an editor stands for the editor, and so does its empty space.
		if ( prefer && ( item.closest( '.workspace-editor-trigger' ) || ! found && ! item.closest( 'button, input, select, textarea, label, summary, .Row, .Label, dialog' ) ) ) return open( prefer );
		const { action } = found ?? {};
		const name = action?.label ?? names.find( name => findPassages( topics, name, { limit: 1 } ).length ) ?? names[ 0 ];
		const guides = topics.filter( topic => ! topic.hidden );
		let passages = name ? findPassages( guides, name, { prefer } ) : [];
		// Then what they say by its keys, or by the shorter name that it has on screen.
		if ( ! passages.length && action ) passages = findByKeys( guides, keymap.combo( action.id ), action.label, { prefer } );
		if ( ! passages.length && action ) for ( const other of names ) if ( ! passages.length ) passages = findPassages( guides, other, { prefer } );
		if ( ! action && ! passages.length ) return prefer ? open( prefer ) : open( 'start.md#what-threeditor-is' );
		visit( { render: () => renderCommand( name, action, passages, prefer, control ) } );

	}

	function renderCommand( name, action, passages, prefer, control ) {

		const combo = action && keymap.combo( action.id ), where = topic( prefer );
		article.append( element( 'div', 'help-trail', ! action ? 'Control' : action.category === 'Buttons' ? 'Button' : action.category.replace( ' · ', ' › ' ) ), element( 'h2', '', name ) );
		const actions = element( 'div', 'help-actions' );
		if ( combo ) actions.append( element( 'kbd', '', formatCombo( combo ) ) );
		if ( action ) actions.append( linkButton( 'Use…', event => commandMenu( action, event.currentTarget ), 'help-action' ) );
		else if ( control ) actions.append( linkButton( 'Show Me', () => control.isConnected && showControl( control, name ), 'help-action' ) );
		article.append( actions );
		if ( ! said( passages, name ) ) article.append( element( 'p', 'help-quiet', 'The guides don\'t explain this one yet.' ) );
		const near = passages.length ? [] : searchTopics( current().filter( topic => ! topic.hidden && topic.file ), name, 3 );
		for ( const topic of near ) article.append( result( topic.title, topic.section, excerpt( topic, name ), () => open( topic.id, { find: name } ) ) );
		if ( where ) article.append( element( 'p', 'help-around', 'About this editor: ', linkButton( where.title, () => open( where.id ) ) ) );

	}

	function aboutWord( word ) {

		const matches = searchTopics( current().filter( topic => ! topic.hidden ), word, 8 );
		visit( { render: () => {

			article.append( element( 'div', 'help-trail', 'Code' ), element( 'h2', '', word ) );
			const web = element( 'a', 'help-action', 'three.js reference' );
			Object.assign( web, { href: 'https://threejs.org/docs/?q=' + encodeURIComponent( word ), target: '_blank', rel: 'noopener' } );
			article.append( element( 'div', 'help-actions', web ) );
			for ( const topic of matches ) article.append( result( topic.title, topic.section, excerpt( topic, word ), () => open( topic.id, { find: word } ) ) );
			if ( ! matches.length ) article.append( element( 'p', 'help-quiet', 'The guides don\'t mention it.' ) );

		} } );

	}

	// F1 works while typing and in dialogs too, where other shortcuts rest.
	window.addEventListener( 'keydown', event => {

		if ( event.key !== 'F1' || event.repeat || keymap.recording || keymap.combo( 'help' ) !== 'f1' || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || document.body.classList.contains( 'presenting' ) ) return;
		event.preventDefault();
		event.stopImmediatePropagation();
		ask();

	}, true );

	function ask() {

		const under = keymap.pointerTarget, focus = document.activeElement;
		if ( under?.closest( '.help-view' ) ) return close();
		const typing = focus?.closest?.( '.CodeMirror' );
		// In the code the word at the cursor is meant, wherever the pointer rests.
		if ( typing && ( ! under || typing.contains( under ) || ! under.closest( 'button, input, select' ) ) ) return about( typing, { typing: true } );
		const dialog = document.querySelector( 'dialog[open]' );
		about( under );
		dialog?.close();

	}

	keymap.register( { id: 'help', label: 'Help', category: 'Help', defaults: { basic: 'f1', blender: 'f1' }, run: ask } );
	keymap.register( { id: 'helpContents', label: 'Show or Hide Help', category: 'Help', defaults: { basic: 'shift+?', blender: 'shift+?' }, run: toggle } );
	keymap.register( { id: 'helpTour', label: 'Quick Tour', category: 'Help', defaults: { basic: '', blender: '' }, run: tour } );
	keymap.register( { id: 'helpShortcuts', label: 'Commands and Shortcuts', category: 'Help', defaults: { basic: '', blender: '' }, run: () => open( 'commands' ) } );
	keymap.register( { id: 'helpExamples', label: 'Examples and Lessons', category: 'Help', defaults: { basic: '', blender: '' }, run: () => open( 'examples' ) } );

	// --- Contents and search -------------------------------------------------------------

	const folded = new Map(); // section -> open, where it was clicked

	function result( title, note, text, run, glyph = '' ) {

		const button = linkButton( '', run, 'help-result' );
		button.append( element( 'b', '', title ), element( 'small', '', note ) );
		if ( text ) button.append( element( 'span', '', text ) );
		if ( glyph ) button.append( element( 'kbd', '', glyph ) );
		return button;

	}

	function contents() {

		dom.classList.toggle( 'shows-contents' );
		showContents();

	}

	function showContents() {

		const query = field.value.trim();
		if ( query ) return showResults( query );
		const here = visited[ at ]?.id, page = here && topic( here ), sections = Map.groupBy( current().filter( topic => ! topic.hidden && topic.depth < 4 ), topic => topic.section );
		list.replaceChildren( ...[ ...sections ].map( ( [ section, members ] ) => {

			const group = element( 'details' ), title = element( 'summary', '', section );
			group.open = folded.get( section ) ?? ( page ? page.section === section : section === GUIDES[ 0 ][ 1 ] );
			title.onclick = () => folded.set( section, ! group.open );
			group.append( title, ...members.map( topic => {

				const button = linkButton( topic.title, () => open( topic.id ), 'help-entry' );
				button.style.setProperty( '--depth', Math.max( 0, topic.depth - 2 ) );
				if ( topic.id === here ) button.setAttribute( 'aria-current', 'page' );
				return button;

			} ) );
			return group;

		} ) );
		list.querySelector( '[aria-current]' )?.scrollIntoView( { block: 'nearest' } );

	}

	function search( query, limit = 30 ) {

		const terms = query.toLowerCase().split( /\s+/ ).filter( Boolean ), has = text => terms.every( term => text.toLowerCase().includes( term ) );
		return {
			commands: keymap.actions.filter( ( action, i, all ) => action.category !== 'Buttons' && has( action.label ) && all.findIndex( other => other.label === action.label ) === i ).slice( 0, 8 ),
			examples: examples().filter( example => has( example.path.join( ' ' ) + ' ' + example.title ) ).slice( 0, 6 ),
			topics: searchTopics( current(), query, limit )
		};

	}

	function showResults( query ) {

		dom.classList.add( 'shows-contents' );
		const found = search( query ), rows = [];
		const part = ( title, items ) => { if ( items.length ) rows.push( element( 'div', 'help-part', title ), ...items ); };
		part( 'Commands', found.commands.map( action => {

			const combo = keymap.combo( action.id );
			return result( action.label, action.category, '', event => commandMenu( action, event.currentTarget ), combo ? formatCombo( combo ) : '' );

		} ) );
		part( 'Help', found.topics.map( topic => result( topic.title, topic.section, excerpt( topic, query ), () => open( topic.id, { find: query } ) ) ) );
		part( 'Examples', found.examples.map( example => result( example.title, example.path.join( ' › ' ), '', () => openExample( example.entry ) ) ) );
		if ( ! rows.length ) rows.push( element( 'p', 'help-quiet', 'Nothing found.' ) );
		list.replaceChildren( ...rows );
		list.scrollTop = 0;

	}

	field.addEventListener( 'input', () => {

		if ( ! field.value.trim() ) dom.classList.remove( 'shows-contents' );
		showContents();

	} );
	field.addEventListener( 'keydown', event => {

		if ( event.key === 'Escape' ) return; // the view closes
		event.stopPropagation();
		if ( event.key === 'Enter' ) list.querySelector( '.help-result' )?.click();
		else if ( event.key === 'ArrowDown' ) { event.preventDefault(); list.querySelector( 'button' )?.focus(); }

	} );

	// Pages of the help for the command palette.
	function paletteActions() {

		load();
		return current().filter( topic => ! topic.hidden && topic.depth < 4 ).map( topic => ( { label: topic.title, section: 'Help', run: () => open( topic.id ) } ) );

	}

	// --- The quick tour --------------------------------------------------------------------

	const card = element( 'div', 'help-tour' );
	card.setAttribute( 'role', 'dialog' );
	card.setAttribute( 'aria-label', 'Quick tour' );

	function tour() {

		close();
		let step = 0;
		const text = element( 'p' ), count = element( 'small' );
		const back = linkButton( 'Back', () => move( - 1 ), 'help-action' ), next = linkButton( 'Next', () => move( 1 ), 'help-action' );
		const stop = linkButton( 'Stop', end, 'help-action' );
		card.replaceChildren( text, element( 'div', 'help-actions', count, back, next, stop ) );
		card.onkeydown = event => { event.stopPropagation(); if ( event.key === 'Escape' ) end(); };
		document.body.append( card );
		move( 0 );
		next.focus( { preventScroll: true } );

		function move( by ) {

			step += by;
			if ( step >= TOUR.length ) {

				end();
				return open( 'start.md#a-first-scene' );

			}
			const [ words, selector ] = TOUR[ step ];
			text.textContent = words;
			count.textContent = step + 1 + ' of ' + TOUR.length;
			back.disabled = ! step;
			next.textContent = step === TOUR.length - 1 ? 'A First Scene' : 'Next';
			showControl( selector && [ ...document.querySelectorAll( selector ) ].find( visible ), '', true );

		}

		function end() {

			card.remove();
			pointer.remove();

		}

	}

	keymap.changed();
	( window.requestIdleCallback ?? setTimeout )( () => setTimeout( load, 4000 ) );
	return help;

}

// For the editor picker.
export function openHelp( editor ) { editor.help.mount(); }
