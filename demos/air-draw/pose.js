// Body math for the trails mode. Like hand.js: no three.js, no DOM.
//
// MediaPipe Pose gives 33 landmarks. x and y are fractions of the video frame
// (y down); z is depth relative to the hips in roughly the units of x,
// negative towards the camera. `visibility` (0..1) says how sure it is that
// the point is in view.

// Joints you can draw with, by landmark index. "Left" is the dancer's left.
export const JOINTS = {
	nose: 0,
	leftShoulder: 11, rightShoulder: 12,
	leftElbow: 13, rightElbow: 14,
	leftWrist: 15, rightWrist: 16,
	leftIndex: 19, rightIndex: 20,
	leftHip: 23, rightHip: 24,
	leftKnee: 25, rightKnee: 26,
	leftAnkle: 27, rightAnkle: 28,
	leftFoot: 31, rightFoot: 32
};

export const DEFAULT_JOINTS = [ 'nose', 'leftWrist', 'rightWrist', 'leftAnkle', 'rightAnkle' ];

// Bones for drawing the body skeleton (face points left out).
export const POSE_BONES = [
	[ 11, 12 ], [ 11, 23 ], [ 12, 24 ], [ 23, 24 ], // torso
	[ 11, 13 ], [ 13, 15 ], [ 15, 19 ], [ 12, 14 ], [ 14, 16 ], [ 16, 20 ], // arms
	[ 23, 25 ], [ 25, 27 ], [ 27, 31 ], [ 24, 26 ], [ 26, 28 ], [ 28, 32 ], // legs
	[ 0, 11 ], [ 0, 12 ] // head to shoulders
];

// Map a landmark to a world position [x, y, z]: mirrored like a selfie view,
// y up, and MediaPipe's z (in frame-width units) scaled by `depth`.
export function bodyToWorld( point, { aspect = 4 / 3, span = 4, depth = 1 } = {} ) {

	return [ ( .5 - point.x ) * span * aspect, ( .5 - point.y ) * span, - point.z * span * aspect * depth ];

}

// A fake dancer for when there is no video: arms sweep, knees bend, the
// body sways. Every one of the 33 landmarks gets a position.
export function previewPose( seconds ) {

	const t = seconds * 1.4;
	const cx = .5 + .08 * Math.sin( t * .5 ), sway = .03 * Math.sin( t );
	const points = Array.from( { length: 33 }, () => ( { x: cx, y: .5, z: 0, visibility: 1 } ) );
	const set = ( index, x, y, z = 0 ) => Object.assign( points[ index ], { x, y, z } );
	const hipY = .62 + .02 * Math.sin( t * 2 );
	set( 23, cx - .045 + sway, hipY ); set( 24, cx + .045 + sway, hipY );
	set( 11, cx - .07, .4 ); set( 12, cx + .07, .4 );
	set( 0, cx + sway * .5, .3 );
	for ( let i = 1; i <= 10; i ++ ) set( i, cx + sway * .5 + ( i % 2 ? - .01 : .01 ) * ( i > 8 ? 1 : 2 ), .3 - ( i <= 8 ? .01 : - .02 ) );
	for ( const [ side, s ] of [ [ 0, - 1 ], [ 1, 1 ] ] ) {

		const a = t + side * Math.PI; // arms in opposition
		const shoulder = points[ 11 + side ], hip = points[ 23 + side ];
		const elbow = set( 13 + side, shoulder.x + s * ( .07 + .03 * Math.cos( a ) ), shoulder.y + .05 - .1 * Math.sin( a ), .05 * Math.sin( a ) );
		const wrist = set( 15 + side, elbow.x + s * ( .05 + .05 * Math.cos( a * 1.3 ) ), elbow.y - .09 * Math.sin( a + .6 ), .1 * Math.sin( a ) );
		for ( const tip of [ 17, 19, 21 ] ) set( tip + side, wrist.x + s * .02, wrist.y - .02, wrist.z );
		const lift = Math.max( 0, Math.sin( a * .5 ) ) * .06;
		const knee = set( 25 + side, hip.x + s * .01, hip.y + .12 - lift, - lift );
		const ankle = set( 27 + side, knee.x - s * lift * .4, knee.y + .13 - lift * .5, 0 );
		set( 29 + side, ankle.x - s * .01, ankle.y + .01 ); set( 31 + side, ankle.x + s * .02, ankle.y + .02 );

	}
	return points;

}
