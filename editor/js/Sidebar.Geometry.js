import { finishShapeDraft, startShapeDraft, startVertexPose, supportsShapeDraft } from './modeling/BlendShapes.js';
import { hasRestriction } from '../../engine/scene/ObjectRestrictions.js';
import { addTimelineKey } from './animation/TimelineKeyControl.js';
import * as THREE from 'three';

import { UIPanel, UIRow, UIText, UIInput, UIButton, UISpan, UITextArea, UINumber, UIDiv, UIBreak } from './libs/ui.js';

import { SetGeometryValueCommand } from './commands/SetGeometryValueCommand.js';

import { SidebarGeometryBufferGeometry } from './Sidebar.Geometry.BufferGeometry.js';
import { SidebarGeometryModifiers } from './Sidebar.Geometry.Modifiers.js';

import { VertexNormalsHelper } from 'three/addons/helpers/VertexNormalsHelper.js';
import { appConfirm } from './AppDialog.js?v=app-dialogs-2';

const geometryPanels = {
	BoxGeometry: () => import( './Sidebar.Geometry.BoxGeometry.js?v=outline-brushes' ),
	BufferGeometry: () => import( './Sidebar.Geometry.BufferGeometry.js' ),
	CapsuleGeometry: () => import( './Sidebar.Geometry.CapsuleGeometry.js?v=outline-brushes' ),
	CircleGeometry: () => import( './Sidebar.Geometry.CircleGeometry.js?v=outline-brushes' ),
	CylinderGeometry: () => import( './Sidebar.Geometry.CylinderGeometry.js?v=outline-brushes' ),
	DodecahedronGeometry: () => import( './Sidebar.Geometry.DodecahedronGeometry.js?v=outline-brushes' ),
	ExtrudeGeometry: () => import( './Sidebar.Geometry.ExtrudeGeometry.js?v=outline-brushes' ),
	IcosahedronGeometry: () => import( './Sidebar.Geometry.IcosahedronGeometry.js?v=outline-brushes' ),
	LatheGeometry: () => import( './Sidebar.Geometry.LatheGeometry.js?v=outliner-toggle' ),
	OctahedronGeometry: () => import( './Sidebar.Geometry.OctahedronGeometry.js?v=outline-brushes' ),
	PlaneGeometry: () => import( './Sidebar.Geometry.PlaneGeometry.js?v=outline-brushes' ),
	RingGeometry: () => import( './Sidebar.Geometry.RingGeometry.js?v=outline-brushes' ),
	ShapeGeometry: () => import( './Sidebar.Geometry.ShapeGeometry.js?v=outline-brushes' ),
	SphereGeometry: () => import( './Sidebar.Geometry.SphereGeometry.js?v=outline-brushes' ),
	TetrahedronGeometry: () => import( './Sidebar.Geometry.TetrahedronGeometry.js?v=outline-brushes' ),
	TextGeometry: () => import( './Sidebar.Geometry.TextGeometry.js' ),
	TorusGeometry: () => import( './Sidebar.Geometry.TorusGeometry.js?v=outline-brushes' ),
	TorusKnotGeometry: () => import( './Sidebar.Geometry.TorusKnotGeometry.js?v=outline-brushes' ),
	TubeGeometry: () => import( './Sidebar.Geometry.TubeGeometry.js?v=outliner-toggle' )
};

