import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { TimelineRuntime } from '../engine/animation/TimelineRuntime.js';
import { clipSceneTime, clipSceneTimes, clipSourceTime, editTimelineClip } from '../engine/animation/TimelineData.js';
import { addStrip, duplicateLinked, editStrip, editTrack, makeAction, setKeys, trimStripStart, unlinkAction } from '../engine/animation/TimelineEdit.js';
import { boneRestFromPoints, createArmature, createBone, resetBoneTransform } from '../engine/rigging/Armature.js';
import { capturePoseChannels } from '../engine/rigging/ArmaturePoseLibrary.js';

const near = ( actual, expected, message, tolerance = 1e-6 ) => {

	const a = [ actual ].flat(), b = [ expected ].flat();
	assert.ok( a.length === b.length && a.every( ( value, i ) => Math.abs( value - b[ i ] ) < tolerance ), `${ message ?? '' } ${ JSON.stringify( actual ) } is not ${ JSON.stringify( expected ) }` );

};
const turn = ( axis, degrees ) => new THREE.Quaternion().setFromAxisAngle( new THREE.Vector3( ...axis ), degrees * Math.PI / 180 );
const sameTurn = ( actual, expected, message ) => assert.ok( actual.angleTo( expected ) < 1e-3, `${ message ?? '' } off by ${ actual.angleTo( expected ) }` );

function stage( ...objects ) {

	const scene = new THREE.Scene();
	scene.add( ...objects );
	const runtime = new TimelineRuntime( { scene, scripts: {}, object: uuid => scene.getObjectByProperty( 'uuid', uuid ) } );
	return { scene, runtime };

}

// A two-armed rig: Hips, then Arm.L and Arm.R pointing out to the sides.
function rig( { scale } = {} ) {

	const armature = createArmature( THREE, 'Figure' );
	const hips = armature.children[ 0 ];
	hips.name = 'Hips';
	const arms = [ [ 'Arm.L', 1 ], [ 'Arm.R', - 1 ] ].map( ( [ name, side ] ) => {

		const bone = createBone( THREE, name, { ...boneRestFromPoints( THREE, [ side * .2, 1, 0 ], [ side, 1, 0 ] ), ...( scale ? { scale } : {} ) } );
		hips.add( bone );
		return bone;

	} );
	return { armature, hips, left: arms[ 0 ], right: arms[ 1 ] };

}

const ramp = ( mesh, extra = {} ) => ( { id: 'a', name: 'A', start: 1, duration: 2, tracks: [ {
	target: { kind: 'object', object: mesh.uuid, property: 'position' },
	keys: [ { time: 0, value: [ 0, 0, 0 ], interpolation: 'linear' }, { time: 2, value: [ 2, 0, 0 ], interpolation: 'linear' } ]
} ], ...extra } );

test( 'a strip without retiming keeps its old time mapping', () => {

	const clip = { start: 3, duration: 2, sourceOffset: .5 };
	assert.equal( clipSourceTime( clip, 4 ), 1.5 );
	assert.equal( clipSceneTime( clip, 1.5 ), 4 );
	assert.deepEqual( clipSceneTimes( clip, 9 ), [] );

} );

test( 'scale, repeat and reverse map scene time to source time and back', () => {

	const doc = { fps: 30, clips: [ { id: 'a', name: 'A', start: 1, duration: 2, tracks: [] } ] };
	const clip = editStrip( doc, 'a', { scale: 2, repeat: 3 } );
	assert.equal( clip.duration, 12 );
	near( clipSourceTime( clip, 2 ), .5 );
	near( clipSourceTime( clip, 5 ), 0, 'the second cycle starts over' );
	near( clipSourceTime( clip, 13 ), 2, 'the end shows the last frame' );
	near( clipSceneTimes( clip, .5 ), [ 2, 6, 10 ] );
	editStrip( doc, 'a', { reverse: true } );
	near( clipSourceTime( clip, 2 ), 1.5 );
	near( clipSceneTime( clip, 1.5 ), 2 );
	assert.throws( () => editStrip( doc, 'a', { blend: 'nope' } ), /blend must be one of/ );

} );

