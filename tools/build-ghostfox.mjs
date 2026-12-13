// Builds demos/ghostfox/scene.json: the Fox woodland scene reworked as a playable snow grove.
// A Mediatheque Gaussian splat (Snow Grass) sits in a clearing of generated snowy terrain, the low-poly pines and
// stones from demos/fox-follow ring it, and the fox is steered with WASD / arrow keys relative to the camera.
//
//   node tools/build-ghostfox.mjs
//
// The splat streams from the public Mediatheque site, so the repository carries no copy of it.

import * as THREE from '../build/three.module.js';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { splatScript } from '../editor/js/assets/SplatObjects.js';
import { serializeScript } from '../engine/scripting/ScriptParams.js';

const root = new URL( '../', import.meta.url );
const output = new URL( 'demos/ghostfox/', root );
await mkdir( output, { recursive: true } );

const SPLAT_URL = 'https://languel.github.io/mediatheque/items/snowgrass/media.spz';
const SPLAT_PAGE = 'https://languel.github.io/mediatheque/site/index.html#/snowgrass';
const SPLAT_CREDIT = 'Snow Grass 3D Gaussian Splat (.spz), @languel, 2026 (CC0 1.0).';

const app = JSON.parse( await readFile( new URL( 'demos/fox-follow/scene.json', root ), 'utf8' ) );
const json = app.scene;
const sceneObject = json.object;
const byName = name => sceneObject.children.find( child => child.name === name );

// ---- terrain height -------------------------------------------------------------------------------------------

function hash( x, z ) {

	const s = Math.sin( x * 127.1 + z * 311.7 ) * 43758.5453;
	return s - Math.floor( s );

}
function noise( x, z ) {

	const ix = Math.floor( x ), iz = Math.floor( z ), fx = x - ix, fz = z - iz;
	const u = fx * fx * ( 3 - 2 * fx ), v = fz * fz * ( 3 - 2 * fz );
	const a = hash( ix, iz ), b = hash( ix + 1, iz ), c = hash( ix, iz + 1 ), d = hash( ix + 1, iz + 1 );
	return a + ( b - a ) * u + ( c - a ) * v + ( a - b - c + d ) * u * v;

}
function fbm( x, z ) {

	let sum = 0, amplitude = .5, frequency = 1;
	for ( let i = 0; i < 4; i ++ ) {

		sum += amplitude * noise( x * frequency, z * frequency );
		amplitude *= .5; frequency *= 2.03;

	}
	return sum;

}
const smoothstep = ( a, b, x ) => {

	const t = Math.min( Math.max( ( x - a ) / ( b - a ), 0 ), 1 );
	return t * t * ( 3 - 2 * t );

};

// Flat clearing under the scan (just below its snow, so the splat reads on top), drifts and mounds around it, and
// hills that rise towards the fog.
const CLEARING = 6.2;
function heightAt( x, z ) {

	const r = Math.hypot( x, z );
	const drifts = ( fbm( x * .07 + 3.1, z * .07 - 1.7 ) - .45 ) * 2.4;
	const mounds = Math.max( 0, fbm( x * .16, z * .16 ) - .52 ) * 3.5;
	const hills = Math.pow( smoothstep( 24, 70, r ), 1.4 ) * ( 4 + 9 * fbm( x * .025 - 5, z * .025 + 2 ) );
	return - .06 + smoothstep( CLEARING, CLEARING + 9, r ) * ( drifts + mounds + .35 ) + hills;

}

