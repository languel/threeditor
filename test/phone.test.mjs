import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { strFromU8, strToU8, unzipSync, zipSync } from 'three/addons/libs/fflate.module.js';
import { readProjectFile, toFile } from '../phone/project.js';

const app = { project: { title: 'Study' }, scene: { object: { uuid: 's', type: 'Scene' } }, camera: { object: {} }, addons: [ { id: 'a.b', url: './addons/a.js' } ] };
const zip = files => new File( [ zipSync( Object.fromEntries( Object.entries( files ).map( ( [ path, text ] ) => [ path, strToU8( text ) ] ) ) ) ], 'study.zip' );

test( 'the phone view opens a zipped project folder with its add-ons and assets', async () => {

	const project = await readProjectFile( zip( {
		'study/app.json': JSON.stringify( app ), 'study/addons/a.js': 'export default {}', 'study/assets/motion.json': '[1]',
		'study/engine/index.js': 'left out', '__MACOSX/study/._app.json': 'junk'
	} ) );
	assert.equal( project.title, 'Study' );
	assert.deepEqual( [ ...project.files.keys() ].sort(), [ 'addons/a.js', 'assets/motion.json' ] );
	assert.equal( project.json.addons[ 0 ].source, 'export default {}' );

	const copy = unzipSync( new Uint8Array( await ( await toFile( project ) ).arrayBuffer() ) );
	assert.equal( strFromU8( copy[ 'assets/motion.json' ] ), '[1]' );
	assert.equal( JSON.parse( strFromU8( copy[ 'app.json' ] ) ).project.title, 'Study' );

} );

test( 'the phone view opens a single project file and refuses anything else', async () => {

	const project = await readProjectFile( new File( [ JSON.stringify( { ...app, project: {}, addons: undefined } ) ], 'Cube.app.json' ) );
	assert.equal( project.title, 'Cube' );
	assert.equal( ( await toFile( project ) ).name, 'Cube.json' );
	await assert.rejects( readProjectFile( new File( [ 'hello' ], 'a.json' ) ), /not a threeditor project/ );
	await assert.rejects( readProjectFile( new File( [ '{}' ], 'a.json' ) ), /not a threeditor project/ );
	await assert.rejects( readProjectFile( zip( { 'notes.txt': 'x' } ) ), /no app\.json/ );

} );

test( 'the phone view is deployed and plays pieces without the editor', async () => {

	const read = path => readFile( new URL( '../' + path, import.meta.url ), 'utf8' );
	assert.match( await read( '.github/workflows/pages.yml' ), /cp -r index\.html phone / );
	for ( const file of [ 'edit.js', 'project.js', 'dom.js' ] ) assert.doesNotMatch( await read( 'phone/' + file ), /from '\.\.\/editor\// );

} );
