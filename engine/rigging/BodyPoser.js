import * as THREE from 'three';
import { armatureBones, boneRestFrames, isArmature } from './Armature.js';
import { ikSettings } from './ArmatureIK.js';
import { humanoidParts } from './Humanoid.js';
import { humanoidLimits } from './JointLimits.js';

const { Matrix4, Quaternion, Vector3 } = THREE;
const radians = Math.PI / 180;

/** The hands and feet that can be pinned in a rig. */
export function pinnableBones( rig ) {

	const parts = humanoidParts( rig );
	return parts ? [ parts.l.hand, parts.r.hand, parts.l.foot, parts.r.foot ] : [];

}

function basis( along, normal ) {

	return new Quaternion().setFromRotationMatrix( new Matrix4().makeBasis( along, normal, along.clone().cross( normal ) ) );

}

/**
 * Pose a whole figure by dragging one joint.
 *
 *     const poser = new BodyPoser( rig, { pins: [ leftHand ] } );
 *     const changes = poser.drag( { bone: rightHand, part: 'head' }, target ); // target in rig space
 *     for ( const [ bone, { position, quaternion } ] of changes ) …
 *
 * Every drag starts again from the pose the rig had when the poser was made, so moving back undoes
 * the change. The rig itself is never written to. A hand or foot bends its limb, and the shoulder and back
 * lean in once the arm is straight. Hips carry the body over feet that are on the floor. Pinned
 * hands and feet stay where they are, and the drag stops where a pin would have to give.
 */
export class BodyPoser {

	constructor( rig, { pins = [], limits = true } = {} ) {

		if ( ! isArmature( rig ) ) throw new Error( 'BodyPoser needs an armature.' );
		this.rig = rig;
		this.bones = armatureBones( rig ).filter( bone => bone.userData.armatureBone );
		this.start = new Map( this.bones.map( bone => [ bone, {
			position: bone.position.clone(), quaternion: bone.quaternion.clone(), scale: bone.scale.x
		} ] ) );
		const rest = boneRestFrames( THREE, rig );
		this.parts = humanoidParts( rig );
		this.limits = new Map();
		this.hinges = new Map();
		this.limbs = new Map();
		if ( this.parts ) {

			const measured = humanoidLimits( THREE, this.parts, rest );
			this.up = measured.up;
			this.hinges = measured.hinges;
			if ( limits ) this.limits = measured.limits;
			for ( const side of [ this.parts.l, this.parts.r ] ) {

				this.limbs.set( side.hand, { upper: side.upperArm, middle: side.forearm, end: side.hand, helpers: [ side.clavicle, ...[ ...this.parts.spine ].reverse() ].filter( Boolean ) } );
				this.limbs.set( side.foot, { upper: side.thigh, middle: side.shin, end: side.foot, helpers: [] } );

			}

		}
		this.reset();
		this.held = new Map();
		for ( const pin of pins ) {

			if ( ! this.limbs.has( pin ) ) throw new Error( 'Only the hands and feet of a humanoid armature can be pinned.' );
			this.hold( pin, true );

		}
		if ( this.parts ) for ( const side of [ this.parts.l, this.parts.r ] ) {

			// An ankle near its standing height means the foot is carrying weight.
			const { foot, thigh } = side;
			const leg = rest.get( thigh ).head.distanceTo( rest.get( foot ).head );
			if ( ! this.held.has( foot ) && this.head( foot ).sub( rest.get( foot ).head ).dot( this.up ) < leg * .06 ) this.hold( foot, false );

		}
		// Joints already past their range, as captured ones can be, keep that much extra.
		this.slack = new Map( [ ...this.limits ].map( ( [ bone, limit ] ) => {

			const { quaternion } = this.start.get( bone );
			return [ bone, limit( quaternion ).angleTo( quaternion ) ];

		} ) );

	}

