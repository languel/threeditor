import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { simplifyKeys, smoothKeys } from '../engine/animation/KeyRefine.js';
import { chainStrips } from '../engine/animation/StripChain.js';
import { bakeAnimation, bakeStrip } from '../engine/animation/KeyBake.js';
import { editStrip } from '../engine/animation/TimelineEdit.js';
import { findKeys } from '../engine/animation/TimelineKeys.js';
import { TimelineRuntime } from '../engine/animation/TimelineRuntime.js';

const Y = new THREE.Vector3( 0, 1, 0 );
const near = ( actual, expected, message, tolerance = 1e-4 ) => assert.ok( actual.length === expected.length && actual.every( ( value, i ) => Math.abs( value - expected[ i ] ) < tolerance ), `${ message ?? '' } ${ actual } is not ${ expected }` );

// A captured walk: two seconds forward along Z, turning by turn degrees at the end.
function walker( { turn = 0, upright = true, still = false } = {} ) {

	const scene = new THREE.Scene(), rig = new THREE.Group(), hips = new THREE.Bone(), spine = new THREE.Bone();
	let top = hips;
	hips.name = 'Hips';
	spine.name = 'Spine';
	spine.position.y = 1;
	hips.add( spine );
	if ( still ) {

		top = new THREE.Bone();
		top.name = 'Root';
		top.add( hips );

	}
	rig.add( top );
	scene.add( rig );
	const flat = new THREE.Quaternion(), size = upright ? 1 : .01;
	if ( ! upright ) {

		rig.rotation.x = - Math.PI / 2;
		rig.scale.setScalar( .01 );
		flat.copy( rig.quaternion ).invert();

	}
	rig.updateMatrixWorld( true );
	const at = [ 0, 1, 2 ], places = at.flatMap( time => new THREE.Vector3( 0, 1, time ).divideScalar( size ).applyQuaternion( flat ).toArray() );
	const turns = at.flatMap( time => flat.clone().multiply( new THREE.Quaternion().setFromAxisAngle( Y, turn * time / 2 * Math.PI / 180 ) ).toArray() );
	const capture = new THREE.AnimationClip( 'Walk', 2, [ new THREE.VectorKeyframeTrack( hips.uuid + '.position', at, places ), new THREE.QuaternionKeyframeTrack( hips.uuid + '.quaternion', at, turns ) ] );
	rig.animations.push( capture );
	const strip = ( id, start ) => ( { id, name: id, start, duration: 2, animation: { object: rig.uuid, clip: capture.uuid }, tracks: [] } );
	const data = { fps: 30, clips: [ strip( 'a', 0 ), strip( 'b', 5 ), strip( 'c', 9 ) ] };
	const runtime = new TimelineRuntime( { scene, scripts: {}, object: uuid => scene.getObjectByProperty( 'uuid', uuid ) } );
	const pose = ( time, doc = data ) => {

		runtime.apply( doc, time );
		scene.updateMatrixWorld( true );
		const forward = new THREE.Vector3( 0, 0, 1 ).applyQuaternion( hips.getWorldQuaternion( new THREE.Quaternion() ) );
		return { place: hips.getWorldPosition( new THREE.Vector3() ).toArray(), forward: forward.toArray() };

	};
	return { data, runtime, pose, rig, hips, capture };

}

for ( const [ name, options ] of [ [ 'a walk', {} ], [ 'a Z-up import in centimeters', { upright: false } ], [ 'a rig whose root bone stands still', { still: true } ] ] ) {

	test( `chaining carries ${ name } on from where it was`, () => {

		const { data, runtime, pose } = walker( { ...options, turn: 90 } );
		chainStrips( data, [ 'a', 'b', 'c' ], runtime, { overlap: 0 } );
		assert.deepEqual( data.clips.map( clip => clip.start ), [ 0, 2, 4 ] );
		near( pose( 1.9999 ).place, [ 0, 1, 2 ], 'end of the first', 1e-3 );
		near( pose( 2.0001 ).place, [ 0, 1, 2 ], 'start of the second', 1e-3 );
		near( pose( 2.0001 ).forward, [ 1, 0, 0 ], 'facing', 1e-3 );
		near( pose( 3.9999 ).place, [ 2, 1, 2 ], 'the second walks to the side', 1e-3 );
		near( pose( 5.9999 ).place, [ 2, 1, 0 ], 'and the third back', 1e-3 );
		runtime.clear();
		near( pose( 0 ).place, [ 0, 1, 0 ] );

	} );

}

