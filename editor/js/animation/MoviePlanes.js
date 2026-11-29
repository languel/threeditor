import { mediaSourceTime, sampleMovieTrack } from './MovieTrackingData.js?v=movie-track-nodes';
import { invertProjectiveMap, projectPoint, unitToQuad, validProjectiveQuad } from './PlanarMapping.js?v=planar-compositor';

export const MAX_MOVIE_PLANES = 24;
export const PLANE_CORNERS = [ 'Top Left', 'Top Right', 'Bottom Right', 'Bottom Left' ];
export const moviePlaneReference = ( strip, plane ) => JSON.stringify( [ strip, plane ] );

export function validateMoviePlanes( tracking ) {

	if ( tracking.planes === undefined ) return;
	if ( ! Array.isArray( tracking.planes ) || tracking.planes.length > MAX_MOVIE_PLANES ) throw new Error( 'Too many planes on this video strip.' );
	const ids = new Set();
	const tracks = new Set( tracking.tracks.map( track => track.id ) );
	for ( const plane of tracking.planes ) {

		const { id, name, reference, corners } = plane ?? {};
		const support = plane?.tracks;
		if ( typeof id !== 'string' || ! id || ids.has( id ) || typeof name !== 'string' || ! name.trim() || name.length > 80 ||
			! Number.isFinite( reference ) || reference < 0 || reference > 1e6 ||
			! Array.isArray( support ) || support.length !== 4 || new Set( support ).size !== 4 || ! support.every( id => tracks.has( id ) ) ||
			! validProjectiveQuad( corners ) ) throw new Error( 'Invalid movie plane. Choose four tracked features and a convex surface.' );
		ids.add( id );

	}

}

export function parseMoviePlaneReference( reference ) {

	if ( ! reference ) return;
	try {

		const ids = JSON.parse( reference );
		if ( Array.isArray( ids ) && ids.length === 2 && ids.every( id => typeof id === 'string' && id ) ) return ids;

	} catch { /* The authoring controls report invalid references. */ }

}

export function moviePlaneOptions( sequence, selected ) {

	const options = [ [ '', 'Choose plane…' ] ];
	for ( const strip of sequence?.strips ?? [] ) {

		for ( const plane of strip.tracking?.planes ?? [] ) options.push( [
			moviePlaneReference( strip.id, plane.id ), strip.name + ' · ' + plane.name
		] );

	}
	if ( selected && ! options.some( ( [ id ] ) => id === selected ) ) options.push( [ selected, 'Missing plane' ] );
	return options;

}

export function resolveMoviePlane( sequence, reference ) {

	const ids = parseMoviePlaneReference( reference );
	if ( ! ids ) return;
	const strip = sequence?.strips.find( strip => strip.kind === 'video' && strip.id === ids[ 0 ] );
	const plane = strip?.tracking?.planes?.find( plane => plane.id === ids[ 1 ] );
	return plane && { strip, plane };

}

function supportAt( tracking, trackIDs, time ) {

	const points = trackIDs.map( id => sampleMovieTrack( tracking.tracks.find( track => track.id === id ), time ) );
	if ( points.some( point => ! point ) ) return;
	const corners = points.map( point => [ point.x, point.y ] );
	if ( ! validProjectiveQuad( corners ) ) return;
	return { corners, confidence: Math.min( ...points.map( point => point.confidence ) ) };

}

export function createMoviePlane( tracking, { id, name, tracks, reference, corners } ) {

	if ( ! Array.isArray( tracks ) || tracks.length !== 4 || new Set( tracks ).size !== 4 ) {

		throw new Error( 'Choose four distinct feature tracks in perimeter order.' );

	}
	const support = supportAt( tracking, tracks, reference );
	if ( ! support ) throw new Error( 'All four tracks must form a convex shape at the anchor frame.' );
	const quad = corners ?? support.corners;
	if ( ! validProjectiveQuad( quad ) ) throw new Error( 'The plane corners must form a convex shape.' );
	return { id, name, tracks: [ ...tracks ], reference, corners: quad.map( point => [ ...point ] ) };

}

export function sampleMoviePlane( tracking, plane, sourceTime ) {

	if ( ! tracking || ! plane ) return;
	const source = supportAt( tracking, plane.tracks, plane.reference );
	const target = supportAt( tracking, plane.tracks, sourceTime );
	if ( ! source || ! target ) return;
	const sourceMatrix = unitToQuad( source.corners );
	const inverse = invertProjectiveMap( sourceMatrix );
	if ( ! inverse ) return;
	const targetMatrix = unitToQuad( target.corners );
	const corners = plane.corners.map( point => {

		const uv = projectPoint( inverse, point );
		return uv && projectPoint( targetMatrix, uv );

	} );
	if ( ! validProjectiveQuad( corners ) ) return;
	return { corners, confidence: Math.min( source.confidence, target.confidence ) };

}

export function sampleSequencePlane( sequence, reference, time ) {

	const resolved = resolveMoviePlane( sequence, reference );
	if ( ! resolved ) return;
	const { strip, plane } = resolved;
	if ( time < strip.start || time >= strip.start + strip.duration ) return;
	return sampleMoviePlane( strip.tracking, plane, mediaSourceTime( strip, time ) );

}
