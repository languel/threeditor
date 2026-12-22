import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from '../build/three.module.js';
import { BVHLoader } from '../examples/jsm/loaders/BVHLoader.js';
import * as armature from '../engine/rigging/Armature.js';
import * as armaturePose from '../engine/rigging/ArmaturePose.js';
import * as humanoid from '../engine/rigging/Humanoid.js';
import * as sampling from '../engine/rigging/MotionSampler.js';
import * as imports from '../engine/rigging/SkeletonImport.js';
import * as retarget from '../engine/rigging/Retarget.js';
import { fitQuickRig } from '../editor/js/rigging/QuickRig.js';
import { browserModel, browserTakeClip, buildRequest, capturePose, defaultBrief, pathPoints, takeClip, takesOf } from '../addons/motion-director.js';

const engine = { ...armature, ...armaturePose, ...humanoid, ...sampling, ...imports, ...retarget, BVHLoader };
const near = ( actual, expected, tolerance, message ) => assert.ok( Math.abs( actual - expected ) <= tolerance, `${ message ?? '' } ${ actual } is not ${ expected }` );

// A small stand-in for Kimodo's skeleton with its joint names, facing +Z in a T-pose. Centimetres.
const HIPS = 95;
const joints = [
	[ 'Hips', 'Root', [ 0, 100, 0 ] ], [ 'Spine1', 'Hips', [ 0, 12, 0 ] ], [ 'Chest', 'Spine1', [ 0, 20, 0 ] ], [ 'Neck1', 'Chest', [ 0, 24, 0 ] ], [ 'Head', 'Neck1', [ 0, 12, 1 ] ],
	...[ [ 'Left', 1 ], [ 'Right', - 1 ] ].flatMap( ( [ side, x ] ) => [
		[ side + 'Shoulder', 'Chest', [ 4 * x, 18, 0 ] ], [ side + 'Arm', side + 'Shoulder', [ 13 * x, 0, 0 ] ], [ side + 'ForeArm', side + 'Arm', [ 28 * x, 0, 0 ] ], [ side + 'Hand', side + 'ForeArm', [ 25 * x, 0, 0 ] ],
		[ side + 'Leg', 'Hips', [ 9 * x, - 4, 0 ] ], [ side + 'Shin', side + 'Leg', [ 0, - 42, 0 ] ], [ side + 'Foot', side + 'Shin', [ 0, - 41, 0 ] ], [ side + 'ToeBase', side + 'Foot', [ 0, - 6, 13 ] ]
	] )
];

function writeBVH( frames ) {

	const order = [];
	const write = ( name, offset, depth ) => {

		order.push( name );
		const pad = '  '.repeat( depth );
		return `${ pad }${ depth ? 'JOINT' : 'ROOT' } ${ name }\n${ pad }{\n${ pad }  OFFSET ${ offset.join( ' ' ) }\n${ pad }  CHANNELS ` +
			`${ depth < 2 ? '6 Xposition Yposition Zposition' : '3' } Zrotation Yrotation Xrotation\n` +
			joints.filter( joint => joint[ 1 ] === name ).map( joint => write( joint[ 0 ], joint[ 2 ], depth + 1 ) ).join( '' ) + `${ pad }}\n`;

	};
	const hierarchy = write( 'Root', [ 0, 0, 0 ], 0 );
	const lines = frames.map( ( { root, rotations } ) => order.flatMap( name => {

		if ( name === 'Root' ) return [ 0, 0, 0, 0, 0, 0 ];
		const euler = new THREE.Euler().setFromQuaternion( rotations?.[ name ] ?? new THREE.Quaternion(), 'ZYX' );
		const turn = [ euler.z, euler.y, euler.x ].map( THREE.MathUtils.radToDeg );
		return name === 'Hips' ? [ ...root.map( value => value * 100 ), ...turn ] : turn;

	} ).map( value => value.toFixed( 6 ) ).join( ' ' ) );
	return `HIERARCHY\n${ hierarchy }MOTION\nFrames: ${ frames.length }\nFrame Time: 0.0333333\n${ lines.join( '\n' ) }\n`;

}

