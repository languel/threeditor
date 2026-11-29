export const LENS_PROJECTIONS = [
	'Perspective', 'Equirectangular', 'Central Cylindrical', 'Fisheye Equidistant', 'Fisheye Equisolid',
	'Fisheye Stereographic', 'Fisheye Orthographic', 'Mirror Ball', 'Fisheye Polynomial'
];

export const lensDirectionGLSL = `
	uniform float lensModel, lensAspect, lensHFov, lensVFov, lensFov;
	uniform vec2 principal;
	uniform vec3 lensYaw, lensPitch, lensRoll;
	uniform vec4 lensPolynomial;
	uniform float lensK4;
	vec4 lensDirection( vec2 uv ) {
		const float pi = 3.14159265359;
		vec2 p = 2.0 * ( uv - vec2( 0.5 ) - principal );
		vec3 direction;
		float coverage = 1.0;
		if ( lensModel < 0.5 ) {
			direction = normalize( vec3( p.x * lensAspect, p.y, -1.0 / tan( lensVFov * 0.5 ) ) );
		} else if ( lensModel < 2.5 ) {
			float longitude = p.x * lensHFov * 0.5;
			float latitude = lensModel < 1.5 ? p.y * lensVFov * 0.5 : atan( p.y * tan( lensVFov * 0.5 ) );
			coverage = ( abs( longitude ) <= pi && abs( latitude ) <= pi * 0.5 ) ? 1.0 : 0.0;
			direction = vec3( sin( longitude ) * cos( latitude ), sin( latitude ), -cos( longitude ) * cos( latitude ) );
		} else {
			p *= vec2( max( lensAspect, 1.0 ), max( 1.0 / lensAspect, 1.0 ) );
			float r = length( p );
			float q = min( r, 1.0 );
			float halfFov = lensFov * 0.5;
			float theta = q * halfFov;
			if ( lensModel == 4.0 || lensModel == 7.0 ) theta = 2.0 * asin( q * sin( halfFov * 0.5 ) );
			if ( lensModel == 5.0 ) theta = 2.0 * atan( q * tan( min( halfFov, pi - 0.001 ) * 0.5 ) );
			if ( lensModel == 6.0 ) theta = asin( q * sin( min( halfFov, pi * 0.5 ) ) );
			if ( lensModel == 8.0 ) theta = dot( lensPolynomial, vec4( 1.0, q, q*q, q*q*q ) ) + lensK4 * q*q*q*q;
			coverage = ( r <= 1.0 && theta >= 0.0 && theta <= halfFov + 1e-6 ) ? 1.0 : 0.0;
			direction = vec3( p * sin( theta ) / max( r, 1e-8 ), -cos( theta ) );
		}
		direction.xy = vec2( dot( direction.xy, vec2( lensRoll.x, -lensRoll.y ) ), dot( direction.xy, lensRoll.yz ) );
		direction.yz = vec2( dot( direction.yz, vec2( lensPitch.x, -lensPitch.y ) ), dot( direction.yz, lensPitch.yz ) );
		direction.xz = vec2( dot( direction.xz, vec2( lensYaw.x, -lensYaw.y ) ), dot( direction.xz, lensYaw.yz ) );
		return vec4( direction, coverage );
	}
	vec2 panoramaUV( vec3 direction ) {
		const float pi = 3.14159265359;
		return vec2( fract( atan( direction.x, -direction.z ) / ( 2.0 * pi ) + 0.5 ),
			asin( clamp( direction.y, -1.0, 1.0 ) ) / pi + 0.5 );
	}
`;

export const brownLensGLSL = `
	uniform vec3 radial;
	uniform vec2 tangential;
	uniform float lensAspect, distort;
	uniform vec2 principal;
	vec2 brownMap( vec2 point ) {
		float x = point.x, y = point.y;
		float r2 = dot( point, point );
		float s = 1.0 + r2 * ( radial.x + r2 * ( radial.y + r2 * radial.z ) );
		float p1 = tangential.x, p2 = tangential.y;
		return point * s + vec2( 2.0 * p1 * x * y + p2 * ( r2 + 2.0 * x * x ),
			p1 * ( r2 + 2.0 * y * y ) + 2.0 * p2 * x * y );
	}
	vec2 brownSample( vec2 uv ) {
		vec2 center = vec2( 0.5 ) + principal;
		vec2 scale = vec2( 2.0 * lensAspect, 2.0 );
		vec2 target = ( uv - center ) * scale;
		vec2 p = brownMap( target );
		if ( distort > 0.5 ) {
			p = target;
			for ( int i = 0; i < 8; i++ ) {
				vec2 value = brownMap( p );
				vec2 dx = ( brownMap( p + vec2( 0.0001, 0.0 ) ) - value ) * 10000.0;
				vec2 dy = ( brownMap( p + vec2( 0.0, 0.0001 ) ) - value ) * 10000.0;
				float d = dx.x * dy.y - dx.y * dy.x;
				if ( abs( d ) < 1e-7 ) break;
				vec2 e = value - target;
				p -= clamp( vec2( dy.y * e.x - dy.x * e.y, dx.x * e.y - dx.y * e.x ) / d, -0.25, 0.25 );
			}
			if ( length( brownMap( p ) - target ) > 0.002 ) return vec2( -1.0 );
		}
		return p / scale + center;
	}
`;

