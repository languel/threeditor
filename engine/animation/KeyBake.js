import { PropertyBinding } from 'three';
import { boneFromLocal } from './BoneChannels.js';
import { mixTimelineValues, slerpArrays } from './TimelineData.js';
import { findStrip } from './TimelineEdit.js';

const round = value => Math.round( value * 1e6 ) / 1e6;

function difference( a, b, quaternion ) {

	if ( ! quaternion ) return Math.hypot( ...a.map( ( value, i ) => value - b[ i ] ) );
	// The angle between two rotations. acos of the dot product loses small angles.
	const sign = a.reduce( ( sum, value, i ) => sum + value * b[ i ], 0 ) < 0 ? - 1 : 1;
	return 4 * Math.asin( Math.min( 1, Math.hypot( ...a.map( ( value, i ) => value - sign * b[ i ] ) ) / 2 ) );

}

// The samples to keep so that straight lines (or slerps) between them stay
// within tolerance of every sample (Ramer-Douglas-Peucker).
export function reduceSamples( times, values, tolerance, quaternion = false ) {

	const last = times.length - 1;
	if ( values.every( value => difference( value, values[ 0 ], quaternion ) <= tolerance ) ) return [ 0 ];
	const keep = new Set( [ 0, last ] ), stack = [ [ 0, last ] ];
	while ( stack.length ) {

		const [ from, to ] = stack.pop();
		let worst = tolerance, split = - 1;
		for ( let i = from + 1; i < to; i ++ ) {

			const u = ( times[ i ] - times[ from ] ) / ( times[ to ] - times[ from ] );
			const between = quaternion ? slerpArrays( values[ from ], values[ to ], u ) : mixTimelineValues( values[ from ], values[ to ], u );
			const off = difference( values[ i ], between, quaternion );
			if ( off > worst ) [ worst, split ] = [ off, i ];

		}
		if ( split < 0 ) continue;
		keep.add( split );
		stack.push( [ from, split ], [ split, to ] );

	}
	return [ ...keep ].sort( ( a, b ) => a - b );

}

// Turn a captured AnimationClip into keyed tracks. Bones become rest-relative
// bone channels on source, the object that owns the clip. angle (degrees) and
// distance (a share of how far the channel moves) bound the error per channel;
// 0 for both keeps every sample. skipped lists what has no keyed channel.
export function bakeAnimation( source, animation, { angle = .25, distance = .002 } = {} ) {

	const tracks = [], skipped = [];
	for ( const track of animation.tracks ) {

		const { nodeName, objectName, propertyName, propertyIndex } = PropertyBinding.parseTrackName( track.name );
		const node = PropertyBinding.findNode( source, nodeName );
		const size = track.getValueSize(), transform = objectName === undefined && propertyIndex === undefined && [ 'position', 'quaternion', 'scale' ].includes( propertyName );
		if ( ! node || ! transform ) {

			skipped.push( track.name );
			continue;

		}
		const quaternion = propertyName === 'quaternion', property = node.isBone && propertyName === 'position' ? 'location' : propertyName;
		const target = node.isBone ? { kind: 'bone', object: source.uuid, bone: node.name, boneId: node.uuid, property } : { kind: 'object', object: node.uuid, property };
		const values = Array.from( track.times, ( _, i ) => {

			const value = Array.from( track.values.subarray( i * size, ( i + 1 ) * size ) );
			return node.isBone ? boneFromLocal( node, property, value ) : value;

		} );
		const reach = quaternion ? 0 : Math.hypot( ...[ 0, 1, 2 ].map( i => {

			let low = Infinity, high = - Infinity;
			for ( const value of values ) {

				low = Math.min( low, value[ i ] );
				high = Math.max( high, value[ i ] );

			}
			return high - low;

		} ) );
		const kept = reduceSamples( track.times, values, quaternion ? angle * Math.PI / 180 : Math.max( reach * distance, 1e-7 ), quaternion );
		const interpolation = track.getInterpolation?.() === 2300 /* InterpolateDiscrete */ ? 'hold' : 'linear';
		tracks.push( { target, keys: kept.map( i => ( { time: round( track.times[ i ] ), value: values[ i ].map( round ), interpolation } ) ) } );

	}
	return { tracks, skipped };

}

// Swap a captured strip's motion for keys. Its timing, track and settings stay.
export function bakeStrip( doc, stripId, tracks ) {

	const clip = findStrip( doc, stripId );
	if ( ! clip.animation ) throw new Error( 'This strip already has keyframes.' );
	// Captured motion on a blending strip is relative to its first frame, and keys are relative to the rest pose.
	if ( ( clip.blend ?? 'replace' ) !== 'replace' ) throw new Error( 'Set the strip\'s blending to Replace before baking it.' );
	if ( ! tracks.length ) throw new Error( 'This motion has no transforms to bake.' );
	delete clip.animation;
	clip.tracks = tracks;
	return clip;

}
