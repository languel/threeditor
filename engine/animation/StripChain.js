import { Matrix4, Quaternion, Vector3 } from 'three';
import { clipTracks, targetId } from './TimelineData.js';
import { findStrip } from './TimelineEdit.js';
import { travelingBone } from './MotionTrace.js';
import { floorFrame, solveMove } from './StripMove.js';

// The rig or object a strip performs on.
export function stripPerformer( doc, clip ) {

	return clip.target || clip.animation?.object || clipTracks( doc, clip )[ 0 ]?.target.object;

}

// Where a performer is and which way it faces on the floor at a scene time,
// from one strip alone. node is the bone that travels.
function floorPose( doc, clip, time, runtime, root, node ) {

	const alone = { ...clip, influence: 1, fadeIn: 0, fadeOut: 0, layer: 0, mute: false };
	const values = runtime.collect( { fps: doc.fps, actions: doc.actions, clips: [ alone ] }, time );
	const read = ( object, property ) => {

		const id = targetId( { kind: 'object', object: object.uuid, property } );
		return values.get( id )?.samples.at( - 1 )?.value ?? runtime.bound.get( id )?.base ?? object[ property ].toArray();

	};
	const matrix = floorFrame( root, node === root ).invert(), chain = [];
	for ( let object = node; object && object !== root; object = object.parent ) chain.unshift( object );
	for ( const object of node === root ? [ root ] : chain ) matrix.multiply( new Matrix4().compose( new Vector3( ...read( object, 'position' ) ), new Quaternion( ...read( object, 'quaternion' ) ), new Vector3( ...read( object, 'scale' ) ) ) );
	const position = new Vector3(), quaternion = new Quaternion();
	matrix.decompose( position, quaternion, new Vector3() );
	return { position, quaternion };

}

// The bone that carries a strip's performer across the floor.
function traveler( doc, clip, runtime, root ) {

	const values = runtime.collect( { fps: doc.fps, actions: doc.actions, clips: [ { ...clip, influence: 1, fadeIn: 0, fadeOut: 0, move: undefined, mute: false } ] }, clip.start );
	return travelingBone( root, object => values.has( targetId( { kind: 'object', object: object.uuid, property: 'position' } ) ) );

}

const overlaps = ( clip, start, duration ) => clip.start < start + duration && clip.start + clip.duration > start;

// Play strips one after another. Strips for the same performer overlap by
// overlap seconds and cross-fade, and each is moved and turned on the floor to
// carry on from where the one before it is. Other performers chain on their own.
export function chainStrips( doc, ids, runtime, { overlap = .5, align = true } = {} ) {

	const performers = new Map();
	// Corrections go along with their phrase, and planted feet no longer fit once phrases move.
	const phrases = ids.map( id => findStrip( doc, id ) ).filter( clip => ! clip.plants && ! clip.corrects );
	const before = new Map( phrases.map( clip => [ clip.id, clip.start ] ) ), figures = new Set( phrases.map( clip => stripPerformer( doc, clip ) ) );
	for ( const clip of phrases.sort( ( a, b ) => a.start - b.start ) ) {

		const id = stripPerformer( doc, clip );
		performers.set( id, [ ...( performers.get( id ) ?? [] ), clip ] );

	}
	const chained = [];
	for ( const [ id, clips ] of performers ) for ( let i = 1; i < clips.length; i ++ ) {

		const before = clips[ i - 1 ], clip = clips[ i ];
		if ( [ before, clip ].some( item => ( item.blend ?? 'replace' ) !== 'replace' ) ) throw new Error( 'Chained strips must use replace blending.' );
		const shared = Math.max( 0, Math.min( overlap, before.duration / 2, clip.duration / 2 ) );
		clip.start = before.start + before.duration - shared;
		clip.layer = before.layer ?? 0;
		delete before.fadeOut;
		if ( shared ) clip.fadeIn = shared;
		else delete clip.fadeIn;
		// Of strips on one track, the later one in the list shows on top.
		doc.clips.splice( doc.clips.indexOf( clip ), 1 );
		doc.clips.splice( doc.clips.indexOf( before ) + 1, 0, clip );
		const root = runtime.context.object( id );
		if ( align && root ) {

			delete clip.move;
			// Meet in the middle of the blend, where both weigh the same.
			const time = clip.start + shared / 2, last = shared ? time : time - 1e-6, node = traveler( doc, clip, runtime, root );
			const move = solveMove( floorPose( doc, clip, time, runtime, root, node ), floorPose( doc, before, last, runtime, root, node ) );
			if ( Math.hypot( move.x, move.z ) > 1e-6 || Math.abs( move.turn ) > 1e-4 ) clip.move = move;

		}
		chained.push( clip );

	}
	for ( const clip of doc.clips ) if ( before.has( clip.corrects ) ) clip.start += findStrip( doc, clip.corrects ).start - before.get( clip.corrects );
	if ( chained.length ) doc.clips = doc.clips.filter( clip => ! ( clip.plants && figures.has( clip.plants ) && phrases.some( phrase => overlaps( clip, before.get( phrase.id ), phrase.duration ) ) ) );
	return chained;

}
