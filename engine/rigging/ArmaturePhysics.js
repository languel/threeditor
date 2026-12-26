import { armatureOf, resetBoneTransform } from './Armature.js';
import { bonePhysicsSettings, physicsJointSettings, physicsWorldSettings, rigidBodySettings, usesArmaturePhysics } from './ArmaturePhysicsConfig.js';
import { withArmaturePose } from './ArmaturePose.js';
import { hasRestriction } from '../scene/ObjectRestrictions.js';

export const RIG_STEP_RATE = 60;

let engine;
export function loadPhysics() {

	if ( typeof __THREEEDITOR_HAS_ARMATURE_PHYSICS__ === 'undefined' || __THREEEDITOR_HAS_ARMATURE_PHYSICS__ ) {

		engine ||= import( './vendor/rapier/rapier.mjs' ).then( async ( { default: rapier } ) => {

			await rapier.init();
			return rapier;

		} ).catch( error => { engine = undefined; throw error; } );
		return engine;

	}

}

// evaluate( time ) puts the scene as its animation has it at a time, for bodies
// that follow it between two frames.
export async function prepareArmaturePhysics( THREE, scene, { evaluate } = {} ) {

	if ( ! usesArmaturePhysics( scene ) ) return;
	const rapier = await loadPhysics();
	if ( rapier ) return new ArmaturePhysics( THREE, rapier, scene, evaluate );

}

export class ArmaturePhysics {

	constructor( THREE, rapier, scene, evaluate ) {

		this.THREE = THREE;
		this.rapier = rapier;
		this.scene = scene;
		this.evaluate = evaluate;
		this.hands = new Map(); // what pulls on bodies: { object, local, target }
		this.joints = new Map();
		this.initial = new Map();
		this.bodies = new Map();
		this.kinematic = new Map();
		this.colliderOwners = new Map();
		this.frame = 0;
		this.position = new THREE.Vector3();
		this.rotation = new THREE.Quaternion();
		this.scale = new THREE.Vector3();
		this.parentRotation = new THREE.Quaternion();
		this.matrix = new THREE.Matrix4();
		try {

			this.initialize();

		} catch ( error ) {

			this.dispose();
			throw error;

		}

	}

	initialize() {

		if ( this.world ) return;
		this.evaluate?.( 0 );
		withArmaturePose( this.THREE, this.scene, () => this.initializePosed() );

	}

	initializePosed() {

		const { rapier, scene, position, rotation, scale } = this;
		const { gravity, ground } = physicsWorldSettings( scene );
		this.world = new rapier.World( { x: 0, y: gravity, z: 0 } );
		this.eventQueue = new rapier.EventQueue( true );
		this.world.timestep = 1 / RIG_STEP_RATE;
		scene.updateMatrixWorld( true );
		if ( ground ) this.world.createCollider( rapier.ColliderDesc.cuboid( 1e4, 50, 1e4 ).setTranslation( 0, - 50, 0 ) );
		const dynamic = [], joints = [];
		scene.traverse( object => {

			if ( hasRestriction( object, 'disabled' ) || ! object.matrixWorld.determinant() ) return;
			const joint = physicsJointSettings( object.userData.physicsJoint );
			if ( joint ) joints.push( [ object, joint ] );
			if ( object.isBone && object.userData.armatureBone && armatureOf( object ) ) {

				const settings = bonePhysicsSettings( object.userData.armaturePhysics );
				if ( ! settings ) return;
				object.matrixWorld.decompose( position, rotation, scale );
				const length = object.userData.armatureBone.length * Math.abs( scale.y );
				const radius = settings.radius * Math.max( Math.abs( scale.x ), Math.abs( scale.z ) );
				if ( ! Number.isFinite( length + radius ) || length < 1e-5 || radius < 1e-5 ) return;

				const descriptor = settings.mode === 'dynamic' ?
					rapier.RigidBodyDesc.dynamic().setGravityScale( settings.gravity ).setLinearDamping( settings.damping )
						.setAngularDamping( settings.damping ).setCcdEnabled( true ) : rapier.RigidBodyDesc.kinematicPositionBased();
				// Every body starts unturned and its shape is turned instead, so that
				// joints measure their angles from the pose at the start.
				const boneFromBody = rotation.clone();
				const body = this.addBody( descriptor, object );
				const center = new this.THREE.Vector3( 0, length / 2, 0 ).applyQuaternion( boneFromBody );
				const capsule = rapier.ColliderDesc.capsule( Math.max( 0, length / 2 - radius ), radius )
					.setTranslation( center.x, center.y, center.z ).setRotation( boneFromBody ).setMass( settings.mass );
				this.addCollider( capsule, body, object );
				this.bodies.set( object, { body, settings, boneFromBody } );
				if ( settings.mode === 'dynamic' ) {

					dynamic.push( object );
					this.captureTransform( object );

				} else this.kinematic.set( object, body );

			} else if ( object.isMesh && ! object.isInstancedMesh ) {

				const settings = rigidBodySettings( object.userData.rigidBody );
				if ( settings ) this.addSceneCollider( object, settings, dynamic );
				else if ( object.userData.armatureCollider?.mode === 'fixed' || object.userData.armatureCollider?.mode === 'kinematic' ) {

					this.addSceneCollider( object, rigidBodySettings( object.userData.armatureCollider ) );

				}

			}

		} );
		this.dynamic = dynamic;
		for ( const bone of dynamic ) if ( bone.isBone ) this.connect( bone );
		for ( const [ object, settings ] of joints ) this.addJoint( object, settings );

	}

