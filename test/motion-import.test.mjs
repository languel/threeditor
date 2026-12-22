import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from '../build/three.module.js';
import { BVHLoader } from '../examples/jsm/loaders/BVHLoader.js';
import { armatureBones, findBone } from '../engine/rigging/Armature.js';
import { boneSide, humanoidParts } from '../engine/rigging/Humanoid.js';
import { MotionSampler } from '../engine/rigging/MotionSampler.js';
import { armatureFromBVH, armatureFromSkeleton, motionUnitScale } from '../engine/rigging/SkeletonImport.js';
import { retargetMotion } from '../engine/rigging/Retarget.js';
import { TimelineRuntime } from '../engine/animation/TimelineRuntime.js';
import { withArmaturePose } from '../engine/rigging/ArmaturePose.js';
import { fitQuickRig } from '../editor/js/rigging/QuickRig.js';

// A T-pose performer in centimetres, with Mixamo's names: LeftLeg is the shin.
const joints = [
	[ 'Hips', null, [ 0, 0, 0 ] ], [ 'Spine', 'Hips', [ 0, 12, 0 ] ], [ 'Spine1', 'Spine', [ 0, 15, 0 ] ],
	[ 'Neck', 'Spine1', [ 0, 25, 0 ] ], [ 'Head', 'Neck', [ 0, 10, 2 ] ],
	...[ [ 'Left', 1 ], [ 'Right', - 1 ] ].flatMap( ( [ side, x ] ) => [
		[ side + 'Shoulder', 'Spine1', [ 4 * x, 20, 0 ] ], [ side + 'Arm', side + 'Shoulder', [ 12 * x, 0, 0 ] ],
		[ side + 'ForeArm', side + 'Arm', [ 28 * x, 0, 0 ] ], [ side + 'Hand', side + 'ForeArm', [ 26 * x, 0, 0 ] ],
		[ side + 'UpLeg', 'Hips', [ 9 * x, - 4, 0 ] ], [ side + 'Leg', side + 'UpLeg', [ 0, - 42, 0 ] ],
		[ side + 'Foot', side + 'Leg', [ 0, - 41, 0 ] ], [ side + 'ToeBase', side + 'Foot', [ 0, - 7, 14 ] ]
	] )
];

function performerBVH( frames = 31, fps = 60 ) {

	const order = [];
	const write = ( [ name, parent, offset ], depth ) => {

		order.push( name );
		const pad = '\t'.repeat( depth );
		const children = joints.filter( joint => joint[ 1 ] === name );
		return `${ pad }${ parent ? 'JOINT' : 'ROOT' } ${ name }\n${ pad }{\n${ pad }\tOFFSET ${ offset.join( ' ' ) }\n` +
			`${ pad }\tCHANNELS ${ parent ? '3' : '6 Xposition Yposition Zposition' } Zrotation Xrotation Yrotation\n` +
			( children.length ? children.map( child => write( child, depth + 1 ) ).join( '' ) : `${ pad }\tEnd Site\n${ pad }\t{\n${ pad }\t\tOFFSET 0 4 0\n${ pad }\t}\n` ) + `${ pad }}\n`;

	};
	const hierarchy = write( joints[ 0 ], 0 );
	const turns = { LeftArm: u => [ - 70 * u, 20 * u, 0 ], LeftForeArm: u => [ 0, 0, - 80 * u ], RightUpLeg: u => [ 0, - 60 * u, 10 * u ], RightLeg: u => [ 0, 70 * u, 0 ], Spine: u => [ 5 * u, 10 * u, 30 * u ] };
	const lines = Array.from( { length: frames }, ( _, i ) => {

		const u = i / ( frames - 1 );
		return order.flatMap( name => [ ...( name === 'Hips' ? [ 0, 94, 50 * u ] : [] ), ...( turns[ name ]?.( u ) ?? [ 0, 0, 0 ] ) ] ).join( ' ' );

	} );
	return `HIERARCHY\n${ hierarchy }MOTION\nFrames: ${ frames }\nFrame Time: ${ 1 / fps }\n${ lines.join( '\n' ) }\n`;

}

