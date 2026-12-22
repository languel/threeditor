import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Quaternion, Vector3 } from 'three';
import { ease, EASING_CURVES } from '../engine/animation/Easing.js';
import { checkModifiers, curveParts, fromCurve, toCurve, trackValue } from '../engine/animation/TimelineCurves.js';
import { handleSlope, valueAt } from '../engine/animation/TimelineData.js';
import { setHandleSlope, setKeyStyle } from '../engine/animation/TimelineKeys.js';

const near = ( actual, expected, tolerance = 1e-6 ) => assert.ok( [ actual ].flat().every( ( value, i ) => Math.abs( value - [ expected ].flat()[ i ] ) < tolerance ), `${ actual } is not ${ expected }` );
const keys = ( values, extra = {} ) => values.map( ( value, time ) => ( { time, value, interpolation: 'linear', ...extra } ) );
const track = ( values, property = 'position', extra ) => ( { target: { kind: 'object', object: 'x', property }, keys: keys( values, extra ) } );
const spin = degrees => new Quaternion().setFromAxisAngle( new Vector3( 0, 0, 1 ), degrees * Math.PI / 180 ).toArray();

test( 'every easing starts and ends on its keys, and out mirrors in', () => {

	for ( const name of EASING_CURVES ) for ( const direction of [ 'in', 'out', 'inOut' ] ) {

		near( [ ease( name, direction, 0 ), ease( name, direction, 1 ) ], [ 0, 1 ] );
		near( ease( name, 'in', .3 ), 1 - ease( name, 'out', .7 ) );

	}
	assert.ok( valueAt( [ { time: 0, value: 0, interpolation: 'back', easing: 'in' }, { time: 1, value: 1 } ], .3 ) < 0, 'back overshoots' );

} );

test( 'Bézier keys without handles keep to straight lines, and automatic ones never overshoot', () => {

	near( valueAt( keys( [ 0, 1, 4 ], { interpolation: 'bezier' } ), 1.5 ), 2.5 );
	const auto = keys( [ 0, 1, 1.1, 5, 2 ], { interpolation: 'bezier', handles: 'auto' } );
	for ( let i = 0; i < 4; i ++ ) for ( let t = 0; t <= 1; t += .05 ) {

		const [ low, high ] = [ auto[ i ].value, auto[ i + 1 ].value ].sort( ( a, b ) => a - b ), value = valueAt( auto, i + t );
		assert.ok( value >= low - 1e-9 && value <= high + 1e-9, `${ value } at ${ i + t }` );

	}
	near( valueAt( keys( [ [ 0, 0 ], [ 1, 2 ], [ 1, 0 ] ], { interpolation: 'bezier', handles: 'auto' } ), 1 ), [ 1, 2 ] );

} );

test( 'turning a handle keeps aligned handles in line and leaves other parts alone', () => {

	const line = track( [ [ 0, 0 ], [ 1, 1 ], [ 4, 0 ] ], 'position', { interpolation: 'bezier', handles: 'auto' } ), key = line.keys[ 1 ];
	const other = handleSlope( line.keys, 1, 'out', 1 );
	setHandleSlope( line, key, 'out', 3, 0 );
	assert.equal( key.handles, 'aligned' );
	near( [ 'in', 'out' ].map( side => handleSlope( line.keys, 1, side, 0 ) ), [ 3, 3 ] );
	near( handleSlope( line.keys, 1, 'out', 1 ), other );
	const doc = { fps: 30, clips: [ { id: 'a', start: 0, duration: 2, tracks: [ line ] } ] };
	const chosen = [ { strip: 'a', channel: JSON.stringify( [ 'object', 'x', 'position', null, null ] ), times: new Set( [ 1 ] ) } ];
	setKeyStyle( doc, chosen, { handles: 'free' } );
	setHandleSlope( line, key, 'in', - 1, 0 );
	near( [ 'in', 'out' ].map( side => handleSlope( line.keys, 1, side, 0 ) ), [ - 1, 3 ] );
	setKeyStyle( doc, chosen, { handles: 'vector' } );
	near( handleSlope( line.keys, 1, 'out', 0 ), 3 );
	assert.equal( key.outTangent, undefined );

} );

test( 'cycles repeat, mirror, or carry on from where the last one ended', () => {

	const at = ( line, mode, time, extra ) => trackValue( { ...line, modifiers: checkModifiers( [ { type: 'cycles', mode, ...extra } ] ) }, time );
	const line = track( [ [ 0 ], [ 3 ] ] );
	near( at( line, 'repeat', 2.5 ), 1.5 );
	near( at( line, 'offset', 2.5 ), 7.5 );
	near( at( line, 'offset', - .5 ), - 1.5 );
	near( at( line, 'mirror', 1.25 ), 2.25 );
	near( at( line, 'repeat', - .5, { before: false } ), 0 );
	const turned = at( track( [ spin( 0 ), spin( 40 ) ], 'quaternion' ), 'offset', 2.5 );
	assert.ok( new Quaternion( ...turned ).angleTo( new Quaternion( ...spin( 100 ) ) ) < 1e-6 );

} );

test( 'stepped holds, noise repeats exactly, and bad settings are refused', () => {

	const line = { ...track( [ 0, 10 ], 'fov' ), modifiers: checkModifiers( [ { type: 'stepped', step: .25 } ] ) };
	near( [ trackValue( line, .3 ), trackValue( line, .49 ), trackValue( line, .5 ) ], [ 2.5, 2.5, 5 ] );
	const shaky = { ...track( [ 0, 0 ], 'fov' ), modifiers: checkModifiers( [ { type: 'noise', strength: 2, seed: 4 } ] ) };
	const samples = Array.from( { length: 200 }, ( _, i ) => trackValue( shaky, i / 200 * 30 ) );
	assert.deepEqual( samples, samples.map( ( _, i ) => trackValue( shaky, i / 200 * 30 ) ) );
	assert.ok( Math.max( ...samples ) > .8 && Math.max( ...samples.map( Math.abs ) ) <= 2 );
	shaky.modifiers[ 0 ].mute = true;
	assert.equal( trackValue( shaky, .3 ), 0 );
	assert.throws( () => checkModifiers( [ { type: 'cycles', mode: 'spin' } ] ), /mode must be/ );
	assert.throws( () => checkModifiers( [ { type: 'noise', size: 0 } ] ), /size must be more than 0/ );
	assert.throws( () => checkModifiers( [ { type: 'wobble' } ] ), /Modifier type/ );

} );

test( 'rotations draw in degrees without jumping at 180, and convert back', () => {

	const line = track( [ spin( 0 ), spin( 170 ), spin( 200 ) ], 'quaternion' );
	assert.deepEqual( curveParts( line ), [ 0, 1, 2 ] );
	let last;
	const drawn = [ 0, 170, 200, 350, 370 ].map( degrees => last = toCurve( line.target, spin( degrees ), last ) );
	near( drawn.map( list => list[ 2 ] ), [ 0, 170, 200, 350, 370 ] );
	const back = fromCurve( line.target, [ 0, 0, 200 ] );
	assert.ok( new Quaternion( ...back ).angleTo( new Quaternion( ...spin( 200 ) ) ) < 1e-6 );
	near( fromCurve( { kind: 'object', property: 'rotation' }, [ 180, 0, 0 ], [ 0, 0, 0 ] ), [ Math.PI, 0, 0 ] );

} );
