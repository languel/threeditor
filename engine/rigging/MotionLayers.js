import { boneFromLocal } from '../animation/BoneChannels.js';
import { multiplyQuaternions } from '../animation/StripBlend.js';
import { clipTracks, putKey, slerpArrays, targetId, valueAt } from '../animation/TimelineData.js';
import { activeStrips } from '../animation/TimelineStrips.js';
import { armatureBones } from './Armature.js';

const neutral = { quaternion: [ 0, 0, 0, 1 ], location: [ 0, 0, 0 ] };

function holds( rig, uuid ) {

	for ( let object = rig; object; object = object.parent ) if ( object.uuid === uuid ) return true;
	return false;

}

/** Whether a strip moves this rig, by playing captured motion on it or through keys on its bones. */
export function movesRig( data, clip, rig ) {

	if ( clip.target ) return clip.target === rig.uuid;
	if ( clip.animation ) return holds( rig, clip.animation.object );
	return clipTracks( data, clip ).some( ( { target } ) => target.kind === 'bone' && target.object === rig.uuid );

}

/** The motion a rig is performing at a time: its topmost strip that replaces what is below. */
export function motionStripAt( data, rig, time ) {

	return activeStrips( data, time ).filter( ( { clip, held } ) => ! held && ! clip.corrects && ( clip.blend ?? 'replace' ) === 'replace' && movesRig( data, clip, rig ) ).at( - 1 )?.clip;

}

const adjust = ( property, value, change, weight ) => property === 'quaternion' ?
	multiplyQuaternions( value, slerpArrays( neutral.quaternion, change, weight ) ) : value.map( ( item, i ) => item + change[ i ] * weight );

/**
 * Lay a pose change over captured motion without touching the motion.
 *
 * `changes` is `Map( bone => { before, after } )`, each a local `{ position, quaternion }`, as the rig
 * showed and should show at `time`. The change eases in and out over `reach` seconds on either side, or
 * covers the whole strip when `reach` is Infinity. Repeated corrections add up on one strip.
 * Edits `doc` and returns the correction strip.
 */
export function correctMotion( doc, rig, source, time, changes, { reach = .5, id } = {} ) {

	let strip = doc.clips.find( clip => clip.corrects === source.id && ! clip.mute && time >= clip.start && time <= clip.start + clip.duration );
	if ( ! strip ) {

		strip = { id, name: source.name + ' corrections', corrects: source.id, start: source.start, duration: source.duration, layer: ( source.layer ?? 0 ) + 1, blend: 'combine', tracks: [] };
		if ( source.extrapolate ) strip.extrapolate = source.extrapolate;
		doc.clips.push( strip );

	}
	const at = time - strip.start;
	const first = Math.max( 0, at - reach ), last = Math.min( strip.duration, at + reach );
	const weight = moment => {

		if ( reach === Infinity ) return 1;
		const near = Math.max( 0, 1 - Math.abs( moment - at ) / reach );
		return near * near * ( 3 - 2 * near );

	};
	for ( const [ bone, { before, after } ] of changes ) for ( const property of [ 'quaternion', 'location' ] ) {

		let change;
		if ( property === 'quaternion' ) {

			change = before.quaternion.clone().invert().multiply( after.quaternion ).normalize().toArray();
			if ( Math.abs( change[ 3 ] ) > 1 - 1e-12 ) continue;

		} else {

			if ( before.position.distanceTo( after.position ) < 1e-7 ) continue;
			change = boneFromLocal( bone, property, after.position.clone().sub( before.position ).toArray(), true );

		}
		const target = { kind: 'bone', object: rig.uuid, bone: bone.name, boneId: bone.uuid, property }, key = targetId( target );
		let track = strip.tracks.find( track => targetId( track.target ) === key );
		if ( ! track ) strip.tracks.push( track = { target, keys: [] } );
		const old = track.keys.map( item => ( { ...item } ) );
		const moments = new Set( [ ...( reach === Infinity ? [] : [ first, last ] ), at, ...old.map( item => item.time ).filter( moment => moment > first && moment < last ) ] );
		for ( const moment of moments ) {

			const value = valueAt( old, moment, property === 'quaternion' ) ?? neutral[ property ];
			putKey( track, moment, adjust( property, value, change, weight( moment ) ), 'ease' );

		}

	}
	return strip;

}

/**
 * Record what a rig does over a stretch of the timeline, corrections included, as one AnimationClip.
 * `runtime` is a TimelineRuntime that nothing else is using. The rig is left as it was.
 */
export function recordMotion( THREE, runtime, data, rig, { start, duration, fps = data.fps || 30, name = 'Motion' } ) {

	const own = { ...data, clips: data.clips.filter( clip => movesRig( data, clip, rig ) ), drivers: [] };
	const times = [];
	for ( let i = 0; i / fps < duration - 1e-4; i ++ ) times.push( i / fps );
	times.push( duration );
	const bones = armatureBones( rig ), properties = [ [ 'position', 3 ], [ 'quaternion', 4 ], [ 'scale', 3 ] ];
	const values = bones.map( () => properties.map( () => [] ) );
	const before = bones.map( bone => properties.map( ( [ property ] ) => bone[ property ].clone() ) );
	try {

		for ( const time of times ) {

			// The end of a strip belongs to it, but a rounding error past it does not.
			runtime.apply( own, start + Math.min( time, duration - 1e-6 ) );
			bones.forEach( ( bone, i ) => properties.forEach( ( [ property, size ], j ) => {

				const list = values[ i ][ j ], next = bone[ property ].toArray();
				if ( property === 'quaternion' && list.length && next.reduce( ( sum, item, k ) => sum + item * list[ list.length - size + k ], 0 ) < 0 ) next.forEach( ( item, k ) => { next[ k ] = - item; } );
				list.push( ...next );

			} ) );

		}

	} finally {

		runtime.clear();
		bones.forEach( ( bone, i ) => properties.forEach( ( [ property ], j ) => bone[ property ].copy( before[ i ][ j ] ) ) );

	}
	const tracks = [];
	bones.forEach( ( bone, i ) => properties.forEach( ( [ property, size ], j ) => {

		const list = values[ i ][ j ], still = list.every( ( item, k ) => Math.abs( item - list[ k % size ] ) < 1e-7 );
		// Rotations are always kept, so the clip gives the same pose on its own.
		if ( still && property !== 'quaternion' && list.slice( 0, size ).every( ( item, k ) => Math.abs( item - before[ i ][ j ].getComponent( k ) ) < 1e-7 ) ) return;
		const Track = property === 'quaternion' ? THREE.QuaternionKeyframeTrack : THREE.VectorKeyframeTrack;
		tracks.push( new Track( bone.uuid + '.' + property, still ? [ 0 ] : times, still ? list.slice( 0, size ) : list ) );

	} ) );
	return new THREE.AnimationClip( name, duration, tracks );

}
