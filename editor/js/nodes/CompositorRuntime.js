import * as THREE from 'three';
import { evaluateDataflow, validateSocketValue } from './NodeGraph.js?v=planar-compositor';
import { COMPOSITOR_DOMAIN, compositorImagePaths, pinInputs, planCompositor } from './CompositorNodes.js?v=movie-landmarks';
import { createWebGPUCompositor } from './CompositorWebGPU.js?v=stmap-images';
import { CompositorSurfacePass } from './CompositorSurfacePass.js?v=stmap-images';
import { CompositorClips, movieClipAt } from './CompositorClips.js?v=movie-compositing';
import { CompositorImages } from './CompositorImages.js?v=stmap-images';
import { createCompositorUniforms, fitCompositorImage, updateCompositorUniforms, updateLensUniforms } from './CompositorUniforms.js?v=stmap-images';
import { VALUE_OPERATIONS } from './ValueNodes.js';
import { readMovieLandmark, readMovieTrack } from './MovieTrackNodes.js?v=movie-landmarks';
import { sampleSequencePlane } from '../animation/MoviePlanes.js?v=structure-solve';
import { invertProjectiveMap, projectiveUVGLSL, unitToQuad } from '../animation/PlanarMapping.js?v=planar-overlays';
import { resolveUVWarp } from '../modeling/UVWarp.js?v=optical-pointer';
import { UVWarpTextures } from '../modeling/UVWarpTextures.js?v=uv-calibration';
import { brownLensGLSL, lensDirectionGLSL } from './LensProjection.js?v=blender-fisheye';

const sceneTarget = Symbol( 'Scene color' );
const uvTarget = Symbol( 'Scene UV coordinates' );
const indexTarget = Symbol( 'Scene object indices' );
const blurTarget = Symbol( 'Blur scratch target' );
const outputPass = Symbol( 'Composite output' );
const pinCoordinates = 'bool inside; vec2 at = projectiveUV( vec2( coord.x, 1.0 - coord.y ), inside );';

const warpSample = `
	vec4 warp = texture2D( calibration, coord );
	vec3 at = warp.rgb / max( warp.a, 1e-6 );
	vec4 source = texture2D( first, at.xy );
	gl_FragColor = vec4( source.rgb * at.z, source.a * warp.a );
`;
const cameraCubeSample = 'vec4 ray = lensDirection( coord ); gl_FragColor = textureCube( lensCube, ray.xyz ) * ray.a;';
const displayColor = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>';
const usesLens = operation => [ 'panorama', 'cameraPanorama', 'cameraDataPanorama' ].includes( operation );

const transformSample = `
		vec2 at = coord - 0.5 - offset;
		at.x *= aspect;
		at = vec2( dot( at, rotation ), dot( at, vec2( -rotation.y, rotation.x ) ) );
		at.x /= aspect;
		at = at / scale + 0.5;
		gl_FragColor = all( greaterThanEqual( at, vec2( 0.0 ) ) ) && all( lessThanEqual( at, vec2( 1.0 ) ) )
			? texture2D( first, at ) : vec4( 0.0 );
	`;

