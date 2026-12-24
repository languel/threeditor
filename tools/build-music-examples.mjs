// Builds the Walzer examples: node --import ./tools/node/import-map.mjs tools/build-music-examples.mjs
import * as THREE from 'three';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { TRACK_COLORS } from '../addons/walzer.js';

const read = path => readFile( new URL( path, import.meta.url ), 'utf8' );
const output = new URL( '../editor/examples/music/', import.meta.url );
let count = 0;
const uuid = () => '3a12e400-0000-4000-8000-' + String( ++ count ).padStart( 12, '0' ); // stable, so rebuilding gives the same file
const named = ( object, name ) => {

	object.uuid = uuid();
	for ( const part of [ object.geometry, object.material ] ) if ( part ) part.uuid = uuid();
	object.name = name;
	return object;

};
const tidy = ( key, value ) => typeof value === 'number' ? Number( value.toFixed( 4 ) ) : value;
const song = ( name, source ) => ( { name: name + '.music.js', type: 'walzer', transport: true, source, enabled: true } );
const SOURCE = 'https://github.com/languel/threeditor/blob/main/docs/addons.md#walzer';

async function save( file, { title, instructions, scene, position, target, fov = 40, scripts } ) {

	const camera = named( new THREE.PerspectiveCamera( fov, 16 / 9, .1, 100 ), 'Director' );
	camera.position.set( ...position );
	camera.lookAt( ...target );
	named( scene, title );
	scene.userData.lesson = { title, instructions, source: SOURCE };
	scene.updateMatrixWorld( true );
	camera.updateMatrixWorld( true );
	const json = {
		metadata: { type: 'App' },
		project: { title, renderer: 'WebGLRenderer', shadows: false, toneMapping: 0, cameraController: 'orbit' },
		camera: camera.toJSON(), viewportCamera: camera.uuid, viewportTarget: target, controls: { center: target }, scene: scene.toJSON(),
		scripts: Object.fromEntries( scripts ), environmentType: 'None', backgroundType: 'Color', history: { undos: [], redos: [] },
		addons: [ { id: 'threeditor.walzer', name: 'Walzer', url: '../addons/walzer.js', enabled: true } ]
	};
	await writeFile( new URL( file + '.app.json', output ), JSON.stringify( json, tidy ) + '\n' );

}

await mkdir( output, { recursive: true } );

// --- First song: five objects, each moved by a track through a stream route. No script but the song.
{

	const scene = new THREE.Scene(), routes = [];
	scene.background = new THREE.Color( 0x14161a );
	const music = named( new THREE.Group(), 'Song' );
	const sky = named( new THREE.HemisphereLight( 0xffffff, 0x30343c, 1.6 ), 'Sky' );
	const sun = named( new THREE.DirectionalLight( 0xffffff, 2.2 ), 'Sun' );
	sun.position.set( 3, 6, 4 );
	const floor = named( new THREE.Mesh( new THREE.CircleGeometry( 5, 64 ), new THREE.MeshStandardMaterial( { color: 0x23262c, roughness: .9 } ) ), 'Floor' );
	floor.rotation.x = - Math.PI / 2;
	scene.add( music, sky, sun, floor );
	const shapes = {
		Kick: [ new THREE.CylinderGeometry( .6, .6, .5, 48 ).translate( 0, .25, 0 ), [ - 2.8, 0, 0 ], [ [ 'scale.y', .5, 2.2 ] ] ],
		Snare: [ new THREE.BoxGeometry( .9, .9, .9 ), [ - 1.4, .75, 0 ], [ [ 'scale', .7, 1.15 ] ] ],
		Hats: [ new THREE.ConeGeometry( .45, .8, 4 ), [ 0, .6, 0 ], [ [ 'position.y', .5, 1.2 ] ] ],
		Bass: [ new THREE.SphereGeometry( .55, 48, 24 ), [ 1.4, .75, 0 ], [ [ 'scale', .7, 1.3 ] ] ],
		Melody: [ new THREE.TorusGeometry( .42, .13, 24, 64 ), [ 2.8, 1, 0 ], [ [ 'position.y', .7, 2.2, 'music.melody.note', [ 70, 84 ], .8 ], [ 'scale', .8, 1.2 ] ] ]
	};
	Object.entries( shapes ).forEach( ( [ name, [ geometry, position, moves ] ], i ) => {

		const color = TRACK_COLORS[ i ], source = 'music.' + name.toLowerCase();
		const mesh = named( new THREE.Mesh( geometry, new THREE.MeshStandardMaterial( { color, emissive: color, emissiveIntensity: .1, roughness: .5 } ) ), name );
		mesh.position.set( ...position );
		scene.add( mesh );
		for ( const [ property, from, to, topic = source, input = [ 0, 1 ], smooth = 0 ] of [ ...moves, [ 'material.emissiveIntensity', .05, .9 ] ] )
			routes.push( { source: topic, input, output: [ from, to ], clamp: true, smooth, target: { kind: 'object', uuid: mesh.uuid, property } } );

	} );
	scene.userData.streamRoutes = routes;
	await save( 'first-song', { title: 'First song', scene, position: [ 0, 2.6, 8.4 ], target: [ 0, .9, 0 ],
		instructions: 'Each object follows one track of the song. Open the song on the object called Song and change it while it plays. Properties → Streams shows how each track is connected to its object, for example music.kick to the height of Kick.',
		scripts: [ [ music.uuid, [ song( 'first-song', await read( './music-sources/first-song.music.js' ) ) ] ] ] } );

}

// --- Score wheel (points) and Strings (curves): a bundled song, and a script that draws it.
for ( const { file, title, example, script, position, target, instructions } of [
	{ file: 'score-wheel', title: 'Score wheel', example: 'dahoam-astra', script: 'score-wheel', position: [ 0, 0, 8.6 ], target: [ 0, 0, 0 ],
		instructions: 'Every note of the song is a point. Once around the wheel is once through the song, each ring is a track, and higher notes lie further out. Change the song while it plays and the wheel is laid out again. The song is Dahoam, from the Walzer examples.' },
	{ file: 'strings', title: 'Strings', example: 'melange-fable', script: 'strings', position: [ 2.4, 1.2, 9 ], target: [ 0, 0, 0 ],
		instructions: 'Each track of the song is a string, and its notes pluck it. Raise Intensity on the object called Song to bring in more tracks. The song is Melange, from the Walzer examples.' }
] ) {

	const scene = new THREE.Scene();
	scene.background = new THREE.Color( 0x0c0e12 );
	const music = named( new THREE.Group(), 'Song' ), drawing = named( new THREE.Group(), title );
	scene.add( music, drawing );
	await save( file, { title, instructions, scene, position, target, scripts: [
		[ music.uuid, [ song( example, await read( `../addons/vendor/walzer/examples/${ example }.music.js` ) ) ] ],
		[ drawing.uuid, [ { name: title, source: await read( `./music-sources/${ script }.js` ), enabled: true } ] ]
	] } );

}
