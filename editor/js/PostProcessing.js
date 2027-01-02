// Optional per-scene post-processing (Depth of Field / Focus + Unreal Bloom + Color grade) for WebGLRenderer.
export const DEFAULT_POSTPROCESSING = {
	bloom: false,
	bloomStrength: 0.65,
	bloomRadius: 0.55,
	bloomThreshold: 0.45,
	dof: false,
	focus: 5.5,
	aperture: 0.0025,
	maxblur: 0.012,
	grade: false,
	saturation: 1,
	contrast: 1,
	lift: '#000000',
	gain: '#ffffff',
	vignette: 0,
	grain: 0
};

// Display-referred grade applied after OutputPass: lift/gain tint, contrast, saturation, vignette, grain.
const GradeShader = {
	name: 'GradeShader',
	uniforms: {
		tDiffuse: { value: null },
		lift: { value: null },
		gain: { value: null },
		saturation: { value: 1 },
		contrast: { value: 1 },
		vignette: { value: 0 },
		grain: { value: 0 },
		time: { value: 0 }
	},
	vertexShader: /* glsl */`
		varying vec2 vUv;
		void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }`,
	fragmentShader: /* glsl */`
		uniform sampler2D tDiffuse;
		uniform vec3 lift;
		uniform vec3 gain;
		uniform float saturation, contrast, vignette, grain, time;
		varying vec2 vUv;
		void main() {
			vec4 texel = texture2D( tDiffuse, vUv );
			vec3 c = texel.rgb;
			c = lift + c * ( gain - lift );
			c = ( c - 0.5 ) * contrast + 0.5;
			float luma = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
			c = mix( vec3( luma ), c, saturation );
			vec2 d = vUv - 0.5;
			c *= 1.0 - vignette * smoothstep( 0.25, 0.85, length( d * vec2( 1.1, 1.0 ) ) );
			float n = fract( sin( dot( vUv * 1000.0 + time, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ) - 0.5;
			c += n * grain;
			gl_FragColor = vec4( clamp( c, 0.0, 1.0 ), texel.a );
		}`
};

export class PostProcessingHost {

	constructor() {

		this.modules = null;
		this.loading = null;
		this.composer = null;
		this.renderPass = null;
		this.bloomPass = null;
		this.bokehPass = null;
		this.outputPass = null;
		this.gradePass = null;
		this.hasGrade = false;
		this.renderer = null;
		this.hasBloom = false;
		this.hasDof = false;
		this.width = 0;
		this.height = 0;
		this.pixelRatio = 1;

	}

	ensureModules( onReady ) {

		if ( this.modules ) return this.modules;
		if ( ! this.loading ) {

			this.loading = Promise.all( [
				import( 'three/addons/postprocessing/EffectComposer.js' ),
				import( 'three/addons/postprocessing/RenderPass.js' ),
				import( 'three/addons/postprocessing/UnrealBloomPass.js' ),
				import( 'three/addons/postprocessing/BokehPass.js' ),
				import( 'three/addons/postprocessing/OutputPass.js' ),
				import( 'three/addons/postprocessing/ShaderPass.js' ),
				import( 'three' )
			] ).then( ( [ { EffectComposer }, { RenderPass }, { UnrealBloomPass }, { BokehPass }, { OutputPass }, { ShaderPass }, { Color } ] ) => {

				this.modules = { EffectComposer, RenderPass, UnrealBloomPass, BokehPass, OutputPass, ShaderPass, Color };
				onReady?.();

			} ).catch( error => {

				this.loading = null;
				console.error( 'PostProcessing:', error );

			} );

		}
		return null;

	}

	rebuild( renderer, scene, camera, width, height, wantBloom, wantDof, wantGrade ) {

		const m = this.modules;
		if ( ! m ) return;
		this.disposeComposer();
		this.renderer = renderer;
		this.hasBloom = wantBloom;
		this.hasDof = wantDof;
		this.hasGrade = wantGrade;
		this.width = Math.max( 1, width );
		this.height = Math.max( 1, height );
		this.pixelRatio = renderer.getPixelRatio();

		const composer = new m.EffectComposer( renderer );
		composer.setPixelRatio( this.pixelRatio );
		composer.setSize( this.width, this.height );

		const renderPass = new m.RenderPass( scene, camera );
		composer.addPass( renderPass );

		let bokehPass = null;
		if ( wantDof ) {

			bokehPass = new m.BokehPass( scene, camera, {
				focus: DEFAULT_POSTPROCESSING.focus,
				aperture: DEFAULT_POSTPROCESSING.aperture,
				maxblur: DEFAULT_POSTPROCESSING.maxblur
			} );
			composer.addPass( bokehPass );

		}

		let bloomPass = null;
		if ( wantBloom ) {

			bloomPass = new m.UnrealBloomPass( { x: this.width, y: this.height }, DEFAULT_POSTPROCESSING.bloomStrength, DEFAULT_POSTPROCESSING.bloomRadius, DEFAULT_POSTPROCESSING.bloomThreshold );
			composer.addPass( bloomPass );

		}

		const outputPass = new m.OutputPass();
		composer.addPass( outputPass );

		let gradePass = null;
		if ( wantGrade ) {

			gradePass = new m.ShaderPass( GradeShader );
			gradePass.uniforms.lift.value = new m.Color();
			gradePass.uniforms.gain.value = new m.Color();
			composer.addPass( gradePass );

		}

		this.composer = composer;
		this.gradePass = gradePass;
		this.renderPass = renderPass;
		this.bokehPass = bokehPass;
		this.bloomPass = bloomPass;
		this.outputPass = outputPass;

	}

