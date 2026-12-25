import { addParameter, addTimelineKey } from './animation/TimelineKeyControl.js?v=midiparams';
import { UIPanel, UIButton, UIRow, UIInput, UICheckbox, UIText } from './libs/ui.js';
import { MathUtils } from 'three';

import { AddScriptCommand } from './commands/AddScriptCommand.js';
import { SetScriptValueCommand } from './commands/SetScriptValueCommand.js';
import { RemoveScriptCommand } from './commands/RemoveScriptCommand.js';
import { P5_TEMPLATE } from '../../engine/scripting/P5Sketch.js';
import { scriptControls, scriptParamValue } from '../../engine/scripting/ScriptParams.js';
import { starredControls } from '../../engine/player/Controls.js';
import { scriptParameterControl } from './ScriptParameterControl.js?v=overlays';
import { modelButton } from './modeling/ModelControls.js?v=launch';
import { hasRestriction } from '../../engine/scene/ObjectRestrictions.js';
import { SetValueCommand } from './commands/SetValueCommand.js';
import { addGeometryGraph } from './nodes/GeometryNodesEditor.js?v=midiparams';
import { GEOMETRY_MODIFIER } from '../../engine/nodes/GeometryNodes.js';
import { createShaderGraph } from '../../engine/nodes/ShaderNodes.js';
import { createLogicGraph } from '../../engine/nodes/LogicNodes.js';
import { nodeComponentData, supportsNodeComponents } from '../../engine/nodes/NodeComponents.js';
import { appConfirm } from './AppDialog.js?v=app-dialogs-2';
import { controlsSource } from './ControlsScript.js';

const spinSource = `// @param speed = 45 (-360..360)
// @label speed = "Degrees per second"
function update( { delta } ) {
	this.rotateY( THREE.MathUtils.degToRad( params.speed ) * delta / 1000 );
}
`;

