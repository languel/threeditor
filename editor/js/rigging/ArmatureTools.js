import * as THREE from 'three';
import { fitQuickRig } from './QuickRig.js';
import { weightPointKey } from '../../../engine/rigging/ArmatureWeights.js';
import { AddObjectCommand } from '../commands/AddObjectCommand.js';
import { MoveObjectCommand } from '../commands/MoveObjectCommand.js';
import { MultiCmdsCommand } from '../commands/MultiCmdsCommand.js?v=user-data-section-2';
import { SetPositionCommand } from '../commands/SetPositionCommand.js';
import { SetRotationCommand } from '../commands/SetRotationCommand.js';
import { SetScaleCommand } from '../commands/SetScaleCommand.js';
import { SetValueCommand } from '../commands/SetValueCommand.js';
import { keepWorldTransform } from '../ObjectParenting.js?v=user-data-section-2';
import { hasRestriction } from '../../../engine/scene/ObjectRestrictions.js';
import { armatureBones, armatureOf, bonePoseTransform, boneRestFrames, boneRestFromPoints, boneRestScale, boneRestTail, createArmature, createBone, isArmature } from '../../../engine/rigging/Armature.js';
import { restInParentFrame, stageBoneRest } from './ArmatureRestEditing.js?v=armature-apply';
import { armatureVertexWeights, canDeformWithArmature, createArmatureBinding, releaseArmatureGeometry } from '../../../engine/rigging/ArmatureDeformation.js';
import { bonePhysicsSettings } from '../../../engine/rigging/ArmaturePhysicsConfig.js';
import { ikSettings, resolveIK } from '../../../engine/rigging/ArmatureIK.js';
import { hasConstraintDependencyCycle, hasIKDependencyCycle, stretchLengthBeforeConstraint, withArmaturePose } from '../../../engine/rigging/ArmaturePose.js';
import { canOwnConstraints, constraintSettings, constraintTypes, findConstraint, resolveConstraint } from '../../../engine/rigging/ArmatureConstraints.js';
import { switchedParentStack, withChildInverse } from '../../../engine/rigging/ConstraintParenting.js';
import { createEmpty } from '../modeling/ReferenceObjects.js';
import { boneCollections } from '../../../engine/rigging/BoneCollections.js';
import { boneCollectionsCommand } from './BoneCollectionTools.js';
import { boneRestWithDeform } from '../../../engine/rigging/BoneEnvelopes.js';
import { updateBendHandle, updateBendSettings } from '../../../engine/rigging/BendyBones.js';
import { planBoneAttachment } from '../../../engine/rigging/BoneAttachments.js';

function editable( editor, object ) {

	return object && editor.objectByUuid( object.uuid ) === object && ! object.userData.runtimeOnly &&
		! hasRestriction( object, 'locked' ) && ! hasRestriction( object, 'disabled' );

}

export function createRig( editor, name, position = editor.cursor.toArray() ) {

	const rig = createArmature( THREE, name );
	rig.position.fromArray( position );
	editor.execute( new AddObjectCommand( editor, rig ), 'Add Armature' );
	return rig;

}

export function quickRig( editor, object, preset, influences = 4 ) {

	if ( ! editable( editor, object ) || ! canDeformWithArmature( object ) || ! object.isMesh || object.userData.armatureBinding ) {

		throw new Error( 'Select an unlocked mesh without an existing binding.' );

	}
	const rig = fitQuickRig( THREE, object, preset );
	// Validate the complete binding before recording either part of the operation.
	rig.parent = object.parent;
	let binding;
	try { binding = createArmatureBinding( THREE, object, rig, influences ); }
	finally { rig.parent = null; }
	const add = new AddObjectCommand( editor, rig, object.parent, false );
	const bind = new SetValueCommand( editor, object, 'userData', { ...object.userData, armatureBinding: binding } );
	editor.execute( new MultiCmdsCommand( editor, [ add, bind ] ), 'Quick Rig' );
	return rig;

}

