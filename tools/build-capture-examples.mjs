// Builds the phone capture examples: node --import ./tools/node/import-map.mjs tools/build-capture-examples.mjs
import * as THREE from 'three';
import { readFile, writeFile } from 'node:fs/promises';
import { reduceKeys } from '../engine/core/Recorder.js';
import { facePoints, pose } from './capture-sources/face-points.mjs';

const source = name => readFile( new URL( './capture-sources/' + name, import.meta.url ), 'utf8' );
const uuid = n => 'fa5e0000-0000-4000-8000-' + String( n ).padStart( 12, '0' ); // stable, so rebuilding gives the same file
const tidy = ( key, value ) => typeof value === 'number' ? Number( value.toFixed( 4 ) ) : value;

async function save( file, { title, scene, camera, scripts } ) {

	scene.name = title;
	scene.updateMatrixWorld( true );
	camera.updateMatrixWorld( true );
	const json = {
		metadata: { type: 'App' },
		project: { title, renderer: 'WebGLRenderer', shadows: false, toneMapping: 0, cameraController: 'none', presentation: { mode: 'page' } },
		camera: camera.toJSON(), viewportCamera: camera.uuid, viewportTarget: [ 0, 0, 0 ], scene: scene.toJSON(),
		scripts, environmentType: 'None', backgroundType: 'Color', history: { undos: [], redos: [] }
	};
	await writeFile( new URL( `../editor/examples/phone/${ file }.app.json`, import.meta.url ), JSON.stringify( json, tidy ) + '\n' );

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
		lesson: { title: 'Face in one line', instructions: 'Open this on a phone, or on a computer with a webcam, and press Play. Your face moves the landmarks, and the script on Face draws a line through them. Record a take: it becomes keys on the landmarks, which you can edit like any others.', source: 'https://github.com/languel/threeditor/blob/main/docs/phone.md' },
		capture: { mode: 'face', head: head.uuid, intro: 'Draw with your own face. The camera image stays on your device.' },
		timeline: { fps: 30, clips: [ { id: uuid( 4 ), name: 'Sample', take: 'Face', start: 0, duration: length, extrapolate: 'hold', tracks: [
			{ target: target( head.uuid, 'rotation' ), keys: keys( t => [ .12 * Math.sin( t * .9 ) - bump( t, 7.3, .9 ) * .16 + bump( t, 5.1, 1.1 ) * .12, .32 * Math.sin( t * .7 ), .1 * Math.sin( t * .5 + 1 ) ] ) },
			...facePoints.map( ( { name }, i ) => ( { target: target( uuid( 100 + i ), 'position' ), keys: keys( ( t, frame ) => poses[ frame ][ i ].place ) } ) )
		] } ] }
	};
	await save( 'face-line', { title: 'Face in one line', scene, camera, scripts: { [ head.uuid ]: [ { name: 'One line', source: await source( 'face-line.js' ), enabled: true } ] } } );

}
