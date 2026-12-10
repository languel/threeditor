import { SetValueCommand } from '../commands/SetValueCommand.js';
import { hasRestriction } from '../../../engine/scene/ObjectRestrictions.js';
import { rigidBodySettings } from '../../../engine/rigging/ArmaturePhysicsConfig.js';

export function supportsRigidBody( object ) {

	return object?.isMesh && ! object.isInstancedMesh && ! object.userData.runtimeOnly &&
		! object.userData.modelReference && !! object.geometry?.attributes.position?.count;

}

export function setRigidBody( editor, object, settings ) {

	if ( ! supportsRigidBody( object ) || editor.objectByUuid( object.uuid ) !== object ||
		hasRestriction( object, 'locked' ) || hasRestriction( object, 'disabled' ) ) {

		throw new Error( 'Select an editable mesh for rigid body physics.' );

	}
	const userData = { ...object.userData };
	delete userData.armatureCollider;
	const next = settings?.mode === 'off' ? null : rigidBodySettings( settings );
	if ( ! next && settings?.mode !== 'off' ) throw new Error( 'Invalid rigid body settings.' );
	if ( next ) userData.rigidBody = next;
	else delete userData.rigidBody;
	const command = new SetValueCommand( editor, object, 'userData', userData );
	command.updatable = false;
	editor.execute( command, 'Set Rigid Body' );
	return next;

}
