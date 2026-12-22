import * as THREE from 'three';
import { armatureBones, boneRestFrames } from '../rigging/Armature.js';
import { humanoidParts } from '../rigging/Humanoid.js';

const { Matrix4, Quaternion, Vector3 } = THREE;

// MediaPipe pose landmarks, named for the side of the body they are on.
const NOSE = 0;
const LEFT = { ear: 7, shoulder: 11, elbow: 13, wrist: 15, pinky: 17, index: 19, hip: 23, knee: 25, ankle: 27, toe: 31 };
const RIGHT = Object.fromEntries( Object.entries( LEFT ).map( ( [ name, index ] ) => [ name, index + 1 ] ) );
const OTHER = new Map( Object.keys( LEFT ).flatMap( name => [ [ LEFT[ name ], RIGHT[ name ] ], [ RIGHT[ name ], LEFT[ name ] ] ] ) );
const SEEN = .5; // the visibility from which a landmark is trusted
const NOD = .2; // the nose sits this far below the ears, in radians
const FOCAL = .8; // of a phone's camera, in image heights

const across = new Vector3(), up = new Vector3(), forward = new Vector3(), basis = new Matrix4(), frame = new Quaternion();

// The rotation of a body part from the way its left side and its top point.
function facing( left, top, target ) {

	across.copy( left ).normalize();
	up.copy( top ).addScaledVector( across, - top.dot( across ) ).normalize();
	return target.setFromRotationMatrix( basis.makeBasis( across, up, forward.crossVectors( across, up ) ) );

}

/**
 * Poses a humanoid armature with the performer's body.
 *
 * `settings.rig` is an armature that stands facing +Z in its rest pose. Its bones
 * take the directions of the performer's limbs and keep their own lengths, so a
 * figure of any proportions can be used. The figure moves over the floor with the
 * performer and stands on its lower foot.
 */
export class BodyCapture {

	tracker = 'pose';
	facing = 'user';
	mirror = true;

	constructor( { streams, scene, settings } ) {

		this.streams = streams;
		this.rig = scene.getObjectByProperty( 'uuid', settings.rig );
		const parts = this.rig && humanoidParts( this.rig );
		if ( ! parts?.head ) throw new Error( 'This project has no figure to capture onto.' );
		this.parts = parts;
		this.rest = boneRestFrames( THREE, this.rig );
		this.bones = armatureBones( this.rig ).filter( bone => this.rest.has( bone ) );
		this.feet = [ parts.l, parts.r ].flatMap( side => [ [ side.foot, 'head' ], [ side.foot, 'tail' ] ] );
		this.floor = Math.min( ...this.feet.map( ( [ bone, end ] ) => this.rest.get( bone )[ end ].y ) );
		this.turns = new Map( this.bones.map( bone => [ bone, new Quaternion() ] ) ); // from rest, in the rig
		this.points = Array.from( { length: 33 }, () => new Vector3() );
		this.level = new Quaternion(); // undoes the angle the phone stands at
		this.origin = null; // where the performer stood
		this.travel = new Vector3();

		// What each bone follows: a whole orientation, or the direction between two landmarks.
		this.goals = new Map();
		const { l, r } = parts, torso = [ parts.hips, ...parts.spine ];
		torso.forEach( ( bone, i ) => this.goals.set( bone, { turn: () => this.hips.clone().slerp( this.chest, i / Math.max( 1, torso.length - 1 ) ) } ) );
		parts.neck.forEach( ( bone, i ) => this.goals.set( bone, { turn: () => this.head && this.chest.clone().slerp( this.head, ( i + 1 ) / ( parts.neck.length + 1 ) ) } ) );
		this.goals.set( parts.head, { turn: () => this.head } );
		for ( const [ side, mark ] of [ [ l, LEFT ], [ r, RIGHT ] ] ) {

			for ( const [ part, from, to ] of [
				[ 'upperArm', [ mark.shoulder ], [ mark.elbow ] ], [ 'forearm', [ mark.elbow ], [ mark.wrist ] ], [ 'hand', [ mark.wrist ], [ mark.index, mark.pinky ] ],
				[ 'thigh', [ mark.hip ], [ mark.knee ] ], [ 'shin', [ mark.knee ], [ mark.ankle ] ], [ 'foot', [ mark.ankle ], [ mark.toe ] ]
			] ) if ( side[ part ] ) this.goals.set( side[ part ], { from, to } );

		}

	}

