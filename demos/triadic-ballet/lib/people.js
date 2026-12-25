// What of the dancers is seen outside their costumes: heads with stage make-up, hands and shoes.

import { BufferAttribute, DataTexture, LinearFilter, LinearMipmapLinearFilter, Color, SRGBColorSpace } from 'three';
import { bar, carve, ellipsoid, join, mesh, mirror, sphere } from './sdf.js';

const cache = new Map();
const once = ( key, make ) => { if ( ! cache.has( key ) ) cache.set( key, make() ); return cache.get( key ); };

// The head joint is where the skull sits on the neck; the face looks along +Z.
export const headForm = join( .012,
	carve( .016,
		join( .03,
			ellipsoid( 0, .122, - .008, .073, .088, .092 ), // skull
			ellipsoid( 0, .07, .03, .056, .078, .058 ), // face
			sphere( 0, .004, .066, .021 ), // chin
			mirror( bar( [ .046, .035, .005 ], [ .012, .004, .062 ], .018, .016 ) ), // jaw
			mirror( sphere( .043, .064, .058, .017 ) ), // cheekbones
			mirror( bar( [ .008, .107, .08 ], [ .042, .106, .062 ], .0085, .008 ) ), // brows
			bar( [ 0, .02, - .03 ], [ 0, - .06, - .038 ], .047, .05 ) // neck
		),
		mirror( ellipsoid( .031, .087, .101, .017, .011, .017 ) ) // eye sockets
	),
	join( .008,
		bar( [ 0, .099, .083 ], [ 0, .064, .1015 ], .0062, .0088 ), // nose
		mirror( ellipsoid( .0098, .0605, .093, .0065, .006, .009 ) )
	),
	join( .0035, mirror( ellipsoid( .0085, .0365, .0845, .0135, .0048, .0085 ) ), ellipsoid( 0, .0295, .084, .0165, .0055, .0085 ) ), // lips
	mirror( ellipsoid( .0745, .078, - .006, .006, .026, .015 ) ) // ears
);
const headShape = join( .003, headForm, mirror( sphere( .0305, .0868, .0735, .0128 ) ) );

// The paint lies on the face as seen from the front.
const FACE = { x: - .1, y: - .07, size: .3 };
export const headGeometry = () => once( 'head', () => {

	const geometry = mesh( headShape, [ - .09, - .07, - .11, .09, .22, .12 ], .0026 );
	const { array, count } = geometry.attributes.position, uv = new Float32Array( count * 2 );
	for ( let i = 0; i < count; i ++ ) {

		// The back of the head is bare skin: it takes its colour from the picture's corner.
		const front = Math.min( 1, Math.max( 0, ( array[ i * 3 + 2 ] + .012 ) / .02 ) );
		uv.set( [ ( array[ i * 3 ] - FACE.x ) / FACE.size, front * ( array[ i * 3 + 1 ] - FACE.y ) / FACE.size + ( 1 - front ) * .01 ], i * 2 );

	}
	geometry.setAttribute( 'uv', new BufferAttribute( uv, 2 ) );
	return geometry;

} );

