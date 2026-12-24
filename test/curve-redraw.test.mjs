import assert from 'node:assert/strict';
import { test } from 'node:test';
import { trackValue } from '../engine/animation/TimelineCurves.js';
import { redrawTrack } from '../editor/js/animation/CurveSculpt.js';
import { redrawStretch, spliceStretch } from '../editor/js/modeling/CurveRedraw.js';

const line = Array.from( { length: 11 }, ( _, i ) => [ i * 10, 0 ] );
const bump = ( from, to, height = 30 ) => Array.from( { length: 21 }, ( _, i ) => [ from + ( to - from ) * i / 20, height * Math.sin( Math.PI * i / 20 ) ] );
const redraw = ( points, closed, drawn ) => {

	const stretch = redrawStretch( points, closed, drawn );
	return { stretch, points: spliceStretch( points, closed, stretch, stretch.drawn ) };

};

test( 'A line drawn over a curve replaces that stretch and joins it at both ends', () => {

	const { points } = redraw( line, false, bump( 22, 71 ).map( ( [ x, y ] ) => [ x, y + 6 ] ) );
	assert.deepEqual( points.slice( 0, 4 ), [ [ 0, 0 ], [ 10, 0 ], [ 20, 0 ], [ 22, 0 ] ] );
	assert.deepEqual( points.slice( - 3 ), [ [ 80, 0 ], [ 90, 0 ], [ 100, 0 ] ] );
	assert.ok( Math.max( ...points.map( point => point[ 1 ] ) ) > 30 );

} );

test( 'The direction of the stroke does not matter', () => {

	assert.deepEqual( redraw( line, false, bump( 71, 22 ) ).points.map( point => point.map( value => + value.toFixed( 6 ) + 0 ) ),
		redraw( line, false, bump( 22, 71 ) ).points.map( point => point.map( value => + value.toFixed( 6 ) + 0 ) ) );

} );

test( 'Drawing past an end makes an open curve longer', () => {

	const on = redraw( line, false, [ [ 90, 0 ], [ 110, 10 ], [ 140, 20 ] ] ).points;
	assert.deepEqual( on.at( - 1 ), [ 140, 20 ] );
	assert.deepEqual( on[ 0 ], [ 0, 0 ] );
	const back = redraw( line, false, [ [ - 2, 0 ], [ - 20, 5 ], [ - 40, 5 ] ] ).points;
	assert.deepEqual( back.slice( 0, 4 ), [ [ - 40, 5 ], [ - 20, 5 ], [ - 2, 0 ], [ 10, 0 ] ] );

} );

test( 'On a closed curve the stroke replaces the side it was drawn on', () => {

	const circle = Array.from( { length: 40 }, ( _, i ) => [ 100 * Math.cos( i * Math.PI / 20 ), 100 * Math.sin( i * Math.PI / 20 ) ] );
	// Across the start of the loop, from 30 degrees back to -30, pushed outward.
	const drawn = Array.from( { length: 21 }, ( _, i ) => {

		const angle = Math.PI / 6 * ( 1 - i / 10 ), out = 100 + 40 * Math.sin( Math.PI * i / 20 );
		return [ out * Math.cos( angle ), out * Math.sin( angle ) ];

	} );
	const { points } = redraw( circle, true, drawn );
	assert.ok( Math.max( ...points.map( point => point[ 0 ] ) ) > 139 );
	assert.ok( points.some( ( [ x ] ) => x < - 99 ) );
	assert.ok( ! points.some( ( [ x, y ] ) => Math.abs( x - 100 ) < .01 && Math.abs( y ) < .01 ) );
	// All the way around.
	const around = Array.from( { length: 60 }, ( _, i ) => [ 120 * Math.cos( i / 59 * 2 * Math.PI ), 120 * Math.sin( i / 59 * 2 * Math.PI ) ] );
	const all = redraw( circle, true, around ).stretch;
	assert.ok( all.to - all.from > 39 );

} );

// Open, with its two ends 20 pixels apart at the right.
const almost = Array.from( { length: 61 }, ( _, i ) => { const a = .1 + ( 2 * Math.PI - .2 ) * i / 60; return [ 100 * Math.cos( a ), 100 * Math.sin( a ) ]; } );
const arc = ( from, to, out = 0 ) => Array.from( { length: 31 }, ( _, i ) => { const a = from + ( to - from ) * i / 30, r = 100 + out * Math.sin( Math.PI * i / 30 ); return [ r * Math.cos( a ), r * Math.sin( a ) ]; } );

test( 'Near the gap of an almost closed curve, the stroke stays on the end it began on', () => {

	// From 60 degrees before the last point, up to and past the first point.
	for ( let end = 5.5; end < 6.8; end += .05 ) for ( const out of [ 0, 25 ] ) {

		const { from, to } = redrawStretch( almost, false, arc( 5.2, end, out ) );
		assert.ok( from > 45 && to > from, `to ${ end.toFixed( 2 ) }: ${ from } to ${ to }` );

	}
	// The same from the other side.
	for ( let end = .8; end > - .5; end -= .05 ) {

		const { from, to } = redrawStretch( almost, false, arc( 1.1, end, 10 ) );
		assert.ok( from < to && to < 15, `to ${ end.toFixed( 2 ) }: ${ from } to ${ to }` );

	}

} );