test( 'splitting a repeating or reversed strip changes nothing on screen', () => {

	for ( const reverse of [ false, true ] ) {

		const doc = { fps: 30, clips: [ { id: 'a', name: 'A', start: 1, duration: 2, tracks: [] } ] };
		const clip = editStrip( doc, 'a', { repeat: 2.5, scale: .5, reverse } );
		const whole = structuredClone( clip );
		const later = editTimelineClip( clip, 'split', 2.7, 'b', 30 );
		for ( const at of [ 1.2, 2.1, 2.6 ] ) near( clipSourceTime( clip, at ), clipSourceTime( whole, at ) );
		for ( const at of [ 2.75, 3.1, 3.4 ] ) near( clipSourceTime( later, at ), clipSourceTime( whole, at ) );

	}

} );

test( 'strips hold, give way to the next strip on their track, and respect mute and solo', () => {

	const mesh = new THREE.Mesh();
	const { runtime } = stage( mesh );
	mesh.position.x = 9;
	const doc = { fps: 30, clips: [ ramp( mesh ), { ...ramp( mesh ), id: 'b', start: 5 } ] };
	const at = time => { runtime.apply( doc, time ); return mesh.position.x; };
	assert.equal( at( 4 ), 9, 'nothing outside the strip by default' );
	editStrip( doc, 'a', { extrapolate: 'holdForward' } );
	assert.equal( at( 4 ), 2 );
	assert.equal( at( .5 ), 9 );
	assert.equal( at( 5.5 ), .5, 'the next strip takes over' );
	assert.equal( at( 8 ), 9, 'and ends the hold' );
	editStrip( doc, 'a', { extrapolate: 'hold' } );
	assert.equal( at( .5 ), 0 );
	editStrip( doc, 'a', { mute: true } );
	assert.equal( at( 2 ), 9 );
	editStrip( doc, 'a', { mute: false, layer: 1 } );
	editTrack( doc, 0, { solo: true } );
	assert.equal( at( 2 ), 9 );
	assert.equal( at( 6 ), 1 );
	editTrack( doc, 0, { solo: false, mute: true } );
	assert.equal( at( 6 ), 2, 'the held strip shows once the other track is muted' );

} );

test( 'layers add, subtract, multiply and combine', () => {

	const mesh = new THREE.Mesh();
	const { runtime } = stage( mesh );
	const key = ( property, value, extra ) => ( { id: property + extra.blend, name: '', start: 0, duration: 1, layer: 1, ...extra,
		tracks: [ { target: { kind: 'object', object: mesh.uuid, property }, keys: [ { time: 0, value } ] } ] } );
	const result = ( property, value, extra ) => {

		mesh.position.set( 1, 2, 3 );
		mesh.scale.set( 2, 2, 2 );
		runtime.apply( { clips: [ key( property, value, extra ) ] }, .5 );
		const read = mesh[ property ].toArray().slice( 0, 3 );
		runtime.clear();
		return read;

	};
	near( result( 'position', [ 1, 1, 1 ], { blend: 'add', influence: .5 } ), [ 1.5, 2.5, 3.5 ] );
	near( result( 'position', [ 1, 1, 1 ], { blend: 'subtract' } ), [ 0, 1, 2 ] );
	near( result( 'position', [ 2, 2, 2 ], { blend: 'multiply', influence: .5 } ), [ 1.5, 3, 4.5 ] );
	near( result( 'scale', [ 4, 4, 4 ], { blend: 'combine', influence: .5 } ), [ 4, 4, 4 ] );
	near( mesh.position.toArray(), [ 1, 2, 3 ], 'clear restores the value underneath' );

} );

