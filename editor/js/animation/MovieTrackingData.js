export const MAX_MOVIE_TRACKS = 24;
export const MAX_TRACK_SAMPLES = 12000;
export const STABILIZATION_MODES = [ 'Position', 'Position & Rotation', 'Position, Rotation & Scale' ];
export const mediaSourceTime = ( strip, time ) => strip.offset + ( time - strip.start ) * strip.rate;

export const defaultStabilization = reference => ( {
	enabled: false, reference, mode: 'Position', influence: 1, autoZoom: true, zoomLimit: 2
} );

export function validateMovieTracking( tracking ) {

	if ( tracking === undefined ) return;
	const { tracks, stabilization } = tracking ?? {};
	if ( ! Array.isArray( tracks ) || tracks.length > MAX_MOVIE_TRACKS ) throw new Error( 'A video strip can contain up to ' + MAX_MOVIE_TRACKS + ' feature tracks.' );
	if ( stabilization !== undefined && ( ! stabilization || ! Number.isFinite( stabilization.reference ) ||
		stabilization.reference < 0 || stabilization.reference > 1e6 || ! STABILIZATION_MODES.includes( stabilization.mode ) ||
		! Number.isFinite( stabilization.influence ) || stabilization.influence < 0 || stabilization.influence > 1 ||
		! Number.isFinite( stabilization.zoomLimit ) || stabilization.zoomLimit < 1 || stabilization.zoomLimit > 4 ||
		typeof stabilization.enabled !== 'boolean' || typeof stabilization.autoZoom !== 'boolean' ) ) {

		throw new Error( 'Invalid movie stabilization settings.' );

	}
	const ids = new Set();
	for ( const track of tracks ) {

		const { id, name, points, stabilize, solve } = track ?? {};
		if ( typeof id !== 'string' || ! id || ids.has( id ) || typeof name !== 'string' || ! name.trim() || name.length > 80 ||
			typeof stabilize !== 'boolean' || ( solve !== undefined && typeof solve !== 'boolean' ) || ! Array.isArray( points ) || points.length > MAX_TRACK_SAMPLES ) {

			throw new Error( 'Invalid movie feature track.' );

		}
		ids.add( id );
		let previous = -1;
		for ( const point of points ) {

			const { time, x, y, confidence, manual } = point ?? {};
			if ( ! [ time, x, y, confidence ].every( Number.isFinite ) || time < 0 || time > 1e6 || time <= previous ||
				x < 0 || x > 1 || y < 0 || y > 1 || confidence < 0 || confidence > 1 || typeof manual !== 'boolean' ) {

				throw new Error( 'Feature track points need increasing source times and normalized coordinates.' );

			}
			previous = time;

		}

	}

}

const closeTime = ( a, b ) => Math.abs( a - b ) < 1e-5;

export function sampleMovieTrack( track, at, maxGap = Infinity ) {

	const points = track?.points;
	if ( ! points?.length || ! Number.isFinite( at ) || at < points[ 0 ].time - 1e-5 || at > points.at( -1 ).time + 1e-5 ) return;
	let lo = 0, hi = points.length - 1;
	while ( hi - lo > 1 ) {

		const mid = ( lo + hi ) >> 1;
		if ( points[ mid ].time <= at ) lo = mid;
		else hi = mid;

	}
	const a = points[ lo ], b = points[ hi ];
	if ( closeTime( at, a.time ) ) return a;
	if ( closeTime( at, b.time ) ) return b;
	if ( b.time - a.time > maxGap ) return;
	const t = ( at - a.time ) / ( b.time - a.time );
	return {
		time: at, x: a.x + ( b.x - a.x ) * t, y: a.y + ( b.y - a.y ) * t,
		confidence: Math.min( a.confidence, b.confidence ), manual: false
	};

}

export function insertMovieTrackPoint( track, point ) {

	track.points = track.points.filter( item => ! closeTime( item.time, point.time ) );
	track.points.push( point );
	track.points.sort( ( a, b ) => a.time - b.time );

}

