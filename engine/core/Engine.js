import * as THREE from 'three';
import { parameterBinding } from '../streams/ParameterRoutes.js';
import { TimelineRuntime } from '../animation/TimelineRuntime.js';
import { timelineData, timelineEnd } from '../animation/TimelineData.js';
import { createCameraController } from '../camera/CameraController.js';
import { StreamRouter } from '../streams/StreamRouter.js';
import { GeometrySimulation } from '../nodes/GeometrySimulation.js';
import { LogicRuntime } from '../nodes/LogicRuntime.js';
import { readGamepads } from '../nodes/LogicInput.js';
import { NodeComponentRuntime } from '../nodes/NodeComponents.js';
import { releaseSceneGeometry } from '../nodes/SceneGeometryNodes.js';
import { withShaderGraphs } from '../nodes/ShaderGraphRuntime.js';
import { releaseArmatureGeometry, withArmatureDeformation } from '../rigging/ArmatureDeformation.js';
import { prepareArmaturePhysics } from '../rigging/ArmaturePhysics.js';
import { withArmaturePose } from '../rigging/ArmaturePose.js';
import { withEnabledObjects } from '../scene/ObjectRestrictions.js';
import { ScriptHost } from './ScriptHost.js';
import { loadRuntimeAddons } from './Addons.js';

const ignoredInput = event => event.target?.closest?.( '[data-player-controls]' );

// Runs a threeditor scene: timeline, object scripts, logic graphs, geometry
// simulation, rig physics, streams and camera controllers. It never creates a
// renderer or a loop of its own, so it can live inside any three.js app:
//
//   const engine = new Engine( { scene, camera, renderer } );
//   await engine.load( { scripts } );
//   engine.start();
//   renderer.setAnimationLoop( () => { engine.update( clock.getDelta() ); engine.render(); } );
//
// Player builds on it for projects exported from the editor.
export class Engine {

	constructor( {
		scene = new THREE.Scene(), camera = null, renderer = null, domElement = renderer?.domElement ?? null,
		streams = new StreamRouter(), importModule, prepareScript, player = null, input = true, inputScope = null
	} = {} ) {

		this.streams = streams;
		this.scripts = new ScriptHost( { importModule, prepareScript } );
		this.renderer = renderer;
		this.domElement = domElement;
		this.camera = camera;
		this.player = player ?? this; // the object scripts receive as `player`
		this.input = input;
		this.inputScope = inputScope; // pointer events outside this element are ignored
		this.time = 0;
		this.playing = false;
		this.systems = [];
		this.cameraTarget = undefined;
		this.cameraOptions = null;
		this.controller = undefined;
		this.physics = undefined;
		this.pointerFrame = null; // ( rect ) => rect, for letterboxed views
		this.pointerCamera = null; // () => camera used for pointer rays
		this.pointerEnabled = true;

		this.nodeComponents = new NodeComponentRuntime( THREE );
		this.pressedKeys = new Set();
		this.pressedButtons = new Set();
		this.pointer = undefined;
		this.lastSeek = 0;
		this.listeners = null;

		streams.getParam = ( uuid, index, name ) => this.scripts.getParam( uuid, index, name );
		streams.setParam = ( uuid, index, name, value ) => this.scripts.setParam( uuid, index, name, value );
		this.setScene( scene );

	}

	// --- Scene ---------------------------------------------------------------

	setScene( scene ) {

		this.simulation?.dispose();
		this.logic?.stop();
		this.physics?.dispose();
		this.physics = undefined;
		if ( this.scene ) {

			this.scene.traverse( releaseArmatureGeometry );
			releaseSceneGeometry( this.scene );
			this.nodeComponents.removeTree( this.scene );

		}
		this.scene = scene;
		this.nodeComponents.syncTree( scene );
		this.simulation = new GeometrySimulation( THREE, scene );
		this.logic = new LogicRuntime( THREE, scene, this.streams );
		this.timeline?.clear();
		this.timeline = new TimelineRuntime( {
			scene,
			scripts: this.scriptSources ?? {},
			object: uuid => this.camera?.uuid === uuid ? this.camera : scene.getObjectByProperty( 'uuid', uuid ),
			getParam: this.streams.getParam,
			setParam: this.streams.setParam
		} );

	}

	setCamera( camera ) {

		this.camera = camera;
		this.controller?.dispose();
		this.controller = undefined;

	}