	captureTransform( object ) {

		this.initial.set( object, { position: object.position.clone(), rotation: object.quaternion.clone(), scale: object.scale.clone() } );

	}

	addBody( descriptor, object ) {

		const { position, rotation, scale } = this;
		object.matrixWorld.decompose( position, rotation, scale );
		return this.world.createRigidBody( descriptor.setTranslation( position.x, position.y, position.z ) );

	}

	addSceneCollider( object, settings, dynamic ) {

		const { rapier, position, rotation, scale } = this;
		if ( ! settings || ! object.geometry?.attributes.position?.count ) return;
		if ( ! object.geometry.boundingBox ) object.geometry.computeBoundingBox();
		const bounds = object.geometry.boundingBox;
		if ( bounds.isEmpty() ) return;
		object.matrixWorld.decompose( position, rotation, scale );
		const center = bounds.getCenter( new this.THREE.Vector3() ).multiply( scale );
		const half = bounds.getSize( new this.THREE.Vector3() ).multiply( scale ).multiplyScalar( .5 );
		if ( ! Number.isFinite( half.x + half.y + half.z ) ) return;
		const moving = settings.mode === 'dynamic', waits = settings.release > 0;
		const descriptor = moving && ! waits ? rapier.RigidBodyDesc.dynamic().setGravityScale( settings.gravity )
			.setLinearDamping( settings.damping ).setAngularDamping( settings.damping ).setCcdEnabled( true ) :
			settings.mode === 'kinematic' || waits ? rapier.RigidBodyDesc.kinematicPositionBased() : rapier.RigidBodyDesc.fixed();
		if ( waits ) descriptor.setGravityScale( settings.gravity ).setLinearDamping( settings.damping ).setAngularDamping( settings.damping ).setCcdEnabled( true );
		const body = this.addBody( descriptor, object );
		const boneFromBody = rotation.clone();
		const [ x, y, z ] = half.toArray().map( size => Math.max( .005, Math.abs( size ) ) );
		const radius = Math.max( x, z );
		const fitted = this.fittedShape( object, settings, moving );
		const collider = fitted ?? ( settings.shape === 'sphere' ? rapier.ColliderDesc.ball( Math.max( x, y, z ) ) :
			settings.shape === 'capsule' ? rapier.ColliderDesc.capsule( Math.max( 0, y - radius ), radius ) :
				settings.shape === 'cylinder' ? rapier.ColliderDesc.cylinder( y, radius ) : rapier.ColliderDesc.cuboid( x, y, z ) );
		if ( ! fitted ) {

			center.applyQuaternion( boneFromBody );
			collider.setTranslation( center.x, center.y, center.z );

		}
		collider.setRotation( boneFromBody ).setMass( settings.mass )
			.setFriction( settings.friction ).setRestitution( settings.restitution ).setSensor( settings.sensor );
		if ( settings.sensor ) collider.setActiveCollisionTypes( rapier.ActiveCollisionTypes.ALL );
		this.addCollider( collider, body, object );
		this.bodies.set( object, { body, settings, boneFromBody, releaseAt: Math.round( settings.release * RIG_STEP_RATE ) } );
		if ( moving ) {

			dynamic.push( object );
			this.captureTransform( object );
			if ( waits ) this.kinematic.set( object, body );

		} else if ( settings.mode === 'kinematic' ) this.kinematic.set( object, body );

	}