export function mergeMovieTrackRun( track, seed, samples ) {

	if ( ! samples.length ) return;
	const end = samples.at( -1 ).time;
	const min = Math.min( seed, end ), max = Math.max( seed, end );
	track.points = track.points.filter( point => point.manual || closeTime( point.time, seed ) || point.time < min - 1e-5 || point.time > max + 1e-5 );
	const manual = track.points.filter( point => point.manual );
	track.points.push( ...samples.filter( point => ! manual.some( marker => closeTime( marker.time, point.time ) ) ) );
	track.points.sort( ( a, b ) => a.time - b.time );

}

function trackPairs( tracking, time, aspect ) {

	const pairs = [];
	for ( const track of tracking.tracks ) {

		if ( ! track.stabilize ) continue;
		const from = sampleMovieTrack( track, time ), to = sampleMovieTrack( track, tracking.stabilization.reference );
		if ( ! from || ! to ) continue;
		pairs.push( {
			x: ( from.x - .5 ) * aspect, y: from.y - .5, u: ( to.x - .5 ) * aspect, v: to.y - .5,
			weight: Math.max( .001, Math.min( from.confidence, to.confidence ) )
		} );

	}
	return pairs;

}

function solveTransform( pairs, { mode, influence } ) {

	let total = 0, x = 0, y = 0, u = 0, v = 0;
	for ( const point of pairs ) {

		const w = point.weight;
		total += w;
		x += point.x * w;
		y += point.y * w;
		u += point.u * w;
		v += point.v * w;

	}
	x /= total;
	y /= total;
	u /= total;
	v /= total;
	let angle = 0, scale = 1;
	if ( mode !== 'Position' && pairs.length > 1 ) {

		let dot = 0, cross = 0, length = 0;
		for ( const point of pairs ) {

			const dx = point.x - x, dy = point.y - y, du = point.u - u, dv = point.v - v;
			dot += ( dx * du + dy * dv ) * point.weight;
			cross += ( dx * dv - dy * du ) * point.weight;
			length += ( dx * dx + dy * dy ) * point.weight;

		}
		if ( length > 1e-8 && Math.hypot( dot, cross ) > 1e-8 ) {

			angle = Math.atan2( cross, dot ) * influence;
			if ( mode === 'Position, Rotation & Scale' ) scale +=
				( Math.max( .25, Math.min( 4, Math.hypot( dot, cross ) / length ) ) - 1 ) * influence;

		}

	}
	const cos = Math.cos( angle ), sin = Math.sin( angle );
	return {
		x: x + ( u - x ) * influence - scale * ( x * cos - y * sin ),
		y: y + ( v - y ) * influence - scale * ( x * sin + y * cos ),
		angle, scale
	};

}

export function movieStabilization( tracking, time, aspect ) {

	const settings = tracking?.stabilization;
	if ( ! settings?.enabled || ! settings.influence ) return;
	const pairs = trackPairs( tracking, time, aspect );
	return pairs.length ? solveTransform( pairs, settings ) : undefined;

}

export function movieStabilizationZoom( tracking, start, end, aspect ) {

	const settings = tracking?.stabilization;
	if ( ! settings?.enabled || ! settings.autoZoom || ! settings.influence ) return 1;
	const steps = Math.min( 480, Math.max( 2, Math.ceil( ( end - start ) * 24 ) ) );
	const halfX = aspect * .5, halfY = .5;
	let zoom = 1;
	for ( let i = 0; i <= steps && zoom < settings.zoomLimit; i ++ ) {

		const motion = movieStabilization( tracking, start + ( end - start ) * i / steps, aspect );
		if ( ! motion ) continue;
		const { x, y, angle, scale } = motion;
		const cos = Math.cos( angle ), sin = Math.sin( angle );
		const dx = Math.abs( x * cos + y * sin ), dy = Math.abs( y * cos - x * sin );
		const requiredX = ( halfX * Math.abs( cos ) + halfY * Math.abs( sin ) ) / Math.max( 1e-8, halfX * scale - dx );
		const requiredY = ( halfX * Math.abs( sin ) + halfY * Math.abs( cos ) ) / Math.max( 1e-8, halfY * scale - dy );
		zoom = Math.max( zoom, requiredX, requiredY );

	}
	return Math.min( settings.zoomLimit, zoom > 1 ? zoom * 1.005 : zoom );

}