	reset() {

		this.pose = new Map( [ ...this.start ].map( ( [ bone, { position, quaternion, scale } ] ) =>
			[ bone, { position: position.clone(), quaternion: quaternion.clone(), scale, head: new Vector3(), world: new Quaternion(), size: 1 } ] ) );
		this.refresh();

	}

	hold( end, pinned ) {

		this.held.set( end, { point: this.head( end ), quaternion: this.world( end ), pinned } );

	}

	// Bones are listed parents first.
	refresh() {

		for ( const bone of this.bones ) {

			const pose = this.pose.get( bone ), parent = this.pose.get( bone.parent );
			pose.head.copy( pose.position );
			pose.world.copy( pose.quaternion );
			pose.size = pose.scale * ( parent?.size ?? 1 );
			if ( ! parent ) continue;
			pose.head.multiplyScalar( parent.size ).applyQuaternion( parent.world ).add( parent.head );
			pose.world.premultiply( parent.world );

		}

	}

	head( bone ) { return this.pose.get( bone ).head.clone(); }
	world( bone ) { return this.pose.get( bone ).world.clone(); }

	point( { bone, part } ) {

		const { world, head, size } = this.pose.get( bone );
		return part === 'tail' ? new Vector3( 0, bone.userData.armatureBone.length * size, 0 ).applyQuaternion( world ).add( head ) : head.clone();

	}

	turn( bone, world, limited = true ) {

		const pose = this.pose.get( bone ), parent = this.pose.get( bone.parent );
		const local = world.clone();
		if ( parent ) local.premultiply( parent.world.clone().invert() );
		local.normalize();
		const limit = limited && this.limits.get( bone );
		pose.quaternion.copy( limit ? limit( local ).rotateTowards( local, this.slack.get( bone ) ) : local );
		this.refresh();

	}

	// Turn a bone about its head so a point it carries heads for the target.
	aim( bone, from, target, max = Infinity ) {

		const pivot = this.head( bone );
		const a = from.clone().sub( pivot ), b = target.clone().sub( pivot );
		if ( a.lengthSq() < 1e-12 || b.lengthSq() < 1e-12 ) return;
		const world = new Quaternion().setFromUnitVectors( a.normalize(), b.normalize() ).multiply( this.world( bone ) );
		this.turn( bone, world );
		if ( max === Infinity ) return;
		const { quaternion } = this.pose.get( bone ), before = this.start.get( bone ).quaternion;
		const angle = before.angleTo( quaternion );
		if ( angle > max ) {

			quaternion.slerp( before, 1 - max / angle );
			this.refresh();

		}

	}

	// How near the end of a limb can come before its elbow or knee is fully folded.
	shortest( { upper, middle, end } ) {

		const u = this.head( upper ).distanceTo( this.head( middle ) ), v = this.head( middle ).distanceTo( this.head( end ) );
		const { max } = this.hinges.get( middle );
		return Math.sqrt( u * u + v * v + 2 * u * v * Math.cos( max ) );

	}

