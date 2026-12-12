// In-app replacements for window.alert / confirm / prompt. Native dialogs
// can't be styled, block the page, and some hosts (embedded browsers) answer
// them automatically. These are themed <dialog>s that return promises.

let queue = Promise.resolve();

function open( { message, title = '', input = null, ok = 'OK', cancel = null, danger = false } ) {

	// One dialog at a time: a second call waits for the first to close.
	const run = () => new Promise( resolve => {

		const dialog = document.createElement( 'dialog' );
		dialog.className = 'app-dialog';
		const form = document.createElement( 'form' );
		form.method = 'dialog';
		if ( title ) {

			const heading = document.createElement( 'h2' );
			heading.textContent = title;
			form.append( heading );

		}
		const text = document.createElement( 'p' );
		text.className = 'app-dialog-message';
		text.textContent = message;
		form.append( text );
		let field = null;
		if ( input !== null ) {

			field = document.createElement( 'input' );
			field.type = 'text';
			field.value = input;
			field.setAttribute( 'aria-label', message );
			form.append( field );

		}
		const actions = document.createElement( 'div' );
		actions.className = 'app-dialog-actions';
		const button = ( label, value, primary ) => {

			const element = document.createElement( 'button' );
			// Only OK submits, so Enter in the field means OK.
			element.type = value === 'ok' ? 'submit' : 'button';
			element.value = value;
			if ( value !== 'ok' ) element.addEventListener( 'click', () => dialog.close( value ) );
			element.textContent = label;
			element.className = 'Button' + ( primary ? ' app-dialog-primary' : '' ) + ( primary && danger ? ' app-dialog-danger' : '' );
			actions.append( element );
			return element;

		};
		if ( cancel ) button( cancel, 'cancel', false );
		const confirmButton = button( ok, 'ok', true );
		form.append( actions );
		dialog.append( form );
		// Keys typed here belong to the dialog, not the editor's shortcuts.
		dialog.addEventListener( 'keydown', event => event.stopPropagation() );
		dialog.addEventListener( 'close', () => {

			const accepted = dialog.returnValue === 'ok';
			dialog.remove();
			resolve( field ? ( accepted ? field.value : null ) : accepted );

		} );
		document.body.append( dialog );
		dialog.showModal();
		if ( field ) { field.focus(); field.select(); } else confirmButton.focus();

	} );
	const result = queue.then( run );
	queue = result.catch( () => {} );
	return result;

}

function appAlert( message, title ) {

	return open( { message: String( message ), title } ).then( () => undefined );

}

function appConfirm( message, { title, ok = 'OK', cancel = 'Cancel', danger = false } = {} ) {

	return open( { message: String( message ), title, ok, cancel, danger } );

}

function appPrompt( message, value = '', { title, ok = 'OK', cancel = 'Cancel' } = {} ) {

	return open( { message: String( message ), title, input: String( value ?? '' ), ok, cancel } );

}

export { appAlert, appConfirm, appPrompt };
