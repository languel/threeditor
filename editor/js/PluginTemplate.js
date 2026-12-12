// Source for a new plugin. Used by Plugin Manager → New Plugin and by
// tools/create-plugin.mjs, so keep it free of DOM and editor imports.
//
// It follows the plugin UI pattern (docs/plugins.md, "Plugin UI"); the Cloth
// plugin (plugins/cloth.js) is the larger example of the same pattern.

export function pluginTemplate( { id = 'my.plugin', name = 'My plugin' } = {} ) {

	const quote = JSON.stringify;
	return `// ${ name } — a threeditor plugin. See docs/plugins.md, "Plugin UI".
//
// The pattern, which plugins/cloth.js follows too:
// - Settings live in userData (here userData.spin), changed with undoable
//   commands, so they save with the project and undo like any edit.
// - Properties → Plugins shows them as rows built like the editor's own, from
//   the fields list. Fields read every frame at runtime are keyable: they get
//   a key diamond and can be driven on the Timeline.
// - A badge marks the objects in the Outliner, and right-click menus add or
//   remove the behaviour.
// - runtime() reads the settings every frame in Play mode and published pages.

const GLYPH = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v4h-4"/></svg>';
const AXES = { x: 'X', y: 'Y', z: 'Z' };

// One object's settings with defaults filled in, or null when it doesn't spin.
export function spinOf( object, options = {} ) {

	const spin = object.userData.spin;
	if ( ! spin ) return null;
	const settings = spin === true ? {} : spin;
	return {
		speed: Number.isFinite( settings.speed ) ? settings.speed : options.speed ?? 1,
		axis: Object.hasOwn( AXES, settings.axis ) ? settings.axis : 'y'
	};

}

export default {

	id: ${ quote( id ) },
	name: ${ quote( name ) },
	version: '0.1.0',
	description: 'Spins objects in Play mode. A starting point for your own plugin.',

	options: {
		speed: { type: 'number', default: 1, min: 0, max: 10, step: 0.1, label: 'Default turns per second' }
	},

	editor( ctx ) {

		const { editor, execute, commands, options } = ctx;
		const spinning = object => !! spinOf( object );
		const setSpin = ( object, spin ) => {

			const userData = { ...object.userData };
			if ( spin ) userData.spin = spin;
			else delete userData.spin;
			execute( new commands.SetValueCommand( editor, object, 'userData', userData ), spin ? 'Spin object' : 'Stop spinning' );

		};
		const start = object => setSpin( object, { speed: options.speed, axis: 'y' } );

		// Properties → Plugins. A field with a path edits that value in userData;
		// get and set handle values kept another way, like this on/off switch.
		// keyable: false marks settings your runtime reads only once.
		ctx.addObjectSection( {
			title: ${ quote( name ) },
			match: object => ! object.isScene,
			fields: [
				{ label: 'Spin', default: false, get: spinning, set: ( object, on ) => on ? start( object ) : setSpin( object, null ) },
				{ path: 'spin.speed', label: 'Speed', default: options.speed, min: - 5, max: 5, step: 0.1, unit: 'turns/s', slider: true, visible: spinning },
				{ path: 'spin.axis', label: 'Axis', options: AXES, default: 'y', visible: spinning }
			]
		} );

		ctx.addBadge( { glyph: GLYPH, title: 'Spins in Play mode', match: spinning } );
		ctx.addContextMenuItem( { label: 'Spin', match: objects => objects.some( object => ! spinning( object ) ), run: objects => objects.filter( object => ! spinning( object ) ).forEach( start ) } );
		ctx.addContextMenuItem( { label: 'Stop Spinning', match: objects => objects.some( spinning ), run: objects => objects.filter( spinning ).forEach( object => setSpin( object, null ) ) } );

		// A tool for agents and page scripts: threeditor_plugin_<id>_spinning.
		ctx.addTool( {
			name: 'spinning', description: 'List the objects that spin, with their settings.', readOnly: true,
			run: () => {

				const found = [];
				editor.scene.traverse( object => { const spin = spinOf( object, options ); if ( spin ) found.push( { uuid: object.uuid, ...spin } ); } );
				return found;

			}
		} );

	},

	runtime( { scene, options } ) {

		const objects = [];
		scene.traverse( object => { if ( spinOf( object ) ) objects.push( object ); } );
		const rest = objects.map( object => object.rotation.clone() );

		// A system: the engine calls these while it plays.
		return {
			update( engine, time, delta ) {

				for ( const object of objects ) {

					const spin = spinOf( object, options ); // every frame, so keyed speed plays
					if ( spin ) object.rotation[ spin.axis ] += delta * spin.speed * Math.PI * 2;

				}

			},
			stop() {

				objects.forEach( ( object, i ) => object.rotation.copy( rest[ i ] ) );

			}
		};

	}

};
`;

}