test( 'A closed curve has no such place, and a stroke can still redraw almost all of a curve', () => {

	const circle = almost.slice( 0, - 1 );
	for ( let end = 5.5; end < 6.8; end += .05 ) {

		const { from, to } = redrawStretch( circle, true, arc( 5.2, end, 15 ) );
		assert.ok( to - from < 20 );

	}
	const { from, to } = redrawStretch( almost, false, arc( .15, 6.1, 30 ) );
	assert.ok( from < 2 && to > 58 );

} );

test( 'A line across a bend cuts it off', () => {

	const hairpin = [ ...Array.from( { length: 20 }, ( _, i ) => [ i * 10, 0 ] ), ...Array.from( { length: 20 }, ( _, i ) => [ 190 - i * 10, 60 ] ) ];
	const { from, to } = redrawStretch( hairpin, false, Array.from( { length: 11 }, ( _, i ) => [ 120, i * 6 ] ) );
	assert.ok( Math.abs( from - 12 ) < .1 && Math.abs( to - 27 ) < .1 );

} );

// 10 frames a second, 10 pixels a frame and 100 pixels a unit, with y down.
const view = { x: at => at * 100, y: value => - value * 100, time: x => x / 100, value: y => - y / 100, fps: 10 };
const clip = { id: 'a', start: 0, duration: 4, tracks: [] };
const target = { kind: 'object', property: 'position', object: 'o' };
const hill = ( from, to, height ) => Array.from( { length: to - from + 1 }, ( _, i ) => [ from + i, - 100 * height * Math.sin( Math.PI * i / ( to - from ) ) ] );
const same = ( a, b, parts, from = 0, to = 4 ) => {

	for ( let time = from; time <= to; time += .013 ) for ( const part of parts ) {

		const [ x, y ] = [ a, b ].map( track => [ trackValue( track, time ) ].flat()[ part ] );
		assert.ok( Math.abs( x - y ) < 1e-3, `part ${ part } at ${ time.toFixed( 3 ) }: ${ x } and ${ y }` );

	}

};

test( 'Redrawing X follows the line, and Y and Z keep their exact shape', () => {

	const track = { target, keys: [ [ 0, [ 0, 0, 1 ] ], [ 1.5, [ 0, 2, - 1 ] ], [ 2.6, [ 0, - 1, 3 ] ], [ 4, [ 0, 1, 0 ] ] ].map( ( [ time, value ] ) => ( { time, value, interpolation: 'bezier', handles: 'auto' } ) ) };
	const next = { target, keys: redrawTrack( track, clip, 0, view, hill( 100, 300, 1.5 ), 2 ) };
	same( track, next, [ 1, 2 ] );
	same( track, next, [ 0 ], 0, 1 );
	same( track, next, [ 0 ], 3, 4 );
	for ( let time = 1.4; time < 2.7; time += .1 ) assert.ok( Math.abs( trackValue( next, time )[ 0 ] - 1.5 * Math.sin( Math.PI * ( time - 1 ) / 2 ) ) < .03 );
	assert.ok( next.keys.length < 20 );
	assert.ok( track.keys.every( key => key.value[ 0 ] === 0 ) );

} );

test( 'Dense gesture keys stay on their frames, and linear curves stay linear', () => {

	const track = { target, keys: Array.from( { length: 41 }, ( _, i ) => ( { time: i / 10, value: [ 0, i % 3, 0 ], interpolation: 'linear' } ) ) };
	const keys = redrawTrack( track, clip, 0, view, hill( 100, 300, 1 ), 2 );
	assert.deepEqual( keys.map( key => key.time ), track.keys.map( key => key.time ) );
	assert.ok( keys.every( key => key.interpolation === 'linear' ) );
	assert.ok( Math.abs( keys[ 20 ].value[ 0 ] - 1 ) < .01 );
	same( track, { target, keys }, [ 1, 2 ] );

} );

test( 'A curve alone on its track drops the keys it replaces, and simplify leaves fewer', () => {

	const own = { ...target, component: 0 }, track = { target: own, keys: Array.from( { length: 41 }, ( _, i ) => ( { time: i / 10, value: i % 2 * .1, interpolation: 'linear' } ) ) };
	const fine = redrawTrack( track, clip, undefined, view, hill( 100, 300, 1 ), 2 ), rough = redrawTrack( track, clip, undefined, view, hill( 100, 300, 1 ), 2, { simplify: 10 } );
	assert.ok( fine.length < 41 && rough.length < fine.length );
	assert.ok( Math.abs( trackValue( { target: own, keys: rough }, 2 ) - 1 ) < .15 );

} );

test( 'Held keys and rotations take a key on each frame, and a reversed strip draws where the pointer is', () => {

	const held = { target, keys: [ 0, 2, 4 ].map( ( time, i ) => ( { time, value: [ 0, i, 0 ], interpolation: 'hold' } ) ) };
	const next = { target, keys: redrawTrack( held, clip, 0, view, hill( 100, 300, 1 ), 2 ) };
	same( held, next, [ 1, 2 ] );
	const track = { target: { ...target, component: 0 }, keys: [ 0, 4 ].map( time => ( { time, value: 0, interpolation: 'linear' } ) ) };
	const reversed = redrawTrack( track, { ...clip, reverse: true }, undefined, view, hill( 0, 200, 1 ), 1 );
	assert.ok( Math.abs( trackValue( { ...track, keys: reversed }, 3 ) - 1 ) < .05 );
	assert.ok( Math.abs( trackValue( { ...track, keys: reversed }, 1 ) ) < .05 );

} );
