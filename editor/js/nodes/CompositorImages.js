import { DataTexture, LinearFilter, SRGBColorSpace, TextureLoader } from 'three';
import { compositorAssetURL } from './CompositorNodes.js?v=surface-compositing';

export class CompositorImages {

	constructor( source, onReady ) {

		this.source = source ?? compositorAssetURL;
		this.onReady = onReady;
		this.entries = new Map();
		this.loader = new TextureLoader();

	}

	setSource( source ) {

		this.keep( new Set() );
		this.source = source ?? compositorAssetURL;

	}

	record( path ) {

		if ( ! path ) return;
		const source = this.source( path );
		const existing = this.entries.get( path );
		if ( existing?.source === source ) return existing;
		if ( existing ) this.remove( path );
		if ( ! source ) return;
		const entry = { source, ready: false };
		this.entries.set( path, entry );
		const local = typeof source !== 'string';
		const url = local ? URL.createObjectURL( source ) : source;
		entry.pending = new Promise( resolve => {

			let finished = false;
			const timeout = setTimeout( () => finish( false, new Error( 'Image load timed out.' ) ), 15000 );
			const finish = ( ready, error ) => {

				if ( finished ) return;
				finished = true;
				clearTimeout( timeout );
				if ( local ) URL.revokeObjectURL( url );
				entry.ready = ready;
				if ( this.entries.get( path ) === entry ) {

					if ( error ) console.warn( 'Could not load compositor image ' + path, error );
					this.onReady?.();

				}
				resolve();

			};
			entry.cancel = () => finish( false );
			entry.texture = this.loader.load( url, () => finish( true ), undefined, error => finish( false, error ) );
			entry.texture.colorSpace = SRGBColorSpace;
			entry.texture.generateMipmaps = false;
			entry.texture.minFilter = LinearFilter;

		} );
		return entry;

	}

	texture( path ) {

		const entry = this.record( path );
		if ( entry?.ready ) return entry.texture;
		if ( ! this.empty ) {

			this.empty = new DataTexture( new Uint8Array( 4 ), 1, 1 );
			this.empty.needsUpdate = true;

		}
		return this.empty;

	}

	async prepare( paths ) {

		await Promise.all( [ ...paths ].map( path => this.record( path )?.pending ) );

	}

	keep( paths ) {

		for ( const path of this.entries.keys() ) if ( ! paths.has( path ) ) this.remove( path );

	}

	remove( path ) {

		const entry = this.entries.get( path );
		this.entries.delete( path );
		entry.cancel();
		entry.texture.dispose();

	}

	dispose() {

		this.keep( new Set() );
		this.empty?.dispose();
		this.empty = null;

	}

}
