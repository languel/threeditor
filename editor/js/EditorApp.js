import { installNumericScrubbing } from './NumericScrubbing.js?v=mesh-operations';
import * as THREE from 'three';

import { Editor } from './Editor.js?v=trackpad-blender';
import { Help } from './help/Help.js?v=physics';
import { MidiSync } from './MidiSync.js?v=loops';
import { MidiParameters } from './MidiParameters.js?v=physics';
import { Keymap } from './Keymap.js?v=physics';
import { ModalTransform } from './ModalTransform.js?v=physics';
import { P5Preview } from './P5Preview.js';
import { applyTheme, applyUIStyle } from './Theme.js';
import { applyGlyphMode } from './Glyphs.js?v=physics';
import { applyUIConsistency } from './UIConsistency.js';
import { preventPageZoom, setScrollInput } from './WheelGestures.js?v=trackpad-blender';
import { Viewport } from './Viewport.js?v=trackpad-blender';
import { Toolbar } from './Toolbar.js?v=physics';
import { QuickFavorites } from './QuickFavorites.js?v=physics';
import { Player } from './Player.js?v=stars';
import { firstExample } from './ExampleCatalog.js?v=airensemble';
import { Sidebar } from './Sidebar.js?v=trackpad-blender';
import { Menubar } from './Menubar.js?v=physics';
import { StatusBar } from './StatusBar.js?v=physics';
import { MenuAutoHide } from './MenuAutoHide.js?v=toolbar-edge';
import { addToolPopover } from './ToolPopover.js?v=physics';
import { ContextMenu } from './ContextMenu.js?v=physics';
import { ParameterLinks } from './ParameterLinks.js?v=physics';
import { AgentAPI } from './AgentAPI.js?v=physics';
import { AddonHost } from './Addons.js?v=physics';
import { ProjectFolder } from './ProjectFolder.js?v=addons-r1';
import { Resizer } from './Resizer.js?v=statusbar';
import { PanelDock } from './PanelDock.js?v=closearea';
import { WorkspaceArea } from './WorkspaceArea.js?v=helpsplit';
import { WorkspaceEditors } from './WorkspaceEditors.js?v=physics';
import { PrimitiveAdjustment } from './modeling/PrimitiveAdjustment.js?v=adjust-panel';
import { CodePanel } from './CodePanel.js?v=physics';
import { AnimationResizer } from './AnimationResizer.js?v=no-tab-stop';
import { Animation } from './Animation.js?v=trackpad-blender';
import { installEditorConsole } from './EditorConsole.js';

import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { appAlert, appConfirm } from './AppDialog.js?v=app-dialogs-2';
import { applyPresentation } from '../../engine/player/Presentation.js';

