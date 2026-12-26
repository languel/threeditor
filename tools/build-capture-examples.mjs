// Builds the capture examples: node --import ./tools/node/import-map.mjs tools/build-capture-examples.mjs
import * as THREE from 'three';
import { readFile, writeFile } from 'node:fs/promises';
import { reduceKeys } from '../engine/core/Recorder.js';
import { BodyCapture, CaptureSession, Engine, FigureCapture } from '../engine/index.js';
import { boneRestFromPoints, createBone } from '../engine/rigging/Armature.js';
import { body, landmarks, phrase } from './capture-sources/body-points.mjs';
import { facePoints, pose } from './capture-sources/face-points.mjs';

const read = name => readFile( new URL( './capture-sources/' + name, import.meta.url ), 'utf8' );
const source = async name => ( await read( name ) ).replace( '// @include marks.js\n', await read( 'marks.js' ) );
const uuid = n => 'fa5e0000-0000-4000-8000-' + String( n ).padStart( 12, '0' ); // stable, so rebuilding gives the same file
const tidy = ( key, value ) => typeof value === 'number' ? Number( value.toFixed( 4 ) ) : value;

async function save( file, { title, scene, camera, scripts } ) {

	scene.name = title;
	// The script frames the picture. The editor would let you orbit the view it starts from.
	if ( ! camera.parent ) camera.userData.threeditor = { cameraController: 'none' };
	scene.updateMatrixWorld( true );
	camera.updateMatrixWorld( true );
	const json = {
		metadata: { type: 'App' },
		project: { title, renderer: 'WebGLRenderer', shadows: false, toneMapping: 0, cameraController: 'none', presentation: { mode: 'page' } },
		camera: camera.toJSON(), viewportCamera: camera.uuid, ...( camera.parent && { mainCamera: camera.uuid } ), viewportTarget: [ 0, 0, 0 ], scene: scene.toJSON(),
		scripts, environmentType: 'None', backgroundType: 'Color', history: { undos: [], redos: [] }
	};
	await writeFile( new URL( `../editor/examples/capture/${ file }.app.json`, import.meta.url ), JSON.stringify( json, tidy ) + '\n' );

}

// --- Face ----------------------------------------------------------------------

{

	const scene = new THREE.Scene();
	scene.uuid = uuid( 1 );
	scene.background = new THREE.Color( 0xece2d0 );
	const camera = new THREE.PerspectiveCamera( 30, 1, .1, 50 );
	camera.uuid = uuid( 2 );
	camera.name = 'Director';
	camera.position.set( 0, - .4, 8 );
	const head = new THREE.Group();
	head.uuid = uuid( 3 );
	head.name = 'Face';
	scene.add( head );
	facePoints.forEach( ( { name, landmark, place }, i ) => {

		const point = new THREE.Object3D();
		point.uuid = uuid( 100 + i );
		point.name = name;
		point.position.fromArray( place );
		point.userData.landmark = landmark;
		point.userData.emptyDisplay = { style: 'sphere', size: .025 }; // to see and pick it by in the editor
		head.add( point );

	} );

	// A short performance, so there is something to watch before the camera starts.
	const bump = ( t, at, reach ) => { const u = Math.max( 0, 1 - Math.abs( t - at ) / reach ); return u * u * ( 3 - 2 * u ); };
	const length = 9, fps = 20, frames = Array.from( { length: length * fps + 1 }, ( _, i ) => i / fps );
	const act = t => ( {
		blink: Math.max( bump( t, .8, .14 ), bump( t, 3.1, .14 ), bump( t, 6.4, .14 ), bump( t, 8.5, .14 ) ),
		smile: bump( t, 1.9, 1 ), jaw: Math.max( bump( t, 2.1, .5 ) * .35, bump( t, 7.3, .7 ), bump( t, 3.4, .2 ) * .4, bump( t, 3.8, .2 ) * .3 ),
		up: Math.max( bump( t, 7.3, .8 ), bump( t, 3.5, .5 ) * .4 ), wide: bump( t, 7.3, .7 ),
		down: bump( t, 5.1, 1.1 ), knit: bump( t, 5.1, 1.1 ), squint: bump( t, 5.1, 1.1 ), frown: bump( t, 5.1, 1.1 ) * .8, pucker: bump( t, 4.1, .4 ) * .7,
		lookX: bump( t, 2.9, .5 ) - bump( t, 5.8, .6 ), lookY: bump( t, 7.3, .7 ) * .6
	} );
	const keys = values => reduceKeys( frames.map( ( time, i ) => ( { time, value: values( time, i ), interpolation: 'linear' } ) ), .004 );
	const poses = frames.map( time => pose( act( time ) ) );
	const target = ( object, property ) => ( { kind: 'object', object, property } );
	scene.userData = {
		lesson: { title: 'Face in one line', instructions: 'Press Play, on a computer with a webcam or on a phone. Your face moves the landmarks, and the script on Face draws a line through them. Record a take: it becomes keys on the landmarks, which you can edit like any others.', source: 'https://github.com/languel/threeditor/blob/main/docs/phone.md' },
		capture: { mode: 'face', head: head.uuid, intro: 'Draw with your own face. The camera image stays on your device.' },
		timeline: { fps: 30, clips: [ { id: uuid( 4 ), name: 'Sample', take: 'Face', start: 0, duration: length, extrapolate: 'hold', tracks: [
			{ target: target( head.uuid, 'rotation' ), keys: keys( t => [ .12 * Math.sin( t * .9 ) - bump( t, 7.3, .9 ) * .16 + bump( t, 5.1, 1.1 ) * .12, .32 * Math.sin( t * .7 ), .1 * Math.sin( t * .5 + 1 ) ] ) },
			...facePoints.map( ( { name }, i ) => ( { target: target( uuid( 100 + i ), 'position' ), keys: keys( ( t, frame ) => poses[ frame ][ i ].place ) } ) )
		] } ] }
	};
	await save( 'face-line', { title: 'Face in one line', scene, camera, scripts: { [ head.uuid ]: [ { name: 'One line', source: await source( 'face-line.js' ), enabled: true } ] } } );

}

