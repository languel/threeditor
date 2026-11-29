import * as THREE from 'three';
import { CompositorRuntime } from '../nodes/CompositorRuntime.js?v=uv-calibration';
import { createWebGPUCompositor, webGPUCubeTarget } from '../nodes/CompositorWebGPU.js?v=uv-calibration';
import { activeCameraLens } from './CameraLens.js?v=panorama-camera';
import { resolveUVWarp } from './UVWarp.js?v=uv-calibration';

const panorama = Symbol( 'Camera panorama' );
const calibration = Symbol( 'Camera UV calibration' );

export class CameraLensRenderer {

	constructor() {

		this.pass = new CompositorRuntime();

	}

	panoramaTarget( renderer, camera, size ) {

		if ( this.target?.width !== size ) {

			this.target?.dispose();
			const options = { type: renderer.isWebGLRenderer && ! renderer.extensions.has( 'EXT_color_buffer_float' ) ?
				THREE.UnsignedByteType : THREE.HalfFloatType, generateMipmaps: false };
			this.target = renderer.isWebGLRenderer ? new THREE.WebGLCubeRenderTarget( size, options ) : webGPUCubeTarget( renderer, size, options );
			if ( ! this.target ) return null;
			this.cube = new THREE.CubeCamera( camera.near, camera.far, this.target );

		}
		return this.target;

	}

	render( renderer, camera, width, height, draw, scene ) {

		const lens = activeCameraLens( camera );
		const warp = resolveUVWarp( scene, camera.userData.uvWarp );
		if ( ( ! lens && ! warp ) || renderer.xr.isPresenting ) return draw( camera );
		if ( this.pass.renderer !== renderer ) {

			this.dispose();
			this.pass.renderer = renderer;
			this.pass.gpu = renderer.isWebGPURenderer ? createWebGPUCompositor( renderer ) : null;

		}
		if ( ! renderer.isWebGLRenderer && ! this.pass.gpu ) return draw( camera );
		const destination = renderer.getRenderTarget();
		const face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
		const autoClear = renderer.autoClear, xrEnabled = renderer.xr.enabled;
		const limit = renderer.capabilities?.maxTextureSize ?? renderer.backend?.device?.limits.maxTextureDimension2D ?? 2048;
		const cubeLimit = renderer.capabilities?.maxCubemapSize ?? limit;
		const ratio = renderer.getPixelRatio();
		const longest = Math.max( width, height );
		const cubeSize = Math.max( 64, Math.min( cubeLimit, 1536, Math.round( longest * ratio / 2 ) ) );
		const inputScale = Math.min( ratio, limit / longest, Math.sqrt( 16e6 / ( width * height ) ) );
		const input = warp && this.pass.target( calibration,
			Math.max( 1, Math.round( width * inputScale ) ), Math.max( 1, Math.round( height * inputScale ) ), ! lens );

		try {

			renderer.xr.enabled = false;
			renderer.autoClear = true;
			// Keep the compositor's depth pass in the original camera space.
			if ( destination?.depthTexture ) draw( camera );
			if ( lens ) {

				const target = this.panoramaTarget( renderer, camera, cubeSize );
				if ( ! target ) return destination?.depthTexture ? undefined : draw( camera );
				this.renderCube( renderer, camera, draw );
				renderer.setRenderTarget( input || destination, input ? 0 : face, input ? 0 : mip );
				renderer.autoClear = false;
				this.pass.draw( renderer, panorama, 'cameraPanorama', { ...lens, aspect: width / height, cube: target.texture } );

			} else {

				renderer.setRenderTarget( input );
				draw( camera );

			}
			if ( input ) {

				renderer.setRenderTarget( destination, face, mip );
				renderer.autoClear = false;
				const warpMap = this.pass.warps.get( warp, input.width, input.height );
				this.pass.draw( renderer, calibration, 'cameraWarp', { image: input.texture, warpMap } );

			}

		} finally {

			renderer.xr.enabled = xrEnabled;
			renderer.autoClear = autoClear;
			renderer.setRenderTarget( destination, face, mip );

		}

	}

	renderCube( renderer, camera, draw ) {

		const { cube, target } = this;
		camera.getWorldPosition( cube.position );
		camera.getWorldQuaternion( cube.quaternion );
		cube.layers.mask = camera.layers.mask;
		if ( cube.coordinateSystem !== renderer.coordinateSystem ) {

			cube.coordinateSystem = renderer.coordinateSystem;
			cube.updateCoordinateSystem();

		}
		cube.updateMatrixWorld( true );
		for ( const [ index, view ] of cube.children.entries() ) {

			if ( view.near !== camera.near || view.far !== camera.far ) {

				view.near = camera.near;
				view.far = camera.far;
				view.updateProjectionMatrix();

			}
			renderer.setRenderTarget( target, index );
			draw( view );

		}

	}

	dispose() {

		this.target?.dispose();
		this.target = this.cube = null;
		this.pass.dispose();

	}

}
