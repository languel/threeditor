import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { FACE_SHAPES, buildCharacter, faceRoutes, fileURL, normals, openNpz, parseNpy } from '../addons/gnm-character.js';
import { StreamRouter, armatureFromSkeleton, humanoidParts } from '../engine/index.js';

// The fixtures are made-up shapes in GNM's file format, not GNM data. Google's own gnm.shape code
// posed them, and expected.json holds its vertices. See fixtures/gnm/make.py.
const fixture = name => readFile( new URL( `fixtures/gnm/${ name }`, import.meta.url ) );
const open = async ( ...names ) => Promise.all( names.map( async name => openNpz( await fixture( name + '.npz' ) ) ) );
const expected = JSON.parse( await fixture( 'expected.json' ) );
const smile = { jawOpen: .8, mouthSmileLeft: .6, mouthFunnel: .5 };

function pose( character, { rotations, translation }, shapes ) {

	const bones = character.meshes[ 0 ].skeleton.bones;
	bones.forEach( ( bone, j ) => {

		const turn = new THREE.Vector3().fromArray( rotations, j * 3 ), angle = turn.length();
		bone.quaternion.setFromAxisAngle( turn.divideScalar( angle ), angle );

	} );
	bones[ 0 ].position.add( new THREE.Vector3().fromArray( translation ) );
	for ( const [ shape, value ] of Object.entries( shapes ) ) character.face.morphTargetInfluences[ character.face.morphTargetDictionary[ shape ] ] = value;
	character.root.updateMatrixWorld( true );

}

// Farthest that any rendered vertex is from Google's vertices, and that any of Google's is from a rendered one.
function distance( character, vertices ) {

	const reference = Array.from( { length: vertices.length / 3 }, ( _, i ) => new THREE.Vector3().fromArray( vertices, i * 3 ) );
	const nearest = reference.map( () => Infinity );
	let farthest = 0;
	const point = new THREE.Vector3();
	for ( const mesh of character.meshes ) for ( let i = 0; i < mesh.geometry.getAttribute( 'position' ).count; i ++ ) {

		mesh.getVertexPosition( i, point );
		let best = Infinity;
		reference.forEach( ( at, r ) => { const d = at.distanceTo( point ); best = Math.min( best, d ); nearest[ r ] = Math.min( nearest[ r ], d ); } );
		farthest = Math.max( farthest, best );

	}
	return Math.max( farthest, ...nearest );

}

test( 'every shape MediaPipe reports has a GNM source, and no source is used twice', () => {

	assert.equal( Object.keys( FACE_SHAPES ).length, 51 );
	const used = Object.values( FACE_SHAPES ).flat();
	assert.equal( new Set( used ).size, used.length );
	assert.deepEqual( FACE_SHAPES.eyeLookInLeft, [ 'eyes_look_right_l' ] );

} );

test( 'model files come from the folder of their release', () => {

	// As GNM's own downloader builds it: repository, then version, then file.
	assert.equal( fileURL( 'gnm_body.npz' ), 'https://huggingface.co/google/gnm-v4/resolve/main/v4_0/gnm_body.npz' );

} );

test( 'NumPy arrays keep their type and shape', () => {

	const npy = ( descr, shape, bytes, columns = 'False' ) => {

		const header = `{'descr': '${ descr }', 'fortran_order': ${ columns }, 'shape': ${ shape }, }\n`;
		return new Uint8Array( [ 0x93, ...Buffer.from( 'NUMPY' ), 1, 0, header.length, 0, ...Buffer.from( header ), ...bytes ] );

	};
	assert.deepEqual( [ ...parseNpy( npy( '<f2', '(2,)', [ 0, 0x3c, 0, 0xc1 ] ) ).data ], [ 1, - 2.5 ] );
	assert.deepEqual( [ ...parseNpy( npy( '<i8', '(1,)', [ 255, 255, 255, 255, 255, 255, 255, 255 ] ) ).data ], [ - 1 ] );
	assert.deepEqual( [ ...parseNpy( npy( '<i2', '(1, 2)', [ 1, 0, 254, 255 ] ) ).data ], [ 1, - 2 ] );
	assert.deepEqual( [ ...parseNpy( npy( '|u1', '(2, 3)', [ 1, 4, 2, 5, 3, 6 ], 'True' ) ).data ], [ 1, 2, 3, 4, 5, 6 ] );
	assert.deepEqual( parseNpy( npy( '<U2', '()', [ 52, 0, 0, 0, 0, 0, 0, 0 ] ) ).data, [ '4' ] );
	assert.throws( () => parseNpy( npy( '<f4', '(9,)', [ 0 ] ) ), /cut short/ );

} );