	// A shape made from the mesh itself, or undefined for one fitted to its bounds.
	fittedShape( object, { shape }, moving ) {

		if ( ! [ 'hull', 'parts', 'mesh' ].includes( shape ) ) return;
		const { ColliderDesc } = this.rapier, { attributes: { position }, index } = object.geometry;
		const points = new Float32Array( position.count * 3 );
		for ( let i = 0; i < position.count; i ++ ) {

			points[ i * 3 ] = position.getX( i ) * this.scale.x;
			points[ i * 3 + 1 ] = position.getY( i ) * this.scale.y;
			points[ i * 3 + 2 ] = position.getZ( i ) * this.scale.z;

		}
		if ( shape === 'hull' ) return ColliderDesc.convexHull( points ) ?? undefined;
		const triangles = index ? Uint32Array.from( index.array ) : Uint32Array.from( { length: position.count - position.count % 3 }, ( _, i ) => i );
		if ( triangles.length < 3 ) return;
		// A bare surface has no inside, so moving bodies are cut into solid parts instead.
		return ( shape === 'mesh' && ! moving ? ColliderDesc.trimesh( points, triangles ) : ColliderDesc.convexDecomposition( points, triangles ) ?? ColliderDesc.convexHull( points ) ) ?? undefined;

	}

	addCollider( descriptor, body, object ) {

		const collider = this.world.createCollider( descriptor.setActiveEvents( this.rapier.ActiveEvents.COLLISION_EVENTS ), body );
		this.colliderOwners.set( collider.handle, object );

	}

	// The body that stands for an object in a joint. One without physics still
	// holds what is joined to it, and takes it along.
	anchorOf( object ) {

		if ( ! object ) return this.worldBody ??= this.world.createRigidBody( this.rapier.RigidBodyDesc.fixed() );
		const known = this.bodies.get( object )?.body;
		if ( known ) return known;
		const body = this.addBody( this.rapier.RigidBodyDesc.kinematicPositionBased(), object );
		this.bodies.set( object, { body, settings: { mode: 'anchor' }, boneFromBody: this.rotation.clone() } );
		this.kinematic.set( object, body );
		return body;

	}

	connect( bone ) {

		const { THREE } = this;
		const { settings } = this.bodies.get( bone );
		if ( ! bone.parent || ! bone.parent.isBone && ! settings.anchored ) return;
		const pivot = new THREE.Vector3(), turn = new THREE.Quaternion();
		bone.matrixWorld.decompose( pivot, turn, this.scale );
		const axis = new THREE.Vector3();
		axis[ settings.axis.toLowerCase() ] = 1;
		this.join( { ...settings, type: settings.joint === 'fixed' ? 'weld' : settings.joint, collide: false, motor: 'off' },
			this.anchorOf( bone.parent ), this.bodies.get( bone ).body, pivot, pivot, axis.applyQuaternion( turn ) );

	}

