import * as THREE from '../build/three.module.js';
import { writeFile, mkdir } from 'node:fs/promises';

// Lighting and atmosphere recipes, each with the same blue cube, yellow sphere and red cone.
// Run: node tools/build-lighting-examples.mjs
const output = new URL( '../editor/examples/lighting/', import.meta.url );
await mkdir( output, { recursive: true } );

function stage( title, description, { background, cameraPosition = [ 4.2, 2.4, 6.2 ], target = [ 0, 0.6, 0 ] } ) {

	const scene = new THREE.Scene();
	scene.name = title;
	scene.background = new THREE.Color( background );
	scene.userData.lesson = { title, description, instructions: 'Orbit to see how the edges of the scene fall away. Select the lights and the Scene to inspect their settings.' };
	const camera = new THREE.PerspectiveCamera( 40, 1, 0.05, 200 );
	camera.name = 'Director';
	camera.position.fromArray( cameraPosition );
	camera.lookAt( new THREE.Vector3( ...target ) );
	return { scene, camera, target };

}

// The three subjects share materials that respond to light (matte-ish, non-metallic).
function subjects( scene ) {

	const material = color => new THREE.MeshStandardMaterial( { color, roughness: 0.45, metalness: 0 } );
	const cube = new THREE.Mesh( new THREE.BoxGeometry( 1, 1, 1 ), material( 0x2f6bd8 ) );
	cube.name = 'Blue cube'; cube.position.set( - 1.25, 0.5, 0.2 ); cube.rotation.y = 0.5;
	const sphere = new THREE.Mesh( new THREE.SphereGeometry( 0.55, 64, 32 ), material( 0xf2c230 ) );
	sphere.name = 'Yellow sphere'; sphere.position.set( 0.15, 0.55, - 0.55 );
	const cone = new THREE.Mesh( new THREE.ConeGeometry( 0.5, 1.2, 64 ), material( 0xd8322f ) );
	cone.name = 'Red cone'; cone.position.set( 1.25, 0.6, 0.45 );
	for ( const mesh of [ cube, sphere, cone ] ) { mesh.castShadow = true; mesh.receiveShadow = true; }
	scene.add( cube, sphere, cone );

}

function floor( scene, { size = 40, color, roughness = 0.9 } ) {

	const mesh = new THREE.Mesh( new THREE.PlaneGeometry( size, size ), new THREE.MeshStandardMaterial( { color, roughness, metalness: 0 } ) );
	mesh.name = 'Floor'; mesh.rotation.x = - Math.PI / 2; mesh.receiveShadow = true;
	scene.add( mesh );
	return mesh;

}

function shadowed( light, size = 2048 ) {

	light.castShadow = true;
	light.shadow.mapSize.set( size, size );
	light.shadow.bias = - 0.0004;
	light.shadow.normalBias = 0.02;
	return light;

}

async function save( filename, { scene, camera, target }, project = {} ) {

	scene.updateMatrixWorld( true );
	camera.updateMatrixWorld( true );
	const json = {
		metadata: {},
		project: { renderer: 'WebGLRenderer', shadows: true, shadowType: 2, toneMapping: 7, toneMappingExposure: 1, cameraController: 'orbit', title: scene.name, ...project },
		camera: camera.toJSON(), viewportCamera: camera.uuid, viewportTarget: target, controls: { center: target },
		scene: scene.toJSON(), scripts: {}, history: { undos: [], redos: [] }, backgroundType: 'Color', environmentType: 'None'
	};
	await writeFile( new URL( filename + '.app.json', output ), JSON.stringify( json ) + '\n' );
	console.log( filename + ': ' + scene.name );

}

// 1. A pool of light in a dark room: one soft-edged spot and nothing else.
{

	const example = stage( 'Pool of light', 'A single spot light with a wide penumbra lights a circle; everything past its edge falls to black. There is no environment light, so the falloff is pure.', { background: 0x040404 } );
	const { scene } = example;
	floor( scene, { color: 0x4a4a4a } );
	subjects( scene );
	const spot = shadowed( new THREE.SpotLight( 0xfff1dc, 140, 14, 0.5, 0.6, 2 ) );
	spot.name = 'Spot light'; spot.position.set( 0.4, 6.5, 1.2 );
	spot.target.name = 'Spot target'; spot.target.position.set( 0, 0, 0 );
	scene.add( spot, spot.target );
	await save( 'pool-of-light', example );

}

// 2. A soft horizon: the floor dissolves into fog that exactly matches the background colour.
{

	const haze = 0xc5ced6;
	const example = stage( 'Soft horizon', 'Exponential fog in exactly the background colour dissolves the floor long before its edge. Its soft tail spreads the fade over more of the screen than linear fog, so no horizon line shows. Raise the density for a closer horizon.', { background: haze, cameraPosition: [ 5.5, 2.3, 7.5 ], target: [ 0, 0.5, 0 ] } );
	const { scene } = example;
	scene.fog = new THREE.FogExp2( haze, 0.05 );
	floor( scene, { size: 200, color: 0xb9c1c8 } );
	subjects( scene );
	const sky = new THREE.HemisphereLight( 0xffffff, 0x8d949b, 1.1 ); sky.name = 'Sky fill';
	const sun = shadowed( new THREE.DirectionalLight( 0xfff4e6, 1.5 ) );
	sun.name = 'Sun'; sun.position.set( 4, 8, 3 );
	Object.assign( sun.shadow.camera, { left: - 6, right: 6, top: 6, bottom: - 6, near: 1, far: 30 } );
	scene.add( sky, sun );
	// Fog is tone-mapped but a colour background is not, so a curved tone map (AgX, ACES, Neutral) shows a
	// line where the fogged floor meets the sky. Linear at exposure 1 leaves colours unchanged, so they match.
	await save( 'soft-horizon', example, { toneMapping: 1, toneMappingExposure: 1 } );

}