function SidebarScript( editor ) {

	const strings = editor.strings;

	const signals = editor.signals;

	const container = new UIPanel();
	container.setBorderTop( '0' );
	container.addClass( 'script-components' );
	container.setDisplay( 'none' );

	//

	const scriptsContainer = new UIPanel();
	let parameterControls = [];
	let trackingStatus, lastUserData;
	container.add( scriptsContainer );

	const addComponent = modelButton( container.dom, 'Add Component', 'add', openComponentPicker );
	addComponent.classList.add( 'script-add-component' );
	addComponent.setAttribute( 'aria-haspopup', 'dialog' );
	container.openComponentPicker = openComponentPicker;

	function graphEntries( object ) {

		const graphs = [];
		if ( object.userData.nodeComponents?.geometry ) graphs.push( { name: 'Geometry Nodes', mode: 'nodes' } );
		for ( const modifier of object.userData.modifiers || [] ) {

			if ( modifier.type === GEOMETRY_MODIFIER ) graphs.push( { name: modifier.name || 'Geometry Nodes', mode: 'nodes', id: modifier.id } );
		}
		if ( object.userData.nodeComponents?.shader ) graphs.push( { name: 'Shader Graph', mode: 'shader' } );
		if ( object.userData.logicGraph ) graphs.push( { name: 'Logic Nodes', mode: 'logic' } );
		return graphs;

	}

	function openGraph( mode, id ) {

		editor.editWorkspace.open( mode );
		if ( id ) editor.geometryNodesEditor?.selectModifier( id );
	}

	function openComponentPicker() {

		const object = editor.selected;
		if ( ! object ) return;
		const actions = [
			{ label: strings.getKey( 'sidebar/script/new' ), section: 'New', run: () => attach( { name: 'Script', source: 'function update( event ) {\n\n}' }, true ) },
			{ label: 'New p5 sketch', section: 'New', run: () => attach( { name: 'sketch', type: 'p5', source: P5_TEMPLATE, preview: true } ) },
			...( editor.addons?.scriptLanguages() ?? [] ).flatMap( language => ( language.templates || [] ).map( ( { label, section, script } ) => ( {
				label, section: section || 'New', run: async () => {

					try { attach( await script(), true ); } catch ( error ) { editor.addons.notify( error.message ); }

				}
			} ) ) ),
			{ label: 'Spin', section: 'Behaviors', run: () => attach( { name: 'Spin', source: spinSource } ) },
			{ label: 'Controls', section: 'Behaviors', run: () => attach( { name: 'Controls', source: controlsSource }, true ) }
		];
		if ( supportsNodeComponents( editor.scene, object ) && ! hasRestriction( object, 'locked' ) && ! hasRestriction( object, 'disabled' ) ) {

			if ( ! graphEntries( object ).some( entry => entry.mode === 'nodes' ) ) {

				actions.push( { label: 'Geometry Nodes', section: 'Node Graphs', run: () => attachGraph( 'nodes', false ) } );
				actions.push( { label: 'Blank Geometry Nodes', section: 'Node Graphs', run: () => attachGraph( 'nodes', true ) } );
			}
			if ( ! object.userData.nodeComponents?.shader ) actions.push( { label: 'Shader Graph', section: 'Node Graphs', run: () => attachGraph( 'shader' ) } );
			if ( ! object.userData.logicGraph ) actions.push( { label: 'Logic Nodes', section: 'Node Graphs', run: () => attachGraph( 'logic' ) } );
		}
		editor.scene.traverse( source => {

			for ( const script of editor.scripts[ source.uuid ] || [] ) {

				if ( script.generated || script.assetBehavior || script.cameraController || ! script.source ) continue;
				const name = script.name || 'Script';
				actions.push( { label: name + ' · ' + ( source.name || source.type ), section: 'Copy from scene', run: () => attach( script ) } );

			}

		} );
		addComponent.focus();
		const bounds = addComponent.getBoundingClientRect();
		editor.contextMenu.show( 'Add Component', actions, [ bounds.left, bounds.bottom + 4 ] );

		function attachGraph( mode, blank ) {

			if ( editor.selected !== object || ! supportsNodeComponents( editor.scene, object ) || hasRestriction( object, 'locked' ) || hasRestriction( object, 'disabled' ) ) return;
			if ( mode === 'nodes' ) {

				openGraph( mode, addGeometryGraph( editor, object, blank ) );
				return;

			}
			const color = ( typeof object.material?.color?.getHexString === 'function' ) ? '#' + object.material.color.getHexString() : '#a8b4c2';
			const graph = mode === 'shader' ? createShaderGraph( color ) : createLogicGraph();
			const command = new SetValueCommand( editor, object, 'userData', nodeComponentData( object, mode, graph ) );
			command.updatable = false;
			editor.execute( command, 'Add node graph component' );
			openGraph( mode );

		}

		function attach( template, edit = false ) {

			if ( editor.selected !== object || ( ! object.parent && object !== editor.scene ) ) return;
			const names = new Set( ( editor.scripts[ object.uuid ] || [] ).map( script => script.name ) );
			const baseName = template.name || 'Script';
			let name = baseName;
			for ( let suffix = 1; names.has( name ); suffix ++ ) name = baseName + '.' + String( suffix ).padStart( 3, '0' );
			const script = { enabled: true, ...structuredClone( template ), name, timelineId: MathUtils.generateUUID() };
			delete script.parameters;
			editor.execute( new AddScriptCommand( editor, object, script ), 'Add Component' );
			if ( edit ) signals.editScript.dispatch( object, script );
			else addComponent.focus();

		}

	}

	//

	function update() {

		scriptsContainer.clear();
		parameterControls = [];
		trackingStatus = null;
		scriptsContainer.setDisplay( 'none' );

		const object = editor.selected;

		if ( object === null ) {

			return;

		}

		lastUserData = object.userData;
		const scripts = editor.scripts[ object.uuid ];
		for ( const graph of graphEntries( object ) ) {

			scriptsContainer.setDisplay( 'block' );
			const component = new UIPanel().addClass( 'script-component' );
			component.dom.setAttribute( 'role', 'group' );
			component.dom.setAttribute( 'aria-label', graph.name );
			const edit = new UIButton( 'Edit' ).onClick( () => openGraph( graph.mode, graph.id ) );
			edit.dom.setAttribute( 'aria-label', 'Edit ' + graph.name );
			component.add( new UIRow().addClass( 'script-component-header' ).add( new UIText( graph.name ), edit ) );
			scriptsContainer.add( component );
		}

		if ( scripts !== undefined && scripts.length > 0 ) {

			scriptsContainer.setDisplay( 'block' );

			for ( let i = 0; i < scripts.length; i ++ ) {

				( function ( object, script ) {

					const component = new UIPanel().addClass( 'script-component' );
					component.dom.setAttribute( 'role', 'group' );
					component.dom.setAttribute( 'aria-label', script.name || 'Script ' + ( i + 1 ) );
					const header = new UIRow().addClass( 'script-component-header' );
					component.add( header );
					scriptsContainer.add( component );
					const name = new UIInput( script.name ).setWidth( '130px' ).setFontSize( '12px' );
					name.dom.setAttribute( 'aria-label', 'Component name' );
					if ( script.generated ) name.dom.disabled = true;
					name.onChange( function () {

						editor.execute( new SetScriptValueCommand( editor, editor.selected, script, 'name', this.getValue() ) );

					} );

					if ( ! script.generated ) {

						const enabled = new UICheckbox( script.enabled !== false ).setMarginLeft( '6px' );
						enabled.dom.title = 'Enable script in Play';
						enabled.dom.setAttribute( 'aria-label', 'Enable ' + ( script.name || 'script ' + ( i + 1 ) ) );
						enabled.onChange( function () {

							const command = new SetScriptValueCommand( editor, object, script, 'enabled', this.getValue() );
							command.updatable = false;
							editor.execute( command );

						} );
						header.add( enabled );

					}

					header.add( name );
					const edit = new UIButton( strings.getKey( 'sidebar/script/edit' ) );
					edit.setMarginLeft( '4px' );
					edit.onClick( function () {

						signals.editScript.dispatch( object, script );

					} );
					header.add( edit );

					const remove = new UIButton( strings.getKey( 'sidebar/script/remove' ) );
					remove.setMarginLeft( '4px' );
					remove.onClick( async function () {

						if ( await appConfirm( strings.getKey( 'prompt/script/remove' ), { ok: 'Remove', danger: true } ) ) {

							editor.execute( new RemoveScriptCommand( editor, editor.selected, script ) );

						}

					} );
					if ( ! script.generated ) header.add( remove );

					if ( script.type === 'p5' && ! script.generated ) {

						const preview = new UICheckbox( script.preview === true );
						preview.setMarginLeft( '4px' );
						preview.dom.title = strings.getKey( 'sidebar/script/preview' );
						preview.dom.setAttribute( 'aria-label', strings.getKey( 'sidebar/script/preview' ) );
						preview.onChange( function () {

							const command = new SetScriptValueCommand( editor, object, script, 'preview', this.getValue() );
							command.updatable = false;
							editor.execute( command );

						} );
						component.add( preview );

						const pause = new UIButton( script.paused === true ? strings.getKey( 'sidebar/script/resume' ) : strings.getKey( 'sidebar/script/pause' ) );
						pause.setMarginLeft( '4px' );
						pause.onClick( function () {

							const command = new SetScriptValueCommand( editor, object, script, 'paused', script.paused !== true );
							command.updatable = false;
							editor.execute( command );

						} );
						component.add( pause );

					}

					const declared = script.generated ? { layout: [] } : scriptControls( script.source );
					const star = field => {

						// A @panel script stars everything, so what is kept is what was taken out.
						const favorites = starredControls( script, declared );
						const favorite = new UIButton( favorites.has( field.name ) ? '★' : '☆' ).setClass( 'script-param-favorite' );
						const label = 'Favorite ' + ( field.label || field.name );
						favorite.dom.title = declared.panel === 'off' ? 'This script’s @panel off line keeps it out of the control stack' :
							label + ': show it in the control stack, in Play and when published';
						favorite.dom.disabled = declared.panel === 'off';
						favorite.dom.setAttribute( 'aria-label', label );
						favorite.dom.setAttribute( 'aria-pressed', String( favorites.has( field.name ) ) );
						favorite.onClick( () => {

							const key = declared.panel ? 'hiddenParams' : 'favoriteParams';
							const list = new Set( script[ key ] );
							if ( list.has( field.name ) ) list.delete( field.name );
							else list.add( field.name );
							const command = new SetScriptValueCommand( editor, object, script, key, [ ...list ] );
							command.updatable = false;
							editor.execute( command );

						} );
						return favorite;

					};
					for ( const { kind, text, control: field } of declared.layout ) {

						if ( kind === 'button' ) addButton( field );
						else if ( kind === 'section' || kind === 'note' ) component.add( new UIText( text ).setClass( 'script-parameter-' + kind ).setDisplay( text ? 'block' : 'none' ) );
						if ( kind !== 'field' ) continue;
						const favorite = star( field );
						const control = scriptParameterControl( editor, object, script, field ).addClass( 'script-param-value' );
						const caption = new UIText( field.label || field.name ).setClass( 'Label' );
						caption.dom.title = caption.dom.textContent;
						parameterControls.push( { script, field, control } );
						component.add( new UIRow().addClass( 'script-parameter-row' ).add( favorite, caption, control ) );
						if ( script.assetBehavior === 'projector' && field.name === 'liveTracking' ) {

							trackingStatus = new UIText().setDisplay( 'none' );
							component.add( new UIRow().add( trackingStatus ) );

						}
						const target = () => ( {
							kind: 'script', object: object.uuid, index: editor.scripts[ object.uuid ]?.indexOf( script ),
							scriptId: script.timelineId, property: field.name, label: script.name + ' · ' + ( field.label || field.name )
						} );
						if ( field.initializer ) addParameter( caption, target, { field: control } );
						else addTimelineKey( editor, caption, field.label || field.name, target, { field: control, display: value => control.setValue( value ) } );

					}
					function addButton( button ) {

						const run = new UIButton( button.label || button.name ).setClass( 'script-param-value' );
						run.dom.title = 'During Play, runs ' + button.name + '(). Otherwise starts Play.';
						run.onClick( () => {

							const index = editor.scripts[ object.uuid ]?.indexOf( script );
							if ( editor.streams.playing ) editor.playback.engine.runScriptAction( object.uuid, index, button.name );
							else editor.signals.startPlayer.dispatch();

						} );
						component.add( new UIRow().addClass( 'script-parameter-row' ).add( star( button ), new UIText( 'Button' ).setClass( 'Label' ), run ) );

					}

				} )( object, scripts[ i ] );

			}

		}

		editor.timeline?.refreshKeyControls();

	}

	// signals

	signals.objectSelected.add( function ( object ) {

		if ( object !== null && editor.camera !== object ) {

			container.setDisplay( 'block' );

			update();

		} else {

			container.setDisplay( 'none' );

		}

	} );

	signals.scriptAdded.add( update );
	signals.scriptRemoved.add( update );
	signals.objectChanged.add( object => { if ( object === editor.selected && object.userData !== lastUserData ) { lastUserData = object.userData; update(); } } );
	signals.scriptChanged.add( ( script, attribute ) => {

		if ( attribute !== 'paramValues' ) {

			update();
			return;

		}

		for ( const entry of parameterControls ) {

			if ( entry.script === script ) entry.control.setValue( scriptParamValue( script, entry.field ) );

		}

	} );

	signals.sceneRendered.add( () => {

		if ( ! trackingStatus ) return;
		const output = editor.selected?.projectorOutput;
		const mode = output?.tracking;
		const status = mode === 'live' ? `Live · ${ output.trackingHeads } heads, ${ output.trackingHands } hands` :
			mode === 'fallback' ? 'Authored fallback · no landmarks' :
				mode === 'loading-or-fallback' ? 'Authored fallback · waiting for tracker' : 'Authored masks';
		if ( trackingStatus.getValue() !== status ) trackingStatus.setValue( status ).setDisplay( '' );

	} );

	return container;

}

export { SidebarScript };