const SIZE = 160, SEGMENTS = 160;
function terrainGeometry() {

	const count = SEGMENTS + 1;
	const positions = new Float32Array( count * count * 3 ), colors = new Float32Array( count * count * 3 );
	const shade = new THREE.Color(), snow = new THREE.Color( 0xeef3f8 ), blue = new THREE.Color( 0xb8c6d8 );
	for ( let row = 0; row < count; row ++ ) {

		for ( let column = 0; column < count; column ++ ) {

			const i = row * count + column;
			const x = ( column / SEGMENTS - .5 ) * SIZE, z = ( row / SEGMENTS - .5 ) * SIZE;
			positions.set( [ x, heightAt( x, z ), z ], i * 3 );
			shade.copy( snow ).lerp( blue, .15 + .45 * fbm( x * .11 + 9, z * .11 ) * smoothstep( 4, 14, Math.hypot( x, z ) ) );
			colors.set( [ shade.r, shade.g, shade.b ], i * 3 );

		}

	}
	const index = [];
	for ( let row = 0; row < SEGMENTS; row ++ ) {

		for ( let column = 0; column < SEGMENTS; column ++ ) {

			const a = row * count + column, b = a + 1, c = a + count, d = c + 1;
			index.push( a, c, b, b, c, d );

		}

	}
	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute( 'position', new THREE.BufferAttribute( positions, 3 ) );
	geometry.setAttribute( 'color', new THREE.BufferAttribute( colors, 3 ) );
	geometry.setIndex( index );
	geometry.computeVertexNormals();
	return geometry;

}

// ---- merge new objects into the scene JSON ------------------------------------------------------------------

function add( object ) {

	const data = object.toJSON();
	for ( const key of [ 'geometries', 'materials', 'textures', 'images' ] ) {

		for ( const entry of data[ key ] || [] ) {

			json[ key ] ||= [];
			if ( ! json[ key ].some( existing => existing.uuid === entry.uuid ) ) json[ key ].push( entry );

		}

	}
	sceneObject.children.push( data.object );
	return data.object;

}
const translation = ( node, x, y, z ) => {

	node.matrix[ 12 ] = x; node.matrix[ 13 ] = y; node.matrix[ 14 ] = z;

};

// ---- scene ----------------------------------------------------------------------------------------------------

const SKY = 0xc9d3df;
sceneObject.name = 'Ghost fox · Snow grass';
sceneObject.background = SKY;
sceneObject.fog = { type: 'FogExp2', name: '', color: SKY, density: .022 };
sceneObject.userData = { ...sceneObject.userData, lesson: {
	title: 'Ghost fox · Snow grass',
	instructions: 'Play the scene, then steer the fox with WASD or the arrow keys. Hold Shift to run and press Space to jump. Drag to orbit the camera and scroll to zoom.',
	source: SPLAT_PAGE, credit: SPLAT_CREDIT
} };

// The meadow and dirt trail belong to the summer scene.
sceneObject.children = sceneObject.children.filter( child => ! [ 'Meadow', 'Woodland trail' ].includes( child.name ) );

// Pines ring the clearing on the terrain; stones keep out of the scan.
const grove = byName( 'Pine grove' );
grove.name = 'Pine ring';
grove.children.forEach( ( pine, i ) => {

	let x = pine.matrix[ 12 ], z = pine.matrix[ 14 ] + 8; // the summer trail was centred on z = -8
	const r = Math.hypot( x, z ), angle = Math.atan2( z, x );
	const radius = r < 11 ? 11 + hash( i, 4 ) * 8 : r;
	x = Math.cos( angle ) * radius; z = Math.sin( angle ) * radius;
	translation( pine, x, heightAt( x, z ) - .1, z );

} );
const stones = sceneObject.children.filter( child => child.name.startsWith( 'Trail stone' ) );
stones.forEach( ( stone, i ) => {

	const angle = i / stones.length * Math.PI * 2 + hash( i, 9 ) * .3, radius = 7.5 + hash( i, 2 ) * 9;
	const x = Math.cos( angle ) * radius, z = Math.sin( angle ) * radius;
	translation( stone, x, heightAt( x, z ) - .05, z );

} );

