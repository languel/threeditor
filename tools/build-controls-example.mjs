// Builds the controls lesson: node --import ./tools/node/import-map.mjs tools/build-controls-example.mjs
import * as THREE from 'three';
import { writeFile } from 'node:fs/promises';

const source = `// A comment beside a value makes a control. This line shows them all:
// @panel
let petals = 9; /* 3..24 step:1 */
let speed = .4; /* -3..3 */
let open = .6; /* 0..1 */
let breathing = true; /* toggle */
let color = '#e4572e'; /* color */
let shape = 'ball'; /* ball|box|cone */

// @label open = "Openness"
// @button burst = "Burst"
let energy = 0;
function burst() { energy = 1; }

/** @type {Record<string, THREE.BufferGeometry>} */
const shapes = {
	ball: new THREE.SphereGeometry( .5, 32, 20 ),
	box: new THREE.BoxGeometry( .8, .8, .8 ),
	cone: new THREE.ConeGeometry( .5, 1, 32 )
};
const material = new THREE.MeshStandardMaterial( { roughness: .45 } );
const flower = Array.from( { length: 24 }, () => new THREE.Mesh( shapes.ball, material ) );
for ( const petal of flower ) petal.castShadow = petal.receiveShadow = true;
this.add( ...flower );

function update( { time, delta } ) {

	const seconds = delta / 1000;
	energy *= Math.exp( - 2.5 * seconds );
	this.rotation.y += ( speed + energy * 6 ) * seconds;
	material.color.set( color );
	const breath = breathing ? Math.sin( time / 700 ) * .12 : 0;
	flower.forEach( ( petal, i ) => {

		petal.visible = i < petals;
		petal.geometry = shapes[ shape ];
		const angle = i / petals * Math.PI * 2, lean = ( open + breath ) * 1.3;
		const reach = .5 + Math.sin( lean ) * 1.4 + energy * 2;
		petal.position.set( Math.cos( angle ) * reach, .8 + Math.cos( lean ) * 1.3, Math.sin( angle ) * reach );
		petal.rotation.set( 0, - angle, - lean );
		petal.scale.set( .55, 1.5, .4 + 4 / petals * .5 );

	} );

}

function stop() {

	this.remove( ...flower );
	material.dispose();
	for ( const geometry of Object.values( shapes ) ) geometry.dispose();

}
`;

const uuid = n => 'c0470000-0000-4000-8000-' + String( n ).padStart( 12, '0' ); // stable, so rebuilding gives the same file
const scene = new THREE.Scene();
scene.name = 'Controls from comments';
scene.background = new THREE.Color( 0xf1ebdf );
const floor = new THREE.Mesh( new THREE.CircleGeometry( 6, 64 ), new THREE.MeshStandardMaterial( { color: 0xe3dac8, roughness: 1 } ) );
floor.name = 'Floor';
floor.rotation.x = - Math.PI / 2;
floor.receiveShadow = true;
const flower = new THREE.Group();
flower.name = 'Flower';
const sun = new THREE.DirectionalLight( 0xfff2dd, 3 );
sun.name = 'Sun';
sun.position.set( 4, 7, 3 );
sun.castShadow = true;
sun.shadow.mapSize.set( 2048, 2048 );
Object.assign( sun.shadow.camera, { left: - 5, right: 5, top: 5, bottom: - 5 } );
const sky = new THREE.HemisphereLight( 0xffffff, 0xd8c8ae, 1.6 );
sky.name = 'Sky';
scene.add( floor, flower, sun, sky );
const camera = new THREE.PerspectiveCamera( 40, 1, .1, 100 );
camera.name = 'Director';
camera.position.set( 0, 4.6, 8.5 );
camera.lookAt( 0, 1, 0 );
let n = 0;
for ( const item of [ scene, floor, flower, sun, sky, camera, floor.geometry, floor.material ] ) item.uuid = uuid( ++ n );
scene.updateMatrixWorld( true );
camera.updateMatrixWorld( true );

const json = {
	metadata: { type: 'App' },
	project: { title: scene.name, renderer: 'WebGLRenderer', shadows: true, shadowType: 1, toneMapping: 0, presentation: { mode: 'page' } },
	camera: camera.toJSON(), viewportCamera: camera.uuid, viewportTarget: [ 0, 1, 0 ], scene: scene.toJSON(),
	scripts: { [ flower.uuid ]: [ { name: 'Flower', source } ] },
	environmentType: 'None', backgroundType: 'Color', history: { undos: [], redos: [] }
};
await writeFile( new URL( '../editor/examples/lessons/22-controls-from-comments.app.json', import.meta.url ), JSON.stringify( json ) + '\n' );
