import { mixTimelineValues, slerpArrays } from './TimelineData.js';

// How strips on higher layers combine with the result below them. The formulas
// are Blender's NLA ones: replace, combine, add, subtract and multiply.
// Rotations are quaternions here, and an offset turns a bone or object in its
// own space: base * offset.
export const BLEND_MODES = [ 'replace', 'combine', 'add', 'subtract', 'multiply' ];

const IDENTITY = [ 0, 0, 0, 1 ];
const inverse = ( [ x, y, z, w ] ) => [ - x, - y, - z, w ];

export function multiplyQuaternions( [ ax, ay, az, aw ], [ bx, by, bz, bw ] ) {

	return [ ax * bw + aw * bx + ay * bz - az * by, ay * bw + aw * by + az * bx - ax * bz,
		az * bw + aw * bz + ax * by - ay * bx, aw * bw - ax * bx - ay * by - az * bz ];

}

function each( a, b, run ) {

	if ( Array.isArray( a ) && Array.isArray( b ) && a.length === b.length && a.every( Number.isFinite ) && b.every( Number.isFinite ) ) return a.map( ( value, i ) => run( value, b[ i ] ) );
	if ( Number.isFinite( a ) && Number.isFinite( b ) ) return run( a, b );

}

export function blendStrip( lower, { value, weight, blend = 'replace' }, property ) {

	if ( property === 'quaternion' ) {

		if ( blend === 'replace' ) return weight >= 1 ? value : slerpArrays( lower, value, weight );
		return multiplyQuaternions( lower, slerpArrays( IDENTITY, blend === 'subtract' ? inverse( value ) : value, weight ) );

	}
	let blended;
	if ( blend === 'multiply' ) blended = each( lower, value, ( a, b ) => a * ( 1 - weight ) + a * b * weight );
	else if ( blend === 'subtract' ) blended = each( lower, value, ( a, b ) => a - b * weight );
	else if ( blend === 'combine' && property === 'scale' ) blended = each( lower, value, ( a, b ) => a * ( b > 0 ? b ** weight : 1 + ( b - 1 ) * weight ) );
	else if ( blend !== 'replace' ) blended = each( lower, value, ( a, b ) => a + b * weight );
	// Colors, names and switches have no sum, so they replace what is below.
	return blended ?? mixTimelineValues( lower, value, weight );

}

// The key value that makes blendStrip() return desired, so a pose keyed on a
// combining strip looks the same after it is keyed.
export function solveStrip( lower, desired, { weight, blend = 'replace' }, property ) {

	if ( blend === 'replace' || ! ( weight > 1e-6 ) ) return desired;
	if ( property === 'quaternion' ) {

		const offset = slerpArrays( IDENTITY, multiplyQuaternions( inverse( lower ), desired ), 1 / weight );
		return blend === 'subtract' ? inverse( offset ) : offset;

	}
	const ratio = ( a, b ) => Math.abs( a ) > 1e-9 ? b / a : 1;
	if ( blend === 'multiply' ) return each( lower, desired, ( a, b ) => 1 + ( ratio( a, b ) - 1 ) / weight ) ?? desired;
	if ( blend === 'combine' && property === 'scale' ) return each( lower, desired, ( a, b ) => {

		const next = ratio( a, b );
		return next > 0 ? next ** ( 1 / weight ) : 1 + ( next - 1 ) / weight;

	} ) ?? desired;
	return each( lower, desired, ( a, b ) => ( b - a ) / ( blend === 'subtract' ? - weight : weight ) ) ?? desired;

}

// One strip's value relative to a reference value, for captured motion on an
// additive layer.
export function stripOffset( reference, value, blend, property ) {

	if ( property === 'quaternion' ) return multiplyQuaternions( inverse( reference ), value );
	if ( blend === 'multiply' || blend === 'combine' && property === 'scale' ) return each( reference, value, ( a, b ) => Math.abs( a ) > 1e-9 ? b / a : 1 ) ?? value;
	return each( reference, value, ( a, b ) => b - a ) ?? value;

}
