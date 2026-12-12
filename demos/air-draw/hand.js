// Hand math for the pinch-drawing demo. Plain functions with no three.js and
// no DOM, so they run in the browser, in Node tests and in editor scripts.
//
// MediaPipe Hand gives 21 landmarks per hand. x and y are fractions of the
// video frame (0..1, y pointing down). z is depth relative to the wrist, in
// roughly the same units as x; negative values are closer to the camera.
//
//          8   12  16  20        tips
//          7   11  15  19
//      4   6   10  14  18
//      3   5 - 9 - 13- 17        knuckles
//       2          |
//        1         |
//           0                     wrist

export const THUMB_TIP = 4, INDEX_TIP = 8, WRIST = 0, MIDDLE_KNUCKLE = 9;

// Bones as pairs of landmark indices, for drawing a skeleton.
const CHAINS = [ [ 0, 1, 2, 3, 4 ], [ 0, 5, 6, 7, 8 ], [ 5, 9, 10, 11, 12 ], [ 9, 13, 14, 15, 16 ], [ 13, 17, 18, 19, 20 ], [ 0, 17 ] ];
export const BONES = CHAINS.flatMap( chain => chain.slice( 1 ).map( ( to, i ) => [ chain[ i ], to ] ) );

// Distance between two landmarks in frame units. `aspect` (width / height)
// makes a horizontal and a vertical step of the same length count the same.
export function distance( a, b, aspect = 1 ) {

	return Math.hypot( ( a.x - b.x ) * aspect, a.y - b.y );

}

// How big the hand looks: wrist to the middle finger's knuckle. A hand near
// the camera looks bigger, so this doubles as a depth cue.
export function handSize( points, aspect = 1 ) {

	return distance( points[ WRIST ], points[ MIDDLE_KNUCKLE ], aspect );

}

// Thumb-to-index distance divided by hand size. Dividing makes the number the
// same whether the hand is near the camera or far away: about 1 when the
// fingers are spread and under 0.25 when they touch.
export function pinchRatio( points, aspect = 1 ) {

	return distance( points[ THUMB_TIP ], points[ INDEX_TIP ], aspect ) / Math.max( handSize( points, aspect ), 1e-6 );

}

// The point between thumb tip and index tip: where the pen is.
export function pinchPoint( points ) {

	const a = points[ THUMB_TIP ], b = points[ INDEX_TIP ];
	return { x: ( a.x + b.x ) / 2, y: ( a.y + b.y ) / 2, z: ( a.z + b.z ) / 2 };

}

// A pinch switch with two thresholds (hysteresis). It closes below `close`
// and opens above `open`, so a ratio hovering near one value can't flicker
// the pen on and off.
export class PinchDetector {

	constructor( { close = .25, open = .4 } = {} ) {

		this.close = close;
		this.open = open;
		this.pinched = false;

	}

	update( ratio ) {

		if ( ! this.pinched && ratio < this.close ) this.pinched = true;
		else if ( this.pinched && ratio > this.open ) this.pinched = false;
		return this.pinched;

	}

}

// Map a landmark to a world position [x, y, z].
// - x is mirrored, so moving your hand right moves the pen right on screen.
// - `span` is how many world units the frame's height covers.
// - depth comes from hand size: `near` is the size that maps to z = +depth
//   (towards the viewer), `far` the size that maps to z = -depth.
export function toWorld( point, size, { aspect = 4 / 3, span = 4, near = .3, far = .12, depth = 2.5 } = {} ) {

	const t = Math.min( 1, Math.max( 0, ( size - far ) / ( near - far ) ) );
	const z = ( t * 2 - 1 ) * depth;
	return [ ( .5 - point.x ) * span * aspect, ( .5 - point.y ) * span, z - point.z * span ];

}

// Smooth a jittery value: move part of the way towards each new sample.
// amount 0 freezes, 1 follows exactly.
export function smooth( previous, next, amount = .45 ) {

	if ( ! previous ) return next.slice();
	return previous.map( ( value, i ) => value + ( next[ i ] - value ) * amount );

}

// A fake hand for when there is no camera: it traces a figure eight and
// pinches for most of the loop, so the demo draws on its own.
const OPEN_HAND = [
	[ 0, .2 ], [ -.05, .15 ], [ -.09, .09 ], [ -.11, .03 ], [ -.12, -.02 ],
	[ -.04, 0 ], [ -.05, -.07 ], [ -.055, -.12 ], [ -.06, -.16 ],
	[ 0, -.01 ], [ 0, -.09 ], [ 0, -.14 ], [ 0, -.18 ],
	[ .04, 0 ], [ .045, -.07 ], [ .05, -.11 ], [ .05, -.15 ],
	[ .075, .03 ], [ .085, -.02 ], [ .09, -.06 ], [ .095, -.09 ]
];

export function previewHand( seconds ) {

	const t = seconds * .8;
	const cx = .5 + .22 * Math.sin( t ), cy = .48 + .16 * Math.sin( t * 2 );
	const scale = 1 + .3 * Math.sin( t * .7 ); // breathe towards and away from the camera
	const closed = Math.sin( t * .5 ) > - .45 ? 1 : 0; // pinch about two thirds of the time
	const points = OPEN_HAND.map( ( [ x, y ] ) => ( { x: cx + x * scale * .75, y: cy + y * scale, z: 0 } ) );
	const mid = pinchPoint( points );
	for ( const [ index, amount ] of [ [ 4, 1 ], [ 8, 1 ], [ 3, .5 ], [ 7, .5 ] ] ) {

		const p = points[ index ], k = closed * amount * .97;
		p.x += ( mid.x - p.x ) * k;
		p.y += ( mid.y - p.y ) * k;

	}
	return points;

}
