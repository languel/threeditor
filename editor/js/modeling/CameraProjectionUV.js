import { MathUtils, Quaternion, Vector3 } from 'three';
import { activeCameraLens } from './CameraLens.js?v=blender-fisheye';

const { clamp, degToRad } = MathUtils;
const pi = Math.PI;

function polynomialRadius( coefficients, theta, limit ) {

	// Accept the innermost solution if a calibration folds back on itself.
	const value = r => coefficients.reduceRight( ( angle, term ) => angle * r + term, 0 ) - theta;
	let low = 0, lowValue = value( 0 );
	if ( Math.abs( lowValue ) < 1e-10 ) return 0;
	for ( let step = 1; step <= 48; step ++ ) {

		let high = limit * step / 48;
		const highValue = value( high );
		if ( lowValue * highValue <= 0 ) {

			for ( let iteration = 0; iteration < 24; iteration ++ ) {

				const midway = ( low + high ) * .5;
				if ( lowValue * value( midway ) <= 0 ) high = midway;
				else low = midway;

			}
			return ( low + high ) * .5;

		}
		low = high;
		lowValue = highValue;

	}
	return NaN;

}

export function cameraProjectionUV( camera, aspect ) {

	camera.updateWorldMatrix( true, false );
	const point = new Vector3();
	const lens = activeCameraLens( camera );
	if ( ! lens ) {

		const view = camera.clone( false );
		if ( view.isPerspectiveCamera ) view.aspect = aspect;
		else {

			const center = ( view.left + view.right ) * .5;
			const half = ( view.top - view.bottom ) * aspect * .5;
			view.left = center - half;
			view.right = center + half;

		}
		view.updateProjectionMatrix();
		return ( world, uv ) => {

			point.copy( world ).applyMatrix4( camera.matrixWorldInverse );
			if ( - point.z < view.near || - point.z > view.far ) return false;
			point.applyMatrix4( view.projectionMatrix );
			return inFrame( uv.set( .5 + .5 * point.x, .5 + .5 * point.y ) );

		};

	}
	const origin = camera.getWorldPosition( new Vector3() );
	const inverse = camera.getWorldQuaternion( new Quaternion() ).invert();
	const angles = [
		[ new Vector3( 0, 1, 0 ), lens.yaw ?? 0 ],
		[ new Vector3( 1, 0, 0 ), - ( lens.pitch ?? 0 ) ],
		[ new Vector3( 0, 0, 1 ), - ( lens.roll ?? 0 ) ]
	].map( ( [ axis, angle ] ) => new Quaternion().setFromAxisAngle( axis, degToRad( angle ) ) );
	const half = degToRad( lens.lensFov ?? 180 ) * .5;
	const centerU = .5 + ( lens.shiftX ?? 0 ), centerV = .5 + ( lens.shiftY ?? 0 );
	const width = lens.sensorWidth ?? 36, height = lens.sensorHeight ?? 20.25;
	const focal = lens.focalLength ?? 10.5;
	const polynomial = [ lens.lensK0 ?? 0, lens.lensK1 ?? 90, lens.lensK2 ?? 0, lens.lensK3 ?? 0, lens.lensK4 ?? 0 ].map( degToRad );
	const blender = [ lens.blenderK0 ?? 0, lens.blenderK1 ?? -.02, lens.blenderK2 ?? 0, lens.blenderK3 ?? 0, lens.blenderK4 ?? 0 ].map( value => - value );
	const sensorRadius = Math.hypot( width * Math.max( centerU, 1 - centerU ), height * Math.max( centerV, 1 - centerV ) );
	const model = lens.projection;

	return ( world, uv ) => {

		point.copy( world ).sub( origin );
		const distance = point.length();
		if ( distance <= 1e-8 ) return false;
		point.applyQuaternion( inverse );
		const depth = Math.max( Math.abs( point.x ), Math.abs( point.y ), Math.abs( point.z ) );
		if ( depth < camera.near || depth > camera.far ) return false;
		point.multiplyScalar( 1 / distance );
		for ( const rotation of angles ) point.applyQuaternion( rotation );
		const { x, y, z } = point;
		if ( model === 'Equirectangular' || model === 'Central Cylindrical' ) {

			const full = degToRad( lens.hFov ?? 360 );
			const vertical = degToRad( Math.min( model === 'Equirectangular' ? 180 : 179, lens.vFov ?? 180 ) );
			const longitude = Math.atan2( x, - z );
			const latitude = Math.asin( clamp( y, -1, 1 ) );
			const v = model === 'Equirectangular' ? latitude / vertical :
				Math.tan( latitude ) / ( 2 * Math.tan( vertical * .5 ) );
			return inFrame( uv.set( centerU + longitude / full, centerV + v ) );

		}
		if ( model === 'Equiangular Cubemap Face' ) {

			return z < 0 && inFrame( uv.set( centerU + 2 * Math.atan2( x, - z ) / pi, centerV + 2 * Math.atan2( y, - z ) / pi ) );

		}
		const length = Math.hypot( x, y );
		const theta = Math.atan2( length, - z );
		if ( model !== 'Mirror Ball' && theta > half ) return false;
		const ux = length > 1e-8 ? x / length : 0;
		const vy = length > 1e-8 ? y / length : 1;
		if ( model === 'Fisheye Equisolid (Blender)' || model === 'Fisheye Polynomial (Blender)' ) {

			const r = model === 'Fisheye Equisolid (Blender)' ? 2 * focal * Math.sin( theta * .5 ) : polynomialRadius( blender, theta, sensorRadius );
			return inFrame( uv.set( centerU + ux * r / width, centerV + vy * r / height ) );

		}
		let radius = theta / half;
		switch ( model ) {

			case 'Fisheye Equisolid': radius = Math.sin( theta * .5 ) / Math.sin( half * .5 ); break;
			case 'Fisheye Stereographic': {
				const limit = Math.min( half, pi - .001 );
				radius = Math.tan( theta * .5 ) / Math.tan( limit * .5 );
				break;
			}
			case 'Fisheye Orthographic':
				if ( theta > pi * .5 ) return false;
				radius = Math.sin( theta ) / Math.sin( Math.min( half, pi * .5 ) );
				break;
			case 'Mirror Ball': radius = Math.sin( theta * .5 ); break;
			case 'Fisheye Polynomial': radius = polynomialRadius( polynomial, theta, 1 ); break;

		}
		const blenderEquidistant = model === 'Fisheye Equidistant (Blender)';
		const uScale = blenderEquidistant ? 1 : Math.max( aspect, 1 );
		const vScale = blenderEquidistant ? 1 : Math.max( 1 / aspect, 1 );
		return radius <= 1 && inFrame( uv.set( centerU + .5 * ux * radius / uScale, centerV + .5 * vy * radius / vScale ) );

	};

}

function inFrame( uv ) {

	const epsilon = 1e-8;
	if ( ! ( uv.x >= -epsilon && uv.x <= 1 + epsilon && uv.y >= -epsilon && uv.y <= 1 + epsilon ) ) return false;
	uv.clampScalar( 0, 1 );
	return true;

}
