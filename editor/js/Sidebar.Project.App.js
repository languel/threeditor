import { UIButton, UICheckbox, UIPanel, UIInput, UINumber, UIRow, UISelect, UIText } from './libs/ui.js';

function SidebarProjectApp( editor ) {

	const config = editor.config;
	const signals = editor.signals;
	const strings = editor.strings;

	const container = new UIPanel();
	container.setId( 'app' );

	const headerRow = new UIRow();
	headerRow.add( new UIText( strings.getKey( 'sidebar/project/app' ).toUpperCase() ) );
	container.add( headerRow );

	// Title

	const titleRow = new UIRow();
	const title = new UIInput( config.getKey( 'project/title' ) ).setLeft( '100px' ).setWidth( '150px' ).onChange( function () {

		config.setKey( 'project/title', this.getValue() );

	} );

	titleRow.add( new UIText( strings.getKey( 'sidebar/project/app/title' ) ).setClass( 'Label' ) );
	titleRow.add( title );

	container.add( titleRow );

	// Editable

	const editableRow = new UIRow();
	const editable = new UICheckbox( config.getKey( 'project/editable' ) ).setLeft( '100px' ).onChange( function () {

		config.setKey( 'project/editable', this.getValue() );

	} );

	editableRow.add( new UIText( strings.getKey( 'sidebar/project/app/editable' ) ).setClass( 'Label' ) );
	editableRow.add( editable );

	container.add( editableRow );

	const editIconRow = new UIRow();
	const editIconLabel = document.createElement( 'label' );
	const editIcon = new UICheckbox( config.getKey( 'project/presentationEditVisible' ) ).onChange( function () {

		config.setKey( 'project/presentationEditVisible', this.getValue() );

	} );
	editIconLabel.title = strings.getKey( 'sidebar/project/app/edit-icon-help' );
	editIconLabel.append( editIcon.dom, ' ' + strings.getKey( 'sidebar/project/app/edit-icon' ) );
	editIconRow.dom.appendChild( editIconLabel );
	container.add( editIconRow );

	// Presentation: how published pages run (engine/player/Presentation.js).

	const presentationHelp = {
		page: 'A normal web page.',
		app: 'Installable from the browser as a standalone app. F toggles fullscreen.',
		installation: 'Unattended: fullscreen on first touch, hidden cursor, screen kept on, reload after errors.',
		experience: 'Shows a start screen; playback and sound begin on the first click.'
	};
	const presentation = () => ( { mode: 'page', ...( config.getKey( 'project/presentation' ) || {} ) } );
	const setPresentation = changes => config.setKey( 'project/presentation', { ...presentation(), ...changes } );
	const modeRow = new UIRow();
	const mode = new UISelect().setWidth( '150px' ).setOptions( { page: 'Page', app: 'App', installation: 'Installation', experience: 'Experience' } )
		.onChange( () => { setPresentation( { mode: mode.getValue() } ); refreshPresentation(); } );
	modeRow.add( new UIText( 'Presentation' ).setClass( 'Label' ) );
	modeRow.add( mode );
	container.add( modeRow );
	const modeHelp = new UIText( '' ).setClass( 'presentation-help' );
	const helpRow = new UIRow();
	helpRow.add( modeHelp );
	container.add( helpRow );
	const secondsRow = ( label, key, title ) => {

		const row = new UIRow();
		const input = new UINumber( 0 ).setWidth( '60px' ).setRange( 0, 86400 ).setPrecision( 0 ).onChange( () => setPresentation( { [ key ]: input.getValue() } ) );
		input.dom.title = title;
		row.add( new UIText( label ).setClass( 'Label' ), input );
		container.add( row );
		return { row, input };

	};
	const idle = secondsRow( 'Idle restart (s)', 'idleRestart', 'Restart from the top after this many seconds without input. 0 turns it off.' );
	const cursor = secondsRow( 'Hide cursor (s)', 'hideCursor', 'Hide the pointer after this many seconds without movement. 0 never hides it.' );
	function refreshPresentation() {

		const value = presentation();
		mode.setValue( value.mode );
		modeHelp.setValue( presentationHelp[ value.mode ] || '' );
		const unattended = value.mode === 'installation' || value.mode === 'experience';
		idle.row.setDisplay( unattended ? '' : 'none' );
		cursor.row.setDisplay( unattended ? '' : 'none' );
		idle.input.setValue( value.idleRestart ?? 0 );
		cursor.input.setValue( value.hideCursor ?? ( value.mode === 'installation' ? 3 : 0 ) );

	}
	signals.projectLoaded?.add( refreshPresentation );
	signals.editorCleared?.add( refreshPresentation );
	refreshPresentation();

	// Play/Stop

	let isPlaying = false;

	const playButton = new UIButton( strings.getKey( 'sidebar/project/app/play' ) );
	playButton.setWidth( '170px' );
	playButton.setMarginLeft( '120px' );
	playButton.setMarginBottom( '10px' );
	function togglePlay() {

		if ( isPlaying === false ) signals.startPlayer.dispatch();
		else signals.stopPlayer.dispatch();

	}

	playButton.onClick( togglePlay );

	signals.startPlayer.add( function () {

		isPlaying = true;
		playButton.setTextContent( strings.getKey( 'sidebar/project/app/stop' ) );

	} );

	signals.stopPlayer.add( function () {

		isPlaying = false;
		playButton.setTextContent( strings.getKey( 'sidebar/project/app/play' ) );

	} );

	container.add( playButton );

	// Signals

	signals.projectLoaded.add( () => title.setValue( config.getKey( 'project/title' ) || '' ) );

	signals.editorCleared.add( function () {

		title.setValue( '' );
		config.setKey( 'project/title', '' );

	} );

	return container;

}

export { SidebarProjectApp };