function SidebarGeometry( editor, reveal ) {

	const strings = editor.strings;

	const signals = editor.signals;

	const container = new UIPanel();
	container.setBorderTop( '0' );
	container.setDisplay( 'none' );
	container.setPaddingTop( '20px' );

	let currentGeometryType = null;

	// Actions

	/*
	let objectActions = new UISelect().setPosition( 'absolute' ).setRight( '8px' ).setFontSize( '11px' );
	objectActions.setOptions( {

		'Actions': 'Actions',
		'Center': 'Center',
		'Convert': 'Convert',
		'Flatten': 'Flatten'

	} );
	objectActions.onClick( function ( event ) {

		event.stopPropagation(); // Avoid panel collapsing

	} );
	objectActions.onChange( async function ( event ) {

		let action = this.getValue();

		let object = editor.selected;
		let geometry = object.geometry;

		if ( ! await appConfirm( action + ' ' + object.name + '?', { ok: action } ) ) return;

		switch ( action ) {

			case 'Center':

				let offset = geometry.center();

				let newPosition = object.position.clone();
				newPosition.sub( offset );
				editor.execute( new SetPositionCommand( editor, object, newPosition ) );

				editor.signals.geometryChanged.dispatch( object );

				break;

			case 'Flatten':

				let newGeometry = geometry.clone();
				newGeometry.uuid = geometry.uuid;
				newGeometry.applyMatrix( object.matrix );

				let cmds = [ new SetGeometryCommand( editor, object, newGeometry ),
					new SetPositionCommand( editor, object, new THREE.Vector3( 0, 0, 0 ) ),
					new SetRotationCommand( editor, object, new THREE.Euler( 0, 0, 0 ) ),
					new SetScaleCommand( editor, object, new THREE.Vector3( 1, 1, 1 ) ) ];

				editor.execute( new MultiCmdsCommand( editor, cmds ), 'Flatten Geometry' );

				break;

		}

		this.setValue( 'Actions' );

	} );
	container.addStatic( objectActions );
	*/

	// type

	const geometryTypeRow = new UIRow();
	const geometryType = new UIText();

	geometryTypeRow.add( new UIText( strings.getKey( 'sidebar/geometry/type' ) ).setClass( 'Label' ) );
	geometryTypeRow.add( geometryType );

	container.add( geometryTypeRow );

	// uuid

	const geometryUUIDRow = new UIRow();
	const geometryUUID = new UIInput().setWidth( '102px' ).setFontSize( '12px' ).setDisabled( true );
	const geometryUUIDRenew = new UIButton( strings.getKey( 'sidebar/geometry/new' ) ).setMarginLeft( '7px' ).onClick( function () {

		geometryUUID.setValue( THREE.MathUtils.generateUUID() );

		editor.execute( new SetGeometryValueCommand( editor, editor.selected, 'uuid', geometryUUID.getValue() ) );

	} );

	geometryUUIDRow.add( new UIText( strings.getKey( 'sidebar/geometry/uuid' ) ).setClass( 'Label' ) );
	geometryUUIDRow.add( geometryUUID );
	geometryUUIDRow.add( geometryUUIDRenew );

	container.add( geometryUUIDRow );

	// name

	const geometryNameRow = new UIRow();
	const geometryName = new UIInput().setWidth( '150px' ).setFontSize( '12px' ).onChange( function () {

		editor.execute( new SetGeometryValueCommand( editor, editor.selected, 'name', geometryName.getValue() ) );

	} );

	geometryNameRow.add( new UIText( strings.getKey( 'sidebar/geometry/name' ) ).setClass( 'Label' ) );
	geometryNameRow.add( geometryName );
	addTimelineKey( editor, { dom: geometryNameRow.dom.firstElementChild }, 'Geometry name',
		() => editor.selected && ( { kind: 'geometry', object: editor.selected.uuid, property: 'name', label: 'Geometry · name' } ),
		{ field: geometryName, display: value => geometryName.setValue( value ) } );

	container.add( geometryNameRow );

	// parameters

	const parameters = new UISpan();
	container.add( parameters );

	// buffergeometry

	container.add( new SidebarGeometryBufferGeometry( editor ) );

	// Size

	const geometryBoundingBox = new UIText().setFontSize( '12px' );

	const geometryBoundingBoxRow = new UIRow();
	geometryBoundingBoxRow.add( new UIText( strings.getKey( 'sidebar/geometry/bounds' ) ).setClass( 'Label' ) );
	geometryBoundingBoxRow.add( geometryBoundingBox );
	container.add( geometryBoundingBoxRow );

	// userData

	const geometryUserDataRow = new UIRow();
	const geometryUserData = new UITextArea().setValue( '{}' ).setWidth( '150px' ).setHeight( '40px' ).setFontSize( '12px' ).onChange( function () {

		try {

			const userData = JSON.parse( geometryUserData.getValue() );

			if ( JSON.stringify( editor.selected.geometry.userData ) != JSON.stringify( userData ) ) {

				editor.execute( new SetGeometryValueCommand( editor, editor.selected, 'userData', userData ) );

				build();

			}

		} catch ( exception ) {

			console.warn( exception );

		}

	} );
	geometryUserData.onKeyUp( function () {

		try {

			JSON.parse( geometryUserData.getValue() );

			geometryUserData.dom.classList.add( 'success' );
			geometryUserData.dom.classList.remove( 'fail' );

		} catch ( error ) {

			geometryUserData.dom.classList.remove( 'success' );
			geometryUserData.dom.classList.add( 'fail' );

		}

	} );

	geometryUserDataRow.add( new UIText( strings.getKey( 'sidebar/geometry/userdata' ) ).setClass( 'Label' ) );
	geometryUserDataRow.add( geometryUserData );

	container.add( geometryUserDataRow );

	// Helpers

	const helpersRow = new UIRow().setMarginLeft( '120px' );
	container.add( helpersRow );

	const vertexNormalsButton = new UIButton( strings.getKey( 'sidebar/geometry/show_vertex_normals' ) );
	vertexNormalsButton.onClick( function () {

		const object = editor.selected;

		if ( editor.helpers[ object.id ] === undefined ) {

			editor.addHelper( object, new VertexNormalsHelper( object, vertexNormalsSize.getValue() ) );

		} else {

			editor.removeHelper( object );

		}

		signals.sceneGraphChanged.dispatch();

	} );
	helpersRow.add( vertexNormalsButton );

	const vertexNormalsSize = new UINumber( 1 ).setWidth( '30px' ).setMarginLeft( '7px' ).setRange( 0, Infinity ).onChange( function () {

		const object = editor.selected;
		const helper = editor.helpers[ object.id ];

		if ( helper !== undefined && helper.isVertexNormalsHelper === true ) {

			helper.size = vertexNormalsSize.getValue();

			signals.objectChanged.dispatch( object );

		}

	} );
	helpersRow.add( vertexNormalsSize );

	// Export JSON

	const exportJson = new UIButton( strings.getKey( 'sidebar/geometry/export' ) );
	exportJson.setMarginLeft( '120px' );
	exportJson.onClick( function () {

		const object = editor.selected;
		const geometry = object.geometry;

		let output = geometry.toJSON();

		try {

			output = JSON.stringify( output, null, '\t' );
			output = output.replace( /[\n\t]+([\d\.e\-\[\]]+)/g, '$1' );

		} catch ( e ) {

			output = JSON.stringify( output );

		}

		editor.utils.save( new Blob( [ output ] ), `${ geometryName.getValue() || 'geometry' }.json` );

	} );
	container.add( exportJson );

	// Morph Targets

	const shapeTools = new UIDiv();
	const shapeName = new UIInput().setWidth( '100px' );
	shapeName.dom.setAttribute( 'aria-label', 'Blend shape name' );
	const createShape = new UIButton( 'New Shape' ).onClick( () => shapeAction( () => startShapeDraft( editor, editor.selected, shapeName.getValue() ) ) );
	createShape.dom.title = 'Edit or sculpt a copy beside the mesh, then apply it as a blend shape.';
	const newShapeRow = new UIRow().add( new UIText( 'Blend Shapes' ).setClass( 'Label' ), shapeName, createShape );
	const vertexPose = new UIButton( 'Edit Vertex Pose' ).onClick( () => shapeAction( () => startVertexPose( editor, editor.selected ) ) );
	vertexPose.dom.title = 'Edit mesh vertices at the current timeline frame.';
	const poseRow = new UIRow().add( vertexPose );
	const applyShape = new UIButton( 'Apply Shape' ).onClick( () => shapeAction( () => finishShapeDraft( editor, editor.selected, true ) ) );
	const discardShape = new UIButton( 'Discard Draft' ).onClick( () => shapeAction( () => finishShapeDraft( editor, editor.selected, false ) ) );
	const draftRow = new UIRow().add( applyShape, discardShape );
	const shapeStatus = new UIText();
	shapeStatus.dom.setAttribute( 'role', 'status' );
	shapeTools.add( newShapeRow, poseRow, draftRow, shapeStatus );
	container.add( shapeTools );
	function shapeAction( action ) {

		shapeStatus.setValue( '' );
		try { action(); reveal?.(); }
		catch ( error ) { shapeStatus.setValue( error.message ); }

	}

	const morphContainer = new UIDiv();
	morphContainer.setMarginTop( '20px' );
	morphContainer.setDisplay( 'none' );
	container.add( morphContainer );

	morphContainer.add( new UIText( strings.getKey( 'sidebar/geometry/morph' ) ).setTextTransform( 'uppercase' ) );
	morphContainer.add( new UIBreak() );
	morphContainer.add( new UIBreak() );

	const morphList = new UIDiv();
	morphContainer.add( morphList );

	//

	async function build() {

		const object = editor.selected;

		if ( object && object.geometry ) {

			const geometry = object.geometry;

			container.setDisplay( 'block' );

			const draft = !! object.userData.shapeDraft;
			const editable = supportsShapeDraft( object );
			const locked = hasRestriction( object, 'locked' ) || hasRestriction( object, 'disabled' );
			shapeTools.setDisplay( draft || editable ? '' : 'none' );
			vertexPose.setDisabled( locked );
			poseRow.setDisplay( editable ? '' : 'none' );
			applyShape.setTextContent( object.userData.shapeDraft?.frame !== undefined ? 'Key Frame ' + object.userData.shapeDraft.frame : 'Apply Shape' );
			newShapeRow.setDisplay( editable ? '' : 'none' );
			draftRow.setDisplay( draft ? '' : 'none' );
			createShape.setDisabled( locked );
			applyShape.setDisabled( locked );
			discardShape.setDisabled( locked );
			geometryType.setValue( geometry.type );

			geometryUUID.setValue( geometry.uuid );
			geometryName.setValue( geometry.name );

			//

			if ( currentGeometryType !== geometry.type ) {

				parameters.clear();

				if ( geometry.type === 'BufferGeometry' || geometry.type === 'InstancedBufferGeometry' ) {

					parameters.add( new SidebarGeometryModifiers( editor, object ) );

				} else {

					const { GeometryParametersPanel } = await geometryPanels[ geometry.type ]?.() || {};

					if ( editor.selected !== object || object.geometry !== geometry ) return;
					if ( GeometryParametersPanel ) parameters.add( new GeometryParametersPanel( editor, object ) );

				}

				currentGeometryType = geometry.type;

			}

			if ( geometry.boundingBox === null ) geometry.computeBoundingBox();

			const boundingBox = geometry.boundingBox;
			const x = Math.floor( ( boundingBox.max.x - boundingBox.min.x ) * 1000 ) / 1000;
			const y = Math.floor( ( boundingBox.max.y - boundingBox.min.y ) * 1000 ) / 1000;
			const z = Math.floor( ( boundingBox.max.z - boundingBox.min.z ) * 1000 ) / 1000;

			geometryBoundingBox.setInnerHTML( `${x}<br/>${y}<br/>${z}` );

			helpersRow.setDisplay( geometry.hasAttribute( 'normal' ) ? '' : 'none' );

			geometryUserData.setValue( JSON.stringify( geometry.userData, null, '  ' ) );

			//

			const helper = editor.helpers[ object.id ];

			if ( helper !== undefined && helper.isVertexNormalsHelper === true ) {

				editor.removeHelper( object );
				editor.addHelper( object, new VertexNormalsHelper( object, vertexNormalsSize.getValue() ) );

			}

			//

			morphUIElements.length = 0;
			morphList.clear();

			if ( object.morphTargetInfluences ) {

				const morphTargetDictionary = object.morphTargetDictionary;
				const morphTargetInfluences = object.morphTargetInfluences;
				const morphNames = Object.keys( morphTargetDictionary ).sort( ( a, b ) => morphTargetDictionary[ a ] - morphTargetDictionary[ b ] );

				for ( let i = 0; i < morphNames.length; i ++ ) {

					const name = morphNames[ i ];
					morphList.add( new Morph( morphTargetDictionary[ name ], name, morphTargetInfluences ) );

				}

				morphContainer.setDisplay( '' );

			} else {

				morphContainer.setDisplay( 'none' );

			}

		}

	}

	const morphUIElements = [];

	function Morph( index, name, morphTargetInfluences ) {

		const container = new UIRow();

		const morphName = new UIText( name ).setWidth( '200px' );
		container.add( morphName );

		const morphInfluence = new UINumber().setWidth( '60px' ).setRange( 0, 1 ).onChange( function updateMorphInfluence() {

			morphTargetInfluences[ index ] = morphInfluence.getValue();
			signals.objectChanged.dispatch( editor.selected );

		} );
		morphInfluence.setValue( morphTargetInfluences[ index ] );

		morphInfluence.dom.setAttribute( 'aria-label', 'Influence ' + name );
		container.add( morphInfluence );
		if ( supportsShapeDraft( editor.selected ) ) {

			const edit = new UIButton( 'Edit' ).onClick( () => shapeAction( () => startShapeDraft( editor, editor.selected, name, index ) ) );
			edit.dom.setAttribute( 'aria-label', 'Edit blend shape ' + name );
			container.add( edit );

		}
		addTimelineKey( editor, morphName, name, () => editor.selected?.morphTargetInfluences === morphTargetInfluences && ( {
			kind: 'morph', object: editor.selected.uuid, property: String( index ), label: 'Morph · ' + name
		} ), { field: morphInfluence, display: value => morphInfluence.setValue( value ) } );
		morphUIElements[ index ] = morphInfluence;

		return container;

	}


	function refreshUI() {

		const object = editor.selected;

		if ( object !== null && object.morphTargetInfluences ) {

			for ( let i = 0; i < morphUIElements.length; i ++ ) {

				const element = morphUIElements[ i ];
				element?.setValue( object.morphTargetInfluences[ i ] );

			}

		}

	}

	signals.objectSelected.add( function () {

		currentGeometryType = null;
		shapeStatus.setValue( '' );
		let number = 1;
		const names = editor.selected?.morphTargetDictionary || {};
		while ( Object.hasOwn( names, 'Shape ' + number ) ) number ++;
		shapeName.setValue( 'Shape ' + number );

		build();

	} );

	signals.geometryChanged.add( build );
	signals.morphTargetsUpdated.add( refreshUI );

	return container;

}

export { SidebarGeometry };