const skeleton = { bvh: writeBVH( [ 0, 1 ].map( () => ( { root: [ 0, HIPS / 100, 0 ] } ) ) ), joints: joints.map( joint => joint[ 0 ] ), hips: HIPS / 100 };

// Plays the constraints literally: holds each pose until the next and slides along the guides.
function perform( { frames, constraints } ) {

	const pose = constraints.find( entry => entry.type === 'fullbody' ), floor = new Map();
	for ( const entry of constraints ) entry.frame_indices.forEach( ( frame, i ) => floor.set( frame, entry.smooth_root_2d[ i ] ) );
	const marks = [ ...floor.keys() ].sort( ( a, b ) => a - b );
	return writeBVH( Array.from( { length: frames }, ( _, frame ) => {

		const k = pose ? Math.max( 0, pose.frame_indices.findLastIndex( index => index <= frame ) ) : 0;
		const next = marks.find( mark => mark >= frame ) ?? marks.at( - 1 ), before = marks.findLast( mark => mark <= frame ) ?? next;
		const [ x, z ] = marks.length ? [ 0, 1 ].map( axis => THREE.MathUtils.lerp( floor.get( before )[ axis ], floor.get( next )[ axis ], next === before ? 0 : ( frame - before ) / ( next - before ) ) ) : [ 0, 0 ];
		return {
			root: [ x, pose ? pose.root_positions[ k ][ 1 ] : HIPS / 100, z ],
			rotations: pose && Object.fromEntries( skeleton.joints.map( ( name, j ) => {

				const vector = new THREE.Vector3( ...pose.local_joints_rot[ k ][ j ] ), angle = vector.length();
				return [ name, new THREE.Quaternion().setFromAxisAngle( angle ? vector.divideScalar( angle ) : vector.set( 1, 0, 0 ), angle ) ];

			} ) )
		};

	} ) );

}

const figure = () => fitQuickRig( THREE, new THREE.Mesh( new THREE.BoxGeometry( 1.2, 1.1, .3 ) ), 'humanoid' );
const brief = change => ( { ...structuredClone( defaultBrief ), prompt: 'A dancer turns', seconds: 2, ...change } );
const line = points => points.map( point => new THREE.Vector3( ...point ) );

function jointsAt( rig, clip, time ) {

	const sampler = new sampling.MotionSampler( rig, clip ), parts = humanoid.humanoidParts( rig );
	const positions = sampler.sample( time );
	return Object.fromEntries( [ [ 'hips', parts.hips ], ...[ 'l', 'r' ].flatMap( side => [ 'hand', 'shin', 'foot' ].map( part => [ side + part, parts[ side ][ part ] ] ) ) ]
		.map( ( [ name, bone ] ) => [ name, new THREE.Vector3().fromArray( positions, sampler.bones.indexOf( bone ) * 3 ) ] ) );

}

function crouch( rig ) {

	const parts = humanoid.humanoidParts( rig );
	parts.hips.position.y -= .12;
	parts.hips.position.x += .2;
	parts.hips.rotateY( .5 );
	parts.l.thigh.rotateX( .7 );
	parts.l.shin.rotateX( - .9 );
	parts.r.upperArm?.rotateZ( .8 );
	return rig;

}

