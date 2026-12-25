import { applyBrushTip, brushOpacityFactor, brushPalette, brushPressure, brushSizeFactor, expressiveDabs, paintBrush, paintTips, pencilBrush, pencilDropdown, pencilTips } from './PencilBrush.js?v=physics';
import { guidePencilPoint, simplifyPencilStroke, smoothPencilStroke, stabilizePointer } from './PencilStroke.js?v=pencil-placement';
import { curveUnder } from './SculptTarget.js?v=midiparams';
import { drawRedraw, redrawCommands, redrawPath } from './PencilRedraw.js?v=midiparams';
import { isClosedOutline, modelObject, outlinePoints } from './ModelGeometry.js?v=smooth-simplify';
import { icon } from '../Glyphs.js?v=physics';
import { splatStrokeCommands } from './SplatPaint.js?v=pencil-splats';
import { addPencilSplatDab, taperPencilSplats } from './PencilSplats.js?v=expressive-pencil';
import { grainOpacity } from './PencilGrain.js?v=texture-projection';
import { TexturePaintStroke } from './TexturePaint.js?v=physics';
import { TexturePaintProjection } from './TexturePaintProjection.js';
import { cleanView } from '../ViewportShading.js?v=overlays';
import { formatCombo } from '../Keymap.js?v=physics';
import { modelButton, modelField } from './ModelControls.js?v=physics';
import { JointPen } from '../physics/JointPen.js?v=physics';
import { canRunMeshOperation, meshOperationActions } from './MeshOperations.js?v=midiparams';
import * as THREE from 'three';
import { hasRestriction, isVisible } from '../../../engine/scene/ObjectRestrictions.js';
import { MultiCmdsCommand } from '../commands/MultiCmdsCommand.js?v=midiparams';
import { AddObjectCommand } from '../commands/AddObjectCommand.js?v=surface-tools';
import { RemoveObjectCommand } from '../commands/RemoveObjectCommand.js';
import { closestPointOnSegment, segmentCount } from './Contour.js';
import { SetValueCommand } from '../commands/SetValueCommand.js';
import { canEditLightMask, setLightMask } from './LightMask.js?v=midiparams';
import { maskShapes } from '../../../engine/modeling/ProjectionMask.js';
import { openMaskEditor } from './MaskEditor.js?v=physics';
import { rayToView, meshHit, paintSurfaces } from './SurfacePicking.js?v=pivots-1';
import { extraTransformPivots, transformOrientations, transformPivots } from '../TransformOptions.js?v=pivots-1';
import { formatMeasurement, lengthUnits, makeMeasurePoint, measurementArea, measurementLength, worldMeasurePoints } from './Measurements.js';
import { localSurfacePoint, surfacePaint, surfacePath } from './SurfaceMarks.js?v=smooth-simplify';
import { StrokeSampler } from './StrokeSampler.js';
import { interactionModes } from './InteractionModes.js';
import { armatureOf } from '../../../engine/rigging/Armature.js';
import { ArmatureWorkspace } from '../rigging/ArmatureWorkspace.js?v=midiparams';
import { PoseGrab } from '../rigging/PoseGrab.js?v=physics';
import { ArmatureWeightPaint } from '../rigging/ArmatureWeightPaint.js?v=physics';

const pencilGroundPlane = new THREE.Plane( new THREE.Vector3( 0, 1, 0 ), 0 );

const selectionModes = [
	[ 'select', 'Select', 'toolSelect' ], [ 'box', 'Box select', 'selectBox' ],
	[ 'circle', 'Circle select', 'selectCircle' ], [ 'lasso', 'Lasso select', 'selectLasso' ]
];

function element( tag, parent, text ) {

	const node = document.createElement( tag );
	if ( text ) node.textContent = text;
	parent.append( node );
	return node;

}

function select( parent, label, options ) {

	const node = element( 'select', parent );
	node.setAttribute( 'aria-label', label );
	for ( const [ value, label ] of options ) element( 'option', node, label ).value = value;
	return node;

}

function normalized( rect, x, y ) {

	return [ ( x - rect.left ) / rect.width, ( y - rect.top ) / rect.height ];

}

export class ViewportTools {

	constructor( editor, viewport, layout, render ) {

		Object.assign( this, { editor, viewport, layout, render } );
		this.weightPaint = new ArmatureWeightPaint( this );
		this.jointPen = new JointPen( this );
		this.armature = new ArmatureWorkspace( editor, action => this.run( action ) );
		this.poseGrab = new PoseGrab( this );
		viewport.addEventListener( 'pointerleave', () => { if ( this.brushCursor ) { this.brushCursor = null; this.draw(); } } );
		this.mode = '';
		this.points = [];
		// The surface paint brush shares the pencil's tip fields (size,
		// strength, hardness, ...); diameter and opacity alias them for the
		// stroke code that predates the shared palette.
		this.brush = paintBrush( {
			output: 'surface', placement: 'surface',
			get diameter() { return this.size; }, set diameter( value ) { this.size = value; },
			get opacity() { return this.strength; }, set opacity( value ) { this.strength = value; }
		} );
		this.pencilTool = 'vector';
		this.measure = { unit: 'm', closed: false, bind: true, snap: true };
		this.ray = new THREE.Raycaster();
		this.measurements = [];
		this.overlay = element( 'canvas', viewport );
		this.overlay.className = 'viewport-tool-overlay';
		this.overlay.setAttribute( 'aria-hidden', 'true' );
		this.overlay.hidden = true;
		this.context = this.overlay.getContext( '2d' );
		this.panel = element( 'div', viewport.querySelector( '.viewport-header' ) );
		this.panel.className = 'viewport-tool-panel';
		const workspace = element( 'div', this.panel );
		workspace.className = 'viewport-workspace';
		workspace.setAttribute( 'role', 'group' );
		workspace.setAttribute( 'aria-label', 'Viewport mode' );
		this.modeSelect = select( workspace, 'Interaction mode', interactionModes );
		this.modeSelect.className = 'Select viewport-mode-select';
		if ( CSS.supports( 'appearance', 'base-select' ) ) {

			const trigger = document.createElement( 'button' );
			trigger.type = 'button';
			trigger.dataset.uiRaw = 'keep';
			trigger.append( document.createElement( 'selectedcontent' ) );
			this.modeSelect.prepend( trigger );
			for ( const [ index, option ] of Array.from( this.modeSelect.options ).entries() ) {

				const label = document.createElement( 'span' );
				label.textContent = option.textContent;
				option.innerHTML = icon( interactionModes[ index ][ 2 ] );
				option.append( label );

			}

		}
		this.modeSelect.onchange = () => {

			this.setWorkspaceMode( this.modeSelect.value );
			this.modeSelect.blur();

		};
		this.elementModes = element( 'div', this.panel );
		this.elementModes.className = 'viewport-element-modes';
		this.elementButtons = new Map( [ 'vertex', 'edge', 'face' ].map( mode => {

			const name = mode[ 0 ].toUpperCase() + mode.slice( 1 );
			return [ mode, modelButton( this.elementModes, name + ' select', mode + 'Select', () => editor.modeling.setSelectionMode( mode ) ) ];

		} ) );
		const updateElementShortcuts = () => {

			for ( const [ mode, button ] of this.elementButtons ) {

				const combo = editor.keymap.combo( 'select' + mode[ 0 ].toUpperCase() + mode.slice( 1 ) );
				const label = button.getAttribute( 'aria-label' );
				button.title = combo ? label + ' (' + formatCombo( combo ) + ')' : label;

			}

		};
		editor.keymap.listeners.add( updateElementShortcuts );
		updateElementShortcuts();
		const tools = [
			[ '', 'Select & navigate', 'toolSelect' ], [ 'pencil', 'Pencil', 'freehandDraw' ], [ 'joints', 'Joint Pen', 'jointPen' ], [ 'measure', 'Measure', 'toolMeasure' ],
			[ 'cursor', '3D Cursor', 'pivotOrigin' ], [ 'mask', 'Edit light mask', 'toolMask' ],
			[ 'path', 'Surface path', 'toolPath' ], [ 'paint', 'Surface paint', 'surfaceBrush' ]
		];
		this.editMask = modelButton( this.panel, 'Edit mask', 'toolMask', () => this.setMode( 'mask' ) );
		this.editMask.className = 'viewport-tool-mask-text';
		const strip = element( 'div', this.panel );
		strip.className = 'viewport-tool-strip';
		strip.setAttribute( 'role', 'group' );
		strip.setAttribute( 'aria-label', 'Viewport tools' );
		this.toolButtons = new Map( tools.map( ( [ mode, label, glyph ] ) => {

			const control = element( 'button', strip );
			control.type = 'button';
			control.onclick = mode === 'pencil' ? () => this.togglePencil() : mode ? () => this.setMode( mode ) : () => this.selectOrOpenMenu();
			control.innerHTML = icon( glyph );
			control.title = mode === 'cursor' ? label + ' (Shift+right-click)' : label;
			control.setAttribute( 'aria-label', label );
			return [ mode, control ];

		} ) );
		// Sculpt as a tool in Object and Edit mode, beside Pencil. In Object Mode it needs no selection.
		// The Sculpt entry in the mode menu stays as its own mode.
		this.sculptButton = modelButton( strip, 'Sculpt brush · In Object Mode it works on whatever is nearest, B holds it', 'sculptTool', () => this.run( () => this.toggleSculptTool() ) );
		this.toolButtons.get( 'pencil' ).after( this.sculptButton );
		this.geometryTools = element( 'div', this.panel.parentNode );
		this.geometryTools.className = 'viewport-geometry-tools';
		this.geometryTools.setAttribute( 'role', 'group' );
		this.geometryTools.setAttribute( 'aria-label', 'Viewport Toolbar' );
		// A clicked tool button gives up focus, as the mode menu does, so Space and Shift+Space reach the
		// keymap (tool pie, playback) instead of pressing the button again. Keyboard activation keeps focus.
		this.geometryTools.addEventListener( 'click', event => {

			if ( event.detail ) event.target.closest?.( 'button' )?.blur();

		} );
		this.restoreToolbar = modelButton( this.panel.parentNode, 'Show Viewport Toolbar', 'panel', () => this.toggleToolbar() );
		this.restoreToolbar.classList.add( 'viewport-restore-toolbar' );
		const updateToolbarHint = () => {

			const binding = editor.keymap.combo( 'viewportToolbar' );
			this.restoreToolbar.title = 'Show Viewport Toolbar' + ( binding ? ' (' + formatCombo( binding ) + ')' : '' );

		};
		editor.keymap.listeners.add( updateToolbarHint );
		updateToolbarHint();
		this.syncToolbar();
		this.geometryTools.append( strip );
		this.transformTools = element( 'div', strip );
		this.transformTools.className = 'viewport-transform-tools';
		this.transformTools.setAttribute( 'role', 'group' );
		this.transformTools.setAttribute( 'aria-label', 'Transform tools' );
		this.toolButtons.get( 'cursor' ).after( this.transformTools );
		// Buttons add-ons add (ctx.addToolbarButton), at the end of the strip.
		this.addonTools = element( 'div', strip );
		this.addonTools.className = 'viewport-addon-tools';
		this.addonTools.setAttribute( 'role', 'group' );
		this.addonTools.setAttribute( 'aria-label', 'Add-on tools' );
		const drawAddonTools = () => {

			const buttons = [];
			for ( const item of editor.addons?.contributions ?? [] ) {

				if ( item.kind !== 'toolbar' ) continue;
				try {

					if ( ! item.visible() ) continue;
					const button = document.createElement( 'button' );
					button.type = 'button';
					button.title = `${ item.label } (${ item.addonName })`;
					button.setAttribute( 'aria-label', item.label );
					button.innerHTML = /^\s*<svg[\s>]/i.test( item.glyph ?? '' ) ? item.glyph : '';
					if ( ! button.innerHTML ) button.textContent = item.glyph || item.label.slice( 0, 2 );
					if ( item.pressed ) button.setAttribute( 'aria-pressed', String( !! item.pressed() ) );
					button.onclick = () => {

						try { const result = item.run(); if ( result?.catch ) result.catch( error => editor.addons.notify( error.message ) ); }
						catch ( error ) { editor.addons.notify( error.message ); }

					};
					buttons.push( button );

				} catch ( error ) {

					console.warn( `Add-on button ${ item.label }:`, error );

				}

			}
			this.addonTools.replaceChildren( ...buttons );
			this.addonTools.hidden = ! buttons.length;

		};
		editor.addons?.listeners.add( drawAddonTools );
		drawAddonTools();
		const selectTool = this.toolButtons.get( '' );
		selectTool.classList.add( 'viewport-selection-trigger' );
		selectTool.setAttribute( 'aria-haspopup', 'true' );
		selectTool.setAttribute( 'aria-expanded', 'false' );
		this.selectionTools = element( 'div', this.geometryTools );
		this.selectionTools.className = 'viewport-selection-tools';
		this.selectionTools.setAttribute( 'popover', 'auto' );
		this.selectionTools.setAttribute( 'role', 'group' );
		this.selectionTools.setAttribute( 'aria-label', 'Selection tools' );
		this.selectionTools.addEventListener( 'toggle', () => selectTool.setAttribute( 'aria-expanded', String( this.selectionTools.matches( ':popover-open' ) ) ) );
		this.selectionButtons = new Map( selectionModes.map( ( [ tool, label, glyph ] ) => [ tool, modelButton( this.selectionTools, label, glyph, () => {

			this.selectionTools.hidePopover();
			this.chooseSelectionTool( tool );
			selectTool.focus();

		} ) ] ) );
		const bindings = { select: 'selectionCycle', box: 'selectionBox', circle: 'selectionCircle', lasso: 'selectionLasso' };
		const updateSelectionHints = () => {

			for ( const [ tool, label ] of selectionModes ) {
				const binding = editor.keymap.combo( bindings[ tool ] );
				this.selectionButtons.get( tool ).title = label + ( binding ? ' (' + formatCombo( binding ) + ')' : '' );
			}

		};
		editor.keymap.listeners.add( updateSelectionHints );
		updateSelectionHints();
		this.selectionOp = modelButton( this.elementModes, 'Selection operation: Set', 'selectOperation', () => {

			const model = editor.modeling, operations = [ 'set', 'extend', 'subtract', 'toggle', 'intersect' ];
			model.selectionOperation = operations[ ( operations.indexOf( model.selectionOperation ) + 1 ) % operations.length ];
			model.changed();

		} );
		this.creation = element( 'div', this.geometryTools );
		this.creation.className = 'viewport-creation';
		this.creationButtons = new Map();
		for ( const [ kind, label, glyph ] of [
			[ 'path', 'Draw path', 'pathDraw' ], [ 'shape', 'Draw shape', 'shapeDraw' ], [ 'mesh', 'Build mesh', 'meshBuild' ]
		] ) this.creationButtons.set( kind, modelButton( this.creation, label, glyph, () => this.run( () => editor.modeling.create( kind, true ) ) ) );
		this.primary = element( 'div', this.geometryTools );
		this.primary.className = 'viewport-primary-tools';
		this.penButton = modelButton( this.primary, 'Polybuild (6)', 'topologyPen', () => this.run( () => editor.modeling.togglePen() ) );
		this.knifeButton = modelButton( this.primary, 'Knife (K)', 'knifeTool', () => this.run( () => editor.modeling.toggleKnife() ) );
		this.penButton.title = 'Polybuild / Topology pen (6)';
		this.actionMenu = element( 'details', this.panel );
		this.actionMenu.className = 'model-action-menu';
		const summary = element( 'summary', this.actionMenu );
		summary.innerHTML = icon( 'toolActions' );
		summary.title = 'Mesh and point operations';
		summary.setAttribute( 'aria-label', 'Mesh and point operations' );
		this.modelOptions = element( 'div', this.actionMenu );
		this.modelOptions.className = 'viewport-model-options';
		this.brushSettings = document.createElement( 'div' );
		this.brushSettings.className = 'viewport-brush-settings';
		editor.modeling.onToolsChange = () => this.refreshWorkspace();
		const context = element( 'div', this.panel.parentNode );
		context.className = 'viewport-tool-panel viewport-tool-context';
		this.regularControls = this.controls = element( 'div', context );
		this.controls.className = 'viewport-tool-options';
		this.regularStatus = this.status = element( 'output', context );
		this.status.setAttribute( 'aria-live', 'polite' );
		this.pencilContext = element( 'div', viewport );
		this.pencilContext.className = 'viewport-pencil-toolbox';
		this.pencilContext.setAttribute( 'role', 'group' );
		this.pencilContext.setAttribute( 'aria-label', 'Drawing toolbox' );
		// Every tool's shelf (sculpt settings included) lives in this strip
		// along the viewport's bottom edge; it hides itself when empty.
		this.pencilContext.append( this.brushSettings );
		this.pencilControls = element( 'div', this.pencilContext );
		this.pencilControls.className = 'viewport-pencil-controls';
		this.pencilStatus = element( 'output', this.pencilContext );
		this.pencilStatus.setAttribute( 'aria-live', 'polite' );
		this.readout = element( 'output', context );

		viewport.addEventListener( 'pointerdown', event => this.pointerDown( event ), true );
		viewport.addEventListener( 'pointermove', event => this.pointerMove( event ), true );
		for ( const type of [ 'pointerup', 'pointercancel', 'lostpointercapture' ] ) viewport.addEventListener( type, event => this.pointerEnd( event ), true );
		viewport.addEventListener( 'dblclick', event => {

			if ( ! [ 'path', 'measure' ].includes( this.mode ) || this.points.length < 3 || event.target !== editor.renderer?.domElement ) return;
			const frame = layout.at( event.clientX, event.clientY );
			if ( ! frame || ( this.mode === 'path' && frame.key !== this.pathView ) || this.nearestHandle( frame, event.clientX, event.clientY ) !== 0 ) return;
			event.preventDefault();
			event.stopImmediatePropagation();
			if ( this.mode === 'path' ) this.pathClosed = true;
			else this.setMeasureClosed( true );
			this.draw();

		}, true );
		for ( const type of [ 'mousedown', 'mouseup', 'dblclick', 'touchstart', 'touchend' ] ) viewport.addEventListener( type, event => {

			if ( this.mode && event.target === editor.renderer?.domElement ) event.stopImmediatePropagation();

		}, true );
		window.addEventListener( 'keydown', event => {

			if ( editor.flyControls?.active ) return;

			if ( ! this.mode || this.editor.editWorkspace?.exclusive || document.querySelector( 'dialog[open], .pencil-dropdown-menu:popover-open' ) || event.target.closest?.( 'input, textarea, select, [contenteditable], .viewport-edit-workspace' ) ) return;
			if ( ! [ 'Escape', 'Enter', 'Backspace', 'Delete' ].includes( event.key ) ) return;
			if ( this.mode === 'weights' ) {

				if ( event.key === 'Escape' ) {

					event.preventDefault();
					event.stopImmediatePropagation();
					if ( this.weightPaint.stroke ) this.weightPaint.endStroke( false );
					else this.setMode( '' );

				}
				return;

			}
			if ( ! this.stroke && ! ( event.key === 'Escape' && this.pencilReference ) && this.editor.keymap?.overEditableViewport === false ) return;
			if ( [ 'cursor', 'pencil', 'joints' ].includes( this.mode ) && event.key !== 'Escape' ) return;
			event.preventDefault();
			event.stopImmediatePropagation();
			if ( event.key === 'Escape' ) {

				if ( this.mode === 'joints' && this.jointPen.stroke ) { this.jointPen.cancel(); this.draw(); return; }
				if ( this.mode === 'cursor' ) { this.setMode( '' ); return; }
				if ( this.stroke ) {

					this.release();
					if ( this.pencilReference ) this.clearPencilReference();
					this.render(); this.draw();
					return;

				}
				if ( this.mode === 'pencil' && this.pencilReference ) { this.clearPencilReference(); return; }
				if ( this.mode === 'pencil' ) { this.points = []; this.selected = -1; this.togglePencil(); return; }
				// The first Escape drops an unfinished outline or ruler, the
				// next leaves the tool.
				if ( this.points.length ) { this.points = []; this.selected = -1; this.draw(); return; }
				this.setMode( '' );

			}
			else if ( event.key === 'Enter' ) this.run( () => this.finish() );
			else this.removePoint();

		}, true );

		const signals = editor.signals;
		signals.cursorChanged.add( () => {

			this.cursorFields?.forEach( ( field, axis ) => {
				if ( document.activeElement !== field ) field.value = editor.cursor.getComponent( axis ).toFixed( 3 );
			} );

		} );
		signals.objectSelected.add( object => {

			if ( this.mode === 'weights' && object !== this.weightPaint.object ) this.setMode( '' );
			else if ( this.mode === 'measure' || this.editor.modeling.editMode && object?.userData.measurement ) this.setMode( object?.userData.measurement ? 'measure' : '' );
			else { this.refreshWorkspace(); this.draw(); }

		} );
		signals.transformSettingsChanged.add( key => {

			if ( key === 'modelPlacement' && this.mode === 'pencil' ) this.buildOptions();
			if ( key === 'armatureMode' ) { this.buildOptions(); this.refreshWorkspace(); }

		} );
		signals.sceneRendered.add( () => this.draw() );
		signals.viewportShadingChanged.add( () => this.draw() );
		signals.sceneGraphChanged.add( () => this.collectMeasurements() );
		signals.objectChanged.add( ( object, property ) => {

			if ( this.mode === 'measure' && object === this.ruler && ! this.pointer ) {

				const data = object.userData.measurement;
				this.points = structuredClone( data.points );
				Object.assign( this.measure, { unit: data.unit, closed: data.closed } );
				this.buildOptions();
				this.draw();

			}
			if ( property !== 'userData' ) return;
			this.syncMaskControls();
			if ( this.mode === 'mask' && object === this.maskSource ) this.readMask();

		} );
		signals.viewportCameraChanged.add( () => {

			if ( this.pointer ) this.release();
			this.syncMaskControls();

		} );
		signals.editorCleared.add( () => { this.armature.setMode( '' ); this.setMode( '' ); this.collectMeasurements(); } );
		signals.projectLoaded.add( () => this.collectMeasurements() );
		signals.startPlayer.add( () => { this.armature.setMode( '' ); this.setMode( '' ); } );
		signals.objectRemoved.add( object => {

			const includes = target => target && !! object.getObjectByProperty( 'uuid', target.uuid );
			if ( includes( this.target ) || includes( this.ruler ) ) this.setMode( '' );
			if ( includes( this.pencilReference?.object ) ) this.clearPencilReference();

		} );
		this.syncMaskControls();
		this.refreshWorkspace();

	}

