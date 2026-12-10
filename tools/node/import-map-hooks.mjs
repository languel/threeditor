// Node resolver hooks that mirror the browser import map in editor/index.html,
// so tests can load runtime modules that import 'three' by its bare name.
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const root = path.resolve( path.dirname( new URL( import.meta.url ).pathname ), '../..' );
const file = ( relative ) => pathToFileURL( path.join( root, relative ) ).href;

const exact = {
	'three': file( 'build/three.module.js' ),
	'three/webgpu': file( 'build/three.webgpu.js' ),
	'three/tsl': file( 'build/three.tsl.js' ),
	'gaussian-splat-lite': file( 'engine/vendor/gaussian-splat-lite/gaussian-splat-lite.module.js' ),
};
const prefixes = [
	[ 'three/addons/', 'examples/jsm/' ],
	[ 'three/examples/', 'examples/' ],
];

export async function resolve( specifier, context, next ) {

	if ( exact[ specifier ] ) return { url: exact[ specifier ], shortCircuit: true };
	for ( const [ prefix, target ] of prefixes ) {

		if ( specifier.startsWith( prefix ) ) return { url: file( target + specifier.slice( prefix.length ) ), shortCircuit: true };

	}
	return next( specifier, context );

}
