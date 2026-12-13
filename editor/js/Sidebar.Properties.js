import { SidebarModifiers } from './Sidebar.Modifiers.js?v=asset-picker-glyphs';
import { canModify } from './modeling/Modifiers.js?v=user-data-section-2';
import { SidebarAnimationClips } from './Sidebar.AnimationClips.js';
import { UIPanel } from './libs/ui.js';

import { SidebarObject } from './Sidebar.Object.js?v=asset-picker-glyphs';
import { SidebarGeometry } from './Sidebar.Geometry.js?v=asset-picker-glyphs';
import { SidebarMaterial } from './Sidebar.Material.js?v=asset-picker-glyphs';
import { SidebarModeling } from './Sidebar.Modeling.js?v=asset-picker-glyphs';
import { editableMesh } from './modeling/ModelViewport.js?v=asset-picker-glyphs';
import { canMaskLight } from './modeling/LightMask.js?v=user-data-section-2';
import { isProjector } from '../../engine/assets/Projector.js';
import { SidebarScript } from './Sidebar.Script.js?v=asset-picker-glyphs';
import { hasArmatureTools, SidebarArmature } from './Sidebar.Armature.js?v=asset-picker-glyphs';
import { armatureOf } from '../../engine/rigging/Armature.js';
import { canOwnConstraints } from '../../engine/rigging/ArmatureConstraints.js';
import { SidebarConstraints } from './Sidebar.Constraints.js?v=asset-picker-glyphs';
import { SidebarAddonSections } from './Sidebar.AddonSections.js?v=asset-picker-glyphs';
function SidebarProperties( editor, sceneSettings, container ) {

	const strings = editor.strings;

	container.addTab( 'sceneTab', strings.getKey( 'sidebar/scene' ), sceneSettings, 'sidebar/scene' );
	container.addTab( 'objectTab', strings.getKey( 'sidebar/properties/object' ), new SidebarObject( editor ), 'sidebar/properties/object' );
	container.addTab( 'armatureTab', 'Armature', new SidebarArmature( editor ), 'sidebar/properties/armature' );
	container.addTab( 'constraintsTab', 'Constraints', new SidebarConstraints( editor ), 'sidebar/properties/constraints' );
	container.addTab( 'geometryTab', strings.getKey( 'sidebar/properties/geometry' ), new SidebarGeometry( editor, () => container.select( 'geometryTab' ) ), 'sidebar/properties/geometry' );
	container.addTab( 'materialTab', strings.getKey( 'sidebar/properties/material' ), new SidebarMaterial( editor ), 'sidebar/properties/material' );
	const scripts = new SidebarScript( editor );
	container.addTab( 'scriptTab', strings.getKey( 'sidebar/properties/script' ), scripts, 'sidebar/properties/script' );
	container.addTab( 'modelingTab', 'Modeling', new SidebarModeling( editor ), 'sidebar/properties/modeling' );
	container.addTab( 'modifiersTab', 'Modifiers', new SidebarModifiers( editor ), 'sidebar/properties/modifiers' );
	container.addTab( 'animationsTab', 'Animations', new SidebarAnimationClips( editor ), 'sidebar/properties/animations' );
	const addonSections = new SidebarAddonSections( editor, () => toggleTabs( editor.selected ) );
	container.addTab( 'addonsTab', 'Add-ons', addonSections, 'sidebar/properties/addons' );
	// The active tool's settings live in the viewport sidebar's Tool tab (N),
	// as in Blender, beside the view they act on.
	const toolPanel = new UIPanel().addClass( 'active-tool-properties' );
	toolPanel.dom.setAttribute( 'role', 'region' );
	toolPanel.dom.setAttribute( 'aria-label', 'Tool properties' );
	editor.viewportSidebar?.addSection( { tab: 'tool', id: 'active', title: 'Active Tool', width: 280, render: body => { body.append( toolPanel.dom ); } } );
	editor.modeling.reveal = () => container.select( 'modelingTab' );
	editor.revealComponents = () => { container.select( 'scriptTab' ); scripts.openComponentPicker(); };

	const properties = { tabs: [ ...container.tabs ], selected: 'objectTab', select: id => container.select( id ) };
	container.select( properties.selected );

	function rememberTab( id, reveal = false ) {

		properties.selected = id;
		if ( reveal || properties.tabs.some( tab => tab.dom.id === container.selected ) ) container.select( id );

	}

	let previousSelection;
	function toggleTabs( object ) {

		const scene = ! object || object === editor.scene;
		const visible = {
			sceneTab: true,
			objectTab: ! scene,
			armatureTab: hasArmatureTools( editor.scene, object ),
			constraintsTab: canOwnConstraints( object ) && ! object.isBone,
			geometryTab: !! object?.geometry,
			materialTab: !! object && ( !! object.material || object.isGroup && ! isProjector( object ) ),
			scriptTab: !! object && object !== editor.camera,
			modelingTab: !! object && ( !! object.geometry?.userData.modeling || editableMesh( object ) || canMaskLight( object ) ),
			modifiersTab: !! object && canModify( object ),
			animationsTab: !! object?.animations.length,
			addonsTab: addonSections.hasSections( object ),
		};
		for ( const tab of properties.tabs ) tab.setHidden( ! visible[ tab.dom.id ] );
		if ( object === editor.scene && previousSelection !== object ) rememberTab( 'sceneTab', true );
		else if ( armatureOf( object ) && armatureOf( previousSelection ) !== armatureOf( object ) ) rememberTab( 'armatureTab', true );
		else if ( scene && previousSelection !== object || ! visible[ properties.selected ] ) {

			rememberTab( scene ? 'sceneTab' : 'objectTab' );

		} else if ( ! scene && ( ! previousSelection || previousSelection === editor.scene ) && properties.selected === 'sceneTab' ) rememberTab( 'objectTab' );
		previousSelection = object;

	}

	editor.signals.objectSelected.add( toggleTabs );
	let previousTool, previousKey;
	editor.updateToolProperties = ( force = false ) => {

		const tool = editor.viewTools.toolPropertiesMode;
		// Select's options change with the tool and with Edit Mode.
		const key = `${ tool }|${ editor.viewTools.activeTool.label }|${ editor.modeling.editMode }`;
		if ( ! force && key === previousKey ) return;
		editor.viewTools.buildToolProperties( toolPanel.dom );
		// Picking a tool with settings shows them if the sidebar is open.
		if ( tool && tool !== previousTool && editor.viewportSidebar?.open ) editor.viewportSidebar.show( 'tool' );
		previousTool = tool;
		previousKey = key;

	};
	editor.signals.objectSelected.add( () => {

		if ( editor.viewTools.toolPropertiesMode === 'sculpt' ) editor.updateToolProperties( true );

	} );

	toggleTabs( editor.selected );

	return properties;

}

export { SidebarProperties };
