// A resting face as MediaPipe landmark numbers and places, for a head 1.5 units
// between the cheeks that faces +Z. Right and left are the person's own. Placed
// by eye for this project. pose( shapes ) moves them for the sample take and tests.
const pairs = {
	// name: [ right landmark, left landmark, x, y, z ] with x for the left side
	brow1: [ 70, 300, .6, .4, .28 ], brow2: [ 63, 293, .5, .5, .4 ], brow3: [ 105, 334, .37, .53, .47 ], brow4: [ 66, 296, .24, .5, .52 ], brow5: [ 107, 336, .12, .43, .54 ],
	eyeOut: [ 33, 263, .5, .2, .3 ], lid1: [ 160, 387, .42, .265, .38 ], lidUp: [ 159, 386, .33, .29, .41 ], lid2: [ 158, 385, .25, .265, .41 ], eyeIn: [ 133, 362, .17, .18, .38 ],
	low1lid: [ 144, 373, .42, .15, .37 ], lidLow: [ 145, 374, .33, .13, .4 ], low2lid: [ 153, 380, .25, .14, .4 ], iris: [ 468, 473, .33, .21, .42 ],
	wing: [ 98, 327, .15, - .24, .52 ], cheek: [ 50, 280, .47, - .08, .4 ],
	corner: [ 61, 291, .27, - .53, .42 ], lip1: [ 40, 270, .17, - .465, .51 ], lip2: [ 37, 267, .06, - .435, .56 ], in1: [ 81, 311, .11, - .518, .52 ], inLow: [ 178, 402, .11, - .532, .51 ],
	low1: [ 91, 321, .17, - .61, .48 ], low2: [ 84, 314, .07, - .645, .52 ],
	side: [ 234, 454, .75, .1, - .1 ], oval2: [ 148, 377, .16, - .93, .36 ], oval3: [ 150, 379, .4, - .82, .22 ], oval4: [ 172, 397, .58, - .6, .06 ], oval5: [ 132, 361, .7, - .25, - .06 ],
	oval6: [ 162, 389, .74, .4, - .02 ], oval7: [ 54, 284, .58, .72, .14 ], oval8: [ 67, 297, .28, .87, .28 ]
};
const middle = {
	bridge: [ 168, .27, .52 ], ridge: [ 195, .02, .66 ], tip: [ 4, - .15, .78 ], base: [ 2, - .28, .6 ],
	lipTop: [ 0, - .45, .57 ], lipIn: [ 13, - .515, .54 ], lipInLow: [ 14, - .535, .53 ], lipLow: [ 17, - .65, .53 ],
	crown: [ 10, .92, .32 ], chin: [ 152, - .96, .4 ]
};

export const facePoints = [
	...Object.entries( middle ).map( ( [ name, [ landmark, y, z ] ] ) => ( { name, landmark, place: [ 0, y, z ] } ) ),
	...Object.entries( pairs ).flatMap( ( [ name, [ right, left, x, y, z ] ] ) => [ { name: name + '.R', landmark: right, place: [ - x, y, z ] }, { name: name + '.L', landmark: left, place: [ x, y, z ] } ] )
];

// shapes: jaw, smile, frown, pucker, up, down, knit (brows), blink, squint, wide 0..1; lookX, lookY -1..1
export function pose( shapes = {} ) {

	const { jaw = 0, smile = 0, frown = 0, pucker = 0, up = 0, down = 0, knit = 0, blink = 0, squint = 0, wide = 0, lookX = 0, lookY = 0 } = shapes;
	return facePoints.map( ( { name, landmark, place } ) => {

		let [ x, y, z ] = place;
		const part = name.replace( /\.[LR]$/, '' ), side = Math.sign( x );
		if ( /^(low1|low2|inLow|lipInLow|lipLow)$/.test( part ) ) y -= jaw * .34;
		else if ( part === 'corner' ) y -= jaw * .12;
		else if ( /^(chin|oval2)$/.test( part ) ) y -= jaw * .3;
		else if ( part === 'oval3' ) y -= jaw * .2;
		else if ( part === 'oval4' ) y -= jaw * .06;
		if ( /^(corner|lip|low1$|low2$|in)/.test( part ) ) {

			const out = Math.abs( x ) / .27;
			x += side * ( smile * .13 - pucker * .14 - jaw * .03 ) * out;
			y += ( smile * .15 - frown * .12 ) * out * out;
			z += pucker * .1;

		}
		if ( part === 'cheek' ) y += smile * .06;
		if ( /^brow/.test( part ) ) {

			const inner = ( Number( part[ 4 ] ) - 1 ) / 4;
			y += up * .13 - down * ( .05 + .1 * inner );
			x -= side * knit * .07 * inner;

		}
		const shut = Math.min( 1, blink + squint * .5 );
		if ( /^(lid1|lidUp|lid2)$/.test( part ) ) y += wide * .05 - shut * ( part === 'lidUp' ? .15 : .1 );
		if ( /^(low1lid|lidLow|low2lid)$/.test( part ) ) y += shut * .012;
		if ( part === 'iris' ) { x += lookX * .06; y += lookY * .035; }
		return { name, landmark, place: [ x, y, z ] };

	} );

}
