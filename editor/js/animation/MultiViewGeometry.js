import { Matrix3, Matrix4, Quaternion, Vector3 } from 'three';
import { refineCameraPose, solveCameraLinearSystem } from './CameraSolveMath.js?v=structure-solve';

const minParallax = Math.sin( .25 * Math.PI / 180 ) ** 2;
const basis = ( x, y, z ) => new Matrix3().set( x.x, y.x, z.x, x.y, y.y, z.y, x.z, y.z, z.z );
const quaternion = matrix => new Quaternion().setFromRotationMatrix( new Matrix4().setFromMatrix3( matrix ) ).normalize();
const median = values => values.sort( ( a, b ) => a - b )[ values.length >> 1 ];

// Jacobi diagonalization of AᵀA. Camera systems have only 3, 9 or 12 columns.
function spectrum( rows ) {

	const n = rows[ 0 ].length;
	const a = Array.from( { length: n }, () => new Float64Array( n ) );
	const v = Array.from( { length: n }, ( _, i ) => Float64Array.from( { length: n }, ( _, j ) => Number( i === j ) ) );
	for ( const row of rows ) for ( let p = 0; p < n; p ++ ) for ( let q = p; q < n; q ++ ) a[ p ][ q ] += row[ p ] * row[ q ];
	let norm = 0;
	for ( let p = 0; p < n; p ++ ) {

		norm = Math.max( norm, Math.abs( a[ p ][ p ] ) );
		for ( let q = p + 1; q < n; q ++ ) a[ q ][ p ] = a[ p ][ q ];

	}
	if ( ! norm || ! Number.isFinite( norm ) ) return [];
	for ( let sweep = 0; sweep < 32; sweep ++ ) {

		let changed = false;
		for ( let p = 0; p < n; p ++ ) for ( let q = p + 1; q < n; q ++ ) {

			const off = a[ p ][ q ];
			if ( Math.abs( off ) < norm * 1e-14 ) continue;
			changed = true;
			const tau = ( a[ q ][ q ] - a[ p ][ p ] ) / ( 2 * off );
			const t = ( tau >= 0 ? 1 : -1 ) / ( Math.abs( tau ) + Math.hypot( 1, tau ) );
			const c = 1 / Math.hypot( 1, t ), s = t * c;
			a[ p ][ p ] -= t * off;
			a[ q ][ q ] += t * off;
			a[ p ][ q ] = a[ q ][ p ] = 0;
			for ( let i = 0; i < n; i ++ ) {

				if ( i !== p && i !== q ) {

					const x = a[ i ][ p ], y = a[ i ][ q ];
					a[ i ][ p ] = a[ p ][ i ] = c * x - s * y;
					a[ i ][ q ] = a[ q ][ i ] = s * x + c * y;

				}
				const x = v[ i ][ p ], y = v[ i ][ q ];
				v[ i ][ p ] = c * x - s * y;
				v[ i ][ q ] = s * x + c * y;

			}

		}
		if ( ! changed ) break;

	}
	return Array.from( { length: n }, ( _, i ) => ( { value: a[ i ][ i ], vector: v.map( row => row[ i ] ) } ) )
		.sort( ( a, b ) => a.value - b.value );

}

function nullVector( rows ) {

	const values = spectrum( rows );
	if ( values[ 1 ]?.value > values.at( -1 ).value * 1e-11 ) return values[ 0 ].vector;

}

function normalize( points ) {

	const mean = new Vector3();
	for ( const point of points ) mean.add( point );
	mean.divideScalar( points.length );
	const length = points.reduce( ( sum, point ) => sum + point.distanceTo( mean ), 0 ) / points.length;
	return { mean, length };

}

function essential( pairs ) {

	const a = normalize( pairs.map( pair => pair.a ) ), b = normalize( pairs.map( pair => pair.b ) );
	if ( a.length < 1e-8 || b.length < 1e-8 ) return;
	const s = Math.SQRT2 / a.length, t = Math.SQRT2 / b.length;
	const rows = pairs.map( pair => {

		const x = ( pair.a.x - a.mean.x ) * s, y = ( pair.a.y - a.mean.y ) * s;
		const u = ( pair.b.x - b.mean.x ) * t, v = ( pair.b.y - b.mean.y ) * t;
		return [ u * x, u * y, u, v * x, v * y, v, x, y, 1 ];

	} );
	const solution = nullVector( rows );
	if ( ! solution ) return;
	const first = new Matrix3().set( s, 0, -s * a.mean.x, 0, s, -s * a.mean.y, 0, 0, 1 );
	const second = new Matrix3().set( t, 0, 0, 0, t, 0, -t * b.mean.x, -t * b.mean.y, 1 );
	return new Matrix3().set( ...solution ).multiply( first ).premultiply( second );

}

