import * as THREE from 'three';
import { CompositorRuntime } from '../nodes/CompositorRuntime.js?v=surface-compositing';
import { createWebGPUCompositor, webGPUCubeTarget } from '../nodes/CompositorWebGPU.js?v=surface-compositing';
import { cameraAtAspect, cameraImageProjection } from './CameraLens.js?v=optical-pointer';

const panorama = Symbol( 'Camera panorama' );
const calibration = Symbol( 'Camera UV calibration' );
const dataPanorama = Symbol( 'Camera surface panorama' );
const dataCalibration = Symbol( 'Camera surface calibration' );

export class CameraLensRenderer {

	constructor() {

		this.pass = new CompositorRuntime();
		this.cubes = new Map();

	}

	panoramaTarget( renderer, camera, size, data ) {

		let record = this.cubes.get( data );
		if ( record?.target.width !== size ) {

			record?.target.dispose();
			this.cubes.delete( data );
			const options = { type: renderer.isWebGLRenderer && ! renderer.extensions.has( 'EXT_color_buffer_float' ) ?
				THREE.UnsignedByteType : THREE.HalfFloatType, generateMipmaps: false };
			if ( data ) options.minFilter = options.magFilter = THREE.NearestFilter;
			const target = renderer.isWebGLRenderer ? new THREE.WebGLCubeRenderTarget( size, options ) : webGPUCubeTarget( renderer, size, options );
			if ( ! target ) return null;
			record = { target, cube: new THREE.CubeCamera( camera.near, camera.far, target ) };
			this.cubes.set( data, record );

		}
		return record;

	}

	render( renderer, camera, width, height, draw, scene, data = false ) {

		const projection = cameraImageProjection( camera, scene, width / height );
		if ( ! projection || renderer.xr.isPresenting ) return draw( camera );
		const { lens, warp, aspect: outputAspect, sourceAspect } = projection;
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
		const sourceHeight = Math.max( height, width / sourceAspect );
		const sourceWidth = sourceHeight * sourceAspect;
		const inputScale = Math.min( ratio, limit / Math.max( sourceWidth, sourceHeight ), Math.sqrt( 16e6 / ( sourceWidth * sourceHeight ) ) );
		const warpKey = data ? dataCalibration : calibration;
		const input = warp && this.pass.target( warpKey,
			Math.max( 1, Math.round( sourceWidth * inputScale ) ), Math.max( 1, Math.round( sourceHeight * inputScale ) ), ! lens, data );

		try {

			renderer.xr.enabled = false;
			renderer.autoClear = true;
			// Keep the compositor's depth pass in the original camera space.
			if ( destination?.depthTexture ) draw( camera );
			if ( lens ) {

				const record = this.panoramaTarget( renderer, camera, cubeSize, data );
				if ( ! record ) return destination?.depthTexture ? undefined : draw( camera );
				this.renderCube( renderer, camera, draw, record );
				renderer.setRenderTarget( input || destination, input ? 0 : face, input ? 0 : mip );
				renderer.autoClear = false;
				this.pass.draw( renderer, data ? dataPanorama : panorama, data ? 'cameraDataPanorama' : 'cameraPanorama',
					{ ...lens, aspect: sourceAspect, cube: record.target.texture } );

			} else {

				renderer.setRenderTarget( input );
				if ( sourceAspect !== outputAspect ) this.sourceCamera = cameraAtAspect( camera, sourceAspect, this.sourceCamera );
				draw( sourceAspect === outputAspect ? camera : this.sourceCamera );

			}
			if ( input ) {

				renderer.setRenderTarget( destination, face, mip );
				renderer.autoClear = false;
				const warpMap = this.pass.warps.get( warp, width * inputScale, height * inputScale );
				this.pass.draw( renderer, warpKey, data ? 'cameraDataWarp' : 'cameraWarp', { image: input.texture, warpMap } );

			}

		} finally {

			renderer.xr.enabled = xrEnabled;
			renderer.autoClear = autoClear;
			renderer.setRenderTarget( destination, face, mip );

		}

	}

	renderCube( renderer, camera, draw, { cube, target } ) {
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

		for ( const { target } of this.cubes.values() ) target.dispose();
		this.cubes.clear();
		this.sourceCamera = null;
		this.pass.dispose();

	}

}