export function cleanArmatureWeights( editor, object, threshold ) {

	if ( ! Number.isFinite( threshold ) || threshold < 0 || threshold > 1 ) throw new Error( 'Choose a threshold between zero and one.' );
	const data = armatureVertexWeights( THREE, editor.scene, object );
	if ( ! data || ! editable( editor, object ) ) throw new Error( 'Select an unlocked, bound mesh.' );
	const samples = {};
	for ( let vertex = 0; vertex < data.position.count; vertex ++ ) {

		const entries = Object.entries( data.at( vertex ) );
		if ( ! entries.some( ( [ , weight ] ) => weight < threshold ) || entries.length < 2 ) continue;
		let kept = entries.filter( ( [ , weight ] ) => weight >= threshold );
		if ( ! kept.length ) kept = [ entries.reduce( ( a, b ) => a[ 1 ] >= b[ 1 ] ? a : b ) ];
		const sum = kept.reduce( ( total, entry ) => total + entry[ 1 ], 0 );
		samples[ weightPointKey( data.position, vertex ) ] = Object.fromEntries( kept.map( ( [ bone, weight ] ) => [ bone, weight / sum ] ) );

	}
	const count = Object.keys( samples ).length;
	if ( count ) commitArmatureWeights( editor, object, samples, object.userData.armatureBinding, 'Clean Weights' );
	return count;

}

export function addRigBone( editor, rig, { parent = rig, name = 'Bone', head, tail, roll = 0 } = {} ) {

	if ( ! editable( editor, rig ) || ! editable( editor, parent ) || armatureOf( parent ) !== rig ) {

		throw new Error( 'Select an editable armature or one of its bones.' );

	}
	const names = new Set( armatureBones( rig ).map( bone => bone.name ) );
	const base = name.trim() || 'Bone';
	let unique = base;
	for ( let counter = 1; names.has( unique ); counter ++ ) unique = base + '.' + String( counter ).padStart( 3, '0' );

	const parentLength = parent.userData.armatureBone?.length;
	const connected = head === undefined && parentLength !== undefined;
	head ??= [ 0, parentLength ?? 0, 0 ];
	tail ??= [ head[ 0 ], head[ 1 ] + 1, head[ 2 ] ];
	const bone = createBone( THREE, unique, boneRestFromPoints( THREE, head, tail, roll, connected ) );
	const add = new AddObjectCommand( editor, bone, parent );
	const collections = boneCollections( rig );
	const inherited = collections.map( collection => collection.bones.includes( parent.uuid ) ?
		{ ...collection, bones: [ ...collection.bones, bone.uuid ] } : collection );
	const command = inherited.some( ( collection, index ) => collection !== collections[ index ] ) ?
		new MultiCmdsCommand( editor, [ boneCollectionsCommand( editor, rig, inherited ), add ] ) : add;
	editor.execute( command, connected ? 'Extrude Bone' : 'Add Bone' );
	return bone;

}

function restCommands( editor, bone, next ) {

	const previous = bone.userData.armatureBone;
	const oldOrientation = new THREE.Quaternion().fromArray( previous.quaternion );
	const orientation = new THREE.Quaternion().fromArray( next.quaternion );
	const inverse = oldOrientation.clone().invert();
	const offset = bone.position.clone().sub( new THREE.Vector3().fromArray( previous.position ) ).applyQuaternion( inverse );
	const position = offset.applyQuaternion( orientation ).add( new THREE.Vector3().fromArray( next.position ) );
	const rotation = new THREE.Euler().setFromQuaternion( orientation.multiply( inverse ).multiply( bone.quaternion ), bone.rotation.order );
	const metadata = new SetValueCommand( editor, bone, 'userData', { ...bone.userData, armatureBone: next } );
	return [ metadata, new SetPositionCommand( editor, bone, position ), new SetRotationCommand( editor, bone, rotation ) ];

}

export function editBoneRest( editor, bone, options ) {

	const previous = bone?.userData.armatureBone;
	if ( ! previous || ! armatureOf( bone ) || ! editable( editor, bone ) ) throw new Error( 'Select an editable authored bone.' );
	const head = options.head ?? previous.position;
	const tail = options.tail ?? boneRestTail( THREE, previous );
	const next = boneRestFromPoints( THREE, head, tail, options.roll ?? previous.roll );
	next.length /= boneRestScale( previous );
	next.connected = previous.connected && head.every( ( value, axis ) => value === previous.position[ axis ] );
	const commands = restCommands( editor, bone, { ...previous, ...next } );
	if ( Math.abs( next.length - previous.length ) > 1e-10 ) for ( const child of bone.children ) {

		const rest = child.userData.armatureBone;
		if ( ! rest?.connected ) continue;
		if ( ! editable( editor, child ) ) throw new Error( 'Unlock the connected child before resizing its parent bone.' );
		commands.push( ...restCommands( editor, child, { ...rest, position: [ 0, next.length, 0 ] } ) );

	}
	editor.history.execute( new MultiCmdsCommand( editor, commands ), 'Edit Bone Rest' );

}

