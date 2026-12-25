// The words the dances share: the lens, and positions of the arms that come back. The values are explained in figure.js.

// The film's lens is not known. We take one of 40 degrees across.
export const FOV = 30.5;

// ----- Arms that come back -----
export const LOW = { ur: 38, us: 4, fr: 51, fs: 6, hr: 84, hs: 10, palm: 0 }; // over the skirt's edge, hands flat
export const WIDE = { ur: 40, us: 6, fr: 62, fs: 8, hr: 112, hs: 6, palm: 0 };
export const RAISED = { ur: 43, us: 12, fr: 123, fs: 12, hr: 184, hs: 10, palm: 0 }; // the forearm stands up, palm out
export const AHEAD = { ur: 44, us: 62, fr: 82, fs: 84, hr: 118, hs: 84, palm: 0 };

// Black 2: straight arms with a ball and a spike. Raised sideways, or ahead along the disk.
export const side = raise => ( { ur: raise, us: 0, fr: raise, fs: 0, hr: raise, hs: 0 } );
// Always a little out from the side, so that the ball passes the thigh.
export const swung = ( raise, way ) => { const r = Math.max( 13, raise ), s = way * Math.acos( Math.min( 1, .17 / Math.sin( r * Math.PI / 180 ) ) ) * 180 / Math.PI; return { ur: r, us: s, fr: r, fs: s, hr: r, hs: s }; };
export const ahead = raise => swung( raise, 1 ), behind = raise => swung( raise, - 1 );

export const HOLD_CYMBALS = { L: { ur: 38, us: 58, fr: 88, fs: 104, hr: 84, hs: 92, palm: 90 }, R: { ur: 34, us: 50, fr: 70, fs: 92, hr: 66, hs: 90, palm: 90 } };
export const CLASH = { L: { ur: 42, us: 66, fr: 86, fs: 116, hr: 84, hs: 92, palm: 90 }, R: { ur: 42, us: 66, fr: 86, fs: 116, hr: 84, hs: 92, palm: 90 } };

// Yellow 3: both forearms out ahead and to the sides, hands flat; or, in profile, the near forearm level and the other one up.
export const FLAT = { ur: 5, us: 8, fr: 63, fs: 66, hr: 84, hs: 54, palm: 0 }, LEVEL = { ur: 13, us: 20, fr: 82, fs: 80, hr: 88, hs: 84, palm: 0 }, OFFERED = { ur: 16, us: 40, fr: 112, fs: 80, hr: 132, hs: 84, palm: 0 };
// Yellow 5: elbows out, forearms up; or an arm let down to the side.
export const HELD = { ur: 30, us: 14, fr: 152, fs: 4, hr: 162, hs: 0, palm: 0 }, SPREAD = { ur: 32, us: 8, fr: 82, fs: 6, hr: 92, hs: 4, palm: 0 }, ELBOWS = { ur: 26, us: - 14, fr: 116, fs: 56, hr: 128, hs: 58, palm: 0 };
// Rose 1: to the side; over the head; and round before the waist.
export const SECOND = { ur: 76, us: 14, fr: 82, fs: 24, hr: 74, hs: 24, palm: 0 }, CROWN = { ur: 146, us: 12, fr: 206, fs: 10, hr: 246, hs: 8, palm: 0 }, BEFORE = { ur: 34, us: 54, fr: 80, fs: 128, hr: 84, hs: 156, palm: 0 }, OPEN = { ur: 38, us: 40, fr: 44, fs: 54, hr: 52, hs: 60, palm: 0 };

// Yellow 4: the arms that carry the great balls, as parts of the height. The hands are inside the balls.
export const BALL_ARM = { height: 1.72, shoulder: .802, shoulders: .087, upper: .15, fore: .15 };
// Both angles of a direction out to the side, up and ahead.
const angles = ( out, up, ahead ) => ( { r: Math.acos( - up / Math.hypot( out, up, ahead ) ) * 180 / Math.PI, s: Math.atan2( ahead, out ) * 180 / Math.PI } );
// Where a ball is: metres out from the middle, above the floor, and ahead. Then where its small balls point: how far round
// to the front (0 out to the side, 90 ahead) and how far up, in degrees. The elbow keeps behind and below.
export function ball( out, high, ahead, round = 0, up = 32 ) {

	const { height: H, shoulder, shoulders, upper, fore } = BALL_ARM, a = upper * H, b = fore * H;
	let x = out - shoulders * H, y = high - shoulder * H, z = ahead, d = Math.hypot( x, y, z );
	const most = ( a + b ) * .995;
	if ( d > most ) { x *= most / d; y *= most / d; z *= most / d; d = most; }
	const along = ( a * a - b * b + d * d ) / ( 2 * d ), aside = Math.sqrt( Math.max( 0, a * a - along * along ) );
	// Behind and below, square to the line from shoulder to ball.
	let [ i, j, k ] = [ .25, - .3, - .9 ];
	const dot = ( i * x + j * y + k * z ) / d / d; i -= dot * x; j -= dot * y; k -= dot * z;
	const n = aside / Math.hypot( i, j, k ), e = [ x / d * along + i * n, y / d * along + j * n, z / d * along + k * n ];
	const u = angles( ...e ), f = angles( x - e[ 0 ], y - e[ 1 ], z - e[ 2 ] );
	return { ur: u.r, us: u.s, fr: f.r, fs: f.s, hr: 90 + up, hs: round, palm: 0 };

}

// Black 3: the arms of the Golden Spheres are folded inside the ball, and the hands come out at its sides.
export const INSIDE = { ur: 54, us: - 78, fr: 92, fs: 54, hr: 90, hs: 0, palm: - 90 };