	syncMaskControls() {

		const source = this.editor.viewportSource;
		const editable = canEditLightMask( source );
		if ( this.mode === 'mask' && ( ! editable || this.maskSource !== source ) ) this.setMode( '' );
		this.toolButtons.get( 'mask' ).disabled = ! editable;
		for ( const [ mode, control ] of this.toolButtons ) control.setAttribute( 'aria-pressed', String( mode === this.mode || ! mode && ! this.mode ) );
		this.editMask.hidden = ! editable || this.mode === 'mask';
		this.refreshWorkspace();

	}

	setWorkspaceMode( mode ) {

		const model = this.editor.modeling;
		if ( mode === 'edit' && armatureOf( this.editor.selected ) ) mode = 'armature-edit';
		if ( mode === 'armature-edit' || mode === 'pose' ) {

			if ( this.mode ) this.setMode( '' );
			if ( model.editMode ) model.setMode( 'object' );
			model.setSelectionTool( 'select' );
			this.armature.setMode( mode );
			this.refreshWorkspace();
			return;

		}
		this.armature.setMode( '' );
		if ( mode === 'weights' ) {

			if ( model.editMode ) model.setMode( 'object' );
			this.setMode( 'weights' );
			return;

		}
		if ( mode === 'paint' ) { this.setMode( 'paint' ); return; }
		if ( this.mode ) this.setMode( '' );
		const needsEdit = mode === 'edit' || mode === 'sculpt';
		if ( model.editMode !== needsEdit ) model.setMode( needsEdit ? 'edit' : 'object' );
		model.brushTool = false;
		if ( mode === 'sculpt' ) model.setBrush( 'grab' );
		else if ( model.brush ) model.setBrush( '' );
		this.refreshWorkspace();

	}

	toggleWorkspaceMode() {

		this.setWorkspaceMode( this.editor.modeling.editMode || this.armature.editing ? 'object' : 'edit' );

	}

	// Back to selecting in one click while a brush, pen or knife is on; otherwise choose a selection tool.
	selectOrOpenMenu() {

		const model = this.editor.modeling;
		if ( ! this.mode && ( model.editMode || model.isSculpting ) && ( model.brush || model.pen || model.knife ) && ! model.adding ) {

			this.run( () => model.setSelectionTool( model.selectionTool ) );
			return;

		}
		this.openSelectionMenu();

	}

	toggleSculptTool() {

		const model = this.editor.modeling;
		if ( ! this.mode && model.isSculpting ) {

			model.setBrush( '' );
			return;

		}
		if ( this.mode ) this.setMode( '' );
		this.armature.setMode( '' );
		model.brushTool = true;
		model.setBrush( model.sculptBrushes.some( ( [ id ] ) => id === model.lastBrush ) ? model.lastBrush : 'grab' );
		if ( ! model.brush ) model.brushTool = false;
		this.refreshWorkspace();

	}

	// Blender's Transfer Mode: make the object under the pointer the active one and stay in the same mode, with the same tool.
	switchToPointer( pointer ) {

		const { editor, armature, status } = this, model = editor.modeling;
		const frame = pointer && this.layout.at( pointer.x, pointer.y );
		if ( ! frame?.director ) return;
		const weights = this.mode === 'weights', rigMode = armature.mode;
		const rigOf = object => armatureOf( object ) || object.userData.armatureBinding && editor.scene.getObjectByProperty( 'uuid', object.userData.armatureBinding.rig );
		// What this mode can work on, from what the pointer hit.
		const fit = object => rigMode ? rigOf( object ) : weights ? object.userData.armatureBinding && object : ! model.editMode || model.canEditTarget( object ) ? object : null;
		const curve = curveUnder( editor, frame, pointer.x, pointer.y, 12, object => ! hasRestriction( object, 'unselectable' ) && !! fit( object ) );
		const rect = this.layout.clientRect( frame );
		const hits = editor.selector.getPointerIntersects( { x: ( pointer.x - rect.left ) / rect.width, y: ( pointer.y - rect.top ) / rect.height }, frame.camera, frame );
		const object = [ curve, ...hits ].filter( Boolean ).map( hit => hit.object.userData.object || hit.object ).map( fit ).find( Boolean );
		status.textContent = object ? '' : rigMode ? 'No armature under the pointer.' : 'Nothing to switch to under the pointer.';
		if ( ! object || object === ( rigMode ? armature.rig : editor.selected ) && editor.selector.selection.length === 1 ) return;
		if ( rigMode ) armature.setMode( '' );
		editor.select( object );
		if ( rigMode ) armature.setMode( rigMode );
		else if ( weights ) this.setMode( 'weights' );
		this.refreshWorkspace();

	}

	openSelectionMenu() {

		const menu = this.selectionTools;
		if ( menu.matches( ':popover-open' ) ) { menu.hidePopover(); return; }
		const anchor = this.toolButtons.get( '' ).getBoundingClientRect();
		menu.style.left = Math.min( anchor.right + 4, window.innerWidth - 160 ) + 'px';
		menu.style.top = Math.min( anchor.top, window.innerHeight - 138 ) + 'px';
		menu.showPopover( { source: this.toolButtons.get( '' ) } );

	}

	chooseSelectionTool( tool ) {

		const model = this.editor.modeling;
		if ( this.mode ) this.setMode( '' );
		if ( tool === 'cycle' ) tool = selectionModes[ ( selectionModes.findIndex( option => option[ 0 ] === model.selectionTool ) + 1 ) % selectionModes.length ][ 0 ];
		model.setSelectionTool( tool );

	}

	refreshWorkspace() {

		this.refreshSelectTool?.();
		const model = this.editor.modeling;
		const edit = model.editMode;
		for ( const [ tool, button ] of this.selectionButtons ) button.setAttribute( 'aria-pressed', String( ! model.pen && ! model.knife && ! model.brush && ! model.adding && tool === model.selectionTool ) );
		this.selectionOp.title = 'Selection operation: ' + model.selectionOperation + ' (click to cycle)';
		this.selectionOp.setAttribute( 'aria-label', 'Selection operation: ' + model.selectionOperation );
		this.elementModes.hidden = ! edit || ! model.object || !! this.mode;
		for ( const [ mode, button ] of this.elementButtons ) {

			button.hidden = model.isPencilStroke && mode !== 'vertex';
			button.setAttribute( 'aria-pressed', String( mode === model.selectionMode && ! model.pen && ! model.knife && ! model.brush ) );

		}
		const rig = armatureOf( this.editor.selected );
		const available = rig && ! hasRestriction( rig, 'locked' ) && ! hasRestriction( rig, 'disabled' );
		for ( const option of this.modeSelect.options ) {

			if ( [ 'armature-edit', 'pose' ].includes( option.value ) ) {

				option.hidden = ! rig;
				option.disabled = ! available;

			} else if ( [ 'edit', 'sculpt' ].includes( option.value ) ) option.hidden = !! rig;
			else if ( option.value === 'weights' ) option.disabled = ! this.editor.selected?.userData.armatureBinding;

		}
		this.modeSelect.value = this.armature.mode || ( this.mode === 'weights' ? 'weights' : this.mode === 'paint' || this.pencilFromPaint ? 'paint' : edit && model.brush && model.brush !== 'freehand' && ! model.brushTool ? 'sculpt' : edit ? 'edit' : 'object' );
		this.modeSelect.title = this.modeSelect.selectedOptions[ 0 ].textContent;
		this.toolButtons.get( 'path' ).hidden = ! edit;
		this.creation.hidden = this.primary.hidden = ! edit || !! this.mode;
		this.actionMenu.hidden = ! edit || !! this.mode || ! model.object;
		this.modelOptions.replaceChildren();
		this.brushSettings.replaceChildren();
		const sculpt = model.brush && model.brush !== 'freehand';
		const pen = model.pen && ! model.adding;
		this.knifeButton.disabled = ! model.canEdit() || ! model.data?.faces?.length || !! model.data?.profile;
		this.knifeButton.setAttribute( 'aria-pressed', String( !! model.knife ) );
		const name = this.activeTool.label;
		const [ , selectionLabel, selectionGlyph ] = selectionModes.find( option => option[ 0 ] === model.selectionTool );
		const selectTool = this.toolButtons.get( '' );
		selectTool.disabled = !! this.armature.mode;
		selectTool.innerHTML = icon( selectionGlyph );
		selectTool.title = selectionLabel + ' · Selection tools';
		selectTool.setAttribute( 'aria-label', selectTool.title );
		this.panel.setAttribute( 'aria-label', 'Viewport tools · ' + name );
		for ( const [ mode, control ] of this.toolButtons ) control.setAttribute( 'aria-pressed', String( mode ? this.mode === mode : ! this.mode && ! model.pen && ! model.knife && ! model.brush && ! model.adding ) );
		for ( const [ kind, control ] of this.creationButtons ) control.setAttribute( 'aria-pressed', String( ! this.mode && model.adding && model.data?.kind === kind ) );
		this.penButton.setAttribute( 'aria-pressed', String( ! this.mode && pen ) );
		this.sculptButton.setAttribute( 'aria-pressed', String( ! this.mode && Boolean( sculpt ) ) );
		this.penButton.disabled = ! model.canEdit() || ! model.data?.faces?.length;
		this.sculptButton.hidden = !! this.armature.mode;
		this.sculptButton.disabled = edit && ( ! model.canEdit() || ! model.data?.points.length );
		this.editor.viewportSidebar?.refresh();
		this.editor.primitiveAdjustment?.refresh();
		this.editor.timeline?.syncBrush();
		this.editor.updateToolProperties?.();
		if ( sculpt && ! this.mode ) this.buildSculptProperties( this.brushSettings, false );
		if ( ! edit || this.mode ) return;
		for ( const { label, glyph, run, disabled, pressed } of model.actions() ) {

			if ( [ 'Topology pen', 'Polybuild (6)', 'Knife (K)', 'Sculpt brushes' ].includes( label ) ) continue;
			const control = modelButton( this.modelOptions, label, glyph, () => { this.actionMenu.open = false; this.run( run ); } , disabled );
			if ( pressed !== undefined ) control.setAttribute( 'aria-pressed', String( pressed ) );

		}
		if ( canRunMeshOperation( this.editor, model.object ) ) for ( const { label, glyph, run } of meshOperationActions( this.editor ) ) {

			modelButton( this.modelOptions, label, glyph, () => { this.actionMenu.open = false; run(); } );

		}

	}

	buildSculptProperties( host, detail ) {

		const model = this.editor.modeling;
		this.toolChoice( host, 'Sculpt brush', model.sculptBrushes, () => model.brush, value => {

			model.setBrush( value );
			this.editor.updateToolProperties?.( true );

		}, ! detail );
		for ( const [ key, label, glyph, minimum, maximum, step, fallback ] of [
			[ 'brushRadius', 'Brush radius (px)', 'brushWidth', 5, 250, 1, 50 ],
			[ 'brushStrength', 'Brush strength', 'opacity', .01, 1, .05, .5 ]
		] ) {

			const field = modelField( host, label, glyph, 'number', model[ key ] );
			Object.assign( field, { min: minimum, max: maximum, step } );
			field.onchange = () => {

				field.value = model[ key ] = THREE.MathUtils.clamp( field.valueAsNumber || fallback, minimum, maximum );
				if ( detail ) this.refreshWorkspace();
				else this.editor.updateToolProperties?.( true );
				this.editor.timeline?.syncBrush();

			};

		}

	}

