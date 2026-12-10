import * as THREE from 'three';
import { isProjector, projectorOptics } from '../../../engine/assets/Projector.js';
import { hasRestriction } from '../../../engine/scene/ObjectRestrictions.js';
import { activeCameraLens } from '../../../engine/modeling/CameraLens.js';
import { cameraProjectionUV } from './CameraProjectionUV.js?v=optical-area';
import { resolveUVWarp } from '../../../engine/modeling/UVWarp.js';
import { lightViewCamera, solvedCameraAspect } from '../../../engine/modeling/LightView.js';

function surface( object ) {

	return object?.isMesh && ! object.isInstancedMesh && ! object.isSkinnedMesh && ! object.userData.runtimeOnly &&
		object.geometry?.attributes.position && ! hasRestriction( object, 'disabled' );

}

function raycastMesh( object, material, { MeshBVH, acceleratedRaycast } ) {

	const source = object.geometry;
	const geometry = new THREE.BufferGeometry();
	for ( const name of [ 'position', 'normal' ] ) {

		const attribute = source.getAttribute( name );
		if ( attribute ) geometry.setAttribute( name, attribute );

	}
	geometry.setIndex( source.getIndex() );
	geometry.setDrawRange( source.drawRange.start, source.drawRange.count );
	geometry.boundsTree = new MeshBVH( geometry, { indirect: true } );
	const mesh = new THREE.Mesh( geometry, material );
	mesh.raycast = acceleratedRaycast;
	mesh.matrixWorld.copy( object.matrixWorld );
	return mesh;

}

export async function bakeProjectorCalibration( editor, { projector, camera, receiver, mirror, width = 49, height, sourceAspect, outputAspect } ) {

	if ( ! isProjector( projector ) || hasRestriction( projector, 'locked' ) || hasRestriction( projector, 'disabled' ) ) {

		throw new Error( 'Choose an editable projector.' );

	}
	if ( ! camera?.isCamera || hasRestriction( camera, 'disabled' ) ) throw new Error( 'Choose a scene camera for the source view.' );
	if ( ! surface( receiver ) || ( mirror && ( mirror === receiver || ! surface( mirror ) ) ) ) {

		throw new Error( 'Choose a receiver mesh and, optionally, a separate mirror mesh.' );

	}
	const sceneId = editor.scene.uuid;
	const acceleration = await import( 'three-mesh-bvh' );
	if ( sceneId !== editor.scene.uuid || [ projector, camera, receiver, mirror ].filter( Boolean ).some( item => editor.objectByUuid( item.uuid ) !== item ) ) {

		throw new Error( 'The scene changed before calibration could start.' );

	}
	editor.scene.updateMatrixWorld( true );
	const view = lightViewCamera( THREE, projector );
	sourceAspect ||= solvedCameraAspect( camera ) ?? ( camera.isPerspectiveCamera ?
		camera.aspect : ( camera.right - camera.left ) / ( camera.top - camera.bottom ) );
	const frame = projector.projectorFrame;
	const settings = editor.scripts[ projector.uuid ]?.find( script => script.assetBehavior === 'projector' )?.parameters;
	const calibration = resolveUVWarp( editor.scene, projector.userData.uvWarp );
	outputAspect ||= frame?.aspect || settings?.aspect || calibration?.outputAspect || view.aspect;
	if ( ! Number.isFinite( sourceAspect ) || sourceAspect < 1 / 16 || sourceAspect > 16 ||
		! Number.isFinite( outputAspect ) || outputAspect < .1 || outputAspect > 16 ) {

		throw new Error( 'Enter valid source and projector aspect ratios.' );

	}
	const optics = projectorOptics( frame?.throwRatio ?? settings?.throwRatio ?? 1.2, outputAspect );
	if ( ! frame && Number.isFinite( settings?.range ) ) view.far = Math.max( view.near + .01, settings.range );
	view.aspect = outputAspect;
	view.fov = THREE.MathUtils.radToDeg( 2 * Math.atan( optics.height ) );
	view.updateProjectionMatrix();
	height ??= Math.max( 2, Math.min( 256, Math.round( ( width - 1 ) / outputAspect ) + 1 ) );
	if ( ! Number.isInteger( width ) || width < 2 || width > 256 ||
		! Number.isInteger( height ) || height < 2 || height > 256 ) throw new Error( 'Use between 2 and 256 grid points on each axis.' );

	const sourceUV = cameraProjectionUV( camera, sourceAspect );
	const material = new THREE.MeshBasicMaterial( { side: THREE.DoubleSide } );
	const target = raycastMesh( receiver, material, acceleration );
	const reflector = mirror && raycastMesh( mirror, material, acceleration );
	const normalMatrix = reflector && new THREE.Matrix3().getNormalMatrix( reflector.matrixWorld );
	const ray = new THREE.Raycaster();
	ray.firstHitOnly = true;
	const screen = new THREE.Vector2(), uv = new THREE.Vector2(), normal = new THREE.Vector3();
	const forward = view.getWorldDirection( new THREE.Vector3() );
	const intersections = [];
	const vertices = [];
	let samples = 0;

	const hit = mesh => {

		intersections.length = 0;
		return ray.intersectObject( mesh, false, intersections )[ 0 ];

	};
	const sample = ( u, v ) => {

		ray.setFromCamera( screen.set( 2 * u - 1, 2 * v - 1 ), view );
		const depthScale = ray.ray.direction.dot( forward );
		ray.near = view.near / depthScale;
		ray.far = view.far / depthScale;
		if ( reflector ) {

			const bounce = hit( reflector );
			if ( ! bounce ) return [ u, v, 0, 0, -1 ];
			normal.copy( bounce.normal ?? bounce.face.normal ).applyNormalMatrix( normalMatrix );
			ray.ray.direction.reflect( normal );
			ray.ray.origin.copy( bounce.point );
			ray.near = Math.max( 1e-6, bounce.distance * 1e-6 );
			ray.far -= bounce.distance;

		}
		const targetHit = hit( target );
		if ( ! targetHit || ! sourceUV( targetHit.point, uv ) ) return [ u, v, 0, 0, -1 ];
		samples ++;
		return [ u, v, uv.x, uv.y, 1 ];

	};
	for ( let row = 0; row < height; row ++ ) {

		for ( let column = 0; column < width; column ++ ) vertices.push( sample( column / ( width - 1 ), row / ( height - 1 ) ) );

	}
	material.dispose();
	if ( ! samples ) throw new Error( 'No projector rays reached the receiver within the source camera frame.' );
	const model = activeCameraLens( camera )?.projection;
	if ( model === 'Equirectangular' || model === 'Central Cylindrical' ) {

		const seam = new Set();
		const check = ( a, b ) => {

			if ( b[ 4 ] >= 0 && Math.abs( a[ 2 ] - b[ 2 ] ) > .5 ) seam.add( a[ 2 ] < b[ 2 ] ? a : b );

		};
		vertices.forEach( ( vertex, i ) => {

			if ( vertex[ 4 ] < 0 ) return;
			if ( i % width + 1 < width ) check( vertex, vertices[ i + 1 ] );
			if ( i + width < vertices.length ) check( vertex, vertices[ i + width ] );

		} );
		for ( const vertex of seam ) vertex[ 4 ] = -1;
		samples -= seam.size;

	}
	const covered = vertices.some( ( vertex, i ) => {

		if ( i % width + 1 === width || i + width >= vertices.length ) return false;
		return Number( vertex[ 4 ] >= 0 ) + Number( vertices[ i + 1 ][ 4 ] >= 0 ) +
			Number( vertices[ i + width ][ 4 ] >= 0 ) + Number( vertices[ i + width + 1 ][ 4 ] >= 0 ) >= 3;

	} );
	if ( ! covered ) throw new Error( 'No complete calibration triangles. Increase grid density or adjust the source view.' );
	return {
		samples,
		warp: { name: ( projector.name || 'Projector' ) + ' · ' + ( receiver.name || 'Receiver' ), width, height, sourceAspect, outputAspect, vertices }
	};

}

