import { clipScale, clipSourceTime, clipTracks, handleSlope, targetId } from '../../../engine/animation/TimelineData.js';
import { curveParts, curveUnit, keyCurves, toCurve, trackValue } from '../../../engine/animation/TimelineCurves.js';
import { sculptModifiers } from '../modeling/SculptBrush.js?v=round-simplify';
import { nearestPlace } from '../modeling/CurveRedraw.js?v=motion-curves';
import { stabilizePointer } from '../modeling/PencilStroke.js?v=pencil-placement';
import { redrawTrack, sculptTrack } from './CurveSculpt.js?v=key-menu';
import { firstAt, sceneTimes } from './DopeRows.js';

const COLORS = [ '#f0605d', '#7fcb5c', '#5a9cf5', '#e0c050' ];
const REACH = 9; // how near a point a press must be, in pixels

const DRAW_REACH = 24; // how near a curve the Pencil must be to redraw it

const pointId = ( row, time ) => row.id + '\n' + time;
const partIndex = part => part ?? 0;

// A copy of only the chosen channels, so a drag can show its result without
// copying every key in the scene.
function excerpt( doc, rows ) {

	const strips = new Map();
	for ( const row of rows ) strips.set( row.clip.id, [ ...( strips.get( row.clip.id ) ?? [] ), row.channel ] );
	const clips = doc.clips.filter( clip => strips.has( clip.id ) ).map( clip => ( { clip, tracks: clipTracks( doc, clip ).filter( track => strips.get( clip.id ).includes( targetId( track.target ) ) ) } ) );
	const actions = new Map();
	for ( const { clip, tracks } of clips ) if ( clip.action ) actions.set( clip.action, [ ...new Set( [ ...( actions.get( clip.action ) ?? [] ), ...tracks ] ) ] );
	return structuredClone( { fps: doc.fps, clips: clips.map( ( { clip, tracks } ) => ( { ...clip, tracks: clip.action ? [] : tracks } ) ),
		actions: [ ...actions ].map( ( [ id, tracks ] ) => ( { id, tracks } ) ) } );

}