// 3. A dark studio stage (the motionbrickhouse recipe): near-black fog-matched floor, cool sky fill, a warm key with shadows and a cool rim.
{

	const dark = 0x0a0a0a;
	const example = stage( 'Dark studio stage', 'A near-black floor fades into fog of the same colour. A hemisphere light gives cool fill, a directional key casts shadows, and a cool rim light from behind separates the shapes from the dark.', { background: dark } );
	const { scene } = example;
	scene.fog = new THREE.Fog( dark, 9, 28 ); // motionbrickhouse uses 14–42 and scales both with the camera distance
	floor( scene, { size: 120, color: 0x141414, roughness: 0.92 } );
	const grid = new THREE.GridHelper( 120, 120, 0x2a2a2a, 0x1e1e1e );
	grid.name = 'Floor lines'; grid.position.y = 0.002;
	subjects( scene );
	const sky = new THREE.HemisphereLight( 0xeef2f8, 0x1a1a1a, 0.9 ); sky.name = 'Sky fill';
	const key = shadowed( new THREE.DirectionalLight( 0xffffff, 1.8 ) );
	key.name = 'Key light'; key.position.set( 4, 9, 3 );
	Object.assign( key.shadow.camera, { left: - 6, right: 6, top: 6, bottom: - 6, near: 1, far: 30 } );
	const rim = new THREE.DirectionalLight( 0xc8d6ec, 1.1 ); rim.name = 'Rim light'; rim.position.set( - 6, 5, - 8 );
	scene.add( grid, sky, key, rim );
	await save( 'dark-studio-stage', example, { toneMapping: 1, toneMappingExposure: 1 } );

}

// 4. A sculpture on a seamless sweep: the floor curves up into the back wall, and the key light's
//    falloff across the curve makes the background gradient.
{

	const example = stage( 'Sculpture on a sweep', 'A seamless cyclorama curves the floor into the back wall, so there is no corner. The soft key light falls off across the curve, which reads as a gradient behind the lit subjects.', { background: 0x101114, cameraPosition: [ 0.6, 1.7, 7.2 ], target: [ 0, 0.8, 0 ] } );
	const { scene } = example;
	scene.add( sweep( { width: 14, depth: 6, height: 7, radius: 2.5 } ) );
	subjects( scene );
	const key = shadowed( new THREE.SpotLight( 0xfff3e3, 160, 20, 0.62, 0.9, 2 ) );
	key.name = 'Key light'; key.position.set( - 2.6, 5.5, 4.2 );
	key.target.name = 'Key target'; key.target.position.set( 0, 0.4, - 0.6 );
	const fill = new THREE.HemisphereLight( 0xdfe6f2, 0x15161a, 0.35 ); fill.name = 'Soft fill';
	const rim = new THREE.SpotLight( 0xcfdcff, 60, 16, 0.5, 0.8, 2 );
	rim.name = 'Rim light'; rim.position.set( 3.2, 4.5, - 3 );
	rim.target.name = 'Rim target'; rim.target.position.set( 0, 0.6, 0 );
	scene.add( key, key.target, fill, rim, rim.target );
	await save( 'sculpture-sweep', example );

}

// A cyclorama: a flat floor that curves up through a quarter circle into a vertical wall.
function sweep( { width, depth, height, radius } ) {

	const profile = [];
	const arc = 24;
	profile.push( [ depth, 0 ] ); // front edge of the floor (z, y)
	for ( let i = 0; i <= arc; i ++ ) {

		const a = i / arc * Math.PI / 2;
		profile.push( [ - radius * Math.sin( a ), radius - radius * Math.cos( a ) ] );

	}
	profile.push( [ - radius, height ] );
	const columns = 2;
	const positions = [], indices = [], uvs = [];
	let length = 0; const along = [ 0 ];
	for ( let i = 1; i < profile.length; i ++ ) along.push( length += Math.hypot( profile[ i ][ 0 ] - profile[ i - 1 ][ 0 ], profile[ i ][ 1 ] - profile[ i - 1 ][ 1 ] ) );
	profile.forEach( ( [ z, y ], i ) => {

		for ( let c = 0; c < columns; c ++ ) {

			positions.push( ( c / ( columns - 1 ) - 0.5 ) * width, y, z );
			uvs.push( c / ( columns - 1 ), along[ i ] / length );

		}

	} );
	for ( let i = 0; i < profile.length - 1; i ++ ) {

		const a = i * columns, b = a + columns;
		indices.push( a, a + 1, b, a + 1, b + 1, b );

	}
	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute( 'position', new THREE.Float32BufferAttribute( positions, 3 ) );
	geometry.setAttribute( 'uv', new THREE.Float32BufferAttribute( uvs, 2 ) );
	geometry.setIndex( indices );
	geometry.computeVertexNormals();
	const mesh = new THREE.Mesh( geometry, new THREE.MeshStandardMaterial( { color: 0xd9dadc, roughness: 0.95, metalness: 0 } ) );
	mesh.name = 'Sweep'; mesh.receiveShadow = true;
	return mesh;

}
