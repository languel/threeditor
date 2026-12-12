import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// The site root (index.html) is a copy of editor/index.html with a <base>.
// Both must import the same EditorApp.js cache key, or the root keeps
// serving stale editor modules after an update.
test( 'root and editor pages load the same EditorApp.js version', async () => {

	const key = async path => ( await readFile( new URL( `../${ path }`, import.meta.url ), 'utf8' ) ).match( /EditorApp\.js\?v=([\w-]+)/ )?.[ 1 ];
	const root = await key( 'index.html' );
	assert.ok( root, 'index.html imports EditorApp.js with a ?v= key' );
	assert.equal( root, await key( 'editor/index.html' ) );
	assert.equal( root, await key( 'editor/js/EditorHtml.js' ) );

} );