const formulas = {
	uvWarp: warpSample,
	cameraWarp: warpSample + displayColor,
	cameraDataWarp: warpSample.replace( 'source.rgb * at.z', 'source.rgb' ),
	mapUV: `
		vec4 mapping = readUV( b );
		vec2 valid = step( vec2( 0.0 ), mapping.xy ) * step( mapping.xy, vec2( 1.0 ) );
		float coverage = mapping.a * ( uvAddress > 0.5 ? 1.0 : valid.x * valid.y );
		vec2 at = uvAddress > 0.5 && uvAddress < 1.5 ? fract( mapping.xy ) : clamp( mapping.xy, 0.0, 1.0 );
		if ( uvNearest > 0.5 ) at = ( floor( at * imageSize ) + 0.5 ) / imageSize;
		vec4 source = texture2D( first, at );
		gl_FragColor = vec4( source.rgb, source.a * coverage );
	`,
	uvImage: 'vec4 mapping = readUV( a ); gl_FragColor = vec4( mapping.xy, 0.0, mapping.a );',
	objectMask: `
		float id = dot( floor( a.rgb * 255.0 + 0.5 ), vec3( 1.0, 256.0, 65536.0 ) );
		float maskValue = step( idRange.x, id ) * step( id, idRange.y ) * step( 0.5, a.a );
		gl_FragColor = vec4( vec3( maskValue ), 1.0 );
	`,
	color: 'gl_FragColor = vec4( rgb, factor );',
	grade: 'a.rgb = ( a.rgb * exp2( exposure ) - 0.18 ) * contrast + 0.18; a.rgb = max( vec3( 0.0 ), mix( vec3( luminance( a.rgb ) ), a.rgb, saturation ) ); gl_FragColor = a;',
	invert: 'gl_FragColor = vec4( mix( a.rgb, vec3( 1.0 ) - a.rgb, factor ), a.a );',
	levels: 'gl_FragColor = vec4( pow( clamp( ( a.rgb - black ) / max( white - black, 1e-6 ), 0.0, 1.0 ), vec3( 1.0 / gamma ) ), a.a );',
	luminance: 'gl_FragColor = vec4( vec3( luminance( a.rgb ) ), a.a );',
	alpha: 'gl_FragColor = vec4( vec3( a.a ), 1.0 );',
	depthRange: 'float z = rangeDepth(); gl_FragColor = vec4( vec3( mix( z, 1.0 - z, invert ) ), 1.0 );',
	depthFog: 'gl_FragColor = vec4( mix( a.rgb, rgb, rangeDepth() * factor ), a.a );',
	threshold: 'gl_FragColor = vec4( vec3( step( factor, luminance( a.rgb ) ) ), a.a );',
	vignette: 'gl_FragColor = vec4( a.rgb * ( 1.0 - factor * smoothstep( 0.16, 0.71, distance( coord, vec2( 0.5 ) ) ) ), a.a );',
	mix: `
		vec3 blended = b.rgb;
		if ( blend == 1.0 ) blended = a.rgb + b.rgb;
		if ( blend == 2.0 ) blended = a.rgb - b.rgb;
		if ( blend == 3.0 ) blended = a.rgb * b.rgb;
		if ( blend == 4.0 ) blended = 1.0 - ( 1.0 - a.rgb ) * ( 1.0 - b.rgb );
		if ( blend == 5.0 ) blended = abs( a.rgb - b.rgb );
		gl_FragColor = mix( a, vec4( blended, b.a ), factor );
	`,
	over: 'float foreground = b.a * factor; float alpha = foreground + a.a * ( 1.0 - foreground ); gl_FragColor = vec4( ( b.rgb * foreground + a.rgb * a.a * ( 1.0 - foreground ) ) / max( alpha, 1e-6 ), alpha );',
	setAlpha: 'float mask = mix( 1.0, luminance( b.rgb ) * b.a, hasMask ); gl_FragColor = vec4( a.rgb, mix( a.a, 1.0, replaceAlpha ) * clamp( factor * mask, 0.0, 1.0 ) );',
	chromaKey: `
		float delta = distance( chroma( a.rgb ), chroma( rgb ) );
		gl_FragColor = vec4( a.rgb, a.a * smoothstep( factor, factor + max( softness, 1e-6 ), delta ) );
	`,
	transform: transformSample,
	movieFrame: transformSample + 'gl_FragColor.a *= factor;',
	ellipse: `
		float radius = length( 2.0 * ( coord - 0.5 - offset ) / scale );
		gl_FragColor = vec4( vec3( 1.0 - smoothstep( 1.0 - max( softness, 1e-6 ), 1.0, radius ) ), 1.0 );
	`,
	cornerPin: pinCoordinates + 'gl_FragColor = inside ? texture2D( first, vec2( at.x, 1.0 - at.y ) ) : vec4( 0.0 );',
	cornerPinMask: pinCoordinates + 'gl_FragColor = vec4( vec3( inside ? 1.0 : 0.0 ), 1.0 );',
	cameraPanorama: cameraCubeSample + displayColor,
	cameraDataPanorama: cameraCubeSample,
	panorama: 'vec4 ray = lensDirection( coord ); gl_FragColor = texture2D( first, panoramaUV( ray.xyz ) ) * ray.a;',
	lensDistortion: `
		vec2 at = brownSample( coord );
		bool inside = all( greaterThanEqual( at, vec2( 0.0 ) ) ) && all( lessThanEqual( at, vec2( 1.0 ) ) );
		gl_FragColor = inside ? texture2D( first, at ) : vec4( 0.0 );
	`,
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
		depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: [ 'output', 'cameraPanorama', 'cameraWarp' ].includes( operation ),
		uniforms: { first: { value: null }, second: { value: null }, sceneDepth: { value: null }, lensCube: { value: null }, calibration: { value: null }, ...createCompositorUniforms() },
		vertexShader: 'varying vec2 coord; void main() { coord = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
		fragmentShader: `
			varying vec2 coord;
			uniform sampler2D first, second, sceneDepth, calibration;
			uniform samplerCube lensCube;
			uniform vec3 rgb;
			uniform vec2 axis, offset, scale, rotation, imageSize, idRange;
			uniform float uvAddress, uvNearest, uvFlipV, uvIgnoreAlpha;
			uniform float factor, exposure, contrast, saturation, softness, aspect, black, white, gamma, hasMask, replaceAlpha, blend;
			uniform float cameraNear, cameraFar, reversed, orthographic, depthStart, depthEnd, invert;
			${ projectiveUVGLSL }
			${ usesLens( operation ) ? lensDirectionGLSL : operation === 'lensDistortion' ? brownLensGLSL : '' }
			vec4 readUV( vec4 val ) {
				val.y = mix( val.y, 1.0 - val.y, uvFlipV );
				val.a = mix( val.a, 1.0, uvIgnoreAlpha ) * step( max( abs( val.x ), abs( val.y ) ), 1e20 );
				return val;
			}
			float luminance( vec3 color ) { return dot( color, vec3( 0.2126, 0.7152, 0.0722 ) ); }
			vec3 chroma( vec3 color ) { return color / max( color.r + color.g + color.b, 1e-6 ); }
			float rangeDepth() {
				float raw = texture2D( sceneDepth, coord ).r;
				float depth = mix( raw, 1.0 - raw, reversed );
				float z = orthographic > 0.5 ? mix( cameraNear, cameraFar, depth ) :
					cameraNear * cameraFar / max( cameraFar * ( 1.0 - depth ) + cameraNear * depth, 1e-6 );
				return clamp( ( z - depthStart ) / ( depthEnd - depthStart ), 0.0, 1.0 );
			}
			void main() {
				vec4 a = texture2D( first, coord );
				vec4 b = texture2D( second, coord );
				${ formulas[ operation ] }
			}
		`
	} );

}

