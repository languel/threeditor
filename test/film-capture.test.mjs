import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import * as THREE from 'three';
import { CaptureSession, Engine, FigureCapture } from '../engine/index.js';
import { filmTime, trackableFilms } from '../engine/capture/Films.js';
import { body, landmarks as bodyLandmarks } from '../tools/capture-sources/body-points.mjs';
import { facePoints, pose as expression } from '../tools/capture-sources/face-points.mjs';

const example = JSON.parse( await readFile( new URL( '../editor/examples/capture/film-figure.app.json', import.meta.url ) ) );
const close = ( a, b, tolerance, message ) => assert.ok( Math.abs( a - b ) < tolerance, `${ message }: ${ a } is not ${ b }` );

function stage() {

	const scene = new THREE.ObjectLoader().parse( structuredClone( example.scene ) ), engine = new Engine( { input: false } );
	engine.setScene( scene );
	const settings = scene.userData.capture;
	const driver = new FigureCapture( { streams: engine.streams, scene, settings } );
	driver.mirror = false;
	driver.film = true;
	driver.reset();
	return { scene, engine, driver, head: scene.getObjectByProperty( 'uuid', settings.head ), rig: scene.getObjectByProperty( 'uuid', settings.rig ) };

}

function see( { streams }, { shapes, turn = new THREE.Euler(), aside = 0 } = {} ) {

	const { world, image, video } = bodyLandmarks( body( {} ) );
	streams.publish( 'vision.pose.world', world );
	streams.publish( 'vision.pose.landmarks', image.map( point => ( { ...point, x: point.x + aside } ) ) );
	streams.publish( 'vision.video', video );
	if ( ! shapes ) return streams.clear( 'vision.face.' );
	const points = Array.from( { length: 478 }, () => ( { x: .5, y: .5, z: 0 } ) ), shrink = .1 * video.height / video.width;
	for ( const { landmark, place } of expression( shapes ) ) {

		const p = new THREE.Vector3( ...place ).applyEuler( turn );
		points[ landmark ] = { x: .5 + p.x * shrink, y: .5 - p.y * .1, z: - p.z * shrink };

	}
	streams.publish( 'vision.face.landmarks', points );

}
const settle = driver => { for ( let i = 0; i < 90; i ++ ) driver.update( 1 / 30 ); };

test( 'a performer on film turns the head and moves the drawn face without calibrating', () => {

	const { engine, driver, head } = stage(), turn = new THREE.Euler( .1, .5, 0 );
	see( engine, { shapes: { jaw: 1 }, turn } );
	settle( driver );
	const lip = facePoints.find( point => point.name === 'lipInLow' ).place;
	close( head.getObjectByName( 'lipInLow' ).position.y, lip[ 1 ] - .34, .01, 'the open mouth' );
	head.updateWorldMatrix( true, false );
	const facing = new THREE.Vector3( 0, 0, 1 ).transformDirection( head.matrixWorld ), goal = new THREE.Vector3( 0, 0, 1 ).applyEuler( turn );
	assert.ok( facing.angleTo( goal ) < .03, 'the head faces as it does in the film' );

} );

test( 'the next film starts from a resting face', () => {

	const { engine, driver, head } = stage(), lip = head.getObjectByName( 'lipInLow' ).position;
	see( engine, { shapes: { jaw: 1 } } );
	settle( driver );
	see( engine );
	settle( driver );
	close( lip.y, - .535 - .34, .01, 'a hidden face holds its expression' );
	driver.reset();
	close( lip.y, - .535, 1e-3, 'at rest' );

} );

test( 'the figure stands where the performer is in the picture', () => {

	const { engine, driver } = stage();
	see( engine, { aside: .2 } );
	settle( driver );
	assert.ok( driver.travel.x > .2, 'to the right of the middle' );
	close( driver.travel.z, 0, .01, 'depth starts at the figure' );

} );

test( 'a take keeps the film it follows', () => {

	const { engine, driver } = stage(), session = new CaptureSession( engine, driver, { name: 'Figure' } );
	engine.use( session );
	engine.start();
	assert.equal( session.playing.film.url, example.scene.object.userData.capture.films.list[ 0 ].url, 'the sample' );
	session.about = { film: { url: 'https://example.org/film.webm' } };
	see( engine );
	session.record();
	assert.equal( session.playing, undefined );
	for ( let i = 0; i < 30; i ++ ) engine.update( 1 / 30 );
	const clip = session.stop();
	assert.equal( clip.film.url, 'https://example.org/film.webm' );
	assert.equal( session.playing.id, clip.id );
	engine.stop();

} );

test( 'the catalog offers films of people that can be tracked', () => {

	const record = { id: 'a', kind: 'video', status: 'published', title: 'A dance', duration: 20, demos: [ 'pose' ], media: 'items/a/media.mp4', proxy: 'items/a/proxy.webm', credit: 'Someone, 1900' };
	const films = trackableFilms( [
		record, { ...record, id: 'a/01', title: 'Turn', parent_title: 'A dance', proxy: undefined, media: 'items/a/clips/01.webm' },
		{ ...record, id: 'draft', status: 'draft' }, { ...record, id: 'long', duration: 900 }, { ...record, id: 'horse', demos: [ 'optical-flow' ] },
		{ ...record, id: 'gif', proxy: undefined, media: 'items/gif/original.gif' }, { ...record, id: 'still', kind: 'image' }
	], 'https://example.org/archive/catalog.json' );
	assert.deepEqual( films, [
		{ title: 'A dance', url: 'https://example.org/archive/items/a/proxy.webm', credit: 'Someone, 1900', page: 'https://example.org/archive/site/index.html#/a' },
		{ title: 'A dance: Turn', url: 'https://example.org/archive/items/a/clips/01.webm', credit: 'Someone, 1900', page: 'https://example.org/archive/site/index.html#/a/01' }
	] );
	assert.equal( filmTime( { start: 1 }, 3, 14, 38 ), 16 );
	assert.equal( filmTime( { start: 0 }, 99, 14, 38 ), 37.95 );

} );
