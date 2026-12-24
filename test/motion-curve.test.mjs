import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Matrix4, Vector3 } from 'three';
import { valueAt } from '../engine/animation/TimelineData.js';
import { motionKeys, motionLine, moveMotion, redrawMotion, sculptMotion, slideMotion } from '../editor/js/animation/MotionCurveEdit.js';

// Looking along z at 100 pixels a unit, with y down and depth kept.
const view = { project: ( { x, y } ) => [ 100 * x, - 100 * y ], unproject: ( [ x, y ], { z } ) => new Vector3( x / 100, - y / 100, z ) };
const clip = { id: 'a', start: 0, duration: 2, tracks: [] };
const motion = ( keys, more = {} ) => ( { track: { target: { kind: 'object', property: 'position', object: 'o' }, keys }, clip, fps: 30, near: 0, toWorld: () => new Matrix4(), ...more } );
const recorded = ( place, extra ) => motion( Array.from( { length: 61 }, ( _, i ) => ( { time: i / 30, value: place( i / 60 ), interpolation: 'linear', ...extra } ) ) );
const wave = recorded( t => [ 6 * t, Math.sin( 6 * t ), 2 ] );
const sparse = motion( [ 0, 1, 2 ].map( time => ( { time, value: [ 3 * time, time === 1 ? 2 : 0, 0 ], interpolation: 'bezier', handles: 'auto' } ) ) );
const away = ( a, b ) => Math.hypot( ...a.map( ( value, i ) => value - b[ i ] ) );
const near = ( a, b, reach = 1e-6 ) => assert.ok( away( a, b ) < reach, `${ a } is not ${ b }` );
const times = ( { track } ) => track.keys.map( key => key.time );

test( 'Keys and path sit where the object is, in a moved parent and a moved strip', () => {

	const toWorld = () => new Matrix4().makeRotationY( Math.PI / 2 ).setPosition( 10, 0, 0 );
	const own = motion( sparse.track.keys, { toWorld } );
	near( motionKeys( own )[ 1 ].world.toArray(), [ 10, 2, - 3 ] );
	assert.equal( motionLine( own ).length, 61 );
	const moved = moveMotion( own, view, new Set( [ 1 ] ), [ 100, - 50 ] );
	near( moved[ 1 ].value, [ 3, 2.5, 1 ] );
	assert.equal( moved[ 0 ], own.track.keys[ 0 ] );

} );

test( 'A strip that repeats shows and edits the cycle at the playhead', () => {

	const own = motion( sparse.track.keys.map( key => ( { ...key, time: key.time / 2 } ) ), { clip: { ...clip, duration: 3, sourceDuration: 1 }, near: 1.4 } );
	assert.deepEqual( motionKeys( own ).map( key => + key.at.toFixed( 6 ) ), [ 1, 1.5, 2 ] );

} );

test( 'Sculpt brushes move keys in the plane of the view and keep their times', () => {

	const keys = sculptMotion( wave, view, { tool: 'grab', cursor: view.project( { x: 3, y: Math.sin( 3 ) } ), step: [ 0, - 40 ], radius: 80, strength: 1 } );
	near( keys[ 30 ].value, [ 3, Math.sin( 3 ) + .4, 2 ] );
	assert.equal( keys[ 0 ], wave.track.keys[ 0 ] );
	assert.deepEqual( keys.map( key => key.time ), times( wave ) );
	const held = sculptMotion( { ...wave, held: new Set( [ 1 ] ) }, view, { tool: 'grab', cursor: [ 300, 0 ], step: [ 50, - 40 ], radius: 80, strength: 1 } );
	assert.equal( held[ 30 ].value[ 1 ], wave.track.keys[ 30 ].value[ 1 ] );
	assert.ok( held[ 30 ].value[ 0 ] > 3.3 );

} );

test( 'Relax evens the speed and leaves the path where it was', () => {

	const uneven = recorded( t => [ 6 * t * t, 0, 0 ] );
	let { keys } = uneven.track;
	for ( let pass = 0; pass < 300; pass ++ ) keys = sculptMotion( motion( keys ), view, { tool: 'relax', cursor: [ 300, 0 ], step: [ 0, 0 ], radius: 900, strength: 1 } );
	const step = i => keys[ i + 1 ].value[ 0 ] - keys[ i ].value[ 0 ];
	const before = i => uneven.track.keys[ i + 1 ].value[ 0 ] - uneven.track.keys[ i ].value[ 0 ];
	assert.ok( step( 50 ) / step( 8 ) < before( 50 ) / before( 8 ) / 1.5 );
	assert.ok( keys.every( key => key.value[ 1 ] === 0 ) );

} );

