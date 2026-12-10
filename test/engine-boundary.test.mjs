import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

// The engine must run without the editor. Every import it makes stays inside
// engine/ or names a package the host supplies through its import map.
const root = resolve( dirname( fileURLToPath( import.meta.url ) ), '..' );
const engine = join( root, 'engine' );
const vendor = join( engine, 'vendor' ) + sep;
const hostPackages = [ 'three', 'three/webgpu', 'three/tsl', 'gaussian-splat-lite' ];
const hostPrefixes = [ 'three/addons/' ];

function engineFiles( dir = engine ) {

	return readdirSync( dir, { withFileTypes: true } ).flatMap( entry => {

		const full = join( dir, entry.name );
		if ( entry.isDirectory() ) return full.includes( `${ sep }vendor${ sep }` ) || full.endsWith( `${ sep }vendor` ) ? [] : engineFiles( full );
		return /\.m?js$/.test( entry.name ) ? [ full ] : [];

	} );

}

function specifiers( source ) {

	const pattern = /(?:\bfrom\s*|\bimport\s*\(\s*|^\s*import\s+)(['"])([^'"\n]+)\1/gm;
	return [ ...source.matchAll( pattern ) ].map( match => match[ 2 ] );

}

test( 'engine modules import only engine files and host packages', () => {

	const violations = [];
	for ( const file of engineFiles() ) {

		for ( const specifier of specifiers( readFileSync( file, 'utf8' ) ) ) {

			const where = relative( root, file ) + ' → ' + specifier;
			if ( /^\.{1,2}\//.test( specifier ) ) {

				const target = resolve( dirname( file ), specifier.split( '?' )[ 0 ] );
				if ( ! target.startsWith( engine + sep ) ) violations.push( where + ' (leaves engine/)' );
				if ( specifier.includes( '?' ) ) violations.push( where + ' (query strings create duplicate module instances)' );

			} else if ( ! hostPackages.includes( specifier ) && ! hostPrefixes.some( prefix => specifier.startsWith( prefix ) ) ) {

				violations.push( where + ' (not a host package)' );

			}

		}

	}
	assert.deepEqual( violations, [] );

} );

test( 'engine modules do not reach into editor UI', () => {

	const offenders = engineFiles().filter( file => ! file.startsWith( vendor ) )
		.filter( file => /\beditor\.(signals|execute|select)\b|\bUIPanel\b|libs\/ui(\.three)?\.js/.test( readFileSync( file, 'utf8' ) ) )
		.map( file => relative( root, file ) );
	assert.deepEqual( offenders, [] );

} );

test( 'the public entry loads in Node and exposes the documented API', async () => {

	const api = await import( '../engine/index.js' );
	for ( const name of [ 'Engine', 'Player', 'playApp', 'Recorder', 'ScriptHost', 'StreamRouter', 'TimelineRuntime', 'timelineData' ] ) {

		assert.ok( api[ name ], name + ' is exported' );

	}

} );
