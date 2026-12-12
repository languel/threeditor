// Source for a new plugin. Used by Plugin Manager → New Plugin and by
// tools/create-plugin.mjs, so keep it free of DOM and editor imports.

export function pluginTemplate( { id = 'my.plugin', name = 'My plugin' } = {} ) {

	const quote = JSON.stringify;
	return `// ${ name } — a threeditor plugin. See docs/plugins.md.
// editor() runs in threeditor; runtime() runs in Play mode, published pages
// and any app that loads the project with the threeditor engine.

export default {

	id: ${ quote( id ) },
	name: ${ quote( name ) },
	version: '0.1.0',
	description: 'Spins the selected object and keeps it spinning at runtime.',

	options: {
		speed: { type: 'number', default: 1, min: 0, max: 10, step: 0.1, label: 'Turns per second' }
	},

	editor( { editor, addCommand, addPanel, addTool, selection, execute, commands, notify, options } ) {

		const tag = object => {

			const userData = { ...object.userData, spin: true };
			execute( new commands.SetValueCommand( editor, object, 'userData', userData ), 'Spin object' );

		};

		addCommand( {
			id: 'spin', label: 'Spin Selected Object',
			run: () => {

				const [ object ] = selection();
				if ( ! object ) return notify( 'Select an object first' );
				tag( object );
				notify( \`\${ object.name || 'Object' } will spin in Play mode\` );

			}
		} );

		addPanel( {
			title: ${ quote( name ) },
			render( element ) {

				element.innerHTML = '<p>Speed: ' + options.speed + ' turns/s. Select an object and run Plugins → Spin Selected Object.</p>';

			}
		} );

		addTool( {
			name: 'spinning', description: 'List the objects tagged to spin.', readOnly: true,
			run: () => {
				const found = [];
				editor.scene.traverse( object => { if ( object.userData.spin ) found.push( object.uuid ); } );
				return found;
			}
		} );

	},

	runtime( { scene, options } ) {

		const spinning = [];
		scene.traverse( object => { if ( object.userData.spin ) spinning.push( object ); } );
		const start = spinning.map( object => object.rotation.y );

		// A system: the engine calls these while it plays.
		return {
			update( engine, time, delta ) {

				for ( const object of spinning ) object.rotation.y += delta * options.speed * Math.PI * 2;

			},
			stop() {

				spinning.forEach( ( object, i ) => { object.rotation.y = start[ i ]; } );

			}
		};

	}

};
`;

}
