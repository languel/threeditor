import { createUVWarpControls } from './modeling/UVWarpControls.js?v=midiparams';
import { rigidBodySettings } from '../../engine/rigging/ArmaturePhysicsConfig.js';
import { setRigidBody, supportsRigidBody } from './rigging/RigidBodyTools.js';
import { addJointFields } from './physics/PhysicsFields.js?v=physics';
import { setBodies, shapeNames } from './physics/PhysicsTools.js?v=physics';
import { timelineData } from '../../engine/animation/TimelineData.js';
import { addTimelineKey } from './animation/TimelineKeyControl.js?v=physics';
import { showProjectorOutput } from './ProjectorOutputView.js?v=physics';
import { hasLightView } from '../../engine/modeling/LightView.js';
import { createCameraLensControls } from './modeling/CameraLensControls.js?v=blender-fisheye';
import { canEditLightMask, canMaskLight } from './modeling/LightMask.js?v=midiparams';
import * as THREE from 'three';

import { UIPanel, UIRow, UIInput, UIButton, UIColor, UICheckbox, UIInteger, UISelect, UIText, UINumber } from './libs/ui.js';
import { createUserDataSection } from './UserDataSection.js';
import { addElementProperties } from './modeling/ElementProperties.js?v=physics';
import { UIBoolean } from './libs/ui.three.js?v=param-links';
import { isProjector } from '../../engine/assets/Projector.js';
import { isPencilStroke } from './modeling/PencilSelection.js?v=smooth-simplify';
import { emptyDisplays } from './modeling/ReferenceObjects.js';
import { chooseImageReference } from './assets/ReferenceAssets.js?v=midiparams';
import { hasRestriction } from '../../engine/scene/ObjectRestrictions.js';
import { ObjectTransformControls } from './ObjectTransformControls.js?v=physics';

import { SetUuidCommand } from './commands/SetUuidCommand.js';
import { SetValueCommand } from './commands/SetValueCommand.js';
import { SetColorCommand } from './commands/SetColorCommand.js';
import { SetShadowValueCommand } from './commands/SetShadowValueCommand.js';
import { AddScriptCommand } from './commands/AddScriptCommand.js';
import { RemoveScriptCommand } from './commands/RemoveScriptCommand.js';
import { SetScriptValueCommand } from './commands/SetScriptValueCommand.js';
import { SetMaterialValueCommand } from './commands/SetMaterialValueCommand.js';
import { MultiCmdsCommand } from './commands/MultiCmdsCommand.js?v=midiparams';
import { cameraControllerScript, cameraControllerSettings, createCameraControllerScript } from './CameraControllerScript.js';