	/** What a take records. */
	targets() {

		const target = ( bone, property ) => ( { kind: 'bone', object: this.rig.uuid, bone: bone.name, boneId: bone.uuid, property } );
		return [ target( this.parts.hips, 'location' ), ...[ ...this.goals.keys() ].map( bone => target( bone, 'quaternion' ) ) ];

	}

	get landmarks() { return this.streams.get( 'vision.pose.world' ); }

	seen( ...indices ) {

		const landmarks = this.landmarks;
		return Boolean( landmarks ) && indices.every( index => ( landmarks[ this.side( index ) ]?.visibility ?? 1 ) >= SEEN );

	}

	side( index ) { return this.mirror ? OTHER.get( index ) ?? index : index; }

	get ready() { return this.landmarks?.length === 33 && this.seen( LEFT.shoulder, RIGHT.shoulder, LEFT.hip, RIGHT.hip ); }

	/** Whether the performer stands straight, feet in view: a pose to calibrate from. */
	get neutral() {

		if ( ! this.ready || ! this.seen( LEFT.ankle, RIGHT.ankle, LEFT.knee, RIGHT.knee ) ) return false;
		this.read();
		const at = this.points, torso = this.middle( LEFT.shoulder, RIGHT.shoulder ).sub( this.middle( LEFT.hip, RIGHT.hip ) );
		return [ LEFT, RIGHT ].every( ( { hip, knee, ankle } ) => {

			const thigh = at[ hip ].clone().sub( at[ knee ] ), shin = at[ knee ].clone().sub( at[ ankle ] );
			return thigh.angleTo( shin ) < .4 && thigh.angleTo( torso ) < .4;

		} );

	}

	middle( a, b ) { return this.points[ a ].clone().add( this.points[ b ] ).multiplyScalar( .5 ); }

	read() {

		const { landmarks, points } = this;
		// Metres from the hips, y down and z away from the camera.
		points.forEach( ( point, index ) => {

			const { x, y, z } = landmarks[ this.side( index ) ];
			point.set( this.mirror ? - x : x, - y, - z );

		} );

	}

	/** Where the performer stands, in metres, from the size and place of their body in the image. */
	place() {

		const image = this.streams.get( 'vision.pose.landmarks' ), video = this.streams.get( 'vision.video' );
		if ( ! image || ! video ) return null;
		const aspect = video.width / video.height;
		const at = ( a, b ) => new Vector3( ( image[ a ].x + image[ b ].x ) / 2 * aspect, ( image[ a ].y + image[ b ].y ) / 2, 0 );
		const hips = at( LEFT.hip, RIGHT.hip ), size = hips.distanceTo( at( LEFT.shoulder, RIGHT.shoulder ) );
		const torso = this.middle( LEFT.shoulder, RIGHT.shoulder ).sub( this.middle( LEFT.hip, RIGHT.hip ) );
		if ( size < .02 ) return null;
		const metres = Math.hypot( torso.x, torso.y ) / size; // that one image height covers at the performer
		return new Vector3( ( hips.x - aspect / 2 ) * metres * ( this.mirror ? - 1 : 1 ), 0, - metres * FOCAL );

	}

	/** Take the way the performer stands now as upright, facing ahead, in the middle. */
	calibrate() {

		if ( ! this.ready ) return false;
		this.read();
		const feet = this.seen( LEFT.ankle, RIGHT.ankle ) ? this.middle( LEFT.ankle, RIGHT.ankle ) : this.middle( LEFT.hip, RIGHT.hip );
		facing( this.points[ LEFT.hip ].clone().sub( this.points[ RIGHT.hip ] ), this.middle( LEFT.shoulder, RIGHT.shoulder ).sub( feet ), this.level ).invert();
		this.origin = this.place();
		return true;

	}

