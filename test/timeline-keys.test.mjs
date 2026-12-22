import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { bakeAnimation, bakeStrip, reduceSamples } from '../engine/animation/KeyBake.js';
import { clipSceneTime, targetId } from '../engine/animation/TimelineData.js';
import { copyKeys, deleteKeys, findKeys, keySpan, moveKeys, pasteKeys, setKeyStyle } from '../engine/animation/TimelineKeys.js';
import { TimelineRuntime } from '../engine/animation/TimelineRuntime.js';
import { boneRestFromPoints, createArmature, createBone } from '../engine/rigging/Armature.js';
import { buildRows, visibleRows } from '../editor/js/animation/DopeRows.js';

const target = ( object, property = 'position' ) => ( { kind: 'object', object, property } );
const X = targetId( target( 'x' ) );
const strip = ( extra = {}, times = [ 0, 1, 2 ] ) => ( { id: 'a', name: 'A', start: 1, duration: 3,
	tracks: [ { target: target( 'x' ), keys: times.map( time => ( { time, value: [ time, 0, 0 ], interpolation: 'linear' } ) ) } ], ...extra } );
const doc = ( ...clips ) => ( { fps: 10, clips } );
const times = ( data, clip = 0 ) => data.clips[ clip ].tracks[ 0 ].keys.map( key => Number( key.time.toFixed( 6 ) ) );
const pick = ( data, from, to ) => findKeys( data, { strips: data.clips.map( clip => clip.id ), from, to } );

test( 'moving keys keeps their spacing at the start of a strip and replaces keys they land on', () => {

	const data = doc( strip() );
	assert.deepEqual( keySpan( data, pick( data, 2, 3 ) ), { start: 2, end: 3, count: 2 } );
	const moved = moveKeys( data, pick( data, 2, 3 ), { offset: - 5 } );
	assert.deepEqual( times( data ), [ 0, 1 ] );
	assert.deepEqual( data.clips[ 0 ].tracks[ 0 ].keys.map( key => key.value[ 0 ] ), [ 1, 2 ] );
	assert.deepEqual( [ ...moved[ 0 ].times ], [ 0, 1 ] );
	moveKeys( data, moved, { offset: 4 } );
	assert.deepEqual( times( data ), [ 4, 5 ] );
	assert.ok( data.clips[ 0 ].duration >= 5, 'the strip grows to hold them' );
	const once = doc( strip( { sourceDuration: 3 } ) ), repeated = doc( strip( { sourceDuration: 3, duration: 6 } ) );
	for ( const each of [ once, repeated ] ) moveKeys( each, pick( each, 3, 3 ), { offset: 3 } );
	assert.deepEqual( [ times( once ), times( repeated ) ], [ [ 0, 1, 5 ], [ 0, 1, 3 ] ], 'only a strip that plays once grows' );
	assert.ok( once.clips[ 0 ].sourceDuration >= 5 );

} );

test( 'scaling keys works around a pivot, on stretched and reversed strips too', () => {

	const plain = doc( strip() );
	moveKeys( plain, pick( plain ), { scale: .5, pivot: 1 } );
	assert.deepEqual( times( plain ), [ 0, .5, 1 ] );
	const snapped = doc( strip( {}, [ 0, .3, .6 ] ) );
	moveKeys( snapped, pick( snapped ), { scale: .5, pivot: 1, snap: true } );
	assert.deepEqual( times( snapped ), [ 0, .2, .3 ] );
	const reversed = doc( strip( { scale: 2, reverse: true, sourceDuration: 2, duration: 4 } ) );
	const clip = reversed.clips[ 0 ];
	moveKeys( reversed, pick( reversed, 3, 3 ), { offset: 1 } );
	assert.deepEqual( clip.tracks[ 0 ].keys.map( key => clipSceneTime( clip, key.time ) ), [ 5, 4, 1 ] );
	moveKeys( reversed, pick( reversed, 4, 4 ), { offset: 9 } );
	assert.deepEqual( times( reversed ), [ 0, 2 ], 'keys stay inside a cycle' );

} );

test( 'a key shared by two strips moves once', () => {

	const data = doc( strip( { action: 'act', tracks: [] } ), strip( { id: 'b', start: 5, action: 'act', tracks: [] } ) );
	data.actions = [ { id: 'act', name: 'Act', tracks: strip().tracks } ];
	moveKeys( data, pick( data ).map( group => ( { ...group, times: new Set( [ 1 ] ) } ) ), { offset: .5 } );
	assert.deepEqual( data.actions[ 0 ].tracks[ 0 ].keys.map( key => key.time ), [ 0, 1.5, 2 ] );

} );

test( 'copied keys paste at a time, on another strip or object, and deleting the last key removes its channel', () => {

	const data = doc( strip(), strip( { id: 'b', start: 10, tracks: [] } ), strip( { id: 'c', tracks: [], animation: { object: 'x', clip: 'y' } } ) );
	const copied = copyKeys( data, findKeys( data, { strips: [ 'a' ], from: 2 } ) );
	pasteKeys( data, copied, 11, { strip: 'b', object: 'y' } );
	assert.deepEqual( times( data, 1 ), [ 1, 2 ] );
	assert.equal( data.clips[ 1 ].tracks[ 0 ].target.object, 'y' );
	assert.deepEqual( pasteKeys( data, copied, 11, { strip: 'c' } ), [], 'captured motion takes no keys' );
	assert.deepEqual( pasteKeys( data, copied, 0 ).map( group => [ ...group.times ] ), [ [ 0 ] ], 'keys before the strip are left out' );
	deleteKeys( data, findKeys( data, { strips: [ 'b' ] } ) );
	assert.equal( data.clips[ 1 ].tracks.length, 0 );

} );

