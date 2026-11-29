import { Color, MathUtils, Vector2, Vector3, Vector4 } from 'three';
import { compositorBlendModes } from './CompositorNodes.js?v=movie-landmarks';
import { LENS_PROJECTIONS } from './LensProjection.js?v=blender-fisheye';

export function createLensUniforms( wrap = value => ( { value } ) ) {

	return {
		lensModel: wrap( 1 ), lensAspect: wrap( 1 ), lensHFov: wrap( Math.PI * 2 ), lensVFov: wrap( Math.PI ), lensFov: wrap( Math.PI ),
		principal: wrap( new Vector2() ), lensYaw: wrap( new Vector3( 1, 0, 1 ) ), lensPitch: wrap( new Vector3( 1, 0, 1 ) ),
		lensRoll: wrap( new Vector3( 1, 0, 1 ) ), lensPolynomial: wrap( new Vector4( 0, Math.PI / 2, 0, 0 ) ), lensK4: wrap( 0 ),
		sensorSize: wrap( new Vector2( 36, 20.25 ) ), focalLength: wrap( 10.5 ),
		blenderPolynomial: wrap( new Vector4( 0, -.02, 0, 0 ) ), blenderK4: wrap( 0 ),
		radial: wrap( new Vector3() ), tangential: wrap( new Vector2() ), distort: wrap( 0 )
	};

}

export function updateLensUniforms( uniforms, inputs ) {

	const { degToRad } = MathUtils;
	const model = Math.max( 0, LENS_PROJECTIONS.indexOf( inputs.projection ?? 'Equirectangular' ) );
	uniforms.lensModel.value = model;
	uniforms.lensAspect.value = inputs.aspect ?? 1;
	uniforms.lensHFov.value = degToRad( inputs.hFov ?? 360 );
	uniforms.lensVFov.value = degToRad( Math.min( model === 1 ? 180 : 179, inputs.vFov ?? 180 ) );
	uniforms.lensFov.value = degToRad( inputs.lensFov ?? 180 );
	uniforms.principal.value.set( inputs.shiftX ?? 0, inputs.shiftY ?? 0 );
	for ( const [ socket, angle ] of [ [ 'lensYaw', inputs.yaw ], [ 'lensPitch', inputs.pitch ], [ 'lensRoll', inputs.roll ] ] ) {

		const radians = degToRad( angle ?? 0 );
		const cosine = Math.cos( radians );
		uniforms[ socket ].value.set( cosine, Math.sin( radians ), cosine );

	}
	uniforms.lensPolynomial.value.set( degToRad( inputs.lensK0 ?? 0 ), degToRad( inputs.lensK1 ?? 90 ),
		degToRad( inputs.lensK2 ?? 0 ), degToRad( inputs.lensK3 ?? 0 ) );
	uniforms.lensK4.value = degToRad( inputs.lensK4 ?? 0 );
	uniforms.sensorSize.value.set( inputs.sensorWidth ?? 36, inputs.sensorHeight ?? 20.25 );
	uniforms.focalLength.value = inputs.focalLength ?? 10.5;
	uniforms.blenderPolynomial.value.set( inputs.blenderK0 ?? 0, inputs.blenderK1 ?? -.02, inputs.blenderK2 ?? 0, inputs.blenderK3 ?? 0 );
	uniforms.blenderK4.value = inputs.blenderK4 ?? 0;
	uniforms.radial.value.set( inputs.k1 ?? 0, inputs.k2 ?? 0, inputs.k3 ?? 0 );
	uniforms.tangential.value.set( inputs.p1 ?? 0, inputs.p2 ?? 0 );
	uniforms.distort.value = inputs.mode === 'Distort' ? 1 : 0;

}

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
		imageSize: wrap( new Vector2( 1, 1 ) ), idRange: wrap( new Vector2( 1, 0 ) ),
		uvAddress: wrap( 0 ), uvNearest: wrap( 0 ), uvFlipV: wrap( 0 ), uvIgnoreAlpha: wrap( 0 ), uvRaw: wrap( 0 ),
		pinU: wrap( new Vector3( 1, 0, 0 ) ), pinV: wrap( new Vector3( 0, 1, 0 ) ),
		pinW: wrap( new Vector3( 0, 0, 1 ) ), pinValid: wrap( 0 ),
		...createLensUniforms( wrap )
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
	uniforms.imageSize.value.set( inputs.image?.image?.width || 1, inputs.image?.image?.height || 1 );
	uniforms.idRange.value.fromArray( inputs.idRange ?? [ 1, 0 ] );
	uniforms.uvAddress.value = inputs.address === 'Repeat' ? 1 : inputs.address === 'Extend' ? 2 : 0;
	uniforms.uvNearest.value = inputs.filter === 'Nearest' ? 1 : 0;
	uniforms.uvFlipV.value = inputs.uv?.flipV ? 1 : 0;
	uniforms.uvIgnoreAlpha.value = inputs.uv?.ignoreAlpha ? 1 : 0;
	uniforms.uvRaw.value = inputs.uv?.raw ? 1 : 0;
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