	update( delta ) {

		if ( ! this.ready ) return; // hold the pose while the body is out of view
		const place = ( this.read(), this.place() );
		const { points, level } = this;
		for ( const point of points ) point.applyQuaternion( level );
		const between = ( a, b ) => points[ b ].clone().sub( points[ a ] );
		const spine = this.middle( LEFT.shoulder, RIGHT.shoulder ).sub( this.middle( LEFT.hip, RIGHT.hip ) );
		this.hips = facing( between( RIGHT.hip, LEFT.hip ), spine, new Quaternion() );
		this.chest = facing( between( RIGHT.shoulder, LEFT.shoulder ), spine, new Quaternion() );
		this.head = null;
		if ( this.seen( NOSE, LEFT.ear, RIGHT.ear ) ) {

			const left = between( RIGHT.ear, LEFT.ear ), face = points[ NOSE ].clone().sub( this.middle( LEFT.ear, RIGHT.ear ) );
			this.head = facing( left, face.cross( left ), new Quaternion() ).multiply( new Quaternion().setFromAxisAngle( new Vector3( 1, 0, 0 ), - NOD ) );

		}

		const near = 1 - Math.exp( - delta / .05 ), turn = new Quaternion(), goal = new Vector3(), aim = new Vector3(), local = new Quaternion();
		for ( const bone of this.bones ) {

			const parent = this.turns.get( bone.parent ), own = this.turns.get( bone ), rest = this.rest.get( bone ), follow = this.goals.get( bone );
			const restParent = this.rest.get( bone.parent )?.quaternion;
			let target = follow?.turn?.();
			if ( follow?.from && this.seen( ...follow.from, ...follow.to ) ) {

				goal.copy( points[ follow.to[ 0 ] ] );
				if ( follow.to[ 1 ] ) goal.add( points[ follow.to[ 1 ] ] ).multiplyScalar( .5 );
				goal.sub( points[ follow.from[ 0 ] ] );
				if ( goal.lengthSq() > 1e-6 ) {

					// The shortest turn from where the parent carries this limb.
					aim.subVectors( rest.tail, rest.head ).normalize().applyQuaternion( parent );
					target = turn.setFromUnitVectors( aim, goal.normalize() ).multiply( parent );

				}

			}
			if ( target ) {

				// turn in the rig → the bone's own rotation inside its parent
				local.copy( target ).multiply( rest.quaternion );
				if ( parent ) local.premultiply( frame.copy( parent ).multiply( restParent ).invert() );
				bone.quaternion.slerp( local, near );

			}
			own.copy( bone.quaternion );
			if ( parent ) own.premultiply( frame.copy( parent ).multiply( restParent ) );
			own.multiply( frame.copy( rest.quaternion ).invert() );

		}

		if ( place && ! this.origin ) this.origin = place.clone();
		// Distance is a rougher guess than direction, so it follows more slowly.
		if ( place ) {

			this.travel.x += ( place.x - this.origin.x - this.travel.x ) * ( 1 - Math.exp( - delta / .1 ) );
			this.travel.z += ( place.z - this.origin.z - this.travel.z ) * ( 1 - Math.exp( - delta / .3 ) );

		}
		this.stand();

	}

	// Put the lower foot on the floor and the hips over where the performer is.
	stand() {

		const { rest, turns, parts: { hips } } = this, heads = new Map();
		let lowest = Infinity;
		for ( const bone of this.bones ) {

			const parent = bone.parent, from = rest.get( parent );
			const head = heads.get( bone ) ?? new Vector3().copy( rest.get( bone ).head );
			if ( from && heads.has( parent ) ) head.sub( from.head ).applyQuaternion( turns.get( parent ) ).add( heads.get( parent ) );
			heads.set( bone, head );

		}
		for ( const [ bone, end ] of this.feet ) {

			const { head, tail } = rest.get( bone );
			lowest = Math.min( lowest, heads.get( bone ).y + ( end === 'tail' ? up.subVectors( tail, head ).applyQuaternion( turns.get( bone ) ).y : 0 ) );

		}
		hips.position.fromArray( hips.userData.armatureBone.position );
		if ( hips.parent === this.rig ) hips.position.add( up.set( this.travel.x, this.floor - lowest, this.travel.z ) );

	}

}
