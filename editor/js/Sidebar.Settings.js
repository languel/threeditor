import { UIDiv, UIPanel, UIRow, UISelect, UINumber, UIText } from './libs/ui.js';
import { presets, resolveTheme, uiStyles, resolveUIStyle, uiFonts, resolveUIFont } from './Theme.js';
import { UIBoolean } from './libs/ui.three.js?v=param-links';

import { SidebarSettingsShortcuts } from './Sidebar.Settings.Shortcuts.js?v=physics';
import { SidebarSettingsHistory } from './Sidebar.Settings.History.js?v=param-links';
import { codeEditorSettings, setCodeEditorSettings, fonts } from './CodeEditorSettings.js';

function SidebarSettings( editor ) {

	const { config, signals, strings } = editor;
	const container = new UIDiv().setClass( 'settings' );

	function addSection( label, content, open = false, glyphKey ) {

		const details = document.createElement( 'details' );
		details.className = 'settings-section';
		details.open = open;
		const summary = document.createElement( 'summary' );
		summary.textContent = label;
		if ( glyphKey ) summary.dataset.glyphKey = glyphKey;
		details.append( summary, content.dom );
		container.dom.appendChild( details );

	}

	const general = new UIPanel();
	const languageRow = new UIRow();
	const languageLabel = strings.getKey( 'sidebar/settings/language' );
	const language = new UISelect().setWidth( '150px' );
	language.dom.setAttribute( 'aria-label', languageLabel );
	language.setOptions( Object.fromEntries( [ 'en', 'fr', 'zh', 'ja', 'ko', 'fa' ].map( locale => {

		return [ locale, new Intl.DisplayNames( locale, { type: 'language' } ).of( locale ) ];

	} ) ) );
	language.setValue( config.getKey( 'language' ) );
	language.onChange( function () {

		config.setKey( 'language', this.getValue() );

	} );
	languageRow.add( new UIText( languageLabel ).setClass( 'Label' ).setGlyphKey( 'sidebar/settings/language' ), language );
	general.add( languageRow );

	const autosave = new UIBoolean( config.getKey( 'autosave' ), strings.getKey( 'sidebar/settings/autosave' ), 'sidebar/settings/autosave' );
	const autosaveLabel = document.createElement( 'label' );
	autosaveLabel.className = 'settings-checkbox';
	autosaveLabel.appendChild( autosave.dom );
	if ( editor.portable ) {

		autosave.checkbox.dom.disabled = true;
		autosaveLabel.title = 'Use File → Publish → Editable HTML to save changes to this copy';

	}
	general.dom.appendChild( autosaveLabel );

	const autoHideMenubar = new UIBoolean( config.getKey( 'settings/autoHideMenubar' ), 'Auto-hide top menu', 'autohide' );
	const autoHideLabel = document.createElement( 'label' );
	autoHideLabel.className = 'settings-checkbox';
	autoHideLabel.style.display = 'block';
	autoHideLabel.appendChild( autoHideMenubar.dom );
	general.dom.appendChild( autoHideLabel );
	autoHideMenubar.onChange( function () {

		config.setKey( 'settings/autoHideMenubar', this.getValue() );
		signals.menuAutoHideChanged.dispatch();

	} );
	signals.menuAutoHideChanged.add( () => autoHideMenubar.setValue( config.getKey( 'settings/autoHideMenubar' ) === true ) );

	const objectNames = new UIBoolean( config.getKey( 'settings/showObjectNames' ), 'Show object names' );
	const objectNamesLabel = document.createElement( 'label' );
	objectNamesLabel.className = 'settings-checkbox';
	objectNamesLabel.style.display = 'block';
	objectNamesLabel.appendChild( objectNames.dom );
	general.dom.appendChild( objectNamesLabel );
	objectNames.onChange( () => editor.setViewportObjectNames( objectNames.getValue() ) );
	signals.viewportLabelsChanged.add( () => objectNames.setValue( config.getKey( 'settings/showObjectNames' ) ) );

	const selectionRow = new UIRow();
	const selectionHighlight = new UISelect().setOptions( { outline: 'Outline', both: 'Outline + bounds', bounds: 'Bounds' } );
	selectionHighlight.dom.setAttribute( 'aria-label', 'Selection highlight' );
	selectionHighlight.setValue( config.getKey( 'settings/selectionHighlight' ) || 'outline' );
	selectionHighlight.onChange( () => {

		config.setKey( 'settings/selectionHighlight', selectionHighlight.getValue() );
		signals.selectionAppearanceChanged.dispatch();

	} );
	selectionRow.add( new UIText( 'Selection highlight' ).setClass( 'Label' ), selectionHighlight );
	general.add( selectionRow );

	const mouseNavigationRow = new UIRow();
	const mouseNavigation = new UISelect().setOptions( { basic: 'Standard', blender: 'Blender' } );
	mouseNavigation.dom.setAttribute( 'aria-label', 'Mouse navigation' );
	mouseNavigation.dom.title = 'Independent of keyboard shortcuts. Both styles support middle drag to orbit when Empty-space drag is set to Select.';
	mouseNavigation.setValue( config.getKey( 'settings/mouseNavigation' ) || 'blender' );
	mouseNavigation.onChange( function () {

		config.setKey( 'settings/mouseNavigation', this.getValue() );

	} );
	mouseNavigationRow.add( new UIText( 'Mouse navigation' ).setClass( 'Label' ).setGlyphKey( 'mouse' ), mouseNavigation );
	general.add( mouseNavigationRow );

	const emptySpaceDrag = new UISelect().setOptions( { select: 'Select', orbit: 'Orbit' } );
	emptySpaceDrag.dom.setAttribute( 'aria-label', 'Empty-space drag' );
	emptySpaceDrag.dom.title = 'Choose what left-drag does when the regular Select tool is active in Object Mode.';
	emptySpaceDrag.setValue( config.getKey( 'settings/emptySpaceDrag' ) || 'select' );
	emptySpaceDrag.onChange( () => config.setKey( 'settings/emptySpaceDrag', emptySpaceDrag.getValue() ) );
	general.add( new UIRow().add( new UIText( 'Empty-space drag' ).setClass( 'Label' ), emptySpaceDrag ) );

	const scrollInput = new UISelect().setOptions( { auto: 'Automatic', trackpad: 'Trackpad', mouse: 'Mouse wheel' } );
	scrollInput.dom.setAttribute( 'aria-label', 'Scroll input' );
	scrollInput.dom.title = 'Two fingers on a trackpad orbit; a mouse wheel zooms. Choose the device if Automatic mistakes one for the other.';
	scrollInput.setValue( config.getKey( 'settings/scrollInput' ) || 'auto' );
	scrollInput.onChange( () => config.setKey( 'settings/scrollInput', scrollInput.getValue() ) );
	general.add( new UIRow().add( new UIText( 'Scroll input' ).setClass( 'Label' ), scrollInput ) );

	const zoomSpeed = new UINumber( config.getKey( 'settings/zoomSpeed' ) * 100 )
		.setRange( 10, 400 ).setStep( 10 ).setPrecision( 0 ).setUnit( '%' ).setWidth( '65px' );
	zoomSpeed.dom.setAttribute( 'aria-label', 'Zoom speed' );
	zoomSpeed.dom.title = 'How fast a pinch, the mouse wheel or a zoom drag zooms the 3D view.';
	zoomSpeed.onChange( () => config.setKey( 'settings/zoomSpeed', zoomSpeed.getValue() / 100 ) );
	general.add( new UIRow().add( new UIText( 'Zoom speed' ).setClass( 'Label' ), zoomSpeed ) );

	const partialSelection = new UIBoolean( config.getKey( 'settings/partialElementSelection' ), 'Select partially covered edges and faces' );
	const partialSelectionLabel = document.createElement( 'label' );
	partialSelectionLabel.className = 'settings-checkbox';
	partialSelectionLabel.style.display = 'block';
	partialSelectionLabel.title = 'Box, Circle, and Lasso can select an edge or face when their regions overlap any part of it.';
	partialSelectionLabel.append( partialSelection.dom );
	general.dom.append( partialSelectionLabel );
	partialSelection.onChange( () => config.setKey( 'settings/partialElementSelection', partialSelection.getValue() ) );

	const showGizmo = new UIBoolean( config.getKey( 'settings/showTransformGizmo' ), 'Show transform gizmo' );
	const gizmoLabel = document.createElement( 'label' );
	gizmoLabel.className = 'settings-checkbox';
	gizmoLabel.style.display = 'block';
	gizmoLabel.append( showGizmo.dom );
	general.dom.append( gizmoLabel );
	showGizmo.onChange( () => {

		config.setKey( 'settings/showTransformGizmo', showGizmo.getValue() );
		signals.transformSettingsChanged.dispatch( 'showTransformGizmo' );

	} );
	signals.transformSettingsChanged.add( key => {

		if ( key === 'showTransformGizmo' ) showGizmo.setValue( config.getKey( 'settings/showTransformGizmo' ) );

	} );

	const gizmoSizeRow = new UIRow();
	const gizmoSize = new UINumber( config.getKey( 'settings/transformGizmoSize' ) * 100 )
		.setRange( 25, 200 ).setStep( 5 ).setPrecision( 0 ).setUnit( '%' ).setWidth( '65px' );
	gizmoSize.dom.setAttribute( 'aria-label', 'Transform gizmo size' );
	gizmoSize.onChange( () => {

		config.setKey( 'settings/transformGizmoSize', gizmoSize.getValue() / 100 );
		signals.transformGizmoSizeChanged.dispatch();

	} );
	gizmoSizeRow.add( new UIText( 'Transform gizmo size' ).setClass( 'Label' ), gizmoSize );
	general.add( gizmoSizeRow );

	const uiStyleRow = new UIRow();
	const uiStyle = new UISelect().setOptions( uiStyles );
	uiStyle.dom.setAttribute( 'aria-label', 'Interface style' );
	uiStyle.dom.title = 'Default keeps the current look. Compact is denser with consistent type. Clean keeps comfortable spacing with consistent type.';
	uiStyle.setValue( resolveUIStyle( config ) );
	uiStyle.onChange( function () {

		config.setKey( 'settings/uiStyle', this.getValue() );
		signals.uiStyleChanged.dispatch();

	} );
	uiStyleRow.add( new UIText( 'Interface style' ).setClass( 'Label' ).setGlyphKey( 'style' ), uiStyle );
	general.add( uiStyleRow );

	const uiFontRow = new UIRow();
	const uiFont = new UISelect().setOptions( uiFonts );
	uiFont.dom.setAttribute( 'aria-label', 'Interface font' );
	uiFont.setValue( resolveUIFont( config ) );
	uiFont.onChange( function () {

		config.setKey( 'settings/uiFont', this.getValue() );
		signals.uiStyleChanged.dispatch();

	} );
	uiFontRow.add( new UIText( 'Interface font' ).setClass( 'Label' ).setGlyphKey( 'font' ), uiFont );
	general.add( uiFontRow );

	const emulateMouse = new UIBoolean( config.getKey( 'settings/emulateThreeButtonMouse' ), 'Emulate 3-button mouse', 'mouse' );
	const emulateMouseLabel = document.createElement( 'label' );
	emulateMouseLabel.className = 'settings-checkbox';
	emulateMouseLabel.style.display = 'block';
	emulateMouseLabel.title = 'Option/Alt + left drag orbits; add Shift to pan or Ctrl/Command to zoom';
	emulateMouseLabel.appendChild( emulateMouse.dom );
	general.dom.appendChild( emulateMouseLabel );
	emulateMouse.onChange( function () {

		config.setKey( 'settings/emulateThreeButtonMouse', this.getValue() );

	} );

	const emulateNumpad = new UIBoolean( config.getKey( 'settings/emulateNumpad' ), 'Emulate Numpad' );
	const emulateNumpadLabel = document.createElement( 'label' );
	emulateNumpadLabel.className = 'settings-checkbox';
	emulateNumpadLabel.style.display = 'block';
	emulateNumpadLabel.title = 'Use the number row for viewport navigation. Mesh Edit mode keeps 1, 2 and 3 for element selection.';
	emulateNumpadLabel.appendChild( emulateNumpad.dom );
	general.dom.appendChild( emulateNumpadLabel );
	emulateNumpad.onChange( () => config.setKey( 'settings/emulateNumpad', emulateNumpad.getValue() ) );

	for ( const [ scope, key ] of [ [ 'tabs', 'glyphTabs' ], [ 'buttons', 'glyphButtons' ], [ 'headers', 'glyphHeaders' ], [ 'fields', 'glyphFields' ], [ 'menus', 'glyphMenus' ] ] ) {

		const toggle = new UIBoolean( !! config.getKey( 'settings/' + key ), strings.getKey( 'sidebar/settings/glyphs/' + scope ), 'sidebar/settings/glyphs/' + scope );
		const label = document.createElement( 'label' );
		label.className = 'settings-checkbox';
		label.style.display = 'block';
		label.title = 'Replace ' + scope + ' labels with icons (hover for the name)';
		label.appendChild( toggle.dom );
		general.dom.appendChild( label );
		toggle.onChange( function () {

			config.setKey( 'settings/' + key, this.getValue() );
			signals.uiStyleChanged.dispatch();

		} );

	}
	autosave.onChange( function () {

		const value = this.getValue();
		config.setKey( 'autosave', value );
		if ( value ) signals.sceneGraphChanged.dispatch();

	} );
	signals.savingStarted.add( () => autosave.text.setTextDecoration( 'underline' ) );
	signals.savingFinished.add( () => autosave.text.setTextDecoration( 'none' ) );
	addSection( strings.getKey( 'sidebar/settings/general' ), general, true, 'sidebar/settings/general' );

	const codeSettings = new UIPanel();
	const codeControls = {};
	function codeRow( label, key, control ) {

		const row = document.createElement( 'label' );
		row.className = 'settings-code-row';
		const text = document.createElement( 'span' );
		text.textContent = label;
		control.setAttribute( 'aria-label', label );
		row.append( text, control );
		codeSettings.dom.appendChild( row );
		codeControls[ key ] = control;
		control.addEventListener( 'change', () => {

			const value = control.type === 'checkbox' ? control.checked : control.type === 'number' ? Math.max( 8, Math.min( 32, Number( control.value ) || 13 ) ) : control.value;
			setCodeEditorSettings( editor, { [ key ]: value } );

		} );

	}
	const font = document.createElement( 'select' );
	for ( const name of fonts ) font.add( new Option( name, name ) );
	codeRow( 'Font', 'font', font );
	const size = document.createElement( 'input' );
	size.type = 'number'; size.min = '8'; size.max = '32'; size.step = '1';
	codeRow( 'Font size', 'fontSize', size );
	for ( const [ key, label ] of [ [ 'ligatures', 'Ligatures' ], [ 'completion', 'Code completion' ], [ 'lint', 'Diagnostics' ], [ 'lineNumbers', 'Line numbers' ], [ 'folding', 'Fold blocks' ], [ 'wrap', 'Wrap lines' ] ] ) {

		const input = document.createElement( 'input' ); input.type = 'checkbox';
		codeRow( label, key, input );

	}
	function refreshCodeSettings() {

		const settings = codeEditorSettings( editor );
		for ( const [ key, control ] of Object.entries( codeControls ) ) {

			if ( control.type === 'checkbox' ) control.checked = settings[ key ]; else control.value = settings[ key ];

		}

	}
	document.addEventListener( 'threeditor-code-settings', refreshCodeSettings );
	refreshCodeSettings();
	addSection( 'Code editor', codeSettings, false, 'code' );

	const themeLabel = strings.getKey( 'sidebar/settings/theme' );
	const themePanel = new UIPanel();
	const theme = new UISelect().setWidth( '100%' );
	theme.dom.setAttribute( 'aria-label', themeLabel );

	function refreshThemes() {

		const saved = config.getKey( 'settings/userThemes' ) || {};
		theme.setOptions( {
			system: strings.getKey( 'sidebar/settings/theme/system' ),
			...Object.fromEntries( Object.entries( presets ).map( ( [ id, value ] ) => [ id, value.name ] ) ),
			...Object.fromEntries( Object.keys( saved ).map( name => [ 'user:' + name, name ] ) )
		} );
		theme.setValue( config.getKey( 'settings/theme' ) );

	}

	const fields = [
		[ 'background', 'Panel' ], [ 'surface', 'Surface' ], [ 'text', 'Text' ],
		[ 'accent', 'Accent' ], [ 'viewport', 'Viewport' ], [ 'keyword', 'Keyword' ], [ 'string', 'String' ]
	];
	const inputs = new Map();
	const alphas = new Map();
	const colors = document.createElement( 'div' );
	colors.className = 'theme-colors';
	for ( const [ key, label ] of fields ) {

		const row = document.createElement( 'label' );
		const text = document.createElement( 'span' );
		text.textContent = label;
		const input = document.createElement( 'input' );
		input.type = 'color';
		input.className = 'Color Input';
		input.setAttribute( 'aria-label', label );
		const alpha = document.createElement( 'input' );
		alpha.type = 'number';
		alpha.className = 'theme-alpha';
		alpha.min = '0';
		alpha.max = '100';
		alpha.step = '1';
		alpha.setAttribute( 'aria-label', label + ' opacity percent' );
		alpha.title = 'Opacity (%)';
		const controls = document.createElement( 'span' );
		controls.className = 'theme-color-controls';
		const percent = document.createElement( 'span' );
		percent.textContent = '%';
		percent.setAttribute( 'aria-hidden', 'true' );
		controls.append( input, alpha, percent );
		row.append( text, controls );
		colors.appendChild( row );
		inputs.set( key, input );
		alphas.set( key, alpha );
		const preview = () => {

			const opacity = Math.max( 0, Math.min( 100, Number( alpha.value ) || 0 ) );
			const suffix = opacity === 100 ? '' : Math.round( opacity * 255 / 100 ).toString( 16 ).padStart( 2, '0' );
			document.documentElement.style.setProperty( '--theme-' + key, input.value + suffix );
			if ( key === 'viewport' || key === 'background' ) signals.themePreviewChanged.dispatch();

		};
		input.addEventListener( 'input', preview );
		alpha.addEventListener( 'input', preview );
		alpha.addEventListener( 'change', () => { alpha.value = Math.max( 0, Math.min( 100, Number( alpha.value ) || 0 ) ); } );

	}

	function refreshColors() {

		const selected = resolveTheme( config, window.matchMedia( '(prefers-color-scheme: dark)' ).matches );
		for ( const [ key, input ] of inputs ) {

			const value = selected.colors[ key ];
			input.value = value.slice( 0, 7 );
			alphas.get( key ).value = value.length === 9 ? Math.round( parseInt( value.slice( 7 ), 16 ) / 255 * 100 ) : 100;

		}

	}

	theme.onChange( function () {

		config.setKey( 'settings/theme', this.getValue() );
		signals.themeChanged.dispatch();
		refreshColors();

	} );
	themePanel.add( theme );
	themePanel.dom.appendChild( colors );

	const name = document.createElement( 'input' );
	name.className = 'Input theme-name';
	name.placeholder = 'Theme name';
	name.setAttribute( 'aria-label', 'Theme name' );
	const save = document.createElement( 'button' );
	save.className = 'Button';
	save.textContent = 'Save theme';
	const remove = document.createElement( 'button' );
	remove.className = 'Button';
	remove.textContent = 'Delete';
	remove.title = 'Delete selected saved theme';
	const actions = document.createElement( 'div' );
	actions.className = 'theme-actions';
	actions.append( name, save, remove );
	themePanel.dom.appendChild( actions );

	save.addEventListener( 'click', () => {

		const value = name.value.trim();
		if ( ! value ) {

			name.focus();
			return;

		}

		const current = resolveTheme( config, window.matchMedia( '(prefers-color-scheme: dark)' ).matches );
		const saved = { ...( config.getKey( 'settings/userThemes' ) || {} ) };
		Object.defineProperty( saved, value, { value: { name: value, mode: current.mode, colors: Object.fromEntries( [ ...inputs ].map( ( [ key ] ) => [ key, document.documentElement.style.getPropertyValue( '--theme-' + key ).trim() ] ) ) }, enumerable: true, configurable: true, writable: true } );
		config.setKey( 'settings/userThemes', saved, 'settings/theme', 'user:' + value );
		refreshThemes();
		signals.themeChanged.dispatch();
		name.value = '';

	} );

	remove.addEventListener( 'click', () => {

		const id = config.getKey( 'settings/theme' );
		if ( ! id?.startsWith( 'user:' ) ) return;
		const saved = { ...( config.getKey( 'settings/userThemes' ) || {} ) };
		delete saved[ id.slice( 5 ) ];
		config.setKey( 'settings/userThemes', saved, 'settings/theme', 'system' );
		refreshThemes();
		signals.themeChanged.dispatch();
		refreshColors();

	} );

	signals.themeChanged.add( () => {

		remove.disabled = ! config.getKey( 'settings/theme' )?.startsWith( 'user:' );
		if ( config.getKey( 'settings/theme' ) === 'system' ) refreshColors();

	} );
	refreshThemes();
	refreshColors();
	remove.disabled = ! config.getKey( 'settings/theme' )?.startsWith( 'user:' );
	addSection( themeLabel, themePanel, true, 'sidebar/settings/theme' );

	addSection( strings.getKey( 'sidebar/settings/shortcuts' ), new SidebarSettingsShortcuts( editor ), false, 'sidebar/settings/shortcuts' );
	addSection( strings.getKey( 'sidebar/history' ), new SidebarSettingsHistory( editor ), false, 'sidebar/history' );

	return container;

}

export { SidebarSettings };