function numericInputs( inputs, step ) {

	for ( const { name, socket, from } of step.bindings ) {

		if ( ! from || socket.type !== 'number' ) continue;
		const value = inputs[ name ];
		inputs[ name ] = Number.isFinite( value ) ?
			THREE.MathUtils.clamp( value, socket.min ?? - Infinity, socket.max ?? Infinity ) : socket.default ?? 0;

	}

}

function valueNode( type, inputs, scene, time, fps ) {

	const evaluate = VALUE_OPERATIONS.get( type );
	if ( evaluate ) return evaluate( inputs );
	if ( type === 'compositor.time' ) return { seconds: time, frame: time * fps };
	if ( type === 'compositor.movieLandmark' ) return readMovieLandmark( scene, inputs );
	if ( type === 'compositor.movieTrack' ) return readMovieTrack( scene, inputs, time );

}

export class CompositorRuntime {

	constructor( assetSource, onImageReady ) {

		this.scene = new THREE.Scene();
		this.camera = new THREE.Camera();
		this.quad = new THREE.Mesh( new THREE.PlaneGeometry( 2, 2 ), null );
		this.quad.frustumCulled = false;
		this.scene.add( this.quad );
		this.materials = new Map();
		this.targets = new Map();
		this.warps = new UVWarpTextures();
		this.surfacePass = new CompositorSurfacePass();
		this.images = new CompositorImages( assetSource, onImageReady );
		this.clips = new CompositorClips( path => this.images.source( path ), onImageReady );

	}