// A long-limbed figure, 1.8 m tall, arms a little out from the body. Heads and tails are in the rig.
function figure( id, first ) {

	const rig = new THREE.Group();
	rig.uuid = uuid( id );
	rig.name = 'Figure';
	rig.userData.armature = { version: 1 };
	const bones = new Map(), inverse = new THREE.Quaternion(), local = new THREE.Vector3();
	const bone = ( name, parent, head, tail ) => {

		const frame = bones.get( parent );
		const inside = point => local.fromArray( point ).sub( frame.head ).applyQuaternion( inverse.copy( frame.quaternion ).invert() ).toArray();
		const rest = frame ? boneRestFromPoints( THREE, inside( head ), inside( tail ) ) : boneRestFromPoints( THREE, head, tail );
		const made = createBone( THREE, name, rest ), quaternion = new THREE.Quaternion().fromArray( rest.quaternion );
		made.uuid = uuid( first + bones.size );
		( frame?.bone ?? rig ).add( made );
		bones.set( name, { bone: made, head: new THREE.Vector3( ...head ), quaternion: frame ? quaternion.premultiply( frame.quaternion ) : quaternion } );

	};
	bone( 'Hips', null, [ 0, .96, 0 ], [ 0, 1.08, 0 ] );
	bone( 'Spine', 'Hips', [ 0, 1.08, 0 ], [ 0, 1.26, 0 ] );
	bone( 'Chest', 'Spine', [ 0, 1.26, 0 ], [ 0, 1.48, 0 ] );
	bone( 'Neck', 'Chest', [ 0, 1.48, 0 ], [ 0, 1.58, .01 ] );
	bone( 'Head', 'Neck', [ 0, 1.58, .01 ], [ 0, 1.81, .02 ] );
	for ( const [ suffix, x ] of [ [ '.L', 1 ], [ '.R', - 1 ] ] ) {

		bone( 'Clavicle' + suffix, 'Chest', [ x * .02, 1.45, 0 ], [ x * .17, 1.45, 0 ] );
		bone( 'UpperArm' + suffix, 'Clavicle' + suffix, [ x * .17, 1.45, 0 ], [ x * .33, 1.19, 0 ] );
		bone( 'Forearm' + suffix, 'UpperArm' + suffix, [ x * .33, 1.19, 0 ], [ x * .47, .94, .03 ] );
		bone( 'Hand' + suffix, 'Forearm' + suffix, [ x * .47, .94, .03 ], [ x * .54, .8, .05 ] );
		bone( 'Thigh' + suffix, 'Hips', [ x * .095, .94, 0 ], [ x * .105, .5, .015 ] );
		bone( 'Shin' + suffix, 'Thigh' + suffix, [ x * .105, .5, .015 ], [ x * .11, .08, 0 ] );
		bone( 'Foot' + suffix, 'Shin' + suffix, [ x * .11, .08, 0 ], [ x * .13, .01, .19 ] );

	}
	return { rig, bones };

}
// Back to rest, once a take has been made.
function relax( bones ) {

	for ( const { bone } of bones.values() ) {

		const rest = bone.userData.armatureBone;
		bone.position.fromArray( rest.position );
		bone.quaternion.fromArray( rest.quaternion );

	}

}

