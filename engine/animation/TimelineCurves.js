import { Euler, MathUtils, Quaternion } from 'three';
import { multiplyQuaternions } from './StripBlend.js';
import { clipTracks, slerpArrays, targetId, valueAt } from './TimelineData.js';

// Curve modifiers, kept on a track as track.modifiers. They work on source
// time and never change the keys. They always run in this order:
// - stepped: { step } holds each value for step seconds.
// - cycles: { mode: 'repeat' | 'offset' | 'mirror', before?, after? } goes on
//   past the first and last keys; before and after default to true.
// - noise: { strength, size, seed } adds smooth random motion, the same on
//   every playback. size is the seconds between changes of direction, and
//   strength is in the channel's unit, or in degrees for rotations.
export const CYCLE_MODES = [ 'repeat', 'offset', 'mirror' ];
export const MODIFIERS = {
	cycles: { mode: 'repeat', before: true, after: true },
	noise: { strength: .1, size: .5, seed: 0 },
	stepped: { step: 1 / 12 }
};

const IDENTITY = [ 0, 0, 0, 1 ], euler = new Euler(), quaternion = new Quaternion();
const isRotation = target => target.property === 'rotation' && [ 'object', undefined ].includes( target.kind );

export function checkModifiers( modifiers ) {

	return modifiers.map( ( { type, mute, ...settings } ) => {

		const known = Object.hasOwn( MODIFIERS, type ) && MODIFIERS[ type ];
		if ( ! known ) throw new Error( `Modifier type must be one of: ${ Object.keys( MODIFIERS ).join( ', ' ) }.` );
		for ( const [ name, value ] of Object.entries( settings ) ) {

			if ( ! Object.hasOwn( known, name ) ) throw new Error( `Unknown ${ type } setting: ${ name }.` );
			if ( typeof value !== typeof known[ name ] || typeof value === 'number' && ! Number.isFinite( value ) ) throw new Error( `${ type } ${ name } must be a ${ typeof known[ name ] }.` );

		}
		const full = { type, ...known, ...settings, ...( mute ? { mute: true } : {} ) };
		if ( type === 'cycles' && ! CYCLE_MODES.includes( full.mode ) ) throw new Error( `mode must be one of: ${ CYCLE_MODES.join( ', ' ) }.` );
		if ( type === 'noise' && ! ( full.size > 0 ) || type === 'stepped' && ! ( full.step > 0 ) ) throw new Error( `${ type } ${ type === 'noise' ? 'size' : 'step' } must be more than 0.` );
		return full;

	} );

}

// Smooth noise from -1 to 1 that depends only on its arguments.
function noise( at, seed ) {

	const corner = index => {

		let hash = Math.imul( index ^ Math.imul( seed + 1, 0x9e3779b1 ), 0x85ebca6b );
		hash = Math.imul( hash ^ hash >>> 13, 0xc2b2ae35 );
		return ( ( hash ^ hash >>> 16 ) >>> 0 ) / 0xffffffff * 2 - 1;

	};
	const index = Math.floor( at ), t = at - index;
	return MathUtils.lerp( corner( index ), corner( index + 1 ), t * t * ( 3 - 2 * t ) );

}

function cycled( keys, time, { mode, before = true, after = true }, turned ) {

	const first = keys[ 0 ], last = keys.at( - 1 ), length = last.time - first.time;
	if ( ! ( length > 1e-9 ) || time < first.time && ! before || time > last.time && ! after || time >= first.time && time <= last.time ) return valueAt( keys, time, turned );
	const turn = Math.floor( ( time - first.time ) / length );
	let local = time - first.time - turn * length;
	if ( mode === 'mirror' && turn % 2 ) local = length - local;
	const value = valueAt( keys, first.time + local, turned );
	if ( mode !== 'offset' ) return value;
	// Each cycle starts where the last one ended, as a walk does.
	if ( turned ) {

		const [ x, y, z, w ] = first.value, step = multiplyQuaternions( last.value, [ - x, - y, - z, w ] );
		let total = IDENTITY;
		const once = turn < 0 ? slerpArrays( IDENTITY, step, - 1 ) : step;
		for ( let i = 0; i < Math.min( 1000, Math.abs( turn ) ); i ++ ) total = multiplyQuaternions( once, total );
		return multiplyQuaternions( total, value );

	}
	if ( Number.isFinite( value ) ) return value + ( last.value - first.value ) * turn;
	return Array.isArray( value ) ? value.map( ( item, i ) => item + ( last.value[ i ] - first.value[ i ] ) * turn ) : value;

}

