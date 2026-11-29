import { Color, MathUtils, Vector2, Vector3 } from 'three';
import { compositorBlendModes } from './CompositorNodes.js?v=planar-compositor';

export function createCompositorUniforms( wrap = value => ( { value } ) ) {

	return {
		rgb: wrap( new Color() ), factor: wrap( 1 ),
		axis: wrap( new Vector2() ), exposure: wrap( 0 ), contrast: wrap( 1 ), saturation: wrap( 1 ),
		offset: wrap( new Vector2() ), scale: wrap( new Vector2( 1, 1 ) ),
		rotation: wrap( new Vector2( 1, 0 ) ), aspect: wrap( 1 ), softness: wrap( 0 ),
		black: wrap( 0 ), white: wrap( 1 ), gamma: wrap( 1 ),
		hasMask: wrap( 0 ), replaceAlpha: wrap( 0 ), blend: wrap( 0 ),
		cameraNear: wrap( .1 ), cameraFar: wrap( 1000 ), reversed: wrap( 0 ), orthographic: wrap( 0 ),
		depthStart: wrap( 0 ), depthEnd: wrap( 1 ), invert: wrap( 0 ),
		pinU: wrap( new Vector3( 1, 0, 0 ) ), pinV: wrap( new Vector3( 0, 1, 0 ) ),
		pinW: wrap( new Vector3( 0, 0, 1 ) ), pinValid: wrap( 0 )
	};

}

export function updateCompositorUniforms( uniforms, inputs ) {

	const angle = MathUtils.degToRad( inputs.angle ?? 0 );
	uniforms.rgb.value.set( inputs.color ?? '#ffffff' );
	uniforms.factor.value = inputs.factor ?? inputs.alpha ?? inputs.level ?? 1;
	uniforms.axis.value.set( inputs.dx ?? 0, inputs.dy ?? 0 );
	uniforms.exposure.value = inputs.exposure ?? 0;
	uniforms.contrast.value = inputs.contrast ?? 1;
	uniforms.saturation.value = inputs.saturation ?? 1;
	uniforms.offset.value.set( inputs.x ?? 0, inputs.y ?? 0 );
	uniforms.scale.value.set( inputs.width ?? inputs.scale ?? 1, inputs.height ?? inputs.scale ?? 1 );
	uniforms.rotation.value.set( Math.cos( angle ), Math.sin( angle ) );
	uniforms.aspect.value = inputs.aspect ?? 1;
	uniforms.softness.value = inputs.softness ?? 0;
	uniforms.black.value = inputs.black ?? 0;
	uniforms.white.value = inputs.white ?? 1;
	uniforms.gamma.value = inputs.gamma ?? 1;
	uniforms.hasMask.value = inputs.other ? 1 : 0;
	uniforms.replaceAlpha.value = inputs.mode === 'Replace' ? 1 : 0;
	uniforms.blend.value = Math.max( 0, compositorBlendModes.indexOf( inputs.blend ) );
	uniforms.cameraNear.value = inputs.depth?.near ?? .1;
	uniforms.cameraFar.value = inputs.depth?.far ?? 1000;
	uniforms.reversed.value = inputs.depth?.reversed ? 1 : 0;
	uniforms.orthographic.value = inputs.depth?.orthographic ? 1 : 0;
	uniforms.depthStart.value = inputs.start ?? 0;
	uniforms.depthEnd.value = Math.max( uniforms.depthStart.value + Math.max( .001, uniforms.depthStart.value * 1e-6 ), inputs.end ?? 1 );
	uniforms.invert.value = inputs.invert ? 1 : 0;
	uniforms.pinValid.value = inputs.pin ? 1 : 0;
	if ( inputs.pin ) {

		uniforms.pinU.value.fromArray( inputs.pin, 0 );
		uniforms.pinV.value.fromArray( inputs.pin, 3 );
		uniforms.pinW.value.fromArray( inputs.pin, 6 );

	}

}

export function fitCompositorImage( texture, fit, aspect ) {

	const { width, height } = texture.image;
	if ( fit === 'Stretch' || ! width || ! height ) return { image: texture };
	const ratio = width / height / aspect;
	const extent = fit === 'Cover' ? Math.max : Math.min;
	return { image: texture, width: extent( 1, ratio ), height: extent( 1, 1 / ratio ) };

}