test( 'Simplify keeps the path and the speed along it', () => {

	const rush = recorded( t => [ 6 * t ** 3, 0, 0 ] );
	let { keys } = rush.track;
	for ( let pass = 0; pass < 3; pass ++ ) for ( let x = 0; x <= 600; x += 40 ) keys = sculptMotion( motion( keys ), view, { tool: 'simplify', cursor: [ x, 0 ], step: [ 0, 0 ], radius: 60, strength: .5 } ) ?? keys;
	assert.ok( keys.length < 25 );
	for ( let time = 0; time <= 2; time += .05 ) near( valueAt( keys, time ), valueAt( rush.track.keys, time ), .12 );

} );

test( 'Redraw changes where the object goes and not when', () => {

	// A bump above the middle of a line whose speed changes.
	const rush = recorded( t => [ 6 * t * t, 0, 1 ] );
	const drawn = Array.from( { length: 41 }, ( _, i ) => [ 100 + i * 10, - 150 * Math.sin( Math.PI * i / 40 ) ] );
	const { keys } = redrawMotion( rush, view, drawn );
	assert.deepEqual( keys.map( key => key.time ), times( rush ) );
	assert.ok( Math.max( ...keys.map( key => key.value[ 1 ] ) ) > 1.4 );
	assert.equal( keys[ 5 ], rush.track.keys[ 5 ] );
	assert.ok( keys.every( key => key.value[ 2 ] === 1 ) );
	for ( const [ i, key ] of keys.entries() ) if ( i > 26 && i < 54 ) assert.ok( Math.abs( key.value[ 0 ] - 6 * ( i / 60 ) ** 2 ) < .7 );
	// Drawn from the other end it is the same path.
	const back = redrawMotion( rush, view, drawn.slice().reverse() ).keys;
	keys.forEach( ( key, i ) => near( back[ i ].value, key.value, .02 ) );
	// With the hand's timing, a slow start stays slow.
	const line = recorded( t => [ 6 * t, 0, 1 ] ), clock = drawn.map( ( _, i ) => 1000 * Math.sqrt( i / 40 ) );
	const [ even, slow ] = [ undefined, clock ].map( clock => redrawMotion( line, view, drawn, { clock } ).keys[ 20 ].value[ 0 ] );
	assert.ok( slow < even - .3 );

} );

test( 'Redraw over a few keys follows the line', () => {

	const drawn = Array.from( { length: 61 }, ( _, i ) => [ i * 10, - 300 * Math.sin( Math.PI * i / 60 ) ] );
	const { keys } = redrawMotion( sparse, view, drawn );
	assert.ok( keys.length < 20, String( keys.length ) );
	for ( let time = 0; time <= 2; time += .05 ) {

		const [ x, y ] = valueAt( keys, time );
		assert.ok( Math.min( ...drawn.map( pixel => Math.hypot( pixel[ 0 ] - 100 * x, pixel[ 1 ] + 100 * y ) ) ) < 14 );

	}

} );

test( 'Sliding a key moves it along the path, which keeps its course', () => {

	const onPath = ( keys, original, reach ) => {

		const path = Array.from( { length: 801 }, ( _, i ) => valueAt( original, i / 400 ) );
		for ( let time = 0; time <= 2; time += .05 ) assert.ok( Math.min( ...path.map( point => away( point, valueAt( keys, time ) ) ) ) < reach );

	};
	const slid = slideMotion( sparse, 1, 1.4 );
	near( slid[ 1 ].value, valueAt( sparse.track.keys, 1.4 ) );
	assert.deepEqual( slid.map( key => key.time ), [ 0, 1, 2 ] );
	onPath( slid, sparse.track.keys, .3 );
	const dense = slideMotion( wave, 30, 1.2 );
	near( dense[ 30 ].value, valueAt( wave.track.keys, 1.2 ) );
	assert.equal( dense[ 0 ], wave.track.keys[ 0 ] );
	onPath( dense, wave.track.keys, .02 );
	for ( let i = 1; i < dense.length; i ++ ) assert.ok( dense[ i ].value[ 0 ] > dense[ i - 1 ].value[ 0 ] );
	assert.ok( slideMotion( wave, 30, 9 )[ 30 ].value[ 0 ] < 6 );

} );
