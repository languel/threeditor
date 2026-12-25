import * as THREE from 'three';
import { hasRestriction } from '../../../engine/scene/ObjectRestrictions.js';
import { physicsJointSettings, physicsWorldSettings, rigidBodySettings } from '../../../engine/rigging/ArmaturePhysicsConfig.js';
import { timelineData } from '../../../engine/animation/TimelineData.js';
import { AddObjectCommand } from '../commands/AddObjectCommand.js';
import { MultiCmdsCommand } from '../commands/MultiCmdsCommand.js?v=midiparams';
import { SetValueCommand } from '../commands/SetValueCommand.js';
import { supportsRigidBody } from '../rigging/RigidBodyTools.js';

export const supportsJoint = object => supportsRigidBody( object ) || object.isBone && Boolean( object.userData.armatureBone );

export const jointNames = { hinge: 'Hinge', weld: 'Weld', ball: 'Ball Joint', slider: 'Slider', spring: 'Spring', rope: 'Rope' };
export const bodyNames = { dynamic: 'Dynamic', fixed: 'Fixed', kinematic: 'Kinematic' };
export const shapeNames = { box: 'Box', sphere: 'Sphere', capsule: 'Capsule', cylinder: 'Cylinder', hull: 'Convex Hull', parts: 'Solid Parts', mesh: 'Exact Mesh' };

export const bodyOf = object => rigidBodySettings( object?.userData.rigidBody ?? object?.userData.armatureCollider );

export function usableBody( object ) {

	return supportsRigidBody( object ) && ! hasRestriction( object, 'locked' ) && ! hasRestriction( object, 'disabled' );

}

// The collider that fits what a mesh was made as.
export function fittingShape( object, mode ) {

	const { type, parameters: p = {}, userData } = object.geometry;
	const even = Math.abs( object.scale.x - object.scale.z ) < 1e-3 * Math.abs( object.scale.x );
	if ( userData?.modeling || object.userData.pencilStroke ) return mode === 'dynamic' ? 'parts' : 'mesh';
	if ( type === 'BoxGeometry' || type === 'PlaneGeometry' ) return 'box';
	if ( type === 'SphereGeometry' && even && Math.abs( object.scale.x - object.scale.y ) < 1e-3 * Math.abs( object.scale.x ) && ! p.phiStart && ! p.thetaStart ) return 'sphere';
	if ( type === 'CapsuleGeometry' && even ) return 'capsule';
	if ( type === 'CylinderGeometry' && even && Math.abs( p.radiusTop - p.radiusBottom ) < 1e-6 && ! p.openEnded ) return 'cylinder';
	if ( mode !== 'dynamic' ) return 'mesh';
	return [ 'TorusGeometry', 'TorusKnotGeometry', 'TubeGeometry', 'LatheGeometry', 'ExtrudeGeometry', 'RingGeometry', 'ShapeGeometry', 'TextGeometry' ].includes( type ) ? 'parts' : 'hull';

}

function setUserData( editor, object, change ) {

	const userData = { ...object.userData };
	change( userData );
	const command = new SetValueCommand( editor, object, 'userData', userData );
	command.updatable = false;
	return command;

}

function run( editor, commands, name ) {

	if ( commands.length === 1 ) editor.execute( commands[ 0 ], name );
	else if ( commands.length ) editor.execute( new MultiCmdsCommand( editor, commands ), name );

}

function bodyCommands( editor, objects, mode ) {

	const commands = objects.map( object => setUserData( editor, object, userData => {

		const current = bodyOf( object );
		delete userData.armatureCollider;
		if ( mode === 'off' ) delete userData.rigidBody;
		else userData.rigidBody = rigidBodySettings( { ...current, mode, shape: current?.shape ?? fittingShape( object, mode ) } );

	} ) );
	// The first thing that falls needs something to land on.
	if ( mode === 'dynamic' && ! editor.scene.userData.physicsWorld ) {

		let settled = false;
		editor.scene.traverse( object => { if ( bodyOf( object ) ) settled = true; } );
		if ( ! settled ) commands.push( setUserData( editor, editor.scene, userData => { userData.physicsWorld = { ...physicsWorldSettings( editor.scene ), ground: true }; } ) );

	}
	return commands;

}

export function setBodies( editor, objects, mode ) {

	objects = objects.filter( usableBody );
	if ( ! objects.length ) throw new Error( 'Select one or more meshes or Pencil strokes.' );
	run( editor, bodyCommands( editor, objects, mode ), mode === 'off' ? 'Remove Physics' : 'Make ' + bodyNames[ mode ] );

}

// Adds a joint that holds a to b, or to the world without b. pivot and end are
// points in the world where the objects start; axis is what a hinge turns
// around, or the way a slider runs. a becomes a body that moves if it was none,
// and so does b when loose; otherwise b stays where it is and holds a.
export function addJoint( editor, { type, a, b, pivot, end, axis, loose = false, ...settings } ) {

	// What moves comes first.
	if ( bodyOf( b )?.mode === 'dynamic' && bodyOf( a ) && bodyOf( a ).mode !== 'dynamic' ) {

		[ a, b ] = [ b, a ];
		if ( end ) [ pivot, end ] = [ end, pivot ];
		if ( settings.motor === 'speed' ) settings.speed = - settings.speed;
		if ( type === 'slider' ) axis = axis?.clone().negate();

	}
	const joint = new THREE.Object3D();
	joint.name = jointNames[ type ];
	joint.position.copy( pivot );
	if ( axis ) joint.quaternion.setFromUnitVectors( type === 'slider' ? new THREE.Vector3( 1, 0, 0 ) : new THREE.Vector3( 0, 0, 1 ), axis.clone().normalize() );
	joint.updateMatrixWorld( true );
	joint.userData.physicsJoint = physicsJointSettings( { type, a: a.uuid, b: b?.uuid ?? '', ...settings,
		end: end ? joint.worldToLocal( end.clone() ).toArray() : [ 0, 0, 0 ] } );
	if ( ! joint.userData.physicsJoint ) throw new Error( 'This joint cannot be made.' );
	const bodies = ( loose ? [ a, b ] : [ a ] ).filter( object => usableBody( object ) && ! bodyOf( object ) );
	run( editor, [ ...( bodies.length ? bodyCommands( editor, bodies, 'dynamic' ) : [] ), new AddObjectCommand( editor, joint ) ], 'Add ' + joint.name );
	return joint;

}

