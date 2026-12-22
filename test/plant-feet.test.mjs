import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MotionTrace } from '../engine/animation/MotionTrace.js';
import { plantFeet, plantStrips } from '../engine/animation/PlantFeet.js';
import { chainStrips } from '../engine/animation/StripChain.js';
import { TimelineRuntime } from '../engine/animation/TimelineRuntime.js';
import { armatureBones } from '../engine/rigging/Armature.js';
import { humanoidParts } from '../engine/rigging/Humanoid.js';
import { fitQuickRig } from '../editor/js/rigging/QuickRig.js';

// A figure on slightly bent legs whose hips sway, so that its feet, which are
// carried along, slide on the floor. lean turns the thighs apart in one phrase.
function stage() {

	const scene = new THREE.Scene(), rig = fitQuickRig( THREE, new THREE.Mesh( new THREE.BoxGeometry( 1.7, 1.7, .3 ) ), 'humanoid' );
	for ( const bone of armatureBones( rig ) ) delete bone.userData.armatureIK;
	scene.add( rig );
	scene.updateMatrixWorld( true );
	const parts = humanoidParts( rig ), times = Array.from( { length: 61 }, ( _, i ) => i / 30 );
	const turned = ( bone, angle ) => {

		const world = bone.getWorldQuaternion( new THREE.Quaternion() );
		return bone.quaternion.clone().multiply( world.clone().invert().multiply( new THREE.Quaternion().setFromAxisAngle( new THREE.Vector3( 1, 0, 0 ), angle ) ).multiply( world ) );

	};
	const phrase = ( name, sway, lift, stride = 0 ) => new THREE.AnimationClip( name, 2, [
		new THREE.VectorKeyframeTrack( parts.hips.uuid + '.position', times, times.flatMap( time => parts.hips.position.clone().add( new THREE.Vector3( sway * Math.sin( time * Math.PI ), - .06, 0 ) ).toArray() ) ),
		...[ parts.l, parts.r ].flatMap( ( side, s ) => [ [ side.thigh, - .35 ], [ side.shin, .7 ], [ side.foot, - .35 ] ].map( ( [ bone, bend ], part ) => new THREE.QuaternionKeyframeTrack( bone.uuid + '.quaternion', times, times.flatMap( time => {

			const up = s === 0 && lift ? Math.max( 0, Math.sin( ( time - .6 ) / .8 * Math.PI ) ) * ( time > .6 && time < 1.4 ) : 0;
			return turned( bone, bend * ( 1 + up * 1.5 ) + ( part === 0 ? stride * ( s ? 1 : - 1 ) : part === 2 ? stride * ( s ? - 1 : 1 ) : 0 ) ).toArray();

		} ) ) ) )
	] );
	const clips = [ phrase( 'Sway', .06, true ), phrase( 'Still', .03, false, .12 ) ];
	rig.animations = clips;
	const strip = ( clip, i ) => ( { id: 'p' + i, name: clip.name, start: i * 3, duration: 2, tracks: [], animation: { object: rig.uuid, clip: clip.uuid } } );
	const doc = { fps: 30, clips: clips.map( strip ) };
	const runtime = new TimelineRuntime( { scene, scripts: {}, object: uuid => scene.getObjectByProperty( 'uuid', uuid ) } );
	const feet = ( side, end, data = doc ) => {

		const trace = new MotionTrace( runtime, () => data );
		return Array.from( { length: Math.floor( end * 30 ) }, ( _, i ) => new THREE.Vector3().setFromMatrixPosition( trace.at( [ parts[ side ].foot ], i )[ 0 ] ) );

	};
	return { scene, rig, parts, doc, runtime, feet };

}

const reach = points => new THREE.Box3().setFromPoints( points ).getSize( new THREE.Vector3() ).setY( 0 ).length();

test( 'feet stay where they land while the body moves over them', () => {

	const { rig, doc, runtime, feet } = stage();
	doc.clips.length = 1;
	const clip = structuredClone( doc.clips[ 0 ] ), left = feet( 'l', 2 ), right = feet( 'r', 2 );
	assert.ok( reach( right ) > .1 );
	const { strip, steps, slide } = plantFeet( doc, rig, runtime, { start: 0, end: 2, id: 'plant' } );
	assert.equal( steps, 3 );
	assert.ok( slide.before > .2 && slide.after < .002, JSON.stringify( slide ) );
	assert.deepEqual( doc.clips[ 0 ], clip );
	assert.equal( strip.blend, 'combine' );
	assert.equal( strip.layer, 1 );
	const planted = feet( 'r', 2 ), stepping = feet( 'l', 2 );
	assert.ok( reach( planted ) < .003, `right foot moves ${ reach( planted ) }` );
	assert.ok( reach( stepping.slice( 0, 17 ) ) < .003 && reach( stepping.slice( 44 ) ) < .003 );
	// The lifted foot still lifts, and nothing jumps.
	assert.ok( Math.abs( Math.max( ...stepping.map( point => point.y ) ) - Math.max( ...left.map( point => point.y ) ) ) < .01 );
	assert.ok( Math.max( ...stepping.slice( 1 ).map( ( point, i ) => point.distanceTo( stepping[ i ] ) ) ) < 2 * Math.max( ...left.slice( 1 ).map( ( point, i ) => point.distanceTo( left[ i ] ) ) ) );

} );

test( 'planting covers a cross-fade, replaces its earlier result, and goes when phrases move', () => {

	const { rig, doc, runtime, feet } = stage(), ids = [ 'p0', 'p1' ];
	let made = 0;
	const makeId = () => 'plant' + made ++;
	chainStrips( doc, ids, runtime, { overlap: .5 } );
	const blend = data => feet( 'r', 3.4, data ).slice( 45, 61 ), before = reach( blend() );
	const [ { object, slide } ] = plantStrips( doc, ids, runtime, makeId );
	assert.equal( object, rig.uuid );
	assert.ok( before > .04 && reach( blend() ) < .003, `${ before } to ${ reach( blend() ) }` );
	const [ again ] = plantStrips( doc, [ ...ids, 'plant0' ], runtime, makeId );
	assert.deepEqual( doc.clips.filter( clip => clip.plants ).map( clip => clip.id ), [ 'plant1' ] );
	assert.ok( Math.abs( again.slide.before - slide.before ) < 1e-9 );
	doc.clips.push( { id: 'fix', corrects: 'p1', start: 1.5, duration: 2, layer: 1, blend: 'combine', tracks: [] } );
	chainStrips( doc, [ ...ids, 'plant1', 'fix' ], runtime, { overlap: 0 } );
	assert.deepEqual( doc.clips.map( clip => [ clip.id, clip.start ] ), [ [ 'p0', 0 ], [ 'p1', 2 ], [ 'fix', 2 ] ] );

} );

test( 'a figure without two legs is refused', () => {

	const { doc, runtime } = stage(), rig = new THREE.Group();
	assert.throws( () => plantFeet( doc, rig, runtime, { start: 0, end: 2 } ), /two legs/ );

} );