	addJoint( object, settings ) {

		const { THREE, scene } = this;
		const find = uuid => uuid ? scene.getObjectByProperty( 'uuid', uuid ) : null;
		const a = find( settings.a ), b = find( settings.b );
		if ( ! a || a === b || settings.b && ! b ) return;
		const pivot = new THREE.Vector3(), turn = new THREE.Quaternion();
		object.matrixWorld.decompose( pivot, turn, this.scale );
		const reaches = settings.type === 'spring' || settings.type === 'rope';
		const end = reaches ? new THREE.Vector3().fromArray( settings.end ).applyMatrix4( object.matrixWorld ) : pivot;
		const axis = settings.type === 'slider' ? new THREE.Vector3( 1, 0, 0 ) : new THREE.Vector3( 0, 0, 1 );
		const second = this.anchorOf( b ), first = this.anchorOf( a );
		// b comes first, so that a motor turns a against what holds it.
		const joint = this.join( settings, second, first, end, pivot, axis.applyQuaternion( turn ).normalize() );
		if ( ! joint ) return;
		const entry = { handle: joint.handle, first: a, second: b, near: this.toBody( first, pivot ), far: this.toBody( second, end ), applied: '' };
		this.joints.set( object, entry );
		this.world.numSolverIterations = 8;
		this.driveJoint( object, entry );

	}

	toBody( body, point ) {

		const p = body.translation();
		return point.clone().sub( new this.THREE.Vector3( p.x, p.y, p.z ) ); // unturned at the start

	}

	join( settings, first, second, at, pivot, axis ) {

		const { JointData } = this.rapier, near = this.toBody( first, at ), far = this.toBody( second, pivot );
		const still = { x: 0, y: 0, z: 0, w: 1 }, length = settings.length || Math.max( at.distanceTo( pivot ), .001 );
		const definition = settings.type === 'hinge' ? JointData.revoluteWithAxes( near, far, axis, axis ) :
			settings.type === 'slider' ? JointData.prismatic( near, far, axis ) :
				settings.type === 'weld' ? JointData.fixed( near, still, far, still ) :
					settings.type === 'spring' ? JointData.spring( length, settings.stiffness, settings.damping, near, far ) :
						settings.type === 'rope' ? JointData.rope( length, near, far ) : JointData.spherical( near, far );
		const joint = this.world.createImpulseJoint( definition, first, second, true );
		joint.setContactsEnabled( settings.collide );
		if ( settings.limits && ( settings.type === 'hinge' || settings.type === 'slider' ) ) {

			const unit = settings.type === 'hinge' ? Math.PI / 180 : 1;
			joint.setLimits( settings.min * unit, settings.max * unit );

		}
		return joint;

	}

	// Motors are read at every step, so that they can be keyed and driven.
	driveJoint( object, entry ) {

		const settings = physicsJointSettings( object.userData.physicsJoint );
		if ( ! settings || settings.type !== 'hinge' && settings.type !== 'slider' ) return;
		const { motor, speed, position, strength } = settings, key = [ motor, speed, position, strength ].join();
		if ( key === entry.applied ) return;
		const joint = this.world.getImpulseJoint( entry.handle ), unit = settings.type === 'hinge' ? Math.PI / 180 : 1;
		if ( motor === 'off' && ! entry.applied ) return;
		entry.applied = key;
		joint.setMotorMaxForce( motor === 'off' ? 0 : strength );
		if ( motor === 'position' ) joint.configureMotorPosition( position * unit, 1000, 60 );
		else joint.configureMotorVelocity( motor === 'off' ? 0 : speed * unit, motor === 'off' ? 0 : 100 );
		joint.body1().wakeUp();
		joint.body2().wakeUp();

	}

	// Where a joint holds on now, near its first object and far at its second,
	// and how the first has turned since the start.
	jointEnds( object ) {

		const entry = this.joints.get( object );
		if ( ! entry ) return;
		let turn;
		const [ near, far ] = [ [ entry.first, entry.near ], [ entry.second, entry.far ] ].map( ( [ held, point ] ) => {

			if ( ! held ) return point.clone();
			const { boneFromBody } = this.bodies.get( held );
			held.updateWorldMatrix( true, false );
			held.matrixWorld.decompose( this.position, this.rotation, this.scale );
			const turned = this.rotation.clone().multiply( boneFromBody.clone().invert() );
			turn ??= turned;
			return point.clone().applyQuaternion( turned ).add( this.position );

		} );
		return { near, far, turn };

	}

