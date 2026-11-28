import { armatureBones, boneRestFrames, boneRestScale, mirroredBoneName } from './Armature.js?v=armature-apply';
import { bendFields, mirroredBend, updateBendSettings } from './BendyBones.js?v=bendy-handles';

const empty = Object.freeze( [] );

export function armaturePoses( rig ) {

	return rig?.userData.armature?.poses ?? empty;

}

export function findArmaturePose( rig, idOrName ) {

	const poses = armaturePoses( rig );
	return poses.find( pose => pose.id === idOrName ) ?? poses.find( pose => pose.name === idOrName );

}

export function capturePoseChannels( THREE, rig, bones ) {

	const frames = boneRestFrames( THREE, rig );
	return bones.map( bone => {

		const rest = bone.userData.armatureBone;
		const inverse = new THREE.Quaternion().fromArray( rest.quaternion ).invert();
		const scale = boneRestScale( rest );
		return {
			bone: bone.uuid, name: bone.name,
			location: bone.position.clone().sub( new THREE.Vector3().fromArray( rest.position ) ).applyQuaternion( inverse ).divideScalar( scale ).toArray(),
			quaternion: inverse.multiply( bone.quaternion ).normalize().toArray(),
			scale: bone.scale.clone().divideScalar( scale ).toArray(),
			restOrientation: frames.get( bone ).quaternion.toArray(),
			...( rest.bend?.segments > 1 ? { bend: { ...bone.userData.armatureBendPose } } : {} )
		};

	} );

}

export function armaturePoseTransforms( THREE, rig, pose, { factor = 1, flipped = false, bones } = {} ) {

	const transforms = new Map();
	if ( ! pose || !( factor > 0 ) ) return transforms;
	const blend = Math.min( 1, factor );
	const available = armatureBones( rig ).filter( bone => bone.userData.armatureBone );
	const byId = new Map( available.map( bone => [ bone.uuid, bone ] ) );
	const byName = new Map();
	for ( const bone of available ) byName.set( bone.name, byName.has( bone.name ) ? null : bone );
	const mask = bones && new Set( bones );
	const frames = flipped && boneRestFrames( THREE, rig );
	for ( const channel of pose.bones ) {

		const source = byId.get( channel.bone );
		const name = source?.name ?? channel.name;
		const opposite = flipped && mirroredBoneName( name );
		const target = opposite ? byName.get( opposite.name ) : source ?? byName.get( name );
		if ( ! target || mask && ! mask.has( target ) ) continue;
		const rest = target.userData.armatureBone;
		const orientation = new THREE.Quaternion().fromArray( rest.quaternion );
		const scale = boneRestScale( rest );
		const location = new THREE.Vector3().fromArray( channel.location );
		const rotation = new THREE.Quaternion().fromArray( channel.quaternion ).normalize();
		if ( flipped ) {

			const sourceFrame = source ? frames.get( source ).quaternion : new THREE.Quaternion().fromArray( channel.restOrientation );
			const targetInverse = frames.get( target ).quaternion.clone().invert();
			const mirror = vector => {

				vector.applyQuaternion( sourceFrame );
				vector.x *= -1;
				return vector.applyQuaternion( targetInverse );

			};
			mirror( location );
			// A quaternion's imaginary part is an axial vector and gains a sign under reflection.
			const axis = mirror( new THREE.Vector3( rotation.x, rotation.y, rotation.z ) ).negate();
			rotation.set( axis.x, axis.y, axis.z, rotation.w );

		}
		const position = location.multiplyScalar( scale ).applyQuaternion( orientation ).add( new THREE.Vector3().fromArray( rest.position ) );
		const quaternion = orientation.multiply( rotation ).normalize();
		const dimensions = new THREE.Vector3().fromArray( channel.scale ).multiplyScalar( scale );
		const next = {
			position: target.position.clone().lerp( position, blend ), quaternion: target.quaternion.clone().slerp( quaternion, blend ),
			scale: target.scale.clone().lerp( dimensions, blend )
		};
		if ( channel.bend && rest.bend?.segments > 1 ) {

			const current = target.userData.armatureBendPose;
			const desired = flipped ? mirroredBend( channel.bend ) : channel.bend;
			const patch = Object.fromEntries( Object.keys( bendFields ).map( key => {

				const start = current?.[ key ] ?? 0;
				return [ key, start + ( ( desired[ key ] ?? 0 ) - start ) * blend ];

			} ) );
			next.bendPose = updateBendSettings( current, patch, true );

		}
		transforms.set( target, next );

	}
	return transforms;

}