test( 'interpolation and key type apply to every chosen key', () => {

	const data = doc( strip() );
	setKeyStyle( data, findKeys( data, { strips: [ 'a' ], channels: [ X ], from: 2 } ), { interpolation: 'ease', type: 'extreme' } );
	assert.deepEqual( data.clips[ 0 ].tracks[ 0 ].keys.map( key => [ key.interpolation, key.type ] ), [ [ 'linear', undefined ], [ 'ease', 'extreme' ], [ 'ease', 'extreme' ] ] );
	setKeyStyle( data, pick( data ), { interpolation: 'bezier', type: 'keyframe' } );
	assert.deepEqual( [ data.clips[ 0 ].tracks[ 0 ].keys[ 1 ].interpolation, data.clips[ 0 ].tracks[ 0 ].keys[ 1 ].handles ], [ 'bezier', 'auto' ] );
	assert.throws( () => setKeyStyle( data, pick( data ), { interpolation: 'wobble' } ), /must be one of/ );

} );

test( 'reducing samples keeps the corners', () => {

	const at = [ 0, 1, 2, 3, 4 ];
	assert.deepEqual( reduceSamples( at, [ 0, 1, 2, 1, 0 ].map( value => [ value, 0, 0 ] ), .01 ), [ 0, 2, 4 ] );
	assert.deepEqual( reduceSamples( at, at.map( () => [ 3, 0, 0 ] ), .01 ), [ 0 ] );

} );

test( 'baked capture plays like the capture, with far fewer keys', () => {

	const rig = createArmature( THREE, 'Figure' ), hips = rig.children[ 0 ];
	const arm = createBone( THREE, 'Arm.L', boneRestFromPoints( THREE, [ .2, 1, 0 ], [ 1, 1, 0 ] ) );
	hips.name = 'Hips';
	hips.add( arm );
	const scene = new THREE.Scene();
	scene.add( rig );
	const at = Array.from( { length: 601 }, ( _, i ) => i / 120 ), restTurn = arm.quaternion.clone(), restHips = hips.position.clone();
	const turns = at.flatMap( time => restTurn.clone().multiply( new THREE.Quaternion().setFromAxisAngle( new THREE.Vector3( 0, 0, 1 ), Math.sin( time * 2 ) ) ).toArray() );
	const steps = at.flatMap( time => [ restHips.x + time, restHips.y + Math.sin( time * 6 ) * .1, restHips.z ] );
	const capture = new THREE.AnimationClip( 'Walk', 5, [
		new THREE.QuaternionKeyframeTrack( arm.uuid + '.quaternion', at, turns ), new THREE.VectorKeyframeTrack( hips.uuid + '.position', at, steps ),
		new THREE.NumberKeyframeTrack( rig.uuid + '.visible[x]', [ 0 ], [ 1 ] )
	] );
	rig.animations.push( capture );
	const data = { fps: 30, clips: [ { id: 'a', name: 'Walk', start: 1, duration: 10, scale: 2, animation: { object: rig.uuid, clip: capture.uuid }, tracks: [] } ] };
	const runtime = new TimelineRuntime( { scene, scripts: {}, object: uuid => scene.getObjectByProperty( 'uuid', uuid ) } );
	const pose = time => {

		runtime.apply( data, time );
		return { turn: arm.quaternion.clone(), hips: hips.position.clone() };

	};
	const samples = [ 1, 2.37, 4.9, 8.123, 11 ], before = samples.map( pose );
	runtime.clear();
	const { tracks, skipped } = bakeAnimation( rig, capture );
	assert.equal( skipped.length, 1 );
	bakeStrip( data, 'a', tracks );
	const count = tracks.reduce( ( sum, track ) => sum + track.keys.length, 0 );
	assert.ok( count < 300, `${ count } keys` );
	samples.map( pose ).forEach( ( after, i ) => {

		assert.ok( after.turn.angleTo( before[ i ].turn ) < .3 * Math.PI / 180, `rotation at ${ samples[ i ] }` );
		assert.ok( after.hips.distanceTo( before[ i ].hips ) < .015, `hips at ${ samples[ i ] }` );

	} );
	assert.throws( () => bakeStrip( data, 'a', tracks ), /already has keyframes/ );

} );

test( 'dope sheet rows group channels and count each key once', () => {

	const data = doc( strip( { sourceDuration: 2, duration: 2 } ), strip( { id: 'b', name: 'B', start: 5, sourceDuration: 2, duration: 4 } ) );
	const describe = ( clip, track ) => ( { object: track.target.object, objectName: 'Box', property: track.target.property } );
	const root = buildRows( data, { describe } );
	assert.deepEqual( root.children.map( row => [ row.label, [ ...row.times.at ] ] ), [ [ 'A · Box', [ 1, 2, 3 ] ], [ 'B · Box', [ 5, 6, 7, 8, 9 ] ] ] );
	assert.deepEqual( visibleRows( root, row => row.kind !== 'strip' || row.clip.id === 'b' ).map( row => row.kind + row.depth ), [ 'summary0', 'strip1', 'strip1', 'channel2' ] );
	assert.equal( buildRows( data, { describe, filter: 'b pos' } ).leaves.length, 2 );
	assert.equal( buildRows( data, { describe, filter: 'nothing' } ).leaves.length, 0 );
	assert.equal( buildRows( data, { describe, only: new Set( [ 'y' ] ) } ).leaves.length, 0 );

} );
