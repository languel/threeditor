import * as THREE from 'three';
import { AddObjectCommand } from '../commands/AddObjectCommand.js';
import { MultiCmdsCommand } from '../commands/MultiCmdsCommand.js?v=user-data-section-2';
import { RemoveObjectCommand } from '../commands/RemoveObjectCommand.js';
import { SetValueCommand } from '../commands/SetValueCommand.js';
import { vertexPoseAt, withVertexPoseKey } from '../animation/VertexPoseKeys.js';
import { timelineData } from '../../../engine/animation/TimelineData.js';
import { SetBlendShapeCommand } from '../commands/SetBlendShapeCommand.js';
import { hasRestriction } from '../../../engine/scene/ObjectRestrictions.js';

export function supportsShapeDraft( object ) {

	return object?.isMesh && ! object.isInstancedMesh && ! object.isBatchedMesh && ! object.splats &&
		! object.userData.runtimeOnly && ! object.userData.modifiers?.length && ! object.userData.shapeDraft &&
		object.geometry.attributes.position?.count > 0 && object.geometry.attributes.position.count <= 20000;

}

function unlocked( object ) {

	return object && ! hasRestriction( object, 'locked' ) && ! hasRestriction( object, 'disabled' );

}

function xyzAttribute( attribute ) {

	const result = new THREE.Float32BufferAttribute( new Float32Array( attribute.count * 3 ), 3 );
	for ( let i = 0; i < attribute.count; i ++ ) result.setXYZ( i, attribute.getX( i ), attribute.getY( i ), attribute.getZ( i ) );
	return result;

}

function mixedShapeAttribute( basisAttribute, targets, relative, mix ) {

	const result = xyzAttribute( basisAttribute );
	const point = new THREE.Vector3(), basis = new THREE.Vector3(), offset = new THREE.Vector3();
	for ( let i = 0; i < result.count; i ++ ) {

		basis.fromBufferAttribute( basisAttribute, i );
		point.copy( basis );
		for ( const { index, weight } of mix ) {

			const target = targets?.[ index ];
			if ( ! target || ! weight ) continue;
			offset.fromBufferAttribute( target, i );
			if ( ! relative ) offset.sub( basis );
			point.addScaledVector( offset, weight );

		}
		result.setXYZ( i, point.x, point.y, point.z );

	}
	return result;

}

export function startVertexPose( editor, object ) {

	if ( editor.timeline.recording ) throw new Error( 'Finish recording before editing a vertex pose.' );
	const fps = timelineData( editor.scene ).fps;
	const frame = Math.round( editor.timeline.time * fps );
	const time = frame / fps;
	const mix = vertexPoseAt( editor.scene, object, time ).filter( entry => entry.weight );
	// A held pose at a different frame needs its own channel to keep the old key intact.
	const index = mix.length === 1 && mix[ 0 ].keyed ? mix[ 0 ].index : -1;
	const names = object.morphTargetDictionary || {};
	const base = 'Vertex Pose ' + frame;
	let name = base;
	for ( let suffix = 2; Object.hasOwn( names, name ); suffix ++ ) name = base + '.' + suffix;
	if ( index >= 0 ) name = Object.keys( names ).find( key => names[ key ] === index );
	startShapeDraft( editor, object, name, index, { time, frame, mix } );

}

export function startShapeDraft( editor, object, name, index = -1, pose = null ) {

	if ( ! supportsShapeDraft( object ) || ! unlocked( object ) ) throw new Error( 'Select an unlocked mesh with an editable vertex count.' );
	name = name.trim();
	if ( ! name || name === '__proto__' || index < 0 && Object.hasOwn( object.morphTargetDictionary || {}, name ) ) throw new Error( 'Choose a unique shape name.' );
	const source = object.geometry;
	const geometry = new THREE.BufferGeometry().copy( source );
	geometry.userData = {};
	geometry.morphAttributes = {};
	const mix = pose?.mix || [ { index, weight: 1 } ];
	const position = mixedShapeAttribute( source.attributes.position, source.morphAttributes.position, source.morphTargetsRelative, mix );
	geometry.setAttribute( 'position', position );
	// A topology rebuild drops this correspondence; never bind a reordered draft.
	geometry.setAttribute( 'shapeVertex', new THREE.Uint32BufferAttribute( Uint32Array.from( { length: position.count }, ( _, i ) => i ), 1 ) );
	geometry.computeVertexNormals();
	if ( source.attributes.normal ) {

		// Preserve custom shading on untouched vertices as the viewport recalculates draft normals.
		const normals = mixedShapeAttribute( source.attributes.normal, source.morphAttributes.normal, source.morphTargetsRelative, mix );
		geometry.setAttribute( 'shapeNormalOffset', shapeAttribute( normals, geometry.attributes.normal, true, '' ) );

	}
	geometry.computeBoundingBox();
	geometry.computeBoundingSphere();
	const draft = new THREE.Mesh( geometry, object.material );
	draft.name = name + ' · Shape Edit';
	draft.userData.shapeDraft = { source: object.uuid, geometry: source.uuid, name, index };
	if ( pose ) Object.assign( draft.userData.shapeDraft, { time: pose.time, frame: pose.frame } );
	draft.position.copy( object.position );
	draft.quaternion.copy( object.quaternion );
	draft.scale.copy( object.scale );
	const size = geometry.boundingBox.getSize( new THREE.Vector3() );
	draft.translateX( ( size.x || size.length() || 1 ) * Math.abs( object.scale.x ) * 1.15 );
	editor.execute( new AddObjectCommand( editor, draft, object.parent ), 'Edit Blend Shape' );
	editor.viewTools.setWorkspaceMode( 'edit' );

}