	// Prepare physics and compile scripts. scene/camera default to the current ones.
	// addons are runtime add-on entries (see Addons.js); resolveAddon turns
	// a relative add-on url into an absolute one.
	async load( { scene = this.scene, camera = this.camera, scripts = {}, physics = true, addons, resolveAddon, plugins = [], resolvePlugin } = {} ) {

		addons ??= plugins; // the names before add-ons
		resolveAddon ??= resolvePlugin;

		this.addons?.dispose();
		this.addons = null;
		this.scriptSources = scripts;
		if ( camera !== this.camera ) this.setCamera( camera );
		this.setScene( scene );
		const prepared = physics ? await prepareArmaturePhysics( THREE, scene, { evaluate: at => {

			const data = timelineData( scene );
			if ( data.clips.length ) this.timeline.apply( data, at );

		} } ) : undefined;
		if ( this.scene !== scene ) {

			prepared?.dispose();
			return;

		}
		this.physics = this.logic.physics = prepared;
		if ( prepared ) prepared.onContact = ( first, second, entered ) => {

			const detail = { first: first.uuid, second: second.uuid, entered };
			this.streams.emit( 'bodycontact', detail );
			if ( first.isBone || second.isBone ) this.streams.emit( 'bonecontact', detail );

		};
		this.scripts.load( scripts, { player: this.player, renderer: this.renderer, scene, camera: this.camera } );
		this.scripts.dispatch( 'init' );
		if ( addons.length ) {

			const runtime = await loadRuntimeAddons( this, addons, { resolve: resolveAddon } );
			if ( this.scene !== scene ) runtime.dispose();
			else this.addons = runtime;

		}

	}

	get duration() {

		const data = timelineData( this.scene );
		return Number.isFinite( data.frameEnd ) ? data.frameEnd / ( data.fps || 30 ) : timelineEnd( data );

	}

	// Cut to the camera bound to the current marker, keeping the view's aspect.
	applyMarkerCamera( time ) {

		// Same rule as markerCamera() in TimelineData.js, kept here so a cached
		// copy of that module cannot break the engine.
		const data = timelineData( this.scene );
		const bound = ( data.markers || [] ).filter( marker => marker.camera ).sort( ( a, b ) => a.frame - b.frame );
		if ( ! bound.length ) return;
		const frame = time * ( data.fps || 30 ) + 1e-6;
		const uuid = ( bound.findLast( marker => marker.frame <= frame ) || bound[ 0 ] ).camera;
		if ( ! uuid || uuid === this.camera?.uuid ) return;
		const camera = this.scene.getObjectByProperty( 'uuid', uuid );
		if ( ! camera?.isCamera ) return;
		if ( camera.isPerspectiveCamera && this.camera?.isPerspectiveCamera && camera.aspect !== this.camera.aspect ) {

			camera.aspect = this.camera.aspect;
			camera.updateProjectionMatrix();

		}
		this.setCamera( camera );

	}

	// --- Playback ------------------------------------------------------------

	start() {

		if ( this.playing ) return;
		this.playing = true;
		this.time = 0;
		if ( this.input ) this.bindInput();
		this.physics?.initialize();
		this.scripts.dispatch( 'start' );
		this.logic.start();
		if ( this.cameraOptions && ! this.controller ) this.setCameraController( this.camera, this.cameraOptions );
		for ( const system of [ ...this.systems ] ) system.start?.( this );

	}

	// Advance live playback by delta seconds.
	update( delta ) {

		if ( ! this.playing ) return;
		const previous = this.time;
		this.time += Math.max( 0, delta );
		const time = this.lastSeek = this.time;
		try {

			this.timeline.apply( timelineData( this.scene ), time );
			this.applyMarkerCamera( time );
			this.physics?.applyPose();
			this.simulation.advanceTo( time, 8 );
			this.scripts.dispatch( 'update', { time: time * 1000, delta: ( time - previous ) * 1000 } );
			this.logic.tick( time, time - previous, {
				pointer: this.pointerPosition( this.pointer ),
				camera: this.rayCamera(),
				gamepads: this.logic.usesGamepads && document.hasFocus() ? readGamepads() : undefined
			} );

		} catch ( error ) {

			console.error( error.message || error, error.stack || '' );

		}
		this.streams.tick( this.scene, target => parameterBinding( this.timeline.context, target ) );
		this.physics?.advanceTo( time, 8 );
		this.controller?.update( time - previous );
		for ( const system of [ ...this.systems ] ) system.update?.( this, time, time - previous );

	}

