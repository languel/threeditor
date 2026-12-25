// Builds demos/triadic-ballet/scene.json from the dance notation in demos/triadic-ballet/lib/reel.js: an object for each
// performer, a camera for each passage, and one clip per performer and passage on the timeline.
//
//   node --import ./tools/node/import-map.mjs tools/build-triadic.mjs

import * as THREE from 'three';
import { readFile, writeFile } from 'node:fs/promises';
import { serializeScript } from '../engine/scripting/ScriptParams.js';
import { COSTUMES } from '../demos/triadic-ballet/lib/costumes.js';
import { REEL } from '../demos/triadic-ballet/lib/reel.js';
import { partClip, readPart } from '../demos/triadic-ballet/lib/score.js';

const output = new URL( '../demos/triadic-ballet/', import.meta.url ), FPS = 25;
let id = 0;
const uuid = () => `7a1ad1c0-0000-4000-8000-${ String( ++ id ).padStart( 12, '0' ) }`;
const named = ( object, name ) => { object.uuid = uuid(); object.name = name; return object; };

// Who dances: the two disk dancers and the two golden spheres are one costume each, with other measurements.
const PERFORMERS = {
	rundrock: {}, taucher: {}, zylinder: {}, kugelrock: {}, kugelhaende: {}, harlekin: {}, faltenrock: {}, faecher: {}, gruener: {}, keulen: {}, kugelkleid: {}, becken: {}, spirale: {},
	scheibe1: { costume: 'scheibe', name: 'Disk Dancer 1' }, scheibe2: { costume: 'scheibe', name: 'Disk Dancer 2', measure: { front: '#e8b91f', back: '#4f7fd0' } },
	drahtfigur: {}, goldkugel1: { costume: 'goldkugel', name: 'Golden Sphere 1' }, goldkugel2: { costume: 'goldkugel', name: 'Golden Sphere 2' }, abstrakter: {}
};

const scene = named( new THREE.Scene(), 'Triadic Ballet' );
scene.background = new THREE.Color( '#050405' );
const ballet = named( new THREE.Group(), 'Ballet' ), cameras = named( new THREE.Group(), 'Cameras' );
scene.add( ballet, cameras );
const performers = {};
for ( const [ key, { costume = key, name = COSTUMES[ costume ].title, measure } ] of Object.entries( PERFORMERS ) ) {

	const object = performers[ key ] = named( new THREE.Group(), name );
	object.userData = { triadic: { costume, ...( measure ? { measure } : {} ) }, dance: {} };
	ballet.add( object );

}