// Winter light: a low warm sun, a cool overcast sky.
const sun = byName( 'Afternoon sun' );
sun.name = 'Low sun';
sun.color = 0xffe8cf; sun.intensity = 1.7;
translation( sun, 14, 11, 9 );
const sky = byName( 'Soft sky' );
sky.color = 0xe4ecf7; sky.groundColor = 0x7c889a; sky.intensity = 1.25;

// Fox: real-world size (about 1.2 m nose to tail) and a controller instead of the trail loop.
const runner = byName( 'Fox runner' );
const START = [ 0, 0, 1.2 ];
translation( runner, START[ 0 ], heightAt( START[ 0 ], START[ 2 ] ), START[ 2 ] );
const fox = runner.children[ 0 ];
const FOX_SCALE = .0075;
fox.matrix = new THREE.Matrix4().compose( new THREE.Vector3(), new THREE.Quaternion().setFromAxisAngle( new THREE.Vector3( 0, 1, 0 ), Math.PI ), new THREE.Vector3( FOX_SCALE, FOX_SCALE, FOX_SCALE ) ).toArray();

const controller = `// Fox controller: WASD or the arrow keys move relative to the camera, Shift runs, Space jumps.
// The fox follows the Snow terrain heights and steps around the pines. The splat grass is a ghost: it passes through.
// @param walkSpeed = 1.3 (0.2..6)
// @param runSpeed = 4.2 (0.5..12)
// @param turnSpeed = 9 (1..30)
// @param jumpSpeed = 3.6 (0..10)
// @param boundary = 60 (5..200)
// @label walkSpeed = "Walk speed (m/s)"
// @label runSpeed = "Run speed (m/s)"
// @label turnSpeed = "Turn speed"
// @label jumpSpeed = "Jump speed"
// @label boundary = "Roaming radius (m)"

const keys = new Set();
const forward = new THREE.Vector3(), right = new THREE.Vector3(), move = new THREE.Vector3();
let fox, mixer, actions = {}, ground, trees = [], speed = 0, vy = 0, airborne = false, heading = 0;
const MODEL_YAW = 0; // the fox model looks down +Z; change this for a model that faces another way

function heightAt( x, z ) {
 if ( ! ground ) return 0;
 const { size, segments, y } = ground, count = segments + 1;
 const u = Math.min( Math.max( ( x / size + .5 ) * segments, 0 ), segments - 1e-6 );
 const v = Math.min( Math.max( ( z / size + .5 ) * segments, 0 ), segments - 1e-6 );
 const c = Math.floor( u ), r = Math.floor( v ), fu = u - c, fv = v - r, i = r * count + c;
 return ( y[ i ] * ( 1 - fu ) + y[ i + 1 ] * fu ) * ( 1 - fv ) + ( y[ i + count ] * ( 1 - fu ) + y[ i + count + 1 ] * fu ) * fv;
}

function init() {
 fox = this.getObjectByName( 'Fox' );
 // A half turn can load as Euler (180°, 0, 180°); keep the heading but make it a pure yaw so turning is rotation.y.
 const facing = new THREE.Vector3( 0, 0, 1 ).applyQuaternion( fox.quaternion );
 heading = Math.atan2( facing.x, facing.z ) - MODEL_YAW;
 fox.rotation.set( 0, heading + MODEL_YAW, 0 );
 mixer = new THREE.AnimationMixer( fox );
 for ( const name of [ 'Survey', 'Walk', 'Run' ] ) {
  const clip = THREE.AnimationClip.findByName( fox.animations, name );
  if ( ! clip ) continue;
  actions[ name ] = mixer.clipAction( clip );
  actions[ name ].play();
  actions[ name ].setEffectiveWeight( name === 'Survey' ? 1 : 0 );
 }
 const terrain = scene.getObjectByName( 'Snow terrain' );
 if ( terrain ) {
  const position = terrain.geometry.attributes.position;
  const y = new Float32Array( position.count );
  for ( let i = 0; i < position.count; i ++ ) y[ i ] = position.getY( i ) + terrain.position.y;
  ground = { ...terrain.userData.heightfield, y };
 }
 trees = [];
 scene.getObjectByName( 'Pine ring' )?.children.forEach( pine => {
  const p = pine.getWorldPosition( new THREE.Vector3() );
  trees.push( { x: p.x, z: p.z, r: .55 * pine.scale.x + .35 } );
 } );
}

function start() {
 keys.clear();
 speed = 0; vy = 0; airborne = false;
 this.position.y = heightAt( this.position.x, this.position.z );
}

function keydown( event ) {
 keys.add( event.code );
 if ( event.code === 'Space' && ! airborne ) { vy = params.jumpSpeed; airborne = true; }
}
function keyup( event ) { keys.delete( event.code ); }

function update( event ) {
 const dt = Math.min( event.delta / 1000, .05 );
 const pressed = ( ...codes ) => codes.some( code => keys.has( code ) );
 const ahead = pressed( 'KeyW', 'ArrowUp' ) - pressed( 'KeyS', 'ArrowDown' );
 const side = pressed( 'KeyD', 'ArrowRight' ) - pressed( 'KeyA', 'ArrowLeft' );

 camera.getWorldDirection( forward ); forward.y = 0; forward.normalize();
 right.crossVectors( forward, THREE.Object3D.DEFAULT_UP ).normalize();
 move.set( 0, 0, 0 ).addScaledVector( forward, ahead ).addScaledVector( right, side );
 const moving = move.lengthSq() > 0;
 if ( moving ) move.normalize();

 const target = moving ? ( pressed( 'ShiftLeft', 'ShiftRight' ) ? params.runSpeed : params.walkSpeed ) : 0;
 speed += ( target - speed ) * Math.min( 1, dt * ( target > speed ? 4 : 6 ) );

 if ( moving ) {
  const want = Math.atan2( move.x, move.z );
  let turn = want - heading;
  turn = Math.atan2( Math.sin( turn ), Math.cos( turn ) );
  heading += turn * Math.min( 1, dt * params.turnSpeed );
  fox.rotation.y = heading + MODEL_YAW;
 }
 // Move the way the fox faces, so it runs in arcs instead of sliding sideways.
 this.position.x += Math.sin( heading ) * speed * dt;
 this.position.z += Math.cos( heading ) * speed * dt;

 for ( const tree of trees ) {
  const dx = this.position.x - tree.x, dz = this.position.z - tree.z, d = Math.hypot( dx, dz );
  if ( d < tree.r && d > 1e-6 ) { this.position.x = tree.x + dx / d * tree.r; this.position.z = tree.z + dz / d * tree.r; }
 }
 const r = Math.hypot( this.position.x, this.position.z );
 if ( r > params.boundary ) { this.position.x *= params.boundary / r; this.position.z *= params.boundary / r; }

 const floor = heightAt( this.position.x, this.position.z );
 if ( airborne ) {
  vy -= 9.8 * dt;
  this.position.y += vy * dt;
  if ( this.position.y <= floor ) { this.position.y = floor; vy = 0; airborne = false; }
 } else this.position.y += ( floor - this.position.y ) * Math.min( 1, dt * 18 );

 // Blend Survey, Walk and Run by speed, and pace the clips to the ground speed.
 const walk = params.walkSpeed, run = Math.max( params.runSpeed, walk + .01 );
 const weights = {
  Survey: Math.max( 0, 1 - speed / walk ),
  Walk: speed <= walk ? speed / walk : Math.max( 0, 1 - ( speed - walk ) / ( run - walk ) ),
  Run: speed > walk ? Math.min( 1, ( speed - walk ) / ( run - walk ) ) : 0
 };
 for ( const name in actions ) actions[ name ].setEffectiveWeight( weights[ name ] );
 if ( actions.Walk ) actions.Walk.timeScale = THREE.MathUtils.clamp( speed / walk, .7, 1.6 );
 if ( actions.Run ) actions.Run.timeScale = THREE.MathUtils.clamp( speed / run, .75, 1.3 );
 mixer.update( dt );
}
`;
app.scripts[ runner.uuid ] = [ { name: 'Fox controller', source: controller, enabled: true } ];