test( 'bone keys are rest offsets, round trip with the pose library, and slerp', () => {

	const { armature, left } = rig( { scale: 2 } );
	const { runtime } = stage( armature );
	left.quaternion.multiply( turn( [ 0, 0, 1 ], 90 ) );
	left.position.y += .5;
	left.scale.setScalar( 3 );
	const pose = { position: left.position.toArray(), quaternion: left.quaternion.clone(), scale: left.scale.toArray() };
	const [ channel ] = capturePoseChannels( THREE, armature, [ left ] );
	resetBoneTransform( left );
	const rest = left.quaternion.clone();
	const track = ( property, from ) => ( { target: { kind: 'bone', object: armature.uuid, bone: 'Arm.L', boneId: left.uuid, property },
		keys: [ { time: 0, value: from }, { time: 1, value: channel[ property ] } ] } );
	const doc = { fps: 30, actions: [ { id: 'x', name: 'Pose', tracks: [ track( 'location', [ 0, 0, 0 ] ), track( 'quaternion', [ 0, 0, 0, 1 ] ), track( 'scale', [ 1, 1, 1 ] ) ] } ], clips: [] };
	addStrip( doc, { id: 's', action: 'x' } );
	runtime.apply( doc, 1 );
	near( left.position.toArray(), pose.position );
	near( left.scale.toArray(), pose.scale );
	sameTurn( left.quaternion, pose.quaternion );
	runtime.apply( doc, .5 );
	sameTurn( left.quaternion, rest.clone().multiply( turn( [ 0, 0, 1 ], 45 ) ) );
	left.name = 'Renamed';
	runtime.apply( doc, 1 );
	sameTurn( left.quaternion, pose.quaternion, 'boneId finds a renamed bone' );

} );

function captured( owner, bone, degrees, name = 'Capture' ) {

	const rest = new THREE.Quaternion().fromArray( bone.userData.armatureBone.quaternion );
	const poses = degrees.map( angle => rest.clone().multiply( turn( [ 1, 0, 0 ], angle ) ) );
	const clip = new THREE.AnimationClip( name, degrees.length - 1, [
		new THREE.QuaternionKeyframeTrack( bone.uuid + '.quaternion', degrees.map( ( _, i ) => i ), poses.flatMap( pose => pose.toArray() ) ) ] );
	owner.animations.push( clip );
	return { rest, animation: { object: owner.uuid, clip: clip.uuid } };

}

test( 'a combine strip corrects captured motion in the bone\'s own space, frame after frame', () => {

	const { armature, left } = rig();
	const { runtime } = stage( armature );
	const { rest, animation } = captured( armature, left, [ 0, 60 ] );
	const offset = turn( [ 0, 0, 1 ], 30 );
	const doc = { fps: 30, clips: [], actions: [ { id: 'fix', name: 'Fix', tracks: [ {
		target: { kind: 'bone', object: armature.uuid, bone: 'Arm.L', property: 'quaternion' }, keys: [ { time: 0, value: offset.toArray() } ] } ] } ] };
	addStrip( doc, { id: 'capture', animation, duration: 1 } );
	addStrip( doc, { id: 'fix', action: 'fix', duration: 1, layer: 1, blend: 'combine' } );
	const expected = time => rest.clone().multiply( turn( [ 1, 0, 0 ], 60 * time ) ).multiply( offset );
	for ( const time of [ 0, .25, .25, .25, .5, 1, .25 ] ) {

		runtime.apply( doc, time );
		sameTurn( left.quaternion, expected( time ), 'at ' + time );

	}
	left.quaternion.identity(); // as physics or a constraint might leave it
	runtime.apply( doc, .5 );
	sameTurn( left.quaternion, expected( .5 ) );
	runtime.clear();
	sameTurn( left.quaternion, rest );

} );

