import * as THREE from 'three';
import { armatureBones, boneRestFrames } from '../rigging/Armature.js';
import { humanoidParts } from '../rigging/Humanoid.js';

const { Matrix4, Quaternion, Vector3 } = THREE;

// MediaPipe pose landmarks, named for the side of the body they are on.
const NOSE = 0;
export const LEFT = { ear: 7, shoulder: 11, elbow: 13, wrist: 15, pinky: 17, index: 19, hip: 23, knee: 25, ankle: 27, toe: 31 };
export const RIGHT = Object.fromEntries( Object.entries( LEFT ).map( ( [ name, index ] ) => [ name, index + 1 ] ) );
const OTHER = new Map( Object.keys( LEFT ).flatMap( name => [ [ LEFT[ name ], RIGHT[ name ] ], [ RIGHT[ name ], LEFT[ name ] ] ] ) );
const SEEN = .5; // the visibility from which a landmark is trusted
const NOD = .2; // the nose sits this far below the ears, in radians
const focal = aspect => aspect > 1 ? 1.2 : .8; // of a webcam and of an upright phone, in image heights

const UP = new Vector3( 0, 1, 0 ), still = new Quaternion();
const across = new Vector3(), up = new Vector3(), forward = new Vector3(), basis = new Matrix4(), frame = new Quaternion();