	syncToolbar() {

		const show = this.editor.config.getKey( 'settings/viewportToolbar' ) !== false;
		this.geometryTools.hidden = ! show;
		this.restoreToolbar.hidden = show;

	}

	toggleToolbar() {

		this.editor.config.setKey( 'settings/viewportToolbar', this.geometryTools.hidden );
		this.syncToolbar();

	}

	collectMeasurements() {

		this.measurements = [];
		this.editor.scene.traverse( object => { if ( object.userData.measurement ) this.measurements.push( object ); } );

	}

	togglePencil() {

		this.setMode( this.mode === 'pencil' ? this.pencilFromPaint ? 'paint' : '' : 'pencil' );

	}

	setMode( mode ) {

		if ( mode ) this.armature.setMode( '' );
		if ( mode === 'mask' && ! canEditLightMask( this.editor.viewportSource ) ) mode = '';
		this.release();
		if ( this.mode === 'weights' ) this.weightPaint.stop();
		if ( mode === 'weights' && ! this.weightPaint.start( this.editor.selected ) ) mode = '';
		const wasPencil = this.mode === 'pencil';
		const wasPaint = this.mode === 'paint' || this.pencilFromPaint;
		this.pencilFromPaint = mode === 'pencil' && wasPaint;
		if ( mode === 'paint' && ! wasPaint && this.editor.viewportShading !== 'materials' ) {

			this.previousPaintShading = this.editor.viewportShading;
			this.editor.setViewportShading( 'materials' );

		} else if ( mode !== 'paint' && ! this.pencilFromPaint && this.previousPaintShading ) {

			if ( this.editor.viewportShading === 'materials' ) this.editor.setViewportShading( this.previousPaintShading );
			this.previousPaintShading = null;

		}
		this.mode = mode;
		if ( mode !== 'pencil' ) this.pencilReference = this.pencilPointer = null;
		if ( ! mode && ! wasPencil ) {

			const model = this.editor.modeling;
			model.selectionTool = 'select';
			model.knife = false;
			model.pen = false;
			model.penChain = null;
			model.brush = '';
			model.adding = false;

		}
		this.pathClosed = false;
		this.points = [];
		this.target = this.ruler = null;
		this.selected = - 1;
		this.status.textContent = '';
		this.readout.textContent = '';
		this.brushCursor = null;
		if ( mode === 'path' && ! this.editor.modeling.editMode ) {

			this.mode = '';
			this.editor.modeling.start( this.editor.selected );
			this.mode = mode;

		}
		this.editor.modeling.syncTool();
		if ( mode === 'mask' ) {

			this.maskSource = this.editor.viewportSource;
			this.maskIndex = undefined;
			this.readMask();

		} else {

			this.maskSource = null;
			if ( mode === 'measure' && this.editor.selected?.userData.measurement && ! hasRestriction( this.editor.selected, 'locked' ) ) {

				this.ruler = this.editor.selected;
				const data = this.ruler.userData.measurement;
				this.points = structuredClone( data.points );
				this.measure.unit = data.unit;
				this.measure.closed = data.closed;

			}

		}
		this.buildOptions();
		this.syncMaskControls();
		this.refreshWorkspace();
		this.render();

	}

	readMask() {

		const shapes = maskShapes( this.maskSource?.userData.projectionMask );
		this.maskIndex = Math.min( this.maskIndex ?? ( shapes.length ? 0 : -1 ), shapes.length - 1 );
		if ( this.maskLayers ) {

			this.maskLayers.replaceChildren( ...shapes.map( ( shape, i ) => new Option( shape.name, i ) ), new Option( 'New outline', -1 ) );
			this.maskLayers.value = this.maskIndex;

		}
		const mask = shapes[ this.maskIndex ];
		this.points = structuredClone( mask?.points || [] );
		this.maskMode = mask?.mode || 'inside';
		this.selected = - 1;
		this.syncMaskMode();

	}

	syncMaskMode() {

		if ( ! this.maskSelect ) return;
		this.maskSelect.value = this.maskMode;
		this.maskButtons?.forEach( ( button, index ) => button.setAttribute( 'aria-pressed', String( this.maskMode === [ 'inside', 'cutout' ][ index ] ) ) );

	}

	buildOptions() {

		const pencil = this.mode === 'pencil';
		this.controls = this.pencilControls;
		this.status = this.pencilStatus;
		this.regularControls.replaceChildren();
		this.pencilControls.replaceChildren();
		this.regularStatus.textContent = this.pencilStatus.textContent = '';
		const parent = this.controls;
		this.maskLayers = this.maskSelect = this.maskButtons = this.finishButton = this.removeButton = null;
		this.cursorFields = null;
		if ( this.armature.editing ) {

			modelButton( parent, 'Add Bone at Cursor', 'add', () => this.run( () => this.armature.addRoot() ) );
			modelButton( parent, 'Extrude Bone', 'extrude', () => this.run( () => this.armature.extrude() ) );
			const cuts = modelField( parent, 'Subdivision cuts', 'extrude', 'number', this.armature.subdivideCuts );
			cuts.min = 1;
			cuts.max = 16;
			cuts.step = 1;
			cuts.onchange = () => { this.armature.subdivideCuts = cuts.valueAsNumber; };
			modelButton( parent, 'Subdivide Bones', 'extrude', () => this.run( () => this.armature.changeTopology( 'subdivide' ) ) );
			modelButton( parent, 'Symmetrize Bones', 'symmetrize', () => this.run( () => this.armature.changeTopology( 'symmetrize' ) ) );
			const mirror = modelField( parent, 'X-Axis Mirror', 'symmetrize', 'checkbox', this.editor.config.getKey( 'settings/armatureMirrorX' ) );
			mirror.onchange = () => this.editor.config.setKey( 'settings/armatureMirrorX', mirror.checked );
			modelButton( parent, 'Delete Bones', 'delete', () => this.editor.keymap.run( 'deleteBones' ) );
			return;

		}
		if ( this.armature.mode === 'pose' ) {

			this.poseGrab.buildControls( parent );
			modelButton( parent, 'Clear Pose Transforms', 'undo', () => this.run( () => this.armature.clearPose( 'all' ) ) );
			return;

		}
		if ( ! this.mode ) return;
		if ( this.mode === 'weights' ) {

			this.weightPaint.buildControls( parent );
			return;

		}
		if ( this.mode === 'joints' ) {

			this.jointPen.buildControls( parent );
			return;

		}
		if ( this.mode === 'cursor' ) {

			this.cursorFields = [ 'X', 'Y', 'Z' ].map( ( axis, index ) => {

				const field = modelField( parent, 'Cursor ' + axis, 'pivotOrigin', 'number', this.editor.cursor.getComponent( index ).toFixed( 3 ) );
				field.step = 'any';
				field.onchange = () => {

					if ( Number.isFinite( field.valueAsNumber ) ) this.editor.setCursor( this.editor.cursor.clone().setComponent( index, field.valueAsNumber ) );
					field.value = this.editor.cursor.getComponent( index ).toFixed( 3 );

				};
				return field;

			} );
			return;

		}
		if ( this.mode === 'mask' ) {

			this.maskSelect = select( parent, 'Light mask mode', [ [ 'inside', 'Light inside' ], [ 'cutout', 'Block inside' ] ] );
			this.maskSelect.className = 'viewport-mask-mode-select';
			this.maskButtons = [ 'inside', 'cutout' ].map( mode => {

				const button = modelButton( parent, mode === 'inside' ? 'Light inside' : 'Block inside', mode === 'inside' ? 'toolMask' : 'maskCutout',
					() => { this.maskMode = mode; this.syncMaskMode(); this.draw(); } );
				button.classList.add( 'viewport-mask-mode-button' );
				return button;

			} );
			this.syncMaskMode();
			this.maskSelect.onchange = () => { this.maskMode = this.maskSelect.value; this.syncMaskMode(); this.draw(); };
			this.maskLayers = select( parent, 'Mask shape', [] );
			this.maskLayers.onchange = () => { this.maskIndex = Number( this.maskLayers.value ); this.readMask(); this.draw(); };
			this.readMask();
			modelButton( parent, 'New outline', 'add', () => { this.maskIndex = -1; this.readMask(); this.draw(); } );
			modelButton( parent, 'Open 2D mask editor', 'editMode', () => openMaskEditor( this.editor, this.maskSource ) );
			modelButton( parent, 'Delete mask shape', 'delete', () => this.run( () => {

				if ( this.maskIndex < 0 ) return;
				const shapes = maskShapes( this.maskSource.userData.projectionMask );
				shapes.splice( this.maskIndex, 1 );
				setLightMask( this.editor, this.maskSource, shapes.length ? { shapes } : null );
				this.render();

			} ) );
			this.finishButton = modelButton( parent, 'Apply mask', 'apply', () => this.run( () => this.finish() ) );

		} else if ( this.mode === 'measure' ) {

			this.buildMeasureProperties( parent, true );
			this.finishButton = modelButton( parent, 'Save ruler', 'save', () => this.run( () => this.finish() ) );
			modelButton( parent, 'New ruler', 'add', () => { this.ruler = null; this.points = []; this.selected = - 1; this.draw(); } );

		} else if ( this.mode === 'pencil' ) {

			const tools = [
				[ 'vector', 'Draw editable stroke', 'freehandDraw' ],
				[ 'redraw', 'Redraw curves', 'toolPath' ],
				[ 'splats', 'Draw Pencil splats', 'pencilSplats' ],
				[ 'texture', 'Paint mesh texture', 'brush' ],
				[ 'erase', 'Erase mesh texture', 'erase' ],
				[ 'eraseStroke', 'Erase pencil strokes', 'remove' ]
			];
			const toolbar = element( 'div', parent );
			toolbar.className = 'pencil-tool-buttons';
			const picker = element( 'details', parent );
			picker.className = 'pencil-tool-picker';
			const summary = element( 'summary', picker );
			const [ , label, glyph ] = tools.find( ( [ tool ] ) => tool === this.pencilTool );
			summary.innerHTML = icon( glyph );
			summary.title = 'Pencil tool · ' + label;
			summary.setAttribute( 'aria-label', summary.title );
			const menu = element( 'div', picker );
			menu.className = 'pencil-stroke-options';
			for ( const target of [ toolbar, menu ] ) for ( const [ tool, name, glyph ] of tools ) {

				const button = modelButton( target, name, glyph, () => {

					this.pencilTool = tool;
					this.buildOptions();
					this.draw();
					if ( target === menu ) this.pencilControls.querySelector( '.pencil-tool-picker > summary' ).focus();

				} );
				button.setAttribute( 'aria-pressed', String( this.pencilTool === tool ) );

			}
			this.quickPencilPalette = brushPalette( this.editor, parent, () => { this.detailPencilPalette?.refresh(); this.draw(); }, {
				singleRow: true, quick: true,
				addPlacementControls: this.pencilUsesPlacement() ? controls => this.buildPencilAttachmentControls( controls, true ) :
					this.pencilTool === 'redraw' ? controls => this.buildPencilLock( controls ) : undefined
			} );

		} else {

			if ( this.mode === 'path' ) {

				modelField( parent, 'Color', 'color', 'color', this.brush.color ).oninput = event => { this.brush.color = event.target.value; };
				this.finishButton = modelButton( parent, 'Save path', 'save', () => this.run( () => this.finish() ) );

			}
			else {

				this.buildPaintProperties( parent, true );

			}

		}
		if ( this.mode !== 'paint' && this.mode !== 'pencil' ) this.removeButton = modelButton( parent, 'Remove point', 'remove', () => this.removePoint() );
		this.editor.updateToolProperties?.( true );

	}

	pencilUsesPlacement() {

		return this.pencilTool === 'vector' || this.pencilTool === 'splats';

	}

	pencilChoice( controls, label, key, options, quick ) {

		const read = () => this.editor.config.getKey( key ) || options[ 0 ][ 0 ];
		const write = value => {

			this.editor.config.setKey( key, value );
			for ( const refresh of this.pencilChoiceControls.querySelectorAll( 'select, button[data-pencil-choice]' ) ) refresh.refreshPencilChoice?.();
			for ( const refresh of this.pencilToolPanel?.querySelectorAll( 'select' ) || [] ) refresh.refreshPencilChoice?.();
			this.draw();

		};
		this.toolChoice( controls, label, options, read, write, quick );

	}

	toolChoice( controls, label, options, read, write, quick ) {

		if ( quick ) return pencilDropdown( controls, label, options, read, write );
		const field = element( 'label', controls );
		const caption = label.replace( /^Pencil /, '' );
		element( 'span', field, caption[ 0 ].toUpperCase() + caption.slice( 1 ) );
		const input = select( field, label, options );
		input.refreshPencilChoice = () => { input.value = read(); };
		input.refreshPencilChoice();
		input.onchange = () => { write( input.value ); input.blur(); };
		return input.refreshPencilChoice;

	}

	buildPencilLock( controls ) {

		this.pencilChoiceControls = controls;
		this.pencilReferenceButton = modelButton( controls, 'Lock or release Pencil reference', 'lock', () => this.togglePencilReference() );
		this.refreshPencilReferenceButton();

	}

	// After Pencil settings change elsewhere, such as in the Curve Editor.
	refreshPencil() {

		for ( const palette of [ 'quickPencilPalette', 'detailPencilPalette' ] ) this[ palette ]?.refresh();
		this.draw();

	}

	togglePencilRedraw() {

		const redrawing = this.mode === 'pencil' && this.pencilTool === 'redraw';
		this.pencilTool = redrawing ? 'vector' : 'redraw';
		if ( this.mode !== 'pencil' ) return this.setMode( 'pencil' );
		this.buildOptions();
		this.draw();

	}

	buildPencilAttachmentControls( controls, quick = false ) {

		if ( quick ) this.buildPencilLock( controls );
		this.pencilChoice( controls, 'Pencil attachment target', 'settings/pencilStrokeDepth', [
			[ 'off', 'No attachment', 'unlink' ], [ 'segment', 'Any segment', 'link' ],
			[ 'first', 'Stroke starts', 'pivotOrigin' ], [ 'ends', 'Stroke ends', 'splitTool' ]
		], quick );
		this.pencilChoice( controls, 'Pencil drawing plane', 'settings/pencilDrawingPlane', [
			[ 'placement', 'Follow placement', 'placePlane' ], [ 'view', 'View at start', 'placeView' ],
			[ 'upright', 'Upright from start', 'orientGlobal' ], [ 'top', 'Top from start', 'toolGrid' ],
			[ 'front', 'Front from start', 'faceSelect' ], [ 'side', 'Side from start', 'edgeSelect' ],
			[ 'strokeDepth', 'Follow stroke depth', 'toolPath' ]
		], quick );
		this.pencilChoice( controls, 'Pencil release attachment', 'settings/pencilReleaseAttach', [
			[ 'near', 'Attach to nearby strokes', 'target' ], [ 'screen', 'Attach to nearest on screen', 'preview' ],
			[ 'off', 'Don\'t attach on release', 'unlink' ]
		], quick );

	}

	buildPencilStrokeControls( controls ) {

		this.pencilChoice( controls, 'Pencil attach points', 'settings/pencilAttachPoints', [
			[ 'ends', 'Attach first and last' ], [ 'first', 'Attach first only' ], [ 'all', 'Attach all points' ]
		] );
		for ( const [ label, glyph, key ] of [
			[ 'Pencil plane guide', 'plane', 'settings/pencilPlaneGuide' ],
			[ 'Pencil height guide', 'pivotBottom', 'settings/pencilHeightGuide' ]
		] ) {

			modelField( controls, label, glyph, 'checkbox', this.editor.config.getKey( key ) !== false ).onchange = event => {

				this.editor.config.setKey( key, event.target.checked );
				this.draw();

			};

		}

	}

