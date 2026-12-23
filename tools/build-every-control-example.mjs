// Builds the lesson with one of each control: node --import ./tools/node/import-map.mjs tools/build-every-control-example.mjs
import * as THREE from 'three';
import { writeFile } from 'node:fs/promises';

const source = `// One of every control. A comment makes each of them, and they appear in the
// order they are written here.
// @panel
// @note Every row here is made by a comment in the script "Tower".

// @section Shape
let shape = 'box'; /* box|ball|cone|ring */
let floors = 16; /* 3..40 step:1 */
let width = 1.2; /* 0.3..2.5 */
// @separator
let twist = 14; /* number */
// @note No range, so type a number of degrees. Try 90 or -7.5.

// @section Motion
let turning = true; /* toggle */
let speed = .3; /* -2..2 */
let wave = 'sway'; /* still|sway|breathe */

// @section Color
let bottom = '#2b4c7e'; /* color */
let top = '#f2a65a'; /* color */
let backdrop = 0xe9e4da; /* color */

// @section Words
let sign = 'Hello'; /* text */
let signSize = 1; /* 0.4..2 */
// @label signSize = "Sign size"

// @section Buttons
// @button jump = "Jump"
// @button shuffle = "Shuffle the colors"

// @section Live values
let height = 0, state = 'resting', jumps = 0;
// @watch state
// @watch jumps
// @separator
// @graph height
// @graph lean (-1..1)
// @label lean = "lean, from -1 to 1"

// @section More (closed)
// @note This section starts closed.
// @param roughness = 0.5 (0..1)
// @param wireframe = false
// @note These two are @param comments, so the timeline can animate them.

// @section
// @separator
// @note Shift+P hides this panel. Below the last section, a button on its own:
// @button reset = "Stop and settle"

const shapes = {
	box: new THREE.BoxGeometry( 1, 1, 1 ),
	ball: new THREE.SphereGeometry( .6, 32, 20 ),
	cone: new THREE.ConeGeometry( .65, 1, 32 ),
	ring: new THREE.TorusGeometry( .5, .16, 16, 48 ).rotateX( Math.PI / 2 )
};
const material = new THREE.MeshStandardMaterial();
const tower = new THREE.InstancedMesh( shapes.box, material, 40 );
tower.castShadow = tower.receiveShadow = true;
tower.frustumCulled = false;

const canvas = document.createElement( 'canvas' );
canvas.width = 1024;
canvas.height = 256;
const texture = new THREE.CanvasTexture( canvas );
texture.colorSpace = THREE.SRGBColorSpace;
const board = new THREE.Mesh( new THREE.PlaneGeometry( 4, 1 ), new THREE.MeshBasicMaterial( { map: texture, transparent: true } ) );
board.rotation.x = - Math.PI / 2;
board.position.set( 0, .01, 2.6 );
this.add( tower, board );

/** @type {any} */
const background = scene.background;
const place = new THREE.Object3D(), low = new THREE.Color(), high = new THREE.Color(), mixed = new THREE.Color();
let angle = 0, lift = 0, lean = 0, clock = 0, written, order = Array.from( { length: 40 }, ( _, i ) => i );

function jump() {

	lift = 6;
	jumps ++;

}

function shuffle() { order.sort( () => Math.random() - .5 ); }

function reset() {

	angle = height = lift = clock = jumps = 0;
	order.sort( ( a, b ) => a - b );

}

function write() {

	written = sign;
	const draw = canvas.getContext( '2d' );
	draw.clearRect( 0, 0, 1024, 256 );
	draw.font = '600 150px system-ui, sans-serif';
	draw.textAlign = 'center';
	draw.textBaseline = 'middle';
	draw.fillStyle = '#3a3733';
	draw.fillText( sign, 512, 128, 1000 );
	texture.needsUpdate = true;

}

function update( { delta } ) {

	const seconds = Math.min( delta, 100 ) / 1000;
	clock += seconds;
	if ( turning ) angle += speed * seconds;
	lift -= 14 * seconds;
	height = Math.max( 0, height + lift * seconds );
	if ( height === 0 ) lift = Math.max( 0, lift );
	state = height > 0 ? 'in the air' : turning && speed ? 'turning' : 'resting';
	lean = wave === 'sway' ? Math.sin( clock * 1.6 ) : 0;
	const breath = wave === 'breathe' ? 1 + Math.sin( clock * 2 ) * .2 : 1;

	material.roughness = params.roughness;
	material.wireframe = params.wireframe;
	tower.geometry = shapes[ shape ];
	tower.count = floors;
	low.set( bottom );
	high.set( top );
	const step = 4 / floors;
	for ( let i = 0; i < floors; i ++ ) {

		const part = i / Math.max( 1, floors - 1 );
		place.position.set( lean * part * part * .8, height + ( i + .5 ) * step, 0 );
		place.rotation.set( 0, angle + THREE.MathUtils.degToRad( twist ) * i, - lean * part * .25 );
		const size = width * ( 1 - part * .45 ) * breath;
		place.scale.set( size, shape === 'ring' ? size : step * .92, size );
		place.updateMatrix();
		tower.setMatrixAt( i, place.matrix );
		tower.setColorAt( i, mixed.lerpColors( low, high, ( order[ i ] % floors ) / Math.max( 1, floors - 1 ) ) );

	}
	tower.instanceMatrix.needsUpdate = tower.instanceColor.needsUpdate = true;
	if ( background?.isColor ) background.set( backdrop );
	if ( written !== sign ) write();
	board.scale.setScalar( signSize );

}

function stop() {

	this.remove( tower, board );
	for ( const geometry of Object.values( shapes ) ) geometry.dispose();
	for ( const item of [ tower, material, texture, board.geometry, board.material ] ) item.dispose();

}
`;

