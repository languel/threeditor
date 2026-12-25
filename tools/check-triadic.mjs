// Dances the Triadic Ballet, the reel or a whole dance, without a picture and looks for what must not happen: a foot that slides, a leg
// longer than it is, a foot in the floor, an arm inside the costume, two dancers in the same place.
//
//   node --import ./tools/node/import-map.mjs tools/check-triadic.mjs [frames per second] [yellow | rose | black | one dance] [scene.json | yellow-1.json …] [from] [to]
//
// The rows, and pieces of a dance between two times of the film, can be checked at the same time, each in a process of its own.

import { ObjectLoader, Vector3 } from 'three';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { createBallet } from '../demos/triadic-ballet/lib/ballet.js';

const CELL = .02, v = new Vector3();
const cell = ( x, y, z ) => ( ( Math.floor( x / CELL ) + 2048 ) * 4096 + Math.floor( y / CELL ) + 2048 ) * 4096 + Math.floor( z / CELL ) + 2048;

// The surface of some meshes as a cloud of points in world space, close enough together that nothing passes through unseen.
function cloud( meshes, each ) {

	for ( const mesh of meshes ) {

		mesh.updateWorldMatrix( true, false );
		const seen = shown( mesh );
		const { array, count } = mesh.geometry.attributes.position, copies = mesh.isInstancedMesh ? mesh.count : 1;
		const stride = Math.max( 1, Math.floor( count * copies / 9000 ) );
		for ( let k = 0; k < copies; k ++ ) for ( let i = 0; i < count; i += stride ) {

			if ( seen && ! seen[ i ] ) continue;
			v.fromArray( array, i * 3 );
			if ( mesh.isSkinnedMesh ) mesh.applyBoneTransform( i, v );
			if ( mesh.isInstancedMesh ) v.applyMatrix4( matrixAt( mesh, k ) );
			each( v.applyMatrix4( mesh.matrixWorld ), i );

		}

	}

}
// What a costume hides of the dancer's body has points, but no surface.
const surfaces = new WeakMap();
function shown( mesh ) {

	const { geometry } = mesh;
	if ( ! mesh.isSkinnedMesh || ! geometry.index ) return null;
	if ( ! surfaces.has( geometry ) ) { const used = new Uint8Array( geometry.attributes.position.count ); for ( const i of geometry.index.array ) used[ i ] = 1; surfaces.set( geometry, used ); }
	return surfaces.get( geometry );

}
const matrices = new WeakMap();
function matrixAt( mesh, k ) {

	const own = matrices.get( mesh ) ?? mesh.matrix.clone();
	matrices.set( mesh, own );
	mesh.getMatrixAt( k, own );
	return own;

}