const read = ( sampler, name, out = new THREE.Vector3() ) => out.fromArray( sampler.positions, sampler.indexOf( name ) * 3 );
const quickRig = () => fitQuickRig( THREE, new THREE.Mesh( new THREE.BoxGeometry( 1.2, 1.1, .3 ) ), 'humanoid' );

test( 'A BVH take becomes an armature whose joints follow the file', () => {

	const text = performerBVH();
	const { rig, clip, scale, height } = armatureFromBVH( THREE, BVHLoader, text, { name: 'Take' } );
	assert.equal( scale, .01 );
	assert.ok( height > 1 && height < 2 );
	assert.equal( rig.animations[ 0 ], clip );
	assert.equal( findBone( rig, 'ENDSITE' ), undefined );
	assert.equal( findBone( rig, 'LeftForeArm' ).userData.armatureBone.connected, true );

	const raw = new BVHLoader().parse( text ), stage = new THREE.Group().add( raw.skeleton.bones[ 0 ] );
	const mixer = new THREE.AnimationMixer( raw.skeleton.bones[ 0 ] );
	mixer.clipAction( raw.clip ).play();
	const sampler = new MotionSampler( rig, clip ), expected = new THREE.Vector3();
	for ( const time of [ 0, .21, .5 ] ) {

		mixer.setTime( Math.min( time, raw.clip.duration - 1e-6 ) );
		stage.updateMatrixWorld( true );
		sampler.sample( time );
		for ( const bone of raw.skeleton.bones ) if ( bone.name !== 'ENDSITE' ) {

			assert.ok( read( sampler, bone.name ).distanceTo( bone.getWorldPosition( expected ).multiplyScalar( .01 ) ) < 1e-4, bone.name + ' at ' + time );

		}

	}

} );

test( 'Bones run along their limbs and a chest points at the neck', () => {

	const { rig } = armatureFromBVH( THREE, BVHLoader, performerBVH() );
	rig.updateMatrixWorld( true );
	for ( const [ bone, next ] of [ [ 'LeftArm', 'LeftForeArm' ], [ 'RightUpLeg', 'RightLeg' ], [ 'Spine1', 'Neck' ], [ 'Hips', 'Spine' ] ] ) {

		const from = findBone( rig, bone ), to = findBone( rig, next );
		const tail = from.localToWorld( new THREE.Vector3( 0, from.userData.armatureBone.length, 0 ) );
		assert.ok( tail.distanceTo( to.getWorldPosition( new THREE.Vector3() ) ) < 1e-6, bone );

	}

} );

test( 'Sampling matches timeline playback, honors a caller’s array and leaves the scene alone', () => {

	const { rig, clip } = armatureFromBVH( THREE, BVHLoader, performerBVH() );
	const scene = new THREE.Scene().add( rig );
	const hand = findBone( rig, 'LeftHand' );
	const before = armatureBones( rig ).map( bone => bone.quaternion.toArray() );
	const sampler = new MotionSampler( rig, clip ), trail = new Float32Array( sampler.names.length * 3 );
	assert.equal( sampler.sample( .3, trail ), trail );
	assert.deepEqual( armatureBones( rig ).map( bone => bone.quaternion.toArray() ), before );
	const runtime = new TimelineRuntime( { scene, scripts: {}, object: uuid => scene.getObjectByProperty( 'uuid', uuid ) } );
	runtime.apply( { fps: 30, clips: [ { id: 'a', start: 2, duration: clip.duration, tracks: [], animation: { object: rig.uuid, clip: clip.uuid } } ] }, 2.3 );
	scene.updateMatrixWorld( true );
	assert.ok( hand.getWorldPosition( new THREE.Vector3() ).distanceTo( new THREE.Vector3().fromArray( trail, sampler.indexOf( hand.uuid ) * 3 ) ) < 1e-5 );
	runtime.clear();
	assert.ok( armatureBones( rig ).every( ( bone, i ) => bone.quaternion.toArray().every( ( value, axis ) => Math.abs( value - before[ i ][ axis ] ) < 1e-9 ) ) );

} );

