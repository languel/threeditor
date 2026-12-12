#!/usr/bin/env node
// A static server for developing plugins and project folders.
//
//   node tools/serve.mjs [folder] [--port 8000]
//
// Unlike python3 -m http.server it sends CORS headers, so the hosted editor
// (https://languel.github.io/threeditor/) can load plugins from
// http://localhost, and it disables caching, so Reload and Watch always get
// the file you just saved.

import { createServer } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { option } from './cli-options.mjs';

const root = resolve( process.argv.slice( 2 ).find( ( arg, i, all ) => ! arg.startsWith( '--' ) && ! all[ i - 1 ]?.startsWith( '--' ) ) ?? '.' );
const port = Number( option( 'port' ) ?? 8000 );
const types = {
	'.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css',
	'.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.gif': 'image/gif',
	'.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.wasm': 'application/wasm', '.mp4': 'video/mp4', '.webm': 'video/webm',
	'.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.webmanifest': 'application/manifest+json'
};

createServer( ( request, response ) => {

	response.setHeader( 'Access-Control-Allow-Origin', '*' );
	response.setHeader( 'Cache-Control', 'no-store' );
	if ( request.method === 'OPTIONS' ) return response.end();
	let path = normalize( join( root, decodeURIComponent( new URL( request.url, 'http://x' ).pathname ) ) );
	if ( path !== root && ! path.startsWith( root + sep ) ) {

		response.statusCode = 403;
		return response.end();

	}
	try {

		if ( statSync( path ).isDirectory() ) path = join( path, 'index.html' );
		statSync( path );

	} catch {

		response.statusCode = 404;
		return response.end( 'Not found' );

	}
	response.setHeader( 'Content-Type', types[ extname( path ).toLowerCase() ] ?? 'application/octet-stream' );
	createReadStream( path ).pipe( response );

} ).listen( port, () => console.log( `Serving ${ root } at http://localhost:${ port }/` ) );