	// The choices for the current tool, for the Shift+Space tool pie:
	// [label, glyph, apply, active, disabled, brushPreset?].
	toolPie() {

		const editor = this.editor, model = editor.modeling;
		const curvePie = editor.timeline?.toolPie(); // the pointer is over animation curves
		if ( curvePie ) return curvePie;
		const refreshBrush = () => {

			for ( const palette of [ 'quickPencilPalette', 'detailPencilPalette', 'quickPaintPalette', 'detailPaintPalette' ] ) this[ palette ]?.refresh();
			this.draw();

		};
		const presets = ( brush, tips, expressive ) => tips.map( tip => [ tip.name, 'brush', () => {

			applyBrushTip( brush, tip, expressive );
			refreshBrush();

		}, brush.name === tip.name, false, tip ] );
		const selection = selectionModes.map( ( [ tool, label, glyph ] ) => [ label, glyph, () => this.chooseSelectionTool( tool ),
			! this.mode && model.selectionTool === tool ] );
		if ( this.mode === 'pencil' ) return { label: 'Pencil brush', choices: presets( pencilBrush( editor ), pencilTips, false ) };
		if ( this.mode === 'paint' ) return { label: 'Paint brush', choices: presets( this.brush, paintTips, true ) };
		if ( ! this.mode && model.isSculpting ) return { label: 'Sculpt brush', choices: model.sculptBrushes.map( ( [ id, label, glyph ] ) => [ label, glyph, () => {

			model.setBrush( id );
			editor.updateToolProperties?.( true );

		}, model.brush === id ] ) };
		if ( ! this.mode && model.editMode && model.object ) return { label: 'Select', choices: [
			...[ 'vertex', 'edge', 'face' ].map( mode => [ mode[ 0 ].toUpperCase() + mode.slice( 1 ) + ' select', mode + 'Select',
				() => model.setSelectionMode( mode ), model.selectionMode === mode ] ),
			...selection
		] };
		const transform = { translate: [ 'Move', 'move' ], rotate: [ 'Rotate', 'rotate' ], scale: [ 'Scale', 'scale' ], combined: [ 'Transform', 'transformCombined' ] };
		return { label: 'Tool', choices: [
			...Object.entries( transform ).map( ( [ mode, [ label, glyph ] ] ) => [ label, glyph, () => {

				if ( this.mode ) this.setMode( '' );
				editor.signals.transformModeChanged.dispatch( mode );

			}, ! this.mode && editor.transformGizmoMode === mode ] ),
			...selection
		] };

	}

	get toolPropertiesMode() {

		if ( [ 'pencil', 'measure', 'paint' ].includes( this.mode ) ) return this.mode;
		if ( ! this.mode && this.editor.modeling.brush && this.editor.modeling.brush !== 'freehand' ) return 'sculpt';
		return '';

	}

	// The tool in use, named as the tool strip names it, for the Active Tool panel.
	get activeTool() {

		const model = this.editor.modeling;
		const sculpt = model.brush && model.brush !== 'freehand';
		const pen = model.pen && ! model.adding;
		const [ , selectionLabel, selectionGlyph ] = selectionModes.find( option => option[ 0 ] === model.selectionTool ) ?? selectionModes[ 0 ];
		if ( this.armature.mode ) return { label: this.modeSelect.title, glyph: 'toolSelect' };
		if ( this.mode ) return { label: { cursor: '3D Cursor', mask: 'Light mask', measure: 'Measure', pencil: 'Pencil', path: 'Surface path', paint: 'Surface paint', weights: 'Weight paint', joints: 'Joint Pen' }[ this.mode ] ?? this.mode,
			glyph: { cursor: 'pivotOrigin', mask: 'toolMask', measure: 'toolMeasure', pencil: 'freehandDraw', path: 'toolPath', paint: 'surfaceBrush', weights: 'surfaceBrush', joints: 'jointPen' }[ this.mode ] ?? 'toolSelect' };
		if ( sculpt ) return { label: 'Sculpt · ' + ( model.sculptBrushes.find( ( [ id ] ) => id === model.brush )?.[ 1 ] || model.brush ), glyph: 'sculptTool' };
		if ( model.knife ) return { label: 'Knife', glyph: 'knifeTool' };
		if ( pen ) return { label: 'Topology pen', glyph: 'topologyPen' };
		if ( model.brush === 'freehand' ) return { label: 'Freehand', glyph: 'freehandDraw' };
		if ( model.adding ) return { label: { path: 'Draw path', shape: 'Draw shape', mesh: 'Build mesh' }[ model.data?.kind ] ?? 'Draw', glyph: { path: 'pathDraw', shape: 'shapeDraw', mesh: 'meshBuild' }[ model.data?.kind ] ?? 'pathDraw' };
		return { label: selectionLabel, glyph: selectionGlyph };

	}

	// Select and the transform gizmo, as Blender's Move tool shows them: the
	// gizmo, what dragging empty space does, and how transforms orient, pivot
	// and snap. The settings are the toolbar's, so both stay in step.
	buildSelectToolProperties( host ) {

		const editor = this.editor, model = editor.modeling, config = editor.config;
		const change = ( key, value ) => {

			config.setKey( 'settings/' + key, value );
			editor.signals.transformSettingsChanged.dispatch( key );

		};
		const refreshers = [];
		const choice = ( label, options, read, write ) => refreshers.push( this.toolChoice( host, label, options, read, write ) );
		choice( 'Gizmo', [
			[ 'translate', 'Move', 'move' ], [ 'rotate', 'Rotate', 'rotate' ], [ 'scale', 'Scale', 'scale' ], [ 'combined', 'Transform', 'transformCombined' ]
		], () => editor.transformGizmoMode || 'translate', mode => editor.signals.transformModeChanged.dispatch( mode ) );
		choice( 'Drag', selectionModes.map( ( [ value, label, glyph ] ) => [ value, value === 'select' ? 'Tweak' : label, glyph ] ),
			() => model.selectionTool, tool => this.chooseSelectionTool( tool ) );
		if ( model.editMode && model.object ) choice( 'Selection', [ 'set', 'extend', 'subtract', 'toggle', 'intersect' ].map( value => [ value, value[ 0 ].toUpperCase() + value.slice( 1 ), 'selectOperation' ] ),
			() => model.selectionOperation, value => { model.selectionOperation = value; model.changed(); } );
		choice( 'Orientation', transformOrientations,
			() => config.getKey( 'settings/transformOrientation' ) || 'global', value => change( 'transformOrientation', value ) );
		choice( 'Pivot', [ ...transformPivots, ...extraTransformPivots ],
			() => config.getKey( 'settings/transformPivot' ) || 'median', value => change( 'transformPivot', value ) );
		const snapping = modelField( host, 'Snapping', 'magnet', 'checkbox', config.getKey( 'settings/transformSnap' ) != null );
		snapping.onchange = () => { if ( snapping.checked !== ( config.getKey( 'settings/transformSnap' ) != null ) ) editor.toggleTransformSnap?.(); };
		refreshers.push( () => { snapping.checked = config.getKey( 'settings/transformSnap' ) != null; } );
		// Keep the fields current while this panel is the one shown.
		this.refreshSelectTool = () => { if ( host.isConnected ) refreshers.forEach( refresh => refresh() ); };
		if ( ! this.selectToolSignals ) {

			this.selectToolSignals = true;
			const refresh = () => this.refreshSelectTool?.();
			editor.signals.transformModeChanged.add( refresh );
			editor.signals.transformSettingsChanged.add( refresh );

		}

	}

	buildToolProperties( host ) {

		this.pencilToolPanel = host;
		this.detailPencilPalette = null;
		host.replaceChildren();
		const mode = this.toolPropertiesMode;
		const heading = element( 'div', host );
		heading.className = 'active-tool-name';
		const { label, glyph } = this.activeTool;
		heading.innerHTML = icon( glyph );
		element( 'span', heading, label[ 0 ].toUpperCase() + label.slice( 1 ) );
		if ( ! mode ) return this.buildSelectToolProperties( host );
		if ( mode === 'pencil' ) {

			this.detailPencilPalette = brushPalette( this.editor, host, () => { this.quickPencilPalette?.refresh(); this.draw(); }, {
				strokeOptions: this.pencilUsesPlacement() || this.pencilTool === 'redraw', curveCleanup: [ 'vector', 'redraw' ].includes( this.pencilTool ),
				dabSpacing: ! [ 'vector', 'redraw' ].includes( this.pencilTool ),
				taper: this.pencilUsesPlacement(),
				addStrokeControls: this.pencilTool === 'redraw' ? undefined : controls => { this.buildPencilAttachmentControls( controls ); this.buildPencilStrokeControls( controls ); }
			} );

		} else if ( mode === 'measure' ) {

			this.buildMeasureProperties( host, false );
			modelField( host, 'Bind to mesh', 'link', 'checkbox', this.measure.bind ).onchange = event => { this.measure.bind = event.target.checked; };
			modelField( host, 'Snap vertices', 'snapVertex', 'checkbox', this.measure.snap ).onchange = event => { this.measure.snap = event.target.checked; };
			const known = modelField( host, 'Known length', 'toolMeasure', 'number', '' );
			known.min = '0';
			modelButton( host, 'Calibrate units', 'calibrate', () => this.run( () => this.calibrate( known.valueAsNumber ) ) );

		} else if ( mode === 'paint' ) {

			this.buildPaintProperties( host, false );
			if ( [ 'vector', 'splat' ].includes( this.brush.output ) ) {

				const field = element( 'label', host );
				element( 'span', field, 'Stroke placement' );
				const placement = select( field, 'Stroke placement', [ [ 'surface', 'Surface' ], [ 'view', 'View plane' ] ] );
				placement.value = this.brush.placement;
				placement.onchange = () => { this.brush.placement = placement.value; };

			}

		} else {

			this.buildSculptProperties( host, true );

		}

	}

	buildMeasureProperties( host, quick ) {

		const sync = quick ? 'measureUnitsQuick' : 'measureUnitsDetail';
		this[ sync ] = this.toolChoice( host, 'Measurement units', Object.keys( lengthUnits ).map( name => [ name, name, 'toolMeasure' ] ),
			() => this.measure.unit, value => {

				this.measure.unit = value;
				this.measureUnitsQuick?.();
				this.measureUnitsDetail?.();
				if ( this.ruler ) this.finish();
				this.draw();

			}, quick );
		const closed = modelField( host, 'Closed', 'toolMask', 'checkbox', this.measure.closed );
		this[ quick ? 'measureClosed' : 'measureClosedDetail' ] = closed;
		closed.onchange = () => { this.setMeasureClosed( closed.checked ); if ( this.ruler ) this.finish(); this.draw(); };

	}

	setMeasureClosed( value ) {

		this.measure.closed = value;
		if ( this.measureClosed ) this.measureClosed.checked = value;
		if ( this.measureClosedDetail ) this.measureClosedDetail.checked = value;

	}

	buildPaintProperties( host, quick ) {

		this.toolChoice( host, 'Brush output', [
			[ 'surface', 'Surface dabs', 'surfaceBrush' ], [ 'vector', 'Vector stroke', 'freehandDraw' ],
			[ 'texture', 'Texture paint', 'brush' ], [ 'splat', 'Gaussian splats', 'pencilSplats' ]
		], () => this.brush.output, value => { this.brush.output = value; this.buildOptions(); }, quick );
		const other = quick ? 'detailPaintPalette' : 'quickPaintPalette';
		this[ quick ? 'quickPaintPalette' : 'detailPaintPalette' ] = brushPalette( this.editor, host, () => { this[ other ]?.refresh(); this.draw(); }, {
			brush: this.brush, tipSet: paintTips, presetsKey: 'settings/paintPresets', expressive: true, label: 'Paint brush palette',
			singleRow: quick, quick, taper: false, dabSpacing: this.brush.output !== 'vector'
		} );

	}

	pencilPlacementSettings() {

		const { config } = this.editor;
		const target = config.getKey( 'settings/pencilStrokeDepth' ) || 'off';
		return {
			depthTarget: target === 'off' && this.pencilReference?.path ? 'segment' : target,
			attachPoints: config.getKey( 'settings/pencilAttachPoints' ) || 'ends',
			orientation: config.getKey( 'settings/pencilDrawingPlane' ) || 'placement'
		};

	}

	get canLockPencilReference() {

		return ( this.mode === 'pencil' && ( this.pencilUsesPlacement() || this.pencilTool === 'redraw' ) || this.editor.modeling.sculptsUnderPointer && ! this.editor.modeling.drag ) && ! this.pointer &&
			! this.editor.modalTransform?.active && ! this.editor.flyControls?.active && ! this.editor.editWorkspace?.exclusive;

	}

	refreshPencilReferenceButton() {

		const button = this.pencilReferenceButton;
		if ( ! button?.isConnected ) return;
		const shortcut = this.editor.keymap?.combo( 'pencilReference' );
		button.title = ( this.pencilReference ? 'Release Pencil reference' : 'Lock Pencil reference' ) + ( shortcut ? ' · ' + formatCombo( shortcut ) : '' );
		button.setAttribute( 'aria-pressed', String( !! this.pencilReference ) );

	}

	clearPencilReference() {

		this.pencilReference = null;
		this.status.textContent = '';
		this.refreshPencilReferenceButton();
		this.draw();

	}

	togglePencilReference( pointer = this.pencilPointer ) {

		if ( ! this.canLockPencilReference || this.editor.motionCurves?.toggleHold() ) return;
		if ( this.editor.modeling.sculptsUnderPointer ) { this.editor.modeling.toggleBrushTarget(); return; }
		if ( this.pencilReference ) { this.clearPencilReference(); return; }
		const frame = pointer && this.layout.at( pointer.x, pointer.y );
		if ( ! frame?.director ) return;
		const { x, y } = pointer;
		const { scene } = this.editor;
		scene.updateMatrixWorld( true );
		if ( this.pencilTool === 'redraw' ) {

			const curve = this.pickRedraw( frame, x, y );
			if ( curve ) this.pencilReference = { object: curve.object, ground: false, path: true, normal: null, point: curve.object.worldToLocal( curve.point.clone() ) };
			this.status.textContent = curve ? '' : 'Point at a curve to hold it.';
			this.refreshPencilReferenceButton();
			this.draw();
			return;

		}
		const surface = this.brushSurface( { surfaces: paintSurfaces( scene ), diameter: pencilBrush( this.editor ).size }, frame, x, y, true, true );
		const path = this.pickPencilStroke( frame, x, y, 16, 'segment' );
		const depth = point => -point.clone().applyMatrix4( frame.camera.matrixWorldInverse ).z;
		const hit = path && ( ! surface || depth( path.point ) <= depth( surface.hit.point ) + .002 ) ? path : null;
		const ground = ! hit && ! surface;
		const point = hit?.point || surface?.hit.point ||
			rayToView( this.ray, this.layout, frame, x, y ).ray.intersectPlane( pencilGroundPlane, new THREE.Vector3() );
		if ( ! point ) {

			this.status.textContent = 'The pointer ray does not reach the ground plane.';
			return;

		}
		const object = hit?.object || surface?.source || scene;
		const normal = ground ? pencilGroundPlane.normal.clone() : surface && ! hit ? this.pencilSurfaceNormal( surface.hit, frame ) : null;
		this.pencilReference = {
			object, ground, path: !! hit, point: object.worldToLocal( point.clone() ),
			normal: normal?.applyNormalMatrix( new THREE.Matrix3().getNormalMatrix( object.matrixWorld.clone().invert() ) )
		};
		this.status.textContent = '';
		this.refreshPencilReferenceButton();
		this.draw();

	}

	resizeBrush( factor ) {

		const model = this.editor.modeling, curves = this.editor.timeline?.sculptsCurves;
		if ( ! curves && this.mode === 'pencil' ) {

			const brush = pencilBrush( this.editor );
			const next = Math.round( brush.size * factor );
			brush.size = THREE.MathUtils.clamp( next === brush.size ? next + Math.sign( factor - 1 ) : next, 1, 256 );
			this.buildOptions();

		} else if ( ! curves && this.mode === 'paint' ) {

			const next = Math.round( this.brush.size * factor );
			this.brush.size = THREE.MathUtils.clamp( next === this.brush.size ? next + Math.sign( factor - 1 ) : next, 1, 256 );
			this.buildOptions();

		} else if ( curves || model.brush && model.brush !== 'freehand' || model.selectionTool === 'circle' ) {

			model.brushRadius = THREE.MathUtils.clamp( Math.round( model.brushRadius * factor ), 5, 250 );
			this.refreshWorkspace();
			this.editor.updateToolProperties?.( true );

		}
		this.draw();
		model.draw();

	}

	adjustBrushStrength( delta ) {

		const model = this.editor.modeling, curves = this.editor.timeline?.sculptsCurves;
		if ( ! curves && this.mode === 'pencil' ) {

			const brush = pencilBrush( this.editor );
			brush.strength = Math.round( THREE.MathUtils.clamp( brush.strength + delta, .01, 1 ) * 100 ) / 100;
			this.buildOptions();

		} else if ( ! curves && this.mode === 'paint' ) {

			this.brush.opacity = Math.round( THREE.MathUtils.clamp( this.brush.opacity + delta, .01, 1 ) * 100 ) / 100;
			this.buildOptions();

		} else if ( curves || model.brush && model.brush !== 'freehand' ) {

			model.brushStrength = Math.round( THREE.MathUtils.clamp( model.brushStrength + delta, .01, 1 ) * 100 ) / 100;
			this.refreshWorkspace();
			this.editor.updateToolProperties?.( true );

		}
		this.draw(); model.draw();

	}

	run( action ) {

		try { this.status.textContent = ''; action(); }
		catch ( error ) { this.status.textContent = error.message; }

	}

	removePoint() {

		if ( ! this.points.length ) return;
		this.points.splice( this.selected < 0 ? this.points.length - 1 : this.selected, 1 );
		this.selected = - 1;
		if ( this.mode === 'measure' && this.ruler ) this.finish();
		this.draw();

	}

