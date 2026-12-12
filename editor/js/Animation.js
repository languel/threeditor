import { MathUtils } from 'three';
import { UIPanel } from './libs/ui.js';
import { icon } from './Glyphs.js?v=ground-glyph-2';
import { MultiCmdsCommand } from './commands/MultiCmdsCommand.js?v=user-data-section-2';
import { autoKeySamples } from './animation/TimelineAutoKey.js?v=addons-r1';
import { SetValueCommand } from './commands/SetValueCommand.js';
import { availableTargets, authoredParam, discreteTarget, timelineBinding } from '../../engine/animation/TimelineBindings.js';
import { movieEnd, movieSequence } from './animation/MovieSequence.js?v=structure-solve';
import { clipSceneTime, clipSourceTime, editTimelineClip, putKey, targetId, timelineData, timelineEnd } from '../../engine/animation/TimelineData.js';
import { TimelineRuntime } from '../../engine/animation/TimelineRuntime.js';
import { refreshTimelineKeyControls, watchTimelineFields } from './animation/TimelineKeyControl.js?v=ground-glyph-2';

import { createCurveView } from './animation/AnimationCurveView.js';
import { compileExpression } from '../../engine/nodes/MathExpression.js';
import { expressionMath } from '../../engine/nodes/ValueNodes.js';

function moveTimelineKey( track, key, time ) {

	track.keys = track.keys.filter( other => other.time !== key.time && Math.abs( other.time - time ) >= 1e-6 );
	track.keys.push( { ...key, time } );
	track.keys.sort( ( a, b ) => a.time - b.time );

}

