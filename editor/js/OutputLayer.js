import { icon } from './Glyphs.js?v=asset-picker-glyphs';

// Renders and projector output show in a layer over the editor, never in a popup window.
// It offers the parts of a window the outputs used: a body to add to, `closed`, unload listeners and close().
// With a size the content sits on a stage of that size, scaled down to fit; without one it fills the layer.
// Double-click for fullscreen; Escape (or ×) leaves fullscreen, then closes.
let current = null;

export function openOutputLayer( { width, height, label = 'Output' } = {} ) {

	current?.close();
	const layer = document.createElement( 'div' );
	layer.className = 'output-layer';
	layer.tabIndex = - 1;
	layer.setAttribute( 'role', 'dialog' );
	layer.setAttribute( 'aria-label', label );
	const body = document.createElement( 'div' );
	body.className = 'output-layer-stage';
	body.title = 'Double-click for fullscreen · Escape to close';
	const closeButton = document.createElement( 'button' );
	closeButton.type = 'button';
	closeButton.className = 'output-layer-close';
	closeButton.innerHTML = icon( 'remove' );
	closeButton.title = 'Close (Escape)';
	closeButton.setAttribute( 'aria-label', 'Close ' + label );
	layer.append( body, closeButton );
	const sized = width > 0 && height > 0;
	if ( sized ) {

		body.style.width = width + 'px';
		body.style.height = height + 'px';

	} else body.classList.add( 'output-layer-fill' );

	const fit = () => {

		if ( ! sized ) return;
		const scale = Math.min( 1, ( layer.clientWidth - 24 ) / width, ( layer.clientHeight - 24 ) / height );
		body.style.transform = scale < 1 ? `scale(${ scale })` : '';

	};
	const listeners = new Set();
	let closed = false;
	const onKey = event => {

		if ( event.key !== 'Escape' ) return;
		event.preventDefault();
		event.stopPropagation();
		if ( document.fullscreenElement === layer ) document.exitFullscreen();
		else output.close();

	};
	const output = {
		body,
		layer,
		get closed() { return closed; },
		addEventListener( type, listener ) {

			if ( type === 'beforeunload' || type === 'unload' || type === 'close' ) listeners.add( listener );

		},
		close() {

			if ( closed ) return;
			closed = true;
			window.removeEventListener( 'keydown', onKey, true );
			window.removeEventListener( 'resize', fit );
			if ( document.fullscreenElement === layer ) document.exitFullscreen().catch( () => {} );
			layer.remove();
			if ( current === output ) current = null;
			for ( const listener of listeners ) {

				try { listener(); } catch ( error ) { console.error( error ); }

			}

		}
	};
	closeButton.onclick = () => output.close();
	body.addEventListener( 'dblclick', event => {

		if ( event.target.closest( 'video, button' ) ) return;
		if ( document.fullscreenElement ) document.exitFullscreen();
		else layer.requestFullscreen?.().catch( () => {} );

	} );
	window.addEventListener( 'keydown', onKey, true );
	window.addEventListener( 'resize', fit );
	document.body.appendChild( layer );
	fit();
	current = output;
	layer.focus( { preventScroll: true } );
	return output;

}
