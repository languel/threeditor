import { Box3, Euler, Matrix4, Vector3 } from 'three';
import { UIPanel, UIRow, UISelect, UIText, UINumber } from './libs/ui.js';
import { SetRotationCommand } from './commands/SetRotationCommand.js';
import { SetScaleCommand } from './commands/SetScaleCommand.js';
import { SetValueCommand } from './commands/SetValueCommand.js';
import { hasRestriction } from '../../engine/scene/ObjectRestrictions.js';
import { ObjectTransformControls, TransformAxis } from './ObjectTransformControls.js?v=asset-picker-glyphs';
import { modelButton } from './modeling/ModelControls.js?v=asset-picker-glyphs';

// The viewport's N sidebar, as in Blender: tabs down its right edge, each a
// stack of collapsible panels. Item, Tool and View come first; add-ons add
// panels with ctx.addPanel(), in a tab named after the add-on unless they name
// one. The open tab and which panels are collapsed are remembered.
export function ViewportSidebar( editor, viewport, header, layout, render ) {

	const panel = new UIPanel().setId( 'viewport-item-panel' ).addClass( 'viewport-item-panel' );
	panel.dom.setAttribute( 'role', 'region' );
	panel.dom.setAttribute( 'aria-label', 'Viewport Sidebar' );
	panel.dom.hidden = true;
	viewport.appendChild( panel.dom );
	const content = document.createElement( 'div' );
	content.className = 'viewport-sidebar-content';
	const tabList = document.createElement( 'div' );
	tabList.className = 'viewport-sidebar-tabs';
	tabList.setAttribute( 'role', 'tablist' );
	tabList.setAttribute( 'aria-orientation', 'vertical' );
	tabList.setAttribute( 'aria-label', 'Sidebar tabs' );
	panel.dom.append( content, tabList );

	// Tabs: id → { id, title, page, tab, sections: Map( id → section ) }. A
	// section is { id, title, width, element, body, render, rendered, dispose }.
	const BUILT_IN = [ 'item', 'tool', 'view' ];
	const tabs = new Map();
	const opened = { ...editor.config.getKey( 'settings/viewportSidebarPanels' ) }; // panel → open, once toggled
	let active = editor.config.getKey( 'settings/viewportSidebarTab' ) || 'item';

	function ensureTab( id, title = id ) {

		if ( tabs.has( id ) ) return tabs.get( id );
		const page = document.createElement( 'div' );
		page.className = 'viewport-sidebar-page';
		page.hidden = true;
		content.append( page );
		const entry = { id, title, page, tab: tabButton( id, title ), sections: new Map() };
		tabs.set( id, entry );
		return entry;

	}

	function tabButton( id, title ) {

		const tab = document.createElement( 'button' );
		tab.type = 'button';
		tab.className = 'viewport-sidebar-tab';
		tab.textContent = title;
		tab.title = title;
		tab.setAttribute( 'role', 'tab' );
		tab.onclick = () => select( id );
		tab.onkeydown = event => {

			const order = [ ...tabs.keys() ];
			const step = { ArrowDown: 1, ArrowUp: - 1 }[ event.key ];
			if ( ! step ) return;
			event.preventDefault();
			const next = order[ ( order.indexOf( id ) + step + order.length ) % order.length ];
			select( next );
			tabs.get( next ).tab.focus();

		};
		tabList.append( tab );
		return tab;

	}

	// A collapsible panel in a tab, open unless open is false (until the user
	// toggles it). render( body ) fills it the first time it
	// shows and may return a cleanup function or { dispose }. Returns a function
	// that removes it, and the tab with it once the tab is empty.
	function addSection( { tab = 'item', tabTitle, id = 'panel', title = tabTitle || tab, width = 240, open = true, render: draw, element: given } ) {

		const owner = ensureTab( tab, tabTitle );
		removeSection( tab, id );
		const key = `${ tab }/${ id }`;
		const element = document.createElement( 'details' );
		element.className = 'viewport-sidebar-section';
		element.open = opened[ key ] ?? open;
		const summary = document.createElement( 'summary' );
		summary.textContent = title;
		const body = given || document.createElement( 'div' );
		body.classList.add( 'viewport-sidebar-section-body' );
		element.append( summary, body );
		owner.page.append( element );
		const section = { id, title, width, element, body, render: draw };
		owner.sections.set( id, section );
		element.addEventListener( 'toggle', () => {

			opened[ key ] = element.open;
			editor.config.setKey( 'settings/viewportSidebarPanels', opened );
			draw && drawSection( section );
			refresh();

		} );
		if ( active === tab ) select( tab, false );
		return () => removeSection( tab, id );

	}

	function removeSection( tab, id ) {

		const owner = tabs.get( tab );
		const section = owner?.sections.get( id );
		if ( ! section ) return;
		try { section.dispose?.(); } catch ( error ) { console.warn( `Sidebar panel ${ section.title }:`, error ); }
		section.element.remove();
		owner.sections.delete( id );
		if ( owner.sections.size || BUILT_IN.includes( tab ) ) return;
		owner.page.remove();
		owner.tab.remove();
		tabs.delete( tab );
		if ( active === tab ) select( 'item', false );

	}

	function drawSection( section ) {

		if ( ! section.render || section.rendered || panel.dom.hidden || ! section.element.open ) return;
		section.rendered = true;
		try {

			const result = section.render( section.body );
			section.dispose = typeof result === 'function' ? result : result?.dispose?.bind( result );

		} catch ( error ) {

			section.body.textContent = error.message;
			console.error( `Sidebar panel ${ section.title }:`, error );

		}

	}

	// Show a tab, drawing its panels the first time they show.
	function select( id, remember = true ) {

		if ( ! tabs.has( id ) ) id = 'item';
		active = id;
		if ( remember ) editor.config.setKey( 'settings/viewportSidebarTab', id );
		for ( const entry of tabs.values() ) {

			const on = entry.id === id;
			entry.page.hidden = ! on;
			entry.tab.setAttribute( 'aria-selected', String( on ) );
			entry.tab.tabIndex = on ? 0 : - 1;

		}
		for ( const section of tabs.get( id ).sections.values() ) drawSection( section );
		refresh();
		place();

	}

	for ( const [ id, title ] of [ [ 'item', 'Item' ], [ 'tool', 'Tool' ], [ 'view', 'View' ] ] ) ensureTab( id, title );

	// Item › Transform: the selection's transform, or the median of the
	// selected points while editing.
	const transform = new ObjectTransformControls( editor, 'Location' );
	const orderRow = new UIRow().addClass( 'viewport-rotation-order' );
	const eulerOrders = Object.fromEntries( [ 'XYZ', 'XZY', 'YXZ', 'YZX', 'ZXY', 'ZYX' ].map( value => [ value, value + ' Euler' ] ) );
	const order = new UISelect().setOptions( eulerOrders );
	order.dom.setAttribute( 'aria-label', 'Rotation order' );
	order.dom.title = 'The order rotations apply in. Changing it keeps the angles, so the object turns.';
	order.onChange( () => {

		const object = editor.selected;
		if ( ! object || hasRestriction( object, 'locked' ) || object.rotation.order === order.getValue() ) return;
		const { x, y, z } = object.rotation;
		editor.execute( new SetRotationCommand( editor, object, new Euler( x, y, z, order.getValue() ) ), 'Set rotation order' );

	} );
	orderRow.add( order );
	const [ locationRow, rotationRow, scaleRow ] = transform.rows;
	const dimensionsRow = new UIRow().add( new UIText( 'Dimensions' ).setClass( 'Label' ) );
	const dimensionFields = [ 'X', 'Y', 'Z' ].map( ( axis, index ) => {

		const input = new UINumber().setPrecision( 3 ).setUnit( 'm' ).setRange( 0, Infinity );
		input.dom.setAttribute( 'aria-label', 'Dimensions ' + axis );
		input.dom.title = 'Size along the object\'s own axis. Changing it scales the object.';
		input.onChange( () => {

			const object = editor.selected;
			if ( ! object || hasRestriction( object, 'locked' ) ) return;
			const current = dimensions( object ).getComponent( index ), wanted = input.getValue();
			if ( ! ( current > 1e-9 ) || ! ( wanted > 0 ) || Math.abs( wanted - current ) < 1e-9 ) return;
			const scale = object.scale.clone();
			scale.setComponent( index, scale.getComponent( index ) * wanted / current );
			editor.execute( new SetScaleCommand( editor, object, scale ), 'Set dimensions' );

		} );
		return input;

	} );
	dimensionsRow.add( ...dimensionFields.map( ( field, index ) => TransformAxis( 'XYZ'[ index ], field ) ) );
	const objectFields = new UIPanel().add( locationRow, rotationRow, orderRow, scaleRow, dimensionsRow );
	const pointRow = new UIRow().add( new UIText( 'Median' ).setClass( 'Label' ) );
	const pointFields = [ 'X', 'Y', 'Z' ].map( ( axis, index ) => {

		const input = new UINumber().setPrecision( 3 );
		input.dom.setAttribute( 'aria-label', 'Median ' + axis );
		input.onChange( () => {

			const model = editor.modeling;
			if ( ! model.editMode || ! model.canEdit() || model.drag || model.gesture || ! model.indices.length ) return;
			const selected = model.indices.slice();
			const offset = input.getValue() - coordinate( model, index );
			if ( ! Number.isFinite( offset ) || Math.abs( offset ) < 1e-9 || ( model.planar && index === 2 ) ) return;
			model.edit( 'Move selected points', data => {

				for ( const point of selected ) data.points[ point ][ index ] += offset;

			} );

		} );
		return input;

	} );
	pointRow.add( ...pointFields.map( ( field, index ) => TransformAxis( 'XYZ'[ index ], field ) ) );
	const empty = new UIText().addClass( 'viewport-sidebar-empty' );
	const transformBody = new UIPanel().addClass( 'viewport-sidebar-item' ).add( objectFields, pointRow, empty );
	addSection( { tab: 'item', id: 'transform', title: 'Transform', element: transformBody.dom } );

	// View › View: the lens and clipping of the camera you look through, and
	// View › 3D Cursor: where new objects and cursor snapping go.
	const viewCamera = () => layout.navigation?.camera ?? editor.viewportCamera;
	const number = ( label, unit, precision, apply ) => {

		const row = new UIRow().add( new UIText( label ).setClass( 'Label' ) );
		const input = new UINumber().setPrecision( precision ).setUnit( unit ).setRange( 0.0001, Infinity );
		input.dom.setAttribute( 'aria-label', label );
		input.onChange( () => apply( input.getValue() ) );
		row.add( input );
		return { row, input };

	};
	const setCamera = ( name, property, value ) => {

		const camera = viewCamera();
		if ( ! camera || ! Number.isFinite( value ) || Math.abs( camera[ property ] - value ) < 1e-9 ) return;
		editor.execute( new SetValueCommand( editor, camera, property, value ), name );
		camera.updateProjectionMatrix();
		render();

	};
	const focal = number( 'Focal Length', 'mm', 1, mm => {

		const camera = viewCamera();
		if ( ! camera?.isPerspectiveCamera || ! ( mm > 0 ) ) return;
		const fov = 2 * Math.atan( camera.getFilmHeight() / 2 / mm ) * 180 / Math.PI;
		setCamera( 'Set focal length', 'fov', fov );

	} );
	const clipStart = number( 'Clip Start', 'm', 3, value => setCamera( 'Set clip start', 'near', value ) );
	const clipEnd = number( 'End', 'm', 1, value => setCamera( 'Set clip end', 'far', value ) );
	const cameraName = new UIText().addClass( 'viewport-sidebar-empty' );
	const viewBody = new UIPanel().addClass( 'viewport-sidebar-fields' ).add( focal.row, clipStart.row, clipEnd.row, cameraName );
	addSection( { tab: 'view', id: 'view', title: 'View', element: viewBody.dom } );
	const cursorRow = new UIRow().add( new UIText( 'Location' ).setClass( 'Label' ) );
	const cursorFields = [ 'X', 'Y', 'Z' ].map( ( axis, index ) => {

		const input = new UINumber().setPrecision( 3 ).setUnit( 'm' );
		input.dom.setAttribute( 'aria-label', '3D Cursor ' + axis );
		input.onChange( () => {

			const next = editor.cursor.clone();
			next.setComponent( index, input.getValue() );
			editor.setCursor( next );

		} );
		return input;

	} );
	cursorRow.add( ...cursorFields.map( ( field, index ) => TransformAxis( 'XYZ'[ index ], field ) ) );
	const cursorBody = new UIPanel().addClass( 'viewport-sidebar-item' ).add( cursorRow );
	addSection( { tab: 'view', id: 'cursor', title: '3D Cursor', element: cursorBody.dom } );

	const viewportControls = header.querySelector( '.viewport-controls' );
	const button = modelButton( viewportControls, 'Viewport Sidebar', 'panel', () => toggle() );
	button.classList.add( 'viewport-item-toggle' );
	button.title = 'Viewport Sidebar (N)';
	button.setAttribute( 'aria-controls', panel.dom.id );
	button.setAttribute( 'aria-expanded', 'false' );
	let placedArea, placedGizmo;
	const navigationGizmo = () => viewport.querySelector( '#viewHelper:not([hidden])' );

	// An object's size in its own axes, scale included, over everything it
	// draws (its geometry and its children's).
	const box = new Box3(), part = new Box3(), inverse = new Matrix4(), relative = new Matrix4();
	function dimensions( object ) {

		box.makeEmpty();
		object.updateWorldMatrix( true, true );
		inverse.copy( object.matrixWorld ).invert();
		object.traverseVisible( child => {

			const geometry = child.geometry;
			if ( ! geometry?.getAttribute?.( 'position' ) ) return;
			if ( ! geometry.boundingBox ) geometry.computeBoundingBox();
			box.union( part.copy( geometry.boundingBox ).applyMatrix4( relative.multiplyMatrices( inverse, child.matrixWorld ) ) );

		} );
		if ( box.isEmpty() ) return new Vector3();
		const size = box.getSize( new Vector3() ).multiply( object.scale );
		return size.set( Math.abs( size.x ), Math.abs( size.y ), Math.abs( size.z ) );

	}

	function coordinate( model, axis ) {

		return model.indices.reduce( ( sum, index ) => sum + model.data.points[ index ][ axis ], 0 ) / model.indices.length;

	}

	const show = ( input, value ) => { if ( document.activeElement !== input.dom ) input.setValue( value ); };

	function refreshItem() {

		const model = editor.modeling;
		const object = editor.selected;
		const edit = model.editMode;
		const showPoints = edit && model.canEdit() && model.indices.length > 0;
		const showObject = ! edit && object && ! object.isScene;
		objectFields.setDisplay( showObject ? '' : 'none' );
		pointRow.setDisplay( showPoints ? '' : 'none' );
		empty.setDisplay( showPoints || showObject ? 'none' : '' ).setValue( edit ? 'Select points' : 'Select an object' );
		if ( showObject ) {

			transform.update( object );
			const locked = hasRestriction( object, 'locked' );
			orderRow.setDisplay( object.isLight ? 'none' : '' );
			order.setValue( object.rotation.order ).setDisabled( locked );
			const size = dimensions( object );
			dimensionsRow.setDisplay( object.isLight || size.lengthSq() === 0 ? 'none' : '' );
			dimensionFields.forEach( ( field, axis ) => { field.setDisabled( locked ); show( field, size.getComponent( axis ) ); } );

		}
		if ( showPoints ) pointFields.forEach( ( input, axis ) => {

			input.setDisabled( axis === 2 && model.planar );
			show( input, coordinate( model, axis ) );

		} );

	}

	function refreshView() {

		const camera = viewCamera();
		const perspective = !! camera?.isPerspectiveCamera;
		focal.row.setDisplay( perspective ? '' : 'none' );
		if ( perspective ) show( focal.input, camera.getFocalLength() );
		if ( camera ) {

			show( clipStart.input, camera.near );
			show( clipEnd.input, camera.far );

		}
		cameraName.setValue( camera && camera !== editor.camera ? `Looking through ${ camera.name || 'a camera' }` : '' );
		cursorFields.forEach( ( input, axis ) => show( input, editor.cursor.getComponent( axis ) ) );

	}

	function refresh() {

		if ( panel.dom.hidden ) return;
		if ( active === 'item' ) refreshItem();
		if ( active === 'view' ) refreshView();

	}

	function place() {

		if ( panel.dom.hidden ) return;
		const frame = layout.navigation;
		placedArea = frame?.area;
		placedGizmo = navigationGizmo();
		panel.dom.toggleAttribute( 'inert', ! frame );
		panel.dom.style.visibility = frame ? '' : 'hidden';
		if ( ! frame ) return;
		const { x, y, width, height } = frame.area;
		const viewTop = viewport.getBoundingClientRect().top;
		const chromeBottom = Math.max( viewportControls.getBoundingClientRect().bottom,
			header.querySelector( '#toolbar' )?.getBoundingClientRect().bottom || 0,
			placedGizmo?.getBoundingClientRect().bottom || 0 );
		const top = Math.max( y, chromeBottom - viewTop ) + 6;
		const right = Math.max( viewport.clientWidth - x - width, viewport.clientWidth - header.offsetLeft - header.offsetWidth ) + 6;
		const wanted = Math.max( 240, ...[ ...( tabs.get( active )?.sections.values() ?? [] ) ].map( section => section.width ) );
		panel.dom.style.top = top + 'px';
		panel.dom.style.right = right + 'px';
		panel.dom.style.width = Math.max( 0, Math.min( wanted + tabList.offsetWidth, width - 16 ) ) + 'px';
		panel.dom.style.maxHeight = Math.max( 0, y + height - top - 6 ) + 'px';

	}

	function toggle( open = panel.dom.hidden ) {

		panel.dom.hidden = ! open;
		button.setAttribute( 'aria-expanded', String( open ) );
		if ( open ) select( active, false );
		render();
		place();

	}

	// Open the sidebar on a tab, as an add-on panel's command does.
	function reveal( id ) {

		select( id );
		if ( panel.dom.hidden ) toggle( true );
		tabs.get( active )?.tab.focus();

	}

	const signals = editor.signals;
	signals.objectSelected.add( refresh );
	signals.refreshSidebarObject3D.add( object => { if ( object === editor.selected ) refresh(); } );
	signals.objectChanged.add( object => {

		if ( object === viewCamera() ) return refresh();
		for ( let selected = editor.selected; selected; selected = selected.parent ) {

			if ( selected === object ) { refresh(); break; }

		}

	} );
	signals.cursorChanged.add( refresh );
	signals.cameraChanged?.add( refresh );
	signals.windowResize.add( place );
	signals.sceneRendered.add( () => {

		if ( panel.dom.hidden ) return;
		const area = layout.navigation?.area;
		if ( placedGizmo !== navigationGizmo() || Boolean( area ) !== Boolean( placedArea ) ||
			( area && [ 'x', 'y', 'width', 'height' ].some( key => area[ key ] !== placedArea[ key ] ) ) ) place();

	} );
	new ResizeObserver( place ).observe( header );
	select( active, false );
	return {
		toggle, refresh, addSection, removeSection, show: reveal,
		get tab() { return active; }, get open() { return ! panel.dom.hidden; }
	};

}
