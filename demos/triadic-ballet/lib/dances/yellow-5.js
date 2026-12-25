// Yellow 5, the padded dancer in many colours and the cage of wire, whole: film 8:26 to 10:00. Read from single frames of the
// television film (about 1968-70). The film plays with the camera: the cage and the man change places and size at each cut.
// Where he is, how high he jumps and how deep he sits in his knees were measured frame by frame against the plain yellow.
//
//   506.3  He stands before the cage, forearms up. A leg and the other arm go out, to one side and to the other.
//   515.2  The arms open. The cuts move him to one side and the other. He turns; he faces us.
//   525.8  The cage has moved to the right; it stands empty; it is at the left; it is far behind him.
//   532.4  Three jumps far off, three nearer, two nearer still, one that fills the picture.
//   541.9  Behind the cage: hands at the hips. A step to one side and to the other; three times he sways from leg to leg.
//   559.4  Arms open, he goes away from us, turning from side to side, then in small leaps with a leg thrown out.
//   575.8  Near: hands at the hips. The same phrase to one side and the other.
//   586.2  The empty cage. He stands before it as at the start.

import { HELD, SPREAD, ELBOWS } from '../arms.js';

const LENS = 920, NEAR = 1241, fov = lens => 2 * Math.atan( 240 / lens ) * 180 / Math.PI;
// A camera that looks down by an angle, straight ahead.
const eye = ( t, from, down, lens = LENS ) => { const d = down * Math.PI / 180; return { t, from, to: [ from[ 0 ], from[ 1 ] - 5 * Math.sin( d ), from[ 2 ] - 5 * Math.cos( d ) ], fov: fov( lens ), cut: true }; };
const FRONT = [ 0, 1.03, 4.4 ];

// The arms: hands at the hips; a palm held out to one side; the way a forearm takes up to get there, before belly, chest and chin.
const HIPS = { ur: 34, us: 10, fr: 34, fs: 118, hr: 30, hs: 124, palm: 0 }, OFFER = { ur: 28, us: 38, fr: 108, fs: 54, hr: 100, hs: 40, palm: 0 };
const BELLY = { ur: 30, us: 44, fr: 66, fs: 138, hr: 74, hs: 150, palm: 0 }, ACROSS = { ur: 60, us: 66, fr: 88, fs: 140, hr: 90, hs: 150, palm: 0 }, CHIN = { ur: 42, us: 46, fr: 128, fs: 84, hr: 138, hs: 80, palm: 0 };
const PALMS = { ur: 28, us: 14, fr: 142, fs: 8, hr: 134, hs: 2, palm: 0 }, LET = { ur: 30, us: 8, fr: 60, fs: 6, hr: 64, hs: 4, palm: 0 }, HIGH = { ur: 74, us: 10, fr: 150, fs: 8, hr: 154, hs: 4, palm: 0 };

