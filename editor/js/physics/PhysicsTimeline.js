import * as THREE from 'three';
import { nearestEuler } from '../../../engine/animation/GestureKeys.js';
import { reduceSamples } from '../../../engine/animation/KeyBake.js';
import { TimelineRuntime } from '../../../engine/animation/TimelineRuntime.js';
import { hasRestriction } from '../../../engine/scene/ObjectRestrictions.js';
import { ArmaturePhysics, loadPhysics, RIG_STEP_RATE } from '../../../engine/rigging/ArmaturePhysics.js';
import { bonePhysicsSettings, physicsJointSettings, rigidBodySettings, usesArmaturePhysics } from '../../../engine/rigging/ArmaturePhysicsConfig.js';
import { PhysicsTake } from '../../../engine/rigging/PhysicsTake.js';

const BUDGET = 14; // milliseconds of simulation in one frame, so that the editor stays responsive
const PARKED = 4; // performances kept for undo
const round = value => Math.round( value * 1e5 ) / 1e5;

function discard( take ) {

	take.physics.initial.clear(); // rest() has put everything back already
	take.dispose();

}

// The timeline with physics on top of its keys. A simulation is recorded as it
// runs: scrubbing shows the recording, and a change to what it depends on
// starts a new one. The scene itself keeps the pose that bodies start from.
export class PhysicsTimeline extends TimelineRuntime {

	// active() says whether the scene shows the playhead's time. changed() asks to be applied again.
	constructor( context, { active, changed } ) {

		super( context );
		this.active = active;
		this.changed = changed;
		this.take = null;
		this.signature = undefined;
		this.parked = new Map(); // signature -> a take that hands played in, for undo
		this.dirty = true;
		this.behind = false; // still simulating towards the playhead
		this.shown = new Map(); // object -> its transform underneath, and the simulated one
		this.held = new Map(); // object -> the hand that moves it
		this.data = null;

	}

	get simulated() { return Boolean( this.take ); }

	// How far the recording goes, in seconds.
	get recorded() { return this.take?.duration ?? 0; }

	// Bodies that move by themselves, as they are shown now.
	moves( object ) { return this.shown.has( object ); }

	invalidate() { this.dirty = true; }

	apply( data, time, except ) {

		this.data = data;
		this.except = except;
		this.readHands();
		this.rest();
		const changed = super.apply( data, time, except );
		if ( ! this.active() ) {

			this.behind = false;
			return changed;

		}
		if ( ! this.prepare( time ) ) return changed;
		const { take } = this, { physics } = take, at = Math.max( 0, time ) * RIG_STEP_RATE, step = Math.ceil( at - 1e-6 );
		// A hand that reaches into the past makes a new future from there.
		if ( physics.hands.size && step < take.last - 1 ) take.cut( Math.floor( at + 1e-6 ) );
		const before = take.last;
		this.keep();
		this.behind = ! take.reach( step, BUDGET );
		if ( physics.follows && take.last !== before ) this.evaluate( time );
		take.show( time );
		for ( const [ object, state ] of this.shown ) {

			state.position.copy( object.position );
			state.quaternion.copy( object.quaternion );

		}
		return true;

	}

	// The scene as its keys have it, without what physics adds.
	evaluate( time ) {

		for ( const [ object, { base } ] of this.shown ) {

			object.position.copy( base.position );
			object.quaternion.copy( base.quaternion );

		}
		if ( this.data ) super.apply( this.data, time, this.except );
		for ( const [ object, { base } ] of this.shown ) {

			base.position.copy( object.position );
			base.quaternion.copy( object.quaternion );

		}

	}

	// Remembers what is under the simulated poses.
	keep() {

		this.shown.clear();
		for ( const object of this.take.physics.dynamic ) this.shown.set( object, {
			base: { position: object.position.clone(), quaternion: object.quaternion.clone() },
			position: object.position.clone(), quaternion: object.quaternion.clone()
		} );

	}

	// Takes the simulated poses away again. A transform that was edited
	// meanwhile is where the body starts from now on.
	rest() {

		for ( const [ object, { base, position, quaternion } ] of this.shown ) {

			const edited = ! this.held.has( object );
			if ( edited && ! object.position.equals( position ) ) this.dirty = true;
			else object.position.copy( base.position );
			if ( edited && ! object.quaternion.equals( quaternion ) ) this.dirty = true;
			else object.quaternion.copy( base.quaternion );
			object.updateMatrix();

		}
		this.shown.clear();

	}

	clear() {

		this.rest();
		this.behind = false;
		super.clear();

	}

