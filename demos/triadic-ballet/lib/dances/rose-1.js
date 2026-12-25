// Rose 1, the dancer in white with the pleated disc for a skirt, and the great white hoop, whole: film 10:05 to 11:22. Read
// from single frames of the television film (about 1968-70). One camera, which never moves. The empty stage was taken away
// from every other frame, and the feet and the head that remained gave her place on the floor.
//
//   604.7  She stands far back, feet turned out, hands on the edge of the skirt. 614: she walks forward, up on her toes.
//   618.2  Through the hoop. She goes to one side and to the other, one arm over the head and the other before her.
//   633.9  Both arms cross before her and go up; far over to one side. A foot is lifted before the other leg and behind it.
//   640.6  The arms open, gather, and fold before the chest; she goes right across to the other side.
//   650    She goes back and passes behind the hoop, through it to the front, out at the other side, and round once more.
//   667.8  Down from the toes: a deep bend on each leg. Then back through the hoop to where she began.

import { FOV, SECOND, CROWN, BEFORE, OPEN } from '../arms.js';

// Hands on the skirt's edge; arms out and low; forearms laid one above the other; an arm that passes before the face.
const REST = { ur: 47, us: 20, fr: 24, fs: 40, hr: 8, hs: 70, palm: 0 }, LOWER = { ur: 60, us: 12, fr: 66, fs: 16, hr: 72, hs: 14, palm: 0 }, LEVEL = { ur: 72, us: 12, fr: 74, fs: 18, hr: 72, hs: 18, palm: 0 };
const FOLD = { L: { ur: 38, us: 64, fr: 84, fs: 158, hr: 86, hs: 164, palm: 0 }, R: { ur: 50, us: 68, fr: 96, fs: 158, hr: 92, hs: 164, palm: 0 } }, CHEST = { ur: 62, us: 62, fr: 98, fs: 146, hr: 94, hs: 154, palm: 0 }, FACE = { ur: 92, us: 52, fr: 142, fs: 112, hr: 134, hs: 130, palm: 0 };
const GATHER = { ur: 34, us: 44, fr: 48, fs: 92, hr: 58, hs: 112, palm: 0 };

// A leg off the floor: the foot behind the other calf; before the other shin; out to its side after it was behind.
const leg = ( side, tr, ts, kr, point = 62 ) => ( { [ side + 'free' ]: 1, [ side + 'tr' ]: tr, [ side + 'ts' ]: ts, [ side + 'kr' ]: kr, [ side + 'point' ]: point } );
const home = side => ( { [ side + 'free' ]: 0 } );
const behind = ( t, side ) => [ [ t, t + .18, leg( side, 8, - 118, 58 ) ], [ t + .26, t + .44, home( side ) ] ];
const before = ( t, side ) => [ [ t, t + .2, leg( side, 28, 8, - 44 ) ], [ t + .28, t + .48, home( side ) ] ];
const aside = ( t, side ) => [ [ t, t + .24, leg( side, 14, 8, 34 ) ], [ t + .32, t + .56, leg( side, 34, 8, 32 ) ], [ t + .68, t + .92, home( side ) ] ];

