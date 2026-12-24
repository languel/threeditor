// A box dragged over the rows of the timeline. It starts from empty space, or
// from anywhere once armed, as with B in Blender. Coordinates are the client's.
export function createBoxSelect( lanes, { ready, select } ) {

	const dom = document.createElement( 'div' );
	dom.className = 'timeline-box-select';
	let armed = false;

	function arm( value ) {

		armed = value;
		lanes.classList.toggle( 'boxing', armed );

	}

	lanes.addEventListener( 'pointerdown', event => {

		if ( event.button !== 0 || ! ready() ) return;
		const row = event.target.closest( '.scene-timeline-row' );
		const free = event.target === lanes || row && event.target === row.lastElementChild && ! row.matches( '.scene-timeline-ruler, .scene-timeline-markers' );
		// A finger dragged over empty rows scrolls them.
		if ( ! armed && ( ! free || event.pointerType === 'touch' ) ) return;
		event.preventDefault();
		event.stopPropagation();
		document.activeElement?.blur();
		arm( false );
		lanes.setPointerCapture( event.pointerId );
		const area = lanes.getBoundingClientRect(), x = event.clientX, y = event.clientY;
		const how = event.shiftKey ? 'add' : event.ctrlKey || event.metaKey ? 'remove' : 'set';
		let box = null;

		const move = drag => {

			if ( ! box && Math.hypot( drag.clientX - x, drag.clientY - y ) < 3 ) return;
			const toX = Math.min( area.right, Math.max( area.left, drag.clientX ) ), toY = Math.min( area.bottom, Math.max( area.top, drag.clientY ) );
			box = { left: Math.min( x, toX ), right: Math.max( x, toX ), top: Math.min( y, toY ), bottom: Math.max( y, toY ) };
			dom.style.left = box.left + 'px';
			dom.style.top = box.top + 'px';
			dom.style.width = box.right - box.left + 'px';
			dom.style.height = box.bottom - box.top + 'px';
			if ( ! dom.isConnected ) document.body.append( dom );

		};
		const finish = () => {

			dom.remove();
			lanes.removeEventListener( 'pointermove', move );
			lanes.removeEventListener( 'pointerup', up );
			lanes.removeEventListener( 'pointercancel', finish );
			window.removeEventListener( 'keydown', cancel, true );

		};
		const up = () => {

			finish();
			// A press on empty space deselects.
			if ( box || how === 'set' ) select( box, how, row );

		};
		const cancel = event => {

			if ( event.key !== 'Escape' ) return;
			event.preventDefault();
			event.stopPropagation();
			finish();

		};
		lanes.addEventListener( 'pointermove', move );
		lanes.addEventListener( 'pointerup', up );
		lanes.addEventListener( 'pointercancel', finish );
		window.addEventListener( 'keydown', cancel, true );

	}, true );
	window.addEventListener( 'keydown', event => { if ( armed && event.key === 'Escape' ) arm( false ); } );

	return { arm: () => arm( true ), disarm: () => arm( false ) };

}

export const touches = ( box, rect ) => rect.left <= box.right && rect.right >= box.left && rect.top <= box.bottom && rect.bottom >= box.top;