// --- Body ----------------------------------------------------------------------

let dancer; // also performs in the camera example

{

	const scene = new THREE.Scene();
	scene.uuid = uuid( 1001 );
	scene.background = new THREE.Color( 0x15171c );
	const camera = new THREE.PerspectiveCamera( 35, 1, .1, 60 );
	camera.uuid = uuid( 1002 );
	camera.name = 'Director';
	camera.position.set( 0, 1.2, 5 );
	const { rig, bones } = figure( 1003, 1100 );
	scene.add( rig );
	scene.userData.capture = { mode: 'body', rig: rig.uuid, intro: 'Draw with your body. The camera image stays on your device.' };

	// A short phrase, danced through the same capture as a live body.
	const dance = phrase( [
		[ 0, {} ],
		[ 1.4, { armL: [ 60, 10, 95, 20 ], armR: [ 25, 10, 15, 30 ], side: - 8, look: 20, legR: [ 10, 0, 6, 0 ] } ],
		[ 2.6, { x: .15, armL: [ 165, 0, 172, 0 ], armR: [ 70, - 10, 40, 10 ], side: - 20, lean: - 6, tilt: - 15, legL: [ 3, 0, 0, 0 ], legR: [ 28, 0, 24, - 8 ], footR: 30 } ],
		[ 3.8, { x: 0, armL: [ 60, 60, 20, 95 ], armR: [ 50, 55, 15, 100 ], bow: 42, nod: 15, legL: [ 14, 50, 6, - 42 ], legR: [ 14, 50, 6, - 42 ] } ],
		[ 5, { x: - .25, armL: [ 95, 10, 100, 5 ], armR: [ 100, 5, 120, 0 ], bow: - 12, nod: - 15, yaw: 25, legL: [ 6, 0, 2, 0 ], legR: [ 8, 62, 4, - 25 ], footR: 35 } ],
		[ 6.2, { x: - .3, z: .2, yaw: - 60, twist: - 25, armL: [ 85, 50, 80, 70 ], armR: [ 95, - 20, 110, - 10 ], bow: 6, legL: [ 10, 25, 4, - 20 ], legR: [ 14, - 22, 10, - 30 ], footR: 25 } ],
		[ 7.6, { x: .2, z: .1, yaw: 15, side: 22, lean: 5, tilt: 18, armR: [ 160, 5, 175, 0 ], armL: [ 40, - 10, 70, 0 ], legR: [ 5, 0, 2, 0 ], legL: [ 48, 5, 46, 0 ], footL: 35 } ],
		[ 8.8, { x: .1, armL: [ 30, 40, - 40, 60 ], armR: [ 30, 40, - 45, 50 ], bow: 20, nod: 20, yaw: 0, legL: [ 10, 25, 5, - 22 ], legR: [ 10, 25, 5, - 22 ] } ],
		[ 10, { armL: [ 75, 0, 80, 5 ], armR: [ 75, 0, 80, 5 ], bow: - 6, nod: - 10 } ],
		[ 11, {} ]
	] );
	const length = 11, fps = 30;
	const engine = new Engine( { input: false } );
	engine.setScene( scene );
	const driver = new BodyCapture( { streams: engine.streams, scene, settings: { rig: rig.uuid } } );
	driver.mirror = false;
	const session = new CaptureSession( engine, driver, { name: 'Body' } );
	engine.use( session );
	engine.start();
	const see = time => {

		const { world, image, video } = landmarks( body( dance( time ) ) );
		engine.streams.publish( 'vision.pose.world', world );
		engine.streams.publish( 'vision.pose.landmarks', image );
		engine.streams.publish( 'vision.video', video );

	};
	see( 0 );
	driver.calibrate();
	session.goLive();
	for ( let i = 0; i < 20; i ++ ) engine.update( 1 / fps );
	session.record();
	for ( let i = 1; i <= length * fps; i ++ ) {

		see( i / fps );
		engine.update( 1 / fps );

	}
	const clip = { ...session.stop(), id: uuid( 1004 ), name: 'Sample' };
	engine.stop();
	relax( bones );
	scene.userData = {
		lesson: { title: 'Body in one line', instructions: 'Press Play, on a computer with a webcam or on a phone. Your body poses the armature called Figure, and its script draws one line around it. A take is keys on the bones: refine it on the timeline, or play it on another armature with the same bone names.', source: 'https://github.com/languel/threeditor/blob/main/docs/phone.md' },
		capture: scene.userData.capture, timeline: { fps: 30, clips: [ clip ] }
	};
	dancer = { rig: rig.toJSON(), clip };
	await save( 'body-line', { title: 'Body in one line', scene, camera, scripts: { [ rig.uuid ]: [ { name: 'One line', source: await source( 'body-line.js' ), enabled: true } ] } } );

}

