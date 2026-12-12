#!/usr/bin/env node
// Scaffold a threeditor plugin module.
//
//   node tools/create-plugin.mjs my.plugin [--name "My plugin"] [--out plugins/my-plugin.js]
//
// Then serve the folder (node tools/serve.mjs) and add the URL under
// Plugins → Plugin Manager → From URL…, and press Watch to reload on save.

import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pluginTemplate } from '../editor/js/PluginTemplate.js';
import { option } from './cli-options.mjs';

const [ id ] = process.argv.slice( 2 ).filter( ( arg, i, all ) => ! arg.startsWith( '--' ) && ! all[ i - 1 ]?.startsWith( '--' ) );
if ( ! id || ! /^[a-z0-9][a-z0-9._-]{0,127}$/i.test( id ) ) {

	console.error( 'Usage: node tools/create-plugin.mjs <id> [--name "Name"] [--out path.js]\nIds use letters, digits, dots, dashes and underscores, for example studio.orbit-lights.' );
	process.exit( 1 );

}
const name = option( 'name' ) ?? id.split( '.' ).at( - 1 ).replace( /[-_]/g, ' ' ).replace( /^./, c => c.toUpperCase() );
const out = resolve( option( 'out' ) ?? `plugins/${ id.split( '.' ).at( - 1 ) }.js` );
if ( existsSync( out ) && ! process.argv.includes( '--force' ) ) {

	console.error( `${ out } exists. Pass --force to overwrite it.` );
	process.exit( 1 );

}
mkdirSync( dirname( out ), { recursive: true } );
writeFileSync( out, pluginTemplate( { id, name } ) );
console.log( `Created ${ out }` );