// Stage make-up: a white face, darkened eyes, drawn brows and a small mouth. Colours can be given for skin and white.
export function facePaint( { skin = '#c99a80', white = '#ebe8de', lips = '#a8574c', brow = '#2c211d', eye = '#3b4a44', closed = false, dark = false, mask = [ .062, .092 ] } = {} ) {

	return once( JSON.stringify( [ skin, white, lips, brow, eye, closed, dark, mask ] ), () => {

		const N = 1024, data = new Uint8Array( N * N * 4 ), pixel = FACE.size / N;
		const colours = Object.fromEntries( Object.entries( { skin, white, lips, brow, eye, ball: '#f3f0ea', line: '#1b1413', pupil: '#0b0808', shade: '#9c8378', deep: '#7c3a34' } ).map( ( [ k, v ] ) => [ k, new Color( v ).getRGB( {}, SRGBColorSpace ) ] ) );
		const out = { r: 0, g: 0, b: 0 };
		// amount of a mark whose edge is at distance 0, soft over so many metres
		const cover = ( d, soft = pixel * 1.4 ) => Math.min( 1, Math.max( 0, .5 - d / soft ) );
		const lay = ( colour, a ) => { const c = colours[ colour ]; out.r += ( c.r - out.r ) * a; out.g += ( c.g - out.g ) * a; out.b += ( c.b - out.b ) * a; };
		const arc = ( x, y, x0, y0, x1, y1, high, wide ) => { // distance to a stroke bowed upwards by high

			const t = Math.min( 1, Math.max( 0, ( x - x0 ) / ( x1 - x0 ) ) ), py = y0 + ( y1 - y0 ) * t + high * 4 * t * ( 1 - t );
			return Math.hypot( x - ( x0 + ( x1 - x0 ) * t ), y - py ) - wide * Math.sqrt( Math.max( .05, Math.sin( Math.PI * ( .08 + .84 * t ) ) ) );

		};
		for ( let j = 0; j < N; j ++ ) for ( let i = 0; i < N; i ++ ) {

			const x = Math.abs( FACE.x + ( i + .5 ) * pixel ), y = FACE.y + ( j + .5 ) * pixel;
			Object.assign( out, colours.skin );
			lay( 'white', cover( ( Math.hypot( x / mask[ 0 ], ( y - .068 ) / mask[ 1 ] ) - 1 ) * .06, .006 ) );
			lay( 'shade', .28 * cover( Math.hypot( ( x - .031 ) / 1.6, y - .094 ) - .006, .012 ) );
			if ( closed ) {

				lay( 'shade', .35 * cover( Math.hypot( ( x - .031 ) / 1.5, y - .088 ) - .008, .006 ) );
				lay( 'line', cover( arc( x, y, .0175, .0825, .0455, .0825, - .0028, .0011 ) ) );

			} else {

				// An almond between two bows, with the iris behind it.
				const t = ( x - .018 ) / .0265, top = .0855 + .0062 * 4 * t * ( 1 - t ) * ( 1.12 - .24 * t ), low = .0855 - .0042 * 4 * t * ( 1 - t );
				if ( t > 0 && t < 1 ) {

					const open = cover( Math.max( y - top, low - y ) );
					lay( 'ball', open );
					const iris = Math.hypot( x - .0312, y - .0868 );
					lay( 'eye', open * cover( iris - .0053 ) );
					lay( 'pupil', open * cover( iris - .0025 ) );
					lay( 'ball', open * .9 * cover( Math.hypot( x - .0325, y - .0888 ) - .0009 ) );

				}
				lay( 'line', .95 * cover( arc( x, y, .0172, .0855, .0475, .0862, .0064, .0012 ) ) );
				lay( 'line', .55 * cover( arc( x, y, .0185, .0855, .0445, .0856, - .0042, .0006 ) ) );

			}
			lay( 'brow', .9 * cover( arc( x, y, .0135, .1035, .049, .1045, .0062, .0016 ), .0012 ) );
			const mouth = Math.max( 0, 1 - ( x / .0205 ) ** 2 );
			lay( 'lips', .92 * cover( Math.max( y - ( .0335 + .0068 * mouth ** .6 - .0022 * Math.exp( - ( ( x / .004 ) ** 2 ) ) ), .0335 - .0082 * mouth ** .7 - y ), .0009 ) * ( x < .0205 ? 1 : 0 ) );
			lay( 'deep', .8 * cover( Math.abs( y - .0334 ) - .0005 - ( x > .02 ? - 1 : 0 ) ) );
			lay( 'deep', .6 * cover( Math.hypot( ( x - .0062 ) / 1.5, y - .0552 ) - .0016, .0015 ) ); // nostrils
			// Seen from the house the eyes are two dark holes.
			if ( dark ) { lay( 'shade', .4 * cover( Math.hypot( ( x - .032 ) / 1.7, y - .087 ) - .0095, .006 ) ); lay( 'pupil', .97 * cover( Math.hypot( ( x - .032 ) / 1.6, y - .0868 ) - .0078, .0014 ) ); }
			data.set( [ out.r * 255, out.g * 255, out.b * 255, 255 ], ( j * N + i ) * 4 );

		}
		const texture = new DataTexture( data, N, N );
		texture.colorSpace = SRGBColorSpace;
		texture.generateMipmaps = true;
		texture.minFilter = LinearMipmapLinearFilter;
		texture.magFilter = LinearFilter;
		texture.anisotropy = 4;
		texture.needsUpdate = true;
		return texture;

	} );

}

