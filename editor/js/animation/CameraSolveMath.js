import { Vector3 } from 'three';

function displaced( pose, delta ) {

	const axis = new Vector3().fromArray( delta );
	const angle = axis.length();
	const rotation = pose.rotation.clone();
	if ( angle ) rotation.premultiply( new Quaternion().setFromAxisAngle( axis.divideScalar( angle ), angle ) ).normalize();
	const translation = pose.translation.clone().add( new Vector3().fromArray( delta, 3 ) );
	return { rotation, translation };

}

export function solveCameraLinearSystem( rows ) {

	const count = rows.length;
	for ( let i = 0; i < count; i ++ ) {

		let pivot = i;
		for ( let j = i + 1; j < count; j ++ ) if ( Math.abs( rows[ j ][ i ] ) > Math.abs( rows[ pivot ][ i ] ) ) pivot = j;
		[ rows[ i ], rows[ pivot ] ] = [ rows[ pivot ], rows[ i ] ];
		const scale = rows[ i ][ i ];
		if ( ! Number.isFinite( scale ) || Math.abs( scale ) < 1e-14 ) return;
		for ( let j = i; j <= count; j ++ ) rows[ i ][ j ] /= scale;
		for ( let j = 0; j < count; j ++ ) {

			if ( j === i ) continue;
			const weight = rows[ j ][ i ];
			for ( let k = i; k <= count; k ++ ) rows[ j ][ k ] -= weight * rows[ i ][ k ];

		}

	}
	return rows.map( row => row[ count ] );

}

const dot = ( a, b ) => a.reduce( ( sum, value, index ) => sum + value * b[ index ], 0 );

export function refineCameraPose( pose, evaluate ) {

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
		const step = solveCameraLinearSystem( normal );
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