export function commitBoneRest( editor, changes ) {

	const commands = [];
	for ( const [ bone, rest ] of changes ) {

		if ( ! editable( editor, bone ) ) throw new Error( 'Unlock ' + bone.name + ' before editing this joint.' );
		commands.push( ...restCommands( editor, bone, rest ) );

	}
	if ( commands.length ) editor.history.execute( new MultiCmdsCommand( editor, commands ), 'Edit Bone Rest' );

}

export function editRigSpaceBoneRest( editor, bone, { head, tail, roll, mirror = editor.config.getKey( 'settings/armatureMirrorX' ) } ) {

	if ( ! editable( editor, bone ) || ! bone.userData.armatureBone || ! armatureOf( bone ) ) throw new Error( 'Select an editable authored bone.' );
	if ( roll !== undefined && ! Number.isFinite( roll ) ) throw new Error( 'Bone roll must be finite.' );
	const edit = { roll };
	for ( const [ key, point ] of Object.entries( { head, tail } ) ) {

		if ( point === undefined ) continue;
		if ( ! Array.isArray( point ) || point.length !== 3 || ! point.every( Number.isFinite ) ) throw new Error( 'Expected three finite coordinates.' );
		edit[ key ] = new THREE.Vector3().fromArray( point );

	}
	commitBoneRest( editor, stageBoneRest( THREE, armatureOf( bone ), new Map( [ [ bone, edit ] ] ), mirror ) );

}

export function reparentBone( editor, bone, parent, connected = false ) {

	reparentBones( editor, [ bone ], parent, connected );

}

export function reparentBones( editor, bones, parent, connected = false ) {

	const commands = bones.flatMap( bone => boneParentCommands( editor, bone, parent, connected ) );
	if ( ! commands.length ) return;
	editor.history.execute( new MultiCmdsCommand( editor, commands ), connected ? 'Connect Bone' : 'Set Bone Parent' );
	editor.selector.syncPivot();

}

function boneParentCommands( editor, bone, parent, connected ) {

	const rig = armatureOf( bone );
	parent ??= rig;
	if ( ! editable( editor, bone ) || ! bone.userData.armatureBone || ! rig || ! editable( editor, parent ) ||
		armatureOf( parent ) !== rig || parent !== rig && ! parent.userData.armatureBone || bone.getObjectById( parent.id ) ) {

		throw new Error( 'Choose a parent from the same armature, outside the bone’s subtree.' );

	}
	if ( connected && parent === rig ) throw new Error( 'Connected bones need a parent bone.' );
	const previous = bone.userData.armatureBone;
	if ( bone.parent === parent && previous.connected === connected ) return [];
	const frames = boneRestFrames( THREE, rig );
	const frame = frames.get( bone );
	const parentFrame = frames.get( parent );
	const offset = connected ? parentFrame.tail.clone().sub( frame.head ) : new THREE.Vector3();
	frame.head.add( offset );
	frame.tail.add( offset );
	const rest = restInParentFrame( THREE, { ...previous, connected }, frame, parentFrame );
	const metadata = new SetValueCommand( editor, bone, 'userData', { ...bone.userData, armatureBone: rest } );
	const transform = keepWorldTransform( bone, parent );
	if ( connected ) transform.position = rest.position.slice();
	return [ new MoveObjectCommand( editor, bone, parent, null, transform ), metadata ];

}

export function setBonePose( editor, bone, offsets ) {

	if ( ! editable( editor, bone ) || ! bone.userData.armatureBone || ! armatureOf( bone ) ) throw new Error( 'Select an editable authored bone.' );
	for ( const value of Object.values( offsets ) ) {

		if ( value !== undefined && ( ! Array.isArray( value ) || value.length !== 3 || ! value.every( Number.isFinite ) ) ) {

			throw new Error( 'Pose offsets must contain three finite numbers.' );

		}

	}
	const transform = bonePoseTransform( THREE, bone, offsets );
	const commands = poseCommands( editor, bone, transform );
	if ( commands.length ) editor.execute( new MultiCmdsCommand( editor, commands ), 'Set Bone Pose' );

}