// The jumps, every other frame: [ time, how deep the knees bend, how high the feet are ].
const JUMPS = [
	[ [ 532.36, 1.11, 0 ], [ 532.44, 1.20, 0 ], [ 532.52, 1.02, 0 ], [ 532.6, .44, 0 ], [ 532.68, .76, .30 ], [ 532.76, .76, .50 ], [ 532.84, 1.12, .70 ], [ 532.92, 1.38, .81 ], [ 533, 1.25, .76 ], [ 533.08, .98, .62 ], [ 533.16, .72, .39 ], [ 533.24, .67, .17 ], [ 533.32, .67, 0 ], [ 533.4, .89, 0 ], [ 533.48, .53, 0 ], [ 533.56, .58, .18 ], [ 533.64, .58, .38 ], [ 533.72, 1.03, .63 ], [ 533.8, 1.38, .78 ], [ 533.88, 1.03, .68 ], [ 533.96, .98, .58 ], [ 534.04, .76, .38 ], [ 534.12, .81, .18 ], [ 534.2, .71, 0 ], [ 534.28, 1.02, 0 ], [ 534.36, .84, 0 ], [ 534.44, .40, 0 ], [ 534.52, .13, 0 ], [ 534.6, 0, 0 ], [ 534.719, 0, 0 ] ],
	[ [ 534.72, 1.47, 0 ], [ 534.84, 1.13, 0 ], [ 534.92, .42, 0 ], [ 535, .39, .15 ], [ 535.08, .68, .46 ], [ 535.16, 1.36, .78 ], [ 535.24, 1.54, .87 ], [ 535.32, 1.20, .74 ], [ 535.4, .50, .40 ], [ 535.48, .39, .22 ], [ 535.56, .34, 0 ], [ 535.64, 1.02, 0 ], [ 535.72, 1.23, 0 ], [ 535.8, .92, 0 ], [ 535.88, .29, 0 ], [ 535.96, .36, .23 ], [ 536.04, 1.05, .59 ], [ 536.12, 1.65, .85 ], [ 536.2, 1.39, .78 ], [ 536.28, .84, .52 ], [ 536.36, .42, .26 ], [ 536.44, .4, .1 ], [ 536.52, .63, 0 ], [ 536.6, 1.10, 0 ], [ 536.68, 1, 0 ], [ 536.76, .6, 0 ], [ 536.84, .3, 0 ], [ 536.92, 0, 0 ], [ 537, .03, 0 ], [ 537.039, .03, 0 ] ],
	[ [ 537.04, .46, 0 ], [ 537.16, .85, 0 ], [ 537.24, 1.03, 0 ], [ 537.32, .70, 0 ], [ 537.4, 0, 0 ], [ 537.48, 0, .14 ], [ 537.56, .84, .48 ], [ 537.64, 1.50, .68 ], [ 537.72, 1.08, .58 ], [ 537.8, .17, .28 ], [ 537.88, .21, .15 ], [ 537.96, .20, 0 ], [ 538.04, .85, 0 ], [ 538.12, .99, 0 ], [ 538.2, .42, 0 ], [ 538.28, 0, 0 ], [ 538.36, .25, .29 ], [ 538.44, 1.04, .59 ], [ 538.52, 1.48, .72 ], [ 538.6, 1.18, .62 ], [ 538.68, .43, .34 ], [ 538.76, .41, .18 ], [ 538.84, .24, 0 ], [ 538.92, .99, 0 ], [ 539, 1.11, 0 ], [ 539.08, .76, 0 ], [ 539.16, .28, 0 ], [ 539.24, 0, 0 ], [ 539.4, 0, 0 ], [ 539.48, 0, 0 ], [ 539.56, 0, 0 ], [ 539.639, 0, 0 ] ]
].flat();
// The fourth is seen only from the thighs up; the feet follow the one before it.
const LAST = [ [ 539.64, .95, 0 ], [ 539.8, 1.35, 0 ], [ 539.92, 1.35, 0 ], [ 540.04, .7, 0 ], [ 540.14, .05, .08 ], [ 540.28, .75, .5 ], [ 540.44, 1.5, .74 ], [ 540.6, .75, .52 ], [ 540.74, .1, .14 ], [ 540.82, .5, 0 ], [ 540.96, 1, 0 ], [ 541.1, .5, 0 ], [ 541.26, .1, 0 ], [ 541.4, 0, 0 ], [ 541.919, 0, 0 ] ];