// Terrain.
const terrain = new THREE.Mesh( terrainGeometry(), new THREE.MeshStandardMaterial( { color: 0xffffff, vertexColors: true, roughness: .93 } ) );
terrain.name = 'Snow terrain';
terrain.receiveShadow = true;
terrain.material.name = 'Snow';
terrain.userData.heightfield = { size: SIZE, segments: SEGMENTS };
terrain.userData.threeditor = { locked: true };
add( terrain );

// The splat: stored Y-down, so flip it, then level its 7° slope and centre it on the clearing.
// Ground fit in the flipped frame: y = -0.0042 x - 0.1215 z + 0.0898; patch centroid (0.27, 1.16).
const scan = new THREE.Group();
scan.name = 'Scan · Snow Grass';
const flip = new THREE.Quaternion().setFromAxisAngle( new THREE.Vector3( 1, 0, 0 ), Math.PI );
const level = new THREE.Quaternion().setFromUnitVectors( new THREE.Vector3( .0042, 1, .1215 ).normalize(), new THREE.Vector3( 0, 1, 0 ) );
scan.quaternion.copy( level ).multiply( flip );
const centre = new THREE.Vector3( .27, .0898 - .1215 * 1.16, 1.16 ).applyQuaternion( level );
scan.position.set( - centre.x, - centre.y, - centre.z );
scan.userData.assetObject = { type: 'gaussian-splat', path: 'snowgrass.spz', url: SPLAT_URL };
scan.userData.asset = { id: 'mediatheque:snowgrass', title: 'Snow Grass (Gaussian Splat .spz)', kind: 'splat', url: SPLAT_URL, page: SPLAT_PAGE, credit: SPLAT_CREDIT,
	rights: { status: 'public-domain', license: 'CC0-1.0', license_url: 'https://creativecommons.org/publicdomain/zero/1.0/', credit: SPLAT_CREDIT } };
