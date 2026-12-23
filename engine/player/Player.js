/* global __THREEEDITOR_RENDERER__ */
import * as THREE from 'three';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { timelineData } from '../animation/TimelineData.js';
import { createCameraController } from '../camera/CameraController.js';
import { isProjector } from '../assets/Projector.js';
import { SplatHost } from '../assets/SplatHost.js';
import { Engine } from '../core/Engine.js';
import { CameraLensRenderer } from '../modeling/CameraLensRenderer.js';
import { fitView, hasLightView, lightViewCamera, solvedCameraAspect } from '../modeling/LightView.js';
import { drawProjectorOutput, renderFittedView } from '../modeling/ProjectorOutput.js';
import { activeCompositorGraph } from '../nodes/CompositorNodes.js';
import { installCompositorWebGPU } from '../nodes/CompositorWebGPU.js';
import { installShaderGraphs } from '../nodes/ShaderGraphRuntime.js';
import { PostProcessingHost } from '../render/PostProcessing.js';
import { withArmatureDeformation } from '../rigging/ArmatureDeformation.js';
import { hasRestriction } from '../scene/ObjectRestrictions.js';
import { StreamRouter } from '../streams/StreamRouter.js';

THREE.ObjectLoader.registerGeometry( 'TextGeometry', TextGeometry );

function setCameraAspect( camera, aspect ) {

	if ( camera.isPerspectiveCamera ) {

		camera.aspect = solvedCameraAspect( camera ) ?? aspect;

	} else {

		const frustumHeight = camera.top - camera.bottom;
		camera.left = - frustumHeight * aspect / 2;
		camera.right = frustumHeight * aspect / 2;

	}
	camera.updateProjectionMatrix();

}

async function createRenderer( project ) {

	// A single-file player knows its renderer at build time.
	const webgpu = typeof __THREEEDITOR_RENDERER__ === 'undefined'
		? project.renderer === 'WebGPURenderer'
		: __THREEEDITOR_RENDERER__ === 'WebGPURenderer';
	let renderer;
	if ( webgpu ) {

		const { CubeRenderTarget, NodeMaterial, QuadMesh, TSL, WebGPURenderer } = await import( 'three/webgpu' );
		renderer = new WebGPURenderer( { antialias: true, reversedDepthBuffer: true } );
		await renderer.init();
		installShaderGraphs( renderer, TSL );
		installCompositorWebGPU( renderer, TSL, NodeMaterial, QuadMesh, CubeRenderTarget );

	} else {

		renderer = new THREE.WebGLRenderer( { antialias: true, reversedDepthBuffer: true } );

	}
	renderer.setPixelRatio( window.devicePixelRatio );
	if ( project.shadows !== undefined ) renderer.shadowMap.enabled = project.shadows;
	if ( project.shadowType !== undefined ) renderer.shadowMap.type = project.shadowType;
	if ( project.toneMapping !== undefined ) renderer.toneMapping = project.toneMapping;
	if ( project.toneMappingExposure !== undefined ) renderer.toneMappingExposure = project.toneMappingExposure;
	return renderer;

}

// Plays a project exported from the editor. It owns the renderer, the canvas
// and the animation loop, and delegates the scene runtime to an Engine:
//
//   const player = new Player();
//   await player.load( await ( await fetch( 'app.json' ) ).json() );
//   document.body.append( player.dom );
//   player.setSize( innerWidth, innerHeight );
//   player.play();
export class Player {

	constructor( { importModule, prepareScript, streams = new StreamRouter(), resolveAddon } = {} ) {

		this.importModule = importModule;
		this.resolveAddon = resolveAddon; // relative add-on url => absolute url
		this.prepareScript = prepareScript;
		this.streams = streams;
		this.dom = document.createElement( 'div' );
		this.canvas = null;
		this.width = 500;
		this.height = 500;
		this.engine = null;
		this.renderer = undefined;
		this.loader = new THREE.ObjectLoader();
		this.postHost = new PostProcessingHost();
		this.cameraLens = new CameraLensRenderer();
		this.splatHost = null;
		this.opticalSource = null;
		this.projectorContext = null;
		this.loadRequest = 0;
		this.clock = null;
		this.transport = null; // what a script plays, such as a piece of music
		this.onTransport = null; // ( transport ) => {}, for a host with a play button of its own
		this.viewCamera = null; // draws the scene instead of the piece's own camera
		this.viewController = null;

	}

