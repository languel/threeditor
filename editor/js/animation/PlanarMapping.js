const EPSILON = 1e-8;
export const UNIT_QUAD = [ [ 0, 0 ], [ 1, 0 ], [ 1, 1 ], [ 0, 1 ] ];

export const projectiveUVGLSL = `
	uniform vec3 pinU, pinV, pinW;
	uniform float pinValid;
	vec2 projectiveUV( vec2 outputUV, out bool inside ) {
		vec3 position = vec3( outputUV, 1.0 );
		float w = dot( pinW, position );
		vec2 at = vec2( dot( pinU, position ), dot( pinV, position ) ) / ( abs( w ) > 1e-6 ? w : 1.0 );
		inside = pinValid > 0.5 && abs( w ) > 1e-6 &&
			all( greaterThanEqual( at, vec2( 0.0 ) ) ) && all( lessThanEqual( at, vec2( 1.0 ) ) );
		return at;
	}
`;

export function validProjectiveQuad( corners ) {

	if ( ! Array.isArray( corners ) || corners.length !== 4 ||
		corners.some( point => ! Array.isArray( point ) || point.length !== 2 || ! point.every( Number.isFinite ) ) ) return false;
	const turns = corners.map( ( a, i ) => {

		const b = corners[ ( i + 1 ) % 4 ], c = corners[ ( i + 2 ) % 4 ];
		return ( b[ 0 ] - a[ 0 ] ) * ( c[ 1 ] - b[ 1 ] ) - ( b[ 1 ] - a[ 1 ] ) * ( c[ 0 ] - b[ 0 ] );

	} );
	return turns.every( turn => turn > EPSILON ) || turns.every( turn => turn < - EPSILON );

}

export function unitToQuad( corners ) {

	if ( ! validProjectiveQuad( corners ) ) return;
	const [ [ x0, y0 ], [ x1, y1 ], [ x2, y2 ], [ x3, y3 ] ] = corners;
	const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3;
	const dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
	const determinant = dx1 * dy2 - dx2 * dy1;
	const g = ( dx3 * dy2 - dx2 * dy3 ) / determinant;
	const h = ( dx1 * dy3 - dx3 * dy1 ) / determinant;
	return [
		x1 - x0 + g * x1, x3 - x0 + h * x3, x0,
		y1 - y0 + g * y1, y3 - y0 + h * y3, y0,
		g, h, 1
	];

}

export function invertProjectiveMap( [ a, b, c, d, e, f, g, h, i ] ) {

	const x = e * i - f * h, y = c * h - b * i, z = b * f - c * e;
	const determinant = a * x + d * y + g * z;
	if ( Math.abs( determinant ) < EPSILON ) return;
	return [ x, y, z, f * g - d * i, a * i - c * g, c * d - a * f, d * h - e * g, b * g - a * h, a * e - b * d ]
		.map( value => value / determinant );

}

export function projectPoint( matrix, [ x, y ] ) {

	const z = matrix[ 6 ] * x + matrix[ 7 ] * y + matrix[ 8 ];
	if ( Math.abs( z ) < EPSILON ) return;
	const u = ( matrix[ 0 ] * x + matrix[ 1 ] * y + matrix[ 2 ] ) / z;
	const v = ( matrix[ 3 ] * x + matrix[ 4 ] * y + matrix[ 5 ] ) / z;
	return Number.isFinite( u ) && Number.isFinite( v ) ? [ u, v ] : undefined;

}
