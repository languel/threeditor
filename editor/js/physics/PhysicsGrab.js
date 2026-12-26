import * as THREE from 'three';
import { meshHit, rayToView } from '../modeling/SurfacePicking.js?v=pivots-1';

// While the timeline runs, dragging a body with the Select tool pulls on it at
// the point under the pointer, and letting go throws it.
export function addPhysicsGrab( editor, viewport, { overGizmo, render } ) {

	const ray = new THREE.Raycaster();
	const line = new THREE.Line( new THREE.BufferGeometry().setAttribute( 'position', new THREE.Float32BufferAttribute( new Float32Array( 6 ), 3 ) ),
		new THREE.LineBasicMaterial( { color: 0xff8c1a, depthTest: false, toneMapped: false } ) );
	line.frustumCulled = false;
	line.renderOrder = 4;
	let held = null;

	line.onBeforeRender = () => {

		if ( ! held ) return;
		const { position } = line.geometry.attributes;
		held.hand.point().toArray( position.array, 0 );
		held.target.toArray( position.array, 3 );
		position.needsUpdate = true;

	};

	function end() {

		if ( ! held ) return;
		held.hand.end();
		held = null;
		line.removeFromParent();
		render();

	}

	viewport.addEventListener( 'pointerdown', event => {

		const { timeline, viewTools, modeling } = editor, physics = timeline?.physics;
		if ( held || event.button !== 0 || event.altKey || event.shiftKey || event.ctrlKey || event.metaKey || event.target !== editor.renderer?.domElement ||
			! timeline?.playing || ! physics?.simulated || viewTools.mode || viewTools.armature.mode || modeling.editMode || modeling.brush || modeling.selectionTool !== 'select' ||
			editor.modalTransform?.active || editor.controls?.navigationGesture( event ) || overGizmo() ) return;
		const frame = editor.viewLayout.at( event.clientX, event.clientY );
		if ( ! frame ) return;
		const hit = meshHit( rayToView( ray, editor.viewLayout, frame, event.clientX, event.clientY ), editor.scene );
		let object = hit?.object;
		while ( object && ! physics.moves( object ) ) object = object.parent;
		const hand = object && physics.grab( object, hit.point );
		if ( ! hand ) return;
		event.preventDefault();
		event.stopImmediatePropagation(); // the click that follows still selects
		event.target.setPointerCapture( event.pointerId );
		held = { hand, id: event.pointerId, frame, target: hit.point.clone(),
			plane: new THREE.Plane().setFromNormalAndCoplanarPoint( frame.camera.getWorldDirection( new THREE.Vector3() ), hit.point ) };
		editor.sceneHelpers.add( line );

	}, true );
	viewport.addEventListener( 'pointermove', event => {

		if ( held?.id !== event.pointerId ) return;
		event.stopImmediatePropagation();
		rayToView( ray, editor.viewLayout, held.frame, event.clientX, event.clientY );
		const point = ray.ray.intersectPlane( held.plane, new THREE.Vector3() );
		if ( point ) held.hand.move( held.target.copy( point ) );

	}, true );
	for ( const type of [ 'pointerup', 'pointercancel', 'lostpointercapture' ] ) viewport.addEventListener( type, event => { if ( held?.id === event.pointerId ) end(); }, true );
	editor.signals.timelineFrameChanged.add( () => { if ( held && ! editor.timeline.playing ) end(); } );

}