	// json: an editor App export. previewView renders one optical view inside an
	// editor pane. compositorSource resolves compositor media paths to files.
	async load( json, previewView, compositorSource ) {

		const request = ++ this.loadRequest;
		const project = json.project;
		this.look( null );
		this.setTransport( null );
		this.engine?.dispose();
		this.engine = null;
		this.splatHost?.dispose();
		this.splatHost = new SplatHost();
		if ( this.renderer ) {

			this.postHost.dispose();
			this.cameraLens.dispose();
			this.renderer.dispose();
			this.canvas?.remove();
			this.canvas = null;

		}
		this.renderer = await createRenderer( project );
		if ( request !== this.loadRequest ) return;

		const scene = this.loader.parse( json.scene );
		const renderer = this.renderer;
		const engine = this.engine = new Engine( {
			scene, renderer, streams: this.streams, player: this,
			importModule: this.importModule, prepareScript: this.prepareScript,
			inputScope: previewView ? this.dom : null
		} );

		this.postHost.compositor.setAssetSource( compositorSource );
		const images = this.postHost.compositor.prepareImages( activeCompositorGraph( scene ) );

		const mainUuid = previewView ? previewView.source : json.mainCamera || scene.userData.mainCamera;
		const sceneCamera = scene.getObjectByProperty( 'uuid', mainUuid || ( previewView ? null : json.viewportCamera || json.camera.object.uuid ) );
		const mainSource = sceneCamera && ! hasRestriction( sceneCamera, 'disabled' ) ? sceneCamera : null;
		const optical = this.opticalSource = mainUuid && ( previewView ? hasLightView( mainSource ) : isProjector( mainSource ) ) ? mainSource : null;
		const textureOutput = ! previewView && optical && ( json.mainCameraOutput || scene.userData.mainCameraOutput ) === 'texture';
		this.canvas = textureOutput ? document.createElement( 'canvas' ) : renderer.domElement;
		this.projectorContext = textureOutput ? this.canvas.getContext( '2d', { alpha: false } ) : null;
		this.dom.appendChild( this.canvas );

		const camera = optical ? lightViewCamera( THREE, optical ) :
			mainSource?.isCamera ? mainSource : this.loader.parse( previewView?.camera || json.camera );
		this.setCamera( camera );
		engine.domElement = renderer.domElement;
		engine.pointerEnabled = ! this.projectorContext;
		engine.pointerFrame = rect => optical || solvedCameraAspect( engine.camera ) ? fitView( rect, cameraAspect( engine.camera ) ) : rect;
		engine.pointerCamera = () => optical ? lightViewCamera( THREE, optical, engine.camera ) : engine.camera;

		const hasControllerScript = json.scripts?.[ camera.uuid ]?.some( script => script.cameraController === true );
		const mode = optical || hasControllerScript ? 'none' : project.cameraController || camera.userData.threeditor?.cameraController;
		engine.cameraTarget = previewView?.target || json.mainCameraTarget || json.viewportTarget || json.controls?.center;
		engine.cameraOptions = mode && mode !== 'none' ? {
			mode, target: engine.cameraTarget,
			follow: scene.getObjectByProperty( 'uuid', camera.userData.threeditor?.cameraFollow )
		} : null;

		await Promise.all( [ engine.load( { scene, camera, scripts: json.scripts || {}, addons: json.addons || json.plugins || [], resolveAddon: this.resolveAddon } ), images ] );

	}

	get scene() { return this.engine?.scene; }

	get camera() { return this.engine?.camera; }

	getScene() { return this.engine?.scene; }

	getRenderer() { return this.renderer; }

	getCamera() { return this.engine?.camera; }

	setScene( scene ) { this.engine?.setScene( scene ); }

	setCamera( camera ) {

		this.engine?.setCamera( camera );
		if ( ! this.opticalSource ) setCameraAspect( camera, this.width / this.height );

	}

	setCameraController( object, options ) { this.engine?.setCameraController( object, options ); }

	setScriptParameters( uuid, index, parameters ) { this.engine?.setScriptParameters( uuid, index, parameters ); }

	setPixelRatio( pixelRatio ) { this.renderer?.setPixelRatio( pixelRatio ); }

	setClearColor( color ) { this.renderer?.setClearColor( color ); }

	// Look around with an orbiting camera of your own while the piece keeps its
	// camera, its cuts and its pointer input. element receives the gestures, so
	// lay it over the canvas to keep them from the piece. look( null ) returns to
	// the piece's camera.
	look( element, options = {} ) {

		this.viewController?.dispose();
		this.viewController = this.viewCamera = null;
		const source = this.engine?.camera;
		if ( ! element || ! source || this.opticalSource ) return null;
		const camera = this.viewCamera = source.clone( false );
		source.updateWorldMatrix( true, false );
		source.matrixWorld.decompose( camera.position, camera.quaternion, new THREE.Vector3() );
		camera.scale.set( 1, 1, 1 );
		setCameraAspect( camera, this.width / this.height );
		this.viewController = createCameraController( camera, element, { mode: 'orbit', target: this.engine.cameraTarget, ...options } );
		return camera;

	}

	withArmaturePose( evaluate ) { return this.engine ? this.engine.withArmaturePose( evaluate ) : evaluate(); }

	setSize( width, height ) {

		this.width = width;
		this.height = height;
		const camera = this.engine?.camera;
		if ( camera && ! this.opticalSource ) setCameraAspect( camera, width / height );
		if ( this.viewCamera ) setCameraAspect( this.viewCamera, width / height );
		if ( ! this.renderer ) return;
		this.renderer.setSize( width, height );
		if ( this.projectorContext ) {

			this.canvas.width = this.renderer.domElement.width;
			this.canvas.height = this.renderer.domElement.height;
			this.canvas.style.width = width + 'px';
			this.canvas.style.height = height + 'px';

		}
		this.engine?.controller?.resize();

	}