export function openProjectorCalibration( editor, projector, save ) {

	const dialog = document.createElement( 'dialog' );
	dialog.className = 'project-save-dialog';
	dialog.setAttribute( 'aria-label', 'Bake Projector Warp' );
	const form = document.createElement( 'form' );
	const title = document.createElement( 'h2' );
	title.textContent = 'Bake Projector Warp';
	form.append( title );

	function field( title, control ) {

		const label = document.createElement( 'label' );
		label.append( title, control );
		form.append( label );
		return control;

	}
	function picker( title, accept, fallback, selected ) {

		const select = document.createElement( 'select' );
		select.append( new Option( fallback, '' ) );
		editor.scene.traverse( object => {

			if ( accept( object ) ) select.append( new Option( object.name || object.type, object.uuid ) );

		} );
		select.value = selected ?? '';
		if ( select.selectedIndex < 0 ) select.value = '';
		return field( title, select );

	}
	const camera = picker( 'Source camera', object => object.isCamera && ! hasRestriction( object, 'disabled' ),
		'Choose camera…', editor.activeDirectorCamera?.uuid );
	const receiver = picker( 'Receiver mesh', surface, 'Choose receiver…', projector.userData.projectorTarget );
	const mirror = picker( 'Mirror mesh', surface, 'None · Direct projection' );
	camera.required = receiver.required = true;
	const width = field( 'Grid columns', document.createElement( 'input' ) );
	Object.assign( width, { type: 'number', min: 2, max: 256, value: 49, required: true } );
	const aspect = field( 'Camera source aspect (0 = auto)', document.createElement( 'input' ) );
	Object.assign( aspect, { type: 'number', min: 0, max: 16, step: 'any', value: 0, required: true } );
	const output = field( 'Projector aspect (0 = auto)', document.createElement( 'input' ) );
	Object.assign( output, { type: 'number', min: 0, max: 16, step: 'any', value: 0, required: true } );
	const status = document.createElement( 'output' );
	status.setAttribute( 'role', 'status' );
	const actions = document.createElement( 'div' );
	actions.className = 'project-save-actions';
	const cancel = document.createElement( 'button' );
	cancel.type = 'button';
	cancel.textContent = 'Cancel';
	cancel.onclick = () => dialog.close();
	const bake = document.createElement( 'button' );
	bake.type = 'submit';
	bake.textContent = 'Bake and Assign';
	actions.append( cancel, bake );
	form.append( status, actions );
	form.onsubmit = async event => {

		event.preventDefault();
		if ( bake.disabled ) return;
		bake.disabled = true;
		status.textContent = 'Baking calibration…';
		try {

			const result = await bakeProjectorCalibration( editor, {
				projector, camera: editor.objectByUuid( camera.value ), receiver: editor.objectByUuid( receiver.value ),
				mirror: mirror.value ? editor.objectByUuid( mirror.value ) : undefined,
				width: width.valueAsNumber, sourceAspect: aspect.valueAsNumber, outputAspect: output.valueAsNumber
			} );
			if ( ! dialog.open ) return;
			save( result );
			dialog.close();

		} catch ( error ) {

			status.textContent = error.message;
			bake.disabled = false;

		}

	};
	dialog.onclose = () => dialog.remove();
	dialog.append( form );
	document.body.append( dialog );
	dialog.showModal();

}
