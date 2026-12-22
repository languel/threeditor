import * as THREE from 'three';
import { armatureBones, boneRestFrames, boneRestScale, isArmature, mirroredBoneName } from '../rigging/Armature.js';
import { hasRestriction } from '../scene/ObjectRestrictions.js';

// Bone targets: { kind: 'bone', object: rig uuid, bone: name, boneId?, property }
// with property 'location', 'quaternion' or 'scale'. Values are offsets from
// the bone's rest pose, as capturePoseChannels() in ArmaturePoseLibrary.js
// writes them, so one action can play on any rig with the same bone names. A
// bone without a stored rest pose uses its plain local values.
export const boneProperties = { location: 'position', quaternion: 'quaternion', scale: 'scale' };

const vector = new THREE.Vector3(), restPosition = new THREE.Vector3(), quaternion = new THREE.Quaternion(), rotation = new THREE.Quaternion();
const cache = new WeakMap(); // rig -> { count, byName }

function bonesOf( rig ) {

	if ( isArmature( rig ) ) return armatureBones( rig );
	const bones = [];
	rig.traverse( object => { if ( object.isBone ) bones.push( object ); } );
	return bones;

}

export function findRigBone( rig, name, boneId ) {

	const inRig = bone => {

		for ( let parent = bone; parent; parent = parent.parent ) if ( parent === rig ) return true;
		return false;

	};
	const known = cache.get( rig );
	const hit = known?.get( boneId ) ?? known?.get( name );
	if ( hit && ( hit.uuid === boneId || hit.name === name ) && inRig( hit ) ) return hit;
	const index = new Map();
	for ( const bone of bonesOf( rig ) ) {

		index.set( bone.uuid, bone );
		if ( ! index.has( bone.name ) ) index.set( bone.name, bone );

	}
	cache.set( rig, index );
	return index.get( boneId ) ?? index.get( name );

}

// The bone a target names. rig overrides the authored one when a strip plays
// an action on another rig; ids then no longer apply, only names.
export function resolveBone( context, target, rigId = target.object ) {

	const rig = context.object( rigId );
	if ( ! rig || hasRestriction( rig, 'disabled' ) || ! Object.hasOwn( boneProperties, target.property ) ) return;
	const bone = findRigBone( rig, target.bone, rigId === target.object ? target.boneId : undefined );
	return bone && ! hasRestriction( bone, 'disabled' ) ? { rig, bone } : undefined;

}

// Rest offset -> local transform value. With offset = true the value stays a
// change to multiply or add onto a local transform, as additive strips need.
export function boneToLocal( bone, property, value, offset = false ) {

	const rest = bone.userData.armatureBone;
	if ( ! rest ) return value;
	if ( property === 'quaternion' ) return offset ? value : quaternion.fromArray( rest.quaternion ).multiply( rotation.fromArray( value ) ).normalize().toArray();
	const scale = boneRestScale( rest );
	if ( property === 'scale' ) return offset ? value : value.map( item => item * scale );
	vector.fromArray( value ).multiplyScalar( scale ).applyQuaternion( quaternion.fromArray( rest.quaternion ) );
	if ( ! offset ) vector.add( restPosition.fromArray( rest.position ) );
	return vector.toArray();

}

export function boneFromLocal( bone, property, value, offset = false ) {

	const rest = bone.userData.armatureBone;
	if ( ! rest ) return value;
	quaternion.fromArray( rest.quaternion ).invert();
	if ( property === 'quaternion' ) return offset ? value : quaternion.multiply( rotation.fromArray( value ) ).normalize().toArray();
	const scale = boneRestScale( rest );
	if ( property === 'scale' ) return offset ? value : value.map( item => item / scale );
	vector.fromArray( value );
	if ( ! offset ) vector.sub( restPosition.fromArray( rest.position ) );
	return vector.applyQuaternion( quaternion ).divideScalar( scale ).toArray();

}

export function boneBinding( context, target ) {

	const { bone } = resolveBone( context, target ) ?? {};
	if ( ! bone ) return;
	const name = boneProperties[ target.property ];
	return {
		read: () => boneFromLocal( bone, target.property, bone[ name ].toArray() ),
		write: value => {

			bone[ name ].fromArray( boneToLocal( bone, target.property, value ) );
			bone.updateMatrix();

		}
	};

}

// Mirrored playback swaps left and right bones and reflects across the rig's
// X axis. Bones without a stored rest pose are assumed to rest unrotated, as
// BVH skeletons do. Values are rest offsets.
export function mirrorBone( rig, bone ) {

	const name = mirroredBoneName( bone.name )?.name;
	return name && findRigBone( rig, name ) || bone;

}

export const mirrorFrames = rig => isArmature( rig ) ? boneRestFrames( THREE, rig ) : new Map();

export function boneMirror( source, target, frames ) {

	const from = frames.get( source )?.quaternion.clone() ?? new THREE.Quaternion();
	const to = ( frames.get( target )?.quaternion.clone() ?? new THREE.Quaternion() ).invert();
	const reflect = () => {

		vector.applyQuaternion( from );
		vector.x *= - 1;
		return vector.applyQuaternion( to );

	};
	return ( property, value ) => {

		if ( property === 'scale' ) return value;
		vector.fromArray( value );
		if ( property === 'location' ) return reflect().toArray();
		// A rotation axis gains a sign under reflection.
		return [ ...reflect().negate().toArray(), value[ 3 ] ];

	};

}