	// --- Playback ------------------------------------------------------------

	play() {

		const engine = this.engine;
		this.focusBeforePlay = document.activeElement;
		this.canvas.tabIndex = - 1;
		this.canvas.focus( { preventScroll: true } );
		engine.start();
		let previous = performance.now();
		this.renderer.setAnimationLoop( () => {

			const now = performance.now(), delta = ( now - previous ) / 1000;
			previous = now;
			const clock = this.clock ? this.clock() : this.transport;
			if ( clock ) this.advance( clock, delta );
			else engine.update( delta );
			this.viewController?.update( delta );
			this.renderFrame( engine.time );

		} );

	}

	stop() {

		const engine = this.engine;
		if ( ! engine?.playing ) return;
		this.postHost.compositor.clips.pause();
		this.renderer.setAnimationLoop( null );
		try {

			engine.stop();

		} finally {

			this.setTransport( null );
			if ( this.focusBeforePlay?.isConnected ) this.focusBeforePlay.focus( { preventScroll: true } );
			this.focusBeforePlay = null;

		}

	}

	// Let another clock, such as a timeline being scrubbed, set the time while
	// playing. clock returns { time, playing, changed? }; null gives playback its
	// own clock back. Set changed when the timeline itself was edited.
	follow( clock ) {

		this.clock = clock;
		this.clockTime = undefined;

	}

	// A script that plays something with a clock of its own, such as music, gives
	// it to the player when it starts, and the piece keeps its time:
	//
	//   player.setTransport?.( { name, time, duration, playing, busy, play(), pause(), seek( time ), still( delta ) } );
	//
	// The first five are read on every frame, so write them as getters. The
	// timeline and the control stack play, pause and scrub it. still, if there is
	// one, runs instead of the script's update() on the frames in which time stands.
	setTransport( transport ) {

		if ( this.transport === transport ) return;
		this.transport = transport;
		this.clockTime = undefined;
		this.onTransport?.( transport );

	}

	// Small steps forward play as usual. A jump, a step back or an edit seeks,
	// which calls seek( engine, time ) on add-on systems. Steps are measured on the
	// clock, so a system that loops by seeking the engine back keeps its own time.
	advance( { time, playing, changed }, delta ) {

		const { engine } = this, step = time - this.clockTime; // NaN on the first call
		this.clockTime = time;
		if ( playing && ! changed && step > 0 && step < .25 ) return engine.update( step );
		if ( changed || ! ( Math.abs( step ) < 1e-9 ) ) engine.seek( time );
		else this.transport?.still?.( delta );
		engine.controller?.update( delta ); // orbiting still works on a still frame

	}

	get playing() { return Boolean( this.engine?.playing ); }

	get time() { return this.engine?.time ?? 0; }

	// Render the scene at an absolute time, for video export.
	render( time ) {

		this.engine.seek( time );
		this.renderFrame( time );

	}

	async renderPrepared( time, signal ) {

		this.engine.seek( time );
		if ( ! this.opticalSource ) await this.postHost.compositor.prepareFrame( activeCompositorGraph( this.scene ), this.scene, time, timelineData( this.scene ).fps, signal );
		signal?.throwIfAborted();
		this.renderFrame( time );

	}

	renderFrame( time ) {

		if ( ! this.width || ! this.height ) return;
		const { renderer, engine, opticalSource } = this;
		const { scene } = engine, camera = this.viewCamera ?? engine.camera;
		if ( this.projectorContext ) {

			withArmatureDeformation( THREE, scene, () => drawProjectorOutput( this.projectorContext, opticalSource ) );
			return;

		}
		this.splatHost.render( renderer, scene, () => engine.render( () => {

			const draw = () => renderer.render( scene, camera );
			if ( opticalSource ) {

				lightViewCamera( THREE, opticalSource, camera );
				renderFittedView( THREE, renderer, scene, camera, this.width, this.height, draw );
				return;

			}
			const render = ( { width, height } ) => this.postHost.render( renderer, scene, camera, width, height,
				pass => this.cameraLens.render( renderer, camera, width, height, pass || ( actual => renderer.render( scene, actual ) ), scene, Boolean( pass ) ),
				undefined, { time, fps: timelineData( scene ).fps, playing: engine.playing } );
			const picture = rect => {

				render( rect );
				this.drawOver?.( renderer, scene, camera ); // a host's own marks, such as an editor's guides

			};
			if ( solvedCameraAspect( camera ) ) renderFittedView( THREE, renderer, scene, camera, this.width, this.height, picture );
			else picture( this );

		} ) );

	}

	dispose() {

		this.stop();
		this.look( null );
		this.engine?.dispose();
		this.engine = null;
		this.postHost.dispose();
		this.cameraLens.dispose();
		this.splatHost?.dispose();
		this.splatHost = null;
		this.renderer?.dispose();
		this.opticalSource = this.projectorContext = null;

	}

}

function cameraAspect( camera ) {

	return camera.isOrthographicCamera ? ( camera.right - camera.left ) / ( camera.top - camera.bottom ) : camera.aspect;

}