	finish() {

		const minimum = this.mode === 'mask' || this.mode === 'measure' && this.measure.closed ? 3 : 2;
		if ( this.mode === 'paint' || this.mode === 'pencil' || this.points.length < minimum ) return;
		const editor = this.editor;
		if ( this.mode === 'mask' ) {

			const shapes = maskShapes( this.maskSource.userData.projectionMask );
			const index = this.maskIndex < 0 ? shapes.length : this.maskIndex;
			shapes[ index ] = { name: shapes[ index ]?.name || 'Mask ' + ( index + 1 ), mode: this.maskMode, points: structuredClone( this.points ) };
			this.maskIndex = index;
			setLightMask( editor, this.maskSource, { shapes } );
			this.render();

		} else if ( this.mode === 'measure' ) {

			const measurement = { points: structuredClone( this.points ), unit: this.measure.unit, closed: this.measure.closed };
			if ( this.ruler && ! hasRestriction( this.ruler, 'locked' ) ) {

				const userData = { ...this.ruler.userData, measurement };
				const command = new SetValueCommand( editor, this.ruler, 'userData', userData );
				command.updatable = false;
				editor.execute( command, 'Edit ruler' );

			} else {

				const ruler = new THREE.Group();
				ruler.name = 'Ruler';
				ruler.userData.measurement = measurement;
				editor.execute( new AddObjectCommand( editor, ruler ) );
				this.ruler = ruler;

			}
			this.render();

		} else {

			if ( ! this.target || hasRestriction( this.target, 'locked' ) ) return;
			const points = this.samplePath();
			editor.execute( new AddObjectCommand( editor, surfacePath( points, this.brush.color, this.pathClosed ), this.target ) );
			this.points = [];
			this.pathClosed = false;
			this.target = null;
			this.selected = - 1;
			this.render();

		}

	}

	samplePath() {

		const frame = this.layout.frames.find( frame => frame.key === this.pathView );
		if ( ! frame ) throw new Error( 'Return to the view where you placed the path.' );
		const bounds = this.editor.renderer.domElement.getBoundingClientRect();
		const points = [ this.points[ 0 ] ];
		const segments = this.pathClosed ? this.points.length + 1 : this.points.length;
		for ( let i = 1; i < segments; i ++ ) {

			const a = this.visiblePoint( frame, this.points[ i - 1 ] );
			const b = this.visiblePoint( frame, this.points[ i % this.points.length ] );
			if ( ! a || ! b ) throw new Error( 'Frame the whole path in the viewport before saving it.' );
			const steps = Math.ceil( Math.hypot( b[ 0 ] - a[ 0 ], b[ 1 ] - a[ 1 ] ) / 6 );
			for ( let j = 1; j < steps; j ++ ) {

				const x = bounds.left + THREE.MathUtils.lerp( a[ 0 ], b[ 0 ], j / steps );
				const y = bounds.top + THREE.MathUtils.lerp( a[ 1 ], b[ 1 ], j / steps );
				if ( this.layout.at( x, y ) !== frame ) throw new Error( 'Frame the whole path in the viewport before saving it.' );
				rayToView( this.ray, this.layout, frame, x, y );
				const hit = meshHit( this.ray, this.editor.scene );
				if ( hit?.object !== this.target ) throw new Error( 'A segment leaves the mesh. Add points around the gap.' );
				points.push( localSurfacePoint( hit, this.ray ) );

			}
			if ( i < this.points.length ) points.push( this.points[ i ] );

		}
		return points;

	}

	calibrate( value ) {

		const { scene } = this.editor;
		const points = worldMeasurePoints( THREE, scene, this.ruler, this.points );
		const length = measurementLength( points, this.measure.closed );
		if ( ! Number.isFinite( value ) || value <= 0 || length <= 0 ) throw new Error( 'Enter a positive known length for a ruler with two or more points.' );
		const command = new SetValueCommand( this.editor, scene, 'userData', {
			...scene.userData, metersPerUnit: value * lengthUnits[ this.measure.unit ] / length
		} );
		command.updatable = false;
		this.editor.execute( command, 'Calibrate measurement units' );
		this.draw();

	}

	project( world, frame ) {

		const p = world.clone().applyMatrix4( frame.camera.matrixWorldInverse );
		if ( p.z >= 0 ) return;
		p.applyMatrix4( frame.camera.projectionMatrix );
		const { rect } = frame;
		return [ rect.x + ( p.x + 1 ) / 2 * rect.width, rect.y + ( 1 - p.y ) / 2 * rect.height ];

	}

	visiblePoint( frame, point ) {

		if ( this.mode === 'mask' ) {

			const { rect } = frame;
			return [ rect.x + point[ 0 ] * rect.width, rect.y + point[ 1 ] * rect.height ];

		}
		if ( this.mode === 'measure' ) return this.project( worldMeasurePoints( THREE, this.editor.scene, this.ruler, [ point ] )[ 0 ], frame );
		if ( this.target ) return this.project( this.target.localToWorld( new THREE.Vector3( ...point ) ), frame );

	}

	nearestHandle( frame, x, y ) {

		const rect = this.layout.clientRect( frame );
		const cursor = [ x - rect.left + rect.x, y - rect.top + rect.y ];
		let nearest = 10, index = - 1;
		this.points.forEach( ( point, i ) => {

			const pixel = this.visiblePoint( frame, point );
			if ( ! pixel ) return;
			const distance = Math.hypot( pixel[ 0 ] - cursor[ 0 ], pixel[ 1 ] - cursor[ 1 ] );
			if ( distance < nearest ) { nearest = distance; index = i; }

		} );
		return index;

	}

	measurePoint( frame, x, y ) {

		rayToView( this.ray, this.layout, frame, x, y );
		const hit = meshHit( this.ray, this.editor.scene );
		if ( ! hit ) {

			const floor = this.ray.ray.intersectPlane( new THREE.Plane( new THREE.Vector3( 0, 1, 0 ) ), new THREE.Vector3() );
			return floor && makeMeasurePoint( floor, null, this.ruler );

		}
		let point = hit.point;
		if ( this.measure.snap ) {

			const rect = this.layout.clientRect( frame );
			const cursor = [ x - rect.left + rect.x, y - rect.top + rect.y ];
			let closest = 14;
			for ( const index of [ hit.face.a, hit.face.b, hit.face.c ] ) {

				const vertex = hit.object.localToWorld( hit.object.getVertexPosition( index, new THREE.Vector3() ) );
				const pixel = this.project( vertex, frame );
				if ( ! pixel ) continue;
				const distance = Math.hypot( pixel[ 0 ] - cursor[ 0 ], pixel[ 1 ] - cursor[ 1 ] );
				if ( distance < closest ) { closest = distance; point = vertex; }

			}

		}
		return makeMeasurePoint( point, this.measure.bind ? hit.object : null, this.ruler );

	}

	pointerDown( event ) {

		if ( this.placeCursor( event ) ) return;
		if ( this.editor.controls?.navigationGesture( event ) ) return;
		if ( this.mode === 'weights' ) return this.weightPaint.pointerDown( event );
		if ( this.mode === 'joints' ) return this.jointPen.pointerDown( event );
		if ( this.mode === 'cursor' ) return;
		if ( this.pointer || ! this.mode || event.button !== 0 || event.altKey || event.target !== this.editor.renderer?.domElement ) return;
		const frame = this.layout.at( event.clientX, event.clientY );
		if ( ! frame || this.mode === 'pencil' && ( ! frame.director || this.editor.editWorkspace?.exclusive || this.editor.modalTransform?.active || this.editor.flyControls?.active ) || this.mode === 'mask' && frame.source !== this.maskSource ) return;
		document.activeElement.blur?.();
		event.preventDefault();
		event.stopImmediatePropagation();
		const { clientX: x, clientY: y } = event;
		this.status.textContent = '';
		this.selected = ! [ 'paint', 'pencil' ].includes( this.mode ) ? this.nearestHandle( frame, x, y ) : - 1;
		if ( this.mode === 'mask' ) {

			if ( this.selected < 0 ) this.selected = this.points.push( normalized( this.layout.clientRect( frame ), x, y ) ) - 1;

		} else if ( this.mode === 'measure' ) {

			if ( this.selected < 0 ) {

				const point = this.measurePoint( frame, x, y );
				if ( ! point ) return;
				this.selected = this.points.push( point ) - 1;

			}

		} else {

			if ( this.mode === 'path' ) {

				rayToView( this.ray, this.layout, frame, x, y );
				const hit = meshHit( this.ray, this.editor.scene );
				if ( ! hit || hasRestriction( hit.object, 'locked' ) ) {

					this.status.textContent = 'Start on a visible, unlocked mesh.';
					return;

				}
				if ( this.target && this.target !== hit.object ) { this.status.textContent = 'Save this path before drawing on another mesh.'; return; }
				this.target = hit.object;
				this.pathView = frame.key;
				const point = localSurfacePoint( hit, this.ray );
				if ( this.selected < 0 ) {

					this.pathClosed = false;
					this.selected = this.points.push( point ) - 1;

				}

			} else {

				const pencil = this.mode === 'pencil';
				const style = pencilBrush( this.editor );
				const brush = pencil ? {
					output: { vector: 'vector', splats: 'splat', eraseStroke: 'eraseStroke', redraw: 'redraw' }[ this.pencilTool ] || 'texture',
					erase: this.pencilTool === 'erase', color: style.color, diameter: [ 'vector', 'redraw' ].includes( this.pencilTool ) ? 6 : style.size,
					opacity: style.strength, hardness: style.hardness, aspect: style.aspect, angle: style.angle,
					grain: style.grain, grainScale: style.grainScale, grainPattern: style.grainPattern,
					pressureSize: style.pressureSize, pressureOpacity: style.pressureOpacity,
					sizeResponse: style.sizeResponse, opacityResponse: style.opacityResponse
				} : this.brush;
				const { output, diameter } = brush;
				const pressure = pencil ? brushPressure( event ) : Math.max( .12, brushPressure( event ) );
				const spacing = [ 'vector', 'redraw' ].includes( output ) ? diameter : Math.max( 1, diameter * ( pencil ? style.spacing ?? .12 : brush.spacing ?? .25 ) );
				const target = output === 'redraw' && this.pickRedraw( frame, x, y );
				if ( output === 'redraw' && ! target ) {

					this.status.textContent = 'Start on a path or Pencil stroke, or point at one and press B to hold it.';
					return;

				}
				const placement = pencil ? this.editor.modeling.placement : brush.placement;
				this.stroke = { ...brush, pencil, placement, frameKey: frame.key, object: this.editor.selected, startPixel: [ x, y ], marks: new Set(), receivers: new Map(),
					surfaces: paintSurfaces( this.editor.scene ), sampler: new StrokeSampler( x, y, pressure, spacing ) };
				if ( output === 'texture' ) this.stroke.texture = new TexturePaintStroke( this.editor );
				if ( output === 'eraseStroke' ) this.stroke.erased = new Set();
				if ( target ) Object.assign( this.stroke, { target: { ...target, data: this.editor.modeling.read( target.object ) }, pixels: [] } );
				if ( pencil && ( this.pencilUsesPlacement() || target ) ) {

					Object.assign( this.stroke, this.pencilPlacementSettings() );
					this.stroke.ignoreStartAnchor = event.ctrlKey || event.metaKey;
					this.stroke.style = { ...style };
					if ( output === 'splat' && style.grain > 0 ) this.stroke.grainTile = grainOpacity( style.grain, style.grainPattern );
					const cursor = this.project( this.editor.cursor, frame );
					const bounds = this.layout.clientRect( frame );
					this.stroke.guideCenter = cursor ? [ bounds.left + cursor[ 0 ] - frame.rect.x, bounds.top + cursor[ 1 ] - frame.rect.y ] :
						[ bounds.left + bounds.width / 2, bounds.top + bounds.height / 2 ];
					if ( style.stabilize || event.shiftKey ) this.stroke.stabilizer = [ x, y ];

				}
				this.paintDab( frame, x, y, pressure, 'start', event.ctrlKey || event.metaKey );
				this.refreshPaintPreview();

			}

		}
		this.pointer = { id: event.pointerId, target: event.target, key: frame.key, x, y };
		event.target.setPointerCapture( event.pointerId );
		this.draw();

	}

	placeCursor( event ) {

		const { editor, layout } = this;
		const shortcut = event.button === 2 && event.shiftKey;
		const tool = this.mode === 'cursor' && event.button === 0 && ! event.altKey;
		if ( ! ( shortcut || tool ) || event.target !== editor.renderer?.domElement ||
			this.pointer || editor.editWorkspace?.exclusive || editor.flyControls?.active || editor.modalTransform?.active ||
			editor.modeling.gesture || editor.modeling.drag ) return false;
		const frame = layout.at( event.clientX, event.clientY );
		if ( ! frame?.director ) return false;

		event.preventDefault();
		event.stopImmediatePropagation();
		if ( shortcut ) editor.suppressContextMenuUntil = performance.now() + 500;
		editor.scene.updateMatrixWorld( true );
		rayToView( this.ray, layout, frame, event.clientX, event.clientY );
		const { triangles, scans } = paintSurfaces( editor.scene );
		const hit = this.ray.intersectObjects( triangles, false )[ 0 ];
		const view = frame.camera;
		const distance = hit?.distance ?? view.position.distanceTo( editor.cursor );
		const height = view.isOrthographicCamera ? ( view.top - view.bottom ) / view.zoom :
			2 * Math.max( distance, view.near ) * Math.tan( THREE.MathUtils.degToRad( view.getEffectiveFOV() / 2 ) );
		this.ray.params.Points.threshold = 4 * height / frame.rect.height;
		const scan = this.ray.intersectObjects( scans, false )[ 0 ];
		const plane = new THREE.Plane().setFromNormalAndCoplanarPoint( view.getWorldDirection( new THREE.Vector3() ), editor.cursor );
		const point = scan && ( ! hit || scan.distance < hit.distance ) ? scan.point :
			hit?.point || this.ray.ray.intersectPlane( plane, new THREE.Vector3() );
		if ( point ) editor.setCursor( point );
		return true;

	}

	pointerMove( event ) {

		if ( this.poseGrab.drag ) return this.poseGrab.pointerMove( event );
		if ( this.mode === 'weights' ) return this.weightPaint.pointerMove( event );
		if ( this.mode === 'joints' ) return this.jointPen.pointerMove( event );
		const pointer = this.pointer;
		if ( ! pointer && [ 'paint', 'pencil' ].includes( this.mode ) ) {

			const frame = this.layout.at( event.clientX, event.clientY );
			this.brushCursor = event.target === this.editor.renderer?.domElement && frame ?
				{ x: event.clientX, y: event.clientY, frame, ignoreAnchor: event.ctrlKey || event.metaKey } : null;
			if ( this.brushCursor?.frame.director ) this.pencilPointer = this.brushCursor;
			this.draw();
			return;

		}
		if ( ! pointer || pointer.id !== event.pointerId ) return;
		event.stopImmediatePropagation();
		const { clientX: x, clientY: y } = event;
		if ( ! this.stroke && Math.hypot( x - pointer.x, y - pointer.y ) < 2 ) return;
		const frame = this.layout.frames.find( frame => frame.key === pointer.key );
		if ( ! frame ) return;
		const samePane = this.layout.at( x, y ) === frame;
		if ( this.mode === 'mask' ) {

			this.points[ this.selected ] = normalized( this.layout.clientRect( frame ), x, y ).map( point => THREE.MathUtils.clamp( point, 0, 1 ) );

		} else if ( this.mode === 'measure' && samePane ) {

			const point = this.measurePoint( frame, x, y );
			if ( point ) this.points[ this.selected ] = point;

		} else if ( this.mode === 'path' && samePane ) {

			rayToView( this.ray, this.layout, frame, x, y );
			const hit = meshHit( this.ray, this.editor.scene );
			if ( hit?.object === this.target ) this.points[ this.selected ] = localSurfacePoint( hit, this.ray );

		} else if ( this.stroke ) {

			this.brushCursor = samePane ? { x, y, frame, ignoreAnchor: event.ctrlKey || event.metaKey } : null;
			const pressure = this.stroke.pencil ? brushPressure( event ) : Math.max( .12, brushPressure( event ) );
			if ( this.sampleStroke( frame, x, y, pressure, event ) ) this.refreshPaintPreview();

		}
		this.draw();

	}

