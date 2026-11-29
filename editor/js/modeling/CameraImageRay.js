import { MathUtils, Quaternion, Vector2, Vector3 } from 'three';
import { cameraAtAspect } from './CameraLens.js?v=optical-pointer';
import { sampleUVWarp } from './UVWarpSampler.js?v=optical-pointer';

const { degToRad } = MathUtils;
const pi = Math.PI;

function polynomial( r, k0, k1, k2, k3, k4 ) {

	return k0 + r * ( k1 + r * ( k2 + r * ( k3 + r * k4 ) ) );

}

// Evaluate the same output-to-direction projection as the camera shaders.
function lensDirection( uv, lens, aspect, direction ) {

	let x = 2 * ( uv.x - .5 - ( lens.shiftX ?? 0 ) );
	let y = 2 * ( uv.y - .5 - ( lens.shiftY ?? 0 ) );
	const model = lens.projection;
	const half = degToRad( lens.lensFov ?? 180 ) * .5;

	if ( model === 'Equirectangular' || model === 'Central Cylindrical' ) {

		const equirectangular = model === 'Equirectangular';
		const longitude = x * degToRad( lens.hFov ?? 360 ) * .5;
		const vertical = degToRad( Math.min( equirectangular ? 180 : 179, lens.vFov ?? 180 ) ) * .5;
		const latitude = equirectangular ? y * vertical : Math.atan( y * Math.tan( vertical ) );
		if ( Math.abs( longitude ) > pi || Math.abs( latitude ) > pi * .5 ) return false;
		direction.set( Math.sin( longitude ) * Math.cos( latitude ), Math.sin( latitude ), - Math.cos( longitude ) * Math.cos( latitude ) );

	} else if ( model === 'Equiangular Cubemap Face' ) {

		direction.set( Math.tan( x * pi * .25 ), Math.tan( y * pi * .25 ), -1 );

	} else {

		let angle, radius;
		if ( model === 'Fisheye Equisolid (Blender)' || model === 'Fisheye Polynomial (Blender)' ) {

			x *= .5 * ( lens.sensorWidth ?? 36 );
			y *= .5 * ( lens.sensorHeight ?? 20.25 );
			radius = Math.hypot( x, y );
			if ( model === 'Fisheye Equisolid (Blender)' ) {

				const diameter = 2 * ( lens.focalLength ?? 10.5 );
				if ( radius > diameter * Math.sin( half * .5 ) ) return false;
				angle = 2 * Math.asin( Math.min( 1, radius / diameter ) );

			} else {

				angle = - polynomial( radius, lens.blenderK0 ?? 0, lens.blenderK1 ?? -.02,
					lens.blenderK2 ?? 0, lens.blenderK3 ?? 0, lens.blenderK4 ?? 0 );
				if ( Math.abs( angle ) > half ) return false;

			}
			if ( radius <= 1e-8 ) {

				x = 0;
				y = 1;
				radius = 1;

			}

		} else {

			if ( model !== 'Fisheye Equidistant (Blender)' ) {

				x *= Math.max( aspect, 1 );
				y *= Math.max( 1 / aspect, 1 );

			}
			radius = Math.hypot( x, y );
			if ( radius > 1 ) return false;
			switch ( model ) {

				case 'Fisheye Equisolid': angle = 2 * Math.asin( radius * Math.sin( half * .5 ) ); break;
				case 'Fisheye Stereographic': angle = 2 * Math.atan( radius * Math.tan( Math.min( half, pi - .001 ) * .5 ) ); break;
				case 'Fisheye Orthographic': angle = Math.asin( radius * Math.sin( Math.min( half, pi * .5 ) ) ); break;
				case 'Mirror Ball': angle = 2 * Math.asin( radius ); break;
				case 'Fisheye Polynomial': angle = degToRad( polynomial( radius, lens.lensK0 ?? 0, lens.lensK1 ?? 90,
					lens.lensK2 ?? 0, lens.lensK3 ?? 0, lens.lensK4 ?? 0 ) ); break;
				default: angle = radius * half;

			}
			if ( angle < 0 || ( model !== 'Mirror Ball' && angle > half + 1e-6 ) ) return false;

		}
		const scale = Math.sin( angle ) / Math.max( radius, 1e-8 );
		direction.set( x * scale, y * scale, - Math.cos( angle ) );

	}
	const roll = degToRad( lens.roll ?? 0 ), pitch = degToRad( lens.pitch ?? 0 ), yaw = degToRad( lens.yaw ?? 0 );
	const { z } = direction;
	x = direction.x * Math.cos( roll ) - direction.y * Math.sin( roll );
	y = direction.x * Math.sin( roll ) + direction.y * Math.cos( roll );
	const tilted = y * Math.sin( pitch ) + z * Math.cos( pitch );
	direction.set( x * Math.cos( yaw ) - tilted * Math.sin( yaw ),
		y * Math.cos( pitch ) - z * Math.sin( pitch ),
		x * Math.sin( yaw ) + tilted * Math.cos( yaw ) ).normalize();
	return direction.lengthSq() > 0;

}

export class CameraImageRay {

	constructor() {

		this.uv = new Vector2();
		this.ndc = new Vector2();
		this.forward = new Vector3();
		this.rotation = new Quaternion();

	}

	set( raycaster, point, camera, projection ) {

		const { x, y } = point;
		if ( ! ( x >= 0 && x <= 1 && y >= 0 && y <= 1 ) ) return false;
		camera.updateWorldMatrix( true, false );
		const { lens, warp, aspect, sourceAspect } = projection ?? {};
		const uv = this.uv.set( x, 1 - y );
		if ( warp && ! sampleUVWarp( warp, uv.x, uv.y, uv ) ) return false;
		let depthScale;
		if ( lens ) {

			const { direction, origin } = raycaster.ray;
			if ( ! lensDirection( uv, lens, sourceAspect, direction ) ) return false;
			// Each cube face clips on its own forward axis.
			depthScale = Math.max( Math.abs( direction.x ), Math.abs( direction.y ), Math.abs( direction.z ) );
			origin.setFromMatrixPosition( camera.matrixWorld );
			direction.applyQuaternion( camera.getWorldQuaternion( this.rotation ) );
			raycaster.camera = camera;

		} else {

			let view = camera;
			if ( sourceAspect && sourceAspect !== aspect ) {

				this.sourceCamera = cameraAtAspect( camera, sourceAspect, this.sourceCamera );
				view = this.sourceCamera;

			}
			raycaster.setFromCamera( this.ndc.set( uv.x * 2 - 1, uv.y * 2 - 1 ), view );
			depthScale = raycaster.ray.direction.dot( view.getWorldDirection( this.forward ) );

		}
		raycaster.near = camera.near / depthScale;
		raycaster.far = camera.far / depthScale;
		raycaster.layers.mask = camera.layers.mask;
		return true;

	}

}