test( 'A lower frame rate keeps the first and last frames', () => {

	const full = armatureFromBVH( THREE, BVHLoader, performerBVH( 121, 120 ) ).clip;
	const thin = armatureFromBVH( THREE, BVHLoader, performerBVH( 121, 120 ), { fps: 30 } ).clip;
	const [ a, b ] = [ full, thin ].map( clip => clip.tracks.at( - 1 ).times );
	assert.equal( a.length, 121 );
	assert.equal( b.length, 31 );
	assert.equal( b[ 0 ], 0 );
	assert.equal( b.at( - 1 ), a.at( - 1 ) );

} );

test( 'Unusable motion files are refused with a reason', () => {

	const load = ( text, options ) => () => armatureFromBVH( THREE, BVHLoader, text, options );
	assert.throws( load( 'solid mesh' ), /not a BVH/ );
	const text = performerBVH();
	assert.throws( load( text.slice( 0, - 400 ) ), /ends early|missing values/ );
	assert.throws( load( text, { scale: 0 } ), /scale above zero/ );
	assert.deepEqual( [ 1.7, 170, 67 ].map( motionUnitScale ), [ 1, .01, .01 ] );

} );

test( 'Converting a skinned model keeps its surface and its clips', () => {

	const root = new THREE.Bone(), elbow = new THREE.Bone(), wrist = new THREE.Bone();
	root.name = 'Upper'; elbow.name = 'Lower'; wrist.name = 'Tip';
	// Limbs along X with rolled joints, as a glTF exporter may write them.
	elbow.position.x = wrist.position.x = 1;
	root.quaternion.setFromEuler( new THREE.Euler( .3, .2, .5 ) );
	elbow.quaternion.setFromEuler( new THREE.Euler( 1.1, 0, .2 ) );
	root.add( elbow.add( wrist ) );
	const holder = new THREE.Group().add( root ), model = new THREE.Group().add( holder );
	const geometry = new THREE.BoxGeometry( 2, .2, .2, 8 );
	const count = geometry.attributes.position.count, index = new Uint16Array( count * 4 ), weight = new Float32Array( count * 4 );
	for ( let i = 0; i < count; i ++ ) { index.set( [ 0, 1, 2, 0 ], i * 4 ); weight.set( [ .5, .3, .2, 0 ], i * 4 ); }
	geometry.setAttribute( 'skinIndex', new THREE.BufferAttribute( index, 4 ) );
	geometry.setAttribute( 'skinWeight', new THREE.BufferAttribute( weight, 4 ) );
	const mesh = new THREE.SkinnedMesh( geometry );
	model.add( mesh );
	model.updateMatrixWorld( true );
	mesh.bind( new THREE.Skeleton( [ root, elbow, wrist ] ) );
	const lamp = new THREE.Object3D();
	lamp.position.set( .2, .3, .1 );
	elbow.add( lamp );
	const turn = new THREE.Quaternion().setFromEuler( new THREE.Euler( .4, - .9, 1.2 ) );
	const clip = new THREE.AnimationClip( 'Bend', 1, [ new THREE.QuaternionKeyframeTrack( 'Lower.quaternion', [ 0, 1 ], [ ...elbow.quaternion, ...turn ] ) ] );

	const look = () => {

		model.updateMatrixWorld( true );
		return [ 0, 9, 20 ].map( i => mesh.getVertexPosition( i, new THREE.Vector3() ).applyMatrix4( mesh.matrixWorld ) ).concat( lamp.getWorldPosition( new THREE.Vector3() ) );

	};
	const play = clip => {

		const mixer = new THREE.AnimationMixer( model );
		mixer.clipAction( clip ).play();
		mixer.setTime( .7 );
		const result = look();
		mixer.stopAllAction();
		return result;

	};
	const still = look(), moving = play( clip );
	const { clips: [ converted ] } = armatureFromSkeleton( THREE, holder, { clips: [ clip ] } );
	look().forEach( ( point, i ) => assert.ok( point.distanceTo( still[ i ] ) < 1e-6 ) );
	play( converted ).forEach( ( point, i ) => assert.ok( point.distanceTo( moving[ i ] ) < 1e-5 ) );
	assert.ok( elbow.position.distanceTo( new THREE.Vector3( 0, 1, 0 ) ) < 1e-6 );
	assert.throws( () => armatureFromSkeleton( THREE, holder ), /already an armature/ );

} );