for ( const [ key, files ] of [ [ 'head', [ 'openxr_head' ] ], [ 'body', [ 'body', 'head', 'openxr_head' ] ] ] ) {

	test( `a ${ key } matches GNM's own evaluator at rest and posed`, async () => {

		const character = await buildCharacter( THREE, await open( ...files ), { identity: expected[ key ].identity } );
		assert.equal( character.report.shapes, 51 );
		assert.equal( character.meshes.length, key === 'body' ? 2 : 1 );
		character.root.updateMatrixWorld( true );
		assert.ok( distance( character, expected[ key ].rest ) < 2e-6 );
		pose( character, expected[ key ], smile );
		assert.ok( distance( character, expected[ key ].posed ) < 6e-5, 'within the 0.03 mm steps shapes are stored in' );

	} );

}

test( 'gaze shapes turn the eyeball about its joint', async () => {

	const { face, root } = await buildCharacter( THREE, await open( 'openxr_head' ) );
	root.updateMatrixWorld( true );
	const eye = face.skeleton.bones.find( bone => bone.name === 'left_eye' ).getWorldPosition( new THREE.Vector3() );
	const position = face.geometry.getAttribute( 'position' ), point = new THREE.Vector3();
	let front = - 1, z = - Infinity;
	for ( let i = 0; i < position.count; i ++ ) if ( position.getX( i ) > .015 && point.fromBufferAttribute( position, i ).distanceTo( eye ) < .0125 && point.z > z ) { front = i; z = point.z; }
	const look = shape => {

		face.morphTargetInfluences.fill( 0 );
		face.morphTargetInfluences[ face.morphTargetDictionary[ shape ] ] = 1;
		return face.getVertexPosition( front, new THREE.Vector3() ).sub( point.fromBufferAttribute( position, front ) );

	};
	assert.ok( look( 'eyeLookInLeft' ).x < - .003, 'in is toward the nose' );
	assert.ok( look( 'eyeLookOutLeft' ).x > .003 );
	assert.ok( look( 'eyeLookUpLeft' ).y > .002 );
	assert.ok( look( 'eyeLookDownLeft' ).y < - .003 );
	assert.equal( look( 'eyeLookInRight' ).length(), 0 );

} );

test( 'the same seed makes the same person', async () => {

	const files = await open( 'openxr_head' );
	const build = async ( seed, amount ) => [ ...( await buildCharacter( THREE, files, { identity: { seed, amount } } ) ).face.geometry.getAttribute( 'position' ).array ];
	assert.deepEqual( await build( 3, .6 ), await build( 3, .6 ) );
	assert.notDeepEqual( await build( 3, .6 ), await build( 4, .6 ) );
	assert.deepEqual( await build( 3, 0 ), await build( 4, 0 ) );
	const sample = normals( 1, 4000 );
	assert.ok( Math.abs( sample.reduce( ( a, b ) => a + b ) / 4000 ) < .06 );
	assert.ok( Math.abs( sample.reduce( ( a, b ) => a + b * b, 0 ) / 4000 - 1 ) < .08 );

} );