	// read( index, position, rotation ) can show other poses than the present one.
	applyPose( read, frame = this.frame ) {

		if ( ! this.world ) return;
		const { matrix, rotation, parentRotation } = this;
		for ( let i = 0; i < this.dynamic.length; i ++ ) {

			const bone = this.dynamic[ i ];
			const { body, boneFromBody, releaseAt } = this.bodies.get( bone );
			if ( releaseAt > frame ) continue; // still follows its keys
			if ( read ) read( i, bone.position, rotation );
			else {

				const p = body.translation(), q = body.rotation();
				bone.position.set( p.x, p.y, p.z );
				rotation.set( q.x, q.y, q.z, q.w );

			}
			rotation.multiply( boneFromBody );
			if ( bone.parent ) {

				bone.parent.updateWorldMatrix( true, false );
				bone.position.applyMatrix4( matrix.copy( bone.parent.matrixWorld ).invert() );
				bone.parent.getWorldQuaternion( parentRotation ).invert();
				rotation.premultiply( parentRotation );

			}
			bone.quaternion.copy( rotation );
			bone.updateMatrix();

		}

	}

	rewindIfNeeded( seconds ) {

		if ( Math.floor( seconds * RIG_STEP_RATE + 1e-7 ) < this.frame ) this.reset();

	}

	advanceTo( seconds, maxSteps = Infinity ) {

		if ( ! this.world || ! Number.isFinite( seconds ) || seconds < 0 ) return;
		const end = Math.min( Math.floor( seconds * RIG_STEP_RATE + 1e-7 ), this.frame + maxSteps );
		const stepped = this.frame < end;
		while ( this.frame < end ) this.step();
		if ( stepped && this.follows ) this.evaluate?.( seconds );
		this.applyPose();

	}

	// Whether steps read the scene's animation.
	get follows() { return this.kinematic.size > 0 || this.joints.size > 0; }

	step() {

		const { position, rotation, scale, world } = this;
		if ( this.follows ) this.evaluate?.( ( this.frame + 1 ) / RIG_STEP_RATE );
		this.applyPose();
		world.gravity = { x: 0, y: physicsWorldSettings( this.scene ).gravity, z: 0 };
		for ( const [ object, body ] of this.kinematic ) {

			const entry = this.bodies.get( object );
			if ( ! ( entry.releaseAt > 0 ) || this.frame < entry.releaseAt ) continue;
			const velocity = body.linvel(), spin = body.angvel();
			body.setBodyType( this.rapier.RigidBodyType.Dynamic, true );
			body.setLinvel( velocity, true );
			body.setAngvel( spin, true );
			this.kinematic.delete( object );

		}
		if ( this.kinematic.size ) withArmaturePose( this.THREE, this.scene, () => {

			for ( const [ object, body ] of this.kinematic ) {

				object.updateWorldMatrix( true, false );
				object.matrixWorld.decompose( position, rotation, scale );
				body.setNextKinematicTranslation( position );
				body.setNextKinematicRotation( rotation.multiply( this.bodies.get( object ).boneFromBody.clone().invert() ) );

			}

		} );
		for ( const [ object, entry ] of this.joints ) this.driveJoint( object, entry );
		for ( const hand of this.hands.values() ) this.pull( hand );
		world.step( this.eventQueue );
		this.frame ++;
		this.eventQueue.drainCollisionEvents( ( a, b, entered ) => {

			const first = this.colliderOwners.get( a ), second = this.colliderOwners.get( b );
			if ( first && second ) this.onContact?.( first, second, entered );

		} );

	}

	// A hand draws a point of a body to a target, as if on a short, stiff thread.
	pull( { object, local, target } ) {

		const entry = this.bodies.get( object );
		if ( ! entry?.body.isDynamic() ) return;
		const { body } = entry, { THREE } = this, vector = value => new THREE.Vector3( value.x, value.y, value.z );
		const q = body.rotation(), spin = vector( body.angvel() ), gravity = this.world.gravity.y * body.gravityScale();
		const arm = new THREE.Vector3().fromArray( local ).applyQuaternion( new THREE.Quaternion( q.x, q.y, q.z, q.w ) );
		const point = arm.clone().add( vector( body.translation() ) );
		const moves = spin.clone().cross( arm ).add( vector( body.linvel() ) );
		const wanted = new THREE.Vector3().fromArray( target ).sub( point ).multiplyScalar( 15 ).clampLength( 0, 60 );
		const impulse = wanted.sub( moves ).multiplyScalar( .25 );
		impulse.y -= gravity / RIG_STEP_RATE;
		body.setAngvel( spin.multiplyScalar( .96 ), true );
		body.applyImpulseAtPoint( impulse.multiplyScalar( body.mass() ), point, true );

	}