// Focus rings belong to keyboard navigation. Browsers also show them after
// any key press on a clicked control (Shift for a shortcut, say), so the
// editor shows them only once navigation keys are used, until the next click.
function installKeyboardFocusRings() {

	const navigation = new Set( [ 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown' ] );
	document.addEventListener( 'keydown', event => {

		if ( navigation.has( event.key ) ) document.body.classList.add( 'keyboard-focus' );

	}, true );
	document.addEventListener( 'pointerdown', () => document.body.classList.remove( 'keyboard-focus' ), true );
	// Clicking a canvas (viewport, UV, image or timeline editor) ends text entry, so scene shortcuts work again.
	// Canvas handlers often preventDefault on pointerdown, which stops the browser from moving focus itself.
	document.addEventListener( 'pointerdown', event => {

		const active = document.activeElement;
		if ( ! active || ! active.matches( 'input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=button]), textarea, select, [contenteditable]:not([contenteditable=false])' ) ) return;
		if ( event.target instanceof HTMLCanvasElement || event.target.closest?.( 'svg' ) && ! event.target.closest( 'button, label' ) ) active.blur();

	}, true );

}

// #play=<url> opens a project straight into presentation, and #edit=<url>
// into the editor, for links that should show a piece rather than ask
// questions (a proposal, a review). Neither asks to replace the browser's
// saved project because neither touches it: nothing is autosaved and
// settings changes stay on the page. Play runs the add-ons' runtime halves,
// as published pages do; the editor halves ask once the editor shows.
function linkedProject( hash ) {

	const mode = hash.slice( 1, 6 );
	if ( mode !== 'play=' && mode !== 'edit=' ) return null;
	let file = hash.slice( 6 );
	if ( /^[a-z]+%3A/i.test( file ) ) file = decodeURIComponent( file );
	return { file, present: mode === 'play=' };

}

async function openLink( editor, player, { file, present }, finishStartup ) {

	try {

		const response = await fetch( file );
		if ( ! response.ok ) throw new Error( `${ response.status } ${ response.statusText }` );
		const json = await response.json();
		editor.clear();
		await editor.fromJSON( json, { addonBase: new URL( file, location.href ).href, deferTrust: true } );

	} catch ( error ) {

		finishStartup();
		appAlert( `Could not open ${ file }: ${ error.message }` );
		return;

	}
	finishStartup();
	if ( ! present ) {

		editor.addons.notify( 'Opened from a link: changes are not saved in this browser. File → Save keeps a copy.' );
		editor.addons.askPendingTrust();
		return;

	}

	// The project's own presentation: an experience waits for a click, which
	// also lets it play sound and go fullscreen.
	const presentation = applyPresentation( editor.config.getKey( 'project/presentation' ), {
		title: editor.config.getKey( 'project/title' ) || '',
		restart: () => location.reload()
	} );
	document.body.classList.add( 'presenting' ); // keep the editor out of sight behind the start button
	await presentation.started;
	player.present( false );

	editor.signals.stopPlayer.add( function leave() {

		editor.signals.stopPlayer.remove( leave );
		presentation.dispose();
		editor.addons.notify( 'Opened from a link: changes are not saved in this browser. File → Save keeps a copy.' );
		editor.addons.askPendingTrust();

	} );

}

// A first visit opens an example that plays. Later ones, and File → New, start empty.
async function openFirstExample( editor ) {

	if ( editor.config.getKey( 'settings/visited' ) ) return false;
	editor.config.setKey( 'settings/visited', true );
	try {

		await editor.exampleLibrary.load( firstExample );
		return true;

	} catch ( error ) {

		console.error( error );
		return false;

	}

}

async function startEditor( portable = null ) {

	installEditorConsole();
	installNumericScrubbing();
	installKeyboardFocusRings();

	window.URL = window.URL || window.webkitURL;
	window.BlobBuilder = window.BlobBuilder || window.WebKitBlobBuilder || window.MozBlobBuilder;

	//

	const playLink = portable ? null : linkedProject( window.location.hash );
	let isLoadingFromHash = playLink !== null;
	const editor = new Editor( portable !== null, { linked: playLink !== null } );
	if ( playLink ) editor.storage.set = editor.storage.clear = () => {}; // the browser's own project stays as it was
	editor.addons = new AddonHost( editor );
	Object.defineProperty( editor, 'plugins', { get: () => editor.addons } ); // the name before add-ons
	editor.projectFolder = new ProjectFolder( editor );
	let finishStartup;
	editor.startupReady = new Promise( resolve => { finishStartup = resolve; } );
	editor.portable = portable;
	if ( portable ) {

		portable.install( THREE );
		const project = portable.scene.project;
		const config = { ...portable.config, autosave: false,
			'project/renderer/type': project.renderer,
			'project/renderer/shadows': project.shadows,
			'project/renderer/shadowType': project.shadowType,
			'project/renderer/toneMapping': project.toneMapping,
			'project/renderer/toneMappingExposure': project.toneMappingExposure
		};
		editor.config.setKey( ...Object.entries( config ).flat() );

	}
	const systemTheme = window.matchMedia( '(prefers-color-scheme: dark)' );

	const updateTheme = () => applyTheme( editor.config, systemTheme.matches );
	editor.signals.themeChanged.add( updateTheme );
	applyUIConsistency();
	setScrollInput( () => editor.config.getKey( 'settings/scrollInput' ) );
	preventPageZoom(); // a pinch zooms the panel under it, never the whole page
	const updateUIStyle = () => { applyUIStyle( editor.config ); applyGlyphMode( editor.config ); };
	editor.signals.uiStyleChanged.add( updateUIStyle );
	updateUIStyle();
	systemTheme.addEventListener( 'change', function () {

		if ( editor.config.getKey( 'settings/theme' ) === 'system' ) editor.signals.themeChanged.dispatch();

	} );
	updateTheme();

	window.editor = editor; // Expose editor to Console
	window.THREE = THREE; // Expose THREE to APP Scripts and Console

	THREE.ObjectLoader.registerGeometry( 'TextGeometry', TextGeometry );

	editor.keymap = new Keymap( editor );
	editor.midi = new MidiSync( editor );
	editor.modalTransform = new ModalTransform( editor );
	editor.p5Preview = new P5Preview( editor );
	const viewport = new Viewport( editor );
	document.body.append( viewport.dom );
	editor.primitiveAdjustment = new PrimitiveAdjustment( editor, viewport.dom );

	const toolbar = new Toolbar( editor );
	editor.viewportToolbar.prepend( toolbar.dom );

	const player = new Player( editor );
	editor.player = player;
	document.body.appendChild( player.dom );

	const sidebar = new Sidebar( editor );
	document.body.appendChild( sidebar.dom );

	const codePanel = new CodePanel( editor );
	editor.codePanel = codePanel;

	const resizer = new Resizer( editor );
	document.body.appendChild( resizer.dom );

	const animation = new Animation( editor );
	document.body.appendChild( animation.dom );

	const animationResizer = new AnimationResizer( editor );
	document.body.appendChild( animationResizer.dom );
	editor.statusBar = new StatusBar( editor );
	document.body.appendChild( editor.statusBar.dom );
	const areas = new WorkspaceEditors( editor, sidebar, viewport.dom, animation.dom, resizer.dom, animationResizer.dom );

	const sidebarDock = new PanelDock( editor, sidebar.dom, resizer.dom, 'right', true, {
		collapseBelow: 160,
		reopen: everything => editor.splitWorkspace.reopen( everything ? undefined : 'properties' )
	} );
	editor.modeling.showSidebar = () => sidebarDock.toggle( true );
	editor.modeling.show = () => { sidebar.select( 'scene' ); sidebarDock.toggle( true ); editor.modeling.reveal(); };
	editor.assetBrowser.reveal = () => { sidebar.select( 'assets' ); sidebarDock.toggle( true ); };
	editor.assetBrowser.bindViewport( viewport.dom );
	const timelineDock = new PanelDock( editor, areas.timeline.dom, animationResizer.dom, 'bottom' );
	editor.splitWorkspace.bindDocks( { sidebar: sidebarDock, timeline: timelineDock } );
	editor.timeline.reveal = () => timelineDock.toggle( true );
	editor.signals.animationPanelChanged.add( () => editor.signals.windowResize.dispatch() );

	const menubar = new Menubar( editor, { sidebar, sidebarDock, timelineDock, toolbar: toolbar.dom } );
	document.body.appendChild( menubar.dom );
	editor.workspaceArea = new WorkspaceArea( editor, menubar.dom, areas.viewport.dom, sidebar.dom, areas.timeline.dom );
	editor.openComponentPicker = () => {

		editor.workspaceArea.reveal( sidebar.dom );
		sidebar.select( 'scene' );
		sidebarDock.toggle( true );
		editor.revealComponents();

	};
	MenuAutoHide( editor, menubar.dom );
	editor.keymap.registerMenu( menubar.dom );
	editor.contextMenu = new ContextMenu( editor, viewport.dom );
	editor.quickFavorites = new QuickFavorites( editor );
	editor.midi.parameters = MidiParameters( editor );
	editor.help = Help( editor );
	editor.parameterLinks = ParameterLinks( editor );
	addToolPopover( editor );
	window.threeditor = AgentAPI( editor );
	editor.addons.loadUser();

	//

	if ( ! portable && ! new URLSearchParams( location.search ).has( 'threecoder' ) ) {

		editor.storage.init( function () {

			editor.storage.get( async function ( state ) {

				if ( isLoadingFromHash ) return;

				if ( state !== undefined ) {

					editor.sourceFiles = new Map( state.sourceFiles );
					await editor.fromJSON( state );

				} else if ( ! await openFirstExample( editor ) ) {

					editor.signals.sceneEnvironmentChanged.dispatch( 'Default' );

				}

				const selected = editor.config.getKey( 'selected' );

				if ( selected !== undefined ) {

					editor.selectByUuid( selected );

				}

				finishStartup();

				// Auto-assign a compatible project video asset as media input for MediaPipe testing
				if ( editor.assignMediaAsset ) {

					let videoEntry = [ ...editor.sourceFiles.values() ].find( entry =>

						entry.file && ( entry.file.type.startsWith( 'video/' ) || /\.(mp4|webm|mov)$/i.test( entry.file.name ) )

					);

					// Also check project assets stored in the asset library
					if ( ! videoEntry && editor.assetBrowser?.library ) {

						const records = await editor.assetBrowser.library.all();
						const videoRecord = records.find( record =>

							record.kind === 'video' && record.file

						);
						if ( videoRecord ) videoEntry = { file: videoRecord.file };

					}

					if ( videoEntry ) {

						editor.assignMediaAsset( {

							record: { id: crypto.randomUUID(), title: videoEntry.file.name, kind: 'video' },

							file: videoEntry.file,

							texture: undefined

						} );

					}

				}

			} );

			//

			let timeout;

			function saveState() {

				if ( editor.config.getKey( 'autosave' ) === false ) {

					return;

				}

				clearTimeout( timeout );

				timeout = setTimeout( function () {

					editor.signals.savingStarted.dispatch();

					timeout = setTimeout( function () {

						if ( editor.config.getKey( 'autosave' ) !== false ) {

							editor.storage.set( { ...editor.toJSON(), sourceFiles: editor.sourceFiles } );

						}

						editor.signals.savingFinished.dispatch();

					}, 100 );

				}, 1000 );

			}

			const signals = editor.signals;

			signals.cameraResetted.add( saveState );
			signals.viewportCameraChanged.add( saveState );
			signals.cursorChanged.add( saveState );
			signals.geometryChanged.add( saveState );
			signals.objectAdded.add( saveState );
			signals.objectChanged.add( saveState );
			signals.objectRemoved.add( saveState );
			signals.materialChanged.add( saveState );
			signals.sceneBackgroundChanged.add( saveState );
			signals.sceneEnvironmentChanged.add( saveState );
			signals.sceneFogChanged.add( saveState );
			signals.sceneGraphChanged.add( saveState );
			signals.scriptChanged.add( saveState );
			signals.historyChanged.add( saveState );
			signals.assetsChanged.add( saveState );
			signals.projectLoaded.add( saveState );

		} );

	}

	//

	document.addEventListener( 'dragover', function ( event ) {

		event.preventDefault();
		event.dataTransfer.dropEffect = 'copy';

	} );

	document.addEventListener( 'drop', function ( event ) {

		event.preventDefault();

		if ( event.dataTransfer.types.includes( 'application/x-threeditor-asset' ) ) return;

		if ( event.dataTransfer.types[ 0 ] === 'text/plain' ) return; // Outliner drop

		if ( event.dataTransfer.items ) {

			// DataTransferItemList supports folders

			editor.loader.loadItemList( event.dataTransfer.items );

		} else {

			editor.loader.loadFiles( event.dataTransfer.files );

		}

	} );

	function onWindowResize() {

		editor.signals.windowResize.dispatch();

	}

	window.addEventListener( 'resize', onWindowResize );

	onWindowResize();

	//

	if ( portable ) {

		editor.sourceFiles = portable.sourceFiles;
		await editor.fromJSON( portable.scene );
		finishStartup();
		player.present( false );
		return editor;

	}

	if ( playLink ) {

		await openLink( editor, player, playLink, finishStartup );
		return editor;

	}

	const hash = window.location.hash;

	if ( hash.slice( 1, 6 ) === 'file=' ) {

		const file = hash.slice( 6 );

		if ( await appConfirm( editor.strings.getKey( 'prompt/file/open' ), { ok: 'Open', danger: true } ) ) {

			const loader = new THREE.FileLoader();
			loader.crossOrigin = '';
			loader.load( file, async function ( text ) {

				editor.clear();
				try { await editor.fromJSON( JSON.parse( text ), { addonBase: new URL( file, location.href ).href } ); } finally { finishStartup(); }

			}, undefined, () => finishStartup() );

			isLoadingFromHash = true;

		}

	}

	// @deprecated, r183

	if ( 'serviceWorker' in navigator ) {

		try {

			navigator.serviceWorker.register( 'sw.js' ).catch( console.warn );

		} catch ( error ) {

		}

	}

	return editor;

}

export { startEditor };
