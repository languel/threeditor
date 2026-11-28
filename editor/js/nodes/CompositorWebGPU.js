import { Color, NoBlending, Vector2 } from 'three';

const implementations = new WeakMap();

export function installCompositorWebGPU( renderer, TSL, NodeMaterial, QuadMesh ) {

	implementations.set( renderer, { TSL, NodeMaterial, QuadMesh } );

}

export function createWebGPUCompositor( renderer ) {

	const implementation = implementations.get( renderer );
	if ( ! implementation ) return;

	const { TSL, NodeMaterial, QuadMesh } = implementation;
	const quad = new QuadMesh();
	const passes = new Map();
	const { texture, uv, vec3, vec4, uniform, mix, exp2, step, smoothstep, max } = TSL;

	function createPass( operation, inputs ) {

		const material = new NodeMaterial();
		material.name = 'Compositor · ' + operation;
		material.depthTest = material.depthWrite = false;
		material.blending = NoBlending;
		material.toneMapped = operation === 'output';

		const params = {
			rgb: uniform( new Color() ), factor: uniform( 1 ), exposure: uniform( 0 ),
			contrast: uniform( 1 ), saturation: uniform( 1 ), axis: uniform( new Vector2() )
		};
		const coord = uv();
		const first = inputs.image ? texture( inputs.image ) : null;
		const second = inputs.other ? texture( inputs.other ) : first;
		const a = first?.sample( coord );
		const b = second?.sample( coord );
		const luma = color => color.dot( vec3( 0.2126, 0.7152, 0.0722 ) );
		const { rgb, factor, exposure, contrast, saturation, axis } = params;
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
			case 'luminance':
				fragment = vec4( vec3( luma( a.rgb ) ), a.a );
				break;
			case 'threshold':
				fragment = vec4( vec3( step( factor, luma( a.rgb ) ) ), a.a );
				break;
			case 'vignette':
				fragment = vec4( a.rgb.mul( factor.mul( smoothstep( 0.16, 0.71, coord.sub( 0.5 ).length() ) ).oneMinus() ), a.a );
				break;
			case 'mix':
				fragment = mix( a, b, factor );
				break;
			case 'over': {
				const foreground = b.a.mul( factor );
				const background = a.a.mul( foreground.oneMinus() );
				const alpha = foreground.add( background );
				fragment = vec4( b.rgb.mul( foreground ).add( a.rgb.mul( background ) ).div( max( alpha, 1e-6 ) ), alpha );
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
		return { material, params, image: inputs.image, other: inputs.other };

	}

	return {
		draw( key, operation, inputs ) {

			let pass = passes.get( key );
			if ( ! pass || pass.image !== inputs.image || pass.other !== inputs.other ) {

				pass?.material.dispose();
				pass = createPass( operation, inputs );
				passes.set( key, pass );

			}
			const params = pass.params;
			params.factor.value = inputs.factor ?? inputs.alpha ?? inputs.level ?? 1;
			params.rgb.value.set( inputs.color ?? '#ffffff' );
			params.exposure.value = inputs.exposure ?? 0;
			params.contrast.value = inputs.contrast ?? 1;
			params.saturation.value = inputs.saturation ?? 1;
			params.axis.value.set( inputs.dx ?? 0, inputs.dy ?? 0 );
			quad.material = pass.material;
			quad.render( renderer );

		},
		dispose() {

			for ( const pass of passes.values() ) pass.material.dispose();
			passes.clear();

		}
	};

}