function shapeAttribute( attribute, basis, relative, name ) {

	const result = xyzAttribute( attribute );
	if ( relative ) for ( let i = 0; i < result.count; i ++ ) {

		result.setXYZ( i, result.getX( i ) - basis.getX( i ), result.getY( i ) - basis.getY( i ), result.getZ( i ) - basis.getZ( i ) );

	}
	result.name = name;
	return result;

}

function editedNormals( draft ) {

	const result = xyzAttribute( draft.attributes.normal );
	const correction = draft.attributes.shapeNormalOffset;
	if ( ! correction ) return result;
	const normal = new THREE.Vector3(), offset = new THREE.Vector3();
	for ( let i = 0; i < result.count; i ++ ) {

		normal.fromBufferAttribute( result, i ).add( offset.fromBufferAttribute( correction, i ) ).normalize();
		result.setXYZ( i, normal.x, normal.y, normal.z );

	}
	return result;

}

export function finishShapeDraft( editor, draft, save ) {

	const info = draft?.userData.shapeDraft;
	if ( ! info || ! unlocked( draft ) ) throw new Error( 'Select an editable shape draft.' );
	const object = editor.objectByUuid( info.source );
	const commands = [];
	if ( save ) {

		if ( ! unlocked( object ) || ! supportsShapeDraft( object ) || object.geometry.uuid !== info.geometry ) throw new Error( 'The original mesh or its geometry changed during this edit.' );
		const source = object.geometry, position = source.attributes.position;
		const edited = draft.geometry.attributes.position, ids = draft.geometry.attributes.shapeVertex;
		if ( edited.count !== position.count || ids?.count !== position.count || source.index?.count !== draft.geometry.index?.count ||
			source.index && source.index.array.some( ( value, i ) => value !== draft.geometry.index.getX( i ) ) ) throw new Error( 'Shape edits must keep the original topology.' );
		for ( let i = 0; i < position.count; i ++ ) if ( ids.getX( i ) !== i ) throw new Error( 'The draft vertex order changed.' );
		const geometry = new THREE.BufferGeometry().copy( source );
		const count = object.morphTargetInfluences?.length || 0;
		const index = info.index < 0 ? count : info.index;
		if ( ! count ) geometry.morphTargetsRelative = true;
		const channels = geometry.morphAttributes;
		const names = Object.entries( object.morphTargetDictionary || {} );
		// Pad missing channels on imported targets so Three.js can index them in lockstep.
		for ( const channel of [ 'position', 'normal' ] ) {

			const basis = source.attributes[ channel ], edit = draft.geometry.attributes[ channel ];
			if ( ! basis || ! edit ) continue;
			const shapes = channels[ channel ] ??= [];
			while ( shapes.length < count ) {

				const previousName = names.find( pair => pair[ 1 ] === shapes.length )?.[ 0 ] ?? String( shapes.length );
				shapes.push( shapeAttribute( basis, basis, geometry.morphTargetsRelative, previousName ) );

			}
			const updated = channel === 'normal' ? editedNormals( draft.geometry ) : edit;
			shapes[ index ] = shapeAttribute( updated, basis, geometry.morphTargetsRelative, info.name );

		}
		for ( const [ key, shapes ] of Object.entries( channels ) ) if ( shapes.length === index && key !== 'position' && key !== 'normal' ) {

			const basis = source.attributes[ key ];
			const size = basis?.itemSize || shapes[ 0 ].itemSize;
			const neutral = new THREE.Float32BufferAttribute( new Float32Array( position.count * size ), size );
			if ( ! geometry.morphTargetsRelative && basis ) for ( let i = 0; i < basis.count; i ++ ) {

				for ( let axis = 0; axis < size; axis ++ ) neutral.setComponent( i, axis, basis.getComponent( i, axis ) );

			}
			neutral.name = info.name;
			shapes.push( neutral );

		}
		geometry.userData = { ...source.userData };
		geometry.computeBoundingBox();
		geometry.computeBoundingSphere();
		commands.push( editor.timeline.withBase( () => new SetBlendShapeCommand( editor, object, geometry, info.name, index ) ) );
		if ( info.time !== undefined ) {

			if ( editor.timeline.recording ) throw new Error( 'Finish recording before keying a vertex pose.' );
			const timeline = withVertexPoseKey( editor.scene, object, info.time, index, info.name, THREE.MathUtils.generateUUID );
			commands.push( new SetValueCommand( editor, editor.scene, 'userData', { ...editor.scene.userData, timeline } ) );

		}

	}
	commands.push( new RemoveObjectCommand( editor, draft ) );
	editor.viewTools.setWorkspaceMode( 'object' );
	editor.execute( new MultiCmdsCommand( editor, commands ), save ? ( info.time !== undefined ? 'Key Vertex Pose' : 'Apply Blend Shape' ) : 'Discard Shape Draft' );
	if ( object ) editor.select( object );
	if ( save && info.time !== undefined ) editor.timeline.seek( info.time );

}
