import { Quaternion, Vector3 } from 'three';
import { armatureBones, boneRestScale } from './Armature.js';

const local = new Quaternion(), offset = new Vector3();

// Reads one track without an AnimationMixer. Works for the linear, smooth and cubic tracks that loaders make.
function reader( track ) {

	const interpolant = track.createInterpolant();
	return { interpolant, buffer: interpolant.resultBuffer };

}

/**
 * Reads a rig's pose from a clip at any time without touching the scene.
 *
 *     const sampler = new MotionSampler( rig, clip );
 *     sampler.sample( time );            // fills sampler.positions and sampler.rotations
 *     sampler.sample( past, trail );     // or fills an array of your own
 *
 * Joints are in rig space: multiply by `rig.matrixWorld` for world space. Entry `i` belongs to
 * `names[ i ]`, and `parents[ i ]` is its parent's index, or -1. The clip alone is read.
 * Constraints, IK, physics and other timeline layers are not part of the result.
 */
export class MotionSampler {

	constructor( rig, clip ) {

		const bones = armatureBones( rig );
		if ( ! bones.length ) throw new Error( 'MotionSampler needs an armature with bones.' );
		const index = new Map( bones.map( ( bone, i ) => [ bone, i ] ) );
		const tracks = new Map( clip.tracks.map( track => [ track.name, track ] ) );
		this.clip = clip;
		this.duration = clip.duration;
		this.bones = bones;
		this.names = bones.map( bone => bone.name );
		this.parents = Int16Array.from( bones, bone => index.get( bone.parent ) ?? - 1 );
		this.joints = bones.map( bone => {

			const rest = bone.userData.armatureBone;
			const find = property => tracks.get( bone.uuid + '.' + property ) ?? tracks.get( bone.name + '.' + property );
			const position = find( 'position' ), quaternion = find( 'quaternion' );
			return {
				position: position && reader( position ), quaternion: quaternion && reader( quaternion ),
				restPosition: rest ? rest.position : bone.position.toArray(), restQuaternion: rest ? rest.quaternion : bone.quaternion.toArray(),
				scale: rest ? boneRestScale( rest ) : bone.scale.x
			};

		} );
		this.positions = new Float32Array( bones.length * 3 );
		this.rotations = new Float32Array( bones.length * 4 );
		// Accumulated in double precision, so a caller's arrays only receive the result.
		this.worldPositions = bones.map( () => new Vector3() );
		this.worldRotations = bones.map( () => new Quaternion() );
		this.worldScales = new Float64Array( bones.length );

	}

	indexOf( nameOrId ) {

		const byId = this.bones.findIndex( bone => bone.uuid === nameOrId );
		return byId < 0 ? this.names.indexOf( nameOrId ) : byId;

	}

	/** Writes the pose at `time` (seconds, held at both ends) and returns `positions`. */
	sample( time, positions = this.positions, rotations = this.rotations ) {

		const { joints, parents, worldPositions, worldRotations, worldScales } = this;
		const at = Math.max( 0, Math.min( this.duration, time ) );
		for ( let i = 0; i < joints.length; i ++ ) {

			const joint = joints[ i ], parent = parents[ i ];
			if ( joint.position ) offset.fromArray( joint.position.interpolant.evaluate( at ) );
			else offset.fromArray( joint.restPosition );
			if ( joint.quaternion ) local.fromArray( joint.quaternion.interpolant.evaluate( at ) ).normalize();
			else local.fromArray( joint.restQuaternion );
			const position = worldPositions[ i ], rotation = worldRotations[ i ];
			if ( parent < 0 ) {

				position.copy( offset );
				rotation.copy( local );
				worldScales[ i ] = joint.scale;

			} else {

				rotation.copy( worldRotations[ parent ] );
				position.copy( offset ).multiplyScalar( worldScales[ parent ] ).applyQuaternion( rotation ).add( worldPositions[ parent ] );
				rotation.multiply( local );
				worldScales[ i ] = worldScales[ parent ] * joint.scale;

			}
			position.toArray( positions, i * 3 );
			if ( rotations ) rotation.toArray( rotations, i * 4 );

		}
		return positions;

	}

}
