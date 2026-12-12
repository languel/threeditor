import * as THREE from 'three';
import { MultiCmdsCommand } from '../commands/MultiCmdsCommand.js?v=user-data-section-2';
import { SetValueCommand } from '../commands/SetValueCommand.js';
import { hasRestriction } from '../../../engine/scene/ObjectRestrictions.js';
import { armatureBones, isArmature } from '../../../engine/rigging/Armature.js';
import { armaturePoses, armaturePoseTransforms, capturePoseChannels, findArmaturePose } from '../../../engine/rigging/ArmaturePoseLibrary.js';
import { poseCommands } from './ArmatureTools.js?v=user-data-section-2';

function checkRig( editor, rig ) {

	if ( ! isArmature( rig ) || editor.objectByUuid( rig.uuid ) !== rig ) throw new Error( 'Choose an authored armature.' );
	if ( editor.streams.playing || editor.modalTransform?.active || editor.viewTools?.armature.drag ||
		hasRestriction( rig, 'locked' ) || hasRestriction( rig, 'disabled' ) ) {

		throw new Error( 'Finish the current operation and choose an editable armature.' );

	}

}

function checkBones( rig, bones ) {

	const authored = armatureBones( rig ).filter( bone => bone.userData.armatureBone );
	const mask = new Set( bones ?? authored );
	const selected = authored.filter( bone => mask.has( bone ) );
	if ( selected.length !== mask.size ) throw new Error( 'Choose bones from the same armature.' );
	return selected;

}

function savePoses( editor, rig, poses, label ) {

	const command = new SetValueCommand( editor, rig, 'userData', { ...rig.userData, armature: { ...rig.userData.armature, poses } } );
	command.updatable = false;
	editor.execute( command, label );

}

function getPose( rig, idOrName ) {

	const pose = findArmaturePose( rig, idOrName );
	if ( ! pose ) throw new Error( 'Pose not found: ' + idOrName );
	return pose;

}

export function setArmaturePoseAsset( editor, rig, { pose, name, bones, capture = true } = {} ) {

	checkRig( editor, rig );
	const poses = armaturePoses( rig );
	const previous = pose === undefined ? null : getPose( rig, pose );
	const names = new Set( poses.filter( entry => entry !== previous ).map( entry => entry.name ) );
	let label = name === undefined ? previous?.name : name.trim();
	if ( label === undefined ) {

		label = 'Pose';
		for ( let index = 1; names.has( label ); index ++ ) label = 'Pose.' + String( index ).padStart( 3, '0' );

	}
	if ( ! label || names.has( label ) ) throw new Error( 'Choose a unique pose name.' );
	const channels = previous && ! capture ? previous.bones : capturePoseChannels( THREE, rig, checkBones( rig, bones ).filter( bone =>
		! hasRestriction( bone, 'disabled' ) ) );
	if ( ! channels.length ) throw new Error( 'Choose at least one enabled bone to capture.' );
	const entry = { id: previous?.id ?? 'pose:' + THREE.MathUtils.generateUUID(), name: label, bones: channels };
	const next = previous ? poses.map( item => item === previous ? entry : item ) : [ ...poses, entry ];
	savePoses( editor, rig, next, previous ? ( capture ? 'Update Saved Pose' : 'Rename Saved Pose' ) : 'Save Armature Pose' );
	return entry;

}

export function removeArmaturePoseAsset( editor, rig, idOrName ) {

	checkRig( editor, rig );
	const pose = getPose( rig, idOrName );
	savePoses( editor, rig, armaturePoses( rig ).filter( item => item !== pose ), 'Remove Saved Pose' );

}

export function copyArmaturePose( editor, rig, bones ) {

	checkRig( editor, rig );
	const selected = checkBones( rig, bones ).filter( bone => ! hasRestriction( bone, 'disabled' ) );
	if ( ! selected.length ) throw new Error( 'Select at least one bone to copy its pose.' );
	editor.armaturePoseClipboard = { bones: capturePoseChannels( THREE, rig, selected ) };

}

export function applyArmaturePose( editor, rig, { pose, source = rig, factor = 1, flipped = false, bones } = {} ) {

	checkRig( editor, rig );
	const snapshot = pose === undefined ? editor.armaturePoseClipboard : getPose( source, pose );
	if ( ! snapshot ) throw new Error( 'Copy a pose before pasting.' );
	if ( ! Number.isFinite( factor ) || factor < 0 || factor > 1 ) throw new Error( 'Choose a pose blend factor between 0 and 1.' );
	const mask = bones && checkBones( rig, bones );
	const matched = [];
	const commands = [];
	for ( const [ bone, transform ] of armaturePoseTransforms( THREE, rig, snapshot, { factor, flipped, bones: mask } ) ) {

		if ( hasRestriction( bone, 'disabled' ) || hasRestriction( bone, 'locked' ) ) continue;
		matched.push( bone );
		commands.push( ...poseCommands( editor, bone, transform ) );

	}
	if ( commands.length ) editor.execute( new MultiCmdsCommand( editor, commands ), pose === undefined ?
		( flipped ? 'Paste Pose Flipped' : 'Paste Pose' ) : ( flipped ? 'Apply Saved Pose Flipped' : 'Apply Saved Pose' ) );
	return matched;

}