// --- Camera --------------------------------------------------------------------

{

	const scene = new THREE.Scene();
	scene.uuid = uuid( 2001 );
	scene.background = new THREE.Color( 0x15171c );
	const camera = new THREE.PerspectiveCamera( 52, 1, .05, 90 );
	camera.uuid = uuid( 2002 );
	camera.name = 'Director';
	camera.position.set( .3, 1.5, 6.2 );
	camera.lookAt( 0, 1.25, 0 );
	const start = camera.quaternion.clone(), landscape = new THREE.Group();
	landscape.uuid = uuid( 2003 );
	landscape.name = 'Landscape';
	const rig = new THREE.ObjectLoader().parse( dancer.rig );
	rig.name = 'Dancer';
	scene.add( camera, landscape, rig );

	// A sample move, as if walked: in past the gate, around the dancer, and back out.
	const places = [ // time, position, what it looks at, lens in degrees
		[ 0, [ .3, 1.5, 6.2 ], [ 0, 1.25, 0 ], 52 ], [ 2.5, [ - 1.1, 1.35, 4.4 ], [ .1, 1.2, 0 ], 50 ], [ 4.6, [ - 2.7, .7, 2.2 ], [ 0, 1.2, 0 ], 56 ],
		[ 6.6, [ - 1.9, .45, - 1.6 ], [ 0, 1.3, .1 ], 66 ], [ 8.6, [ .9, 1.5, - 2.9 ], [ .1, 1.2, 0 ], 54 ], [ 11, [ 3.4, 2.2, - .6 ], [ 0, .95, 0 ], 44 ]
	];
	const path = n => new THREE.CatmullRomCurve3( places.map( place => new THREE.Vector3( ...place[ n ] ) ) );
	const [ where, toward ] = [ path( 1 ), path( 2 ) ], length = 11, frames = Array.from( { length: length * 15 + 1 }, ( _, i ) => i / 15 );
	const at = time => {

		let n = 0;
		while ( n < places.length - 2 && time > places[ n + 1 ][ 0 ] ) n ++;
		return ( n + ( time - places[ n ][ 0 ] ) / ( places[ n + 1 ][ 0 ] - places[ n ][ 0 ] ) ) / ( places.length - 1 );

	};
	const values = { position: [], quaternion: [], fov: [] }, aim = new THREE.Vector3(), before = start.clone();
	for ( const time of frames ) {

		const u = at( time );
		where.getPoint( u, camera.position );
		camera.position.y += Math.sin( time * 7 ) * .008; // steps
		toward.getPoint( u, aim );
		aim.x += Math.sin( time * 1.7 ) * .05;
		aim.y += Math.sin( time * 2.3 + 1 ) * .04;
		camera.lookAt( aim );
		if ( camera.quaternion.dot( before ) < 0 ) camera.quaternion.set( ...camera.quaternion.toArray().map( value => - value ) );
		before.copy( camera.quaternion );
		const n = u * ( places.length - 1 ), i = Math.min( places.length - 2, Math.floor( n ) );
		values.position.push( camera.position.toArray() );
		values.quaternion.push( camera.quaternion.toArray() );
		values.fov.push( THREE.MathUtils.lerp( places[ i ][ 3 ], places[ i + 1 ][ 3 ], THREE.MathUtils.smoothstep( n - i, 0, 1 ) ) );

	}
	camera.position.fromArray( places[ 0 ][ 1 ] );
	camera.quaternion.copy( start );
	const { take, ...performance } = dancer.clip;
	scene.userData = {
		lesson: { title: 'Hold the camera', instructions: 'Press Play and hold the camera called Director. On a computer, turn and lean your head in front of the webcam, or drag and walk with W A S D. On a phone, tilt to look and push a finger to walk. Record a take while the dancer performs, then watch it back or film again. Takes are camera keys, so you can refine them on the timeline or render them as a movie.', source: 'https://github.com/languel/threeditor/blob/main/docs/phone.md' },
		capture: { mode: 'camera', camera: camera.uuid, intro: 'Film the dancer. Steer with your head, with the mouse and keys, or by tilting a phone.' },
		timeline: { fps: 30, clips: [
			{ ...performance, id: uuid( 2004 ), name: 'Dance', layer: 0 },
			{ id: uuid( 2005 ), name: 'Sample', take: 'Camera', layer: 1, start: 0, duration: length, extrapolate: 'hold', tracks: Object.entries( values ).map( ( [ property, list ] ) => ( {
				target: { kind: 'object', object: camera.uuid, property }, keys: reduceKeys( list.map( ( value, i ) => ( { time: frames[ i ], value, interpolation: 'linear' } ) ), .002 )
			} ) ) }
		] }
	};
	await save( 'camera-walk', { title: 'Hold the camera', scene, camera, scripts: {
		[ landscape.uuid ]: [ { name: 'Landscape', source: await source( 'scenery.js' ), enabled: true } ],
		[ rig.uuid ]: [ { name: 'One line', source: ( await source( 'body-line.js' ) ).replace( 'circles = true', 'circles = false' ), enabled: true } ]
	} } );

}