// Behind the cage the camera stands high and looks down. d is how far off he is, px where in the picture.
const CAGE = 10.6, far = ( t, d, px ) => [ t, ( px - 316 ) / NEAR * d, CAGE - d ];
const LEG = { tr: 26, ts: 14, kr: 20, point: 34 }, out = side => ( { [ side + 'free' ]: 1, [ side + 'tr' ]: LEG.tr, [ side + 'ts' ]: LEG.ts, [ side + 'kr' ]: LEG.kr, [ side + 'point' ]: LEG.point } );
// One leg thrown to its side and back.
const thrown = ( t0, t1, t2, t3, side ) => [ [ t0, t1, out( side ) ], [ t2, t3, { [ side + 'free' ]: 0 } ] ];
// The leg and the opposite arm go out and come home.
const gesture = ( t, leg ) => { const arm = leg === 'L' ? 'R' : 'L'; return [ [ t, t + .3, { [ arm ]: SPREAD } ], [ t + .06, t + .32, { ...out( leg ), plie: .25 } ], [ t + .42, t + .74, { [ arm ]: HELD } ], [ t + .42, t + .7, { [ leg + 'free' ]: 0, plie: 0 } ] ]; };
// From leg to leg: one arm comes up before him and opens to its side, the other goes back to the hip.
const sway = ( t, arm ) => { const other = arm === 'L' ? 'R' : 'L', s = arm === 'L' ? 1 : - 1; return [ [ t, t + .28, { [ other ]: HIPS } ], [ t, t + .24, { [ arm ]: BELLY, look: - 6 * s } ], [ t + .24, t + .48, { [ arm ]: CHIN } ], [ t + .48, t + .9, { [ arm ]: OFFER, look: 24 * s } ], [ t + 1.15, t + 1.45, { [ arm ]: LET, look: 8 * s } ] ]; };

