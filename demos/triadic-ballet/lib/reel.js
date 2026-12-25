// The highlights: a passage from each of the twelve dances, written down from the television film (about 1968–70) second
// by second. Times are the film's own, so each entry can be laid beside it. How the notation works is in score.js; what the values mean, in
// figure.js. "Left" and "right" in the comments are the dancer's own.
//
// The places on the floor, the camera's height and its distance were worked out from the size of the dancers and the
// lines of the set in the frames, taking a lens of 40 degrees across.

import { SETS } from './sets.js';

const FOV = 30.5;

// ----- Arms that come back -----
const LOW = { ur: 36, us: 4, fr: 52, fs: 6, hr: 84, hs: 10, palm: 0 }; // over the skirt's edge, hands flat
const WIDE = { ur: 56, us: 6, fr: 72, fs: 8, hr: 92, hs: 6, palm: 0 };
const RAISED = { ur: 50, us: 14, fr: 128, fs: 14, hr: 172, hs: 10, palm: 0 }; // the forearm stands up, palm out
const AHEAD = { ur: 44, us: 62, fr: 82, fs: 84, hr: 118, hs: 84, palm: 0 };

// Black 2: straight arms with a ball and a spike. Raised sideways, or ahead along the disk.
const side = raise => ( { ur: raise, us: 0, fr: raise, fs: 0, hr: raise, hs: 0 } );
// Always a little out from the side, so that the ball passes the thigh.
const swung = ( raise, way ) => { const r = Math.max( 13, raise ), s = way * Math.acos( Math.min( 1, .17 / Math.sin( r * Math.PI / 180 ) ) ) * 180 / Math.PI; return { ur: r, us: s, fr: r, fs: s, hr: r, hs: s }; };
const ahead = raise => swung( raise, 1 ), behind = raise => swung( raise, - 1 );

const HOLD_CYMBALS = { L: { ur: 38, us: 58, fr: 88, fs: 104, hr: 84, hs: 92, palm: 90 }, R: { ur: 34, us: 50, fr: 70, fs: 92, hr: 66, hs: 90, palm: 90 } };
const CLASH = { L: { ur: 42, us: 66, fr: 86, fs: 116, hr: 84, hs: 92, palm: 90 }, R: { ur: 42, us: 66, fr: 86, fs: 116, hr: 84, hs: 92, palm: 90 } };

// The spiral walk: where she is when, as angles seen from the middle (0 front, 90 right, 180 back),
// and how near the drawn line, as a part of its distance: she starts well inside it and joins it on the way.
function spiralWalk( times ) {

	const m = SETS.spiral.measure, points = [];
	for ( let i = 0; i < times.length - 1; i ++ ) {

		const [ t0, a0, k0 = 1 ] = times[ i ], [ t1, a1, k1 = 1 ] = times[ i + 1 ], n = Math.ceil( ( t1 - t0 ) / .5 );
		for ( let k = 0; k < n + ( i === times.length - 2 ? 1 : 0 ); k ++ ) {

			const a = a0 + ( a1 - a0 ) * k / n, t = m.turns - ( a + 180 ) / 360, r = m.start * m.growth ** t * ( k0 + ( k1 - k0 ) * k / n );
			points.push( [ t0 + ( t1 - t0 ) * k / n, Math.sin( a * Math.PI / 180 ) * r, Math.cos( a * Math.PI / 180 ) * r ] );

		}

	}
	return points;

}
// A walk of steady steps along a line.
const line = ( from, to, [ x0, z0 ], [ x1, z1 ], n = 4 ) => Array.from( { length: n + 1 }, ( _, i ) => [ from + ( to - from ) * i / n, x0 + ( x1 - x0 ) * i / n, z0 + ( z1 - z0 ) * i / n ] );

// Yellow 3: both hands low and flat; or, in profile, the near forearm level and the other one up.
const FLAT = { ur: 14, us: 6, fr: 36, fs: 8, hr: 78, hs: 6, palm: 0 }, LEVEL = { ur: 13, us: 20, fr: 82, fs: 80, hr: 88, hs: 84, palm: 0 }, OFFERED = { ur: 16, us: 40, fr: 112, fs: 80, hr: 132, hs: 84, palm: 0 };
// Yellow 5: elbows out, forearms up; or an arm let down to the side.
const HELD = { ur: 44, us: 8, fr: 156, fs: 2, hr: 164, hs: 0, palm: 0 }, SPREAD = { ur: 46, us: 4, fr: 82, fs: 6, hr: 92, hs: 4, palm: 0 }, ELBOWS = { ur: 26, us: - 14, fr: 116, fs: 56, hr: 128, hs: 58, palm: 0 };
// Rose 1: to the side; over the head; and round before the waist.
const SECOND = { ur: 76, us: 14, fr: 82, fs: 24, hr: 74, hs: 24, palm: 0 }, CROWN = { ur: 138, us: 10, fr: 206, fs: 6, hr: 238, hs: 6, palm: 0 }, BEFORE = { ur: 34, us: 54, fr: 80, fs: 128, hr: 84, hs: 156, palm: 0 }, OPEN = { ur: 38, us: 40, fr: 44, fs: 54, hr: 52, hs: 60, palm: 0 };

