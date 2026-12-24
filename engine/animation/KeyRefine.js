import { handleSlope, slerpArrays, valueAt } from './TimelineData.js';
import { reduceSamples } from './KeyBake.js';
import { chosenKeys } from './TimelineKeys.js';

const numeric = value => Number.isFinite( value ) || Array.isArray( value ) && value.every( Number.isFinite );
const isTurn = track => track.target.property === 'quaternion';

const shaped = ( key, list ) => Array.isArray( key.value ) ? list : list[ 0 ];
const slopes = ( keys, index, side ) => Array.isArray( keys[ index ].value ) ? keys[ index ].value.map( ( _, part ) => handleSlope( keys, index, side, part ) ) : [ handleSlope( keys, index, side ) ];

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
			const next = { ...key, value: Array.isArray( key.value ) ? value : value[ 0 ] };
			if ( turned || ! [ 'aligned', 'free' ].includes( key.handles ) ) return next;
			// Handles set by hand turn with the curve.
			const reach = size / 12, ahead = average( before, key.time + reach, size ), behind = average( before, key.time - reach, size );
			for ( const [ name, side ] of [ [ 'inTangent', 'in' ], [ 'outTangent', 'out' ] ] ) next[ name ] = shaped( key, slopes( before, before.indexOf( key ), side ).map( ( slope, part ) => slope + ( ( ahead[ part ] - behind[ part ] ) / 2 / reach - slope ) * amount ) );
			return next;

		} );

	}
	return groups;

}

// Even out the speed between chosen keys. Each run of them, from the key before
// it to the key after it, keeps its path, its times and its ends, and the keys
// slide along the path toward a steady pace. amount 1 is a constant speed.
export function relaxKeys( doc, groups, { amount = .5 } = {} ) {

	if ( ! ( amount >= 0 && amount <= 1 ) ) throw new Error( 'Choose an amount from 0 to 1.' );
	for ( const { track, keys } of chosenKeys( doc, groups ) ) {

		const turned = isTurn( track ), before = track.keys, free = key => keys.has( key ) && numeric( key.value ), next = before.slice();
		for ( let i = 0; i < before.length; i ++ ) {

			if ( ! free( before[ i ] ) ) continue;
			let last = i;
			while ( last + 1 < before.length && free( before[ last + 1 ] ) ) last ++;
			const from = i && numeric( before[ i - 1 ].value ) ? i - 1 : i, to = last + 1 < before.length && numeric( before[ last + 1 ].value ) ? last + 1 : last;
			relaxRun( before, next, from, to, amount, turned );
			i = last;

		}
		track.keys = next;

	}
	return groups;

}

function relaxRun( keys, next, from, to, amount, turned ) {

	if ( to - from < 2 ) return;
	// How far the curve has gone at times along it.
	const steps = to - from > 200 ? 2 : 12, at = [ keys[ from ].time ], gone = [ 0 ], first = [];
	let last = [ keys[ from ].value ].flat();
	for ( let i = from; i < to; i ++ ) {

		first[ i ] = gone.length - 1;
		for ( let step = 1; step <= steps; step ++ ) {

			const time = keys[ i ].time + ( keys[ i + 1 ].time - keys[ i ].time ) * step / steps, value = [ step === steps ? keys[ i + 1 ].value : valueAt( keys, time, turned ) ].flat();
			const away = turned ? 2 * Math.acos( Math.min( 1, Math.abs( value.reduce( ( dot, item, part ) => dot + item * last[ part ], 0 ) ) ) ) : Math.hypot( ...value.map( ( item, part ) => item - last[ part ] ) );
			at.push( time );
			gone.push( gone.at( - 1 ) + away );
			last = value;

		}

	}
	const length = gone.at( - 1 ), start = keys[ from ].time, span = keys[ to ].time - start;
	if ( ! ( length > 1e-9 ) ) return;
	let n = 0;
	for ( let i = from + 1; i < to; i ++ ) {

		const own = gone[ first[ i ] ], reach = own + ( length * ( keys[ i ].time - start ) / span - own ) * amount;
		while ( n < gone.length - 2 && gone[ n + 1 ] < reach ) n ++;
		const step = gone[ n + 1 ] - gone[ n ], time = at[ n ] + ( at[ n + 1 ] - at[ n ] ) * ( step ? ( reach - gone[ n ] ) / step : 0 );
		const { inTangent, outTangent, ...key } = keys[ i ], { value } = keys[ i ];
		next[ i ] = { ...key, value: valueAt( keys, time, turned ) ?? value };
		if ( key.handles || key.interpolation === 'bezier' ) next[ i ].handles = 'auto';

	}

}

