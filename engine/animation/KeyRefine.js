import { slerpArrays, valueAt } from './TimelineData.js';
import { reduceSamples } from './KeyBake.js';
import { chosenKeys } from './TimelineKeys.js';

const numeric = value => Number.isFinite( value ) || Array.isArray( value ) && value.every( Number.isFinite );
const isTurn = track => track.target.property === 'quaternion';

// The average of a curve around a time, over about size seconds.
function average( keys, time, size, turned ) {

	let sum, total = 0;
	for ( let i = - 6; i <= 6; i ++ ) {

		const weight = Math.exp( - ( ( i / 3 ) ** 2 ) / 2 ), value = [ valueAt( keys, time + i / 6 * size, turned ) ].flat();
		sum ??= value.map( () => 0 );
		const sign = turned && value.reduce( ( dot, item, part ) => dot + item * sum[ part ], 0 ) < 0 ? - 1 : 1;
		value.forEach( ( item, part ) => { sum[ part ] += item * weight * sign; } );
		total += weight;

	}
	if ( ! turned ) return sum.map( item => item / total );
	const length = Math.hypot( ...sum ) || 1;
	return sum.map( item => item / length );

}

// Move keys toward the curve's average around them, or away from it. amount 1
// is as smooth as size allows, and below 0 exaggerates: -0.5 makes every
// departure from the average half as large again.
export function smoothKeys( doc, groups, { amount = .5, size = .25 } = {} ) {

	if ( ! Number.isFinite( amount ) || ! ( size > 0 ) ) throw new Error( 'Choose a finite amount and a size of more than 0 seconds.' );
	for ( const { track, keys } of chosenKeys( doc, groups ) ) {

		const turned = isTurn( track ), before = track.keys;
		track.keys = before.map( key => {

			if ( ! keys.has( key ) || ! numeric( key.value ) ) return key;
			const smooth = average( before, key.time, size, turned ), own = [ key.value ].flat();
			const value = turned ? slerpArrays( own, smooth, amount ) : own.map( ( item, part ) => item + ( smooth[ part ] - item ) * amount );
			return { ...key, value: Array.isArray( key.value ) ? value : value[ 0 ] };

		} );

	}
	return groups;

}

// Remove chosen keys that a straight line between the others recreates within
// angle degrees, or within distance as a share of how far the channel moves.
export function simplifyKeys( doc, groups, { angle = 1, distance = .01 } = {} ) {

	return chosenKeys( doc, groups ).map( ( { clip, channel, track, keys } ) => {

		const list = track.keys.filter( key => keys.has( key ) && numeric( key.value ) );
		if ( list.length < 3 ) return { strip: clip.id, channel, times: new Set( list.map( key => key.time ) ) };
		const values = list.map( key => [ key.value ].flat() );
		const reach = Math.hypot( ...values[ 0 ].map( ( _, part ) => {

			const line = values.map( value => value[ part ] );
			return line.reduce( ( a, b ) => Math.max( a, b ) ) - line.reduce( ( a, b ) => Math.min( a, b ) );

		} ) );
		const kept = new Set( reduceSamples( list.map( key => key.time ), values, isTurn( track ) ? angle * Math.PI / 180 : Math.max( reach * distance, 1e-7 ), isTurn( track ) ).map( i => list[ i ] ) );
		// A stretch that never changes still needs its last key if others follow.
		if ( track.keys.at( - 1 ) !== list.at( - 1 ) ) kept.add( list.at( - 1 ) );
		track.keys = track.keys.filter( key => ! keys.has( key ) || ! numeric( key.value ) || kept.has( key ) );
		return { strip: clip.id, channel, times: new Set( [ ...kept ].map( key => key.time ) ) };

	} );

}