// What a track shows at a source time, with its modifiers.
export function trackValue( track, time ) {

	const { keys, target, modifiers } = track, turned = target.property === 'quaternion';
	if ( ! modifiers?.length || ! keys.length ) return valueAt( keys, time, turned );
	const active = type => modifiers.filter( modifier => modifier.type === type && ! modifier.mute );
	for ( const { step } of active( 'stepped' ) ) time = Math.floor( time / step + 1e-6 ) * step;
	const cycles = active( 'cycles' )[ 0 ];
	let value = cycles ? cycled( keys, time, cycles, turned ) : valueAt( keys, time, turned );
	for ( const { strength, size, seed } of active( 'noise' ) ) {

		const shake = part => strength * noise( time / size, seed * 31 + part );
		if ( turned ) value = multiplyQuaternions( value, quaternion.setFromEuler( euler.set( ...[ 0, 1, 2 ].map( part => shake( part ) * MathUtils.DEG2RAD ), 'XYZ' ) ).toArray() );
		else {

			const unit = isRotation( target ) ? MathUtils.DEG2RAD : 1;
			if ( Number.isFinite( value ) ) value += shake( target.component ?? 0 ) * unit;
			else if ( Array.isArray( value ) && value.every( Number.isFinite ) ) value = value.map( ( item, part ) => item + shake( part ) * unit );

		}

	}
	return value;

}

// Curves to draw and edit. A number is one curve, a vector one for each part,
// and a rotation three, in degrees. Quaternions show as XYZ Euler angles.
export function curveParts( track ) {

	const { value } = track.keys[ 0 ] ?? {};
	if ( track.target.property === 'quaternion' ) return [ 0, 1, 2 ];
	if ( Number.isFinite( value ) ) return [ undefined ];
	return Array.isArray( value ) && value.every( Number.isFinite ) ? value.map( ( _, part ) => part ) : [];

}

export const curveUnit = target => target.property === 'quaternion' || isRotation( target ) ? MathUtils.RAD2DEG : 1;

// A track value as a list of numbers in the curves' units. near is the list
// just before it, so that angles go on past 180 degrees instead of jumping.
export function toCurve( target, value, near ) {

	const unit = curveUnit( target );
	if ( target.property !== 'quaternion' ) return [ value ].flat().map( item => item * unit );
	const angles = euler.setFromQuaternion( quaternion.fromArray( value ), 'XYZ' ).toArray().slice( 0, 3 ).map( item => item * unit );
	if ( ! near ) return angles;
	const wrap = list => list.map( ( item, i ) => item + Math.round( ( near[ i ] - item ) / 360 ) * 360 );
	// The same rotation has a second set of angles.
	const choices = [ wrap( angles ), wrap( [ angles[ 0 ] + 180, 180 - angles[ 1 ], angles[ 2 ] + 180 ] ) ];
	const away = list => list.reduce( ( sum, item, i ) => sum + Math.abs( item - near[ i ] ), 0 );
	return away( choices[ 0 ] ) <= away( choices[ 1 ] ) ? choices[ 0 ] : choices[ 1 ];

}

// The track value for numbers from toCurve(). example gives its shape.
export function fromCurve( target, numbers, example ) {

	const values = numbers.map( item => item / curveUnit( target ) );
	if ( target.property === 'quaternion' ) return quaternion.setFromEuler( euler.set( ...values, 'XYZ' ) ).toArray();
	return Array.isArray( example ) ? values : values[ 0 ];

}

const chains = new WeakMap(); // keys -> their curve values

// Every key's curve values, with angles unwound from one key to the next.
export function keyCurves( track ) {

	let chain = chains.get( track.keys );
	if ( chain?.length !== track.keys.length ) {

		let near;
		chain = track.keys.map( key => near = toCurve( track.target, key.value, near ) );
		chains.set( track.keys, chain );

	}
	return chain;

}

// Replace a channel's modifiers. An empty list removes them.
export function setModifiers( doc, stripId, channel, modifiers ) {

	const clip = doc.clips.find( clip => clip.id === stripId );
	const track = clip && clipTracks( doc, clip ).find( track => targetId( track.target ) === channel );
	if ( ! track ) throw new Error( 'This strip has no keyframes on that channel.' );
	if ( modifiers.length ) track.modifiers = checkModifiers( modifiers );
	else delete track.modifiers;
	return track;

}
