import { applyLocalTransform, localTransform, relativeTransform } from '../ObjectParentTransform.js';
import { hasRestriction } from '../ObjectRestrictions.js';
import { armatureOf } from './Armature.js?v=armature-apply';
import { armaturePoseIssues, withArmaturePose } from './ArmaturePose.js?v=bone-attachments';

export function boneAttachment( object ) {

	if ( ! object?.parent ) return;
	for ( let parent = object.parent; parent; parent = parent.parent ) {

		if ( parent.isBone ) return { bone: parent, rig: armatureOf( parent ), direct: object.parent === parent };

	}

}

function previewParent( object, parent, transform, evaluate ) {

	// Validate the proposed hierarchy without firing removal or addition events.
	const previous = object.parent;
	const index = previous.children.indexOf( object );
	const pose = transform && localTransform( object );
	previous.children.splice( index, 1 );
	object.parent = parent;
	parent.children.push( object );
	try {

		applyLocalTransform( object, transform );
		return evaluate();

	} finally {

		parent.children.pop();
		object.parent = previous;
		previous.children.splice( index, 0, object );
		applyLocalTransform( object, pose );
		object.updateWorldMatrix( true, true );

	}

}

export function planBoneAttachment( THREE, scene, object, bone, keepWorld = true ) {

	const parent = bone ?? scene;
	if ( ! object?.parent || object.isBone || object.userData.runtimeOnly || ! scene.getObjectById( object.id ) ||
		hasRestriction( object, 'disabled' ) || bone && ( ! bone.isBone || bone.userData.runtimeOnly ||
		! scene.getObjectById( bone.id ) || hasRestriction( bone, 'disabled' ) ) || object.getObjectById( parent.id ) ) {

		throw new Error( 'Choose an available scene object and a bone outside its hierarchy.' );

	}
	if ( ! bone && ! object.parent.isBone ) throw new Error( 'The object has no direct bone parent.' );
	if ( object.parent === parent ) return;
	const previousIssues = armaturePoseIssues( scene );
	const world = () => {

		object.updateWorldMatrix( true, false );
		return object.matrixWorld.clone();

	};
	const before = keepWorld && withArmaturePose( THREE, scene, world );
	const transform = keepWorld ? withArmaturePose( THREE, scene, () => relativeTransform( THREE, object, parent ),
		undefined, { stackOwner: object, stack: [] } ) : null;
	previewParent( object, parent, transform, () => {

		if ( [ ...armaturePoseIssues( scene ) ].some( issue => ! previousIssues.has( issue ) ) ) {

			throw new Error( 'This attachment would invalidate an IK target or create a constraint cycle.' );

		}
		if ( ! before ) return;
		const after = withArmaturePose( THREE, scene, world );
		if ( after.elements.some( ( value, index ) => ! Number.isFinite( value ) ||
			Math.abs( value - before.elements[ index ] ) > 1e-7 * Math.max( 1, Math.abs( before.elements[ index ] ) ) ) ) {

			throw new Error( 'This attachment changes the evaluated transform. Check the object’s active constraints.' );

		}

	} );
	return { parent, transform };

}

export function attachObjectToBone( THREE, scene, object, bone, keepWorld ) {

	const plan = planBoneAttachment( THREE, scene, object, bone, keepWorld );
	if ( ! plan ) return;
	object.removeFromParent();
	applyLocalTransform( object, plan.transform );
	plan.parent.add( object );
	object.updateWorldMatrix( true, true );

}
