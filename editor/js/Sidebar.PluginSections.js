import { UIPanel } from './libs/ui.js';
import { pluginFieldRow } from './PluginFields.js?v=plugin-ui-3';

// The Properties panel's Plugins tab: one collapsible section for each plugin
// section (ctx.addObjectSection) that matches the selected object or the
// Scene. Sections list fields, built as the editor's own property rows (see
// PluginFields.js), and may draw anything else in render().

function matches( section, object ) {

	try { return !! object && !! section.match?.( object ); } catch ( error ) {

		console.warn( `Plugin section ${ section.label }:`, error );
		return false;

	}

}

function fieldsOf( section, object ) {

	try { return ( typeof section.fields === 'function' ? section.fields( object ) : section.fields ) || []; } catch ( error ) {

		console.warn( `Plugin section ${ section.label }:`, error );
		return [];

	}

}

export function SidebarPluginSections( editor, onMatchesChanged = () => {} ) {

	const panel = new UIPanel().setClass( 'plugin-sections' );
	panel.dom.setAttribute( 'aria-label', 'Plugin settings' );
	const open = new Map(); // section id → whether the user left it open
	let shown = []; // { section, element, body, rows, handle }
	let object = null;

	const sectionsFor = target => [ ...editor.plugins.contributions ].filter( item => item.kind === 'section' && matches( item, target ) );

	function disposeEntry( entry ) {

		try { typeof entry.handle === 'function' ? entry.handle() : entry.handle?.dispose?.(); } catch ( error ) { console.warn( `Plugin section ${ entry.section.label }:`, error ); }

	}

	// Fill one section: its fields first, then whatever render() adds. ui.field()
	// adds more rows in the same style from render().
	function fill( entry ) {

		const { section, body } = entry;
		entry.rows = [];
		const ui = {
			field: field => {

				const made = pluginFieldRow( editor, field, () => object, `${ section.label } · ${ field.label }` );
				body.append( made.row.dom );
				entry.rows.push( made );
				return made;

			}
		};
		for ( const field of fieldsOf( section, object ) ) ui.field( field );
		try { entry.handle = section.render?.( body, object, ui ); } catch ( error ) {

			body.append( `This section failed: ${ error.message }` );
			console.error( `Plugin section ${ section.label }:`, error );

		}

	}

	function build() {

		for ( const entry of shown ) disposeEntry( entry );
		shown = [];
		panel.dom.replaceChildren();
		for ( const section of sectionsFor( object ) ) {

			const details = document.createElement( 'details' );
			details.className = 'plugin-section';
			details.open = open.get( section.id ) ?? true;
			details.ontoggle = () => open.set( section.id, details.open );
			const summary = document.createElement( 'summary' );
			summary.textContent = section.label;
			const body = document.createElement( 'div' );
			body.className = 'plugin-section-body';
			details.append( summary, body );
			panel.dom.append( details );
			const entry = { section, element: details, body };
			fill( entry );
			shown.push( entry );

		}
		editor.timeline?.refreshKeyControls?.();

	}

	const sameSections = () => {

		const now = sectionsFor( object );
		return now.length === shown.length && now.every( ( section, index ) => shown[ index ].section === section );

	};

	function refresh( force = false ) {

		const target = editor.selected ?? null;
		if ( force || target !== object || ! sameSections() ) {

			object = target;
			build();
			onMatchesChanged();
			return;

		}
		// Same object, same sections: refresh fields in place. A section without
		// update() is rebuilt, unless someone is typing in it.
		for ( const entry of shown ) {

			for ( const row of entry.rows ) row.update();
			if ( typeof entry.handle?.update === 'function' ) entry.handle.update( object );
			else if ( entry.section.render && ! entry.element.contains( document.activeElement ) ) {

				disposeEntry( entry );
				entry.body.replaceChildren();
				fill( entry );

			}

		}

	}

	editor.signals.objectSelected.add( () => refresh() );
	editor.signals.objectChanged.add( changed => { if ( changed === object ) refresh(); } );
	editor.signals.sceneGraphChanged.add( () => refresh() );
	editor.plugins.listeners.add( () => refresh() );

	panel.hasSections = target => sectionsFor( target ).length > 0;
	return panel;

}
