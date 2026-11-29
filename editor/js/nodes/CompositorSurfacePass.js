import { Color, MeshBasicMaterial, NoBlending } from 'three';
import { webGPUSurfaceMaterial } from './CompositorWebGPU.js?v=surface-compositing';

function meshRanges( scene ) {

	const ranges = new Map(), indices = new Map();
	let next = 1;
	function visit( object ) {

		if ( object.visible === false ) return;
		const first = next;
		if ( object.isMesh ) indices.set( object, next ++ );
		for ( const child of object.children ) visit( child );
		if ( next > first ) ranges.set( object.uuid, [ first, next - 1 ] );

	}
	visit( scene );
	return { ranges, indices };

}

function webGLSurfaceMaterial( kind ) {

	const material = new MeshBasicMaterial();
	material.customProgramCacheKey = () => 'Compositor surface ' + kind;
	material.onBeforeCompile = shader => {

		if ( kind === 'uv' ) {

			shader.vertexShader = 'varying vec2 compositorUV;\n' +
				shader.vertexShader.replace( '#include <uv_vertex>', '#include <uv_vertex>\ncompositorUV = uv;' );
			shader.fragmentShader = 'varying vec2 compositorUV;\n' +
				shader.fragmentShader.replace( '#include <dithering_fragment>', 'gl_FragColor = vec4( compositorUV, 0.0, 1.0 );' );

		} else {

			const value = kind === 'index' ? 'vec4( diffuse, 1.0 )' : 'vec4( 0.0 )';
			shader.fragmentShader = shader.fragmentShader.replace( '#include <dithering_fragment>', 'gl_FragColor = ' + value + ';' );

		}

	};
	return material;

}

export class CompositorSurfacePass {

	constructor() {

		this.byMaterial = new WeakMap();
		this.materials = new Set();

	}

	material( renderer, source, kind, index ) {

		let records = this.byMaterial.get( source );
		if ( ! records ) this.byMaterial.set( source, records = new Map() );
		const key = index || kind;
		const map = source.alphaTest > 0 ? source.map ?? null : null;
		const alphaMap = source.alphaTest > 0 ? source.alphaMap ?? null : null;
		let record = records.get( key );
		if ( ! record || record.version !== source.version || record.material.side !== source.side ||
			record.material.map !== map || record.material.alphaMap !== alphaMap ) {

			if ( record ) {

				record.material.dispose();
				this.materials.delete( record.material );

			}
			const rgb = new Color().setRGB( ( index & 255 ) / 255, ( ( index >>> 8 ) & 255 ) / 255, ( ( index >>> 16 ) & 255 ) / 255 );
			const material = renderer.isWebGLRenderer ? webGLSurfaceMaterial( kind ) : webGPUSurfaceMaterial( renderer, kind, rgb );
			Object.assign( material, {
				color: rgb, side: source.side, visible: source.visible !== false && source.opacity > 0,
				opacity: source.opacity, alphaTest: source.alphaTest, map, alphaMap,
				clippingPlanes: source.clippingPlanes, clipIntersection: source.clipIntersection,
				polygonOffset: source.polygonOffset, polygonOffsetFactor: source.polygonOffsetFactor, polygonOffsetUnits: source.polygonOffsetUnits,
				transparent: false, depthTest: true, depthWrite: true, blending: NoBlending, toneMapped: false, fog: false
			} );
			this.materials.add( material );
			records.set( key, record = { material, version: source.version } );

		}
		record.material.visible = source.visible !== false && source.opacity > 0;
		record.material.opacity = source.opacity;
		record.material.alphaTest = source.alphaTest;
		return record.material;

	}

	draw( renderer, scene, camera, pass ) {

		if ( pass.kind === 'index' ) pass.lookup ??= meshRanges( scene );
		const originalBackground = scene.background;
		const clearColor = renderer.getClearColor( new Color() );
		const clearAlpha = renderer.getClearAlpha();
		const shadowMap = renderer.shadowMap;
		const shadows = shadowMap?.enabled;
		const swaps = [], hidden = [];
		try {

			scene.background = null;
			if ( shadowMap ) shadowMap.enabled = false;
			renderer.setClearColor( 0x000000, 0 );
			renderer.clear( true, true, false );
			scene.traverseVisible( object => {

				if ( ! object.isMesh ) {

					if ( object.isLine || object.isPoints || object.isSprite ) {

						object.visible = false;
						hidden.push( object );

					}
					return;

				}
				if ( ! object.material ) return;
				const source = object.material;
				const kind = pass.kind === 'index' ? 'index' : object.geometry?.hasAttribute( 'uv' ) ? 'uv' : 'empty';
				const index = pass.lookup?.indices.get( object ) ?? 0;
				const variant = material => material && this.material( renderer, material, kind, index );
				swaps.push( [ object, source ] );
				object.material = Array.isArray( source ) ? source.map( variant ) : variant( source );

			} );
			renderer.render( scene, camera );

		} finally {

			for ( const [ object, material ] of swaps ) object.material = material;
			for ( const object of hidden ) object.visible = true;
			scene.background = originalBackground;
			renderer.setClearColor( clearColor, clearAlpha );
			if ( shadowMap ) shadowMap.enabled = shadows;

		}

	}

	dispose() {

		for ( const material of this.materials ) material.dispose();
		this.materials.clear();
		this.byMaterial = new WeakMap();

	}

}
