import { RIG_STEP_RATE } from './ArmaturePhysics.js';

const STRIDE = 7; // position and rotation of one body
const KEPT = 64; // saved states, at most

// What a simulation did, step by step. Going back shows the recorded poses, and
// going on from the past starts at the nearest saved state. Hands that pull on
// bodies are part of the recording, so that it can be stepped through again.
export class PhysicsTake {

	constructor( physics ) {

		this.physics = physics;
		this.poses = [];
		this.states = new Map();
		this.pinned = new Set(); // states that stepping again from an earlier one would miss
		this.spacing = 30;
		this.inputs = new Map(); // step -> what hands did on the way to the next one
		this.record();

	}

	// The last recorded step, and its time.
	get last() { return this.poses.length - 1; }

	get duration() { return this.last / RIG_STEP_RATE; }

	record() {

		const { physics } = this, { frame } = physics;
		const pose = new Float32Array( physics.dynamic.length * STRIDE );
		physics.dynamic.forEach( ( object, i ) => {

			const { body } = physics.bodies.get( object ), p = body.translation(), q = body.rotation();
			pose.set( [ p.x, p.y, p.z, q.x, q.y, q.z, q.w ], i * STRIDE );

		} );
		this.poses[ frame ] = pose;
		if ( frame % this.spacing || this.states.has( frame ) ) return;
		this.states.set( frame, physics.save() );
		if ( this.states.size <= KEPT ) return;
		this.spacing *= 2;
		for ( const at of this.states.keys() ) if ( at % this.spacing && ! this.pinned.has( at ) ) this.states.delete( at );

	}

	// Simulates up to a step, for at most budget milliseconds. True once there.
	reach( step, budget = Infinity ) {

		if ( step <= this.last ) return true;
		this.rewind( this.last );
		const start = performance.now();
		while ( this.last < step ) {

			this.step();
			this.record();
			if ( performance.now() - start > budget ) break;

		}
		return this.last >= step;

	}

	step() {

		const { physics } = this, { frame } = physics;
		if ( physics.hands.size && ! this.inputs.has( frame ) ) this.inputs.set( frame, copyHands( physics.hands ) );
		const live = physics.hands, input = this.inputs.get( frame );
		if ( input ) physics.hands = input;
		try {

			physics.step();

		} finally {

			physics.hands = live;

		}

	}

	// Brings the simulation itself to a recorded step.
	rewind( step ) {

		const { physics } = this;
		if ( physics.frame === step ) return;
		if ( physics.frame > step || [ ...this.states.keys() ].some( at => at > physics.frame && at <= step ) ) {

			physics.restore( this.states.get( Math.max( ...[ ...this.states.keys() ].filter( at => at <= step ) ) ) );

		}
		while ( physics.frame < step ) this.step();

	}

	// Everything after a step is about to happen differently.
	cut( step ) {

		step = Math.min( step, this.last );
		this.rewind( step );
		this.poses.length = step + 1;
		for ( const at of this.states.keys() ) if ( at > step ) { this.states.delete( at ); this.pinned.delete( at ); }
		for ( const at of this.inputs.keys() ) if ( at >= step ) this.inputs.delete( at );

	}

	// The state at the last step was changed by hand: keep it as it is now.
	amend() {

		const { physics } = this;
		this.states.set( physics.frame, physics.save() );
		this.pinned.add( physics.frame );
		this.record();

	}

	// Shows the poses at a time, between two steps as a mix of both.
	show( seconds ) {

		const at = Math.min( Math.max( 0, seconds * RIG_STEP_RATE ), this.last );
		const from = Math.floor( at + 1e-6 ), a = this.poses[ from ], b = this.poses[ from + 1 ] ?? a, mix = Math.max( 0, at - from );
		this.physics.applyPose( ( i, position, rotation ) => read( a, b, mix, i, position, rotation ), from );

	}

	// One body at a recorded step, in the world.
	poseOf( object, step, position, rotation ) {

		const { physics } = this, pose = this.poses[ step ];
		read( pose, pose, 0, physics.dynamic.indexOf( object ), position, rotation );
		rotation.multiply( physics.bodies.get( object ).boneFromBody );

	}

	dispose() {

		this.physics.dispose();
		this.poses.length = 0;
		this.states.clear();

	}

}

const copyHands = hands => new Map( [ ...hands ].map( ( [ id, { object, local, target } ] ) => [ id, { object, local: [ ...local ], target: [ ...target ] } ] ) );

function read( a, b, mix, i, position, rotation ) {

	i *= STRIDE;
	const lerp = at => a[ i + at ] + ( b[ i + at ] - a[ i + at ] ) * mix;
	position.set( lerp( 0 ), lerp( 1 ), lerp( 2 ) );
	// The two rotations are a sixtieth of a second apart, so a straight mix will do.
	const sign = a[ i + 3 ] * b[ i + 3 ] + a[ i + 4 ] * b[ i + 4 ] + a[ i + 5 ] * b[ i + 5 ] + a[ i + 6 ] * b[ i + 6 ] < 0 ? - 1 : 1;
	const turn = at => a[ i + at ] * ( 1 - mix ) + sign * b[ i + at ] * mix;
	rotation.set( turn( 3 ), turn( 4 ), turn( 5 ), turn( 6 ) ).normalize();

}
