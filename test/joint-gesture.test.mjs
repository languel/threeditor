import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readJointStroke } from '../editor/js/physics/JointGesture.js';

// A hand is never quite steady, and never quite the same.
let seed = 1;
const shake = () => ( ( seed = seed * 16807 % 2147483647 ) / 2147483647 - .5 ) * 2;
const draw = ( count, point ) => Array.from( { length: count }, ( _, i ) => point( i / ( count - 1 ) ).map( value => value + shake() ) );
const circle = ( turns, radius ) => draw( 80, u => [ 200 + Math.cos( u * turns * 2 * Math.PI ) * radius, 200 + Math.sin( u * turns * 2 * Math.PI ) * radius ] );

test( 'a tap and a circle are pins, and more circles tell which way to turn', () => {

	assert.equal( readJointStroke( [ [ 5, 5 ] ] ).kind, 'pin' );
	assert.equal( readJointStroke( [ [ 5, 5 ], [ 7, 8 ] ] ).kind, 'pin' );
	for ( const radius of [ 12, 40 ] ) {

		const once = readJointStroke( circle( 1, radius ) ), twice = readJointStroke( circle( - 2.2, radius ) );
		assert.equal( once.kind, 'pin' );
		assert.ok( Math.abs( once.turns ) < 1.4 );
		assert.equal( twice.kind, 'pin' );
		assert.ok( twice.turns < - 1.7 );
		assert.ok( Math.hypot( once.center[ 0 ] - 200, once.center[ 1 ] - 200 ) < 4 );

	}

} );

test( 'zigzags and coils are springs, at any angle', () => {

	for ( const angle of [ 0, .7, 1.6, 3 ] ) {

		const turn = ( [ x, y ] ) => [ 300 + x * Math.cos( angle ) - y * Math.sin( angle ), 300 + x * Math.sin( angle ) + y * Math.cos( angle ) ];
		assert.equal( readJointStroke( draw( 120, u => turn( [ u * 200, Math.abs( ( u * 5 ) % 1 - .5 ) * 60 ] ) ) ).kind, 'spring' );
		assert.equal( readJointStroke( draw( 160, u => turn( [ u * 220 + Math.cos( u * 40 ) * 18, Math.sin( u * 40 ) * 18 ] ) ) ).kind, 'spring' );

	}

} );

test( 'lines are straight or loose, and scribbles are glue', () => {

	assert.equal( readJointStroke( draw( 60, u => [ u * 300, u * 90 ] ) ).kind, 'line' );
	assert.equal( readJointStroke( [ [ 0, 0 ], [ 300, 10 ] ] ).kind, 'line' );
	const rope = readJointStroke( draw( 60, u => [ u * 300, Math.sin( u * Math.PI ) * 70 ] ) );
	assert.equal( rope.kind, 'rope' );
	assert.ok( rope.slack > 1.08 && rope.slack < 1.3 );
	assert.equal( readJointStroke( draw( 90, u => [ Math.abs( ( u * 4 ) % 1 - .5 ) * 80, u * 14 ] ) ).kind, 'glue' );

} );