function SidebarObject( editor ) {

	const strings = editor.strings;

	const signals = editor.signals;

	const container = new UIPanel();
	container.setBorderTop( '0' );
	container.setPaddingTop( '20px' );
	container.setDisplay( 'none' );

	// Actions

	/*
	let objectActions = new UI.Select().setPosition( 'absolute' ).setRight( '8px' ).setFontSize( '11px' );
	objectActions.setOptions( {

		'Actions': 'Actions',
		'Reset Position': 'Reset Position',
		'Reset Rotation': 'Reset Rotation',
		'Reset Scale': 'Reset Scale'

	} );
	objectActions.onClick( function ( event ) {

		event.stopPropagation(); // Avoid panel collapsing

	} );
	objectActions.onChange( function ( event ) {

		let object = editor.selected;

		switch ( this.getValue() ) {

			case 'Reset Position':
				editor.execute( new SetPositionCommand( editor, object, new Vector3( 0, 0, 0 ) ) );
				break;

			case 'Reset Rotation':
				editor.execute( new SetRotationCommand( editor, object, new Euler( 0, 0, 0 ) ) );
				break;

			case 'Reset Scale':
				editor.execute( new SetScaleCommand( editor, object, new Vector3( 1, 1, 1 ) ) );
				break;

		}

		this.setValue( 'Actions' );

	} );
	container.addStatic( objectActions );
	*/

	// type

	const objectTypeRow = new UIRow();
	const objectType = new UIText();

	objectTypeRow.add( new UIText( strings.getKey( 'sidebar/object/type' ) ).setClass( 'Label' ) );
	objectTypeRow.add( objectType );

	container.add( objectTypeRow );

	const lightView = new UIRow().setDisplay( 'none' );
	lightView.add( new UIText( 'View' ).setClass( 'Label' ) );
	const lookThrough = new UIButton( 'Look through' ).onClick( () => editor.setViewportSource( editor.selected ) );
	lightView.add( lookThrough );
	const maskInView = new UIButton( 'Edit mask in view' ).onClick( () => {

		editor.setViewportSource( editor.selected );
		editor.viewTools.setMode( 'mask' );

	} );
	lightView.add( maskInView );
	container.add( lightView );

	const projectorMedia = new UIRow().setDisplay( 'none' );
	projectorMedia.add( new UIText( 'Projection' ).setClass( 'Label' ) );
	// The media path lives in the projector script's code (media.src = "assets/…"), so read it from there.
	const projectorMediaButton = new UIButton( 'Choose media…' );
	function updateProjectorMedia( object ) {

		const script = editor.scripts[ object?.uuid ]?.find( script => script.assetBehavior === 'projector' );
		const source = script?.source || '';
		const path = source.match( /media\.src = "assets\/([^"]+)"/ )?.[ 1 ];
		const live = ! path && /projector\.attach\( feed\.canvas \)/.test( source );
		projectorMediaButton.dom.textContent = path ? path.split( '/' ).pop() : live ? 'Live canvas' : 'Choose media…';
		projectorMediaButton.dom.title = path ? 'assets/' + path + ' · click to choose other media' : 'Choose an image or video to project';

	}
	signals.scriptChanged.add( script => {

		if ( isProjector( editor.selected ) && script?.assetBehavior === 'projector' ) updateProjectorMedia( editor.selected );

	} );
	projectorMedia.add( projectorMediaButton.onClick( () => {

		const object = editor.selected;
		const browser = editor.assetBrowser;
		const epoch = browser.epoch;
		browser.open( { kind: 'projector', stay: true, onPick: entry => browser.setProjectorMedia( entry, object, epoch ) } );

	} ) );
	container.add( projectorMedia );

	// uuid

	const objectUUIDRow = new UIRow();
	const objectUUID = new UIInput().setWidth( '102px' ).setFontSize( '12px' ).setDisabled( true );
	const objectUUIDRenew = new UIButton( strings.getKey( 'sidebar/object/new' ) ).setMarginLeft( '7px' ).onClick( function () {

		objectUUID.setValue( THREE.MathUtils.generateUUID() );

		editor.execute( new SetUuidCommand( editor, editor.selected, objectUUID.getValue() ) );

	} );

	objectUUIDRow.add( new UIText( strings.getKey( 'sidebar/object/uuid' ) ).setClass( 'Label' ) );
	objectUUIDRow.add( objectUUID );
	objectUUIDRow.add( objectUUIDRenew );

	container.add( objectUUIDRow );

	// name

	const objectNameRow = new UIRow();
	const objectName = new UIInput().setWidth( '150px' ).setFontSize( '12px' ).onChange( function () {

		editor.execute( new SetValueCommand( editor, editor.selected, 'name', objectName.getValue() ) );

	} );

	objectNameRow.add( new UIText( strings.getKey( 'sidebar/object/name' ) ).setClass( 'Label' ) );
	objectNameRow.add( objectName );

	container.add( objectNameRow );

	const transform = new ObjectTransformControls( editor );
	container.add( ...transform.rows );

	// fov

	const objectFovRow = new UIRow();
	const objectFov = new UINumber().onChange( update );

	objectFovRow.add( new UIText( strings.getKey( 'sidebar/object/fov' ) ).setClass( 'Label' ) );
	objectFovRow.add( objectFov );

	container.add( objectFovRow );
	const cameraLens = createCameraLensControls( editor );
	const uvWarp = createUVWarpControls( editor );
	container.dom.append( cameraLens.dom, uvWarp.dom );

	const directorNavigationRow = new UIRow().add(
		new UIText( 'Navigation' ).setClass( 'Label' ),
		new UIText( 'Orbit / Pan / Zoom + Fly (`)' )
	);
	container.add( directorNavigationRow );

	const cameraControllerRow = new UIRow();
	const cameraController = new UISelect().setOptions( {
		none: 'None', orbit: 'Orbit', fly: 'Fly', firstPerson: 'First Person', thirdPerson: 'Third Person'
	} );
	cameraController.dom.setAttribute( 'aria-label', 'Camera controller' );
	cameraController.dom.title = 'Camera controls for Play and exported scenes';
	cameraControllerRow.add( new UIText( 'Controller' ).setClass( 'Label' ), cameraController );
	container.add( cameraControllerRow );

	const mainCameraRow = new UIRow();
	const mainCameraButton = new UIButton( 'Set as main camera' ).onClick( () => {

		const camera = editor.selected;
		if ( ( ! camera?.isCamera && ! isProjector( camera ) ) || hasRestriction( camera, 'disabled' ) ) return;
		setMainCamera( camera, 'view' );

	} );
	mainCameraRow.add( new UIText( 'Export camera' ).setClass( 'Label' ), mainCameraButton );
	container.add( mainCameraRow );

	const projectorOutputRow = new UIRow();
	const projectorOutput = new UISelect().setOptions( { view: 'Rendered lens view', texture: 'Masked texture' } );
	projectorOutput.dom.setAttribute( 'aria-label', 'Projector output' );
	projectorOutput.onChange( () => setMainCamera( editor.selected, projectorOutput.getValue() ) );
	projectorOutputRow.add( new UIText( 'Projector output' ).setClass( 'Label' ), projectorOutput );
	container.add( projectorOutputRow );

	const textureWindowButton = new UIButton( 'Show texture output' ).onClick( () => {

		if ( isProjector( editor.selected ) && ! hasRestriction( editor.selected, 'disabled' ) ) showProjectorOutput( editor.selected );

	} );
	const textureWindowRow = new UIRow().add( textureWindowButton );
	container.add( textureWindowRow );

	function setMainCamera( source, output ) {

		const data = { ...editor.scene.userData, mainCamera: source === editor.camera ? null : source.uuid };
		if ( isProjector( source ) ) data.mainCameraOutput = output;
		else delete data.mainCameraOutput;
		const command = new SetValueCommand( editor, editor.scene, 'userData', data );
		command.updatable = false;
		editor.execute( command );

	}

	const cameraFollowRow = new UIRow();
	const cameraFollow = new UISelect();
	cameraFollow.dom.setAttribute( 'aria-label', 'Follow target' );
	cameraFollowRow.add( new UIText( 'Follow target' ).setClass( 'Label' ), cameraFollow );
	container.add( cameraFollowRow );
	function setCameraController( changes ) {

		const camera = editor.selected;
		if ( camera === editor.camera ) return;
		const script = cameraControllerScript( editor, camera );
		const settings = { ...cameraControllerSettings( editor, camera ), ...changes };
		const commands = [];
		if ( settings.mode === 'none' ) {

			if ( script ) commands.push( new RemoveScriptCommand( editor, camera, script ) );

		} else if ( script ) {

			const command = new SetScriptValueCommand( editor, camera, script, 'paramValues', { ...script.paramValues, ...settings } );
			command.updatable = false;
			commands.push( command );
			if ( script.enabled === false ) commands.push( new SetScriptValueCommand( editor, camera, script, 'enabled', true ) );

		} else {

			commands.push( new AddScriptCommand( editor, camera, createCameraControllerScript( settings ) ) );

		}
		// Migrate older preset metadata when a controller is attached or detached.
		if ( camera.userData.threeditor?.cameraController || camera.userData.threeditor?.cameraFollow ) {

			const metadata = { ...camera.userData.threeditor };
			delete metadata.cameraController;
			delete metadata.cameraFollow;
			const command = new SetValueCommand( editor, camera, 'userData', { ...camera.userData, threeditor: metadata } );
			command.updatable = false;
			commands.push( command );

		}
		if ( commands.length ) editor.execute( commands.length === 1 ? commands[ 0 ] : new MultiCmdsCommand( editor, commands ) );
		updateCameraController( camera );

	}
	cameraController.onChange( () => setCameraController( { mode: cameraController.getValue() } ) );
	cameraFollow.onChange( () => setCameraController( { follow: cameraFollow.getValue() } ) );

	function updateCameraController( object ) {

		const isCamera = object.isCamera && object !== editor.camera;
		const projector = isProjector( object );
		mainCameraRow.setDisplay( object.isCamera || projector ? '' : 'none' );
		const isMain = editor.mainCameraSource === object;
		projectorOutputRow.setDisplay( projector && isMain ? '' : 'none' );
		textureWindowRow.setDisplay( projector ? '' : 'none' );
		projectorMedia.setDisplay( projector ? '' : 'none' );
		if ( projector ) updateProjectorMedia( object );
		textureWindowButton.setDisabled( hasRestriction( object, 'disabled' ) );
		projectorOutput.setValue( editor.mainCameraOutput || 'view' );
		mainCameraButton.dom.textContent = isMain ? '★ Main camera' : 'Set as main camera';
		mainCameraButton.setDisabled( isMain || hasRestriction( object, 'disabled' ) );
		const settings = cameraControllerSettings( editor, object );
		directorNavigationRow.setDisplay( object === editor.camera ? '' : 'none' );
		cameraControllerRow.setDisplay( isCamera ? '' : 'none' );
		cameraController.setValue( settings.mode || 'none' );
		const showFollow = isCamera && settings.mode === 'thirdPerson';
		cameraFollowRow.setDisplay( showFollow ? '' : 'none' );
		if ( showFollow ) {

			const options = { '': 'Choose object' };
			editor.scene.traverse( target => {

				if ( target !== editor.scene && ! target.isCamera && ! target.isHelper ) options[ target.uuid ] = target.name || target.type;

			} );
			cameraFollow.setOptions( options ).setValue( settings.follow || '' );

		}

	}

	// left

	const objectLeftRow = new UIRow();
	const objectLeft = new UINumber().onChange( update );

	objectLeftRow.add( new UIText( strings.getKey( 'sidebar/object/left' ) ).setClass( 'Label' ) );
	objectLeftRow.add( objectLeft );

	container.add( objectLeftRow );

	// right

	const objectRightRow = new UIRow();
	const objectRight = new UINumber().onChange( update );

	objectRightRow.add( new UIText( strings.getKey( 'sidebar/object/right' ) ).setClass( 'Label' ) );
	objectRightRow.add( objectRight );

	container.add( objectRightRow );

	// top

	const objectTopRow = new UIRow();
	const objectTop = new UINumber().onChange( update );

	objectTopRow.add( new UIText( strings.getKey( 'sidebar/object/top' ) ).setClass( 'Label' ) );
	objectTopRow.add( objectTop );

	container.add( objectTopRow );

	// bottom

	const objectBottomRow = new UIRow();
	const objectBottom = new UINumber().onChange( update );

	objectBottomRow.add( new UIText( strings.getKey( 'sidebar/object/bottom' ) ).setClass( 'Label' ) );
	objectBottomRow.add( objectBottom );

	container.add( objectBottomRow );

	// near

	const objectNearRow = new UIRow();
	const objectNear = new UINumber().onChange( update );

	objectNearRow.add( new UIText( strings.getKey( 'sidebar/object/near' ) ).setClass( 'Label' ) );
	objectNearRow.add( objectNear );

	container.add( objectNearRow );

	// far

	const objectFarRow = new UIRow();
	const objectFar = new UINumber().onChange( update );

	objectFarRow.add( new UIText( strings.getKey( 'sidebar/object/far' ) ).setClass( 'Label' ) );
	objectFarRow.add( objectFar );

	container.add( objectFarRow );

	// intensity

	const objectIntensityRow = new UIRow();
	const objectIntensity = new UINumber().onChange( update );

	objectIntensityRow.add( new UIText( strings.getKey( 'sidebar/object/intensity' ) ).setClass( 'Label' ) );
	objectIntensityRow.add( objectIntensity );

	container.add( objectIntensityRow );

	// color

	const objectColorRow = new UIRow();
	const objectColor = new UIColor().onInput( update );

	objectColorRow.add( new UIText( strings.getKey( 'sidebar/object/color' ) ).setClass( 'Label' ) );
	objectColorRow.add( objectColor );

	container.add( objectColorRow );

	// ground color

	const objectGroundColorRow = new UIRow();
	const objectGroundColor = new UIColor().onInput( update );

	objectGroundColorRow.add( new UIText( strings.getKey( 'sidebar/object/groundcolor' ) ).setClass( 'Label' ) );
	objectGroundColorRow.add( objectGroundColor );

	container.add( objectGroundColorRow );

	// distance

	const objectDistanceRow = new UIRow();
	const objectDistance = new UINumber().setRange( 0, Infinity ).onChange( update );

	objectDistanceRow.add( new UIText( strings.getKey( 'sidebar/object/distance' ) ).setClass( 'Label' ) );
	objectDistanceRow.add( objectDistance );

	container.add( objectDistanceRow );

	// angle

	const objectAngleRow = new UIRow();
	const objectAngle = new UINumber().setPrecision( 3 ).setRange( 0, Math.PI / 2 ).onChange( update );

	objectAngleRow.add( new UIText( strings.getKey( 'sidebar/object/angle' ) ).setClass( 'Label' ) );
	objectAngleRow.add( objectAngle );

	container.add( objectAngleRow );

	// penumbra

	const objectPenumbraRow = new UIRow();
	const objectPenumbra = new UINumber().setRange( 0, 1 ).onChange( update );

	objectPenumbraRow.add( new UIText( strings.getKey( 'sidebar/object/penumbra' ) ).setClass( 'Label' ) );
	objectPenumbraRow.add( objectPenumbra );

	container.add( objectPenumbraRow );

	// decay

	const objectDecayRow = new UIRow();
	const objectDecay = new UINumber().setRange( 0, Infinity ).onChange( update );

	objectDecayRow.add( new UIText( strings.getKey( 'sidebar/object/decay' ) ).setClass( 'Label' ) );
	objectDecayRow.add( objectDecay );

	container.add( objectDecayRow );

	// shadow

	const objectShadowRow = new UIRow();

	objectShadowRow.add( new UIText( strings.getKey( 'sidebar/object/shadow' ) ).setClass( 'Label' ) );

	const objectCastShadow = new UIBoolean( false, strings.getKey( 'sidebar/object/cast' ) ).onChange( update );
	objectShadowRow.add( objectCastShadow );

	const objectReceiveShadow = new UIBoolean( false, strings.getKey( 'sidebar/object/receive' ) ).onChange( update );
	objectShadowRow.add( objectReceiveShadow );

	container.add( objectShadowRow );

	// shadow intensity

	const objectShadowIntensityRow = new UIRow();

	objectShadowIntensityRow.add( new UIText( strings.getKey( 'sidebar/object/shadowIntensity' ) ).setClass( 'Label' ) );

	const objectShadowIntensity = new UINumber( 0 ).setRange( 0, 1 ).onChange( update );
	objectShadowIntensityRow.add( objectShadowIntensity );

	container.add( objectShadowIntensityRow );

	// shadow bias

	const objectShadowBiasRow = new UIRow();

	objectShadowBiasRow.add( new UIText( strings.getKey( 'sidebar/object/shadowBias' ) ).setClass( 'Label' ) );

	const objectShadowBias = new UINumber( 0 ).setPrecision( 5 ).setStep( 0.0001 ).setNudge( 0.00001 ).onChange( update );
	objectShadowBiasRow.add( objectShadowBias );

	container.add( objectShadowBiasRow );

	// shadow normal offset

	const objectShadowNormalBiasRow = new UIRow();

	objectShadowNormalBiasRow.add( new UIText( strings.getKey( 'sidebar/object/shadowNormalBias' ) ).setClass( 'Label' ) );

	const objectShadowNormalBias = new UINumber( 0 ).onChange( update );
	objectShadowNormalBiasRow.add( objectShadowNormalBias );

	container.add( objectShadowNormalBiasRow );

	// shadow radius

	const objectShadowRadiusRow = new UIRow();

	objectShadowRadiusRow.add( new UIText( strings.getKey( 'sidebar/object/shadowRadius' ) ).setClass( 'Label' ) );

	const objectShadowRadius = new UINumber( 1 ).onChange( update );
	objectShadowRadiusRow.add( objectShadowRadius );

	container.add( objectShadowRadiusRow );

	// visible

	const objectVisibleRow = new UIRow();
	const objectVisible = new UICheckbox().onChange( update );

	objectVisibleRow.add( new UIText( strings.getKey( 'sidebar/object/visible' ) ).setClass( 'Label' ) );
	objectVisibleRow.add( objectVisible );

	container.add( objectVisibleRow );

	const annotation = new UICheckbox().onChange( () => {

		const object = editor.selected;
		if ( ! object || ! isPencilStroke( object ) || hasRestriction( object, 'locked' ) ) return;
		const command = new SetValueCommand( editor, object, 'userData', { ...object.userData, annotation: annotation.getValue() } );
		command.updatable = false;
		editor.execute( command, 'Toggle pencil annotation' );

	} );
	annotation.dom.setAttribute( 'aria-label', 'Annotation' );
	annotation.dom.title = 'Show this pencil mark only while editing';
	const annotationRow = new UIRow().add( new UIText( 'Annotation' ).setClass( 'Label' ), annotation );
	container.add( annotationRow );

	const emptyStyle = new UISelect().setOptions( Object.fromEntries( emptyDisplays ) ).onChange( updateEmpty );
	const emptySize = new UINumber( 1 ).setRange( .01, 10000 ).onChange( updateEmpty );
	emptyStyle.dom.setAttribute( 'aria-label', 'Empty display' );
	emptySize.dom.setAttribute( 'aria-label', 'Empty display size' );
	const emptyRow = new UIRow().add( new UIText( 'Empty Display' ).setClass( 'Label' ), emptyStyle, emptySize );
	container.add( emptyRow );

	function updateEmpty() {

		const object = editor.selected;
		if ( ! object?.userData.emptyDisplay || hasRestriction( object, 'locked' ) ) return;
		const command = new SetValueCommand( editor, object, 'userData', { ...object.userData, emptyDisplay: { style: emptyStyle.getValue(), size: emptySize.getValue() } } );
		editor.execute( command, 'Set empty display' );

	}

	const referenceOpacity = new UINumber( 1 ).setRange( 0, 1 ).setPrecision( 2 ).onChange( () => {

		const object = editor.selected;
		if ( object?.userData.modelReference?.kind !== 'image' || hasRestriction( object, 'locked' ) ) return;
		editor.execute( new SetMaterialValueCommand( editor, object, 'opacity', referenceOpacity.getValue() ), 'Set reference opacity' );

	} );
	referenceOpacity.dom.setAttribute( 'aria-label', 'Reference opacity' );
	const referenceImage = new UIButton( 'Choose image…' ).onClick( () => {

		const object = editor.selected;
		if ( object?.userData.modelReference?.kind === 'image' ) chooseImageReference( editor, object.userData.modelReference.depth, object );

	} );
	const referenceRow = new UIRow().add( new UIText( 'Image Reference' ).setClass( 'Label' ), referenceImage, referenceOpacity );
	container.add( referenceRow );

	const bodyMode = new UISelect().setOptions( { off: 'Off', dynamic: 'Dynamic', fixed: 'Fixed', kinematic: 'Kinematic' } );
	const bodyShape = new UISelect().setOptions( shapeNames );
	const bodySensor = new UICheckbox();
	const bodyFields = [
		[ 'mass', 'Mass', .01, 1e4 ], [ 'damping', 'Damping', 0, 100 ], [ 'gravity', 'Gravity', -10, 10 ],
		[ 'friction', 'Friction', 0, 4 ], [ 'restitution', 'Bounciness', 0, 1 ]
	].map( ( [ key, label, min, max ] ) => [ key, label, new UINumber().setRange( min, max ) ] );
	const bodyRelease = new UINumber().setRange( 0, 1e6 ).setPrecision( 0 ).setStep( 1 );
	bodyRelease.dom.title = 'The frame at which physics takes over. Until then the object follows its keyframes';
	function changeBody() {

		const object = editor.selected, mode = bodyMode.getValue();
		if ( mode !== 'off' && ! object.userData.rigidBody && ! object.userData.armatureCollider ) return setBodies( editor, [ object ], mode );
		const settings = { release: bodyRelease.getValue() / timelineData( editor.scene ).fps, mode: bodyMode.getValue(), shape: bodyShape.getValue(), sensor: bodySensor.getValue() };
		for ( const [ key, , field ] of bodyFields ) settings[ key ] = field.getValue();
		setRigidBody( editor, editor.selected, settings );

	}
	function bodyRow( label, field ) {

		field.dom.setAttribute( 'aria-label', label );
		const row = new UIRow().add( new UIText( label ).setClass( 'Label' ), field.onChange( changeBody ) );
		container.add( row );
		return row;

	}
	const bodyModeRow = bodyRow( 'Rigid Body', bodyMode );
	const bodyRows = [ bodyRow( 'Collider Shape', bodyShape ), bodyRow( 'Sensor', bodySensor ),
		...bodyFields.map( ( [ , label, field ] ) => bodyRow( label, field ) ) ];
	const bodyReleaseRow = bodyRow( 'Release Frame', bodyRelease );
	const updateJoint = addJointFields( editor, container );

	function updateBody( object ) {

		const supported = supportsRigidBody( object );
		const settings = rigidBodySettings( object.userData.rigidBody ?? object.userData.armatureCollider );
		const locked = hasRestriction( object, 'locked' ) || hasRestriction( object, 'disabled' );
		const defaults = settings ?? rigidBodySettings( { mode: 'dynamic' } );
		bodyModeRow.setDisplay( supported ? '' : 'none' );
		bodyMode.setValue( settings?.mode ?? 'off' ).setDisabled( locked );
		for ( const row of bodyRows ) row.setDisplay( supported && settings ? '' : 'none' );
		bodyReleaseRow.setDisplay( supported && settings?.mode === 'dynamic' ? '' : 'none' );
		bodyRelease.setValue( defaults.release * timelineData( editor.scene ).fps ).setDisabled( locked );
		updateJoint();
		bodyShape.setValue( defaults.shape ).setDisabled( locked );
		bodySensor.setValue( defaults.sensor ).setDisabled( locked );
		for ( const [ key, , field ] of bodyFields ) field.setValue( defaults[ key ] ).setDisabled( locked );

	}

	// frustumCulled

	const objectFrustumCulledRow = new UIRow();
	const objectFrustumCulled = new UICheckbox().onChange( update );

	objectFrustumCulledRow.add( new UIText( strings.getKey( 'sidebar/object/frustumcull' ) ).setClass( 'Label' ) );
	objectFrustumCulledRow.add( objectFrustumCulled );

	container.add( objectFrustumCulledRow );

	// renderOrder

	const objectRenderOrderRow = new UIRow();
	const objectRenderOrder = new UIInteger().setWidth( '50px' ).onChange( update );

	objectRenderOrderRow.add( new UIText( strings.getKey( 'sidebar/object/renderorder' ) ).setClass( 'Label' ) );
	objectRenderOrderRow.add( objectRenderOrder );

	container.add( objectRenderOrderRow );

	// The settings the selected element was created with (Pencil stroke
	// brush, path or shape options), editable here as in the Modeling tab.
	const elementHost = document.createElement( 'div' );
	elementHost.className = 'element-host';
	container.dom.append( elementHost );
	function updateElement() {

		elementHost.replaceChildren();
		const object = editor.selected;
		if ( ! object || hasRestriction( object, 'locked' ) ) return;
		const status = document.createElement( 'p' );
		status.setAttribute( 'role', 'status' );
		const run = action => {

			try { status.textContent = ''; action(); }
			catch ( error ) { status.textContent = error.message; }

		};
		addElementProperties( editor, elementHost, run );
		if ( elementHost.childElementCount ) elementHost.append( status );

	}
	signals.objectSelected.add( updateElement );
	signals.geometryChanged.add( object => { if ( object === editor.selected ) updateElement(); } );

	// user data: a collapsed section at the bottom of the panel (added last).

	const objectUserData = createUserDataSection( {
		title: strings.getKey( 'sidebar/object/userdata' ),
		onApply: () => update(),
		onOpenEditor: () => editor.selected && signals.editScript.dispatch( editor.selected, 'userData:object' )
	} );

	// Export JSON

	const exportJson = new UIButton( strings.getKey( 'sidebar/object/export' ) );
	exportJson.setMarginLeft( '120px' );
	exportJson.onClick( function () {

		const object = editor.selected;

		let output = object.toJSON();

		try {

			output = JSON.stringify( output, null, '\t' );
			output = output.replace( /[\n\t]+([\d\.e\-\[\]]+)/g, '$1' );

		} catch ( error ) {

			output = JSON.stringify( output );

		}


		editor.utils.save( new Blob( [ output ] ), `${ objectName.getValue() || 'object' }.json` );

	} );
	container.add( exportJson );

	//

	function key( anchor, property, field, kind = 'object', display = value => field.setValue( value ), label = anchor.dom.textContent ) {

		addTimelineKey( editor, anchor, label, () => editor.selected && ( {
			object: editor.selected.uuid, kind, property, label: kind === 'shadow' ? 'Shadow · ' + property : property
		} ), { field, display } );

	}
	for ( const [ row, property, field ] of [
		[ objectNameRow, 'name', objectName ], [ objectFovRow, 'fov', objectFov ],
		[ objectLeftRow, 'left', objectLeft ], [ objectRightRow, 'right', objectRight ],
		[ objectTopRow, 'top', objectTop ], [ objectBottomRow, 'bottom', objectBottom ],
		[ objectNearRow, 'near', objectNear ], [ objectFarRow, 'far', objectFar ],
		[ objectIntensityRow, 'intensity', objectIntensity ], [ objectColorRow, 'color', objectColor ],
		[ objectGroundColorRow, 'groundColor', objectGroundColor ], [ objectDistanceRow, 'distance', objectDistance ],
		[ objectAngleRow, 'angle', objectAngle ], [ objectPenumbraRow, 'penumbra', objectPenumbra ],
		[ objectDecayRow, 'decay', objectDecay ], [ objectVisibleRow, 'visible', objectVisible ],
		[ objectFrustumCulledRow, 'frustumCulled', objectFrustumCulled ], [ objectRenderOrderRow, 'renderOrder', objectRenderOrder ]
	] ) key( { dom: row.dom.firstElementChild }, property, field );

	for ( const [ row, property, field ] of [
		[ objectShadowIntensityRow, 'intensity', objectShadowIntensity ], [ objectShadowBiasRow, 'bias', objectShadowBias ],
		[ objectShadowNormalBiasRow, 'normalBias', objectShadowNormalBias ], [ objectShadowRadiusRow, 'radius', objectShadowRadius ]
	] ) key( { dom: row.dom.firstElementChild }, property, field, 'shadow' );
	key( objectCastShadow, 'castShadow', objectCastShadow );
	key( objectReceiveShadow, 'receiveShadow', objectReceiveShadow );

	function update() {

		const object = editor.selected;

		if ( object !== null ) {

			if ( object.fov !== undefined && Math.abs( object.fov - objectFov.getValue() ) >= 0.01 ) {

				editor.execute( new SetValueCommand( editor, object, 'fov', objectFov.getValue() ) );
				object.updateProjectionMatrix();

			}

			if ( object.left !== undefined && Math.abs( object.left - objectLeft.getValue() ) >= 0.01 ) {

				editor.execute( new SetValueCommand( editor, object, 'left', objectLeft.getValue() ) );
				object.updateProjectionMatrix();

			}

			if ( object.right !== undefined && Math.abs( object.right - objectRight.getValue() ) >= 0.01 ) {

				editor.execute( new SetValueCommand( editor, object, 'right', objectRight.getValue() ) );
				object.updateProjectionMatrix();

			}

			if ( object.top !== undefined && Math.abs( object.top - objectTop.getValue() ) >= 0.01 ) {

				editor.execute( new SetValueCommand( editor, object, 'top', objectTop.getValue() ) );
				object.updateProjectionMatrix();

			}

			if ( object.bottom !== undefined && Math.abs( object.bottom - objectBottom.getValue() ) >= 0.01 ) {

				editor.execute( new SetValueCommand( editor, object, 'bottom', objectBottom.getValue() ) );
				object.updateProjectionMatrix();

			}

			if ( object.near !== undefined && Math.abs( object.near - objectNear.getValue() ) >= 0.01 ) {

				editor.execute( new SetValueCommand( editor, object, 'near', objectNear.getValue() ) );
				if ( object.isOrthographicCamera ) {

					object.updateProjectionMatrix();

				}

			}

			if ( object.far !== undefined && Math.abs( object.far - objectFar.getValue() ) >= 0.01 ) {

				editor.execute( new SetValueCommand( editor, object, 'far', objectFar.getValue() ) );
				if ( object.isOrthographicCamera ) {

					object.updateProjectionMatrix();

				}

			}

			if ( object.intensity !== undefined && Math.abs( object.intensity - objectIntensity.getValue() ) >= 0.01 ) {

				editor.execute( new SetValueCommand( editor, object, 'intensity', objectIntensity.getValue() ) );

			}

			if ( object.color !== undefined && object.color.getHex() !== objectColor.getHexValue() ) {

				editor.execute( new SetColorCommand( editor, object, 'color', objectColor.getHexValue() ) );

			}

			if ( object.groundColor !== undefined && object.groundColor.getHex() !== objectGroundColor.getHexValue() ) {

				editor.execute( new SetColorCommand( editor, object, 'groundColor', objectGroundColor.getHexValue() ) );

			}

			if ( object.distance !== undefined && Math.abs( object.distance - objectDistance.getValue() ) >= 0.01 ) {

				editor.execute( new SetValueCommand( editor, object, 'distance', objectDistance.getValue() ) );

			}

			if ( object.angle !== undefined && Math.abs( object.angle - objectAngle.getValue() ) >= 0.01 ) {

				editor.execute( new SetValueCommand( editor, object, 'angle', objectAngle.getValue() ) );

			}

			if ( object.penumbra !== undefined && Math.abs( object.penumbra - objectPenumbra.getValue() ) >= 0.01 ) {

				editor.execute( new SetValueCommand( editor, object, 'penumbra', objectPenumbra.getValue() ) );

			}

			if ( object.decay !== undefined && Math.abs( object.decay - objectDecay.getValue() ) >= 0.01 ) {

				editor.execute( new SetValueCommand( editor, object, 'decay', objectDecay.getValue() ) );

			}

			if ( object.visible !== objectVisible.getValue() ) {

				editor.execute( new SetValueCommand( editor, object, 'visible', objectVisible.getValue() ) );

			}

			if ( object.frustumCulled !== objectFrustumCulled.getValue() ) {

				editor.execute( new SetValueCommand( editor, object, 'frustumCulled', objectFrustumCulled.getValue() ) );

			}

			if ( object.renderOrder !== objectRenderOrder.getValue() ) {

				editor.execute( new SetValueCommand( editor, object, 'renderOrder', objectRenderOrder.getValue() ) );

			}

			if ( object.castShadow !== undefined && object.castShadow !== objectCastShadow.getValue() ) {

				editor.execute( new SetValueCommand( editor, object, 'castShadow', objectCastShadow.getValue() ) );

			}

			if ( object.receiveShadow !== objectReceiveShadow.getValue() ) {

				if ( object.material !== undefined ) object.material.needsUpdate = true;
				editor.execute( new SetValueCommand( editor, object, 'receiveShadow', objectReceiveShadow.getValue() ) );

			}

			if ( object.shadow !== undefined ) {

				if ( object.shadow.intensity !== objectShadowIntensity.getValue() ) {

					editor.execute( new SetShadowValueCommand( editor, object, 'intensity', objectShadowIntensity.getValue() ) );

				}

				if ( object.shadow.bias !== objectShadowBias.getValue() ) {

					editor.execute( new SetShadowValueCommand( editor, object, 'bias', objectShadowBias.getValue() ) );

				}

				if ( object.shadow.normalBias !== objectShadowNormalBias.getValue() ) {

					editor.execute( new SetShadowValueCommand( editor, object, 'normalBias', objectShadowNormalBias.getValue() ) );

				}

				if ( object.shadow.radius !== objectShadowRadius.getValue() ) {

					editor.execute( new SetShadowValueCommand( editor, object, 'radius', objectShadowRadius.getValue() ) );

				}

			}

			try {

				const userData = JSON.parse( objectUserData.getValue() );
				if ( JSON.stringify( object.userData ) != JSON.stringify( userData ) ) {

					editor.execute( new SetValueCommand( editor, object, 'userData', userData ) );

				}

			} catch ( exception ) {

				console.warn( exception );

			}

		}

	}

	function updateRows( object ) {

		const properties = {
			'fov': objectFovRow,
			'left': objectLeftRow,
			'right': objectRightRow,
			'top': objectTopRow,
			'bottom': objectBottomRow,
			'near': objectNearRow,
			'far': objectFarRow,
			'intensity': objectIntensityRow,
			'color': objectColorRow,
			'groundColor': objectGroundColorRow,
			'distance': objectDistanceRow,
			'angle': objectAngleRow,
			'penumbra': objectPenumbraRow,
			'decay': objectDecayRow,
			'castShadow': objectShadowRow,
			'receiveShadow': objectReceiveShadow,
			'shadow': [ objectShadowIntensityRow, objectShadowBiasRow, objectShadowNormalBiasRow, objectShadowRadiusRow ]
		};

		for ( const property in properties ) {

			const uiElement = properties[ property ];

			if ( Array.isArray( uiElement ) === true ) {

				for ( let i = 0; i < uiElement.length; i ++ ) {

					uiElement[ i ].setDisplay( object[ property ] !== undefined ? '' : 'none' );

				}

			} else {

				uiElement.setDisplay( object[ property ] !== undefined ? '' : 'none' );

			}

		}

		//

		if ( object.isLight ) {

			objectReceiveShadow.setDisplay( 'none' );

		}

		if ( object.isAmbientLight || object.isHemisphereLight ) {

			objectShadowRow.setDisplay( 'none' );

		}

	}

	// events

	signals.objectSelected.add( function ( object ) {

		if ( object !== null ) {

			container.setDisplay( 'block' );

			updateRows( object );
			updateUI( object );

		} else {

			container.setDisplay( 'none' );

		}

	} );

	signals.objectChanged.add( function ( object ) {

		if ( object === editor.scene && editor.selected ) updateCameraController( editor.selected );
		let selected = editor.selected;
		while ( selected && selected !== object ) selected = selected.parent;
		if ( ! selected ) return;

		updateUI( editor.selected );

	} );

	signals.refreshSidebarObject3D.add( function ( object ) {

		if ( object !== editor.selected ) return;

		updateUI( object );

	} );
	for ( const signal of [ signals.scriptAdded, signals.scriptRemoved, signals.scriptChanged ] ) {

		signal.add( () => { if ( editor.selected ) updateCameraController( editor.selected ); } );

	}

	function updateUI( object ) {

		cameraLens.update( object );
		uvWarp.update( object );
		updateBody( object );

		const empty = object.userData.emptyDisplay;
		const image = object.userData.modelReference?.kind === 'image';
		const locked = hasRestriction( object, 'locked' );
		emptyRow.setDisplay( empty && ! image ? '' : 'none' );
		referenceRow.setDisplay( image ? '' : 'none' );
		if ( empty && ! image ) {

			emptyStyle.setValue( empty.style ).setDisabled( locked );
			emptySize.setValue( empty.size ).setDisabled( locked );

		}
		if ( image ) {

			referenceOpacity.setValue( object.material.opacity ).setDisabled( locked || ! object.material.map );
			referenceImage.setDisabled( locked );

		}

		updateCameraController( object );
		lightView.setDisplay( hasLightView( object ) ? '' : 'none' );
		lookThrough.setDisabled( hasRestriction( object, 'disabled' ) );
		maskInView.setDisplay( canMaskLight( object ) ? '' : 'none' );
		maskInView.setDisabled( ! canEditLightMask( object ) );
		maskInView.dom.title = canEditLightMask( object ) ? '' : 'Enable and unlock this light to edit its mask';

		objectType.setValue( isProjector( object ) ? 'Projector' : object.type );

		objectUUID.setValue( object.uuid );
		objectName.setValue( object.name );

		transform.update( object );

		if ( object.fov !== undefined ) {

			objectFov.setValue( object.fov );

		}

		if ( object.left !== undefined ) {

			objectLeft.setValue( object.left );

		}

		if ( object.right !== undefined ) {

			objectRight.setValue( object.right );

		}

		if ( object.top !== undefined ) {

			objectTop.setValue( object.top );

		}

		if ( object.bottom !== undefined ) {

			objectBottom.setValue( object.bottom );

		}

		if ( object.near !== undefined ) {

			objectNear.setValue( object.near );

		}

		if ( object.far !== undefined ) {

			objectFar.setValue( object.far );

		}

		if ( object.intensity !== undefined ) {

			objectIntensity.setValue( object.intensity );

		}

		if ( object.color !== undefined ) {

			objectColor.setHexValue( object.color.getHexString() );

		}

		if ( object.groundColor !== undefined ) {

			objectGroundColor.setHexValue( object.groundColor.getHexString() );

		}

		if ( object.distance !== undefined ) {

			objectDistance.setValue( object.distance );

		}

		if ( object.angle !== undefined ) {

			objectAngle.setValue( object.angle );

		}

		if ( object.penumbra !== undefined ) {

			objectPenumbra.setValue( object.penumbra );

		}

		if ( object.decay !== undefined ) {

			objectDecay.setValue( object.decay );

		}

		if ( object.castShadow !== undefined ) {

			objectCastShadow.setValue( object.castShadow );

		}

		if ( object.receiveShadow !== undefined ) {

			objectReceiveShadow.setValue( object.receiveShadow );

		}

		if ( object.shadow !== undefined ) {

			objectShadowIntensity.setValue( object.shadow.intensity );
			objectShadowBias.setValue( object.shadow.bias );
			objectShadowNormalBias.setValue( object.shadow.normalBias );
			objectShadowRadius.setValue( object.shadow.radius );

		}

		annotationRow.setDisplay( isPencilStroke( object ) ? '' : 'none' );
		annotation.setValue( object.userData.annotation === true ).setDisabled( hasRestriction( object, 'locked' ) );
		objectVisible.setValue( object.visible );
		objectFrustumCulled.setValue( object.frustumCulled );
		objectRenderOrder.setValue( object.renderOrder );

		try {

			objectUserData.setValue( object.userData );

		} catch ( error ) {

			console.log( error );

		}




	}

	container.add( objectUserData.row );

	return container;

}

export { SidebarObject };
