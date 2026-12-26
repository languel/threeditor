export const bonePhysicsModes = [ 'kinematic', 'dynamic' ];
export const boneJointTypes = [ 'ball', 'hinge', 'fixed' ];
export const jointAxes = [ 'X', 'Y', 'Z' ];
export const rigidBodyModes = [ 'fixed', 'kinematic', 'dynamic' ];
export const rigidBodyShapes = [ 'box', 'sphere', 'capsule', 'cylinder', 'hull', 'parts', 'mesh' ];
export const physicsJointTypes = [ 'hinge', 'weld', 'ball', 'slider', 'spring', 'rope' ];
export const jointMotors = [ 'off', 'speed', 'position' ];

const within = ( value, min, max ) => Number.isFinite( value ) && value >= min && value <= max;

// The scene's own physics settings, in its userData.physicsWorld. The ground is
// an endless floor at height 0.
export function physicsWorldSettings( scene ) {

	const { gravity = - 9.81, ground = false } = scene?.userData?.physicsWorld ?? {};
	return { gravity: within( gravity, - 1000, 1000 ) ? gravity : - 9.81, ground: ground === true };

}

// A joint is an object of its own that holds a to b, or to the world when b is
// empty. Where it stands is the pivot: a hinge turns around its Z axis and a
// slider runs along its X axis. Springs and ropes reach from there to end, a
// point in the joint's own space. Angles are in degrees.
export function physicsJointSettings( value ) {

	if ( ! value || ! physicsJointTypes.includes( value.type ) ) return null;
	const { type, a = '', b = '', end = [ 0, 0, 0 ], collide = false, limits = false, min = type === 'slider' ? - 1 : - 90, max = type === 'slider' ? 1 : 90,
		motor = 'off', speed = type === 'slider' ? 1 : 180, position = 0, strength = 100, stiffness = 50, damping = 1, length = 0 } = value;
	if ( ! Array.isArray( end ) || end.length !== 3 || ! end.every( Number.isFinite ) || ! jointMotors.includes( motor ) ||
		! [ min, max, speed, position ].every( Number.isFinite ) || min > max ||
		! [ strength, stiffness, damping, length ].every( value => within( value, 0, 1e6 ) ) ) return null;
	return { type, a, b, end, collide: collide === true, limits: limits === true, min, max, motor, speed, position, strength, stiffness, damping, length };

}

export function rigidBodySettings( value ) {

	if ( ! value || ! rigidBodyModes.includes( value.mode ) ) return null;
	const { mode, shape = 'box', mass = 1, damping = .1, gravity = 1, friction = .5, restitution = 0, sensor = false, release = 0 } = value;
	if ( ! rigidBodyShapes.includes( shape ) || ! [ mass, damping, gravity, friction, restitution ].every( Number.isFinite ) ||
		mass < .01 || mass > 1e4 || damping < 0 || damping > 100 || gravity < -10 || gravity > 10 ||
		friction < 0 || friction > 4 || restitution < 0 || restitution > 1 || ! within( release, 0, 1e6 ) ) return null;
	return { mode, shape, mass, damping, gravity, friction, restitution, sensor: sensor === true, release: mode === 'dynamic' ? release : 0 };

}

export function bonePhysicsSettings( value ) {

	if ( ! value || ! bonePhysicsModes.includes( value.mode ) ) return null;
	const { mode, radius = .1, mass = 1, damping = .1, gravity = 1,
		joint = 'ball', axis = 'Z', limits = false, min = - 90, max = 90, anchored = false } = value;
	if ( ! [ radius, mass, damping, gravity, min, max ].every( Number.isFinite ) ||
		radius < .005 || radius > 100 || mass < .01 || mass > 1e4 || damping < 0 || damping > 100 ||
		gravity < - 10 || gravity > 10 || min < - 180 || max > 180 || min > max ||
		! boneJointTypes.includes( joint ) || ! jointAxes.includes( axis ) ) return null;
	return { mode, radius, mass, damping, gravity, joint, axis, limits: limits === true, min, max, anchored: anchored === true };

}

export function usesArmaturePhysics( root ) {

	const pending = [ root ];
	for ( let object = pending.pop(); object; object = pending.pop() ) {

		if ( object.userData?.threeditor?.disabled ) continue;
		if ( ( object.isBone || object.type === 'Bone' ) && object.userData?.armatureBone && bonePhysicsSettings( object.userData.armaturePhysics ) ) return true;
		if ( rigidBodySettings( object.userData?.rigidBody ) ) return true;
		for ( const child of object.children || [] ) pending.push( child );

	}
	return false;

}
