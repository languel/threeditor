import { UIHorizontalRule, UIPanel, UIRow } from './libs/ui.js';

function MenubarHelp( editor ) {

	const strings = editor.strings;

	const container = new UIPanel();
	container.setClass( 'menu' );
	container.dom.setAttribute( 'data-help-menu', '' );

	const title = new UIPanel();
	title.setClass( 'title' );
	title.setTextContent( strings.getKey( 'menubar/help' ) );
	title.dom.dataset.glyphKey = 'menubar/help';
	container.add( title );

	const options = new UIPanel();
	options.setClass( 'options' );
	container.add( options );

	const web = address => () => window.open( address, '_blank', 'noopener' );

	for ( const entry of [
		[ 'Getting Started', () => editor.help.open( 'start.md#what-threeditor-is' ) ],
		[ 'Quick Tour', () => editor.help.tour() ],
		[ 'Browse Help', () => editor.help.start() ],
		[ 'Commands and Shortcuts', () => editor.help.open( 'commands' ) ],
		[ 'Examples and Lessons', () => editor.help.open( 'examples' ) ],
		null,
		[ 'three.js Reference', web( 'https://threejs.org/docs/' ) ],
		[ strings.getKey( 'menubar/help/source_code' ), web( 'https://github.com/languel/threeditor' ) ]
	] ) {

		if ( ! entry ) { options.add( new UIHorizontalRule() ); continue; }
		const [ label, run ] = entry;
		options.add( new UIRow().setClass( 'option' ).setTextContent( label ).onClick( run ) );

	}

	return container;

}

export { MenubarHelp };