	async prepareImages( graph ) {

		if ( ! graph ) return;
		let plan;
		try { plan = this.planFor( graph ); }
		catch { return; }
		await this.images.prepare( compositorImagePaths( plan, 'compositor.loadImage' ), compositorImagePaths( plan, 'compositor.loadUVMap' ) );

	}

	planFor( graph, viewer ) {

		if ( this.plannedGraph !== graph || this.plannedViewer !== viewer ) {

			this.cachedPlan = graph && planCompositor( graph, viewer );
			this.plannedGraph = graph;
			this.plannedViewer = viewer;

		}
		return this.cachedPlan;

	}

	async prepareFrame( graph, scene, time, fps = 30, signal ) {

		if ( ! graph ) return;
		let plan;
		try { plan = this.planFor( graph ); }
		catch { return; }
		if ( plan?.missing || ! plan?.steps.some( step => step.node.type === 'compositor.movieClip' ) ) return;
		const jobs = [];
		evaluateDataflow( plan, ( node, inputs, step ) => {

			numericInputs( inputs, step );
			const value = valueNode( node.type, inputs, scene, time, fps );
			if ( value ) return value;
			if ( node.type === 'compositor.movieClip' ) {

				const state = movieClipAt( scene, inputs, time );
				jobs.push( { id: node.id, state } );
				return { image: null, alpha: null, sourceTime: state.sourceTime, active: state.active };

			}
			return Object.fromEntries( Object.keys( COMPOSITOR_DOMAIN.nodes.get( node.type ).outputs || {} ).map( name => [ name, null ] ) );

		}, () => {} );
		await Promise.all( jobs.map( ( { id, state } ) => this.clips.prepare( id, state, signal ) ) );

	}

	setAssetSource( assetSource ) {

		this.clips.dispose();
		this.images.setSource( assetSource );

	}

