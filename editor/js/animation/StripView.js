import { clipRepeat, clipScale } from '../../../engine/animation/TimelineData.js';
import { timelineLayers, trimStripStart } from '../../../engine/animation/TimelineEdit.js';
import { trackSettings } from '../../../engine/animation/TimelineStrips.js';

const BLEND_LABELS = { combine: 'Combine', add: 'Add', subtract: 'Subtract', multiply: 'Multiply' };
const LANE = 24;

function node( tag, parent, className, text ) {

	const item = document.createElement( tag );
	if ( className ) item.className = className;
	if ( text ) item.textContent = text;
	parent.append( item );
	return item;

}

export function stripCaption( clip ) {

	const notes = [];
	if ( Math.abs( clipScale( clip ) - 1 ) > 1e-6 ) notes.push( '×' + Number( clipScale( clip ).toPrecision( 3 ) ) );
	if ( clipRepeat( clip ) > 1 + 1e-6 ) notes.push( Number( clipRepeat( clip ).toPrecision( 3 ) ) + ' cycles' );
	if ( clip.reverse ) notes.push( 'reversed' );
	if ( clip.mirror ) notes.push( 'mirrored' );
	if ( BLEND_LABELS[ clip.blend ] ) notes.push( BLEND_LABELS[ clip.blend ] );
	return clip.name + ( notes.length ? ' · ' + notes.join( ' · ' ) : '' );

}

// Strips that overlap on one track stack in lanes, so none hides another.
export function stackStrips( clips ) {

	const ends = [], lanes = new Map();
	for ( const clip of [ ...clips ].sort( ( a, b ) => a.start - b.start ) ) {

		let lane = ends.findIndex( end => end <= clip.start + 1e-6 );
		if ( lane < 0 ) lane = ends.length;
		ends[ lane ] = clip.start + clip.duration;
		lanes.set( clip.id, lane );

	}
	return { lanes, count: Math.max( 1, ends.length ) };

}

