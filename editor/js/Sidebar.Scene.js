import { addTimelineKey } from './animation/TimelineKeyControl.js?v=physics';
import * as THREE from 'three';

import { UIPanel, UIRow, UIColor, UISelect, UIText, UINumber, UICheckbox } from './libs/ui.js';
import { UIOutliner, UITexture } from './libs/ui.three.js?v=param-links';
import { SetValueCommand } from './commands/SetValueCommand.js';
import { AddObjectCommand } from './commands/AddObjectCommand.js';
import { changeParent, canParentSelection } from './ObjectParenting.js?v=midiparams';
import { isProjector } from '../../engine/assets/Projector.js';
import { ASSET_MIME } from './assets/AssetLibrary.js';
import { DEFAULT_POSTPROCESSING } from '../../engine/render/PostProcessing.js';
import { icon } from './Glyphs.js?v=physics';
import { addWorldFields } from './physics/PhysicsFields.js?v=physics';

const outlinerGlyphs = {
	Scene: 'M2 12l4-7 3 4 2-3 3 6zM10.5 3.5h.01',
	Light: 'M6 13h4M7 15h2M5.5 10c0-2-2-2-2-4.5a4.5 4.5 0 019 0c0 2.5-2 2.5-2 4.5z',
	Projector: 'M2 5h9v6H2zM11 6l3-2v8l-3-2M4 8h2',
	Group: 'M1.5 2.5h13v4h-13zm1 4v7h11v-7M6 9h4',
	Armature: 'M8 2v12M4 5l4 4 4-4M8 9l-4 4m4-4 4 4',
	Bone: 'M8 1.5 11.5 10 8 14.5 4.5 10zM4.5 10h7',
	Empty: 'M8 2v12M2 8h12M4 12l8-8',
	ImageReference: 'M2 3h12v10H2zM2 11l4-4 3 3 2-2 3 3M11 5h.01',
	VolumeReference: 'M2 5l6-3 6 3v6l-6 3-6-3zm0 0l6 3 6-3M8 8v6M5 5h.01M10 6h.01',
	Object3D: 'M7 2v7h7M7 9l-5 5',
	Mesh: 'M2 3h12L8 13z',
	Model: 'M2 5l6-3 6 3-6 3zM2 5v6l6 3 6-3V5M8 8v6',
	Line: 'M6 2.5c10 0 11 11-3 11',
	Shape: 'M2 12l2-8 6-2 4 6-4 5z',
	Points: 'M3 4h.01M8 2h.01M13 5h.01M7 7h.01M3 11h.01M12 11h.01M7 14h.01',
	Scan: 'M2 5V2h3M11 2h3v3M14 11v3h-3M5 14H2v-3M5 6h.01M10 5h.01M8 8h.01M5 11h.01M11 10h.01',
	Geometry: 'M4 4h8M3.5 5l3.8 6m5.2-6-3.8 6M1.5 2.5h3v3h-3zm10 0h3v3h-3zm-5 9h3v3h-3z',
	Script: 'M6 4L2 8l4 4M10 4l4 4-4 4'
};

function glyph( type ) {

	if ( type === 'Joint' ) return icon( 'jointPen' );
	if ( type === 'Camera' ) return icon( 'camera' );
	if ( type === 'Material' ) return icon( 'shadingMaterial' );
	return `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ outlinerGlyphs[ type ] }"/></svg>`;

}

