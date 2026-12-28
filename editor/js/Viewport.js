import { addPhysicsGrab } from './physics/PhysicsGrab.js?v=physics';
import { isCurve } from './modeling/SculptTarget.js?v=midiparams';
import { ACTIVE_OUTLINE, SELECTED_OUTLINE, SelectionOutline, hasSelectionSurface, supportsSelectionOutline } from './Viewport.SelectionOutline.js?v=unified-sync';
import { createEditWorkspace } from './modeling/EditWorkspace.js?v=physics';
import { transformSnapStep } from './TransformSettings.js?v=physics';
import { ProportionalObjects, createProportionalCircle, showProportionalCircle } from './modeling/Proportional.js?v=pivots-1';
import { snapOptions } from './modeling/TransformGesture.js?v=physics';
import { writeSceneDepth } from './SceneHelpers.js';
import { StudioLight } from './StudioLight.js';
import { cleanView, usesSceneEffects, withViewportShading } from './ViewportShading.js?v=overlays';
import { isProjector } from '../../engine/assets/Projector.js';
import { withArmatureDeformation } from '../../engine/rigging/ArmatureDeformation.js';
import { hasSceneGeometryStack } from '../../engine/nodes/SceneGeometryNodes.js';
import { withArmaturePose } from '../../engine/rigging/ArmaturePose.js';
import * as THREE from 'three';
import { PMREMGenerator } from 'three/webgpu';

import { TransformControls } from 'three/addons/controls/TransformControls.js?v=transform-gizmos';

import { UIPanel } from './libs/ui.js';

import { EditorControls } from './EditorControls.js?v=trackpad-blender';

import { ViewportLabels } from './Viewport.Labels.js?v=unified-sync';
import { ViewportOrigins } from './Viewport.Origins.js?v=motion-paths';
import { MotionPaths } from './animation/MotionPaths.js?v=key-menu';
import { MotionCurves } from './animation/MotionCurves.js?v=physics';
import { ViewportControls } from './Viewport.Controls.js?v=physics';
import { FlyControls } from './FlyControls.js?v=midiparams';
import { hasRestriction, isVisible, withEnabledObjects, withViewportObjects } from '../../engine/scene/ObjectRestrictions.js';
import { ViewportInfo } from './Viewport.Info.js?v=studio-light';
import { ViewportSidebar } from './Viewport.Sidebar.js?v=physics';

import { ViewHelper } from './Viewport.ViewHelper.js?v=viewport-tools';
import { XR } from './Viewport.XR.js';

import { SetPositionCommand } from './commands/SetPositionCommand.js';
import { SetRotationCommand } from './commands/SetRotationCommand.js';
import { SetScaleCommand } from './commands/SetScaleCommand.js';
import { MultiCmdsCommand } from './commands/MultiCmdsCommand.js?v=midiparams';

import { ColorEnvironment } from 'three/addons/environments/ColorEnvironment.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ViewportPathtracer } from './Viewport.Pathtracer.js?v=unified-sync';
import { ViewportAccumulation } from './Viewport.Accumulation.js';
import { SplatHost } from '../../engine/assets/SplatHost.js';
import { ViewportTools } from './modeling/ViewportTools.js?v=physics';
import { boneVisibleInCollections } from '../../engine/rigging/BoneCollections.js';
import { ProjectorCoverageOverlay } from './modeling/ProjectorCoverageOverlay.js?v=physics';
import { ViewLayout } from './modeling/ViewLayout.js?v=movie-camera';
import { solvedCameraAspect } from '../../engine/modeling/LightView.js';
import { CameraLensRenderer } from '../../engine/modeling/CameraLensRenderer.js';
import { resolveUVWarp } from '../../engine/modeling/UVWarp.js';
import { activeCameraLens } from '../../engine/modeling/CameraLens.js';
import { ModelViewport } from './modeling/ModelViewport.js?v=physics';
import { PostProcessingHost } from '../../engine/render/PostProcessing.js';
import { activeCompositorGraph } from '../../engine/nodes/CompositorNodes.js';
import { CompositorRuntime } from '../../engine/nodes/CompositorRuntime.js';
import { beginShaderGraphFrame, shaderGraphsAnimate, withShaderGraphs } from '../../engine/nodes/ShaderGraphRuntime.js';
import { groundOffset } from './modeling/GroundPlacement.js?v=armature-curves';

