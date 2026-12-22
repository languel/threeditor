import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MotionTrace } from '../engine/animation/MotionTrace.js';
import { TimelineRuntime } from '../engine/animation/TimelineRuntime.js';

// A figure with captured hips and arm, a combining layer of keys on the arm,
// a second strip moved on the floor, and a keyed parent.
function stage() {

	const scene = new THREE.Scene(), stand = new THREE.Group(), rig = new THREE.Group(), hips = new THREE.Bone(), arm = new THREE.Bone();
	hips.name = 'Hips';
	arm.name = 'Arm';
	hips.position.y = 1;
	arm.position.set( .5, .5, 0 );
	hips.add( arm );
	rig.add( hips );
	stand.add( rig );
	scene.add( stand );
	const at = [ 0, 1, 2 ], q = angle => new THREE.Quaternion().setFromAxisAngle( new THREE.Vector3( 0, 1, 0 ), angle ).toArray();
	const capture = new THREE.AnimationClip( 'Walk', 2, [ new THREE.VectorKeyframeTrack( hips.uuid + '.position', at, [ 0, 1, 0, 0, 1.2, 1, 0, 1, 2 ] ),
		new THREE.QuaternionKeyframeTrack( hips.uuid + '.quaternion', at, [ ...q( 0 ), ...q( .5 ), ...q( 1 ) ] ) ] );
	rig.animations.push( capture );
	const key = ( time, value ) => ( { time, value, interpolation: 'linear' } );
	scene.userData.timeline = { fps: 30, clips: [
		{ id: 'a', start: 0, duration: 2, animation: { object: rig.uuid, clip: capture.uuid }, tracks: [] },
		{ id: 'b', start: 1.5, duration: 2, fadeIn: .5, move: { x: 1, z: 2, turn: 40 }, animation: { object: rig.uuid, clip: capture.uuid }, tracks: [] },
		{ id: 'c', start: .5, duration: 2, layer: 1, blend: 'combine', tracks: [ { target: { kind: 'bone', object: rig.uuid, bone: 'Arm', property: 'location' }, keys: [ key( 0, [ 0, 0, 0 ] ), key( 2, [ 0, 1, .5 ] ) ] } ] },
		{ id: 'd', start: 0, duration: 3, tracks: [ { target: { kind: 'object', object: stand.uuid, property: 'rotation' }, keys: [ key( 0, [ 0, 0, 0 ] ), key( 3, [ .3, 1, 0 ] ) ] },
			{ target: { kind: 'object', object: stand.uuid, property: 'position', component: 0 }, keys: [ key( 0, 0 ), key( 3, 3 ) ] } ] }
	] };
	const runtime = new TimelineRuntime( { scene, scripts: {}, object: uuid => scene.getObjectByProperty( 'uuid', uuid ) } );
	return { scene, runtime, stand, rig, hips, arm, trace: new MotionTrace( runtime ) };

}

test( 'a trace matches what playback shows, wherever the playhead is', () => {

	const { scene, runtime, arm, hips, trace } = stage(), nodes = [ hips, arm ], frames = [ 0, 10, 30, 50, 55, 75, 100, 120 ];
	const shown = frames.map( frame => {

		runtime.apply( scene.userData.timeline, frame / 30 );
		scene.updateMatrixWorld( true );
		return nodes.map( node => node.matrixWorld.toArray() );

	} );
	const check = label => frames.forEach( ( frame, i ) => trace.at( nodes, frame ).forEach( ( matrix, n ) => matrix.elements.forEach( ( value, part ) =>
		assert.ok( Math.abs( value - shown[ i ][ n ][ part ] ) < 1e-6, `${ label }: frame ${ frame }, node ${ n }, ${ value } is not ${ shown[ i ][ n ][ part ] }` ) ) ) );
	const pose = () => nodes.map( node => [ node.position.toArray(), node.quaternion.toArray() ] );
	for ( const time of [ 0, 1.7, 3 ] ) {

		trace.clear();
		runtime.apply( scene.userData.timeline, time );
		const before = pose();
		check( `playhead at ${ time }` );
		assert.deepEqual( pose(), before );

	}
	runtime.clear();
	trace.clear();
	check( 'stopped' );

} );

test( 'a trace follows edits and finds the part that travels', () => {

	const { scene, rig, hips, trace } = stage();
	assert.equal( trace.traveler( rig ), hips );
	const before = trace.path( hips, 0, 60, 15 );
	assert.equal( before.length, 15 );
	const doc = structuredClone( scene.userData.timeline );
	doc.clips[ 0 ].move = { x: 5, z: 0, turn: 0 };
	doc.clips.length = 1;
	scene.userData = { ...scene.userData, timeline: doc };
	assert.deepEqual( trace.path( hips, 0, 30, 30 ).map( value => Math.round( value * 100 ) / 100 ), [ 5, 1, 0, 5, 1.2, 1 ] );

} );
