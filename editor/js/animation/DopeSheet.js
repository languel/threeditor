import { firstAt, groupId, mergeTimes, visibleRows } from './DopeRows.js';

export const ROW = 22;
const REACH = 7; // how near a key a press must be, in pixels
const TYPE_COLORS = { breakdown: '#5fc4dc', movingHold: '#8a8a8a', extreme: '#e5778b', jitter: '#7fcf6b', generated: '#a8a8a8' };
const TYPE_SIZES = { breakdown: 3.5, movingHold: 4, extreme: 5.5, jitter: 3.5, generated: 3.5 };

// Blender's Dope Sheet on one canvas that stays in view while the rows scroll
// past, so only the rows and keys in view cost anything. selection maps
// groupId() to { strip, channel, times }.
//
// Press a key to select it, Shift adds, drag moves the selection, Alt+drag
// stretches it, and a drag from empty space selects with a box.
export function createDopeSheet( scroller, { select, activate, move, snap, notice, busy } ) {

	const dom = document.createElement( 'div' );
	dom.className = 'dope-sheet';
	const labels = dom.appendChild( document.createElement( 'div' ) );
	labels.className = 'dope-sheet-labels';
	const lane = dom.appendChild( document.createElement( 'div' ) );
	lane.className = 'dope-sheet-lane';
	const canvas = lane.appendChild( document.createElement( 'canvas' ) );
	canvas.setAttribute( 'role', 'img' );
	const playhead = lane.appendChild( document.createElement( 'span' ) );
	playhead.className = 'scene-timeline-playhead';
	const open = new Map(); // row id -> chosen state
	let state, rows = [], change = null, box = null, chosenAt = new Map(), top = 0, bottom = 0;

	// Strips of captured motion start closed: they hold a row per bone.
	const isOpen = row => open.get( row.id ) ?? ( state.filtered || row.kind === 'summary' || row.kind !== 'bone' && ! row.captured );

	// Where a row's selected keys show in the scene.
	function selectedTimes( row ) {

		if ( ! state.selection.size ) return [];
		let times = chosenAt.get( row );
		if ( times ) return times;
		if ( row.children ) times = mergeTimes( row.children.map( child => selectedTimes( child ) ).filter( list => list.length ) );
		else {

			const chosen = ! row.captured && state.selection.get( row.id )?.times;
			times = chosen ? row.times.at.filter( ( _, i ) => chosen.has( row.times.source[ i ] ) ) : [];

		}
		chosenAt.set( row, times );
		return times;

	}

	const width = () => canvas.clientWidth || 1;
	const toX = at => ( at - state.start ) / state.span * width();
	const toTime = x => state.start + x / width() * state.span;

	function drawKeys( ctx, times, y, { fill, stroke, map, style } ) {

		const w = width(), x = i => toX( map ? map( times[ i ] ) : times[ i ] );
		ctx.fillStyle = fill;
		ctx.strokeStyle = stroke;
		let i = map ? 0 : firstAt( times, toTime( - 8 ) );
		const diamond = ( center, size ) => {

			ctx.beginPath();
			ctx.moveTo( center, y - size );
			ctx.lineTo( center + size, y );
			ctx.lineTo( center, y + size );
			ctx.lineTo( center - size, y );
			ctx.closePath();
			ctx.fill();
			ctx.stroke();

		};
		while ( i < times.length ) {

			const from = x( i );
			if ( from > w + 8 ) break;
			// Keys too close to tell apart draw as one bar.
			let last = from, next = i + 1;
			while ( next < times.length ) {

				const after = x( next );
				if ( after - last >= 4 || last > w + 8 ) break;
				last = after;
				next ++;

			}
			if ( last < - 8 ) {

				i = next;
				continue;

			}
			if ( next - i < 3 ) for ( let k = i; k < next; k ++ ) {

				const type = style?.( k );
				if ( type ) ctx.strokeStyle = TYPE_COLORS[ type ];
				diamond( x( k ), TYPE_SIZES[ type ] ?? 4.5 );
				if ( type ) ctx.strokeStyle = stroke;

			} else {

				ctx.beginPath();
				const left = Math.max( from, - 8 );
				ctx.roundRect( left - 3, y - 3.5, Math.min( last, w + 8 ) - left + 6, 7, 3 );
				ctx.fill();
				ctx.stroke();

			}
			i = next;

		}

	}

	function draw() {

		if ( ! state || ! dom.isConnected ) return;
		// The part of the rows in view.
		const view = scroller.getBoundingClientRect(), place = dom.getBoundingClientRect();
		top = Math.max( 0, view.top + state.header - place.top );
		// Empty space below the last row is there to start a box from.
		const room = scroller.clientHeight - state.header - state.above, full = Math.max( rows.length * ROW, room, ROW );
		dom.style.height = full + 'px';
		const height = Math.max( ROW, Math.min( full, scroller.clientHeight - state.header ) );
		canvas.style.height = height + 'px';
		canvas.style.top = state.header + 'px';
		top = Math.min( top, full - height );
		bottom = top + height;
		const ratio = window.devicePixelRatio || 1, w = canvas.clientWidth;
		const pixels = [ Math.round( w * ratio ), Math.round( height * ratio ) ];
		if ( canvas.width !== pixels[ 0 ] ) canvas.width = pixels[ 0 ];
		if ( canvas.height !== pixels[ 1 ] ) canvas.height = pixels[ 1 ];
		const ctx = canvas.getContext( '2d' ), theme = getComputedStyle( canvas );
		const text = theme.color, picked = theme.getPropertyValue( '--theme-selection' ).trim() || '#ff9d45', accent = theme.getPropertyValue( '--theme-accent' ).trim() || '#56b6ff', ground = theme.getPropertyValue( '--theme-background' ).trim() || '#222';
		ctx.setTransform( ratio, 0, 0, ratio, 0, 0 );
		ctx.clearRect( 0, 0, w, height );
		const first = Math.floor( top / ROW ), last = Math.min( rows.length, Math.ceil( bottom / ROW ) );
		for ( let index = first; index < last; index ++ ) {

			const row = rows[ index ], y = index * ROW - top;
			ctx.globalAlpha = 1;
			if ( row.children ) {

				ctx.fillStyle = text;
				ctx.globalAlpha = row.kind === 'summary' ? .1 : .05;
				ctx.fillRect( 0, y, w, ROW - 1 );

			}
			if ( row.clip ) {

				ctx.fillStyle = row.captured ? '#a585cf' : '#509bc9';
				ctx.globalAlpha = row.kind === 'strip' ? .28 : .1;
				const left = toX( row.clip.start );
				ctx.fillRect( left, y + 2, toX( row.clip.start + row.clip.duration ) - left, ROW - 5 );

			}
			const keys = ! row.children && ! row.captured && row.track.keys;
			const styled = keys && keys.some( key => key.type );
			const types = styled && new Map( keys.map( key => [ key.time, key.type ] ) );
			ctx.globalAlpha = row.captured ? .45 : .9;
			ctx.lineWidth = 1;
			drawKeys( ctx, row.times.at, y + ROW / 2, { fill: row.captured ? text : ground, stroke: row.captured ? 'transparent' : text, style: types ? i => types.get( row.times.source[ i ] ) : undefined } );
			const chosen = selectedTimes( row );
			if ( ! chosen.length ) continue;
			ctx.globalAlpha = 1;
			drawKeys( ctx, chosen, y + ROW / 2, { fill: picked, stroke: ground, map: change?.map } );

		}
		if ( box ) {

			const x = Math.min( box.x, box.toX ), y = Math.min( box.y, box.toY ) - top;
			ctx.globalAlpha = .15;
			ctx.fillStyle = picked;
			ctx.fillRect( x, y, Math.abs( box.toX - box.x ), Math.abs( box.toY - box.y ) );
			ctx.globalAlpha = 1;
			ctx.strokeStyle = picked;
			ctx.strokeRect( x + .5, y + .5, Math.abs( box.toX - box.x ), Math.abs( box.toY - box.y ) );

		}
		drawLabels( first, last );

	}

	function drawLabels( first, last ) {

		const shown = rows.slice( first, last );
		const key = JSON.stringify( [ first, shown.map( row => [ row.id, row.label, row.children && isOpen( row ) ] ) ] );
		if ( labels.dataset.rows === key ) return;
		labels.dataset.rows = key;
		labels.replaceChildren( ...shown.map( ( row, i ) => {

			const label = document.createElement( 'div' );
			label.className = 'dope-sheet-label ' + row.kind;
			label.style.top = ( first + i ) * ROW + 'px';
			label.style.paddingInlineStart = 4 + row.depth * 11 + 'px';
			label.dataset.row = row.id;
			if ( row.children && row.kind !== 'summary' ) {

				const twist = label.appendChild( document.createElement( 'button' ) );
				twist.type = 'button';
				twist.dataset.uiRaw = 'keep';
				twist.className = 'dope-sheet-twist';
				twist.setAttribute( 'aria-expanded', String( isOpen( row ) ) );
				twist.setAttribute( 'aria-label', 'Show channels of ' + row.label );
				twist.onclick = event => {

					event.stopPropagation();
					open.set( row.id, ! isOpen( row ) );
					layout();

				};

			}
			const name = label.appendChild( document.createElement( 'span' ) );
			name.textContent = row.label;
			label.title = row.label + ( row.captured ? ' · captured' : '' );
			// As in Blender's channel list, but here it picks the row's keys too.
			label.onclick = event => {

				if ( busy() ) return;
				if ( row.captured && ! row.children ) return notice( 'Bake captured motion to keys to edit it' );
				select( pick( [ row ] ), event.shiftKey ? 'add' : 'set', row );

			};
			return label;

		} ) );

	}

	function layout() {

		rows = visibleRows( state.root, isOpen );
		draw();

	}

	// Groups for the keys of some rows between two scene times.
	function pick( list, from = - Infinity, to = Infinity ) {

		const groups = new Map();
		for ( const row of new Set( list.flatMap( row => row.leaves ?? [ row ] ) ) ) {

			if ( row.captured ) continue;
			const { at, source } = row.times, times = groups.get( row.id )?.times ?? new Set();
			for ( let i = firstAt( at, from ); i < at.length && at[ i ] <= to; i ++ ) times.add( source[ i ] );
			if ( times.size ) groups.set( row.id, { strip: row.clip.id, channel: row.channel, times } );

		}
		return groups;

	}

	function hit( x, y ) {

		const row = rows[ Math.floor( y / ROW ) ];
		if ( ! row ) return;
		const { at } = row.times, wanted = toTime( x ), i = firstAt( at, wanted );
		const near = [ at[ i - 1 ], at[ i ] ].filter( time => time !== undefined ).sort( ( a, b ) => Math.abs( a - wanted ) - Math.abs( b - wanted ) )[ 0 ];
		return near !== undefined && Math.abs( toX( near ) - x ) <= REACH ? { row, at: near } : { row };

	}

	canvas.addEventListener( 'pointerdown', event => {

		if ( event.button !== 0 || busy() ) return;
		event.preventDefault();
		const rect = canvas.getBoundingClientRect();
		// Rows can scroll under a drag, so y counts from the first row.
		const point = event => [ event.clientX - rect.left, event.clientY - rect.top + top ];
		const [ x, y ] = point( event ), found = hit( x, y );
		const groups = found?.at === undefined ? new Map() : pick( [ found.row ], found.at - 1e-6, found.at + 1e-6 );
		if ( found?.at !== undefined && ! groups.size ) notice( 'Bake captured motion to keys to edit it' );
		const extend = event.shiftKey, remove = event.ctrlKey || event.metaKey;
		const had = groups.size && selectedTimes( found.row ).some( at => Math.abs( at - found.at ) < 1e-6 );
		if ( groups.size && ! had && ! remove ) select( groups, extend ? 'add' : 'set' );
		canvas.setPointerCapture( event.pointerId );
		let dragged = false;
		canvas.onpointermove = drag => {

			const [ toPointX, toPointY ] = point( drag );
			if ( ! dragged && Math.hypot( drag.clientX - event.clientX, drag.clientY - event.clientY ) < 3 ) return;
			dragged = true;
			if ( groups.size && ! remove ) {

				const all = selectedTimes( state.root );
				const to = Math.max( 0, snap( found.at + ( toPointX - x ) / width() * state.span, state.span, width() ) );
				if ( drag.altKey && all.length > 1 ) {

					// Stretch away from the far end of the selection.
					const start = all[ 0 ], end = all.at( - 1 ), pivot = found.at - start > end - found.at ? start : end;
					const scale = Math.max( 0, ( to - pivot ) / ( found.at - pivot ) );
					change = { scale, pivot, offset: 0, map: at => pivot + ( at - pivot ) * scale };

				} else {

					const offset = to - found.at;
					change = { offset, map: at => at + offset };

				}

			} else box = { x, y, toX: toPointX, toY: toPointY };
			draw();

		};
		const finish = () => {

			canvas.onpointermove = canvas.onpointerup = canvas.onpointercancel = null;
			const done = { change, box };
			change = box = null;
			return done;

		};
		canvas.onpointercancel = () => {

			finish();
			draw();

		};
		canvas.onpointerup = () => {

			const { change, box } = finish();
			if ( change ) {

				const { map, ...edit } = change;
				if ( edit.offset || edit.scale !== undefined && edit.scale !== 1 ) move( edit );
				else draw();

			} else if ( box ) {

				const [ low, high ] = [ box.y, box.toY ].sort( ( a, b ) => a - b ), [ left, right ] = [ box.x, box.toX ].sort( ( a, b ) => a - b );
				const inside = rows.slice( Math.max( 0, Math.floor( low / ROW ) ), Math.floor( high / ROW ) + 1 );
				select( pick( inside, toTime( left ), toTime( right ) ), remove ? 'remove' : extend ? 'add' : 'set' );

			} else if ( ! groups.size ) {

				if ( ! extend && ! remove ) select( new Map(), 'set' );

			} else if ( remove || had && extend ) select( groups, 'remove' );
			else {

				if ( had ) select( groups, 'set' );
				if ( ! extend ) activate( [ ...groups.values() ][ 0 ], found.at );

			}

		};

	} );
	canvas.addEventListener( 'pointermove', event => {

		if ( canvas.onpointermove ) return;
		const rect = canvas.getBoundingClientRect(), found = state && hit( event.clientX - rect.left, event.clientY - rect.top + top );
		canvas.style.cursor = found?.at === undefined || found.row.captured ? '' : 'ew-resize';

	} );
	scroller.addEventListener( 'scroll', () => { if ( dom.isConnected ) draw(); }, { passive: true } );
	new ResizeObserver( () => draw() ).observe( scroller );

	return {
		dom,
		// root comes from buildRows(). header is the height of what sticks above the
		// rows, and above that of what scrolls away.
		show( next ) {

			const same = state?.root === next.root;
			state = next;
			chosenAt = new Map();
			playhead.style.left = toX( next.time ) / width() * 100 + '%';
			canvas.setAttribute( 'aria-label', `Dope sheet, ${ next.root.leaves.length } channels, ${ selectedTimes( next.root ).length } selected times` );
			if ( same && rows.length ) draw();
			else layout();

		},
		all: () => pick( [ state.root ] ),
		get rows() { return rows; },
		// Client coordinates of a key, for tests and tools that point at one.
		locate( id, at ) {

			const rect = canvas.getBoundingClientRect(), index = rows.findIndex( row => row.id === id );
			return { x: rect.left + toX( at ), y: rect.top + index * ROW + ROW / 2 - top };

		}
	};

}

export function mergeSelection( selection, groups, how ) {

	if ( how === 'set' ) return new Map( groups );
	const next = new Map( [ ...selection ].map( ( [ id, group ] ) => [ id, { ...group, times: new Set( group.times ) } ] ) );
	for ( const [ id, group ] of groups ) {

		const known = next.get( id );
		if ( how === 'add' ) next.set( id, known ? { ...group, times: new Set( [ ...known.times, ...group.times ] ) } : group );
		else if ( known ) {

			for ( const time of group.times ) known.times.delete( time );
			if ( ! known.times.size ) next.delete( id );

		}

	}
	return next;

}

export const selectionOf = groups => new Map( groups.map( group => [ groupId( group.strip, group.channel ), group ] ) );
