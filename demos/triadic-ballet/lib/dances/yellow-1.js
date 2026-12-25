// Yellow 1, the Round Skirt, whole: film 0:36 to 2:25. Read from single frames of the television film (about 1968-70), five to
// eight a second. Where she stands comes from the width of the skirt in the frame; where the camera is, from the size of
// the pale wall behind her.
//
//   36     She stands far back while the camera draws away from her.
//   42.4   Up on her toes, and forward in tiny steps.
//   53     She stands before us: arms, bows to both sides, a deep bow.
//   68     Up again. One turn on the spot, then twelve more on a loop across the room: out to our left, back,
//          along the end wall to our right, and home.
//   97.9   She leans to one side and the other.
//   103.2  Near: the arms again, as at 54.
//   110.4  From afar: up, and backwards out of the picture's middle.
//   116.5  The Diver's head comes up before us. It looks to one side and to the other, and Yellow 2 begins.

import { AHEAD, FOV, LOW, RAISED as UP, WIDE } from '../arms.js';

// A camera at a height of 1.55 m: how far forward it stands, how much it looks down and how much to our right (as slopes).
const eye = ( t, z, down, right = 0, more ) => ( { t, from: [ .02, 1.55, z ], to: [ .02 + right * 5, 1.55 - down * 5, z - 5 ], ...more } );
// Arms rounded before her, hands nearly meeting; forearms ahead beside the waist; and low across the skirt.
const RAISED = { ...UP, palm: 75 }; // the palm turned outwards, so that we see the hand from its edge
const ROUND = { ur: 40, us: 52, fr: 88, fs: 112, hr: 90, hs: 128, palm: 0 }, NEAR = { ur: 16, us: 48, fr: 112, fs: 94, hr: 156, hs: 92, palm: 0 }, ACROSS = { ur: 46, us: 78, fr: 68, fs: 114, hr: 84, hs: 116, palm: 0 };

