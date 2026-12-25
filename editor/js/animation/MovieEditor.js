import { glyphButton } from '../modeling/ModelControls.js?v=launch';
import { MathUtils } from 'three';
import { storeSourceFiles } from '../ProjectAssets.js';
import { bindGraphHistory } from '../nodes/GraphWorkspace.js?v=midiparams';
import { loadMovieMedia, movieMetadata } from '../../../engine/animation/MovieMedia.js';
import { MoviePlayback } from './MoviePlayback.js?v=planar-overlays';
import { editMovieStrip, movieEnd, movieMediaKind, movieSequence, setMovieSequence } from './MovieSequence.js?v=structure-solve';
import { createMovieTrackingEditor } from './MovieTrackingEditor.js?v=midiparams';
import { moviePlaneOptions, resolveMoviePlane } from '../../../engine/animation/MoviePlanes.js';

export function openMovieEditor( editor ) {

	function element( tag, parent, text ) {

		const node = document.createElement( tag );
		if ( text ) node.textContent = text;
		parent.append( node );
		return node;

	}

	function button( parent, label, action ) {

		const node = element( 'button', parent, label );
		node.type = 'button';
		node.onclick = action;
		return node;

	}

	function field( parent, name, value, update, range ) {

		const label = element( 'label', parent, name );
		const input = element( 'input', label );
		input.setAttribute( 'aria-label', name );
		input.value = value;
		if ( range ) {

			input.type = 'number';
			[ input.min, input.max, input.step ] = range;

		}
		input.onchange = () => {

			try {

				const next = range ? input.valueAsNumber : input.value.trim();
				if ( range && ! Number.isFinite( next ) || ! range && ! next ) throw new Error( 'Enter a valid ' + name.toLowerCase() + '.' );
				update( range ? MathUtils.clamp( next, Number( input.min ), Number( input.max ) ) : next );

			} catch ( error ) {

				report( error.message );
				input.value = value;

			}

		};
		return input;

	}

	const panel = document.createElement( 'div' );
	panel.className = 'node-domain-editor movie-editor';
	const toolbar = element( 'div', panel );
	toolbar.className = 'node-graph-toolbar editor-2d-header';
	const file = element( 'input', toolbar );
	file.type = 'file';
	file.accept = 'image/*,video/*,audio/*';
	file.hidden = true;
	const addFile = glyphButton( button( toolbar, '', () => file.click() ), 'Import Media…', 'add' );
	const assets = element( 'select', toolbar );
	assets.setAttribute( 'aria-label', 'Project media' );
	const addAsset = glyphButton( button( toolbar, '', () => add( editor.sourceFiles.get( assets.value )?.file, assets.value ) ), 'Add Strip', 'film' );
	const play = glyphButton( button( toolbar, '', toggle ), 'Play', 'play' );
	element( 'span', toolbar ).className = 'editor-2d-target';
	const exportButton = glyphButton( button( toolbar, '', exportMovie ), 'Export Movie…', 'export' );
	const monitor = element( 'div', panel );
	monitor.className = 'movie-monitor';
	const canvas = element( 'canvas', monitor );
	canvas.setAttribute( 'aria-label', 'Movie playback preview' );
	const transport = element( 'div', panel );
	transport.className = 'node-graph-toolbar';
	const scrub = element( 'input', transport );
	scrub.type = 'range';
	scrub.min = 0;
	scrub.step = 'any';
	scrub.setAttribute( 'aria-label', 'Movie playhead' );
	scrub.oninput = () => {

		playback.pause();
		playback.seek( scrub.valueAsNumber );
		syncOperations();

	};
	const timeCode = element( 'output', transport );
	const strips = element( 'select', transport );
	strips.setAttribute( 'aria-label', 'Movie strip' );
	strips.onchange = () => { selected = strips.value; refresh(); };
	const tracks = element( 'div', panel );
	tracks.className = 'movie-tracks';
	const inspector = element( 'div', panel );
	inspector.className = 'node-graph-toolbar movie-inspector';
	const status = element( 'div', panel );
	status.className = 'node-graph-status';
	status.setAttribute( 'role', 'status' );
	const playback = new MoviePlayback( canvas, syncTransport, report );
	const tracking = createMovieTrackingEditor( { editor, toolbar, controlsBefore: tracks, monitor, canvas, playback, commit,
		changed: () => refresh() } );
	let selected, data, closed, busy, capture, importing, operations = [];

	function report( message ) {

		status.textContent = message;
		status.classList.add( 'is-error' );

	}

	function commit( message, edit ) {

		const next = structuredClone( movieSequence( editor.scene ) );
		edit( next );
		setMovieSequence( editor, next, message );

	}

	async function add( media, path ) {

		if ( ! media || importing || busy || tracking.active ) return;
		const kind = movieMediaKind( media );
		if ( ! kind ) return report( 'Choose a supported video, image, or audio file.' );
		if ( movieSequence( editor.scene ).strips.length >= 200 ) return report( 'The sequence can contain up to 200 strips.' );
		importing = true;
		const url = URL.createObjectURL( media );
		const probe = loadMovieMedia( kind, url );
		try {

			await movieMetadata( probe, kind );
			if ( closed || tracking.active ) return;
			const length = kind === 'image' ? 3 : probe.duration;
			if ( ! Number.isFinite( length ) || length <= 0 ) throw new Error( 'This file needs a finite duration.' );
			const key = path || storeSourceFiles( editor, { [ media.name.replaceAll( /[\\/]/g, '_' ) ]: media } ).get( media );
			selected = MathUtils.generateUUID();
			const start = Math.round( playback.time * data.fps ) / data.fps;
			const channel = Math.min( 32, 1 + Math.max( 0, ...data.strips.filter( strip =>
				strip.start < start + length && strip.start + strip.duration > start ).map( strip => strip.channel ) ) );
			commit( 'Add media strip', next => next.strips.push( {
				id: selected, name: media.name, path: key, kind, start, duration: length, offset: 0, rate: 1,
				channel, opacity: 1, volume: 1, fadeIn: 0, fadeOut: 0
			} ) );

		} catch ( error ) {

			report( error.message );

		} finally {

			URL.revokeObjectURL( url );
			if ( kind !== 'image' ) { probe.removeAttribute( 'src' ); probe.load(); }
			importing = false;

		}

	}
	file.onchange = () => {

		const media = file.files[ 0 ];
		file.value = '';
		if ( media ) add( media );

	};

	function syncTransport() {

		if ( ! data ) return;
		if ( ! busy ) glyphButton( play, playback.playing ? 'Pause' : 'Play', playback.playing ? 'pause' : 'play' );
		scrub.value = playback.time;
		const frame = Math.round( playback.time * data.fps );
		timeCode.textContent = playback.time.toFixed( 2 ) + ' s · frame ' + frame;
		tracks.style.setProperty( '--movie-playhead', ( playback.time / ( Number( scrub.max ) || 1 ) * 100 ) + '%' );

	}

	function syncOperations() {

		const strip = data.strips.find( strip => strip.id === selected );
		for ( const operation of operations ) {

			const at = Math.round( playback.time * data.fps ) / data.fps;
			operation.disabled = ! strip || at <= strip.start + 1e-6 || at >= strip.start + strip.duration - 1e-6;

		}

	}

	async function toggle() {

		if ( busy || tracking.active ) return;
		if ( playback.playing ) {

			playback.pause();
			syncTransport();
			syncOperations();
			return;

		}
		try {

			if ( data.strips.some( strip => strip.kind !== 'image' ) ) await playback.enableAudio();
			if ( ! closed && ! busy ) playback.play( syncOperations );

		} catch ( error ) {

			report( error.message );

		}

	}

	function drawTracks() {

		tracks.replaceChildren();
		const length = Number( scrub.max );
		const channels = Math.max( 3, ...data.strips.map( strip => strip.channel ) );
		for ( let channel = channels; channel >= 1; channel -- ) {

			const row = element( 'div', tracks );
			row.className = 'movie-track';
			element( 'span', row, String( channel ) ).setAttribute( 'aria-label', 'Channel ' + channel );
			const lane = element( 'div', row );
			lane.className = 'movie-lane';
			lane.onclick = event => {

				if ( event.target !== lane || busy ) return;
				const rect = lane.getBoundingClientRect();
				playback.pause();
				playback.seek( MathUtils.clamp( ( event.clientX - rect.left ) / rect.width * length, 0, length ) );
				syncOperations();

			};
			for ( const strip of data.strips.filter( strip => strip.channel === channel ) ) {

				const item = button( lane, strip.name, () => { selected = strip.id; refresh(); } );
				item.dataset.kind = strip.kind;
				item.setAttribute( 'aria-pressed', String( strip.id === selected ) );
				item.title = strip.name;
				item.style.left = 100 * strip.start / length + '%';
				item.style.width = 100 * strip.duration / length + '%';
				item.disabled = busy;
				item.onpointerdown = event => {

					if ( busy || event.button !== 0 ) return;
					const start = event.clientX;
					item.setPointerCapture( event.pointerId );
					item.onpointermove = move => {

						if ( Math.abs( move.clientX - start ) < 3 ) return;
						const at = Math.max( 0, strip.start + ( move.clientX - start ) / lane.clientWidth * length );
						item.style.left = 100 * at / length + '%';

					};
					const cancel = () => {

						item.onpointermove = item.onpointerup = item.onpointercancel = null;
						item.style.left = 100 * strip.start / length + '%';

					};
					item.onpointercancel = cancel;
					item.onpointerup = end => {

						cancel();
						if ( Math.abs( end.clientX - start ) < 3 ) return;
						const raw = strip.start + ( end.clientX - start ) / lane.clientWidth * length;
						selected = strip.id;
						commit( 'Move media strip', next => {

							const target = next.strips.find( other => other.id === selected );
							target.start = MathUtils.clamp( Math.round( raw * data.fps ) / data.fps, 0, 86400 - target.duration );

						} );

					};

				};

			}

		}

	}

	function refresh( updateMedia = false ) {

		if ( closed || busy ) return;
		const previous = data;
		data = movieSequence( editor.scene );
		const previousAsset = assets.value;
		assets.replaceChildren( new Option( 'Select project media…', '' ), ...[ ...editor.sourceFiles ].filter( ( [ , entry ] ) =>
			movieMediaKind( entry.file ) ).map( ( [ path, entry ] ) => new Option( entry.file.name, path ) ) );
		assets.value = previousAsset;
		assets.onchange = () => { addAsset.disabled = ! assets.value; };
		addAsset.disabled = ! assets.value;
		const strip = data.strips.find( item => item.id === selected );
		strips.replaceChildren( new Option( 'Select a strip…', '' ), ...data.strips.map( item => new Option( item.name, item.id ) ) );
		strips.value = strip?.id ?? '';
		tracking.setStrip( strip );
		const inspecting = tracking.active;
		scrub.min = inspecting ? strip.start : 0;
		scrub.max = inspecting ? strip.start + strip.duration : Math.max( 5, movieEnd( data ) );
		scrub.disabled = strips.disabled = tracking.running;
		if ( previous !== data ) playback.pause();
		if ( updateMedia || previous !== data ) playback.setSequence( data, editor.sourceFiles );
		else syncTransport();
		if ( inspecting && ( playback.time < strip.start || playback.time >= strip.start + strip.duration ) ) playback.seek( strip.start );
		play.disabled = exportButton.disabled = inspecting || data.strips.length === 0;
		addFile.disabled = assets.disabled = inspecting;
		if ( inspecting ) addAsset.disabled = true;
		tracks.hidden = inspector.hidden = inspecting;
		const missing = data.strips.filter( strip => ! editor.sourceFiles.has( strip.path ) );
		const unresolved = data.strips.filter( strip => strip.plane && ! resolveMoviePlane( data, strip.plane ) );
		status.classList.toggle( 'is-error', missing.length > 0 || unresolved.length > 0 );
		status.textContent = missing.length ? 'Missing media: ' + missing.map( strip => strip.name ).join( ', ' ) :
			unresolved.length ? 'Missing plane: ' + unresolved.map( strip => strip.name ).join( ', ' ) : '';
		if ( inspecting ) return;
		drawTracks();
		inspector.replaceChildren();
		operations = [];
		for ( const [ key, name, min, max ] of [ [ 'width', 'Width', 64, 3840 ], [ 'height', 'Height', 64, 2160 ], [ 'fps', 'FPS', 1, 60 ] ] ) {

			field( inspector, name, data[ key ], value => commit( 'Set movie output', next => { next[ key ] = Math.round( value ); } ), [ min, max, 1 ] );

		}
		if ( strip ) {

			const change = ( key, value ) => commit( 'Edit media strip', next => {

				const target = next.strips.find( item => item.id === strip.id );
				target[ key ] = key === 'channel' ? Math.round( value ) : value;

			} );
			field( inspector, 'Name', strip.name, value => change( 'name', value ) );
			const options = strip.kind === 'audio' ? [] :
				moviePlaneOptions( { strips: data.strips.filter( item => item.id !== strip.id && ! item.plane ) }, strip.plane ).slice( 1 );
			if ( options.length ) {

				const label = element( 'label', inspector, 'Attach to Plane' );
				const select = element( 'select', label );
				select.setAttribute( 'aria-label', 'Attach to Plane' );
				select.replaceChildren( new Option( 'None', '' ), ...options.map( ( [ value, name ] ) => new Option( name, value ) ) );
				select.value = strip.plane ?? '';
				select.onchange = () => {

					try { change( 'plane', select.value ); }
					catch ( error ) { select.value = strip.plane ?? ''; report( error.message ); }

				};

			}
			for ( const [ key, name, min, max, step = 'any' ] of [
				[ 'channel', 'Channel', 1, 32, 1 ], [ 'start', 'Start', 0, 86400 - strip.duration ],
				[ 'duration', 'Length', 1 / data.fps, 86400 - strip.start ], [ 'offset', 'Source Offset', 0, 86400 ],
				[ 'rate', 'Speed', .125, 8 ], [ 'opacity', 'Opacity', 0, 1 ], [ 'volume', 'Volume', 0, 1 ],
				[ 'fadeIn', 'Fade In', 0, strip.duration ], [ 'fadeOut', 'Fade Out', 0, strip.duration ]
			] ) {

				if ( strip.kind === 'audio' && key === 'opacity' || strip.kind === 'image' && [ 'volume', 'offset', 'rate' ].includes( key ) ) continue;
				field( inspector, name, strip[ key ], value => change( key, value ), [ min, max, step ] );

			}
			for ( const [ edit, label ] of [ [ 'split', 'Split' ], [ 'trimStart', 'Trim Start' ], [ 'trimEnd', 'Trim End' ], [ 'duplicate', 'Duplicate' ] ] ) {

				const action = button( inspector, label, () => {

					const at = Math.round( playback.time * data.fps ) / data.fps;
					try {

						commit( label + ' media strip', next => {

							const target = next.strips.find( item => item.id === strip.id );
							const result = editMovieStrip( next, target, edit, at, MathUtils.generateUUID );
							selected = result.id;

						} );

					} catch ( error ) {

						report( error.message );

					}

				} );
				if ( edit !== 'duplicate' ) operations.push( action );

			}
			button( inspector, 'Remove Strip', () => commit( 'Remove media strip', next => {

				next.strips = next.strips.filter( item => item.id !== strip.id );
				selected = null;

			} ) );

		}
		syncOperations();

	}

	async function exportMovie() {

		if ( busy ) { capture?.finish( false ); return; }
		if ( tracking.active ) return;
		if ( importing ) return report( 'Wait for the media to finish importing.' );
		if ( ! globalThis.MediaRecorder || ! canvas.captureStream ) return report( 'Movie export is unavailable in this browser.' );
		if ( data.strips.some( strip => ! editor.sourceFiles.has( strip.path ) ) ) return report( 'Restore missing source media before exporting.' );
		if ( data.strips.some( strip => strip.plane && ! resolveMoviePlane( data, strip.plane ) ) ) return report( 'Restore or clear missing plane attachments before exporting.' );
		busy = true;
		playback.pause();
		glyphButton( exportButton, 'Cancel Export', 'stop' );
		for ( const control of [ addFile, addAsset, assets, play, scrub, strips, tracking.button, ...inspector.querySelectorAll( 'input, select, button' ), ...tracks.querySelectorAll( 'button' ) ] ) control.disabled = true;
		status.classList.remove( 'is-error' );
		status.textContent = 'Recording the sequence in real time.';
		const previous = playback.time;
		let stream;
		function restore() {

			for ( const track of stream?.getVideoTracks() ?? [] ) track.stop();
			busy = false;
			capture = null;
			if ( closed ) return;
			addFile.disabled = assets.disabled = scrub.disabled = strips.disabled = false;
			glyphButton( exportButton, 'Export Movie…', 'export' );
			playback.seek( previous );
			refresh();

		}
		try {

			playback.preparePlaneRendering();
			if ( data.strips.some( strip => strip.kind !== 'image' ) ) await playback.enableAudio( true );
			if ( closed ) return;
			stream = canvas.captureStream( data.fps );
			if ( playback.recordAudio ) for ( const track of playback.recordAudio.stream.getAudioTracks() ) stream.addTrack( track );
			const mimeType = [ 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm' ]
				.find( type => MediaRecorder.isTypeSupported( type ) );
			const recorder = new MediaRecorder( stream, mimeType ? { mimeType } : undefined );
			let save = false;
			const chunks = [];
			recorder.ondataavailable = event => { if ( event.data.size ) chunks.push( event.data ); };
			recorder.onerror = event => { restore(); report( event.error?.message ?? 'Movie recording failed.' ); };
			recorder.onstop = () => {

				restore();
				if ( ! save || closed || ! chunks.length ) return;
				const mime = recorder.mimeType || chunks[ 0 ].type;
				const url = URL.createObjectURL( new Blob( chunks, { type: mime } ) );
				const link = document.createElement( 'a' );
				link.href = url;
				link.download = 'movie.' + ( mime.includes( 'mp4' ) ? 'mp4' : 'webm' );
				link.click();
				setTimeout( () => URL.revokeObjectURL( url ), 30000 );

			};
			capture = { finish( keep ) {

				save = keep;
				playback.pause();
				if ( recorder.state !== 'inactive' ) recorder.stop();

			} };
			playback.seek( 0 );
			recorder.start( 1000 );
			playback.play( () => capture?.finish( true ) );

		} catch ( error ) {

			restore();
			report( error.message );

		}

	}

	const sceneChanged = ( object, property ) => { if ( object === editor.scene && property === 'userData' ) refresh(); };
	const assetsChanged = () => refresh( true );
	editor.signals.objectChanged.add( sceneChanged );
	editor.signals.assetsChanged.add( assetsChanged );
	bindGraphHistory( editor, panel );
	refresh();
	editor.editWorkspace.mount( 'movie', null, panel, () => {

		closed = true;
		capture?.finish( false );
		tracking.dispose();
		playback.dispose();
		editor.signals.objectChanged.remove( sceneChanged );
		editor.signals.assetsChanged.remove( assetsChanged );

	} );

}
