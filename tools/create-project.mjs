#!/usr/bin/env node
// Scaffold a standalone threeditor project folder.
//
//   node tools/create-project.mjs my-show [--title "My show"] [--mode installation]
//        [--engine https://languel.github.io/threeditor/] [--plugin studio.my-show]
//
// The folder plays standalone (node tools/serve.mjs my-show) and opens in the
// editor with Plugins → Open Project Folder. Modes: page, app, installation,
// experience. --engine can also be a relative path to a threeditor checkout,
// such as ../threeditor/, to work offline.

import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import * as THREE from '../build/three.module.js';
import { pluginTemplate } from '../editor/js/PluginTemplate.js';
import { standalonePage, HOSTED_BASE } from '../editor/js/StandalonePage.js';
import { PRESENTATION_MODES } from '../engine/player/Presentation.js';
import { option } from './cli-options.mjs';

const [ folder ] = process.argv.slice( 2 ).filter( ( arg, i, all ) => ! arg.startsWith( '--' ) && ! all[ i - 1 ]?.startsWith( '--' ) );
if ( ! folder ) {

	console.error( 'Usage: node tools/create-project.mjs <folder> [--title "Title"] [--mode page|app|installation|experience] [--engine url] [--plugin id]' );
	process.exit( 1 );

}
const root = resolve( folder );
if ( existsSync( root ) && readdirSync( root ).length && ! process.argv.includes( '--force' ) ) {

	console.error( `${ root } is not empty. Pass --force to write into it anyway.` );
	process.exit( 1 );

}
const slug = basename( root ).toLowerCase().replace( /[^a-z0-9]+/g, '-' ).replace( /^-|-$/g, '' ) || 'project';
const title = option( 'title' ) ?? basename( root );
const mode = option( 'mode' ) ?? 'page';
if ( ! PRESENTATION_MODES.includes( mode ) ) {

	console.error( `--mode must be one of ${ PRESENTATION_MODES.join( ', ' ) }` );
	process.exit( 1 );

}
const pluginId = option( 'plugin' ) ?? `project.${ slug }`;
const pluginFile = `plugins/${ slug }.js`;

// A small scene: a cube tagged for the starter plugin, a floor and two lights.
const scene = new THREE.Scene();
scene.name = 'Scene';
const cube = new THREE.Mesh( new THREE.BoxGeometry(), new THREE.MeshStandardMaterial( { color: 0x6aa8ff } ) );
cube.name = 'Cube';
cube.position.y = 0.5;
cube.userData.spin = true;
const floor = new THREE.Mesh( new THREE.PlaneGeometry( 6, 6 ), new THREE.MeshStandardMaterial( { color: 0x333333 } ) );
floor.name = 'Floor';
floor.rotation.x = - Math.PI / 2;
const sun = new THREE.DirectionalLight( 0xffffff, 2 );
sun.name = 'Sun';
sun.position.set( 3, 5, 2 );
const fill = new THREE.AmbientLight( 0xffffff, 0.4 );
fill.name = 'Fill';
scene.add( cube, floor, sun, fill );
const camera = new THREE.PerspectiveCamera( 50, 1, 0.01, 1000 );
camera.name = 'Camera';
camera.position.set( 3, 2.5, 4 );
camera.lookAt( 0, 0.5, 0 );
// toJSON writes .matrix, which position/rotation changes don't update by themselves.
scene.traverse( object => object.updateMatrix() );
camera.updateMatrix();

const app = {
	metadata: {},
	project: {
		title, renderer: 'WebGLRenderer', shadows: true, shadowType: 1, toneMapping: 7, toneMappingExposure: 1,
		cameraController: 'orbit', presentation: { mode }
	},
	plugins: [ { id: pluginId, name: title, url: pluginFile, enabled: true, options: {} } ],
	camera: camera.toJSON(),
	controls: { center: [ 0, 0.5, 0 ] },
	viewportTarget: [ 0, 0.5, 0 ],
	scene: scene.toJSON(),
	scripts: {},
	environmentType: 'Default'
};

const engine = option( 'engine' ) ?? HOSTED_BASE;
const write = ( path, text ) => {

	mkdirSync( join( root, path, '..' ), { recursive: true } );
	writeFileSync( join( root, path ), text );

};
write( 'app.json', JSON.stringify( app, null, '\t' ) );
write( 'index.html', standalonePage( { title, base: engine } ) );
write( pluginFile, pluginTemplate( { id: pluginId, name: title } ) );
write( 'assets/.gitkeep', '' );
write( 'README.md', `# ${ title }

A [threeditor](https://github.com/languel/threeditor) project folder.

- \`app.json\` is the scene and its settings. Edit it in threeditor with **Plugins → Open Project Folder…**, then **Plugins → Save to “${ basename( root ) }”**.
- \`${ pluginFile }\` is this project's plugin. Edit it in any code editor; in threeditor's Plugin Manager press **Watch** to reload it on save.
- \`assets/\` holds images, models, video and sound the scene uses.
- \`index.html\` plays the project on its own. Serve the folder and open it:

\`\`\`sh
node path/to/threeditor/tools/serve.mjs .
\`\`\`

Presentation mode: **${ mode }**. Change it in threeditor under Project → App → Presentation.
` );
console.log( `Created ${ root }\n  app.json, index.html, ${ pluginFile }, assets/, README.md\nServe it with: node tools/serve.mjs ${ folder }` );