// Blender's Graph Editor. Channels to show are picked in the list on the left.
// Press a point to select it, Shift adds, drag moves in time and value (Shift
// while dragging keeps to one axis), and a drag from empty space selects with
// a box. Bézier points show handles. Ctrl+click on a curve adds a key.
// While brush() gives { tool, radius, strength }, a drag sculpts the curves shown
// instead, with the scene's brushes and modifier keys. While pencil() gives the
// Pencil's settings, a drag redraws the curve nearest the pointer, or the one
// that toggleReference() holds.
export function createCurveEditor( scroller, { select, activate, edit, move, turn, insert, snap, busy, notice, brush, pencil, sculpt, hovering = () => {}, previewing = () => {} } ) {

	const dom = document.createElement( 'div' );
	dom.className = 'dope-sheet curve-editor';
	const list = dom.appendChild( document.createElement( 'div' ) );
	list.className = 'curve-editor-channels';
	const lane = dom.appendChild( document.createElement( 'div' ) );
	lane.className = 'dope-sheet-lane';
	const canvas = lane.appendChild( document.createElement( 'canvas' ) );
	canvas.setAttribute( 'role', 'img' );
	const playhead = lane.appendChild( document.createElement( 'span' ) );
	playhead.className = 'scene-timeline-playhead';
	const ring = lane.appendChild( document.createElement( 'span' ) ); // radius outside, strength inside, as in the scene
	ring.className = 'curve-editor-brush';
	ring.appendChild( document.createElement( 'span' ) );
	const open = new Map(), hidden = new Set(), locked = new Set(); // hidden and locked hold curve ids
	let reference = '', aimed = ''; // the curves that the Pencil holds and points at
	let marked = null; // a key that the pointer is on in the scene, as { id, time }
	let hover = null; // the pointer over the curves, in client coordinates
	let shared = null; // the preview that the scene shows too
	let state, shown = new Set(), range = null, fitted = { low: - 1, high: 1 }, preview = null, box = null;
	let points = [], handles = [], curves = [], chosenParts = new Map(), partsOwner;

	const width = () => canvas.clientWidth || 1, height = () => canvas.clientHeight || 1;
	const toX = at => ( at - state.start ) / state.span * width();
	const toTime = x => state.start + x / width() * state.span;
	const scale = () => range ?? fitted;
	const toY = value => ( scale().high - value ) / ( scale().high - scale().low ) * height();
	const toValue = y => scale().high - y / height() * ( scale().high - scale().low );

	const leaves = () => state.root.leaves.filter( row => ! row.captured && curveParts( row.track ).length );
	const shownRows = () => leaves().filter( row => shown.has( row.id ) );
	const curveId = ( row, part ) => row.id + '\n' + partIndex( part );
	const freeParts = row => curveParts( row.track ).filter( part => ! hidden.has( curveId( row, part ) ) && ! locked.has( curveId( row, part ) ) );
	const isChosen = ( row, time, part ) => state.selection.get( row.id )?.times.has( time ) && ( chosenParts.get( pointId( row, time ) )?.has( partIndex( part ) ) ?? true );

	function collect() {

		points = [];
		handles = [];
		curves = [];
		const steps = Math.max( 2, Math.round( width() / 2 ) );
		for ( const row of shownRows() ) {

			const { clip, track } = preview?.get( row.id ) ?? row;
			if ( ! track.keys.length ) continue;
			const chain = keyCurves( track ), unit = curveUnit( track.target ), turned = track.target.property === 'quaternion';
			const parts = curveParts( track ).filter( part => ! hidden.has( curveId( row, part ) ) );
			const from = Math.max( clip.start, state.start ), to = Math.min( clip.start + clip.duration, state.start + state.span );
			const lines = parts.map( part => ( { row, part, line: [] } ) );
			const times = track.keys.map( key => key.time );
			for ( let i = 0; i <= steps && to > from; i ++ ) {

				const at = from + ( to - from ) * i / steps, source = clipSourceTime( clip, at );
				const near = turned ? chain[ Math.max( 0, firstAt( times, source + 1e-9 ) - 1 ) ] : undefined;
				const values = toCurve( track.target, trackValue( track, source ), near );
				for ( const { part, line } of lines ) line.push( [ at, values[ partIndex( part ) ] ] );

			}
			curves.push( ...lines );
			// Where each key shows. Preview keys have no cached rows, so place the first cycle.
			const direction = clipScale( clip ) * ( clip.reverse ? - 1 : 1 );
			const places = preview?.has( row.id ) ? preview.get( row.id ).times : row.times;
			for ( let i = firstAt( places.at, state.start - state.span * .02 ); i < places.at.length && places.at[ i ] <= state.start + state.span * 1.02; i ++ ) {

				const index = firstAt( times, places.source[ i ] - 1e-9 ), key = track.keys[ index ];
				if ( ! key ) continue;
				for ( const part of parts ) {

					if ( locked.has( curveId( row, part ) ) ) continue;
					const point = { row, part, key, at: places.at[ i ], value: chain[ index ][ partIndex( part ) ], chosen: preview?.has( row.id ) ? preview.get( row.id ).chosen( key, part ) : isChosen( row, key.time, part ) };
					points.push( point );
					if ( ! point.chosen || turned ) continue;
					for ( const [ side, other, curved ] of [ [ 'in', track.keys[ index - 1 ], track.keys[ index - 1 ]?.interpolation === 'bezier' ], [ 'out', track.keys[ index + 1 ], key.interpolation === 'bezier' ] ] ) {

						if ( ! other || ! curved ) continue;
						const reach = ( other.time - key.time ) / 3;
						handles.push( { point, side, direction, unit, at: point.at + reach * direction, value: point.value + handleSlope( track.keys, index, side, part ) * reach * unit } );

					}

				}

			}

		}

	}

	function fit() {

		let low = Infinity, high = - Infinity;
		const include = value => {

			if ( value < low ) low = value;
			if ( value > high ) high = value;

		};
		for ( const { line } of curves ) for ( const [ , value ] of line ) include( value );
		for ( const { value } of points ) include( value );
		if ( ! ( high >= low ) ) [ low, high ] = [ - 1, 1 ];
		const margin = ( high - low ) * .14 || Math.max( Math.abs( high ) * .1, .5 );
		fitted = { low: low - margin, high: high + margin };

	}

	function draw() {

		if ( shared !== preview ) previewing( shared = preview );
		if ( ! state || ! dom.isConnected ) return;
		const room = Math.max( 60, scroller.clientHeight - state.header - state.above );
		dom.style.height = canvas.style.height = list.style.height = room + 'px';
		const ratio = window.devicePixelRatio || 1, w = width(), pixels = [ Math.round( w * ratio ), Math.round( room * ratio ) ];
		if ( canvas.width !== pixels[ 0 ] ) canvas.width = pixels[ 0 ];
		if ( canvas.height !== pixels[ 1 ] ) canvas.height = pixels[ 1 ];
		collect();
		if ( ! range && ! preview ) fit();
		const ctx = canvas.getContext( '2d' ), theme = getComputedStyle( canvas );
		const text = theme.color, picked = theme.getPropertyValue( '--theme-selection' ).trim() || '#ff9d45', ground = theme.getPropertyValue( '--theme-background' ).trim() || '#222', accent = theme.getPropertyValue( '--theme-accent' ).trim() || '#56b6ff';
		ctx.setTransform( ratio, 0, 0, ratio, 0, 0 );
		ctx.clearRect( 0, 0, w, room );
		ctx.font = '11px system-ui';
		ctx.lineWidth = 1;
		if ( ! curves.length ) {

			ctx.fillStyle = text;
			ctx.globalAlpha = .7;
			ctx.fillText( leaves().length ? 'Choose a channel to see its curves.' : state.root.leaves.length ? 'Captured motion has no curves until it is baked to keys.' : 'No keyframes to show.', 12, 22 );
			ctx.globalAlpha = 1;
			return;

		}
		// Value lines at round steps.
		const { low, high } = scale(), rough = ( high - low ) / Math.max( 2, room / 32 ), power = 10 ** Math.floor( Math.log10( rough ) );
		const step = [ 1, 2, 5, 10 ].find( size => size * power >= rough ) * power;
		for ( let i = Math.ceil( low / step ); i * step <= high; i ++ ) {

			const y = Math.round( toY( i * step ) ) + .5;
			ctx.globalAlpha = i ? .13 : .3;
			ctx.strokeStyle = text;
			ctx.beginPath();
			ctx.moveTo( 0, y );
			ctx.lineTo( w, y );
			ctx.stroke();
			ctx.globalAlpha = .6;
			ctx.fillStyle = text;
			ctx.fillText( Number( ( i * step ).toPrecision( 6 ) ), 4, y - 3 );

		}
		ctx.globalAlpha = 1;
		const color = part => part === undefined ? accent : COLORS[ part % COLORS.length ];
		ctx.lineWidth = 1.5;
		const target = penCurve();
		for ( const curve of curves ) {

			const { row, part, line } = curve;
			ctx.strokeStyle = color( part );
			ctx.beginPath();
			for ( const [ at, value ] of line ) ctx.lineTo( toX( at ), toY( value ) );
			if ( curve === target ) {

				ctx.globalAlpha = reference ? .5 : .3;
				ctx.lineWidth = 8;
				ctx.stroke();

			}
			ctx.globalAlpha = locked.has( curveId( row, part ) ) ? .3 : 1;
			ctx.lineWidth = curve === target ? 2.5 : 1.5;
			ctx.stroke();

		}
		ctx.globalAlpha = 1;
		// Dense curves show only the points that are selected.
		const crowded = points.length / curves.length > w / 6;
		ctx.lineWidth = 1;
		for ( const handle of handles ) {

			const from = [ toX( handle.point.at ), toY( handle.point.value ) ], to = [ toX( handle.at ), toY( handle.value ) ];
			ctx.strokeStyle = ctx.fillStyle = color( handle.point.part );
			ctx.beginPath();
			ctx.moveTo( ...from );
			ctx.lineTo( ...to );
			ctx.stroke();
			ctx.beginPath();
			ctx.arc( ...to, 3, 0, 2 * Math.PI );
			ctx.fill();

		}
		for ( const { part, at, value, chosen } of points ) {

			if ( crowded && ! chosen ) continue;
			ctx.fillStyle = chosen ? picked : ground;
			ctx.strokeStyle = color( part );
			ctx.beginPath();
			ctx.arc( toX( at ), toY( value ), chosen ? 4.5 : 3.5, 0, 2 * Math.PI );
			ctx.fill();
			ctx.stroke();

		}
		if ( marked ) for ( const { row, part, key, at, value } of points ) {

			if ( row.id !== marked.id || key.time !== marked.time ) continue;
			ctx.strokeStyle = color( part );
			ctx.lineWidth = 2;
			ctx.beginPath();
			ctx.arc( toX( at ), toY( value ), 8, 0, 2 * Math.PI );
			ctx.stroke();

		}
		if ( box ) {

			const area = [ Math.min( box.x, box.toX ), Math.min( box.y, box.toY ), Math.abs( box.toX - box.x ), Math.abs( box.toY - box.y ) ];
			ctx.strokeStyle = ctx.fillStyle = picked;
			ctx.globalAlpha = .15;
			ctx.fillRect( ...area );
			ctx.globalAlpha = 1;
			ctx.strokeRect( ...area );

		}

	}

	function drawList() {

		const scroll = list.scrollTop, items = [];
		const add = ( row, depth ) => {

			if ( row.captured && ! row.children ) return;
			const item = document.createElement( 'div' );
			item.className = 'dope-sheet-label curve-editor-channel ' + row.kind;
			item.style.paddingInlineStart = 4 + depth * 11 + 'px';
			item.title = row.label;
			items.push( item );
			if ( row.children ) {

				const expanded = open.get( row.id ) ?? ( state.filtered || ( row.kind === 'strip' ? row.clip.id === state.active || row.leaves.some( leaf => shown.has( leaf.id ) ) : true ) );
				const twist = item.appendChild( document.createElement( 'button' ) );
				twist.type = 'button';
				twist.dataset.uiRaw = 'keep';
				twist.className = 'dope-sheet-twist';
				twist.setAttribute( 'aria-expanded', String( expanded ) );
				twist.setAttribute( 'aria-label', 'Show channels of ' + row.label );
				twist.onclick = event => {

					event.stopPropagation();
					open.set( row.id, ! expanded );
					drawList();

				};
				item.appendChild( document.createElement( 'span' ) ).textContent = row.label;
				item.onclick = event => pickRows( row.leaves.filter( leaf => ! leaf.captured ), event.shiftKey );
				if ( expanded ) for ( const child of row.children ) add( child, depth + 1 );
				return;

			}
			const parts = curveParts( row.track );
			item.setAttribute( 'aria-current', String( shown.has( row.id ) ) );
			item.appendChild( document.createElement( 'span' ) ).textContent = row.label + ( row.track.modifiers?.length ? ' ~' : '' );
			item.classList.toggle( 'flat', ! parts.length );
			item.onclick = event => pickRows( [ row ], event.shiftKey );
			if ( shown.has( row.id ) && parts.length > 1 ) for ( const part of parts ) {

				const id = curveId( row, part ), chip = item.appendChild( document.createElement( 'button' ) );
				chip.type = 'button';
				chip.dataset.uiRaw = 'keep';
				chip.className = 'curve-editor-part';
				chip.textContent = 'XYZW'[ part ] ?? part;
				chip.style.color = COLORS[ part % COLORS.length ];
				chip.classList.toggle( 'hidden-part', hidden.has( id ) );
				chip.setAttribute( 'aria-pressed', String( locked.has( id ) ) );
				chip.setAttribute( 'aria-label', 'Lock ' + chip.textContent + ' of ' + row.label );
				chip.title = ( hidden.has( id ) ? 'Click or Alt+click to show ' : ( locked.has( id ) ? 'Click to unlock ' : 'Click to lock ' ) ) + chip.textContent + ( hidden.has( id ) ? '' : ' · Alt+click to hide' );
				chip.onclick = event => {

					event.stopPropagation();
					// A click on a hidden curve brings it back, since a lock wouldn't show.
					const set = hidden.has( id ) || event.altKey ? hidden : locked;
					if ( ! set.delete( id ) ) set.add( id );
					drawList();
					draw();

				};

			}

		};
		for ( const strip of state.root.children ) add( strip, 0 );
		list.replaceChildren( ...items );
		list.scrollTop = scroll;

	}

	function pickRows( rows, extend ) {

		const ids = rows.map( row => row.id );
		if ( extend && ids.every( id => shown.has( id ) ) ) for ( const id of ids ) shown.delete( id );
		else shown = new Set( [ ...( extend ? shown : [] ), ...ids ] );
		range = null;
		drawList();
		draw();

	}

	// Selection as key groups, and the parts of each key that were chosen.
	function choose( list, how ) {

		const groups = new Map(), parts = new Map( how === 'set' ? [] : chosenParts );
		// A key chosen from elsewhere has all its parts; write them out before changing some.
		const full = row => new Set( freeParts( row ).map( partIndex ) );
		for ( const { row, key, part } of list ) {

			const id = pointId( row, key.time ), had = state.selection.get( row.id )?.times.has( key.time );
			const set = new Set( parts.get( id ) ?? ( how !== 'set' && had ? full( row ) : [] ) );
			if ( how === 'remove' ) set.delete( partIndex( part ) );
			else set.add( partIndex( part ) );
			parts.set( id, set );
			if ( how === 'remove' && set.size ) continue;
			if ( ! groups.has( row.id ) ) groups.set( row.id, { strip: row.clip.id, channel: row.channel, times: new Set() } );
			groups.get( row.id ).times.add( key.time );

		}
		partsOwner = select( groups, how, list[ 0 ]?.row );
		chosenParts = parts;
		draw();

	}

	// Locked curves never count as chosen.
	const lockedParts = id => new Set( [ ...locked ].filter( curve => curve.startsWith( id + '\n' ) ).map( curve => Number( curve.slice( id.length + 1 ) ) ) );
	const partsOf = ( strip, channel, time ) => {

		const id = strip + '\n' + channel, held = lockedParts( id ), parts = chosenParts.get( id + '\n' + time );
		if ( ! held.size ) return parts;
		const row = leaves().find( row => row.id === id );
		return new Set( [ ...parts ?? curveParts( row.track ).map( partIndex ) ].filter( part => ! held.has( part ) ) );

	};

	// The parts of a key share its time, so a locked curve holds the time of its keys.
	const timesHeld = () => leaves().some( row => state.selection.has( row.id ) && lockedParts( row.id ).size );

	// Show what a change would do, on a copy of the chosen channels.
	function tryOut( change ) {

		const rows = shownRows().filter( row => state.selection.has( row.id ) );
		const doc = excerpt( state.doc, rows ), groups = rows.map( row => state.selection.get( row.id ) );
		const next = change( doc, groups, partsOf ) ?? groups;
		preview = new Map( rows.map( row => {

			const clip = doc.clips.find( clip => clip.id === row.clip.id ), track = clipTracks( doc, clip ).find( track => targetId( track.target ) === row.channel );
			const moved = next.find( group => group.strip === row.clip.id && group.channel === row.channel ) ?? next.find( group => group.channel === row.channel );
			const before = [ ...state.selection.get( row.id )?.times ?? [] ].sort( ( a, b ) => a - b ), after = [ ...moved?.times ?? [] ].sort( ( a, b ) => a - b );
			const old = new Map( after.map( ( time, i ) => [ time, before[ i ] ] ) );
			return [ row.id, { clip, track, times: sceneTimes( clip, track.keys.map( key => key.time ) ), chosen: ( key, part ) => old.has( key.time ) && ( partsOf( row.clip.id, row.channel, old.get( key.time ) )?.has( partIndex( part ) ) ?? true ) } ];

		} ) );
		draw();

	}

	// Commit a change, and keep the same parts chosen on the keys that moved.
	function apply( name, change ) {

		const before = state.selection, parts = chosenParts;
		preview = null;
		const after = edit( name, ( doc, groups ) => change( doc, groups, partsOf ) );
		chosenParts = new Map();
		for ( const [ id, group ] of after ) {

			const from = [ ...before.get( id )?.times ?? [] ].sort( ( a, b ) => a - b ), to = [ ...group.times ].sort( ( a, b ) => a - b );
			if ( from.length === to.length ) to.forEach( ( time, i ) => {

				const set = parts.get( id + '\n' + from[ i ] );
				if ( set ) chosenParts.set( id + '\n' + time, set );

			} );

		}
		partsOwner = after;
		draw();

	}

	const nearest = ( items, x, y ) => {

		let best, distance = REACH;
		for ( const item of items ) {

			const away = Math.hypot( toX( item.at ) - x, toY( item.value ) - y );
			if ( away <= distance ) [ best, distance ] = [ item, away ];

		}
		return best;

	};

	function drawBrush() {

		const now = hover && state && brush();
		ring.hidden = ! now;
		if ( ! now ) return;
		const rect = canvas.getBoundingClientRect();
		ring.style.left = hover[ 0 ] - rect.left + 'px';
		ring.style.top = hover[ 1 ] - rect.top + 'px';
		ring.style.width = ring.style.height = 2 * now.radius + 'px';
		ring.firstChild.style.width = ring.firstChild.style.height = 2 * Math.max( 2, now.radius * now.strength ) + 'px';

	}

	// The curve that the Pencil redraws: the one it holds, else the one it points
	// at, else the only one there is.
	function penCurve() {

		if ( ! pencil() ) return;
		const free = curves.filter( ( { row, part } ) => ! locked.has( curveId( row, part ) ) ), find = id => free.find( ( { row, part } ) => curveId( row, part ) === id );
		return find( reference ) ?? find( aimed ) ?? ( free.length === 1 ? free[ 0 ] : undefined );

	}

	function aim( x, y ) {

		let best = '', distance = DRAW_REACH;
		for ( const { row, part, line } of curves ) {

			if ( line.length < 2 || locked.has( curveId( row, part ) ) ) continue;
			const near = nearestPlace( line.map( ( [ at, value ] ) => [ toX( at ), toY( value ) ] ), false, [ x, y ] );
			if ( near.distance < distance ) ( { distance } = near ), best = curveId( row, part );

		}
		if ( best === aimed ) return;
		aimed = best;
		draw();

	}

	// A drag that changes keys as it goes. step( tracks, drag, place ) puts new
	// tracks in the map, by the track they replace. Escape drops them.
	function dragTracks( event, name, rows, step, ended = () => {} ) {

		if ( ! range || range.auto ) range = { ...fitted }; // the view holds still from stroke to stroke
		const rect = canvas.getBoundingClientRect(), place = event => [ event.clientX - rect.left, event.clientY - rect.top ];
		// Strips that share an action share its tracks, so each is changed once.
		const tracks = new Map( rows.map( row => [ row.track, row.track ] ) );
		canvas.setPointerCapture( event.pointerId );
		const move = drag => {

			hover = [ drag.clientX, drag.clientY ];
			step( tracks, drag, place );
			preview = new Map( rows.filter( row => tracks.get( row.track ) !== row.track ).map( row => {

				const track = tracks.get( row.track );
				return [ row.id, { clip: row.clip, track, times: sceneTimes( row.clip, track.keys.map( key => key.time ) ), chosen: ( key, part ) => isChosen( row, key.time, part ) } ];

			} ) );
			drawBrush();
			draw();

		};
		const finish = () => {

			canvas.onpointermove = canvas.onpointerup = canvas.onpointercancel = null;
			window.removeEventListener( 'keydown', cancel, true );
			preview = null;
			ended();

		};
		const cancel = event => {

			if ( event.type === 'keydown' && event.key !== 'Escape' ) return;
			event.preventDefault();
			event.stopPropagation();
			finish();
			draw();

		};
		canvas.onpointermove = move;
		canvas.onpointercancel = cancel;
		canvas.onpointerup = () => {

			finish();
			const changed = rows.filter( ( row, i ) => tracks.get( row.track ) !== row.track && rows.findIndex( other => other.track === row.track ) === i );
			if ( changed.length ) sculpt( name, changed.map( row => ( { strip: row.clip.id, channel: row.channel, keys: tracks.get( row.track ).keys } ) ) );
			draw();

		};
		window.addEventListener( 'keydown', cancel, true );
		move( event );

	}

	const view = () => ( { x: toX, y: toY, time: toTime, value: toValue, fps: state.doc.fps } );

	function sculptStroke( event ) {

		const rows = shownRows().filter( row => row.track.keys.length );
		let last, grabbed = null;
		dragTracks( event, 'Sculpt animation curves', rows, ( tracks, drag, place ) => {

			const { tool: chosen, radius, strength } = brush() || {}, cursor = place( drag );
			last ??= cursor;
			if ( ! chosen ) return;
			const { tool, invert } = sculptModifiers( chosen, drag );
			// Grab carries the points it started on. Other brushes pick up new ones on the way.
			if ( tool !== 'grab' ) grabbed = null;
			else grabbed ??= { tracks: new Map( tracks ), cursor: last };
			const from = grabbed ? grabbed.cursor : last, by = cursor.map( ( value, axis ) => value - from[ axis ] );
			if ( grabbed ) for ( const [ key, track ] of grabbed.tracks ) tracks.set( key, track );
			for ( const row of rows ) {

				const track = tracks.get( row.track );
				const keys = sculptTrack( track, row.clip, freeParts( row ), view(), { tool, invert, cursor: grabbed ? from : cursor, step: by, radius, strength: strength * ( drag.pointerType === 'pen' ? drag.pressure || .5 : 1 ) } );
				if ( keys ) tracks.set( row.track, { ...track, keys } );

			}
			last = cursor;

		} );

	}

	function redrawStroke( event ) {

		const rect = canvas.getBoundingClientRect(), start = [ event.clientX - rect.left, event.clientY - rect.top ];
		aim( ...start );
		const target = penCurve();
		if ( ! target ) return notice( 'Start on a curve, or point at one and press B to hold it.' );
		const { row, part } = target, held = reference, near = toTime( start[ 0 ] ), settings = pencil();
		reference = curveId( row, part ); // the line stays with its curve wherever it goes
		// One height for each pixel across: going back over the line draws it again.
		const heights = new Map(), pen = start.slice();
		let last = null;
		dragTracks( event, 'Redraw animation curve', shownRows().filter( other => other.track === row.track ), ( tracks, drag, place ) => {

			const cursor = place( drag );
			const [ x, y ] = settings.stabilize || drag.shiftKey ? stabilizePointer( pen, ...cursor, settings.stabilizeRadius ) : cursor;
			[ pen[ 0 ], pen[ 1 ] ] = [ x, y ];
			const column = Math.round( x ), from = last?.[ 0 ] ?? column, count = Math.abs( column - from );
			for ( let i = 0; i <= count; i ++ ) if ( i || ! last || ! count ) heights.set( from + Math.sign( column - from ) * i, last && count ? last[ 1 ] + ( y - last[ 1 ] ) * i / count : y );
			last = [ column, y ];
			if ( heights.size < 3 ) return;
			const keys = redrawTrack( row.track, row.clip, part, view(), [ ...heights ].sort( ( a, b ) => a[ 0 ] - b[ 0 ] ), near, settings );
			tracks.set( row.track, keys ? { ...row.track, keys } : row.track );

		}, () => { reference = held; } );

	}

	canvas.addEventListener( 'pointerdown', event => {

		if ( event.button !== 0 || busy() || ! state ) return;
		event.preventDefault();
		document.activeElement?.blur(); // so that Space and other keys reach the curves
		if ( brush() ) return sculptStroke( event );
		if ( pencil() ) return redrawStroke( event );
		const rect = canvas.getBoundingClientRect(), place = event => [ event.clientX - rect.left, event.clientY - rect.top ];
		const [ x, y ] = place( event ), extend = event.shiftKey, remove = event.ctrlKey || event.metaKey;
		const handle = nearest( handles, x, y ), found = ! handle && nearest( points, x, y );
		canvas.setPointerCapture( event.pointerId );
		let dragged = false, change = null;
		if ( found && ! found.chosen && ! remove ) choose( [ found ], extend ? 'add' : 'set' );
		canvas.onpointermove = drag => {

			if ( ! dragged && Math.hypot( drag.clientX - event.clientX, drag.clientY - event.clientY ) < 3 ) return;
			if ( ! dragged && ! range ) range = { ...fitted, auto: true }; // hold still while dragging
			dragged = true;
			const [ toPointX, toPointY ] = place( drag );
			if ( handle ) {

				// Handles keep a third of the way to the next key, so a drag sets their slope.
				const { point, direction, unit, side } = handle, sign = Math.sign( handle.at - point.at );
				const run = sign * Math.max( sign * ( toTime( toPointX ) - point.at ), state.span / width() );
				const slope = ( toValue( toPointY ) - point.value ) / unit / run * direction;
				change = doc => { turn( doc, point.row, point.key.time, side, slope, point.part ); };
				tryOut( change );

			} else if ( found && ! remove ) {

				let dx = toPointX - x, dy = toPointY - y;
				if ( drag.shiftKey ) Math.abs( dx ) > Math.abs( dy ) ? dy = 0 : dx = 0;
				if ( timesHeld() ) dx = 0;
				const offset = dx ? Math.max( 0, snap( found.at + dx / width() * state.span, state.span, width() ) ) - found.at : 0;
				const by = toValue( dy ) - toValue( 0 );
				change = ( doc, groups, partsOf ) => move( doc, groups, { offset, by }, partsOf );
				tryOut( change );

			} else {

				box = { x, y, toX: toPointX, toY: toPointY };
				draw();

			}

		};
		const finish = () => {

			canvas.onpointermove = canvas.onpointerup = canvas.onpointercancel = null;
			if ( range?.auto ) range = null;
			const done = box;
			box = preview = null;
			return done;

		};
		canvas.onpointercancel = () => {

			finish();
			draw();

		};
		canvas.onpointerup = () => {

			const chosen = found && found.chosen, area = finish();
			if ( change ) return apply( handle ? 'Turn curve handle' : 'Move keyframes', change );
			if ( area ) {

				const [ left, right ] = [ area.x, area.toX ].sort( ( a, b ) => a - b ), [ top, bottom ] = [ area.y, area.toY ].sort( ( a, b ) => a - b );
				return choose( points.filter( ( { at, value } ) => toX( at ) >= left && toX( at ) <= right && toY( value ) >= top && toY( value ) <= bottom ), remove ? 'remove' : extend ? 'add' : 'set' );

			}
			if ( handle ) return draw();
			if ( ! found ) {

				if ( ! remove ) return extend ? draw() : choose( [], 'set' );
				// Ctrl+click adds a key to the nearest curve at that time.
				const at = toTime( x ), close = curves.filter( ( { row, part } ) => ! locked.has( curveId( row, part ) ) ).map( ( { row, line } ) => ( { row, away: Math.min( ...line.map( ( [ time, value ] ) => Math.hypot( toX( time ) - x, toY( value ) - y ) ) ) } ) )
					.sort( ( a, b ) => a.away - b.away )[ 0 ];
				if ( close?.away <= REACH * 2 ) insert( close.row, at );
				return;

			}
			if ( remove || chosen && extend ) return choose( [ found ], 'remove' );
			if ( chosen ) choose( [ found ], 'set' );
			if ( ! extend ) activate( { strip: found.row.clip.id, channel: found.row.channel, times: new Set( [ found.key.time ] ) }, found.at );

		};

	} );
	canvas.addEventListener( 'pointermove', event => {

		hover = [ event.clientX, event.clientY ];
		drawBrush();
		if ( canvas.onpointermove || ! state ) return;
		const rect = canvas.getBoundingClientRect(), at = [ event.clientX - rect.left, event.clientY - rect.top ];
		if ( pencil() ) aim( ...at );
		if ( brush() || pencil() ) return canvas.style.cursor = 'crosshair';
		const point = nearest( points, ...at );
		hovering( point ? { id: point.row.id, time: point.key.time } : null );
		canvas.style.cursor = nearest( handles, ...at ) || point ? 'move' : 'crosshair';

	} );
	canvas.addEventListener( 'pointerleave', () => {

		hover = null;
		hovering( null );
		drawBrush();
		if ( ! aimed || canvas.onpointermove ) return;
		aimed = '';
		draw();

	} );
	drawBrush();
	new ResizeObserver( () => draw() ).observe( scroller );

	return {
		dom, draw, drawBrush,
		get hovered() { return !! hover && dom.isConnected; },
		list,
		// Hold the curve under the pointer for the Pencil, or let it go.
		toggleReference() {

			const target = ! reference && penCurve();
			reference = target ? curveId( target.row, target.part ) : '';
			draw();

		},
		get reference() { return reference; },
		get target() { const target = penCurve(); return target && curveId( target.row, target.part ); },
		fit() {

			range = null;
			draw();

		},
		// Alt+wheel zooms the values at the pointer; a swipe pans them.
		zoomValues( factor, clientY ) {

			const { low, high } = scale(), at = toValue( clientY - canvas.getBoundingClientRect().top );
			range = { low: at - ( at - low ) / factor, high: at + ( high - at ) / factor };
			draw();

		},
		panValues( pixels ) {

			const { low, high } = scale(), by = - pixels / height() * ( high - low );
			range = { low: low + by, high: high + by };
			draw();

		},
		show( next ) {

			const fresh = state?.root !== next.root || state?.active !== next.active || state?.selection !== next.selection;
			state = next;
			if ( partsOwner !== next.selection ) chosenParts = new Map();
			const rows = leaves();
			// Follow the channel picked elsewhere, or start with the first one.
			if ( next.channel && rows.some( row => row.id === next.channel ) && ! shown.has( next.channel ) ) shown = new Set( [ next.channel ] );
			if ( ! rows.some( row => shown.has( row.id ) ) ) {

				const first = rows.filter( row => next.selection.has( row.id ) ), own = rows.find( row => row.clip.id === next.active ) ?? rows[ 0 ];
				shown = new Set( ( first.length ? first : own ? [ own ] : [] ).map( row => row.id ) );
				range = null;

			}
			playhead.style.left = ( next.time - next.start ) / next.span * 100 + '%';
			canvas.setAttribute( 'aria-label', `Curves of ${ shownRows().length } channels` );
			if ( fresh ) drawList();
			draw();

		},
		// Ring the key that the pointer is on in the scene.
		mark( key ) {

			if ( marked?.id === key?.id && marked?.time === key?.time ) return;
			marked = key;
			draw();

		},
		// Show keys as they change in the scene, before they are in the timeline.
		follow( id, keys ) {

			const row = keys && state && leaves().find( row => row.id === id );
			const track = row && { ...row.track, keys };
			preview = track ? shared = new Map( [ [ id, { clip: row.clip, track, times: sceneTimes( row.clip, keys.map( key => key.time ) ), chosen: ( key, part ) => isChosen( row, key.time, part ) } ] ] ) : shared = null;
			draw();

		},
		lockedParts: id => lockedParts( id ),
		get shown() { return state ? shownRows() : []; },
		all: () => new Map( shownRows().filter( row => freeParts( row ).length ).map( row => [ row.id, { strip: row.clip.id, channel: row.channel, times: new Set( row.track.keys.map( key => key.time ) ) } ] ) ),
		// Client coordinates of the points and handles in view, for tests and tools.
		get marks() {

			const rect = canvas.getBoundingClientRect(), mark = ( { at, value } ) => ( { at, value, x: rect.left + toX( at ), y: rect.top + toY( value ) } );
			return { points: points.map( point => ( { ...mark( point ), part: point.part, chosen: !! point.chosen } ) ), handles: handles.map( handle => ( { ...mark( handle ), side: handle.side } ) ) };

		}
	};

}