function decomposeEssential( matrix ) {

	const m = matrix.clone().transpose().elements;
	const eig = spectrum( [ m.slice( 0, 3 ), m.slice( 3, 6 ), m.slice( 6, 9 ) ] );
	if ( ! eig.length || eig[ 1 ].value < eig[ 2 ].value * 1e-6 ) return [];
	const v0 = new Vector3().fromArray( eig[ 2 ].vector );
	const v1 = new Vector3().fromArray( eig[ 1 ].vector );
	const v2 = new Vector3().crossVectors( v0, v1 );
	const u0 = v0.clone().applyMatrix3( matrix ).normalize(), u1 = v1.clone().applyMatrix3( matrix ).normalize();
	u1.addScaledVector( u0, -u0.dot( u1 ) ).normalize();
	const u2 = new Vector3().crossVectors( u0, u1 );
	const u = basis( u0, u1, u2 ), vt = basis( v0, v1, v2 ).transpose();
	const w = new Matrix3().set( 0, -1, 0, 1, 0, 0, 0, 0, 1 );
	return [ w, w.clone().transpose() ].flatMap( turn => {

		const rotation = quaternion( u.clone().multiply( turn ).multiply( vt ) );
		return [ pose( rotation, u2.clone() ), pose( rotation.clone(), u2.clone().negate() ) ];

	} );

}

function pose( rotation, translation ) {

	const inverse = rotation.clone().invert();
	return { rotation, translation, inverse, center: translation.clone().negate().applyQuaternion( inverse ) };

}

function reprojection( camera, point, observation ) {

	const view = point.clone().applyQuaternion( camera.rotation ).add( camera.translation );
	if ( view.z <= 1e-6 ) return Infinity;
	return Math.hypot( view.x / view.z - observation.x, view.y / view.z - observation.y );

}

function sampson( matrix, transpose, a, b ) {

	const x = a.clone().applyMatrix3( matrix ), y = b.clone().applyMatrix3( transpose );
	const divisor = x.x * x.x + x.y * x.y + y.x * y.x + y.y * y.y;
	return divisor > 1e-20 ? Math.abs( b.dot( x ) ) / Math.sqrt( divisor ) : Infinity;

}

function intersect( first, a, second, b ) {

	const u = a.clone().applyQuaternion( first.inverse ).normalize();
	const v = b.clone().applyQuaternion( second.inverse ).normalize();
	const cosine = u.dot( v ), parallax = 1 - cosine * cosine;
	if ( parallax < minParallax ) return;
	const origin = first.center.clone().sub( second.center );
	const d = u.dot( origin ), e = v.dot( origin );
	const near = ( cosine * e - d ) / parallax, far = ( e - cosine * d ) / parallax;
	if ( near <= 1e-5 || far <= 1e-5 ) return;
	const point = first.center.clone().addScaledVector( u, near ).add( second.center ).addScaledVector( v, far ).multiplyScalar( .5 );
	if ( point.lengthSq() < 1e8 ) return { point, parallax };

}

function distinctDepths( points ) {

	const { mean, length } = normalize( points );
	if ( length < 1e-5 ) return false;
	const eig = spectrum( points.map( point => point.clone().sub( mean ).divideScalar( length ).toArray() ) );
	return eig.length && eig[ 0 ].value > eig[ 2 ].value * 1e-5;

}

export const minimumSeedTracks = 8;