	target( key, width, height, depth = false, data = false ) {

		if ( ! this.targets.has( key ) ) {

			const webgl = this.renderer.isWebGLRenderer;
			const Target = webgl ? THREE.WebGLRenderTarget : THREE.RenderTarget;
			const type = ! webgl || this.renderer.extensions.has( 'EXT_color_buffer_float' ) ? THREE.HalfFloatType : THREE.UnsignedByteType;
			const depthTexture = depth && ! data && this.captureDepth ? new THREE.DepthTexture( width, height, THREE.FloatType ) : null;
			const options = { type, depthBuffer: depth, depthTexture };
			if ( data ) options.minFilter = options.magFilter = THREE.NearestFilter;
			this.targets.set( key, new Target( width, height, options ) );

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
		uniforms.sceneDepth.value = inputs.depth?.texture ?? null;
		uniforms.lensCube.value = inputs.cube ?? null;
		uniforms.calibration.value = inputs.warpMap ?? null;
		updateCompositorUniforms( uniforms, inputs );
		if ( usesLens( operation ) || operation === 'lensDistortion' ) updateLensUniforms( uniforms, inputs );
		renderer.render( this.scene, this.camera );

	}

	render( renderer, graph, width, height, drawScene, { camera, scene, viewer, time = 0, fps = 30, playing = false } = {} ) {

		if ( this.renderer !== renderer || this.graph !== graph || this.viewer !== viewer ) {

			this.disposeTargets();
			this.gpu?.dispose();
			this.gpu = renderer.isWebGPURenderer && graph ? createWebGPUCompositor( renderer ) : null;
			this.renderer = renderer;
			this.graph = graph;
			this.viewer = viewer;
			try { this.plan = this.planFor( graph, viewer ); }
			catch { this.plan = null; }
			this.images.keep( compositorImagePaths( this.plan, 'compositor.loadImage' ), compositorImagePaths( this.plan, 'compositor.loadUVMap' ) );
			const uses = type => this.plan?.steps?.some( step => step.bindings.some( binding => binding.socket.type === type && binding.from ) );
			const renderSources = new Set( ( this.plan?.steps ?? [] ).filter( step => step.node.type === 'compositor.renderLayers' ).map( step => step.node.id ) );
			this.captureColor = this.plan?.steps?.some( step => step.bindings.some( binding =>
				binding.from?.socket === 'image' && renderSources.has( binding.from.node ) ) );
			this.captureDepth = uses( 'depth' );
			this.captureUV = this.plan?.steps?.some( step => step.bindings.some( binding =>
				binding.from?.socket === 'uv' && renderSources.has( binding.from.node ) ) );
			this.captureIndex = uses( 'object-index' );
			const clipIds = new Set( ( this.plan?.steps ?? [] ).filter( step => step.node.type === 'compositor.movieClip' ).map( step => step.node.id ) );
			this.clips.keep( clipIds );
			this.clipMasks = new Set( ( this.plan?.steps ?? [] ).flatMap( step =>
				step.bindings.filter( binding => binding.from?.socket === 'alpha' && clipIds.has( binding.from.node ) ).map( binding => binding.from.node ) ) );
			this.planeMasks = new Set( ( this.plan?.steps ?? [] ).flatMap( step =>
				step.bindings.filter( binding => binding.from?.socket === 'mask' ).map( binding => binding.from.node ) ) );

		}
		if ( ( ! renderer.isWebGLRenderer && ! this.gpu ) || ! this.plan || this.plan.missing || renderer.xr.isPresenting ) {

			this.clips.pause();
			return false;

		}
		if ( ( this.captureDepth && ! camera ) || ( ( this.captureUV || this.captureIndex ) && ( ! camera || ! scene ) ) ) return false;
		const destination = renderer.getRenderTarget();
		const face = renderer.getActiveCubeFace();
		const mip = renderer.getActiveMipmapLevel();
		const viewport = renderer.getViewport( new THREE.Vector4() );
		const scissor = renderer.getScissor( new THREE.Vector4() );
		const scissorTest = renderer.getScissorTest();
		const autoClear = renderer.autoClear;
		const ratio = renderer.getPixelRatio();
		const budget = 12_000_000 / ( this.plan.steps.length + this.planeMasks.size + this.clipMasks.size + Number( !! this.captureUV ) + Number( !! this.captureIndex ) + 1 );
		const limit = renderer.capabilities?.maxTextureSize ?? renderer.backend?.device?.limits.maxTextureDimension2D ?? 2048;
		const scale = Math.min( ratio, Math.sqrt( budget / ( width * height ) ), limit / Math.max( width, height ) );
		const w = Math.max( 1, Math.round( width * scale ) );
		const h = Math.max( 1, Math.round( height * scale ) );
		let sceneDrawFailed = false;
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
			const captureSurface = ( key, kind ) => {

				const target = this.target( key, w, h, true, true );
				const pass = { kind };
				renderer.setRenderTarget( target );
				drawScene( actual => this.surfacePass.draw( renderer, scene, actual, pass ) );
				return { texture: target.texture, ranges: pass.lookup?.ranges };

			};
			const result = evaluateDataflow( this.plan, ( node, inputs, step ) => {

				numericInputs( inputs, step );
				const value = valueNode( node.type, inputs, scene, time, fps );
				if ( value ) return value;
				if ( node.type === 'compositor.loadUVMap' ) return { uv: this.images.uvMap( inputs.path, inputs.origin, inputs.alpha ) };
				let operation = node.type.slice( 'compositor.'.length );
				if ( operation === 'blenderFisheye' ) operation = 'panorama';
				if ( operation === 'renderLayers' ) {

					if ( ! layers ) {

						let color;
						if ( this.captureColor || this.captureDepth ) {

							color = this.target( sceneTarget, w, h, true );
							renderer.setRenderTarget( color );
							renderer.clear( true, true, false );
							try { drawScene(); }
							catch ( error ) { sceneDrawFailed = true; throw error; }

						}
						layers = {
							image: color?.texture,
							depth: this.captureDepth ? {
								texture: color.depthTexture, near: camera.near,
								far: Number.isFinite( camera.far ) ? camera.far : 1e6,
								orthographic: camera.isOrthographicCamera === true,
								reversed: renderer.reversedDepthBuffer ?? renderer.capabilities?.reversedDepthBuffer
							} : undefined,
							uv: this.captureUV ? captureSurface( uvTarget, 'uv' ) : undefined,
							index: this.captureIndex ? captureSurface( indexTarget, 'index' ) : undefined
						};

					}
					return layers;

				}
				if ( operation === 'movieClip' ) {

					const state = movieClipAt( scene, inputs, time );
					const texture = this.clips.frame( node.id, state, inputs.stabilize, playing && inputs.time === undefined, limit );
					const target = texture && this.target( node, w, h );
					const image = target?.texture ?? this.images.emptyTexture();
					if ( target ) {

						renderer.setRenderTarget( target );
						this.draw( renderer, node, 'movieFrame', { ...fitCompositorImage( texture, inputs.fit, width / height ), alpha: state.opacity } );

					}
					let alpha;
					if ( this.clipMasks.has( node.id ) ) {

						const mask = this.target( step, w, h );
						renderer.setRenderTarget( mask );
						this.draw( renderer, step, 'alpha', { image } );
						alpha = mask.texture;

					}
					return { image, alpha, sourceTime: state.sourceTime, active: state.active };

				}
				if ( operation === 'mapUV' ) inputs.other = inputs.uv.texture;
				if ( operation === 'uvImage' ) inputs.image = inputs.uv.texture;
				if ( operation === 'objectMask' ) {

					inputs.image = inputs.index.texture;
					inputs.idRange = inputs.index.ranges?.get( inputs.object );

				}
				if ( operation === 'uvWarp' ) {

					const warp = resolveUVWarp( scene, inputs.warp );
					const image = inputs.image ?? this.images.texture( '' );
					if ( ! warp ) return { image };
					inputs = { image, warpMap: this.warps.get( warp, w, h ) };

				}
				const target = this.target( node, w, h );
				if ( operation === 'cornerPin' || operation === 'planeTrack' ) {

					const corners = operation === 'cornerPin' ? pinInputs.map( key => inputs[ key ] ) :
						sampleSequencePlane( scene?.userData.movieSequence, inputs.plane, inputs.time ?? time )?.corners;
					const mapping = unitToQuad( corners );
					const pin = mapping && invertProjectiveMap( mapping );
					renderer.setRenderTarget( target );
					this.draw( renderer, node, 'cornerPin', { image: inputs.image ?? this.images.texture( '' ), pin } );
					let mask;
					if ( this.planeMasks.has( node.id ) ) {

						mask = this.target( step, w, h );
						renderer.setRenderTarget( mask );
						this.draw( renderer, step, 'cornerPinMask', { pin } );

					}
					return { image: target.texture, mask: mask?.texture };

				}
				if ( operation === 'loadImage' ) {

					const image = this.images.texture( inputs.path );
					inputs = fitCompositorImage( image, inputs.fit, width / height );
					operation = 'transform';

				} else if ( [ 'transform', 'panorama', 'lensDistortion' ].includes( operation ) ) inputs.aspect = width / height;

				if ( operation === 'blur' ) {

					const horizontal = this.target( blurTarget, w, h );
					renderer.setRenderTarget( horizontal );
					this.draw( renderer, step, operation, { ...inputs, dx: inputs.radius / ( 4 * width ) } );
					inputs = { image: horizontal.texture, dy: inputs.radius / ( 4 * height ) };

				}
				renderer.setRenderTarget( target );
				this.draw( renderer, node, operation, inputs );
				return { image: target.texture };

			}, ( value, socket ) => { if ( socket.type !== 'number' ) validateSocketValue( value, socket ); } );
			restore();
			renderer.autoClear = false;
			this.draw( renderer, outputPass, 'output', result );
			return true;

		} catch ( error ) {

			if ( sceneDrawFailed ) throw error;
			this.plan = null;
			console.error( 'Compositor render failed.', error );
			return false;

		} finally {

			restore();

		}

	}

	disposeTargets() {

		for ( const target of this.targets.values() ) target.dispose();
		this.targets.clear();
		this.surfacePass.dispose();

	}

	dispose() {

		this.disposeTargets();
		this.clips.dispose();
		this.images.dispose();
		this.warps.dispose();
		this.gpu?.dispose();
		this.gpu = null;
		for ( const material of this.materials.values() ) material.dispose();
		this.materials.clear();
		this.quad.geometry.dispose();
		this.plan = this.cachedPlan = this.plannedGraph = this.plannedViewer = this.renderer = this.graph = this.viewer = null;

	}

}
