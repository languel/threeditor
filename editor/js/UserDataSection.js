// A collapsed "User data" section with an inline JSON editor and a button
// that opens the same data in the script editor. Shared by the Object,
// Geometry and Material panels. Edits apply when the field loses focus or on
// Ctrl/Cmd+Enter, and only while the JSON parses.

import { UIRow } from './libs/ui.js';

function createUserDataSection( { title, onApply, onOpenEditor } ) {

	const row = new UIRow().addClass( 'user-data-row' );
	const panel = document.createElement( 'details' );
	panel.className = 'object-user-data';
	const summary = document.createElement( 'summary' );
	const label = document.createElement( 'span' );
	label.textContent = title;
	const count = document.createElement( 'span' );
	count.className = 'object-user-data-count';
	const edit = document.createElement( 'button' );
	edit.type = 'button';
	edit.className = 'object-user-data-open';
	edit.title = 'Edit in Script Editor';
	edit.setAttribute( 'aria-label', 'Edit user data in Script Editor' );
	edit.innerHTML = '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M5.5 4 1.5 8l4 4M10.5 4l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
	edit.addEventListener( 'click', event => {

		event.preventDefault();
		event.stopPropagation();
		onOpenEditor();

	} );
	summary.append( label, count, edit );
	const host = document.createElement( 'div' );
	host.className = 'object-user-data-editor';
	panel.append( summary, host );
	row.dom.append( panel );

	let cm = null, textarea = null;
	const getValue = () => cm ? cm.getValue() : textarea.value;
	const validate = () => {

		let valid = true;
		try { JSON.parse( getValue() ); } catch { valid = false; }
		panel.classList.toggle( 'invalid', ! valid );
		return valid;

	};
	const apply = () => { if ( validate() ) onApply( JSON.parse( getValue() ) ); };
	if ( window.CodeMirror ) {

		cm = window.CodeMirror( host, { value: '{}', mode: { name: 'javascript', json: true }, theme: 'editor', lineNumbers: false, matchBrackets: true, tabSize: 2, indentUnit: 2, lineWrapping: true, viewportMargin: Infinity } );
		cm.on( 'change', ( _, change ) => { if ( change.origin !== 'setValue' ) validate(); } );
		cm.on( 'blur', apply );
		cm.setOption( 'extraKeys', { 'Ctrl-Enter': apply, 'Cmd-Enter': apply } );

	} else {

		textarea = document.createElement( 'textarea' );
		textarea.spellcheck = false;
		textarea.addEventListener( 'input', validate );
		textarea.addEventListener( 'change', apply );
		host.append( textarea );

	}
	panel.addEventListener( 'toggle', () => { if ( panel.open ) cm?.refresh(); } );

	return {
		row,
		getValue,
		setValue( data ) {

			const value = JSON.stringify( data ?? {}, null, '  ' );
			if ( cm ) { if ( ! cm.hasFocus() && cm.getValue() !== value ) cm.setValue( value ); } else if ( document.activeElement !== textarea ) textarea.value = value;
			const keys = data && typeof data === 'object' ? Object.keys( data ).length : 0;
			count.textContent = keys ? '{ ' + keys + ' }' : '{ }';
			validate();

		}
	};

}

export { createUserDataSection };
