import { Box3, Quaternion, Vector3 } from 'three';

// Targets can expose local-space points of interest (for example a head or
// articulated tool tip). Plain scene objects use their bounds or origin.
export function frameCamera( scene, camera, once = false, orbitCenter ) {

	const spec = camera?.userData?.framing;
	if ( ! spec?.target || ( ! once && ! [ 'follow', 'steady' ].includes( spec.mode ) ) ) return;
	const object = scene.getObjectByProperty( 'uuid', spec.target );
	if ( ! object || object === camera ) return;
	for ( let parent = object.parent; parent; parent = parent.parent ) if ( parent === camera ) return;
	const targets = object.getFramingTargets?.();
	const anchor = targets?.[ spec.part ];
	const point = new Vector3();
	let size;
	if ( anchor ) {

		object.localToWorld( point.copy( anchor.position ) );
		size = anchor.height * object.getWorldScale( new Vector3() ).y;

	} else if ( spec.part === 'origin' || object.isBone ) {

		object.getWorldPosition( point );

	} else {

		object.updateWorldMatrix( true, false );
		const bounds = new Box3().setFromObject( object );
		if ( bounds.isEmpty() ) object.getWorldPosition( point );
		else {

			bounds.getCenter( point );
			const extent = bounds.getSize( new Vector3() );
			size = 1.2 * Math.max( extent.y, extent.x / ( camera.aspect || 1 ), extent.z );

		}

	}
	const height = spec.height > 0 ? spec.height : size || 2;
	const rotation = camera.getWorldQuaternion( new Quaternion() );
	const position = camera.getWorldPosition( new Vector3() );
	const offset = point.clone().sub( position ).applyQuaternion( rotation.clone().invert() );
	const margin = ! once && spec.mode === 'steady' ? height * 0.12 : 0;
	const trim = value => Math.sign( value ) * Math.max( 0, Math.abs( value ) - margin );
	offset.x = trim( offset.x );
	offset.y = trim( offset.y );
	if ( camera.isOrthographicCamera ) {

		camera.zoom = Math.abs( camera.top - camera.bottom ) / height;
		offset.z = offset.z < - camera.near ? 0 : offset.z + Math.max( height, 1 );

	} else if ( camera.isPerspectiveCamera ) {

		offset.z = trim( offset.z + height / ( 2 * Math.tan( camera.getEffectiveFOV() * Math.PI / 360 ) ) );

	} else return;
	const delta = offset.applyQuaternion( rotation );
	position.add( delta );
	if ( orbitCenter ) orbitCenter.copy( point );
	camera.position.copy( camera.parent ? camera.parent.worldToLocal( position ) : position );
	camera.updateProjectionMatrix();
	camera.updateMatrixWorld( true );
	return true;

}