	// Evaluate the scene at an absolute time, for offline rendering and scrubbing.
	seek( time ) {

		this.physics?.initialize();
		this.physics?.rewindIfNeeded( time );
		this.timeline.apply( timelineData( this.scene ), time );
		this.applyMarkerCamera( time );
		this.physics?.applyPose();
		this.simulation.advanceTo( time );
		this.scripts.dispatch( 'update', { time: time * 1000, delta: Math.max( 0, time - this.lastSeek ) * 1000 } );
		this.logic.tick( time, Math.max( 0, time - this.lastSeek ) );
		this.lastSeek = this.time = time;
		this.streams.tick( this.scene, target => parameterBinding( this.timeline.context, target ) );
		this.physics?.advanceTo( time );
		for ( const system of [ ...this.systems ] ) system.seek?.( this, time );

	}

	stop() {

		if ( ! this.playing ) return;
		this.playing = false;
		this.unbindInput();
		this.controller?.dispose();
		this.controller = undefined;
		this.timeline.clear();
		try {

			for ( const system of [ ...this.systems ] ) system.stop?.( this );
			this.scripts.dispatch( 'stop' );

		} finally {

			this.simulation.reset();
			this.physics?.dispose();
			this.logic.stop();

		}

	}

	// --- Rendering -----------------------------------------------------------

	// Rig deformation, shader graphs and disabled objects apply only while
	// drawing. Wrap any draw call (a composer, a custom pass) in this.
	render( draw = () => this.renderer.render( this.scene, this.camera ) ) {

		const scene = this.scene;
		return withEnabledObjects( scene, () => withArmatureDeformation( THREE, scene, () =>
			this.renderer ? withShaderGraphs( this.renderer, scene, draw ) : draw() ) );

	}

	// Run callback with armature poses applied to bone transforms.
	withArmaturePose( callback ) {

		return withArmaturePose( THREE, this.scene, callback );

	}

	// --- Extension -----------------------------------------------------------

	// A system is { start?, update?( engine, time, delta ), seek?, stop?, dispose? }.
	use( system ) {

		this.systems.push( system );
		if ( this.playing ) system.start?.( this );
		return () => {

			const at = this.systems.indexOf( system );
			if ( at === - 1 ) return;
			this.systems.splice( at, 1 );
			system.dispose?.( this );

		};

	}

	// Attach a script to any object. script is { source } in the editor's script
	// format, or plain handlers { init?, start?, update?, stop?, keydown?, ... }.
	// init runs immediately and start runs if the engine is already playing.
	addScript( object, script ) {

		const detach = this.scripts.attach( object, script, { player: this.player, renderer: this.renderer, scene: this.scene, camera: this.camera } );
		const run = name => { for ( const [ event, handler ] of detach.handlers ) if ( event === name ) handler(); };
		run( 'init' );
		if ( this.playing ) run( 'start' );
		return () => {

			if ( this.playing ) run( 'stop' );
			detach();

		};

	}

	// Subscribe to a script lifecycle event: start, update, stop, keydown, ...
	on( name, handler ) {

		return this.scripts.on( name, handler );

	}

	// Camera controller scripts call this through `player`.
	setCameraController( object, options = {} ) {

		if ( object !== this.camera ) return;
		this.controller?.dispose();
		this.controller = undefined;
		if ( options.mode && options.mode !== 'none' && this.domElement ) {

			this.controller = createCameraController( this.camera, this.domElement, { target: this.cameraTarget, ...options } );

		}

	}

	getScene() { return this.scene; }

	getCamera() { return this.camera; }

	getRenderer() { return this.renderer; }

	setScriptParameters( uuid, index, parameters ) {

		this.scripts.setParameters( uuid, index, parameters );

	}

	getScriptParameter( uuid, index, name ) { return this.scripts.getParam( uuid, index, name ); }

	// Read a variable that a script shows with // @watch or // @graph.
	readScriptWatch( uuid, index, name ) { return this.scripts.readWatch( uuid, index, name ); }

	// Call the function behind a script's // @button.
	runScriptAction( uuid, index, name ) { return this.scripts.runAction( uuid, index, name ); }

	// --- Input ---------------------------------------------------------------

