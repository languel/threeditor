import assert from 'node:assert/strict';
import test from 'node:test';
import { curveOrigin, curvePoint, looksSmooth, simplifyCurve } from '../editor/js/modeling/CurveSimplify.js';
import { simplifyStations } from '../editor/js/modeling/SculptBrush.js';

const drawn = ( points, closed = false ) => ( closed ? points : points.slice( 1 ) ).flatMap( ( _, i ) => [ 0, .1, .2, .3, .4, .5, .6, .7, .8, .9 ].map( u => curvePoint( points, i, u, closed ) ) );
const turn = line => Math.max( ...line.slice( 2 ).map( ( c, i ) => {

	const [ a, b ] = [ line[ i ], line[ i + 1 ] ], angle = Math.atan2( c[ 1 ] - b[ 1 ], c[ 0 ] - b[ 0 ] ) - Math.atan2( b[ 1 ] - a[ 1 ], b[ 0 ] - a[ 0 ] );
	return Math.abs( Math.atan2( Math.sin( angle ), Math.cos( angle ) ) ) * 180 / Math.PI;

} ) );
const arc = Array.from( { length: 90 }, ( _, i ) => [ 150 - 150 * Math.cos( i / 89 * Math.PI ), 150 * Math.sin( i / 89 * Math.PI ) ] );
const offCircle = point => Math.abs( Math.hypot( point[ 0 ] - 150, point[ 1 ] ) - 150 );

test( 'a simplified arc has few points and stays round', () => {

	const kept = simplifyCurve( arc, { tolerance: 3 } );
	assert.ok( kept.length < 10 && kept[ 0 ] === 0 && kept.at( - 1 ) === 89 );
	const line = drawn( kept.map( i => arc[ i ] ) );
	assert.ok( Math.max( ...line.map( offCircle ) ) < 3.2 );
	assert.ok( turn( line ) < 8 );

} );

test( 'many passes of the brush stay as close to the original as one', () => {

	let line = arc;
	const origin = curveOrigin( arc, false, true );
	for ( let pass = 0; pass < 5; pass ++ ) for ( let i = 0; i < 90; i += 3 ) {

		const stations = simplifyStations( line, arc[ i ], 50, .5, false, undefined, origin );
		if ( ! stations ) continue;
		line = stations.map( ( { index } ) => line[ index ] );
		origin.at = stations.map( ( { index } ) => origin.at[ index ] );

	}
	assert.ok( line.length < 14 );
	assert.ok( Math.max( ...drawn( line ).map( offCircle ) ) < 3.2 );

} );

test( 'corners keep the points they need, and closed curves close', () => {

	const corner = [ ...Array.from( { length: 40 }, ( _, i ) => [ i * 5, 0 ] ), ...Array.from( { length: 40 }, ( _, i ) => [ 195, i * 5 + 5 ] ) ];
	const line = drawn( simplifyCurve( corner, { tolerance: 3 } ).map( i => corner[ i ] ) );
	assert.ok( Math.min( ...line.map( point => Math.hypot( point[ 0 ] - 195, point[ 1 ] ) ) ) < 4 );
	const circle = Array.from( { length: 80 }, ( _, i ) => [ 150 + 150 * Math.cos( i / 40 * Math.PI ), 150 * Math.sin( i / 40 * Math.PI ) ] );
	const kept = simplifyCurve( circle, { tolerance: 3, closed: true } );
	assert.ok( kept.length >= 4 && kept.length < 14 );
	assert.ok( Math.max( ...drawn( kept.map( i => circle[ i ] ), true ).map( offCircle ) ) < 3.2 );
	assert.equal( looksSmooth( circle, true ), true );
	assert.equal( looksSmooth( [ [ 0, 0 ], [ 100, 0 ], [ 100, 100 ], [ 0, 100 ] ], true ), false );

} );
