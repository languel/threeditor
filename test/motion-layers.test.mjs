import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { TimelineRuntime } from '../engine/animation/TimelineRuntime.js';
import { armatureBones } from '../engine/rigging/Armature.js';
import { BodyPoser } from '../engine/rigging/BodyPoser.js';
import { humanoidParts } from '../engine/rigging/Humanoid.js';
import { correctMotion, motionStripAt, recordMotion } from '../engine/rigging/MotionLayers.js';
import { fitQuickRig } from '../editor/js/rigging/QuickRig.js';

const properties = [ 'position', 'quaternion' ];
const near = ( a, b, tolerance, message ) => assert.ok( a.distanceTo( b ) < tolerance, message + ': ' + a.distanceTo( b ) );

// A figure that swings its left arm for four seconds while the hips drift.
function performance( start = 1 ) {

	const scene = new THREE.Scene();
	const rig = fitQuickRig( THREE, new THREE.Mesh( new THREE.BoxGeometry( 1.7, 1.7, .3 ) ), 'humanoid' );
	for ( const bone of armatureBones( rig ) ) delete bone.userData.armatureIK;
	scene.add( rig );
	const parts = humanoidParts( rig ), times = [ 0, 1, 2, 3, 4 ];
	const arm = parts.l.upperArm, hips = parts.hips;
	const turns = times.flatMap( time => arm.quaternion.clone().multiply( new THREE.Quaternion().setFromAxisAngle( new THREE.Vector3( 0, 0, 1 ), time * .2 ) ).toArray() );
	const places = times.flatMap( time => hips.position.clone().add( new THREE.Vector3( time * .1, 0, 0 ) ).toArray() );
	const clip = new THREE.AnimationClip( 'Take', 4, [ new THREE.QuaternionKeyframeTrack( arm.uuid + '.quaternion', times, turns ), new THREE.VectorKeyframeTrack( hips.uuid + '.position', times, places ) ] );
	rig.animations = [ clip ];
	const data = { fps: 30, clips: [ { id: 'take', name: 'Take', start, duration: 4, tracks: [], animation: { object: rig.uuid, clip: clip.uuid } } ] };
	const object = uuid => scene.getObjectByProperty( 'uuid', uuid );
	const runtime = new TimelineRuntime( { scene, scripts: {}, object } );
	const snap = () => new Map( armatureBones( rig ).map( bone => [ bone, { position: bone.position.clone(), quaternion: bone.quaternion.clone() } ] ) );
	const at = ( time, doc = data ) => { runtime.apply( doc, time ); return snap(); };
	return { scene, rig, parts, data, runtime, at, snap, object };

}

const same = ( a, b, tolerance = 1e-5 ) => { for ( const [ bone, pose ] of a ) for ( const property of properties ) {

	// Compared by component: angleTo turns float32 rounding in a clip into large angles.
	const one = pose[ property ].toArray(), two = b.get( bone )[ property ].toArray();
	const apart = sign => Math.hypot( ...one.map( ( item, i ) => item - sign * two[ i ] ) );
	const gap = property === 'quaternion' ? Math.min( apart( 1 ), apart( - 1 ) ) : apart( 1 );
	assert.ok( gap < tolerance, bone.name + ' ' + property + ': ' + gap );

} };

function drag( { rig, parts, at }, doc, time, by, bone = parts.l.hand ) {

	const before = at( time, doc ), poser = new BodyPoser( rig ), handle = { bone, part: 'head' };
	const target = poser.point( handle ).add( new THREE.Vector3( ...by ) );
	return { target, changes: new Map( [ ...poser.drag( handle, target ) ].map( ( [ bone, after ] ) => [ bone, { before: before.get( bone ), after } ] ) ) };

}

