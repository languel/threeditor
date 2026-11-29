function patchValue( frame, x, y ) {

	const left = Math.floor( x ), top = Math.floor( y );
	const row = top * frame.width + left;
	const fx = x - left, fy = y - top;
	const values = frame.pixels;
	const a = values[ row ], b = values[ row + frame.width ];
	return ( a + ( values[ row + 1 ] - a ) * fx ) * ( 1 - fy ) +
		( b + ( values[ row + frame.width + 1 ] - b ) * fx ) * fy;

}

export function movieFeaturePattern( frame, x, y, radius ) {

	if ( x - radius < 0 || x + radius >= frame.width - 1 ||
		y - radius < 0 || y + radius >= frame.height - 1 ) return;
	const points = [];
	for ( let dy = -radius; dy <= radius; dy ++ ) {

		for ( let dx = -radius; dx <= radius; dx ++ ) points.push( { dx, dy, value: patchValue( frame, x + dx, y + dy ) } );

	}
	const coarse = points.filter( point => point.dx % 2 === 0 && point.dy % 2 === 0 );
	function normalize( samples ) {

		const mean = samples.reduce( ( sum, point ) => sum + point.value, 0 ) / samples.length;
		let square = 0;
		const weights = samples.map( point => {

			const weight = point.value - mean;
			square += weight * weight;
			return { dx: point.dx, dy: point.dy, weight };

		} );
		return { weights, square };

	}
	const fine = normalize( points );
	if ( fine.square / points.length < 16 ) return;
	return { fine, coarse: normalize( coarse ), radius };

}

export function matchMovieFeature( frame, pattern, centerX, centerY, searchRadius ) {

	const { width, height, pixels } = frame;
	const { fine, coarse, radius } = pattern;
	const x = Math.round( centerX ), y = Math.round( centerY );
	const xmin = Math.max( radius, x - searchRadius ), xmax = Math.min( width - radius - 1, x + searchRadius );
	const ymin = Math.max( radius, y - searchRadius ), ymax = Math.min( height - radius - 1, y + searchRadius );
	const score = ( cx, cy, { weights, square } ) => {

		const origin = cy * width + cx, n = weights.length;
		let sum = 0, sumSq = 0, dot = 0;
		for ( const { dx, dy, weight } of weights ) {

			const value = pixels[ origin + dy * width + dx ];
			sum += value;
			sumSq += value * value;
			dot += value * weight;

		}
		const variance = sumSq - sum * sum / n;
		return variance > n * 8 && square > 0 ? dot / Math.sqrt( variance * square ) : -1;

	};
	let best;
	function compare( x, y, template ) {

		const confidence = score( x, y, template );
		const merit = confidence - Math.hypot( x - centerX, y - centerY ) * .00005;
		if ( ! best || merit > best.merit ) best = { x, y, confidence, merit };

	}
	for ( let cy = ymin; cy <= ymax; cy += 2 ) for ( let cx = xmin; cx <= xmax; cx += 2 ) compare( cx, cy, coarse );
	if ( ! best ) return;
	const candidate = best;
	best = undefined;
	for ( let cy = Math.max( ymin, candidate.y - 2 ); cy <= Math.min( ymax, candidate.y + 2 ); cy ++ ) {

		for ( let cx = Math.max( xmin, candidate.x - 2 ); cx <= Math.min( xmax, candidate.x + 2 ); cx ++ ) compare( cx, cy, fine );

	}
	const peak = ( before, current, after ) => {

		const denom = before - 2 * current + after;
		return denom < -1e-6 ? Math.max( -.5, Math.min( .5, ( before - after ) / ( 2 * denom ) ) ) : 0;

	};
	const sx = best.x > xmin && best.x < xmax ? peak( score( best.x - 1, best.y, fine ), best.confidence, score( best.x + 1, best.y, fine ) ) : 0;
	const sy = best.y > ymin && best.y < ymax ? peak( score( best.x, best.y - 1, fine ), best.confidence, score( best.x, best.y + 1, fine ) ) : 0;
	return { x: best.x + sx, y: best.y + sy, confidence: Math.max( 0, Math.min( best.confidence, 1 ) ) };

}
