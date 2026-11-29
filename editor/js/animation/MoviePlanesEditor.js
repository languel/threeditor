import { MathUtils } from 'three';
import { createMoviePlane, MAX_MOVIE_PLANES, PLANE_CORNERS, sampleMoviePlane } from './MoviePlanes.js?v=planar-compositor';

export function createMoviePlanesEditor( controls, { update, redraw, place, report } ) {

	const disclosure = document.createElement( 'details' );
	const summary = document.createElement( 'summary' );
	summary.textContent = 'Plane Tracking';
	const fields = document.createElement( 'div' );
	fields.className = 'node-graph-toolbar';
	disclosure.append( summary, fields );
	controls.append( disclosure );
	let strip, frame, blocked, planeID, placing = false;
	const planes = () => strip?.tracking?.planes ?? [];
	const selected = () => planes().find( plane => plane.id === planeID );

	function control( text, type = 'select' ) {

		const label = document.createElement( 'label' );
		const input = document.createElement( type );
		input.setAttribute( 'aria-label', text );
		label.append( text, input );
		fields.append( label );
		return input;

	}
	function action( text, run ) {

		const button = document.createElement( 'button' );
		button.type = 'button';
		button.textContent = text;
		button.onclick = run;
		fields.append( button );
		return button;

	}

	const picker = control( 'Plane' );
	const name = control( 'Plane Name', 'input' );
	name.maxLength = 80;
	const supports = PLANE_CORNERS.map( word => control( word + ' Feature' ) );
	const corner = control( 'Surface Corner' );
	corner.replaceChildren( ...PLANE_CORNERS.map( ( name, index ) => new Option( name, String( index ) ) ) );
	const save = action( 'Create Plane', () => {

		update( 'Create movie plane', tracking => {

			const id = MathUtils.generateUUID();
			const plane = createMoviePlane( tracking, { id, name: name.value.trim() || 'Plane ' + ( planes().length + 1 ),
				tracks: supports.map( input => input.value ), reference: frame.time } );
			( tracking.planes ||= [] ).push( plane );
			planeID = id;

		} );

	} );
	const rename = action( 'Rename Plane', () => {

		update( 'Rename movie plane', tracking => {

			const plane = tracking.planes.find( plane => plane.id === planeID );
			if ( name.value.trim() ) plane.name = name.value.trim();

		} );

	} );
	const edit = action( 'Set Surface Corner', () => {

		placing = ! placing;
		place( placing );
		edit.setAttribute( 'aria-pressed', String( placing ) );
		report( placing ? 'Click the new surface corner in the footage.' : '' );

	} );
	const remove = action( 'Remove Plane', () => {

		update( 'Remove movie plane', tracking => {

			tracking.planes = tracking.planes.filter( plane => plane.id !== planeID );
			planeID = '';

		} );

	} );
	const availability = document.createElement( 'span' );
	fields.append( availability );
	picker.onchange = () => { planeID = picker.value; disarm(); sync(); redraw(); };
	for ( const input of supports ) input.onchange = syncButtons;

	function disarm() {

		if ( ! placing ) return;
		placing = false;
		place( false );
		edit.setAttribute( 'aria-pressed', 'false' );

	}

	function syncButtons() {

		const plane = selected();
		const sample = plane && frame?.ready && sampleMoviePlane( strip.tracking, plane, frame.time );
		save.hidden = !! plane;
		save.disabled = blocked || ! frame?.ready || planes().length >= MAX_MOVIE_PLANES || supports.some( input => ! input.value ) ||
			new Set( supports.map( input => input.value ) ).size !== 4;
		edit.hidden = corner.parentElement.hidden = rename.hidden = remove.hidden = ! plane;
		edit.disabled = corner.disabled = blocked || ! sample;
		rename.disabled = remove.disabled = blocked;
		availability.textContent = plane && frame?.ready && ! sample ? 'Plane unavailable at this frame.' : '';

	}

	function sync() {

		const plane = selected();
		picker.replaceChildren( new Option( 'New plane…', '' ), ...planes().map( plane => new Option( plane.name, plane.id ) ) );
		picker.value = plane?.id ?? '';
		picker.disabled = blocked;
		name.disabled = blocked;
		name.value = plane?.name ?? '';
		const tracks = strip?.tracking?.tracks ?? [];
		const choices = () => [ new Option( 'Choose marker…', '' ), ...tracks.map( track => new Option( track.name, track.id ) ) ];
		for ( const [ index, input ] of supports.entries() ) {

			const previous = input.value;
			input.replaceChildren( ...choices() );
			input.value = plane?.tracks[ index ] ?? ( tracks.some( track => track.id === previous ) ? previous : tracks[ index ]?.id ?? '' );
			input.disabled = blocked || !! plane;

		}
		syncButtons();

	}

	return {
		sync( videoStrip, busy ) {

			if ( strip?.id !== videoStrip?.id ) {

				disarm();
				planeID = videoStrip?.tracking?.planes?.[ 0 ]?.id ?? '';
				frame = null;
				for ( const input of supports ) input.value = '';

			}
			strip = videoStrip;
			blocked = busy;
			sync();

		},
		disarm,
		setFrame( image ) { frame = image; syncButtons(); },
		pick( x, y ) {

			if ( ! placing ) return false;
			const plane = selected();
			disarm();
			if ( ! plane || ! frame?.ready ) return true;
			const sample = sampleMoviePlane( strip.tracking, plane, frame.time );
			if ( ! sample ) return true;
			const corners = sample.corners;
			corners[ Number( corner.value ) ] = [ x, y ];
			update( 'Set movie plane corner', tracking => {

				const tracked = createMoviePlane( tracking, { ...plane, reference: frame.time, corners } );
				tracking.planes[ tracking.planes.findIndex( item => item.id === plane.id ) ] = tracked;

			} );
			return true;

		},
		draw( ctx, image, scale ) {

			const plane = selected();
			const sample = plane && sampleMoviePlane( strip.tracking, plane, image.time );
			if ( ! sample ) return;
			const corners = sample.corners.map( ( [ x, y ] ) => [ image.x + x * image.width, image.y + y * image.height ] );
			ctx.save();
			ctx.strokeStyle = '#78deff';
			ctx.fillStyle = '#78deff';
			ctx.lineWidth = 1.5 / scale;
			ctx.beginPath();
			for ( const point of corners ) ctx.lineTo( ...point );
			ctx.closePath();
			ctx.globalAlpha = .15;
			ctx.fill();
			ctx.globalAlpha = 1;
			ctx.stroke();
			for ( const [ index, [ x, y ] ] of corners.entries() ) {

				const size = index === Number( corner.value ) ? 8 : 5;
				ctx.fillRect( x - size / ( 2 * scale ), y - size / ( 2 * scale ), size / scale, size / scale );

			}
			ctx.restore();

		}
	};

}