export const REEL = [

	{ id: 'title', title: 'Title', card: [ 'Triadic Ballet', 'after Oskar Schlemmer, 1922' ], colours: [ '#0b0a0c', '#f1ece0' ], length: 3.4 },
	{ id: 'yellow', title: 'Yellow', card: [ 'Yellow' ], colours: [ '#f2c40f', '#191308' ], length: 1.8 },

	{
		id: 'yellow-1', title: 'Yellow 1 · Round Skirt', set: 'corridor', film: [ 50, 68.6 ],
		camera: [
			{ t: 50, from: [ .02, 1.55, 3.35 ], to: [ .02, 1.045, - 1.55 ], fov: FOV },
			{ t: 53.4, from: [ .02, 1.55, 3.35 ], to: [ .02, .888, - .34 ] },
			{ t: 73.2, from: [ .02, 1.55, 3.35 ], to: [ .02, .888, - .34 ] }
		],
		parts: {
			rundrock: [
				[ 50, { rise: 1, stance: .03, turnout: 18, step: .17, lift: .05, arms: LOW } ],
				// Forward on her toes, in tiny steps, until she nearly fills the room.
				{ path: [ [ 50, 0, - 1.6 ], [ 51, 0, - 1.15 ], [ 52, 0, - .7 ], [ 52.7, 0, - .42 ], [ 53.1, 0, - .34 ], [ 73.2, 0, - .34 ] ] },
				[ 52.8, 53.2, { rise: 0, stance: .085, turnout: 40, step: .3 } ],
				// A forearm goes up, then both, then the other; the head goes with it.
				[ 53.55, 54, { R: RAISED, look: - 38 } ],
				[ 54.6, 55, { L: RAISED, look: 0 } ],
				[ 55.2, 55.55, { look: 34 } ],
				[ 55.6, 56.05, { R: LOW } ],
				[ 56.1, 56.5, { look: - 30 } ],
				[ 56.6, 57.05, { L: LOW, look: 0 } ],
				[ 57.55, 58, { R: RAISED } ],
				[ 58.1, 58.5, { L: RAISED } ],
				[ 58.6, 59, { R: LOW } ],
				[ 59.1, 59.5, { L: LOW } ],
				[ 59.55, 60, { arms: RAISED } ],
				[ 60.5, 61, { arms: LOW } ],
				// To the right side: a bow in profile, skirt and all.
				[ 61.55, 62.2, { turn: - 62, arms: { ...LOW, ur: 40, us: 34, fr: 58, fs: 48, hs: 60 } } ],
				[ 62.3, 63, { turn: - 80, bend: 34, plie: .16, nod: - 16, R: { ...AHEAD, fr: 74 }, L: { ...AHEAD, fr: 60, hr: 90 } } ],
				[ 63.1, 63.55, { bend: 0, plie: 0, nod: 0 } ],
				[ 63.55, 64.05, { turn: - 4, arms: { ...LOW, us: 40, fs: 66, hs: 70 } } ],
				// And to the left.
				[ 64.1, 64.6, { turn: 72, L: { ...AHEAD, fr: 74 }, R: { ...AHEAD, fr: 60, hr: 90 } } ],
				[ 64.6, 65.1, { turn: 82, bend: 34, plie: .16, nod: - 16 } ],
				[ 65.15, 65.6, { bend: 0, plie: 0, nod: 0 } ],
				[ 65.6, 66.1, { turn: 0, arms: { ...LOW, us: 40, fs: 66, hs: 70 } } ],
				[ 66.2, 66.6, { arms: LOW } ],
				// The deep bow: the skirt turns its whole face to us.
				[ 66.55, 67.1, { bend: 46, plie: .3, nod: 2, arms: { ur: 74, us: - 16, fr: 86, fs: - 6, hr: 96, hs: 0 } } ],
				[ 67.25, 67.95, { bend: 0, plie: 0, nod: 0, arms: WIDE } ],
				// Up on the toes with the feet apart, then together, and round to her left with small steps.
				[ 67.7, 68, { rise: 1, stance: .17, turnout: 34 } ],
				[ 68.4, 69, { stance: .03, turnout: 16, step: .17 } ],
				[ 69.6, 73.2, { turn: 360 }, 'linear' ]
			]
		}
	},

	{
		id: 'yellow-2', title: 'Yellow 2 · Round Skirt and Diver', set: 'disc', film: [ 145, 164.2 ],
		camera: [
			{ t: 145, from: [ - .33, 1.17, 5.56 ], to: [ - .33, .98, .9 ], fov: FOV },
			{ t: 151, cut: true, from: [ .3, .98, 6.1 ], to: [ 2.15, .98, 1 ], fov: FOV },
			{ t: 152, from: [ .3, .98, 6.1 ], to: [ 2.0, .98, 1 ] },
			{ t: 153.1, from: [ .2, .98, 6.1 ], to: [ 1.15, .98, 1 ] },
			{ t: 154.6, from: [ .05, .98, 6.1 ], to: [ .1, .98, 0 ] },
			{ t: 166, from: [ 0, .98, 6.1 ], to: [ 0, .98, 0 ] }
		],
		parts: {
			taucher: [
				[ 145, { x: - .08, z: .9, stance: .055, step: 9, turnout: 14, turn: 14, twist: 16, look: 6, lift: .02 } ],
				// He wrings himself from side to side over feet that stay where they are, and the cords fly.
				[ 145.7, 147.75, { turn: - 14, twist: - 24, look: - 12 } ],
				[ 148.6, 150.6, { turn: 20, twist: 32, look: 16 } ],
				[ 150.99, { turn: 20 } ],
				[ 151, { x: 0, z: - .22, turn: 0, twist: 0, look: 0, step: .24 } ],
				[ 159.8, 160.8, { turn: 16 } ],
				[ 161, 164, { turn: - 26 } ]
			],
			rundrock: [
				[ 145, { x: 3.6, z: 1.7, turn: - 90, rise: .35, stance: .045, turnout: 10, step: .5, lift: .2, trail: 1, arms: { ...LOW, us: 24, fs: 34 } } ],
				{ path: [ [ 150.6, 2.75, 1.72 ], [ 151.2, 2.42, 1.74 ], [ 152, 1.86, 1.78 ], [ 152.8, 1.22, 1.8 ], [ 153.4, .92, 1.8 ], [ 153.9, .78, 1.8 ], [ 160.2, .78, 1.8 ], [ 160.8, .56, 1.82 ], [ 161.6, .1, 1.86 ], [ 162.6, - .46, 1.9 ], [ 163.6, - .84, 1.9 ], [ 164.6, - 1.1, 1.86 ], [ 165, - 1.14, 1.84 ], [ 166, - 1.14, 1.84 ] ] },
				[ 153.2, 153.95, { turn: 0, arms: WIDE, rise: .8, trail: 0, step: .2, stance: .035 } ],
				[ 154.5, 155, { rise: 0, turnout: 44, bend: 42, lean: - 6, plie: .28, nod: - 4, arms: { ur: 66, us: - 14, fr: 78, fs: - 8, hr: 90, hs: 0 } } ],
				[ 155, 156.6, { lean: 5, bend: 40 } ],
				[ 156.6, 158.2, { lean: - 4, bend: 42 } ],
				[ 158.3, 158.95, { bend: 0, lean: 0, plie: 0, nod: 0 } ],
				// She turns to him, hands before her, and struts past.
				[ 158.8, 159.5, { turn: - 86, turnout: 14, stance: .04, arms: AHEAD, step: .3 } ],
				[ 159.5, 160.2, { step: .5, lift: .26, trail: 1, rise: .3, arms: { ...AHEAD, fr: 92, hr: 138 } } ],
				[ 160.4, 160.9, { arms: { ...AHEAD, ur: 34, fr: 70, hr: 104 }, bend: 6 } ],
				[ 160.9, 161.4, { arms: { ...AHEAD, fr: 92, hr: 138 }, bend: 0 } ],
				[ 161.4, 161.9, { arms: { ...AHEAD, ur: 34, fr: 70, hr: 104 }, bend: 6 } ],
				[ 161.9, 162.4, { arms: { ...AHEAD, fr: 92, hr: 138 }, bend: 0 } ],
				[ 162.4, 162.9, { arms: { ...AHEAD, ur: 34, fr: 70, hr: 104 }, bend: 6 } ],
				[ 162.9, 163.4, { arms: { ...AHEAD, fr: 92, hr: 138 }, bend: 0 } ],
				[ 163.4, 164.2, { arms: { ...LOW, us: 30, fs: 40, hs: 40 } } ],
				// Round with her back to us, until she faces him again.
				[ 164.3, 166, { turn: - 268, trail: 0, step: .2, stance: .035, lift: .04, rise: .5 } ]
			]
		}
	},

	{
		id: 'yellow-3', title: 'Yellow 3 · Cylinder Man and Ball Skirt', set: 'grid', film: [ 277.8, 285.2 ],
		camera: [ { t: 277.8, from: [ 0, 1.43, 3.56 ], to: [ 0, .92, 0 ], fov: FOV } ],
		// One in profile, the other to the front, and every four beats they change over.
		parts: {
			zylinder: [
				[ 277.8, { x: - .73, z: 0, turn: 0, stance: .07, turnout: 26, step: .26, lift: .03, arms: FLAT } ],
				[ 277.86, 278.42, { turn: 82, turnout: 14, R: LEVEL, L: OFFERED }, 'cubic' ],
				[ 279.66, 280.22, { turn: 0, turnout: 26, arms: FLAT }, 'cubic' ],
				[ 281.62, 282.18, { turn: 82, turnout: 14, R: LEVEL, L: OFFERED }, 'cubic' ],
				[ 283.62, 284.18, { turn: 0, turnout: 26, arms: FLAT }, 'cubic' ]
			],
			kugelrock: [
				[ 277.8, { x: .74, z: 0, turn: - 82, stance: .05, turnout: 16, step: .26, lift: .03, L: LEVEL, R: OFFERED } ],
				[ 277.8, 278.34, { turn: 0, turnout: 48, arms: FLAT }, 'cubic' ],
				[ 279.66, 280.22, { turn: - 82, turnout: 16, L: LEVEL, R: OFFERED }, 'cubic' ],
				[ 281.6, 282.16, { turn: 0, turnout: 48, arms: FLAT }, 'cubic' ],
				[ 283.58, 284.14, { turn: - 82, turnout: 16, L: LEVEL, R: OFFERED }, 'cubic' ]
			]
		}
	},

	{
		id: 'yellow-4', title: 'Yellow 4 · Ball Hands', set: 'corner', film: [ 391, 401.4 ],
		camera: [ { t: 391, from: [ - .34, 1.35, 4.36 ], to: [ - .34, .97, .3 ], fov: FOV } ],
		parts: {
			kugelhaende: [
				[ 391, { x: - .34, z: .3, stance: .04, turnout: 16, step: .22, lift: .015, arms: { ur: 36, us: - 6, fr: 132, fs: 0, hr: 112, hs: 0 } } ],
				// Nothing moves but the arms: the balls glide out from the chest and home again.
				[ 391.5, 394.3, { arms: { ur: 80, us: 0, fr: 94, fs: 0, hr: 108, hs: 0 } } ],
				[ 395.1, 398.6, { arms: { ur: 36, us: - 6, fr: 132, fs: 0, hr: 112, hs: 0 } } ],
				// He is in profile at once; the mask still looks at us.
				[ 399.75, 400.45, { turn: - 74, look: 45, R: { ur: 34, us: 12, fr: 104, fs: 16, hr: 104, hs: 10 }, L: { ur: 40, us: 0, fr: 134, fs: 6, hr: 120, hs: 0 } } ]
			]
		}
	},

	{
		id: 'yellow-5', title: 'Yellow 5 · Turk', set: 'cage', film: [ 514.8, 524.6 ],
		camera: [ { t: 514.8, from: [ 0, .95, 4.03 ], to: [ 0, .99, 0 ], fov: FOV } ],
		parts: {
			harlekin: [
				[ 514.8, { x: 0, z: 0, turn: 0, stance: .062, turnout: 34, step: .3, lift: .03, arms: HELD } ],
				// One forearm falls to the side, then the other; both come up together.
				[ 515.05, 515.4, { R: SPREAD, plie: .3 }, 'cubic' ],
				[ 515.5, 515.85, { L: SPREAD }, 'cubic' ],
				[ 516.7, 517.05, { arms: HELD, plie: 0 }, 'cubic' ],
				// The film cuts, and he stands at one side, then at the other, then in the middle again: a trick of the camera, not a step.
				[ 517.56, { x: .43, z: .04, turn: - 72, turnout: 16, arms: ELBOWS } ],
				[ 519.2, { x: - .45, z: .04, turn: 72 } ],
				[ 521.2, { x: 0, z: 0, turn: 0, turnout: 34, arms: HELD } ],
				// Once round on the spot, to his right.
				[ 522.5, 524.1, { turn: - 360, step: .22 } ],
				[ 524.1, 524.3, { step: .3 } ]
			]
		}
	},

	{ id: 'rose', title: 'Rose', card: [ 'Rose' ], colours: [ '#f29fae', '#2a0d14' ], length: 1.8 },

	{
		id: 'rose-1', title: 'Rose 1 · Dancer in White', set: 'hoop', film: [ 620.6, 629.4 ],
		camera: [ { t: 620.6, from: [ 0, 1.5, 7.6 ], to: [ 0, 1.44, 0 ], fov: FOV } ],
		parts: {
			faltenrock: [
				[ 620.6, { rise: 1, stance: .01, turnout: 3, step: .21, lift: .05, arms: SECOND } ],
				{ path: [ [ 620.6, - .07, .06 ], [ 622, - .1, .06 ], [ 622.6, - .29, .08 ], [ 623.1, - .54, .1 ], [ 623.6, - .75, .1 ], [ 624.1, - .82, .1 ], [ 625.1, - .82, .1 ], [ 625.6, - .72, .1 ], [ 626.1, - .36, .1 ], [ 626.6, - .02, .1 ], [ 627.1, .32, .1 ], [ 627.6, .52, .1 ], [ 628.6, .53, .1 ], [ 629, .42, .1 ], [ 629.4, .24, .1 ] ] },
				// The arms sink, a foot goes out along the floor, and one arm passes before her and over her head as she steps out of the hoop.
				[ 621.35, 621.75, { arms: OPEN, Rfree: 1, Rtr: 17, Rts: 30, Rkr: 17, Rpoint: 58 } ],
				[ 621.9, 622.15, { Rfree: 0 } ],
				[ 621.85, 622.4, { R: BEFORE } ],
				[ 622.1, 622.8, { L: BEFORE } ],
				[ 622.45, 623.3, { R: CROWN, tilt: - 7, look: - 14 } ],
				// Back again: a leg to the side, the arms open and change over.
				[ 625, 625.3, { Lfree: 1, Ltr: 14, Lts: 8, Lkr: 34, Lpoint: 62 } ],
				[ 625.3, 625.55, { Ltr: 34, Lkr: 32 } ],
				[ 625.55, 625.75, { Lfree: 0 } ],
				[ 625.15, 625.95, { arms: SECOND, tilt: 0, look: 0 } ],
				[ 625.95, 626.6, { R: OPEN, L: { ur: 118, us: 14, fr: 132, fs: 10, hr: 138, hs: 10 } } ],
				[ 626.5, 627.3, { R: BEFORE, L: CROWN, tilt: 7, look: 14 } ],
				[ 628.6, 628.9, { Rfree: 1, Rtr: 14, Rts: 8, Rkr: 34, Rpoint: 62 } ],
				[ 628.9, 629.2, { Rtr: 34, Rkr: 32 } ],
				[ 628.85, 629.4, { arms: { ...SECOND, ur: 92, fr: 96, hr: 92 }, tilt: 0, look: 0 } ]
			]
		}
	},
	{
		id: 'rose-2', title: 'Rose 2 · Dancer in Green and Man in Green', set: 'cords', film: [ 705.4, 714.2 ],
		camera: [ { t: 705.4, from: [ 0, 1.3, 11.3 ], to: [ 0, 1.23, 0 ], fov: FOV } ],
		parts: {
			gruener: [
				[ 705.4, { x: - .79, z: 0, turn: 84, stance: .064, turnout: 12, step: .3, lift: .03, arms: { ur: 24, us: 14, fr: 66, fs: 72, hr: 76, hs: 80, palm: 0 } } ],
				// He bows a little, she deeply, with a foot before her: the whole fan tips up.
				[ 706.9, 708.1, { bend: 9, nod: 4 } ],
				[ 708.1, 709.4, { bend: 15, nod: 7 } ],
				[ 709.7, 710.9, { bend: 0, nod: 0 } ],
				[ 713, 713.65, { turn: 0, turnout: 30, R: { ur: 26, us: 10, fr: 60, fs: 60, hr: 70, hs: 70 }, L: { ur: 26, us: 0, fr: 40, fs: 20, hr: 44, hs: 30 } } ]
			],
			faecher: [
				[ 705.4, { turn: - 84, stance: .045, turnout: 14, step: .42, lift: .04, arms: { ur: 34, us: 34, fr: 62, fs: 76, hr: 92, hs: 82, palm: 0 } } ],
				{ path: [ [ 705.4, 1.27, .02 ], [ 706, 1.02, .02 ], [ 706.5, .8, .02 ], [ 706.9, .77, .02 ], [ 714.2, .77, .02 ] ] },
				[ 707, 707.35, { Rfree: 1, Rtr: 17, Rts: 84, Rkr: 17, Rpoint: 34 } ],
				[ 707, 708.1, { bend: 26, nod: - 8 } ],
				[ 709.7, 710.9, { bend: 0, nod: 0 } ],
				[ 710.6, 711, { Rfree: 0 } ],
				[ 713, 713.7, { turn: 0, turnout: 30, arms: { ur: 40, us: 22, fr: 60, fs: 36, hr: 86, hs: 38 } } ],
				[ 713.7, 714, { Lfree: 1, Ltr: 16, Lts: 26, Lkr: 14, Lpoint: 50 } ]
			]
		}
	},

	{
		id: 'rose-3', title: 'Rose 3 · Clubs, Ball Dress and Cymbals', set: 'rose', film: [ 956, 969.4 ],
		camera: [ { t: 956, from: [ 0, 1.25, 9.4 ], to: [ 0, 1.45, 0 ], fov: FOV } ],
		parts: {
			keulen: [
				[ 956, { x: - 2.05, z: 0, turn: 84, stance: .065, turnout: 12, step: .5, lift: .07, arms: { ur: 30, us: 52, fr: 84, fs: 96, hr: 88, hs: 90, palm: 80 } } ],
				...[ 956.4, 957.4, 958.4, 959.4, 960.4, 961.4, 962.4 ].flatMap( ( t, i ) => [
					[ t, t + .4, { L: { fr: i % 2 ? 62 : 104, hr: i % 2 ? 70 : 118 }, R: { fr: i % 2 ? 100 : 60, hr: i % 2 ? 112 : 70 }, bend: i % 2 ? 0 : 5 } ]
				] ),
				...frontPhrase( 1 )
			],
			becken: [
				[ 956, { x: 1.62, z: .1, turn: - 84, stance: .065, turnout: 12, step: .5, lift: .07, bend: 9, ...HOLD_CYMBALS, Lfree: 1, Ltr: 34, Lts: - 90, Lkr: 40, Lpoint: 34 } ],
				// He rocks: over the front foot with the other leg behind him, then back, and the plates meet.
				...rock( 956, [ 956.2, 956.7 ], [ 958.3, 958.8 ] ),
				...rock( 960, [ 960.2, 960.7 ], [ 962.1, 962.6 ] ),
				[ 963, 963.4, { Lfree: 0, bend: 0 } ],
				...frontPhrase( - 1 )
			],
			kugelkleid: [
				[ 956, { x: 0, z: - .92, turn: 0, stance: .05, turnout: 30, step: .5, lift: .03, arms: { ur: 40, us: - 14, fr: 32, fs: 20, hr: 60, hs: 30 } } ],
				// Small swings to one side and the other, the free foot touching the floor.
				...Array.from( { length: 17 }, ( _, i ) => 956 + i ).flatMap( ( t, i ) => {

					const s = i % 2 ? 'L' : 'R', o = i % 2 ? 'R' : 'L';
					return [ [ t + .05, t + .45, { [ s + 'free' ]: 1, [ s + 'tr' ]: 20, [ s + 'ts' ]: 28, [ s + 'kr' ]: 15, [ s + 'point' ]: 44, [ o + 'free' ]: 0, turn: i % 2 ? 13 : - 13, lean: i % 2 ? - 3 : 3, tilt: i % 2 ? 5 : - 5 } ],
						[ t + .55, t + .95, { [ s + 'free' ]: 0, turn: 0, lean: 0, tilt: 0 } ] ];

				} ),
				[ 963.4, 964, { arms: { ur: 40, us: 4, fr: 54, fs: 6, hr: 80, hs: 8 } } ]
			]
		}
	},

	{ id: 'black', title: 'Black', card: [ 'Black' ], colours: [ '#0b0a0c', '#f1ece0' ], length: 1.8 },

	{
		id: 'black-1', title: 'Black 1 · Spiral', set: 'spiral', film: [ 1140, 1154 ],
		camera: [
			{ t: 1140, from: [ .5, 1.62, 2.6 ], to: [ .5, 1.3, .17 ], fov: FOV },
			{ t: 1142, from: [ .12, 1.9, 3.5 ], to: [ .1, 1.08, .55 ] },
			{ t: 1143.4, from: [ - .12, 2.12, 3.9 ], to: [ - .12, .92, .3 ] },
			{ t: 1145, from: [ .22, 2.4, 4.6 ], to: [ .08, .66, 0 ] },
			{ t: 1148, from: [ .32, 2.95, 6.1 ], to: [ .12, .48, - .1 ] },
			{ t: 1152, from: [ .36, 3.4, 7.3 ], to: [ .14, .34, - .1 ] },
			{ t: 1157, from: [ .3, 3.9, 8.5 ], to: [ .1, .3, - .2 ] }
		],
		parts: {
			spirale: [
				[ 1140, { rise: 1, stance: .03, turnout: 14, step: .17, lift: .04, nod: 14, arms: { ur: 34, us: 26, fr: 60, fs: 38, hr: 84, hs: 36, palm: 0 } } ],
				{ path: spiralWalk( [ [ 1140, 430, .5 ], [ 1144.5, 292, .56 ], [ 1147, 202, .64 ], [ 1149, 142, .8 ], [ 1151, 86, 1 ], [ 1154, 0 ], [ 1156, - 72 ], [ 1157, - 104 ] ] ) },
				// She turns to her right the whole time, slowly at first.
				[ 1140, 1141.5, { turn: - 84 }, 'bezier' ],
				[ 1141.5, 1143, { turn: - 188 }, 'bezier' ],
				[ 1143, 1145, { turn: - 356 }, 'bezier' ],
				[ 1145, 1148.3, { turn: - 720 }, 'bezier' ],
				[ 1148.3, 1151.3, { turn: - 1080 }, 'bezier' ],
				[ 1151.3, 1154.1, { turn: - 1440 }, 'bezier' ],
				[ 1154.1, 1157, { turn: - 1812 }, 'bezier' ],
				[ 1143, 1146, { nod: 4, arms: { ur: 44, us: 14, fr: 74, fs: 20, hr: 96, hs: 16 } } ],
				[ 1150, 1153, { nod: 8, arms: { ur: 38, us: 22, fr: 64, fs: 32, hr: 88, hs: 28 } } ]
			]
		}
	},

	{
		id: 'black-2a', title: 'Black 2 · Disk Dancers', set: 'void', film: [ 1216.5, 1224.9 ],
		camera: [ { t: 1216.5, from: [ 0, 1.1, 6.35 ], to: [ 0, 1.06, 0 ], fov: FOV } ],
		parts: Object.fromEntries( [ [ 'scheibe1', - 1.1, 0, 1 ], [ 'scheibe2', 1, - .22, - 1 ] ].map( ( [ id, x, z, s ] ) => [ id, [
			[ 1216.5, { x, z, turn: 10 * s, stance: .06, turnout: 30, step: .24, lift: .02, arms: side( 36 ) } ],
			[ 1217.6, 1217.95, { arms: side( 136 ) }, 'cubic' ],
			[ 1220.1, 1220.9, { arms: side( 36 ) }, 'sine' ],
			// A quarter turn towards each other, and the line becomes a disk.
			[ 1223.05, 1223.85, { turn: 90 * s, turnout: 12, arms: { ur: 14, us: 0, fr: 12, fs: 0, hr: 10, hs: 0 } }, 'cubic' ]
		] ] ) )
	},
	{
		id: 'black-2b', title: 'Black 2 · Disk Dancers, passing', set: 'void', film: [ 1229.4, 1240.4 ],
		camera: [ { t: 1229.4, from: [ 0, 1.1, 6 ], to: [ 0, 1.05, 0 ], fov: FOV } ],
		parts: Object.fromEntries( [ [ 'scheibe1', 1, - .34, [ - 1.2, - .62, - .04, .74 ], 'L', 'R' ], [ 'scheibe2', - 1, .5, [ 1.14, .56, .02, - .86 ], 'R', 'L' ] ].map( ( [ id, s, z, xs, far, near ] ) => [ id, [
			[ 1229.4, { turn: 90 * s, stance: .055, turnout: 10, step: .85, lift: .05, plie: .06, arms: { ur: 14, us: 0, fr: 12, fs: 0, hr: 10, hs: 0 } } ],
			{ path: [ [ 1229.4, xs[ 0 ], 0 ], [ 1229.9, xs[ 0 ], 0 ], [ 1231.6, xs[ 0 ] + ( xs[ 1 ] - xs[ 0 ] ) * .5, z * .55 ], [ 1233.1, xs[ 1 ], z ], [ 1236, xs[ 2 ], z ], [ 1239, xs[ 2 ] + ( xs[ 3 ] - xs[ 2 ] ) * .72, z ], [ 1240.4, xs[ 3 ], z ] ] },
			[ 1229.9, 1230.6, { [ far ]: ahead( 84 ), [ near ]: behind( 12 ), plie: .1 } ],
			[ 1230.6, 1231.2, { [ far ]: ahead( 126 ), [ near ]: behind( 32 ) } ],
			[ 1232, 1232.7, { [ far ]: ahead( 80 ), [ near ]: behind( 6 ) } ],
			[ 1232.7, 1233.4, { [ far ]: behind( 18 ), [ near ]: ahead( 70 ) } ],
			[ 1233.5, 1234.2, { [ near ]: ahead( 142 ), [ far ]: behind( 34 ) } ],
			[ 1235, 1235.6, { [ near ]: ahead( 88 ), [ far ]: behind( 14 ) } ],
			[ 1235.6, 1236.2, { [ near ]: ahead( 38 ), [ far ]: ahead( 34 ) } ],
			[ 1236.3, 1237, { [ near ]: ahead( 14 ), [ far ]: ahead( 92 ) } ],
			[ 1237, 1237.6, { [ near ]: behind( 40 ), [ far ]: ahead( 124 ) } ],
			[ 1238, 1238.6, { [ near ]: ahead( 10 ), [ far ]: behind( 16 ) } ],
			[ 1238.6, 1239.3, { [ near ]: ahead( 76 ), [ far ]: behind( 26 ) } ],
			[ 1239.4, 1240.2, { [ near ]: ahead( 120 ), [ far ]: behind( 36 ) } ]
		] ] ) )
	},

	{
		id: 'black-3', title: 'Black 3 · Wire Figure and Golden Spheres', set: 'tiles', film: [ 1486, 1502.4 ],
		camera: [ { t: 1486, from: [ 0, 1.75, 8 ], to: [ 0, 1.1, 2.4 ], fov: FOV } ],
		parts: {
			drahtfigur: [
				[ 1486, { rise: 1, stance: .02, turnout: 14, step: .16, lift: .04, arms: { ur: 62, us: 6, fr: 76, fs: 10, hr: 90, hs: 8, palm: 0 } } ],
				{ path: [ [ 1486, - .12, - .6 ], [ 1488, - .1, - .15 ], [ 1490, - .06, .3 ], [ 1492, - .03, 1.1 ], [ 1494, 0, 3.15 ], [ 1496, 0, 5.1 ], [ 1498, 0, 6.25 ], [ 1500, 0, 6.72 ], [ 1503, 0, 6.76 ] ] },
				[ 1488.2, 1490.3, { turn: 360 } ],
				[ 1491, 1492.6, { turn: 720 } ],
				[ 1493, 1496, { arms: { ur: 50, us: 6, fr: 66, fs: 12, hr: 88, hs: 10 } } ],
				[ 1496.5, 1499, { arms: { ur: 46, us: 10, fr: 70, fs: 16, hr: 92, hs: 10 }, nod: 0 } ],
				[ 1498.6, 1500, { rise: .5, step: .3 } ],
				[ 1500, 1501.4, { nod: 7, bend: 3 } ],
				[ 1501.4, 1503, { nod: 2 } ]
			],
			goldkugel1: [
				[ 1486, { stance: .07, turnout: 24, step: .42, lift: .03, turn: 6 } ],
				{ path: [ [ 1486, - 1.45, - 4 ], [ 1488, - 1.62, - 3.3 ], [ 1492, - 1.72, - 1.7 ], [ 1496, - 1.7, - .7 ], [ 1499.4, - 1.72, - .5 ], [ 1503, - .74, - .5 ] ] },
				[ 1486.6, 1489, { lean: 3 } ], [ 1489, 1492, { lean: - 3 } ], [ 1492, 1495, { lean: 2 } ],
				[ 1498.8, 1500, { turn: 34, look: 0 } ]
			],
			goldkugel2: [
				[ 1486, { stance: .07, turnout: 24, step: .42, lift: .03, turn: - 6 } ],
				{ path: [ [ 1486, 1.06, - 2.4 ], [ 1488, 1.3, - 1.9 ], [ 1492, 1.55, - .5 ], [ 1496, 1.62, .4 ], [ 1499.4, 1.58, .4 ], [ 1503, .86, .1 ] ] },
				[ 1486.6, 1489, { lean: - 3 } ], [ 1489, 1492, { lean: 3 } ], [ 1492, 1495, { lean: - 2 } ],
				[ 1498.8, 1500, { turn: - 36, look: 0 } ]
			]
		}
	},

	{
		id: 'black-4', title: 'Black 4 · The Abstract One', set: 'night', film: [ 1656, 1674 ],
		camera: [
			{ t: 1656, from: [ - .12, 1.12, 4.25 ], to: [ - .12, 1.02, 0 ], fov: FOV },
			{ t: 1670.5, from: [ - .12, 1.12, 4.1 ], to: [ - .12, 1.04, 0 ] },
			{ t: 1674, from: [ - .12, 1.12, 3.7 ], to: [ - .12, 1.04, 0 ] }
		],
		light: [ [ 1672, 1 ], [ 1674, 0 ] ],
		parts: {
			abstrakter: [
				// The white leg is a pointer; the weight stays on the dark one. Only the bell and the club move.
				[ 1656, { x: .12, z: - .1, turn: 0, lean: 3, stance: .06, turnout: 34, step: .5, Rfree: 1, Rtr: 29, Rts: 40, Rkr: 25, Rpoint: 58, tilt: 0, look: 0,
					L: { ur: 74, us: - 4, fr: 142, fs: 0, hr: 202, hs: 0 }, R: { ur: 46, us: 14, fr: 50, fs: 18, hr: 46, hs: 18 } } ],
				[ 1656, 1657.6, { R: { ur: 48, us: 34, fr: 76, fs: 74, hr: 82, hs: 82 } } ],
				[ 1657.6, 1659.4, { R: { fr: 92, fs: 66, hr: 102, hs: 72 } } ],
				[ 1659.4, 1661, { R: { ur: 54, us: 18, fr: 106, fs: 22, hr: 118, hs: 20 } } ],
				[ 1661, 1662.4, { R: { ur: 58, us: 4, fr: 90, fs: 6, hr: 92, hs: 6 } } ],
				[ 1662.4, 1664.4, { R: { ur: 48, us: 10, fr: 56, fs: 12, hr: 52, hs: 12 } } ],
				[ 1665.6, 1667.4, { R: { ur: 34, us: 36, fr: 42, fs: 60, hr: 40, hs: 64 } } ],
				[ 1665.8, 1668, { L: { ur: 58, us: 4, fr: 98, fs: 0, hr: 176, hs: 0 } } ],
				[ 1667.4, 1669.4, { R: { ur: 40, us: 58, fr: 84, fs: 104, hr: 92, hs: 108 } } ],
				[ 1669.8, 1671.4, { R: { ur: 40, us: 44, fr: 70, fs: 74, hr: 70, hs: 78 } } ],
				[ 1671.4, 1673.4, { R: { ur: 54, us: 8, fr: 74, fs: 8, hr: 76, hs: 8 } } ]
			]
		}
	},

	{ id: 'credits', title: 'Credits', length: 6, colours: [ '#0b0a0c', '#f1ece0' ], card: [
		'Triadic Ballet', 'Costumes and idea: Oskar Schlemmer', 'First danced in 1922 by Elsa Hötzel, Albert Burger and Schlemmer', '',
		'Movement after the film by Margarete Hasting,', 'Franz Schömbs and Georg Verden, about 1970', '',
		'Study for a reconstruction · sound: placeholder', 'Figures and stage: threeditor' ] }

];

