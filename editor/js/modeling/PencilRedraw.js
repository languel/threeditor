import * as THREE from 'three';
import { segmentCount } from './Contour.js';
import { pointAt, redrawStretch, spliceStretch, strokeFractions } from './CurveRedraw.js?v=motion-curves';
import { outlinePoints, pencilSamples } from './ModelGeometry.js?v=smooth-simplify';
import { modifierStackCommands } from './Modifiers.js?v=user-data-section-2';
import { simplifyPencilStroke, smoothPencilStroke } from './PencilStroke.js?v=pencil-placement';
import { SetGeometryCommand } from '../commands/SetGeometryCommand.js';

// The Pencil's Redraw tool in the 3D view. project( world ) gives a pixel, or
// nothing behind the camera, and ray( pixel ) the world ray through a pixel.

function curveOnScreen( object, data, project ) {

	const world = outlinePoints( THREE, data, Infinity ).map( point => point.applyMatrix4( object.matrixWorld ) );
	return { world: world.map( point => point.toArray() ), line: world.map( project ) };

}

// What a stroke would do to a path: { before, after, line } to draw, and the
// path's new points and brush samples. Undefined where it can't be done.
export function redrawPath( object, data, pixels, style, { project, ray, normal } ) {

	const { world, line } = curveOnScreen( object, data, project ), closed = !! data.closed;
	if ( world.length < 2 || pixels.length < 2 || line.some( point => ! point ) ) return;
	// A path without smoothing would show each simplified point as a corner.
	const cleaned = simplifyPencilStroke( smoothPencilStroke( pixels, style.smoothing ), point => point, data.smooth ? style.simplify : 0 );
	const stretch = redrawStretch( line, closed, cleaned ), { from, to, drawn } = stretch, fractions = strokeFractions( drawn );
	// The drawn line keeps the depth of the stretch it replaces, or the plane of a flat path.
	const plane = new THREE.Plane(), hit = new THREE.Vector3();
	const flat = ( data.planar || data.profile ) && plane.set( new THREE.Vector3( 0, 0, 1 ), 0 ).applyMatrix4( object.matrixWorld ).clone();
	const added = drawn.map( ( pixel, i ) => {

		const on = flat || plane.setFromNormalAndCoplanarPoint( normal, hit.fromArray( pointAt( world, closed, from + ( to - from ) * fractions[ i ] ) ) );
		return ray( pixel ).intersectPlane( on, hit ) && object.worldToLocal( hit ).toArray();

	} );
	if ( added.some( point => ! point ) ) return;
	// Samples of a smooth curve sit evenly between its points.
	const scale = segmentCount( data.points, closed ) / segmentCount( world, closed ), own = { from: from * scale, to: to * scale };
	const samples = data.pencilBrush && pencilSamples( data ), count = data.points.length;
	const sampleAt = place => {

		const wrapped = closed ? place % count : Math.min( place, count - 1 ), i = Math.floor( wrapped ), a = samples[ i ], b = samples[ closed ? ( i + 1 ) % count : Math.min( i + 1, count - 1 ) ], t = wrapped - i;
		const mix = ( from, to ) => from + ( to - from ) * t;
		return { ...( t < .5 ? a : b ), radius: mix( a.radius, b.radius ), opacity: mix( a.opacity ?? 1, b.opacity ?? 1 ) };

	};
	const splice = ( points, added ) => spliceStretch( points, closed, own, added );
	return {
		line, from, to, drawn, closed, points: splice( data.points, added ),
		samples: samples && splice( samples, fractions.map( fraction => sampleAt( own.from + ( own.to - own.from ) * fraction ) ) )
	};

}

export function redrawCommands( editor, object, data, { points, samples } ) {

	const next = { ...data, points };
	if ( samples ) next.pencilBrush = { ...data.pencilBrush, samples };
	const geometry = editor.modeling.buildGeometry( next, undefined, object, data );
	if ( object.userData.modifiers?.length ) {

		try { return modifierStackCommands( editor, object, object.userData.modifiers, geometry ); }
		finally { geometry.dispose(); }

	}
	const command = new SetGeometryCommand( editor, object, geometry );
	command.updatable = false;
	return [ command ];

}

function trace( ctx, points, closed = false ) {

	ctx.beginPath();
	for ( const point of points ) if ( point ) ctx.lineTo( ...point );
	if ( closed ) ctx.closePath();
	ctx.stroke();

}

// Highlight the curve that will be redrawn. During a stroke, the part that goes
// is dashed and the new line shows in its place.
export function drawRedraw( ctx, object, data, project, held, result ) {

	const { line } = curveOnScreen( object, data, project ), closed = !! data.closed;
	ctx.save();
	ctx.lineJoin = ctx.lineCap = 'round';
	ctx.strokeStyle = held ? '#ffae66' : '#ffe098';
	ctx.globalAlpha = held ? .6 : .45;
	ctx.lineWidth = 7;
	if ( ! result ) trace( ctx, line, closed );
	else {

		const { from, to, drawn } = result, places = [ from, ...line.map( ( _, i ) => i ), ...( closed ? line.map( ( _, i ) => i + line.length ) : [] ), to ].filter( place => place >= from && place <= to ).sort( ( a, b ) => a - b );
		const gone = places.map( place => pointAt( line, closed, place ) );
		trace( ctx, spliceStretch( line, closed, result, drawn ), closed );
		ctx.globalAlpha = 1;
		ctx.lineWidth = 2;
		trace( ctx, drawn );
		ctx.setLineDash( [ 3, 5 ] );
		ctx.strokeStyle = '#111b';
		trace( ctx, gone );

	}
	ctx.restore();

}
