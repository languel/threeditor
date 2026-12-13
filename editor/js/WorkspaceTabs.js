import { icon } from './Glyphs.js?v=asset-picker-glyphs';
import { canMaskLight } from './modeling/LightMask.js?v=user-data-section-2';

export function WorkspaceTabs( editor, sidebar, sidebarDock ) {

	const strip = document.createElement( 'nav' );
	strip.className = 'workspace-tabs';
	strip.setAttribute( 'aria-label', 'Workspaces' );
	const view = editor.viewTools;
	const flat = editor.editWorkspace;

	function show3D( mode ) {

		flat.close();
		if ( mode ) view.setWorkspaceMode( mode );

	}

	function showProperty( id ) {

		const tab = sidebar.properties.tabs.find( tab => tab.dom.id === id );
		if ( tab && ! tab.isHidden() ) {

			sidebar.select( 'scene' );
			sidebarDock.toggle( true );
			sidebar.properties.select( id );

		}

	}

	const workspaces = [
		[ 'Layout', 'editorTypes', () => {

			show3D( 'object' );
			editor.timeline.compact();

		} ],
		[ 'Modeling', 'meshBuild', () => show3D( 'edit' ) ],
		[ 'Sculpting', 'sculptTool', () => show3D( 'sculpt' ) ],
		[ 'UV Editing', 'editorUV', () => {

			view.setWorkspaceMode( 'edit' );
			flat.open( 'uv' );

		} ],
		[ 'Image & Vector', 'editorImage', () => flat.open( 'image' ) ],
		[ 'Paint', 'surfaceBrush', () => show3D( 'paint' ) ],
		[ 'Geometry Nodes', 'editorNodes', () => {

			view.setWorkspaceMode( 'object' );
			flat.open( 'nodes' );

		} ],
		[ 'Shading', 'shadingMaterial', () => {

			show3D( 'object' );
			editor.setViewportShading( 'materials' );
			showProperty( 'materialTab' );

		} ],
		[ 'Shader Graph', 'editorShaderGraph', () => {

			view.setWorkspaceMode( 'object' );
			flat.open( 'shader' );

		} ],
		[ 'Animation', 'editorTimeline', () => {

			show3D( 'object' );
			editor.timeline.reveal();
			editor.signals.animationPanelResized.dispatch( Math.min( 240, Math.round( window.innerHeight * .3 ) ) );

		} ],
		[ 'Scripting', 'editorScript', () => flat.open( 'script' ) ],
		[ 'Logic Nodes', 'editorLogicNodes', () => {

			view.setWorkspaceMode( 'object' );
			flat.open( 'logic' );

		} ],
		[ 'Projection', 'toolMask', () => {

			show3D( 'object' );
			const light = [ editor.selected, editor.viewportSource ].find( canMaskLight );
			if ( light ) {

				editor.setViewportSource( light );
				editor.setViewportSplit( true );
				showProperty( 'modelingTab' );

			}

		} ]
	];
	const buttons = new Map();
	const editorWorkspaces = {
		script: 'Scripting', uv: 'UV Editing', image: 'Image & Vector', nodes: 'Geometry Nodes',
		shader: 'Shader Graph', logic: 'Logic Nodes'
	};
	let lastWorkspace = 'Layout';
	function syncWorkspace() {

		const active = editorWorkspaces[ flat.mode ] || lastWorkspace;
		for ( const [ name, button ] of buttons ) button.setAttribute( 'aria-pressed', String( name === active ) );

	}
	for ( const [ label, glyph, open ] of workspaces ) {

		const button = document.createElement( 'button' );
		button.type = 'button';
		button.title = label;
		button.setAttribute( 'aria-label', label );
		button.setAttribute( 'aria-pressed', String( label === 'Layout' ) );
		button.innerHTML = icon( glyph );
		const text = document.createElement( 'span' );
		text.textContent = label;
		button.append( text );
		button.onclick = () => {

			if ( label === 'Sculpting' && ! editor.modeling.canEditTarget( editor.selected ) ) return;
			if ( ! Object.values( editorWorkspaces ).includes( label ) ) lastWorkspace = label;
			open();
			syncWorkspace();
			const room = strip.getBoundingClientRect();
			const bounds = button.getBoundingClientRect();
			if ( bounds.left < room.left ) strip.scrollLeft -= room.left - bounds.left;
			if ( bounds.right > room.right ) strip.scrollLeft += bounds.right - room.right;

		};
		buttons.set( label, button );
		strip.append( button );
		editor.keymap.register( {
			id: 'workspace.' + glyph, label: 'Workspace · ' + label, category: 'Workspaces', defaults: {},
			available: () => ! button.disabled,
			run: () => button.click()
		} );

	}
	function updateAvailability() {

		const button = buttons.get( 'Sculpting' );
		button.disabled = ! editor.modeling.canEditTarget( editor.selected );
		button.title = button.disabled ? 'Sculpting · Select an editable mesh' : 'Sculpting';

	}
	editor.signals.windowResize.add( syncWorkspace );
	editor.signals.objectSelected.add( updateAvailability );
	editor.signals.objectChanged.add( updateAvailability );
	updateAvailability();
	return strip;

}