	// Two bones reaching for a point. The fold stays in the plane the limb already bends in, or in the
	// joint's own plane when the limb is straight. `toward` swings the elbow or knee to a side instead.
	reach( limb, target, facing, toward ) {

		const { upper, middle, end } = limb;
		const a = this.head( upper ), b = this.head( middle ), c = this.head( end );
		const first = b.clone().sub( a ), second = c.clone().sub( b );
		const u = first.length(), v = second.length();
		first.divideScalar( u );
		second.divideScalar( v );
		const span = c.clone().sub( a ).normalize();
		const normal = first.clone().cross( second );
		const hinge = this.hinges.get( middle ).axis.clone().applyQuaternion( this.world( upper ) );
		hinge.addScaledVector( first, - hinge.dot( first ) ).normalize();
		// Fade between the two planes so a nearly straight limb has no jump.
		const bent = Math.min( 1, normal.length() / .1 );
		if ( normal.lengthSq() > 1e-12 ) normal.normalize();
		normal.multiplyScalar( bent ).addScaledVector( hinge, 1 - bent );
		normal.addScaledVector( span, - normal.dot( span ) );
		if ( normal.lengthSq() < 1e-8 ) normal.copy( hinge ).addScaledVector( span, - hinge.dot( span ) );
		normal.normalize();

		const direction = target.clone().sub( a );
		const distance = Math.min( u + v - 1e-5 * ( u + v ), Math.max( direction.length(), this.shortest( limb ) ) );
		if ( direction.lengthSq() < 1e-12 ) direction.copy( span );
		direction.normalize();
		const next = normal.clone().applyQuaternion( new Quaternion().setFromUnitVectors( span, direction ) );
		if ( toward ) {

			const side = toward.clone().sub( a );
			side.addScaledVector( direction, - side.dot( direction ) );
			if ( side.lengthSq() > 1e-10 ) next.crossVectors( side.normalize(), direction ).normalize();

		}
		const outward = direction.clone().cross( next );
		const along = ( distance * distance + u * u - v * v ) / ( 2 * distance );
		const newFirst = direction.clone().multiplyScalar( along ).addScaledVector( outward, Math.sqrt( Math.max( 0, u * u - along * along ) ) );
		const newSecond = direction.multiplyScalar( distance ).sub( newFirst ).normalize();
		newFirst.normalize();
		const carry = ( bone, from, to ) => {

			const flat = normal.clone().addScaledVector( from, - normal.dot( from ) ).normalize();
			return basis( to, next ).multiply( basis( from, flat ).invert() ).multiply( this.world( bone ) );

		};
		const upperWorld = carry( upper, first, newFirst ), middleWorld = carry( middle, second, newSecond );
		const fold = upperWorld.clone().invert().multiply( middleWorld );
		this.turn( upper, upperWorld );
		// Keep the fold when the shoulder or hip stopped short.
		this.turn( middle, this.world( upper ).multiply( fold ) );
		if ( facing ) this.turn( end, facing );

	}

	keepHolds( except ) {

		for ( const [ end, { point, quaternion } ] of this.held ) if ( end !== except ) this.reach( this.limbs.get( end ), point, quaternion );

	}

	dragLimb( limb, target ) {

		const facing = this.world( limb.end );
		this.held.delete( limb.end );
		this.reach( limb, target, facing );
		const size = this.head( limb.upper ).distanceTo( this.head( limb.middle ) );
		for ( let pass = 0; pass < 6 && limb.helpers.length; pass ++ ) {

			if ( this.head( limb.end ).distanceTo( target ) < size * .002 ) break;
			limb.helpers.forEach( ( bone, i ) => this.aim( bone, this.head( limb.end ), target, ( i || limb.helpers.length === 1 ? 7 : 18 ) * radians ) );
			this.reach( limb, target, facing );

		}

	}

	dragTorso( handle, chain, target ) {

		const facing = this.parts.head && this.world( this.parts.head );
		for ( let pass = 0; pass < 6; pass ++ ) for ( const bone of chain ) {

			const from = this.point( handle ), pivot = this.head( bone );
			// Each joint takes its share, so the back curves instead of folding at one place.
			const share = pivot.clone().add( from.clone().sub( pivot ).lerp( target.clone().sub( pivot ), 1 / chain.length ) );
			this.aim( bone, from, share, 18 * radians );

		}
		if ( facing ) this.turn( this.parts.head, facing );

	}