	sampleStroke( frame, x, y, pressure, event ) {

		const stroke = this.stroke;
		const paint = ( px, py, force, phase, ignoreAnchor ) => {

			if ( stroke.guideCenter ) [ px, py ] = guidePencilPoint( [ px, py ], stroke.startPixel, stroke.guideCenter,
				stroke.style.guide, THREE.MathUtils.degToRad( stroke.style.guideAngle ) );
			if ( this.layout.at( px, py ) === frame ) this.paintDab( frame, px, py, force, phase, ignoreAnchor );
			else stroke.segment = null;

		};
		if ( stroke.style && ( stroke.style.stabilize || event.shiftKey ) ) {

			stroke.stabilizer ||= [ stroke.sampler.x, stroke.sampler.y ];
			[ x, y ] = stabilizePointer( stroke.stabilizer, x, y, stroke.style.stabilizeRadius );

		} else stroke.stabilizer = null;
		const sampled = stroke.sampler.move( x, y, pressure, paint );
		if ( event.type === 'pointerup' && stroke.pixels ) stroke.pixels.push( [ x, y ] );
		else if ( event.type === 'pointerup' && ( stroke.output === 'vector' || stroke.pencil && stroke.output === 'splat' ) ) {

			const attach = stroke.depthTarget && stroke.depthTarget !== 'off' && stroke.attachPoints !== 'first';
			const ignore = event.ctrlKey || event.metaKey;
			const anchor = attach && ! ignore && this.layout.at( event.clientX, event.clientY ) === frame ?
				this.pickReleaseAttachment( stroke, frame, event.clientX, event.clientY, true ) : null;
			if ( anchor ) this.paintDab( frame, event.clientX, event.clientY, pressure, 'end', false, anchor );
			else if ( stroke.sampler.remainder >= 1 ) paint( x, y, pressure, 'end', true );

		}
		return sampled;

	}

	pencilPoint( stroke, frame, x, y, phase, ignoreAnchor, anchor ) {

		const { scene, cursor } = this.editor;
		const ray = rayToView( this.ray, this.layout, frame, x, y ).ray;
		const viewNormal = frame.camera.getWorldDirection( new THREE.Vector3() );
		const starting = ! stroke.started;
		const followDepth = stroke.orientation === 'strokeDepth';
		const allowAnchor = ! ignoreAnchor && ! ( starting && stroke.ignoreStartAnchor ) && stroke.depthTarget !== 'off' &&
			( starting || stroke.attachPoints === 'all' || phase === 'end' && stroke.attachPoints === 'ends' );
		const reference = this.pencilReference;
		const hit = anchor || ( ! allowAnchor ? null : starting ? this.pickStrokeAttachment( frame, x, y, 22, stroke.depthTarget ) :
			this.pickReleaseAttachment( stroke, frame, x, y, phase === 'end' ) );
		const depth = ! reference && followDepth && ! hit && ! ( starting && ( ignoreAnchor || stroke.ignoreStartAnchor ) ) ?
			this.pickStrokeAttachment( frame, x, y, 70, stroke.depthTarget === 'off' ? 'segment' : stroke.depthTarget ) : null;
		const through = ( normal, point ) => new THREE.Plane().setFromNormalAndCoplanarPoint( normal, point );
		const intersect = plane => ray.intersectPlane( plane, new THREE.Vector3() );
		if ( ! reference && followDepth && ( hit || depth ) ) stroke.depthPlane = through( viewNormal, ( hit || depth ).point );

		let plane = stroke.plane || stroke.depthPlane;
		let receiver = stroke.planeReceiver || scene;
		let point = hit?.point ?? ( plane && intersect( plane ) );
		let onSurface = false;
		if ( ! plane && reference ) {

			const followsSurface = ! reference.path && ! reference.ground &&
				stroke.placement === 'surface' && stroke.orientation === 'placement';
			const source = reference.object;
			const parent = reference.path ? source.parent : source;
			receiver = parent && ! hasRestriction( parent, 'locked' ) ? parent : scene;
			const origin = source.localToWorld( reference.point.clone() );
			const normal = reference.normal?.clone().applyNormalMatrix( new THREE.Matrix3().getNormalMatrix( source.matrixWorld ) );
			const surface = followsSurface && this.brushSurface( stroke, frame, x, y, true, true, source );
			if ( surface ) {

				onSurface = true;
				point = receiver.localToWorld( new THREE.Vector3( ...surface.point ) );

			}
			const orientation = stroke.orientation;
			let axis = this.pencilOrientationNormal( orientation, viewNormal );
			if ( orientation === 'placement' ) {

				if ( stroke.placement === 'ground' ) axis.set( 0, 1, 0 );
				if ( stroke.placement === 'object' && normal ) axis.copy( normal );
				if ( stroke.placement === 'surface' && normal ) axis.copy( surface ? this.pencilSurfaceNormal( surface.hit, frame ) : normal );
				if ( stroke.placement === 'surfacePerpendicular' && normal ) axis.copy( this.pencilPerpendicularNormal( viewNormal, normal ) );

			}
			plane = through( axis, followsSurface && point ? point : origin );
			point ||= intersect( plane );
			if ( ! followsSurface ) {

				stroke.plane = plane;
				stroke.planeReceiver = receiver;

			}

		}
		if ( starting && hit ) {

			stroke.anchor = hit.point;
			const parent = hit.object.parent;
			if ( parent && ! hasRestriction( parent, 'locked' ) ) receiver = parent;
			stroke.attachmentReceiver = receiver;

		}
		if ( ! plane ) {

			const surfacePlacement = stroke.placement === 'surface' || stroke.placement === 'surfacePerpendicular';
			if ( surfacePlacement && ! hit ) stroke.surfaces ||= paintSurfaces( scene );
			const surface = surfacePlacement && ! hit ? this.brushSurface( stroke, frame, x, y, true, true ) : null;
			if ( surface ) {

				onSurface = true;
				receiver = surface.object;
				point = receiver.localToWorld( new THREE.Vector3( ...surface.point ) );
				const normal = this.pencilSurfaceNormal( surface.hit, frame );
				if ( stroke.placement === 'surfacePerpendicular' && stroke.orientation === 'placement' ) {

					plane = through( this.pencilPerpendicularNormal( viewNormal, normal ), point );
					stroke.plane = plane;
					stroke.planeReceiver = receiver;

				} else plane = through( normal, point );

			} else {

				const origin = cursor.clone();
				const normal = viewNormal.clone();
				if ( stroke.placement === 'ground' || surfacePlacement ) { origin.y = 0; normal.set( 0, 1, 0 ); }
				else if ( stroke.placement === 'object' && stroke.object && stroke.object !== scene ) {

					stroke.object.getWorldPosition( origin );
					normal.set( 0, 0, 1 ).applyNormalMatrix( new THREE.Matrix3().getNormalMatrix( stroke.object.matrixWorld ) );

				}
				plane = through( normal, point || origin );
				point ||= intersect( plane );
				const perpendicular = stroke.placement === 'surfacePerpendicular' && stroke.orientation === 'placement';
				if ( point && perpendicular ) plane = through( this.pencilPerpendicularNormal( viewNormal, normal ), point );
				if ( point && ( perpendicular || ! surfacePlacement && ! followDepth ) ) {

					stroke.plane = plane;
					stroke.planeReceiver = receiver;

				}

			}

		}
		if ( ! point ) return;
		if ( ! reference && starting && stroke.orientation !== 'placement' && ! followDepth ) {

			stroke.plane = plane = through( this.pencilOrientationNormal( stroke.orientation, viewNormal ), point );
			stroke.planeReceiver = receiver;

		}
		stroke.started = true;
		receiver = stroke.attachmentReceiver || ( hit && stroke.segment?.receiver ) || receiver;
		return { object: receiver, point: receiver.worldToLocal( point.clone() ).toArray(), normal: plane.normal, world: point, attached: Boolean( hit ), onSurface };

	}

	pencilUprightNormal( viewNormal ) {

		const normal = viewNormal.clone().setY( 0 );
		return normal.lengthSq() > 1e-6 ? normal.normalize() : new THREE.Vector3( 0, 0, 1 );

	}

	pencilOrientationNormal( orientation, viewNormal ) {

		if ( orientation === 'upright' ) return this.pencilUprightNormal( viewNormal );
		const axes = { top: [ 0, 1, 0 ], front: [ 0, 0, 1 ], side: [ 1, 0, 0 ] };
		return axes[ orientation ] ? new THREE.Vector3( ...axes[ orientation ] ) : viewNormal.clone();

	}

	pencilSurfaceNormal( hit, frame ) {

		if ( ! hit.face ) return frame.camera.getWorldDirection( new THREE.Vector3() );
		const matrix = hit.object.matrixWorld.clone();
		if ( hit.instanceId !== undefined ) {

			const instance = new THREE.Matrix4();
			hit.object.getMatrixAt( hit.instanceId, instance );
			matrix.multiply( instance );

		}
		return ( hit.normal || hit.face.normal ).clone().applyNormalMatrix( new THREE.Matrix3().getNormalMatrix( matrix ) );

	}

	pencilPerpendicularNormal( viewNormal, normal ) {

		const perpendicular = viewNormal.clone().addScaledVector( normal, -viewNormal.dot( normal ) );
		return perpendicular.lengthSq() > 1e-6 ? perpendicular.normalize() : this.pencilUprightNormal( viewNormal );

	}

	pickStrokeAttachment( frame, x, y, radius, target, near ) {

		const reference = this.pencilReference;
		if ( reference && ! reference.path ) return;
		return this.pickPencilStroke( frame, x, y, radius, target, { only: reference?.object, near } );

	}

	// After a stroke starts, a stroke that lines up on screen can be far away in
	// depth. 'near' only attaches to strokes close to the last drawn point,
	// 'screen' takes the nearest on screen, and 'off' skips attaching on release.
	pickReleaseAttachment( stroke, frame, x, y, release ) {

		const mode = this.editor.config.getKey( 'settings/pencilReleaseAttach' ) || 'near';
		if ( release && mode === 'off' ) return null;
		const segment = stroke.segment;
		const last = segment?.points?.at( -1 ) || ( segment?.positions?.length >= 3 ? segment.positions.slice( -3 ) : null );
		if ( mode !== 'near' || ! last ) return this.pickStrokeAttachment( frame, x, y, 22, stroke.depthTarget );
		const point = segment.receiver.localToWorld( new THREE.Vector3( ...last ) );
		const camera = frame.camera;
		const depth = - point.clone().applyMatrix4( camera.matrixWorldInverse ).z;
		const height = camera.isOrthographicCamera ? ( camera.top - camera.bottom ) / camera.zoom :
			2 * Math.max( depth, camera.near ) * Math.tan( THREE.MathUtils.degToRad( camera.getEffectiveFOV() / 2 ) );
		return this.pickStrokeAttachment( frame, x, y, 22, stroke.depthTarget, { point, reach: height / frame.rect.height * 66 } );

	}

	// The path that Redraw changes: the held one, else the one nearest the pointer.
	pickRedraw( frame, x, y ) {

		const { modeling } = this.editor, held = this.pencilReference?.path && this.pencilReference.object;
		if ( held && modeling.canEditTarget( held ) ) return { object: held, held: true };
		return this.pickPencilStroke( frame, x, y, 24, 'segment', { allows: object => modeling.canEditTarget( object ) } );

	}

	// What the stroke so far does to its path.
	redrawResult( stroke ) {

		const frame = this.layout.frames.find( frame => frame.key === stroke.frameKey );
		if ( ! frame ) return;
		const bounds = this.layout.clientRect( frame ), { rect, camera } = frame;
		stroke.target.object.updateWorldMatrix( true, false );
		return redrawPath( stroke.target.object, stroke.target.data, stroke.pixels.map( ( [ x, y ] ) => [ rect.x + x - bounds.left, rect.y + y - bounds.top ] ), stroke.style, {
			project: point => this.project( point, frame ), normal: camera.getWorldDirection( new THREE.Vector3() ),
			ray: ( [ x, y ] ) => rayToView( this.ray, this.layout, frame, x - rect.x + bounds.left, y - rect.y + bounds.top ).ray
		} );

	}

	drawRedraw( ctx, frame ) {

		const cursor = this.brushCursor, stroke = this.stroke?.target && this.stroke;
		if ( ! stroke && this.editor.motionCurves?.target ) return;
		if ( stroke ? stroke.frameKey !== frame.key : ! this.pencilReference?.path && cursor?.frame.key !== frame.key ) return;
		const target = stroke ? stroke.target : this.pickRedraw( frame, cursor?.x, cursor?.y );
		if ( target ) drawRedraw( ctx, target.object, stroke ? target.data : this.editor.modeling.read( target.object ), point => this.project( point, frame ),
			target.held, stroke && this.redrawResult( stroke ) );

	}

	pickPencilStroke( frame, x, y, radius, target, { excluded, only, near, allows, kinds = [ 'path' ] } = {} ) {

		const bounds = this.layout.clientRect( frame );
		const pixel = [ frame.rect.x + x - bounds.left, frame.rect.y + y - bounds.top ];
		let best, threshold = radius, nearestDepth = Infinity;
		const visit = object => {

			const data = object.geometry?.userData.modeling;
			if ( ! kinds.includes( data?.kind ) || ! data.points.length || object.userData.runtimeOnly || excluded?.has( object ) || ! isVisible( object ) || allows && ! allows( object ) ) return;
			if ( excluded && ( ! ( object.userData.pencilStroke || object.name === 'Pencil stroke' ) || hasRestriction( object, 'locked' ) ) ) return;
			const test = ( a, b, from, to ) => {

				if ( ! a || ! b ) return;
				const { distance, fraction } = closestPointOnSegment( pixel, a, b );
				if ( distance >= radius || distance > threshold + .25 ) return;
				const depthA = - from.clone().applyMatrix4( frame.camera.matrixWorldInverse ).z;
				const depthB = - to.clone().applyMatrix4( frame.camera.matrixWorldInverse ).z;
				const invA = frame.camera.isOrthographicCamera ? 1 : 1 / depthA;
				const invB = frame.camera.isOrthographicCamera ? 1 : 1 / depthB;
				const t = fraction * invB / ( ( 1 - fraction ) * invA + fraction * invB );
				const depth = THREE.MathUtils.lerp( depthA, depthB, t );
				if ( best && distance >= threshold - .25 && depth >= nearestDepth ) return;
				const point = from.clone().lerp( to, t );
				if ( near && point.distanceTo( near.point ) > near.reach ) return;
				threshold = distance;
				nearestDepth = depth;
				best = { object, point, distance };

			};
			if ( target === 'first' || target === 'ends' ) {

				for ( const point of target === 'first' ? [ data.points[ 0 ] ] : [ data.points[ 0 ], data.points.at( -1 ) ] ) {

					const world = new THREE.Vector3( ...point ).applyMatrix4( object.matrixWorld );
					const screen = this.project( world, frame );
					test( screen, screen, world, world );

				}
				return;

			}
			// Pick the visible curve samples, including bends between authored points.
			const world = outlinePoints( THREE, data, Infinity ).map( point => point.applyMatrix4( object.matrixWorld ) );
			const screen = world.map( point => this.project( point, frame ) );
			for ( let i = 0; i < segmentCount( world, isClosedOutline( data ) ); i ++ ) {

				const next = ( i + 1 ) % world.length;
				test( screen[ i ], screen[ next ], world[ i ], world[ next ] );

			}

		};
		if ( only ) visit( only );
		else this.editor.scene.traverseVisible( visit );
		return best;

	}

	brushSurface( stroke, frame, px, py, includeScans, allowLocked = false, only ) {

		stroke.surfaces ||= paintSurfaces( this.editor.scene );
		const { triangles, scans, receivers } = stroke.surfaces;
		const allows = hit => isVisible( hit.object ) && ( ! only || receivers.get( hit.object ) === only );
		if ( this.layout.at( px, py ) !== frame ) return;
		rayToView( this.ray, this.layout, frame, px, py );
		let hit = this.ray.intersectObjects( triangles, false ).find( hit => hit.face && allows( hit ) );
		if ( includeScans && scans.length ) {

			const camera = frame.camera;
			const reference = hit?.distance ?? camera.position.distanceTo( this.editor.controls.getCenter( camera ) );
			const visibleHeight = camera.isOrthographicCamera ? ( camera.top - camera.bottom ) / camera.zoom :
				2 * Math.max( reference, camera.near ) * Math.tan( THREE.MathUtils.degToRad( camera.getEffectiveFOV() / 2 ) );
			this.ray.params.Points.threshold = visibleHeight * Math.max( 4, stroke.diameter / 3 ) / frame.rect.height;
			const scan = this.ray.intersectObjects( scans, false ).find( allows );
			if ( scan && ( ! hit || scan.distance < hit.distance ) ) hit = scan;

		}
		const object = hit && receivers.get( hit.object );
		if ( ! object || ! object.parent ) return;
		const receiver = hasRestriction( object, 'locked' ) ? ( allowLocked ? this.editor.scene : null ) : object;
		if ( receiver ) return { object: receiver, source: object, hit, point: localSurfacePoint( hit, this.ray, receiver ) };

	}