const uuid = n => 'c0480000-0000-4000-8000-' + String( n ).padStart( 12, '0' ); // stable, so rebuilding gives the same file
const scene = new THREE.Scene();
scene.name = 'Every control';
scene.background = new THREE.Color( 0xe9e4da );
const floor = new THREE.Mesh( new THREE.CircleGeometry( 6, 64 ), new THREE.MeshStandardMaterial( { color: 0xd9d1c3, roughness: 1 } ) );
floor.name = 'Floor';
floor.rotation.x = - Math.PI / 2;
floor.receiveShadow = true;
const tower = new THREE.Group();
tower.name = 'Tower';
const sun = new THREE.DirectionalLight( 0xfff2dd, 3 );
sun.name = 'Sun';
sun.position.set( 4, 8, 5 );
sun.castShadow = true;
sun.shadow.mapSize.set( 2048, 2048 );
Object.assign( sun.shadow.camera, { left: - 6, right: 6, top: 6, bottom: - 6 } );
const sky = new THREE.HemisphereLight( 0xffffff, 0xd8c8ae, 1.6 );
sky.name = 'Sky';
scene.add( floor, tower, sun, sky );
const camera = new THREE.PerspectiveCamera( 40, 1, .1, 100 );
camera.name = 'Director';
camera.position.set( 0, 4.6, 11 );
camera.lookAt( 0, 1.3, 0 );
let n = 0;
for ( const item of [ scene, floor, tower, sun, sky, camera, floor.geometry, floor.material ] ) item.uuid = uuid( ++ n );
scene.updateMatrixWorld( true );
camera.updateMatrixWorld( true );

const json = {
	metadata: { type: 'App' },
	project: { title: scene.name, renderer: 'WebGLRenderer', shadows: true, shadowType: 1, toneMapping: 0, presentation: { mode: 'page' } },
	camera: camera.toJSON(), viewportCamera: camera.uuid, viewportTarget: [ 0, 1.3, 0 ], scene: scene.toJSON(),
	scripts: { [ tower.uuid ]: [ { name: 'Tower', source, parameters: { roughness: .5, wireframe: false } } ] },
	environmentType: 'None', backgroundType: 'Color', history: { undos: [], redos: [] }
};
await writeFile( new URL( '../editor/examples/lessons/23-every-control.app.json', import.meta.url ), JSON.stringify( json ) + '\n' );
