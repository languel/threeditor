// What can be shown: the highlights, and the dances that are written in full. tools/build-triadic.mjs makes a project file
// for each.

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
import { REEL } from './reel.js';

export const PIECES = [
	{ id: 'highlights', title: 'Highlights', file: 'scene.json', passages: REEL },
	{ id: 'yellow-1', title: 'Yellow 1, whole', file: 'yellow-1.json', passages: [ YELLOW_1 ] },
	{ id: 'yellow-2', title: 'Yellow 2, whole', file: 'yellow-2.json', passages: [ YELLOW_2 ] },
	{ id: 'yellow-3', title: 'Yellow 3, whole', file: 'yellow-3.json', passages: [ YELLOW_3 ] },
	{ id: 'yellow-4', title: 'Yellow 4, whole', file: 'yellow-4.json', passages: [ YELLOW_4 ] },
	{ id: 'yellow-5', title: 'Yellow 5, whole', file: 'yellow-5.json', passages: [ YELLOW_5 ] },
	{ id: 'rose-1', title: 'Rose 1, whole', file: 'rose-1.json', passages: [ ROSE_1 ] },
	{ id: 'rose-2', title: 'Rose 2, whole', file: 'rose-2.json', passages: [ ROSE_2 ] },
	{ id: 'rose-3', title: 'Rose 3, whole', file: 'rose-3.json', passages: [ ROSE_3 ] },
	{ id: 'black-1', title: 'Black 1, whole', file: 'black-1.json', passages: [ BLACK_1 ] },
	{ id: 'black-2', title: 'Black 2, whole', file: 'black-2.json', passages: [ BLACK_2 ] },
	{ id: 'black-3', title: 'Black 3, whole', file: 'black-3.json', passages: [ BLACK_3 ] },
	{ id: 'black-4', title: 'Black 4, whole', file: 'black-4.json', passages: [ BLACK_4 ] }
];
