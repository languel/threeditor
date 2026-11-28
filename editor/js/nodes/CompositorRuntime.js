import * as THREE from 'three';
import { evaluateDataflow } from './NodeGraph.js';
import { planCompositor } from './CompositorNodes.js?v=editor-baseline';
import { createWebGPUCompositor } from './CompositorWebGPU.js?v=webgpu-compositor';

const sceneTarget = Symbol( 'Scene color' );
const blurTarget = Symbol( 'Blur scratch target' );
const outputPass = Symbol( 'Composite output' );

const formulas = {
	color: 'gl_FragColor = vec4( rgb, factor );',
	grade: 'a.rgb = ( a.rgb * exp2( exposure ) - 0.18 ) * contrast + 0.18; a.rgb = max( vec3( 0.0 ), mix( vec3( luminance( a.rgb ) ), a.rgb, saturation ) ); gl_FragColor = a;',
	invert: 'gl_FragColor = vec4( mix( a.rgb, vec3( 1.0 ) - a.rgb, factor ), a.a );',
	luminance: 'gl_FragColor = vec4( vec3( luminance( a.rgb ) ), a.a );',
	threshold: 'gl_FragColor = vec4( vec3( step( factor, luminance( a.rgb ) ) ), a.a );',
	vignette: 'gl_FragColor = vec4( a.rgb * ( 1.0 - factor * smoothstep( 0.16, 0.71, distance( coord, vec2( 0.5 ) ) ) ), a.a );',
	mix: 'gl_FragColor = mix( a, b, factor );',
	over: 'float foreground = b.a * factor; float alpha = foreground + a.a * ( 1.0 - foreground ); gl_FragColor = vec4( ( b.rgb * foreground + a.rgb * a.a * ( 1.0 - foreground ) ) / max( alpha, 1e-6 ), alpha );',
	blur: `
		vec4 sum = vec4( 0.0 );
		for ( int i = -4; i <= 4; i ++ ) {
			float weight = 5.0 - abs( float( i ) );
			vec4 sampleColor = texture2D( first, coord + axis * float( i ) );
			sum += vec4( sampleColor.rgb * sampleColor.a, sampleColor.a ) * weight;
		}
		gl_FragColor = vec4( sum.rgb / max( sum.a, 1e-6 ), sum.a / 25.0 );
	`,
	output: 'gl_FragColor = a;\n#include <tonemapping_fragment>\n#include <colorspace_fragment>'
};

function material( operation ) {

	return new THREE.ShaderMaterial( {
		depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: operation === 'output',
		uniforms: {
			first: { value: null }, second: { value: null }, rgb: { value: new THREE.Color() },
			axis: { value: new THREE.Vector2() }, factor: { value: 1 }, exposure: { value: 0 },
			contrast: { value: 1 }, saturation: { value: 1 }
		},
		vertexShader: 'varying vec2 coord; void main() { coord = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
		fragmentShader: `
			varying vec2 coord;
			uniform sampler2D first, second;
			uniform vec3 rgb;
			uniform vec2 axis;
			uniform float factor, exposure, contrast, saturation;
			float luminance( vec3 color ) { return dot( color, vec3( 0.2126, 0.7152, 0.0722 ) ); }
			void main() {
				vec4 a = texture2D( first, coord );
				vec4 b = texture2D( second, coord );
				${ formulas[ operation ] }
			}
		`
	} );

}

export class CompositorRuntime {

	constructor() {

		this.scene = new THREE.Scene();
		this.camera = new THREE.Camera();
		this.quad = new THREE.Mesh( new THREE.PlaneGeometry( 2, 2 ), null );
		this.quad.frustumCulled = false;
		this.scene.add( this.quad );
		this.materials = new Map();
		this.targets = new Map();

	}

	target( key, width, height, depth = false ) {

		if ( ! this.targets.has( key ) ) {

			const webgl = this.renderer.isWebGLRenderer;
			const Target = webgl ? THREE.WebGLRenderTarget : THREE.RenderTarget;
			const type = ! webgl || this.renderer.extensions.has( 'EXT_color_buffer_float' ) ? THREE.HalfFloatType : THREE.UnsignedByteType;
			this.targets.set( key, new Target( width, height, { type, depthBuffer: depth } ) );

		}
		const target = this.targets.get( key );
		if ( target.width !== width || target.height !== height ) target.setSize( width, height );
		return target;

	}

