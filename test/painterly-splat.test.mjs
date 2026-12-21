import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { GaussianSplatRenderer } from 'gaussian-splat-lite';
import { SplatHost } from '../engine/assets/SplatHost.js';
import addon, { makeAtlas, paintShaders } from '../addons/painterly-splat.js';

test( 'painterly marks are distinct, repeatable and stored in one small channel', () => {

	const atlas = makeAtlas( THREE );
	const { width, height, data } = atlas.image;
	assert.equal( atlas.format, THREE.RedFormat );
	assert.equal( data.length, 8 * 18 * 64 * 64 );
	assert.deepEqual( data, makeAtlas( THREE ).image.data );
	const marks = new Set();
	for ( let y = 0; y < height; y += 64 ) for ( let x = 0; x < width; x += 64 ) {

		const tile = Buffer.alloc( 64 * 64 );
		for ( let row = 0; row < 64; row ++ ) {

			const start = ( y + row ) * width + x;
			tile.set( data.subarray( start, start + 64 ), row * 64 );

		}
		assert.ok( tile.some( value => value > 0 ) );
		marks.add( tile.toString( 'base64' ) );

	}
	assert.equal( marks.size, 144 );

} );

// Exercise the actual vendored shaders and host lifecycle without a GL context.
function setup( t ) {

	const renderer = { isWebGLRenderer: true, getContext: () => ( { getExtension: () => null } ) };
	const camera = new THREE.PerspectiveCamera();
	const scene = new THREE.Scene();
	scene.userData.hasSplat = true;
	const host = new SplatHost();
	host.renderer = renderer;
	const sr = host.splatRenderer = new GaussianSplatRenderer( { renderer } );
	const dispose = addon.runtime( { THREE, scene } );
	t.after( () => { dispose(); host.dispose(); } );
	const draw = settings => {

		scene.userData.painterly = settings;
		host.render( renderer, scene, () => {

			assert.equal( sr.parent, scene );
			sr.material.onBeforeRender( renderer, scene, camera, sr.geometry, sr );

		} );
		assert.equal( scene.children.length, 0 );

	};
	return { draw, sr, dispose, renderer, scene };

}