function Viewport( editor ) {

	const selector = editor.selector;
	const signals = editor.signals;

	const container = new UIPanel();
	container.setId( 'viewport' );
	container.setPosition( 'absolute' );

	const header = document.createElement( 'div' );
	header.className = 'viewport-header';
	// Use the available viewport width, including when side panels are resized.
	new ResizeObserver( ( [ entry ] ) => {

		header.classList.toggle( 'narrow', entry.contentRect.width < 760 );

	} ).observe( header );
	const toolbarRow = document.createElement( 'div' );
	toolbarRow.className = 'viewport-toolbar-row';
	toolbarRow.append( new ViewportControls( editor ).dom );
	header.append( toolbarRow );
	container.dom.append( header );
	editor.viewportToolbar = toolbarRow;
	container.add( new ViewportInfo( editor ) );

	// Shown when the GPU drops the WebGL context so the viewport
	// never fails silently with a dark screen.

	const contextNotice = document.createElement( 'div' );
	contextNotice.className = 'viewport-context-notice';
	contextNotice.hidden = true;
	const contextText = document.createElement( 'span' );
	contextText.textContent = 'Graphics context lost.';
	contextNotice.appendChild( contextText );
	const contextReload = document.createElement( 'button' );
	contextReload.type = 'button';
	contextReload.className = 'Button';
	contextReload.textContent = 'Restore';
	contextReload.addEventListener( 'click', () => signals.rendererReset.dispatch() );
	contextNotice.appendChild( contextReload );
	container.dom.appendChild( contextNotice );

	//

	let renderer = null;
	const layout = editor.viewLayout = new ViewLayout( editor, container.dom );
	const coverage = new ProjectorCoverageOverlay( editor, container.dom );
	// Route shortcuts and pointer tools to the Director area under the mouse
	// before the modeling and transform controls process the event.
	for ( const type of [ 'pointerdown', 'pointermove', 'wheel' ] ) container.dom.addEventListener( type, event => {

		if ( ! editor.viewportSplit || event.target !== renderer?.domElement || editor.modeling.drag ||
			editor.modeling.gesture || editor.modalTransform?.active || editor.viewTools.pointer || ( type === 'pointermove' && event.buttons ) ) return;
		const frame = layout.at( event.clientX, event.clientY );
		if ( frame?.director && frame.key !== layout.activeKey ) {

			layout.activeKey = frame.key;
			render();

		}

	}, true );
	container.dom.addEventListener( 'pointerdown', event => startGizmoDrag( event,
		editor.modeling.editMode || editor.modeling.selectionTool !== 'select' ), true );
	editor.motionCurves = new MotionCurves( editor, container.dom, render );
	const labels = new ViewportLabels( editor, container.dom );
	signals.viewportLabelsChanged.add( render );
	signals.viewportOverlaysChanged.add( render );
	signals.selectionAppearanceChanged.add( render );
	signals.cursorChanged.add( render );
	// Before the modeling tools, which take a press to select with.
	addPhysicsGrab( editor, container.dom, { overGizmo: () => transformControls.enabled && gizmoAllowed() && transformControls.axis !== null, render } );
	editor.modeling = new ModelViewport( editor, container.dom, render );
	signals.viewportVisibilityChanged.add( () => { initPT(); updateHelperVisibility(); syncTransformTarget(); render(); } );
	signals.timelineFrameChanged.add( () => { initPT(); render(); } );
	signals.compositorPreviewChanged.add( () => { initPT(); render(); } );
	editor.viewTools = new ViewportTools( editor, container.dom, layout, render );
	editor.editWorkspace = createEditWorkspace( editor );
	editor.viewportSidebar = new ViewportSidebar( editor, container.dom, header, layout, render );
	const splatHost = new SplatHost();
	let secondarySplats = null;
	const compositorSource = path => editor.sourceFiles.get( path )?.file;
	const postHost = new PostProcessingHost( compositorSource, () => queueSplatRender() );
	const cameraLens = new CameraLensRenderer();
	let sourceCompositor;
	let splatRenderQueued = false;
	const queueSplatRender = () => {

		if ( splatRenderQueued ) return;
		splatRenderQueued = true;
		requestAnimationFrame( () => {

			splatRenderQueued = false;
			accumulation?.reset();
			if ( editor.viewportShading !== 'realistic' || editor.viewportSplit || editor.viewportSource ) render();

		} );

	};

	signals.assetsChanged.add( queueSplatRender );
	let contextRetries = 0;
	let pmremGenerator = null;
	let environmentTarget = null;
	const studioLight = new StudioLight();
	let pathtracer = null;
	let accumulation = null;
	let helperAppearance = { cameraHelpers: true, lightHelpers: true, skeletonHelpers: true };

	function updateHelperVisibility() {

		for ( const id in editor.helpers ) {

			const helper = editor.helpers[ id ];
			const object = editor.scene.getObjectById( Number( id ) );
			if ( ! object ) continue;
			const enabled = helper.type === 'CameraHelper' ? helperAppearance.cameraHelpers : helper.isSkeletonHelper ? helperAppearance.skeletonHelpers : helperAppearance.lightHelpers;
			helper.visible = enabled && isVisible( object ) && boneVisibleInCollections( object );

		}

	}

	let camera = editor.camera;
	const scene = editor.scene;
	const sceneHelpers = editor.sceneHelpers;

	// helpers

	const GRID_COLORS_LIGHT = [ 0x999999, 0x777777 ];
	const GRID_COLORS_DARK = [ 0x555555, 0x888888 ];

	const grid = new THREE.Group();

	const grid1 = new THREE.GridHelper( 30, 30 );
	grid1.material.color.setHex( GRID_COLORS_LIGHT[ 0 ] );
	grid1.material.vertexColors = false;
	grid.add( grid1 );

	const grid2 = new THREE.GridHelper( 30, 6 );
	grid2.material.color.setHex( GRID_COLORS_LIGHT[ 1 ] );
	grid2.material.vertexColors = false;
	grid.add( grid2 );
	grid.scale.setScalar( editor.config.getKey( 'settings/gridStep' ) );
	grid.visible = editor.config.getKey( 'settings/gridVisible' );

	// World X and Z axis lines on the ground plane, drawn over the floor grid and
	// shown per axis from the Viewport Overlays menu, independently of the grid.
	const axes = new THREE.Group();
	for ( const [ key, color, end ] of [ [ 'X', 0xff3352, [ 1, 0, 0 ] ], [ 'Z', 0x2890ff, [ 0, 0, 1 ] ] ] ) {

		const geometry = new THREE.BufferGeometry().setFromPoints( [ new THREE.Vector3( ...end ).multiplyScalar( - 15 ), new THREE.Vector3( ...end ).multiplyScalar( 15 ) ] );
		const line = new THREE.Line( geometry, new THREE.LineBasicMaterial( { color } ) );
		line.name = 'axis' + key;
		axes.add( line );

	}
	function updateAxes() {

		axes.scale.setScalar( editor.config.getKey( 'settings/gridStep' ) );
		for ( const line of axes.children ) line.visible = editor.config.getKey( 'settings/overlayA' + line.name.slice( 1 ) ) !== false;

	}
	updateAxes();
	signals.viewportOverlaysChanged.add( updateAxes, null, 1 );

	const viewHelper = new ViewHelper( camera, container, ( dx, dy ) => controls.rotate( new THREE.Vector3( dx, dy, 0 ) ) );
	const viewHelperPanel = viewHelper.panel ?? container.dom.querySelector( '#viewHelper' );

	//

	const box = new THREE.Box3();

	let selectionOutline = new SelectionOutline();
	const selectionBox = new THREE.Box3Helper( box, SELECTED_OUTLINE );
	const activeSelectionBox = new THREE.Box3Helper( new THREE.Box3(), ACTIVE_OUTLINE );
	for ( const helper of [ selectionBox, activeSelectionBox ] ) {

		helper.material.depthTest = false;
		helper.material.toneMapped = false;
		helper.material.transparent = true;
		helper.visible = false;
		sceneHelpers.add( helper );

	}

	let objectStatesOnDown = [];

	const transformControls = new TransformControls( camera );
	const model = editor.modeling;
	const armature = editor.viewTools.armature;
	sceneHelpers.add( model.proxy );
	const origins = new ViewportOrigins( editor, sceneHelpers );
	const motionPaths = new MotionPaths( editor, sceneHelpers );
	let gizmoDrag, cancelGizmoDrag = false, held = null;
	const proportional = new ProportionalObjects( editor );
	let proportionalCircle;
	const gizmoAllowed = () => editor.config.getKey( 'settings/showTransformGizmo' ) !== false &&
		! cleanView( editor ) && ! editor.viewTools.mode && ! editor.modalTransform.active &&
		! editor.flyControls?.active && ! editor.editWorkspace.exclusive && ! model.gesture?.modal && ! model.pen && ! model.knife && ! model.sculptsUnderPointer;

	function syncTransformTarget() {

		if ( transformControls.dragging ) return;
		const selected = selector.selection;
		const available = selected.length > 0 && selected.every( object => object !== scene && object !== camera &&
			isVisible( object ) && ! hasRestriction( object, 'locked' ) );
		const candidate = armature.editing ? ( armature.canTransform ? armature.proxy : null ) :
			armature.mode && ! armature.selectedBones.length ? null :
			model.editMode ? ( model.canEdit() && model.indices.length && ! model.adding && ! model.brush && ! model.drag ? model.proxy : null ) :
			available ? ( selector.usesGroupPivot() ? selector.group : selected[ 0 ] ) : null;
		if ( candidate && transformControls.object !== candidate ) transformControls.attach( candidate );
		else if ( ! candidate && transformControls.object ) transformControls.detach();
		transformControls.enabled = Boolean( candidate ) && gizmoAllowed();
		transformControls.getHelper().visible = transformControls.enabled;
		// Object Mode has no per-axis Gimbal or Normal gizmo; both follow the object, as Local does.
		transformControls.setSpace( model.object || [ 'local', 'gimbal', 'normal' ].includes( editor.config.getKey( 'settings/transformOrientation' ) ) ? 'local' : 'world' );
		setControlSnap( false );

	}

	model.onSelectionChange = syncTransformTarget;
	const controlPointer = ( event, rect ) => ( {
		x: 2 * ( event.clientX - rect.left ) / rect.width - 1,
		y: 1 - 2 * ( event.clientY - rect.top ) / rect.height,
		button: event.button
	} );
	function startGizmoDrag( event, precise ) {

		if ( event.button !== 0 || event.altKey || event.metaKey || event.shiftKey && ! event.ctrlKey || event.target !== renderer?.domElement ||
			gizmoDrag || ! gizmoAllowed() || ! transformControls.enabled || model.drag ) return false;
		const frame = layout.navigation;
		if ( ! frame || layout.at( event.clientX, event.clientY ) !== frame ) return false;
		const rect = layout.clientRect( frame );
		const pointer = controlPointer( event, rect );
		const hit = transformControls.pickHandle( pointer, precise );
		if ( ! hit ) return false;
		transformControls.mode = hit.mode;
		transformControls.axis = hit.axis;
		model.lastPointer = event;
		setControlSnap( event.ctrlKey, event.shiftKey );
		transformControls.pointerDown( pointer );
		if ( ! transformControls.dragging ) return false;
		gizmoDrag = { id: event.pointerId, target: event.target, rect };
		event.target.setPointerCapture( event.pointerId );
		event.preventDefault();
		event.stopImmediatePropagation();
		return true;

	}
	model.gizmoUnderPointer = event => startGizmoDrag( event, false );
	function endGizmoDrag( cancel ) {

		if ( ! gizmoDrag ) return;
		const { target, id } = gizmoDrag;
		gizmoDrag = null;
		cancelGizmoDrag = cancel;
		transformControls.pointerUp( null );
		cancelGizmoDrag = false;
		if ( target.hasPointerCapture( id ) ) target.releasePointerCapture( id );
		syncTransformTarget();
		render();

	}
	model.cancelGizmo = () => endGizmoDrag( true );
	container.dom.addEventListener( 'pointermove', event => {

		if ( gizmoDrag?.id === event.pointerId ) {

			model.lastPointer = event;
			transformControls.pointerMove( controlPointer( event, gizmoDrag.rect ) );
			event.stopImmediatePropagation();
			return;

		}
		const frame = layout.navigation;
		if ( ! transformControls.enabled || ! gizmoAllowed() || event.buttons || event.target !== renderer?.domElement ||
			! frame || layout.at( event.clientX, event.clientY ) !== frame ) transformControls.axis = null;
		else transformControls.pointerHover( controlPointer( event, layout.clientRect( frame ) ) );

	}, true );
	for ( const type of [ 'pointerup', 'pointercancel', 'lostpointercapture' ] ) container.dom.addEventListener( type, event => {

		if ( gizmoDrag?.id !== event.pointerId || type === 'pointerup' && event.button !== 0 ) return;
		// A quick release can lose pointer capture before its pointerup arrives. Keep the move the
		// user already sees; only Escape or an explicit cancel puts the object back, as in Blender.
		endGizmoDrag( false );
		event.stopImmediatePropagation();

	}, true );
	window.addEventListener( 'keydown', event => {

		if ( event.key !== 'Escape' || ! gizmoDrag ) return;
		endGizmoDrag( true );
		event.preventDefault();
		event.stopImmediatePropagation();

	}, true );
	window.addEventListener( 'blur', () => endGizmoDrag( true ) );
	transformControls.setSize( editor.config.getKey( 'settings/transformGizmoSize' ) );
	signals.transformGizmoSizeChanged.add( () => {

		transformControls.setSize( editor.config.getKey( 'settings/transformGizmoSize' ) );
		render();

	} );
	let translationSnap = null;
	let snapHeld = false, groundHeld = false;
	// Ctrl snaps to the grid; Ctrl+Shift drops the lowest point onto the ground plane (y = 0) instead.
	function setControlSnap( held, ground = false ) {

		snapHeld = held && ( !! model.object || ! ground );
		groundHeld = ! model.object && held && ground;
		const step = transformSnapStep( editor.config, snapHeld ) ?? translationSnap;
		const options = snapOptions( editor.config );
		transformControls.setTranslationSnap( model.object || groundHeld || ! options.affect.has( 'translate' ) ? null : step );
		transformControls.setRotationSnap( step && ! groundHeld ? ( ground ? options.fineAngle : options.angle ) : null );
		transformControls.setScaleSnap( step && ! groundHeld ? 0.1 : null );

	}

	setControlSnap( false );
	signals.transformSettingsChanged.add( key => {

		grid.scale.setScalar( editor.config.getKey( 'settings/gridStep' ) );
		updateAxes();
		setControlSnap( false );
		if ( ! transformControls.dragging ) syncTransformTarget();
		if ( key !== 'transformPivot' || model.object ) render();

	} );

	const groundDelta = new THREE.Vector3();
	function dropToGround() {

		const object = transformControls.object;
		if ( ! groundHeld || ! object || transformControls.mode !== 'translate' ) return;
		groundDelta.set( 0, groundOffset( scene, object === selector.group ? selector.selection : [ object ] ), 0 );
		if ( object.parent ) {

			object.parent.updateWorldMatrix( true, false );
			const world = object.getWorldPosition( new THREE.Vector3() ).add( groundDelta );
			object.position.copy( object.parent.worldToLocal( world ) );

		} else object.position.add( groundDelta );
		object.updateMatrixWorld( true );

	}

	// Track modifiers from the window so Ctrl works even when pressed mid-drag, without pointer movement, or outside the viewport.
	const updateSnap = event => { if ( transformControls.dragging ) setControlSnap( event.ctrlKey, event.shiftKey ); };
	container.dom.addEventListener( 'pointerdown', event => {

		if ( event.button === 0 || event.ctrlKey ) setControlSnap( event.ctrlKey, event.shiftKey );

	}, true );
	window.addEventListener( 'pointermove', updateSnap, true );
	window.addEventListener( 'keydown', updateSnap, true );
	window.addEventListener( 'keyup', updateSnap, true );
	window.addEventListener( 'blur', () => setControlSnap( false ) );
	container.dom.addEventListener( 'pointercancel', () => setControlSnap( false ), true );
	container.dom.addEventListener( 'contextmenu', event => {

		if ( ! transformControls.dragging ) return;
		event.preventDefault();
		event.stopPropagation();

	}, true );
	transformControls.addEventListener( 'axis-changed', function () {

		if ( editor.viewportShading !== 'realistic' || editor.viewportSplit || editor.viewportSource ) render();

	} );
	transformControls.addEventListener( 'objectChange', function () {

		if ( transformControls.object === model.proxy ) model.updateTransform( transformControls.axis );
		else if ( transformControls.object === armature.proxy ) {

			armature.update();
			render();

		}
		else {

			dropToGround();
			signals.objectChanged.dispatch( transformControls.object );
			if ( proportional.reference ) {

				proportional.update( transformControls.mode, layout.navigation?.camera );
				for ( const state of proportional.states ) signals.objectChanged.dispatch( state.object );

			}

		}

	} );
	transformControls.addEventListener( 'mouseDown', function () {

		const object = transformControls.object;
		if ( object === armature.proxy ) {

			if ( armature.begin() ) controls.enabled = false;
			return;

		}
		if ( object === model.proxy ) {

			if ( model.beginTransform( transformControls.mode ) ) controls.enabled = false;
			return;

		}
		const objects = ( object === selector.group ) ? selector.selection : [ object ];
		proportional.begin( objects, object );

		objectStatesOnDown = objects.map( ( object ) => ( {
			object: object,
			position: object.position.clone(),
			rotation: object.rotation.clone(),
			scale: object.scale.clone()
		} ) );

		// While the timeline plays, the objects stay in hand and Auto Key records the motion.
		held = editor.timeline?.hold?.( () => ( { mode: transformControls.mode, objects, near: proportional.states.map( state => state.object ), spread: object === selector.group } ) );
		controls.enabled = false;

	} );
	transformControls.addEventListener( 'mouseUp', function () {

		setControlSnap( false );
		if ( transformControls.object === armature.proxy ) {

			armature.finish( ! cancelGizmoDrag );
			controls.enabled = true;
			return;

		}
		if ( transformControls.object === model.proxy ) {

			model.finishTransform( ! cancelGizmoDrag );
			controls.enabled = true;
			return;

		}
		const recorded = ! cancelGizmoDrag && held?.end( true );
		if ( recorded ) proportional.end();
		else if ( transformControls.object !== undefined ) {

			const commands = [];

			for ( let i = 0; i < objectStatesOnDown.length; i ++ ) {

				const state = objectStatesOnDown[ i ];
				const object = state.object;

				if ( cancelGizmoDrag ) {

					object.position.copy( state.position );
					object.rotation.copy( state.rotation );
					object.scale.copy( state.scale );
					object.updateMatrixWorld( true );
					signals.objectChanged.dispatch( object );
					continue;

				}
				if ( ! state.position.equals( object.position ) ) {

					commands.push( new SetPositionCommand( editor, object, object.position, state.position ) );

				}

				if ( ! state.rotation.equals( object.rotation ) ) {

					commands.push( new SetRotationCommand( editor, object, object.rotation, state.rotation ) );

				}

				if ( ! state.scale.equals( object.scale ) ) {

					commands.push( new SetScaleCommand( editor, object, object.scale, state.scale ) );

				}

			}

			commands.push( ...proportional.finish( ! cancelGizmoDrag, ( key, object, value, old ) =>
				new { position: SetPositionCommand, rotation: SetRotationCommand, scale: SetScaleCommand }[ key ]( editor, object, value, old ) ) );
			if ( commands.length === 1 ) {

				editor.execute( commands[ 0 ] );

			} else if ( commands.length > 1 ) {

				editor.execute( new MultiCmdsCommand( editor, commands ) );

			}

		}
		if ( cancelGizmoDrag ) held?.end( false );
		held = null;

		controls.enabled = true;

	} );

	sceneHelpers.add( transformControls.getHelper() );
	// The proportional size circle follows a gizmo drag.
	signals.sceneRendered.add( () => {

		proportionalCircle ||= createProportionalCircle( container.dom );
		const object = transformControls.object;
		const active = transformControls.dragging && object && ( proportional.reference || object === model.proxy );
		showProportionalCircle( proportionalCircle, editor, layout.navigation, active ? object.getWorldPosition( new THREE.Vector3() ) : null );

	} );

	//

	const xr = new XR( editor, transformControls ); // eslint-disable-line no-unused-vars

	// events

	function updateAspectRatio() {

		const width = container.dom.offsetWidth, height = container.dom.offsetHeight;
		if ( ! width || ! height ) return;
		const areas = layout.areas( width, height );
		for ( const uuid in editor.cameras ) {

			const camera = editor.cameras[ uuid ];

			const left = camera === editor.camera || editor.viewportSplit && camera === editor.directorPaneCamera && camera !== editor.viewportCamera;
			const area = left ? areas[ 0 ] : areas.at( -1 );
			const aspect = Math.max( 1, area.width ) / Math.max( 1, area.height );

			if ( camera.isPerspectiveCamera ) {

				camera.aspect = solvedCameraAspect( camera ) ?? aspect;

			} else {

				const frustumHeight = camera.top - camera.bottom;

				camera.left = - frustumHeight * aspect / 2;
				camera.right = frustumHeight * aspect / 2;

			}

			camera.updateProjectionMatrix();

			const cameraHelper = editor.helpers[ camera.id ];
			if ( cameraHelper ) cameraHelper.update();

		}

	}

	const onDownPosition = new THREE.Vector2();
	const onUpPosition = new THREE.Vector2();
	const onDoubleClickPosition = new THREE.Vector2();

	let downView;

	function pointerPosition( view, x, y ) {

		const rect = layout.clientRect( view );
		return [ ( x - rect.left ) / rect.width, ( y - rect.top ) / rect.height ];

	}

	function handleClick( view, x, y, shift ) {

		if ( ! downView || view?.key !== downView.key ) return;
		onUpPosition.fromArray( pointerPosition( view, x, y ) );
		if ( onDownPosition.distanceTo( onUpPosition ) !== 0 ) return;
		selectAt( view, x, y, shift );

	}

	function selectAt( view, x, y, shift ) {

		if ( armature.editing ) {

			armature.selectHit( armature.pickRest( layout.clientRect( view ), view.camera, x, y ), shift );
			render();
			return;

		}
		const pointer = new THREE.Vector2().fromArray( pointerPosition( view, x, y ) );
		const intersects = selector.getPointerIntersects( pointer, view.camera, view );
		if ( armature.mode === 'pose' ) {

			const bone = intersects.map( hit => hit.object.userData.object || hit.object ).find( object =>
				object.userData.armatureBone && armature.rig.getObjectById( object.id ) && armature.selectable( object ) );
			armature.selectHit( bone ? { bone, part: 'body' } : null, shift );
			render();
			return;

		}
		signals.intersectionsDetected.dispatch( intersects, shift );
		render();

	}
	model.selectAt = selectAt;

	function onMouseDown( event ) {

		if ( event.button !== 0 || event.target !== renderer?.domElement || controls.navigationGesture( event ) ) return;
		downView = layout.at( event.clientX, event.clientY );
		if ( ! downView ) return;
		onDownPosition.fromArray( pointerPosition( downView, event.clientX, event.clientY ) );
		document.addEventListener( 'mouseup', onMouseUp, { once: true } );

	}

	function onMouseUp( event ) {

		handleClick( layout.at( event.clientX, event.clientY ), event.clientX, event.clientY, event.shiftKey );

	}

	function onTouchStart( event ) {

		const touch = event.changedTouches[ 0 ];
		downView = layout.at( touch.clientX, touch.clientY );
		if ( ! downView ) return;
		onDownPosition.fromArray( pointerPosition( downView, touch.clientX, touch.clientY ) );
		document.addEventListener( 'touchend', onTouchEnd, { once: true } );

	}

	function onTouchEnd( event ) {

		const touch = event.changedTouches[ 0 ];
		handleClick( layout.at( touch.clientX, touch.clientY ), touch.clientX, touch.clientY, event.shiftKey );

	}

	function onDoubleClick( event ) {

		const view = layout.at( event.clientX, event.clientY );
		if ( ! view ) return;
		onDoubleClickPosition.fromArray( pointerPosition( view, event.clientX, event.clientY ) );
		const intersects = selector.getPointerIntersects( onDoubleClickPosition, view.camera, view );
		if ( intersects.length ) {

			const object = intersects[ 0 ].object.userData.object || intersects[ 0 ].object;
			editor.select( object );
			signals.objectFocused.dispatch( object );

		}

	}

	container.dom.addEventListener( 'mousedown', onMouseDown );
	container.dom.addEventListener( 'touchstart', onTouchStart, { passive: false } );
	container.dom.addEventListener( 'dblclick', onDoubleClick );

	// controls need to be added *after* main logic,
	// otherwise controls.enabled doesn't work.

	const controls = new EditorControls( camera );
	controls.navigationMode = () => editor.config.getKey( 'settings/mouseNavigation' ) || 'blender';
	controls.emptySpaceDrag = () => editor.config.getKey( 'settings/emptySpaceDrag' ) || 'select';
	controls.zoomRate = () => editor.config.getKey( 'settings/zoomSpeed' ) || 1;
	controls.canNavigate = () => !! layout.navigation && ! hasRestriction( layout.navigation.camera, 'locked' );
	controls.canStartNavigation = event => ! editor.editWorkspace.exclusive && ! model.drag && ! editor.viewTools.pointer &&
		( event.pointerType === 'touch' || controls.navigationGesture( event ) || ! ( model.editMode || model.isSculpting || editor.viewTools.mode ) );
	controls.emulateThreeButton = () => editor.config.getKey( 'settings/emulateThreeButtonMouse' );
	controls.onEmulatedClick = event => model.altClick( event );
	controls.addEventListener( 'change', function () {

		const frame = layout.navigation;
		const active = frame?.camera || editor.camera;
		if ( frame && ! frame.director ) signals.objectChanged.dispatch( active );
		signals.cameraChanged.dispatch( active );
		signals.refreshSidebarObject3D.dispatch( active );

	} );
	for ( const type of [ 'pointerdown', 'wheel' ] ) container.dom.addEventListener( type, event => {

		if ( event.target === renderer?.domElement && layout.at( event.clientX, event.clientY ) !== layout.navigation ) event.stopImmediatePropagation();

	}, true );
	viewHelper.center = controls.center;

	editor.controls = controls;
	editor.flyControls = new FlyControls( editor, container.dom );

	// signals

	signals.editorCleared.add( function () {

		controls.getCenter( editor.camera ).set( 0, 0, 0 );
		if ( pathtracer ) pathtracer.reset();

		initPT();

		signals.sceneEnvironmentChanged.dispatch( editor.environmentType );

	} );

	signals.transformModeChanged.add( function ( mode ) {

		endGizmoDrag( true );
		editor.transformGizmoMode = mode;
		transformControls.combined = mode === 'combined';
		transformControls.setMode( transformControls.combined ? 'translate' : mode );

		render();

	} );

	signals.snapChanged.add( function ( dist ) {

		translationSnap = dist;
		setControlSnap( false );

	} );

	signals.spaceChanged.add( function ( space ) {

		transformControls.setSpace( space );

		render();

	} );

	signals.rendererUpdated.add( function () {

		scene.traverse( function ( child ) {

			if ( child.material !== undefined ) {

				child.material.needsUpdate = true;

			}

		} );

		render();

	} );

	function updateTheme() {

		const dark = document.documentElement.dataset.theme === 'dark';
		const background = getComputedStyle( document.documentElement ).getPropertyValue( '--theme-background' ).trim();
		const translucent = /^#[\da-f]{8}$/i.test( background ) && parseInt( background.slice( 7 ), 16 ) < 255;
		const changed = document.body.classList.contains( 'translucent-panels' ) !== translucent;
		document.body.classList.toggle( 'translucent-panels', translucent );
		const value = getComputedStyle( document.documentElement ).getPropertyValue( '--theme-viewport' ).trim();
		const fallback = dark ? 0x333333 : 0xaaaaaa;
		// Renderer clear colors are opaque; blend a translucent theme color over the default viewport.
		if ( /^#[\da-f]{8}$/i.test( value ) ) {

			const color = new THREE.Color( value.slice( 0, 7 ) );
			const base = new THREE.Color( fallback );
			base.lerp( color, parseInt( value.slice( 7 ), 16 ) / 255 );
			renderer.setClearColor( base );

		} else {

			renderer.setClearColor( value || fallback );

		}
		renderer.getClearColor( editor.viewportColor );
		updateGridColors( grid1, grid2, dark ? GRID_COLORS_DARK : GRID_COLORS_LIGHT );
		return changed;

	}

	signals.themePreviewChanged.add( function () {

		if ( renderer === null ) return;
		if ( updateTheme() ) signals.windowResize.dispatch();
		render();

	} );

	signals.themeChanged.add( function () {

		if ( renderer === null ) return;
		if ( updateTheme() ) signals.windowResize.dispatch();
		render();

	} );

	signals.rendererCreated.add( function ( newRenderer ) {

		endGizmoDrag( true );
		const environment = scene.environment;
		selectionOutline.dispose();
		selectionOutline = new SelectionOutline();
		if ( renderer !== null ) {

			renderer.setAnimationLoop( null );
			postHost.dispose();
			cameraLens.dispose();
			sourceCompositor?.dispose();
			sourceCompositor = null;
			environmentTarget?.dispose();
			environmentTarget = null;
			studioLight.dispose();

			try {

				pmremGenerator.dispose();

			} catch ( e ) {

				console.warn( 'PMREMGenerator dispose error:', e );

			}

			pathtracer?.dispose();
			accumulation?.dispose();
			accumulation = null;
			renderer.dispose();

			container.dom.removeChild( renderer.domElement );

		}

		controls.connect( newRenderer.domElement );

		contextNotice.hidden = true;
		renderer = newRenderer;
		editor.renderer = newRenderer;

		renderer.setAnimationLoop( animate );
		updateTheme();

		renderer.setPixelRatio( window.devicePixelRatio );
		renderer.setSize( container.dom.offsetWidth, container.dom.offsetHeight );

		if ( renderer.isWebGLRenderer ) {

			pmremGenerator = new THREE.PMREMGenerator( renderer );
			pmremGenerator.compileEquirectangularShader();

			pathtracer = new ViewportPathtracer( renderer );

		} else {

			pmremGenerator = new PMREMGenerator( renderer );

			pathtracer = null;

		}

		container.dom.appendChild( renderer.domElement );

		if ( renderer.isWebGLRenderer ) {

			const lostRenderer = renderer;
			renderer.domElement.addEventListener( 'webglcontextlost', function ( event ) {

				event.preventDefault();
				console.warn( 'Viewport: WebGL context lost.' );
				contextNotice.hidden = false;
				// Recreate the renderer automatically (limited, so a failing GPU cannot loop).
				if ( contextRetries ++ < 3 ) setTimeout( () => { if ( renderer === lostRenderer ) signals.rendererReset.dispatch(); }, 300 );

			} );
			renderer.domElement.addEventListener( 'webglcontextrestored', function () {

				contextNotice.hidden = true;
				contextRetries = 0;
				render();

			} );

		}

		signals.sceneEnvironmentChanged.dispatch( editor.environmentType, environment );

		render();

	} );

	signals.rendererDetectKTX2Support.add( function ( ktx2Loader ) {

		ktx2Loader.detectSupport( renderer );

	} );

	signals.sceneGraphChanged.add( function () {

		updateHelperVisibility();
		initPT();
		render();

	} );

	signals.cameraChanged.add( function () {

		if ( pathtracer ) pathtracer.reset();
		accumulation?.reset();
		if ( model.object && model.indices.length && ! model.gesture && ! model.drag &&
			editor.config.getKey( 'settings/transformOrientation' ) === 'view' ) model.updateProxy();
		render();

	} );

	signals.objectSelected.add( function ( object ) {

		endGizmoDrag( true );
		selectionBox.visible = false;
		transformControls.detach();

		if ( selector.selection.length > 1 ) {

			selector.getSelectionBox( box );

			selectionBox.visible = selector.selection.some( isVisible );

		} else if ( object !== null && object !== scene && object !== camera ) {

			box.setFromObject( object, true );

			if ( box.isEmpty() === false && isVisible( object ) ) {

				selectionBox.visible = true;

			}


		}

		syncTransformTarget();
		render();

	} );

	signals.objectFocused.add( function ( object ) {

		if ( ! layout.navigation ) return;
		controls.focus( object );

	} );

	signals.geometryChanged.add( function ( object ) {

		if ( object !== undefined ) {

			box.setFromObject( object, true );

		}

		initPT();
		render();

	} );

	signals.objectChanged.add( function ( object ) {

		const selected = selector.selection;
		if ( ! model.object ) syncTransformTarget();
		selectionBox.visible = selected.some( item => item !== scene && item !== camera && isVisible( item ) ) && ! selectionBox.box.isEmpty();
		updateHelperVisibility();

		if ( editor.selected === object ) {

			box.setFromObject( object, true );

		} else if ( selector.selection.length > 1 && ( object === selector.group || selector.selection.indexOf( object ) !== - 1 ) ) {

			selector.getSelectionBox( box );

		}

		if ( object.isPerspectiveCamera || object.isOrthographicCamera ) {

			object.updateProjectionMatrix();

		}

		const helper = editor.helpers[ object.id ];

		if ( helper !== undefined && helper.isSkeletonHelper !== true ) {

			helper.update();

		}

		// update light helper when light target is changed

		for ( const id in editor.helpers ) {

			const helper = editor.helpers[ id ];

			if ( helper.light && helper.light.target === object ) {

				helper.update();

			}

		}

		initPT();
		render();

	} );

	signals.objectRemoved.add( function ( object ) {

		controls.enabled = true; // see #14180

		if ( object === transformControls.object ) {

			transformControls.detach();

		}

	} );

	signals.materialChanged.add( function () {

		if ( ! signals.sceneGraphChanged.active ) return;
		updatePTMaterials();
		render();

	} );

	// background

	signals.sceneBackgroundChanged.add( function ( backgroundType, backgroundColor, backgroundTexture, backgroundEquirectangularTexture, backgroundColorSpace, backgroundBlurriness, backgroundIntensity, backgroundRotation ) {

		editor.backgroundType = backgroundType;

		scene.background = null;

		switch ( backgroundType ) {

			case 'Color':

				scene.background = new THREE.Color( backgroundColor );

				break;

			case 'Texture':

				if ( backgroundTexture ) {

					backgroundTexture.colorSpace = backgroundColorSpace;
					backgroundTexture.needsUpdate = true;

					scene.background = backgroundTexture;

				}

				break;

			case 'Equirectangular':

				if ( backgroundEquirectangularTexture ) {

					backgroundEquirectangularTexture.mapping = THREE.EquirectangularReflectionMapping;
					backgroundEquirectangularTexture.colorSpace = backgroundColorSpace;
					backgroundEquirectangularTexture.needsUpdate = true;

					scene.background = backgroundEquirectangularTexture;
					scene.backgroundBlurriness = backgroundBlurriness;
					scene.backgroundIntensity = backgroundIntensity;
					scene.backgroundRotation.y = backgroundRotation * THREE.MathUtils.DEG2RAD;

				}

				break;

		}

		if ( useBackgroundAsEnvironment ) {

			signals.sceneEnvironmentChanged.dispatch( editor.environmentType );

		}

		updatePTBackground();
		render();

	} );

	// environment

	let useBackgroundAsEnvironment = false;

	signals.sceneEnvironmentChanged.add( function ( environmentType, environmentEquirectangularTexture ) {

		editor.environmentType = environmentType;

		environmentTarget?.dispose();
		environmentTarget = null;
		scene.environment = null;

		useBackgroundAsEnvironment = false;

		switch ( environmentType ) {

			case 'Equirectangular':

				if ( environmentEquirectangularTexture ) {

					scene.environment = environmentEquirectangularTexture;
					scene.environment.mapping = THREE.EquirectangularReflectionMapping;

				}

				break;

			case 'Default':

				useBackgroundAsEnvironment = true;

				if ( scene.background?.isTexture ) {

					scene.environment = scene.background;
					scene.environment.mapping = THREE.EquirectangularReflectionMapping;
					scene.environmentRotation.y = scene.backgroundRotation.y;

				} else if ( pmremGenerator && ( scene.background === null || scene.background.isColor ) ) {

					const environmentScene = scene.background ? new ColorEnvironment( scene.background ) : new RoomEnvironment();
					try {

						environmentTarget = pmremGenerator.fromScene( environmentScene, 0.04 );
						scene.environment = environmentTarget.texture;

					} finally {

						environmentScene.dispose();

					}

				}

				break;

		}

		updatePTEnvironment();
		render();

	} );

	// fog

	signals.sceneFogChanged.add( function ( fogType, fogColor, fogNear, fogFar, fogDensity ) {

		switch ( fogType ) {

			case 'None':
				scene.fog = null;
				break;
			case 'Fog':
				scene.fog = new THREE.Fog( fogColor, fogNear, fogFar );
				break;
			case 'FogExp2':
				scene.fog = new THREE.FogExp2( fogColor, fogDensity );
				break;

		}

		render();

	} );

	signals.sceneFogSettingsChanged.add( function ( fogType, fogColor, fogNear, fogFar, fogDensity ) {

		switch ( fogType ) {

			case 'Fog':
				scene.fog.color.setHex( fogColor );
				scene.fog.near = fogNear;
				scene.fog.far = fogFar;
				break;
			case 'FogExp2':
				scene.fog.color.setHex( fogColor );
				scene.fog.density = fogDensity;
				break;

		}

		initPT();
		render();

	} );

	signals.viewportCameraChanged.add( function () {

		const viewportCamera = editor.viewportCamera;

		if ( viewportCamera.isPerspectiveCamera || viewportCamera.isOrthographicCamera ) {

			updateAspectRatio();

		}

		controls.enabled = ! editor.modalTransform?.active && ! editor.flyControls?.active;

		initPT();
		render();

	} );

	signals.viewportShadingChanged.add( function () {

		syncTransformTarget();
		initPT();
		render();

	} );

	//

	signals.windowResize.add( function () {

		const overlay = container.dom.parentElement?.id === 'workspace-viewport' &&
			document.body.classList.contains( 'translucent-panels' ) && ! editor.viewportSplit;
		const sidebar = document.getElementById( 'sidebar' );
		const right = overlay && sidebar?.dataset.dock === 'open' && window.innerWidth > 600 ? sidebar.offsetWidth : 0;
		const top = overlay ? parseFloat( getComputedStyle( document.body ).getPropertyValue( '--menubar-height' ) ) || 0 : 0;
		viewHelper.location.right = right;
		viewHelper.location.top = top + 30;
		updateAspectRatio();

		if ( renderer === null || ! container.dom.offsetWidth || ! container.dom.offsetHeight ) return;

		renderer.setSize( container.dom.offsetWidth, container.dom.offsetHeight );
		if ( pathtracer ) pathtracer.setSize( container.dom.offsetWidth, container.dom.offsetHeight );

		render();

	} );

	signals.showHelpersChanged.add( function ( appearanceStates ) {

		helperAppearance = appearanceStates;
		grid.visible = appearanceStates.gridHelper;

		sceneHelpers.traverse( function ( object ) {

			switch ( object.type ) {

				case 'CameraHelper':

				{

					object.visible = appearanceStates.cameraHelpers;
					break;

				}

				case 'PointLightHelper':
				case 'DirectionalLightHelper':
				case 'SpotLightHelper':
				case 'HemisphereLightHelper':

				{

					object.visible = appearanceStates.lightHelpers;
					break;

				}

				case 'SkeletonHelper':
				case 'ArmatureBoneHelper':

				{

					object.visible = appearanceStates.skeletonHelpers;
					break;

				}

				default:

				{

					// not a helper, skip.

				}

			}

		} );


		updateHelperVisibility();
		render();

	} );

	signals.cameraResetted.add( function () {

		if ( camera !== editor.camera ) {

			camera = editor.camera;

			transformControls.camera = camera;
			viewHelper.camera = camera;
			viewHelper.center = controls.getCenter( camera );

		}

		updateAspectRatio();
		initPT();
		render();

	} );

	// animations

	let prevActionsInUse = 0;

	const timer = new THREE.Timer(); // only used for animations

	function animate() {

		timer.update();

		const mixer = editor.mixer;
		const delta = timer.getDelta();

		const streamsChanged = ! editor.streams.playing && editor.streams.tick( scene, editor.midi?.parameters?.binding );
		let needsUpdate = ( editor.assetBrowser?.runtime?.update( delta ) || false ) || streamsChanged || shaderGraphsAnimate( renderer );

		// Animations

		const actions = mixer.stats.actions;

		if ( ( actions.inUse > 0 || prevActionsInUse > 0 ) && editor.animationCommands?.isEnabled() !== false ) {

			prevActionsInUse = actions.inUse;

			mixer.update( delta );
			needsUpdate = true;

			if ( editor.selected !== null ) {

				editor.selected.updateWorldMatrix( false, true ); // avoid frame late effect for certain skinned meshes (e.g. Michelle.glb)
				selectionBox.box.setFromObject( editor.selected, true ); // selection box should reflect current animation state

			}

			signals.morphTargetsUpdated.dispatch();

		}

		// View Helper

		if ( viewHelper.animating === true ) {

			viewHelper.update( delta );
			needsUpdate = true;

		}

		if ( renderer.xr.isPresenting === true ) {

			needsUpdate = true;

		}

		const liveScene = editor.timeline?.tick( delta ) || needsUpdate;
		if ( liveScene ) render();

		updatePT( liveScene );

	}

	function initPT() {

		pathtracer?.invalidate();
		accumulation?.reset();
		renderedFallback = undefined;

	}

	function updatePTBackground() {

		accumulation?.reset();
		if ( pathtracer && editor.viewportShading === 'realistic' && ! editor.viewportSource && ! layout.optical && layout.frames.length < 2 ) {

			pathtracer.setBackground( scene.background, scene.backgroundBlurriness );

		}

	}

	function updatePTEnvironment() {

		accumulation?.reset();
		if ( pathtracer && editor.viewportShading === 'realistic' && ! editor.viewportSource && ! layout.optical && layout.frames.length < 2 ) {

			pathtracer.setEnvironment( scene.environment );

		}

	}

	function updatePTMaterials() {

		initPT();

	}

	function drawSelection( view, show = view === camera, host = splatHost ) {

		if ( ! show || editor.config.getKey( 'settings/overlayOutline' ) === false || armature.mode || model.editMode && model.object && ! model.isSculpting || ! editor.viewportOverlays || ! sceneHelpers.visible ||
			editor.config.getKey( 'settings/selectionHighlight' ) === 'bounds' ) return;
		const roots = selector.selection.filter( object => object !== scene && object !== camera && isVisible( object ) && hasSelectionSurface( object ) );
		const active = editor.selected;
		// Curves get their highlight in the modeling overlay.
		const brushTarget = model.sculptsUnderPointer && model.objectUnderBrush;
		const target = brushTarget && ! isCurve( brushTarget ) ? brushTarget : null;
		const mask = () => host.render( renderer, scene, () => withViewportShading( scene, editor.viewportXRay ? 'xray' : editor.viewportShading,
			() => model.withPreview( () => withArmatureDeformation( THREE, scene,
				() => withShaderGraphs( renderer, scene, () => renderer.render( scene, view ) ),
				model.editMode ? model.object : editor.viewTools.weightPaint.object ) ) ), queueSplatRender );
		withViewportObjects( scene, () => {

			selectionOutline.draw( renderer, scene, view, roots.filter( object => object !== active ), mask );
			if ( roots.includes( active ) ) selectionOutline.draw( renderer, scene, view, [ active ], mask, ACTIVE_OUTLINE );
			if ( target ) selectionOutline.draw( renderer, scene, view, [ target ], mask, model.heldTarget ? 0xffae66 : 0xffe098 );

		} );

	}

	let renderedFallback, renderedStatus;
	let drawSampleGuides = null; // draws the guides again over each sample of the Rendered view
	function updatePT( liveScene ) {

		if ( editor.viewportShading !== 'realistic' || armature.editing || renderer.xr.isPresenting || ! container.dom.offsetWidth ) { renderedStatus = undefined; return; }
		let status = 'Raster · split or source view';
		if ( liveScene ) {

			pathtracer?.invalidate();
			accumulation?.reset();
			status = 'Raster · scene in motion';

		} else if ( layout.frames.length === 1 && ! layout.optical &&
			layout.frames[ 0 ].rect.width === layout.frames[ 0 ].area.width &&
			layout.frames[ 0 ].rect.height === layout.frames[ 0 ].area.height && ( ! editor.viewportSplit || layout.maximizedPane ) ) {

			if ( renderedFallback === undefined ) {

				const effects = scene.userData.postprocessing;
				const composite = activeCompositorGraph( scene );
				renderedFallback = Boolean( composite || activeCameraLens( layout.frames[ 0 ].camera ) || resolveUVWarp( scene, layout.frames[ 0 ].camera.userData.uvWarp ) || effects?.bloom || effects?.dof || scene.fog );
				scene.traverseVisible( object => {

					if ( renderedFallback || ! isVisible( object ) || object.userData.annotation === true ) return;
					if ( object.splats || object.isPoints || object.userData.armatureBinding || object.userData.armatureIK ||
						object.userData.armatureConstraints?.length || hasSceneGeometryStack( object.userData.modifiers ) || isProjector( object ) ) renderedFallback = true;
					else if ( object.isLine || object.isSprite ||
						[ object.material ].flat().some( material => material?.isShaderMaterial ) ) renderedFallback = true;

				} );

			}
			if ( ! pathtracer ) status = 'Raster · progressive rendering requires WebGL';
			else {

				const view = layout.frames[ 0 ].camera;
				if ( drawSampleGuides ) renderer.clear();
				const samples = renderedFallback ? null : pathtracer.update( scene, view );
				if ( samples === null ) {

					accumulation ||= new ViewportAccumulation( renderer );
					const width = container.dom.offsetWidth, height = container.dom.offsetHeight;
					const count = accumulation.update( view, () => drawScene( view, splatHost, width, height, true ) );
					status = 'Raster · ' + count;

				} else status = samples;
				if ( drawSampleGuides ) armature.withRest( () => withArmaturePose( THREE, scene, drawSampleGuides ) );

			}

		}
		if ( status === renderedStatus ) return;
		renderedStatus = status;
		editor.signals.pathTracerUpdated.dispatch( status );

	}

	//

	let startTime = 0;
	let endTime = 0;
	let viewToolMode;
	const authoredGizmo = { object: new THREE.Matrix4(), parent: new THREE.Matrix4() };

	function drawScene( view, host, width, height, post, editorView = true, pane ) {

		const visibility = editorView ? withViewportObjects : withEnabledObjects;
		const shading = editorView && editor.viewportXRay ? 'xray' : editor.viewportShading;
		const lit = draw => shading === 'materials' ? studioLight.draw( scene, draw ) : draw();
		visibility( scene, () => host.render( renderer, scene, () => lit( () => withViewportShading( scene, shading, () => {

			const painting = editorView ? editor.viewTools.weightPaint : null;
			const raster = pass => {
				const draw = () => withShaderGraphs( renderer, scene, () => post ?
					cameraLens.render( renderer, view, width, height, pass || ( actual => renderer.render( scene, actual ) ), scene, Boolean( pass ) ) :
					renderer.render( scene, view ) );
				return model.withPreview( () => withArmatureDeformation( THREE, scene,
					() => painting ? painting.withPreview( draw ) : draw(), model.editMode ? model.object : painting?.object,
					armature.editing ? armature.rig : null ) );
			};
			const compositorFrame = {
				scene, viewer: editor.compositorViewer, time: editor.timeline?.time, fps: scene.userData.timeline?.fps,
				playing: editor.timeline?.playing
			};
			if ( post && pane ) {

				const graph = activeCompositorGraph( scene );
				const compositor = pane === 'source' ? sourceCompositor ||= new CompositorRuntime( compositorSource, queueSplatRender ) : postHost.compositor;
				if ( scene.overrideMaterial || ! compositor.render( renderer, graph, width, height, raster, { ...compositorFrame, camera: view } ) ) raster();

			} else if ( post ) postHost.render( renderer, scene, view, width, height, raster, queueSplatRender, compositorFrame );
			else raster();
			// Post-processing draws the scene off screen, so the canvas depth no
			// longer matches it; write the scene's depth so guides drawn next
			// (grid, gizmos) are hidden behind objects as in Solid.
			if ( post && editor.viewportOverlays ) writeSceneDepth( renderer, scene, view );

		} ) ), queueSplatRender ), editor.viewportOverlays );

	}

	function render() {

		if ( renderer === null ) return;
		origins.update( renderer );
		motionPaths.update( renderer );
		const helper = transformControls.getHelper();
		const candidate = transformControls.object;
		if ( helper.visible && candidate?.parent ) {

			// Transform interactions edit the authored pose. Draw the same pivot
			// that hit testing uses, even while the rest of the view is evaluated.
			candidate.updateWorldMatrix( true, false );
			authoredGizmo.object.copy( candidate.matrixWorld );
			authoredGizmo.parent.copy( candidate.parent.matrixWorld );
			helper.renderTransform = authoredGizmo;

		}
		try {

			armature.withRest( () => withArmaturePose( THREE, scene, renderPosed, armature.editing ? armature.rig : null ) );

		} finally {

			helper.renderTransform = null;

		}

	}

	function renderPosed() {

		if ( editor.viewportShading === 'materials' ) studioLight.prepare( pmremGenerator );
		beginShaderGraphFrame( renderer );
		if ( viewToolMode !== editor.viewTools.mode ) {

			viewToolMode = editor.viewTools.mode;
			syncTransformTarget();

		}

		startTime = performance.now();

		const width = container.dom.offsetWidth, height = container.dom.offsetHeight;
		if ( ! width || ! height ) return;
		const frames = layout.update( width, height );
		const tiled = frames.length > 1 || !! layout.optical ||
			frames[ 0 ].rect.width !== frames[ 0 ].area.width || frames[ 0 ].rect.height !== frames[ 0 ].area.height;
		const clean = cleanView( editor );
		const overlays = editor.viewportOverlays;
		coverage.update( layout.optical, overlays );
		container.dom.dataset.cleanView = String( clean );
		container.dom.dataset.overlays = String( overlays );
		container.dom.dataset.shading = editor.viewportShading;
		container.dom.dataset.statistics = String( editor.config.getKey( 'settings/overlayStatistics' ) !== false );
		const showViewHelper = editor.config.getKey( 'settings/overlayNavigation' ) !== false && ! tiled && ( width >= 600 || ! editor.viewportSidebar.open ) && document.body.dataset.maximizedArea !== 'viewport' &&
			frames[ 0 ].camera === camera && ! clean && ! renderer.xr.isPresenting;
		if ( viewHelperPanel ) viewHelperPanel.hidden = ! showViewHelper;
		// Each eye needs its own asynchronous Gaussian depth order.
		if ( frames.length > 1 ) secondarySplats ||= new SplatHost();
		else if ( secondarySplats ) {

			secondarySplats.dispose();
			secondarySplats = null;

		}
		const nav = layout.navigation;
		controls.setCamera( nav?.camera || editor.camera );
		const navRect = nav?.rect;
		transformControls.camera = nav?.camera || editor.camera;
		transformControls.viewport = tiled && navRect ?
			new THREE.Vector4( navRect.x, height - navRect.y - navRect.height, navRect.width, navRect.height ) : null;

		const mode = editor.viewportShading;
		if ( ! usesSceneEffects( mode ) || renderer.xr.isPresenting ) {

			postHost.compositor.clips.pause();
			sourceCompositor?.clips.pause();

		}
		const selectionStyle = editor.config.getKey( 'settings/selectionHighlight' ) || 'outline';
		const selected = selector.selection.filter( object => object !== scene && object !== camera && isVisible( object ) );
		const outlineSupported = supportsSelectionOutline( renderer );
		const surfaces = selected.filter( hasSelectionSurface );
		const bounds = selectionStyle !== 'outline' || ! outlineSupported ? selected : selected.filter( object => ! surfaces.includes( object ) );
		box.makeEmpty();
		activeSelectionBox.box.makeEmpty();
		for ( const object of bounds ) {

			const target = object === editor.selected ? activeSelectionBox.box : box;
			target.expandByObject( object, true );

		}
		const boundGuides = ! armature.mode && ! ( model.editMode && model.object && ! model.isSculpting );
		selectionBox.visible = boundGuides && ! box.isEmpty();
		activeSelectionBox.visible = boundGuides && ! activeSelectionBox.box.isEmpty();
		const drawGuides = frame => {

			if ( clean ) return;
			const view = frame.camera;
			const gizmo = transformControls.getHelper();
			const showGizmo = frame === nav && gizmo.visible && gizmoAllowed();
			const showModelGizmo = showGizmo && [ model.proxy, armature.proxy ].includes( transformControls.object );
			if ( ! overlays ) {

				if ( showGizmo ) {

					renderer.autoClear = false;
					renderer.render( gizmo, view );

				}
				return;

			}
			drawSelection( view, ! frame.source || frames.length > 1, frame.key === 'source' && secondarySplats ? secondarySplats : splatHost );
			// Seen through a light or a projector, only the selection is marked.
			if ( frame.source ) {

				if ( frames.length > 1 && sceneHelpers.visible && ( selectionBox.visible || activeSelectionBox.visible ) ) {

					renderer.autoClear = false;
					if ( selectionBox.visible ) renderer.render( selectionBox, view );
					if ( activeSelectionBox.visible ) renderer.render( activeSelectionBox, view );

				}
				if ( showModelGizmo ) {

					renderer.autoClear = false;
					renderer.render( gizmo, view );

				}
				return;

			}
			renderer.autoClear = false;
			if ( grid.visible ) renderer.render( grid, view );
			if ( axes.children.some( line => line.visible ) ) renderer.render( axes, view );
			if ( sceneHelpers.visible ) {

				const visible = gizmo.visible;
				gizmo.visible = showGizmo;
				// The Extras overlay hides light, camera and other object helpers.
				// A camera's own guide would frame its view.
				const extras = ( editor.config.getKey( 'settings/overlayExtras' ) === false ?
					Object.values( editor.helpers ) : [ editor.helpers[ view.id ] ] ).filter( helper => helper?.visible );
				for ( const helper of extras ) helper.visible = false;
				renderer.render( sceneHelpers, view );
				for ( const helper of extras ) helper.visible = true;
				gizmo.visible = visible;

			} else if ( showModelGizmo ) renderer.render( gizmo, view );

		};

		drawSampleGuides = null;
		renderer.setViewport( 0, 0, width, height );
		if ( ! tiled ) {

			sourceCompositor?.dispose();
			sourceCompositor = null;
			const view = frames[ 0 ].camera;
			drawScene( view, splatHost, width, height, usesSceneEffects( mode ) );
			drawGuides( frames[ 0 ] );
			// Draw over the scene: with overlays off no guide has turned autoClear
			// off yet, and the helper would clear the frame first.
			renderer.autoClear = false;
			if ( showViewHelper ) viewHelper.render( renderer );
			renderer.autoClear = true;
			if ( mode === 'realistic' && ! clean ) drawSampleGuides = () => {

				writeSceneDepth( renderer, scene, view );
				drawGuides( frames[ 0 ] );
				renderer.autoClear = false;
				if ( showViewHelper ) viewHelper.render( renderer );
				renderer.autoClear = true;

			};

		} else {

			// A single clear supplies both panes, including on WebGPU where clears
			// use the whole render attachment. The render passes load that result.
			const background = scene.background;
			const clearColor = renderer.getClearColor( new THREE.Color() );
			const clearAlpha = renderer.getClearAlpha();
			if ( background?.isColor ) renderer.setClearColor( background, 1 );
			renderer.clear();
			if ( background?.isColor ) scene.background = null;
			renderer.autoClear = false;
			renderer.setScissorTest( true );
			try {

				for ( const frame of frames ) {

					const { rect, camera: view, key } = frame;
					if ( ! rect.width || ! rect.height || layout.isViewportPane?.( key ) === false ) {

						( key === 'source' ? sourceCompositor : postHost.compositor )?.clips.pause();
						continue;

					}

					const y = renderer.isWebGPURenderer ? rect.y : height - rect.y - rect.height;
					renderer.setViewport( rect.x, y, rect.width, rect.height );
					renderer.setScissor( rect.x, y, rect.width, rect.height );
					drawScene( view, key === 'source' && secondarySplats ? secondarySplats : splatHost,
						rect.width, rect.height, usesSceneEffects( mode ), frame.director, key );
					drawGuides( frame );

				}

			} finally {

				scene.background = background;
				renderer.setClearColor( clearColor, clearAlpha );
				renderer.setScissorTest( false );
				renderer.setViewport( 0, 0, width, height );
				renderer.autoClear = true;

			}

		}

		labels.draw( frames, width, height );
		endTime = performance.now();
		editor.signals.sceneRendered.dispatch( endTime - startTime );

	}

	return container;

}

function updateGridColors( grid1, grid2, colors ) {

	grid1.material.color.setHex( colors[ 0 ] );
	grid2.material.color.setHex( colors[ 1 ] );

}

export { Viewport };
