import { Color } from 'three';
import { GUI } from 'three/addons/libs/lil-gui.module.min.js';
import { scriptControls, scriptParamValue } from '../scripting/ScriptParams.js';

// The control stack: the starred parameters and buttons of a project's scripts,
// laid out by themselves in Play, in the phone view and on published pages.
// A // @panel line stars all of a script's controls. The ones a person has
// unstarred since are kept in script.hiddenParams.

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
.control-stack .rule{height:1px;margin:8px var(--padding);background:rgb(255 255 255/.18)}
.control-stack .note{margin:var(--spacing) 0;padding:2px var(--padding);line-height:1.4;opacity:.75;white-space:normal;overflow-wrap:anywhere}
.control-stack .watch output{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:var(--font-family-mono);font-variant-numeric:tabular-nums}
.control-stack .graph{flex-wrap:wrap}
.control-stack .graph canvas{display:block;width:100%;height:calc(var(--widget-height)*2);border-radius:var(--widget-border-radius);background:rgb(0 0 0/.35)}
.control-stack .transport{display:flex;align-items:center;gap:6px;margin:var(--spacing) 0;padding:0 var(--padding)}
.control-stack .transport button{flex:none;width:32px;height:calc(var(--widget-height) + 6px);display:grid;place-content:center;border:0;border-radius:var(--widget-border-radius)}
.control-stack .transport svg{width:12px;height:12px;fill:currentColor}
.control-stack .transport input{flex:1;min-width:0;margin:0;accent-color:#8ab4f8}
.control-stack .transport output{flex:none;font-variant-numeric:tabular-nums}
.control-stack>.lil-gui>.children{overflow:hidden auto}
@media (pointer:coarse){.control-stack .lil-gui{--widget-height:32px;--font-size:14px;--input-font-size:16px}}
`;

export const colorToHex = value => '#' + new Color( value ).getHexString();
// A script that writes its color as a number keeps getting numbers.
export const hexToColor = ( hex, like ) => typeof like === 'number' ? parseInt( hex.slice( 1 ), 16 ) : hex;

// The names of a script's controls that are in the stack, as its stars show them.
export function starredControls( script, { fields, buttons, panel } = scriptControls( script.source ) ) {

	if ( panel === 'off' ) return new Set();
	if ( ! panel ) return new Set( script.favoriteParams );
	const hidden = new Set( script.hiddenParams );
	return new Set( [ ...fields, ...buttons ].map( ( { name } ) => name ).filter( name => ! hidden.has( name ) ) );

}

// The scripts with something to show: [ { uuid, index, script,
// fields, buttons, layout, panel } ]. A stack of starred controls keeps their
// sections and leaves out lines, notes and watched variables.
export function stackControls( scripts = {} ) {

	const shown = [];
	for ( const [ uuid, list ] of Object.entries( scripts ) ) list.forEach( ( script, index ) => {

		if ( script.enabled === false || script.generated || typeof script.source !== 'string' ) return;
		if ( ! script.favoriteParams?.length && ! script.source.includes( '@panel' ) ) return;
		const declared = scriptControls( script.source );
		const { fields, buttons, panel, layout } = declared;
		if ( panel === 'off' ) return;
		const starred = starredControls( script, declared );
		const show = ( { name } ) => starred.has( name );
		const entry = { uuid, index, script, panel, fields: fields.filter( show ), buttons: buttons.filter( show ),
			layout: layout.filter( item => item.control ? show( item.control ) : panel || item.kind === 'section' ) };
		if ( entry.fields.length || entry.buttons.length || panel && entry.layout.some( item => item.kind !== 'section' && item.kind !== 'separator' ) ) shown.push( entry );

	} );
	return shown;

}

// Whether a script brings its own transport (see Player.setTransport), known before it runs.
export function bringsTransport( scripts = {} ) {

	return Object.values( scripts ).flat().some( script => script.enabled !== false && ! script.generated && /\.setTransport\b/.test( script.source ) );

}

// Whether a script is played by an add-on that brings the transport for it, such as a song.
export function hasMusic( scripts = {} ) {

	return Object.values( scripts ).flat().some( script => script.enabled !== false && ! script.generated && script.transport === true );

}

const minutes = seconds => Math.floor( seconds / 60 ) + ':' + String( Math.floor( seconds % 60 ) ).padStart( 2, '0' );

// Play, pause and scrub what a script plays. Returns what to call on every frame.
function transportRow( parent, player ) {

	const row = document.createElement( 'div' ), button = document.createElement( 'button' ), scrub = document.createElement( 'input' ), output = document.createElement( 'output' );
	row.className = 'transport';
	button.type = 'button';
	Object.assign( scrub, { type: 'range', min: 0, step: 'any', value: 0 } );
	scrub.setAttribute( 'aria-label', 'Position' );
	row.append( button, scrub, output );
	parent.prepend( row );
	let held = false, shown;
	button.addEventListener( 'click', () => {

		const { transport } = player;
		if ( transport?.playing ) transport.pause();
		else transport?.play();
		button.blur();

	} );
	scrub.addEventListener( 'input', () => { held = true; } );
	scrub.addEventListener( 'change', () => {

		held = false;
		player.transport?.seek( scrub.valueAsNumber );
		scrub.blur();

	} );
	return () => {

		const { transport } = player, duration = transport?.duration || 0, playing = Boolean( transport?.playing );
		button.disabled = ! transport || Boolean( transport.busy ) && ! playing;
		if ( shown !== playing ) {

			shown = playing;
			button.innerHTML = `<svg viewBox="0 0 12 12" aria-hidden="true"><path d="${ playing ? 'M2 1h3v10H2zM7 1h3v10H7z' : 'M2 1l9 5-9 5z' }"/></svg>`;
			button.title = playing ? 'Pause' : 'Play';
			button.setAttribute( 'aria-label', button.title );

		}
		scrub.disabled = ! duration;
		scrub.max = duration || 1;
		if ( ! held ) scrub.value = Math.min( transport?.time || 0, duration );
		const words = minutes( scrub.valueAsNumber ) + ' / ' + minutes( duration );
		if ( output.textContent !== words ) output.textContent = words;

	};

}

const display = value => {

	if ( typeof value === 'number' ) return String( Number( value.toFixed( Math.abs( value ) < 100 ? 3 : 1 ) ) );
	if ( value?.isColor ) return '#' + value.getHexString();
	const list = Array.isArray( value ) ? value : value?.isVector2 || value?.isVector3 || value?.isVector4 ? value.toArray() : null;
	return list ? list.map( display ).join( '  ' ) : typeof value === 'object' && value !== null ? value.name || value.type || 'object' : String( value ?? '' );

};

// A row that shows a variable, as words or as a line of its last few seconds.
// Returns what to call on every frame.
function watchRow( parent, { kind, name, label, min, max }, read ) {

	const row = document.createElement( 'div' ), caption = document.createElement( 'div' ), output = document.createElement( 'output' );
	row.className = 'controller watch ' + kind;
	caption.className = 'name';
	caption.textContent = label || name;
	row.append( caption, output );
	parent.append( row );
	const canvas = kind === 'graph' && document.createElement( 'canvas' );
	if ( canvas ) row.append( canvas );
	const seen = [];
	return () => {

		const value = read();
		const words = display( value );
		if ( output.textContent !== words ) output.textContent = words;
		if ( ! canvas ) return;
		seen.push( Number( value ) || 0 );
		if ( seen.length > 240 ) seen.shift();
		const ratio = Math.min( 2, devicePixelRatio ), width = Math.round( canvas.clientWidth * ratio ), height = Math.round( canvas.clientHeight * ratio );
		if ( ! width ) return; // in a closed section
		canvas.width = width;
		canvas.height = height;
		// With no range given, fit what has been seen.
		const low = min ?? Math.min( ...seen ), high = max ?? Math.max( ...seen ), inset = 2 * ratio;
		const draw = canvas.getContext( '2d' );
		draw.strokeStyle = '#8ab4f8';
		draw.lineWidth = 1.5 * ratio;
		draw.lineJoin = 'round';
		draw.beginPath();
		seen.forEach( ( number, i ) => {

			const part = high > low ? Math.min( 1, Math.max( 0, ( number - low ) / ( high - low ) ) ) : .5;
			draw.lineTo( width * ( i + 240 - seen.length ) / 239, height - inset - part * ( height - 2 * inset ) );

		} );
		draw.stroke();

	};

}

// Lay the stack over a loaded player. onChange( { uuid, index, name, value,
// done } ) runs as a viewer changes a value; done marks the end of a drag.
// onShow( visible ) runs as the stack is shown or hidden. transport: false leaves
// out the play button and slider of a script's own music, for hosts that have them.
// folds: what an earlier stack's folds() returned, to keep its open folders.
// Returns { show, toggle, isOpen, folds, dispose }, or null when there is nothing to show.
export function mountControls( container, player, scripts, { onChange = () => {}, onShow = () => {}, hidden = false, shortcut = true, transport = true, folds } = {} ) {

	const shown = stackControls( scripts );
	const plays = transport && ( bringsTransport( scripts ) || hasMusic( scripts ) );
	if ( ! shown.length && ! plays ) return null;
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
	if ( container.clientWidth < 600 || shown.length && shown.every( entry => entry.panel === 'hidden' ) ) gui.close();

	const objects = new Set( shown.map( entry => entry.uuid ) );
	const folders = new Map();
	const watches = plays ? [ transportRow( gui.$children, player ) ] : [];
	for ( const { uuid, index, script, layout } of shown ) {

		if ( objects.size > 1 && ! folders.has( uuid ) ) {

			const object = player.getScene().getObjectByProperty( 'uuid', uuid ) ?? player.getCamera();
			folders.set( uuid, gui.addFolder( object?.name || object?.type || 'Script' ) );

		}
		const base = folders.get( uuid ) ?? gui;
		let folder = base;
		const addField = field => {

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

		};
		const addButton = ( { name, label } ) => {

			folder.add( { run() {

				player.engine?.runScriptAction( uuid, index, name );
				document.activeElement?.blur();

			} }, 'run' ).name( label || name );

		};
		const addWords = ( className, text = '' ) => {

			const element = document.createElement( 'div' );
			element.className = className;
			element.textContent = text;
			folder.$children.append( element );

		};
		for ( let i = 0; i < layout.length; i ++ ) {

			const item = layout[ i ];
			if ( item.kind === 'field' ) addField( item.control );
			else if ( item.kind === 'button' ) addButton( item.control );
			else if ( item.kind === 'separator' ) addWords( 'rule' );
			else if ( item.kind === 'note' ) addWords( 'note', item.text );
			else if ( item.kind === 'section' ) {

				folder = base;
				if ( ! item.text || ( layout[ i + 1 ]?.kind ?? 'section' ) === 'section' ) continue; // nothing in it
				folder = base.addFolder( item.text );
				if ( item.closed ) folder.close();

			} else watches.push( watchRow( folder.$children, item, () => player.engine?.readScriptWatch( uuid, index, item.name ) ) );

		}

	}

	const foldable = () => [ gui, ...gui.foldersRecursive() ];
	const fold = folder => ( folder.parent?._title ?? '' ) + '/' + folder._title;
	for ( const folder of foldable() ) if ( folds?.has( fold( folder ) ) ) folder.open( ! folds.get( fold( folder ) ) );

	let frame;
	const watch = () => {

		frame = requestAnimationFrame( watch );
		if ( player.playing && ! root.hidden ) for ( const update of watches ) update();

	};
	if ( watches.length ) watch();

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
		folds: () => new Map( foldable().map( folder => [ fold( folder ), folder._closed ] ) ),
		dispose() {

			window.removeEventListener( 'keydown', key );
			cancelAnimationFrame( frame );
			gui.destroy();
			root.remove();
			style.remove();

		}
	};

}