scan.userData.threeditor = { locked: true, unselectable: true };
const scanNode = add( scan );
app.scripts[ scanNode.uuid ] = [ { ...splatScript( SPLAT_URL, 'spz' ), paramValues: { opacity: 1, color: '#fff2e4', maxSplatSize: .08, minSplatOpacity: .08 } } ]; // drop the ~1% large edge floaters; warm the blue cast

// Falling snow around the fox.
const FLAKES = 2600, BOX = 26, TOP = 12;
const flakes = new Float32Array( FLAKES * 3 );
for ( let i = 0; i < FLAKES; i ++ ) flakes.set( [ ( hash( i, 1 ) - .5 ) * BOX, hash( i, 2 ) * TOP, ( hash( i, 3 ) - .5 ) * BOX ], i * 3 );
const snowGeometry = new THREE.BufferGeometry();
snowGeometry.setAttribute( 'position', new THREE.BufferAttribute( flakes, 3 ) );
const snowfall = new THREE.Points( snowGeometry, new THREE.PointsMaterial( { color: 0xffffff, size: .05, sizeAttenuation: true, transparent: true, opacity: .85, depthWrite: false } ) );
snowfall.name = 'Snowfall';
snowfall.frustumCulled = false;
snowfall.material.name = 'Snowflakes';
const snowNode = add( snowfall );
app.scripts[ snowNode.uuid ] = [ { name: 'Snowfall', enabled: true, source: `// Snow drifts down in a box that travels with the fox.
// @param fall = 0.9 (0..5)
// @param wind = 0.35 (-3..3)
// @label fall = "Fall speed (m/s)"
// @label wind = "Wind (m/s)"
let follow, time = 0;
const box = ${ BOX }, top = ${ TOP };
function init() {
 follow = scene.getObjectByName( 'Fox runner' );
 // Round, soft flakes instead of square points.
 const canvas = document.createElement( 'canvas' ); canvas.width = canvas.height = 32;
 const context = canvas.getContext( '2d' ), gradient = context.createRadialGradient( 16, 16, 0, 16, 16, 16 );
 gradient.addColorStop( 0, 'rgba(255,255,255,1)' ); gradient.addColorStop( .45, 'rgba(255,255,255,.8)' ); gradient.addColorStop( 1, 'rgba(255,255,255,0)' );
 context.fillStyle = gradient; context.fillRect( 0, 0, 32, 32 );
 this.material.map = new THREE.CanvasTexture( canvas );
 this.material.needsUpdate = true;
}
function update( event ) {
 const dt = Math.min( event.delta / 1000, .05 ); time += dt;
 const position = this.geometry.attributes.position, array = position.array;
 const cx = follow ? follow.position.x : 0, cz = follow ? follow.position.z : 0, cy = follow ? follow.position.y : 0;
 for ( let i = 0; i < array.length; i += 3 ) {
  array[ i + 1 ] -= params.fall * dt * ( .7 + ( i % 7 ) * .08 );
  array[ i ] += ( params.wind + Math.sin( time * .9 + i ) * .15 ) * dt;
  array[ i + 2 ] += Math.cos( time * .7 + i * .5 ) * .12 * dt;
  if ( array[ i + 1 ] < cy - 1 ) array[ i + 1 ] += top;
  if ( array[ i ] - cx > box / 2 ) array[ i ] -= box; else if ( array[ i ] - cx < - box / 2 ) array[ i ] += box;
  if ( array[ i + 2 ] - cz > box / 2 ) array[ i + 2 ] -= box; else if ( array[ i + 2 ] - cz < - box / 2 ) array[ i + 2 ] += box;
 }
 position.needsUpdate = true;
}
` } ];

