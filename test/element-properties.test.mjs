import test from 'node:test';
import assert from 'node:assert/strict';
import { elementKinds, elementKind } from '../editor/js/modeling/ElementProperties.js';

const sample = radius => ( { radius, opacity: 1, normal: [ 0, 0, 1 ], right: [ 1, 0, 0 ], up: [ 0, 1, 0 ] } );
const stroke = () => ( { kind: 'path', points: [ [ 0, 0, 0 ], [ 1, 0, 0 ], [ 2, 0, 0 ] ], smooth: false, closed: false,
	pencilBrush: { color: '#000000', strength: 1, angle: 0, samples: [ sample( .1 ), sample( .2 ), sample( .3 ) ] } } );
const field = ( kind, key, list = 'fields' ) => elementKinds[ kind ][ list ].find( entry => entry.key === key );

test( 'element kinds follow the modeling data', () => {

	assert.equal( elementKind( { geometry: { userData: { modeling: stroke() } } } ), 'pencil' );
	assert.equal( elementKind( { geometry: { userData: { modeling: { kind: 'shape', points: [] } } } } ), 'shape' );
	assert.equal( elementKind( { geometry: { userData: {} } } ), undefined );

} );

test( 'stroke width scales every sample and keeps their variation', () => {

	const data = stroke();
	const width = field( 'pencil', 'width' );
	assert.ok( Math.abs( width.read( data ) - .4 ) < 1e-9 );
	width.write( data, .8 );
	assert.deepEqual( data.pencilBrush.samples.map( entry => Number( entry.radius.toFixed( 6 ) ) ), [ .2, .4, .6 ] );

} );

test( 'point width and opacity change only the selected points', () => {

	const data = stroke();
	field( 'pencil', 'width', 'points' ).write( data, [ 1 ], 1 );
	field( 'pencil', 'opacity', 'points' ).write( data, [ 0, 2 ], .5 );
	assert.deepEqual( data.pencilBrush.samples.map( entry => entry.radius ), [ .1, .5, .3 ] );
	assert.deepEqual( data.pencilBrush.samples.map( entry => entry.opacity ), [ .5, 1, .5 ] );
	assert.equal( field( 'pencil', 'opacity', 'points' ).read( data, [ 0, 1 ] ), .75 );

} );

test( 'tip angle is shown in degrees and stored in radians', () => {

	const data = stroke();
	field( 'pencil', 'angle' ).write( data, 90 );
	assert.ok( Math.abs( data.pencilBrush.angle - Math.PI / 2 ) < 1e-9 );
	assert.equal( field( 'pencil', 'angle' ).read( data ), 90 );

} );
