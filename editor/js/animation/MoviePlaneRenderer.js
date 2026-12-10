import {
	Camera, LinearFilter, Mesh, NoBlending, PlaneGeometry, Scene, ShaderMaterial, Texture, Vector3, VideoTexture, WebGLRenderer
} from 'three';
import { projectiveUVGLSL } from '../../../engine/animation/PlanarMapping.js';

export class MoviePlaneRenderer {

	constructor() {

		this.renderer = new WebGLRenderer( { alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: true } );
		this.renderer.setClearColor( 0x000000, 0 );
		this.scene = new Scene();
		this.camera = new Camera();
		this.textures = new Map();
		this.material = new ShaderMaterial( {
			depthTest: false, depthWrite: false, blending: NoBlending, toneMapped: false,
			uniforms: {
				image: { value: null },
				pinU: { value: new Vector3() }, pinV: { value: new Vector3() }, pinW: { value: new Vector3() },
				pinValid: { value: 1 }
			},
			vertexShader: `
				varying vec2 coord;
				void main() {
					coord = uv;
					gl_Position = vec4( position.xy, 0.0, 1.0 );
				}
			`,
			fragmentShader: `
				varying vec2 coord;
				uniform sampler2D image;
				${ projectiveUVGLSL }
				void main() {
					bool inside;
					vec2 at = projectiveUV( vec2( coord.x, 1.0 - coord.y ), inside );
					gl_FragColor = inside ? texture2D( image, vec2( at.x, 1.0 - at.y ) ) : vec4( 0.0 );
				}
			`
		} );
		this.quad = new Mesh( new PlaneGeometry( 2, 2 ), this.material );
		this.quad.frustumCulled = false;
		this.scene.add( this.quad );

	}

	render( media, inverse, width, height ) {

		const { renderer, textures, material } = this;
		const { domElement } = renderer;
		if ( domElement.width !== width || domElement.height !== height ) renderer.setSize( width, height, false );
		let entry = textures.get( media );
		if ( ! entry ) {

			const texture = media.tagName === 'VIDEO' ? new VideoTexture( media ) : new Texture( media );
			texture.minFilter = LinearFilter;
			texture.generateMipmaps = false;
			texture.needsUpdate = true;
			entry = { texture, time: media.currentTime };
			textures.set( media, entry );

		} else if ( entry.time !== media.currentTime ) {

			entry.time = media.currentTime;
			entry.texture.needsUpdate = true;

		}
		const { image, pinU, pinV, pinW } = material.uniforms;
		image.value = entry.texture;
		pinU.value.fromArray( inverse, 0 );
		pinV.value.fromArray( inverse, 3 );
		pinW.value.fromArray( inverse, 6 );
		renderer.render( this.scene, this.camera );
		return domElement;

	}

	remove( media ) {

		const entry = this.textures.get( media );
		if ( ! entry ) return;
		entry.texture.dispose();
		this.textures.delete( media );

	}

	update( media ) {

		const entry = this.textures.get( media );
		if ( entry ) entry.texture.needsUpdate = true;

	}

	dispose() {

		for ( const media of this.textures.keys() ) this.remove( media );
		this.quad.geometry.dispose();
		this.material.dispose();
		this.renderer.dispose();
		this.renderer.forceContextLoss();

	}

}
