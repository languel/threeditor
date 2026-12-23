// Builds demos/balkan-band/scene.json: a dark stage, its lights and camera, and the Band object whose script
// (demos/balkan-band/band.editor.js) seats a tune's players on it.
//
//   node --import ./tools/node/import-map.mjs tools/build-balkan-band.mjs

import * as THREE from 'three';
import { readFile, writeFile } from 'node:fs/promises';
import { serializeScript } from '../engine/scripting/ScriptParams.js';

const output = new URL( '../demos/balkan-band/', import.meta.url );
let id = 0;
const named = ( object, name ) => {

	object.uuid = `ba1ca000-0000-4000-8000-${ String( ++ id ).padStart( 12, '0' ) }`;
	for ( const part of [ object.geometry, object.material ] ) if ( part ) part.uuid = `ba1ca000-0000-4000-8000-${ String( ++ id ).padStart( 12, '0' ) }`;
	object.name = name;
	return object;

};
const scene = named( new THREE.Scene(), 'Balkan band' );
scene.background = new THREE.Color( 0x04070b );
scene.fog = new THREE.Fog( 0x04070b, 11, 26 );
const TARGET = [ 0, 1.1, - .8 ];

const floor = named( new THREE.Mesh( new THREE.CircleGeometry( 16, 64 ), new THREE.MeshStandardMaterial( { color: 0x1b2733, roughness: .9 } ) ), 'Stage floor' );
floor.rotation.x = - Math.PI / 2;
const edge = named( new THREE.Mesh( new THREE.TorusGeometry( 5.6, .012, 6, 128 ), new THREE.MeshBasicMaterial( { color: 0x1f5f8c } ) ), 'Stage edge' );
edge.rotation.x = Math.PI / 2;
edge.position.set( 0, .012, - .8 );
const sky = named( new THREE.HemisphereLight( 0x6fb4e6, 0x0a0d12, .12 ), 'House light' );
const spot = ( name, color, x, y, z, tx, tz, power ) => {

	const light = named( new THREE.SpotLight( color, power, 0, .42, .9, 2 ), name );
	light.position.set( x, y, z );
	light.target.position.set( tx, 0, tz );
	named( light.target, name + ' target' );
	scene.add( light, light.target );

};
const band = named( new THREE.Group(), 'Band' );
const camera = named( new THREE.PerspectiveCamera( 36, 16 / 9, .05, 80 ), 'Front of house' );
camera.position.set( 0, 1.95, 7.2 );
camera.lookAt( ...TARGET );
scene.add( camera, floor, edge, sky );
spot( 'Amber spot', 0xffb340, - 3.2, 6, 2.5, - 1.2, - .6, 60 );
spot( 'Blue spot', 0x4fb6f2, 3.2, 6, 2.5, 1.2, - .6, 60 );
scene.add( band );
scene.userData = {
	lesson: {
		title: 'Balkan band', instructions: 'Press Play to hear the band. Select Band and open its script to change the tune, the seating and the look of the lines. Drag to orbit.',
		source: 'https://github.com/languel/instruments-balkans', credit: 'Players and sound: instruments-balkans, physical models with no recordings. Tunes: CC0 or traditional.'
	}
};
scene.updateMatrixWorld( true );

const director = named( new THREE.PerspectiveCamera( 50, 1, .05, 200 ), 'Director' );
director.position.set( 5, 3.4, 8 );
director.lookAt( ...TARGET );
director.updateMatrix();

const source = await readFile( new URL( 'band.editor.js', output ), 'utf8' );
const app = {
	metadata: {},
	project: { renderer: 'WebGLRenderer', shadows: false, shadowType: 1, toneMapping: 0, toneMappingExposure: 1, cameraController: 'orbit', title: 'Balkan band' },
	camera: director.toJSON(), viewportCamera: camera.uuid, activeSceneCamera: camera.uuid, viewportTarget: TARGET, controls: { center: TARGET },
	scene: scene.toJSON(),
	scripts: { [ band.uuid ]: [ serializeScript( { name: 'Band', source, enabled: true } ) ] },
	history: { undos: [], redos: [] }, backgroundType: 'Color', environmentType: 'None'
};
await writeFile( new URL( 'scene.json', output ), JSON.stringify( app, null, '\t' ) );
console.log( 'wrote demos/balkan-band/scene.json' );
