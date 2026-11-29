import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import { unitToQuad } from './PlanarMapping.js?v=planar-overlays';

const VIEW_CONVENTION = new Vector3( 1, -1, -1 );

function initialPose( corners, width, height, fx, fy ) {

	const matrix = unitToQuad( corners );
	if ( ! matrix ) return;
	const ray = ( x, y, w ) => new Vector3( ( x - .5 * w ) / fx, ( y - .5 * w ) / fy, w );
	const u = ray( matrix[ 0 ], matrix[ 3 ], matrix[ 6 ] );
	const v = ray( matrix[ 1 ], matrix[ 4 ], matrix[ 7 ] );
	const origin = ray( matrix[ 2 ], matrix[ 5 ], matrix[ 8 ] ).addScaledVector( u, .5 ).addScaledVector( v, .5 );
	const x = u.multiplyScalar( 1 / width );
	const y = v.multiplyScalar( -1 / height );
	const magnitude = x.length() + y.length();
	if ( magnitude < 1e-8 || Math.abs( origin.z ) < 1e-8 ) return;
	const sign = Math.sign( origin.z );
	const translation = origin.multiplyScalar( 2 * sign / magnitude );
	x.normalize().multiplyScalar( sign );
	y.multiplyScalar( sign ).addScaledVector( x, - y.dot( x ) );
	if ( y.lengthSq() < 1e-12 ) return;
	y.normalize();
	const z = new Vector3().crossVectors( x, y );
	const rotation = new Quaternion().setFromRotationMatrix( new Matrix4().makeBasis( x, y, z ) );
	return { rotation, translation };

}

function residuals( { rotation, translation }, points, corners, fx, fy, aspect ) {

	const view = new Vector3();
	const result = [];
	for ( const [ index, point ] of points.entries() ) {

		view.copy( point ).applyQuaternion( rotation ).add( translation );
		if ( view.z <= 1e-8 ) return;
		result.push( ( fx * view.x / view.z + .5 - corners[ index ][ 0 ] ) * aspect );
		result.push( fy * view.y / view.z + .5 - corners[ index ][ 1 ] );

	}
	return result;

}

function displaced( pose, delta ) {

	const axis = new Vector3().fromArray( delta );
	const angle = axis.length();
	const rotation = pose.rotation.clone();
	if ( angle ) rotation.premultiply( new Quaternion().setFromAxisAngle( axis.divideScalar( angle ), angle ) ).normalize();
	const translation = pose.translation.clone().add( new Vector3().fromArray( delta, 3 ) );
	return { rotation, translation };

}

function solveLinear( rows ) {

	for ( let i = 0; i < 6; i ++ ) {

		let pivot = i;
		for ( let j = i + 1; j < 6; j ++ ) if ( Math.abs( rows[ j ][ i ] ) > Math.abs( rows[ pivot ][ i ] ) ) pivot = j;
		[ rows[ i ], rows[ pivot ] ] = [ rows[ pivot ], rows[ i ] ];
		const scale = rows[ i ][ i ];
		if ( ! Number.isFinite( scale ) || Math.abs( scale ) < 1e-14 ) return;
		for ( let j = i; j <= 6; j ++ ) rows[ i ][ j ] /= scale;
		for ( let j = 0; j < 6; j ++ ) {

			if ( j === i ) continue;
			const weight = rows[ j ][ i ];
			for ( let k = i; k <= 6; k ++ ) rows[ j ][ k ] -= weight * rows[ i ][ k ];

		}

	}
	return rows.map( row => row[ 6 ] );

}

const dot = ( a, b ) => a.reduce( ( sum, value, index ) => sum + value * b[ index ], 0 );