function SidebarScene( editor, revealScene ) {

	const signals = editor.signals;
	const strings = editor.strings;

	const container = new UIPanel();
	container.dom.classList.add( 'scene-properties' );
	const outlinerArea = document.createElement( 'section' );
	outlinerArea.className = 'sidebar-outliner';
	outlinerArea.setAttribute( 'aria-label', 'Outliner' );
	const header = document.createElement( 'div' );
	header.className = 'sidebar-area-header';
	const search = document.createElement( 'input' );
	search.type = 'search';
	search.className = 'Input';
	search.placeholder = 'Search';
	search.setAttribute( 'aria-label', 'Search Outliner' );
	header.append( search );
	outlinerArea.append( header );

	// outliner

	const nodeStates = new WeakMap();

	function buildOption( object, draggable, filtering = false ) {

		const option = document.createElement( 'div' );
		option.draggable = draggable;
		option.innerHTML = buildHTML( object );
		addRestrictions( option, object );
		option.value = object.id;
		option.setAttribute( 'aria-level', '1' );
		if ( object.material || isProjector( object ) ) {

			option.addEventListener( 'dragover', event => {

				if ( ! event.dataTransfer.types.includes( ASSET_MIME ) ) return;
				event.preventDefault();
				event.stopImmediatePropagation();
				event.dataTransfer.dropEffect = 'copy';

			} );
			option.addEventListener( 'drop', event => {

				const id = event.dataTransfer.getData( ASSET_MIME );
				if ( ! id ) return;
				event.preventDefault();
				event.stopImmediatePropagation();
				const browser = editor.assetBrowser;
				browser.cancelPicker();
				browser.run( () => event.altKey ? browser.use( id, { mode: 'plane' } ) : browser.applyToObject( id, object ) );

			} );

		}
		option.addEventListener( 'click', event => {

			if ( ! event.target.closest( '.Script' ) ) return;
			event.stopPropagation();
			const scripts = editor.scripts[ object.uuid ] || [];
			const script = scripts.find( item => ! item.generated ) || scripts[ 0 ];
			if ( ! script ) return;
			editor.codePanel.toggleScript( object, script );

		} );
		option.addEventListener( 'dblclick', event => {

			// Option-double-click on the name renames it in place, like F2.
			if ( ! event.altKey || ! event.target.closest( '.outliner-name' ) ) return;
			event.stopPropagation();
			if ( editor.keymap.actionAvailable( 'renameObject' ) ) renameInPlace( object );

		} );
		option.addEventListener( 'contextmenu', event => {

			event.preventDefault();
			event.stopPropagation();
			if ( ! editor.selector.selection.includes( object ) ) editor.select( object );
			openOutlinerMenu( event, object );

		} );

		// opener

		if ( nodeStates.has( object ) ) {

			const state = filtering || nodeStates.get( object );

			const opener = document.createElement( 'span' );
			opener.classList.add( 'opener' );

			if ( object.children.some( child => ! child.userData?.runtimeOnly ) ) {

				option.setAttribute( 'aria-expanded', String( state ) );
				opener.classList.add( state ? 'open' : 'closed' );
				if ( ! filtering ) opener.addEventListener( 'click', function ( event ) {

					event.stopPropagation();
					nodeStates.set( object, ! state );
					refreshOutliner();

				} );

			}

			option.insertBefore( opener, option.firstChild );

		}

		return option;

	}


	function inheritedFrom( object, key ) {

		for ( let parent = object.parent; parent; parent = parent.parent ) if ( parent.userData?.threeditor?.[ key ] === true ) return parent;
		return null;

	}

	function addRestrictions( option, object ) {

		const controls = document.createElement( 'span' );
		controls.className = 'outliner-restrictions';
		const name = object.name || getObjectType( object );
		const flags = object.userData?.threeditor || {};
		const viewport = editor.viewportVisibility;
		const hiddenHere = viewport.hidden.has( object.uuid );
		option.classList.toggle( 'viewport-hidden', ! viewport.allows( object ) );
		const items = [
			...( object === editor.camera ? [] : [ { key: 'disabled', on: ! flags.disabled, label: flags.disabled ? 'Enable' : 'Disable', 
				// Blender-style checkbox: ticked while the object is enabled.
				svg: ! flags.disabled && ! inheritedFrom( object, 'disabled' ) ? '<rect x="2" y="2" width="12" height="12" rx="2.5" fill="currentColor" stroke="none"/><path d="m4.8 8.2 2.2 2.2 4.2-4.6" stroke="var(--theme-background)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>' : '<rect x="2.5" y="2.5" width="11" height="11" rx="2.2"/>' } ] ),
			{ key: 'visible', on: object.visible && ! hiddenHere, label: hiddenHere ? 'Show in viewport' : object.visible ? 'Hide' : 'Show',
				svg: object.visible && ! hiddenHere ? '<path d="M1 8s2.6-4.5 7-4.5S15 8 15 8s-2.6 4.5-7 4.5S1 8 1 8z"/><circle cx="8" cy="8" r="2"/>' : '<path d="M1 6c4 5 10 5 14 0M4 9l-1 2m5-1v3m4-4 1 2"/>' },
			{ key: 'unselectable', on: ! flags.unselectable, label: flags.unselectable ? 'Enable viewport selection for' : 'Disable viewport selection for',
				// As in Blender: a solid arrow can be picked, an outline can't.
				svg: ! flags.unselectable && ! inheritedFrom( object, 'unselectable' ) ? '<path d="M3 2l9 7-4 1-2 4z" fill="currentColor" stroke-linejoin="round"/>' : '<path d="M3 2l9 7-4 1-2 4z" stroke-linejoin="round"/>' },
			{ key: 'locked', on: ! flags.locked, label: flags.locked ? 'Unlock transforms for' : 'Lock transforms for', svg: flags.locked ? '<rect x="3" y="7" width="10" height="7" rx="1"/><path d="M5 7V5a3 3 0 016 0v2"/>' : '<rect x="3" y="7" width="10" height="7" rx="1"/><path d="M5 7V5a3 3 0 015-2"/>' }
		];
		for ( const item of items ) {

			const button = document.createElement( 'button' );
			button.type = 'button';
			button.className = 'outliner-restriction';
			button.title = item.label + ' ' + name;
			button.setAttribute( 'aria-label', button.title );
			button.setAttribute( 'aria-pressed', String( item.on ) );
			// A restriction set on a parent (or the Scene) applies to everything
			// under it, so show it here too instead of looking switched on.
			const owner = item.key === 'visible' ? null : inheritedFrom( object, item.key );
			if ( owner ) {

				button.classList.add( 'inherited' );
				button.title += ' · ' + ( item.key === 'disabled' ? 'disabled' : item.key === 'locked' ? 'locked' : 'unselectable' ) + ' by ' + ( owner.name || getObjectType( owner ) );
				button.setAttribute( 'aria-label', button.title );

			}
			button.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4">${ item.svg }</svg>`;
			button.addEventListener( 'pointerdown', event => event.stopPropagation() );
			button.addEventListener( 'dblclick', event => event.stopPropagation() );
			button.addEventListener( 'click', event => {

				event.stopPropagation();
				let command;
				if ( item.key === 'visible' && hiddenHere ) {

					const hidden = new Set( viewport.hidden );
					hidden.delete( object.uuid );
					viewport.changeHidden( 'Show in viewport', hidden );
					return;

				}
				if ( item.key === 'visible' ) command = new SetValueCommand( editor, object, 'visible', ! object.visible );
				else {

					const data = { ...object.userData, threeditor: { ...object.userData?.threeditor, [ item.key ]: ! object.userData?.threeditor?.[ item.key ] } };
					command = new SetValueCommand( editor, object, 'userData', data );

				}
				command.updatable = false;
				editor.execute( command );

			} );
			controls.appendChild( button );

		}
		option.appendChild( controls );

	}

	function getMaterialName( material ) {

		if ( Array.isArray( material ) ) {

			const array = [];

			for ( let i = 0; i < material.length; i ++ ) {

				array.push( material[ i ].name );

			}

			return array.join( ',' );

		}

		return material.name;

	}

	function escapeHTML( html ) {

		return html
			.replace( /&/g, '&amp;' )
			.replace( /"/g, '&quot;' )
			.replace( /'/g, '&#39;' )
			.replace( /</g, '&lt;' )
			.replace( />/g, '&gt;' );

	}

	function getObjectType( object ) {

		const assetType = object.userData.assetObject?.type;
		const reference = object.userData.modelReference?.kind;
		const kind = object.geometry?.userData.modeling?.kind;
		if ( isProjector( object ) ) return 'Projector';
		if ( reference === 'image' ) return 'ImageReference';
		if ( reference === 'volume' ) return 'VolumeReference';
		if ( object.userData.physicsJoint ) return 'Joint';
		if ( object.userData.emptyDisplay ) return 'Empty';
		if ( object.userData.armature ) return 'Armature';
		if ( object.isBone ) return 'Bone';
		if ( assetType === 'gaussian-splat' ) return 'Scan';
		if ( assetType === 'model' ) return 'Model';
		if ( object.isScene ) return 'Scene';
		if ( object.isCamera ) return 'Camera';
		if ( object.isLight ) return 'Light';
		if ( kind === 'shape' ) return 'Shape';
		if ( object.isMesh ) return 'Mesh';
		if ( object.isLine ) return 'Line';
		if ( object.isPoints ) return 'Points';
		if ( object.isGroup ) return 'Group';

		return 'Object3D';

	}

	function buildHTML( object ) {

		const type = getObjectType( object );
		let html = `<span class="type ${ type }" title="${ type === 'Line' ? 'Line or curve' : type }">${ glyph( type ) }</span> <span class="outliner-name">${ escapeHTML( object.name ) }</span>`;

		if ( object.isMesh ) {

			const geometry = object.geometry;
			const material = object.material;

			const materialName = getMaterialName( material );
			if ( geometry.name ) html += ` <span class="type Geometry" title="Geometry">${ glyph( 'Geometry' ) }</span> ${ escapeHTML( geometry.name ) }`;
			if ( materialName ) html += ` <span class="type Material" title="Material">${ glyph( 'Material' ) }</span> ${ escapeHTML( materialName ) }`;

		}

		if ( object === editor.mainCameraSource ) html += ' <span class="main-camera-glyph" title="Main camera for Play and export" aria-label="Main camera">★</span>';
		html += addonBadges( object );
		html += getScript( object.uuid );

		return html;

	}

	// Glyphs add-ons add after a name (ctx.addBadge), such as Cloth's cloth and collider marks.
	function addonBadges( object ) {

		let html = '';
		for ( const badge of editor.addons?.contributions ?? [] ) {

			if ( badge.kind !== 'badge' ) continue;
			try {

				if ( ! badge.match?.( object ) ) continue;
				const title = escapeHTML( String( typeof badge.title === 'function' ? badge.title( object ) : badge.title ) );
				const glyph = /^\s*<svg[\s>]/i.test( badge.glyph ?? '' ) ? badge.glyph : escapeHTML( String( badge.glyph ?? '•' ) );
				html += ` <span class="addon-badge" title="${ title }" aria-label="${ title }">${ glyph }</span>`;

			} catch ( error ) {

				console.warn( `Add-on badge ${ badge.label }:`, error );

			}

		}
		return html;

	}

	function getScript( uuid ) {

		if ( editor.scripts[ uuid ] === undefined ) return '';

		if ( editor.scripts[ uuid ].length === 0 ) return '';

		return ` <button type="button" class="type Script" aria-label="Toggle script" title="Toggle Script Window" aria-controls="editor-2d">${ glyph( 'Script' ) }</button>`;

	}

	let ignoreObjectSelectedSignal = false;

	const outliner = new UIOutliner( editor );
	outliner.setId( 'outliner' );
	function openOutlinerMenu( event, object = editor.scene ) {

		const parent = object?.isGroup || object === editor.scene ? object : object?.parent || editor.scene;
		const add = collection => {

			const child = collection ? new THREE.Group() : new THREE.Object3D();
			child.name = collection ? 'Collection' : 'Empty';
			editor.execute( new AddObjectCommand( editor, child, parent ) );

		};
		editor.contextMenu?.show( 'Outliner', [
			{ label: 'New Collection', section: 'Add', run: () => add( true ) },
			{ label: 'New Empty', section: 'Add', run: () => add( false ) },
			{ label: 'Set Parent · Keep Transform', section: 'Hierarchy', disabled: ! canParentSelection( editor, false ), run: () => changeParent( editor, false, 'keepWorld' ) },
			{ label: 'Clear Parent · Keep Transform', section: 'Hierarchy', disabled: ! canParentSelection( editor, true ), run: () => changeParent( editor, true, 'keepWorld' ) },
			...( object !== editor.scene ? editor.addons?.contextActions( [ ...editor.selector.selection ] ) ?? [] : [] )
		], { x: event.clientX, y: event.clientY } );

	}
	outliner.dom.addEventListener( 'contextmenu', event => {

		if ( event.target.closest( '.option' ) ) return;
		event.preventDefault();
		openOutlinerMenu( event );

	} );
	outliner.onChange( function ( event ) {

		const id = parseInt( outliner.getValue() );
		if ( id === editor.scene.id ) revealScene();

		// Shift-click spans from the nearest selected row; Cmd/Ctrl-click
		// adds or removes one row. The scene and the main camera can't be
		// part of a group selection.
		const groupable = object => object && object !== editor.scene && object !== editor.camera;
		const objectOf = value => value === editor.camera.id ? editor.camera : editor.scene.getObjectById( value );
		const clicked = objectOf( id );
		const selection = editor.selector.selection.filter( groupable );
		if ( ( event.metaKey || event.ctrlKey ) && groupable( clicked ) ) {

			editor.selector.setSelection( selection.includes( clicked ) ? selection.filter( object => object !== clicked ) : [ ...selection, clicked ] );
			return;

		}
		if ( event.shiftKey && groupable( clicked ) && selection.length ) {

			const rows = outliner.options.map( option => objectOf( option.value ) );
			const at = rows.indexOf( clicked );
			let from = - 1;
			for ( const object of selection ) {

				const index = rows.indexOf( object );
				if ( index !== - 1 && ( from === - 1 || Math.abs( index - at ) < Math.abs( from - at ) ) ) from = index;

			}
			if ( at !== - 1 && from !== - 1 ) {

				const span = rows.slice( Math.min( from, at ), Math.max( from, at ) + 1 ).filter( groupable );
				// Keep the clicked row last so it becomes the active object.
				editor.selector.setSelection( [ ...selection.filter( object => ! span.includes( object ) ), ...span.filter( object => object !== clicked ), clicked ] );
				return;

			}

		}

		ignoreObjectSelectedSignal = true;

		editor.selectById( id );

		ignoreObjectSelectedSignal = false;

	} );
	// Turn a row's name into a text field, as Blender's outliner does.
	// Enter or leaving the field renames; Escape keeps the old name.
	function renameInPlace( object ) {

		const option = outliner.options.find( item => item.value === object.id );
		const label = option?.querySelector( ':scope > .outliner-name' );
		if ( ! label || ! option.isConnected || ! option.offsetParent ) return false;
		option.scrollIntoView( { block: 'nearest' } );
		const input = document.createElement( 'input' );
		input.className = 'outliner-rename';
		input.value = object.name;
		input.setAttribute( 'aria-label', 'Name of ' + object.name );
		const draggable = option.draggable;
		option.draggable = false;
		label.replaceChildren( input );
		let finished = false;
		const finish = commit => {

			if ( finished ) return;
			finished = true;
			option.draggable = draggable;
			const value = input.value.trim();
			label.textContent = object.name;
			if ( commit && value && value !== object.name && editor.keymap.actionAvailable( 'renameObject' ) ) {

				const command = new SetValueCommand( editor, object, 'name', value );
				command.updatable = false;
				editor.execute( command, 'Rename Object' );

			}
			outliner.dom.focus( { preventScroll: true } );

		};
		input.addEventListener( 'keydown', event => {

			event.stopPropagation();
			if ( event.key === 'Enter' ) { event.preventDefault(); finish( true ); }
			if ( event.key === 'Escape' ) { event.preventDefault(); finish( false ); }

		} );
		input.addEventListener( 'blur', () => finish( true ) );
		for ( const type of [ 'click', 'dblclick', 'pointerdown', 'mousedown', 'dragstart' ] ) input.addEventListener( type, event => event.stopPropagation() );
		input.focus();
		input.select();
		return true;

	}
	editor.renameInOutliner = renameInPlace;

	outliner.onDblClick( function () {

		editor.focusById( parseInt( outliner.getValue() ) );

	} );
	outlinerArea.append( outliner.dom );
	search.addEventListener( 'input', refreshOutliner );

	// background

	// Collapsible groups: a chevron on a group's header row folds its setting rows away (remembered per group).
	// A row shows when it applies (show()) and its group is open.
	const groups = new Map();
	function settingGroup( name, headerRow ) {

		let collapsed = false;
		try { collapsed = localStorage.getItem( 'threeditor/sceneGroup/' + name ) === 'collapsed'; } catch { /* storage unavailable */ }
		const chevron = document.createElement( 'button' );
		chevron.type = 'button';
		chevron.className = 'chevron-button scene-group-chevron';
		const group = { rows: [], chevron, get collapsed() { return collapsed; } };
		const sync = () => {

			chevron.classList.toggle( 'collapsed', collapsed );
			chevron.setAttribute( 'aria-expanded', String( ! collapsed ) );
			chevron.title = ( collapsed ? 'Show ' : 'Hide ' ) + name + ' settings';
			chevron.style.visibility = group.rows.some( row => row.applies !== false ) ? '' : 'hidden';
			for ( const row of group.rows ) row.setDisplay( row.applies !== false && ! collapsed ? '' : 'none' );

		};
		group.sync = sync;
		chevron.onclick = () => {

			collapsed = ! collapsed;
			try { localStorage.setItem( 'threeditor/sceneGroup/' + name, collapsed ? 'collapsed' : 'open' ); } catch { /* storage unavailable */ }
			sync();

		};
		headerRow.dom.firstElementChild.prepend( chevron );
		groups.set( name, group );
		return group;

	}
	function show( row, applies ) {

		row.applies = applies;
		row.group?.sync();
		if ( ! row.group ) row.setDisplay( applies ? '' : 'none' );

	}
	function joinGroup( group, rows ) {

		for ( const row of rows ) { row.group = group; group.rows.push( row ); }
		group.sync();

	}

	const backgroundRow = new UIRow();

	const backgroundType = new UISelect().setOptions( {

		'Default': 'Default',
		'Color': 'Color',
		'Texture': 'Texture',
		'Equirectangular': 'Equirect'

	} ).setWidth( '150px' );
	backgroundType.setValue( 'Default' );
	backgroundType.onChange( function () {

		onBackgroundChanged();
		refreshBackgroundUI();
		refreshEnvironmentUI();

	} );

	const backgroundLabel = strings.getKey( 'sidebar/scene/background' );
	backgroundType.dom.setAttribute( 'aria-label', backgroundLabel );
	backgroundRow.add( new UIText( backgroundLabel ).setClass( 'Label' ) );
	backgroundRow.add( backgroundType );

	const backgroundColor = new UIColor().setValue( '#000000' ).setMarginLeft( '8px' ).onInput( onBackgroundChanged );
	backgroundRow.add( backgroundColor );

	const backgroundTexture = new UITexture( editor ).setMarginLeft( '8px' ).onChange( onBackgroundChanged );
	backgroundTexture.setDisplay( 'none' );
	backgroundRow.add( backgroundTexture );

	const backgroundEquirectangularTexture = new UITexture( editor ).setMarginLeft( '8px' ).onChange( onBackgroundChanged );
	backgroundEquirectangularTexture.setDisplay( 'none' );
	backgroundRow.add( backgroundEquirectangularTexture );

	const backgroundColorSpaceRow = new UIRow();
	backgroundColorSpaceRow.setDisplay( 'none' );
	backgroundColorSpaceRow.setMarginLeft( '120px' );

	const backgroundColorSpace = new UISelect().setOptions( {

		[ THREE.NoColorSpace ]: 'No Color Space',
		[ THREE.LinearSRGBColorSpace ]: 'srgb-linear',
		[ THREE.SRGBColorSpace ]: 'srgb',

	} ).setWidth( '150px' );
	backgroundColorSpace.setValue( THREE.NoColorSpace );
	backgroundColorSpace.onChange( onBackgroundChanged );
	backgroundColorSpaceRow.add( backgroundColorSpace );

	container.add( backgroundRow );
	container.add( backgroundColorSpaceRow );

	// Each setting gets its own labelled, indented row (Blender-style sub-settings); hiding the row hides its key diamond too.
	function settingRow( label, field ) {

		const row = new UIRow().add( new UIText( label ).setClass( 'Label' ).addClass( 'scene-setting-label' ), field );
		container.add( row );
		return row;

	}

	const backgroundBlurriness = new UINumber( 0 ).setWidth( '60px' ).setRange( 0, 1 ).onChange( onBackgroundChanged );
	const backgroundIntensity = new UINumber( 1 ).setWidth( '60px' ).setRange( 0, Infinity ).onChange( onBackgroundChanged );
	const backgroundRotation = new UINumber( 0 ).setWidth( '60px' ).setRange( - 180, 180 ).setStep( 10 ).setNudge( 0.1 ).setUnit( '°' ).onChange( onBackgroundChanged );
	const backgroundEquirectRows = [ settingRow( 'Blur', backgroundBlurriness ), settingRow( 'Intensity', backgroundIntensity ), settingRow( 'Rotation', backgroundRotation ) ];
	backgroundColorSpaceRow.applies = false; backgroundEquirectRows.forEach( row => { row.applies = false; } );
	joinGroup( settingGroup( 'Background', backgroundRow ), [ backgroundColorSpaceRow, ...backgroundEquirectRows ] );

	function onBackgroundChanged() {

		signals.sceneBackgroundChanged.dispatch(
			backgroundType.getValue(),
			backgroundColor.getHexValue(),
			backgroundTexture.getValue(),
			backgroundEquirectangularTexture.getValue(),
			backgroundColorSpace.getValue(),
			backgroundBlurriness.getValue(),
			backgroundIntensity.getValue(),
			backgroundRotation.getValue()
		);

	}

	function refreshBackgroundUI() {

		const type = backgroundType.getValue();

		backgroundType.setWidth( type === 'Default' ? '150px' : '110px' );
		backgroundColor.setDisplay( type === 'Color' ? '' : 'none' );
		backgroundTexture.setDisplay( type === 'Texture' ? '' : 'none' );
		backgroundEquirectangularTexture.setDisplay( type === 'Equirectangular' ? '' : 'none' );
		for ( const row of backgroundEquirectRows ) show( row, type === 'Equirectangular' );

		if ( type === 'Texture' || type === 'Equirectangular' ) {

			show( backgroundColorSpaceRow, true );

		} else {

			show( backgroundColorSpaceRow, false );

		}

	}

	// environment

	const environmentRow = new UIRow();

	const environmentType = new UISelect().setOptions( {

		'Default': 'Default',
		'Equirectangular': 'Equirect',
		'None': 'None'

	} ).setWidth( '150px' );
	environmentType.setValue( 'Default' );
	environmentType.onChange( function () {

		onEnvironmentChanged();
		refreshEnvironmentUI();

	} );

	const environmentLabel = strings.getKey( 'sidebar/scene/environment' );
	environmentType.dom.setAttribute( 'aria-label', environmentLabel );
	environmentRow.add( new UIText( environmentLabel ).setClass( 'Label' ) );
	environmentRow.add( environmentType );

	const environmentEquirectangularTexture = new UITexture( editor ).setMarginLeft( '8px' ).onChange( onEnvironmentChanged );
	environmentEquirectangularTexture.setDisplay( 'none' );
	environmentRow.add( environmentEquirectangularTexture );

	container.add( environmentRow );

	// Intensity scales the environment's light; rotation turns it about the vertical axis.
	// With Default and a background image the environment follows the background's rotation, so rotation hides.
	const environmentIntensity = new UINumber( 1 ).setWidth( '60px' ).setRange( 0, Infinity ).setPrecision( 2 ).onChange( () => {

		const value = environmentIntensity.getValue();
		if ( value !== editor.scene.environmentIntensity ) editor.execute( new SetValueCommand( editor, editor.scene, 'environmentIntensity', value ) );

	} );
	environmentIntensity.dom.title = 'Environment intensity';
	const environmentRotation = new UINumber( 0 ).setWidth( '60px' ).setRange( - 180, 180 ).setStep( 10 ).setNudge( 0.1 ).setUnit( '°' ).onChange( () => {

		const scene = editor.scene;
		const y = environmentRotation.getValue() * THREE.MathUtils.DEG2RAD;
		if ( Math.abs( y - scene.environmentRotation.y ) < 1e-6 ) return;
		const next = scene.environmentRotation.clone(); next.y = y;
		editor.execute( new SetValueCommand( editor, scene, 'environmentRotation', next ) );

	} );
	environmentRotation.dom.title = 'Environment rotation';
	const environmentIntensityRow = settingRow( 'Intensity', environmentIntensity );
	const environmentRotationRow = settingRow( 'Rotation', environmentRotation );
	joinGroup( settingGroup( 'Environment', environmentRow ), [ environmentIntensityRow, environmentRotationRow ] );

	function onEnvironmentChanged() {

		signals.sceneEnvironmentChanged.dispatch(
			environmentType.getValue(),
			environmentEquirectangularTexture.getValue()
		);

	}

	function refreshEnvironmentUI() {

		const type = environmentType.getValue();

		environmentType.setWidth( type !== 'Equirectangular' ? '150px' : '110px' );
		environmentEquirectangularTexture.setDisplay( type === 'Equirectangular' ? '' : 'none' );
		const followsBackground = type === 'Default' && editor.scene.background?.isTexture;
		show( environmentIntensityRow, type !== 'None' );
		show( environmentRotationRow, type !== 'None' && ! followsBackground );
		environmentIntensity.setValue( editor.scene.environmentIntensity );
		environmentRotation.setValue( editor.scene.environmentRotation.y * THREE.MathUtils.RAD2DEG );

	}

	// fog

	function onFogChanged() {

		signals.sceneFogChanged.dispatch(
			fogType.getValue(),
			fogColor.getHexValue(),
			fogNear.getValue(),
			fogFar.getValue(),
			fogDensity.getValue()
		);

	}

	function onFogSettingsChanged() {

		signals.sceneFogSettingsChanged.dispatch(
			fogType.getValue(),
			fogColor.getHexValue(),
			fogNear.getValue(),
			fogFar.getValue(),
			fogDensity.getValue()
		);

	}

	const fogTypeRow = new UIRow();
	const fogType = new UISelect().setOptions( {

		'None': 'None',
		'Fog': 'Linear',
		'FogExp2': 'Exponential'

	} ).setWidth( '150px' );
	fogType.onChange( function () {

		onFogChanged();
		refreshFogUI();

	} );

	const fogLabel = strings.getKey( 'sidebar/scene/fog' );
	fogType.dom.setAttribute( 'aria-label', fogLabel );
	fogTypeRow.add( new UIText( fogLabel ).setClass( 'Label' ) );
	fogTypeRow.add( fogType );

	container.add( fogTypeRow );

	const fogColor = new UIColor().setValue( '#aaaaaa' );
	fogColor.onInput( onFogSettingsChanged );
	const fogNear = new UINumber( 0.1 ).setWidth( '60px' ).setRange( 0, Infinity ).onChange( onFogSettingsChanged );
	const fogFar = new UINumber( 50 ).setWidth( '60px' ).setRange( 0, Infinity ).onChange( onFogSettingsChanged );
	const fogDensity = new UINumber( 0.05 ).setWidth( '60px' ).setRange( 0, 0.1 ).setStep( 0.001 ).setPrecision( 3 ).onChange( onFogSettingsChanged );
	const fogColorRow = settingRow( 'Color', fogColor );
	const fogNearRow = settingRow( 'Start', fogNear );
	const fogFarRow = settingRow( 'End', fogFar );
	const fogDensityRow = settingRow( 'Density', fogDensity );
	for ( const row of [ fogColorRow, fogNearRow, fogFarRow, fogDensityRow ] ) row.applies = false;
	joinGroup( settingGroup( 'Fog', fogTypeRow ), [ fogColorRow, fogNearRow, fogFarRow, fogDensityRow ] );

	// post-processing: bloom & focus (depth of field)

	function updatePostProcessing() {

		const next = {
			...DEFAULT_POSTPROCESSING,
			...( editor.scene.userData.postprocessing || {} ),
			bloom: bloomEnabled.getValue(),
			bloomStrength: bloomStrength.getValue(),
			bloomRadius: bloomRadius.getValue(),
			bloomThreshold: bloomThreshold.getValue(),
			dof: dofEnabled.getValue(),
			focus: dofFocus.getValue(),
			aperture: dofAperture.getValue(),
			maxblur: dofMaxBlur.getValue()
		};
		const command = new SetValueCommand( editor, editor.scene, 'userData', { ...editor.scene.userData, postprocessing: next } );
		command.updatable = false;
		editor.execute( command );

	}

	const bloomRow = new UIRow();
	bloomRow.add( new UIText( 'Bloom' ).setClass( 'Label' ) );
	const bloomEnabled = new UICheckbox( false ).onChange( updatePostProcessing );
	bloomEnabled.dom.setAttribute( 'aria-label', 'Bloom' );
	bloomRow.add( bloomEnabled );
	container.add( bloomRow );
	const bloomStrength = new UINumber( DEFAULT_POSTPROCESSING.bloomStrength ).setWidth( '60px' ).setRange( 0, 5 ).setStep( 0.05 ).onChange( updatePostProcessing );
	const bloomRadius = new UINumber( DEFAULT_POSTPROCESSING.bloomRadius ).setWidth( '60px' ).setRange( 0, 2 ).setStep( 0.05 ).onChange( updatePostProcessing );
	const bloomThreshold = new UINumber( DEFAULT_POSTPROCESSING.bloomThreshold ).setWidth( '60px' ).setRange( 0, 2 ).setStep( 0.05 ).onChange( updatePostProcessing );
	bloomStrength.dom.title = 'Bloom strength'; bloomRadius.dom.title = 'Bloom radius'; bloomThreshold.dom.title = 'Bloom threshold';
	const bloomRows = [ settingRow( 'Strength', bloomStrength ), settingRow( 'Radius', bloomRadius ), settingRow( 'Threshold', bloomThreshold ) ];
	bloomRows.forEach( row => { row.applies = false; } );
	joinGroup( settingGroup( 'Bloom', bloomRow ), bloomRows );

	const dofRow = new UIRow();
	dofRow.add( new UIText( 'Focus' ).setClass( 'Label' ) );
	const dofEnabled = new UICheckbox( false ).onChange( updatePostProcessing );
	dofEnabled.dom.setAttribute( 'aria-label', 'Focus' );
	dofRow.add( dofEnabled );
	container.add( dofRow );
	const dofFocus = new UINumber( DEFAULT_POSTPROCESSING.focus ).setWidth( '60px' ).setRange( 0.1, 1000 ).setStep( 0.1 ).onChange( updatePostProcessing );
	const dofAperture = new UINumber( DEFAULT_POSTPROCESSING.aperture ).setWidth( '60px' ).setRange( 0, 0.05 ).setStep( 0.0005 ).setPrecision( 4 ).onChange( updatePostProcessing );
	const dofMaxBlur = new UINumber( DEFAULT_POSTPROCESSING.maxblur ).setWidth( '60px' ).setRange( 0, 0.05 ).setStep( 0.001 ).setPrecision( 3 ).onChange( updatePostProcessing );
	dofFocus.dom.title = 'Focus distance'; dofAperture.dom.title = 'Aperture'; dofMaxBlur.dom.title = 'Max blur';
	const dofRows = [ settingRow( 'Distance', dofFocus ), settingRow( 'Aperture', dofAperture ), settingRow( 'Max blur', dofMaxBlur ) ];
	dofRows.forEach( row => { row.applies = false; } );
	joinGroup( settingGroup( 'Focus', dofRow ), dofRows );

	//

	for ( const [ field, kind, property, title, anchor = field ] of [
		[ backgroundColor, 'object', 'background', 'Background color' ],
		[ backgroundBlurriness, 'object', 'backgroundBlurriness', 'Background blur' ],
		[ backgroundIntensity, 'object', 'backgroundIntensity', 'Background intensity' ],
		[ environmentIntensity, 'object', 'environmentIntensity', 'Environment intensity' ],
		[ fogColor, 'fog', 'color', 'Fog color' ], [ fogNear, 'fog', 'near', 'Fog near' ],
		[ fogFar, 'fog', 'far', 'Fog far' ], [ fogDensity, 'fog', 'density', 'Fog density' ],
		[ bloomEnabled, 'effect', 'bloom', 'Bloom', { dom: bloomRow.dom.firstElementChild } ],
		[ bloomStrength, 'effect', 'bloomStrength', 'Bloom strength' ],
		[ bloomRadius, 'effect', 'bloomRadius', 'Bloom radius' ], [ bloomThreshold, 'effect', 'bloomThreshold', 'Bloom threshold' ],
		[ dofEnabled, 'effect', 'dof', 'Focus', { dom: dofRow.dom.firstElementChild } ],
		[ dofFocus, 'effect', 'focus', 'Focus distance' ], [ dofAperture, 'effect', 'aperture', 'Aperture' ],
		[ dofMaxBlur, 'effect', 'maxblur', 'Maximum blur' ]
	] ) addTimelineKey( editor, anchor, title, () => ( { object: editor.scene.uuid, kind, property, label: title } ),
		{ field, display: value => field.setValue( value ) } );

	addTimelineKey( editor, backgroundRotation, 'Background rotation', () => ( {
		object: editor.scene.uuid, kind: 'object', property: 'backgroundRotation', label: 'Background rotation'
	} ), { display: value => backgroundRotation.setValue( value[ 1 ] * THREE.MathUtils.RAD2DEG ) } );
	addTimelineKey( editor, environmentRotation, 'Environment rotation', () => ( {
		object: editor.scene.uuid, kind: 'object', property: 'environmentRotation', label: 'Environment rotation'
	} ), { display: value => environmentRotation.setValue( value[ 1 ] * THREE.MathUtils.RAD2DEG ) } );

	// Keyframe diamonds sit right after the row's label, as in the Object and Material panels.
	for ( const dot of container.dom.querySelectorAll( '.Row > .timeline-key-dot' ) ) {

		const label = dot.parentElement.querySelector( ':scope > .Label' );
		if ( label && label.nextElementSibling !== dot ) label.after( dot );

	}

	function refreshOutliner() {

		const camera = editor.camera;
		const scene = editor.scene;
		const query = search.value.trim().toLowerCase();
		const matches = new Set();
		function match( object ) {

			if ( object.userData?.runtimeOnly ) return false;
			const childMatches = object.children.map( match ).some( Boolean );
			if ( ! childMatches && ! [ object.name, getObjectType( object ) ].some( name => name.toLowerCase().includes( query ) ) ) return false;
			matches.add( object );
			return true;

		}
		if ( query ) { match( camera ); match( scene ); }
		if ( ! nodeStates.has( scene ) ) nodeStates.set( scene, true );
		const options = [ camera, scene ].filter( object => ! query || matches.has( object ) ).map( object => buildOption( object, false, Boolean( query ) ) );

		( function addObjects( objects, pad ) {

			for ( let i = 0, l = objects.length; i < l; i ++ ) {

				const object = objects[ i ];
				if ( object.userData?.runtimeOnly || query && ! matches.has( object ) ) continue;

				if ( nodeStates.has( object ) === false ) {

					nodeStates.set( object, false );

				}

				const option = buildOption( object, true, Boolean( query ) );
				option.style.paddingLeft = ( pad * 18 ) + 'px';
				option.setAttribute( 'aria-level', String( pad + 2 ) );
				options.push( option );

				if ( query || nodeStates.get( object ) === true ) {

					addObjects( object.children, pad + 1 );

				}

			}

		} )( query || nodeStates.get( scene ) ? scene.children : [], 0 );

		outliner.setOptions( options );

		outliner.setValues( editor.selector.selection.map( object => object.id ), editor.selected?.id );

	}

	function refreshUI() {

		refreshOutliner();
		const scene = editor.scene;
		backgroundType.setValue( editor.backgroundType );

		switch ( editor.backgroundType ) {

			// The type and the background can disagree for a moment (Editor.clear empties the background first).
			case 'Color':
				if ( scene.background?.isColor ) backgroundColor.setHexValue( scene.background.getHex() );
				break;

			case 'Texture':
				backgroundTexture.setValue( scene.background );
				if ( scene.background ) backgroundColorSpace.setValue( scene.background.colorSpace );
				break;

			case 'Equirectangular':
				backgroundEquirectangularTexture.setValue( scene.background );
				backgroundBlurriness.setValue( scene.backgroundBlurriness );
				backgroundIntensity.setValue( scene.backgroundIntensity );
				if ( scene.background ) backgroundColorSpace.setValue( scene.background.colorSpace );
				break;

			default:
				backgroundTexture.setValue( null );
				backgroundEquirectangularTexture.setValue( null );
				backgroundColorSpace.setValue( THREE.NoColorSpace );

		}

		environmentType.setValue( editor.environmentType );

		if ( editor.environmentType === 'Equirectangular' ) {

			environmentEquirectangularTexture.setValue( scene.environment );

		} else {

			environmentEquirectangularTexture.setValue( null );

		}

		if ( scene.fog ) {

			fogColor.setHexValue( scene.fog.color.getHex() );

			if ( scene.fog.isFog ) {

				fogType.setValue( 'Fog' );
				fogNear.setValue( scene.fog.near );
				fogFar.setValue( scene.fog.far );

			} else if ( scene.fog.isFogExp2 ) {

				fogType.setValue( 'FogExp2' );
				fogDensity.setValue( scene.fog.density );

			}

		} else {

			fogType.setValue( 'None' );

		}

		refreshBackgroundUI();
		refreshEnvironmentUI();
		refreshFogUI();

		const pp = { ...DEFAULT_POSTPROCESSING, ...( scene.userData.postprocessing || {} ) };
		bloomEnabled.setValue( Boolean( pp.bloom ) );
		bloomStrength.setValue( pp.bloomStrength );
		bloomRadius.setValue( pp.bloomRadius );
		bloomThreshold.setValue( pp.bloomThreshold );
		for ( const row of bloomRows ) show( row, Boolean( pp.bloom ) );
		dofEnabled.setValue( Boolean( pp.dof ) );
		dofFocus.setValue( pp.focus );
		dofAperture.setValue( pp.aperture );
		dofMaxBlur.setValue( pp.maxblur );
		for ( const row of dofRows ) show( row, Boolean( pp.dof ) );

	}

	function refreshFogUI() {

		const type = fogType.getValue();

		show( fogColorRow, type !== 'None' );
		show( fogNearRow, type === 'Fog' );
		show( fogFarRow, type === 'Fog' );
		show( fogDensityRow, type === 'FogExp2' );

	}

	refreshUI();

	// events

	signals.editorCleared.add( refreshUI );

	signals.sceneGraphChanged.add( refreshUI );

	signals.cameraResetted.add( refreshUI );
	signals.projectLoaded.add( refreshUI );
	signals.viewportVisibilityChanged.add( refreshUI );
	signals.viewportCameraChanged.add( refreshUI ); // the main camera star follows timeline marker cuts
	editor.addons?.listeners.add( refreshUI );

	signals.objectChanged.add( function ( object, attribute ) {

		if ( object === editor.scene && /^environment(Intensity|Rotation)$/.test( attribute ) ) refreshEnvironmentUI(); // undo, redo, keys
		if ( attribute === 'userData' ) {

			refreshUI();
			return;

		}
		const options = outliner.options;

		for ( let i = 0; i < options.length; i ++ ) {

			const option = options[ i ];

			if ( option.value === object.id ) {

				const openerElement = option.querySelector( ':scope > .opener' );

				option.innerHTML = buildHTML( object );
				addRestrictions( option, object );

				if ( openerElement !== null ) option.insertBefore( openerElement, option.firstChild );

				return;

			}

		}

	} );

	signals.scriptAdded.add( function () {

		if ( editor.selected !== null ) signals.objectChanged.dispatch( editor.selected );

	} );

	signals.scriptRemoved.add( function () {

		if ( editor.selected !== null ) signals.objectChanged.dispatch( editor.selected );

	} );


	function expandAncestors( object ) {

		let needsRefresh = false;
		let parent = object.parent;

		while ( parent && parent !== editor.scene ) {

			if ( nodeStates.get( parent ) !== true ) {

				nodeStates.set( parent, true );
				needsRefresh = true;

			}

			parent = parent.parent;

		}

		return needsRefresh;

	}

	signals.objectSelected.add( function ( object ) {

		if ( ignoreObjectSelectedSignal === true ) return;

		const selection = editor.selector.selection;

		if ( selection.length > 1 ) {

			// highlight all members of a group selection

			let needsRefresh = false;

			const values = [];

			for ( let i = 0; i < selection.length; i ++ ) {

				values.push( selection[ i ].id );
				needsRefresh = expandAncestors( selection[ i ] ) || needsRefresh;

			}

			if ( needsRefresh ) refreshUI();

			outliner.setValues( values );

		} else if ( object !== null && object.parent !== null ) {

			if ( expandAncestors( object ) ) refreshUI();

			outliner.setValue( object.id );

		} else {

			outliner.setValue( null );

		}

	} );

	signals.sceneBackgroundChanged.add( function () {

		if ( environmentType.getValue() === 'Background' ) {

			onEnvironmentChanged();
			refreshEnvironmentUI();

		}

	} );

	const updateWorld = addWorldFields( editor, container );
	for ( const signal of [ signals.historyChanged, signals.projectLoaded, signals.editorCleared ] ) signal.add( updateWorld );

	return { outlinerArea, settings: container };

}

export { SidebarScene };