export async function check( { fps = 12.5, contacts = true, only = '', file = 'scene.json', from = 0, to = Infinity } = {} ) {

	const json = JSON.parse( await readFile( new URL( '../demos/triadic-ballet/' + file, import.meta.url ) ) );
	const scene = new ObjectLoader().parse( json.scene ), group = scene.getObjectByName( 'Ballet' ), ballet = createBallet( { scene, group } );
	const report = { frames: 0, slide: [], stretch: [], arm: [], near: [], touch: [], floor: [], broken: [] };
	const { sections } = group.userData, end = sections.at( - 1 ).start + sections.at( - 1 ).duration, feet = new Map();
	for ( let frame = 0; frame / fps < end - .01; frame ++ ) {

		const time = frame / fps, section = sections.findLast( one => time + 1e-4 >= one.start ), film = section.film ? + ( section.film[ 0 ] + time - section.start ).toFixed( 2 ) : null;
		if ( ! film || ! section.id.startsWith( only ) || film < from || film > to ) continue;
		ballet.update( time );
		report.frames ++;
		const on = [ ...ballet.performers.values() ].filter( ( { figure } ) => figure.visible );
		for ( const { figure, id } of on ) {

			const { joints: j, size, feet: f, state } = figure, legs = size.thigh + size.shin, say = ( list, value ) => report[ list ].push( { at: `${ section.id } ${ film }`, id, value: + value.toFixed( 4 ) } );
			for ( const key in j ) if ( ! Number.isFinite( j[ key ].position.x + j[ key ].position.y + j[ key ].position.z + j[ key ].quaternion.w ) ) say( 'broken', 0 );
			for ( const side of [ 'L', 'R' ] ) {

				const long = j[ side + 'hip' ].position.distanceTo( j[ side + 'ankle' ].position ) / legs;
				if ( long > 1.002 ) say( 'stretch', long );
				// The tip of a standing foot, in the room.
				figure.updateMatrixWorld( true );
				const tip = j[ side + 'toe' ].getWorldPosition( new Vector3() ), key = id + figure.uuid + side + section.id, last = feet.get( key ), still = f[ side ].air === 0 && f[ side ].free === 0;
				if ( still && last?.still && last.frame === frame - 1 && last.rise === state.rise && last.x === f[ side ].x && last.z === f[ side ].z && last.yaw === f[ side ].yaw ) { const way = Math.hypot( tip.x - last.tip.x, tip.z - last.tip.z ); if ( way > .004 ) say( 'slide', way ); }
				feet.set( key, { x: f[ side ].x, z: f[ side ].z, yaw: f[ side ].yaw, tip, still, frame, rise: state.rise } );
				const under = figure.position.y + ( f[ side ].floor ?? 0 ) - tip.y;
				// (A foot on its ball has its tip bent up by the body that wears it.)
				if ( under > .006 && ( figure.pointe || f[ side ].free > .5 ) ) say( 'floor', under );
				const deep = figure.colliders.length ? Math.max( ...figure.probes.map( ( [ a, b, at, radius ] ) => figure.inside( v.lerpVectors( j[ side + a ].position, j[ side + b ].position, at ), radius, new Vector3(), side ) ) ) : 0;
				if ( deep > .006 ) say( 'arm', deep );

			}

		}
		if ( ! contacts || on.length < 1 ) continue;
		scene.updateMatrixWorld( true );
		// Dancers against each other.
		const own = new Map();
		for ( const { figure, id } of on ) {

			const meshes = [], cells = new Set();
			figure.traverseVisible( part => { if ( part.isMesh ) meshes.push( part ); } );
			let hits = 0;
			if ( on.length > 1 ) cloud( meshes, p => { const c = cell( p.x, p.y, p.z ); if ( own.has( c ) && own.get( c ) !== figure ) hits ++; cells.add( c ); } );
			for ( const c of cells ) own.set( c, figure );
			if ( hits ) report.touch.push( { at: `${ section.id } ${ film }`, id, value: hits } );
			// Hands and what they hold against the dancer's own trunk, legs and head.
			const arms = { L: [], R: [] }, rest = [];
			for ( const mesh of meshes ) {

				let up = mesh, side = null;
				while ( up && up !== figure ) { const m = /^([LR])(elbow|wrist|fingers)$/.exec( up.name ); if ( m ) side = m[ 1 ]; up = up.parent; }
				if ( side ) arms[ side ].push( mesh ); else if ( ! ( mesh.joints && /shoulder/.test( mesh.joints.join() ) ) ) rest.push( mesh );

			}
			const body = new Set(), left = new Set();
			// One mesh is the whole body: its points know which limb they belong to.
			const limb = mesh => mesh.userData.limb;
			for ( const mesh of rest ) cloud( [ mesh ], ( p, i ) => { if ( ! limb( mesh )?.[ i ] ) body.add( cell( p.x, p.y, p.z ) ); } );
			for ( const side of [ 'L', 'R' ] ) {

				let into = 0, other = 0;
				const own_ = [ ...arms[ side ], ...rest.filter( limb ) ], number = side === 'L' ? 1 : 2;
				for ( const mesh of own_ ) cloud( [ mesh ], ( p, i ) => { if ( limb( mesh ) && limb( mesh )[ i ] !== number ) return; const c = cell( p.x, p.y, p.z ); if ( body.has( c ) ) into ++; if ( side === 'L' ) left.add( c ); else if ( left.has( c ) ) other ++; } );
				if ( into ) report.near.push( { at: `${ section.id } ${ film }`, id: id + ' ' + side, value: into } );
				if ( other ) report.near.push( { at: `${ section.id } ${ film }`, id: id + ' hands', value: other } );

			}

		}

	}
	ballet.dispose();
	return report;

}

if ( import.meta.url === pathToFileURL( process.argv[ 1 ] ).href ) {

	const { frames, ...lists } = await check( { fps: Number( process.argv[ 2 ] ?? 12.5 ), only: process.argv[ 3 ], file: process.argv[ 4 ], from: Number( process.argv[ 5 ] ?? 0 ), to: Number( process.argv[ 6 ] ?? Infinity ) } );
	console.log( `${ frames } frames` );
	for ( const [ name, list ] of Object.entries( lists ) ) {

		// Neighbouring frames of the same thing in one line.
		const runs = [];
		for ( const { at, id, value } of list ) { const last = runs.findLast( one => one.id === id && one.at.split( ' ' )[ 0 ] === at.split( ' ' )[ 0 ] ); if ( last && Number( at.split( ' ' )[ 1 ] ) - Number( last.to ) < .3 ) { last.to = at.split( ' ' )[ 1 ]; last.most = Math.max( last.most, value ); } else runs.push( { id, at, to: at.split( ' ' )[ 1 ], most: value } ); }
		console.log( `${ name }: ${ list.length }` );
		for ( const run of runs.slice( 0, 40 ) ) console.log( `   ${ run.id }  ${ run.at } – ${ run.to }  most ${ run.most }` );

	}

}
