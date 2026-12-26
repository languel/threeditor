import { UIPanel } from './libs/ui.js';
import * as THREE from 'three';
import { Player as EnginePlayer } from '../../engine/player/Player.js';
import { resolvePlaybackAssets } from './assets/AssetRuntime.js?v=scene-timeline';
import { scriptValues } from '../../engine/scripting/ScriptParams.js';
import { bringsTransport, mountControls } from '../../engine/player/Controls.js';
import { PlayGuides } from './PlayGuides.js';
import { SetScriptValueCommand } from './commands/SetScriptValueCommand.js';
import { mountCapture } from '../../engine/capture/CapturePanel.js';
import { timelineData } from '../../engine/animation/TimelineData.js';
import { setupRenderEnvironment } from './RenderEnvironment.js';
import { appAlert } from './AppDialog.js?v=app-dialogs-2';

function Player( editor ) {

	const signals = editor.signals;

	const container = new UIPanel();
	container.setId( 'player' );
	container.setPosition( 'absolute' );
	container.setDisplay( 'none' );

	//

	const player = new EnginePlayer( { importModule: editor.portable?.importModule, prepareScript: editor.portable?.prepareScript, streams: editor.streams } );
	editor.playback = player;
	const parameters = editor.viewportParameters;
	// Play starts clean, as its audience sees it. The overlays shortcut and button show
	// the grid and guides over it. In a split, the shortcut goes by where the pointer is.
	const guides = new PlayGuides( editor );
	const showGuides = shown => {

		player.drawOver = shown ? ( ...frame ) => guides.draw( ...frame ) : null;
		if ( ! shown ) guides.clear();
		signals.viewportOverlaysChanged.dispatch();

	};
	editor.playOverlays = {
		get active() {

			return container.dom.style.display !== 'none' && ( ! playPane || Boolean( editor.keymap.pointerTarget?.closest?.( '#player' ) ) );

		},
		get shown() { return Boolean( player.drawOver ); },
		toggle() { showGuides( ! player.drawOver ); }
	};
	let controls = null; // the control stack while a project plays
	signals.scriptChanged.add( ( script, attribute ) => {

		if ( ! player.getScene() ) return;
		if ( ( attribute === 'favoriteParams' || attribute === 'hiddenParams' ) && editor.streams.playing ) openControls();
		if ( attribute !== 'paramValues' ) return;
		for ( const [ uuid, scripts ] of Object.entries( editor.scripts ) ) {

			const index = scripts.indexOf( script );
			if ( index === -1 ) continue;
			player.setScriptParameters( uuid, index, scriptValues( script ) );
			break;

		}

	} );
	// Moving the timeline's playhead during Play hands it the clock, so add-ons,
	// scripts and simulations can be scrubbed. Timeline edits show at once and
	// can be undone; other scene edits show the next time Play starts.
	let followed;
	const follow = () => {

		if ( container.dom.style.display === 'none' || player.clock ) return;
		followed = undefined;
		editor.history.historyDisabled = false;
		player.follow( () => {

			const doc = editor.scene.userData.timeline, changed = doc !== followed;
			if ( changed ) {

				// The loaded scene can share userData with the editor's undo history, so replace it.
				player.scene.userData = { ...player.scene.userData, timeline: doc };
				followed = doc;

			}
			return { time: editor.timeline.time, playing: editor.timeline.playing, changed };

		} );

	};
	signals.timelinePlaybackStarted.add( follow );
	// Music that a script plays moves the playhead, and the timeline moves the music.
	player.onTransport = transport => {

		editor.timeline.attach( transport );
		if ( transport ) follow();

	};
	// The viewport's header lies over the top of a Play that fills the viewport.
	function placeControls() {

		const header = presenting ? undefined : document.querySelector( '.viewport-header .viewport-controls' )?.getBoundingClientRect();
		const top = header && header.bottom - container.dom.getBoundingClientRect().top;
		if ( top > 0 ) container.dom.style.setProperty( '--controls-top', top + 'px' );
		else container.dom.style.removeProperty( '--controls-top' );

	}
	// The project's starred controls, as its audience gets them. What they set
	// is set in the editor too.
	function openControls() {

		const hidden = controls ? ! controls.isOpen() : presenting;
		const folds = controls?.folds();
		controls?.dispose();
		placeControls();
		controls = mountControls( container.dom, player, editor.scripts, { hidden, folds, shortcut: false, onShow: parameters.refresh, onChange( { uuid, index, name, value, done } ) {

			const script = editor.scripts[ uuid ]?.[ index ];
			if ( ! script ) return;
			const command = new SetScriptValueCommand( editor, editor.objectByUuid( uuid ) ?? editor.camera, script, 'paramValues', { ...script.paramValues, [ name ]: value } );
			editor.execute( command );
			if ( done ) editor.history.undos.at( - 1 ).updatable = false;

		} } );
		parameters.setPlaying( controls );

	}
	// A capture project brings its own controls. Its takes go to the editor's
	// timeline, one undo step each, so they stay when Play stops.
	let closeCapture = () => {};
	function openCapture() {

		closeCapture();
		if ( ! player.scene.userData.capture ) return;
		const close = mountCapture( container.dom, player );
		const offs = [
			editor.streams.on( 'capture.play', () => player.follow( null ) ), // perform in real time, not under the playhead
			editor.streams.on( 'capture.change', ( { timeline } ) => {

				const takes = timeline.clips.filter( clip => clip.take ), old = timelineData( editor.scene ).clips.filter( clip => clip.take );
				// While someone performs live the takes only rest.
				if ( takes.length && takes.length === old.length && takes.every( clip => clip.mute ) ) return;
				if ( JSON.stringify( takes ) === JSON.stringify( old ) ) return;
				const name = takes.length > old.length ? 'Record ' + takes.at( - 1 ).name : takes.length < old.length ? 'Delete take' : 'Choose take';
				editor.timeline.edit( name, doc => {

					doc.clips = [ ...doc.clips.filter( clip => ! clip.take ), ...structuredClone( takes ) ];
					doc.duration = Math.max( doc.duration || 0, ...takes.map( clip => clip.start + clip.duration ) );

				} );

			} )
		];
		closeCapture = () => {

			closeCapture = () => {};
			for ( const off of offs ) off();
			close();

		};

	}
	// Until Play starts, such a scene can look empty. Say what brings it to life.
	const perform = document.createElement( 'button' );
	perform.type = 'button';
	perform.className = 'capture-play';
	perform.hidden = true;
	perform.addEventListener( 'click', () => signals.startPlayer.dispatch() );
	document.body.append( perform );
	const offerPlay = () => {

		const camera = Boolean( editor.scene.userData.capture );
		perform.textContent = camera && ! editor.scene.userData.capture.films ? 'Play to use your camera' : 'Play the scene';
		perform.hidden = ! camera && ! bringsTransport( editor.scripts ) || container.dom.style.display !== 'none';

	};
	for ( const name of [ 'scriptAdded', 'scriptRemoved', 'scriptChanged', 'sceneGraphChanged', 'editorCleared', 'projectLoaded', 'startPlayer', 'stopPlayer' ] ) signals[ name ].add( () => queueMicrotask( offerPlay ) );
	let environmentTarget = null;
	let playRequest = 0;
	let playPane = null;
	let disposeMediaURLs = () => {};
	signals.stopPlayer.add( () => { disposeMediaURLs(); disposeMediaURLs = () => {}; } );
	container.dom.appendChild( player.dom );
	const exit = document.createElement( 'button' ); // the way back to the editor where there is no Escape key
	if ( exit ) {

		exit.type = 'button';
		exit.className = 'presentation-exit';
		const label = editor.strings.getKey( 'sidebar/project/app/edit-scene' );
		exit.title = label + ' (Esc)';
		exit.setAttribute( 'aria-label', label );
		exit.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 9 5-9 5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5"/></svg>';
		exit.addEventListener( 'click', ( event ) => {

			// Touch has no hover. A tap on the corner reveals the button first.
			if ( event.pointerType === 'touch' && ! exit.classList.contains( 'always-visible' ) && ! exit.classList.contains( 'touch-revealed' ) ) {

				exit.classList.add( 'touch-revealed' );
				return;

			}

			signals.stopPlayer.dispatch();

		} );
		container.dom.appendChild( exit );

	}

	window.addEventListener( 'resize', function () {

		updatePane();
		placeControls();
		player.setSize( container.dom.clientWidth, container.dom.clientHeight );

	} );

	signals.windowResize.add( function () {

		updatePane();
		placeControls();
		player.setSize( container.dom.clientWidth, container.dom.clientHeight );

	} );

	function updatePane() {

		const layout = editor.viewLayout;
		const frame = playPane && layout.frames.length > 1 && layout.frames.find( frame => frame.key === playPane );
		if ( ! frame ) {

			delete container.dom.dataset.playPane;
			return;

		}
		const { left, top } = editor.renderer.domElement.getBoundingClientRect();
		const { x, y, width, height } = frame.area;
		const style = container.dom.style;
		const sizeChanged = style.getPropertyValue( '--play-width' ) !== width + 'px' || style.getPropertyValue( '--play-height' ) !== height + 'px';
		container.dom.dataset.playPane = frame.key;
		style.setProperty( '--play-x', left + x + 'px' );
		style.setProperty( '--play-y', top + y + 'px' );
		style.setProperty( '--play-width', width + 'px' );
		style.setProperty( '--play-height', height + 'px' );
		if ( sizeChanged ) player.setSize( width, height );

	}
	signals.sceneRendered.add( () => { if ( playPane ) updatePane(); } );

	signals.startPlayer.add( async function ( frameKey ) {

		const request = ++ playRequest;
		const layout = editor.viewLayout;
		const panes = layout.frames.filter( frame => layout.isViewportPane?.( frame.key ) !== false );
		const frame = ! presenting && layout.frames.length > 1 && ( panes.find( item => item.key === frameKey ) || layout.navigation || panes[ 0 ] );
		playPane = frame?.key || null;
		layout.playbackPane = playPane;
		// With no pane of its own, Play covers the viewport, so the viewport's marks have to go.
		document.body.classList.toggle( 'play-covers-viewport', ! playPane );
		updatePane();
		container.setDisplay( '' );
		showGuides( false );
		parameters.close();

		try {

			const json = editor.toJSON();
			disposeMediaURLs(); disposeMediaURLs = resolvePlaybackAssets( json, editor.sourceFiles );
			const view = frame ? {
				source: frame.source?.uuid || ( frame.director ? undefined : frame.camera.uuid ),
				camera: frame.camera.toJSON(),
				target: editor.controls.getCenter( frame.camera ).toArray()
			} : undefined;
			await player.load( json, view, path => editor.sourceFiles.get( path )?.file );
			if ( request !== playRequest ) return;

			// Match the editor's look in the player's separate renderer.
			const renderer = player.getRenderer();
			const scene = player.getScene();
			renderer.setClearColor( editor.viewportColor );
			const target = await setupRenderEnvironment( scene, renderer, json.environmentType );
			if ( request !== playRequest || renderer !== player.getRenderer() ) {

				target?.dispose();
				return;

			}
			environmentTarget = target;

			applyShading();
			player.setSize( container.dom.clientWidth, container.dom.clientHeight );
			editor.streams.playing = true;
			player.play();
			openCapture();
			openControls();

		} catch ( error ) {

			if ( request !== playRequest ) return;
			console.error( 'Could not start Play:', error );
			signals.stopPlayer.dispatch();
			appAlert( 'Could not start Play: ' + error.message );

		}

	} );

	// Z / Shift+Z (handled by the viewport controls) also change the shading while playing
	function applyShading() {

		const scene = player.getScene();
		if ( ! scene ) return;

		switch ( editor.viewportShading ) {

			case 'wireframe':
				scene.overrideMaterial = new THREE.MeshBasicMaterial( { color: 0x000000, wireframe: true } );
				break;
			case 'normals':
				scene.overrideMaterial = new THREE.MeshNormalMaterial();
				break;
			default:
				scene.overrideMaterial = null;

		}

	}

	signals.viewportShadingChanged.add( applyShading );

	function updateClearColor() {

		if ( player.getScene() ) player.setClearColor( editor.viewportColor );

	}

	signals.themeChanged.add( updateClearColor );
	signals.themePreviewChanged.add( updateClearColor );

	// Alt+Cmd+P: presentation mode (fullscreen, no editor UI)
	let presenting = false;

	function present( fullscreen = true ) {

		if ( presenting ) {

			signals.stopPlayer.dispatch();
			return;

		}

		if ( playPane ) signals.stopPlayer.dispatch();
		presenting = true;
		if ( document.activeElement ) document.activeElement.blur();
		if ( exit ) {

			exit.classList.remove( 'touch-revealed' );
			exit.classList.toggle( 'always-visible', editor.config.getKey( 'project/presentationEditVisible' ) === true );

		}
		document.body.classList.add( 'presenting' );
		controls?.show( false );
		if ( player.drawOver ) showGuides( false );
		placeControls();
		if ( fullscreen && document.fullscreenElement === null && document.documentElement.requestFullscreen ) document.documentElement.requestFullscreen().catch( function () {} );
		if ( container.dom.style.display === 'none' ) signals.startPlayer.dispatch();
		else signals.windowResize.dispatch();

	}

	document.addEventListener( 'keydown', function ( event ) {

		if ( presenting && event.key === 'Escape' && controls?.isOpen() ) {

			event.preventDefault();
			event.stopPropagation();
			controls.show( false );
			return;

		}

		if ( presenting && event.key === 'Escape' && ! document.fullscreenElement ) {

			event.preventDefault();
			signals.stopPlayer.dispatch();
			return;

		}

	}, true );

	document.addEventListener( 'fullscreenchange', function () {

		if ( presenting && ! document.fullscreenElement ) signals.stopPlayer.dispatch();
		else if ( presenting ) player.setSize( container.dom.clientWidth, container.dom.clientHeight );

	} );

	signals.stopPlayer.add( function () {

		if ( ! presenting ) return;
		presenting = false;
		document.body.classList.remove( 'presenting' );
		if ( document.fullscreenElement ) document.exitFullscreen().catch( function () {} );

	} );

	signals.stopPlayer.add( function () {

		playRequest ++;
		closeCapture();
		player.follow( null );
		document.body.classList.remove( 'play-covers-viewport' );
		playPane = editor.viewLayout.playbackPane = null;
		updatePane();
		container.setDisplay( 'none' );
		editor.streams.playing = false;
		controls?.dispose();
		controls = null;
		parameters.setPlaying( null );
		showGuides( false );

		try {

			player.stop();

		} catch ( error ) {

			console.error( 'Could not stop Play cleanly:', error );

		} finally {

			environmentTarget?.dispose();
			environmentTarget = null;
			player.dispose();

		}

	} );

	// playback is the engine Player that runs Play mode (player.engine is its Engine).
	return { dom: container.dom, present, playback: player };

}

export { Player };