export function poseCommands( editor, bone, { position, quaternion, scale, bendPose } ) {

	const commands = [];
	if ( ! bone.position.equals( position ) ) commands.push( new SetPositionCommand( editor, bone, position ) );
	if ( 1 - Math.abs( bone.quaternion.dot( quaternion ) ) > 1e-12 ) {

		commands.push( new SetRotationCommand( editor, bone, new THREE.Euler().setFromQuaternion( quaternion, bone.rotation.order ) ) );

	}
	if ( ! bone.scale.equals( scale ) ) commands.push( new SetScaleCommand( editor, bone, scale ) );
	if ( bendPose && bendPose !== bone.userData.armatureBendPose ) {

		const command = new SetValueCommand( editor, bone, 'userData', { ...bone.userData, armatureBendPose: bendPose } );
		command.updatable = false;
		commands.push( command );

	}
	return commands;

}

export function resetArmaturePose( editor, object, channels = 'all' ) {

	const rig = armatureOf( object );
	if ( ! editable( editor, rig ) ) throw new Error( 'Select an editable armature or one of its bones.' );
	resetBonesPose( editor, object === rig ? armatureBones( rig ) : [ object ], channels );

}

export function resetBonesPose( editor, bones, channels = 'all' ) {

	if ( ! [ 'all', 'location', 'rotation', 'scale' ].includes( channels ) ) throw new Error( 'Choose a pose channel to reset.' );
	const offsets = { location: [ 0, 0, 0 ], rotation: [ 0, 0, 0 ], scale: [ 1, 1, 1 ] };
	const reset = channels === 'all' ? offsets : { [ channels ]: offsets[ channels ] };
	const commands = [];
	for ( const bone of bones ) {

		if ( ! bone.userData.armatureBone || ! editable( editor, bone ) ) continue;
		const transform = bonePoseTransform( THREE, bone, reset );
		if ( channels === 'all' && Object.values( bone.userData.armatureBendPose ?? {} ).some( value => value !== 0 ) ) transform.bendPose = {};
		commands.push( ...poseCommands( editor, bone, transform ) );

	}
	if ( commands.length ) editor.execute( new MultiCmdsCommand( editor, commands ), 'Reset Pose' );

}

export function attachToBone( editor, object, bone, keepWorld = true ) {

	if ( ! editable( editor, object ) || object === editor.camera || bone && ! editable( editor, bone ) ) {

		throw new Error( 'Choose an editable scene object and a bone outside that object’s hierarchy.' );

	}
	const plan = planBoneAttachment( THREE, editor.scene, object, bone, keepWorld );
	if ( ! plan ) return;
	const { parent, transform } = plan;
	const command = new MoveObjectCommand( editor, object, parent, null, transform );
	editor.execute( command, bone ? 'Parent to Bone' : 'Clear Bone Parent' );
	editor.selector.syncPivot();

}

export function setBoneDeform( editor, bone, settings ) {

	const rest = bone?.userData.armatureBone;
	if ( ! rest || ! editable( editor, bone ) || ! armatureOf( bone ) ) throw new Error( 'Choose an editable authored bone.' );
	const next = boneRestWithDeform( rest, settings );
	if ( next === rest ) return;
	const command = new SetValueCommand( editor, bone, 'userData', { ...bone.userData, armatureBone: next } );
	command.updatable = false;
	editor.execute( command, 'Edit Bone Deform' );

}

export function setBendyBone( editor, bone, patch, pose = false ) {

	const rest = bone?.userData.armatureBone;
	if ( ! rest || ! editable( editor, bone ) || ! armatureOf( bone ) ) throw new Error( 'Choose an editable authored bone.' );
	const previous = pose ? bone.userData.armatureBendPose : rest.bend;
	const next = updateBendSettings( previous, patch, pose );
	if ( next === previous ) return;
	const data = pose ? { armatureBendPose: next } : { armatureBone: { ...rest, bend: next } };
	const command = new SetValueCommand( editor, bone, 'userData', { ...bone.userData, ...data } );
	command.updatable = false;
	editor.execute( command, pose ? 'Edit Bendy Bone Pose' : 'Edit Bendy Bone Rest' );

}

export function setBendyBoneHandle( editor, bone, key, mode, target ) {

	if ( ! editable( editor, bone ) ) throw new Error( 'Choose an editable authored bone.' );
	const next = updateBendHandle( bone, key, mode, target );
	if ( next === bone.userData.armatureBone ) return;
	const command = new SetValueCommand( editor, bone, 'userData', { ...bone.userData, armatureBone: next } );
	command.updatable = false;
	editor.execute( command, 'Set Bendy Bone Handle' );

}