export const YELLOW_1 = {
	id: 'yellow-1', title: 'Yellow 1 · Round Skirt', set: 'corridor', film: [ 35.96, 144.92 ],
	camera: [
		eye( 35.96, - 2.3, .168, 0, { fov: FOV } ),
		eye( 37.24, - 2.08, .162 ), eye( 38.44, - 1.68, .154 ), eye( 39.64, - 1.18, .146 ), eye( 40.84, - .6, .135 ), eye( 42.04, .02, .125 ), eye( 43.24, .72, .116 ), eye( 44.44, 1.42, .109, .006 ),
		eye( 45.64, 2.05, .106, .008 ), eye( 46.84, 2.65, .104, .006 ), eye( 48.04, 3.13, .103, .006 ), eye( 49, 3.35, .103, .006 ), eye( 50, 3.35, .103, .007 ), eye( 53.5, 3.35, .179, .0165 ), eye( 69, 3.35, .18, .0165 ),
		// She is followed on her loop with small turns of the camera.
		eye( 70.5, 3.35, .194, .0165 ), eye( 73.4, 3.42, .19, .021 ), eye( 74.6, 3.68, .176, .02 ), eye( 75.8, 4.21, .167, .017 ), eye( 77, 4.67, .154, .016 ), eye( 78.2, 5.07, .126, .015 ), eye( 79.4, 5.4, .098, .013 ),
		eye( 80.8, 5.58, .091, .008 ), eye( 85.4, 5.56, .093, .006 ), eye( 87.8, 5.46, .097, .005 ), eye( 89, 5.26, .105, .001 ), eye( 90.2, 4.98, .117, - .002 ), eye( 91.4, 4.74, .13, - .002 ), eye( 92.6, 4.48, .142, 0 ),
		eye( 93.8, 4.18, .154, .002 ), eye( 95, 3.92, .16, .008 ), eye( 96.2, 3.74, .161, .011 ), eye( 97.4, 3.53, .162, .012 ), eye( 99.2, 3.38, .177, .018 ), eye( 101, 3.35, .19, .026 ), eye( 103.16, 3.35, .191, .027 ),
		eye( 103.2, 1.38, .1375, .012, { cut: true, fov: FOV } ),
		eye( 110.44, 1.42, .064, .003, { cut: true, fov: FOV } ),
		eye( 112, 1.42, .062, .003 ), eye( 114.8, 1.42, .05, 0 ), eye( 118, 1.42, .05, - .004 ), eye( 120.3, 1.42, .054, - .004 ), eye( 121.2, 1.42, .11, 0 ), eye( 122, 1.42, .155, 0 ), eye( 123, 1.42, .17, 0 ), eye( 144.92, 1.42, .17, 0 )
	],
	parts: {
		rundrock: [
			[ 35.96, { stance: .05, turnout: 24, step: .3, arms: LOW } ],
			{ path: [
				[ 35.96, 0, - 6.07 ], [ 42.3, 0, - 6.07 ], [ 43.24, 0, - 5.76 ], [ 44.44, 0, - 5.28 ], [ 45.64, 0, - 4.66 ], [ 46.84, 0, - 3.86 ], [ 48.04, 0, - 3 ], [ 49.24, 0, - 2.18 ],
				[ 50, 0, - 1.68 ], [ 51.1, .04, - 1.15 ], [ 52.1, .09, - .7 ], [ 52.8, .12, - .42 ], [ 53.2, .12, - .34 ], [ 72.6, .1, - .34 ],
				// The loop.
				[ 73.4, - .12, - .62 ], [ 74.6, - .5, - 1.2 ], [ 75.8, - .8, - 1.46 ], [ 77, - .92, - 1.58 ], [ 78.2, - .92, - 1.84 ], [ 79.4, - .78, - 2.24 ], [ 80.6, - .5, - 2.68 ], [ 81.8, - .06, - 2.94 ], [ 83, .52, - 3.04 ], [ 84.2, 1, - 3.02 ],
				[ 85.4, 1.22, - 2.92 ], [ 86.6, 1.22, - 2.64 ], [ 87.8, .96, - 2.08 ], [ 89, .54, - 1.52 ], [ 90.2, .2, - 1.1 ], [ 91.4, .09, - .76 ], [ 92.6, .07, - .54 ], [ 93.8, .08, - .46 ], [ 95, .12, - .43 ], [ 97.4, .13, - .42 ], [ 98, .13, - .4 ], [ 99.2, .1, - .34 ], [ 110.438, .1, - .34 ]
			] },
			// Up, feet apart, together, and the tiny steps begin.
			[ 42.28, 42.42, { rise: 1, stance: .15, turnout: 34, step: .2, arms: { ...LOW, ur: 40, fr: 58 } } ],
			[ 43.05, 43.4, { stance: .012, turnout: 3, step: .17, lift: .05 } ],
			[ 49.4, 50, { arms: LOW } ],
			[ 52.95, 53.35, { rise: 0, stance: .085, turnout: 40, step: .3 } ],
			// A forearm goes up, then both, then the other; the head goes with it.
			[ 54, 54.45, { R: RAISED, look: - 38 } ],
			[ 55, 55.4, { L: RAISED, look: 0 } ],
			[ 55.42, 55.75, { look: 34 } ],
			[ 56, 56.45, { R: LOW } ],
			[ 56.5, 56.85, { look: - 30 } ],
			[ 57, 57.4, { L: LOW, look: 0 } ],
			[ 57.95, 58.4, { R: RAISED } ],
			[ 58.42, 58.85, { L: RAISED } ],
			[ 58.95, 59.3, { R: LOW } ],
			[ 59.38, 59.72, { L: LOW } ],
			[ 59.93, 60.35, { arms: RAISED } ],
			[ 60.8, 61.25, { arms: LOW } ],
			// To the right side: a bow in profile, skirt and all.
			[ 61.85, 62.45, { turn: - 62, arms: { ...LOW, ur: 40, us: 34, fr: 58, fs: 48, hs: 60 } } ],
			[ 62.5, 63.15, { turn: - 80, bend: 34, plie: .16, nod: - 16, R: { ...AHEAD, fr: 74 }, L: { ...AHEAD, fr: 60, hr: 90 } } ],
			[ 63.35, 63.8, { bend: 0, plie: 0, nod: 0 } ],
			[ 63.8, 64.2, { turn: - 4, arms: { ...LOW, ur: 44, us: 40, fr: 62, fs: 66, hs: 70 } } ],
			// And to the left.
			[ 64.22, 64.7, { turn: 72, L: { ...AHEAD, fr: 74 }, R: { ...AHEAD, fr: 60, hr: 90 } } ],
			[ 64.7, 65.2, { turn: 82, bend: 34, plie: .16, nod: - 16 } ],
			[ 65.4, 65.82, { bend: 0, plie: 0, nod: 0 } ],
			[ 65.82, 66.35, { turn: 0, arms: { ...LOW, ur: 44, us: 40, fr: 62, fs: 66, hs: 70 } } ],
			[ 66.36, 66.62, { arms: LOW } ],
			// The deep bow: the skirt turns its whole face to us.
			[ 66.64, 67.2, { bend: 46, plie: .3, nod: 10, arms: { ur: 58, us: - 10, fr: 76, fs: - 2, hr: 108, hs: 0 } } ],
			[ 67.42, 68, { bend: 0, plie: 0, nod: 0, arms: WIDE } ],
			// Up on the toes with the feet apart, then together.
			[ 67.95, 68.22, { rise: 1, stance: .17, turnout: 34 } ],
			[ 68.5, 69, { stance: .012, turnout: 3, step: .17 } ],
			// Thirteen turns, all to her right. They never run evenly: she lingers when her face or her back is to us.
			{ through: { turn: [
				[ 70.04, 0 ], [ 70.36, - 25 ], [ 70.68, - 75 ], [ 71, - 115 ], [ 71.32, - 147 ], [ 71.64, - 175 ], [ 71.96, - 190 ], [ 72.28, - 230 ], [ 72.6, - 282 ], [ 72.92, - 332 ], [ 73.24, - 356 ],
				...[ [ 73.48, - 25 ], [ 73.8, - 68 ], [ 74.12, - 110 ], [ 74.44, - 150 ], [ 74.76, - 182 ], [ 75.08, - 245 ], [ 75.4, - 325 ], [ 75.72, - 405 ], [ 76.04, - 485 ], [ 76.36, - 540 ], [ 76.68, - 592 ], [ 77, - 672 ], [ 77.32, - 738 ], [ 77.64, - 815 ], [ 77.96, - 877 ], [ 78.28, - 925 ], [ 78.6, - 980 ], [ 78.92, - 1050 ], [ 79.24, - 1112 ], [ 79.56, - 1182 ], [ 79.88, - 1235 ], [ 80.2, - 1270 ], [ 80.52, - 1350 ], [ 80.84, - 1428 ],
					[ 81.16, - 1462 ], [ 81.48, - 1552 ], [ 81.8, - 1608 ], [ 82.12, - 1660 ], [ 82.44, - 1728 ], [ 82.76, - 1798 ], [ 83.08, - 1862 ], [ 83.4, - 1935 ], [ 83.72, - 1985 ], [ 84.04, - 2062 ], [ 84.36, - 2140 ], [ 84.68, - 2184 ], [ 85, - 2275 ], [ 85.32, - 2335 ], [ 85.64, - 2392 ], [ 85.96, - 2475 ], [ 86.28, - 2520 ], [ 86.6, - 2585 ], [ 86.92, - 2662 ], [ 87.24, - 2720 ], [ 87.56, - 2790 ], [ 87.88, - 2862 ], [ 88.2, - 2902 ], [ 88.52, - 2995 ], [ 88.84, - 3050 ],
					[ 89.16, - 3078 ], [ 89.48, - 3150 ], [ 89.8, - 3222 ], [ 90.12, - 3248 ], [ 90.44, - 3312 ], [ 90.76, - 3370 ], [ 91.08, - 3416 ], [ 91.4, - 3447 ], [ 91.72, - 3512 ], [ 92.04, - 3565 ], [ 92.36, - 3598 ], [ 92.68, - 3626 ], [ 93, - 3685 ], [ 93.32, - 3732 ], [ 93.64, - 3768 ], [ 93.96, - 3788 ], [ 94.28, - 3825 ], [ 94.6, - 3877 ], [ 94.92, - 3937 ], [ 95.24, - 3967 ], [ 95.56, - 4020 ], [ 95.88, - 4078 ], [ 96.2, - 4128 ], [ 96.52, - 4160 ], [ 96.84, - 4216 ], [ 97.16, - 4270 ], [ 97.48, - 4302 ], [ 97.8, - 4320 ] ].map( ( [ t, a ] ) => [ t, a - 360 ] )
			] } },
			[ 70.1, 70.7, { bend: - 4 } ],
			// The arms close to a ring and open again, three times.
			[ 73.3, 73.55, { arms: ROUND, stance: .05, step: .2 } ],
			[ 75.2, 75.6, { arms: WIDE, stance: .012, step: .17 } ],
			[ 77.3, 77.56, { arms: ROUND, stance: .05, step: .2 } ],
			[ 79.15, 79.5, { arms: WIDE, stance: .012, step: .17 } ],
			[ 81.36, 81.7, { arms: ROUND, stance: .05, step: .2 } ],
			[ 83.1, 83.45, { arms: WIDE, stance: .012, step: .17 } ],
			[ 97.1, 97.6, { bend: 0 } ],
			[ 97.4, 97.84, { arms: NEAR } ],
			// Down, and over to her right, then to her left.
			[ 97.84, 98.06, { rise: 0, stance: .085, turnout: 40, step: .3 } ],
			[ 97.9, 98.66, { lean: - 16, bend: 9, tilt: 2, plie: .08, R: { ...WIDE, fr: 76 }, L: ACROSS } ],
			[ 98.8, 99.36, { lean: 0, bend: 0, tilt: 0, plie: 0, arms: NEAR } ],
			[ 99.56, 100.46, { lean: 20, bend: 9, tilt: 0, plie: .08, L: { ...WIDE, fr: 76 }, R: ACROSS } ],
			[ 100.6, 101.36, { lean: 0, bend: 0, tilt: 0, plie: 0, arms: NEAR } ],
			[ 101.96, 102.32, { arms: { ...WIDE, ur: 50 } } ],
			// Near, in the same place.
			[ 103.2, { arms: LOW } ],
			[ 103.2, 103.36, { R: RAISED, look: - 34 } ],
			[ 103.92, 104.16, { L: RAISED } ],
			[ 104, 104.32, { look: 34 } ],
			[ 104.88, 105.16, { look: - 32 } ],
			[ 104.96, 105.24, { R: LOW } ],
			[ 105.76, 106, { look: 0 } ],
			[ 105.8, 106.06, { L: LOW } ],
			[ 106.72, 107, { R: RAISED } ],
			[ 107.36, 107.62, { L: RAISED } ],
			[ 107.84, 108.14, { R: LOW } ],
			[ 108.2, 108.5, { L: LOW } ],
			[ 108.76, 109.08, { arms: RAISED } ],
			[ 109.74, 110.04, { arms: LOW } ],
			// From afar: up, feet apart, together, and away from us.
			{ path: [ [ 110.44, .01, - 4.04 ], [ 112, .01, - 4.05 ], [ 113, .01, - 4.24 ], [ 114.2, .01, - 4.44 ], [ 115.4, .01, - 4.76 ], [ 116.6, .01, - 5.14 ], [ 117.8, .02, - 5.54 ], [ 118.6, .03, - 5.7 ], [ 144.92, .03, - 5.7 ] ] },
			[ 110.76, 110.92, { rise: 1, stance: .15, turnout: 34, step: .2, arms: { ...LOW, ur: 40, fr: 58 } } ],
			[ 111.76, 112.1, { stance: .012, turnout: 3, step: .17, lift: .05 } ]
		],
		// His head enters from below. How is not to be seen; we bend his knees. In the film it looks as through a much longer
		// lens than the room behind it, probably two pictures laid over each other. A close view of the costume stands for that.
		taucherNear: { from: 116, moves: [
			[ 116, { plie: 2.35, nod: - 11, stance: .06, step: 5, arms: { ur: 6, fr: 8, hr: 8 } } ],
			{ path: [ [ 116, .02, .635 ], [ 144.92, .02, .635 ] ] },
			{ through: {
				plie: [ [ 116, 2.35 ], [ 116.6, 2.2 ], [ 117.4, 1.97 ], [ 118, 1.81 ], [ 119, 1.61 ], [ 119.8, 1.38 ], [ 120.4, 1.24 ], [ 121.2, 1.15 ], [ 121.8, 1.07 ], [ 122.6, .92 ], [ 123.2, .87 ] ],
				look: [ [ 127.6, 0 ], [ 129, - 3.5 ], [ 130, - 7.5 ], [ 131, - 11.5 ], [ 132, - 15.5 ], [ 133, - 18.5 ], [ 134, - 21.5 ], [ 135, - 24 ], [ 136, - 25 ], [ 137, - 24 ], [ 137.8, - 18 ], [ 139, - 11.5 ], [ 139.8, - 4 ], [ 141, 5.5 ], [ 142, 11 ], [ 143, 17 ], [ 144, 24 ], [ 144.92, 30 ] ]
			} }
		] }
	}
};
