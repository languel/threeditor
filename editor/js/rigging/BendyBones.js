export const bendFields = Object.freeze( {
	easeIn: { label: 'Ease In', value: 1, min: 0, max: 4 },
	easeOut: { label: 'Ease Out', value: 1, min: 0, max: 4 },
	curveInX: { label: 'Curve In X', value: 0, min: - 1e4, max: 1e4 },
	curveInZ: { label: 'Curve In Z', value: 0, min: - 1e4, max: 1e4 },
	curveOutX: { label: 'Curve Out X', value: 0, min: - 1e4, max: 1e4 },
	curveOutZ: { label: 'Curve Out Z', value: 0, min: - 1e4, max: 1e4 },
	rollIn: { label: 'Roll In', value: 0, min: - 8 * Math.PI, max: 8 * Math.PI },
	rollOut: { label: 'Roll Out', value: 0, min: - 8 * Math.PI, max: 8 * Math.PI }
} );

const fieldKeys = Object.keys( bendFields );

export function bendSettings( rest ) {

	const data = rest?.bend;
	const segments = Number.isInteger( data?.segments ) ? Math.max( 1, Math.min( 32, data.segments ) ) : 1;
	return { segments, ...Object.fromEntries( fieldKeys.map( key => [ key, data?.[ key ] ?? bendFields[ key ].value ] ) ) };

}

export function updateBendSettings( rest, patch, pose = false ) {

	let next = rest;
	for ( const [ key, value ] of Object.entries( patch ) ) {

		if ( value === undefined ) continue;
		const field = bendFields[ key ];
		const valid = ! pose && key === 'segments' ? Number.isInteger( value ) && value >= 1 && value <= 32 :
			field && Number.isFinite( value ) && value >= ( pose ? - field.max : field.min ) && value <= field.max;
		if ( ! valid ) throw new Error( 'Invalid bend setting for ' + ( field?.label ?? key ) + '.' );
		if ( value === ( rest?.[ key ] ?? ( pose ? 0 : field?.value ?? 1 ) ) ) continue;
		next = { ...next, [ key ]: value };

	}
	return next;

}

export function bendHandles( bone ) {

	return [ bone.userData.armatureBone.connected && bone.parent?.userData.armatureBone ? bone.parent : null,
		bone.children.find( child => child.isBone && child.userData.armatureBone?.connected ) ];

}

export function mirroredBend( bend ) {

	if ( ! bend ) return bend;
	const next = { ...bend };
	for ( const key of [ 'curveInX', 'curveOutX', 'rollIn', 'rollOut' ] ) if ( next[ key ] !== undefined ) next[ key ] *= - 1;
	return next;

}

// Sample the cubic in the bone's own space, so the final skin matrix retains
// inherited scale, including a rig scaled differently along each axis.
export function bendFrames( THREE, rest, pose, basis, previous, following ) {

	const { segments, ...settings } = bendSettings( rest );
	if ( segments === 1 || ! basis?.determinant() ) return;
	for ( const key of fieldKeys ) settings[ key ] += pose?.[ key ] ?? 0;
	const axis = new THREE.Vector3( 0, 1, 0 );
	const inverse = basis.clone().invert();
	function tangent( handle ) {

		if ( ! handle ) return axis.clone();
		const direction = axis.clone().transformDirection( handle ).transformDirection( inverse ).add( axis );
		return direction.lengthSq() > 1e-12 ? direction.normalize() : axis.clone();

	}
	const length = rest.length;
	const end = new THREE.Vector3( 0, length, 0 );
	const first = tangent( previous ).multiplyScalar( length * Math.max( 0, settings.easeIn ) / 3 );
	first.add( new THREE.Vector3( settings.curveInX, 0, settings.curveInZ ) );
	const last = end.clone().addScaledVector( tangent( following ), - length * Math.max( 0, settings.easeOut ) / 3 );
	last.add( new THREE.Vector3( settings.curveOutX, 0, settings.curveOutZ ) );
	const frames = [];
	const one = new THREE.Vector3( 1, 1, 1 );
	const center = new THREE.Vector3(), direction = new THREE.Vector3();
	const quaternion = new THREE.Quaternion(), twist = new THREE.Quaternion();
	const middleTangent = last.clone().sub( first ), endTangent = end.clone().sub( last );
	for ( let index = 0; index <= segments; index ++ ) {

		const t = index / segments, u = 1 - t;
		center.copy( first ).multiplyScalar( 3 * u * u * t ).addScaledVector( last, 3 * u * t * t ).addScaledVector( end, t ** 3 );
		direction.copy( first ).multiplyScalar( u * u ).addScaledVector( middleTangent, 2 * u * t ).addScaledVector( endTangent, t * t );
		const roll = settings.rollIn + ( settings.rollOut - settings.rollIn ) * t;
		quaternion.setFromUnitVectors( axis, direction.lengthSq() > 1e-16 ? direction.normalize() : axis ).multiply( twist.setFromAxisAngle( axis, roll ) );
		frames.push( new THREE.Matrix4().compose( center, quaternion, one ) );

	}
	return frames;

}

export function sampleBendyBone( THREE, bone, t ) {

	const rest = bone.userData.armatureBone;
	bone.updateWorldMatrix( true, false );
	const handles = rest.bend?.segments > 1 ? bendHandles( bone ) : [];
	for ( const handle of handles ) handle?.updateWorldMatrix( true, false );
	const frames = bendFrames( THREE, rest, bone.userData.armatureBendPose, bone.matrixWorld, ...handles.map( handle => handle?.matrixWorld ) );
	const position = new THREE.Vector3( 0, rest.length * t, 0 );
	const tangent = new THREE.Vector3( 0, 1, 0 );
	if ( frames ) {

		const u = Math.max( 0, Math.min( 1, t ) ) * ( frames.length - 1 );
		const index = Math.min( Math.floor( u ), frames.length - 2 );
		const a = frames[ index ], b = frames[ index + 1 ];
		position.setFromMatrixPosition( a ).lerp( new THREE.Vector3().setFromMatrixPosition( b ), u - index );
		tangent.transformDirection( a ).lerp( new THREE.Vector3( 0, 1, 0 ).transformDirection( b ), u - index );

	}
	return { point: position.applyMatrix4( bone.matrixWorld ).toArray(), tangent: tangent.transformDirection( bone.matrixWorld ).toArray() };

}