// Rose 3, from 963: both men turn to us and open their arms; then step to one side and the other, a foot thrown up behind.
// s is 1 for the clubs (at our left) and - 1 for the cymbals.
function frontPhrase( s ) {

	const open = { ur: 58, us: 4, fr: 72, fs: 14, hr: 86, hs: 16, palm: s > 0 ? 60 : 78 }, near = { ur: 44, us: 20, fr: 78, fs: 40, hr: 88, hs: 40 }, far = { ur: 50, us: - 8, fr: 60, fs: 0, hr: 72, hs: 4 };
	const phrase = ( t, dir ) => { // a step across, the free shin up behind, and back to the front

		const free = dir > 0 ? 'R' : 'L', lead = dir > 0 ? 'L' : 'R';
		return [
			[ t, t + .5, { turn: dir * 30, [ lead ]: far, [ free ]: near } ],
			[ t + .6, t + 1.05, { [ free + 'free' ]: 1, [ free + 'tr' ]: 8, [ free + 'ts' ]: - 90, [ free + 'kr' ]: 78, [ free + 'point' ]: 34, plie: .1 } ],
			[ t + 1.15, t + 1.55, { [ free + 'free' ]: 0, plie: 0 } ],
			[ t + 1.7, t + 2.15, { turn: 0, arms: open } ]
		];

	};
	const x = s > 0 ? - 2.05 : 1.62;
	return [
		[ 963.2, 963.8, { turn: 0, arms: open, bend: 0 } ],
		{ path: [ [ 963.2, x, s > 0 ? 0 : .1 ], [ 965.2, x, .05 ], [ 966, x - .16, .05 ], [ 967.4, x - .16, .05 ], [ 969.4, x - .1, .05 ], [ 970.2, x + .12, .05 ], [ 971.4, x + .12, .05 ], [ 973.2, x + .04, .05 ] ] },
		...phrase( 965.4, - 1 ), ...phrase( 969.4, 1 ),
		[ 971.9, 972.6, { arms: { ur: 48, us: 20, fr: 104, fs: 30, hr: 128, hs: 30, palm: s > 0 ? 60 : 78 } } ]
	];

}
function rock( start, back, forth ) {

	return [
		[ ...back, { Lfree: 0, bend: - 5, plie: .06, ...CLASH } ],
		[ ...forth, { Lfree: 1, Ltr: 34, Lts: - 90, Lkr: 40, Lpoint: 34, bend: 9, plie: 0, ...HOLD_CYMBALS } ]
	];

}
