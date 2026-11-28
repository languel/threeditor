export function localTransform( object ) {

	return { position: object.position.toArray(), rotation: object.rotation.toArray(), scale: object.scale.toArray() };

}

export function applyLocalTransform( object, transform ) {

	if ( ! transform ) return;
	object.position.fromArray( transform.position );
	object.rotation.fromArray( transform.rotation );
	object.scale.fromArray( transform.scale );
	object.updateMatrix();

}

export function relativeTransform( THREE, object, parent ) {

	if ( ! object.matrixAutoUpdate ) throw new Error( 'Keep Transform requires editable location, rotation, and scale.' );
	parent.updateWorldMatrix( true, false );
	object.updateWorldMatrix( true, false );
	if ( parent.matrixWorld.determinant() === 0 ) throw new Error( 'The parent transform has a zero scale axis.' );
	const local = new THREE.Matrix4().copy( parent.matrixWorld ).invert().multiply( object.matrixWorld );
	const position = new THREE.Vector3(), rotation = new THREE.Quaternion(), scale = new THREE.Vector3();
	local.decompose( position, rotation, scale );
	const candidate = new THREE.Matrix4().compose( position, rotation, scale );
	if ( local.elements.some( ( value, index ) => ! Number.isFinite( candidate.elements[ index ] ) ||
		Math.abs( value - candidate.elements[ index ] ) > 1e-7 * Math.max( 1, Math.abs( value ) ) ) ) {

		throw new Error( 'Keep Transform cannot represent shear with editable transform fields.' );

	}
	return { position: position.toArray(), rotation: new THREE.Euler().setFromQuaternion( rotation, object.rotation.order ).toArray(), scale: scale.toArray() };

}
