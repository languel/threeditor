// One-time migration: move the playback runtime out of editor/js into engine/
// and rewrite every relative import in the repository to match.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = path.resolve( process.argv[ 2 ] || '.' );
const editor = path.join( root, 'editor/js' );
const engine = path.join( root, 'engine' );
const closureList = process.argv[ 3 ];
const dry = process.argv.includes( '--dry' );

const destination = ( rel ) => {

	const special = {
		'libs/app.js': 'player/Player.js',
		'libs/app-bootstrap.js': 'player/bootstrap.js',
		'libs/acorn/acorn.mjs': 'vendor/acorn/acorn.mjs',
		'ObjectParentTransform.js': 'scene/ObjectParentTransform.js',
		'ObjectRestrictions.js': 'scene/ObjectRestrictions.js',
		'ScriptParams.js': 'scripting/ScriptParams.js',
		'P5Sketch.js': 'scripting/P5Sketch.js',
		'PostProcessing.js': 'render/PostProcessing.js',
	};
	return special[ rel ] ?? rel;

};

const moves = new Map(); // old absolute -> new absolute
for ( const rel of fs.readFileSync( closureList, 'utf8' ).split( '\n' ).filter( Boolean ) ) {

	moves.set( path.join( editor, rel ), path.join( engine, destination( rel ) ) );

}
moves.set( path.join( editor, 'libs/app/index.html' ), path.join( engine, 'player/index.html' ) );
moves.set( path.join( editor, 'libs/gaussian-splat-lite.module.js' ), path.join( engine, 'vendor/gaussian-splat-lite/gaussian-splat-lite.module.js' ) );
moves.set( path.join( editor, 'libs/GAUSSIAN-SPLAT-LITE-LICENSE.txt' ), path.join( engine, 'vendor/gaussian-splat-lite/LICENSE.txt' ) );
for ( const name of [ 'LICENSE', 'README.md' ] ) moves.set( path.join( editor, 'rigging/vendor/rapier', name ), path.join( engine, 'rigging/vendor/rapier', name ) );

// Source files whose imports may need rewriting.
const skip = [ 'build', 'examples/jsm', 'node_modules', '.git', 'editor/js/libs/codemirror', 'editor/js/libs/esbuild-wasm', 'editor/js/libs/ternjs', 'editor/js/libs/tern-threejs', 'editor/js/libs/openvdb', '.playwright-mcp' ];
const sources = [];
( function walk( dir ) {

	for ( const entry of fs.readdirSync( dir, { withFileTypes: true } ) ) {

		const full = path.join( dir, entry.name );
		const rel = path.relative( root, full );
		if ( skip.some( s => rel === s || rel.startsWith( s + '/' ) ) ) continue;
		if ( entry.isDirectory() ) walk( full );
		else if ( /\.(m?js|cjs|html)$/.test( entry.name ) && ! /\.min\.js$/.test( entry.name ) && ! full.endsWith( 'acorn.mjs' ) && ! full.includes( 'rapier.mjs' ) && ! full.includes( 'gaussian-splat-lite.module.js' ) ) sources.push( full );

	}

} )( root );

const pattern = /(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|new URL\(\s*)(['"])(\.{1,2}\/[^'"\n]+)\2/g;
let changedFiles = 0, changedSpecifiers = 0;
const output = new Map();
for ( const file of sources ) {

	const text = fs.readFileSync( file, 'utf8' );
	const newFile = moves.get( file ) ?? file;
	const next = text.replace( pattern, ( match, lead, quote, spec ) => {

		const [ bare, query = '' ] = spec.split( /(?=\?)/ );
		const target = path.resolve( path.dirname( file ), bare );
		const movedTarget = moves.get( target );
		const finalTarget = movedTarget ?? target;
		if ( ! movedTarget && newFile === file ) return match;
		let rel = path.relative( path.dirname( newFile ), finalTarget ).split( path.sep ).join( '/' );
		if ( ! rel.startsWith( '.' ) ) rel = './' + rel;
		const inEngine = finalTarget.startsWith( engine + path.sep );
		const result = lead + quote + rel + ( inEngine ? '' : query ) + quote;
		if ( result !== match ) changedSpecifiers ++;
		return result;

	} );
	if ( next !== text || newFile !== file ) output.set( file, next );
	if ( next !== text ) changedFiles ++;

}

console.log( `moves ${ moves.size }, files rewritten ${ changedFiles }, specifiers ${ changedSpecifiers }` );
if ( dry ) process.exit( 0 );

for ( const [ from, to ] of moves ) {

	fs.mkdirSync( path.dirname( to ), { recursive: true } );
	execFileSync( 'git', [ 'mv', from, to ], { cwd: root } );

}
for ( const [ file, text ] of output ) fs.writeFileSync( moves.get( file ) ?? file, text );