test( 'keying a pose on a combine strip stores only the correction', () => {

	const { armature, left } = rig();
	const { runtime } = stage( armature );
	const { animation } = captured( armature, left, [ 0, 60 ] );
	const target = { kind: 'bone', object: armature.uuid, bone: 'Arm.L', property: 'quaternion' };
	const doc = { fps: 30, clips: [] };
	addStrip( doc, { id: 'capture', animation, duration: 1 } );
	doc.clips.push( { id: 'fix', name: 'Fix', start: 0, duration: 1, layer: 1, blend: 'combine', influence: .5, tracks: [] } );
	runtime.apply( doc, .5 );
	const posed = left.quaternion.clone().multiply( turn( [ 0, 1, 0 ], 20 ) );
	left.quaternion.copy( posed );
	const rest = new THREE.Quaternion().fromArray( left.userData.armatureBone.quaternion );
	const value = runtime.keyValue( doc, doc.clips[ 1 ], target, rest.clone().invert().multiply( posed ).toArray(), .5 );
	sameTurn( new THREE.Quaternion().fromArray( value ), turn( [ 0, 1, 0 ], 40 ) );
	doc.clips[ 1 ].tracks.push( { target, keys: [ { time: .5, value } ] } );
	runtime.apply( doc, .5 );
	sameTurn( left.quaternion, posed );

} );

test( 'captured strips crossfade over keyed ones by layer', () => {

	const { armature, left } = rig();
	const { runtime } = stage( armature );
	const { rest, animation } = captured( armature, left, [ 80, 80 ] );
	const doc = { fps: 30, clips: [ { id: 'keys', name: 'Keys', start: 0, duration: 4, tracks: [ {
		target: { kind: 'bone', object: armature.uuid, bone: 'Arm.L', property: 'quaternion' }, keys: [ { time: 0, value: [ 0, 0, 0, 1 ] } ] } ] } ] };
	addStrip( doc, { id: 'capture', animation, duration: 1, start: 1, layer: 1, fadeIn: 1 } );
	runtime.apply( doc, 1.5 );
	sameTurn( left.quaternion, rest.clone().multiply( turn( [ 1, 0, 0 ], 40 ) ) );
	runtime.apply( doc, 2 );
	sameTurn( left.quaternion, rest.clone().multiply( turn( [ 1, 0, 0 ], 80 ) ), 'the higher layer covers the keys' );

} );

test( 'one captured clip plays on several figures, offset, slowed and mirrored', () => {

	const first = rig(), second = rig();
	const { runtime } = stage( first.armature, second.armature );
	const { rest, animation } = captured( first.armature, first.left, [ 0, 60 ] );
	const doc = { fps: 30, clips: [] };
	addStrip( doc, { id: '1', animation, duration: 1 } );
	addStrip( doc, { id: '2', animation, duration: 1, start: .5, scale: 2, target: second.armature.uuid, mirror: true } );
	runtime.apply( doc, 1 );
	sameTurn( first.left.quaternion, rest.clone().multiply( turn( [ 1, 0, 0 ], 60 ) ) );
	sameTurn( second.left.quaternion, rest, 'the mirrored figure moves its other arm' );
	first.armature.updateMatrixWorld( true );
	second.armature.updateMatrixWorld( true );
	runtime.apply( doc, .25 );
	first.armature.updateMatrixWorld( true );
	const tip = first.left.localToWorld( new THREE.Vector3( 0, .8, 0 ) );
	runtime.apply( doc, 1 );
	second.armature.updateMatrixWorld( true );
	const reflected = second.right.localToWorld( new THREE.Vector3( 0, .8, 0 ) );
	near( reflected.toArray(), [ - tip.x, tip.y, tip.z ] );

} );

