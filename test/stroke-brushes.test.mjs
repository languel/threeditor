import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { atStations, curvePoint, resampleStations, sculptModifiers, simplifyStations } from '../editor/js/modeling/SculptBrush.js';

const line = Array.from( { length: 21 }, ( _, i ) => [ i * 10, 0 ] );

test( 'Simplify drops points under the brush and keeps the shape', () => {

	const stations = simplifyStations( line, [ 100, 0 ], 60, 1, false );
	const { points } = atStations( line, stations );
	assert.ok( points.length < line.length );
	assert.deepEqual( points[ 0 ], [ 0, 0 ] );
	assert.deepEqual( points.at( - 1 ), [ 200, 0 ] );
	assert.ok( points.every( point => point[ 1 ] === 0 ) );
	assert.equal( simplifyStations( line, [ 1000, 1000 ], 60, 1, false ), null );

} );

test( 'Resample adds evenly spaced points under the brush and carries stroke samples', () => {

	const sparse = [ [ 0, 0 ], [ 100, 0 ], [ 200, 0 ] ];
	const samples = [ { radius: 1, opacity: 1 }, { radius: 3, opacity: .5 }, { radius: 1, opacity: 1 } ];
	const stations = resampleStations( sparse, [ 100, 0 ], 80, 1, false );
	const next = atStations( sparse, stations, samples );
	assert.ok( next.points.length > sparse.length );
	assert.equal( next.points.length, next.samples.length );
	assert.ok( next.samples.every( sample => sample.radius >= 1 && sample.radius <= 3 ) );
	assert.deepEqual( next.points.at( - 1 ), [ 200, 0 ] );

} );

test( 'Cmd gives the opposite brush, or runs the brush backwards; Shift smooths; Option is left alone', () => {

	assert.deepEqual( sculptModifiers( 'simplify', { metaKey: true } ), { tool: 'resample', invert: 1 } );
	assert.deepEqual( sculptModifiers( 'smooth', { ctrlKey: true } ), { tool: 'jitter', invert: 1 } );
	assert.deepEqual( sculptModifiers( 'relax', { metaKey: true } ), { tool: 'pinch', invert: 1 } );
	assert.deepEqual( sculptModifiers( 'pinch', { metaKey: true } ), { tool: 'pinch', invert: - 1 } );
	assert.deepEqual( sculptModifiers( 'thickness', { metaKey: true } ), { tool: 'thickness', invert: - 1 } );
	assert.deepEqual( sculptModifiers( 'push', { metaKey: true } ), { tool: 'push', invert: 1 } );
	assert.deepEqual( sculptModifiers( 'pinch', { altKey: true } ), { tool: 'pinch', invert: 1 } );
	assert.equal( sculptModifiers( 'push', { shiftKey: true } ).tool, 'smooth' );

} );

test( 'Resample on a smooth curve puts new points on the curve three.js draws', () => {

	const points = [ [ 0, 0, 0 ], [ 4, 3, 0 ], [ 9, 1, 2 ], [ 12, 6, 0 ], [ 6, 9, 1 ] ];
	for ( const closed of [ false, true ] ) {

		const curve = new THREE.CatmullRomCurve3( points.map( point => new THREE.Vector3( ...point ) ), closed );
		const segments = closed ? points.length : points.length - 1;
		for ( const [ index, u ] of [ [ 0, .3 ], [ 2, .5 ], [ segments - 1, .8 ] ] ) {

			const expected = curve.getPoint( ( index + u ) / segments ).toArray();
			curvePoint( points, index, u, closed ).forEach( ( value, axis ) => assert.ok( Math.abs( value - expected[ axis ] ) < 1e-9 ) );

		}

	}
	const { points: next } = atStations( points, [ { index: 1, fraction: 0 }, { index: 1, fraction: .5 } ], null, { closed: false } );
	assert.deepEqual( next[ 1 ], curvePoint( points, 1, .5, false ) );

} );
