import { armatureOf, boneRestScale } from './Armature.js?v=armature-apply';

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
export const bendHandleKeys = [ 'startHandle', 'endHandle' ];
export const bendHandleModes = Object.freeze( { auto: 'Automatic', absolute: 'Absolute', relative: 'Relative', tangent: 'Tangent' } );

export function bendSettings( rest ) {

	const data = rest?.bend;
	const segments = Number.isInteger( data?.segments ) ? Math.max( 1, Math.min( 32, data.segments ) ) : 1;
	return {
		segments, ...Object.fromEntries( fieldKeys.map( key => [ key, data?.[ key ] ?? bendFields[ key ].value ] ) ),
		...Object.fromEntries( bendHandleKeys.map( key => [ key, { mode: bendHandleMode( data?.[ key ] ), bone: data?.[ key ]?.bone || '' } ] ) )
	};

}

function bendHandleMode( handle ) {

	return Object.hasOwn( bendHandleModes, handle?.mode ) ? handle.mode : 'auto';

}

export function updateBendHandle( bone, key, mode, target ) {

	if ( ! bendHandleKeys.includes( key ) || ! Object.hasOwn( bendHandleModes, mode ) ) throw new Error( 'Choose a valid Bendy Bone handle mode.' );
	const previous = bone?.userData.armatureBone;
	const rig = armatureOf( bone );
	if ( ! previous || ! rig ) throw new Error( 'Choose an authored Bendy Bone.' );
	if ( mode !== 'auto' && target && ( target === bone || ! target.userData.armatureBone || armatureOf( target ) !== rig ) ) {

		throw new Error( 'Choose a different authored bone in the same armature.' );

	}
	const uuid = mode === 'auto' ? '' : target?.uuid ?? '';
	const current = previous.bend?.[ key ];
	if ( mode === bendHandleMode( current ) && uuid === ( current?.bone || '' ) ) return previous;
	return { ...previous, bend: { ...previous.bend, [ key ]: { mode, bone: uuid } } };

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

export function bendHandles( bone, byId ) {

	const rest = bone.userData.armatureBone;
	const automatic = [
		rest.connected && bone.parent?.userData.armatureBone ? bone.parent : null,
		bone.children.find( child => child.isBone && child.userData.armatureBone?.connected )
	];
	return bendHandleKeys.map( ( key, index ) => {

		const handle = rest.bend?.[ key ];
		const mode = bendHandleMode( handle );
		if ( mode === 'auto' ) return { mode, bone: automatic[ index ] };
		const target = handle.bone && ( byId ? byId.get( handle.bone ) : armatureOf( bone )?.getObjectByProperty( 'uuid', handle.bone ) );
		return { mode, bone: target !== bone && target?.userData?.armatureBone && armatureOf( target ) === armatureOf( bone ) ? target : null };

	} );

}

export function bendHandleFrames( handles, matrix, restMatrix ) {

	return handles.map( ( { mode, bone }, index ) => bone && ( {
		mode, basis: matrix( bone ), length: bone.userData.armatureBone.length,
		restBasis: mode === 'relative' ? restMatrix?.( bone, index ) : null
	} ) );

}

function rigRestMatrix( THREE, bone ) {

	const rest = bone.userData.armatureBone;
	const local = new THREE.Matrix4().compose(
		new THREE.Vector3().fromArray( rest.position ), new THREE.Quaternion().fromArray( rest.quaternion ),
		new THREE.Vector3().setScalar( boneRestScale( rest ) )
	);
	return bone.parent?.userData.armatureBone ? local.premultiply( rigRestMatrix( THREE, bone.parent ) ) : local;

}

export function mirroredBend( bend, retarget ) {

	if ( ! bend ) return bend;
	const next = { ...bend };
	for ( const key of [ 'curveInX', 'curveOutX', 'rollIn', 'rollOut' ] ) if ( next[ key ] !== undefined ) next[ key ] *= - 1;
	if ( retarget ) for ( const key of bendHandleKeys ) if ( next[ key ]?.bone ) {

		next[ key ] = { ...next[ key ], bone: retarget( next[ key ].bone ) };

	}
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
	const length = rest.length;
	const end = new THREE.Vector3( 0, length, 0 );
	function tangent( handle, atStart ) {

		if ( ! handle?.basis ) return axis.clone();
		const direction = axis.clone();
		if ( handle.mode === 'absolute' ) {

			direction.set( 0, atStart ? 0 : handle.length, 0 ).applyMatrix4( handle.basis ).applyMatrix4( inverse );
			if ( atStart ) direction.negate();
			else direction.sub( end );

		} else if ( handle.mode === 'relative' ) {

			if ( ! handle.restBasis ) return axis.clone();
			const origin = new THREE.Vector3().setFromMatrixPosition( handle.restBasis ).applyMatrix4( inverse );
			direction.setFromMatrixPosition( handle.basis ).applyMatrix4( inverse ).sub( origin );

		} else {

			direction.transformDirection( handle.basis ).transformDirection( inverse );
			if ( handle.mode === 'auto' ) direction.add( axis );

		}
		return direction.lengthSq() > 1e-12 ? direction.normalize() : axis.clone();

	}
	const first = tangent( previous, true ).multiplyScalar( length * Math.max( 0, settings.easeIn ) / 3 );
	first.add( new THREE.Vector3( settings.curveInX, 0, settings.curveInZ ) );
	const last = end.clone().addScaledVector( tangent( following, false ), - length * Math.max( 0, settings.easeOut ) / 3 );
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

export function posedBendFrames( THREE, bone, rest, restOnly = false ) {

	if ( !( rest.bend?.segments > 1 ) ) return;
	const rig = armatureOf( bone );
	const handles = bendHandles( bone );
	const matrix = target => { target.updateWorldMatrix( true, false ); return target.matrixWorld; };
	const restMatrix = ! restOnly && rig ? target => rigRestMatrix( THREE, target ).premultiply( rig.matrixWorld ) : null;
	return bendFrames( THREE, rest, restOnly ? null : bone.userData.armatureBendPose, bone.matrixWorld, ...bendHandleFrames( handles, matrix, restMatrix ) );

}

export function sampleBendyBone( THREE, bone, t ) {

	const rest = bone.userData.armatureBone;
	bone.updateWorldMatrix( true, false );
	const frames = posedBendFrames( THREE, bone, rest );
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