export function seedCameraPair( first, second, threshold ) {

	const pairs = [];
	for ( const [ id, a ] of first.observations ) {

		const b = second.observations.get( id );
		if ( b ) pairs.push( { id, a, b } );

	}
	if ( pairs.length < minimumSeedTracks ) return;
	let seed = 6417;
	const random = max => {

		seed = ( Math.imul( seed, 1664525 ) + 1013904223 ) >>> 0;
		return Math.floor( seed / 4294967296 * max );

	};
	const models = [];
	for ( let i = 0; i < ( pairs.length === minimumSeedTracks ? 1 : 72 ); i ++ ) {

		const used = new Set();
		while ( i > 0 && used.size < minimumSeedTracks ) used.add( random( pairs.length ) );
		const matrix = essential( i === 0 ? pairs : [ ...used ].map( index => pairs[ index ] ) );
		if ( ! matrix ) continue;
		const transpose = matrix.clone().transpose();
		const errors = pairs.map( pair => sampson( matrix, transpose, pair.a, pair.b ) );
		const inliers = pairs.filter( ( _, index ) => errors[ index ] <= threshold * .5 );
		if ( inliers.length < minimumSeedTracks ) continue;
		const score = inliers.length - errors.reduce( ( sum, error ) => sum + Math.min( error / threshold, .5 ), 0 ) / pairs.length;
		models.push( { matrix, inliers, score } );

	}
	models.sort( ( a, b ) => b.score - a.score );
	const origin = pose( new Quaternion(), new Vector3() );
	let best;
	for ( const model of models.slice( 0, 5 ) ) {

		const refitted = essential( model.inliers );
		for ( const matrix of refitted ? [ refitted, model.matrix ] : [ model.matrix ] ) for ( const other of decomposeEssential( matrix ) ) {

			const points = new Map(), parallaxes = [];
			for ( const pair of model.inliers ) {

				const result = intersect( origin, pair.a, other, pair.b );
				if ( ! result || reprojection( origin, result.point, pair.a ) > threshold ||
					reprojection( other, result.point, pair.b ) > threshold ) continue;
				points.set( pair.id, result.point );
				parallaxes.push( result.parallax );

			}
			if ( points.size < Math.max( minimumSeedTracks, model.inliers.length * .65 ) || ! distinctDepths( [ ...points.values() ] ) ) continue;
			const parallax = Math.sqrt( median( parallaxes ) );
			const score = points.size * Math.min( .25, parallax );
			if ( ! best || score > best.score ) best = { first: origin, second: other, points, score };

		}

	}
	return best;

}

function initialCamera( pairs ) {

	const { mean, length } = normalize( pairs.map( pair => pair.point ) );
	if ( length < 1e-8 ) return;
	const scale = Math.sqrt( 3 ) / length;
	const rows = pairs.flatMap( ( { point, observation } ) => {

		const { x, y, z } = point.clone().sub( mean ).multiplyScalar( scale );
		const u = observation.x, v = observation.y;
		return [
			[ x, y, z, 1, 0, 0, 0, 0, -u * x, -u * y, -u * z, -u ],
			[ 0, 0, 0, 0, x, y, z, 1, -v * x, -v * y, -v * z, -v ]
		];

	} );
	const m = nullVector( rows );
	if ( ! m ) return;
	const x = new Vector3().fromArray( m, 0 ), y = new Vector3().fromArray( m, 4 ), z = new Vector3().fromArray( m, 8 );
	const size = ( x.length() + y.length() + z.length() ) / 3;
	const sign = Math.sign( x.dot( new Vector3().crossVectors( y, z ) ) );
	if ( ! sign || size < 1e-8 ) return;
	x.normalize().multiplyScalar( sign );
	y.multiplyScalar( sign ).addScaledVector( x, -sign * y.dot( x ) ).normalize();
	z.crossVectors( x, y );
	const rotation = quaternion( basis( x, y, z ).transpose() );
	const translation = new Vector3( m[ 3 ], m[ 7 ], m[ 11 ] ).multiplyScalar( sign / ( size * scale ) )
		.sub( mean.clone().applyQuaternion( rotation ) );
	return pose( rotation, translation );

}

export function cameraFrameError( frame, camera, points, threshold, onInlier ) {

	let inliers = 0, total = 0, loss = 0, peak = 0;
	for ( const [ id, observation ] of frame.observations ) {

		const point = points.get( id );
		if ( ! point ) continue;
		total ++;
		const error = reprojection( camera, point, observation );
		if ( error > threshold ) continue;
		inliers ++;
		onInlier?.( id, error );
		loss += error * error;
		peak = Math.max( peak, error );

	}
	return { inliers, total, loss, peak, rms: Math.sqrt( loss / inliers ) };

}