function trackAt( clip, target ) {

	const id = targetId( target );
	return clip?.tracks?.find( track => targetId( track.target ) === id );

}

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
	const viewSelect = element( 'select', bar );
	viewSelect.setAttribute( 'aria-label', 'Animation editor view' );
	viewSelect.replaceChildren( new Option( 'Timeline', 'timeline' ), new Option( 'Dope Sheet', 'dope' ),
		new Option( 'Curve Editor', 'curves' ), new Option( 'Nonlinear Animation', 'nla' ), new Option( 'Drivers', 'drivers' ) );
	const lanes = element( 'div', panel );
	lanes.className = 'scene-timeline-lanes';

	let time = 0, playing = false, recording = null, previewing = false, loop = false;
	let selection, channel, keyTime, draft, lastFrame;
	let mode = 'timeline';
	const curveControls = element( 'div', panel );
	curveControls.className = 'scene-timeline-bar';
	const curveClip = element( 'select', curveControls );
	curveClip.setAttribute( 'aria-label', 'Curve clip' );
	curveClip.onchange = () => { selectClip( curveClip.value ); refresh(); };
	const curveTrack = element( 'select', curveControls );
	curveTrack.setAttribute( 'aria-label', 'Curve track' );
	curveTrack.onchange = () => { channel = curveTrack.value; keyTime = undefined; refresh(); };
	const curve = createCurveView( ( key, at ) => { keyTime = key; seek( at ); refresh(); } );
	panel.append( curve.dom );
	const drivers = element( 'div', panel );
	drivers.className = 'animation-driver-list';
	const driverStatus = element( 'output', drivers );
	driverStatus.setAttribute( 'role', 'status' );
	viewSelect.onchange = () => setView( viewSelect.value );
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
	const runtime = new TimelineRuntime( context );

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
	button( bar, 'Stop timeline', stop, 'stop' );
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
	const loopButton = button( bar, 'Loop timeline', () => {

		loop = ! loop;
		loopButton.setAttribute( 'aria-pressed', String( loop ) );

	}, 'loop' );
	loopButton.setAttribute( 'aria-pressed', 'false' );
	const frame = number( bar, 'Frame', 0, value => seek( Math.max( 0, value ) / data().fps ), '1', 'frame' );
	frame.min = 0;
	const fps = number( bar, 'FPS', 30, value => modify( 'Set timeline frame rate', doc => doc.fps = Math.min( 120, Math.max( 1, Math.round( value ) ) ) ), '1', 'frameRate' );
	fps.min = 1;
	fps.max = 120;
	button( bar, 'Add clip', () => {

		modify( 'Add parameter clip', doc => newClip( doc ) );

	}, 'add' );

	const targetSelect = element( 'select', params );
	targetSelect.setAttribute( 'aria-label', 'Timeline parameter' );
	const armButton = button( params, 'Arm parameter', () => toggleArmed( chosenTarget() ), 'add' );
	const keyButton = button( params, 'Insert keyframe', () => insertKey(), 'keyframe' );
	const armedList = element( 'div', params );
	armedList.className = 'scene-timeline-armed';
	const inspector = element( 'div', params );
	inspector.className = 'scene-timeline-inspector';
	const readout = element( 'output', bar );
	readout.setAttribute( 'aria-live', 'polite' );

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
		channel = keyTime = undefined;

	}

	function clearSelection() {

		if ( recording ) return;
		selectClip();
		refresh();

	}

	function deleteSelection( kind ) {

		const entry = clip();
		if ( ! entry || recording ) return;
		const track = entry.tracks.find( track => targetId( track.target ) === channel );
		const key = track?.keys.find( key => key.time === keyTime );
		if ( kind !== 'clip' && key ) {

			modify( 'Delete keyframe', doc => {

				const item = doc.clips.find( clip => clip.id === entry.id );
				const lane = item.tracks.find( track => targetId( track.target ) === channel );
				lane.keys = lane.keys.filter( item => item.time !== key.time );
				if ( ! lane.keys.length ) item.tracks.splice( item.tracks.indexOf( lane ), 1 );
				keyTime = undefined;

			} );

		} else if ( kind !== 'key' ) {

			modify( 'Delete timeline clip', doc => {

				doc.clips = doc.clips.filter( clip => clip.id !== entry.id );
				selectClip();

			} );

		}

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
		const samples = autoKeySamples( editor, command ).filter( ( { target } ) => timelineBinding( context, target ) );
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

		if ( recording ) return;
		const doc = structuredClone( data() );
		edit( doc );
		commit( doc, name );
		refresh();

	}

	function setView( view ) {

		if ( ! [ ...viewSelect.options ].some( option => option.value === view ) ) return;
		mode = viewSelect.value = view;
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

	function setDriver( target, expression ) {

		if ( recording ) throw new Error( 'Stop recording to edit a driver.' );
		const id = targetId( target );
		const source = expression?.trim();
		if ( source ) {

			if ( source.length > 256 || discreteTarget( target ) || ! Number.isFinite( timelineBinding( context, target )?.read() ) ) {

				throw new Error( 'Drivers require a numeric parameter and an expression up to 256 characters.' );

			}
			compileExpression( source, expressionMath() );
			target = stableTarget( target );

		}
		modify( source ? 'Set animation driver' : 'Remove animation driver', doc => {

			doc.drivers = ( doc.drivers || [] ).filter( driver => ! [ id, targetId( target ) ].includes( targetId( driver.target ) ) );
			if ( source ) doc.drivers.push( { target, expression: source } );

		} );

	}

	function numericTracks() {

		return ( clip()?.tracks ?? [] ).filter( track => track.keys.length && track.keys.every( key => Number.isFinite( key.value ) ) );

	}

	function refreshCurve() {

		curve.update( clip(), numericTracks().find( track => targetId( track.target ) === channel ), keyTime, time );

	}

	function refreshDrivers() {

		const target = chosenTarget();
		const entries = data().drivers ?? [];
		const current = target && entries.find( driver => targetId( driver.target ) === targetId( target ) );
		const usable = target && ! discreteTarget( target ) && Number.isFinite( timelineBinding( context, target )?.read() ) && ! recording;
		drivers.replaceChildren( driverStatus );
		driverStatus.textContent = usable ? 'X = seconds, Y = frame, Z = animated value.' : 'Choose a numeric Timeline parameter.';
		const expression = element( 'input', drivers );
		expression.type = 'text';
		expression.maxLength = 256;
		expression.placeholder = 'z + sin(x * tau)';
		expression.setAttribute( 'aria-label', 'Driver expression' );
		expression.value = current?.expression ?? '';
		expression.disabled = ! usable;
		const save = button( drivers, 'Save Driver', () => {

			try { setDriver( target, expression.value ); }
			catch ( error ) { driverStatus.textContent = error.message; }

		} );
		save.disabled = ! usable;
		expression.onkeydown = event => { if ( event.key === 'Enter' ) save.click(); };
		for ( const driver of entries ) {

			const row = element( 'div', drivers );
			const owner = context.object( driver.target.object );
			const label = ( owner?.name || owner?.type || 'Missing object' ) + ' · ' + ( driver.target.label || driver.target.property );
			element( 'span', row, label + ' = ' + driver.expression );
			button( row, 'Remove Driver', () => setDriver( driver.target ) ).disabled = !! recording;

		}

	}

	function refreshEditorView() {

		const graph = mode === 'curves';
		curveControls.hidden = curve.dom.hidden = ! graph;
		drivers.hidden = mode !== 'drivers';
		lanes.hidden = graph || mode === 'drivers';
		if ( graph ) {

			curveClip.replaceChildren( new Option( 'Choose a clip…', '' ), ...data().clips.map( clip => new Option( clip.name, clip.id ) ) );
			curveClip.value = selection ?? '';
			curveTrack.replaceChildren( new Option( 'Choose a numeric track…', '' ),
				...numericTracks().map( track => new Option( track.target.label, targetId( track.target ) ) ) );
			curveTrack.value = channel ?? '';

		}
		if ( mode === 'drivers' ) refreshDrivers();

	}

	function playbackEnd() {

		return Math.max( timelineEnd( data() ), movieEnd( movieSequence( editor.scene ) ) ) || ( data().drivers?.length ? 10 : 0 );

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

	function keyTargets( target ) {

		const targets = target ? [ target ].flat() : armed.size ? [ ...armed.values() ] : [ chosenTarget() ];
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

		return track?.keys.find( key => Math.abs( clipSceneTime( entry, key.time ) - snapTime( time ) ) < 1e-6 );

	}

	function keyState( target ) {

		const binding = timelineBinding( context, target );
		const entry = editClipFor( target );
		const animated = data().clips.some( clip => trackAt( clip, target ) );
		return { available: !! binding && ! recording, animated, keyed: !! keyAtFrame( trackAt( entry, target ), entry ),
			armed: armed.has( targetId( target ) ), value: binding?.read() };

	}

	function inspectorKeyState( target ) {

		if ( ! Array.isArray( target ) ) return keyState( target );
		const states = target.map( keyState );
		return { available: states.some( state => state.available ), animated: states.some( state => state.animated ),
			keyed: states.length && states.every( state => state.keyed ), armed: states.length && states.every( state => state.armed ),
			value: states[ 0 ]?.value };

	}

	function editClipFor( target ) {

		const selected = clip();
		if ( selected && ! selected.animation ) return selected;
		const at = snapTime( time );
		return data().clips.findLast( entry => at >= entry.start && at <= entry.start + entry.duration && trackAt( entry, target ) );

	}

	function toggleKey( property ) {

		if ( ! property || recording ) return;
		const targets = keyTargets( property );
		const entries = targets.map( target => {

			const entry = editClipFor( target );
			const key = keyAtFrame( trackAt( entry, target ), entry );
			return { target, entry, key };

		} );
		if ( ! entries.length ) return;
		if ( entries.some( entry => ! entry.key ) ) return insertKey( property );
		if ( selection !== entries[ 0 ].entry.id ) selectClip( entries[ 0 ].entry.id );
		modify( entries.length === 1 ? 'Delete keyframe' : 'Delete keyframes', doc => {

			for ( const { target, entry, key } of entries ) {

				const clip = doc.clips.find( item => item.id === entry.id );
				const track = trackAt( clip, target );
				track.keys = track.keys.filter( item => item.time !== key.time );
				if ( ! track.keys.length ) clip.tracks.splice( clip.tracks.indexOf( track ), 1 );

			}

		} );
		pulse();

	}

	function recordKey( doc, target, value, at, continuous = false ) {

		let entry = doc.clips.find( clip => clip.id === selection && ! clip.animation );
		if ( ! entry || at < entry.start ) entry = newClip( doc );
		const relative = clipSourceTime( entry, at );
		entry.duration = Math.max( entry.duration, at - entry.start + 1 / doc.fps );
		let track = trackAt( entry, target );
		if ( ! track ) {

			track = { target, keys: [] };
			entry.tracks.push( track );

		}
		const interpolation = holdsValue( target, value ) ? 'hold' : 'linear';
		putKey( track, relative, value, interpolation );
		if ( ! continuous ) {

			channel = targetId( target );
			keyTime = relative;

		}

	}

	function insertKey( property ) {

		if ( recording ) return;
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

		if ( recording ) return;
		playing = false;
		time = at;
		previewing = true;
		signals.timelinePlaybackStarted.dispatch();
		pulse();
		refreshTransport();

	}

	function pulse() {

		runtime.apply( data(), time );
		signals.timelineFrameChanged.dispatch();
		refreshTimelineKeyControls( editor.timeline );

	}

	function stop() {

		if ( recording ) finishRecord();
		playing = previewing = false;
		time = 0;
		runtime.clear();
		signals.timelineFrameChanged.dispatch();
		refreshTimelineKeyControls( editor.timeline );
		refreshTransport();

	}

	function togglePlayback() {

		if ( recording ) return finishRecord();
		const end = playbackEnd();
		if ( ! end ) return;
		playing = ! playing;
		if ( playing ) signals.timelinePlaybackStarted.dispatch();
		else signals.timelineFrameChanged.dispatch();
		if ( playing && time >= end ) time = 0;
		previewing = true;
		refreshTransport();

	}

	function toggleRecord() {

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
		signals.timelinePlaybackStarted.dispatch();
		refresh();

	}

	function finishRecord() {

		const title = recording.channels.length === 1 ? recording.channels[ 0 ].target.label : recording.channels.length + ' parameters';
		recording = null;
		playing = false;
		const doc = draft;
		draft = null;
		commit( doc, 'Record ' + title );
		refresh();

	}

	function tick( delta ) {

		if ( ! playing ) return false;
		time += delta;
		if ( recording ) {

			const f = Math.floor( time * draft.fps );
			if ( f > recording.frame ) {

				for ( const sample of recording.channels ) {

					const value = sample.binding.read();
					const text = JSON.stringify( value );
					if ( value === undefined || text === sample.last ) continue;
					const track = trackAt( clip(), sample.target );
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

			const end = playbackEnd();
			if ( time >= end && loop ) time %= end || 1;
			else if ( time >= end ) {

				time = end;
				playing = false;

			}

		}
		runtime.apply( data(), time, recording?.ids );
		if ( recording && Math.floor( time * 10 ) !== Math.floor( ( time - delta ) * 10 ) ) drawLanes();
		refreshTransport();
		refreshTimelineKeyControls( editor.timeline );
		const currentFrame = Math.round( time * data().fps );
		if ( currentFrame !== lastFrame ) {
			lastFrame = currentFrame;
			refreshTimelineKeyControls( editor.timeline );
		}
		return true;

	}

	function refreshTransport() {

		if ( document.activeElement !== frame ) frame.value = Math.round( time * data().fps );
		play.innerHTML = icon( playing ? 'pause' : 'play' );
		play.setAttribute( 'aria-label', playing ? 'Pause timeline' : 'Play timeline' );
		play.title = play.getAttribute( 'aria-label' );
		rec.setAttribute( 'aria-pressed', String( !! recording ) );
		rec.lastElementChild.textContent = recording ? 'Stop recording' : 'Record';
		rec.title = recording ? 'Stop recording' : 'Record parameter';
		rec.setAttribute( 'aria-label', rec.title );
		readout.textContent = recording ? recording.channels.map( sample => sample.target.label ).join( ', ' ) : '';
		if ( mode === 'curves' ) refreshCurve();
		const entry = clip();
		for ( const control of inspector.querySelectorAll( '[data-clip-operation]:not([data-clip-operation="duplicate"])' ) ) {

			const step = 1 / data().fps;
			control.disabled = ! entry || time < entry.start + step - 1e-6 || time > entry.start + entry.duration - step + 1e-6;

		}
		for ( const marker of lanes.querySelectorAll( '.scene-timeline-playhead' ) ) marker.style.left = 100 * time / visibleEnd() + '%';

	}

	function visibleEnd() {

		return Math.max( 10, Math.ceil( playbackEnd() ), Math.ceil( time ) );

	}

	function drawLanes() {

		const scroll = lanes.scrollTop;
		lanes.replaceChildren();
		const end = visibleEnd();
		const row = ( name, classes = '' ) => {

			const line = element( 'div', lanes );
			line.className = 'scene-timeline-row ' + classes;
			const label = element( 'span', line, name );
			label.title = name;
			const lane = element( 'div', line );
			const marker = element( 'span', lane );
			marker.className = 'scene-timeline-playhead';
			marker.style.left = time / end * 100 + '%';
			return lane;

		};
		const ruler = row( 'Time', 'scene-timeline-ruler' );
		const step = Math.max( 1, Math.ceil( end / 10 ) );
		lanes.style.setProperty( '--timeline-tick', ( step / end * 100 ) + '%' );
		for ( let i = 0; i <= end; i += step ) {

			const tick = element( 'span', ruler, i + 's' );
			tick.style.left = i / end * 100 + '%';

		}
		function secondsAt( event, lane ) {

			const rect = lane.getBoundingClientRect();
			return snapTime( MathUtils.clamp( ( event.clientX - rect.left ) / rect.width, 0, 1 ) * end );

		}

		ruler.onpointerdown = event => {

			if ( recording || event.button !== 0 ) return;
			ruler.setPointerCapture( event.pointerId );
			const at = secondsAt( event, ruler );
			playing = false;
			time = at;
			previewing = true;
			signals.timelinePlaybackStarted.dispatch();
			pulse();
			refreshTransport();

		};
		ruler.onpointermove = event => { if ( ruler.hasPointerCapture( event.pointerId ) ) seek( secondsAt( event, ruler ) ); };

		function dragTime( node, lane, original, min, max, apply ) {

			node.onpointerdown = event => {

				if ( recording || event.button !== 0 ) return;
				const anchor = event.clientX, width = lane.getBoundingClientRect().width;
				let next = original;
				node.setPointerCapture( event.pointerId );
				node.onpointermove = move => {

					next = MathUtils.clamp( snapTime( original + ( move.clientX - anchor ) / width * end ), min, max );
					node.style.left = next / end * 100 + '%';

				};
				node.onpointerup = () => {

					node.onpointermove = null;
					if ( next !== original ) apply( next );

				};
				node.onpointercancel = () => {

					node.onpointermove = null;
					node.style.left = original / end * 100 + '%';

				};

			};

		}

		for ( const entry of data().clips ) {

			const lane = row( entry.name, entry.id === selection ? 'selected' : '' );
			const clipButton = button( lane, entry.name, null );
			clipButton.classList.add( 'scene-timeline-clip' );
			clipButton.classList.toggle( 'imported-clip', Boolean( entry.animation ) );
			clipButton.style.left = entry.start / end * 100 + '%';
			clipButton.style.width = entry.duration / end * 100 + '%';
			clipButton.onclick = () => {

				if ( recording ) return;
				selectClip( entry.id );
				refresh();

			};
			dragTime( clipButton, lane, entry.start, 0, Infinity, start => {

				selectClip( entry.id );
				modify( 'Move timeline clip', doc => doc.clips.find( clip => clip.id === entry.id ).start = start );

			} );
			if ( mode === 'nla' || mode !== 'dope' && entry.id !== selection ) continue;
			for ( const track of entry.tracks ) {

				const object = context.object( track.target.object );
				const trackLane = row( ( object?.name || object?.type || 'Missing object' ) + ' · ' + track.target.label, 'scene-timeline-track' );
				const id = targetId( track.target );
				for ( const key of track.keys ) {

					const at = clipSceneTime( entry, key.time );
					if ( at < entry.start - 1e-6 || at > entry.start + entry.duration + 1e-6 ) continue;
					const mark = button( trackLane, 'Keyframe ' + Math.round( ( clipSceneTime( entry, key.time ) ) * data().fps ), () => {

						if ( recording ) return;
						selection = entry.id;
						channel = id;
						keyTime = key.time;
						seek( clipSceneTime( entry, key.time ) );
						refresh();

					} );
					mark.classList.add( 'scene-timeline-key' );
					mark.setAttribute( 'aria-pressed', String( channel === id && keyTime === key.time ) );
					mark.style.left = ( clipSceneTime( entry, key.time ) ) / end * 100 + '%';
					dragTime( mark, trackLane, clipSceneTime( entry, key.time ), entry.start, entry.start + entry.duration, at => {

						selection = entry.id;
						channel = id;
						keyTime = clipSourceTime( entry, at );
						modify( 'Move keyframe', doc => {

							const edit = trackAt( doc.clips.find( clip => clip.id === entry.id ), track.target );
							moveTimelineKey( edit, key, keyTime );

						} );

					} );

				}

			}

		}
		lanes.scrollTop = scroll;

	}

	function refresh() {

		if ( mode === 'curves' && ! numericTracks().some( track => targetId( track.target ) === channel ) ) {

			const track = numericTracks()[ 0 ];
			channel = track && targetId( track.target );
			keyTime = undefined;

		}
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

			const edit = ( name, change ) => modify( name, doc => change( doc.clips.find( clip => clip.id === entry.id ) ) );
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
				for ( const [ key, label, defaultValue, min, max ] of [
					[ 'layer', 'Layer', 0, -99, 99 ], [ 'influence', 'Influence', 1, 0, 1 ],
					[ 'fadeIn', 'Fade In', 0, 0, entry.duration ], [ 'fadeOut', 'Fade Out', 0, 0, entry.duration ]
				] ) {

					number( inspector, label, entry[ key ] ?? defaultValue, value => edit( 'Edit clip blend',
						item => item[ key ] = MathUtils.clamp( key === 'layer' ? Math.round( value ) : value, min, max ) ), 'any' );

				}

			}
			const selected = entry.tracks.find( track => targetId( track.target ) === channel )?.keys.find( key => key.time === keyTime );
			if ( selected ) {

				const track = item => item.tracks.find( track => targetId( track.target ) === channel );
				const find = item => track( item ).keys.find( key => key.time === keyTime );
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
					edit( 'Set keyframe value', item => find( item ).value = next );

				};
				number( inspector, 'Key time', clipSceneTime( entry, keyTime ), value => edit( 'Move keyframe', item => {

					const key = find( item );
					const lane = track( item );
					const at = MathUtils.clamp( snapTime( value ), item.start, item.start + item.duration );
					const next = clipSourceTime( item, at );
					moveTimelineKey( lane, key, next );
					keyTime = next;

				} ), 'any', 'frame' );
				const interpolation = element( 'select', inspector );
				interpolation.disabled = holdsValue( track( entry ).target, selected.value );
				interpolation.setAttribute( 'aria-label', 'Keyframe interpolation' );
				interpolation.replaceChildren( new Option( 'Linear', 'linear' ), new Option( 'Ease in/out', 'ease' ), new Option( 'Hold', 'hold' ) );
				if ( Number.isFinite( selected.value ) ) {

					interpolation.add( new Option( 'Bézier', 'bezier' ) );
					for ( const [ property, label ] of [ [ 'inTangent', 'Incoming slope' ], [ 'outTangent', 'Outgoing slope' ] ] ) {

						number( inspector, label, selected[ property ] ?? '', slope =>
							edit( 'Edit keyframe tangent', item => find( item )[ property ] = MathUtils.clamp( slope, -1e8, 1e8 ) ), 'any' );

					}

				}
				interpolation.value = selected.interpolation;
				interpolation.onchange = () => edit( 'Set keyframe interpolation', item => find( item ).interpolation = interpolation.value );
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
			const name = ( object?.name || object?.type || 'Missing object' ) + ' · ' + target.label;
			const item = button( armedList, name + ' ×', () => toggleArmed( target ) );
			item.title = 'Disarm ' + name;
			item.setAttribute( 'aria-label', item.title );
			item.disabled = !! recording;

		}

	}
	targetSelect.onchange = () => {

		syncParameterControls();
		if ( mode === 'drivers' ) refreshDrivers();

	};
	for ( const signal of [ signals.objectSelected, signals.scriptAdded, signals.scriptRemoved, signals.materialChanged,
		signals.sceneBackgroundChanged, signals.sceneFogChanged, signals.geometryChanged ] ) signal.add( refresh );
	signals.scriptChanged.add( ( script, attribute ) => {

		if ( attribute !== 'paramValues' && attribute !== 'favoriteParams' ) refresh();

	} );
	signals.objectChanged.add( ( object, attribute ) => {

		if ( object === editor.scene && attribute === 'userData' ) {

			if ( previewing && ! recording ) pulse();
			refresh();

		}

	} );
	function reset() {

		stop();
		armed.clear();
		selectClip();
		refresh();

	}
	signals.projectLoaded.add( reset );
	signals.editorCleared.add( reset );
	signals.startPlayer.add( stop );
	editor.timeline = {
		tick, insertKey, toggleKey, autoKeyCommand, keyState: inspectorKeyState, toggleArmed,
		canEditSelection: () => ! recording && Boolean( clip() ), clearSelection, deleteSelection,
		compact: () => stageHeight( compactHeight ),
		refreshKeyControls: () => refreshTimelineKeyControls( editor.timeline ),
		get recording() { return Boolean( recording ); },
		get playing() { return playing; },
		get time() { return time; },
		get view() { return mode; },
		seek, setView, editClip, setDriver,
		withBase: callback => runtime.withBase( callback ),
		addImported: ( object, clip ) => modify( 'Add imported animation clip', doc => newClip( doc,
			{ object: object.uuid, name: clip.name || 'Imported animation', duration: clip.duration, uuid: clip.uuid } ) )
	};
	editor.animationCommands = { animationPlay: togglePlayback, animationPause: () => { if ( recording ) finishRecord(); playing = false; signals.timelineFrameChanged.dispatch(); refreshTransport(); }, animationStop: stop };
	watchTimelineFields( document );
	refresh();
	return container;

}

export { Animation };