export function setArmatureEnvelopeOverlay( editor, rig, show ) {

	if ( ! isArmature( rig ) || ! editable( editor, rig ) ) throw new Error( 'Choose an editable authored armature.' );
	if ( typeof show !== 'boolean' ) throw new Error( 'Specify whether to show bone envelopes.' );
	const command = new SetValueCommand( editor, rig, 'userData', {
		...rig.userData, armature: { ...rig.userData.armature, showBoneEnvelopes: show }
	} );
	command.updatable = false;
	editor.execute( command, 'Show Bone Envelopes' );

}

export function bindArmature( editor, object, rig, influences = 4, mode = 'automatic' ) {

	if ( ! editable( editor, object ) ) {

		throw new Error( 'Select an editable mesh, stroke, curve, or point cloud.' );

	}
	const userData = { ...object.userData };
	if ( rig ) {

		if ( ! editable( editor, rig ) ) throw new Error( 'Choose an editable armature.' );
		userData.armatureBinding = createArmatureBinding( THREE, object, rig, influences, mode );

	} else {

		if ( ! userData.armatureBinding ) return;
		delete userData.armatureBinding;

	}
	releaseArmatureGeometry( object );
	const command = new SetValueCommand( editor, object, 'userData', userData );
	command.updatable = false;
	editor.execute( command, rig ? 'Bind Armature' : 'Clear Armature Binding' );

}

export function commitArmatureWeights( editor, object, samples, expected = object?.userData.armatureBinding, label ) {

	if ( ! editable( editor, object ) || ! expected || expected !== object.userData.armatureBinding ) {

		throw new Error( 'The object or armature binding changed. Select it again before painting.' );

	}
	const binding = { ...expected };
	if ( samples ) binding.weightSamples = { ...expected.weightSamples, ...samples };
	else delete binding.weightSamples;
	const userData = { ...object.userData, armatureBinding: binding };
	const command = new SetValueCommand( editor, object, 'userData', userData );
	command.updatable = false;
	editor.execute( command, label || ( samples ? 'Paint Armature Weights' : 'Clear Painted Weights' ) );

}

export function setBonePhysics( editor, bone, settings ) {

	if ( ! bone?.userData.armatureBone || ! armatureOf( bone ) || ! editable( editor, bone ) ) throw new Error( 'Select an editable authored bone.' );
	const userData = { ...bone.userData };
	if ( settings.mode === 'off' ) delete userData.armaturePhysics;
	else {

		const physics = bonePhysicsSettings( { ...userData.armaturePhysics, ...settings } );
		if ( ! physics ) throw new Error( 'Choose a physics mode and valid capsule and joint settings.' );
		userData.armaturePhysics = physics;

	}
	const command = new SetValueCommand( editor, bone, 'userData', userData );
	command.updatable = false;
	editor.execute( command, 'Set Bone Physics' );
	return userData.armaturePhysics || null;

}

export function setRigCollider( editor, object, mode ) {

	if ( ! editable( editor, object ) || ! object.isMesh || mode !== 'off' && ! object.geometry?.attributes.position?.count ) {

		throw new Error( 'Select an editable mesh to use as a collider.' );

	}
	if ( ! [ 'off', 'fixed', 'kinematic' ].includes( mode ) ) throw new Error( 'Choose Off, Fixed, or Kinematic.' );
	const userData = { ...object.userData };
	if ( mode === 'off' ) delete userData.armatureCollider;
	else userData.armatureCollider = { mode };
	const command = new SetValueCommand( editor, object, 'userData', userData );
	command.updatable = false;
	editor.execute( command, 'Set Rig Collider' );
	return userData.armatureCollider || null;

}

function ikCommand( editor, bone, value, stagedTarget ) {

	if ( ! bone?.userData.armatureBone || ! armatureOf( bone ) || ! editable( editor, bone ) ) throw new Error( 'Select an editable authored bone.' );
	const userData = { ...bone.userData };
	if ( value.target === '' ) delete userData.armatureIK;
	else {

		const settings = ikSettings( { ...userData.armatureIK, ...value } );
		if ( ! settings ) throw new Error( 'Choose an IK target and valid chain settings.' );
		const entry = resolveIK( editor.scene, bone, settings, stagedTarget );
		if ( entry.error ) throw new Error( entry.error );
		if ( hasIKDependencyCycle( editor.scene, entry ) ) throw new Error( 'The target or pole would create a cycle between rig constraints.' );
		userData.armatureIK = settings;

	}
	const command = new SetValueCommand( editor, bone, 'userData', userData );
	command.updatable = false;
	return command;

}

export function setBoneIK( editor, bone, value ) {

	const command = ikCommand( editor, bone, value );
	editor.execute( command, 'Set Inverse Kinematics' );
	return bone.userData.armatureIK || null;

}