	draw( renderer, key, operation, inputs ) {

		if ( this.gpu ) {

			this.gpu.draw( key, operation, inputs );
			return;

		}

		if ( ! this.materials.has( operation ) ) this.materials.set( operation, material( operation ) );
		this.quad.material = this.materials.get( operation );
		const uniforms = this.quad.material.uniforms;
		uniforms.first.value = inputs.image ?? null;
		uniforms.second.value = inputs.other ?? inputs.image ?? null;
		uniforms.factor.value = inputs.factor ?? inputs.alpha ?? inputs.level ?? 1;
		uniforms.rgb.value.set( inputs.color ?? '#ffffff' );
		uniforms.exposure.value = inputs.exposure ?? 0;
		uniforms.contrast.value = inputs.contrast ?? 1;
		uniforms.saturation.value = inputs.saturation ?? 1;
		uniforms.axis.value.set( inputs.dx ?? 0, inputs.dy ?? 0 );
		renderer.render( this.scene, this.camera );

	}

	render( renderer, graph, width, height, drawScene ) {

		if ( this.renderer !== renderer || this.graph !== graph ) {

			this.disposeTargets();
			this.gpu?.dispose();
			this.gpu = renderer.isWebGPURenderer && graph ? createWebGPUCompositor( renderer ) : null;
			this.renderer = renderer;
			this.graph = graph;
			try { this.plan = graph && planCompositor( graph ); }
			catch { this.plan = null; }

		}
		if ( ( ! renderer.isWebGLRenderer && ! this.gpu ) || ! this.plan || this.plan.missing || renderer.xr.isPresenting ) return false;
		const destination = renderer.getRenderTarget();
		const face = renderer.getActiveCubeFace();
		const mip = renderer.getActiveMipmapLevel();
		const viewport = renderer.getViewport( new THREE.Vector4() );
		const scissor = renderer.getScissor( new THREE.Vector4() );
		const scissorTest = renderer.getScissorTest();
		const autoClear = renderer.autoClear;
		const ratio = renderer.getPixelRatio();
		const budget = 12_000_000 / ( this.plan.steps.length + 1 );
		const limit = renderer.capabilities?.maxTextureSize ?? renderer.backend?.device?.limits.maxTextureDimension2D ?? 2048;
		const scale = Math.min( ratio, Math.sqrt( budget / ( width * height ) ), limit / Math.max( width, height ) );
		const w = Math.max( 1, Math.round( width * scale ) );
		const h = Math.max( 1, Math.round( height * scale ) );
		const restore = () => {

			if ( ! destination ) {

				renderer.setViewport( viewport );
				renderer.setScissor( scissor );
				renderer.setScissorTest( scissorTest );

			}
			renderer.setRenderTarget( destination, face, mip );
			renderer.autoClear = autoClear;

		};

		try {

			renderer.autoClear = false;
			let layers;
			const result = evaluateDataflow( this.plan, ( node, inputs, step ) => {

				const operation = node.type.slice( 'compositor.'.length );
				if ( operation === 'renderLayers' ) {

					if ( ! layers ) {

						layers = this.target( sceneTarget, w, h, true );
						renderer.setRenderTarget( layers );
						renderer.clear( true, true, false );
						drawScene();

					}
					return { image: layers.texture };

				}
				const target = this.target( node, w, h );
				if ( operation === 'blur' ) {

					const horizontal = this.target( blurTarget, w, h );
					renderer.setRenderTarget( horizontal );
					this.draw( renderer, step, operation, { ...inputs, dx: inputs.radius / ( 4 * width ) } );
					inputs = { image: horizontal.texture, dy: inputs.radius / ( 4 * height ) };

				}
				renderer.setRenderTarget( target );
				this.draw( renderer, node, operation, inputs );
				return { image: target.texture };

			} );
			restore();
			renderer.autoClear = false;
			this.draw( renderer, outputPass, 'output', result );
			return true;

		} finally {

			restore();

		}

	}

	disposeTargets() {

		for ( const target of this.targets.values() ) target.dispose();
		this.targets.clear();

	}

	dispose() {

		this.disposeTargets();
		this.gpu?.dispose();
		this.gpu = null;
		for ( const material of this.materials.values() ) material.dispose();
		this.materials.clear();
		this.quad.geometry.dispose();
		this.plan = this.renderer = this.graph = null;

	}

}