test( 'A correction shows the dragged pose at the playhead and leaves the take alone outside its reach', () => {

	const stage = performance(), { rig, parts, data, at } = stage;
	const plain = [ 1, 1.9, 3, 4.1, 5 ].map( time => at( time ) );
	const doc = structuredClone( data ), { target, changes } = drag( stage, doc, 3, [ - .2, .1, .2 ] );
	const strip = correctMotion( doc, rig, motionStripAt( doc, rig, 3 ), 3, changes, { reach: 1, id: 'fix' } );
	assert.equal( doc.clips.length, 2 );
	assert.equal( strip.blend, 'combine' );
	at( 3, doc );
	near( new BodyPoser( rig ).head( parts.l.hand ), target, .003, 'hand at the playhead' );
	[ 1, 1.9, null, 4.1, 5 ].forEach( ( time, i ) => time && same( plain[ i ], at( time, doc ) ) );
	const half = at( 2.5, doc ).get( parts.l.upperArm ).quaternion, original = at( 2.5 ).get( parts.l.upperArm ).quaternion;
	assert.ok( half.angleTo( original ) > .02, 'eases in' );

} );

test( 'A second correction adds to the first and keeps it where it does not reach', () => {

	const stage = performance(), { rig, parts, data, at } = stage, doc = structuredClone( data );
	const fix = ( time, by, reach ) => {

		const { target, changes } = drag( stage, doc, time, by );
		correctMotion( doc, rig, motionStripAt( doc, rig, time ), time, changes, { reach, id: 'fix' } );
		at( time, doc );
		near( new BodyPoser( rig ).head( parts.l.hand ), target, .003, 'hand at ' + time );

	};
	fix( 2, [ - .15, .1, .1 ], .5 );
	const first = at( 2, doc );
	fix( 3, [ - .1, - .1, .2 ], .5 );
	assert.equal( doc.clips.length, 2 );
	same( first, at( 2, doc ), 1e-4 );
	fix( 3, [ .05, .1, 0 ], .5 );

} );

test( 'An endless reach offsets the whole take, hips included', () => {

	const stage = performance(), { rig, parts, data, at } = stage, doc = structuredClone( data );
	const { changes } = drag( stage, doc, 2, [ 0, - .1, 0 ], parts.hips );
	correctMotion( doc, rig, doc.clips[ 0 ], 2, changes, { reach: Infinity, id: 'fix' } );
	for ( const time of [ 1, 2.7, 5 ] ) near( at( time, doc ).get( parts.hips ).position, at( time ).get( parts.hips ).position.clone().add( new THREE.Vector3( 0, - .1, 0 ) ), 1e-4, 'hips at ' + time );

} );

test( 'Saved motion matches the corrected take, restores the rig, and plays without the old strips', () => {

	const stage = performance(), { rig, data, at, runtime, scene, object, snap } = stage, doc = structuredClone( data );
	const { changes } = drag( stage, doc, 3, [ - .2, .1, .2 ] );
	correctMotion( doc, rig, doc.clips[ 0 ], 3, changes, { reach: .7, id: 'fix' } );
	const expected = [ 1, 2.6, 3, 3.4, 5 ].map( time => at( time, doc ) );
	runtime.clear();
	const rest = snap();
	const clip = recordMotion( THREE, new TimelineRuntime( { scene, scripts: {}, object } ), doc, rig, { start: 1, duration: 4, fps: 60, name: 'Fixed' } );
	same( rest, snap(), 1e-9 );
	assert.equal( clip.duration, 4 );
	rig.animations.push( clip );
	const saved = { fps: 30, clips: [ { id: 'new', name: 'Fixed', start: 1, duration: 4, tracks: [], animation: { object: rig.uuid, clip: clip.uuid } } ] };
	[ 1, 2.6, 3, 3.4, 5 ].forEach( ( time, i ) => same( expected[ i ], at( time, saved ), 2e-3 ) );

} );

test( 'Motion is only found on the figure that performs it', () => {

	const { rig, data } = performance(), other = performance().rig;
	assert.equal( motionStripAt( data, rig, 2 ).id, 'take' );
	assert.equal( motionStripAt( data, rig, .5 ), undefined );
	assert.equal( motionStripAt( data, other, 2 ), undefined );
	assert.equal( motionStripAt( { ...data, clips: [ { ...data.clips[ 0 ], target: other.uuid } ] }, other, 2 ).id, 'take' );

} );