// A left hand hanging down from the wrist: fingers along -Y, back of the hand to +Z, thumb towards -X.
// 'flat' has the fingers together, as the film's dancers hold them; 'mitten' is a glove without them; 'fist' holds a stick.
export const handGeometry = ( kind, side ) => once( kind + side, () => {

	const s = side === 'L' ? 1 : - 1;
	const palm = join( .02, ellipsoid( 0, - .045, 0, .036, .05, .0135 ), bar( [ 0, .01, 0 ], [ 0, - .02, 0 ], .0245, .025 ) );
	const lengths = [ .066, .076, .071, .054 ];
	let form;
	if ( kind === 'fist' ) {

		const fingers = lengths.map( ( _, i ) => {

			const y = - .058 - ( i - 1.5 ) * - .0, x = - .027 + i * .018;
			return join( .006, bar( [ x, - .078, .004 ], [ x, - .098, - .018 ], .0095, .009 ), bar( [ x, - .098, - .018 ], [ x, - .078, - .043 ], .009, .0085 ), bar( [ x, - .078, - .043 ], [ x, - .056, - .034 ], .0085, .008 ), sphere( x, y, 0, .006 ) );

		} );
		form = join( .006, palm, join( .003, ...fingers ), bar( [ - .034, - .03, - .008 ], [ - .04, - .062, - .03 ], .012, .0105 ), bar( [ - .04, - .062, - .03 ], [ - .012, - .076, - .05 ], .0105, .009 ) );

	} else if ( kind === 'mitten' ) {

		// Knitted and padded: one rounded paddle with a thumb that hardly shows.
		form = join( .03, ellipsoid( 0, - .098, - .002, .038, .082, .019 ), bar( [ 0, .0, 0 ], [ 0, - .05, 0 ], .0375, .031 ), bar( [ - .02, - .035, - .008 ], [ - .034, - .085, - .016 ], .014, .0125 ) );

	} else {

		const fingers = lengths.map( ( length, i ) => {

			const x = - .0262 + i * .0175, spread = ( i - 1.5 ) * - .0016;
			return bar( [ x, - .082 + Math.abs( i - 1.3 ) * .003, 0 ], [ x + spread, - .086 - length, - .003 ], .0093, .0072 );

		} );
		const thumb = join( .01, bar( [ - .026, - .022, - .004 ], [ - .041, - .058, - .008 ], .0135, .0112 ), bar( [ - .041, - .058, - .008 ], [ - .04, - .088, - .009 ], .0108, .0088 ) );
		form = join( .008, palm, join( .0032, ...fingers ), thumb );

	}
	// The thumb of the left hand is on its front edge when the back looks up: towards the middle of the body.
	const sided = ( x, y, z ) => form( x * s, y, z );
	return mesh( sided, [ - .062, - .18, - .066, .062, .03, .03 ], .0026 );

} );

// A shoe under the ankle joint, sole on the floor. 'slipper' is pointed and soft, 'pointe' has a block, 'shoe' is a man's.
export const shoeGeometry = ( kind, ankle, foot ) => once( [ kind, ankle, foot ].join(), () => {

	const L = foot * 1.05, a = ankle;
	const tip = kind === 'shoe' ? .021 : kind === 'pointe' ? .0165 : .013, wide = kind === 'shoe' ? .034 : .029;
	const upper = join( .03,
		kind === 'pointe' ? ellipsoid( 0, - a + .034, - .02, .027, .031, .031 ) : ellipsoid( 0, - a + .034, - .03, .03, .034, .036 ), // heel
		ellipsoid( 0, - a + .024, L * .55, wide, .026, L * .3 ), // ball
		bar( [ 0, - a + .048, .0 ], [ 0, - a + .03, L * .45 ], .029, .026 ),
		bar( [ 0, - a + .022, L * .6 ], [ 0, - a + tip, L - tip ], .022, tip ),
		// A slipper ends at the ankle, so that the foot can stand on its tip below a straight leg.
ellipsoid( 0, - .004, - .004, kind === 'pointe' ? .0325 : .035, .03, .0345 )
	);
	// Flat below.
	const form = ( x, y, z ) => { const d = upper( x, y, z ), f = - a - y + .0012, h = Math.max( .006 - Math.abs( d - f ), 0 ) / .006; return Math.max( d, f ) + h * h * .0015; };
	return mesh( form, [ - .05, - a - .004, - .08, .05, .05, L + .01 ], .0032 );

} );