	withBase( callback ) {

		const poses = [ ...this.shown ].map( ( [ object, state ] ) => [ object, state, object.position.clone(), object.quaternion.clone() ] );
		for ( const [ object, { base } ] of poses ) {

			object.position.copy( base.position );
			object.quaternion.copy( base.quaternion );
			object.updateMatrix();

		}
		try {

			return super.withBase( callback );

		} finally {

			for ( const [ object, , position, quaternion ] of poses ) {

				object.position.copy( position );
				object.quaternion.copy( quaternion );
				object.updateMatrix();

			}

		}

	}

	// --- The recording -------------------------------------------------------

	prepare( time ) {

		if ( ! this.dirty ) return this.take;
		const { scene } = this.context;
		if ( ! usesArmaturePhysics( scene ) ) return this.park();
		if ( ! this.rapier ) {

			this.load().then( this.changed, error => console.error( 'Physics could not load:', error ) );
			return null;

		}
		this.dirty = false;
		super.apply( this.data, 0, this.except );
		const signature = this.describe( scene );
		if ( signature !== this.signature ) {

			this.park();
			this.signature = signature;
			this.take = this.parked.get( signature ) ?? null;
			this.parked.delete( signature );
			if ( ! this.take ) try {

				const physics = new ArmaturePhysics( THREE, this.rapier, scene, at => this.evaluate( at ) );
				if ( physics.dynamic.length ) this.take = new PhysicsTake( physics );
				else physics.dispose();

			} catch ( error ) {

				console.error( 'Physics:', error );

			}

		}
		super.apply( this.data, time, this.except );
		return this.take;

	}

	load() {

		return this.loading ??= loadPhysics().then( rapier => { this.rapier = rapier; } );

	}

	// Puts the take away: undo brings a performance back.
	park() {

		const { take, signature } = this;
		this.held.clear();
		this.take = null;
		this.signature = undefined;
		if ( ! take ) return null;
		take.physics.hands.clear();
		if ( take.inputs.size || take.pinned.size ) this.parked.set( signature, take );
		else discard( take );
		if ( this.parked.size > PARKED ) {

			const [ [ oldest, forgotten ] ] = this.parked;
			this.parked.delete( oldest );
			discard( forgotten );

		}
		return null;

	}

	// Forgets every simulation.
	drop() {

		this.park();
		for ( const take of this.parked.values() ) discard( take );
		this.parked.clear();

	}

	// Everything a simulation depends on, with the scene as it starts.
	describe( scene ) {

		scene.updateMatrixWorld( true );
		const parts = [ scene.userData.physicsWorld ], involved = new Set( [ scene.uuid ] );
		const involve = object => { for ( let at = object; at; at = at.parent ) involved.add( at.uuid ); };
		scene.traverse( object => {

			const { rigidBody, armatureCollider, armaturePhysics, physicsJoint, armatureConstraints, armatureBone } = object.userData;
			const settings = rigidBodySettings( rigidBody ) || armatureCollider || armatureBone && bonePhysicsSettings( armaturePhysics ) || physicsJointSettings( physicsJoint );
			if ( ! settings ) return;
			involve( object );
			for ( const end of [ physicsJoint?.a, physicsJoint?.b ] ) if ( end ) involve( this.context.object( end ) );
			parts.push( [ object.uuid, settings, object.matrixWorld.elements.map( round ), object.geometry?.uuid, object.geometry?.attributes.position?.version,
				armatureConstraints, armatureBone, hasRestriction( object, 'disabled' ) ] );

		} );
		// Objects without physics that joints hang on.
		for ( const id of involved ) {

			const object = this.context.object( id );
			if ( object && ! object.isScene ) parts.push( object.matrix.elements.map( round ) );

		}
		// Only the animation that reaches these objects.
		const uuids = [ ...involved ];
		for ( const entry of [ ...this.data.clips, ...( this.data.drivers ?? [] ), ...( this.data.actions ?? [] ) ] ) {

			const text = JSON.stringify( entry );
			if ( uuids.some( uuid => text.includes( uuid ) ) ) parts.push( text );

		}
		return JSON.stringify( parts );

	}

	// --- Hands ---------------------------------------------------------------

	// Hold a body at a point of the world. Returns { move( point ), end() }.
	grab( object, point ) {

		if ( ! this.moves( object ) ) return null;
		const { physics } = this.take, hand = { object, local: physics.grip( object, point ), target: point.toArray() };
		if ( ! physics.bodies.get( object ).body.isDynamic() ) return null;
		physics.hands.set( object, hand );
		return {
			point: () => this.fromBody( object, hand.local ),
			move: target => { hand.target = target.toArray(); },
			end: () => physics.hands.delete( object )
		};

	}