export const ROSE_1 = {
	id: 'rose-1', title: 'Rose 1 · Dancer in White', set: 'hoop', film: [ 604.68, 681.88 ],
	camera: [ { t: 604.68, from: [ 0, 1.5, 7.6 ], to: [ 0, 1.44, 0 ], fov: FOV } ],
	parts: {
		faltenrock: [
			[ 604.68, { rise: 0, stance: .035, turnout: 62, step: .46, lift: .045, arms: REST } ],
			{ path: [ [ 604.68, .04, - 2.25 ],
				[ 613.72, .07, - 2.24 ], [ 614.04, .10, - 2.19 ], [ 614.44, .11, - 1.98 ], [ 615.00, .07, - 1.78 ], [ 615.72, .17, - 1.47 ], [ 616.04, .14, - 1.34 ], [ 616.44, .12, - 1.06 ], [ 617.08, .04, - .72 ], [ 617.80, .04, - .61 ],
				[ 618.44, .08, - .25 ], [ 619.56, .03, - .20 ], [ 620.60, - .07, - .02 ], [ 622.04, - .06, .04 ], [ 623.56, - .58, .35 ], [ 624.60, - .70, .40 ], [ 625.64, - .62, .43 ], [ 626.60, - .04, .41 ], [ 627.32, .29, .46 ],
				[ 627.72, .40, .53 ], [ 628.28, .43, .57 ], [ 629.32, .31, .68 ], [ 630.20, - .16, .81 ], [ 630.84, - .35, .86 ], [ 631.56, - .40, .84 ], [ 632.20, - .17, .67 ], [ 632.84, .09, .67 ], [ 633.24, .16, .69 ],
				[ 633.88, - .09, .79 ], [ 635.48, - 1.10, .87 ], [ 636.12, - 1.35, .88 ], [ 636.76, - 1.49, .91 ], [ 638.76, - 1.64, .93 ], [ 640.04, - 1.60, .98 ], [ 641.08, - 1.50, .89 ], [ 641.40, - 1.43, .87 ], [ 641.88, - 1.14, .86 ],
				[ 642.68, - .41, .82 ], [ 644.04, 1.02, .71 ], [ 644.68, 1.53, .69 ], [ 645.16, 1.75, .66 ], [ 645.80, 1.84, .62 ], [ 646.44, 1.77, .55 ], [ 647.24, 1.62, .56 ], [ 649.56, 1.52, .55 ], [ 651.24, 1.76, - .04 ],
				[ 651.80, 1.91, - .26 ], [ 652.20, 1.90, - .45 ], [ 653.00, 1.67, - .67 ], [ 653.64, 1.27, - .73 ], [ 654.44, .63, - .75 ], [ 655.08, .23, - .71 ], [ 655.72, .04, - .66 ], [ 656.68, - .06, - .57 ], [ 657.32, - .05, - .25 ],
				[ 658.52, - .10, - .03 ], [ 659.40, - .48, .05 ], [ 660.68, - 1.22, .10 ], [ 661.32, - 1.41, .06 ], [ 661.56, - 1.59, .03 ], [ 662.04, - 1.69, - .07 ], [ 663.00, - 1.61, - .45 ], [ 663.64, - 1.36, - .68 ], [ 664.36, - .80, - .81 ],
				[ 664.92, - .50, - .85 ], [ 665.72, - .16, - .72 ], [ 666.04, - .12, - .68 ], [ 667.08, .00, - .18 ], [ 667.72, .00, - .02 ],
				[ 669.4, .05, .01 ], [ 670.2, .05, - .06 ], [ 670.75, .04, - .4 ], [ 671.2, .04, - .5 ], [ 671.9, .02, - .5 ], [ 672.6, - .06, - .72 ], [ 673.4, - .06, - 1.04 ], [ 674.2, - .03, - 1.38 ], [ 675, 0, - 1.72 ], [ 675.8, .05, - 1.94 ], [ 676.3, .06, - 1.98 ], [ 681.88, .06, - 1.98 ] ] },

			// Forward, at first on the flat foot, then on the toes in small quick steps.
			[ 613.9, 614.5, { turnout: 24, rise: .35 } ], [ 615, 615.5, { arms: LOWER } ], [ 615.8, 616.3, { arms: { ...LOWER, ur: 52, fr: 54, hr: 44 } } ], [ 615.9, 616.4, { rise: 1, stance: .01, turnout: 3 } ], [ 616.4, { step: .21, lift: .05 } ],
			[ 617.4, 618.3, { arms: SECOND } ], ...before( 617.5, 'L' ), ...behind( 619.5, 'R' ),

			// The arms sink, a foot goes out along the floor, and one arm passes before her and over her head as she steps aside.
			[ 621.51, 621.91, { arms: OPEN, ...leg( 'R', 17, 30, 17, 58 ) } ], [ 622.06, 622.31, home( 'R' ) ],
			[ 622.01, 622.56, { R: BEFORE } ], [ 622.26, 622.96, { L: BEFORE } ], [ 622.61, 623.46, { R: CROWN, tilt: - 7, look: - 14 } ],
			...aside( 625.0, 'L' ), [ 625.31, 626.11, { arms: SECOND, tilt: 0, look: 0 } ],
			[ 626.11, 626.76, { R: OPEN, L: { ur: 118, us: 14, fr: 132, fs: 10, hr: 138, hs: 10 } } ], [ 626.66, 627.46, { R: BEFORE, L: CROWN, tilt: 7, look: 14 } ],
			...aside( 628.84, 'R' ), [ 629.01, 629.76, { arms: { ...SECOND, ur: 88, fr: 92, hr: 88 }, tilt: 0, look: 0 } ],
			// The same with the arm at the side instead of over the head, to one side and to the other.
			[ 630.2, 630.7, { L: OPEN } ], [ 630.7, 631.05, { L: BEFORE, look: - 10 } ], ...aside( 630.76, 'L' ), [ 631.24, 631.7, { L: { ...SECOND, ur: 86, fr: 90, hr: 88 }, look: 0 } ],
			[ 631.75, 632.25, { R: OPEN } ], [ 632.25, 632.65, { R: BEFORE, look: 10 } ], ...aside( 632.84, 'R' ),
			// Both arms down before her, crossed, and up over the head.
			[ 633.3, 633.95, { L: { ...BEFORE, ur: 28, fr: 66, fs: 122, hr: 70, hs: 138 }, look: 0 } ], [ 633.95, 634.65, { L: { ...CHEST, ur: 50, fr: 84, fs: 128, hr: 84, hs: 136 }, R: { ...CHEST, fs: 134, hs: 142 } } ], [ 634.65, 635.1, { arms: FACE } ], [ 635.1, 635.75, { arms: CROWN } ],
			...before( 637.5, 'R' ), ...behind( 638.46, 'L' ), ...before( 639.42, 'R' ), ...behind( 639.98, 'L' ), ...before( 640.5, 'R' ),
			[ 640.52, 640.95, { arms: LOWER, tilt: - 4 } ], [ 641.8, 642.5, { arms: OPEN, tilt: 0 } ], [ 642.5, 643.3, { arms: GATHER } ], [ 643.3, 644.2, { L: FOLD.L, R: FOLD.R, look: 8 } ],
			// At the other side: the fold opens, a leg to one side, a leg to the other.
			[ 645.05, 645.4, { L: LOWER, R: BEFORE } ], [ 645.16, 645.4, leg( 'L', 32, 10, 28 ) ], [ 645.48, 645.72, home( 'L' ) ], [ 645.72, 646.2, { R: LOWER, look: 0 } ],
			[ 646.2, 646.42, leg( 'R', 24, 10, 22 ) ], [ 646.5, 646.72, home( 'R' ) ],
			...before( 647.16, 'R' ), ...behind( 647.72, 'R' ), [ 647.4, 648.1, { arms: LEVEL } ], ...behind( 648.26, 'L' ),

			// Backwards, one arm slowly up before the face and over the head, and behind the hoop to the middle.
			[ 648.8, 649.2, { R: OPEN } ], [ 649.2, 649.6, { R: BEFORE } ], [ 649.6, 650.3, { R: CHEST } ], [ 650.3, 650.8, { R: FACE } ], [ 650.8, 651.4, { R: CROWN, tilt: - 7, look: - 10 } ],
			[ 653.8, 654.7, { R: { ...SECOND, ur: 92, fr: 104, hr: 100 }, tilt: 0, look: 0 } ], [ 654.7, 655.3, { arms: LEVEL } ],
			// Through the hoop, and out at the other side.
			...before( 656.46, 'L' ), ...behind( 657.36, 'R' ),
			[ 658.5, 659.1, { L: OPEN } ], [ 659.1, 659.6, { L: BEFORE } ], [ 659.6, 660.4, { L: CHEST } ], [ 660.4, 661.1, { L: FACE } ], [ 661.1, 661.8, { L: CROWN, tilt: 7, look: 10 } ],
			[ 663.3, 664.2, { L: { ...SECOND, ur: 92, fr: 104, hr: 100 }, tilt: 0, look: 0 } ], [ 664.2, 664.8, { L: LEVEL } ],
			...before( 666.2, 'L' ), ...behind( 667.02, 'R' ),

			// Down from the toes: a deep bend on one leg with the other foot behind it, and the foot out along the floor.
			[ 667.6, 667.95, { rise: 0, turnout: 46, stance: .03, step: .3 } ], [ 667.72, 668.02, leg( 'R', 6, - 125, 34, 50 ) ], [ 667.8, 668.1, { plie: .5 } ], [ 668.45, 668.85, { plie: 0 } ],
			[ 668.6, 669.05, leg( 'R', 16, 56, 14, 58 ) ], [ 669.6, 669.95, { ...leg( 'R', 38, 6, - 22 ), plie: .4 } ], [ 670.25, 670.6, { ...home( 'R' ), plie: 0 } ],
			[ 670.75, 671.05, leg( 'L', 16, 40, 14, 58 ) ], [ 671.9, 672.15, { ...leg( 'L', 38, 6, - 24 ), plie: .35 } ], [ 672.25, 672.5, { ...home( 'L' ), plie: 0 } ],
			// On the toes backwards through the hoop, the arms sinking, and still.
			[ 672.4, 672.65, { rise: 1, turnout: 3, stance: .01 } ], [ 672.6, { step: .21 } ], [ 672.4, 673.4, { arms: LOWER } ], [ 673.4, 673.9, { arms: LEVEL } ], [ 674.2, 675.2, { arms: REST } ],
			[ 675.75, 676.15, { rise: 0, turnout: 62, stance: .035, step: .34 } ]
		]
	}
};
