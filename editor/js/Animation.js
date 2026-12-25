import { createChannelChooser } from './animation/ChannelChooser.js';
import { MathUtils, PropertyBinding } from 'three';
import { UINumber, UIPanel } from './libs/ui.js';
import { icon } from './Glyphs.js?v=physics';
import { MultiCmdsCommand } from './commands/MultiCmdsCommand.js?v=midiparams';
import { autoKeySamples } from './animation/TimelineAutoKey.js?v=midiparams';
import { SetValueCommand } from './commands/SetValueCommand.js';
import { readWheel } from './WheelGestures.js?v=timeline-gestures-2';
import { createHeaderPopover } from './HeaderPopover.js?v=physics';
import { appPrompt } from './AppDialog.js';
import { availableTargets, authoredParam, discreteTarget, timelineBinding } from '../../engine/animation/TimelineBindings.js';
import { movieEnd, movieSequence } from './animation/MovieSequence.js?v=structure-solve';
import { clipRepeat, clipSceneTime, clipSceneTimes, clipSourceTime, clipTracks, editTimelineClip, markerCamera, putKey, targetId, timelineData, timelineEnd, timelineFrameRange } from '../../engine/animation/TimelineData.js';
import { MotionTrace } from '../../engine/animation/MotionTrace.js';
import { usesArmaturePhysics } from '../../engine/rigging/ArmaturePhysicsConfig.js';
import { registerJointTargets } from './physics/PhysicsFields.js?v=physics';
import { PhysicsTimeline } from './physics/PhysicsTimeline.js?v=physics';
import { BLEND_MODES } from '../../engine/animation/StripBlend.js';
import { addStrip, duplicateLinked, editStrip, editTrack, findStrip, makeAction, stripValues, unlinkAction } from '../../engine/animation/TimelineEdit.js';
import { bringsTransport } from '../../engine/player/Controls.js';
import { barSeconds, barTicks, beatSeconds, clampTempo, formatBars, formatSignature, lastLaunch, LAUNCH_STEPS, launchSeconds, nextLaunch, parseBars, readSignature, SIGNATURES, steerClock, timelineMeter } from '../../engine/animation/MusicTime.js';
import { chainStrips } from '../../engine/animation/StripChain.js';
import { plantStrips } from '../../engine/animation/PlantFeet.js';
import { bakeAnimation, bakeStrip } from '../../engine/animation/KeyBake.js';
import { loopStrips } from '../../engine/animation/KeyLoop.js';
import { relaxKeys, simplifyKeys, smoothKeys } from '../../engine/animation/KeyRefine.js';
import { clearFrames, nearestEuler, startEarlier, sweptFrames } from '../../engine/animation/GestureKeys.js';
import { chosenKeys, copyKeys, deleteKeys, findKeys, HANDLE_TYPES, keySpan, moveKeys, pasteKeys, raiseKeys, setHandleSlope, setKeyStyle } from '../../engine/animation/TimelineKeys.js';
import { EASING_CURVES } from '../../engine/animation/Easing.js';
import { CYCLE_MODES, MODIFIERS, setModifiers, trackValue } from '../../engine/animation/TimelineCurves.js';
import { pencilBrush } from './modeling/PencilBrush.js?v=physics';
import { createCurveEditor } from './animation/CurveEditor.js?v=key-menu';
import { animationBrushes } from './animation/CurveSculpt.js?v=key-menu';
import { buildRows, groupId } from './animation/DopeRows.js';
import { createBoxSelect, touches } from './animation/BoxSelect.js';
import { createDopeSheet, mergeSelection, selectionOf } from './animation/DopeSheet.js';
import { drawStrips } from './animation/StripView.js';
import { refreshTimelineKeyControls, watchTimelineFields } from './animation/TimelineKeyControl.js?v=physics';

import { compileExpression } from '../../engine/nodes/MathExpression.js';
import { expressionMath } from '../../engine/nodes/ValueNodes.js';
import { compileDriver, DRIVER_HELP, evaluateNumber } from '../../engine/animation/DriverExpression.js';

function moveTimelineKey( track, key, time ) {

	track.keys = track.keys.filter( other => other.time !== key.time && Math.abs( other.time - time ) >= 1e-6 );
	track.keys.push( { ...key, time } );
	track.keys.sort( ( a, b ) => a.time - b.time );

}

// A strip that plays a shared action on another rig keeps the action's own
// rig in its targets; keys made on that other rig belong to those channels.
function stripTarget( doc, clip, target ) {

	if ( target.kind !== 'bone' || ! clip.target || target.object !== clip.target ) return target;
	const authored = clipTracks( doc, clip ).find( track => track.target.kind === 'bone' )?.target.object;
	if ( ! authored || authored === clip.target ) return target;
	const { boneId, ...rest } = target;
	return { ...rest, object: authored };

}

function trackAt( doc, clip, target ) {

	if ( ! clip ) return;
	const id = targetId( stripTarget( doc, clip, target ) );
	return clipTracks( doc, clip ).find( track => targetId( track.target ) === id );

}

function removeTrack( doc, clip, track ) {

	const tracks = clipTracks( doc, clip );
	tracks.splice( tracks.indexOf( track ), 1 );

}

const targetLabel = target => target.label || ( target.bone ? target.bone + ' · ' : '' ) + target.property;