// The rotation of a body part from the way its left side and its top point.
export function facing( left, top, target ) {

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
 * performer and stands on its lower foot. At a desk, where only the upper body
 * shows, the figure stands still and the arms, chest and head follow.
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
		this.level = new Quaternion(); // undoes the angle the camera looks from
		this.origin = null; // where the performer stood
		this.travel = new Vector3();
		this.film = false; // whether the performer is on film, where nobody can stand still for a moment to calibrate

		// What each bone follows: a whole orientation, or the direction between two landmarks.
		this.goals = new Map();
		this.legs = new Set( [ parts.l, parts.r ].flatMap( side => [ side.thigh, side.shin, side.foot ] ) );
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

	/** Landmark `index` of the figure as the tracker reports it, or nothing. */
	landmark( index ) { return this.landmarks?.[ this.side( index ) ]; }

	seen( ...indices ) {

		return indices.every( index => {

			const landmark = this.landmark( index );
			return Boolean( landmark ) && ( landmark.visibility ?? 1 ) >= SEEN;

		} );

	}

	side( index ) { return this.mirror ? OTHER.get( index ) ?? index : index; }

	get ready() { return this.landmarks?.length === 33 && this.seen( LEFT.shoulder, RIGHT.shoulder ); }

	/** Whether more than the upper body is in view. */
	get whole() { return this.seen( LEFT.hip, RIGHT.hip ) && ( this.seen( LEFT.knee ) || this.seen( RIGHT.knee ) ); }

	/** How good a moment this is to calibrate: 2 standing straight with feet in view, 1 with only the upper body in view, 0 not. */
	get neutral() {

		if ( ! this.ready ) return 0;
		if ( ! this.whole ) return 1;
		if ( ! this.seen( LEFT.ankle, RIGHT.ankle, LEFT.knee, RIGHT.knee ) ) return 0;
		this.read();
		const at = this.points, torso = this.middle( LEFT.shoulder, RIGHT.shoulder ).sub( this.middle( LEFT.hip, RIGHT.hip ) );
		return [ LEFT, RIGHT ].every( ( { hip, knee, ankle } ) => {

			const thigh = at[ hip ].clone().sub( at[ knee ] ), shin = at[ knee ].clone().sub( at[ ankle ] );
			return thigh.angleTo( shin ) < .4 && thigh.angleTo( torso ) < .4;

		} ) ? 2 : 0;

	}

	middle( a, b ) { return this.points[ a ].clone().add( this.points[ b ] ).multiplyScalar( .5 ); }

	read() {

		// Metres from the hips, y down and z away from the camera.
		this.points.forEach( ( point, index ) => {

			const landmark = this.landmark( index );
			if ( landmark ) point.set( this.mirror ? - landmark.x : landmark.x, - landmark.y, - landmark.z );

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
		return new Vector3( ( hips.x - aspect / 2 ) * metres * ( this.mirror ? - 1 : 1 ), 0, - metres * focal( aspect ) );

	}

	/** Which way the head faces, from upright and ahead, or null while it is out of view. */
	headTurn() {

		if ( ! this.seen( NOSE, LEFT.ear, RIGHT.ear ) ) return null;
		const { points } = this, middle = this.middle( LEFT.ear, RIGHT.ear );
		const left = points[ LEFT.ear ].clone().sub( points[ RIGHT.ear ] ), face = points[ NOSE ].clone().sub( middle );
		return facing( left, face.cross( left ), new Quaternion() ).multiply( new Quaternion().setFromAxisAngle( new Vector3( 1, 0, 0 ), - NOD ) );

	}

	/** Forget the last performer. A film is seen as its own camera saw it. */
	reset() {

		this.level.identity();
		this.origin = null;
		this.travel.set( 0, 0, 0 );

	}

	/** Take the way the performer stands now as upright, facing ahead, in the middle. */
	calibrate() {

		if ( ! this.ready ) return false;
		this.read();
		if ( ! this.whole ) {

			// Without hips there is no telling how far the camera leans, only which way the shoulders face.
			facing( this.points[ LEFT.shoulder ].clone().sub( this.points[ RIGHT.shoulder ] ), UP, this.level ).invert();
			this.origin = null;
			this.travel.set( 0, 0, 0 );
			return true;

		}
		const feet = this.seen( LEFT.ankle, RIGHT.ankle ) ? this.middle( LEFT.ankle, RIGHT.ankle ) : this.middle( LEFT.hip, RIGHT.hip );
		facing( this.points[ LEFT.hip ].clone().sub( this.points[ RIGHT.hip ] ), this.middle( LEFT.shoulder, RIGHT.shoulder ).sub( feet ), this.level ).invert();
		this.origin = this.place();
		return true;

	}

	update( delta ) {

		if ( ! this.ready ) return; // hold the pose while the body is out of view
		this.read();
		const { whole } = this, place = whole ? this.place() : null;
		const { points, level } = this;
		for ( const point of points ) point.applyQuaternion( level );
		const between = ( a, b ) => points[ b ].clone().sub( points[ a ] );
		const spine = whole ? this.middle( LEFT.shoulder, RIGHT.shoulder ).sub( this.middle( LEFT.hip, RIGHT.hip ) ) : UP;
		this.hips = whole ? facing( between( RIGHT.hip, LEFT.hip ), spine, new Quaternion() ) : new Quaternion();
		this.chest = facing( between( RIGHT.shoulder, LEFT.shoulder ), spine, new Quaternion() );
		this.head = this.headTurn();

		const near = 1 - Math.exp( - delta / .05 ), turn = new Quaternion(), goal = new Vector3(), aim = new Vector3(), local = new Quaternion();
		for ( const bone of this.bones ) {

			const parent = this.turns.get( bone.parent ), own = this.turns.get( bone ), rest = this.rest.get( bone ), follow = this.goals.get( bone );
			const restParent = this.rest.get( bone.parent )?.quaternion;
			let target = follow?.turn?.();
			if ( ! whole && this.legs.has( bone ) ) target = still; // stand on them
			else if ( ! target && follow?.from && this.seen( ...follow.from, ...follow.to ) ) {

				goal.copy( points[ follow.to[ 0 ] ] );
				if ( follow.to[ 1 ] ) goal.add( points[ follow.to[ 1 ] ] ).multiplyScalar( .5 );
				goal.sub( points[ follow.from[ 0 ] ] );
				if ( goal.lengthSq() > 1e-6 ) {

					// The shortest turn from where the parent carries this limb.
					aim.subVectors( rest.tail, rest.head ).normalize().applyQuaternion( parent );
					target = turn.setFromUnitVectors( aim, goal.normalize() ).multiply( parent );
					follow.roll?.( target, goal );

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

		if ( place && ! this.origin ) this.origin = this.film ? new Vector3( 0, 0, place.z ) : place.clone();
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
