import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { GUIDES, VIEW_TOPICS } from '../editor/js/help/HelpGuides.js';
import { excerpt, findByKeys, findPassages, keysOf, parseGuide, renderMarkdown, searchTopics, slug } from '../editor/js/help/HelpText.js';

const read = file => readFileSync( new URL( '../docs/' + file, import.meta.url ), 'utf8' );
const topics = GUIDES.flatMap( ( [ file, section ] ) => parseGuide( file, section, read( file ) ) );
const ids = new Set( topics.map( topic => topic.id ) );

test( 'every editor and every link between the guides has a help topic', () => {

	for ( const [ view, id ] of Object.entries( VIEW_TOPICS ) ) assert.ok( ids.has( id ), view + ': ' + id );
	const headings = new Set( GUIDES.flatMap( ( [ file ] ) => [ file, ...[ ...read( file ).matchAll( /^#{1,6} (.*)/gm ) ].map( ( [ , title ] ) => file + '#' + slug( title ) ) ] ) );
	for ( const [ file ] of GUIDES ) for ( const [ , address ] of read( file ).matchAll( /\]\(((?:[\w-]+\.md)?(?:#[\w-]+)?)\)/g ) )
		assert.ok( headings.has( address.startsWith( '#' ) ? file + address : address ), file + ' → ' + address );

} );

test( 'the help finds what a person looks for', () => {

	const first = query => searchTopics( topics, query )[ 0 ]?.id;
	assert.equal( first( 'curve editor' ), VIEW_TOPICS.curves );
	assert.equal( first( 'midi clock' ), 'editor-reference.md#midi-clock-and-controllers' );
	assert.equal( first( 'publish' ), 'interactive-scenes.md#publish' );
	assert.ok( searchTopics( topics, 'loop seamlessly' ).slice( 0, 3 ).some( topic => topic.id === 'interactive-scenes.md#refine-motion' ) );
	assert.deepEqual( searchTopics( topics, 'qqqxyz' ), [] );
	assert.match( excerpt( topics.find( topic => topic.id === VIEW_TOPICS.dope ), 'keys' ), /key/i );

} );

test( 'a button is explained by the sentences that name it', () => {

	const said = findPassages( topics, 'Start and Stop on the Beat' );
	assert.equal( said[ 0 ].topic.id, 'interactive-scenes.md#music-and-tempo' );
	assert.match( said[ 0 ].text, /Ableton/ );
	assert.match( findPassages( topics, 'Auto Key' )[ 0 ].text, /playhead/ );
	assert.deepEqual( findPassages( topics, 'No such button' ), [] );

} );

test( 'guides are drawn as text, never as markup of their own', () => {

	assert.deepEqual( keysOf( 'Ctrl+Shift+Space' ), [ 'Ctrl', 'Shift', 'Space' ] );
	assert.equal( keysOf( 'Dope Sheet' ), null );
	assert.equal( renderMarkdown( '- a **B**\n  - c\n- **G**' ), '<ul><li>a <kbd>B</kbd><ul><li>c</li></ul></li><li><kbd>G</kbd></li></ul>' );
	assert.equal( renderMarkdown( '| A | B |\n| --- | --- |\n| `x|y` | 2 |'.replace( 'x|y', 'x' ) ), '<table><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td><code>x</code></td><td>2</td></tr></tbody></table>' );
	assert.equal( renderMarkdown( '<img src=x onerror=alert(1)> [a](javascript:x)' ), '<p>&lt;img src=x onerror=alert(1)&gt; a</p>' );
	assert.equal( renderMarkdown( '```js\nif ( a < b ) {}\n```' ), '<pre data-language="js"><code>if ( a &lt; b ) {}</code></pre>' );
	const [ topic ] = parseGuide( 'x.md', 'X', '## One\n\n```\n# not a heading\n```' );
	assert.equal( topic.id, 'x.md#one' );

} );

test( 'a command that the guides know by its keys is explained too', () => {

	assert.match( findByKeys( topics, 'space', 'Play animation', { prefer: VIEW_TOPICS.timeline } )[ 0 ].text, /\*\*Space\*\* plays/ );
	assert.deepEqual( findByKeys( topics, 'space', 'Frame all' ), [] );

} );