	fromBody( object, local ) {

		// Bodies start unturned, so their space is turned against the object's.
		return new THREE.Vector3().fromArray( local ).applyQuaternion( object.getWorldQuaternion( new THREE.Quaternion() )
			.multiply( this.take.physics.bodies.get( object ).boneFromBody.clone().invert() ) ).add( object.getWorldPosition( new THREE.Vector3() ) );

	}

	// Where a joint holds on now, or undefined while nothing is simulated.
	jointEnds( object ) { return this.shown.size ? this.take?.physics.jointEnds( object ) : undefined; }

	// Points of the world on an object as it is shown, where they are when it starts.
	atStart( object, points ) {

		object.updateWorldMatrix( true, false );
		const local = points.map( point => object.worldToLocal( point.clone() ) );
		try {

			return this.withBase( () => {

				object.updateWorldMatrix( true, false );
				return local.map( point => object.localToWorld( point ) );

			} );

		} finally {

			object.updateWorldMatrix( true, false );

		}

	}

	// Transform tools move these objects. While time runs they are pulled along;
	// while it stands still they are put where the tool leaves them.
	hold( objects, playing, time ) {

		if ( ! objects.length || ! objects.every( object => this.moves( object ) ) ) return null;
		for ( const object of objects ) this.held.set( object, playing ? this.grab( object, object.getWorldPosition( new THREE.Vector3() ) ) : null );
		const { take } = this;
		return { end: accept => {

			for ( const object of objects ) {

				this.held.get( object )?.end();
				this.held.delete( object );

			}
			if ( take !== this.take ) return true;
			if ( playing ) return true;
			if ( ! accept ) return false;
			const step = Math.min( take.last, Math.round( Math.max( 0, time() ) * RIG_STEP_RATE ) );
			const poses = objects.map( object => object.matrixWorld.clone() );
			take.cut( step );
			objects.forEach( ( object, i ) => {

				// Its parent may be a body that cut() moved.
				object.parent.updateWorldMatrix( true, false );
				new THREE.Matrix4().copy( object.parent.matrixWorld ).invert().multiply( poses[ i ] ).decompose( object.position, object.quaternion, new THREE.Vector3() );
				take.physics.place( object );

			} );
			take.amend();
			this.changed();
			return true;

		} };

	}

	readHands() {

		for ( const [ object, hand ] of this.held ) {

			if ( ! hand || ! this.shown.has( object ) ) continue;
			hand.move( object.getWorldPosition( new THREE.Vector3() ) );

		}

	}

	// Commands remember the transform they replace. For a simulated object that
	// is the one it starts from, not the one on screen.
	rebase( command ) {

		for ( const child of command.cmdArray ?? [] ) this.rebase( child );
		const base = this.shown.get( command.object )?.base;
		if ( base && command.type === 'SetPositionCommand' ) command.oldPosition.copy( base.position );
		if ( base && command.type === 'SetRotationCommand' ) command.oldRotation.setFromQuaternion( base.quaternion, command.object.rotation.order );
		return command;

	}

	// --- Keys ----------------------------------------------------------------

	// The recorded motion of these objects as keys, from one time to another:
	// [ { object, position, rotation } ] with lists of { time, value }.
	keys( objects, start, end, fps, { distance = .002, angle = .5 } = {} ) {

		const { take } = this, frames = Math.max( 1, Math.round( ( end - start ) * fps ) );
		const times = Array.from( { length: frames + 1 }, ( _, i ) => i / fps );
		const samples = objects.map( object => ( { object, position: [], rotation: [] } ) );
		this.rest();
		this.keep();
		take.reach( Math.ceil( ( start + frames / fps ) * RIG_STEP_RATE ) );
		for ( const time of times ) {

			if ( take.physics.follows ) this.evaluate( start + time );
			take.show( start + time );
			for ( const { object, position, rotation } of samples ) {

				position.push( object.position.toArray() );
				const turn = object.rotation.toArray().slice( 0, 3 );
				rotation.push( rotation.length ? nearestEuler( turn, rotation.at( - 1 ), object.rotation.order ) : turn );

			}

		}
		for ( const [ object, state ] of this.shown ) {

			state.position.copy( object.position );
			state.quaternion.copy( object.quaternion );

		}
		const reduce = ( values, tolerance ) => reduceSamples( times, values, tolerance ).map( i => ( { time: round( times[ i ] ), value: values[ i ].map( round ), interpolation: 'linear' } ) );
		return samples.map( ( { object, position, rotation } ) => {

			const reach = Math.max( ...[ 0, 1, 2 ].map( i => Math.max( ...position.map( value => value[ i ] ) ) - Math.min( ...position.map( value => value[ i ] ) ) ) );
			return { object, position: reduce( position, Math.max( reach * distance, 1e-5 ) ), rotation: reduce( rotation, angle * Math.PI / 180 ) };

		} );

	}

}
