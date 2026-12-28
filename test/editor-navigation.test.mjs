import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import * as THREE from '../build/three.module.js';
import { applyFlyLightPose, captureLightView, lightViewCamera, restoreLightView } from '../engine/modeling/LightView.js';

// Resolve the browser's import-map alias without installing dependencies.
const source = await readFile( new URL( '../editor/js/EditorControls.js', import.meta.url ), 'utf8' );
const moduleSource = source.replace( "from 'three'", `from '${ new URL( '../build/three.module.js', import.meta.url ).href }'` );
const gestures = new URL( '../editor/js/WheelGestures.js', import.meta.url ).href;
const { isTrackpadWheel, setScrollInput } = await import( gestures );
const { EditorControls } = await import( 'data:text/javascript;base64,' + Buffer.from( moduleSource.replace( /'\.\/WheelGestures\.js[^']*'/, `'${ gestures }'` ) ).toString( 'base64' ) );

function setup( mode = 'basic', emulate = false ) {

	const camera = new THREE.PerspectiveCamera();
	camera.position.set( 0, 5, 10 );
	camera.lookAt( 0, 0, 0 );
	const controls = new EditorControls( camera );
	controls.navigationMode = () => mode;
	controls.emulateThreeButton = () => emulate;
	const document = new EventTarget();
	const canvas = new EventTarget();
	canvas.ownerDocument = document;
	canvas.setPointerCapture = canvas.releasePointerCapture = () => {};
	canvas.hasPointerCapture = () => true;
	controls.connect( canvas );
	function dispatch( target, type, properties ) {

		target.dispatchEvent( Object.assign( new Event( type, { cancelable: true } ), properties ) );

	}
	function drag( properties = {} ) {

		const pointer = { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 0, clientY: 0, ...properties };
		dispatch( canvas, 'pointerdown', pointer );
		dispatch( document, 'pointermove', { ...pointer, clientX: 40, clientY: 20 } );
		dispatch( document, 'pointerup', pointer );

	}
	return { camera, controls, canvas, dispatch, drag, wheel: () => dispatch( canvas, 'wheel', { deltaX: 0, deltaY: - 100, deltaMode: 0, wheelDeltaX: 0, wheelDeltaY: 120 } ) };

}

test( 'Standard mouse orbits, pans and zooms the editor camera', () => {

	const { camera, controls, drag, wheel } = setup();
	const start = camera.position.clone();
	const distance = start.distanceTo( controls.center );
	drag();
	assert.ok( camera.position.distanceTo( start ) > 0.1 );
	assert.ok( Math.abs( camera.position.distanceTo( controls.center ) - distance ) < 1e-8 );
	for ( const gesture of [ { shiftKey: true }, { button: 2 } ] ) {

		const center = controls.center.clone();
		const position = camera.position.clone();
		drag( gesture );
		assert.ok( controls.center.distanceTo( center ) > 0.1 );
		assert.ok( camera.position.clone().sub( position ).distanceTo( controls.center.clone().sub( center ) ) < 1e-8 );

	}
	wheel();
	assert.ok( camera.position.distanceTo( controls.center ) < distance );

} );

test( 'Blender mouse mode retains middle-drag and emulated Alt-drag', () => {

	for ( const emulate of [ false, true ] ) {

		const { camera, drag } = setup( 'blender', emulate );
		const start = camera.position.clone();
		drag();
		assert.deepEqual( camera.position.toArray(), start.toArray() );
		drag( emulate ? { altKey: true } : { button: 1 } );
		assert.ok( camera.position.distanceTo( start ) > 0.1 );

	}

} );

test( 'Edit tools can reserve the left button without blocking explicit camera navigation', () => {

	const { camera, controls, drag, wheel } = setup();
	controls.canStartNavigation = event => event.button !== 0 || event.altKey;
	const start = camera.position.clone();
	drag();
	assert.deepEqual( camera.position.toArray(), start.toArray() );
	drag( { shiftKey: true } );
	assert.deepEqual( camera.position.toArray(), start.toArray() );
	drag( { altKey: true } );
	assert.ok( camera.position.distanceTo( start ) > .1 );
	const beforeWheel = camera.position.clone();
	wheel();
	assert.ok( camera.position.distanceTo( beforeWheel ) > .01 );
	const beforeMiddle = camera.position.clone();
	controls.navigationMode = () => 'blender';
	drag( { button: 1 } );
	assert.ok( camera.position.distanceTo( beforeMiddle ) > .01 );

} );

test( 'Selection-first mouse navigation reserves left drag and keeps orbit, pan, and zoom available', () => {

	for ( const mode of [ 'basic', 'blender' ] ) {

		const { camera, controls, drag } = setup( mode, true );
		controls.emptySpaceDrag = () => 'select';
		const start = camera.position.clone();
		drag();
		assert.ok( camera.position.equals( start ) );
		drag( { button: 1 } );
		assert.ok( camera.position.distanceTo( start ) > .1 );
		const center = controls.center.clone();
		drag( { altKey: true, shiftKey: true } );
		assert.ok( controls.center.distanceTo( center ) > .1 );
		const distance = camera.position.distanceTo( controls.center );
		drag( { button: 1, ctrlKey: true } );
		assert.notEqual( camera.position.distanceTo( controls.center ), distance );

	}

} );

test( 'An accepted optical fly pose moves the light and target in world space and restores its lens state', () => {

	const scene = new THREE.Scene(), parent = new THREE.Group();
	parent.position.set( 1, 2, 3 );
	parent.rotation.z = .4;
	scene.add( parent );
	const light = new THREE.DirectionalLight();
	parent.add( light );
	scene.add( light.target );
	const before = captureLightView( light );
	const camera = lightViewCamera( THREE, light );
	camera.position.set( 3, 4, 5 );
	camera.lookAt( 1, 1, 0 );
	camera.zoom = 2.5;
	applyFlyLightPose( THREE, light, camera, 4 );
	const next = lightViewCamera( THREE, light );
	assert.ok( next.position.distanceTo( camera.position ) < 1e-8 );
	assert.ok( next.getWorldDirection( new THREE.Vector3() ).distanceTo( camera.getWorldDirection( new THREE.Vector3() ) ) < 1e-8 );
	assert.equal( next.zoom, 2.5 );
	restoreLightView( light, before );
	assert.deepEqual( captureLightView( light ), before );

} );

// A window whose frames run only when asked, 16 ms apart.
function gliding( mode ) {

	const view = setup( mode );
	const frames = new Map();
	let id = 0, time = 1000;
	view.canvas.ownerDocument.defaultView = {
		requestAnimationFrame: callback => { frames.set( ++ id, callback ); return id; },
		cancelAnimationFrame: id => frames.delete( id )
	};
	view.frame = () => {

		time += 16;
		const due = [ ...frames.values() ];
		frames.clear();
		for ( const callback of due ) callback( time );
		return due.length > 0;

	};
	view.settle = () => { let count = 0; while ( view.frame() ) assert.ok( ++ count < 200, 'the glide ends' ); return count; };
	view.distance = () => view.camera.position.distanceTo( view.controls.center );
	view.scroll = properties => view.dispatch( view.canvas, 'wheel', { deltaX: 0, deltaMode: 0, wheelDeltaX: - 3 * ( properties.deltaX ?? 0 ), wheelDeltaY: - 3 * properties.deltaY, ...properties } );
	return view;

}

test( 'A pinch zooms by how far the fingers move, however the events are split', () => {

	for ( const mode of [ 'blender', 'basic' ] ) {

		const ratios = [ 1, 4, 20 ].map( count => {

			const view = gliding( mode );
			const start = view.distance();
			for ( let i = 0; i < count; i ++ ) view.scroll( { deltaY: - 18 / count, ctrlKey: true } );
			view.settle();
			return view.distance() / start;

		} );
		assert.ok( ratios[ 0 ] < 0.99 && ratios[ 0 ] > 0.9, String( ratios[ 0 ] ) );
		for ( const ratio of ratios ) assert.ok( Math.abs( ratio - ratios[ 0 ] ) < 1e-6 );

	}

} );

test( 'As in Blender, two fingers orbit, with Shift they pan, and with Ctrl they zoom', () => {

	for ( const mode of [ 'blender', 'basic' ] ) for ( const delta of [ { deltaX: 30, deltaY: 0 }, { deltaX: 0, deltaY: 30 }, { deltaX: 7, deltaY: - 9 } ] ) {

		const view = gliding( mode );
		const start = view.camera.position.clone(), distance = view.distance(), center = view.controls.center.clone();
		view.scroll( delta );
		view.settle();
		assert.ok( view.camera.position.distanceTo( start ) > .1 );
		assert.ok( Math.abs( view.distance() - distance ) < 1e-9 );
		assert.ok( view.controls.center.equals( center ) );
		view.scroll( { ...delta, shiftKey: true } );
		assert.ok( view.controls.center.distanceTo( center ) > .1 );
		assert.ok( Math.abs( view.distance() - distance ) < 1e-9 );
		view.scroll( { deltaX: 0, deltaY: 10, ctrlKey: true } );
		view.settle();
		assert.ok( view.distance() > distance );

	}

} );

test( 'A Safari pinch zooms once, as much as the same pinch elsewhere', () => {

	const view = gliding( 'blender' ), other = gliding( 'blender' );
	const start = view.distance();
	view.dispatch( view.canvas, 'gesturestart', { scale: 1 } );
	for ( const scale of [ 1.05, 1.1, 1.2 ] ) {

		view.dispatch( view.canvas, 'gesturechange', { scale } );
		view.scroll( { deltaY: - 5, ctrlKey: true } );

	}
	view.dispatch( view.canvas, 'gestureend', { scale: 1.2 } );
	view.settle();
	for ( let i = 0; i < 4; i ++ ) other.scroll( { deltaY: - 100 * Math.log( 1.2 ) / 4, ctrlKey: true } );
	other.settle();
	assert.ok( view.distance() < start );
	assert.ok( Math.abs( view.distance() - other.distance() ) < 1e-9 );

} );

test( 'Trackpads and mouse wheels are told apart, also with page zoom, unless the setting names one', () => {

	let now = performance.now() - 1e6; // in the past, so nothing is left for the tests after it
	const is = ( deltaY, wheelDeltaY, more ) => isTrackpadWheel( { deltaX: 0, wheelDeltaX: 0, deltaMode: 0, deltaY, wheelDeltaY, ...more }, now += 16 );
	const saved = globalThis.devicePixelRatio;
	try {

		for ( const screen of [ 1, 2 ] ) for ( const zoom of [ 1, Math.fround( 1.1 ), .9, 1.25, 1.5, 2 ] ) {

			globalThis.devicePixelRatio = screen * zoom;
			now += 5000;
			for ( const pixels of [ 1, 3, 17, 40, 121 ] ) assert.equal( is( pixels / zoom, - 3 * pixels ), true, `swipe ${ pixels } at ${ zoom }` );
			now += 5000;
			// A Mac mouse, then whole notches, which keep the device seen last.
			for ( const [ delta, wheel ] of [ [ 4.000244140625, 12 ], [ 12.0001220703125, 36 ], [ 20, 60 ], [ 40, 120 ] ] ) assert.equal( is( delta / zoom, - wheel ), false, `Mac wheel ${ delta } at ${ zoom }` );
			assert.equal( is( 100 / zoom, - 120 ), false );
			assert.equal( is( 12.5 / zoom, - 15 ), false );

		}
		globalThis.devicePixelRatio = 1;
		assert.equal( is( 3, - 120, { deltaMode: 1 } ), false );
		setScrollInput( () => 'trackpad' );
		assert.equal( is( 100, - 120 ), true );
		setScrollInput( () => 'mouse' );
		assert.equal( is( 5, - 15 ), false );

	} finally {

		setScrollInput( () => 'auto' );
		if ( saved === undefined ) delete globalThis.devicePixelRatio; else globalThis.devicePixelRatio = saved;

	}

} );

test( 'Zoom glides on after the last event, always slowing, and scales with the zoom speed', () => {

	const zoomed = rate => {

		const view = gliding( 'blender' );
		view.controls.zoomRate = () => rate;
		const start = view.distance();
		view.scroll( { deltaY: - 20, ctrlKey: true } );
		const steps = [];
		for ( let last = start; view.frame(); last = view.distance() ) steps.push( last / view.distance() );
		assert.ok( steps.length > 8 && steps.length < 60, String( steps.length ) );
		steps.slice( 0, - 1 ).reduce( ( a, b ) => { assert.ok( b < a && b > 1 ); return b; } );
		return Math.log( start / view.distance() );

	};
	assert.ok( Math.abs( zoomed( 2 ) - 2 * zoomed( 1 ) ) < 1e-6 );

} );

test( 'Orbit, pan, a press, or a pinch the other way ends the glide at once', () => {

	const interrupt = {
		swipe: view => view.scroll( { deltaX: 5, deltaY: 0 } ),
		pan: view => view.scroll( { deltaX: 5, deltaY: 0, shiftKey: true } ),
		press: view => view.dispatch( view.canvas, 'pointerdown', { pointerId: 1, pointerType: 'mouse', button: 1, clientX: 0, clientY: 0 } ),
		camera: view => view.camera.position.set( 1, 2, 3 ),
		disabled: view => { view.controls.enabled = false; }
	};
	for ( const [ name, act ] of Object.entries( interrupt ) ) {

		const view = gliding( 'blender' );
		view.scroll( { deltaY: - 20, ctrlKey: true } );
		view.frame();
		act( view );
		const distance = view.distance();
		view.settle();
		assert.ok( Math.abs( view.distance() - distance ) < 1e-9, name );

	}
	const view = gliding( 'blender' );
	view.scroll( { deltaY: - 25, ctrlKey: true } );
	view.frame();
	const distance = view.distance();
	view.scroll( { deltaY: 1, ctrlKey: true } );
	view.frame();
	assert.ok( view.distance() > distance );

} );

test( 'A mouse wheel notch zooms by a tenth whatever size it reports', () => {

	for ( const event of [ { deltaY: 100, wheelDeltaY: - 120 }, { deltaY: 4.000244140625, wheelDeltaY: - 12 }, { deltaY: 3, deltaMode: 1, wheelDeltaY: undefined } ] ) {

		const view = gliding( 'blender' );
		const start = view.distance();
		view.scroll( event );
		view.settle();
		assert.ok( Math.abs( view.distance() / start - 1.1 ) < 1e-6 );

	}

} );
