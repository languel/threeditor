// What can be shown: the highlights, and the dances that are written in full. tools/build-triadic.mjs makes a project file
// for each.

import { YELLOW_1 } from './dances/yellow-1.js';
import { YELLOW_2 } from './dances/yellow-2.js';
import { YELLOW_3 } from './dances/yellow-3.js';
import { REEL } from './reel.js';

export const PIECES = [
	{ id: 'highlights', title: 'Highlights', file: 'scene.json', passages: REEL },
	{ id: 'yellow-1', title: 'Yellow 1, whole', file: 'yellow-1.json', passages: [ YELLOW_1 ] },
	{ id: 'yellow-2', title: 'Yellow 2, whole', file: 'yellow-2.json', passages: [ YELLOW_2 ] },
	{ id: 'yellow-3', title: 'Yellow 3, whole', file: 'yellow-3.json', passages: [ YELLOW_3 ] }
];