test( 'Body parts are found under common naming styles', () => {

	const sides = [ 'mixamorig:LeftHand', 'Hand.L', 'hand_l', 'LeftForeArm', 'ShoulderL', 'lfemur', 'Bip01 L Thigh', 'J_Bip_L_Hand', 'Neo_LeftUpLeg' ];
	assert.deepEqual( sides.map( boneSide ), sides.map( () => 'l' ) );
	assert.deepEqual( [ 'Spine', 'Collar', 'Lower', 'Root', 'pelvis', 'Head' ].map( boneSide ), Array( 6 ).fill( null ) );
	const { rig } = armatureFromBVH( THREE, BVHLoader, performerBVH() );
	const parts = humanoidParts( rig );
	assert.deepEqual( [ parts.hips, parts.l.thigh, parts.l.shin, parts.r.upperArm, parts.r.clavicle, parts.l.toe, parts.head ].map( bone => bone.name ),
		[ 'Hips', 'LeftUpLeg', 'LeftLeg', 'RightArm', 'RightShoulder', 'LeftToeBase', 'Head' ] );
	assert.equal( humanoidParts( quickRig() ).l.hand.name, 'Hand.L' );

} );

test( 'Retargeting copies limb directions and scaled travel to a different figure', () => {

	const { rig, clip } = armatureFromBVH( THREE, BVHLoader, performerBVH() );
	const figure = quickRig();
	const { clip: fitted, scale, unmatched } = retargetMotion( THREE, rig, clip, figure );
	assert.deepEqual( unmatched, [] );
	const from = new MotionSampler( rig, clip ), to = new MotionSampler( figure, fitted );
	const a = humanoidParts( rig ), b = humanoidParts( figure );
	const direction = ( sampler, first, second ) => read( sampler, second.uuid ).sub( read( sampler, first.uuid, new THREE.Vector3() ) ).normalize();
	for ( const time of [ 0, .25, .5 ] ) {

		from.sample( time );
		to.sample( time );
		for ( const side of [ 'l', 'r' ] ) for ( const [ first, second ] of [ [ 'upperArm', 'forearm' ], [ 'forearm', 'hand' ], [ 'thigh', 'shin' ], [ 'shin', 'foot' ] ] ) {

			assert.ok( direction( from, a[ side ][ first ], a[ side ][ second ] ).angleTo( direction( to, b[ side ][ first ], b[ side ][ second ] ) ) < 1e-3, side + first + time );

		}

	}
	const travel = sampler => { sampler.sample( 0 ); const start = read( sampler, 'Hips' ).z; sampler.sample( .5 ); return read( sampler, 'Hips' ).z - start; };
	assert.ok( Math.abs( travel( to ) - travel( from ) * scale ) < 1e-4 );
	assert.ok( Math.abs( travel( new MotionSampler( figure, retargetMotion( THREE, rig, clip, figure, { travel: false } ).clip ) ) ) < 1e-6 );
	assert.throws( () => retargetMotion( THREE, rig, clip, rig ), /two different/ );

} );