// Blender's Nonlinear Animation rows: a track per layer, the top one winning.
// Drag a strip to move it or to put it on another track, its ends to trim it,
// and an end with Alt to stretch it.
export function drawStrips( { container, row, doc, left, span, selection, snap, locked, select, move, edit, setTrack, renameTrack } ) {

	const layers = timelineLayers( doc );
	if ( ! layers.length ) return;
	const top = layers.at( - 1 ) + 1;
	const free = row( 'New track', 'scene-timeline-strip-row scene-timeline-new-track' );
	free.dataset.layer = top;
	for ( const layer of layers.reverse() ) {

		const settings = trackSettings( doc, layer ), name = settings.name || 'Track ' + layer;
		const lane = row( name, 'scene-timeline-strip-row' + ( settings.mute ? ' muted' : '' ) );
		lane.dataset.layer = layer;
		const label = lane.parentElement.firstElementChild;
		label.ondblclick = () => renameTrack( layer, name );
		for ( const [ key, letter, text ] of [ [ 'mute', 'M', 'Mute' ], [ 'solo', 'S', 'Solo' ] ] ) {

			const toggle = node( 'button', label, 'scene-timeline-track-toggle', letter );
			toggle.type = 'button';
			toggle.dataset.uiRaw = 'keep';
			toggle.title = `${ text } ${ name }`;
			toggle.setAttribute( 'aria-label', toggle.title );
			toggle.setAttribute( 'aria-pressed', String( !! settings[ key ] ) );
			toggle.onclick = () => setTrack( layer, { [ key ]: ! settings[ key ] } );

		}
		const clips = doc.clips.filter( clip => ( clip.layer ?? 0 ) === layer );
		const { lanes, count } = stackStrips( clips );
		lane.style.height = count * LANE + 'px';
		for ( const clip of clips ) drawStrip( clip, lane, lanes.get( clip.id ) * LANE );

	}

	function drawStrip( clip, lane, offset ) {

		const strip = node( 'div', lane, 'scene-timeline-strip' );
		strip.dataset.strip = clip.id;
		strip.setAttribute( 'role', 'button' );
		strip.tabIndex = 0;
		strip.setAttribute( 'aria-pressed', String( selection.has( clip.id ) ) );
		strip.title = strip.ariaLabel = stripCaption( clip );
		strip.classList.toggle( 'imported-clip', !! clip.animation );
		strip.classList.toggle( 'layered', !! clip.blend );
		strip.classList.toggle( 'muted', !! clip.mute );
		const place = ( start, duration ) => {

			strip.style.left = left( start );
			strip.style.width = duration / span * 100 + '%';

		};
		strip.style.top = offset + 2 + 'px';
		place( clip.start, clip.duration );
		// Fades as ramps, and a line where each cycle starts over.
		for ( const [ side, length ] of [ [ 'in', clip.fadeIn ], [ 'out', clip.fadeOut ] ] ) if ( length > 0 ) {

			node( 'span', strip, 'scene-timeline-fade ' + side ).style.width = Math.min( 1, length / clip.duration ) * 100 + '%';

		}
		if ( clip.sourceDuration > 0 && clipRepeat( clip ) <= 200 ) {

			const cycle = clip.sourceDuration * clipScale( clip );
			for ( let at = cycle - ( clip.phase ?? 0 ) * clipScale( clip ); at < clip.duration - 1e-6; at += cycle ) node( 'span', strip, 'scene-timeline-cycle' ).style.left = at / clip.duration * 100 + '%';

		}
		node( 'span', strip, 'scene-timeline-strip-name', stripCaption( clip ) );
		const handles = [ 'start', 'end' ].map( side => {

			const handle = node( 'span', strip, 'scene-timeline-strip-edge ' + side );
			handle.dataset.edge = side;
			return handle;

		} );
		strip.onkeydown = event => { if ( event.key === 'Enter' ) select( clip.id, event.shiftKey ); };
		strip.onpointerdown = event => {

			if ( locked || event.button !== 0 ) return;
			event.preventDefault();
			strip.setPointerCapture( event.pointerId );
			const edge = handles.includes( event.target ) ? event.target.dataset.edge : null;
			const width = lane.getBoundingClientRect().width, x = event.clientX, y = event.clientY, end = clip.start + clip.duration;
			let next = null, layer = clip.layer ?? 0, over = null;
			const mark = lane => {

				over?.classList.remove( 'drop' );
				over = lane;
				over?.classList.add( 'drop' );

			};
			strip.onpointermove = drag => {

				if ( ! next && Math.hypot( drag.clientX - x, drag.clientY - y ) < 3 ) return;
				const by = ( drag.clientX - x ) / width * span;
				if ( edge ) {

					const at = snap( ( edge === 'start' ? clip.start : end ) + by, span, width, clip );
					next = edge === 'start' ? { start: Math.min( at, end - 1 / doc.fps ), end } : { start: clip.start, end: Math.max( at, clip.start + 1 / doc.fps ) };
					next.stretch = drag.altKey;
					strip.classList.toggle( 'stretching', drag.altKey );

				} else {

					const start = Math.max( 0, snap( clip.start + by, span, width, clip ) );
					next = { start, end: start + clip.duration };
					const target = document.elementsFromPoint( drag.clientX, drag.clientY ).map( item => item.closest?.( '[data-layer]' ) ).find( item => item && container.contains( item ) );
					layer = target ? Number( target.dataset.layer ) : clip.layer ?? 0;
					mark( target !== lane ? target : null );

				}
				place( next.start, next.end - next.start );

			};
			const finish = () => {

				strip.onpointermove = strip.onpointerup = strip.onpointercancel = null;
				mark( null );

			};
			strip.onpointercancel = () => {

				finish();
				place( clip.start, clip.duration );

			};
			strip.onpointerup = up => {

				finish();
				if ( ! next ) return select( clip.id, up.shiftKey );
				if ( ! edge ) return move( clip.id, next.start - clip.start, layer - ( clip.layer ?? 0 ) );
				edit( clip.id, next.stretch ? 'Stretch strip' : 'Trim strip', ( item, change ) => {

					if ( next.stretch ) change( { scale: clipScale( item ) * ( next.end - next.start ) / item.duration, start: next.start } );
					else if ( edge === 'start' ) trimStripStart( item, next.start );
					else change( { duration: next.end - item.start } );

				} );

			};

		};

	}

}