	solve( handle, target ) {

		const { bone, part } = handle, { parts } = this;
		if ( part === 'tail' ) return this.aim( bone, this.point( handle ), target );
		if ( ! parts ) {

			if ( this.pose.has( bone.parent ) ) this.aim( bone.parent, this.head( bone ), target );
			else this.shift( bone, target );
			return;

		}
		const limb = this.limbs.get( bone );
		if ( limb ) return this.dragLimb( limb, target );
		for ( const limb of this.limbs.values() ) if ( limb.middle === bone ) {

			const held = this.held.get( limb.end );
			if ( held ) this.reach( limb, held.point, held.quaternion, target );
			else this.aim( limb.upper, this.head( bone ), target );
			return;

		}
		if ( [ parts.hips, parts.l.thigh, parts.r.thigh ].includes( bone ) ) return this.shift( parts.hips, target.clone().sub( this.head( bone ) ).add( this.head( parts.hips ) ) );
		const upper = [ ...parts.neck, parts.head ].filter( Boolean );
		if ( parts.spine.length > 1 && ( parts.spine.includes( bone ) || upper.includes( bone ) ||
			[ parts.l, parts.r ].some( side => side.clavicle === bone || side.upperArm === bone ) ) ) {

			const above = upper.indexOf( bone );
			const chain = [ ...parts.spine, ...upper.slice( 0, Math.max( 0, above ) ) ];
			const end = parts.spine.indexOf( bone );
			const used = end > 0 ? chain.slice( 0, end ) : end === 0 ? [] : chain;
			if ( used.length ) return this.dragTorso( handle, used, target );
			return this.shift( parts.hips, target.clone().sub( this.head( bone ) ).add( this.head( parts.hips ) ) );

		}
		if ( ! this.pose.has( bone.parent ) ) return this.shift( bone, target );
		this.aim( bone.parent, this.head( bone ), target );
		// Lifting the ball of a planted foot, or a finger of a pinned hand, turns it in place.
		const held = this.held.get( bone.parent );
		if ( held ) this.held.set( bone.parent, { ...held, quaternion: this.world( bone.parent ) } );

	}

	shift( bone, target ) {

		const pose = this.pose.get( bone ), parent = this.pose.get( bone.parent );
		pose.position.copy( target );
		if ( parent ) pose.position.sub( parent.head ).applyQuaternion( parent.world.clone().invert() ).divideScalar( parent.size );
		this.refresh();

	}

	/** Pose the figure with a joint at `target`, in rig space. Returns `Map( bone => { position, quaternion } )` of what moved. */
	drag( handle, target ) {

		if ( ! this.start.has( handle.bone ) ) throw new Error( 'Choose a bone of this armature.' );
		this.reset();
		const from = this.point( handle );
		const holds = new Map( this.held );
		const attempt = amount => {

			this.reset();
			this.held = new Map( holds );
			this.solve( handle, from.clone().lerp( target, amount ) );
			this.keepHolds();
			for ( const [ end, { point, pinned } ] of this.held ) {

				const limb = this.limbs.get( end );
				const size = this.head( limb.upper ).distanceTo( this.head( limb.middle ) );
				// A foot that is only standing may lift off, but not sink through the floor.
				const squashed = this.head( limb.upper ).distanceTo( point ) < this.shortest( limb );
				if ( ( pinned || squashed ) && this.head( end ).distanceTo( point ) > size * .01 ) return false;

			}
			return true;

		};
		if ( ! attempt( 1 ) ) {

			let low = 0, high = 1;
			for ( let i = 0; i < 7; i ++ ) {

				const middle = ( low + high ) / 2;
				if ( attempt( middle ) ) low = middle;
				else high = middle;

			}
			attempt( low );

		}
		this.held = holds;
		this.followControls( handle.bone );
		return this.changes();

	}

	// Live IK reads its control bones after the pose, so put them where the hands and feet went.
	followControls( dragged ) {

		for ( const owner of this.bones ) {

			const settings = ikSettings( owner.userData.armatureIK );
			const control = settings?.influence && this.bones.find( bone => bone.uuid === settings.target );
			if ( control && control !== dragged ) this.shift( control, this.point( { bone: owner, part: settings.useTail ? 'tail' : 'head' } ) );

		}

	}

	changes() {

		const changed = new Map();
		for ( const [ bone, { position, quaternion } ] of this.pose ) {

			const before = this.start.get( bone );
			if ( before.position.distanceTo( position ) > 1e-7 || before.quaternion.angleTo( quaternion ) > 1e-6 ) changed.set( bone, { position, quaternion } );

		}
		return changed;

	}

}