test( 'A captured pose reaches Kimodo and comes back to the same place on the figure', () => {

	const rig = crouch( figure() ), scene = new THREE.Scene().add( rig );
	const bones = capturePose( THREE, engine, scene, rig );
	const pose = new THREE.AnimationClip( 'Pose', 0, armature.armatureBones( rig ).flatMap( bone => [
		new THREE.VectorKeyframeTrack( bone.uuid + '.position', [ 0 ], bones[ bone.uuid ].position ), new THREE.QuaternionKeyframeTrack( bone.uuid + '.quaternion', [ 0 ], bones[ bone.uuid ].quaternion )
	] ) );
	const { request, origin, lift } = buildRequest( THREE, engine, { rig, brief: brief( { poses: [ { id: 'a', time: 0, bones } ] } ), skeleton } );
	assert.equal( request.frames, 60 );
	assert.deepEqual( request.constraints.map( entry => entry.type ), [ 'fullbody' ] );
	request.constraints[ 0 ].smooth_root_2d[ 0 ].forEach( value => near( value, 0, 1e-9 ) );
	near( request.heading, .5, .02, 'heading' );
	const clip = takeClip( THREE, engine, { rig, bvh: perform( request ), origin, lift, name: 'Take 1' } );
	const wanted = jointsAt( rig, pose, 0 ), got = jointsAt( rig, clip, 1 );
	for ( const name in wanted ) near( got[ name ].distanceTo( wanted[ name ] ), 0, .015, name );

} );

test( 'A standing figure stays on its own floor', () => {

	const rig = figure();
	const { request, origin, lift } = buildRequest( THREE, engine, { rig, brief: brief(), skeleton } );
	assert.deepEqual( request.constraints, [] );
	const clip = takeClip( THREE, engine, { rig, bvh: perform( request ), origin, lift, name: 'Take 1' } );
	const rest = jointsAt( rig, new THREE.AnimationClip( 'Rest', 0, [] ), 0 ), got = jointsAt( rig, clip, 1 );
	for ( const name of [ 'hips', 'lfoot', 'rfoot' ] ) near( got[ name ].distanceTo( rest[ name ] ), 0, .02, name );

} );

test( 'A take follows the drawn path in world space, and poses turn along it', () => {

	const rig = figure(), scene = new THREE.Scene().add( rig );
	rig.position.set( 3, 0, - 1 );
	rig.rotation.y = .7;
	scene.updateMatrixWorld( true );
	const bones = capturePose( THREE, engine, scene, rig );
	const path = line( [ [ 1, 0, 1 ], [ 1, .1, 3 ], [ 3, 0, 3 ] ] );
	const { request, origin, lift } = buildRequest( THREE, engine, { rig, brief: brief( { poses: [ { id: 'a', time: 2, bones } ] } ), skeleton, path } );
	const [ pose, guide ] = request.constraints;
	assert.deepEqual( pose.frame_indices, [ 59 ] );
	assert.ok( ! guide.frame_indices.includes( 59 ) );
	guide.smooth_root_2d[ 0 ].forEach( value => near( value, 0, 1e-9 ) );
	guide.global_root_heading.forEach( ( [ c, s ] ) => near( Math.hypot( c, s ), 1, 1e-9 ) );
	const clip = takeClip( THREE, engine, { rig, bvh: perform( request ), origin, lift, name: 'Take 1' } );
	const at = time => jointsAt( rig, clip, time ).hips.applyMatrix4( rig.matrixWorld );
	near( at( 0 ).x, 1, .01 );
	near( at( 0 ).z, 1, .01 );
	near( at( clip.duration ).x, 3, .02 );
	near( at( clip.duration ).z, 3, .02 );
	const guided = at( 24 / 30 ); // Four metres in 59 frames, at a frame that carries a guide.
	near( guided.x, 1, .02 );
	near( guided.z, 1 + 4 * 24 / 59, .02 );
	// The path ends toward world +X, so the figure's left side ends toward -Z.
	const end = jointsAt( rig, clip, clip.duration );
	const left = end.lfoot.clone().sub( end.rfoot ).applyQuaternion( rig.quaternion ).normalize();
	near( left.z, - 1, .02 );

} );

test( 'A path without facing leaves the direction to the model', () => {

	const { request } = buildRequest( THREE, engine, { rig: figure(), brief: brief( { facePath: false } ), skeleton, path: line( [ [ 0, 0, 0 ], [ 2, 0, 0 ] ] ) } );
	assert.equal( request.constraints[ 0 ].global_root_heading, undefined );
	assert.equal( request.heading, 0 );

} );

