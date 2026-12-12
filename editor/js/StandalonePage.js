// The index.html of a standalone project folder: it plays app.json with the
// threeditor engine, including the project's plugins and presentation mode.
// Used by Plugins → Project Folder and tools/create-project.mjs, so keep it
// free of DOM and editor imports.

export const HOSTED_BASE = 'https://languel.github.io/threeditor/';

export function standalonePage( { title = 'threeditor project', base = HOSTED_BASE } = {} ) {

	const root = base.endsWith( '/' ) ? base : base + '/';
	const imports = {
		three: root + 'build/three.module.js',
		'three/webgpu': root + 'build/three.webgpu.js',
		'three/tsl': root + 'build/three.tsl.js',
		'three/addons/': root + 'examples/jsm/',
		'gaussian-splat-lite': root + 'engine/vendor/gaussian-splat-lite/gaussian-splat-lite.module.js'
	};
	const escaped = String( title ).replace( /[&<>"]/g, c => ( { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } )[ c ] );
	return `<!DOCTYPE html>
<html lang="en">
<head>
	<meta charset="utf-8">
	<meta name="viewport" content="width=device-width, initial-scale=1">
	<title>${ escaped }</title>
	<style>html,body{margin:0;height:100%;overflow:hidden;background:#000}canvas{display:block}</style>
	<script type="importmap">${ JSON.stringify( { imports }, null, '\t' ) }</script>
</head>
<body>
	<script type="module">
		// Serve this folder (for example: npx serve, or python3 -m http.server)
		// and open it. Edit it in threeditor with Plugins → Open Project Folder.
		import { playApp } from '${ root }engine/index.js';

		const response = await fetch( 'app.json', { cache: 'no-store' } );
		if ( ! response.ok ) throw new Error( 'Could not load app.json (HTTP ' + response.status + ')' );
		// window.player is the engine Player, handy in the console and for installations.
		window.player = await playApp( await response.json() );
	</script>
</body>
</html>
`;

}