	paintDab( frame, x, y, pressure, phase, ignoreAnchor, anchor ) {

		const stroke = this.stroke;
		if ( stroke.pixels ) { stroke.pixels.push( [ x, y ] ); return; }
		const { triangles, scans } = stroke.surfaces;
		const sample = ( px, py, includeScans ) => this.brushSurface( stroke, frame, px, py, includeScans );
		this.editor.scene.updateMatrixWorld( true );
		if ( stroke.erased ) {

			const hit = this.pickPencilStroke( frame, x, y, stroke.diameter * brushSizeFactor( stroke, pressure ) / 2 + 3, 'segment', { excluded: stroke.erased } );
			if ( hit ) stroke.erased.add( hit.object );
			this.status.textContent = stroke.erased.size ? 'Release to erase ' + stroke.erased.size + ' stroke(s).' : '';
			return;

		}
		if ( stroke.output === 'vector' || stroke.output === 'splat' ) {

			let center;
			if ( stroke.pencil ) center = this.pencilPoint( stroke, frame, x, y, phase, ignoreAnchor, anchor );
			else if ( stroke.placement === 'view' ) {

				rayToView( this.ray, this.layout, frame, x, y );
				const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(
					frame.camera.getWorldDirection( new THREE.Vector3() ), this.editor.controls.getCenter( frame.camera ) );
				const point = this.ray.ray.intersectPlane( plane, new THREE.Vector3() );
				if ( point ) center = { object: this.editor.scene, point: this.editor.scene.worldToLocal( point ).toArray() };

			} else center = sample( x, y, true );

			if ( ! center ) {

				stroke.segment = null;
				this.status.textContent = ! stroke.pencil && [ 'surface', 'surfacePerpendicular' ].includes( stroke.placement ) ?
					'Paint on a visible, unlocked surface.' : 'The brush ray does not reach the placement plane.';
				return;

			}
			this.status.textContent = '';
			if ( phase === 'end' && center.attached ) {

				stroke.endAnchor = true;
				const last = stroke.segment?.receiver === center.object && stroke.segment.points?.at( -1 );
				if ( last && new THREE.Vector3( ...last ).distanceToSquared( new THREE.Vector3( ...center.point ) ) < 1e-12 ) return;

			}
			if ( stroke.output === 'splat' && stroke.pencil ) {

				if ( stroke.segment?.receiver !== center.object ) {

					stroke.segment = { receiver: center.object, positions: [], radii: [], kernels: [], points: [], samples: [] };
					stroke.marks.add( stroke.segment );

				}
				const sample = this.pencilSample( stroke.style, center, frame, pressure );
				addPencilSplatDab( stroke.segment, center.point, sample, stroke.style, stroke.grainTile );
				return;

			}
			if ( stroke.output === 'splat' ) {

				let mark = stroke.receivers.get( center.object );
				if ( ! mark ) {

					mark = { receiver: center.object, positions: [], radii: [] };
					stroke.receivers.set( center.object, mark );
					stroke.marks.add( mark );

				}
				const camera = frame.camera;
				const depth = - center.object.localToWorld( new THREE.Vector3( ...center.point ) ).applyMatrix4( camera.matrixWorldInverse ).z;
				const height = camera.isOrthographicCamera ? ( camera.top - camera.bottom ) / camera.zoom :
					2 * depth * Math.tan( THREE.MathUtils.degToRad( camera.getEffectiveFOV() / 2 ) );
				mark.radii.push( height / frame.rect.height * stroke.diameter * pressure / 4 );
				mark.positions.push( ...center.point );
				return;

			}
			if ( stroke.segment?.receiver !== center.object ) {

				stroke.segment = { receiver: center.object, positions: [], points: [], samples: [], anchors: [] };
				stroke.marks.add( stroke.segment );

			}
			if ( center.attached ) stroke.segment.anchors.push( stroke.segment.points.length );
			stroke.segment.draped ||= center.onSurface;
			stroke.segment.points.push( center.point );
			stroke.segment.positions.push( ...center.point );
			if ( stroke.pencil ) stroke.segment.samples.push( this.pencilSample( stroke.style, center, frame, pressure ) );
			return;

		}
		const radius = stroke.diameter / 2 * brushSizeFactor( stroke, pressure );
		const previous = stroke.lastDab;
		stroke.lastDab = [ x, y ];
		if ( previous && Math.hypot( x - previous[ 0 ], y - previous[ 1 ] ) > .5 ) stroke.direction = Math.atan2( y - previous[ 1 ], x - previous[ 0 ] );
		if ( stroke.texture ) {

			const opacity = stroke.opacity * brushOpacityFactor( stroke, pressure );
			if ( opacity === 0 ) return;

			if ( ! stroke.projection?.matches( frame ) ) stroke.projection = new TexturePaintProjection( frame, triangles, scans );
			if ( ! stroke.projection.clipped ) {

				const rect = this.layout.clientRect( frame );
				const px = x - rect.left, py = y - rect.top;
				const faces = stroke.projection.faces( px, py, radius );
				let issue = '';
				for ( const face of faces ) {

					const [ anchor ] = face.screen;
					const result = stroke.texture.paint( face, stroke.color, opacity, radius,
						frame, anchor.x - px, anchor.y - py, stroke );
					issue ||= result;

				}
				this.status.textContent = faces.length ? issue : 'Choose a visible UV-mapped mesh.';
				return;

			}
			const faces = new Map();
			const stamp = ( contact, dx, dy ) => {

				if ( ! contact ) return;
				const hit = contact.hit;
				const key = [ contact.object.uuid, hit.instanceId, hit.faceIndex ].join( '/' );
				if ( faces.has( key ) ) return;
				faces.set( key, stroke.texture.paint( hit, stroke.color, opacity, radius, frame, dx, dy, stroke ) );

			};
			stamp( sample( x, y, true ), 0, 0 );
			for ( const fraction of [ .5, .95 ] ) for ( let i = 0; i < 8; i ++ ) {

				const angle = i * Math.PI / 4;
				const dx = radius * fraction * Math.cos( angle ), dy = radius * fraction * Math.sin( angle );
				stamp( sample( x + dx, y + dy, true ), dx, dy );

			}
			this.status.textContent = faces.size ? [ ...faces.values() ].find( Boolean ) || '' : 'Choose a visible UV-mapped mesh.';
			return;

		}
		const opacity = stroke.opacity * brushOpacityFactor( stroke, pressure );
		const hardness = THREE.MathUtils.clamp( stroke.hardness ?? 1, 0, 1 );
		const tinted = stroke.colorJitter > 0;
		const color = new THREE.Color();
		for ( const dab of expressiveDabs( stroke, x, y, radius, stroke.direction || 0 ) ) {

			const center = sample( dab.x, dab.y, true );
			if ( ! center ) continue;
			const scanPlane = ! center.hit.face && new THREE.Plane().setFromNormalAndCoplanarPoint(
				frame.camera.getWorldDirection( new THREE.Vector3() ), center.object.localToWorld( new THREE.Vector3( ...center.point ) ) );
			const segments = dab.aspect < .6 ? 12 : 8;
			const cos = Math.cos( dab.angle ), sin = Math.sin( dab.angle );
			const ring = Array.from( { length: segments }, ( _, i ) => {

				const turn = i * Math.PI * 2 / segments;
				const u = Math.cos( turn ) * dab.radius, v = Math.sin( turn ) * dab.radius * dab.aspect;
				const dx = u * cos - v * sin, dy = u * sin + v * cos;
				if ( scanPlane && this.layout.at( dab.x + dx, dab.y + dy ) === frame ) {

					rayToView( this.ray, this.layout, frame, dab.x + dx, dab.y + dy );
					const point = this.ray.ray.intersectPlane( scanPlane, new THREE.Vector3() );
					return point && center.object.worldToLocal( point ).toArray();

				}
				for ( const t of [ 1, .66, .33, .14 ] ) {

					const sampleHit = sample( dab.x + dx * t, dab.y + dy * t );
					if ( sampleHit?.object === center.object && sampleHit.hit.instanceId === center.hit.instanceId &&
						Math.abs( sampleHit.hit.distance - center.hit.distance ) < Math.max( .005, center.hit.distance * .06 ) ) return sampleHit.point;

				}

			} );
			// Grain breaks a dry tip up by thinning each dab at random.
			const alpha = opacity * dab.alpha * ( 1 - ( stroke.grain || 0 ) * Math.random() * .8 );
			if ( tinted ) color.set( dab.color ); else color.setRGB( 1, 1, 1 );
			const solid = [ color.r, color.g, color.b, alpha ], clear = [ color.r, color.g, color.b, 0 ];
			const mark = stroke.receivers.get( center.object ) || { receiver: center.object, positions: [], colors: [], uploaded: 0 };
			const push = ( point, rgba ) => { mark.positions.push( ...point ); mark.colors.push( ...rgba ); };
			const toward = ( point, t ) => center.point.map( ( value, k ) => value + ( point[ k ] - value ) * t );
			for ( let i = 0; i < ring.length; i ++ ) {

				const a = ring[ i ], b = ring[ ( i + 1 ) % ring.length ];
				if ( ! a || ! b ) continue;
				if ( hardness >= .98 ) {

					push( center.point, solid ); push( a, solid ); push( b, solid );
					continue;

				}
				// A soft tip keeps full alpha out to the hardness radius, then
				// fades to clear at the rim.
				const ia = toward( a, hardness ), ib = toward( b, hardness );
				if ( hardness > .02 ) { push( center.point, solid ); push( ia, solid ); push( ib, solid ); }
				push( ia, solid ); push( a, clear ); push( b, clear );
				push( ia, solid ); push( b, clear ); push( ib, solid );

			}
			if ( mark.positions.length ) { stroke.receivers.set( center.object, mark ); stroke.marks.add( mark ); }

		}

	}

	pencilSample( style, center, frame, pressure ) {

		const { object, point, normal } = center;
		const { camera } = frame;
		const world = object.localToWorld( new THREE.Vector3().fromArray( point ) );
		const depth = -world.applyMatrix4( camera.matrixWorldInverse ).z;
		const height = camera.isOrthographicCamera ? ( camera.top - camera.bottom ) / camera.zoom :
			2 * Math.max( depth, camera.near ) * Math.tan( THREE.MathUtils.degToRad( camera.getEffectiveFOV() / 2 ) );
		const worldRadius = height / frame.rect.height * style.size * brushSizeFactor( style, pressure ) / 2;
		const inverse = object.matrixWorld.clone().invert();
		const right = new THREE.Vector3().setFromMatrixColumn( camera.matrixWorld, 0 );
		right.addScaledVector( normal, -right.dot( normal ) );
		if ( right.lengthSq() < 1e-8 ) right.setFromMatrixColumn( camera.matrixWorld, 1 ).cross( normal );
		right.normalize();
		const up = new THREE.Vector3().crossVectors( normal, right );
		const localRight = right.clone().transformDirection( inverse );
		const localUp = up.transformDirection( inverse );
		const localOrigin = new THREE.Vector3().fromArray( point );
		const radius = object.worldToLocal( object.localToWorld( localOrigin.clone() ).addScaledVector( right, worldRadius ) ).distanceTo( localOrigin );
		return { normal: normal.clone().applyMatrix3( new THREE.Matrix3().getNormalMatrix( inverse ) ).normalize().toArray(),
			right: localRight.toArray(), up: localUp.toArray(), radius, opacity: brushOpacityFactor( style, pressure ) };

	}

	// A simplified stroke keeps few points, so it is drawn as a smooth curve
	// through them, as ArtistModelStudio does; a raw stroke is already dense.
	pencilObject( stroke, points, samples, closed, smooth = false ) {

		const { color, strength, hardness, aspect, angle, grain, grainScale, grainPattern, taperStart, taperEnd } = stroke.style;
		return modelObject( THREE, { kind: 'path', points, smooth, closed, planar: false,
			pencilBrush: { color, strength, hardness, aspect, angle, grain, grainScale, grainPattern, taperStart, taperEnd, samples } }, 'Pencil stroke' );

	}

	// Stroke smoothing, then Simplify: drop the points the line doesn't need,
	// keeping it within the tolerance in screen pixels. The live preview runs
	// this too, so the stroke looks the same before and after release.
	cleanPencilMark( stroke, mark, points, samples, closed = false ) {

		const style = stroke.style;
		if ( ! ( style.smoothing > 0 || style.simplify > 0 ) || ! ( stroke.plane || ! mark.draped && stroke.orientation !== 'strokeDepth' ) ) return { points, samples, smooth: false };
		points = smoothPencilStroke( points, style.smoothing, 2, mark.anchors );
		const frame = this.layout.frames.find( frame => frame.key === stroke.frameKey );
		if ( frame ) {

			const reduced = simplifyPencilStroke( points, point => this.project( mark.receiver.localToWorld( new THREE.Vector3( ...point ) ), frame ),
				style.simplify, closed, mark.anchors );
			if ( reduced !== points ) {

				const kept = new Set( reduced );
				samples = samples.filter( ( _, i ) => kept.has( points[ i ] ) );
				points = reduced;

			}

		}
		return { points, samples, smooth: style.simplify > 0 && points.length > 2 };

	}

	refreshPaintPreview() {

		const { marks, color, opacity, diameter } = this.stroke;
		for ( const mark of marks ) {

			if ( mark.positions.length === mark.uploaded ) continue;
			if ( this.stroke.style ) {

				mark.preview?.removeFromParent();
				mark.preview?.geometry.dispose();
				mark.preview?.material.dispose();
				const { points, samples, smooth } = mark.points ? this.cleanPencilMark( this.stroke, mark, mark.points, mark.samples ) : mark;
				mark.preview = this.pencilObject( this.stroke, points, samples, false, smooth );
				mark.preview.userData.runtimeOnly = true;
				mark.receiver.add( mark.preview );
				mark.uploaded = mark.positions.length;
				continue;

			}
			if ( ! mark.preview ) {

				if ( mark.radii ) {

					mark.preview = new THREE.Points( new THREE.BufferGeometry(), new THREE.PointsMaterial( {
						color, size: diameter, sizeAttenuation: false, opacity, transparent: true, depthWrite: false
					} ) );

				} else mark.preview = mark.points ? surfacePath( [], color, false, opacity ) :
					mark.colors ? surfacePaint( [], this.stroke.colorJitter > 0 ? '#ffffff' : color, 1, [] ) : surfacePaint( [], color, opacity );
				mark.preview.userData.runtimeOnly = true;
				mark.receiver.add( mark.preview );

			}
			mark.preview.geometry.dispose();
			mark.preview.geometry = new THREE.BufferGeometry();
			mark.preview.geometry.setAttribute( 'position', new THREE.Float32BufferAttribute( mark.positions, 3 ) );
			if ( mark.colors ) mark.preview.geometry.setAttribute( 'color', new THREE.Float32BufferAttribute( mark.colors, 4 ) );
			mark.uploaded = mark.positions.length;

		}
		this.render();

	}

	pointerEnd( event ) {

		if ( this.poseGrab.drag ) return this.poseGrab.pointerEnd( event );
		if ( this.mode === 'weights' ) return this.weightPaint.pointerEnd( event );
		if ( this.mode === 'joints' ) return this.jointPen.pointerEnd( event, event.type === 'pointerup' );
		if ( this.pointer?.id !== event.pointerId ) return;
		event.stopImmediatePropagation();
		const stroke = this.stroke;
		const released = event.type === 'pointerup';
		if ( released && stroke ) {

			const frame = this.layout.frames.find( frame => frame.key === this.pointer.key );
			if ( frame ) this.sampleStroke( frame, event.clientX, event.clientY, stroke.sampler.pressure, event );

		}
		// The browser can cancel a drag or drop pointer capture mid-stroke, and a
		// quick release can arrive that way without a pointerup. Keep any stroke
		// the user already sees rather than discarding it; only an erase pass
		// waits for a real release, since it removes things.
		const commit = Boolean( stroke ) && ( released || ! stroke.erased );
		const commands = stroke?.texture?.finish( commit ) || [];
		if ( released && this.mode === 'measure' && this.ruler ) this.finish();
		this.release();
		if ( commit ) {

			const frame = released && this.layout.at( event.clientX, event.clientY );
			if ( stroke.pencil && frame?.director ) this.brushCursor = { x: event.clientX, y: event.clientY, frame, ignoreAnchor: event.ctrlKey || event.metaKey };
			if ( stroke.erased ) for ( const object of stroke.erased ) {

				if ( object.parent && ! hasRestriction( object, 'locked' ) ) commands.push( new RemoveObjectCommand( this.editor, object ) );

			}
			if ( stroke.erased ) this.status.textContent = '';
			if ( stroke.target ) {

				const { object, data } = stroke.target;
				const [ [ left, top ] ] = stroke.pixels, result = object.parent && stroke.pixels.some( ( [ x, y ] ) => Math.hypot( x - left, y - top ) > 3 ) && this.redrawResult( stroke );
				if ( result ) commands.push( ...redrawCommands( this.editor, object, data, result ) );

			}
			for ( const mark of stroke.marks ) {

				const receiver = mark.receiver;
				if ( ( receiver !== this.editor.scene && ! receiver.parent ) || ! isVisible( receiver ) || hasRestriction( receiver, 'locked' ) ) continue;
				if ( mark.radii ) {

					const cloud = stroke.style ? taperPencilSplats( mark, stroke.style, stroke.grainTile ) : mark;
					commands.push( ...splatStrokeCommands( this.editor, cloud, stroke.color, stroke.opacity ) );
					continue;

				}
				if ( mark.points && mark.points.length < 2 ) continue;
				const closed = stroke.pencil && ! stroke.endAnchor && stroke.marks.size === 1 && mark.points.length >= 4 &&
					Math.hypot( stroke.sampler.x - stroke.startPixel[ 0 ], stroke.sampler.y - stroke.startPixel[ 1 ] ) < 10;
				let points = closed ? mark.points.slice( 0, -1 ) : mark.points;
				let samples = closed ? mark.samples.slice( 0, -1 ) : mark.samples;
				let smooth = false;
				if ( points && stroke.style ) ( { points, samples, smooth } = this.cleanPencilMark( stroke, mark, points, samples, closed ) );
				const object = stroke.style ? this.pencilObject( stroke, points, samples, closed, smooth ) :
					points ? surfacePath( points, stroke.color, closed, stroke.opacity ) :
					mark.colors ? surfacePaint( mark.positions, stroke.colorJitter > 0 ? '#ffffff' : stroke.color, 1, mark.colors ) :
					surfacePaint( mark.positions, stroke.color, stroke.opacity );
				commands.push( new AddObjectCommand( this.editor, object, receiver, false ) );

			}
			if ( commands.length ) this.editor.execute( commands.length === 1 ? commands[ 0 ] : new MultiCmdsCommand( this.editor, commands ), stroke.target ? 'Redraw curve' : stroke.pencil && stroke.output === 'splat' ? 'Draw Pencil splats' : stroke.erased ? 'Erase pencil strokes' : stroke.erase ? 'Erase texture stroke' : stroke.texture ? 'Paint texture stroke' : stroke.pencil ? 'Draw pencil stroke' : 'Paint surface stroke' );

		}
		if ( stroke ) this.render();
		this.draw();

	}