test( 'Directions that cannot work are explained', () => {

	const rig = figure();
	assert.throws( () => buildRequest( THREE, engine, { rig, brief: brief( { seconds: 30 } ), skeleton } ), /1 to 10 seconds/ );
	assert.throws( () => buildRequest( THREE, engine, { rig, brief: brief( { prompt: ' ' } ), skeleton } ), /Describe the movement/ );
	assert.throws( () => buildRequest( THREE, engine, { rig, brief: brief(), skeleton, path: line( [ [ 0, 0, 0 ], [ 0, 2, 0 ] ] ) } ), /too short/ );

} );

test( 'Paths are read in world space from drawn strokes', () => {

	const stroke = new THREE.Mesh();
	stroke.position.x = 2;
	stroke.geometry.userData.modeling = { kind: 'path', points: [ [ 0, 0, 0 ], [ 1, 0, 0 ] ] };
	assert.deepEqual( pathPoints( THREE, stroke ).map( point => point.x ), [ 2, 3 ] );
	assert.equal( pathPoints( THREE, new THREE.Mesh() ), null );

} );

test( 'Takes are the generated clips still on the timeline', () => {

	const rig = figure();
	const clips = [ 'a', 'b', 'c' ].map( name => new THREE.AnimationClip( name, 1, [] ) );
	clips[ 0 ].userData = { motionDirector: { seed: 4, prompt: 'x' } };
	clips[ 1 ].userData = { motionDirector: { seed: 5, prompt: 'x' } };
	rig.animations = clips;
	const strip = { id: 's', animation: { object: rig.uuid, clip: clips[ 1 ].uuid } };
	assert.deepEqual( takesOf( rig, { clips: [ strip ] } ).map( take => take.seed ), [ 5 ] );

} );

// ARDY Mini's 27 joints: name, parent and T-pose place in metres, measured from the hips.
const core = [
	[ 'Hips', - 1, [ 0, 0, 0 ] ], [ 'Spine', 0, [ 0, .071, - .047 ] ], [ 'Spine1', 1, [ 0, .164, - .064 ] ], [ 'Spine2', 2, [ 0, .259, - .072 ] ], [ 'Spine3', 3, [ 0, .353, - .072 ] ], [ 'Neck', 4, [ 0, .602, - .037 ] ], [ 'Head', 5, [ 0, .73, - .014 ] ],
	...[ [ 'Right', - 1, 7 ], [ 'Left', 1, 13 ] ].flatMap( ( [ side, x, at ] ) => [
		[ side + 'Shoulder', 4, [ .032 * x, .526, - .019 ] ], [ side + 'Arm', at, [ .191 * x, .526, - .019 ] ], [ side + 'ForeArm', at + 1, [ .486 * x, .526, - .019 ] ], [ side + 'Hand', at + 2, [ .719 * x, .526, - .019 ] ],
		[ side + 'HandEnd', at + 3, [ .789 * x, .526, - .019 ] ], [ side + 'HandThumb1', at + 3, [ .747 * x, .507, .028 ] ]
	] ),
	...[ [ 'Right', - 1, 19 ], [ 'Left', 1, 23 ] ].flatMap( ( [ side, x, at ] ) => [
		[ side + 'UpLeg', 0, [ .095 * x, - .028, 0 ] ], [ side + 'Leg', at, [ .095 * x, - .44, 0 ] ], [ side + 'Foot', at + 1, [ .095 * x, - .896, 0 ] ], [ side + 'ToeBase', at + 2, [ .095 * x, - .954, .161 ] ]
	] )
];
const coreSkeleton = { root_index: 0, joint_names: core.map( joint => joint[ 0 ] ), parents: core.map( joint => joint[ 1 ] ), neutral_joints: core.map( joint => joint[ 2 ] ) };