	render( renderer, scene, camera, width, height, drawFallback, onReady ) {

		const cfg = scene?.userData?.postprocessing;
		const wantBloom = Boolean( cfg?.bloom );
		const wantDof = Boolean( cfg?.dof );
		const wantGrade = Boolean( cfg?.grade );
		if ( ( ! wantBloom && ! wantDof && ! wantGrade ) || renderer?.isWebGPURenderer || scene?.overrideMaterial ) {

			if ( this.composer ) this.disposeComposer();
			drawFallback();
			return;

		}

		const m = this.ensureModules( onReady );
		if ( ! m ) {

			drawFallback();
			return;

		}

		const w = Math.max( 1, Math.round( width ) );
		const h = Math.max( 1, Math.round( height ) );
		const pr = renderer.getPixelRatio();

		if ( ! this.composer || this.renderer !== renderer || this.hasBloom !== wantBloom || this.hasDof !== wantDof || this.hasGrade !== wantGrade ) {

			this.rebuild( renderer, scene, camera, w, h, wantBloom, wantDof, wantGrade );

		} else if ( this.width !== w || this.height !== h || this.pixelRatio !== pr ) {

			this.width = w;
			this.height = h;
			this.pixelRatio = pr;
			this.composer.setPixelRatio( pr );
			this.composer.setSize( w, h );
			this.bloomPass?.setSize( w, h );

		}

		this.renderPass.scene = scene;
		this.renderPass.camera = camera;

		if ( this.bokehPass ) {

			this.bokehPass.scene = scene;
			this.bokehPass.camera = camera;
			this.bokehPass.uniforms.focus.value = Number( cfg.focus ?? DEFAULT_POSTPROCESSING.focus );
			this.bokehPass.uniforms.aperture.value = Number( cfg.aperture ?? DEFAULT_POSTPROCESSING.aperture );
			this.bokehPass.uniforms.maxblur.value = Number( cfg.maxblur ?? DEFAULT_POSTPROCESSING.maxblur );

		}

		if ( this.bloomPass ) {

			this.bloomPass.strength = Number( cfg.bloomStrength ?? DEFAULT_POSTPROCESSING.bloomStrength );
			this.bloomPass.radius = Number( cfg.bloomRadius ?? DEFAULT_POSTPROCESSING.bloomRadius );
			this.bloomPass.threshold = Number( cfg.bloomThreshold ?? DEFAULT_POSTPROCESSING.bloomThreshold );

		}

		if ( this.gradePass ) {

			const u = this.gradePass.uniforms, d = DEFAULT_POSTPROCESSING;
			u.lift.value.set( cfg.lift ?? d.lift );
			u.gain.value.set( cfg.gain ?? d.gain );
			u.saturation.value = Number( cfg.saturation ?? d.saturation );
			u.contrast.value = Number( cfg.contrast ?? d.contrast );
			u.vignette.value = Number( cfg.vignette ?? d.vignette );
			u.grain.value = Number( cfg.grain ?? d.grain );
			u.time.value = ( performance.now() / 1000 ) % 100;

		}

		this.composer.render();

	}

	disposeComposer() {

		this.bokehPass?.dispose?.();
		this.bloomPass?.dispose?.();
		this.outputPass?.dispose?.();
		this.gradePass?.dispose?.();
		this.renderPass?.dispose?.();
		this.composer?.dispose?.();
		this.composer = this.renderPass = this.bokehPass = this.bloomPass = this.outputPass = this.gradePass = null;
		this.hasBloom = this.hasDof = this.hasGrade = false;

	}

	dispose() {

		this.disposeComposer();
		this.renderer = null;

	}

}