export const YELLOW_5 = {
	id: 'yellow-5', title: 'Yellow 5 · Turk', film: [ 506.28, 599.72 ],
	set: [ [ 506.28, 'cage' ], [ 525.8, 'cageRight' ], [ 527.44, 'cage' ], [ 529, 'cageLeft' ], [ 530.68, 'cageFar' ], [ 532.36, 'yellow' ], [ 541.92, 'cageBefore' ], [ 575.8, 'yellow' ], [ 586.16, 'cageBefore' ], [ 589.68, 'cage' ] ],
	camera: [
		eye( 506.28, FRONT, .72 ), eye( 525.8, FRONT, .72 ), eye( 527.44, FRONT, .72 ), eye( 529, FRONT, .9 ), eye( 530.68, FRONT, 1.05 ),
		eye( 532.36, [ 0, 1.29, 14.7 ], 2 ), eye( 534.72, [ 0, 1.29, 9.3 ], 2 ), eye( 537.04, [ 0, 1.29, 5 ], 2 ), eye( 539.64, [ .013, 1.18, 4 ], 0, 3480 ),
		eye( 541.92, [ 0, 1.6, CAGE ], 4.33, NEAR ), eye( 575.8, FRONT, .72 ), eye( 586.16, [ 0, 1.6, CAGE ], 4.33, NEAR ), eye( 589.68, FRONT, .72 )
	],
	parts: {
		harlekin: [
			[ 506.28, { stance: .062, turnout: 34, step: .3, lift: .03, arms: HELD, turn: 0, plie: 0, hop: 0, rise: 0, look: 0, tilt: 0, lean: 0, twist: 0, Lfree: 0, Rfree: 0 } ],
			{ path: [ [ 506.28, 0, 0 ], [ 517.679, 0, 0 ], [ 517.68, .43, .04 ], [ 519.279, .43, .04 ], [ 519.28, - .45, .04 ], [ 520.879, - .45, .04 ], [ 520.88, 0, 0 ], [ 523.919, 0, 0 ], [ 523.92, 0, .06 ],
				[ 525.8, .01, .12 ], [ 527.439, .01, .12 ], [ 527.44, 0, - 30 ], [ 528.999, 0, - 30 ], [ 529, .02, .1 ], [ 530.679, .02, .1 ], [ 530.68, - .02, .12 ], [ 532.359, - .02, .12 ],
				[ 532.36, .02, 0 ], [ 534.719, .02, 0 ], [ 534.72, 0, 0 ], [ 535.4, .03, 0 ], [ 536, .06, 0 ], [ 536.6, .12, 0 ], [ 537.039, .06, 0 ], [ 537.04, 0, 0 ], [ 538.3, 0, 0 ], [ 539.639, .03, 0 ], [ 539.64, 0, 0 ], [ 541.919, 0, 0 ],
				// Hands at the hips; a step to one side, a step to the other.
				far( 541.92, 10.6, 326 ), far( 544.1, 10.6, 326 ), far( 544.5, 10.6, 331 ), far( 546.7, 10.6, 333 ), far( 547.2, 10.6, 310 ), far( 547.8, 10.6, 297 ), far( 549.5, 10.55, 296 ), far( 550.1, 10.2, 326 ), far( 550.6, 10.1, 338 ), far( 552.7, 10.1, 341 ),
				// From leg to leg: the feet stay, he goes from one to the other, and comes nearer in between.
				far( 553.1, 10.1, 332 ), far( 553.9, 10.1, 301 ), far( 554.35, 10, 292 ), far( 554.75, 9.4, 299 ), far( 555.3, 9.4, 328 ), far( 556, 9.4, 341 ), far( 556.5, 9.4, 318 ), far( 557.2, 9.35, 296 ), far( 557.55, 9, 292 ), far( 557.9, 8.75, 301 ), far( 558.4, 8.75, 326 ), far( 558.95, 8.75, 338 ), far( 559.25, 8.75, 334 ), far( 559.6, 8.8, 314 ), far( 560.5, 8.8, 311 ),
				// Away from us.
				far( 561, 9.2, 307 ), far( 561.8, 9.8, 311 ), far( 562.2, 10.3, 320 ), far( 562.6, 11, 336 ), far( 563.2, 11.4, 340 ), far( 563.7, 11.8, 328 ), far( 564.2, 12.2, 313 ), far( 564.9, 12.6, 313 ), far( 565.3, 12.8, 325 ), far( 566, 12.9, 340 ), far( 566.8, 13, 338 ), far( 567.7, 13.1, 340 ), far( 568.1, 13.6, 350 ), far( 568.6, 14.6, 360 ), far( 569.1, 15.5, 365 ), far( 569.7, 15.9, 367 ), far( 571.3, 16.2, 366 ), far( 571.6, 16.7, 353 ), far( 572, 17.4, 307 ), far( 572.4, 17.6, 288 ), far( 572.8, 17.7, 270 ), far( 573.4, 17.8, 263 ), far( 573.9, 18.8, 260 ), far( 574.3, 20.2, 258 ), far( 575, 20.4, 285 ), far( 575.799, 20.9, 306 ),
				[ 575.8, - .33, - .29 ], [ 579, - .33, - .29 ], [ 579.65, - .5, 0 ], [ 580.3, - .52, 0 ], [ 580.9, - .34, 0 ], [ 582.1, - .33, 0 ], [ 582.6, - .42, .2 ], [ 584.4, - .42, .2 ], [ 584.9, - .4, .2 ], [ 586.159, - .4, .2 ],
				[ 586.16, 0, - 30 ], [ 589.679, 0, - 30 ], [ 589.68, 0, 0 ], [ 599.72, 0, 0 ] ] },

			// Before the cage: a leg to its side with the arm across from it, then the other; a bend of the knees after each.
			...gesture( 510.96, 'L' ),
			[ 511.76, 511.92, { plie: .24 } ], [ 512.06, 512.24, { plie: 0 } ],
			...gesture( 512.38, 'R' ),
			[ 513.3, 513.44, { plie: .24 } ], [ 513.62, 513.8, { plie: 0 } ],
			// He sinks a little; one forearm falls to the side, then the other; both come up together.
			[ 514.12, 514.3, { plie: .27 } ],
			[ 515.22, 515.57, { R: SPREAD }, 'cubic' ], [ 515.65, 516, { L: SPREAD }, 'cubic' ], [ 516.84, 517.16, { arms: HELD, plie: 0 }, 'cubic' ],
			// The film cuts, and he stands at one side, then at the other, then in the middle again: a trick of the camera, not a step.
			[ 517.68, { turn: - 72, turnout: 16, arms: ELBOWS } ], [ 519.28, { turn: 72 } ], [ 520.88, { turn: 0, turnout: 34, arms: HELD } ],
			// He turns to his right until his back is to us; then the film cuts once more, and he faces us.
			[ 522.52, 523.88, { turn: - 200, step: .22 } ], [ 523.92, { turn: 0, step: .3 } ],
			[ 525.8, { arms: PALMS } ], [ 532.359, { plie: 0, hop: 0, rise: 0 } ],

			// The jumps: knees and toes turned out, feet together.
			[ 532.36, { turnout: 60, stance: .05, arms: PALMS } ],
			{ through: { plie: [ ...JUMPS, ...LAST ].map( ( [ t, plie ] ) => [ t, plie ] ), hop: [ ...JUMPS, ...LAST ].map( ( [ t, , hop ] ) => [ t, hop ] ), rise: [ ...JUMPS, ...LAST ].map( ( [ t, , hop ] ) => [ t, Math.min( 1, hop / .16 ) ] ) } },

			// Behind the cage.
			[ 541.92, { arms: PALMS, turnout: 30, stance: .06, step: .3, lift: .04, plie: 0, hop: 0, rise: 0 } ],
			[ 543.5, 544, { arms: LET } ], [ 544.04, 544.4, { stance: .28, turnout: 28 } ], [ 544, 544.4, { arms: HIPS } ],
			[ 544.1, 544.5, { tilt: - 12 } ], [ 545.5, 545.85, { tilt: 14 } ], [ 546.25, 546.55, { tilt: 0 } ],
			[ 546.6, 546.84, { R: BELLY } ], [ 546.84, 547.04, { R: CHIN } ], [ 547.04, 547.5, { R: OFFER, look: - 38, turn: - 14 } ], [ 546.75, 547.1, { stance: .05 } ],
			[ 549.4, 549.7, { R: LET } ], [ 549.7, 549.98, { R: HIPS } ], [ 549.6, 549.84, { L: BELLY, look: 0, turn: 0 } ], [ 549.84, 550.04, { L: CHIN } ], [ 550.04, 550.5, { L: OFFER, look: 24, turn: 8 } ],
			[ 552.7, 552.95, { L: LET, look: 0, turn: 0 } ],
			[ 552.85, 553.2, { stance: .3, turnout: 26, lift: .03 } ], [ 553.3, { step: 4 } ],
			...sway( 552.95, 'R' ), [ 554.38, { step: .3 } ], [ 554.8, { step: 4 } ], ...sway( 554.4, 'L' ), ...sway( 555.95, 'R' ), [ 557.45, { step: .3 } ], [ 557.95, { step: 4 } ], ...sway( 557.45, 'L' ),
			// Both arms gather before him, go up and open.
			[ 558.9, 559.24, { arms: { ...BELLY, us: 34, fs: 104, hs: 108 }, look: 0, plie: .3 } ], [ 559.28, { step: .26 } ], [ 559.26, 559.55, { stance: .05, plie: 0 } ], [ 559.3, 559.62, { arms: HIGH } ], [ 559.68, 559.95, { arms: PALMS } ],

			// Away from us, from profile to profile, up on the toes and down in the knees; the mask of the face stays with us.
			{ through: {
				turn: [ [ 560.5, 0 ], [ 560.8, - 35 ], [ 561, - 65 ], [ 561.2, - 85 ], [ 561.45, - 86 ], [ 561.6, - 74 ], [ 561.8, - 40 ], [ 562, - 8 ], [ 562.2, 8 ], [ 562.4, 48 ], [ 562.6, 80 ], [ 562.85, 84 ], [ 563, 60 ], [ 563.2, 12 ], [ 563.4, 0 ], [ 563.6, - 20 ], [ 563.8, - 52 ], [ 564, - 80 ], [ 564.3, - 88 ], [ 564.6, - 74 ], [ 564.8, - 36 ], [ 565, - 6 ], [ 565.2, 0 ], [ 565.4, 22 ], [ 565.6, 60 ], [ 565.8, 64 ], [ 566, 14 ], [ 566.2, 0 ], [ 575.799, 0 ] ],
				look: [ [ 560.5, 0 ], [ 561, 26 ], [ 561.2, 42 ], [ 561.45, 42 ], [ 561.8, 18 ], [ 562.1, 0 ], [ 562.4, - 22 ], [ 562.6, - 40 ], [ 562.85, - 42 ], [ 563.2, - 6 ], [ 563.4, 0 ], [ 563.8, 24 ], [ 564, 40 ], [ 564.3, 44 ], [ 564.8, 16 ], [ 565.1, 0 ], [ 565.6, - 30 ], [ 565.8, - 32 ], [ 566.1, 0 ], [ 575.799, 0 ] ],
				plie: [ [ 560.45, 0 ], [ 560.62, .25 ], [ 560.8, 0 ], [ 561.2, 0 ], [ 561.42, .45 ], [ 561.62, .1 ], [ 561.85, 0 ], [ 562.2, .3 ], [ 562.42, 0 ], [ 562.6, .2 ], [ 562.8, .55 ], [ 563, .1 ], [ 563.4, 0 ], [ 563.62, .3 ], [ 563.82, 0 ], [ 564.1, .15 ], [ 564.4, .6 ], [ 564.6, .1 ], [ 564.8, 0 ], [ 565.2, .3 ], [ 565.42, 0 ], [ 565.7, 0 ], [ 566, .5 ], [ 566.2, .1 ], [ 566.6, 0 ], [ 567.2, .2 ], [ 567.4, .55 ], [ 567.62, .95 ], [ 567.84, .4 ], [ 568, .1 ], [ 568.3, .1 ], [ 568.5, .4 ], [ 568.7, 0 ], [ 569.15, .1 ], [ 569.4, .75 ], [ 569.62, 1 ], [ 569.85, .1 ], [ 570.6, 0 ], [ 571, .1 ], [ 571.25, .85 ], [ 571.4, .95 ], [ 571.6, .2 ], [ 571.8, 0 ], [ 572.02, .35 ], [ 572.2, 0 ], [ 572.6, .1 ], [ 572.8, .1 ], [ 573, .3 ], [ 573.25, .9 ], [ 573.42, .95 ], [ 573.64, .2 ], [ 573.85, 0 ], [ 574, .1 ], [ 574.2, .5 ], [ 574.4, .1 ], [ 575.5, 0 ], [ 575.799, 0 ] ],
				hop: [ [ 567.88, 0 ], [ 568, .1 ], [ 568.14, .17 ], [ 568.3, .08 ], [ 568.42, 0 ], [ 568.84, 0 ], [ 568.95, .16 ], [ 569.1, .3 ], [ 569.22, .16 ], [ 569.34, 0 ], [ 571.58, 0 ], [ 571.68, .16 ], [ 571.8, .24 ], [ 571.9, .12 ], [ 572, 0 ], [ 572.58, 0 ], [ 572.7, .16 ], [ 572.82, .26 ], [ 572.92, .12 ], [ 573, 0 ], [ 573.68, 0 ], [ 573.8, .2 ], [ 573.94, .32 ], [ 574.08, .16 ], [ 574.2, 0 ], [ 575.799, 0 ] ],
				rise: [ [ 560.75, 0 ], [ 561, .9 ], [ 561.22, .8 ], [ 561.42, 0 ], [ 561.7, .8 ], [ 562, .8 ], [ 562.2, 0 ], [ 562.45, .9 ], [ 562.6, .5 ], [ 562.8, 0 ], [ 563.05, .8 ], [ 563.45, .8 ], [ 563.64, 0 ], [ 563.9, .9 ], [ 564.12, .7 ], [ 564.4, 0 ], [ 564.7, .8 ], [ 565, .8 ], [ 565.2, 0 ], [ 565.5, .9 ], [ 565.75, .8 ], [ 566, 0 ], [ 567.88, 0 ], [ 568, .8 ], [ 568.3, .7 ], [ 568.44, 0 ], [ 568.85, 0 ], [ 568.95, .8 ], [ 569.22, .8 ], [ 569.36, 0 ], [ 571.58, 0 ], [ 571.7, .8 ], [ 571.9, .8 ], [ 572.02, 0 ], [ 572.6, 0 ], [ 572.7, .8 ], [ 572.9, .8 ], [ 573.02, 0 ], [ 573.7, 0 ], [ 573.8, .8 ], [ 574.06, .8 ], [ 574.2, 0 ], [ 575.799, 0 ] ]
			} },
			[ 566.2, 566.5, { stance: - .02 } ], [ 566.9, 567.1, { stance: .05 } ],
			...thrown( 566.66, 566.86, 567.02, 567.3, 'L' ), ...thrown( 567.96, 568.14, 568.26, 568.44, 'R' ), ...thrown( 568.7, 568.92, 569.06, 569.3, 'L' ),
			[ 569.9, 570.1, { stance: - .02 } ], [ 570.45, 570.65, { stance: .05 } ], ...thrown( 570.45, 570.66, 570.84, 571.1, 'R' ), ...thrown( 571.62, 571.82, 572, 572.12, 'L' ),
			[ 572.3, 572.5, { stance: - .02 } ], [ 572.52, 572.62, { stance: .05 } ], ...thrown( 572.46, 572.66, 572.84, 573.04, 'R' ), ...thrown( 575.02, 575.26, 575.798, 575.799, 'L' ),

			// Near. Hands at the hips, a leg to the side, the head leaning over.
			[ 575.8, { arms: HIPS, stance: .24, turnout: 34, step: .3, lift: .035, plie: .08, lean: - 3, twist: 0, tilt: - 20, look: 6, hop: 0, rise: 0, Lfree: 0 } ],
			[ 577.6, 577.85, { tilt: - 2, look: 0, lean: 0 } ], [ 577.85, 578.15, { tilt: 16, look: - 6 } ], [ 578.45, 578.7, { tilt: 0, look: 0 } ], [ 578.75, 579, { tilt: - 14 } ],
			[ 579, 579.24, { R: BELLY, tilt: 0 } ], [ 579.24, 579.44, { R: CHIN, look: - 10 } ], [ 579.44, 579.8, { R: OFFER, look: - 34, turn: - 16, plie: 0 } ], [ 579.24, 579.7, { stance: .05, turnout: 34 } ],
			[ 580.1, 580.3, { R: LET, look: 0, turn: 0 } ], [ 580.3, 580.55, { R: HIPS } ], [ 580.2, 580.4, { L: BELLY } ], [ 580.4, 580.62, { L: CHIN } ], [ 580.62, 580.95, { L: OFFER, look: 14, turn: 5 } ],
			[ 581.8, 582.05, { L: LET, look: 0, turn: 0 } ], [ 582.05, 582.3, { L: HIPS } ],
			[ 582.1, 582.55, { stance: .28, turnout: 34, plie: .1 } ], [ 582.24, 582.48, { R: BELLY } ], [ 582.48, 582.75, { R: ACROSS, look: 8, twist: 12 } ], [ 583.1, 583.5, { R: CHIN, look: - 6, twist: 2 } ],
			[ 583.5, 583.86, { R: { ...OFFER, us: 58, fs: 72, hs: 66 }, look: - 18, twist: - 6 } ], [ 584, 584.24, { R: { ...LET, ur: 56, fr: 76, hr: 80 }, L: LET, twist: 0 } ], [ 584.34, 584.76, { arms: HIPS } ], [ 584.4, 584.86, { lean: - 9, tilt: - 20, look: 6 } ],

			// As at the start.
			[ 589.68, { arms: HELD, stance: .062, turnout: 34, step: .3, lift: .03, plie: 0, lean: 0, tilt: 0, look: 0, twist: 0, turn: 0 } ],
			...gesture( 593.36, 'L' ),
			[ 594.2, 594.4, { plie: .28 } ], [ 594.5, 594.72, { plie: 0 } ],
			...gesture( 594.96, 'R' ),
			[ 595.74, 595.98, { arms: SPREAD, plie: .3 } ], [ 596.06, 596.4, { arms: HELD, plie: 0 } ]
		]
	}
};