// Joins the selection: the active object to the other one, or to the world.
export function joinSelection( editor, type ) {

	const [ b, a ] = [ editor.selector.selection.filter( object => object !== editor.selected && usableBody( object ) ).at( - 1 ), editor.selected ];
	if ( ! usableBody( a ) ) throw new Error( 'Select the object to join, or two of them.' );
	const center = object => new THREE.Box3().setFromObject( object ).getCenter( new THREE.Vector3() );
	const physics = editor.timeline.physics;
	return physics.withBase( () => {

		for ( const object of [ a, b ] ) object?.updateWorldMatrix( true, true );
		const from = center( a ), reaches = type === 'spring' || type === 'rope';
		if ( reaches ) {

			const top = new THREE.Box3().setFromObject( a ).getSize( new THREE.Vector3() ).y;
			return addJoint( editor, { type, a, b, loose: true, pivot: from, end: b ? center( b ) : from.clone().add( new THREE.Vector3( 0, Math.max( 1, top * 1.5 ), 0 ) ) } );

		}
		// Where the two meet, or halfway.
		const shared = b && new THREE.Box3().setFromObject( a ).intersect( new THREE.Box3().setFromObject( b ) );
		const pivot = ! b ? from : shared.isEmpty() ? from.add( center( b ) ).multiplyScalar( .5 ) : shared.getCenter( new THREE.Vector3() );
		return addJoint( editor, { type, a, b, pivot, loose: type !== 'hinge' } );

	} );

}

// Turns simulated motion into keys on a strip of its own. The objects then
// follow those keys, and still push what is simulated.
export async function bakePhysics( editor, objects ) {

	const { timeline } = editor, { physics } = timeline, at = timeline.time;
	await physics.load();
	if ( timeline.playing ) timeline.togglePlayback();
	timeline.seek( at );
	const moving = ( objects?.length ? objects : physics.take?.physics.dynamic ?? [] ).filter( object => physics.moves( object ) && ! object.isBone );
	if ( ! moving.length ) throw new Error( 'Nothing here is moved by physics.' );
	const { start, end } = timeline.range, data = timelineData( editor.scene );
	const baked = physics.keys( moving, start, end, data.fps );
	const doc = structuredClone( data ), ids = new Set( moving.map( object => object.uuid ) );
	const replaced = ( { target } ) => target.kind === 'object' && ids.has( target.object ) && [ 'position', 'rotation', 'quaternion' ].includes( target.property );
	for ( const clip of doc.clips ) if ( clip.tracks?.some( replaced ) ) {

		clip.tracks = clip.tracks.filter( track => ! replaced( track ) );
		clip.emptied = ! clip.tracks.length && ! clip.animation;

	}
	doc.clips = doc.clips.filter( clip => ! clip.emptied );
	for ( const clip of doc.clips ) delete clip.emptied;
	doc.clips.push( {
		id: THREE.MathUtils.generateUUID(), name: moving.length === 1 ? moving[ 0 ].name + ' physics' : 'Physics', start, duration: Math.max( 1 / data.fps, end - start ),
		tracks: baked.flatMap( ( { object, position, rotation } ) => [ [ 'position', position ], [ 'rotation', rotation ] ].map( ( [ property, keys ] ) =>
			( { target: { kind: 'object', object: object.uuid, property, label: property }, keys } ) ) )
	} );
	const commands = timeline.withBase( () => [
		...moving.map( object => setUserData( editor, object, userData => {

			delete userData.armatureCollider;
			userData.rigidBody = { ...bodyOf( object ), mode: 'kinematic', release: 0 };

		} ) ),
		setUserData( editor, editor.scene, userData => { userData.timeline = doc; } )
	] );
	run( editor, commands, 'Bake Physics to Keyframes' );
	timeline.seek( at );
	return { objects: moving.length, keys: baked.reduce( ( sum, { position, rotation } ) => sum + position.length + rotation.length, 0 ) };

}

// The Physics submenu for a selection, or nothing where it has no use.
export function physicsActions( editor ) {

	const objects = editor.selector.selection.filter( usableBody );
	if ( ! objects.length || editor.modeling.editMode || editor.viewTools.mode ) return [];
	const attempt = action => () => editor.viewTools.run( action );
	const bodies = objects.filter( bodyOf ), falls = objects.some( object => bodyOf( object )?.mode === 'dynamic' );
	return [ { label: 'Physics', children: [
		...Object.entries( bodyNames ).map( ( [ mode, label ] ) => ( { label: 'Make ' + label, run: attempt( () => setBodies( editor, objects, mode ) ) } ) ),
		...Object.entries( jointNames ).map( ( [ type, label ] ) => ( { label: 'Join with ' + label, run: attempt( () => joinSelection( editor, type ) ) } ) ),
		{ label: 'Bake to Keyframes', disabled: ! falls, run: () => bakePhysics( editor, objects ).catch( error => editor.viewTools.run( () => { throw error; } ) ) },
		{ label: 'Remove Physics', disabled: ! bodies.length, run: attempt( () => setBodies( editor, objects, 'off' ) ) }
	] } ];

}
