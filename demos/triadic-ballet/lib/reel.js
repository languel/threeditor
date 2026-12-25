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
import { BLACK_4 } from './dances/black-4.js';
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

	excerpt( BLACK_4, [ 1656, 1674 ] ),

	{ id: 'credits', title: 'Credits', length: 6, colours: [ '#0b0a0c', '#f1ece0' ], card: [
		'Triadic Ballet', 'Costumes and idea: Oskar Schlemmer', 'First danced in 1922 by Elsa Hötzel, Albert Burger and Schlemmer', '',
		'Movement after the film by Margarete Hasting,', 'Franz Schömbs and Georg Verden, about 1970', '',
		'Study for a reconstruction · sound: placeholder', 'Figures and stage: threeditor' ] }

];