// The model's output for hand-made frames: `{ root, turns: { joint: quaternion } }`.
function dance( frames, fps = 20 ) {

	const joints = [], rotations = [];
	for ( const { root, turns = {} } of frames ) {

		const places = [], globals = [];
		core.forEach( ( [ name, parent, at ], i ) => {

			const local = turns[ name ] ?? new THREE.Quaternion();
			globals[ i ] = parent < 0 ? local.clone() : globals[ parent ].clone().multiply( local );
			places[ i ] = parent < 0 ? new THREE.Vector3( ...root ) : new THREE.Vector3( ...at ).sub( new THREE.Vector3( ...core[ parent ][ 2 ] ) ).applyQuaternion( globals[ parent ] ).add( places[ parent ] );
			joints.push( ...places[ i ].toArray() );
			const m = new THREE.Matrix4().makeRotationFromQuaternion( local ).elements;
			rotations.push( m[ 0 ], m[ 4 ], m[ 8 ], m[ 1 ], m[ 5 ], m[ 9 ], m[ 2 ], m[ 6 ], m[ 10 ] );

		} );

	}
	return { fps, frames: frames.length, joints: new Float32Array( joints ), rotations: new Float32Array( rotations ) };

}

const spin = ( axis, angle ) => new THREE.Quaternion().setFromAxisAngle( new THREE.Vector3( ...axis ), angle );

test( 'A browser take starts where the figure stands and keeps its floor', () => {

	const rig = figure();
	const motion = dance( Array.from( { length: 40 }, ( _, i ) => ( { root: [ 5, .954, 2 + i * .02 ], turns: { LeftArm: spin( [ 0, 0, 1 ], 1 ) } } ) ) );
	const clip = browserTakeClip( THREE, engine, { rig, motion, skeleton: coreSkeleton, name: 'Take 1' } );
	near( clip.duration, 39 / 20, 1e-6 );
	const rest = jointsAt( rig, new THREE.AnimationClip( 'Rest', 0, [] ), 0 ), start = jointsAt( rig, clip, 0 ), end = jointsAt( rig, clip, clip.duration );
	for ( const name of [ 'hips', 'lfoot', 'rfoot' ] ) near( start[ name ].distanceTo( rest[ name ] ), 0, .04, name );
	assert.ok( end.hips.z - start.hips.z > .4, 'walks forward, at this small figure’s scale' );
	near( end.hips.x, start.hips.x, 1e-3 );
	assert.ok( start.lhand.y > start.rhand.y + .3, 'only the left arm is raised' );

} );

test( 'A browser take starts at the floor path, facing along it', () => {

	const rig = figure(), scene = new THREE.Scene().add( rig );
	rig.position.set( 3, 0, - 1 );
	rig.rotation.y = .7;
	scene.updateMatrixWorld( true );
	const turn = spin( [ 0, 1, 0 ], - .4 ), forward = new THREE.Vector3( 0, 0, .05 ).applyQuaternion( turn );
	const motion = dance( Array.from( { length: 40 }, ( _, i ) => ( { root: [ 1 + forward.x * i, .954, forward.z * i ], turns: { Hips: turn } } ) ) );
	motion.shift = new Float32Array( 120 ).fill( .5 );
	const clip = browserTakeClip( THREE, engine, { rig, motion, skeleton: coreSkeleton, path: line( [ [ 1, 0, 1 ], [ 4, 0, 1 ] ] ), name: 'Take 1' } );
	const at = time => jointsAt( rig, clip, time ).hips.applyMatrix4( rig.matrixWorld );
	near( at( 0 ).x, 1, .01 );
	near( at( 0 ).z, 1, .01 );
	assert.ok( at( clip.duration ).x > 2 );
	near( at( clip.duration ).z, 1, .02 );

} );

