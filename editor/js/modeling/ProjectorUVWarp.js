// Projector scripts embed this function and rasterizeUVWarp in playable output.
export function drawUVCalibration( ctx, cache, warp, x, y, width, height ) {

	const left = Math.round( x ), top = Math.round( y );
	const w = Math.max( 1, Math.round( x + width ) - left );
	const h = Math.max( 1, Math.round( y + height ) - top );
	if ( cache.warp !== warp || cache.width !== w || cache.height !== h ) {

		cache.canvas ??= document.createElement( 'canvas' );
		cache.canvas.width = cache.width = w;
		cache.canvas.height = cache.height = h;
		cache.ctx ??= cache.canvas.getContext( '2d', { alpha: false, willReadFrequently: true } );
		cache.output = cache.ctx.createImageData( w, h );
		cache.map = rasterizeUVWarp( warp, w, h );
		cache.warp = warp;
		cache.linear ??= Float32Array.from( { length: 256 }, ( _, i ) =>
			i <= 10 ? i / 255 / 12.92 : ( ( i / 255 + .055 ) / 1.055 ) ** 2.4 );
		cache.srgb ??= Uint8Array.from( { length: 4096 }, ( _, i ) => {

			const value = i / 4095;
			return Math.round( 255 * ( value <= .0031308 ? 12.92 * value : 1.055 * value ** ( 1 / 2.4 ) - .055 ) );

		} );

	}
	const { ctx: scratch, map, output, linear, srgb } = cache;
	scratch.drawImage( ctx.canvas, x, y, width, height, 0, 0, w, h );
	const { data: source } = scratch.getImageData( 0, 0, w, h );
	const { data: result } = output;
	const stride = w * 4;
	for ( let row = 0; row < h; row ++ ) {

		const offset = row * stride;
		const mapRow = ( h - 1 - row ) * stride;
		for ( let column = 0; column < stride; column += 4 ) {

			const pixel = offset + column, sample = mapRow + column;
			result[ pixel + 3 ] = 255;
			const gain = map[ sample + 2 ];
			if ( gain <= 0 ) {

				result[ pixel ] = result[ pixel + 1 ] = result[ pixel + 2 ] = 0;
				continue;

			}
			const sx = Math.max( 0, Math.min( w - 1, map[ sample ] * w - .5 ) );
			const sy = Math.max( 0, Math.min( h - 1, ( 1 - map[ sample + 1 ] ) * h - .5 ) );
			const ix = Math.floor( sx ), iy = Math.floor( sy );
			const dx = sx - ix, dy = sy - iy;
			const a = iy * stride + ix * 4;
			const b = ix + 1 < w ? a + 4 : a;
			const next = iy + 1 < h ? stride : 0;
			for ( let channel = 0; channel < 3; channel ++ ) {

				const near = linear[ source[ a + channel ] ] * ( 1 - dx ) + linear[ source[ b + channel ] ] * dx;
				const far = linear[ source[ a + next + channel ] ] * ( 1 - dx ) + linear[ source[ b + next + channel ] ] * dx;
				result[ pixel + channel ] = srgb[ Math.min( 4095, Math.round( ( near * ( 1 - dy ) + far * dy ) * gain * 4095 ) ) ];

			}

		}

	}
	ctx.putImageData( output, left, top );

}
