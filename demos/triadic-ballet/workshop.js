// The workshop: one costume at a time on a dancer, from any side, in a few test poses that push it to its limits.
// ?costume=rundrock&pose=arms&angle=0&time=1 opens it in a given state; with a time it stands still.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { COSTUMES } from './lib/costumes.js';
import { CHANNELS, Figure } from './lib/figure.js';
import { Costume } from './lib/kit.js';

const query = new URLSearchParams( location.search );
const wave = ( t, speed = 1 ) => .5 - .5 * Math.cos( t * speed * Math.PI );
const both = values => Object.fromEntries( Object.entries( values ).flatMap( ( [ key, value ] ) => [ [ 'L' + key, value ], [ 'R' + key, value ] ] ) );
const POSES = {
	stand: () => ( {} ),
	pointe: () => ( { rise: 1, stance: .05, turnout: 12 } ),
	point: () => ( { rise: 0, stance: .05, Rfree: 1, Rtr: 34, Rkr: 34, Rts: 60, Rpoint: 62 } ),
	arms: t => both( { ur: 5 + 165 * wave( t, .5 ), fr: 5 + 170 * wave( t, .5 ), hr: 5 + 170 * wave( t, .5 ), us: 5, fs: 10, hs: 10 } ),
	cross: t => both( { ur: 30 + 40 * wave( t ), us: 90 * wave( t, .5 ), fr: 30 + 60 * wave( t ), fs: 130 * wave( t, .5 ), hr: 60, hs: 130 * wave( t, .5 ) } ),
	bow: t => ( { bend: 70 * wave( t, .5 ), plie: .4 * wave( t, .5 ), nod: - 15 * wave( t, .5 ) } ),
	turn: t => ( { turn: 360 * ( t / 4 ), rise: 1, step: .18, stance: .03, ...both( { ur: 55, fr: 70, hr: 80 } ) } ),
	walk: t => ( { x: Math.sin( t * .8 ) * 1.2, z: Math.cos( t * .8 ) * 1.2, turn: t * .8 * 180 / Math.PI + 90, step: .42 } )
};

const renderer = new THREE.WebGLRenderer( { antialias: true, preserveDrawingBuffer: true } );
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.setPixelRatio( Math.min( 2, devicePixelRatio ) );
document.body.append( renderer.domElement );
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera( 26, 1, .1, 60 ), controls = new OrbitControls( camera, renderer.domElement );
scene.background = new THREE.Color( '#8d877a' );
scene.environment = new THREE.PMREMGenerator( renderer ).fromScene( new RoomEnvironment(), .04 ).texture;
scene.environmentIntensity = .45;
const floor = new THREE.Mesh( new THREE.CircleGeometry( 6, 64 ), new THREE.MeshStandardMaterial( { color: '#8d877a', roughness: .9 } ) );
floor.rotation.x = - Math.PI / 2;
floor.receiveShadow = true;
const key = new THREE.SpotLight( '#fff4e2', 130, 0, .5, .6 );
key.position.set( - 2.5, 4.6, 4.5 );
key.target.position.y = 1;
key.castShadow = true;
key.shadow.mapSize.set( 2048, 2048 );
key.shadow.bias = - .0004;
key.shadow.normalBias = .02;
key.shadow.radius = 4;
const back = new THREE.DirectionalLight( '#e9f0ff', 1.1 );
back.position.set( 3, 3, - 4 );
scene.add( floor, key, key.target, back );

const pick = document.querySelector( '#costume' ), poses = document.querySelector( '#pose' );
for ( const [ id, { title } ] of Object.entries( COSTUMES ) ) pick.add( new Option( title, id ) );
for ( const id of Object.keys( POSES ) ) poses.add( new Option( id, id ) );
pick.value = query.get( 'costume' ) ?? 'rundrock';
poses.value = query.get( 'pose' ) ?? 'stand';
let figure, costume;
function dress() {

	figure?.removeFromParent();
	const recipe = COSTUMES[ pick.value ], measure = { ...recipe.measure }, pose = POSES[ poses.value ];
	figure = new Figure( recipe.figure( measure ) );
	costume = new Costume( figure );
	recipe.build( costume, measure );
	figure.perform( { start: - 1, end: 60, sample: t => ( { ...CHANNELS, x: 0, z: 0, turn: 0, ...pose( Math.max( 0, t ) ) } ) } );
	scene.add( figure );

}
function aim( angle, height = 1.05, distance = 5.6, up = .15 ) {

	controls.target.set( 0, height - .1, 0 );
	camera.position.set( Math.sin( angle * Math.PI / 180 ) * distance, height + up, Math.cos( angle * Math.PI / 180 ) * distance );

}
function size() { renderer.setSize( innerWidth, innerHeight ); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener( 'resize', size );
pick.oninput = poses.oninput = dress;
size();
dress();
aim( Number( query.get( 'angle' ) ?? 20 ), Number( query.get( 'height' ) ?? 1.05 ), Number( query.get( 'distance' ) ?? 5.6 ) );

function draw( time ) { costume.update( time, figure.pose( time ) ); controls.update(); renderer.render( scene, camera ); }
const still = query.has( 'time' ) ? Number( query.get( 'time' ) ) : null;
renderer.setAnimationLoop( now => draw( still ?? now / 1000 % 60 ) );

// Several views in one picture, for checking against a reference frame: sheet( 'taucher', [ { pose, time, angle, height, distance } ] ).
window.sheet = ( id, views, columns = views.length, cell = [ 420, 560 ] ) => {

	renderer.setAnimationLoop( null );
	const canvas = document.createElement( 'canvas' ), context = canvas.getContext( '2d' );
	canvas.width = cell[ 0 ] * columns;
	canvas.height = cell[ 1 ] * Math.ceil( views.length / columns );
	renderer.setPixelRatio( 2 );
	renderer.setSize( ...cell );
	camera.aspect = cell[ 0 ] / cell[ 1 ];
	camera.updateProjectionMatrix();
	views.forEach( ( { costume: other = id, pose = 'stand', time = 0, angle = 0, height, distance, up }, i ) => {

		if ( pick.value !== other || poses.value !== pose || ! i ) { pick.value = other; poses.value = pose; dress(); }
		aim( angle, height, distance, up );
		draw( time );
		context.drawImage( renderer.domElement, i % columns * cell[ 0 ], Math.floor( i / columns ) * cell[ 1 ], ...cell );

	} );
	canvas.style.cssText = 'position:fixed;inset:0;margin:auto;max-width:100%;max-height:100%;z-index:9';
	document.querySelectorAll( 'body > canvas ~ canvas' ).forEach( old => old.remove() );
	document.body.append( canvas );
	return canvas;

};