function refinePose( pose, evaluate ) {

	let error = evaluate( pose );
	if ( ! error ) return;
	let loss = dot( error, error ), damping = .001;
	for ( let i = 0; i < 10 && loss > 1e-16; i ++ ) {

		const jacobian = [];
		for ( let axis = 0; axis < 6; axis ++ ) {

			const step = Array( 6 ).fill( 0 );
			step[ axis ] = 1e-5;
			const moved = evaluate( displaced( pose, step ) );
			if ( ! moved ) return { pose, loss };
			jacobian.push( moved.map( ( value, index ) => ( value - error[ index ] ) / step[ axis ] ) );

		}
		const normal = jacobian.map( ( column, axis ) => [

			...jacobian.map( ( other, index ) => {

				const value = dot( column, other );
				return axis === index ? value + damping * Math.max( value, 1e-9 ) : value;

			} ), -dot( column, error )

		] );
		const step = solveLinear( normal );
		if ( ! step?.every( Number.isFinite ) ) break;
		const next = displaced( pose, step ), residual = evaluate( next );
		const candidate = residual && dot( residual, residual );
		if ( residual && candidate < loss ) {

			pose = next;
			error = residual;
			loss = candidate;
			damping = Math.max( 1e-8, damping * .25 );

		} else damping *= 8;

	}
	return { pose, loss };

}

export function solvePlanarCameraPose( corners, { width, height, aspect, fov } ) {

	if ( ! [ width, height, aspect, fov ].every( Number.isFinite ) || width <= 0 || height <= 0 ||
		aspect <= 0 || fov <= 0 || fov >= 180 ) return;
	// Normalize the world rectangle to keep translation and rotation comparable during refinement.
	const worldScale = Math.max( width, height );
	width /= worldScale;
	height /= worldScale;
	const fy = .5 / Math.tan( MathUtils.degToRad( fov ) / 2 ), fx = fy / aspect;
	const initial = initialPose( corners, width, height, fx, fy );
	if ( ! initial ) return;
	const points = [ [ -.5, .5 ], [ .5, .5 ], [ .5, -.5 ], [ -.5, -.5 ] ]
		.map( ( [ x, y ] ) => new Vector3( x * width, y * height, 0 ) );
	const result = refinePose( initial, pose => residuals( pose, points, corners, fx, fy, aspect ) );
	if ( ! result ) return;
	const { rotation, translation } = result.pose;
	// Computer-vision cameras look along +Z with Y down. Three.js cameras look along -Z with Y up.
	const cameraRotation = new Quaternion().setFromAxisAngle( new Vector3( 1, 0, 0 ), Math.PI ).multiply( rotation ).invert();
	const position = translation.clone().multiply( VIEW_CONVENTION ).negate().applyQuaternion( cameraRotation ).multiplyScalar( worldScale );
	const error = Math.sqrt( result.loss / points.length );
	if ( ! Number.isFinite( error ) || ! position.toArray().every( Number.isFinite ) ) return;
	return { position, quaternion: cameraRotation, error };

}

export function estimatePlanarCameraFOV( samples, { width, height, aspect } ) {

	const estimates = [];
	for ( const corners of samples ) {

		const h = unitToQuad( corners );
		if ( ! h ) continue;
		const x = ( h[ 0 ] - .5 * h[ 6 ] ) * aspect / width;
		const y = ( h[ 3 ] - .5 * h[ 6 ] ) / width;
		const z = h[ 6 ] / width;
		const u = ( h[ 1 ] - .5 * h[ 7 ] ) * aspect / height;
		const v = ( h[ 4 ] - .5 * h[ 7 ] ) / height;
		const w = h[ 7 ] / height;
		const length = Math.max( x * x + y * y, u * u + v * v );
		if ( length <= 0 || Math.max( z * z, w * w ) < length * 1e-4 ) continue;
		// The two rectangle directions have equal length and are orthogonal after removing the intrinsics.
		const product = ( x * u + y * v ) / length;
		const difference = ( x * x + y * y - u * u - v * v ) / length;
		const weight = product * product + difference * difference;
		if ( weight < 1e-8 ) continue;
		const inverseFocalSquared = - ( product * z * w + difference * ( z * z - w * w ) ) / ( weight * length );
		if ( inverseFocalSquared <= 0 ) continue;
		const fov = MathUtils.radToDeg( 2 * Math.atan( .5 * Math.sqrt( inverseFocalSquared ) ) );
		if ( fov >= 5 && fov <= 170 ) estimates.push( fov );

	}
	estimates.sort( ( a, b ) => a - b );
	if ( ! estimates.length ) return;
	return ( estimates[ ( estimates.length - 1 ) >> 1 ] + estimates[ estimates.length >> 1 ] ) / 2;

}