export function lensDirectionTSL( tsl, coord, lens ) {

	const { vec2, vec3, vec4, float, Fn, If, sin, cos, tan, asin, atan, max, min, step } = tsl;
	const { lensModel, lensAspect, lensHFov, lensVFov, lensFov, principal, lensYaw, lensPitch, lensRoll,
		lensPolynomial, lensK4 } = lens;
	return Fn( () => {

		const pi = Math.PI;
		const p = coord.sub( .5 ).sub( principal ).mul( 2 );
		const direction = vec3( 0, 0, -1 ).toVar();
		const coverage = float( 1 ).toVar();
		If( lensModel.lessThan( .5 ), () => {

			direction.assign( vec3( p.x.mul( lensAspect ), p.y, tan( lensVFov.mul( .5 ) ).reciprocal().negate() ).normalize() );

		} ).ElseIf( lensModel.lessThan( 2.5 ), () => {

			const longitude = p.x.mul( lensHFov ).mul( .5 );
			const latitude = lensModel.lessThan( 1.5 ).select( p.y.mul( lensVFov ).mul( .5 ), atan( p.y.mul( tan( lensVFov.mul( .5 ) ) ) ) );
			coverage.assign( step( longitude.abs(), pi ).mul( step( latitude.abs(), pi * .5 ) ) );
			direction.assign( vec3( sin( longitude ).mul( cos( latitude ) ), sin( latitude ), cos( longitude ).mul( cos( latitude ) ).negate() ) );

		} ).Else( () => {

			const h = p.mul( vec2( max( lensAspect, 1 ), max( lensAspect.reciprocal(), 1 ) ) );
			const r = h.length();
			const q = min( r, 1 );
			const half = lensFov.mul( .5 );
			const theta = q.mul( half ).toVar();
			If( lensModel.equal( 4 ).or( lensModel.equal( 7 ) ), () => {

				theta.assign( asin( q.mul( sin( half.mul( .5 ) ) ) ).mul( 2 ) );

			} ).ElseIf( lensModel.equal( 5 ), () => {

				theta.assign( atan( q.mul( tan( min( half, pi - .001 ).mul( .5 ) ) ) ).mul( 2 ) );

			} ).ElseIf( lensModel.equal( 6 ), () => {

				theta.assign( asin( q.mul( sin( min( half, pi * .5 ) ) ) ) );

			} ).ElseIf( lensModel.equal( 8 ), () => {

				theta.assign( lensPolynomial.dot( vec4( 1, q, q.mul( q ), q.pow( 3 ) ) ).add( lensK4.mul( q.pow( 4 ) ) ) );

			} );
			coverage.assign( step( r, 1 ).mul( step( 0, theta ) ).mul( step( theta, half.add( 1e-6 ) ) ) );
			direction.assign( vec3( h.mul( sin( theta ) ).div( max( r, 1e-8 ) ), cos( theta ).negate() ) );

		} );
		const rotate = ( p, m ) => vec2( p.dot( vec2( m.x, m.y.negate() ) ), p.dot( m.yz ) );
		direction.xy.assign( rotate( direction.xy, lensRoll ) );
		direction.yz.assign( rotate( direction.yz, lensPitch ) );
		direction.xz.assign( rotate( direction.xz, lensYaw ) );
		return vec4( direction, coverage );

	} )();

}

export function brownSampleTSL( tsl, coord, lens ) {

	const { vec2, Fn, If, max } = tsl;
	const { radial, tangential, lensAspect, principal, distort } = lens;
	const map = point => {

		const { x, y } = point;
		const r2 = point.dot( point ), { x: p1, y: p2 } = tangential;
		const gain = r2.mul( radial.x.add( r2.mul( radial.y.add( r2.mul( radial.z ) ) ) ) ).add( 1 );
		return point.mul( gain ).add( vec2(
			p1.mul( x ).mul( y ).mul( 2 ).add( p2.mul( r2.add( x.mul( x ).mul( 2 ) ) ) ),
			p1.mul( r2.add( y.mul( y ).mul( 2 ) ) ).add( p2.mul( x ).mul( y ).mul( 2 ) )
		) );

	};
	return Fn( () => {

		const center = principal.add( .5 );
		const scale = vec2( lensAspect.mul( 2 ), 2 );
		const target = coord.sub( center ).mul( scale );
		const p = map( target ).toVar();
		const valid = vec2( 1, 1 ).toVar();
		If( distort.greaterThan( .5 ), () => {

			p.assign( target );
			for ( let i = 0; i < 8; i++ ) {

				const value = map( p ).toVar();
				const dx = map( p.add( vec2( .0001, 0 ) ) ).sub( value ).mul( 10000 );
				const dy = map( p.add( vec2( 0, .0001 ) ) ).sub( value ).mul( 10000 );
				const det = dx.x.mul( dy.y ).sub( dx.y.mul( dy.x ) );
				const divisor = det.sign().mul( max( det.abs(), 1e-7 ) );
				const e = value.sub( target );
				If( det.abs().greaterThan( 1e-7 ), () => p.subAssign( vec2(
					dy.y.mul( e.x ).sub( dy.x.mul( e.y ) ),
					dx.x.mul( e.y ).sub( dx.y.mul( e.x ) )
				).div( divisor ).clamp( -.25, .25 ) ) );

			}
			If( map( p ).sub( target ).length().greaterThan( .002 ), () => valid.assign( vec2( 0 ) ) );

		} );
		return valid.x.greaterThan( .5 ).select( p.div( scale ).add( center ), vec2( -1 ) );

	} )();

}
