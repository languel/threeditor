import { DataTexture, DefaultLoadingManager, FloatType, LinearFilter, NoColorSpace, RGBAFormat, SRGBColorSpace, Texture, TextureLoader } from 'three';
import { compositorAssetURL } from './CompositorNodes.js?v=movie-landmarks';

const defaultAssetSource = path => DefaultLoadingManager.resolveURL( compositorAssetURL( path ) );

async function loadUVMap( url, path, signal ) {

	const response = await fetch( url, { signal } );
	if ( ! response.ok ) throw new Error( 'UV map request failed: ' + response.status );
	if ( /\.exr$/i.test( path ) ) {

		const { EXRLoader } = await import( 'three/addons/loaders/EXRLoader.js' );
		const { data, width, height, format, type, header } =
			new EXRLoader().setDataType( FloatType ).setOutputFormat( RGBAFormat ).parse( await response.arrayBuffer() );
		const channels = new Set( header.channels.map( channel => channel.name ) );
		if ( ! [ 'R', 'G', 'B' ].every( name => channels.has( name ) ) ) throw new Error( 'An OpenEXR UV map needs RGB or RGBA channels.' );
		for ( let offset = 0; offset < data.length; offset += 4 ) {

			if ( ! Number.isFinite( data[ offset ] ) || ! Number.isFinite( data[ offset + 1 ] ) ) data[ offset ] = data[ offset + 1 ] = -1e30;
			data[ offset + 3 ] = Number.isFinite( data[ offset + 3 ] ) ? Math.min( 1, Math.max( 0, data[ offset + 3 ] ) ) : 0;

		}
		const texture = new DataTexture( data, width, height, format, type );
		texture.colorSpace = NoColorSpace;
		texture.needsUpdate = true;
		return texture;

	}
	// Store the first row at V=0 like an EXR DataTexture. Bypass browser
	// color conversion and premultiplication so RG remains coordinate data.
	const bitmap = await createImageBitmap( await response.blob(), {
		imageOrientation: 'flipY', colorSpaceConversion: 'none', premultiplyAlpha: 'none'
	} );
	const texture = new Texture( bitmap );
	texture.flipY = false;
	texture.colorSpace = NoColorSpace;
	texture.generateMipmaps = false;
	texture.minFilter = LinearFilter;
	texture.needsUpdate = true;
	return texture;

}

function releaseTexture( texture ) {

	texture?.dispose();
	texture?.image?.close?.();

}

export class CompositorImages {

	constructor( source, onReady ) {

		this.source = source ?? defaultAssetSource;
		this.onReady = onReady;
		this.entries = new Map();
		this.uvMaps = new Map();
		this.loader = new TextureLoader();

	}

	setSource( source ) {

		this.keep( new Set() );
		this.source = source ?? defaultAssetSource;

	}

	record( path, data = false ) {

		if ( ! path ) return;
		const entries = data ? this.uvMaps : this.entries;
		const source = this.source( path );
		const existing = entries.get( path );
		if ( existing && existing.source === source ) return existing;
		if ( existing ) this.remove( entries, path );
		if ( ! source ) return;
		const entry = { source, ready: false };
		entries.set( path, entry );
		const local = typeof source !== 'string';
		const url = local ? URL.createObjectURL( source ) : source;
		entry.pending = new Promise( resolve => {

			let finished = false;
			const controller = data ? new AbortController() : null;
			const timeout = setTimeout( () => finish( false, new Error( 'Image load timed out.' ) ), 15000 );
			const finish = ( ready, error ) => {

				if ( finished ) return;
				finished = true;
				clearTimeout( timeout );
				if ( ! ready ) controller?.abort();
				if ( local ) URL.revokeObjectURL( url );
				entry.ready = ready;
				if ( entries.get( path ) === entry ) {

					if ( error ) console.warn( 'Could not load compositor image ' + path, error );
					this.onReady?.();

				}
				resolve();

			};
			entry.cancel = () => finish( false );
			if ( data ) {

				loadUVMap( url, path, controller.signal ).then( texture => {

					if ( finished ) return releaseTexture( texture );
					entry.texture = texture;
					finish( true );

				}, error => finish( false, error ) );

			} else {

				entry.texture = this.loader.load( url, () => finish( true ), undefined, error => finish( false, error ) );
				entry.texture.colorSpace = SRGBColorSpace;
				entry.texture.generateMipmaps = false;
				entry.texture.minFilter = LinearFilter;

			}

		} );
		return entry;

	}

	emptyTexture() {

		if ( ! this.empty ) {

			this.empty = new DataTexture( new Uint8Array( 4 ), 1, 1 );
			this.empty.needsUpdate = true;

		}
		return this.empty;

	}

	texture( path ) {

		const entry = this.record( path );
		return entry?.ready ? entry.texture : this.emptyTexture();

	}

	uvMap( path, origin, alpha ) {

		const entry = this.record( path, true );
		return {
			texture: entry?.ready ? entry.texture : this.emptyTexture(),
			raw: true, flipV: origin === 'Top Left', ignoreAlpha: Boolean( entry?.ready && alpha === 'Ignore' )
		};

	}

	async prepare( paths, maps ) {

		await Promise.all( [
			...Array.from( paths, path => this.record( path )?.pending ),
			...Array.from( maps, path => this.record( path, true )?.pending )
		] );

	}

	keep( paths, maps = new Set() ) {

		for ( const path of this.entries.keys() ) if ( ! paths.has( path ) ) this.remove( this.entries, path );
		for ( const path of this.uvMaps.keys() ) if ( ! maps.has( path ) ) this.remove( this.uvMaps, path );

	}

	remove( entries, path ) {

		const entry = entries.get( path );
		entries.delete( path );
		entry.cancel();
		releaseTexture( entry.texture );

	}

	dispose() {

		this.keep( new Set() );
		this.empty?.dispose();
		this.empty = null;

	}

}
