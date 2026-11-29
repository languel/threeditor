import { DataTexture, DataUtils, HalfFloatType, LinearFilter, RGBAFormat } from 'three';
import { rasterizeUVWarp } from './UVWarp.js?v=optical-pointer';

export class UVWarpTextures {

	constructor() {

		this.textures = new Map();

	}

	get( warp, width, height ) {

		const scale = Math.min( 1, 1536 / Math.max( width, height ) );
		const w = Math.max( 1, Math.round( width * scale ) );
		const h = Math.max( 1, Math.round( height * scale ) );
		const key = w + 'x' + h;
		let sizes = this.textures.get( warp );
		let texture = sizes?.get( key );
		if ( ! texture ) {

			const data = rasterizeUVWarp( warp, w, h );
			const half = new Uint16Array( data.length );
			for ( let i = 0; i < data.length; i ++ ) half[ i ] = DataUtils.toHalfFloat( data[ i ] );
			texture = new DataTexture( half, w, h, RGBAFormat, HalfFloatType );
			texture.minFilter = texture.magFilter = LinearFilter;
			texture.needsUpdate = true;
			if ( ! sizes ) {

				if ( this.textures.size === 4 ) {

					const oldest = this.textures.keys().next().value;
					for ( const stale of this.textures.get( oldest ).values() ) stale.dispose();
					this.textures.delete( oldest );

				}
				this.textures.set( warp, sizes = new Map() );

			}
			if ( sizes.size === 2 ) {

				const oldest = sizes.keys().next().value;
				sizes.get( oldest ).dispose();
				sizes.delete( oldest );

			}
			sizes.set( key, texture );

		}
		return texture;

	}

	dispose() {

		for ( const sizes of this.textures.values() ) for ( const texture of sizes.values() ) texture.dispose();
		this.textures.clear();

	}

}