	bindInput( target = this.domElement?.ownerDocument ?? document ) {

		this.unbindInput();
		const controller = new AbortController();
		const options = { signal: controller.signal };
		const win = target.defaultView ?? window;
		target.addEventListener( 'keydown', event => this.keyDown( event ), options );
		target.addEventListener( 'keyup', event => this.keyUp( event ), options );
		target.addEventListener( 'pointerdown', event => this.pointerDown( event ), options );
		target.addEventListener( 'pointerup', event => this.pointerUp( event ), options );
		target.addEventListener( 'pointermove', event => this.pointerMove( event ), options );
		target.addEventListener( 'pointerout', event => {

			if ( ! event.relatedTarget || event.target === this.domElement ) this.pointer = undefined;

		}, options );
		target.addEventListener( 'pointercancel', () => {

			this.pointer = undefined;
			this.pressedButtons.clear();
			this.streams.publish( 'input.pointer', 0 );

		}, options );
		win.addEventListener( 'blur', () => this.releaseInput(), options );
		this.listeners = controller;

	}

	unbindInput() {

		this.listeners?.abort();
		this.listeners = null;
		this.releaseInput();

	}

	releaseInput() {

		this.pressedKeys.clear();
		this.pressedButtons.clear();
		this.pointer = undefined;
		this.logic?.releaseInput();

	}

	outsideScope( event ) {

		return ignoredInput( event ) || ( this.inputScope && ! this.inputScope.contains( event.target ) );

	}

	keyDown( event ) {

		if ( ignoredInput( event ) ) return;
		this.pressedKeys.add( event.code );
		this.streams.publish( 'input.key.' + event.code, 1 );
		this.streams.emit( 'keydown', { key: event.key, code: event.code, repeat: event.repeat } );
		this.scripts.dispatch( 'keydown', event );

	}

	keyUp( event ) {

		const wasPressed = this.pressedKeys.delete( event.code );
		if ( ignoredInput( event ) && ! wasPressed ) return;
		this.streams.publish( 'input.key.' + event.code, 0 );
		this.streams.emit( 'keyup', { key: event.key, code: event.code } );
		this.scripts.dispatch( 'keyup', event );

	}

	pointerDown( event ) {

		this.pointer = event;
		if ( this.outsideScope( event ) ) return;
		this.pressedButtons.add( event.button );
		this.streams.publish( 'input.pointer', 1 );
		this.streams.emit( 'pointerdown', this.logic.pointerDetail( event.button, this.pointerPosition( event ), this.rayCamera() ) );
		this.scripts.dispatch( 'pointerdown', event );

	}

	pointerUp( event ) {

		this.pointer = event.pointerType === 'touch' ? undefined : event;
		const wasPressed = this.pressedButtons.delete( event.button );
		if ( ! wasPressed && this.outsideScope( event ) ) return;
		this.streams.publish( 'input.pointer', 0 );
		this.streams.emit( 'pointerup', this.logic.pointerDetail( event.button, this.pointerPosition( event ), this.rayCamera() ) );
		this.scripts.dispatch( 'pointerup', event );

	}

	pointerMove( event ) {

		this.pointer = event;
		if ( this.outsideScope( event ) ) return;
		this.scripts.dispatch( 'pointermove', event );

	}

	// Normalized pointer position over the canvas, or undefined when off it.
	pointerPosition( event ) {

		const element = this.domElement;
		if ( ! event || ! element || ! this.pointerEnabled || ! this.logic.usesPointer || event.target !== element ) return;
		let rect = element.getBoundingClientRect();
		if ( ! rect.width || ! rect.height ) return;
		if ( this.pointerFrame ) rect = this.pointerFrame( rect );
		const u = ( event.clientX - rect.x ) / rect.width;
		const v = ( event.clientY - rect.y ) / rect.height;
		if ( u >= 0 && u <= 1 && v >= 0 && v <= 1 ) return { x: u, y: v, aspect: rect.width / rect.height, optics: ! this.renderer?.xr?.isPresenting };

	}

	rayCamera() {

		if ( ! this.logic.usesPointer || ! this.pointerEnabled ) return;
		return this.pointerCamera ? this.pointerCamera() : this.camera;

	}

	// --- Teardown ------------------------------------------------------------

	// The name before add-ons.
	get plugins() {

		return this.addons;

	}

	dispose() {

		this.stop();
		this.addons?.dispose();
		this.addons = null;
		for ( const system of [ ...this.systems ] ) system.dispose?.( this );
		this.systems.length = 0;
		this.timeline?.clear();
		this.simulation?.dispose();
		this.physics?.dispose();
		this.physics = undefined;
		this.logic?.stop();
		if ( this.scene ) {

			this.scene.traverse( releaseArmatureGeometry );
			releaseSceneGeometry( this.scene );
			this.nodeComponents.removeTree( this.scene );

		}
		this.scripts.clear();
		this.streams.getParam = this.streams.setParam = null;

	}

}