export function fitCameraFrame( frame, points, previous, threshold, allowLinear = true ) {

	const pairs = [];
	for ( const [ id, observation ] of frame.observations ) {

		const point = points.get( id );
		if ( point ) pairs.push( { point, observation } );

	}
	if ( pairs.length < 6 ) return;
	function refine( initial ) {

		if ( ! initial ) return;
		const usable = pairs.filter( pair => Number.isFinite( reprojection( initial, pair.point, pair.observation ) ) );
		if ( usable.length < 6 ) return;
		const result = refineCameraPose( initial, current => {

			const residuals = [];
			for ( const { point, observation } of usable ) {

				const view = point.clone().applyQuaternion( current.rotation ).add( current.translation );
				if ( view.z <= 1e-6 ) return;
				const x = view.x / view.z - observation.x, y = view.y / view.z - observation.y;
				const distance = Math.hypot( x, y ), delta = threshold * .5;
				const weight = distance > delta ? Math.sqrt( 2 * delta * distance - delta ** 2 ) / distance : 1;
				residuals.push( x * weight, y * weight );

			}
			return residuals;

		} );
		if ( ! result ) return;
		const camera = pose( result.pose.rotation, result.pose.translation );
		const error = cameraFrameError( frame, camera, points, threshold );
		if ( error.inliers >= Math.max( 6, pairs.length * .55 ) && camera.center.lengthSq() < 1e8 ) return { camera, ...error };

	}
	const warm = refine( previous );
	if ( ! allowLinear || warm?.inliers >= pairs.length * .85 ) return warm?.camera;
	const linear = refine( initialCamera( pairs ) );
	return linear && ( ! warm || linear.inliers > warm.inliers || linear.inliers === warm.inliers && linear.rms < warm.rms ) ? linear.camera : warm?.camera;

}

export function fitLandmark( observations, existing, threshold ) {

	if ( observations.length < 2 ) return;
	const sampled = observations.length <= 16 ? observations :
		Array.from( { length: 16 }, ( _, i ) => observations[ Math.round( i * ( observations.length - 1 ) / 15 ) ] );
	const candidates = existing ? [ existing ] : [];
	for ( let i = 0; i < sampled.length; i ++ ) for ( let j = i + 1; j < sampled.length; j ++ ) {

		const a = sampled[ i ], b = sampled[ j ];
		const result = intersect( a.camera, a.position, b.camera, b.position );
		if ( result && reprojection( a.camera, result.point, a.position ) <= threshold &&
			reprojection( b.camera, result.point, b.position ) <= threshold ) candidates.push( result.point );

	}
	let best, support = [];
	for ( const point of candidates ) {

		const inliers = sampled.filter( sample => reprojection( sample.camera, point, sample.position ) <= threshold * .75 );
		if ( inliers.length > support.length ) { best = point; support = inliers; }

	}
	if ( ! best || support.length < Math.max( 2, sampled.length * .45 ) ) return;
	const rays = observations.filter( sample => reprojection( sample.camera, best, sample.position ) <= threshold );
	if ( rays.length < 2 ) return;
	const rows = Array.from( { length: 3 }, () => [ 0, 0, 0, 0 ] );
	for ( const { camera, position } of rays ) {

		const direction = position.clone().applyQuaternion( camera.inverse ).normalize().toArray();
		const center = camera.center.toArray();
		for ( let i = 0; i < 3; i ++ ) for ( let j = 0; j < 3; j ++ ) {

			const value = Number( i === j ) - direction[ i ] * direction[ j ];
			rows[ i ][ j ] += value;
			rows[ i ][ 3 ] += value * center[ j ];

		}

	}
	const result = solveCameraLinearSystem( rows );
	if ( ! result ) return best;
	const point = new Vector3().fromArray( result );
	const total = candidate => rays.reduce( ( sum, sample ) =>
		sum + Math.min( 2 * threshold, reprojection( sample.camera, candidate, sample.position ) ) ** 2, 0 );
	return point.lengthSq() < 1e8 && total( point ) <= total( best ) ? point : best;

}
