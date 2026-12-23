import { Color } from 'three';
import { GUI } from 'three/addons/libs/lil-gui.module.min.js';
import { scriptControls, scriptParamValue } from '../scripting/ScriptParams.js';

// The control stack: the starred parameters and buttons of a project's scripts,
// laid out by themselves in Play, in the phone view and on published pages.
// A script with a // @panel line shows all of its controls.

// A host page may style all its buttons, hence the !important.
const css = `
.control-stack{position:absolute;top:calc(var(--controls-top,0px) + 10px);right:max(10px,env(safe-area-inset-right,0px));z-index:18;max-height:calc(100% - var(--controls-top,0px) - var(--player-bar,0px) - 20px);display:flex;flex-direction:column}
.control-stack[hidden]{display:none}
.control-stack.left{right:auto;left:max(10px,env(safe-area-inset-left,0px))}
.control-stack .lil-gui{--background-color:rgb(24 25 28/.9);--title-background-color:rgb(24 25 28/.9);--widget-color:#44474d;--hover-color:#53575e;--focus-color:#62676f;--number-color:#fff;--string-color:#fff}
.control-stack .lil-gui button{margin:0;padding:0!important;background:var(--widget-color)!important;color:var(--text-color)!important}
.control-stack .lil-gui button:hover{background:var(--hover-color)!important}
.control-stack .lil-gui input[type=checkbox]{width:var(--checkbox-size)!important;height:var(--checkbox-size)!important;border:0!important;background:var(--widget-color)!important}
.control-stack>.lil-gui{min-height:0;border-radius:6px;overflow:hidden}
.control-stack>.lil-gui>.children{overflow:hidden auto}
@media (pointer:coarse){.control-stack .lil-gui{--widget-height:32px;--font-size:14px;--input-font-size:16px}}
`;

export const colorToHex = value => '#' + new Color( value ).getHexString();
// A script that writes its color as a number keeps getting numbers.
export const hexToColor = ( hex, like ) => typeof like === 'number' ? parseInt( hex.slice( 1 ), 16 ) : hex;

// The scripts with something to show: [ { uuid, index, script, fields, buttons, panel } ].
export function stackControls( scripts = {} ) {

	const shown = [];
	for ( const [ uuid, list ] of Object.entries( scripts ) ) list.forEach( ( script, index ) => {

		if ( script.enabled === false || script.generated || typeof script.source !== 'string' ) return;
		const starred = new Set( script.favoriteParams );
		if ( ! starred.size && ! script.source.includes( '@panel' ) ) return;
		const { fields, buttons, panel } = scriptControls( script.source );
		if ( panel === 'off' ) return;
		const show = ( { name } ) => panel || starred.has( name );
		const entry = { uuid, index, script, panel, fields: fields.filter( show ), buttons: buttons.filter( show ) };
		if ( entry.fields.length || entry.buttons.length ) shown.push( entry );

	} );
	return shown;

}

// Lay the stack over a loaded player. onChange( { uuid, index, name, value,
// done } ) runs as a viewer changes a value; done marks the end of a drag.
// onShow( visible ) runs as the stack is shown or hidden.
// Returns { show, toggle, isOpen, dispose }, or null when there is nothing to show.
export function mountControls( container, player, scripts, { onChange = () => {}, onShow = () => {}, hidden = false, shortcut = true } = {} ) {

	const shown = stackControls( scripts );
	if ( ! shown.length ) return null;
	const style = document.createElement( 'style' );
	style.textContent = css;
	document.head.append( style );
	const root = document.createElement( 'div' );
	root.className = 'control-stack';
	root.setAttribute( 'data-player-controls', '' );
	// The device inputs of a published page sit in the other corner.
	root.classList.toggle( 'left', Boolean( container.querySelector( '.player-streams' ) ) );
	root.hidden = hidden;
	container.append( root );
	const gui = new GUI( { container: root, title: 'Controls', width: 240 } );
	if ( container.clientWidth < 600 || shown.every( entry => entry.panel === 'hidden' ) ) gui.close();

	const objects = new Set( shown.map( entry => entry.uuid ) );
	const folders = new Map();
	for ( const { uuid, index, script, fields, buttons } of shown ) {

		if ( objects.size > 1 && ! folders.has( uuid ) ) {

			const object = player.getScene().getObjectByProperty( 'uuid', uuid ) ?? player.getCamera();
			folders.set( uuid, gui.addFolder( object?.name || object?.type || 'Script' ) );

		}
		const folder = folders.get( uuid ) ?? gui;
		for ( const field of fields ) {

			const { name, type, min, max, step, options } = field;
			const color = type === 'color';
			// Read what plays, so the timeline, streams and scripts move the control too.
			const read = () => player.engine?.getScriptParameter( uuid, index, name ) ?? scriptParamValue( script, field );
			const model = {
				get value() { return color ? colorToHex( read() ) : read(); },
				set value( next ) {

					const value = color ? hexToColor( next, field.value ) : next;
					player.setScriptParameters( uuid, index, { [ name ]: value } );
					onChange( { uuid, index, name, value, done: false } );

				}
			};
			const control = color ? folder.addColor( model, 'value' ) :
				options ? folder.add( model, 'value', options ) :
					min !== undefined ? folder.add( model, 'value', min, max, step ) : folder.add( model, 'value' );
			control.name( field.label || name ).listen();
			control.onFinishChange( () => {

				onChange( { uuid, index, name, value: read(), done: true } );
				// Give the keys back to the piece.
				if ( ! document.activeElement?.matches( 'input[type=text]' ) ) document.activeElement?.blur();

			} );

		}
		for ( const { name, label } of buttons ) {

			folder.add( { run() {

				player.engine?.runScriptAction( uuid, index, name );
				document.activeElement?.blur();

			} }, 'run' ).name( label || name );

		}

	}

	function show( visible ) {

		root.hidden = ! visible;
		onShow( visible );

	}

	// Asking for a stack that starts closed means wanting to see it.
	function toggle() {

		show( root.hidden );
		if ( ! root.hidden ) gui.open();

	}

	const key = event => {

		if ( event.code !== 'KeyP' || ! event.shiftKey || event.metaKey || event.ctrlKey || event.altKey || event.target.closest?.( 'input, textarea, select' ) ) return;
		toggle();

	};
	if ( shortcut ) window.addEventListener( 'keydown', key );

	return {
		show,
		toggle,
		isOpen: () => ! root.hidden,
		dispose() {

			window.removeEventListener( 'keydown', key );
			gui.destroy();
			root.remove();
			style.remove();

		}
	};

}