test( 'a character survives saving, becomes an armature and follows the face tracker', async () => {

	const made = await buildCharacter( THREE, await open( 'body', 'head', 'openxr_head' ) );
	const scene = new THREE.Scene();
	scene.add( new THREE.ObjectLoader().parse( JSON.parse( JSON.stringify( made.root.toJSON() ) ) ) );
	const root = scene.children[ 0 ];
	const { rig, bones } = armatureFromSkeleton( THREE, root );
	assert.equal( rig, root );
	assert.equal( bones.length, 8 );
	const face = scene.getObjectByProperty( 'uuid', made.face.uuid );
	assert.equal( face.geometry.morphAttributes.position[ 0 ].normalized, true );
	scene.updateMatrixWorld( true );
	scene.userData.streamRoutes = faceRoutes( THREE, face );
	const router = new StreamRouter();
	router.publish( 'vision.face.blendshape.jawOpen', .7 );
	router.tick( scene );
	assert.equal( face.morphTargetInfluences[ face.morphTargetDictionary.jawOpen ], .7 );

} );

test( 'retargeting recognizes the joint names of GNM Body', () => {

	const root = new THREE.Group(), made = {};
	const add = ( name, parent, x, y, z = 0 ) => {

		made[ name ] = Object.assign( new THREE.Bone(), { name } );
		made[ name ].position.set( x, y, z );
		( made[ parent ] ?? root ).add( made[ name ] );

	};
	add( 'hips', null, 0, .95 );
	add( 'spine_1', 'hips', 0, .1 ); add( 'spine_2', 'spine_1', 0, .12 ); add( 'spine_3', 'spine_2', 0, .12 );
	add( 'neck', 'spine_3', 0, .16 ); add( 'head', 'neck', 0, .1 );
	add( 'left_eye', 'head', .03, .07, .08 ); add( 'right_eye', 'head', - .03, .07, .08 );
	for ( const [ side, s ] of [ [ 'left', 1 ], [ 'right', - 1 ] ] ) {

		add( side + '_shoulder', 'spine_3', s * .03, .1 ); add( side + '_arm', side + '_shoulder', s * .14, 0 );
		add( side + '_elbow', side + '_arm', s * .2, - .2 ); add( side + '_hand', side + '_elbow', s * .18, - .18 );
		for ( const [ i, digit ] of [ 'thumb', 'index', 'middle', 'ring', 'pinky' ].entries() ) for ( let n = 1; n < 5; n ++ ) add( `${ side }_hand_${ digit }_${ n }`, n > 1 ? `${ side }_hand_${ digit }_${ n - 1 }` : side + '_hand', s * .03, - .03, n > 1 ? 0 : .02 * ( 2 - i ) );
		add( side + '_leg', 'hips', s * .09, - .05 ); add( side + '_knee', side + '_leg', 0, - .42 );
		add( side + '_foot', side + '_knee', 0, - .42 ); add( side + '_toe_base', side + '_foot', 0, - .05, .13 );

	}
	const { rig, bones } = armatureFromSkeleton( THREE, root );
	assert.equal( bones.length, 64 );
	const parts = humanoidParts( rig ), name = bone => bone?.name;
	assert.equal( name( parts.hips ), 'hips' );
	assert.equal( name( parts.head ), 'head' );
	assert.deepEqual( parts.spine.map( name ), [ 'spine_1', 'spine_2', 'spine_3' ] );
	for ( const [ side, part ] of [ [ 'left', parts.l ], [ 'right', parts.r ] ] ) {

		assert.deepEqual( Object.values( part ).filter( value => value?.isBone ).map( name ).sort(), [ 'arm', 'elbow', 'foot', 'hand', 'knee', 'leg', 'shoulder', 'toe_base' ].map( joint => `${ side }_${ joint }` ) );
		assert.equal( Object.keys( part.fingers ).length, 5 );

	}

} );

test( 'missing or mismatched files are explained', async () => {

	await assert.rejects( async () => buildCharacter( THREE, await open( 'head' ) ), /gnm_openxr_head/ );
	await assert.rejects( async () => buildCharacter( THREE, await open( 'body', 'openxr_head' ) ), /gnm_head/ );
	await assert.rejects( () => openNpz( new Uint8Array( 100 ) ), /not an .npz/ );

} );