// A stand-in for the vendored runtime that counts what would be downloaded.
function runtime( { complete = false, shaderF16 = true } = {} ) {

	const log = { downloads: 0, complete };
	const manifest = { skeleton: coreSkeleton, dimensions: { fps: 20 }, generation: { min_frames: 40, max_frames: 200 } };
	return { log, storage: {
		keys: async () => log.complete ? [ 'other', 'ardy-mini-model-files-v1-x' ] : [ 'other' ],
		open: async () => ( { keys: async () => [ { url: `${ log.base }?ardy-model-cache-complete=1` } ] } )
	}, module: {
		getWebGpuCapabilities: async () => ( { shaderF16 } ), preferredModelVariant: f16 => f16 ? 'fp16' : 'fp32',
		fetchModelManifest: async () => ( {} ), inspectModelCache: async () => ( { complete: log.complete && ! log.cleared } ),
		async loadModelAssets( url, progress, signal ) {

			if ( ! log.complete ) log.downloads ++;
			progress?.( { stage: 'downloading-model', completed: 1, total: 2 } );
			await new Promise( done => setTimeout( done ) );
			signal?.throwIfAborted();
			return {};

		},
		markModelCacheComplete: async () => { log.complete = true; }, clearModelCache: async () => { log.complete = false; },
		BrowserArdyRuntime: { create: async () => ( { manifest, dispose: async () => {}, generate: async ( { durationFrames } ) => {

			log.asked = durationFrames;
			const made = dance( Array.from( { length: durationFrames }, () => ( { root: [ 0, .954, 0 ] } ) ) );
			return { joints: made.joints, localRotations: made.rotations, frameCount: durationFrames };

		} } ) },
		postprocessMotion: ( { frameCount } ) => ( { rootTranslations: new Float32Array( frameCount * 3 ) } )
	} };

}

test( 'The browser model is downloaded only when a person asks', async () => {

	const { log, storage, module } = runtime();
	const model = browserModel( { load: async () => module, storage } );
	await assert.rejects( model.generate( { prompt: 'x', seconds: 1, seed: 1 } ), /isn’t downloaded yet/ );
	assert.equal( log.downloads, 0 );
	assert.deepEqual( [ model.state.status, model.state.megabytes ], [ 'missing', 690 ] );

	const stopped = model.download();
	await new Promise( done => setImmediate( done ) );
	model.cancel();
	await stopped;
	assert.equal( model.state.status, 'missing' );

	await model.download();
	assert.equal( model.state.status, 'ready' );
	const { motion } = await model.generate( { prompt: 'x', seconds: 1, seed: 1 } );
	assert.deepEqual( [ log.asked, motion.frames ], [ 40, 20 ], 'a short take is cut from the shortest one' );
	await assert.rejects( model.generate( { prompt: 'x', seconds: 11, seed: 1 } ), /up to 10 seconds/ );
	await model.remove();
	assert.equal( model.state.status, 'missing' );

} );

test( 'A download the browser has cleared is not fetched again unasked', async () => {

	const { log, storage, module } = runtime( { complete: true, shaderF16: false } );
	log.base = 'https://huggingface.co/intsuc/Llama-3-ARDY-Mini-Core40-Browser/resolve/1c21362effeecec0454bfc0d818661525ae6b387/fp32/';
	const model = browserModel( { load: async () => module, storage } );
	await model.ready;
	assert.deepEqual( [ model.state.status, model.state.megabytes ], [ 'ready', 725 ] );
	log.cleared = true;
	await assert.rejects( model.generate( { prompt: 'x', seconds: 2, seed: 1 } ), /isn’t downloaded yet/ );
	assert.equal( log.downloads, 0 );
	assert.equal( model.state.status, 'missing' );

} );

test( 'A browser without WebGPU says why', async () => {

	const model = browserModel( { load: async () => ( { getWebGpuCapabilities: async () => { throw new Error( 'WebGPU is required.' ); } } ) } );
	await assert.rejects( model.generate( { prompt: 'x', seconds: 2, seed: 1 } ), /can’t run here. WebGPU is required/ );

} );