test( 'strips share an action until one is made its own', () => {

	const mesh = new THREE.Mesh();
	const { runtime } = stage( mesh );
	const doc = { fps: 30, clips: [ ramp( mesh ) ] };
	const action = makeAction( doc, 'a', 'act' );
	duplicateLinked( doc, 'a', { id: 'b', start: 4 } );
	assert.deepEqual( doc.clips.map( clip => clip.action ), [ 'act', 'act' ] );
	action.tracks[ 0 ].keys[ 1 ].value = [ 10, 0, 0 ];
	runtime.apply( doc, 3 );
	assert.equal( mesh.position.x, 10 );
	runtime.apply( doc, 6 );
	assert.equal( mesh.position.x, 10 );
	unlinkAction( doc, 'b' );
	action.tracks[ 0 ].keys[ 1 ].value = [ 5, 0, 0 ];
	runtime.apply( structuredClone( doc ), 6 );
	assert.equal( mesh.position.x, 10 );

} );

test( 'captured morphs and material values still play and restore', () => {

	const mesh = new THREE.Mesh( new THREE.BufferGeometry(), new THREE.MeshBasicMaterial( { opacity: .2 } ) );
	mesh.morphTargetInfluences = [ .1, .2 ];
	mesh.morphTargetDictionary = { smile: 0, frown: 1 };
	mesh.animations.push( new THREE.AnimationClip( 'Face', 1, [
		new THREE.NumberKeyframeTrack( '.morphTargetInfluences[frown]', [ 0, 1 ], [ 0, 1 ] ),
		new THREE.NumberKeyframeTrack( '.material.opacity', [ 0, 1 ], [ 0, 1 ] )
	] ) );
	const { runtime } = stage( mesh );
	const doc = { fps: 30, clips: [] };
	addStrip( doc, { id: 'face', animation: { object: mesh.uuid, clip: mesh.animations[ 0 ].uuid }, duration: 1 } );
	runtime.apply( doc, .5 );
	near( mesh.morphTargetInfluences, [ .1, .5 ] );
	near( mesh.material.opacity, .5 );
	runtime.clear();
	near( mesh.morphTargetInfluences, [ .1, .2 ] );
	near( mesh.material.opacity, .2 );

} );

test( 'keys are written at scene times and checked against the channel', () => {

	const target = { kind: 'object', object: 'x', property: 'position' };
	const doc = { fps: 30, clips: [ { id: 'a', name: 'A', start: 1, duration: 2, tracks: [] } ] };
	editStrip( doc, 'a', { scale: 2 } );
	setKeys( doc, 'a', { target, example: [ 0, 0, 0 ], keys: [ { time: 1, value: [ 0, 0, 0 ] }, { time: 3, value: [ 1, 0, 0 ], interpolation: 'ease' } ] } );
	assert.deepEqual( doc.clips[ 0 ].tracks[ 0 ].keys.map( key => [ key.time, key.interpolation ] ), [ [ 0, 'linear' ], [ 1, 'ease' ] ] );
	assert.throws( () => setKeys( doc, 'a', { target, example: [ 0, 0, 0 ], keys: [ { time: 1, value: 4 } ] } ), /must look like/ );
	assert.throws( () => setKeys( doc, 'a', { target, keys: [ { time: 9, value: [ 0, 0, 0 ] } ] } ), /outside the strip/ );
	setKeys( doc, 'a', { target, keys: [], replace: true } );
	assert.equal( doc.clips[ 0 ].tracks.length, 0 );

} );

test( 'trimming a start leaves the rest of the strip where it was', () => {

	for ( const patch of [ {}, { repeat: 2 }, { reverse: true } ] ) {

		const doc = { fps: 30, clips: [ { id: 'a', name: 'A', start: 2, duration: 2, tracks: [] } ] };
		const clip = editStrip( doc, 'a', { scale: 1.5, ...patch } ), before = structuredClone( clip );
		trimStripStart( clip, 2.5 );
		near( clipSourceTime( clip, 3.5 ), clipSourceTime( before, 3.5 ) );
		trimStripStart( clip, 2 );
		near( clipSourceTime( clip, 2.2 ), clipSourceTime( before, 2.2 ) );

	}

} );
