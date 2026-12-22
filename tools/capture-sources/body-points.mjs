// A performer made of numbers: MediaPipe's 33 pose landmarks for a set of joint
// angles, for the sample take and tests. Angles are in degrees.
import { Euler, Vector3 } from 'three';

const deg = Math.PI / 180;
export const standing = {
	x: 0, z: 0, yaw: 0, lean: 0, bow: 0, twist: 0, side: 0, look: 0, tilt: 0, nod: 0,
	// out to the side, then forward; first the upper part of the limb, then the lower
	armL: [ 12, 5, 8, 15 ], armR: [ 12, 5, 8, 15 ], legL: [ 4, 0, 1, 0 ], legR: [ 4, 0, 1, 0 ], footL: 0, footR: 0
};
const bones = { torso: .5, neck: .2, shoulder: .18, hip: .1, upperArm: .29, forearm: .26, hand: .09, thigh: .42, shin: .42, foot: .2 };

export function body( change = {} ) {

	const p = { ...standing, ...change }, points = Array.from( { length: 33 }, () => new Vector3() );
	const turn = ( x, y, z ) => new Euler( x * deg, y * deg, z * deg, 'YXZ' );
	const hips = turn( 0, p.yaw, p.lean ), chest = turn( p.bow, p.yaw + p.twist, p.side ), head = turn( p.bow * .5 + p.nod, p.yaw + p.twist * .6 + p.look, p.side * .5 + p.tilt );
	const limb = ( [ out, front ], side, frame ) => new Vector3( 0, - 1, 0 ).applyEuler( new Euler( - front * deg, 0, side * out * deg, 'XYZ' ) ).applyEuler( frame );
	const top = new Vector3( 0, bones.torso, 0 ).applyEuler( chest ), skull = new Vector3( 0, bones.neck, 0 ).applyEuler( head ).add( top );
	const on = ( frame, from, x, y, z ) => new Vector3( x, y, z ).applyEuler( frame ).add( from );
	points[ 0 ] = on( head, skull, 0, - .02, .1 );
	for ( const [ side, n, arm, leg, foot ] of [ [ 1, 0, p.armL, p.legL, p.footL ], [ - 1, 1, p.armR, p.legR, p.footR ] ] ) {

		points[ 7 + n ] = on( head, skull, side * .075, 0, 0 );
		const shoulder = points[ 11 + n ] = on( chest, top, side * bones.shoulder, 0, 0 );
		const elbow = points[ 13 + n ] = limb( arm, side, chest ).multiplyScalar( bones.upperArm ).add( shoulder );
		const reach = limb( arm.slice( 2 ), side, chest );
		const wrist = points[ 15 + n ] = reach.clone().multiplyScalar( bones.forearm ).add( elbow );
		points[ 17 + n ] = reach.clone().multiplyScalar( bones.hand ).add( wrist ).add( new Vector3( 0, - .02, - .02 ) );
		points[ 19 + n ] = reach.clone().multiplyScalar( bones.hand ).add( wrist ).add( new Vector3( 0, .02, .02 ) );
		const hip = points[ 23 + n ] = on( hips, new Vector3(), side * bones.hip, 0, 0 );
		const knee = points[ 25 + n ] = limb( leg, side, hips ).multiplyScalar( bones.thigh ).add( hip );
		const ankle = points[ 27 + n ] = limb( leg.slice( 2 ), side, hips ).multiplyScalar( bones.shin ).add( knee );
		points[ 31 + n ] = new Vector3( side * .05, - .04, bones.foot ).applyEuler( turn( foot, p.yaw + side * 8, 0 ) ).add( ankle );

	}
	return { points, x: p.x, z: p.z };

}

/** What the tracker reports for that body, seen by a camera `distance` metres away. */
export function landmarks( { points, x, z }, { aspect = .75, distance = 3 } = {} ) {

	const metres = ( distance - z ) / .8; // that one image height covers
	return {
		world: points.map( p => ( { x: p.x, y: - p.y, z: - p.z, visibility: 1 } ) ),
		image: points.map( p => ( { x: .5 + ( p.x + x ) / metres / aspect, y: .5 - p.y / metres, z: - p.z / metres / aspect, visibility: 1 } ) ),
		video: { width: 480, height: 480 / aspect }
	};

}

/** Smooth movement through poses at given times: [ [ time, pose ], … ]. */
export function phrase( poses ) {

	const value = ( pose, key, i ) => i === undefined ? pose[ key ] ?? standing[ key ] : ( pose[ key ] ?? standing[ key ] )[ i ];
	const last = poses.length - 1;
	return time => {

		let n = 0;
		while ( n < last - 1 && time > poses[ n + 1 ][ 0 ] ) n ++;
		const near = [ n - 1, n, n + 1, n + 2 ].map( i => poses[ Math.max( 0, Math.min( last, i ) ) ] );
		const [ t0, t1, t2, t3 ] = near.map( ( [ time ] ) => time ), span = t2 - t1, u = Math.max( 0, Math.min( 1, ( time - t1 ) / span ) );
		const mix = ( key, i ) => {

			const [ v0, v1, v2, v3 ] = near.map( ( [ , pose ] ) => value( pose, key, i ) );
			const m1 = t2 > t0 ? ( v2 - v0 ) / ( t2 - t0 ) * span : 0, m2 = t3 > t1 ? ( v3 - v1 ) / ( t3 - t1 ) * span : 0;
			return ( 2 * u ** 3 - 3 * u ** 2 + 1 ) * v1 + ( u ** 3 - 2 * u ** 2 + u ) * m1 + ( 3 * u ** 2 - 2 * u ** 3 ) * v2 + ( u ** 3 - u ** 2 ) * m2;

		};
		return Object.fromEntries( Object.entries( standing ).map( ( [ key, rest ] ) => [ key, Array.isArray( rest ) ? rest.map( ( _, i ) => mix( key, i ) ) : mix( key ) ] ) );

	};

}