	release() {

		this.jointPen.cancel();
		const pointer = this.pointer;
		this.pointer = null;
		if ( this.stroke ) for ( const { preview } of this.stroke.marks.values() ) {

			preview?.removeFromParent();
			preview?.geometry.dispose();
			preview?.material.dispose();

		}
		this.stroke?.texture?.finish( false );
		if ( this.stroke?.erased ) this.status.textContent = '';
		this.stroke = null;
		this.brushCursor = null;
		if ( pointer?.target.hasPointerCapture( pointer.id ) ) pointer.target.releasePointerCapture( pointer.id );

	}

	drawPencilReference( ctx, frame ) {

		const reference = this.pencilReference;
		const locked = reference && this.project( reference.object.localToWorld( reference.point.clone() ), frame );
		const cursor = this.brushCursor;
		const { depthTarget, attachPoints } = this.stroke || this.pencilPlacementSettings();
		const candidate = cursor?.frame.key === frame.key && ! cursor.ignoreAnchor && depthTarget !== 'off' &&
			( ! this.stroke?.started || attachPoints !== 'first' ) ? ( this.stroke?.started ?
				this.pickReleaseAttachment( this.stroke, frame, cursor.x, cursor.y, attachPoints !== 'all' ) :
				this.pickStrokeAttachment( frame, cursor.x, cursor.y, 22, depthTarget ) ) : null;
		const anchor = candidate && this.project( candidate.point, frame );
		if ( ! locked && ! anchor ) return;
		ctx.save();
		if ( locked ) {

			const [ x, y ] = locked;
			ctx.strokeStyle = '#ffae66';
			ctx.lineWidth = 2;
			ctx.beginPath();
			ctx.moveTo( x, y - 7 ); ctx.lineTo( x + 7, y ); ctx.lineTo( x, y + 7 ); ctx.lineTo( x - 7, y );
			ctx.closePath();
			ctx.stroke();

		}
		if ( anchor ) {

			const rect = this.layout.clientRect( frame );
			ctx.strokeStyle = '#ffe098';
			ctx.beginPath();
			ctx.moveTo( frame.rect.x + cursor.x - rect.left, frame.rect.y + cursor.y - rect.top );
			ctx.lineTo( ...anchor );
			ctx.stroke();
			ctx.beginPath();
			ctx.lineWidth = 1.6;
			ctx.arc( ...anchor, 5, 0, Math.PI * 2 );
			ctx.stroke();

		}
		ctx.restore();

	}

	drawPencilPlane( ctx, frame ) {

		const pointer = this.brushCursor;
		if ( pointer?.frame.key !== frame.key ) return;
		let [ x, y ] = this.stroke?.stabilizer || [ pointer.x, pointer.y ];
		const { config, scene } = this.editor;
		const preview = this.stroke ? { ...this.stroke } : {
			...this.pencilPlacementSettings(), placement: this.editor.modeling.placement,
			object: this.editor.selected, diameter: pencilBrush( this.editor ).size
		};
		if ( preview.guideCenter ) [ x, y ] = guidePencilPoint( [ x, y ], preview.startPixel, preview.guideCenter,
			preview.style.guide, THREE.MathUtils.degToRad( preview.style.guideAngle ) );
		scene.updateMatrixWorld( true );
		const sample = this.pencilPoint( preview, frame, x, y, 'preview' );
		if ( ! sample ) return;
		const { world: center, normal: n } = sample;
		const right = new THREE.Vector3().crossVectors( Math.abs( n.z ) < .9 ? new THREE.Vector3( 0, 0, 1 ) : new THREE.Vector3( 1, 0, 0 ), n ).normalize();
		const up = new THREE.Vector3().crossVectors( n, right );
		const camera = frame.camera;
		const depth = - center.clone().applyMatrix4( camera.matrixWorldInverse ).z;
		if ( depth <= camera.near ) return;
		const height = camera.isOrthographicCamera ? ( camera.top - camera.bottom ) / camera.zoom :
			2 * depth * Math.tan( THREE.MathUtils.degToRad( camera.getEffectiveFOV() / 2 ) );
		const span = height / frame.rect.height * 44;
		const point = ( u, v ) => this.project( center.clone().addScaledVector( right, span * u ).addScaledVector( up, span * v ), frame );
		ctx.save();
		ctx.strokeStyle = '#ffae66';
		ctx.lineWidth = 1;
		ctx.setLineDash( [ 4, 3 ] );
		ctx.beginPath();
		if ( config.getKey( 'settings/pencilPlaneGuide' ) !== false ) {

			for ( const [ u, v ] of [ [ -1, -1 ], [ -1, 0 ], [ -1, 1 ], [ 0, -1 ], [ 1, -1 ] ] ) {

				const start = point( u, v );
				for ( const end of [ u === -1 && point( 1, v ), v === -1 && point( u, 1 ) ] ) {

					if ( ! start || ! end ) continue;
					ctx.moveTo( ...start );
					ctx.lineTo( ...end );

				}

			}
			const base = this.project( center, frame );
			const tip = this.project( center.clone().addScaledVector( n, span * .55 ), frame );
			if ( base && tip ) { ctx.moveTo( ...base ); ctx.lineTo( ...tip ); }

		}
		ctx.stroke();
		if ( config.getKey( 'settings/pencilHeightGuide' ) !== false && Math.abs( center.y ) > 1e-6 ) {

			const top = this.project( center, frame );
			const ground = this.project( center.clone().setY( 0 ), frame );
			if ( top && ground ) {

				ctx.beginPath();
				ctx.moveTo( ...top );
				ctx.lineTo( ...ground );
				ctx.stroke();
				ctx.setLineDash( [] );
				ctx.beginPath();
				ctx.ellipse( ...ground, 4, 2.5, 0, 0, Math.PI * 2 );
				ctx.stroke();

			}

		}
		ctx.restore();

	}

	draw() {

		if ( ! this.editor.renderer ) return;
		const clean = cleanView( this.editor );
		const brushFrame = this.brushCursor?.frame;
		const pencilCursor = ! clean && this.mode === 'pencil' && brushFrame?.director && this.layout.isViewportPane?.( brushFrame.key ) !== false;
		this.editor.renderer.domElement.classList.toggle( 'pencil-brush-cursor', Boolean( pencilCursor ) );
		const overlays = this.editor.viewportOverlays;
		const showCursor = overlays && ! this.editor.editWorkspace?.exclusive;
		this.overlay.hidden = clean || ! showCursor && ! this.mode && ! ( overlays && this.measurements.length );
		if ( this.overlay.hidden ) return;
		const { width, height } = this.editor.renderer.domElement.getBoundingClientRect();
		const ratio = Math.min( 2, window.devicePixelRatio || 1 );
		const w = Math.round( width * ratio ), h = Math.round( height * ratio );
		if ( this.overlay.width !== w || this.overlay.height !== h ) {

			this.overlay.width = w;
			this.overlay.height = h;

		}
		const ctx = this.context;
		ctx.setTransform( ratio, 0, 0, ratio, 0, 0 );
		ctx.clearRect( 0, 0, width, height );
		for ( const frame of this.layout.frames ) {

			const { rect } = frame;
			ctx.save();
			ctx.beginPath();
			ctx.rect( rect.x, rect.y, rect.width, rect.height );
			ctx.clip();
			if ( showCursor && frame.director && frame.key !== this.layout.playbackPane && this.editor.config.getKey( 'settings/overlayCursor' ) !== false ) {

				const pixel = this.project( this.editor.cursor, frame );
				if ( pixel ) drawCursor( ctx, ...pixel );

			}
			if ( overlays ) for ( const ruler of this.measurements ) {

				if ( ! isVisible( ruler ) || this.mode === 'measure' && ruler === this.ruler ) continue;
				const data = ruler.userData.measurement;
				this.drawRuler( ctx, frame, ruler, data.points, data, this.editor.selector.selection.includes( ruler ) );

			}
			if ( this.mode === 'joints' ) this.jointPen.draw( ctx, frame );
			if ( this.mode === 'measure' ) this.drawRuler( ctx, frame, this.ruler, this.points, this.measure, true );
			if ( this.mode === 'path' ) this.strokePixels( ctx, this.points.map( point => this.visiblePoint( frame, point ) ), this.pathClosed, true );
			if ( this.mode === 'mask' && frame.source === this.maskSource ) {

				ctx.strokeStyle = '#c0c9de';
				ctx.strokeRect( rect.x + .5, rect.y + .5, rect.width - 1, rect.height - 1 );
				this.strokePixels( ctx, this.points.map( point => this.visiblePoint( frame, point ) ), true, true );

			}
			if ( showCursor && this.mode === 'pencil' && this.pencilTool === 'redraw' && frame.director ) this.drawRedraw( ctx, frame );
			if ( showCursor && this.mode === 'pencil' && this.pencilUsesPlacement() && frame.director ) {

				if ( this.editor.config.getKey( 'settings/pencilPlaneGuide' ) !== false ||
					this.editor.config.getKey( 'settings/pencilHeightGuide' ) !== false ) this.drawPencilPlane( ctx, frame );
				this.drawPencilReference( ctx, frame );

			}
			if ( showCursor && frame.director && this.stroke?.stabilizer && this.brushCursor?.frame.key === frame.key ) {

				const bounds = this.layout.clientRect( frame );
				const [ x, y ] = this.stroke.stabilizer;
				const tip = [ rect.x + x - bounds.left, rect.y + y - bounds.top ];
				ctx.strokeStyle = '#ffae66';
				ctx.lineWidth = 1;
				ctx.beginPath();
				ctx.moveTo( ...tip );
				ctx.lineTo( rect.x + this.brushCursor.x - bounds.left, rect.y + this.brushCursor.y - bounds.top );
				ctx.stroke();
				ctx.beginPath();
				ctx.arc( ...tip, 3, 0, 2 * Math.PI );
				ctx.stroke();

			}
			if ( ( this.mode === 'paint' || pencilCursor && frame.director ) &&
				this.brushCursor?.frame.key === frame.key ) {

				const bounds = this.layout.clientRect( frame );
				ctx.beginPath();
				ctx.arc( rect.x + this.brushCursor.x - bounds.left, rect.y + this.brushCursor.y - bounds.top, ( this.mode === 'pencil' ? pencilBrush( this.editor ).size : this.brush.diameter ) / 2, 0, 2 * Math.PI );
				ctx.strokeStyle = '#111b';
				ctx.lineWidth = 3;
				ctx.stroke();
				ctx.strokeStyle = this.mode === 'pencil' ? pencilBrush( this.editor ).color : this.brush.color;
				ctx.lineWidth = 1.5;
				ctx.stroke();

			}
			ctx.restore();

		}
		const min = this.mode === 'mask' || this.mode === 'measure' && this.measure.closed ? 3 : 2;
		if ( this.finishButton ) this.finishButton.disabled = this.points.length < min;
		if ( this.removeButton ) this.removeButton.disabled = ! this.points.length;
		if ( this.mode === 'measure' ) {

			const scene = this.editor.scene;
			const points = worldMeasurePoints( THREE, scene, this.ruler, this.points );
			const scale = scene.userData.metersPerUnit || 1;
			this.readout.title = 'Total length';
			this.readout.setAttribute( 'aria-label', 'Total length' );
			this.readout.textContent = points.length < 2 ? '' : formatMeasurement( measurementLength( points, this.measure.closed ), this.measure.unit, scale );

		}

	}

	strokePixels( ctx, pixels, closed, handles ) {

		ctx.strokeStyle = '#65dcf0';
		ctx.lineWidth = 1.5;
		ctx.beginPath();
		let last = false;
		for ( const point of pixels ) {

			if ( ! point ) { last = false; continue; }
			if ( last ) ctx.lineTo( ...point );
			else ctx.moveTo( ...point );
			last = true;

		}
		if ( closed && pixels.length > 2 && pixels.every( Boolean ) ) ctx.closePath();
		ctx.stroke();
		if ( handles ) pixels.forEach( ( point, index ) => {

			if ( ! point ) return;
			ctx.beginPath();
			ctx.arc( ...point, 4, 0, Math.PI * 2 );
			ctx.fillStyle = index === this.selected ? '#ffba62' : '#65dcf0';
			ctx.fill();

		} );

	}

	drawRuler( ctx, frame, ruler, data, options, handles ) {

		const points = worldMeasurePoints( THREE, this.editor.scene, ruler, data );
		const pixels = points.map( point => this.project( point, frame ) );
		this.strokePixels( ctx, pixels, options.closed, handles );
		const scale = this.editor.scene.userData.metersPerUnit || 1;
		const label = ( text, x, y ) => {

			ctx.font = '12px system-ui';
			ctx.strokeStyle = '#121722';
			ctx.lineWidth = 3;
			ctx.strokeText( text, x, y );
			ctx.fillStyle = '#d6fbff';
			ctx.fillText( text, x, y );

		};
		const legs = options.closed && pixels.length > 2 ? pixels.length : pixels.length - 1;
		for ( let i = 0; i < legs; i ++ ) {

			const j = ( i + 1 ) % pixels.length;
			if ( ! pixels[ i ] || ! pixels[ j ] ) continue;
			label( formatMeasurement( points[ i ].distanceTo( points[ j ] ), options.unit, scale ),
				( pixels[ i ][ 0 ] + pixels[ j ][ 0 ] ) / 2, ( pixels[ i ][ 1 ] + pixels[ j ][ 1 ] ) / 2 - 6 );

		}
		for ( let i = 0; i < pixels.length; i ++ ) {

			if ( ! pixels[ i ] || ! options.closed && ( i === 0 || i === pixels.length - 1 ) || pixels.length < 3 ) continue;
			const a = points[ ( i - 1 + points.length ) % points.length ].clone().sub( points[ i ] );
			const b = points[ ( i + 1 ) % points.length ].clone().sub( points[ i ] );
			if ( a.lengthSq() && b.lengthSq() ) label( Math.round( THREE.MathUtils.radToDeg( a.angleTo( b ) ) ) + '°', pixels[ i ][ 0 ] + 7, pixels[ i ][ 1 ] + 9 );

		}
		if ( options.closed && pixels.length > 2 && pixels.every( Boolean ) ) {

			const center = pixels.reduce( ( sum, point ) => [ sum[ 0 ] + point[ 0 ], sum[ 1 ] + point[ 1 ] ], [ 0, 0 ] );
			label( formatMeasurement( measurementArea( THREE, points ), options.unit, scale, true ), center[ 0 ] / pixels.length, center[ 1 ] / pixels.length );

		}

	}

}

function drawCursor( ctx, x, y ) {

	ctx.save();
	ctx.translate( x, y );
	ctx.globalAlpha = .8;
	for ( let i = 0; i < 12; i ++ ) {

		const angle = ( i + .5 ) * Math.PI / 6;
		ctx.fillStyle = i % 2 ? '#f14b57' : '#ffffff';
		ctx.beginPath();
		ctx.arc( 8 * Math.cos( angle ), 8 * Math.sin( angle ), .9, 0, 2 * Math.PI );
		ctx.fill();

	}
	ctx.fillStyle = '#e9e9e9';
	for ( const [ dx, dy ] of [ [ -11, 0 ], [ 11, 0 ], [ 0, -11 ], [ 0, 11 ] ] ) {

		ctx.beginPath();
		ctx.arc( dx, dy, .75, 0, 2 * Math.PI );
		ctx.fill();

	}
	ctx.restore();

}