// --- Film ----------------------------------------------------------------------

{

	const scene = new THREE.Scene();
	scene.uuid = uuid( 3001 );
	scene.background = new THREE.Color( 0x15171c );
	const camera = new THREE.PerspectiveCamera( 30, 1, .1, 60 );
	camera.uuid = uuid( 3002 );
	camera.name = 'Director';
	camera.position.set( - .6, 1.3, 3.2 );
	const screen = new THREE.Mesh( new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial( { color: 0x23262d } ) );
	screen.uuid = uuid( 3003 );
	screen.geometry.uuid = uuid( 3004 );
	screen.material.uuid = uuid( 3005 );
	screen.name = 'Screen';
	screen.position.set( - 1.1, 1.3, - .3 );
	screen.scale.set( 1.2, .9, 1 );
	const { rig, bones } = figure( 3006, 3100 );
	scene.add( screen, rig );

	// The landmarks of the face, on the head.
	const head = new THREE.Group(), skull = bones.get( 'Head' );
	head.uuid = uuid( 3007 );
	head.name = 'Face';
	head.quaternion.copy( skull.quaternion ).invert();
	head.position.set( 0, 1.71, .03 ).sub( skull.head ).applyQuaternion( head.quaternion );
	head.scale.setScalar( .115 );
	skull.bone.add( head );
	facePoints.forEach( ( { name, landmark, place }, i ) => {

		const point = new THREE.Object3D();
		point.uuid = uuid( 3200 + i );
		point.name = name;
		point.position.fromArray( place );
		point.userData.landmark = landmark;
		point.userData.emptyDisplay = { style: 'sphere', size: .025 };
		head.add( point );

	} );

	const archive = 'https://languel.github.io/mediatheque/';
	const film = ( title, id, file, credit, more ) => ( { title, url: `${ archive }items/${ id }/${ file }`, credit, page: `${ archive }site/index.html#/${ id }`, ...more } );
	const list = [
		film( 'The Big Swallow (1901)', 'big-swallow-1901', 'proxy.webm', 'James Williamson, 1901. Wikimedia Commons' ),
		film( 'Sandow (1894)', 'sandow-1894', 'clips/01.webm', 'William K. L. Dickson, Edison, 1894. Library of Congress' ),
		film( 'Turkish Dance, Ella Lola (1898)', 'ella-lola-1898', 'proxy.webm', 'Thomas A. Edison, Inc., 1898. Library of Congress' ),
		film( 'Athlete with Wand (1894)', 'edison-athlete-with-wand-1894', 'proxy.webm', 'Edison Manufacturing Co., 1894. Wikimedia Commons', { in: 14.2, out: 38 } ),
		film( 'Dickson Greeting (1891)', 'dickson-greeting-1891', 'proxy.webm', 'Thomas A. Edison, Inc., 1891. Library of Congress' ),
		film( 'A Dull Razor (1900)', 'dull-razor-1900', 'proxy.webm', 'Thomas A. Edison, Inc., 1900. Library of Congress' )
	];
	const settings = { mode: 'figure', rig: rig.uuid, head: head.uuid, films: { list, catalog: archive + 'catalog.json', catalogTitle: 'More from the Mediathèque' } };

	// The first film as the tracker saw it, performed through the same capture as a live one.
	const { fps, width, height, frames } = JSON.parse( await read( 'big-swallow-tracked.json' ) );
	const engine = new Engine( { input: false } );
	engine.setScene( scene );
	const driver = new FigureCapture( { streams: engine.streams, scene, settings } );
	driver.mirror = false;
	driver.film = true;
	driver.reset();
	const session = new CaptureSession( engine, driver, { name: 'Figure' } );
	engine.use( session );
	engine.start();
	const points = ( list, visible ) => list && Array.from( { length: list.length / ( visible ? 4 : 3 ) }, ( _, i ) => {

		const [ x, y, z, visibility ] = list.slice( i * ( visible ? 4 : 3 ) );
		return visible ? { x, y, z, visibility } : { x, y, z };

	} );
	const see = frame => {

		const { pose, world, face } = frames[ Math.min( frames.length - 1, frame ) ], { streams } = engine;
		streams.publish( 'vision.video', { width, height } );
		const show = ( topic, value ) => value ? streams.publish( topic, value ) : streams.clear( topic );
		show( 'vision.pose.landmarks', points( pose, true ) );
		show( 'vision.pose.world', points( world, true ) );
		// Only the landmarks the drawing uses are kept.
		let all;
		if ( face ) {

			all = Array.from( { length: 478 }, () => ( { x: .5, y: .5, z: 0 } ) );
			points( face ).forEach( ( point, i ) => { all[ facePoints[ i ].landmark ] = point; } );

		}
		show( 'vision.face.landmarks', all );

	};
	see( 0 );
	session.goLive();
	for ( let i = 0; i < 20; i ++ ) engine.update( 1 / 30 );
	session.about = { film: list[ 0 ] };
	session.record();
	const length = frames.length / fps;
	for ( let i = 1; i <= length * 30; i ++ ) {

		see( Math.floor( i / 30 * fps ) );
		engine.update( 1 / 30 );

	}
	const clip = { ...session.stop(), id: uuid( 3008 ), name: 'Sample' };
	// The features are drawn at a ninth of their size, so small wobbles are not worth their keys.
	for ( const track of clip.tracks ) track.keys = reduceKeys( track.keys, track.target.kind === 'object' ? .025 : .008 );
	engine.stop();
	relax( bones );
	facePoints.forEach( ( { place }, i ) => head.children[ i ].position.fromArray( place ) );
	const instructions = 'Press Play. A film from the Mediathèque plays, a tracker reads the face and body in it, and one drawn figure performs them. Choose another film, a video of yours or your camera from the list. Record keeps the performance as keys on the armature and the landmarks of the face, which you can edit on the timeline.';
	scene.userData = {
		lesson: { title: 'A film performs', instructions, source: 'https://github.com/languel/threeditor/blob/main/docs/phone.md' },
		capture: settings, timeline: { fps: 30, clips: [ clip ] }
	};
	await save( 'film-figure', { title: 'A film performs', scene, camera, scripts: {
		[ screen.uuid ]: [ { name: 'Screening', source: await source( 'screening.js' ), enabled: true } ],
		[ rig.uuid ]: [ { name: 'One line', source: ( await source( 'body-line.js' ) ).replace( 'circles = true', 'circles = false' ).replace( 'const HEAD = true', 'const HEAD = false' ).replace( 'weight = 0.5', 'weight = 0.2' ), enabled: true } ],
		[ head.uuid ]: [ { name: 'One line', source: ( await source( 'face-line.js' ) ).replace( 'const ALONE = true', 'const ALONE = false' ).replace( 'INK = new THREE.Color( 0x1d1714 )', 'INK = new THREE.Color( 0xf1e7d6 )' ), enabled: true } ]
	} } );

}
