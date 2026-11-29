import * as THREE from 'three';
import { CompositorRuntime } from '../nodes/CompositorRuntime.js?v=panorama-camera';
import { createWebGPUCompositor, webGPUCubeTarget } from '../nodes/CompositorWebGPU.js?v=panorama-camera';
import { activeCameraLens } from './CameraLens.js?v=panorama-camera';

const panorama = Symbol( 'Camera panorama' );

export class CameraLensRenderer {

	constructor() {

		this.pass = new CompositorRuntime();

	}

	render( renderer, camera, width, height, draw ) {

		const lens = activeCameraLens( camera );
		if ( ! lens || renderer.xr.isPresenting ) return draw( camera );
		if ( this.renderer !== renderer ) {

			this.dispose();
			this.renderer = renderer;
			this.pass.gpu = renderer.isWebGPURenderer ? createWebGPUCompositor( renderer ) : null;

		}
		const limit = renderer.capabilities?.maxCubemapSize ?? renderer.backend?.device?.limits.maxTextureDimension2D ?? 2048;
		const size = Math.max( 64, Math.min( limit, 1536, Math.round( Math.max( width, height ) * renderer.getPixelRatio() / 2 ) ) );
		if ( this.target?.width !== size ) {

			this.target?.dispose();
			const options = { type: renderer.isWebGLRenderer && ! renderer.extensions.has( 'EXT_color_buffer_float' ) ?
				THREE.UnsignedByteType : THREE.HalfFloatType, generateMipmaps: false };
			this.target = renderer.isWebGLRenderer ? new THREE.WebGLCubeRenderTarget( size, options ) : webGPUCubeTarget( renderer, size, options );
			if ( ! this.target ) return draw( camera );
			this.cube = new THREE.CubeCamera( camera.near, camera.far, this.target );

		}
		if ( renderer.isWebGPURenderer && ! this.pass.gpu ) return draw( camera );
		const { cube, target } = this;
		camera.getWorldPosition( cube.position );
		camera.getWorldQuaternion( cube.quaternion );
		cube.layers.mask = camera.layers.mask;
		if ( cube.coordinateSystem !== renderer.coordinateSystem ) {

			cube.coordinateSystem = renderer.coordinateSystem;
			cube.updateCoordinateSystem();

		}
		cube.updateMatrixWorld( true );
		const destination = renderer.getRenderTarget();
		const face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
		const autoClear = renderer.autoClear, xrEnabled = renderer.xr.enabled;
		try {

			renderer.xr.enabled = false;
			renderer.autoClear = true;
			for ( const [ index, view ] of cube.children.entries() ) {

				if ( view.near !== camera.near || view.far !== camera.far ) {

					view.near = camera.near;
					view.far = camera.far;
					view.updateProjectionMatrix();

				}
				renderer.setRenderTarget( target, index );
				draw( view );

			}
			renderer.setRenderTarget( destination, face, mip );
			renderer.autoClear = false;
			this.pass.draw( renderer, panorama, 'cameraPanorama', { ...lens, aspect: width / height, cube: target.texture } );

		} finally {

			renderer.xr.enabled = xrEnabled;
			renderer.autoClear = autoClear;
			renderer.setRenderTarget( destination, face, mip );

		}

	}

	dispose() {

		this.target?.dispose();
		this.target = this.cube = this.renderer = null;
		this.pass.dispose();

	}

}
