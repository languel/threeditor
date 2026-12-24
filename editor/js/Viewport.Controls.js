import { shadingModes } from './ViewportShading.js?v=overlays';
import { icon } from './Glyphs.js?v=asset-picker-glyphs';
import { hasRestriction } from '../../engine/scene/ObjectRestrictions.js';
import { hasLightView } from '../../engine/modeling/LightView.js';
import { formatCombo } from './Keymap.js?v=sculpt-nearest';
import { UISpan, UIPanel, UISelect, UIButton } from './libs/ui.js';
import { ViewportParameters } from './Viewport.Parameters.js?v=overlays';

// Blender-style overlay settings: which guides, text and object decorations
// the viewport draws while overlays are on.
const overlayGroups = [
	[ 'Guides', [
		[ 'settings/gridVisible', 'Grid', 'gridVisible' ],
		[ 'settings/overlayAxisX', 'X Axis' ],
		[ 'settings/overlayAxisZ', 'Z Axis' ],
		[ 'settings/overlayCursor', '3D Cursor' ],
		[ 'settings/overlayNavigation', 'Navigation Gizmo' ]
	] ],
	[ 'Text', [
		[ 'settings/overlayStatistics', 'Statistics' ],
		[ 'settings/showObjectNames', 'Object Names', 'objectNames' ]
	] ],
	[ 'Objects', [
		[ 'settings/overlayExtras', 'Extras' ],
		[ 'settings/overlayOutline', 'Outline Selected' ],
		[ 'settings/showTransformGizmo', 'Transform Gizmo', 'showTransformGizmo' ]
	] ],
	[ 'Motion', [
		[ 'settings/overlayMotionCurves', 'Motion Curves' ],
		[ 'settings/motionCurvesOfAll', 'Motion Curves of All Objects' ],
		[ 'settings/overlayMotionPaths', 'Motion Paths' ],
		[ 'settings/motionPathSeconds', 'Seconds Each Way', { min: .1, max: 60, step: .5 } ],
		[ 'settings/overlayGhosts', 'Ghosts' ],
		[ 'settings/ghostCount', 'Ghosts Each Way', { min: 1, max: 20, step: 1 } ],
		[ 'settings/ghostStep', 'Frames Apart', { min: 1, max: 240, step: 1 } ]
	] ]
];

function buildOverlayMenu( editor ) {

	const button = new UIButton();
	button.dom.classList.add( 'viewport-overlays-menu-button' );
	button.dom.setAttribute( 'aria-label', 'Viewport Overlays settings' );
	button.dom.title = 'Viewport Overlays';
	button.dom.setAttribute( 'aria-haspopup', 'true' );
	button.dom.setAttribute( 'aria-expanded', 'false' );
	button.dom.innerHTML = icon( 'down' );

	const menu = document.createElement( 'div' );
	menu.className = 'transform-dropdown viewport-overlays-menu';
	menu.setAttribute( 'popover', 'auto' );
	menu.setAttribute( 'role', 'group' );
	menu.setAttribute( 'aria-label', 'Viewport Overlays' );
	const title = document.createElement( 'div' );
	title.className = 'viewport-overlays-title';
	title.textContent = 'Viewport Overlays';
	menu.append( title );

	const boxes = [];
	for ( const [ heading, items ] of overlayGroups ) {

		const section = document.createElement( 'div' );
		section.className = 'viewport-overlays-heading';
		section.textContent = heading;
		const grid = document.createElement( 'div' );
		grid.className = 'viewport-overlays-grid';
		for ( const [ key, caption, kind ] of items ) {

			const label = document.createElement( 'label' );
			const box = document.createElement( 'input' );
			if ( typeof kind === 'object' ) {

				Object.assign( box, { type: 'number', ...kind } );
				box.onchange = () => {

					if ( Number.isFinite( box.valueAsNumber ) ) editor.config.setKey( key, Math.max( kind.min, Math.min( kind.max, kind.step === 1 ? Math.round( box.valueAsNumber ) : box.valueAsNumber ) ) );
					box.value = editor.config.getKey( key );
					editor.signals.viewportOverlaysChanged.dispatch();

				};
				label.append( document.createTextNode( caption ), box );
				grid.append( label );
				boxes.push( [ box, key ] );
				continue;

			}
			box.type = 'checkbox';
			box.onchange = () => {

				if ( kind === 'objectNames' ) editor.setViewportObjectNames( box.checked );
				else {

					editor.config.setKey( key, box.checked );
					if ( kind ) editor.signals.transformSettingsChanged.dispatch( kind );
					editor.signals.viewportOverlaysChanged.dispatch();

				}

			};
			label.append( box, document.createTextNode( caption ) );
			grid.append( label );
			boxes.push( [ box, key ] );

		}
		menu.append( section, grid );

	}

	button.onClick( () => {

		if ( menu.matches( ':popover-open' ) ) { menu.hidePopover(); return; }
		refresh();
		menu.showPopover( { source: button.dom } );
		const anchor = button.dom.getBoundingClientRect();
		const { width, height } = menu.getBoundingClientRect();
		menu.style.left = Math.max( 4, Math.min( anchor.right - width, window.innerWidth - width - 4 ) ) + 'px';
		menu.style.top = Math.max( 4, Math.min( anchor.bottom + 4, window.innerHeight - height - 4 ) ) + 'px';

	} );
	menu.addEventListener( 'toggle', () => button.dom.setAttribute( 'aria-expanded', String( menu.matches( ':popover-open' ) ) ) );
	document.body.append( menu );

	function refresh() {

		const enabled = editor.viewportOverlays;
		for ( const [ box, key ] of boxes ) {

			if ( box.type === 'number' ) box.value = editor.config.getKey( key );
			else box.checked = editor.config.getKey( key ) !== false;
			box.disabled = ! enabled;

		}
		menu.classList.toggle( 'overlays-off', ! enabled );

	}

	return { button, refresh };

}