test( 'A figure facing another way up receives the same performance', () => {

	const { rig, clip } = armatureFromBVH( THREE, BVHLoader, performerBVH() );
	const figure = quickRig();
	// Z up, facing -Y, as Blender authors characters.
	const zUp = new THREE.Quaternion().setFromAxisAngle( new THREE.Vector3( 1, 0, 0 ), Math.PI / 2 );
	for ( const bone of figure.children ) {

		const rest = bone.userData.armatureBone;
		rest.position = new THREE.Vector3().fromArray( rest.position ).applyQuaternion( zUp ).toArray();
		rest.quaternion = new THREE.Quaternion().fromArray( rest.quaternion ).premultiply( zUp ).toArray();

	}
	const plain = quickRig(), to = new MotionSampler( figure, retargetMotion( THREE, rig, clip, figure ).clip );
	const reference = new MotionSampler( plain, retargetMotion( THREE, rig, clip, plain ).clip );
	to.sample( .5 );
	reference.sample( .5 );
	for ( const name of [ 'Hips', 'Hand.L', 'Foot.R', 'Head' ] ) assert.ok( read( to, name ).distanceTo( read( reference, name, new THREE.Vector3() ).applyQuaternion( zUp ) ) < 1e-4, name );

} );

test( 'IK controls follow retargeted limbs, so live IK leaves the pose where the motion put it', () => {

	const { rig, clip } = armatureFromBVH( THREE, BVHLoader, performerBVH() );
	const figure = quickRig(), scene = new THREE.Scene().add( figure );
	const fitted = retargetMotion( THREE, rig, clip, figure ).clip, sampler = new MotionSampler( figure, fitted );
	const mixer = new THREE.AnimationMixer( figure );
	mixer.clipAction( fitted ).play();
	mixer.setTime( .4 );
	sampler.sample( .4 );
	scene.updateMatrixWorld( true );
	const inverse = figure.matrixWorld.clone().invert();
	withArmaturePose( THREE, scene, () => {

		for ( const name of [ 'Forearm.L', 'Hand.L', 'Shin.R', 'Foot.R' ] ) {

			const actual = findBone( figure, name ).getWorldPosition( new THREE.Vector3() ).applyMatrix4( inverse );
			assert.ok( actual.distanceTo( read( sampler, name ) ) < 2e-3, name + ' ' + actual.distanceTo( read( sampler, name ) ) );

		}

	} );

} );

test( 'Converting and undoing swap every bone helper before the viewport can draw', async () => {

	const { ConvertSkeletonCommand, skeletonState } = await import( '../editor/js/commands/ConvertSkeletonCommand.js' );
	const model = new THREE.Group();
	const root = new THREE.Bone(), tip = new THREE.Bone();
	root.name = 'Root';
	tip.name = 'Tip';
	tip.position.x = 1;
	root.add( tip );
	model.add( root );
	const helpers = new Set();
	let batching = false;
	const signal = () => ( { dispatch() {

		assert.equal( batching, false );
		for ( const bone of helpers ) assert.ok( bone.userData.armatureBone );

	} } );
	const editor = {
		signals: { objectChanged: signal(), sceneGraphChanged: signal() },
		batchHelpers( callback ) { batching = true; callback(); batching = false; },
		removeHelper( object ) { assert.ok( batching ); helpers.delete( object ); },
		addHelper( object ) {

			assert.ok( batching );
			for ( const bone of helpers ) assert.ok( bone.userData.armatureBone, 'an old helper outlived its armature data' );
			if ( object.userData.armatureBone ) helpers.add( object );

		}
	};
	const before = skeletonState( model );
	armatureFromSkeleton( THREE, model );
	const command = new ConvertSkeletonCommand( editor, model, before, skeletonState( model ) );
	command.execute();
	assert.equal( helpers.size, 2 );
	command.undo();
	assert.equal( helpers.size, 0 );
	assert.equal( root.userData.armatureBone, undefined );
	assert.ok( Math.abs( tip.position.x - 1 ) < 1e-6 );
	command.execute();
	assert.equal( helpers.size, 2 );

} );
