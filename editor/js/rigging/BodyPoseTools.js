import * as THREE from 'three';
import { MultiCmdsCommand } from '../commands/MultiCmdsCommand.js?v=user-data-section-2';
import { SetValueCommand } from '../commands/SetValueCommand.js';
import { hasRestriction } from '../../../engine/scene/ObjectRestrictions.js';
import { armatureBones, armatureOf, isArmature } from '../../../engine/rigging/Armature.js';
import { withArmaturePose } from '../../../engine/rigging/ArmaturePose.js';
import { BodyPoser, pinnableBones } from '../../../engine/rigging/BodyPoser.js';
import { poseCommands } from './ArmatureTools.js?v=user-data-section-2';

function checkRig( editor, rig ) {

	if ( ! isArmature( rig ) || editor.objectByUuid( rig.uuid ) !== rig ) throw new Error( 'Choose an authored armature.' );
	if ( editor.streams.playing || editor.timeline?.playing || editor.modalTransform?.active || editor.viewTools?.armature.drag ||
		hasRestriction( rig, 'locked' ) || hasRestriction( rig, 'disabled' ) ) {

		throw new Error( 'Finish the current operation and choose an editable armature.' );

	}

}

export function posePins( rig ) {

	const pins = new Set( rig.userData.armature.pins );
	return pins.size ? pinnableBones( rig ).filter( bone => pins.has( bone.uuid ) ) : [];

}

/** Choose which hands and feet stay put while the rest of the figure is dragged. */
export function setPosePins( editor, rig, bones ) {

	checkRig( editor, rig );
	const allowed = pinnableBones( rig );
	if ( bones.some( bone => ! allowed.includes( bone ) ) ) throw new Error( 'Only the hands and feet of a humanoid armature can be pinned.' );
	const armature = { ...rig.userData.armature, pins: [ ...new Set( bones ) ].map( bone => bone.uuid ) };
	if ( ! armature.pins.length ) delete armature.pins;
	const command = new SetValueCommand( editor, rig, 'userData', { ...rig.userData, armature } );
	command.updatable = false;
	editor.execute( command, bones.length ? 'Pin Hands and Feet' : 'Clear Pose Pins' );

}

export function togglePosePins( editor, rig, bones ) {

	const allowed = pinnableBones( rig ), chosen = bones.filter( bone => allowed.includes( bone ) );
	if ( ! chosen.length ) throw new Error( 'Select a hand or foot to pin.' );
	const pins = posePins( rig );
	const release = chosen.every( bone => pins.includes( bone ) );
	setPosePins( editor, rig, release ? pins.filter( bone => ! chosen.includes( bone ) ) : [ ...pins, ...chosen ] );

}

/** A drag that can be previewed, then committed as one undo step or put back. Points are in world space. */
export function beginBodyPose( editor, handle, { limits = true } = {} ) {

	const rig = armatureOf( handle.bone );
	checkRig( editor, rig );
	const before = new Map( armatureBones( rig ).map( bone => [ bone, { position: bone.position.clone(), quaternion: bone.quaternion.clone() } ] ) );
	// Start from the pose on screen, with IK and constraints applied.
	const poser = withArmaturePose( THREE, editor.scene, () => new BodyPoser( rig, { pins: posePins( rig ), limits } ) );
	let changes = new Map();
	const restore = () => {

		for ( const bone of changes.keys() ) {

			bone.position.copy( before.get( bone ).position );
			bone.quaternion.copy( before.get( bone ).quaternion );

		}
		rig.updateMatrixWorld( true );

	};
	return {
		rig, poser,
		point: () => rig.localToWorld( poser.point( handle ) ),
		move( target ) {

			restore();
			changes = poser.drag( handle, rig.worldToLocal( target.clone() ) );
			for ( const bone of changes.keys() ) if ( hasRestriction( bone, 'locked' ) || hasRestriction( bone, 'disabled' ) ) changes.delete( bone );
			for ( const [ bone, { position, quaternion } ] of changes ) {

				bone.position.copy( position );
				bone.quaternion.copy( quaternion );

			}
			rig.updateMatrixWorld( true );

		},
		cancel: restore,
		commit() {

			restore();
			const commands = [];
			for ( const [ bone, { position, quaternion } ] of changes ) commands.push( ...poseCommands( editor, bone, { position, quaternion, scale: bone.scale } ) );
			if ( commands.length ) editor.execute( new MultiCmdsCommand( editor, commands ), 'Grab Pose' );
			return [ ...changes.keys() ];

		}
	};

}

/** Drag one joint to a world-space point in one undo step. */
export function dragBodyJoint( editor, bone, { part = 'head', target, limits } ) {

	const drag = beginBodyPose( editor, { bone, part }, { limits } );
	drag.move( target );
	const reached = drag.point();
	return { bones: drag.commit(), reached };

}
