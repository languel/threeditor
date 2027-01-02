import { installNumericScrubbing } from './NumericScrubbing.js';
import * as THREE from 'three';

import { Editor } from './Editor.js?v=local-lighting';
import { Keymap } from './Keymap.js?v=pencil-layout';
import { ModalTransform } from './ModalTransform.js?v=unified-sync';
import { P5Preview } from './P5Preview.js';
import { applyTheme, applyUIStyle } from './Theme.js';
import { applyGlyphMode } from './Glyphs.js?v=unified-sync';
import { applyUIConsistency } from './UIConsistency.js';
import { Viewport } from './Viewport.js?v=texture-bake';
import { Toolbar } from './Toolbar.js?v=pencil-layout';
import { Player } from './Player.js?v=timeline-keying';
import { Sidebar } from './Sidebar.js?v=texture-bake';
import { Menubar } from './Menubar.js?v=unified-sync';
import { MenuAutoHide } from './MenuAutoHide.js';
import { ContextMenu } from './ContextMenu.js?v=pencil-layout';
import { AgentAPI } from './AgentAPI.js?v=viewport-tools';
import { Resizer } from './Resizer.js';
import { PanelDock } from './PanelDock.js';
import { WorkspaceArea } from './WorkspaceArea.js';
import { PrimitiveAdjustment } from './modeling/PrimitiveAdjustment.js';
import { CodePanel } from './CodePanel.js?v=unified-sync';
import { AnimationResizer } from './AnimationResizer.js';
import { Animation } from './Animation.js?v=workspace-tabs';

import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';

async function startEditor( portable = null ) {

	installNumericScrubbing();

	window.URL = window.URL || window.webkitURL;
	window.BlobBuilder = window.BlobBuilder || window.WebKitBlobBuilder || window.MozBlobBuilder;

	//

	let isLoadingFromHash = false;
	const editor = new Editor( portable !== null );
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
	editor.modalTransform = new ModalTransform( editor );
	editor.p5Preview = new P5Preview( editor );
	const viewport = new Viewport( editor );
	document.body.append( viewport.dom, editor.editWorkspace.dock );
	editor.primitiveAdjustment = new PrimitiveAdjustment( editor, viewport.dom );

	const toolbar = new Toolbar( editor );
	editor.viewportToolbar.prepend( toolbar.dom );

	const player = new Player( editor );
	editor.player = player;
	document.body.appendChild( player.dom );

	const sidebar = new Sidebar( editor );
	document.body.appendChild( sidebar.dom );

	const codePanel = new CodePanel( editor );
	document.body.appendChild( codePanel.dom );
	editor.codePanel = codePanel;

	const resizer = new Resizer( editor );
	document.body.appendChild( resizer.dom );

	const animation = new Animation( editor );
	document.body.appendChild( animation.dom );

	const animationResizer = new AnimationResizer( editor );
	document.body.appendChild( animationResizer.dom );

	const sidebarDock = new PanelDock( editor, sidebar.dom, resizer.dom, 'right' );
	editor.modeling.show = () => { sidebar.select( 'scene' ); sidebarDock.toggle( true ); editor.modeling.reveal(); };
	editor.assetBrowser.reveal = () => { sidebar.select( 'assets' ); sidebarDock.toggle( true ); };
	editor.assetBrowser.bindViewport( viewport.dom );
	const timelineDock = new PanelDock( editor, animation.dom, animationResizer.dom, 'bottom' );
	editor.timeline.reveal = () => timelineDock.toggle( true );
	editor.signals.animationPanelChanged.add( () => editor.signals.windowResize.dispatch() );

	const menubar = new Menubar( editor, { sidebar, sidebarDock, timelineDock, toolbar: toolbar.dom } );
	document.body.appendChild( menubar.dom );
	editor.workspaceArea = new WorkspaceArea( editor, menubar.dom, viewport.dom, sidebar.dom, codePanel.dom, animation.dom );
	editor.openComponentPicker = () => {

		editor.workspaceArea.reveal( sidebar.dom );
		sidebar.select( 'scene' );
		sidebarDock.toggle( true );
		editor.revealComponents();

	};
	MenuAutoHide( editor, menubar.dom );
	editor.keymap.registerMenu( menubar.dom );
	editor.contextMenu = new ContextMenu( editor, viewport.dom );
	window.threeditor = AgentAPI( editor );

	//

	if ( ! portable && ! new URLSearchParams( location.search ).has( 'threecoder' ) ) {

		editor.storage.init( function () {

			editor.storage.get( async function ( state ) {

				if ( isLoadingFromHash ) return;

				if ( state !== undefined ) {

					editor.sourceFiles = new Map( state.sourceFiles );
					await editor.fromJSON( state );

				} else {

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

	const hash = window.location.hash;

	if ( hash.slice( 1, 6 ) === 'file=' ) {

		const file = hash.slice( 6 );

		if ( confirm( editor.strings.getKey( 'prompt/file/open' ) ) ) {

			const loader = new THREE.FileLoader();
			loader.crossOrigin = '';
			loader.load( file, async function ( text ) {

				editor.clear();
				try {

					const json = JSON.parse( text );
					await loadSiblingAssets( editor, json, new URL( file, location.href ) );
					await editor.fromJSON( json );

				} finally { finishStartup(); }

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

// microworld: when a project opens via #file=<url>, fetch the "assets/<path>"
// files its asset scripts reference from next to that JSON, so a world folder
// (scene.json + assets/) opens in the editor with its media intact.
export async function loadSiblingAssets( editor, json, fileUrl ) {

	const paths = new Set();
	for ( const scripts of Object.values( json.scripts || {} ) ) for ( const script of scripts ) {

		if ( ! script.assetBehavior ) continue;
		for ( const match of script.source.matchAll( /"assets\/([^"]+)"/g ) ) paths.add( match[ 1 ] );

	}

	await Promise.all( [ ...paths ].map( async path => {

		if ( editor.sourceFiles.has( path ) ) return;
		try {

			const response = await fetch( new URL( 'assets/' + path, fileUrl ) );
			if ( ! response.ok ) throw new Error( response.status );
			const file = new File( [ await response.blob() ], path.split( '/' ).pop() );
			editor.sourceFiles.set( path, { file, batch: [ path ] } );

		} catch ( error ) {

			console.warn( 'Could not load project asset', path, error );

		}

	} ) );

}
