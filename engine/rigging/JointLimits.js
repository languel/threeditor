import { bodyFrame } from './Retarget.js';

const radians = Math.PI / 180;
const wrap = angle => angle - Math.PI * 2 * Math.round( angle / ( Math.PI * 2 ) );
const clamp = ( value, low, high ) => Math.min( high, Math.max( low, value ) );

// The furthest swing in one direction, on an ellipse between the forward and sideways ranges.
function ellipse( x, y, xMax, yMax ) {

	const length = Math.hypot( x, y );
	return ( length > 1e-8 ? length / Math.hypot( x / xMax, y / yMax ) : Math.min( xMax, yMax ) ) * radians;

}

/**
 * How far each joint of a humanoid can turn: `Map( bone => ( localQuaternion ) => localQuaternion )`.
 *
 * Ranges are measured from the figure's own axes, so A-pose and T-pose rigs behave alike. The numbers
 * are generous dancer ranges, not medical ones. Elbows and knees are absent: `BodyPoser` only folds
 * them in their own plane, up to `hinges.get( bone ).max`.
 */
export function humanoidLimits( THREE, parts, frames ) {

	const { Quaternion, Vector3, Euler } = THREE;
	const identity = new Quaternion();
	const body = bodyFrame( THREE, parts, frames );
	const axes = [ [ 1, 0, 0 ], [ 0, 1, 0 ], [ 0, 0, 1 ] ].map( axis => new Vector3( ...axis ).applyQuaternion( body ) );
	const limits = new Map(), hinges = new Map();
	const restOf = bone => new Quaternion().fromArray( bone.userData.armatureBone.quaternion );
	const inBone = ( bone, vector ) => vector.clone().applyQuaternion( frames.get( bone ).quaternion.clone().invert() );
	// Split a turn from rest into where the bone points and its roll about its own length.
	const split = ( undo, q, along ) => {

		const delta = undo.clone().multiply( q ).normalize();
		const direction = along.clone().applyQuaternion( delta );
		const swing = new Quaternion().setFromUnitVectors( along, direction );
		const twist = swing.clone().invert().multiply( delta );
		return { direction, swing, turn: wrap( 2 * Math.atan2( along.dot( new Vector3( twist.x, twist.y, twist.z ) ), twist.w ) ) };

	};
	const cone = ( bone, bendMax, twistMax ) => {

		if ( ! bone ) return;
		const rest = restOf( bone ), undo = rest.clone().invert(), along = new Vector3( 0, 1, 0 );
		limits.set( bone, q => {

			const { swing, turn } = split( undo, q, along );
			const bend = swing.angleTo( identity );
			if ( bend > bendMax * radians ) swing.slerp( identity, 1 - bendMax * radians / bend );
			return rest.clone().multiply( swing ).multiply( new Quaternion().setFromAxisAngle( along, clamp( turn, - twistMax * radians, twistMax * radians ) ) );

		} );

	};
	const toward = ( bone, child ) => inBone( bone, frames.get( child ).head.clone().sub( frames.get( bone ).head ).normalize() );

	const shoulder = ( bone, child, side ) => {

		const rest = restOf( bone ), undo = rest.clone().invert(), along = toward( bone, child );
		const [ lateral, up, front ] = axes.map( ( axis, i ) => inBone( bone, axis ).multiplyScalar( i ? 1 : side ) );
		limits.set( bone, q => {

			const { direction, turn } = split( undo, q, along );
			const x = direction.dot( front ), y = direction.dot( up );
			const max = ellipse( x, y, x >= 0 ? 115 : 38, y >= 0 ? 78 : 100 );
			const bend = lateral.angleTo( direction );
			if ( bend > max ) direction.copy( lateral ).applyQuaternion( new Quaternion().setFromUnitVectors( lateral, direction ).slerp( identity, 1 - max / bend ) );
			// The arm turns inward less and less as it rises overhead.
			const raised = clamp( ( direction.angleTo( up.clone().negate() ) / radians - 95 ) / 60, 0, 1 );
			const inward = 65 - 45 * raised * raised * ( 3 - 2 * raised );
			const allowed = side * clamp( side * turn, - 85 * radians, inward * radians );
			return rest.clone().multiply( new Quaternion().setFromUnitVectors( along, direction ) ).multiply( new Quaternion().setFromAxisAngle( along, allowed ) );

		} );

	};

	const hip = ( bone, child, side ) => {

		const rest = restOf( bone ), undo = rest.clone().invert(), along = toward( bone, child );
		const front = inBone( bone, axes[ 2 ] );
		front.addScaledVector( along, - front.dot( along ) ).normalize();
		const outward = along.clone().cross( front ).normalize();
		if ( outward.dot( inBone( bone, axes[ 0 ] ) ) * side < 0 ) outward.negate();
		limits.set( bone, q => {

			const { direction, swing, turn } = split( undo, q, along );
			const x = direction.dot( front ), y = direction.dot( outward );
			const max = ellipse( x, y, x >= 0 ? 120 : 30, y >= 0 ? 55 : 30 );
			const bend = along.angleTo( direction );
			if ( bend > max ) swing.slerp( identity, 1 - max / bend );
			return rest.clone().multiply( swing ).multiply( new Quaternion().setFromAxisAngle( along, clamp( turn, - 45 * radians, 45 * radians ) ) );

		} );

	};

	const ankle = foot => {

		// Pitch points the toes down, yaw turns them out, roll tips the sole.
		const rest = restOf( foot ), frame = frames.get( foot ).quaternion.clone().invert().multiply( body );
		const basis = rest.clone().multiply( frame ), undo = basis.clone().invert(), unframe = frame.clone().invert();
		limits.set( foot, q => {

			const angles = new Euler().setFromQuaternion( undo.clone().multiply( q ).multiply( frame ), 'YXZ' );
			angles.set( clamp( angles.x, - 35 * radians, 55 * radians ), clamp( angles.y, - 14 * radians, 14 * radians ), clamp( angles.z, - 25 * radians, 25 * radians ) );
			return basis.clone().multiply( new Quaternion().setFromEuler( angles ) ).multiply( unframe );

		} );

	};

	// Elbows fold the forearm forward and knees fold the shin back. The axis is in the upper bone's space.
	const hinge = ( upper, middle, end, front, max ) => {

		const along = frames.get( middle ).head.clone().sub( frames.get( upper ).head ).normalize();
		const fold = axes[ 2 ].clone().multiplyScalar( front );
		fold.addScaledVector( along, - fold.dot( along ) ).normalize();
		hinges.set( middle, { axis: inBone( upper, along.cross( fold ).normalize() ), max: max * radians } );

	};

	for ( const [ key, side ] of [ [ 'l', 1 ], [ 'r', - 1 ] ] ) {

		const { upperArm, forearm, hand, thigh, shin, foot } = parts[ key ];
		shoulder( upperArm, forearm, side );
		hinge( upperArm, forearm, hand, 1, 145 );
		cone( hand, 75, 25 );
		hip( thigh, shin, side );
		hinge( thigh, shin, foot, - 1, 150 );
		ankle( foot );

	}
	cone( parts.head, 60, 70 );
	return { limits, hinges, up: axes[ 1 ] };

}