// Remove chosen keys that a straight line between the others recreates within
// angle degrees, or within distance as a share of how far the channel moves.
// With round, a smooth curve joins the keys that stay instead, so fewer of them
// do. Quaternions have no such curves and keep straight steps.
export function simplifyKeys( doc, groups, { angle = 1, distance = .01, round = false } = {} ) {

	return chosenKeys( doc, groups ).map( ( { clip, channel, track, keys } ) => {

		const list = track.keys.filter( key => keys.has( key ) && numeric( key.value ) );
		if ( list.length < 3 ) return { strip: clip.id, channel, times: new Set( list.map( key => key.time ) ) };
		const values = list.map( key => [ key.value ].flat() );
		const reach = Math.hypot( ...values[ 0 ].map( ( _, part ) => {

			const line = values.map( value => value[ part ] );
			return line.reduce( ( a, b ) => Math.max( a, b ) ) - line.reduce( ( a, b ) => Math.min( a, b ) );

		} ) );
		if ( round && ! isTurn( track ) ) {

			track.keys = roundKeys( track.keys, new Set( list ), Math.max( reach * distance, 1e-7 ) );
			const left = new Set( track.keys.map( key => key.time ) );
			return { strip: clip.id, channel, times: new Set( list.map( key => key.time ).filter( time => left.has( time ) ) ) };

		}
		const kept = new Set( reduceSamples( list.map( key => key.time ), values, isTurn( track ) ? angle * Math.PI / 180 : Math.max( reach * distance, 1e-7 ), isTurn( track ) ).map( i => list[ i ] ) );
		// A stretch that never changes still needs its last key if others follow.
		if ( track.keys.at( - 1 ) !== list.at( - 1 ) ) kept.add( list.at( - 1 ) );
		track.keys = track.keys.filter( key => ! keys.has( key ) || ! numeric( key.value ) || kept.has( key ) );
		return { strip: clip.id, channel, times: new Set( [ ...kept ].map( key => key.time ) ) };

	} );

}

// Leave out keys that Bézier curves between the others can follow within
// distance. The keys beside a gap share one slope, so the curve has no corner.
function roundKeys( keys, chosen, distance ) {

	const kept = new Set(), bends = key => [ 'linear', 'bezier' ].includes( key.interpolation ?? 'linear' );
	keys.forEach( ( key, i ) => {

		if ( ! chosen.has( key ) || ! bends( key ) || ! chosen.has( keys[ i - 1 ] ) || ! chosen.has( keys[ i + 1 ] ) || ! bends( keys[ i - 1 ] ) ) kept.add( i );

	} );
	const fits = new Map(), fit = ( from, to ) => {

		const id = from + ' ' + to;
		if ( ! fits.has( id ) ) fits.set( id, fitSlopes( time => valueAt( keys, time ), keys[ from ].time, keys[ to ].time ) );
		return fits.get( id );

	};
	for ( ;; ) {

		const left = [ ...kept ].sort( ( a, b ) => a - b ), gap = n => left[ n + 1 ] > left[ n ] + 1;
		const next = left.map( ( i, n ) => {

			const key = keys[ i ], before = gap( n - 1 ), after = gap( n );
			if ( ! before && ! after ) return key;
			let into = before ? fit( left[ n - 1 ], i )[ 1 ] : slopes( keys, i, 'in' ), out = after ? fit( i, left[ n + 1 ] )[ 0 ] : slopes( keys, i, 'out' );
			if ( before && after ) into = out = into.map( ( slope, part ) => ( slope + out[ part ] ) / 2 );
			return { ...key, interpolation: after ? 'bezier' : key.interpolation, handles: before && after ? 'aligned' : 'free', inTangent: shaped( key, into ), outTangent: shaped( key, out ) };

		} );
		const before = kept.size;
		left.forEach( ( from, n ) => {

			let worst, most = distance;
			if ( gap( n ) ) for ( let i = from + 1; i < left[ n + 1 ]; i ++ ) {

				const value = [ valueAt( next, keys[ i ].time ) ].flat(), away = Math.hypot( ...[ keys[ i ].value ].flat().map( ( item, part ) => item - value[ part ] ) );
				if ( away > most ) [ worst, most ] = [ i, away ];

			}
			if ( worst !== undefined ) kept.add( worst );

		} );
		if ( kept.size === before ) return next;

	}

}

// The slopes at two times that make a cubic best follow valueOf( time ) between them.
export function fitSlopes( valueOf, from, to ) {

	const length = to - from, read = time => [ valueOf( time ) ].flat(), first = read( from ), last = read( to );
	let aa = 0, ab = 0, bb = 0;
	const a = first.map( () => 0 ), b = first.map( () => 0 ), count = 24;
	for ( let n = 1; n < count; n ++ ) {

		const u = n / count, out = u * ( 1 - u ) ** 2 * length, into = u * u * ( u - 1 ) * length, ease = u * u * ( 3 - 2 * u );
		aa += out * out; ab += out * into; bb += into * into;
		read( from + u * length ).forEach( ( value, part ) => {

			const rest = value - first[ part ] - ( last[ part ] - first[ part ] ) * ease;
			a[ part ] += out * rest;
			b[ part ] += into * rest;

		} );

	}
	const size = aa * bb - ab * ab;
	return [ a.map( ( value, part ) => ( value * bb - b[ part ] * ab ) / size ), b.map( ( value, part ) => ( value * aa - a[ part ] * ab ) / size ) ];

}