test( 'chained strips blend without sliding back, and the moves survive baking', () => {

	const { data, runtime, pose, rig, capture } = walker();
	chainStrips( data, [ 'a', 'b' ], runtime, { overlap: .5 } );
	assert.equal( data.clips[ 1 ].start, 1.5 );
	assert.equal( data.clips[ 1 ].fadeIn, .5 );
	let last = - 1;
	const walk = () => Array.from( { length: 36 }, ( _, i ) => pose( i / 10 ).place );
	const before = walk();
	for ( const [ x, y, z ] of before ) {

		assert.ok( z > last && Math.abs( x ) < 1e-6 && Math.abs( y - 1 ) < 1e-6, `${ z } after ${ last }` );
		last = z;

	}
	near( [ last ], [ 3.5 ] );
	runtime.clear();
	bakeStrip( data, 'b', bakeAnimation( rig, capture ).tracks );
	walk().forEach( ( place, i ) => near( place, before[ i ], 'baked', 5e-3 ) );

} );

test( 'a strip moves and turns on the floor, and keying on it keeps the pose', () => {

	const { data, runtime, pose, rig, hips } = walker();
	data.clips.length = 1;
	editStrip( data, 'a', { moveX: 3, moveZ: - 1, turn: 90 } );
	near( pose( 1 ).place, [ 4, 1, - 1 ] );
	near( pose( 1 ).forward, [ 1, 0, 0 ] );
	const target = { kind: 'bone', object: rig.uuid, bone: 'Hips', property: 'location' };
	near( runtime.keyValue( data, data.clips[ 0 ], target, hips.position.toArray(), 1 ), [ 0, 1, 1 ] );
	editStrip( data, 'a', { moveX: 0, moveZ: 0, turn: 0 } );
	assert.equal( data.clips[ 0 ].move, undefined );

} );

const noisy = () => ( { fps: 30, clips: [ { id: 'a', start: 0, duration: 4, tracks: [
	{ target: { kind: 'object', object: 'x', property: 'position' }, keys: Array.from( { length: 121 }, ( _, i ) => ( { time: i / 30, value: [ Math.sin( i / 30 * 2 ) + ( i % 2 ? .05 : - .05 ), 0, 0 ], interpolation: 'linear' } ) ) },
	{ target: { kind: 'object', object: 'x', property: 'quaternion' }, keys: Array.from( { length: 121 }, ( _, i ) => ( { time: i / 30, value: new THREE.Quaternion().setFromAxisAngle( Y, Math.sin( i / 30 * 2 ) ).toArray(), interpolation: 'linear' } ) ) }
] } ] } );

test( 'smoothing removes jitter and keeps the gesture; exaggerating makes it larger', () => {

	const data = noisy(), keys = findKeys( data, { strips: [ 'a' ] } ), [ place, turn ] = data.clips[ 0 ].tracks;
	const jitter = () => Math.max( ...place.keys.slice( 5, 116 ).map( ( key, i ) => Math.abs( key.value[ 0 ] - ( place.keys[ i + 4 ].value[ 0 ] + place.keys[ i + 6 ].value[ 0 ] ) / 2 ) ) );
	assert.ok( jitter() > .09 );
	smoothKeys( data, keys, { amount: 1, size: .2 } );
	assert.ok( jitter() < .02, `${ jitter() }` );
	assert.ok( Math.abs( place.keys[ 24 ].value[ 0 ] - Math.sin( 1.6 ) ) < .03 );
	const swing = () => Math.max( ...turn.keys.map( key => 2 * Math.acos( Math.min( 1, Math.abs( key.value[ 3 ] ) ) ) ) ), before = swing();
	smoothKeys( data, keys, { amount: - .5, size: 2 } );
	assert.ok( swing() > before * 1.15, `${ before } to ${ swing() }` );
	near( turn.keys.map( key => Math.hypot( ...key.value ) ).slice( 0, 3 ), [ 1, 1, 1 ] );

} );

test( 'simplifying keeps the shape and leaves unselected keys alone', () => {

	const data = noisy(), turn = data.clips[ 0 ].tracks[ 1 ];
	const after = simplifyKeys( data, findKeys( data, { strips: [ 'a' ], to: 2 } ).slice( 1 ), { angle: 1 } );
	assert.equal( turn.keys.filter( key => key.time > 2.001 ).length, 60 );
	const left = turn.keys.filter( key => key.time <= 2.001 );
	assert.ok( left.length < 20 && left.at( - 1 ).time > 1.99, `${ left.length }` );
	assert.equal( after[ 0 ].times.size, left.length );

} );
