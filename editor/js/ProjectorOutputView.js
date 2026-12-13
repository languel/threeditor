import { drawProjectorOutput } from '../../engine/modeling/ProjectorOutput.js';
import { openOutputLayer } from './OutputLayer.js?v=asset-picker-glyphs';

// A projector's masked texture output, filling a layer over the editor rather than a popup window.
// To feed a physical projector, move the editor window to its display and double-click for fullscreen.
export function showProjectorOutput( projector ) {

	const output = openOutputLayer( { label: ( projector.name || 'Projector' ) + ' output' } );
	const canvas = document.createElement( 'canvas' );
	output.body.appendChild( canvas );
	const context = canvas.getContext( '2d', { alpha: false } );
	let frame = 0;
	const draw = () => {

		if ( output.closed ) return;
		const width = Math.round( output.body.clientWidth * devicePixelRatio );
		const height = Math.round( output.body.clientHeight * devicePixelRatio );
		if ( canvas.width !== width ) canvas.width = width;
		if ( canvas.height !== height ) canvas.height = height;
		drawProjectorOutput( context, projector );
		frame = requestAnimationFrame( draw );

	};
	output.addEventListener( 'close', () => cancelAnimationFrame( frame ) );
	frame = requestAnimationFrame( draw );
	return output;

}
