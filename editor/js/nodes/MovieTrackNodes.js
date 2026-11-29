import { hasRestriction } from '../ObjectRestrictions.js';
import { mediaSourceTime, sampleMovieTrack } from '../animation/MovieTrackingData.js?v=structure-solve';

export const movieTrackReference = ( strip, track ) => JSON.stringify( [ strip, track ] );

function parseReference( value ) {

	if ( ! value ) return;
	try {

		const ids = JSON.parse( value );
		if ( Array.isArray( ids ) && ids.length === 2 && ids.every( id => typeof id === 'string' && id ) ) return ids;

	} catch { /* The socket validator reports invalid references. */ }

}

export const movieTrackInputs = {
	feature: { type: 'string', label: 'Feature', default: '', maxLength: 256, movieTrack: true, validate: value => {

		if ( value && ! parseReference( value ) ) throw new Error( 'Choose a movie strip and feature track.' );

	} },
	time: { type: 'number', label: 'Sequence Time (s)', optional: true }
};

const number = label => ( { type: 'number', label } );
export const movieTrackOutputs = {
	x: number( 'Source X' ),
	y: number( 'Source Y' ),
	offsetX: number( 'Offset X' ),
	offsetY: number( 'Offset Y' ),
	offset: { type: 'vec3', label: 'Offset' },
	confidence: number( 'Confidence' ),
	found: { type: 'boolean', label: 'Found' }
};

export function movieTrackOptions( scene, selected ) {

	const options = [ [ '', 'Choose feature…' ] ];
	for ( const strip of scene.userData.movieSequence?.strips ?? [] ) {

		if ( strip.kind !== 'video' ) continue;
		for ( const track of strip.tracking?.tracks ?? [] ) {

			options.push( [ movieTrackReference( strip.id, track.id ), strip.name + ' · ' + track.name ] );

		}

	}
	if ( selected && ! options.some( ( [ id ] ) => id === selected ) ) options.push( [ selected, 'Missing feature' ] );
	return options;

}

export function readMovieTrack( scene, { feature, time }, elapsed ) {

	const ids = parseReference( feature );
	const strip = ids && scene?.userData.movieSequence?.strips.find( strip => strip.kind === 'video' && strip.id === ids[ 0 ] );
	const at = time ?? elapsed;
	const track = strip && at >= strip.start && at < strip.start + strip.duration &&
		strip.tracking?.tracks.find( track => track.id === ids[ 1 ] );
	const point = track && sampleMovieTrack( track, mediaSourceTime( strip, at ) );
	const x = point?.x ?? .5, y = point?.y ?? .5;
	const offsetX = x - .5, offsetY = .5 - y;
	return { x, y, offsetX, offsetY, offset: [ offsetX, offsetY, 0 ], confidence: point?.confidence ?? 0, found: !! point };

}

export const movieLandmarkInputs = {
	landmark: { type: 'object', label: 'Landmark', default: '', movieLandmark: true }
};
export const movieLandmarkOutputs = {
	position: { type: 'vec3', label: 'Position' },
	x: number( 'X' ), y: number( 'Y' ), z: number( 'Z' ),
	samples: number( 'Inlier Samples' ), error: number( 'RMS Error' ),
	found: { type: 'boolean', label: 'Found' }
};

export function movieLandmarkOptions( scene, selected ) {

	const options = [ [ '', 'Choose landmark…' ] ];
	scene.traverse( object => {

		if ( ! object.userData.movieFeature ) return;
		let group = object.parent;
		while ( group && ! group.userData.movieReconstruction ) group = group.parent;
		options.push( [ object.uuid, group ? group.name + ' · ' + object.name : object.name ] );

	} );
	if ( selected && ! options.some( ( [ id ] ) => id === selected ) ) options.push( [ selected, 'Missing landmark' ] );
	return options;

}

export function readMovieLandmark( scene, { landmark }, host ) {

	const object = landmark && scene?.getObjectByProperty( 'uuid', landmark );
	const info = object && ! hasRestriction( object, 'disabled' ) && object.userData.movieFeature;
	let position = [ 0, 0, 0 ];
	if ( info ) {

		const value = object.getWorldPosition( object.position.clone() );
		if ( host ) host.worldToLocal( value );
		position = value.toArray();

	}
	const [ x, y, z ] = position;
	return { position, x, y, z, samples: info?.samples ?? 0, error: info?.error ?? 0, found: Boolean( info ) };

}