	// A world point as a hand holds it on an object.
	grip( object, point ) {

		const { boneFromBody } = this.bodies.get( object );
		object.updateWorldMatrix( true, false );
		object.matrixWorld.decompose( this.position, this.rotation, this.scale );
		return point.clone().sub( this.position ).applyQuaternion( this.rotation.multiply( boneFromBody.clone().invert() ).invert() ).toArray();

	}

	// Puts a body somewhere else, at rest, from where its object stands now.
	place( object ) {

		const { body, boneFromBody } = this.bodies.get( object ), { position, rotation, scale } = this;
		object.updateWorldMatrix( true, false );
		object.matrixWorld.decompose( position, rotation, scale );
		body.setTranslation( position, true );
		body.setRotation( rotation.multiply( boneFromBody.clone().invert() ), true );
		body.setLinvel( { x: 0, y: 0, z: 0 }, true );
		body.setAngvel( { x: 0, y: 0, z: 0 }, true );

	}

	// The whole state between two steps, to come back to later.
	save() {

		return { frame: this.frame, world: this.world.takeSnapshot(), kinematic: [ ...this.kinematic.keys() ], joints: [ ...this.joints.values() ].map( entry => entry.applied ) };

	}

	restore( state ) {

		this.world.free();
		this.world = this.rapier.World.restoreSnapshot( state.world );
		this.eventQueue.clear();
		this.frame = state.frame;
		for ( const entry of this.bodies.values() ) entry.body = this.world.getRigidBody( entry.body.handle );
		if ( this.worldBody ) this.worldBody = this.world.getRigidBody( this.worldBody.handle );
		this.kinematic = new Map( state.kinematic.map( object => [ object, this.bodies.get( object ).body ] ) );
		[ ...this.joints.values() ].forEach( ( entry, i ) => { entry.applied = state.joints[ i ]; } );

	}

	impulse( bone, impulse ) {

		const entry = this.bodies.get( bone );
		if ( ! this.world || entry?.settings.mode !== 'dynamic' ) return false;
		entry.body.applyImpulse( { x: impulse[ 0 ], y: impulse[ 1 ], z: impulse[ 2 ] }, true );
		return true;

	}

	velocity( bone ) {

		const body = this.bodies.get( bone )?.body;
		if ( ! this.world || ! body ) return [ 0, 0, 0 ];
		const velocity = body.linvel();
		return [ velocity.x, velocity.y, velocity.z ];

	}

	setVelocity( object, velocity ) {

		const entry = this.bodies.get( object );
		if ( ! this.world || entry?.settings.mode !== 'dynamic' ) return false;
		entry.body.setLinvel( { x: velocity[ 0 ], y: velocity[ 1 ], z: velocity[ 2 ] }, true );
		return true;

	}

	resetBone( bone ) {

		const entry = this.bodies.get( bone );
		if ( ! resetBoneTransform( bone ) || ! entry ) return;
		this.place( bone );

	}

	reset() {

		this.dispose();
		this.initialize();

	}

	dispose() {

		if ( ! this.world ) return;
		this.world.free();
		this.world = this.worldBody = null;
		this.joints.clear();
		this.eventQueue?.free();
		this.eventQueue = null;
		for ( const [ bone, transform ] of this.initial ) {

			bone.position.copy( transform.position );
			bone.quaternion.copy( transform.rotation );
			bone.scale.copy( transform.scale );
			bone.updateMatrix();

		}
		this.initial.clear();
		this.bodies.clear();
		this.kinematic.clear();
		this.colliderOwners.clear();
		this.dynamic = [];
		this.frame = 0;

	}

}
