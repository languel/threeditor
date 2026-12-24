import { MathUtils } from 'three';
import { glyphButton } from '../modeling/ModelControls.js?v=launch';
import { mediaSourceTime } from './MovieSequence.js?v=structure-solve';
import { defaultStabilization, insertMovieTrackPoint, MAX_MOVIE_TRACKS, sampleMovieTrack, STABILIZATION_MODES } from '../../../engine/animation/MovieTrackingData.js';
import { trackMovieFeature } from './MovieTrackingJob.js?v=structure-solve';
import { createMoviePlanesEditor } from './MoviePlanesEditor.js?v=addons-r1';
import { findMovieReconstruction, openMovieAlignment, reconstructionLandmarks } from './MovieReconstruction.js?v=user-data-section-2';
import { timelineData } from '../../../engine/animation/TimelineData.js';
import { createMovieCamera, createStructureMovieCamera } from './MovieCameraTools.js?v=user-data-section-2';

const colors = [ '#ffb969', '#76dcff', '#9dde8a', '#f4a9de', '#fff381' ];

export function createMovieTrackingEditor( { editor, toolbar, controlsBefore, monitor, canvas, playback, commit, changed } ) {

	const controls = document.createElement( 'div' );
	controls.className = 'movie-tracking-controls node-graph-toolbar';
	controlsBefore.before( controls );
	const overlay = document.createElement( 'canvas' );
	overlay.className = 'movie-tracking-overlay';
	overlay.setAttribute( 'aria-label', 'Feature markers' );
	monitor.append( overlay );
	const ctx = overlay.getContext( '2d' );
	let strip, active = false, trackID, placement, frame, job, progress, solvedCamera, closed = false;
	const sourceTime = () => frame?.ready ? frame.time : Math.max( strip.offset, mediaSourceTime( strip, playback.time ) );
	const sceneTime = time => strip.start + ( time - strip.offset ) / strip.rate;
	const selectedTrack = () => strip?.tracking?.tracks.find( track => track.id === trackID );

	function button( parent, text, action ) {

		const control = document.createElement( 'button' );
		control.type = 'button';
		control.textContent = text;
		control.onclick = action;
		parent.append( control );
		return control;

	}

	function label( text, input, parent = controls ) {

		const wrapper = document.createElement( 'label' );
		wrapper.append( text, input );
		parent.append( wrapper );
		return input;

	}

	function select( text, options, parent ) {

		const input = document.createElement( 'select' );
		input.setAttribute( 'aria-label', text );
		for ( const [ name, value ] of options ) input.add( new Option( name, value ?? name ) );
		return label( text, input, parent );

	}

	function number( text, min, max, step, value, parent ) {

		const input = document.createElement( 'input' );
		input.type = 'number';
		[ input.min, input.max, input.step, input.value ] = [ min, max, step, value ];
		return label( text, input, parent );

	}

	function check( text ) {

		const input = document.createElement( 'input' );
		input.type = 'checkbox';
		return label( text, input );

	}

	const toggle = glyphButton( button( toolbar, '', () => {

		if ( ! active && strip?.kind !== 'video' ) return;
		active = ! active;
		setMarkerPlacement( null );
		planes.disarm();
		if ( ! active ) job?.abort();
		changed();

	} ), 'Track Motion', 'target' );
	const tracks = select( 'Feature', [] );
	const add = button( controls, 'New Marker', () => arm( 'new' ) );
	const correct = button( controls, 'Set Marker', () => arm( 'current' ) );
	const removePoint = button( controls, 'Delete Marker', () => update( 'Delete movie marker', tracking => {

		const track = tracking.tracks.find( track => track.id === trackID );
		track.points = track.points.filter( point => Math.abs( point.time - sourceTime() ) > 1e-5 );

	} ) );
	const remove = button( controls, 'Remove Track', () => update( 'Remove movie feature track', tracking => {

		tracking.tracks = tracking.tracks.filter( track => track.id !== trackID );
		if ( tracking.planes ) tracking.planes = tracking.planes.filter( plane => ! plane.tracks.includes( trackID ) );

	} ) );
	const previousFrame = button( controls, 'Previous Frame', () => step( -1 ) );
	const nextFrame = button( controls, 'Next Frame', () => step( 1 ) );
	const name = label( 'Track Name', document.createElement( 'input' ) );
	name.maxLength = 80;
	name.onchange = () => update( 'Rename movie feature track', tracking => {

		const track = tracking.tracks.find( track => track.id === trackID );
		if ( name.value.trim() ) track.name = name.value.trim();

	} );
	const use = check( 'Use Track for Stabilization' );
	use.onchange = () => update( 'Choose stabilization track', tracking => {

		tracking.tracks.find( track => track.id === trackID ).stabilize = use.checked;

	} );
	const solveTrack = check( 'Use Track for 3D Solve' );
	solveTrack.onchange = () => update( 'Choose 3D camera solve track', tracking => {

		tracking.tracks.find( track => track.id === trackID ).solve = solveTrack.checked;

	} );
	const advanced = document.createElement( 'details' );
	const summary = document.createElement( 'summary' );
	summary.textContent = 'Tracking Settings';
	const advancedControls = document.createElement( 'div' );
	advancedControls.className = 'node-graph-toolbar';
	advanced.append( summary, advancedControls );
	const pattern = number( 'Pattern', 10, 48, 1, 18, advancedControls );
	const search = number( 'Search', 8, 64, 1, 40, advancedControls );
	const threshold = number( 'Minimum Match', 0, 1, .01, .75, advancedControls );
	const match = select( 'Match', [ [ 'Previous Frame', 'previous' ], [ 'Anchor Frame', 'anchor' ] ], advancedControls );
	const frames = number( 'Run Limit', 1, 1200, 1, 300, advancedControls );
	const clearBefore = button( advancedControls, 'Clear Earlier Samples', () => clearSamples( -1 ) );
	const clearAfter = button( advancedControls, 'Clear Later Samples', () => clearSamples( 1 ) );
	const back = button( controls, 'Track Backward', () => run( 'backward' ) );
	const forward = button( controls, 'Track Forward', () => run( 'forward' ) );
	const cancel = button( controls, 'Cancel', () => job?.abort() );
	const enable = check( 'Stabilize' );
	const mode = select( 'Mode', STABILIZATION_MODES.map( name => [ name ] ) );
	const influence = number( 'Influence', 0, 1, .01, 1 );
	const zoom = check( 'Auto Zoom' );
	const limit = number( 'Zoom Limit', 1, 4, .01, 2 );
	const anchor = button( controls, 'Set Anchor Here', () => update( 'Set stabilization anchor', tracking => {

		tracking.stabilization.reference = sourceTime();

	} ) );
	const notice = document.createElement( 'output' );
	notice.setAttribute( 'role', 'status' );
	controls.append( advanced );
	const planes = createMoviePlanesEditor( controls, {
		update, redraw: draw, report: message => { notice.textContent = message; }, solve: solveCamera, viewCamera,
		place( active ) {

			if ( active ) setMarkerPlacement( null );
			overlay.toggleAttribute( 'data-place-marker', active || !! placement );

		}
	} );
	const structure = document.createElement( 'details' );
	const structureTitle = document.createElement( 'summary' );
	structureTitle.textContent = '3D Camera Solve';
	const structureControls = document.createElement( 'div' );
	structureControls.className = 'node-graph-toolbar';
	structure.append( structureTitle, structureControls );
	const verticalFov = number( 'Vertical FOV (°)', 5, 170, 'any', 50, structureControls );
	const baseline = number( 'Seed Distance', .0001, 1e6, 'any', 1, structureControls );
	const maxError = number( 'Max Error (%)', .01, 25, 'any', 1, structureControls );
	const landmarks = label( 'Add Landmarks', document.createElement( 'input' ), structureControls );
	const outputCamera = label( 'Use for Output', document.createElement( 'input' ), structureControls );
	landmarks.type = outputCamera.type = 'checkbox';
	landmarks.checked = true;
	const structureOptions = document.createElement( 'details' );
	const optionsTitle = document.createElement( 'summary' );
	optionsTitle.textContent = 'Seed Frames and Lens';
	const options = document.createElement( 'div' );
	options.className = 'node-graph-toolbar';
	structureOptions.append( optionsTitle, options );
	const seedA = number( 'Seed A (s)', 0, 1e6, 'any', '', options );
	const seedB = number( 'Seed B (s)', 0, 1e6, 'any', '', options );
	seedA.placeholder = seedB.placeholder = 'Auto';
	const markA = button( options, 'Set A Here', () => { seedA.value = sceneTime( sourceTime() ).toFixed( 6 ); } );
	const markB = button( options, 'Set B Here', () => { seedB.value = sceneTime( sourceTime() ).toFixed( 6 ); } );
	const lensFields = [
		[ 'shiftX', 'Center X Shift', -.5, .5 ], [ 'shiftY', 'Center Y Shift', -.5, .5 ],
		[ 'k1', 'K1', -4, 4 ], [ 'k2', 'K2', -4, 4 ], [ 'k3', 'K3', -4, 4 ], [ 'p1', 'P1', -1, 1 ], [ 'p2', 'P2', -1, 1 ]
	].map( ( [ key, title, min, max ] ) => [ key, number( title, min, max, 'any', 0, options ) ] );
	const runStructure = button( structureControls, 'Reconstruct Camera', () => {

		if ( ! strip || ! frame?.ready || job ) return;
		solveCamera( {
			strip: strip.id, aspect: frame.width / frame.height, fov: verticalFov.valueAsNumber, baseline: baseline.valueAsNumber,
			tolerance: maxError.valueAsNumber / 100, guide: landmarks.checked, useForOutput: outputCamera.checked,
			keyframeA: seedA.value ? seedA.valueAsNumber : undefined, keyframeB: seedB.value ? seedB.valueAsNumber : undefined,
			...Object.fromEntries( lensFields.map( ( [ key, input ] ) => [ key, input.valueAsNumber ] ) )
		}, createStructureMovieCamera );

	} );
	const currentReconstruction = () => strip && findMovieReconstruction( editor.scene, strip.id );
	const viewStructure = button( structureControls, 'View Solved Camera', () => {

		const group = currentReconstruction();
		const camera = group && editor.cameras[ group.userData.movieReconstruction.camera ];
		if ( ! camera ) return;
		const clips = timelineData( editor.scene ).clips.filter( clip => clip.animation?.object === camera.uuid );
		const start = clips.length ? Math.min( ...clips.map( clip => clip.start ) ) : camera.userData.movieCameraSolve?.seedTimes?.[ 0 ] ?? strip.start;
		editor.timeline.seek( start );
		editor.setViewportCamera( camera.uuid, editor.viewportSplit ? 'director' : undefined );

	} );
	const align = button( structureControls, 'Align Reconstruction…', () => {

		try { openMovieAlignment( editor, currentReconstruction(), message => { notice.textContent = message; } ); }
		catch ( error ) { notice.textContent = error.message; }

	} );
	structure.append( structureOptions );
	controls.append( structure );
	controls.append( notice );
	for ( const [ input, property, read ] of [
		[ enable, 'enabled', () => enable.checked ], [ mode, 'mode', () => mode.value ],
		[ influence, 'influence', () => influence.valueAsNumber ], [ zoom, 'autoZoom', () => zoom.checked ],
		[ limit, 'zoomLimit', () => limit.valueAsNumber ]
	] ) {

		input.onchange = () => update( 'Edit movie stabilization', tracking => {

			const value = read();
			if ( typeof value === 'number' && ! Number.isFinite( value ) ) return;
			tracking.stabilization[ property ] = typeof value === 'number' ?
				MathUtils.clamp( value, Number( input.min ), Number( input.max ) ) : value;

		} );

	}

	async function solveCamera( request, create = createMovieCamera ) {

		if ( job ) return;
		const controller = job = new AbortController();
		changed();
		try {

			solvedCamera = await create( editor, request, ( { phase, solved, count, frame } ) => {

				const label = phase === 'seed' ? 'Checking keyframe pair ' : phase === 'refine' ? 'Refining frame ' : 'Solving frame ';
				notice.textContent = label + frame + ' / ' + count + ( phase === 'seed' ? '' : ' · ' + solved + ' accepted' );

			}, controller.signal );
			notice.textContent = 'Camera created · ' + solvedCamera.accepted + ' frames · ' +
				( solvedCamera.error * 100 ).toFixed( 2 ) + '% RMS error' +
				( solvedCamera.estimatedLens ? ' · ' + solvedCamera.fov.toFixed( 1 ) + '° vertical FOV' : '' ) +
				( solvedCamera.landmarkCount ? ' · ' + solvedCamera.landmarkCount + ' landmarks' : '' ) +
				( solvedCamera.rejected ? ' · ' + solvedCamera.rejected + ' rejected' : '' );

		} catch ( error ) {

			notice.textContent = error.name === 'AbortError' ? 'Camera solve cancelled.' : error.message;

		} finally {

			job = null;
			if ( ! closed ) changed();

		}

	}

	function viewCamera() {

		const camera = solvedCamera && editor.cameras[ solvedCamera.camera ];
		if ( ! camera ) {

			notice.textContent = 'Create a solved camera first.';
			return;

		}
		editor.timeline.seek( solvedCamera.clips[ 0 ].start );
		editor.setViewportCamera( camera.uuid, editor.viewportSplit ? 'director' : undefined );

	}

	function update( description, edit ) {

		if ( ! strip || job ) return;
		const id = strip.id;
		try {

			commit( description, doc => {

				const target = doc.strips.find( item => item.id === id );
				target.tracking ??= { tracks: [], stabilization: defaultStabilization( sourceTime() ) };
				target.tracking.stabilization ??= defaultStabilization( sourceTime() );
				edit( target.tracking );

			} );
			notice.textContent = '';

		} catch ( error ) {

			notice.textContent = error.message;

		}

	}

	function step( direction ) {

		if ( ! strip || job ) return;
		const frameDuration = 1 / playback.sequence.fps;
		const end = strip.start + strip.duration;
		playback.seek( MathUtils.clamp( playback.time + direction * frameDuration, strip.start, end ) );

	}

	function clearSamples( direction ) {

		const at = sourceTime();
		update( 'Clear movie track samples', tracking => {

			const track = tracking.tracks.find( item => item.id === trackID );
			track.points = track.points.filter( point => ( point.time - at ) * direction <= 1e-5 );

		} );

	}

	function arm( target ) {

		planes.disarm();
		setMarkerPlacement( placement === target ? null : target );
		notice.textContent = placement ? 'Click a distinct feature in the source image.' : '';

	}

	function setMarkerPlacement( target ) {

		placement = target;
		add.setAttribute( 'aria-pressed', String( placement === 'new' ) );
		correct.setAttribute( 'aria-pressed', String( placement === 'current' ) );
		overlay.toggleAttribute( 'data-place-marker', !! placement );

	}

	function draw( image = frame ) {

		frame = image;
		if ( ! active || ! image ) {

			ctx.clearRect( 0, 0, overlay.width, overlay.height );
			return;

		}
		if ( overlay.width !== canvas.width ) overlay.width = canvas.width;
		if ( overlay.height !== canvas.height ) overlay.height = canvas.height;
		ctx.clearRect( 0, 0, overlay.width, overlay.height );
		if ( ! image.ready ) return;
		const scale = Math.max( .01, Math.min( overlay.clientWidth / overlay.width, overlay.clientHeight / overlay.height ) );
		const at = image.time;
		const xy = point => [ image.x + point.x * image.width, image.y + point.y * image.height ];
		planes.draw( ctx, image, scale );
		for ( const [ index, track ] of ( strip?.tracking?.tracks ?? [] ).entries() ) {

			const current = track.id === trackID;
			const point = current && progress && Math.abs( progress.time - at ) < .05 ? progress : sampleMovieTrack( track, at );
			if ( ! point ) continue;
			const [ x, y ] = xy( point );
			ctx.strokeStyle = colors[ index % colors.length ];
			ctx.lineWidth = ( current ? 2 : 1 ) / scale;
			const radius = ( current ? 7 : 5 ) / scale;
			if ( current ) {

				const recent = track.points.filter( point => point.time >= at - .5 && point.time <= at );
				ctx.globalAlpha = .55;
				ctx.beginPath();
				for ( const previous of recent ) ctx.lineTo( ...xy( previous ) );
				ctx.lineTo( x, y );
				ctx.stroke();
				ctx.globalAlpha = 1;

			}
			ctx.strokeRect( x - radius, y - radius, radius * 2, radius * 2 );
			ctx.fillStyle = ctx.strokeStyle;
			ctx.font = 11 / scale + 'px system-ui';
			ctx.fillText( track.name, x + radius + 3 / scale, y - radius );

		}

	}

	function syncFrame() {

		const track = selectedTrack();
		const point = track && frame?.ready ? sampleMovieTrack( track, frame.time ) : undefined;
		back.disabled = forward.disabled = ! point || !! job;
		add.disabled = ! frame?.ready || !! job || ( strip?.tracking?.tracks.length ?? 0 ) >= MAX_MOVIE_TRACKS;
		correct.disabled = ! track || ! frame?.ready || !! job;
		removePoint.disabled = ! track?.points.some( point => Math.abs( point.time - sourceTime() ) < 1e-5 ) || !! job;
		anchor.disabled = ! strip?.tracking?.tracks.some( item => item.stabilize && sampleMovieTrack( item, sourceTime() ) ) || !! job;
		previousFrame.disabled = ! strip || playback.time <= strip.start + 1e-6 || !! job;
		nextFrame.disabled = ! strip || playback.time >= strip.start + strip.duration - 1e-6 || !! job;
		planes.setFrame( frame );
		runStructure.disabled = ! frame?.ready || !! job || ( strip?.tracking?.tracks.filter( track => track.solve !== false && track.points.length >= 2 ).length ?? 0 ) < 8;
		markA.disabled = markB.disabled = ! frame?.ready || !! job;

	}

	overlay.onpointerdown = event => {

		if ( ! frame?.ready || ! active || job || event.button !== 0 ) return;
		const rect = overlay.getBoundingClientRect();
		const scale = Math.min( rect.width / overlay.width, rect.height / overlay.height );
		const x = ( event.clientX - rect.left - ( rect.width - overlay.width * scale ) / 2 ) / scale;
		const y = ( event.clientY - rect.top - ( rect.height - overlay.height * scale ) / 2 ) / scale;
		const u = ( x - frame.x ) / frame.width, v = ( y - frame.y ) / frame.height;
		if ( u < 0 || u > 1 || v < 0 || v > 1 ) return;
		if ( planes.pick( u, v ) ) return;
		if ( ! placement ) {

			const hit = strip.tracking?.tracks.find( track => {

				const point = sampleMovieTrack( track, frame.time );
				return point && Math.hypot( ( point.x - u ) * frame.width, ( point.y - v ) * frame.height ) * scale < 10;

			} );
			if ( hit ) { trackID = hit.id; sync(); }
			return;

		}
		const mode = placement;
		const time = sourceTime();
		arm( mode );
		update( mode === 'new' ? 'Add movie feature track' : 'Correct movie marker', tracking => {

			let track = tracking.tracks.find( track => track.id === trackID );
			if ( mode === 'new' ) {

				track = { id: MathUtils.generateUUID(), name: 'Track ' + ( tracking.tracks.length + 1 ), stabilize: true, points: [] };
				tracking.tracks.push( track );
				trackID = track.id;

			}
			insertMovieTrackPoint( track, { time, x: u, y: v, confidence: 1, manual: true } );

		} );

	};

	async function run( direction ) {

		const track = selectedTrack();
		if ( ! strip || ! track || ! frame?.ready || job ) return;
		arm( placement );
		const request = {
			strip: strip.id, track: track.id, time: sourceTime(), direction,
			settings: { pattern: pattern.valueAsNumber, search: search.valueAsNumber, threshold: threshold.valueAsNumber,
				match: match.value, frames: frames.valueAsNumber }
		};
		const controller = job = new AbortController();
		changed();
		try {

			const result = await trackMovieFeature( editor, request, ( { step, steps, point } ) => {

				progress = point;
				notice.textContent = 'Tracking ' + step + ' / ' + steps + ' · ' + Math.round( point.confidence * 100 ) + '% match';
				if ( active && step % 4 === 0 ) playback.seek( sceneTime( point.time ) );

			}, controller.signal );
			if ( active ) playback.seek( sceneTime( result.time ) );
			notice.textContent = result.frames + ' frames tracked · ' + result.reason;

		} catch ( error ) {

			notice.textContent = error.name === 'AbortError' ? 'Tracking cancelled.' : error.message;

		} finally {

			job = progress = null;
			if ( ! closed ) changed();

		}

	}

	function sync() {

		const tracking = strip?.tracking;
		const settings = tracking?.stabilization ?? defaultStabilization( strip?.offset ?? 0 );
		tracks.replaceChildren( new Option( 'Choose a track…', '' ),
			...( tracking?.tracks ?? [] ).map( track => new Option( track.name, track.id ) ) );
		const track = selectedTrack();
		tracks.value = track?.id ?? '';
		name.value = track?.name ?? '';
		use.checked = track?.stabilize ?? false;
		solveTrack.checked = !! track && track.solve !== false;
		enable.checked = settings.enabled;
		mode.value = settings.mode;
		influence.value = settings.influence;
		zoom.checked = settings.autoZoom;
		limit.value = settings.zoomLimit;
		anchor.title = 'Anchor at ' + settings.reference.toFixed( 2 ) + ' seconds in the source';
		controls.hidden = overlay.hidden = ! active;
		toggle.disabled = ! active && strip?.kind !== 'video';
		toggle.setAttribute( 'aria-pressed', String( active ) );
		glyphButton( toggle, active ? 'Back to Sequence' : 'Track Motion', active ? 'left' : 'target' );
		for ( const input of controls.querySelectorAll( 'button, select, input' ) ) input.disabled = !! job;
		cancel.hidden = ! job;
		cancel.disabled = ! job;
		remove.disabled = name.disabled = use.disabled = solveTrack.disabled = clearBefore.disabled = clearAfter.disabled = ! track || !! job;
		planes.sync( strip, !! job );
		const group = currentReconstruction();
		viewStructure.disabled = !! job || ! group || ! editor.cameras[ group.userData.movieReconstruction.camera ];
		align.disabled = !! job || reconstructionLandmarks( group ).length < 3;
		syncFrame();
		draw();

	}

	tracks.onchange = () => { trackID = tracks.value; sync(); };
	playback.onTrackingFrame = image => { frame = image; draw(); syncFrame(); };
	return {
		button: toggle,
		get active() { return active; },
		get running() { return !! job; },
		setStrip( next ) {

			if ( strip?.id !== next?.id ) {

				job?.abort();
				strip = next;
				frame = null;
				trackID = next?.tracking?.tracks[ 0 ]?.id;
				placement = null;
				notice.textContent = '';
				seedA.value = seedB.value = '';

			} else strip = next;
			if ( strip?.kind !== 'video' ) active = false;
			if ( ! selectedTrack() ) trackID = strip?.tracking?.tracks[ 0 ]?.id;
			playback.setTrackingPreview( active ? strip.id : undefined );
			sync();

		},
		dispose() { closed = true; job?.abort(); playback.onTrackingFrame = null; }
	};

}
