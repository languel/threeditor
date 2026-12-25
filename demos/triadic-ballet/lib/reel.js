// The highlights: a passage from each of the twelve dances, written down from the television film (about 1968–70) second
// by second. Times are the film's own, so each entry can be laid beside it. How the notation works is in score.js; what the values mean, in
// figure.js. "Left" and "right" in the comments are the dancer's own.
//
// The places on the floor, the camera's height and its distance were worked out from the size of the dancers and the
// lines of the set in the frames, taking a lens of 40 degrees across.
//
// Dances that are written in full have a file of their own in dances/, and the reel shows a piece of them.

import { FOV, LOW, WIDE, AHEAD, side, ahead, behind, HOLD_CYMBALS, CLASH, HELD, SPREAD, ELBOWS, SECOND, CROWN, BEFORE, OPEN } from './arms.js';
import { YELLOW_1 } from './dances/yellow-1.js';
import { YELLOW_2 } from './dances/yellow-2.js';
import { YELLOW_3 } from './dances/yellow-3.js';
import { YELLOW_4 } from './dances/yellow-4.js';
import { YELLOW_5 } from './dances/yellow-5.js';
import { ROSE_1 } from './dances/rose-1.js';
import { ROSE_2 } from './dances/rose-2.js';
import { ROSE_3 } from './dances/rose-3.js';
import { BLACK_1 } from './dances/black-1.js';
import { BLACK_2 } from './dances/black-2.js';
import { BLACK_3 } from './dances/black-3.js';
import { excerpt } from './score.js';

export const REEL = [

	{ id: 'title', title: 'Title', card: [ 'Triadic Ballet', 'after Oskar Schlemmer, 1922' ], colours: [ '#0b0a0c', '#f1ece0' ], length: 3.4 },
	{ id: 'yellow', title: 'Yellow', card: [ 'Yellow' ], colours: [ '#f2c40f', '#191308' ], length: 1.8 },

	excerpt( YELLOW_1, [ 50, 68.6 ] ),

	excerpt( YELLOW_2, [ 145, 164.2 ] ),

	excerpt( YELLOW_3, [ 277.8, 285.2 ] ),

	excerpt( YELLOW_4, [ 391, 401.4 ] ),

	excerpt( YELLOW_5, [ 514.8, 524.6 ] ),

	{ id: 'rose', title: 'Rose', card: [ 'Rose' ], colours: [ '#f29fae', '#2a0d14' ], length: 1.8 },

	excerpt( ROSE_1, [ 620.6, 629.4 ] ),

	excerpt( ROSE_2, [ 705.4, 714.2 ] ),

	excerpt( ROSE_3, [ 956, 969.4 ] ),

	{ id: 'black', title: 'Black', card: [ 'Black' ], colours: [ '#0b0a0c', '#f1ece0' ], length: 1.8 },

	excerpt( BLACK_1, [ 1140, 1154 ] ),

	excerpt( BLACK_2, [ 1229.4, 1240.4 ] ),
	excerpt( BLACK_3, [ 1486, 1502.4 ] ),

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
