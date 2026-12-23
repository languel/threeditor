import { UIButton, UIPanel, UIRow, UIText } from './libs/ui.js';
import { scriptParamValue } from '../../engine/scripting/ScriptParams.js';
import { stackControls } from '../../engine/player/Controls.js';
import { scriptParameterControl } from './ScriptParameterControl.js?v=sections';

function ViewportParameters( editor ) {

	const container = new UIPanel().setClass( 'viewport-parameters' );
	const button = new UIButton( '★' ).setClass( 'viewport-parameter-trigger' );
	button.dom.title = 'Favorite script parameters';
	button.dom.setAttribute( 'aria-label', button.dom.title );
	button.dom.setAttribute( 'aria-controls', 'viewport-parameter-list' );
	const panel = new UIPanel().setId( 'viewport-parameter-list' ).setClass( 'viewport-parameter-list' );
	container.add( button, panel );
	let pinned = false;
	let controls = [];
	let playing = null; // the control stack of a running Play, which stands in for the list

	function show( visible ) {

		panel.dom.hidden = ! visible || playing !== null;
		button.dom.setAttribute( 'aria-expanded', String( playing ? playing.isOpen() : visible ) );

	}

	function toggle() {

		if ( playing ) {

			playing.toggle();
			return;

		}
		if ( container.dom.hidden ) return;
		pinned = ! pinned;
		show( pinned );

	}

	function rebuild() {

		panel.clear();
		controls = [];
		editor.scene.traverse( object => {

			let group;
			for ( const { script, fields, layout } of stackControls( { [ object.uuid ]: editor.scripts[ object.uuid ] || [] } ) ) {

				if ( ! fields.length ) continue; // buttons need a running script
				if ( ! group ) {

					const name = object.name || object.type;
					const title = new UIText( name.replace( /\s+\([^)]*\)$/, '' ) ).setClass( 'viewport-parameter-title' );
					title.dom.title = name;
					group = new UIPanel().setClass( 'viewport-parameter-group' ).add( title );
					panel.add( group );

				}
				let section = '';
				for ( const { kind, text: title, control: field } of layout ) {

					if ( kind === 'section' ) section = title;
					if ( kind !== 'field' ) continue;
					if ( section ) {

						group.add( new UIText( section ).setClass( 'viewport-parameter-title section' ).setDisplay( 'block' ) );
						section = '';

					}
					const control = scriptParameterControl( editor, object, script, field );
					const label = field.label || field.name;
					const caption = script.assetBehavior === 'model' && /^mix_\d+$/.test( field.name ) ? label.replace( / mix$/, '' ) : label;
					const text = new UIText( caption ).setClass( 'viewport-parameter-label' );
					text.dom.title = [ label, script.name ].filter( Boolean ).join( ' · ' );
					group.add( new UIRow().add( text, control ) );
					controls.push( { script, field, control } );

				}

			}

		} );
		container.dom.hidden = controls.length === 0 && playing === null;
		if ( container.dom.hidden ) {

			pinned = false;
			show( false );

		}

	}

	button.onClick( event => {

		toggle();
		// A focused star would keep Shift+P from the keymap. Keyboard users keep their place.
		if ( event.detail > 0 ) button.dom.blur();

	} );
	container.dom.addEventListener( 'pointerenter', event => { if ( event.pointerType !== 'touch' ) show( true ); } );
	container.dom.addEventListener( 'pointerleave', () => {

		if ( ! pinned && ! panel.dom.contains( document.activeElement ) ) show( false );

	} );
	container.dom.addEventListener( 'focusout', event => {

		if ( ! pinned && ! container.dom.matches( ':hover' ) && ! container.dom.contains( event.relatedTarget ) ) show( false );

	} );
	container.dom.addEventListener( 'keydown', event => {

		if ( event.key !== 'Escape' ) return;
		event.stopPropagation();
		pinned = false;
		if ( playing ) playing.show( false );
		else show( false );
		button.dom.focus();

	}, true );
	for ( const type of [ 'pointerdown', 'pointerup', 'pointermove', 'wheel', 'dblclick', 'contextmenu', 'keydown', 'keyup' ] ) {

		container.dom.addEventListener( type, event => event.stopPropagation() );

	}

	const signals = editor.signals;
	for ( const name of [ 'sceneGraphChanged', 'editorCleared', 'projectLoaded', 'scriptAdded', 'scriptRemoved' ] ) signals[ name ].add( rebuild );
	signals.scriptChanged.add( ( script, attribute ) => {

		if ( attribute !== 'paramValues' ) {

			rebuild();
			return;

		}

		for ( const entry of controls ) {

			if ( entry.script === script ) entry.control.setValue( scriptParamValue( script, entry.field ) );

		}

	} );
	editor.keymap.register( {
		id: 'favoriteScriptParameters', label: 'Toggle favorite script parameters', category: 'View',
		defaults: { basic: 'shift+p', blender: 'shift+p' }, run: toggle
	} );
	container.close = () => {

		pinned = false;
		show( false );

	};
	// While a project plays, the star and its shortcut belong to the control stack.
	container.setPlaying = stack => {

		playing = stack;
		pinned = false;
		container.dom.hidden = controls.length === 0 && playing === null;
		show( false );

	};
	container.refresh = () => show( pinned );
	show( false );
	rebuild();
	return container;

}

export { ViewportParameters };