export function setBoneConstraints( editor, bone, input ) {

	if ( ! bone?.userData.armatureBone ) throw new Error( 'Select an authored bone.' );
	return setConstraintStack( editor, bone, input );

}

export function setConstraintStack( editor, owner, input, { autoKey = false } = {} ) {

	if ( ! editable( editor, owner ) || ! canOwnConstraints( owner ) || ! owner.matrixAutoUpdate ) throw new Error( 'Select an editable scene object or authored bone.' );
	if ( ! Array.isArray( input ) ) throw new Error( 'Provide the object’s constraints as an ordered array.' );
	const existing = owner.userData.armatureConstraints ?? [];
	const ids = new Set(), names = new Set();
	const stack = input.map( item => {

		const id = item?.id ?? THREE.MathUtils.generateUUID();
		const label = Object.hasOwn( constraintTypes, item?.type ) ? constraintTypes[ item.type ].label : '';
		let name = item?.name ?? label;
		if ( item?.name === undefined ) for ( let suffix = 2; names.has( name ); suffix ++ ) name = label + ' ' + suffix;
		const settings = constraintSettings( { ...item, id, name } );
		if ( ! settings ) throw new Error( 'Use valid settings for each constraint.' );
		if ( ids.has( settings.id ) || names.has( settings.name ) ) throw new Error( 'Each constraint on an object needs a unique ID and name.' );
		ids.add( settings.id );
		names.add( settings.name );
		const previous = Array.isArray( existing ) && existing.find( entry => entry?.id === settings.id );
		if ( previous && settings.target !== previous.target && item?.targetPoseBasis === previous.targetPoseBasis ) delete settings.targetPoseBasis;
		if ( settings.ownerSpace === 'pose' && ! armatureOf( owner ) ) throw new Error( 'Pose space needs an armature or a bone owner.' );
		if ( settings.target && ( settings.target !== previous?.target || settings.targetSpace !== previous?.targetSpace ) ) {

			const result = resolveConstraint( editor.scene, owner, settings );
			if ( result.error ) throw new Error( result.error );

		}
		return settings;

	} );
	if ( hasConstraintDependencyCycle( editor.scene, owner, stack ) ) throw new Error( 'This stack would create a cycle with another constraint or IK chain.' );
	if ( JSON.stringify( stack ) === JSON.stringify( existing ) ) return stack;
	const userData = { ...owner.userData };
	if ( stack.length ) userData.armatureConstraints = stack;
	else delete userData.armatureConstraints;
	const command = new SetValueCommand( editor, owner, 'userData', userData );
	command.updatable = false;
	if ( autoKey ) editor.execute( command, 'Edit Constraints' );
	else editor.history.execute( command, 'Edit Constraints' );
	return stack;

}

export function captureStretchLength( editor, owner, id ) {

	const entry = findConstraint( owner, id );
	const originalLength = stretchLengthBeforeConstraint( THREE, editor.scene, owner, id );
	if ( ! ( originalLength > 1e-7 ) ) throw new Error( 'Stretch To needs a nonzero distance and Y scale to capture length.' );
	setConstraintStack( editor, owner, owner.userData.armatureConstraints.map( item => item === entry ? { ...item, originalLength } : item ) );
	return originalLength;

}

export function setChildInverse( editor, owner, id, clear ) {

	return setConstraintStack( editor, owner, withChildInverse( THREE, editor.scene, owner, id, clear ) );

}

export function switchConstraintParent( editor, owner, id, target ) {

	return setConstraintStack( editor, owner, switchedParentStack( THREE, editor.scene, owner, id, target ) );

}

export function createBoneIKTarget( editor, bone ) {

	if ( ! bone?.userData.armatureBone ) throw new Error( 'Select an authored bone.' );
	const target = createEmpty( 'sphere' );
	target.name = bone.name + ' IK Target';
	target.userData.emptyDisplay.size = .13;
	const tail = withArmaturePose( THREE, editor.scene,
		() => bone.localToWorld( new THREE.Vector3( 0, bone.userData.armatureBone.length, 0 ) ) );
	target.position.copy( editor.scene.worldToLocal( tail ) );
	const settings = ikCommand( editor, bone, { target: target.uuid, useTail: true }, target );
	const add = new AddObjectCommand( editor, target, null, false );
	editor.execute( new MultiCmdsCommand( editor, [ add, settings ] ), 'Add IK Target' );
	return target;

}
