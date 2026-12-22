// Robert Penner's easing curves, as in Blender. Each one eases in; "out" runs
// it backwards and "inOut" joins the two halves.
const curves = {
	sine: t => 1 - Math.cos( t * Math.PI / 2 ),
	quad: t => t * t,
	cubic: t => t ** 3,
	quart: t => t ** 4,
	quint: t => t ** 5,
	expo: t => t <= 0 ? 0 : ( 2 ** ( 10 * ( t - 1 ) ) - 2 ** - 10 ) / ( 1 - 2 ** - 10 ),
	circ: t => 1 - Math.sqrt( Math.max( 0, 1 - t * t ) ),
	back: t => t * t * ( 2.70158 * t - 1.70158 ),
	bounce: t => {

		const u = 1 - t, n = 7.5625, d = 2.75;
		if ( u < 1 / d ) return 1 - n * u * u;
		if ( u < 2 / d ) return 1 - ( n * ( u - 1.5 / d ) ** 2 + .75 );
		if ( u < 2.5 / d ) return 1 - ( n * ( u - 2.25 / d ) ** 2 + .9375 );
		return 1 - ( n * ( u - 2.625 / d ) ** 2 + .984375 );

	},
	elastic: t => t <= 0 ? 0 : t >= 1 ? 1 : - ( 2 ** ( 10 * ( t - 1 ) ) ) * Math.sin( ( t - 1.075 ) * 2 * Math.PI / .3 )
};

export const EASING_CURVES = Object.keys( curves );
export const EASING_DIRECTIONS = [ 'inOut', 'in', 'out' ];

// How far between two keys to be, 0 to 1. back and elastic go outside that.
export function ease( name, direction, t ) {

	if ( name === 'ease' ) return t * t * ( 3 - 2 * t );
	const curve = curves[ name ];
	if ( ! curve ) return t;
	if ( direction === 'in' ) return curve( t );
	if ( direction === 'out' ) return 1 - curve( 1 - t );
	return t < .5 ? curve( t * 2 ) / 2 : 1 - curve( 2 - t * 2 ) / 2;

}
