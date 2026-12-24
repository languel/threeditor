import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Quaternion, Vector3 } from 'three';
import { loopStrips } from '../engine/animation/KeyLoop.js';
import { relaxKeys, simplifyKeys, smoothKeys } from '../engine/animation/KeyRefine.js';
import { valueAt } from '../engine/animation/TimelineData.js';
import { findKeys } from '../engine/animation/TimelineKeys.js';

const target = property => ( { kind: 'object', object: 'x', property } );
const track = ( property, keys, interpolation = 'linear' ) => ( { target: target( property ), keys: keys.map( ( [ time, value, rest ] ) => ( { time, value, interpolation, ...rest } ) ) } );
const doc = ( duration, ...tracks ) => ( { fps: 30, clips: [ { id: 'a', name: 'A', start: 0, duration, tracks } ] } );
const all = data => findKeys( data, { strips: [ 'a' ] } );
const near = ( a, b, within, text ) => [ a ].flat().forEach( ( item, i ) => assert.ok( Math.abs( item - [ b ].flat()[ i ] ) <= within, `${ text }: ${ a } is not ${ b }` ) );
const spin = time => new Quaternion().setFromAxisAngle( new Vector3( 1, 2, 3 ).normalize(), .4 + time * .6 ).toArray();
// Recorded gestures have a key on each frame and stop one short of the clip's end.
const recorded = ( property, value, seconds = 3 ) => track( property, Array.from( { length: seconds * 30 }, ( _, i ) => [ i / 30, value( i / 30 ) ] ) );
const path = time => [ Math.sin( time * 1.3 ) * 2, time * .5, Math.cos( time ) ];

for ( const mode of [ 'end', 'start', 'middle' ] ) test( `a recorded loop meets in place and speed, for every channel: ${ mode }`, () => {

	const data = doc( 3, recorded( 'position', path ), recorded( 'quaternion', spin ), recorded( 'rotation', time => [ time * 2.2, 0, .1 * time ] ) );
	const before = structuredClone( data );
	assert.equal( loopStrips( data, [ 'a' ], { mode, blend: 1 } ), 3 );
	for ( const [ n, { keys, target: { property } } ] of data.clips[ 0 ].tracks.entries() ) {

		const turned = property === 'quaternion', at = time => {

			const value = valueAt( keys, time, turned );
			return turned && value[ 3 ] < 0 ? value.map( item => - item ) : value;

		};
		assert.equal( keys.at( - 1 ).time, 3 );
		if ( property === 'rotation' ) near( ( at( 3 )[ 0 ] - at( 0 )[ 0 ] ) / ( 2 * Math.PI ) % 1, 0, 1e-6, 'whole turns' );
		else near( at( 3 ), at( 0 ), 1e-6, property );
		const pace = ( a, b ) => at( b ).map( ( item, i ) => ( item - at( a )[ i ] ) * 30 );
		near( pace( 3 - 1 / 30, 3 ), pace( 0, 1 / 30 ), mode === 'end' ? .2 : .5, property + ' speed' ); // a frame apart, so the bend shows
		// The rest of the motion stays.
		const middle = { end: 1, start: 2.5, middle: 1.5 }[ mode ];
		near( valueAt( keys, middle, turned ), valueAt( before.clips[ 0 ].tracks[ n ].keys, middle, turned ), 1e-9, 'kept' );

	}

} );

test( 'a few keys change only at the seam, and round curves share a slope there', () => {

	const data = doc( 2, track( 'position', [ [ 0, [ 0, 0, 0 ] ], [ .5, [ 1, 2, 0 ] ], [ 1.5, [ - 1, 3, 0 ] ], [ 2, [ 5, 5, 5 ] ] ], 'bezier' ), track( 'color', [ [ 0, '#ff0000' ], [ 1, '#00ff00' ] ] ), track( 'intensity', [ [ 0, 1 ], [ 2, 4 ] ] ) );
	loopStrips( data, [ 'a' ] );
	const [ { keys }, color, light ] = data.clips[ 0 ].tracks;
	assert.deepEqual( keys.map( key => key.value ), [ [ 0, 0, 0 ], [ 1, 2, 0 ], [ - 1, 3, 0 ], [ 0, 0, 0 ] ] );
	assert.deepEqual( keys[ 0 ].outTangent, keys[ 3 ].inTangent );
	assert.ok( keys[ 0 ].outTangent[ 0 ] > 0 );
	assert.equal( color.keys[ 1 ].value, '#ff0000' );
	assert.equal( light.keys[ 1 ].value, 1 );

} );

test( 'back and forth plays the motion again backwards', () => {

	const data = doc( 2, track( 'intensity', [ [ 0, 0, { interpolation: 'bezier', handles: 'free', outTangent: 3, inTangent: 1 } ], [ .5, 4 ], [ 2, 1 ] ] ) ), before = structuredClone( data );
	loopStrips( data, [ 'a' ], { mode: 'mirror' } );
	assert.equal( data.clips[ 0 ].duration, 4 );
	for ( const time of [ 0, .2, .4, .5, 1, 1.7, 2 ] ) for ( const at of [ time, 4 - time ] ) near( valueAt( data.clips[ 0 ].tracks[ 0 ].keys, at ), valueAt( before.clips[ 0 ].tracks[ 0 ].keys, time ), 1e-9, 'at ' + at );

} );

test( 'relax evens the speed and keeps the path, its ends and the times', () => {

	const eased = time => time * time, data = doc( 1, track( 'position', Array.from( { length: 11 }, ( _, i ) => [ i / 10, [ eased( i / 10 ), 2 * eased( i / 10 ), 0 ] ] ) ) );
	relaxKeys( data, all( data ), { amount: 1 } );
	const { keys } = data.clips[ 0 ].tracks[ 0 ];
	keys.forEach( ( key, i ) => near( key.value, [ i / 10, i / 5, 0 ], 1e-6, 'even' ) );
	assert.deepEqual( keys.map( key => key.time ), Array.from( { length: 11 }, ( _, i ) => i / 10 ) );
	const one = doc( 1, track( 'intensity', [ [ 0, 0 ], [ .5, 9 ], [ 1, 10 ] ] ) );
	relaxKeys( one, [ { ...all( one )[ 0 ], times: new Set( [ .5 ] ) } ], { amount: 1 } );
	near( one.clips[ 0 ].tracks[ 0 ].keys[ 1 ].value, 5, 1e-6, 'between the keys around it' );

} );

test( 'round simplify needs fewer keys and stays within its distance', () => {

	const straight = doc( 3, recorded( 'position', path ) ), round = structuredClone( straight ), { keys } = structuredClone( straight ).clips[ 0 ].tracks[ 0 ];
	simplifyKeys( straight, all( straight ) );
	const left = simplifyKeys( round, all( round ), { round: true } ), after = round.clips[ 0 ].tracks[ 0 ].keys;
	assert.ok( after.length < straight.clips[ 0 ].tracks[ 0 ].keys.length / 2, String( after.length ) );
	assert.equal( left[ 0 ].times.size, after.length );
	for ( const key of keys ) assert.ok( Math.hypot( ...valueAt( after, key.time ).map( ( item, part ) => item - key.value[ part ] ) ) < .06 );
	// Smoothing turns hand-set handles along with the curve.
	smoothKeys( round, all( round ), { amount: .5, size: .1 } );
	near( valueAt( round.clips[ 0 ].tracks[ 0 ].keys, 1.5 ), path( 1.5 ), .06, 'smooth' );

} );