const clips = [], markers = [], sections = [], round = value => Math.round( value * 1e4 ) / 1e4;
let now = 0;
const eye = new THREE.Matrix4(), turn = new THREE.Euler(), up = new THREE.Vector3( 0, 1, 0 );
const aim = ( from, to ) => turn.setFromRotationMatrix( eye.lookAt( new THREE.Vector3( ...from ), new THREE.Vector3( ...to ), up ) ).toArray().slice( 0, 3 ).map( round );
for ( const { id: section, title, set, card, colours, length, film, camera = [], parts = {}, light = [] } of REEL ) {

	// Whole frames, so that the camera, the set and the dancers all change on the same one.
	const duration = Math.round( ( length ?? film[ 1 ] - film[ 0 ] ) * FPS ) / FPS, base = film?.[ 0 ] ?? 0;
	sections.push( { id: section, title, start: round( now ), duration: round( duration ), ...( film ? { film } : {} ) } );
	// The Ballet object carries the set and the strength of the light.
	const stage = [ { target: { kind: 'userData', object: ballet.uuid, property: 'triadic.set' }, keys: [ { time: 0, value: card ? 'card:' + section : set, interpolation: 'hold' } ] } ];
	stage.push( { target: { kind: 'userData', object: ballet.uuid, property: 'triadic.light' }, keys: [ [ base, 1 ], ...light ].map( ( [ t, value ] ) => ( { time: round( t - base ), value, interpolation: 'linear' } ) ) } );
	clips.push( { id: `stage-${ section }`, name: title, start: round( now ), duration: round( duration ), tracks: stage } );
	for ( const [ key, moves ] of Object.entries( parts ) ) clips.push( partClip( { id: `${ section }-${ key }`, name: `${ performers[ key ].name } · ${ title.split( ' · ' )[ 0 ] }`, object: performers[ key ].uuid, start: round( now ), duration: round( duration ), tracks: readPart( moves, base ) } ) );
	// A camera for every shot; moves inside a shot are keyed.
	const shots = [];
	for ( const key of camera.length ? camera : [ { t: 0, from: [ 0, 1, 4 ], to: [ 0, 1, 0 ], fov: 30.5 } ] ) if ( ! shots.length || key.cut ) shots.push( [ key ] ); else shots.at( - 1 ).push( key );
	shots.forEach( ( keys, i ) => {

		const view = named( new THREE.PerspectiveCamera( keys[ 0 ].fov ?? 30.5, 4 / 3, .1, 60 ), `Camera · ${ title }${ shots.length > 1 ? ' ' + ( i + 1 ) : '' }` ), start = keys[ 0 ].t - base;
		view.position.set( ...keys[ 0 ].from );
		view.rotation.set( ...aim( keys[ 0 ].from, keys[ 0 ].to ) );
		cameras.add( view );
		markers.push( { frame: Math.round( ( now + start ) * FPS ), name: title, camera: view.uuid } );
		if ( keys.length < 2 ) return;
		const end = ( shots[ i + 1 ]?.[ 0 ].t ?? film[ 1 ] ) - base, key = ( value, k ) => ( { time: round( k.t - base - start ), value, interpolation: 'bezier', handles: 'auto' } );
		clips.push( { id: `camera-${ section }-${ i }`, name: view.name, start: round( now + start ), duration: round( end - start ), tracks: [
			{ target: { kind: 'object', object: view.uuid, property: 'position' }, keys: keys.map( k => key( k.from, k ) ) },
			{ target: { kind: 'object', object: view.uuid, property: 'rotation' }, keys: keys.map( k => key( aim( k.from, k.to ), k ) ) }
		] } );

	} );
	now = Math.round( ( now + duration ) * FPS ) / FPS;

}
ballet.userData = { triadic: { set: 'corridor', light: 1, cards: Object.fromEntries( REEL.filter( one => one.card ).map( ( { id, card, colours } ) => [ id, { card, colours } ] ) ) }, sections };
scene.userData = {
	timeline: { fps: FPS, tempo: 120, signature: [ 4, 4 ], frameStart: 0, frameEnd: Math.round( now * FPS ), clips, markers },
	lesson: {
		title: 'Triadic Ballet', instructions: 'Press Play. Every movement is a key on the timeline: choose a performer to see and change it. The Ballet object holds the script that builds the costumes.',
		credit: 'After Oskar Schlemmer’s Triadic Ballet (1922), in the form of the television film (about 1968–70) reconstruction by Margarete Hasting, Franz Schömbs and Georg Verden. See demos/triadic-ballet/DOSSIER.md.'
	}
};
scene.updateMatrixWorld( true );

const director = named( new THREE.PerspectiveCamera( 45, 1, .05, 200 ), 'Director' );
director.position.set( 4, 2.6, 7 );
director.lookAt( 0, 1, 0 );
director.updateMatrix();
const source = await readFile( new URL( 'ballet.editor.js', output ), 'utf8' );
const first = cameras.children[ 0 ];
await writeFile( new URL( 'scene.json', output ), JSON.stringify( {
	metadata: {},
	project: { renderer: 'WebGLRenderer', shadows: true, shadowType: THREE.PCFShadowMap, toneMapping: THREE.NeutralToneMapping, toneMappingExposure: .92, cameraController: 'none', title: 'Triadic Ballet' },
	camera: director.toJSON(), viewportCamera: first.uuid, activeSceneCamera: first.uuid, viewportTarget: [ 0, 1, 0 ], controls: { center: [ 0, 1, 0 ] },
	scene: scene.toJSON(),
	scripts: { [ ballet.uuid ]: [ serializeScript( { name: 'Ballet', source, enabled: true } ) ] },
	history: { undos: [], redos: [] }, backgroundType: 'Color', environmentType: 'None'
}, null, '\t' ) );
console.log( `wrote demos/triadic-ballet/scene.json: ${ sections.length } passages, ${ clips.length } clips, ${ now.toFixed( 1 ) } s` );
