import * as THREE from 'three';
import { isVisible } from '../../../engine/scene/ObjectRestrictions.js';
import { modifierSource } from './Modifiers.js?v=user-data-section-2';

// What the Sculpt brush works on in Object Mode: the curve or mesh nearest the pointer, selected or not.

const _point = new THREE.Vector3();

export function isCurve( object ) {

	return [ 'path', 'shape' ].includes( modifierSource( object ).userData.modeling?.kind );

}

export function fitsBrush( data, brush ) {

	if ( [ 'thickness', 'opacity' ].includes( brush ) ) return !! data?.pencilBrush;
	if ( [ 'simplify', 'resample', 'jitter' ].includes( brush ) ) return [ 'path', 'shape' ].includes( data?.kind );
	return true;

}

// Over a surface, a curve wins only within the inner half of the brush, so the surface around it stays in reach.
export function nearestTarget( curve, surface, radius ) {

	return curve && ( ! surface || curve.distance <= Math.max( 12, radius / 2 ) ) ? curve : surface;

}

function surfaceHits( editor, frame, x, y ) {

	const rect = editor.viewLayout.clientRect( frame );
	return editor.selector.getPointerIntersects( { x: ( x - rect.left ) / rect.width, y: ( y - rect.top ) / rect.height }, frame.camera, frame );

}

const depthOf = ( point, camera ) => - _point.copy( point ).applyMatrix4( camera.matrixWorldInverse ).z;

// The nearest path or outline within radius pixels that no surface hides.
export function curveUnder( editor, frame, x, y, radius, allows ) {

	const { viewTools } = editor;
	const curve = viewTools.pickPencilStroke( frame, x, y, radius, 'segment', { allows, kinds: [ 'path', 'shape' ] } );
	if ( ! curve ) return;
	const pixel = viewTools.project( curve.point, frame ), bounds = viewTools.layout.clientRect( frame );
	const front = pixel && surfaceHits( editor, frame, pixel[ 0 ] - frame.rect.x + bounds.left, pixel[ 1 ] - frame.rect.y + bounds.top )
		.find( ( { object } ) => object.isMesh && ! object.userData.object && modifierSource( object ).userData.modeling?.kind !== 'path' );
	if ( front && front.object !== curve.object && depthOf( front.point, frame.camera ) < depthOf( curve.point, frame.camera ) * .99 ) return;
	return curve;

}

// The nearest mesh whose points the brush reaches, for a pointer just outside its silhouette.
function meshNear( editor, frame, x, y, radius, allows ) {

	const { viewTools } = editor, bounds = viewTools.layout.clientRect( frame );
	const cursor = [ frame.rect.x + x - bounds.left, frame.rect.y + y - bounds.top ];
	let best, nearest = radius;
	editor.scene.traverseVisible( object => {

		if ( ! object.isMesh || ! isVisible( object ) || ! allows( object ) ) return;
		const { geometry } = object, position = geometry.attributes.position;
		if ( ! geometry.boundingBox ) geometry.computeBoundingBox();
		const { min, max } = geometry.boundingBox;
		const corners = [ min.x, max.x ].flatMap( a => [ min.y, max.y ].flatMap( b => [ min.z, max.z ].map( c =>
			viewTools.project( new THREE.Vector3( a, b, c ).applyMatrix4( object.matrixWorld ), frame ) ) ) );
		if ( corners.every( Boolean ) && [ 0, 1 ].some( axis => corners.every( corner => corner[ axis ] > cursor[ axis ] + nearest ) ||
			corners.every( corner => corner[ axis ] < cursor[ axis ] - nearest ) ) ) return;
		for ( let i = 0; i < position.count; i ++ ) {

			const pixel = viewTools.project( _point.fromBufferAttribute( position, i ).applyMatrix4( object.matrixWorld ), frame );
			const distance = pixel ? Math.hypot( pixel[ 0 ] - cursor[ 0 ], pixel[ 1 ] - cursor[ 1 ] ) : Infinity;
			if ( distance < nearest ) { nearest = distance; best = object; }

		}

	} );
	return best && { object: best, distance: nearest };

}

export function pickSculptTarget( editor, frame, x, y, brush, radius ) {

	const allows = object => ! object.userData.runtimeOnly && ! object.userData.measurement && editor.modeling.canEditTarget( object ) &&
		fitsBrush( modifierSource( object ).userData.modeling, brush );
	const curve = curveUnder( editor, frame, x, y, radius, allows );
	const curvesOnly = ! fitsBrush( null, brush );
	const hit = ! curvesOnly && surfaceHits( editor, frame, x, y ).find( ( { object } ) => ! object.userData.object && object.isMesh && allows( object ) );
	return ( nearestTarget( curve, hit && { object: hit.object, distance: 0 }, radius ) || ( curvesOnly ? null : meshNear( editor, frame, x, y, radius, allows ) ) )?.object || null;

}
