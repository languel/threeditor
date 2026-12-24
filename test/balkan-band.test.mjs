import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { bringsTransport, parseProject } from '../engine/index.js';
import { scriptControls, serializeScript } from '../engine/scripting/ScriptParams.js';

const at = path => new URL( `../demos/balkan-band/${ path }`, import.meta.url );
const json = JSON.parse( await readFile( at( 'scene.json' ), 'utf8' ) );

test( 'The band scene parses, with its stage, camera and Band script', async () => {

	const project = parseProject( json );
	for ( const name of [ 'Stage floor', 'Front of house', 'Band' ] ) assert.ok( project.scene.getObjectByName( name ), name );
	const [ script ] = json.scripts[ project.scene.getObjectByName( 'Band' ).uuid ];
	assert.equal( script.source, await readFile( at( 'band.editor.js' ), 'utf8' ), 'scene.json is built from band.editor.js' );
	assert.equal( script.parameters.tune, 'The wheel and the bow' );
	assert.equal( typeof script.parameters.spacing, 'number' );

} );

test( 'The Tune menu lists the library’s tunes, and the script brings the transport', async () => {

	const source = await readFile( at( 'band.editor.js' ), 'utf8' );
	const { EXAMPLES } = await import( at( 'lib/balkan-band.js' ) );
	const { options } = scriptControls( source ).fields.find( field => field.name === 'tune' );
	assert.deepEqual( [ ...options ].sort(), EXAMPLES.map( tune => tune.title ).sort() );
	assert.ok( bringsTransport( json.scripts ) );

} );

test( 'The editor’s Play finds the orbit controls on the camera', () => {

	assert.equal( parseProject( json ).scene.getObjectByName( 'Front of house' ).userData.threeditor.cameraController, 'orbit' );

} );

test( 'The band library and its engine are beside the page', async () => {

	for ( const file of [ 'lib/balkan-band.js', 'lib/engine/gm.js', 'lib/engine/worklet.js', 'lib/engine/LICENSE', 'lib/LICENSE-abcjs.txt' ] ) assert.ok( ( await stat( at( file ) ) ).size > 500, file );

} );

test( 'The band’s other looks are the same scene and script with other settings', async () => {

	const own = Object.values( json.scripts )[ 0 ][ 0 ];
	for ( const [ id, set ] of [ [ 'balkan-skein', { look: 'Dust', skein: 1, line: 0 } ], [ 'balkan-oneline', { look: 'Dust', skein: 0, line: 1 } ], [ 'balkan-forms', { look: 'Instruments', places: true, silk: .4 } ] ] ) {

		const other = JSON.parse( await readFile( at( `../${ id }/scene.json` ), 'utf8' ) ), script = Object.values( other.scripts )[ 0 ][ 0 ];
		assert.equal( script.source, own.source, id );
		assert.deepEqual( script.parameters, { ...own.parameters, ...set }, id );
		assert.deepEqual( serializeScript( script ).parameters, script.parameters, `${ id } keeps its settings in the editor` );
		const page = await readFile( at( `../${ id }/index.html` ), 'utf8' );
		assert.ok( page.includes( '../balkan-band/main.js' ) && page.includes( `demos/${ id }/scene.json` ), id );

	}

} );