// Cameras: the Play camera follows the fox from behind; the editor view looks across the clearing.
const follow = byName( 'Fox follow camera' );
const startY = heightAt( START[ 0 ], START[ 2 ] );
const followCamera = new THREE.PerspectiveCamera( 50, 1, .05, 200 );
followCamera.position.set( 0, startY + 1.3, START[ 2 ] + 3 );
followCamera.lookAt( 0, startY + .45, START[ 2 ] );
followCamera.updateMatrix();
follow.matrix = followCamera.matrix.toArray();
follow.fov = 50; follow.near = .05; follow.far = 200;
app.scripts[ follow.uuid ][ 0 ].paramValues = { mode: 'thirdPerson', follow: runner.uuid, enablePan: false };

const director = new THREE.PerspectiveCamera( 50, 1, .05, 400 );
director.position.set( 7.5, 4.2, 10.5 );
director.lookAt( 0, .3, 1 );
director.updateMatrix();
app.camera.object.matrix = director.matrix.toArray();
app.viewportTarget = [ 0, .3, 1 ];
if ( app.controls ) app.controls.center = [ 0, .3, 1 ];

// The generated scene script was the summer scene exported as code; the editor regenerates it.
for ( const uuid of Object.keys( app.scripts ) ) if ( uuid === sceneObject.uuid ) delete app.scripts[ uuid ];
app.project = { ...app.project, title: 'Ghost fox · Snow grass', toneMapping: 1, toneMappingExposure: 1, shadows: true, shadowType: 2 };
app.backgroundType = 'Color';
app.environmentType = 'None';

// Resolve each script's @param defaults into \`parameters\`, as the editor does on save, so the standalone player
// hands them to the scripts as \`params\`.
for ( const uuid of Object.keys( app.scripts ) ) app.scripts[ uuid ] = app.scripts[ uuid ].map( serializeScript );

await writeFile( new URL( 'scene.json', output ), JSON.stringify( app ) );
console.log( 'wrote demos/ghostfox/scene.json', ( JSON.stringify( app ).length / 1e6 ).toFixed( 1 ) + ' MB' );