function ViewportControls( editor ) {

	const signals = editor.signals;

	const container = new UIPanel();
	container.dom.classList.add( 'viewport-controls' );

	function glyphSelect( select, glyph ) {

		const wrapper = new UISpan().addClass( 'viewport-glyph-select' );
		const symbol = new UISpan().addClass( 'viewport-select-symbol' );
		wrapper.add( symbol, select );
		const sync = ( name = glyph ) => {

			symbol.dom.innerHTML = icon( name );
			wrapper.dom.title = select.dom.selectedOptions[ 0 ]?.textContent || select.dom.getAttribute( 'aria-label' );

		};
		container.add( wrapper );
		return sync;

	}

	// camera

	const cameraSelect = new UISelect();
	cameraSelect.dom.setAttribute( 'aria-label', 'Viewport view' );
	cameraSelect.setMarginRight( '10px' );
	cameraSelect.onChange( function () {

		const value = this.getValue();
		if ( value.startsWith( 'light:' ) ) editor.setViewportSource( editor.objectByUuid( value.slice( 6 ) ) );
		else editor.setViewportCamera( value );

	} );
	const syncCameraGlyph = glyphSelect( cameraSelect, 'camera' );

	const projection = new UIButton().onClick( () => editor.keymap.run( 'projection' ) );
	projection.dom.classList.add( 'viewport-projection-button' );
	projection.dom.setAttribute( 'aria-label', 'Toggle Perspective / Orthographic' );
	container.add( projection );
	function syncProjection() {

		const ortho = editor.camera.isOrthographicCamera;
		const label = ortho ? 'Orthographic' : 'Perspective';
		projection.dom.innerHTML = icon( ortho ? 'viewOrthographic' : 'viewPerspective' );
		projection.dom.title = label + ' · Toggle projection (Numpad 5)';

	}
	signals.cameraChanged.add( syncProjection );
	signals.viewportCameraChanged.add( syncProjection );
	syncProjection();

	const split = new UIButton( 'Split view' ).onClick( () => {

		const bounds = split.dom.getBoundingClientRect();
		editor.splitWorkspace.showMenu( { x: bounds.left, y: bounds.bottom + 4 } );

	} );
	split.dom.classList.add( 'viewport-split-button' );
	split.dom.setAttribute( 'aria-label', 'Split view' );
	split.dom.title = 'Split view options';
	split.dom.setAttribute( 'aria-haspopup', 'dialog' );
	split.dom.innerHTML = '<span class="viewport-select-symbol">' + icon( 'viewportSplit' ) + icon( 'down' ) + '</span><span class="viewport-split-label">Split view</span>';
	container.add( split );
	const local = new UIButton( 'Local View' ).onClick( () => editor.viewportVisibility.toggleLocal() );
	local.dom.classList.add( 'viewport-local-view' );
	local.dom.title = 'Exit Local View (/)';
	local.dom.setAttribute( 'aria-label', 'Exit Local View' );
	local.dom.hidden = true;
	container.add( local );
	signals.viewportVisibilityChanged.add( () => { local.dom.hidden = ! editor.viewportVisibility.local; } );
	signals.editorCleared.add( () => { local.dom.hidden = true; } );
	signals.projectLoaded.add( () => { local.dom.hidden = true; } );
	signals.cameraAdded.add( update );
	signals.cameraRemoved.add( update );
	signals.sceneGraphChanged.add( update );
	signals.viewportCameraChanged.add( updateCameraList );
	signals.objectChanged.add( function ( object, attribute ) {

		if ( attribute === 'userData' ) {

			update();
			return;

		}

		if ( object.isCamera || hasLightView( object ) ) {

			updateCameraList();

		}

	} );

	// shading

	const shadingSelect = new UISelect();
	shadingSelect.dom.setAttribute( 'aria-label', 'Viewport shading' );
	shadingSelect.setOptions( Object.fromEntries( shadingModes.map( ( [ value, label ] ) => [ value, label ] ) ) );
	shadingSelect.setValue( 'solid' );
	shadingSelect.onChange( function () {

		editor.setViewportShading( this.getValue() );

	} );
	const parameters = new ViewportParameters( editor );
	editor.viewportParameters = parameters;
	const syncShadingGlyph = glyphSelect( shadingSelect, 'shadingSolid' );
	const xray = new UIButton().onClick( () => editor.toggleViewportXRay() );
	xray.dom.classList.add( 'viewport-xray-button' );
	xray.dom.setAttribute( 'aria-label', 'Toggle X-Ray' );
	xray.dom.innerHTML = icon( 'xray' );
	xray.dom.title = 'Toggle X-Ray (Alt+Z)';
	container.add( xray );
	const overlays = new UIButton().onClick( () => editor.toggleViewportOverlays() );
	overlays.dom.classList.add( 'viewport-overlays-button' );
	overlays.dom.setAttribute( 'aria-label', 'Toggle Viewport Overlays' );
	overlays.dom.innerHTML = icon( 'viewportOverlays' );
	const updateOverlayHint = () => {

		const binding = editor.keymap.combo( 'viewportOverlays' );
		overlays.dom.title = 'Toggle Viewport Overlays' + ( binding ? ' (' + formatCombo( binding ) + ')' : '' );

	};
	editor.keymap.listeners.add( updateOverlayHint );
	updateOverlayHint();
	container.add( overlays );
	const overlayMenu = buildOverlayMenu( editor );
	container.add( overlayMenu.button );
	const syncOverlays = () => {

		overlays.dom.setAttribute( 'aria-pressed', String( editor.playOverlays?.active ? editor.playOverlays.shown : editor.viewportOverlays ) );
		overlayMenu.refresh();

	};
	signals.viewportOverlaysChanged.add( syncOverlays );
	signals.transformSettingsChanged.add( syncOverlays );
	signals.viewportLabelsChanged.add( syncOverlays );
	syncOverlays();
	container.add( parameters );
	function syncShading() {

		const mode = editor.viewportShading;
		shadingSelect.setValue( mode );
		const glyph = shadingModes.find( ( [ value ] ) => value === mode )?.[ 2 ];
		syncShadingGlyph( glyph );
		xray.dom.disabled = mode !== 'solid';
		xray.dom.setAttribute( 'aria-pressed', String( editor.viewportXRay ) );

	}
	signals.viewportShadingChanged.add( syncShading );
	syncShading();

	signals.editorCleared.add( function () {

		editor.viewportSplit = false;
		editor.setViewportCamera( editor.camera.uuid );

		shadingSelect.setValue( 'solid' );
		editor.setViewportShading( shadingSelect.getValue() );

	} );

	signals.cameraResetted.add( update );

	update();

	//

	function updateCameraList() {

		const options = {};

		const cameras = editor.cameras;

		for ( const key in cameras ) {

			const camera = cameras[ key ];
			if ( ! hasRestriction( camera, 'disabled' ) ) options[ camera.uuid ] = camera.name || ( camera === editor.camera ? 'Director' : camera.type );

		}

		editor.scene.traverse( object => {

			if ( hasLightView( object ) && ! object.userData.runtimeOnly && ! hasRestriction( object, 'disabled' ) ) {
				options[ 'light:' + object.uuid ] = ( object.name || object.type ) + ' view';
			}

		} );
		cameraSelect.setOptions( options );
		const value = editor.viewportSource ? 'light:' + editor.viewportSource.uuid : editor.viewportCamera.uuid;
		cameraSelect.setValue( value in options ? value : editor.camera.uuid );
		syncCameraGlyph();
		split.dom.setAttribute( 'aria-pressed', String( editor.viewportSplit ) );
		return value in options;

	}

	function update() {

		if ( ! updateCameraList() ) editor.setViewportCamera( editor.camera.uuid );

	}

	return container;

}

export { ViewportControls };
