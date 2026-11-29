import { NoBlending } from 'three';
import { createCompositorUniforms, updateCompositorUniforms, updateLensUniforms } from './CompositorUniforms.js?v=stmap-images';
import { brownSampleTSL, lensDirectionTSL } from './LensProjection.js?v=blender-fisheye';

const implementations = new WeakMap();

export function installCompositorWebGPU( renderer, TSL, NodeMaterial, QuadMesh, CubeRenderTarget ) {

	implementations.set( renderer, { TSL, NodeMaterial, QuadMesh, CubeRenderTarget } );

}

export function webGPUCubeTarget( renderer, size, options ) {

	const Target = implementations.get( renderer )?.CubeRenderTarget;
	return Target && new Target( size, options );

}

export function webGPUSurfaceMaterial( renderer, kind, color ) {

	const { TSL, NodeMaterial } = implementations.get( renderer );
	const material = new NodeMaterial();
	if ( kind === 'uv' ) material.outputNode = TSL.vec4( TSL.uv(), 0, 1 );
	else if ( kind === 'index' ) material.outputNode = TSL.vec4( TSL.uniform( color ), 1 );
	else material.outputNode = TSL.vec4( 0 );
	return material;

}

export function createWebGPUCompositor( renderer ) {

	const implementation = implementations.get( renderer );
	if ( ! implementation ) return;

	const { TSL, NodeMaterial, QuadMesh } = implementation;
	const quad = new QuadMesh();
	const passes = new Map();
	const { texture, uv, vec2, vec3, vec4, uniform, mix, exp2, step, smoothstep, max } = TSL;

	function createPass( operation, inputs ) {

		const material = new NodeMaterial();
		material.name = 'Compositor · ' + operation;
		material.depthTest = material.depthWrite = false;
		material.blending = NoBlending;
		material.toneMapped = [ 'output', 'cameraPanorama', 'cameraWarp' ].includes( operation );

		const params = createCompositorUniforms( uniform );
		const coord = uv();
		const bottomUp = coord.flipY();
		const first = inputs.image ? texture( inputs.image ) : null;
		const second = inputs.other ? texture( inputs.other ) : first;
		const a = first?.sample( coord );
		const b = second?.sample( coord );
		const readUV = from => {

			const map = from.sample( params.uvRaw.greaterThan( .5 ).select( bottomUp, coord ) );
			const v = mix( map.g, map.g.oneMinus(), params.uvFlipV );
			const valid = step( max( map.r.abs(), v.abs() ), 1e20 );
			return vec4( map.r, v, 0, mix( map.a, 1, params.uvIgnoreAlpha ).mul( valid ) );

		};
		const luma = color => color.dot( vec3( 0.2126, 0.7152, 0.0722 ) );
		const { rgb, factor, exposure, contrast, saturation, axis, offset, scale, rotation,
			aspect, softness, black, white, gamma, replaceAlpha, blend } = params;
		const rangeDepth = () => {

			const { cameraNear, cameraFar, reversed, orthographic, depthStart, depthEnd } = params;
			const raw = texture( inputs.depth.texture ).sample( coord ).r;
			const fraction = mix( raw, raw.oneMinus(), reversed );
			const perspective = cameraNear.mul( cameraFar ).div( max( mix( cameraFar, cameraNear, fraction ), 1e-6 ) );
			const z = orthographic.greaterThan( 0.5 ).select( mix( cameraNear, cameraFar, fraction ), perspective );
			return z.sub( depthStart ).div( depthEnd.sub( depthStart ) ).clamp( 0, 1 );

		};
		let fragment;

		switch ( operation ) {

			case 'color':
				fragment = vec4( rgb, factor );
				break;
			case 'grade': {
				const graded = a.rgb.mul( exp2( exposure ) ).sub( 0.18 ).mul( contrast ).add( 0.18 );
				fragment = vec4( max( vec3( 0 ), mix( vec3( luma( graded ) ), graded, saturation ) ), a.a );
				break;
			}
			case 'invert':
				fragment = vec4( mix( a.rgb, vec3( 1 ).sub( a.rgb ), factor ), a.a );
				break;
			case 'levels':
				fragment = vec4( a.rgb.sub( black ).div( max( white.sub( black ), 1e-6 ) )
					.clamp( 0, 1 ).pow( gamma.reciprocal() ), a.a );
				break;
			case 'luminance':
				fragment = vec4( vec3( luma( a.rgb ) ), a.a );
				break;
			case 'alpha':
				fragment = vec4( vec3( a.a ), 1 );
				break;
			case 'depthRange': {
				const z = rangeDepth();
				fragment = vec4( vec3( mix( z, z.oneMinus(), params.invert ) ), 1 );
				break;
			}
			case 'depthFog':
				fragment = vec4( mix( a.rgb, rgb, rangeDepth().mul( factor ) ), a.a );
				break;
			case 'threshold':
				fragment = vec4( vec3( step( factor, luma( a.rgb ) ) ), a.a );
				break;
			case 'vignette':
				fragment = vec4( a.rgb.mul( factor.mul( smoothstep( 0.16, 0.71, coord.sub( 0.5 ).length() ) ).oneMinus() ), a.a );
				break;
			case 'mix': {
				const modes = [
					a.rgb.add( b.rgb ), a.rgb.sub( b.rgb ), a.rgb.mul( b.rgb ),
					a.rgb.oneMinus().mul( b.rgb.oneMinus() ).oneMinus(), a.rgb.sub( b.rgb ).abs()
				];
				const blended = modes.reduce( ( result, value, index ) => blend.equal( index + 1 ).select( value, result ), b.rgb );
				fragment = mix( a, vec4( blended, b.a ), factor );
				break;
			}
			case 'over': {
				const foreground = b.a.mul( factor );
				const background = a.a.mul( foreground.oneMinus() );
				const alpha = foreground.add( background );
				fragment = vec4( b.rgb.mul( foreground ).add( a.rgb.mul( background ) ).div( max( alpha, 1e-6 ) ), alpha );
				break;
			}
			case 'setAlpha': {
				const mask = inputs.other ? luma( b.rgb ).mul( b.a ) : 1;
				fragment = vec4( a.rgb, mix( a.a, 1, replaceAlpha ).mul( factor.mul( mask ).clamp( 0, 1 ) ) );
				break;
			}
			case 'chromaKey': {
				const chroma = c => c.div( max( c.r.add( c.g ).add( c.b ), 1e-6 ) );
				const delta = chroma( a.rgb ).distance( chroma( rgb ) );
				fragment = vec4( a.rgb, a.a.mul( smoothstep( factor, factor.add( max( softness, 1e-6 ) ), delta ) ) );
				break;
			}
			case 'transform':
			case 'movieFrame': {
				const relative = bottomUp.sub( 0.5 ).sub( offset ).mul( vec2( aspect, 1 ) );
				const rotated = vec2( relative.dot( rotation ), relative.dot( vec2( rotation.y.negate(), rotation.x ) ) );
				const at = rotated.div( vec2( aspect, 1 ) ).div( scale ).add( 0.5 );
				const inside = step( vec2( 0 ), at ).mul( step( at, vec2( 1 ) ) );
				const sample = first.sample( at.flipY() ).toVar();
				const coverage = inside.x.mul( inside.y );
				fragment = operation === 'movieFrame' ? vec4( sample.rgb.mul( coverage ), sample.a.mul( factor ).mul( coverage ) ) : sample.mul( coverage );
				break;
			}
			case 'ellipse': {
				const radius = bottomUp.sub( 0.5 ).sub( offset ).mul( 2 ).div( scale ).length();
				fragment = vec4( vec3( smoothstep( max( softness, 1e-6 ).oneMinus(), 1, radius ).oneMinus() ), 1 );
				break;
			}
			case 'uvWarp':
			case 'cameraWarp':
			case 'cameraDataWarp': {
				// The calibration DataTexture stores its first row at V=0.
				const warp = texture( inputs.warpMap ).sample( bottomUp ).toVar();
				const at = warp.rgb.div( max( warp.a, 1e-6 ) ).toVar();
				const source = first.sample( at.xy.flipY() ).toVar();
				fragment = vec4( operation === 'cameraDataWarp' ? source.rgb : source.rgb.mul( at.z ), source.a.mul( warp.a ) );
				break;
			}
			case 'cameraPanorama':
			case 'cameraDataPanorama': {
				const ray = lensDirectionTSL( TSL, bottomUp, params );
				fragment = TSL.cubeTexture( inputs.cube, ray.xyz ).mul( ray.a );
				break;
			}
			case 'panorama': {
				const ray = lensDirectionTSL( TSL, bottomUp, params );
				const x = TSL.atan( ray.x, ray.z.negate() ).div( Math.PI * 2 ).add( .5 ).fract();
				const y = TSL.asin( ray.y.clamp( -1, 1 ) ).div( Math.PI ).add( .5 );
				fragment = first.sample( vec2( x, y ).flipY() ).mul( ray.a );
				break;
			}
			case 'lensDistortion': {
				const at = brownSampleTSL( TSL, bottomUp, params );
				const inside = step( vec2( 0 ), at ).mul( step( at, vec2( 1 ) ) );
				fragment = first.sample( at.clamp( 0, 1 ).flipY() ).mul( inside.x.mul( inside.y ) );
				break;
			}
			case 'mapUV': {
				const { uvAddress, uvNearest, imageSize } = params;
				const map = readUV( second ).toVar();
				const uvPair = map.xy;
				const inside = step( vec2( 0 ), uvPair ).mul( step( uvPair, vec2( 1 ) ) );
				const coverage = map.a.mul( uvAddress.greaterThan( .5 ).select( 1, inside.x.mul( inside.y ) ) );
				const at = uvAddress.equal( 1 ).select( uvPair.fract(), uvPair.clamp( 0, 1 ) );
				const snapped = at.mul( imageSize ).floor().add( .5 ).div( imageSize );
				const source = first.sample( uvNearest.greaterThan( .5 ).select( snapped, at ).flipY() );
				fragment = vec4( source.rgb, source.a.mul( coverage ) );
				break;
			}
			case 'uvImage':
				fragment = readUV( first );
				break;
			case 'objectMask': {
				const { idRange } = params;
				const id = a.rgb.mul( 255 ).add( .5 ).floor().dot( vec3( 1, 256, 65536 ) );
				const value = step( idRange.x, id ).mul( step( id, idRange.y ) ).mul( step( .5, a.a ) );
				fragment = vec4( vec3( value ), 1 );
				break;
			}
			case 'cornerPin':
			case 'cornerPinMask': {
				const { pinU, pinV, pinW, pinValid } = params;
				const position = vec3( coord, 1 );
				const w = pinW.dot( position );
				const valid = w.abs().greaterThan( 1e-6 );
				const at = vec2( pinU.dot( position ), pinV.dot( position ) ).div( valid.select( w, 1 ) );
				const inside = step( vec2( 0 ), at ).mul( step( at, vec2( 1 ) ) );
				const coverage = inside.x.mul( inside.y ).mul( valid.select( pinValid, 0 ) );
				fragment = operation === 'cornerPin' ? first.sample( at.clamp( 0, 1 ) ).mul( coverage ) : vec4( vec3( coverage ), 1 );
				break;
			}
			case 'blur': {
				let sum = vec4( 0 );
				for ( let i = -4; i <= 4; i ++ ) {

					const sample = first.sample( coord.add( axis.mul( i ) ) );
					sum = sum.add( vec4( sample.rgb.mul( sample.a ), sample.a ).mul( 5 - Math.abs( i ) ) );

				}
				fragment = vec4( sum.rgb.div( max( sum.a, 1e-6 ) ), sum.a.div( 25 ) );
				break;
			}
			default:
				fragment = a;

		}

		material.fragmentNode = fragment;
		return { operation, material, params, image: inputs.image, other: inputs.other, depth: inputs.depth?.texture, cube: inputs.cube, warpMap: inputs.warpMap };

	}

	return {
		draw( key, operation, inputs ) {

			let pass = passes.get( key );
			if ( ! pass || pass.operation !== operation || pass.image !== inputs.image || pass.other !== inputs.other || pass.depth !== inputs.depth?.texture || pass.cube !== inputs.cube || pass.warpMap !== inputs.warpMap ) {

				pass?.material.dispose();
				pass = createPass( operation, inputs );
				passes.set( key, pass );

			}
			updateCompositorUniforms( pass.params, inputs );
			if ( [ 'panorama', 'lensDistortion', 'cameraPanorama', 'cameraDataPanorama' ].includes( operation ) ) updateLensUniforms( pass.params, inputs );
			quad.material = pass.material;
			quad.render( renderer );

		},
		dispose() {

			for ( const pass of passes.values() ) pass.material.dispose();
			passes.clear();

		}
	};

}