function holdsValue( target, value ) {

	return discreteTarget( target ) || typeof value === 'boolean' ||
		typeof value === 'string' && ( target.kind === 'script' || ! /^#[\da-f]{6}$/i.test( value ) );

}

function element( tag, parent, text ) {

	const node = document.createElement( tag );
	if ( text ) node.textContent = text;
	parent.appendChild( node );
	return node;

}

const SPEEDS = [ .1, .25, .5, 1, 2 ]; // of playback

function Animation( editor ) {

	const { signals } = editor;
	const compactHeight = 112; // header, track row and time ruler
	const container = new UIPanel().setId( 'animation' ).setDisplay( 'flex' );
	const panel = container.dom;
	panel.classList.add( 'scene-timeline' );
	const bar = element( 'div', panel );
	bar.className = 'scene-timeline-bar';
	const params = element( 'div', panel );
	params.className = 'scene-timeline-bar';
	// The editor type glyph at the start of the header shows and changes the view.
	const views = [ 'timeline', 'dope', 'curves', 'nla', 'drivers' ];
	// The head of the channel column lies over the ruler's left cell, as in Blender.
	const headAnchor = element( 'div', panel );
	headAnchor.className = 'scene-timeline-head-anchor';
	const head = element( 'div', headAnchor );
	head.className = 'scene-timeline-channels-head';
	const lanes = element( 'div', panel );
	lanes.className = 'scene-timeline-lanes';

	let time = 0, playing = false, recording = null, previewing = false;
	let gesture = null; // what a hand holds while the timeline plays
	let direction = 1, frameClock = 0, lastMarkerCamera, noticeTimer;
	let markerSelection = new Set();
	let view = null, viewFrame = 0; // the zoomed and panned part of the timeline; null fits it all
	let selection, channel, keyTime, draft, lastFrame;
	let strips = new Set(); // every clip selected in the Timeline and Nonlinear views; selection is the active one
	let curves; // the Curve Editor
	let copiedStrips, trackRows = []; // the Timeline view's channel rows as drawn: { entry, track, lane }
	let mode = 'timeline';
	let drawnKeys, drawnStrip;
	let keySelection = new Map(), copiedKeys, dopeRoot, dopeKey; // the selected keys, and the Dope Sheet's rows
	const drivers = element( 'div', panel );
	drivers.className = 'animation-driver-list';
	const driverStatus = element( 'output', drivers );
	driverStatus.setAttribute( 'role', 'status' );
	const armed = new Map();
	let choices = [];
	const data = () => draft || timelineData( editor.scene );
	const clip = () => data().clips.find( clip => clip.id === selection );
	const context = {
		scene: editor.scene,
		get scripts() { return editor.scripts; },
		object: uuid => editor.camera.uuid === uuid ? editor.camera : editor.objectByUuid( uuid ),
		getParam: ( uuid, index, property ) => editor.streams.getParam?.( uuid, index, property ) ?? authoredParam( editor.scripts, uuid, index, property ),
		setParam: ( ...args ) => editor.assetBrowser?.runtime?.setPreviewParam?.( ...args )
	};
	let showRecorded = () => {}; // how far the simulation is recorded, on the ruler
	registerJointTargets();
	const runtime = new PhysicsTimeline( context, {
		active: () => previewing && ! editor.streams.playing, changed: () => { if ( previewing ) pulse(); }
	} );
	const trace = new MotionTrace( runtime );
	let chainOverlap = .5, chainPlants = true;
	const refineSize = { smooth: .25, exaggerate: 1, loop: 1 }; // seconds
	let simplifyWithin = 1; // percent of how far a channel moves
	const setting = ( key, fallback ) => editor.config.getKey( 'settings/' + key ) ?? fallback;
	const markers = () => data().markers || [];
	let music = null, transportKey, resume = false; // what a playing script plays, such as music, keeps the time
	const songs = new Set(); // music that plays along with the timeline; see addMusic
	let clockRan = false, clockTempo, tickedAt = 0; // another machine's MIDI clock; see followClock
	let waiting = null; // what starts or stops on the next beat or bar; see launch
	const meter = () => ( { ...timelineMeter( data(), [ ...songs ].find( song => song.tempo ) ), ...( clockTempo && { tempo: clockTempo } ) } );
	const showsBars = () => setting( 'timelineBars', songs.size > 0 );

	function button( parent, label, action, glyph ) {

		const button = element( 'button', parent, glyph ? '' : label );
		button.type = 'button';
		button.className = 'Button';
		button.title = label;
		button.setAttribute( 'aria-label', label );
		if ( glyph ) {
			button.classList.add( 'scene-timeline-glyph-button' );
			button.innerHTML = icon( glyph );
			element( 'span', button, label ).className = 'scene-timeline-label';
		}
		button.onclick = action;
		return button;

	}

	function number( parent, label, value, change, step = '1', glyph ) {

		const wrapper = element( 'label', parent );
		wrapper.title = label;
		if ( glyph ) wrapper.innerHTML = icon( glyph );
		element( 'span', wrapper, label ).className = glyph ? 'scene-timeline-label' : '';

		const input = element( 'input', wrapper );
		input.type = 'number';
		input.setAttribute( 'aria-label', label );
		input.step = step;
		input.value = value;
		input.onchange = () => {

			if ( input.value !== '' && Number.isFinite( input.valueAsNumber ) ) change( input.valueAsNumber );
			refresh();

		};
		return input;

	}

	function stageHeight( height ) {

		document.body.style.setProperty( '--animation-height', height + 'px' );
		signals.animationPanelChanged.dispatch( height );

	}
	signals.animationPanelResized.add( stageHeight );
	stageHeight( compactHeight );

	const play = button( bar, 'Play timeline', togglePlayback, 'play' );
	const stopButton = button( bar, 'Stop timeline', () => stopOnStep(), 'stop' );
	const rec = button( bar, 'Record parameter', toggleRecord, 'record' );
	const autoKey = button( bar, 'Auto Key', () => {

		editor.config.setKey( 'settings/timelineAutoKey', ! autoKeyEnabled() );
		syncAutoKey();

	}, 'autoKey' );
	autoKey.classList.add( 'scene-timeline-autokey' );
	const autoKeyEnabled = () => !! editor.config.getKey( 'settings/timelineAutoKey' );

	function syncAutoKey() {

		autoKey.setAttribute( 'aria-pressed', String( autoKeyEnabled() ) );
		autoKey.title = autoKeyEnabled() ? 'Auto Key on · key edited properties at the playhead' : 'Auto Key off';

	}
	syncAutoKey();
	const frame = number( bar, 'Frame', 0, value => seek( clampRange( Math.max( 0, value ) / data().fps ) ), '1', 'frame' );
	frame.min = 0;
	const fps = number( bar, 'FPS', 30, value => modify( 'Set timeline frame rate', doc => doc.fps = Math.min( 120, Math.max( 1, Math.round( value ) ) ) ), '1', 'frameRate' );
	fps.min = 1;
	fps.max = 120;
	const addClipButton = button( bar, 'Add clip', () => {

		modify( 'Add parameter clip', doc => newClip( doc ) );

	}, 'add' );

	const targetSelect = element( 'select', params );
	targetSelect.setAttribute( 'aria-label', 'Timeline parameter' );
	targetSelect.hidden = true; // holds the choice that the chooser shows
	const chooser = createChannelChooser( targetSelect );
	head.append( chooser.button );
	const armButton = button( head, 'Arm parameter', () => toggleArmed( chosenTarget() ), 'add' );
	const keyButton = button( head, 'Insert keyframe', () => insertKey(), 'keyframe' );
	const foldButton = button( head, 'Hide channels', () => {

		editor.config.setKey( 'settings/timelineChannelsHidden', ! channelsHidden() );
		syncChannels();
		drawLanes();

	} );
	foldButton.classList.add( 'scene-timeline-fold' );
	const channelsHidden = () => !! editor.config.getKey( 'settings/timelineChannelsHidden' );
	function syncChannels() {

		const hidden = channelsHidden();
		panel.classList.toggle( 'channels-hidden', hidden );
		foldButton.textContent = hidden ? '›' : '‹';
		foldButton.title = hidden ? 'Show channels' : 'Hide channels';
		foldButton.setAttribute( 'aria-label', foldButton.title );
		foldButton.setAttribute( 'aria-expanded', String( ! hidden ) );

	}
	syncChannels();
	const armedList = element( 'div', params );
	armedList.className = 'scene-timeline-armed';
	const inspector = element( 'div', params );
	inspector.className = 'scene-timeline-inspector';
	const readout = element( 'output', bar );
	readout.setAttribute( 'aria-live', 'polite' );

	// Blender's timeline header: View, Marker and Playback menus, auto keying,
	// transport, snapping, then the current frame and the frame range.
	const popover = createHeaderPopover();
	const set = ( key, value ) => {

		editor.config.setKey( 'settings/' + key, value );
		refresh();

	};
	const keyTypes = [
		[ 'keyframe', 'Keyframe', 'keyTypeKeyframe' ], [ 'breakdown', 'Breakdown', 'keyTypeBreakdown' ],
		[ 'movingHold', 'Moving Hold', 'keyTypeMovingHold' ], [ 'extreme', 'Extreme', 'keyTypeExtreme' ],
		[ 'jitter', 'Jitter', 'keyTypeJitter' ], [ 'generated', 'Generated', 'keyTypeGenerated' ]
	];

	function menuButton( parent, label, build, { glyph, compact, text = ! glyph, chevron = true } = {} ) {

		const node = element( 'button', parent );
		// A menu with a compact glyph shows its name, or only the glyph in the compact interface.
		if ( compact ) node.insertAdjacentHTML( 'beforeend', icon( compact ) );
		if ( text ) element( 'span', node, label ).className = compact ? 'scene-timeline-label' : '';
		if ( compact ) node.classList.add( 'scene-timeline-compact-menu' );
		node.type = 'button';
		node.className = 'Button scene-timeline-menu';
		node.title = label;
		node.setAttribute( 'aria-label', label );
		node.setAttribute( 'aria-haspopup', 'dialog' );
		node.setAttribute( 'aria-expanded', 'false' );
		if ( glyph ) node.insertAdjacentHTML( 'afterbegin', icon( glyph ) );
		if ( chevron ) node.insertAdjacentHTML( 'beforeend', icon( 'down' ) );
		node.onclick = () => popover.open( node, build, label );
		return node;

	}

	function group( className ) {

		const node = element( 'span', bar );
		node.className = 'scene-timeline-group ' + className;
		return node;

	}

	function spacer() {

		const node = element( 'span', bar );
		node.className = 'scene-timeline-spacer';
		return node;

	}

	const shortcut = id => editor.keymap?.combo( id ) || '';
	const viewMenu = menuButton( bar, 'View', ui => {

		ui.segmented( [ [ 'frames', 'Frames' ], [ 'seconds', 'Seconds' ], [ 'bars', 'Bars' ] ],
			value => value === ( showsBars() ? 'bars' : setting( 'timelineShowSeconds', false ) ? 'seconds' : 'frames' ), showTimeAs, 'Show time as' );
		ui.check( 'Show Markers', setting( 'timelineShowMarkers', true ), value => set( 'timelineShowMarkers', value ) );
		if ( showsKeys() ) ui.check( 'Only Show Selected', setting( 'timelineOnlySelected', false ), value => set( 'timelineOnlySelected', value ) );
		ui.divider();
		ui.rows( [ [ 'all', 'Frame All', 'fit', shortcut( 'frameAll' ) ] ], null, () => { ui.close(); frameAll(); }, { menu: true } );

	}, { compact: 'preview', chevron: false } );
	const markerMenu = menuButton( bar, 'Marker', ui => {

		const locked = setting( 'timelineLockMarkers', false ), any = markers().length > 0, chosen = markerSelection.size > 0;
		ui.check( 'Lock Markers', locked, value => set( 'timelineLockMarkers', value ) );
		ui.rows( [
			[ 'previous', 'Jump to Previous Marker', 'keyPrevious', '', ! any ],
			[ 'next', 'Jump to Next Marker', 'keyNext', '', ! any ],
			[ 'preview', 'Loop Between Markers', 'loop', '', ! any ],
			[ 'bind', 'Bind Camera to Markers', 'camera', shortcut( 'markerBindCamera' ) ]
		], null, value => value === 'bind' ? bindCamera() : value === 'preview' ? previewMarkers() : jumpMarker( value === 'next' ? 1 : - 1 ), { menu: true } );
		ui.heading( 'Select' );
		ui.segmented( [ [ 'all', 'All' ], [ 'none', 'None' ], [ 'invert', 'Invert' ], [ 'before', 'Before' ], [ 'after', 'After' ] ],
			() => false, selectMarkers, 'Select markers' );
		ui.divider();
		ui.rows( [
			[ 'rename', 'Rename Marker', 'edit', shortcut( 'markerRename' ), ! chosen ],
			[ 'delete', 'Delete Marker', 'delete', shortcut( 'markerDelete' ), locked || ! chosen ],
			[ 'duplicate', 'Duplicate Marker', 'duplicate', shortcut( 'markerDuplicate' ), locked || ! chosen ],
			[ 'add', 'Add Marker', 'marker', shortcut( 'markerAdd' ) ]
		], null, value => ( { rename: renameMarker, delete: deleteMarkers, duplicate: duplicateMarkers, add: addMarker } )[ value ](), { menu: true } );

	}, { compact: 'marker', chevron: false } );
	const stripMenu = menuButton( bar, 'Strip', ui => {

		const entry = clip();
		const run = ( name, patch ) => modifyStrips( name, ( doc, id ) => editStrip( doc, id, patch ) );
		if ( entry ) {

			const values = stripValues( entry );
			ui.heading( 'Blending' );
			ui.segmented( BLEND_MODES.map( mode => [ mode, mode[ 0 ].toUpperCase() + mode.slice( 1 ) ] ), value => values.blend === value,
				blend => run( 'Set strip blending', { blend } ), 'Blending' );
			ui.heading( 'Extrapolation' );
			ui.segmented( [ [ 'nothing', 'Nothing' ], [ 'hold', 'Hold' ], [ 'holdForward', 'Hold Forward' ] ], value => values.extrapolate === value,
				extrapolate => run( 'Set strip extrapolation', { extrapolate } ), 'Extrapolation' );
			ui.heading( 'Playback' );
			ui.check( 'Reversed', values.reverse, reverse => run( 'Reverse strip', { reverse } ) );
			ui.check( 'Mirrored', values.mirror, mirror => run( 'Mirror strip', { mirror } ) );
			ui.check( 'Muted', values.mute, mute => run( 'Mute strip', { mute } ) );
			if ( values.blend === 'replace' ) {

				ui.heading( 'Place on Floor' );
				ui.number( 'Move X', Number( values.moveX.toFixed( 4 ) ), moveX => run( 'Move strip on floor', { moveX } ), { step: .1 } );
				ui.number( 'Move Z', Number( values.moveZ.toFixed( 4 ) ), moveZ => run( 'Move strip on floor', { moveZ } ), { step: .1 } );
				ui.number( 'Turn', Number( values.turn.toFixed( 2 ) ), turn => run( 'Turn strip on floor', { turn } ), { step: 5, unit: '°' } );

			}
			ui.heading( 'Sequence' );
			ui.number( 'Blend Between', chainOverlap, overlap => { chainOverlap = Math.max( 0, overlap ); }, { min: 0, step: .1, unit: 's' } );
			ui.check( 'Plant Feet', chainPlants, plant => { chainPlants = plant; } );
			ui.divider();

		}
		ui.rows( [
			[ 'duplicate', 'Duplicate', 'duplicate', shortcut( 'markerDuplicate' ), ! entry ],
			[ 'linked', 'Duplicate Linked', 'link', shortcut( 'stripDuplicateLinked' ), ! entry ],
			[ 'chain', 'Place End to End', 'jumpEnd', '', strips.size < 2 ],
			[ 'plant', 'Plant Feet', 'groundPlane', '', ! entry ],
			[ 'single', 'Make Single User', 'edit', '', ! entry?.action ],
			[ 'action', 'Store as Action', 'save', '', ! entry?.tracks?.length ],
			[ 'bake', 'Bake to Keys', 'keyframe', '', ! capturedStrips().length ],
			[ 'split', 'Split at Playhead', 'splitTool', shortcut( 'stripSplit' ), ! entry ],
			[ 'delete', 'Delete', 'delete', shortcut( 'markerDelete' ), ! entry ]
		], null, value => ( {
			duplicate: () => duplicateStrips( false ), linked: () => duplicateStrips( true ), split: splitStrips, delete: deleteStrips, bake: bakeStrips, chain: placeEndToEnd, plant: plantFeetOfStrips,
			single: () => modifyStrips( 'Make single user', ( doc, id ) => unlinkAction( doc, id ) ),
			action: () => modify( 'Store as action', doc => makeAction( doc, entry.id, MathUtils.generateUUID() ) )
		} )[ value ](), { menu: true } );

	}, { compact: 'film', chevron: false } );
	const addStripMenu = menuButton( bar, 'Add Strip', ui => {

		const { actions, captured } = stripSources();
		if ( ! actions.length && ! captured.length ) return ui.heading( 'No actions or captured motion yet' );
		if ( actions.length ) {

			ui.heading( 'Actions' );
			ui.rows( actions.map( action => [ action, action.name, 'keyframe' ] ), null, addSource, { menu: true } );

		}
		if ( captured.length ) {

			ui.heading( 'Captured Motion' );
			ui.rows( captured.map( source => [ source, ( source.object.name || source.object.type ) + ' · ' + ( source.clip.name || 'Animation' ), 'film' ] ), null, addSource, { menu: true } );

		}

	}, { compact: 'add', chevron: false } );
	const keyMenu = menuButton( bar, 'Key', ui => {

		const none = ! keySelection.size;
		ui.rows( [
			[ 'copy', 'Copy', 'copy', shortcut( 'keysCopy' ), none ],
			[ 'paste', 'Paste at Playhead', 'paste', shortcut( 'keysPaste' ), ! copiedKeys ],
			[ 'duplicate', 'Duplicate', 'duplicate', shortcut( 'markerDuplicate' ), none ],
			[ 'delete', 'Delete', 'delete', shortcut( 'markerDelete' ), none ],
			[ 'bake', 'Bake Strip to Keys', 'keyframe', '', ! capturedStrips().length ]
		], null, value => ( { copy: copySelectedKeys, paste: pasteCopiedKeys, duplicate: duplicateKeys, delete: deleteSelectedKeys, bake: bakeStrips } )[ value ](), { menu: true } );
		if ( targetKeys().length ) {

			ui.heading( none ? 'Refine All Keys' : 'Refine Selected Keys' );
			ui.segmented( refinements.slice( 0, 2 ), () => false, refineKeys, 'Refine' );
			ui.segmented( refinements.slice( 2 ), () => false, refineKeys, 'Refine' );
			ui.number( 'Smooth Over', refineSize.smooth, size => { refineSize.smooth = Math.max( .01, size ); }, { min: .01, step: .05, unit: 's' } );
			ui.number( 'Exaggerate Over', refineSize.exaggerate, size => { refineSize.exaggerate = Math.max( .01, size ); }, { min: .01, step: .1, unit: 's' } );
			ui.number( 'Simplify Within', simplifyWithin, size => { simplifyWithin = Math.max( .01, size ); }, { min: .01, step: .5, unit: '%' } );
			ui.heading( 'Loop Seamlessly' );
			ui.rows( loops.map( ( [ id, label ] ) => [ id, label, 'loop' ] ), null, loopClips, { menu: true } );
			ui.number( 'Blend Over', refineSize.loop, size => { refineSize.loop = Math.max( .01, size ); }, { min: .01, step: .1, unit: 's' } );

		}
		if ( none ) return;
		ui.heading( 'Interpolation' );
		const style = ( name, setting ) => value => editKeys( name, ( doc, keys ) => setKeyStyle( doc, keys, { [ setting ]: value } ) );
		const titled = value => value[ 0 ].toUpperCase() + value.slice( 1 );
		ui.segmented( [ [ 'linear', 'Linear' ], [ 'ease', 'Ease' ], [ 'bezier', 'Bézier' ], [ 'hold', 'Hold' ] ], () => false, style( 'Set keyframe interpolation', 'interpolation' ), 'Interpolation' );
		ui.heading( 'Easing' );
		for ( let i = 0; i < EASING_CURVES.length; i += 5 ) ui.segmented( EASING_CURVES.slice( i, i + 5 ).map( name => [ name, titled( name ) ] ), () => false, style( 'Set keyframe easing', 'interpolation' ), 'Easing' );
		ui.segmented( [ [ 'in', 'Ease In' ], [ 'out', 'Ease Out' ], [ 'inOut', 'In & Out' ] ], () => false, style( 'Set keyframe easing', 'easing' ), 'Easing direction' );
		ui.heading( 'Bézier Handles' );
		ui.segmented( HANDLE_TYPES.map( name => [ name, titled( name ) ] ), () => false, style( 'Set keyframe handles', 'handles' ), 'Bézier handles' );
		ui.heading( 'Type' );
		ui.rows( keyTypes, () => false, type => editKeys( 'Set keyframe type', ( doc, keys ) => setKeyStyle( doc, keys, { type } ) ) );
		ui.divider();
		ui.number( 'Scale from Playhead', 1, scale => editKeys( 'Scale keyframes', ( doc, keys ) => moveKeys( doc, keys, { scale, pivot: time, snap: true } ) ), { min: 0, step: .1 } );

	}, { compact: 'keyMenu', chevron: false } );
	// Modifiers act on every channel shown in the Curve Editor.
	const modifierMenu = menuButton( bar, 'Modifiers', ui => {

		const rows = curves.shown;
		if ( ! rows.length ) return ui.heading( 'Choose a channel first' );
		const current = rows[ 0 ].track.modifiers ?? [];
		const update = change => modify( 'Edit curve modifiers', doc => {

			for ( const row of rows ) {

				const list = structuredClone( row.track.modifiers ?? [] );
				setModifiers( doc, row.clip.id, row.channel, change( list ) );

			}

		} );
		const patch = ( type, values ) => update( list => list.map( item => item.type === type ? { ...item, ...values } : item ) );
		for ( const [ type, label ] of [ [ 'cycles', 'Cycles' ], [ 'noise', 'Noise' ], [ 'stepped', 'Stepped' ] ] ) {

			const own = current.find( item => item.type === type );
			ui.check( label, own, on => update( list => [ ...list.filter( item => item.type !== type ), ...( on ? [ { type, ...MODIFIERS[ type ] } ] : [] ) ] ) );
			if ( ! own ) continue;
			if ( type === 'cycles' ) {

				ui.segmented( CYCLE_MODES.map( mode => [ mode, mode[ 0 ].toUpperCase() + mode.slice( 1 ) ] ), mode => own.mode === mode, mode => patch( type, { mode } ), 'Cycle mode' );
				ui.check( 'Before First Key', own.before, before => patch( type, { before } ) );
				ui.check( 'After Last Key', own.after, after => patch( type, { after } ) );

			} else if ( type === 'noise' ) {

				ui.number( 'Strength', own.strength, strength => patch( type, { strength } ), { step: .1 } );
				ui.number( 'Size', own.size, size => patch( type, { size: Math.max( .01, size ) } ), { min: .01, step: .1, unit: 's' } );
				ui.number( 'Seed', own.seed, seed => patch( type, { seed: Math.round( seed ) } ) );

			} else ui.number( 'Hold', Math.round( own.step * data().fps ), frames => patch( type, { step: Math.max( 1, frames ) / data().fps } ), { min: 1, unit: 'frames' } );

		}

	}, { compact: 'curveModifiers', chevron: false } );
	// The scene's sculpt brush and Pencil, on animation curves. Turning one on or off in the scene, or picking
	// another brush there, does the same here. This view can also use it alone. Their settings are the scene's.
	let brushOn = false, penOn = false, curveBrush = 'grab', sceneBrush = '';
	const brushSettings = () => editor.modeling;
	const sculpting = group( 'scene-timeline-pair' );
	const sculptToggle = button( sculpting, 'Sculpt brush', () => {

		useBrush( brushOn ? '' : curveBrush );
		sculptToggle.blur(); // Shift+Space opens the tool menu next

	}, 'sculptTool' );
	sculptToggle.classList.add( 'scene-timeline-brush' );
	menuButton( sculpting, 'Sculpt brush settings', ui => {

		const model = brushSettings();
		ui.rows( animationBrushes, id => brushOn && curveBrush === id, useBrush );
		ui.number( 'Radius', model.brushRadius, radius => setBrush( 'brushRadius', radius ), { min: 5, max: 250, unit: 'px' } );
		ui.number( 'Strength', model.brushStrength, strength => setBrush( 'brushStrength', strength ), { min: .01, max: 1, step: .05 } );

	}, { glyph: 'down', chevron: false } );
	const penToggle = button( sculpting, 'Pencil', () => {

		useBrush( penOn ? '' : 'pencil' );
		penToggle.blur();

	}, 'freehandDraw' );
	penToggle.classList.add( 'scene-timeline-brush' );
	menuButton( sculpting, 'Pencil settings', ui => {

		const pen = pencilBrush( editor ), set = ( key, value ) => {

			pen[ key ] = value;
			editor.viewTools.refreshPencil();

		};
		ui.check( 'Stabilize', pen.stabilize, on => set( 'stabilize', on ) );
		ui.number( 'Smoothing', pen.smoothing, value => set( 'smoothing', value ), { min: 0, max: 1, step: .05 } );
		ui.number( 'Simplify', pen.simplify, value => set( 'simplify', value ), { min: 0, max: 40, unit: 'px' } );

	}, { glyph: 'down', chevron: false } );

	function setBrush( key, value ) {

		brushSettings()[ key ] = value;
		editor.viewTools.refreshWorkspace();
		editor.updateToolProperties?.( true );
		syncBrush();

	}

	// No id goes back to selecting keys.
	function useBrush( id ) {

		const model = brushSettings();
		penOn = id === 'pencil';
		brushOn = !! id && ! penOn;
		if ( brushOn ) {

			curveBrush = id;
			if ( model.isSculpting && model.sculptBrushes.some( ( [ brush ] ) => brush === id ) ) {

				model.setBrush( id );
				editor.updateToolProperties?.( true );

			}

		}
		syncBrush();

	}

	function syncBrush() {

		const model = brushSettings(), scene = editor.viewTools?.mode === 'pencil' ? 'pencil' : model?.isSculpting ? model.brush : '';
		if ( scene !== sceneBrush ) {

			sceneBrush = scene;
			penOn = scene === 'pencil';
			brushOn = !! scene && ! penOn;
			if ( animationBrushes.some( ( [ id ] ) => id === scene ) ) curveBrush = scene;
			else if ( scene === 'relax' ) curveBrush = 'smooth';

		}
		sculptToggle.setAttribute( 'aria-pressed', String( brushOn ) );
		const [ , label ] = animationBrushes.find( ( [ id ] ) => id === curveBrush );
		sculptToggle.title = `Sculpt brush · ${ label } · Shift smooths, ${ /Mac/.test( navigator.platform ) ? '⌘' : 'Ctrl' } does the opposite`;
		penToggle.setAttribute( 'aria-pressed', String( penOn ) );
		penToggle.title = 'Pencil · Draw over a curve to replace that stretch · B holds the curve';
		curves?.drawBrush();
		if ( mode === 'curves' ) curves?.draw();

	}

	const keyFilter = element( 'input', bar );
	keyFilter.type = 'search';
	keyFilter.placeholder = 'Filter channels';
	keyFilter.setAttribute( 'aria-label', 'Filter channels' );
	keyFilter.oninput = () => drawLanes();
	const playbackMenu = menuButton( bar, 'Playback', ui => {

		ui.heading( 'Speed' );
		ui.segmented( SPEEDS.map( value => [ value, value + '×' ] ), value => speed() === value, setSpeed, 'Playback speed' );
		ui.number( 'Speed', speed(), setSpeed, { min: .1, max: 4, step: .05, unit: '×' } );
		ui.heading( 'Sync' );
		ui.segmented( [ [ 'every', 'Play Every Frame' ], [ 'drop', 'Frame Dropping' ] ],
			value => setting( 'timelineSync', 'drop' ) === value, value => set( 'timelineSync', value ), 'Sync' );
		ui.check( 'Limit to Frame Range', setting( 'timelineLimitRange', false ), value => set( 'timelineLimitRange', value ) );
		ui.heading( 'Loop' );
		ui.segmented( [ [ 'infinite', 'Infinite' ], [ 'pingpong', 'Ping-Pong' ], [ 'once', 'Once' ] ],
			value => setting( 'timelineLoop', 'infinite' ) === value, value => set( 'timelineLoop', value ), 'Loop' );
		ui.check( 'Loop Region', Boolean( data().usePreview ), toggleLoop );
		ui.buttons( [ [ 'Set Loop Start', () => setLoopEdge( 'start' ) ], [ 'Set Loop End', () => setLoopEdge( 'end' ) ] ] );
		ui.buttons( [ [ 'Loop Selection', loopSelection ], [ 'Clear Loop', clearLoop, ! data().previewRange ] ] );
		ui.divider();
		ui.buttons( [ [ 'Set Start Frame', () => setRange( 'start', frameNow() ) ], [ 'Set End Frame', () => setRange( 'end', frameNow() ) ] ] );

	}, { compact: 'playback' } );
	const speedLabel = element( 'span', playbackMenu );
	speedLabel.className = 'scene-timeline-speed';
	playbackMenu.append( playbackMenu.querySelector( 'svg:last-of-type' ) ); // the arrow stays last

	const keying = group( 'scene-timeline-pair' );
	keying.append( autoKey );
	menuButton( keying, 'Keyframing', ui => {

		ui.heading( 'Keying Set' );
		if ( armed.size ) ui.rows( [ ...armed ].map( ( [ id, target ] ) => [ id, targetName( target ), 'keyframe' ] ),
			() => true, id => { armed.delete( id ); refresh(); } );
		const chosen = chosenTarget();
		ui.buttons( [ [ 'Add Parameter', () => toggleArmed( chosen ), ! chosen || armed.has( targetId( chosen ) ) ],
			[ 'Clear', () => { armed.clear(); refresh(); }, ! armed.size ] ] );
		ui.heading( 'New Keyframes' );
		ui.rows( keyTypes, value => setting( 'timelineKeyType', 'keyframe' ) === value, value => set( 'timelineKeyType', value ) );
		ui.heading( 'Auto Keying' );
		ui.segmented( [ [ 'add', 'Add & Replace' ], [ 'replace', 'Replace' ] ],
			value => setting( 'timelineAutoKeyMode', 'add' ) === value, value => set( 'timelineAutoKeyMode', value ), 'Auto keying mode' );
		ui.check( 'Only Active Keying Set', setting( 'timelineOnlyKeyingSet', false ), value => set( 'timelineOnlyKeyingSet', value ) );

	}, { glyph: 'keyframe' } );

	const transport = group( 'scene-timeline-transport' );
	button( transport, 'Jump to Endpoint', () => jumpEndpoint( false ), 'jumpStart' );
	button( transport, 'Step Back', () => stepFrame( - 1 ), 'frameBack' );
	button( transport, 'Jump to Previous Keyframe', () => jumpKeyframe( - 1 ), 'keyPrevious' );
	const reverse = button( transport, 'Play Reverse', () => togglePlayback( - 1 ), 'playReverse' );
	transport.append( play );
	play.onclick = () => togglePlayback( 1 );
	button( transport, 'Jump to Next Keyframe', () => jumpKeyframe( 1 ), 'keyNext' );
	button( transport, 'Step Forward', () => stepFrame( 1 ), 'frameForward' );
	button( transport, 'Jump to End', () => jumpEndpoint( true ), 'jumpEnd' );
	menuButton( transport, 'Frame Navigation', ui => {

		ui.check( 'Wrap Timeline Navigation', setting( 'timelineWrap', false ), value => set( 'timelineWrap', value ) );
		ui.heading( 'Jump Unit' );
		ui.segmented( [ [ 'frame', 'Frame' ], [ 'second', 'Second' ], [ 'beat', 'Beat' ], [ 'bar', 'Bar' ] ],
			value => setting( 'timelineJumpUnit', 'frame' ) === value, value => set( 'timelineJumpUnit', value ), 'Jump unit' );
		ui.number( 'Delta', setting( 'timelineJumpDelta', 1 ), value => set( 'timelineJumpDelta', value ), { min: .001, step: 1 } );

	}, { glyph: 'down', chevron: false } );

	const snapping = group( 'scene-timeline-pair' );
	const snapToggle = button( snapping, 'Snap', () => set( 'timelineSnap', ! setting( 'timelineSnap', true ) ), 'timelineSnap' );
	menuButton( snapping, 'Snapping', ui => {

		ui.number( 'Snap Distance', setting( 'timelineSnapDistance', 20 ), value => set( 'timelineSnapDistance', value ), { min: 1, max: 200, unit: 'px' } );
		ui.heading( 'Snap Target' );
		const targets = setting( 'timelineSnapTargets', [ 'frames' ] );
		ui.rows( [ [ 'frames', 'Frames' ], [ 'seconds', 'Seconds' ], [ 'beats', 'Beats' ], [ 'bars', 'Bars' ], [ 'markers', 'Markers' ], [ 'keyframes', 'Keyframes' ], [ 'strips', 'Clips' ] ],
			value => targets.includes( value ),
			value => set( 'timelineSnapTargets', targets.includes( value ) ? targets.filter( item => item !== value ) : [ ...targets, value ] ) );

	}, { glyph: 'down', chevron: false } );

	// Tempo and meter. The position in bars and the tempo show with the bars ruler.
	const musical = group( 'scene-timeline-music' );
	const barsToggle = button( musical, 'Bars and Beats', () => showTimeAs( showsBars() ? 'frames' : 'bars' ), 'metronome' );
	const position = element( 'input', musical );
	position.type = 'text';
	position.className = 'scene-timeline-position';
	position.title = 'Position: bar.beat.quarter of a beat';
	position.setAttribute( 'aria-label', 'Position in bars and beats' );
	position.onfocus = () => position.select();
	position.onchange = () => {

		const at = parseBars( position.value, meter() );
		position.blur();
		if ( at === undefined ) notice( 'Write a position as bar.beat, such as 3.2' );
		else seek( clampRange( at ) );
		refreshTransport();

	};
	const tempo = number( musical, 'Tempo', 120, value => setMeter( { tempo: value } ), 'any', 'tempo' );
	tempo.min = 20;
	tempo.max = 400;
	tempo.parentElement.title = 'Tempo, in beats a minute';
	const musicMenu = menuButton( musical, 'Tempo and Meter', ui => {

		const song = [ ...songs ].find( item => item.tempo ), doc = data();
		ui.heading( 'Meter' );
		ui.segmented( SIGNATURES.map( value => [ value, value ] ), value => value === formatSignature( meter().signature ), signature => setMeter( { signature } ), 'Time signature' );
		if ( song ) {

			ui.divider();
			ui.check( 'Follow the Song’s Tempo', doc.tempo === undefined && doc.signature === undefined,
				follows => setMeter( follows ? { tempo: undefined, signature: undefined } : { tempo: meter().tempo } ) );

		}

		ui.heading( 'Start and Stop on the Next' );
		ui.segmented( LAUNCH_STEPS, value => value === setting( 'timelineLaunch', 'off' ), setLaunch, 'Start and stop on the next' );
		ui.heading( 'MIDI Clock' );
		const { midi } = editor;
		if ( ! midi.available ) return ui.note( 'This browser has no MIDI. Chrome, Edge and Firefox do.' );
		if ( ! midi.connected ) return ui.buttons( [ [ 'Connect MIDI…', () => midi.connect().then( () => ui.redraw(), error => notice( error.message ) ) ] ] );
		for ( const [ kind, key, label, none ] of [ [ 'input', 'follow', 'Follow Clock', 'No MIDI input is connected' ], [ 'output', 'send', 'Send Clock', 'No MIDI output is connected' ] ] ) {

			const ports = midi.ports( kind );
			ui.check( label, midi.settings[ key ], on => {

				if ( on && ! midi.device[ kind ] && ports.length === 1 ) midi.choose( kind, ports[ 0 ].id );
				midi.set( { [ key ]: on } );

			} );
			if ( ! midi.settings[ key ] ) continue;
			if ( ! ports.length ) ui.note( none );
			ui.rows( ports.map( port => [ port.id, port.name || port.id, '' ] ), id => midi.device[ kind ]?.id === id, id => midi.choose( kind, id ) );
			if ( key === 'follow' ) ui.number( 'Offset', midi.settings.offset, offset => midi.set( { offset } ), { min: - 500, max: 500, unit: 'ms' } );

		}

	}, { glyph: 'down', chevron: false } );
	const launchToggle = button( musical, 'Start and Stop on the Beat', () => setLaunch( setting( 'timelineLaunch', 'off' ) === 'off' ? setting( 'timelineLaunchStep', 'bar' ) : 'off' ), 'launchStep' );

	function setLaunch( step ) {

		if ( step !== 'off' ) editor.config.setKey( 'settings/timelineLaunchStep', step );
		waiting = null;
		set( 'timelineLaunch', step );
		refreshTransport();

	}

	function showTimeAs( unit ) {

		editor.config.setKey( 'settings/timelineShowSeconds', unit === 'seconds' );
		set( 'timelineBars', unit === 'bars' );

	}

	// tempo or signature undefined leaves it to the song that plays.
	function setMeter( patch ) {

		modify( 'tempo' in patch ? 'Set tempo' : 'Set time signature', doc => {

			for ( const [ key, value ] of Object.entries( patch ) ) {

				if ( value === undefined ) delete doc[ key ];
				else doc[ key ] = key === 'tempo' ? clampTempo( value ) : readSignature( value );

			}

		} );

	}

	const range = group( 'scene-timeline-range' );
	const previewToggle = button( range, 'Loop Region', toggleLoop, 'loopRegion' );
	const startField = number( range, 'Start', 0, value => setRange( 'start', value ), '1', 'rangeStart' );
	const endField = number( range, 'End', 0, value => setRange( 'end', value ), '1', 'rangeEnd' );
	const status = element( 'output', bar );
	status.className = 'scene-timeline-status';
	status.setAttribute( 'aria-live', 'polite' );
	bar.append( viewMenu, markerMenu, addStripMenu, stripMenu, keyMenu, modifierMenu, sculpting, keyFilter, playbackMenu, spacer(), keying, transport, stopButton, rec, snapping, spacer(),
		musical, frame.parentElement, range, fps.parentElement, addClipButton, readout, status );

	function notice( text ) {

		status.textContent = text;
		clearTimeout( noticeTimer );
		noticeTimer = setTimeout( () => { if ( status.textContent === text ) status.textContent = ''; }, 2500 );

	}

	function targetName( target ) {

		const object = context.object( target.object );
		return ( object?.name || object?.type || 'Missing object' ) + ' · ' + targetLabel( target );

	}

	// Frames: the scene range, or the loop region while it is on. The document
	// calls the region its preview range, as Blender does.
	function rangeFrames( doc = data() ) {

		if ( doc.usePreview && doc.previewRange ) return doc.previewRange;
		const { start } = timelineFrameRange( doc );
		const end = Number.isFinite( doc.frameEnd ) ? doc.frameEnd : Math.ceil( playbackEnd() * doc.fps - 1e-6 );
		return { start, end: Math.max( start, end ) };

	}

	// Seconds that playback runs between.
	function playBounds() {

		const doc = data(), frames = rangeFrames( doc );
		const end = doc.usePreview || Number.isFinite( doc.frameEnd ) ? frames.end / doc.fps : playbackEnd();
		return { start: Math.min( frames.start / doc.fps, end ), end };

	}

	function clampRange( at ) {

		if ( ! setting( 'timelineLimitRange', false ) ) return at;
		const { start, end } = playBounds();
		return MathUtils.clamp( at, start, Math.max( start, end ) );

	}

	const frameNow = () => Math.round( time * data().fps );

	function setRange( edge, value ) {

		const at = Math.max( 0, Math.round( value ) );
		modify( edge === 'start' ? 'Set start frame' : 'Set end frame', doc => {

			const current = { ...rangeFrames( doc ) };
			current[ edge ] = at;
			if ( current.end < current.start ) current[ edge === 'start' ? 'end' : 'start' ] = at;
			if ( doc.usePreview ) doc.previewRange = current;
			else {

				doc.frameStart = current.start;
				if ( edge === 'end' || Number.isFinite( doc.frameEnd ) || current.end !== rangeFrames( doc ).end ) doc.frameEnd = current.end;

			}

		} );

	}

	// The part that playback goes round, in frames. On a beat it can end between two.
	function setLoop( region ) {

		if ( recording || gesture ) return;
		modify( region ? 'Set loop' : 'Clear loop', doc => {

			doc.usePreview = Boolean( region );
			if ( region ) doc.previewRange = region;
			else delete doc.previewRange;

		} );
		if ( region && setting( 'timelineLoop', 'infinite' ) === 'once' ) set( 'timelineLoop', 'infinite' );

	}

	const clearLoop = () => { if ( data().previewRange ) setLoop(); };

	function toggleLoop() {

		const { usePreview, previewRange } = data();
		if ( ! usePreview ) return setLoop( previewRange ?? { ...rangeFrames() } );
		modify( 'Turn loop off', doc => { doc.usePreview = false; } );

	}

	// Mark where the loop starts or ends at the playhead, also while it plays.
	// An edge that passes the other one takes the loop along.
	function setLoopEdge( edge ) {

		const doc = data(), scene = rangeFrames( { ...doc, usePreview: false } ), current = doc.previewRange ?? scene;
		const at = loopFrame( time ), length = Math.max( 1, current.end - current.start );
		if ( edge === 'start' ) setLoop( { start: at, end: current.end > at ? current.end : at + length } );
		else if ( at <= 0 ) notice( 'Move the playhead to where the loop ends' );
		else setLoop( { start: current.start < at ? current.start : Math.max( 0, at - length ), end: at } );

	}

	// Loops fall on the beats of the ruler, or else on whole frames.
	function loopFrame( at, free = false ) {

		const { fps } = data(), { start, span } = viewWindow();
		const step = showsBars() && ! free ? barTicks( start, start + span, meter() ).step : 0;
		return Number( ( step ? Math.max( 0, Math.round( at / step ) * step ) * fps : Math.max( 0, Math.round( at * fps ) ) ).toFixed( 4 ) );

	}

	// Loop what is selected: markers, else keyframes, else clips.
	function loopSelection() {

		const { fps } = data(), frames = markers().filter( marker => markerSelection.has( marker.id ) ).map( marker => marker.frame );
		let start = Math.min( ...frames ), end = Math.max( ...frames );
		if ( frames.length < 2 ) {

			const span = keySelection.size ? keySpan( data(), [ ...keySelection.values() ] ) : undefined;
			const chosen = data().clips.filter( entry => strips.has( entry.id ) );
			start = ( span ? span.start : Math.min( ...chosen.map( entry => entry.start ) ) ) * fps;
			end = ( span ? span.end : Math.max( ...chosen.map( entry => entry.start + entry.duration ) ) ) * fps;

		}
		if ( ! ( end - start >= 1 - 1e-6 ) ) return notice( 'Select two markers, some keyframes or a clip to loop' );
		setLoop( { start: Number( start.toFixed( 4 ) ), end: Number( end.toFixed( 4 ) ) } );

	}

	// Fit the loop in the view, or the frame range when there is none.
	function frameLoop() {

		const { start, end } = data().previewRange ?? rangeFrames(), { fps } = data(), span = Math.max( end - start, 1 ) / fps;
		setViewWindow( { start: start / fps - span * .05, span: span * 1.1 } );

	}

	function openLoopMenu( position ) {

		if ( recording ) return;
		const { usePreview, previewRange } = data();
		editor.contextMenu.show( 'Loop', [
			{ label: usePreview ? 'Turn Loop Off' : 'Turn Loop On', run: toggleLoop },
			{ label: 'Set Loop Start', run: () => setLoopEdge( 'start' ) },
			{ label: 'Set Loop End', run: () => setLoopEdge( 'end' ) },
			{ label: 'Loop Selection', run: loopSelection },
			{ label: 'Loop Between Markers', disabled: markers().length < 1, run: previewMarkers },
			{ label: 'Loop Start to End', run: () => setLoop( { ...rangeFrames( { ...data(), usePreview: false } ) } ) },
			{ label: 'Start and End to the Loop', disabled: ! previewRange, run: () => modify( 'Set frame range', doc => { doc.frameStart = Math.floor( previewRange.start ); doc.frameEnd = Math.ceil( previewRange.end ); } ) },
			{ label: 'Clear Loop', disabled: ! previewRange, run: clearLoop },
			{ label: 'Frame Loop', section: 'View', run: frameLoop },
			{ label: 'Frame All', section: 'View', run: frameAll }
		], position );

	}

	// How fast the timeline runs. What is performed at half speed plays back at
	// full speed. A MIDI clock and the music of a script keep a pace of their own.
	const speed = () => MathUtils.clamp( Number( setting( 'timelineSpeed', 1 ) ) || 1, .1, 4 );
	const setSpeed = value => set( 'timelineSpeed', MathUtils.clamp( value, .1, 4 ) );
	const pace = () => clockRan ? 1 : speed();
	const stepSpeed = sign => setSpeed( ( sign > 0 ? SPEEDS.find( value => value > speed() + 1e-6 ) : SPEEDS.findLast( value => value < speed() - 1e-6 ) ) ?? speed() );

	function stepFrame( sign ) {

		const delta = Number( setting( 'timelineJumpDelta', 1 ) ) || 1;
		const unit = { second: 1, beat: beatSeconds( meter() ), bar: barSeconds( meter() ) }[ setting( 'timelineJumpUnit', 'frame' ) ] ?? 1 / data().fps;
		let at = time + sign * delta * unit;
		const { start, end } = playBounds();
		if ( setting( 'timelineWrap', false ) && end > start ) {

			if ( at > end + 1e-6 ) at = start;
			else if ( at < start - 1e-6 ) at = end;

		}
		seek( clampRange( Math.max( 0, at ) ) );

	}

	function jumpEndpoint( toEnd ) {

		const { start, end } = playBounds();
		seek( toEnd ? end : start );

	}

	// Back to the start without stopping what plays.
	function rewind() {

		if ( isPlaying() ) return launch( 'rewind', rewindNow );
		waiting = null;
		jumpEndpoint( false );

	}

	function rewindNow() {

		if ( music?.playing ) return music.seek( playBounds().start );
		const wasPlaying = playing, towards = direction;
		jumpEndpoint( false );
		if ( wasPlaying ) togglePlayback( towards );

	}

	function jumpKeyframe( sign ) {

		const selected = new Set( editor.selector.selection.map( object => object.uuid ) );
		const times = [];
		for ( const entry of data().clips ) for ( const track of clipTracks( data(), entry ) ) {

			if ( selected.size && ! selected.has( track.target.object ) && ! selected.has( track.target.boneId ) ) continue;
			for ( const key of track.keys ) times.push( ...clipSceneTimes( entry, key.time ) );

		}
		const gap = .5 / data().fps;
		const next = sign > 0 ? Math.min( ...times.filter( at => at > time + gap ) ) : Math.max( ...times.filter( at => at < time - gap ) );
		if ( Number.isFinite( next ) ) seek( next );
		else notice( 'No more keyframes to jump to' );

	}

	// Markers: Blender's named frames, optionally bound to a camera.
	function selectMarkers( mode ) {

		const frame = frameNow();
		const all = markers();
		markerSelection = new Set( all.filter( marker => mode === 'all' || mode === 'invert' && ! markerSelection.has( marker.id ) ||
			mode === 'before' && marker.frame <= frame || mode === 'after' && marker.frame >= frame ).map( marker => marker.id ) );
		drawLanes();

	}

	function addMarker() {

		const frame = frameNow(), id = MathUtils.generateUUID();
		markerSelection = new Set( [ id ] );
		modify( 'Add marker', doc => { doc.markers = [ ...( doc.markers || [] ), { id, frame, name: 'F_' + String( frame ).padStart( 2, '0' ) } ]; } );

	}

	function deleteMarkers() {

		if ( ! markerSelection.size || setting( 'timelineLockMarkers', false ) ) return;
		const chosen = markerSelection;
		markerSelection = new Set();
		modify( chosen.size === 1 ? 'Delete marker' : 'Delete markers', doc => { doc.markers = ( doc.markers || [] ).filter( marker => ! chosen.has( marker.id ) ); } );

	}

	function duplicateMarkers() {

		const chosen = markers().filter( marker => markerSelection.has( marker.id ) );
		if ( ! chosen.length || setting( 'timelineLockMarkers', false ) ) return;
		// The copies land at the playhead, one frame on if that is where they are.
		const offset = frameNow() - Math.min( ...chosen.map( marker => marker.frame ) ) || 1;
		const copies = chosen.map( marker => ( { ...marker, id: MathUtils.generateUUID(), frame: Math.max( 0, marker.frame + offset ) } ) );
		markerSelection = new Set( copies.map( marker => marker.id ) );
		modify( 'Duplicate markers', doc => { doc.markers = [ ...( doc.markers || [] ), ...copies ]; } );

	}

	async function renameMarker() {

		const marker = markers().findLast( item => markerSelection.has( item.id ) );
		if ( ! marker ) return;
		const name = await appPrompt( 'Marker name', marker.name, { title: 'Rename Marker' } );
		if ( name == null || name === marker.name ) return;
		modify( 'Rename marker', doc => { doc.markers = doc.markers.map( item => item.id === marker.id ? { ...item, name } : item ); } );

	}

	function jumpMarker( sign ) {

		const frame = frameNow();
		const frames = markers().map( marker => marker.frame );
		const next = sign > 0 ? Math.min( ...frames.filter( at => at > frame ) ) : Math.max( ...frames.filter( at => at < frame ) );
		if ( Number.isFinite( next ) ) seek( next / data().fps );
		else notice( 'No more markers to jump to' );

	}

	function bindCamera() {

		const camera = editor.selected?.isCamera && editor.selected !== editor.camera ? editor.selected : null;
		if ( ! camera ) return notice( 'Select a camera to bind to the marker' );
		const frame = frameNow();
		modify( 'Bind camera to markers', doc => {

			const list = [ ...( doc.markers || [] ) ];
			const at = list.findIndex( marker => marker.frame === frame );
			if ( at >= 0 ) list[ at ] = { ...list[ at ], camera: camera.uuid };
			else list.push( { id: MathUtils.generateUUID(), frame, name: camera.name || 'F_' + String( frame ).padStart( 2, '0' ), camera: camera.uuid } );
			doc.markers = list;

		} );

	}

	// During preview, the viewport cuts to the camera bound to the current marker.
	function applyMarkerCamera() {

		const uuid = previewing ? markerCamera( data(), time ) : undefined;
		if ( uuid === lastMarkerCamera ) return;
		const previous = editor.mainCameraSource;
		lastMarkerCamera = editor.markerCamera = uuid;
		const next = editor.mainCameraSource;
		if ( next === previous ) return;
		if ( editor.viewportCamera === previous && previous !== editor.camera ) editor.setViewportCamera( next.uuid );
		else signals.viewportCameraChanged.dispatch();

	}

	// Dragged times snap to elements within the snap distance, else to increments.
	function snapDrag( value, end, width, exclude ) {

		if ( ! setting( 'timelineSnap', true ) ) return Math.max( 0, value );
		const targets = new Set( setting( 'timelineSnapTargets', [ 'frames' ] ) );
		const fps = data().fps;
		let best, distance = Number( setting( 'timelineSnapDistance', 20 ) ) / Math.max( 1, width ) * end;
		const consider = at => {

			const gap = Math.abs( at - value );
			if ( gap <= distance ) {

				best = at;
				distance = gap;

			}

		};
		for ( const [ name, size ] of [ [ 'beats', beatSeconds( meter() ) ], [ 'bars', barSeconds( meter() ) ] ] ) if ( targets.has( name ) ) consider( Math.round( value / size ) * size );
		if ( targets.has( 'markers' ) ) for ( const marker of markers() ) if ( marker !== exclude ) consider( marker.frame / fps );
		for ( const entry of data().clips ) {

			if ( targets.has( 'strips' ) && entry !== exclude ) {

				consider( entry.start );
				consider( entry.start + entry.duration );

			}
			if ( targets.has( 'keyframes' ) ) for ( const track of clipTracks( data(), entry ) ) for ( const key of track.keys ) if ( key !== exclude ) for ( const at of clipSceneTimes( entry, key.time ) ) consider( at );

		}
		if ( best !== undefined ) return Math.max( 0, best );
		if ( targets.has( 'frames' ) ) return snapTime( value );
		if ( targets.has( 'seconds' ) ) return Math.max( 0, Math.round( value ) );
		return Math.max( 0, value );

	}

	function syncHeader() {

		const doc = data(), frames = rangeFrames( doc ), bars = showsBars();
		barsToggle.setAttribute( 'aria-pressed', String( bars ) );
		position.hidden = tempo.parentElement.hidden = musicMenu.hidden = ! bars;
		const launchName = LAUNCH_STEPS.find( ( [ value ] ) => value === setting( 'timelineLaunch', 'off' ) )?.[ 1 ] ?? 'Off', launches = launchName !== 'Off';
		launchToggle.hidden = ! bars && ! launches;
		launchToggle.setAttribute( 'aria-pressed', String( launches ) );
		launchToggle.title = launches ? 'Starts and stops on the next ' + launchName.toLowerCase() : 'Start and Stop on the Beat';
		if ( document.activeElement !== tempo ) tempo.value = Number( meter().tempo.toFixed( 2 ) );
		tempo.classList.toggle( 'followed', Boolean( clockTempo ) || doc.tempo === undefined );
		tempo.disabled = Boolean( clockTempo );
		tempo.parentElement.title = clockTempo ? 'Tempo of the MIDI clock' : 'Tempo, in beats a minute';
		for ( const [ field, value ] of [ [ startField, frames.start ], [ endField, frames.end ] ] ) if ( document.activeElement !== field ) field.value = Number( value.toFixed( 1 ) );
		previewToggle.setAttribute( 'aria-pressed', String( Boolean( doc.usePreview ) ) );
		range.classList.toggle( 'preview', Boolean( doc.usePreview ) );
		startField.parentElement.title = doc.usePreview ? 'Loop start' : 'Start frame';
		endField.parentElement.title = doc.usePreview ? 'Loop end' : 'End frame';
		snapToggle.setAttribute( 'aria-pressed', String( setting( 'timelineSnap', true ) ) );
		speedLabel.textContent = speed() === 1 ? '' : Number( speed().toFixed( 2 ) ) + '×';
		playbackMenu.title = 'Playback' + ( speed() === 1 ? '' : ' · ' + speedLabel.textContent );
		popover.redraw();

	}

	function newClip( doc, animation ) {

		const id = MathUtils.generateUUID();
		selectClip( id );
		const entry = {
			id, name: animation?.name || 'Clip ' + ( doc.clips.length + 1 ), start: snapTime( time ),
			duration: Math.max( 1 / doc.fps, animation?.duration ?? 3 ), tracks: []
		};
		if ( animation ) entry.animation = { object: animation.object, clip: animation.uuid };
		doc.clips.push( entry );
		return entry;

	}

	function selectClip( id ) {

		selection = id;
		strips = new Set( id ? [ id ] : [] );
		if ( id ) markerSelection = new Set();
		channel = keyTime = undefined;
		if ( mode === 'timeline' ) keySelection = new Map();

	}

	// The Timeline view selects either keys or clips. A key's clip stays open, as do the other selected ones.
	function chooseKey( strip, id, at ) {

		markerSelection = new Set();
		selection = strip;
		strips.add( strip );
		channel = id;
		keyTime = at;
		keySelection = selectionOf( [ { strip, channel: id, times: new Set( [ at ] ) } ] );

	}

	function chooseStrips( ids ) {

		selectClip( ids.includes( selection ) ? selection : ids.at( - 1 ) );
		strips = new Set( ids );
		refresh();

	}

	// Shift adds or takes away one clip, and Ctrl or Cmd takes it away.
	function chooseStrip( id, event ) {

		const remove = event.ctrlKey || event.metaKey;
		if ( ! event.shiftKey && ! remove ) return chooseStrips( [ id ] );
		const others = [ ...strips ].filter( item => item !== id );
		chooseStrips( remove || strips.has( id ) ? others : [ ...others, id ] );

	}

	// Keeps the inspector's key and the selected keys in step, and forgets keys that are gone.
	function syncKeys() {

		if ( mode !== 'timeline' ) return;
		if ( selection && channel !== undefined && keyTime !== undefined ) {

			if ( ! keySelection.get( groupId( selection, channel ) )?.times.has( keyTime ) ) chooseKey( selection, channel, keyTime );
			return;

		}
		const chosen = chosenKeys( data(), [ ...keySelection.values() ] ), count = chosen.reduce( ( sum, { keys } ) => sum + keys.size, 0 );
		if ( ! count ) keySelection = new Map();
		else if ( count === 1 ) chooseKey( chosen[ 0 ].clip.id, chosen[ 0 ].channel, [ ...chosen[ 0 ].keys ][ 0 ].time );

	}

	// The keys on the Timeline view's channel rows, narrowed to a box.
	function keysInRows( box ) {

		const { start, span } = viewWindow(), groups = [];
		for ( const { entry, track, lane } of trackRows ) {

			const rect = box && lane.getBoundingClientRect();
			if ( box && ( rect.top > box.bottom || rect.bottom < box.top ) ) continue;
			const from = box ? start + ( box.left - 4 - rect.left ) / rect.width * span : - Infinity;
			const to = box ? start + ( box.right + 4 - rect.left ) / rect.width * span : Infinity;
			const times = track.keys.map( key => key.time ).filter( time => clipSceneTimes( entry, time ).some( at => at >= from && at <= to ) );
			if ( times.length ) groups.push( { strip: entry.id, channel: targetId( track.target ), times: new Set( times ) } );

		}
		return selectionOf( groups );

	}

	// A box from a channel row takes keys. One from elsewhere takes clips, or else keys.
	const boxSelect = createBoxSelect( lanes, {
		ready: () => ! recording && ( mode === 'timeline' || mode === 'nla' ),
		select: ( box, how, row ) => {

			const inKeys = row?.classList.contains( 'scene-timeline-track' );
			markerSelection = new Set();
			const inside = box && ! inKeys ? [ ...lanes.querySelectorAll( '[data-strip]' ) ].filter( item => touches( box, item.getBoundingClientRect() ) ).map( item => item.dataset.strip ) : [];
			const keys = box && mode === 'timeline' && ! inside.length ? keysInRows( box ) : new Map();
			if ( inKeys || keys.size ) return selectKeys( keys, how );
			const kept = [ ...strips ].filter( id => ! inside.includes( id ) );
			chooseStrips( how === 'set' ? inside : how === 'add' ? [ ...kept, ...inside ] : kept );

		}
	} );

	// Edits every selected strip as one undo step.
	function modifyStrips( name, change ) {

		const chosen = [ ...strips ];
		if ( ! chosen.length || recording ) return;
		modify( name, doc => { for ( const id of chosen ) if ( doc.clips.some( clip => clip.id === id ) ) change( doc, id ); } );

	}

	function placeEndToEnd() {

		if ( recording ) return;
		const doc = structuredClone( data() );
		try {

			if ( ! chainStrips( doc, [ ...strips ], runtime, { overlap: chainOverlap } ).length ) return notice( 'Select two or more strips of the same figure' );

		} catch ( error ) {

			return notice( error.message );

		}
		let slide;
		// Figures without two legs just chain.
		if ( chainPlants ) try { slide = plantSelected( doc ); } catch { /* */ }
		commit( doc, 'Place strips end to end' );
		refresh();
		if ( slide ) notice( slide );

	}

	function plantSelected( doc ) {

		const planted = plantStrips( doc, [ ...strips ].filter( id => doc.clips.some( clip => clip.id === id ) ), runtime, MathUtils.generateUUID );
		if ( ! planted.length ) throw new Error( 'Select strips that move a figure' );
		const total = when => planted.reduce( ( sum, { slide } ) => sum + slide[ when ], 0 ).toFixed( 2 );
		return `Feet slide ${ total( 'after' ) } instead of ${ total( 'before' ) }`;

	}

	function plantFeetOfStrips() {

		if ( recording ) return;
		const doc = structuredClone( data() );
		let slide;
		try {

			slide = plantSelected( doc );

		} catch ( error ) {

			return notice( error.message );

		}
		commit( doc, 'Plant feet' );
		refresh();
		notice( slide );

	}

	function duplicateStrips( linked ) {

		const copies = [], chosen = data().clips.filter( clip => strips.has( clip.id ) );
		// The copies keep their spacing and follow the last selected strip.
		const by = Math.max( ...chosen.map( clip => clip.start + clip.duration ) ) - Math.min( ...chosen.map( clip => clip.start ) );
		modifyStrips( linked ? 'Duplicate linked strips' : 'Duplicate strips', ( doc, id ) => {

			const clip = findStrip( doc, id ), copy = MathUtils.generateUUID(), start = clip.start + by;
			if ( linked && ! clip.animation ) duplicateLinked( doc, id, { id: copy, actionId: MathUtils.generateUUID(), start } );
			else doc.clips.push( { ...structuredClone( clip ), id: copy, start } );
			copies.push( copy );

		} );
		if ( ! copies.length ) return;
		selectClip( copies.at( - 1 ) );
		strips = new Set( copies );
		refresh();

	}

	function copySelectedStrips() {

		const chosen = data().clips.filter( clip => strips.has( clip.id ) );
		if ( chosen.length ) copiedStrips = structuredClone( chosen );

	}

	function pasteCopiedStrips() {

		if ( recording ) return;
		const by = snapTime( time ) - Math.min( ...copiedStrips.map( clip => clip.start ) );
		const copies = copiedStrips.map( clip => ( { ...structuredClone( clip ), id: MathUtils.generateUUID(), start: clip.start + by } ) );
		modify( copies.length > 1 ? 'Paste clips' : 'Paste clip', doc => { doc.clips.push( ...copies ); } );
		chooseStrips( copies.map( clip => clip.id ) );

	}

	// The selection moves together and stops where its first strip reaches zero.
	function moveStrips( id, by, layers = 0 ) {

		if ( ! strips.has( id ) ) selectClip( id );
		if ( ! by && ! layers ) return refresh();
		const shift = Math.max( by, - Math.min( ...data().clips.filter( clip => strips.has( clip.id ) ).map( clip => clip.start ) ) );
		modifyStrips( 'Move timeline clip', ( doc, item ) => {

			const clip = findStrip( doc, item );
			editStrip( doc, item, { start: clip.start + shift, layer: ( clip.layer ?? 0 ) + layers } );

		} );

	}

	function splitStrips() {

		const at = snapTime( time );
		const inside = data().clips.filter( clip => strips.has( clip.id ) && at > clip.start + 1e-6 && at < clip.start + clip.duration - 1e-6 );
		if ( ! inside.length ) return notice( 'Place the playhead inside a selected strip' );
		modify( 'Split strips', doc => {

			for ( const { id } of inside ) {

				const clip = findStrip( doc, id );
				doc.clips.splice( doc.clips.indexOf( clip ) + 1, 0, editTimelineClip( clip, 'split', at, MathUtils.generateUUID(), doc.fps ) );

			}

		} );

	}

	function deleteStrips() {

		const chosen = strips;
		if ( ! chosen.size || recording ) return;
		selectClip();
		modify( chosen.size > 1 ? 'Delete strips' : 'Delete timeline clip', doc => { doc.clips = doc.clips.filter( clip => ! chosen.has( clip.id ) ); } );

	}

	function toggleMute() {

		const mute = data().clips.some( clip => strips.has( clip.id ) && ! clip.mute );
		modifyStrips( mute ? 'Mute strips' : 'Unmute strips', ( doc, id ) => editStrip( doc, id, { mute } ) );

	}

	// Actions and captured clips that can be placed as strips.
	// Dope Sheet: edits to every selected key as one undo step.
	const showsKeys = () => mode === 'dope' || mode === 'curves';
	const actsOnKeys = () => showsKeys() || mode === 'timeline' && keySelection.size > 0; // or else on clips

	function selectKeys( groups, how, row ) {

		if ( row?.clip && selection !== row.clip.id ) selectClip( row.clip.id );
		keySelection = mergeSelection( keySelection, groups, how );
		channel = keyTime = undefined;
		if ( keySelection.size ) markerSelection = new Set();
		refresh();

	}

	function editKeys( name, change ) {

		if ( ! keySelection.size || recording ) return;
		channel = keyTime = undefined;
		modify( name, doc => {

			const keys = [ ...keySelection.values() ];
			keySelection = selectionOf( change( doc, keys ) ?? keys );

		} );
		refresh();

	}

	// Operations work on the selected keys, or with none selected on every key of the selected clips.
	const refinements = [ [ 'smooth', 'Smooth' ], [ 'relax', 'Relax' ], [ 'simplify', 'Simplify' ], [ 'exaggerate', 'Exaggerate' ] ];
	const loops = [ [ 'end', 'End Meets Start' ], [ 'start', 'Start Meets End' ], [ 'middle', 'Meet in the Middle' ], [ 'mirror', 'Back and Forth' ] ];
	const keyedClips = () => data().clips.filter( entry => ( strips.has( entry.id ) || ! strips.size && entry.id === selection ) && clipTracks( data(), entry ).length );
	const targetKeys = () => keySelection.size ? [ ...keySelection.values() ] : findKeys( data(), { strips: keyedClips().map( entry => entry.id ) } );
	const countKeys = groups => groups.reduce( ( sum, { times } ) => sum + times.size, 0 );
	const keyCount = count => count + ( count === 1 ? ' key' : ' keys' );

	function refineKeys( how, groups = targetKeys() ) {

		if ( ! groups.length || recording ) return;
		const label = refinements.find( ( [ id ] ) => id === how )[ 1 ], count = countKeys( groups );
		let left;
		modify( label + ' keyframes', doc => {

			if ( how === 'simplify' ) left = countKeys( simplifyKeys( doc, groups, { round: true, distance: simplifyWithin / 100, angle: simplifyWithin } ) ); // the selection stays whole, so that undo gives it back
			else if ( how === 'relax' ) relaxKeys( doc, groups );
			else smoothKeys( doc, groups, how === 'smooth' ? { amount: .5, size: refineSize.smooth } : { amount: - .25, size: refineSize.exaggerate } );

		} );
		notice( label + ': ' + keyCount( count ) + ( left === undefined ? '' : ' to ' + left ) );

	}

	// Loops close whole clips: with one channel left out, the clip would still jump.
	function loopClips( how, ids = keySelection.size ? [ ...new Set( [ ...keySelection.values() ].map( group => group.strip ) ) ] : keyedClips().map( entry => entry.id ) ) {

		if ( ! ids.length || recording ) return;
		const doc = structuredClone( data() );
		try {

			const count = loopStrips( doc, ids, { mode: how, blend: refineSize.loop } );
			if ( ! count ) return notice( 'A loop needs two keys on a channel' );
			// Where every key of a channel was selected, the ones a loop adds are too.
			const keysOf = ( doc, { strip, channel } ) => clipTracks( doc, findStrip( doc, strip ) ).find( track => targetId( track.target ) === channel )?.keys ?? [];
			const kept = [ ...keySelection.values() ].map( group => group.times.size === keysOf( data(), group ).length ? { ...group, times: new Set( keysOf( doc, group ).map( key => key.time ) ) } : group );
			commit( doc, 'Loop seamlessly' );
			keySelection = selectionOf( kept );
			refresh();
			notice( 'Loop: ' + count + ( count === 1 ? ' channel' : ' channels' ) );

		} catch ( error ) {

			notice( error.message );

		}

	}

	// The right-click menu of keys and clips, here and on a motion curve in the
	// scene. curve names the channel under the pointer: its keys are what the
	// operations use unless some of them are selected.
	function openKeyMenu( position, curve, more = [] ) {

		if ( recording ) return;
		const own = curve && ! keySelection.has( groupId( curve.strip, curve.channel ) );
		const groups = own ? findKeys( data(), { strips: [ curve.strip ], channels: [ curve.channel ] } ) : targetKeys(), some = ! own && keySelection.size > 0;
		const ids = own ? [ curve.strip ] : undefined, count = countKeys( groups ), none = ! count;
		const names = keyedClips().map( entry => entry.name ), title = some ? keyCount( count ) + ' selected' : none ? 'Timeline' : 'All ' + keyCount( count ) + ( own ? '' : ' of ' + ( names.length === 1 ? names[ 0 ] : names.length + ' clips' ) );
		const style = ( label, setting, value ) => ( { label, run: () => modify( 'Set keyframe ' + setting, doc => { setKeyStyle( doc, groups, { [ setting ]: value } ); } ) } );
		const actions = none ? [] : [
			...refinements.map( ( [ id, label ] ) => ( { label, run: () => refineKeys( id, groups ) } ) ),
			{ label: 'Loop Seamlessly', children: loops.map( ( [ id, label ] ) => ( { label, run: () => loopClips( id, ids ) } ) ) },
			{ label: 'Interpolation', children: [ [ 'linear', 'Linear' ], [ 'ease', 'Ease' ], [ 'bezier', 'Bézier' ], [ 'hold', 'Hold' ] ].map( ( [ value, label ] ) => style( label, 'interpolation', value ) ) },
			{ label: 'Bézier Handles', children: HANDLE_TYPES.map( value => style( value[ 0 ].toUpperCase() + value.slice( 1 ), 'handles', value ) ) }
		];
		if ( some ) actions.push( ...[ [ 'Copy Keys', copySelectedKeys ], [ 'Duplicate Keys', duplicateKeys ], [ 'Delete Keys', deleteSelectedKeys ] ].map( ( [ label, run ] ) => ( { label, run, section: 'Edit' } ) ) );
		else if ( ! curve && ! showsKeys() && strips.size ) actions.push( ...[ [ 'Copy Clip', copySelectedStrips ], [ 'Duplicate Clip', () => duplicateStrips( false ) ], [ 'Split at Playhead', splitStrips ], [ 'Delete Clip', deleteStrips ] ].map( ( [ label, run ] ) => ( { label, run, section: 'Clip' } ) ) );
		if ( capturedStrips().length && ! curve ) actions.push( { label: 'Bake Strip to Keys', section: 'Clip', run: bakeStrips } );
		if ( copiedStrips && ! showsKeys() ) actions.push( { label: 'Paste Clip at Playhead', section: 'Edit', run: pasteCopiedStrips } );
		else if ( copiedKeys ) actions.push( { label: 'Paste Keys at Playhead', section: 'Edit', run: pasteCopiedKeys } );
		if ( own ) actions.push( { label: 'Select All Keys', section: 'Select', run: () => selectKeys( selectionOf( groups ), 'set' ) } );
		else if ( ! curve ) actions.push( { label: 'Select All', section: 'Select', run: () => selectAllIn( 'all' ) }, { label: 'Select None', section: 'Select', run: () => selectAllIn( 'none' ) } );
		editor.contextMenu.show( title, [ ...actions, ...more ], position );

	}

	lanes.addEventListener( 'contextmenu', event => {

		if ( event.target.closest( 'input, select, textarea' ) || mode === 'drivers' ) return;
		event.preventDefault();
		event.stopPropagation();
		if ( event.target.closest( '.scene-timeline-ruler' ) ) return openLoopMenu( { x: event.clientX, y: event.clientY } );
		// As in the outliner, a clip that isn't selected becomes the selection first.
		const id = event.target.closest( '[data-strip]' )?.dataset.strip;
		if ( id && ! recording && ! strips.has( id ) ) chooseStrips( [ id ] );
		openKeyMenu( { x: event.clientX, y: event.clientY } );

	} );

	function deleteSelectedKeys() {

		editKeys( 'Delete keyframes', deleteKeys );

	}

	function copySelectedKeys() {

		copiedKeys = copyKeys( data(), [ ...keySelection.values() ] ) ?? copiedKeys;
		copiedStrips = undefined;

	}

	function pasteCopiedKeys() {

		if ( ! copiedKeys || recording ) return;
		const doc = structuredClone( data() ), pasted = pasteKeys( doc, copiedKeys, snapTime( time ) );
		if ( ! pasted.length ) return notice( 'Place the playhead inside the strips the keys came from' );
		channel = keyTime = undefined;
		keySelection = selectionOf( pasted );
		commit( doc, 'Paste keyframes' );
		refresh();

	}

	function duplicateKeys() {

		const step = 1 / data().fps, span = keySpan( data(), [ ...keySelection.values() ] );
		// The copies land at the playhead, one frame on if that is where they are.
		const at = span && Math.abs( snapTime( time ) - span.start ) < step / 2 ? span.start + step : snapTime( time );
		editKeys( 'Duplicate keyframes', ( doc, keys ) => {

			const pasted = pasteKeys( doc, copyKeys( doc, keys ), at );
			return pasted.length ? pasted : keys;

		} );

	}

	const capturedStrips = () => data().clips.filter( clip => clip.animation && strips.has( clip.id ) );
	const captureOf = ( { animation } ) => context.object( animation.object )?.animations.find( item => item.uuid === animation.clip );

	function bakeStrips() {

		const chosen = capturedStrips(), sources = Map.groupBy( chosen, ( { animation } ) => animation.object + animation.clip );
		if ( ! chosen.length || recording ) return;
		let skipped = 0, keys = 0;
		try {

			modify( chosen.length === 1 ? 'Bake strip to keys' : 'Bake strips to keys', doc => {

				for ( const clips of sources.values() ) {

					const animation = captureOf( clips[ 0 ] );
					if ( ! animation ) throw new Error( 'The captured motion is missing.' );
					const baked = bakeAnimation( context.object( clips[ 0 ].animation.object ), animation );
					skipped += baked.skipped.length;
					keys += baked.tracks.reduce( ( sum, track ) => sum + track.keys.length, 0 );
					// Strips that played one capture go on sharing its keys.
					const action = clips.length > 1 && { id: MathUtils.generateUUID(), name: animation.name || clips[ 0 ].name, tracks: baked.tracks };
					if ( action ) doc.actions = [ ...( doc.actions ?? [] ), action ];
					for ( const { id } of clips ) {

						const strip = bakeStrip( doc, id, baked.tracks );
						if ( action ) Object.assign( strip, { action: action.id, tracks: [] } );

					}

				}

			} );
			notice( keys + ' keys' + ( skipped ? ', ' + skipped + ' channels left out' : '' ) );

		} catch ( error ) {

			notice( error.message );

		}

	}

	// Names a track for the Dope Sheet's rows. objects maps uuids to scene objects.
	function describeTrack( objects, entry, track ) {

		let object, bone, property;
		if ( track.target ) {

			object = track.target.bone && entry.target || track.target.object;
			bone = track.target.bone;
			property = bone ? track.target.property : targetLabel( track.target );

		} else {

			const parsed = PropertyBinding.parseTrackName( track.name ), source = objects.get( entry.animation.object );
			const node = objects.get( parsed.nodeName ) ?? ( source && PropertyBinding.findNode( source, parsed.nodeName ) );
			object = node && ! node.isBone && node !== source ? node.uuid : entry.target || entry.animation.object;
			bone = node?.isBone ? node.name : undefined;
			property = [ parsed.objectName, parsed.propertyName, parsed.propertyIndex ].filter( part => part !== undefined ).join( ' ' );

		}
		const found = objects.get( object ) ?? context.object( object );
		return { object, objectName: found?.name || found?.type || 'Missing object', bone, property };

	}

	function dopeRows() {

		const doc = data(), only = setting( 'timelineOnlySelected', false ) ? new Set() : undefined;
		// A selected bone shows its rig's channels.
		if ( only ) for ( let object of editor.selector.selection ) for ( ; object; object = object.parent ) only.add( object.uuid );
		const key = JSON.stringify( [ keyFilter.value, only && [ ...only ] ] );
		if ( dopeRoot?.doc !== doc || dopeKey !== key ) {

			const objects = new Map();
			editor.scene.traverse( object => objects.set( object.uuid, object ) );
			dopeRoot = buildRows( doc, { describe: ( entry, track ) => describeTrack( objects, entry, track ), capture: captureOf, filter: keyFilter.value, only } );
			dopeRoot.doc = doc;
			dopeKey = key;

		}
		return dopeRoot;

	}

	function activateKey( group, at ) {

		selectClip( group.strip );
		channel = group.channel;
		keyTime = [ ...group.times ][ 0 ];
		seek( at );
		refresh();

	}

	const dope = createDopeSheet( lanes, {
		select: selectKeys, snap: snapDrag, notice, busy: () => !! recording,
		// A pressed key also becomes the one the inspector edits, and moves the playhead to it.
		activate: ( group, at ) => activateKey( group, at ),
		move: edit => editKeys( edit.scale === undefined ? 'Move keyframes' : 'Stretch keyframes', ( doc, keys ) => moveKeys( doc, keys, { ...edit, snap: edit.scale !== undefined } ) )
	} );

	curves = createCurveEditor( lanes, {
		brush: () => brushOn && { tool: curveBrush, radius: brushSettings().brushRadius, strength: brushSettings().brushStrength },
		pencil: () => penOn && pencilBrush( editor ),
		sculpt: ( name, edits ) => editor.timeline.setKeys( name, edits ),
		hovering: point => editor.motionCurves?.mark( point ), previewing: tracks => editor.motionCurves?.follow( tracks ),
		select: ( groups, how, row ) => {

			selectKeys( groups, how, row );
			return keySelection;

		},
		snap: snapDrag, notice, busy: () => !! recording,
		activate: ( group, at ) => activateKey( group, at ),
		edit: ( name, change ) => {

			editKeys( name, change );
			return keySelection;

		},
		move: ( doc, keys, { offset, by }, partsOf ) => {

			if ( by ) raiseKeys( doc, keys, by, partsOf );
			return offset ? moveKeys( doc, keys, { offset } ) : keys;

		},
		turn: ( doc, row, at, side, slope, part ) => {

			const track = clipTracks( doc, findStrip( doc, row.clip.id ) ).find( track => targetId( track.target ) === row.channel );
			setHandleSlope( track, track.keys.find( key => key.time === at ), side, slope, part );

		},
		insert: ( row, at ) => modify( 'Insert keyframe', doc => {

			const strip = findStrip( doc, row.clip.id ), source = clipSourceTime( strip, snapTime( at ) );
			const track = clipTracks( doc, strip ).find( track => targetId( track.target ) === row.channel );
			const before = track.keys.findLast( key => key.time <= source ) ?? track.keys[ 0 ];
			// The curve without its modifiers, which still apply on top.
			putKey( track, source, trackValue( { ...track, modifiers: undefined }, source ), before.interpolation );
			const key = track.keys.find( key => Math.abs( key.time - source ) < 1e-6 );
			if ( key.interpolation === 'bezier' && ! key.handles && key.inTangent === undefined ) key.handles = 'auto';
			keySelection = selectionOf( [ { strip: strip.id, channel: row.channel, times: new Set( [ key.time ] ) } ] );

		} )
	} );
	// The wheel zooms and pans time, as in the other views. Alt+wheel zooms values, and a swipe pans both.
	curves.dom.addEventListener( 'wheel', event => {

		if ( event.target.closest( '.curve-editor-channels' ) ) return event.stopPropagation();
		const gesture = readWheel( event );
		if ( event.altKey ) curves.zoomValues( Math.exp( - ( event.deltaY || event.deltaX ) * .002 ), event.clientY );
		else if ( ! gesture.zoom && gesture.y ) curves.panValues( gesture.y );
		else return;
		event.preventDefault();
		event.stopPropagation();
		if ( ! event.altKey && gesture.x ) panView( gesture.x );

	}, { passive: false } );

	function selectAllIn( how ) {

		if ( mode === 'nla' ) {

			strips = new Set( data().clips.map( clip => clip.id ).filter( id => how === 'all' || how === 'invert' && ! strips.has( id ) ) );
			selection = [ ...strips ].at( - 1 );
			refresh();

		} else if ( showsKeys() ) {

			const all = mode === 'curves' ? curves.all() : dope.all();
			selectKeys( how === 'invert' ? mergeSelection( all, keySelection, 'remove' ) : how === 'all' ? all : new Map(), 'set' );

		} else if ( mode === 'timeline' ) {

			const ids = data().clips.map( clip => clip.id );
			if ( how === 'none' ) return chooseStrips( [] );
			// Once keys or all the clips are selected, All takes the keys shown.
			if ( keySelection.size || how === 'all' && ids.every( id => strips.has( id ) ) ) {

				const all = keysInRows();
				if ( all.size ) return selectKeys( how === 'all' ? all : mergeSelection( all, keySelection, 'remove' ), 'set' );

			}
			chooseStrips( how === 'all' ? ids : ids.filter( id => ! strips.has( id ) ) );

		}

	}

	function stripSources() {

		const captured = [];
		editor.scene.traverse( object => {

			for ( const clip of object.animations ) captured.push( { object, clip } );

		} );
		return { actions: data().actions ?? [], captured };

	}

	function addSource( source ) {

		const id = MathUtils.generateUUID(), rig = editor.selected;
		modify( 'Add strip', doc => {

			const settings = { id, start: snapTime( time ), layer: clip()?.layer ?? 0 };
			if ( source.clip ) {

				// Captured motion plays on the selected figure when it is another one.
				const target = rig && rig !== source.object && rig.userData.armature && source.object.userData.armature ? rig.uuid : undefined;
				addStrip( doc, { ...settings, name: source.clip.name || 'Captured motion', duration: source.clip.duration,
					animation: { object: source.object.uuid, clip: source.clip.uuid }, ...( target ? { target } : {} ) } );

			} else {

				const bone = source.tracks.find( track => track.target.kind === 'bone' );
				const target = bone && rig?.userData.armature && rig.uuid !== bone.target.object ? rig.uuid : undefined;
				addStrip( doc, { ...settings, action: source.id, ...( target ? { target } : {} ) } );

			}

		} );
		selectClip( id );
		refresh();

	}

	// Loop between the two selected markers, or those around the playhead.
	function previewMarkers() {

		const chosen = markers().filter( marker => markerSelection.has( marker.id ) ).map( marker => marker.frame );
		const frames = [ ...( chosen.length > 1 ? chosen : markers().map( marker => marker.frame ) ) ].sort( ( a, b ) => a - b );
		const now = frameNow(), start = chosen.length > 1 ? frames[ 0 ] : frames.findLast( frame => frame <= now );
		const end = chosen.length > 1 ? frames.at( - 1 ) : frames.find( frame => frame > now ) ?? rangeFrames( { ...data(), usePreview: false } ).end;
		if ( start === undefined || end <= start ) return notice( 'Select two markers, or place the playhead between them' );
		modify( 'Loop between markers', doc => {

			doc.usePreview = true;
			doc.previewRange = { start, end };

		} );

	}

	function clearSelection() {

		if ( recording ) return;
		selectClip();
		refresh();

	}

	function deleteSelection( kind ) {

		const entry = clip();
		if ( ! entry || recording ) return;
		const track = clipTracks( data(), entry ).find( track => targetId( track.target ) === channel );
		const key = track?.keys.find( key => key.time === keyTime );
		if ( kind !== 'clip' && key ) {

			modify( 'Delete keyframe', doc => {

				const item = doc.clips.find( clip => clip.id === entry.id );
				const lane = clipTracks( doc, item ).find( track => targetId( track.target ) === channel );
				lane.keys = lane.keys.filter( item => item.time !== key.time );
				if ( ! lane.keys.length ) removeTrack( doc, item, lane );
				keyTime = undefined;

			} );

		} else if ( kind !== 'key' ) {

			modify( 'Delete timeline clip', doc => {

				doc.clips = doc.clips.filter( clip => clip.id !== entry.id );
				selectClip();

			} );

		}

	}

	// X, Delete or Backspace over the timeline: the selected markers, or else what this view selects.
	function deleteChosen() {

		if ( markerSelection.size ) deleteMarkers();
		else if ( actsOnKeys() ) deleteSelectedKeys();
		else if ( ! showsKeys() ) deleteStrips();

	}

	function snapTime( value ) {

		const fps = data().fps;
		return Math.max( 0, Math.round( value * fps ) / fps );

	}

	function timelineCommand( doc ) {

		const command = runtime.withBase( () => new SetValueCommand( editor, editor.scene, 'userData',
			{ ...editor.scene.userData, timeline: doc } ) );
		command.updatable = false;
		return command;

	}

	function commit( doc, name ) {

		editor.execute( timelineCommand( doc ), name );

	}

	function autoKeyCommand( command ) {

		if ( ! autoKeyEnabled() || playing || recording || editor.history.historyDisabled ) return command;
		let samples = autoKeySamples( editor, command ).filter( ( { target } ) => timelineBinding( context, target ) );
		// Replace keys only properties that are already animated.
		if ( setting( 'timelineAutoKeyMode', 'add' ) === 'replace' ) samples = samples.filter( ( { target } ) => data().clips.some( clip => trackAt( data(), clip, target ) ) );
		if ( setting( 'timelineOnlyKeyingSet', false ) && armed.size ) samples = samples.filter( ( { target } ) => armed.has( targetId( stableTarget( target ) ) ) );
		if ( ! samples.length ) return command;
		const at = snapTime( time );
		const wrapped = new MultiCmdsCommand( editor, [ command ], () => {

			const doc = structuredClone( data() );
			const target = stableTarget( samples[ 0 ].target );
			const entry = editClipFor( target );
			if ( entry && selection !== entry.id ) selectClip( entry.id );
			for ( const sample of samples ) recordKey( doc, stableTarget( sample.target ), sample.value, at );
			return timelineCommand( doc );

		} );
		wrapped.name = command.name;
		return wrapped;

	}

	function modify( name, edit ) {

		if ( recording || gesture ) return;
		const doc = structuredClone( data() );
		edit( doc );
		commit( doc, name );
		refresh();

	}

	function setView( view ) {

		if ( ! views.includes( view ) ) return;
		mode = view;
		if ( view !== 'timeline' ) stageHeight( Math.max( 240, panel.clientHeight ) );
		refresh();
		signals.windowResize.dispatch();

	}

	function editClip( id, operation, at ) {

		if ( recording ) throw new Error( 'Stop recording to edit a clip.' );
		if ( ! [ 'duplicate', 'split', 'trimStart', 'trimEnd' ].includes( operation ) || ! Number.isFinite( at ) ) {

			throw new Error( 'Choose a valid clip operation and time.' );

		}
		let result;
		modify( 'Edit timeline clip', doc => {

			const entry = doc.clips.find( item => item.id === id );
			if ( ! entry ) throw new Error( 'Timeline clip was not found.' );
			const created = operation === 'duplicate' || operation === 'split';
			result = editTimelineClip( entry, operation, snapTime( at ), created ? MathUtils.generateUUID() : id, doc.fps );
			if ( created ) doc.clips.splice( doc.clips.indexOf( entry ) + 1, 0, result );
			selectClip( result.id );

		} );
		return result;

	}

	// New drivers are JavaScript expressions (see DriverExpression.js); language
	// 'math' keeps the older math-node syntax that X/Y/Z drivers were saved with.
	function setDriver( target, expression, language = 'js' ) {

		if ( recording ) throw new Error( 'Stop recording to edit a driver.' );
		const id = targetId( target );
		const source = expression?.trim();
		if ( source ) {

			const value = timelineBinding( context, target )?.read();
			if ( discreteTarget( target ) || ! ( Number.isFinite( value ) || typeof value === 'boolean' ) ) {

				throw new Error( 'Drivers need a number or checkbox parameter.' );

			}
			if ( language === 'js' ) compileDriver( source );
			else compileExpression( source, expressionMath() );
			target = stableTarget( target );

		}
		modify( source ? 'Set animation driver' : 'Remove animation driver', doc => {

			doc.drivers = ( doc.drivers || [] ).filter( driver => ! [ id, targetId( target ) ].includes( targetId( driver.target ) ) );
			if ( source ) doc.drivers.push( { target, expression: source, ...( language === 'js' ? { language } : {} ) } );

		} );
		if ( ! source && previewing ) pulse();
		else if ( ! source ) runtime.clear();
		evaluateDrivers();

	}

	function driverFor( target ) {

		if ( ! target ) return undefined;
		// Match a script parameter by its stable id too, without assigning one.
		const script = target.kind === 'script' && ! target.scriptId ? editor.scripts[ target.object ]?.[ target.index ] : undefined;
		const ids = [ targetId( target ), ...( script?.timelineId ? [ targetId( { ...target, scriptId: script.timelineId } ) ] : [] ) ];
		const driver = data().drivers?.find( driver => ids.includes( targetId( driver.target ) ) );
		return driver && { ...driver, error: runtime.driverErrors.get( targetId( driver.target ) ) };

	}

	// Drivers stay live while the timeline is stopped, as in Blender: they are
	// evaluated every frame, without keyframes unless the playhead is previewing.
	function evaluateDrivers() {

		// A simulation can take a few frames to reach the playhead.
		if ( runtime.behind && previewing && ! recording ) {

			pulse();
			return true;

		}
		if ( playing || recording || ! data().drivers?.length ) return false;
		const errors = [ ...runtime.driverErrors.keys() ].join();
		const changed = runtime.apply( previewing ? data() : { ...data(), clips: [] }, time, gesture?.held );
		if ( changed || errors !== [ ...runtime.driverErrors.keys() ].join() ) refreshTimelineKeyControls( editor.timeline );
		return changed;

	}

	function refreshDrivers() {

		const target = chosenTarget();
		const entries = data().drivers ?? [];
		const current = target && entries.find( driver => targetId( driver.target ) === targetId( target ) );
		const usable = target && ! discreteTarget( target ) && Number.isFinite( timelineBinding( context, target )?.read() ) && ! recording;
		drivers.replaceChildren( driverStatus );
		driverStatus.textContent = usable ? DRIVER_HELP + ' Or type #expression in any keyable field.' : 'Choose a numeric Timeline parameter.';
		const expression = element( 'input', drivers );
		expression.type = 'text';
		expression.maxLength = 512;
		expression.placeholder = 'value + sin( time * tau )';
		expression.setAttribute( 'aria-label', 'Driver expression' );
		expression.value = current?.expression ?? '';
		expression.disabled = ! usable;
		const save = button( drivers, 'Save Driver', () => {

			try { setDriver( target, expression.value, current && current.language !== 'js' && expression.value === current.expression ? 'math' : 'js' ); }
			catch ( error ) { driverStatus.textContent = error.message; }

		} );
		save.disabled = ! usable;
		expression.onkeydown = event => { if ( event.key === 'Enter' ) save.click(); };
		for ( const driver of entries ) {

			const row = element( 'div', drivers );
			const owner = context.object( driver.target.object );
			const label = ( owner?.name || owner?.type || 'Missing object' ) + ' · ' + ( driver.target.label || driver.target.property );
			const component = Number.isInteger( driver.target.component ) ? '.' + 'xyzw'[ driver.target.component ] : '';
			element( 'span', row, label + component + ' = ' + ( driver.language === 'js' ? '#' : '' ) + driver.expression );
			button( row, 'Remove Driver', () => setDriver( driver.target ) ).disabled = !! recording;

		}

	}

	function refreshEditorView() {

		drivers.hidden = mode !== 'drivers';
		stripMenu.hidden = addStripMenu.hidden = mode !== 'nla';
		keyFilter.hidden = ! showsKeys();
		keyMenu.hidden = ! showsKeys() && mode !== 'timeline';
		boxSelect.disarm();
		modifierMenu.hidden = sculpting.hidden = mode !== 'curves';
		syncBrush();
		lanes.hidden = headAnchor.hidden = mode === 'drivers';
		// Drivers has no channel column, so the chooser moves to the bar.
		if ( mode === 'drivers' ) params.prepend( chooser.button );
		else head.prepend( chooser.button );
		params.hidden = mode !== 'drivers' && ! armed.size && ! inspector.childElementCount;
		if ( mode === 'drivers' ) refreshDrivers();

	}

	function playbackEnd() {

		if ( music ) return music.duration || timelineEnd( data() );
		return Math.max( timelineEnd( data() ), ...[ ...songs ].map( song => song.duration ), movieEnd( movieSequence( editor.scene ) ) ) || ( data().drivers?.length || usesArmaturePhysics( editor.scene ) ? 10 : 0 );

	}

	function chosenTarget() {

		return choices.find( candidate => targetId( candidate ) === targetSelect.value );

	}

	function stableTarget( target ) {

		if ( target?.kind !== 'script' || target.scriptId ) return target;
		const script = editor.scripts[ target.object ]?.[ target.index ];
		if ( ! script ) return;
		const option = [ ...targetSelect.options ].find( item => item.value === targetId( target ) );
		script.timelineId ||= MathUtils.generateUUID();
		if ( option ) {

			const previous = choices.find( item => targetId( item ) === option.value );
			if ( previous ) previous.scriptId = script.timelineId;
			option.value = targetId( { ...target, scriptId: script.timelineId } );

		}
		return { ...target, scriptId: script.timelineId };

	}

	// Blender's I with nothing under the pointer keys the selection's transforms.
	function selectionTransforms() {

		return editor.selector.selection.filter( object => object.parent && object !== editor.camera )
			.flatMap( object => [ 'position', 'rotation', 'scale' ].map( property => ( { object: object.uuid, kind: 'object', property, label: property } ) ) );

	}

	function keyTargets( target ) {

		const targets = target ? [ target ].flat() : armed.size ? [ ...armed.values() ] : chosenTarget() ? [ chosenTarget() ] : selectionTransforms();
		return targets.filter( Boolean ).map( stableTarget ).filter( Boolean ).map( ( { option, ...target } ) => target );

	}

	function toggleArmed( property ) {

		if ( recording || ! property ) return;
		const targets = keyTargets( property );
		if ( targets.every( target => armed.has( targetId( target ) ) ) ) {

			for ( const target of targets ) armed.delete( targetId( target ) );

		} else {

			for ( const target of targets ) if ( timelineBinding( context, target ) ) armed.set( targetId( target ), target );

		}
		refresh();

	}

	function keyAtFrame( track, entry ) {

		return track?.keys.find( key => clipSceneTimes( entry, key.time ).some( at => Math.abs( at - snapTime( time ) ) < 1e-6 ) );

	}

	function keyState( target ) {

		const binding = timelineBinding( context, target );
		const entry = editClipFor( target );
		const animated = data().clips.some( clip => trackAt( data(), clip, target ) );
		const id = targetId( target ).slice( 0, - 1 );
		const driven = ( data().drivers || [] ).some( driver => targetId( driver.target ).startsWith( id ) );
		return { available: !! binding && ! recording, animated, keyed: !! keyAtFrame( trackAt( data(), entry, target ), entry ),
			armed: armed.has( targetId( target ) ), value: binding?.read(), driven };

	}

	function inspectorKeyState( target ) {

		if ( ! Array.isArray( target ) ) return keyState( target );
		const states = target.map( keyState );
		return { available: states.some( state => state.available ), animated: states.some( state => state.animated ),
			driven: states.some( state => state.driven ),
			keyed: states.length && states.every( state => state.keyed ), armed: states.length && states.every( state => state.armed ),
			value: states[ 0 ]?.value };

	}

	function editClipFor( target ) {

		const selected = clip();
		if ( selected && ! selected.animation ) return selected;
		const at = snapTime( time );
		return data().clips.findLast( entry => at >= entry.start && at <= entry.start + entry.duration && trackAt( data(), entry, target ) );

	}

	function toggleKey( property ) {

		if ( ! property || recording ) return;
		const targets = keyTargets( property );
		const entries = targets.map( target => {

			const entry = editClipFor( target );
			const key = keyAtFrame( trackAt( data(), entry, target ), entry );
			return { target, entry, key };

		} );
		if ( ! entries.length ) return;
		if ( entries.some( entry => ! entry.key ) ) return insertKey( property );
		if ( selection !== entries[ 0 ].entry.id ) selectClip( entries[ 0 ].entry.id );
		modify( entries.length === 1 ? 'Delete keyframe' : 'Delete keyframes', doc => {

			for ( const { target, entry, key } of entries ) {

				const clip = doc.clips.find( item => item.id === entry.id );
				const track = trackAt( doc, clip, target );
				track.keys = track.keys.filter( item => item.time !== key.time );
				if ( ! track.keys.length ) removeTrack( doc, clip, track );

			}

		} );
		pulse();

	}

	function recordKey( doc, target, value, at, continuous = false ) {

		let entry = doc.clips.find( clip => clip.id === selection && ! clip.animation );
		const loops = entry && ( entry.reverse || clipRepeat( entry ) > 1 + 1e-6 );
		if ( ! entry || at < entry.start || loops && at > entry.start + entry.duration ) entry = newClip( doc );
		const cycles = entry.sourceDuration > 0;
		entry.duration = Math.max( entry.duration, at - entry.start + 1 / doc.fps );
		// Keying past the end of a strip that plays once makes its cycle longer.
		if ( cycles && ! loops ) entry.sourceDuration = Math.max( entry.sourceDuration, entry.duration / ( entry.scale || 1 ) + ( entry.phase ?? 0 ) );
		const relative = clipSourceTime( entry, at );
		value = runtime.keyValue( doc, entry, target, value, at );
		target = stripTarget( doc, entry, target );
		let track = trackAt( doc, entry, target );
		if ( ! track ) {

			track = { target, keys: [] };
			clipTracks( doc, entry ).push( track );

		}
		const interpolation = holdsValue( target, value ) ? 'hold' : 'linear';
		putKey( track, relative, value, interpolation );
		// Blender's keyframe types (New Keyframes); recorded keys stay plain.
		const type = continuous ? 'keyframe' : setting( 'timelineKeyType', 'keyframe' );
		const key = track.keys.find( item => Math.abs( item.time - relative ) < 1e-6 );
		if ( key && type === 'keyframe' ) delete key.type;
		else if ( key ) key.type = type;
		if ( ! continuous ) {

			channel = targetId( target );
			keyTime = relative;

		}

	}

	function insertKey( property ) {

		if ( recording || gesture ) return;
		const samples = keyTargets( property ).map( target => ( { target, value: timelineBinding( context, target )?.read() } ) )
			.filter( sample => sample.value !== undefined );
		if ( ! samples.length ) return;
		const entry = editClipFor( samples[ 0 ].target );
		if ( entry && selection !== entry.id ) selectClip( entry.id );
		modify( samples.length === 1 ? 'Insert keyframe' : 'Insert keyframes', doc => {

			for ( const { target, value } of samples ) recordKey( doc, target, value, snapTime( time ) );

		} );
		pulse();

	}

	function seek( at ) {

		if ( recording || gesture ) return;
		waiting = null;
		if ( music ) music.seek( at );
		else playing = false;
		time = at;
		previewing = true;
		signals.timelinePlaybackStarted.dispatch();
		pulse();
		refreshTransport();

	}

	function pulse() {

		runtime.apply( data(), time );
		applyMarkerCamera();
		signals.timelineFrameChanged.dispatch();
		refreshTimelineKeyControls( editor.timeline );

	}

	function stop() {

		waiting = null;
		if ( recording ) finishRecord();
		gesture?.end( true );
		if ( music ) {

			music.pause();
			music.seek( 0 );

		}
		playing = previewing = false;
		time = 0;
		direction = 1;
		runtime.clear();
		applyMarkerCamera();
		signals.timelineFrameChanged.dispatch();
		refreshTimelineKeyControls( editor.timeline );
		refreshTransport();

	}

	const isPlaying = () => music ? music.playing : playing;

	// Starts and stops can wait for a beat or bar, so that a phrase plays out
	// and the next begins on time. Asking again while it waits is at once.
	function launch( kind, run ) {

		const again = waiting?.kind === kind, step = launchSeconds( setting( 'timelineLaunch', 'off' ), meter() );
		waiting = null;
		if ( again || ! step || isPlaying() && direction < 0 ) run();
		else if ( isPlaying() ) waiting = { kind, run, step, at: nextLaunch( time, step ) };
		else if ( editor.midi.clock.running() ) waiting = { kind, run, step, clock: true, at: nextLaunch( clockSeconds(), step ) };
		else {

			// Nothing plays that it could wait for, so it starts from the beat or bar it is in.
			const at = Math.max( playBounds().start, lastLaunch( time, step ) );
			if ( at < time ) {

				if ( music ) music.seek( at );
				time = at;

			}
			run();

		}
		refreshTransport();

	}

	function checkLaunch( delta ) {

		if ( ! waiting ) return;
		const { kind, run, step, clock } = waiting;
		if ( clock ? ! editor.midi.clock.running() : ! isPlaying() ) {

			waiting = null;
			return refreshTransport();

		}
		const { start, end } = playBounds(), stops = kind === 'pause' || kind === 'stop';
		const now = clock ? clockSeconds() : time;
		// The playhead went back to the start of its loop, or was moved.
		if ( waiting.at - now > step * 1.01 ) waiting.at = nextLaunch( now, step );
		const at = ! clock && end > start ? Math.min( waiting.at, end ) : waiting.at;
		// Sound is stopped just ahead, or the first note of the next bar is heard.
		if ( now < at - ( stops ? Math.max( .03, delta ) : delta / 2 ) ) return;
		waiting = null;
		run();
		if ( kind === 'pause' ) {

			const place = at >= end - 1e-6 && setting( 'timelineLoop', 'infinite' ) !== 'once' ? start : at;
			if ( music ) music.seek( place );
			time = place;
			pulse();

		}
		refreshTransport();

	}

	// Where the MIDI clock is, in seconds of this timeline.
	const clockSeconds = () => editor.midi.clock.quarters() * 60 / meter().tempo;

	// Another machine's MIDI clock starts and stops the timeline, sets its tempo
	// and keeps its time. Returns how far to go on in this frame.
	function followClock( delta ) {

		const { clock } = editor.midi, tempo = clock.alive() ? clock.tempo() : undefined;
		// Clocks waver, so small changes are not a new tempo.
		if ( Boolean( tempo ) !== Boolean( clockTempo ) || tempo && Math.abs( tempo - clockTempo ) > .15 ) {

			clockTempo = tempo && clampTempo( Math.abs( tempo - Math.round( tempo ) ) < .15 ? Math.round( tempo ) : Number( tempo.toFixed( 1 ) ) );
			refresh();

		}
		const runs = clock.running(), started = runs && ! clockRan, ended = ! runs && clockRan;
		clockRan = runs;
		if ( recording || gesture ) return delta;
		if ( ended && isPlaying() ) { waiting = null; pauseNow(); }
		if ( started && ! isPlaying() ) { waiting = null; toggleNow( 1 ); }
		if ( ! runs || ! isPlaying() || direction < 0 ) return delta;
		const { start, end } = playBounds(), length = end - start, loops = length > 0 && setting( 'timelineLoop', 'infinite' ) !== 'once';
		const at = start + ( loops ? clockSeconds() % length : clockSeconds() );
		let error = at - time;
		if ( loops ) error -= Math.round( error / length ) * length;
		if ( Math.abs( error ) > .1 ) {

			if ( music ) music.seek( at );
			time = at;
			return 0;

		}
		if ( music ) music.nudge?.( error / 10 );
		return steerClock( delta, error );

	}

	function pauseNow() {

		waiting = null;
		if ( recording ) finishRecord();
		music?.pause();
		playing = false;
		signals.timelineFrameChanged.dispatch();
		refreshTransport();

	}

	const pause = () => isPlaying() && ! recording ? launch( 'pause', pauseNow ) : pauseNow();
	const stopOnStep = () => isPlaying() && ! recording ? launch( 'stop', stop ) : stop();
	// Once pauses. Again, or when nothing plays, is back at the beginning.
	const pauseOrReset = () => isPlaying() && ! waiting ? pause() : stop();

	// Play forward (1) or in reverse (-1); the same direction again pauses.
	function togglePlayback( towards = 1 ) {

		if ( recording ) return finishRecord();
		const pauses = isPlaying() && ( music || direction === towards );
		if ( pauses ) launch( 'pause', pauseNow );
		else if ( towards < 0 || isPlaying() ) toggleNow( towards );
		else launch( 'play', () => toggleNow( towards ) );

	}

	function toggleNow( towards ) {

		if ( music ) {

			if ( music.playing ) music.pause();
			else if ( towards > 0 ) {

				const { start, end } = playBounds();
				if ( end > start && ( time >= end - 1e-6 || time < start - 1e-6 ) ) music.seek( start );
				music.play();

			}
			return;

		}
		// The music of such a scene sounds only in Play.
		if ( ! editor.streams.playing && bringsTransport( editor.scripts ) ) return signals.startPlayer.dispatch();
		const { start, end } = playBounds();
		if ( ! ( end > 0 ) ) return;
		if ( playing && direction === towards ) {

			playing = false;
			signals.timelineFrameChanged.dispatch();

		} else {

			if ( ! playing ) signals.timelinePlaybackStarted.dispatch();
			playing = true;
			direction = towards;
			frameClock = 0;
			if ( towards > 0 && ( time >= end - 1e-6 || time < start - 1e-6 ) ) time = start;
			if ( towards < 0 && ( time <= start + 1e-6 || time > end + 1e-6 ) ) time = end;

		}
		previewing = true;
		refreshTransport();

	}

	function toggleRecord() {

		if ( gesture ) return;
		if ( recording ) return finishRecord();
		const channels = keyTargets().map( target => {

			const binding = timelineBinding( context, target );
			const value = binding?.read();
			return { target, binding, value, last: JSON.stringify( value ) };

		} ).filter( sample => sample.value !== undefined );
		if ( ! channels.length ) return;
		const entry = editClipFor( channels[ 0 ].target );
		if ( entry && selection !== entry.id ) selectClip( entry.id );
		draft = structuredClone( data() );
		recording = { channels, ids: new Set( channels.map( sample => targetId( sample.target ) ) ), frame: Math.round( time * draft.fps ) };
		for ( const { target, value } of channels ) recordKey( draft, target, value, snapTime( time ), true );
		playing = previewing = true;
		if ( music && ! music.playing ) music.play();
		signals.timelinePlaybackStarted.dispatch();
		refresh();

	}

	function finishRecord() {

		const title = recording.channels.length === 1 ? targetLabel( recording.channels[ 0 ].target ) : recording.channels.length + ' parameters';
		recording = null;
		playing = false;
		music?.pause();
		const doc = draft;
		draft = null;
		commit( doc, 'Record ' + title );
		refresh();

	}

	// A hand moves objects while the timeline plays, as with G or the gizmo. What
	// it holds stays with it instead of following the keys, and with Auto Key on
	// each frame is keyed over the last pass of the loop. read says what moves:
	// { mode, objects, near (follows by proportional editing), spread (a shared
	// pivot also moves the objects), turns (snapping also turns them) }.
	// Returns { end( accept ) }, which is true once the gesture has become keys.
	function hold( read ) {

		const bodies = previewing && ! recording && ! gesture && ! editor.streams.playing && runtime.hold( read().objects, isPlaying(), () => time );
		if ( bodies ) return bodies;
		if ( ! playing || recording || gesture || music || editor.streams.playing ) return null;
		const { start, end } = playBounds(), rate = data().fps;
		const first = Math.round( start * rate );
		gesture = {
			read, held: new Set(), loose: new Set(), lanes: new Map(), starts: new Map(), moved: false, frame: undefined, result: undefined,
			keys: autoKeyEnabled() && ! editor.history.historyDisabled, end: endGesture,
			first, last: Math.max( first, Math.round( end * rate ) - 1 )
		};
		const current = gesture;
		if ( current.keys ) draft = structuredClone( data() );
		holdChannels();
		return { end: accept => current.result ?? endGesture( accept ) };

	}

	// Every way the timeline can address one transform of an object.
	function transformIds( object, property ) {

		const target = { kind: 'object', object: object.uuid, property };
		return [ target, ...( property === 'rotation' ? [ { ...target, property: 'quaternion' } ] : [] ),
			...[ 0, 1, 2 ].map( component => ( { ...target, component } ) ) ].map( targetId );

	}

	function holdChannels() {

		const { mode, objects, near = [], spread, turns } = gesture.read();
		const own = { translate: 'position', rotate: 'rotation', scale: 'scale' }[ mode ];
		for ( const object of new Set( [ ...objects, ...near ] ) ) {

			const main = objects.includes( object );
			for ( const property of [ 'position', 'rotation', 'scale' ] ) {

				const id = object.uuid + property, ids = transformIds( object, property );
				if ( gesture.starts.has( id ) ) continue;
				if ( main && property !== own && ! ( spread && property === 'position' ) && ! ( turns && property === 'rotation' ) ) {

					for ( const id of ids ) gesture.loose.add( id );
					continue;

				}
				const target = { kind: 'object', object: object.uuid, property, label: property };
				const binding = timelineBinding( context, target );
				if ( ! binding ) continue;
				gesture.starts.set( id, { binding, value: binding.read() } );
				for ( const id of ids ) gesture.held.add( id );
				if ( ! gesture.keys ) continue;
				const animated = data().clips.some( clip => animatedAs( clip, target ).length );
				if ( setting( 'timelineAutoKeyMode', 'add' ) === 'replace' && ! animated ) continue;
				if ( setting( 'timelineOnlyKeyingSet', false ) && armed.size && ! armed.has( targetId( target ) ) ) continue;
				gesture.lanes.set( id, { object, target, binding, last: binding.read(), waiting: ! main } );

			}

		}
		// A drag puts back the other transforms it started with; they keep playing.
		runtime.revert( gesture.loose );

	}

	// The tracks that already animate a transform: the property itself, or its axes.
	function animatedAs( clip, target ) {

		return [ target, ...( target.property === 'rotation' ? [ { ...target, property: 'quaternion' } ] : [] ),
			...[ 0, 1, 2 ].map( component => ( { ...target, component } ) ) ].filter( item => trackAt( data(), clip, item ) );

	}

	function performGesture( heading ) {

		holdChannels();
		if ( ! gesture.lanes.size ) return;
		const at = MathUtils.clamp( Math.floor( time * draft.fps + 1e-6 ), gesture.first, gesture.last );
		if ( at === gesture.frame ) return;
		const spans = gesture.frame === undefined ? [] :
			// Ping-Pong turned around at the end, so only the frames up to that end were passed.
			heading !== direction ? sweptFrames( Math[ heading > 0 ? 'max' : 'min' ]( gesture.frame, at ), heading > 0 ? gesture.last + 1 : gesture.first - 1, heading, gesture ) :
				sweptFrames( gesture.frame, at, heading, gesture );
		gesture.frame = at;
		keyGesture( at, spans );

	}

	function keyGesture( at, spans ) {

		for ( const lane of gesture.lanes.values() ) {

			let value = lane.binding.read();
			if ( lane.target.property === 'rotation' ) value = nearestEuler( value, lane.last, lane.object.rotation.order );
			const changed = value.some( ( part, i ) => Math.abs( part - lane.last[ i ] ) > 1e-9 );
			if ( changed ) gesture.moved = true;
			if ( lane.waiting && ! changed ) continue;
			lane.waiting = false;
			lane.last = value;
			const seconds = at / draft.fps;
			// The clip that already animates this comes first, then the selected one.
			const usable = draft.clips.filter( clip => ! clip.animation );
			const animates = clip => animatedAs( clip, lane.target ).length;
			const chosen = usable.find( clip => clip.id === selection );
			let entry = chosen && animates( chosen ) ? chosen : usable.findLast( animates ) ?? chosen;
			if ( ! entry ) {

				entry = newClip( draft );
				entry.start = gesture.first / draft.fps;
				entry.duration = ( gesture.last + 1 - gesture.first ) / draft.fps;

			}
			if ( entry.id !== selection ) selectClip( entry.id );
			if ( seconds < entry.start - 1e-9 ) startEarlier( entry, seconds );
			const found = animatedAs( entry, lane.target );
			const targets = found.some( target => ! Number.isInteger( target.component ) ) || ! found.length ?
				found.filter( target => ! Number.isInteger( target.component ) ).slice( 0, 1 ) : found;
			for ( const target of targets.length ? targets : [ lane.target ] ) {

				const track = trackAt( draft, entry, target );
				if ( track ) clearFrames( track, entry, spans, draft.fps );
				recordKey( draft, target, target.property === 'quaternion' ? lane.object.quaternion.toArray() :
					Number.isInteger( target.component ) ? value[ target.component ] : value, seconds, true );

			}

		}

	}

	function endGesture( accept ) {

		const done = gesture;
		if ( ! done ) return false;
		const keyed = done.lanes.size > 0;
		if ( accept && keyed ) keyGesture( done.frame ??= MathUtils.clamp( Math.floor( time * draft.fps + 1e-6 ), done.first, done.last ), [] );
		const doc = draft;
		gesture = draft = null;
		done.result = keyed && accept;
		if ( accept && ! keyed ) return false;
		// The keys hold the motion, so the object itself goes back to where it was underneath them.
		for ( const { binding, value } of done.starts.values() ) binding.write( value );
		runtime.revert( [ ...done.held, ...done.loose ] );
		if ( accept && done.moved ) commit( doc, 'Record motion' );
		refresh();
		return done.result;

	}

	// Show where a script's own music is, and keep it inside the loop region.
	function attach( next ) {

		if ( music === next ) return;
		music = next;
		if ( ! next ) stop(); // the script that played is gone
		transportKey = undefined;
		resume = playing = false;
		direction = 1;
		time = next?.time || 0;
		reverse.disabled = Boolean( next );
		refresh();

	}

	function followTransport() {

		const key = music.name + '|' + music.duration;
		const before = time, was = playing;
		time = music.time;
		playing = music.playing;
		const { start, end } = playBounds();
		if ( playing && end > start && time >= end ) {

			const mode = setting( 'timelineLoop', 'infinite' );
			if ( mode !== 'once' ) music.seek( start );
			else if ( end < music.duration ) music.pause();

		}
		if ( key !== transportKey ) {

			transportKey = key;
			refresh();

		} else if ( time === before && playing === was ) return evaluateDrivers();
		refreshTransport();
		refreshTimelineKeyControls( editor.timeline );
		if ( ! data().clips.length && ! runtime.simulated ) return evaluateDrivers();
		runtime.apply( data(), time );
		applyMarkerCamera();
		return true;

	}

	// Songs sound while the timeline plays forward, and it keeps their time. In
	// Play they are part of what plays there.
	function tick( delta ) {

		const sounds = () => playing && direction > 0 && ! music && ! editor.streams.playing;
		tickedAt = performance.now();
		delta *= pace();
		checkLaunch( delta );
		delta = followClock( delta );
		if ( sounds() && ! clockRan ) for ( const song of songs ) {

			const error = song.error();
			if ( error === undefined ) continue;
			delta = steerClock( delta, error );
			break;

		}
		const changed = advance( delta );
		for ( const song of songs ) song.follow( time, sounds() );
		return changed;

	}

	function advance( delta ) {

		if ( music && ! recording ) return followTransport();
		if ( ! playing ) return evaluateDrivers();
		if ( recording ) {

			time = music ? music.time : time + delta;
			const f = Math.floor( time * draft.fps );
			if ( f > recording.frame ) {

				for ( const sample of recording.channels ) {

					const value = sample.binding.read();
					const text = JSON.stringify( value );
					if ( value === undefined || text === sample.last ) continue;
					const track = trackAt( draft, clip(), sample.target );
					const previous = clipSourceTime( clip(), recording.frame / draft.fps );
					const last = JSON.parse( sample.last );
					if ( previous >= 0 ) putKey( track, previous, last, holdsValue( sample.target, last ) ? 'hold' : 'linear' );
					recordKey( draft, sample.target, value, f / draft.fps, true );
					sample.last = text;

				}
				recording.frame = f;

			}
			clip().duration = Math.max( clip().duration, time - clip().start );

		} else {

			// Play Every Frame steps one frame at a time, at most once per frame.
			const step = 1 / data().fps;
			let advance = delta;
			const heading = direction;
			if ( setting( 'timelineSync', 'drop' ) === 'every' ) {

				frameClock += delta;
				if ( frameClock < step - 1e-9 ) advance = 0;
				else {

					advance = step;
					frameClock = Math.min( frameClock - step, step );

				}

			}
			time += advance * direction;
			const { start, end } = playBounds();
			const mode = end > start ? setting( 'timelineLoop', 'infinite' ) : 'once';
			if ( direction > 0 && time >= end ) {

				if ( mode === 'infinite' ) time = start;
				else if ( mode === 'pingpong' ) [ time, direction ] = [ end, - 1 ];
				else [ time, playing ] = [ end, false ];

			} else if ( direction < 0 && time <= start ) {

				if ( mode === 'infinite' ) time = end;
				else if ( mode === 'pingpong' ) [ time, direction ] = [ start, 1 ];
				else [ time, playing ] = [ start, false ];

			}
			if ( gesture ) performGesture( heading );

		}
		runtime.apply( data(), time, recording?.ids ?? gesture?.held );
		showRecorded();
		applyMarkerCamera();
		if ( ( recording || gesture?.lanes.size ) && Math.floor( time * 10 ) !== Math.floor( ( time - delta ) * 10 ) ) drawLanes();
		refreshTransport();
		refreshTimelineKeyControls( editor.timeline );
		const currentFrame = Math.round( time * data().fps );
		if ( currentFrame !== lastFrame ) {
			lastFrame = currentFrame;
			refreshTimelineKeyControls( editor.timeline );
		}
		return true;

	}

	// Playback calls this every frame. Replacing what is under the pointer
	// loses the click, so a button is only redrawn when it changes.
	function showTransport( button, glyph, label ) {

		if ( button.dataset.glyph === glyph ) return;
		button.dataset.glyph = glyph;
		button.innerHTML = icon( glyph );
		button.setAttribute( 'aria-label', label );
		button.title = label;

	}

	function refreshTransport() {

		if ( document.activeElement !== frame ) frame.value = Math.round( time * data().fps );
		if ( showsBars() && document.activeElement !== position ) position.value = formatBars( time, meter() );
		const forward = playing && direction > 0, backward = playing && direction < 0;
		showTransport( play, forward ? 'pause' : 'play', forward ? 'Pause timeline' : 'Play timeline' );
		play.classList.toggle( 'is-waiting', Boolean( waiting ) );
		showTransport( reverse, backward ? 'pause' : 'playReverse', backward ? 'Pause timeline' : 'Play Reverse' );
		const recordTitle = recording ? 'Stop recording' : 'Record parameter';
		if ( rec.title !== recordTitle ) {

			rec.setAttribute( 'aria-pressed', String( !! recording ) );
			rec.lastElementChild.textContent = recording ? 'Stop recording' : 'Record';
			rec.title = recordTitle;
			rec.setAttribute( 'aria-label', recordTitle );

		}
		readout.textContent = recording ? recording.channels.map( sample => targetLabel( sample.target ) ).join( ', ' ) : '';
		const entry = clip();
		for ( const control of inspector.querySelectorAll( '[data-clip-operation]:not([data-clip-operation="duplicate"])' ) ) {

			const step = 1 / data().fps;
			control.disabled = ! entry || time < entry.start + step - 1e-6 || time > entry.start + entry.duration - step + 1e-6;

		}
		for ( const marker of lanes.querySelectorAll( '.scene-timeline-playhead' ) ) marker.style.left = viewLeft( time );
		showPlayheadLabel();
		showRecorded();

	}

	// The frame, seconds or bar and beat at the playhead, in the units of the ruler.
	function showPlayheadLabel() {

		const label = lanes.querySelector( '.scene-timeline-playhead-label' );
		if ( ! label ) return;
		const { start, span } = viewWindow();
		label.hidden = time < start - 1e-6 || time > start + span + 1e-6;
		label.textContent = showsBars() ? formatBars( time, meter() ) : setting( 'timelineShowSeconds', false ) ? time.toFixed( 2 ) + 's' : String( Math.round( time * data().fps ) );
		// It stays whole at the edges of the ruler, where the playhead is not in its middle.
		label.style.setProperty( '--half', label.textContent.length / 2 + 'ch + 5px' );
		label.style.setProperty( '--at', viewLeft( time ) );

	}

	// The part of the timeline in view, in seconds. Without a view of its own it fits everything.
	function viewWindow() {

		return view || { start: 0, span: visibleEnd() };

	}

	function viewLeft( at ) {

		const { start, span } = viewWindow();
		return ( at - start ) / span * 100 + '%';

	}

	function laneWidth() {

		return lanes.querySelector( '.scene-timeline-ruler > div' )?.getBoundingClientRect().width || 1;

	}

	function setViewWindow( next ) {

		const fps = data().fps;
		const span = MathUtils.clamp( next.span, 10 / fps, Math.max( 60, visibleEnd() * 8 ) );
		view = { start: Math.max( 0, next.start ), span };
		if ( ! viewFrame ) viewFrame = requestAnimationFrame( () => {

			viewFrame = 0;
			drawLanes();

		} );

	}

	// Zoom by a factor around a point given as a fraction of the lane width.
	function zoomView( factor, fraction = 0.5 ) {

		const { start, span } = viewWindow();
		const at = start + fraction * span, next = span / factor;
		setViewWindow( { start: at - fraction * next, span: next } );

	}

	function panView( pixels ) {

		const { start, span } = viewWindow();
		setViewWindow( { start: start + pixels / laneWidth() * span, span } );

	}

	function frameAll() {

		view = null;
		if ( mode === 'curves' ) curves.fit();
		drawLanes();

	}

	function visibleEnd() {

		return Math.max( 10, Math.ceil( playbackEnd() ), Math.ceil( time ), Math.ceil( rangeFrames().end / data().fps ) );

	}

	function drawLanes() {

		const scroll = lanes.scrollTop;
		lanes.replaceChildren();
		trackRows = [];
		const { start: viewStart, span } = viewWindow();
		const end = viewStart + span;
		const left = at => ( at - viewStart ) / span * 100 + '%';
		const row = ( name, classes = '' ) => {

			const line = element( 'div', lanes );
			line.className = 'scene-timeline-row ' + classes;
			const label = element( 'span', line, name );
			label.title = name;
			const lane = element( 'div', line );
			const marker = element( 'span', lane );
			marker.className = 'scene-timeline-playhead';
			marker.style.left = left( time );
			return lane;

		};
		const ruler = row( 'Time', 'scene-timeline-ruler' );
		// Frames, or seconds with View › Show Seconds, at Blender-like round steps.
		const fps = data().fps, seconds = setting( 'timelineShowSeconds', false );
		const bars = showsBars() && barTicks( viewStart, end, meter() );
		const unit = seconds ? 1 : 1 / fps;
		const step = [ 1, 2, 5, 10, 20, 25, 50, 100, 250, 500, 1000, 2500, 5000 ].find( size => size >= span / unit / 10 ) || 10000;
		const first = Math.ceil( viewStart / unit / step - 1e-9 ) * step, ticks = bars ? bars.ticks : [];
		if ( ! bars ) for ( let value = first; value * unit <= end + 1e-9; value += step ) ticks.push( { time: value * unit, label: seconds ? value + 's' : String( value ) } );
		lanes.style.setProperty( '--timeline-tick', ( bars ? bars.step : step * unit ) / span * 100 + '%' );
		lanes.style.setProperty( '--timeline-tick-offset', ( ( ticks[ 0 ]?.time ?? viewStart ) - viewStart ) / span * ruler.getBoundingClientRect().width + 'px' );
		for ( const { time: at, label, bar } of ticks ) {

			const tick = element( 'span', ruler, label );
			tick.className = bars && ! bar ? 'scene-timeline-beat' : '';
			tick.style.left = left( at );

		}
		element( 'div', ruler ).className = 'scene-timeline-playhead-label';
		showPlayheadLabel();
		const recorded = element( 'div', ruler );
		recorded.className = 'scene-timeline-recorded';
		recorded.title = 'Recorded simulation · Scrubbing here is instant';
		showRecorded = () => {

			const to = Math.min( end, runtime.recorded );
			recorded.hidden = to <= viewStart;
			recorded.style.width = Math.max( 0, to - viewStart ) / span * 100 + '%';

		};
		showRecorded();
		const frames = rangeFrames();
		ruler.parentElement.classList.toggle( 'preview', Boolean( data().usePreview ) );
		for ( const [ from, to ] of [ [ viewStart, frames.start / fps ], [ Math.max( viewStart, frames.end / fps ), end ] ] ) if ( to > from ) {

			const shade = element( 'div', ruler );
			shade.className = 'scene-timeline-outside';
			shade.style.left = left( from );
			shade.style.width = ( to - from ) / span * 100 + '%';

		}
		// The loop region: a strip along the ruler, filled while it is on.
		const region = data().previewRange, strip = element( 'div', ruler );
		strip.className = 'scene-timeline-loop';
		strip.title = 'Loop region · Drag to move it, or an end to change it · Shift+drag the ruler for a new one';
		element( 'span', strip );
		element( 'span', strip );
		const showLoop = ( { start, end } ) => {

			strip.style.left = left( start / fps );
			strip.style.width = ( end - start ) / fps / span * 100 + '%';

		};
		strip.hidden = ! region;
		if ( region ) showLoop( region );
		strip.classList.toggle( 'on', Boolean( data().usePreview ) );

		// change( frame, free ) gives the region while the pointer is there.
		function dragLoop( event, change ) {

			event.stopPropagation();
			event.preventDefault();
			const { left: x, width } = ruler.getBoundingClientRect(), { pointerId } = event;
			const at = event => viewStart + ( event.clientX - x ) / width * span;
			let next;
			const move = event => {

				if ( event.pointerId !== pointerId ) return;
				next = change( at( event ), event.altKey );
				strip.hidden = ! next;
				strip.classList.add( 'on' );
				if ( next ) showLoop( next );

			};
			const finish = event => {

				if ( event.pointerId !== pointerId ) return;
				window.removeEventListener( 'pointermove', move );
				window.removeEventListener( 'pointerup', finish );
				window.removeEventListener( 'pointercancel', finish );
				if ( event.type === 'pointerup' && next && ( next.start !== region?.start || next.end !== region?.end ) ) setLoop( next );
				else drawLanes();

			};
			window.addEventListener( 'pointermove', move );
			window.addEventListener( 'pointerup', finish );
			window.addEventListener( 'pointercancel', finish );

		}

		strip.onpointerdown = event => {

			if ( event.button !== 0 || event.shiftKey ) return;
			if ( recording || gesture ) return event.stopPropagation();
			const { start, end } = region, edge = [ ...strip.children ].indexOf( event.target );
			const from = viewStart + ( event.clientX - ruler.getBoundingClientRect().left ) / ruler.getBoundingClientRect().width * span;
			dragLoop( event, ( at, free ) => {

				if ( edge === 0 ) return { start: Math.min( loopFrame( at, free ), end - 1 ), end };
				if ( edge === 1 ) return { start, end: Math.max( loopFrame( at, free ), start + 1 ) };
				const to = loopFrame( Math.max( 0, start / fps + at - from ), free );
				return { start: to, end: Number( ( to + end - start ).toFixed( 4 ) ) };

			} );

		};
		ruler.ondblclick = event => { if ( ! event.shiftKey ) frameAll(); };

		function secondsAt( event, lane ) {

			const rect = lane.getBoundingClientRect();
			return snapTime( viewStart + MathUtils.clamp( ( event.clientX - rect.left ) / rect.width, 0, 1 ) * span );

		}

		ruler.onpointerdown = event => {

			if ( recording || event.button !== 0 ) return;
			if ( event.shiftKey ) {

				const rect = ruler.getBoundingClientRect(), from = viewStart + ( event.clientX - rect.left ) / rect.width * span;
				if ( ! gesture ) dragLoop( event, ( at, free ) => {

					const a = loopFrame( from, free ), b = loopFrame( Math.max( 0, at ), free );
					return Math.abs( b - a ) >= 1 ? { start: Math.min( a, b ), end: Math.max( a, b ) } : undefined;

				} );
				return;

			}
			ruler.setPointerCapture( event.pointerId );
			const at = clampRange( secondsAt( event, ruler ) );
			if ( music ) {

				// Hold the music while the playhead moves.
				resume = music.playing;
				music.pause();
				seek( at );
				return;

			}
			playing = false;
			time = at;
			previewing = true;
			signals.timelinePlaybackStarted.dispatch();
			pulse();
			refreshTransport();

		};
		ruler.onpointermove = event => { if ( ruler.hasPointerCapture( event.pointerId ) ) seek( clampRange( secondsAt( event, ruler ) ) ); };

		ruler.onpointerup = ruler.onpointercancel = () => {

			if ( resume ) music?.play();
			resume = false;

		};

		function dragTime( node, lane, original, min, max, apply, exclude ) {

			node.onpointerdown = event => {

				if ( recording || event.button !== 0 ) return;
				const anchor = event.clientX, width = lane.getBoundingClientRect().width;
				let next = original;
				node.setPointerCapture( event.pointerId );
				node.onpointermove = move => {

					next = MathUtils.clamp( snapDrag( original + ( move.clientX - anchor ) / width * span, span, width, exclude ), min, max );
					node.style.left = left( next );

				};
				node.onpointerup = () => {

					node.onpointermove = null;
					if ( next !== original ) apply( next );

				};
				node.onpointercancel = () => {

					node.onpointermove = null;
					node.style.left = left( original );

				};

			};

		}

		// A clip or key: a click selects it, and a drag moves everything selected with it.
		function dragChosen( node, lane, original, least, exclude, click, move ) {

			let by, dragged = false;
			node.onclick = event => {

				if ( ! dragged && ! recording ) click( event );
				dragged = false;

			};
			node.onpointerdown = event => {

				if ( recording || event.button !== 0 ) return;
				const width = lane.getBoundingClientRect().width;
				const nodes = node.classList.contains( 'chosen' ) ? lanes.querySelectorAll( ( node.dataset.strip ? '.scene-timeline-clip' : '.scene-timeline-key' ) + '.chosen' ) : [ node ];
				dragged = false;
				node.setPointerCapture( event.pointerId );
				const shift = pixels => { for ( const item of nodes ) item.style.translate = pixels && pixels + 'px'; };
				const finish = () => {

					node.onpointermove = node.onpointerup = node.onpointercancel = null;
					shift( '' );

				};
				node.onpointermove = drag => {

					if ( ! dragged && Math.abs( drag.clientX - event.clientX ) < 3 ) return;
					dragged = true;
					by = Math.max( least, snapDrag( original + ( drag.clientX - event.clientX ) / width * span, span, width, exclude ) - original );
					shift( by / span * width );

				};
				node.onpointerup = () => {

					finish();
					if ( dragged && by ) move( by );

				};
				node.onpointercancel = finish;

			};

		}

		if ( setting( 'timelineShowMarkers', true ) && markers().length ) {

			const lane = row( 'Markers', 'scene-timeline-markers' );
			lane.onclick = event => {

				if ( event.target !== lane ) return;
				markerSelection = new Set();
				drawLanes();

			};
			const locked = setting( 'timelineLockMarkers', false );
			for ( const marker of markers() ) {

				const mark = element( 'button', lane );
				mark.type = 'button';
				mark.className = 'scene-timeline-marker';
				mark.innerHTML = icon( marker.camera ? 'camera' : 'marker' );
				element( 'span', mark, marker.name );
				mark.title = marker.name + ' · frame ' + marker.frame + ( marker.camera ? ' · ' + ( context.object( marker.camera )?.name || 'missing camera' ) : '' );
				mark.setAttribute( 'aria-pressed', String( markerSelection.has( marker.id ) ) );
				mark.style.left = left( marker.frame / data().fps );
				mark.onclick = event => {

					if ( event.shiftKey ) markerSelection.has( marker.id ) ? markerSelection.delete( marker.id ) : markerSelection.add( marker.id );
					else markerSelection = new Set( [ marker.id ] );
					drawLanes();

				};
				if ( ! locked ) dragTime( mark, lane, marker.frame / data().fps, 0, Infinity, at => {

					const frame = Math.round( at * data().fps );
					markerSelection = new Set( [ marker.id ] );
					modify( 'Move marker', doc => { doc.markers = doc.markers.map( item => item.id === marker.id ? { ...item, frame } : item ); } );

				}, marker );

			}

		}
		if ( music?.duration && ( mode === 'timeline' || mode === 'nla' ) ) {

			const bar = element( 'div', row( music.name || 'Music' ), music.name );
			bar.className = 'scene-timeline-clip transport-clip';
			bar.style.left = left( 0 );
			bar.style.width = music.duration / span * 100 + '%';

		}
		// A song repeats for as long as the timeline runs.
		if ( ! music && ( mode === 'timeline' || mode === 'nla' ) ) for ( const song of songs ) {

			if ( ! ( song.duration > 0 ) ) continue;
			const lane = row( song.name, 'scene-timeline-song' );
			const until = song.loop ? Math.max( song.duration, playbackEnd() ) : song.duration;
			for ( let at = 0; at < until - 1e-6 && lane.childElementCount < 200; at += song.duration ) {

				const bar = element( 'button', lane, at ? '' : song.name );
				bar.type = 'button';
				bar.className = 'scene-timeline-clip transport-clip song-clip';
				bar.classList.toggle( 'repeat', at > 0 );
				bar.title = song.name + ' · ' + Number( ( song.duration / barSeconds( meter() ) ).toFixed( 2 ) ) + ' bars. Click to open its code.';
				bar.style.left = left( at );
				bar.style.width = Math.min( song.duration, until - at ) / span * 100 + '%';
				bar.onclick = () => song.open?.();

			}

		}
		if ( mode === 'nla' ) drawStrips( {
			container: lanes, row, doc: data(), left, span, selection: strips, snap: snapDrag, locked: !! recording,
			select: ( id, extend ) => {

				if ( extend && strips.has( id ) && strips.size > 1 ) {

					strips.delete( id );
					if ( selection === id ) selection = [ ...strips ].at( - 1 );

				} else {

					const kept = extend ? [ ...strips ] : [];
					selectClip( id );
					strips = new Set( [ ...kept, id ] );

				}
				refresh();

			},
			move: moveStrips,
			edit: ( id, name, change ) => {

				if ( ! strips.has( id ) ) selectClip( id );
				modify( name, doc => change( findStrip( doc, id ), patch => editStrip( doc, id, patch ) ) );

			},
			setTrack: ( layer, patch ) => modify( 'Edit track', doc => editTrack( doc, layer, patch ) ),
			renameTrack: async ( layer, current ) => {

				const name = await appPrompt( 'Track name', current, { title: 'Rename Track' } );
				if ( name != null && name !== current ) modify( 'Rename track', doc => editTrack( doc, layer, { name } ) );

			}
		} );
		else if ( mode === 'dope' ) {

			lanes.append( dope.dom );
			dope.show( { root: dopeRows(), selection: keySelection, start: viewStart, span, time, header: ruler.parentElement.offsetHeight, above: lanes.querySelector( '.scene-timeline-markers' )?.offsetHeight ?? 0, filtered: !! keyFilter.value } );

		} else if ( mode === 'curves' ) {

			lanes.append( curves.dom );
			curves.show( { root: dopeRows(), doc: data(), selection: keySelection, active: selection, channel: selection && channel && groupId( selection, channel ), start: viewStart, span, time,
				header: ruler.parentElement.offsetHeight, above: lanes.querySelector( '.scene-timeline-markers' )?.offsetHeight ?? 0, filtered: !! keyFilter.value } );

		} else for ( const entry of data().clips ) {

			const chosen = strips.has( entry.id );
			const lane = row( entry.name, chosen ? 'selected' : '' );
			const clipButton = button( lane, entry.name, null );
			clipButton.dataset.strip = entry.id;
			clipButton.classList.add( 'scene-timeline-clip' );
			clipButton.classList.toggle( 'chosen', chosen );
			clipButton.classList.toggle( 'imported-clip', Boolean( entry.animation ) );
			clipButton.style.left = left( entry.start );
			clipButton.style.width = entry.duration / span * 100 + '%';
			const first = chosen ? Math.min( ...data().clips.filter( clip => strips.has( clip.id ) ).map( clip => clip.start ) ) : entry.start;
			dragChosen( clipButton, lane, entry.start, - first, entry, event => chooseStrip( entry.id, event ), by => moveStrips( entry.id, by ) );
			if ( ! chosen && entry.id !== selection ) continue;
			for ( const track of clipTracks( data(), entry ) ) {

				const object = context.object( track.target.object );
				const trackLane = row( ( object?.name || object?.type || 'Missing object' ) + ' · ' + targetLabel( track.target ), 'scene-timeline-track' );
				const id = targetId( track.target ), times = keySelection.get( groupId( entry.id, id ) )?.times;
				trackRows.push( { entry, track, lane: trackLane } );
				// Captured tracks hold thousands of keys. Draw what is in view, and
				// where keys crowd together only as many as can be told apart.
				const gap = track.keys.length > 200 ? 4 / Math.max( 1, trackLane.getBoundingClientRect().width ) * span : 0;
				const shown = track.keys.flatMap( key => clipSceneTimes( entry, key.time ).map( at => ( { key, at } ) ) )
					.filter( ( { at } ) => at >= viewStart - 1e-6 && at <= end + 1e-6 ).sort( ( a, b ) => a.at - b.at );
				let last = - Infinity;
				for ( const { key, at } of shown ) {

					if ( at - last < gap ) continue;
					last = at;
					const mark = button( trackLane, 'Keyframe ' + Math.round( at * data().fps ), null ), chosen = !! times?.has( key.time );
					mark.classList.add( 'scene-timeline-key', 'key-' + ( key.type || 'keyframe' ) );
					mark.classList.toggle( 'chosen', chosen );
					mark.setAttribute( 'aria-pressed', String( chosen ) );
					mark.style.left = left( at );
					dragChosen( mark, trackLane, at, entry.start - at, key, event => {

						const remove = event.ctrlKey || event.metaKey;
						if ( event.shiftKey || remove ) return selectKeys( selectionOf( [ { strip: entry.id, channel: id, times: new Set( [ key.time ] ) } ] ), remove || chosen ? 'remove' : 'add' );
						chooseKey( entry.id, id, key.time );
						seek( at );
						refresh();

					}, by => {

						if ( ! chosen ) chooseKey( entry.id, id, key.time );
						editKeys( 'Move keyframes', ( doc, keys ) => moveKeys( doc, keys, { offset: by } ) );

					} );

				}

			}

		}
		lanes.scrollTop = scroll;

	}

	function refresh() {

		syncKeys();
		// The scene's motion curves show the same selection.
		if ( drawnKeys !== keySelection || drawnStrip !== selection ) {

			[ drawnKeys, drawnStrip ] = [ keySelection, selection ];
			editor.motionCurves?.draw();

		}
		syncHeader();
		const previous = targetSelect.value;
		const selectedObjects = editor.selected ? [ editor.selected ] : editor.selector.selection;
		choices = selectedObjects.flatMap( object => availableTargets( object, editor.scripts ).map( target => ( {
			...target,
			option: selectedObjects.length < 2 ? target.label : ( object.name || object.type ) + ' · ' + target.label
		} ) ) );
		targetSelect.replaceChildren( new Option( choices.length ? 'Choose a parameter…' : 'Select an object', '' ),
			...choices.map( target => new Option( target.option, targetId( target ) ) ) );
		targetSelect.value = choices.some( target => targetId( target ) === previous ) ? previous : '';
		if ( ! targetSelect.value && choices.length === 1 ) targetSelect.value = choices[ 0 ] && targetId( choices[ 0 ] );
		syncParameterControls();
		fps.value = data().fps;
		inspector.replaceChildren();
		const entry = clip();
		if ( entry && ! recording ) {

			const edit = ( name, change ) => modify( name, doc => change( doc.clips.find( clip => clip.id === entry.id ), doc ) );
			const name = element( 'input', inspector );
			name.value = entry.name;
			name.setAttribute( 'aria-label', 'Clip name' );
			name.onchange = () => edit( 'Rename timeline clip', item => item.name = name.value.trim() || item.name );
			number( inspector, 'Start', entry.start, value => edit( 'Move timeline clip', item => item.start = snapTime( value ) ), 'any', 'history' );
			number( inspector, 'Length', entry.duration, value => edit( 'Resize timeline clip', item => {

				item.duration = Math.max( 1 / data().fps, snapTime( value ) );

			} ), 'any', 'toolMeasure' );
			button( inspector, 'Delete clip', () => deleteSelection( 'clip' ), 'delete' );
			if ( mode === 'nla' ) {

				for ( const [ operation, label ] of [ [ 'duplicate', 'Duplicate' ], [ 'split', 'Split' ], [ 'trimStart', 'Trim Start' ], [ 'trimEnd', 'Trim End' ] ] ) {

					const control = button( inspector, label, () => editClip( entry.id, operation, time ) );
					control.disabled = operation !== 'duplicate' && ( time < entry.start + 1 / data().fps - 1e-6 || time > entry.start + entry.duration - 1 / data().fps + 1e-6 );
					control.dataset.clipOperation = operation;

				}
				const values = stripValues( entry );
				const change = patch => modifyStrips( 'Edit strip', ( doc, id ) => editStrip( doc, id, patch ) );
				number( inspector, 'Scale', Number( values.scale.toFixed( 4 ) ), scale => change( { scale } ), 'any' );
				number( inspector, 'Repeat', Number( values.repeat.toFixed( 4 ) ), repeat => change( { repeat } ), 'any' );
				number( inspector, 'Layer', values.layer, layer => change( { layer } ) );
				number( inspector, 'Influence', values.influence, influence => change( { influence } ), 'any' );
				number( inspector, 'Fade In', entry.fadeIn ?? 0, fadeIn => change( { fadeIn } ), 'any' );
				number( inspector, 'Fade Out', entry.fadeOut ?? 0, fadeOut => change( { fadeOut } ), 'any' );

			}
			const selected = clipTracks( data(), entry ).find( track => targetId( track.target ) === channel )?.keys.find( key => key.time === keyTime );
			if ( selected ) {

				const track = ( item, doc = data() ) => clipTracks( doc, item ).find( track => targetId( track.target ) === channel );
				const find = ( item, doc ) => track( item, doc ).keys.find( key => key.time === keyTime );
				const value = element( 'input', inspector );
				value.type = typeof selected.value === 'number' ? 'number' : 'text';
				value.step = 'any';
				value.setAttribute( 'aria-label', 'Key value' );
				value.title = 'Key value';
				value.value = Array.isArray( selected.value ) ? selected.value.join( ', ' ) : selected.value;
				value.onchange = () => {

					const text = value.value;
					let next = text;
					if ( typeof selected.value === 'number' ) next = value.valueAsNumber;
					else if ( typeof selected.value === 'boolean' ) next = text === 'true' ? true : text === 'false' ? false : undefined;
					else if ( Array.isArray( selected.value ) ) next = text.split( ',' ).map( part => part.trim() ? Number( part ) : NaN );
					if ( next === undefined || typeof next === 'number' && ! Number.isFinite( next ) ||
						Array.isArray( next ) && ( next.length !== selected.value.length || ! next.every( Number.isFinite ) ) ||
						typeof selected.value === 'string' && /^#[\da-f]{6}$/i.test( selected.value ) && ! /^#[\da-f]{6}$/i.test( text ) ) return refresh();
					edit( 'Set keyframe value', ( item, doc ) => find( item, doc ).value = next );

				};
				number( inspector, 'Key time', clipSceneTime( entry, keyTime ), value => edit( 'Move keyframe', ( item, doc ) => {

					const key = find( item, doc );
					const lane = track( item, doc );
					const at = MathUtils.clamp( snapTime( value ), item.start, item.start + item.duration );
					const next = clipSourceTime( item, at );
					moveTimelineKey( lane, key, next );
					keyTime = next;

				} ), 'any', 'frame' );
				const interpolation = element( 'select', inspector );
				interpolation.disabled = holdsValue( track( entry ).target, selected.value );
				interpolation.setAttribute( 'aria-label', 'Keyframe interpolation' );
				interpolation.replaceChildren( new Option( 'Linear', 'linear' ), new Option( 'Ease in/out', 'ease' ), new Option( 'Hold', 'hold' ), new Option( 'Bézier', 'bezier' ),
					...EASING_CURVES.map( name => new Option( name[ 0 ].toUpperCase() + name.slice( 1 ), name ) ) );
				interpolation.options[ 3 ].disabled = typeof selected.value === 'string' || track( entry ).target.property === 'quaternion';
				if ( Number.isFinite( selected.value ) ) {

					for ( const [ property, label ] of [ [ 'inTangent', 'Incoming slope' ], [ 'outTangent', 'Outgoing slope' ] ] ) {

						number( inspector, label, selected[ property ] ?? '', slope =>
							edit( 'Edit keyframe tangent', ( item, doc ) => {

								const key = find( item, doc );
								key.handles = 'free';
								key[ property ] = MathUtils.clamp( slope, -1e8, 1e8 );

							} ), 'any' );

					}

				}
				interpolation.value = selected.interpolation;
				interpolation.onchange = () => modify( 'Set keyframe interpolation', doc => setKeyStyle( doc, [ { strip: entry.id, channel, times: new Set( [ keyTime ] ) } ], { interpolation: interpolation.value } ) );
				button( inspector, 'Delete keyframe', () => deleteSelection( 'key' ), 'delete' );

			}

		}
		if ( mode !== 'drivers' ) drawLanes();
		refreshEditorView();
		refreshTransport();
		refreshTimelineKeyControls( editor.timeline );

	}

	function syncParameterControls() {

		const target = chosenTarget();
		const available = target && timelineBinding( context, target );
		armButton.disabled = ! available || !! recording;
		armButton.setAttribute( 'aria-pressed', String( !! target && armed.has( targetId( target ) ) ) );
		keyButton.disabled = ! ( available || armed.size ) || !! recording;
		rec.disabled = ! ( available || armed.size || recording );
		armedList.replaceChildren();
		for ( const target of armed.values() ) {

			const object = context.object( target.object );
			const name = ( object?.name || object?.type || 'Missing object' ) + ' · ' + targetLabel( target );
			const item = button( armedList, name + ' ×', () => toggleArmed( target ) );
			item.title = 'Disarm ' + name;
			item.setAttribute( 'aria-label', item.title );
			item.disabled = !! recording;

		}
		chooser.sync();
		// The second row is only there for armed parameters and the clip in hand.
		params.hidden = mode !== 'drivers' && ! armed.size && ! inspector.childElementCount;

	}
	targetSelect.onchange = () => {

		syncParameterControls();
		if ( mode === 'drivers' ) refreshDrivers();

	};
	for ( const signal of [ signals.objectSelected, signals.scriptAdded, signals.scriptRemoved, signals.materialChanged,
		signals.sceneBackgroundChanged, signals.sceneFogChanged, signals.geometryChanged ] ) signal.add( refresh );
	signals.scriptChanged.add( ( script, attribute ) => {

		if ( attribute !== 'paramValues' && attribute !== 'favoriteParams' && attribute !== 'hiddenParams' ) refresh();

	} );
	signals.objectChanged.add( ( object, attribute ) => {

		if ( object === editor.scene && attribute === 'userData' ) {

			if ( previewing && ! recording ) pulse();
			refresh();

		}

	} );
	// Navigate the timeline: the wheel or a pinch zooms at the pointer, a sideways swipe or Shift+wheel
	// pans, an up-and-down swipe scrolls the rows, and the middle button drags, as in Blender.
	lanes.addEventListener( 'wheel', event => {

		if ( event.target.closest( 'input, select, textarea' ) ) return;
		const rect = lanes.querySelector( '.scene-timeline-ruler > div' )?.getBoundingClientRect();
		if ( ! rect ) return;
		const gesture = readWheel( event );
		event.preventDefault();
		if ( gesture.zoom ) return zoomView( gesture.zoom, MathUtils.clamp( ( event.clientX - rect.left ) / rect.width, 0, 1 ) );
		if ( gesture.x ) panView( gesture.x );
		if ( gesture.y ) lanes.scrollTop += gesture.y;

	}, { passive: false } );
	lanes.addEventListener( 'mousedown', event => { if ( event.button === 1 ) event.preventDefault(); } );
	lanes.addEventListener( 'pointerdown', event => {

		if ( event.button !== 1 ) return;
		event.preventDefault();
		event.stopPropagation();
		const x0 = event.clientX, y0 = event.clientY, top = lanes.scrollTop;
		const { start, span } = viewWindow(), width = laneWidth();
		const zoom = event.ctrlKey; // Ctrl+middle drag zooms, as in Blender
		lanes.classList.add( 'panning' );
		const move = drag => {

			if ( zoom ) {

				const factor = Math.exp( ( drag.clientX - x0 ) * 0.01 );
				setViewWindow( { start: start + span * ( 1 - 1 / factor ) / 2, span: span / factor } );

			} else {

				setViewWindow( { start: start - ( drag.clientX - x0 ) / width * span, span } );
				lanes.scrollTop = top - ( drag.clientY - y0 );

			}

		};
		const up = () => {

			lanes.classList.remove( 'panning' );
			window.removeEventListener( 'pointermove', move );
			window.removeEventListener( 'pointerup', up );

		};
		window.addEventListener( 'pointermove', move );
		window.addEventListener( 'pointerup', up );

	}, true );

	function reset() {

		view = null;
		stop();
		runtime.drop();
		armed.clear();
		selectClip();
		refresh();

	}
	signals.projectLoaded.add( reset );
	signals.editorCleared.add( reset );
	signals.historyChanged.add( () => {

		// An edit can change what a simulation depends on.
		runtime.invalidate();
		if ( previewing && ! isPlaying() && ! recording && ! gesture && runtime.simulated !== usesArmaturePhysics( editor.scene ) || runtime.shown.size && ! isPlaying() ) pulse();

	} );
	signals.startPlayer.add( stop );
	UINumber.evaluate = text => evaluateNumber( text, { scene: editor.scene } );
	editor.timeline = {
		physics: runtime, rebase: command => runtime.rebase( command ),
		context, tick, hold, insertKey, toggleKey, autoKeyCommand, keyState: inspectorKeyState, toggleArmed,
		canEditSelection: () => ! recording && Boolean( clip() ), clearSelection, deleteSelection,
		compact: () => stageHeight( compactHeight ),
		refreshKeyControls: () => refreshTimelineKeyControls( editor.timeline ),
		get recording() { return Boolean( recording ); },
		get playing() { return playing; },
		get time() { return time; },
		// Between frames too, for clocks that run apart from them.
		get timeNow() { return isPlaying() ? time + ( performance.now() - tickedAt ) / 1000 * direction * editor.timeline.speed : time; },
		get forward() { return direction > 0; },
		get waiting() { return Boolean( waiting ); },
		// A MIDI clock that keeps the time, and its tempo.
		get master() { return clockRan; },
		get clockTempo() { return clockTempo; },
		// How fast it runs: 1 is real time.
		get speed() { return music ? 1 : pace(); },
		get previewing() { return previewing; },
		get view() { return mode; },
		attach, seek, setView, editClip, setDriver, driverFor, togglePlayback,
		// Music that plays along with the timeline and lies on it from its start.
		// song: { name, duration, loop, tempo?, signature?, open?(), follow( time, playing ), error() },
		// read each time. error is how far its sound is ahead, in seconds, or undefined.
		// Returns { changed, remove }; call changed when the name, length or tempo did.
		addMusic( song ) {

			songs.add( song );
			refresh();
			return { changed: refresh, remove() { song.follow( time, false ); songs.delete( song ); refresh(); } };

		},
		get meter() { return meter(); },
		setMeter,
		get end() { return playbackEnd(); },
		get range() { return playBounds(); },
		// Edit the timeline document as one undo step, for agent tools and add-ons.
		edit: ( name, change ) => {

			if ( recording || gesture ) throw new Error( 'Stop recording to edit the timeline.' );
			let result;
			modify( name, doc => { result = change( doc ); } );
			return structuredClone( result );

		},
		chain: ( ids, options ) => editor.timeline.edit( 'Place strips end to end', doc => chainStrips( doc, ids, runtime, options ) ),
		plant: ( ids, options ) => editor.timeline.edit( 'Plant feet', doc => plantStrips( doc, ids, runtime, MathUtils.generateUUID, options ) ),
		sources: stripSources,
		get curves() { return curves; },
		// For the scene's tools: is the pointer over animation curves, and does the brush work there?
		get overCurves() { return mode === 'curves' && curves.hovered; },
		get sculptsCurves() { return brushOn && this.overCurves; },
		get redrawsCurves() { return penOn && this.overCurves; },
		// The keys and curves that the scene's motion curves share with the timeline's views.
		get keySelection() { return keySelection; },
		get activeStrip() { return clip()?.id; },
		selectKeys, activateKey, openKeyMenu,
		setKeys: ( name, edits ) => modify( name, doc => {

			for ( const { strip, channel, keys } of edits ) clipTracks( doc, findStrip( doc, strip ) ).find( track => targetId( track.target ) === channel ).keys = keys;

		} ),
		syncBrush, useBrush,
		togglePencil: () => useBrush( penOn ? '' : 'pencil' ),
		toolPie() {

			if ( ! this.overCurves ) return;
			return { label: 'Curve tool', choices: [ [ 'Select', 'toolSelect', () => useBrush( '' ), ! brushOn && ! penOn ],
				[ 'Pencil', 'freehandDraw', () => useBrush( 'pencil' ), penOn ],
				...animationBrushes.map( ( [ id, label, glyph ] ) => [ label, glyph, () => useBrush( id ), brushOn && curveBrush === id ] ) ] };

		},
		trace, // reads where objects are at other times
		read: target => timelineBinding( context, target )?.read(), objectOf: uuid => context.object( uuid ),
		commands: {
			animationPlayReverse: () => togglePlayback( - 1 ), frameStepBack: () => stepFrame( - 1 ), frameStepForward: () => stepFrame( 1 ),
			keyframePrevious: () => jumpKeyframe( - 1 ), keyframeNext: () => jumpKeyframe( 1 ),
			rewind, frameJumpStart: () => jumpEndpoint( false ), frameJumpEnd: () => jumpEndpoint( true ),
			// One set of keys acts on the selected markers, or else on the selected strips or keyframes.
			markerAdd: addMarker, markerRename: renameMarker,
			markerDelete: deleteChosen, timelineDelete: deleteChosen, timelineDeleteBack: deleteChosen,
			markerDuplicate: () => markerSelection.size ? duplicateMarkers() : actsOnKeys() ? duplicateKeys() : ! showsKeys() && strips.size && duplicateStrips( false ),
			keysCopy: () => actsOnKeys() ? copySelectedKeys() : copySelectedStrips(),
			keysPaste: () => copiedStrips && ! showsKeys() ? pasteCopiedStrips() : pasteCopiedKeys(), timelineBoxSelect: boxSelect.arm,
			timelineSelectAll: () => selectAllIn( 'all' ), timelineSelectNone: () => selectAllIn( 'none' ), timelineInvertSelection: () => selectAllIn( 'invert' ),
			stripDuplicateLinked: () => { if ( mode === 'nla' ) duplicateStrips( true ); },
			stripSplit: () => { if ( mode === 'nla' ) splitStrips(); },
			stripMute: () => { if ( mode === 'nla' ) toggleMute(); },
			markerBindCamera: bindCamera, timelineFrameAll: frameAll, timelineShowSeconds: () => showTimeAs( setting( 'timelineShowSeconds', false ) && ! showsBars() ? 'frames' : 'seconds' ),
			timelineShowBars: () => showTimeAs( showsBars() ? 'frames' : 'bars' ),
			loopToggle: toggleLoop, loopSetStart: () => setLoopEdge( 'start' ), loopSetEnd: () => setLoopEdge( 'end' ),
			loopSelection, loopClear: clearLoop, loopFrame: frameLoop,
			playbackSlower: () => stepSpeed( - 1 ), playbackFaster: () => stepSpeed( 1 ), playbackNormal: () => setSpeed( 1 ),
			frameSetStart: () => setRange( 'start', frameNow() ), frameSetEnd: () => setRange( 'end', frameNow() )
		},
		withBase: callback => runtime.withBase( callback ),
		addImported: ( object, clip ) => modify( 'Add imported animation clip', doc => newClip( doc,
			{ object: object.uuid, name: clip.name || 'Imported animation', duration: clip.duration, uuid: clip.uuid } ) )
	};
	editor.animationCommands = { animationPlay: togglePlayback, animationPause: pause, pauseOrReset, animationStop: stopOnStep };
	watchTimelineFields( document );
	refresh();
	return container;

}

export { Animation };