test( 'Splats, Brush and Hybrid switch without stranding cached uniforms or changing scene data', t => {

	const { draw, sr, dispose, scene } = setup( t );
	const { material } = sr;
	const { vertexShader, fragmentShader, onBeforeRender, uniforms } = material;
	draw( { mode: 'Brush', tool: 'Bristle', focus: [ 0, 0, -4 ], bloom: .5 } );
	assert.equal( material.uniforms, uniforms );
	assert.match( material.vertexShader, /hashU32\(splatIndex/ );
	assert.match( material.fragmentShader, /texture\(paintAtlas/ );
	assert.equal( uniforms.paintLens.value.x, 4 );
	assert.equal( uniforms.paintStyle.value.w, 4 );
	const atlas = uniforms.paintAtlas.value;
	let released = false;
	atlas.addEventListener( 'dispose', () => { released = true; } );
	draw( { mode: 'Splats' } );
	assert.equal( material.vertexShader, vertexShader );
	assert.equal( material.fragmentShader, fragmentShader );
	assert.equal( material.onBeforeRender, onBeforeRender );
	assert.equal( uniforms.paintStyle, undefined );
	draw( { mode: 'Hybrid', base: .25, size: 2 } );
	assert.equal( uniforms.paintAtlas.value, atlas );
	assert.equal( uniforms.paintLayers.value.x, .25 );
	assert.equal( uniforms.paintStyle.value.x, 2 );
	draw( { mode: 'Brush', size: .75 } );
	assert.equal( uniforms.paintStyle.value.x, .75 );
	assert.deepEqual( scene.toJSON().object.userData.painterly, { mode: 'Brush', size: .75 } );
	dispose();
	assert.equal( released, true );
	draw( { mode: 'Brush' } );
	assert.equal( material.fragmentShader, fragmentShader );
	assert.equal( uniforms.paintAtlas, undefined );
	assert.throws( () => paintShaders( { vertexShader: '' } ), /Unsupported splat shader/ );

} );

test( 'ink captures unpainted geometry only on demand and restores render state even on failure', t => {

	const { draw, sr, renderer, scene } = setup( t );
	const original = sr.material.fragmentShader;
	const previous = {};
	let target = previous, alpha = .7, calls = 0;
	Object.assign( renderer, {
		getCurrentViewport: v => v.set( 100, 40, 1600, 900 ),
		getRenderTarget: () => target, getActiveCubeFace: () => 2, getActiveMipmapLevel: () => 1,
		getClearAlpha: () => alpha, getClearColor: color => color.set( 0xff0000 ),
		setClearColor: ( color, value ) => { alpha = value; },
		setRenderTarget: next => { target = next; }, clear() {},
		render( mesh ) {

			calls ++;
			assert.equal( mesh.geometry, sr.geometry );
			assert.equal( mesh.material.fragmentShader, original );
			assert.equal( target.width, 768 );
			assert.equal( target.height, 432 );
			assert.equal( alpha, 0 );
			if ( calls === 2 ) throw new Error( 'interrupted' );

		}
	} );
	draw( { mode: 'Brush' } );
	assert.equal( calls, 0 );
	draw( { mode: 'Lines' } );
	assert.equal( calls, 1 );
	assert.equal( target, previous );
	assert.equal( alpha, .7 );
	assert.throws( () => draw( { mode: 'Hybrid', lines: .5 } ), /interrupted/ );
	assert.equal( target, previous );
	assert.equal( alpha, .7 );
	assert.equal( scene.children.length, 0 );
	assert.equal( sr.parent, null );

} );

test( 'drawing passes reuse buffers, keep wet ink separate and release all targets', t => {

	const { draw, renderer, sr, dispose } = setup( t );
	const targets = new Set(), released = new Set(), steps = [];
	let current = null;
	Object.assign( renderer, {
		getCurrentViewport: v => v.set( 12, 7, 1920, 1080 ),
		getRenderTarget: () => current, getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0,
		getClearAlpha: () => 1, getClearColor() {}, setClearColor() {}, clear() {},
		setRenderTarget: next => {

			current = next;
			if ( ! next || targets.has( next ) ) return;
			targets.add( next );
			next.addEventListener( 'dispose', () => released.add( next ) );

		},
		render( mesh ) {

			assert.equal( current.width, 1440 );
			assert.equal( current.height, 810 );
			if ( mesh.geometry === sr.geometry ) return;
			const { stepIndex, field } = mesh.material.uniforms;
			assert.notEqual( field.value, current.texture );
			steps.push( stepIndex.value );

		}
	} );
	draw( { mode: 'Charcoal' } );
	draw( { mode: 'Line Drawing' } );
	assert.deepEqual( steps.splice( 0 ), [ 0, 0 ] );
	draw( { mode: 'Ink Wash' } );
	assert.deepEqual( steps, [ 0, 1, 2, 3, 4, 5, 6 ] );
	assert.equal( targets.size, 3 );
	assert.equal( current, null );
	dispose();
	assert.equal( released.size, 3 );

} );

test( 'surface modifiers inherit through groups, isolate shared materials and restore the scene', () => {

	const scene = new THREE.Scene(), group = new THREE.Group(), camera = new THREE.PerspectiveCamera();
	const source = new THREE.MeshBasicMaterial(), geometry = new THREE.BoxGeometry();
	const mesh = () => new THREE.Mesh( geometry, source );
	const a = mesh(), b = mesh(), c = mesh();
	scene.add( group, a );
	group.add( b, c );
	group.userData.painterly = { mode: 'Hybrid', base: .35 };
	c.userData.painterly = { mode: 'Splats' };
	const renderer = { isWebGLRenderer: true, getCurrentViewport: v => v.set( 0, 0, 300, 200 ) };
	const before = scene.onBeforeRender, after = scene.onAfterRender;
	const dispose = addon.runtime( { THREE, scene } );
	scene.onBeforeRender( renderer, scene, camera );
	assert.notEqual( a.material, source );
	assert.notEqual( b.material, a.material );
	assert.equal( c.material, source );
	const shader = { ...THREE.ShaderLib.basic, uniforms: {} };
	b.material.onBeforeCompile( shader, renderer );
	assert.equal( shader.uniforms.paintLayers.value.x, .35 );
	assert.match( shader.vertexShader, /worldMark/ );
	assert.match( shader.fragmentShader, /paintedSurface/ );
	scene.onAfterRender( renderer, scene, camera );
	assert.ok( [ a, b, c ].every( o => o.material === source ) );
	delete group.userData.painterly;
	scene.onBeforeRender( renderer, scene, camera );
	assert.equal( a.material, b.material );
	dispose();
	assert.equal( scene.onBeforeRender, before );
	assert.equal( scene.onAfterRender, after );
	assert.equal( b.material, source );

} );

test( 'multiple splat styles follow the sorted renderer mapping and collapse on removal', t => {

	const { sr, scene, renderer } = setup( t );
	const a = new THREE.Group(), b = new THREE.Group();
	a.splats = b.splats = true;
	b.userData.painterly = { mode: 'Hybrid', base: .42 };
	scene.add( a, b );
	sr.display.mapping = [ { node: b, base: 0, count: 2500 }, { node: a, base: 4096, count: 4 } ];
	sr.display.numSplats = 4100;
	const draw = () => {

		scene.dispatchEvent( { type: 'beforeSplatRender', splatRenderer: sr, renderer } );
		sr.material.onBeforeRender( renderer, scene, new THREE.PerspectiveCamera(), sr.geometry, sr );

	};
	draw();
	const u = sr.material.uniforms;
	assert.deepEqual( Array.from( u.paintOwners.value.image.data.slice( 0, 3 ) ), [ 1, 1, 0 ] );
	assert.equal( u.paintLayersArray.value[ 1 ].x, .42 );
	delete b.userData.painterly;
	draw();
	assert.equal( u.paintOwners, undefined );
	assert.equal( u.paintLayersArray, undefined );

} );
