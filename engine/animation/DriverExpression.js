import { parseExpressionAt } from '../vendor/acorn/acorn.mjs';

// Driver expressions are one JavaScript expression evaluated every frame, as
// in Blender's #expression fields. The scope reads like TouchDesigner: op()
// finds any object by name or uuid, me is the driven object, and the math
// helpers below need no Math. prefix.
//
//   #sin( time * tau ) * 2           #frame / 24
//   #op( 'Fox runner' ).position.x   #value + noise( time ) * .2
//   #remap( dist( me, 'Fox' ), 0, 10, 4, 0 )

const hash = n => {

	const s = Math.sin( n * 127.1 + 311.7 ) * 43758.5453123;
	return s - Math.floor( s );

};
const clamp = ( x, lo = 0, hi = 1 ) => Math.min( hi, Math.max( lo, x ) );
const fract = x => x - Math.floor( x );
const mix = ( a, b, t ) => a + ( b - a ) * t;
const smoothstep = ( a, b, x ) => {

	const t = clamp( ( x - a ) / ( b - a || 1e-9 ) );
	return t * t * ( 3 - 2 * t );

};

const helpers = {
	// Every Math function and constant, unprefixed.
	...Object.fromEntries( Object.getOwnPropertyNames( Math ).map( name => [ name, Math[ name ] ] ) ),
	pi: Math.PI, tau: Math.PI * 2, e: Math.E,
	clamp, fract, mix, lerp: mix, smoothstep,
	step: ( edge, x ) => x < edge ? 0 : 1,
	remap: ( x, a, b, c = 0, d = 1 ) => c + ( x - a ) / ( b - a || 1e-9 ) * ( d - c ),
	deg: radians => radians * 180 / Math.PI,
	rad: degrees => degrees * Math.PI / 180,
	// Waves with period 1 in [-1, 1] (pulse in [0, 1]).
	saw: x => fract( x ) * 2 - 1,
	tri: x => 1 - 4 * Math.abs( fract( x + .25 ) - .5 ),
	square: x => fract( x ) < .5 ? 1 : - 1,
	pulse: ( x, width = .5 ) => fract( x ) < width ? 1 : 0,
	// Smooth 1D value noise in [-1, 1]; seed shifts to an unrelated curve.
	noise: ( x, seed = 0 ) => {

		const i = Math.floor( x ), f = x - i;
		const u = f * f * ( 3 - 2 * f );
		return mix( hash( i + seed * 57.3 ), hash( i + 1 + seed * 57.3 ), u ) * 2 - 1;

	},
	// Stable random in [0, 1) for a number, e.g. random( floor( time ) ).
	random: ( n = 0 ) => hash( n )
};

const runtimeNames = [ 'time', 't', 'frame', 'f', 'fps', 'value', 'v', 'me', 'parent', 'scene', 'op', 'param', 'world', 'dist', 'x', 'y', 'z' ];
const helperNames = Object.keys( helpers ).filter( name => ! runtimeNames.includes( name ) );
const names = [ ...runtimeNames, ...helperNames ];
const helperValues = helperNames.map( name => helpers[ name ] );

export const DRIVER_HELP = 'time, frame, fps, value, me, op(name), param(name, target), world(name), dist(a, b), and sin, clamp, mix, remap, noise… without Math.';

export function compileDriver( source ) {

	const text = String( source ?? '' ).trim();
	if ( ! text ) throw new Error( 'Type an expression after #.' );
	if ( text.length > 512 ) throw new Error( 'Driver expressions are limited to 512 characters.' );
	let ast;
	try {

		ast = parseExpressionAt( text, 0, { ecmaVersion: 2022 } );

	} catch ( error ) {

		throw new Error( 'Driver: ' + error.message.replace( /\s*\(\d+:\d+\)$/, '' ) );

	}
	if ( text.slice( ast.end ).trim() ) throw new Error( 'Driver: use a single expression.' );
	const run = new Function( ...names, '"use strict"; return (' + text + '\n);' );
	return scope => run( ...runtimeNames.map( name => scope[ name ] ), ...helperValues );

}

// Finds objects by name or uuid once per frame, so many drivers reading the
// same op() stay cheap.
export function objectLookup( scene, extra ) {

	const cache = new Map();
	return reference => {

		if ( reference?.isObject3D ) return reference;
		const key = String( reference );
		if ( cache.has( key ) ) return cache.get( key );
		let found = extra?.uuid === key || extra?.name === key ? extra : undefined;
		found ??= scene?.getObjectByProperty( 'uuid', key ) ?? scene?.getObjectByName( key );
		cache.set( key, found );
		return found;

	};

}

// read( target ) reads any Timeline target, for param( object, { kind, property, … } ).
export function driverScope( { time = 0, fps = 30, value = 0, me, scene, op = objectLookup( scene ), read } ) {

	const object = reference => {

		const found = op( reference );
		if ( ! found ) throw new Error( 'No object named ' + JSON.stringify( String( reference ) ) + '.' );
		return found;

	};
	const world = reference => object( reference ).getWorldPosition( new ( object( reference ).position.constructor )() );
	const frame = time * fps;
	return {
		time, t: time, frame, f: frame, fps, value, v: value, x: time, y: frame, z: value,
		me, parent: me?.parent, scene, op: object, world,
		param: ( reference, target ) => {

			if ( ! read ) throw new Error( 'param() is only available in drivers.' );
			return read( { ...target, object: object( reference ).uuid } );

		},
		dist: ( a, b ) => world( a ).distanceTo( world( b ) )
	};

}

// Evaluates a typed field value such as "2*pi" or "90/4" once. Returns
// undefined when the text is not an expression with a finite result.
export function evaluateNumber( text, scope = {} ) {

	try {

		const value = compileDriver( text )( driverScope( scope ) );
		return Number.isFinite( value ) ? value : undefined;

	} catch {

		return undefined;

	}

}
