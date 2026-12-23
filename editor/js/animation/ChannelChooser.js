import { fuzzyScore } from '../FuzzyMatch.js';

// Picks a timeline parameter from the hidden select: fuzzy search over groups
// that fold, such as Material 1 or a script's name.

function make( tag, className, text ) {

	const node = document.createElement( tag );
	if ( className ) node.className = className;
	if ( text !== undefined ) node.textContent = text;
	if ( tag === 'button' ) { node.type = 'button'; node.dataset.uiRaw = 'keep'; }
	return node;

}

export function createChannelChooser( select ) {

	const button = make( 'button', 'Button channel-chooser-button' );
	button.setAttribute( 'aria-haspopup', 'dialog' );
	const caption = make( 'span' );
	button.innerHTML = '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="7" cy="7" r="4.5"/><path d="m10.5 10.5 3.5 3.5"/></svg>';
	button.append( caption );

	const dialog = make( 'dialog', 'context-menu channel-chooser' );
	dialog.setAttribute( 'aria-label', 'Timeline parameters' );
	const search = make( 'input', 'Input context-menu-search' );
	search.type = 'search';
	search.placeholder = 'Search parameters…';
	search.setAttribute( 'aria-label', 'Search parameters' );
	const list = make( 'div', 'context-menu-list' );
	dialog.append( search, list );
	document.body.append( dialog );
	const folds = new Map(); // group name: open, as last left

	// The text the closed chooser shows, mirroring the select.
	function sync() {

		const chosen = select.value ? select.selectedOptions[ 0 ] : null;
		caption.textContent = chosen?.textContent || ( select.options.length > 1 ? 'Search' : 'Select an object' );
		button.title = chosen ? chosen.textContent : 'Choose a parameter';
		button.setAttribute( 'aria-label', button.title );
		button.disabled = select.options.length < 2;

	}

	function pick( value ) {

		dialog.close();
		select.value = value;
		select.dispatchEvent( new Event( 'change' ) );
		sync();

	}

	function draw() {

		const query = search.value.trim();
		const groups = new Map();
		for ( const option of [ ...select.options ].slice( 1 ) ) {

			const parts = option.textContent.split( ' · ' );
			const label = parts.pop(), group = parts.join( ' · ' ) || 'Object';
			const score = fuzzyScore( query, option.textContent );
			if ( score === null ) continue;
			if ( ! groups.has( group ) ) groups.set( group, [] );
			groups.get( group ).push( { value: option.value, label, score } );

		}
		list.replaceChildren();
		let best = null;
		const chosenGroup = select.selectedOptions[ 0 ]?.textContent.split( ' · ' ).slice( 0, - 1 ).join( ' · ' ) || 'Object';
		for ( const [ group, items ] of groups ) {

			// A search opens what it finds.
			const open = !! query || ( folds.get( group ) ?? ( groups.size === 1 || group === 'Object' || !! select.value && group === chosenGroup ) );
			const header = make( 'button', 'context-menu-item channel-group', group );
			header.setAttribute( 'aria-expanded', String( open ) );
			header.onclick = () => {

				if ( query ) return;
				folds.set( group, ! open );
				draw();
				[ ...list.querySelectorAll( '.channel-group' ) ].find( node => node.textContent === group )?.focus();

			};
			list.append( header );
			if ( ! open ) continue;
			if ( query ) items.sort( ( a, b ) => b.score - a.score );
			for ( const item of items ) {

				const row = make( 'button', 'context-menu-item channel-item', item.label );
				row.setAttribute( 'aria-pressed', String( item.value === select.value ) );
				row.onclick = () => pick( item.value );
				list.append( row );
				if ( query && ( ! best || item.score > best.score ) ) best = { ...item, row };

			}

		}
		best?.row.classList.add( 'best' );
		if ( ! list.childElementCount ) list.append( make( 'div', 'context-menu-section', 'No matches' ) );

	}

	function open() {

		if ( button.disabled ) return;
		search.value = '';
		draw();
		dialog.showModal();
		const at = button.getBoundingClientRect(), bounds = dialog.getBoundingClientRect();
		// Opening upward, it hangs by its bottom edge so it stays put as a search shortens it.
		const above = at.top - bounds.height - 4 >= 4;
		dialog.style.left = Math.max( 4, Math.min( at.left, window.innerWidth - bounds.width - 4 ) ) + 'px';
		dialog.style.top = above ? 'auto' : Math.max( 4, Math.min( at.bottom + 4, window.innerHeight - bounds.height - 4 ) ) + 'px';
		dialog.style.bottom = above ? window.innerHeight - at.top + 4 + 'px' : 'auto';
		search.focus();

	}

	button.onclick = open;
	search.addEventListener( 'input', () => { draw(); list.scrollTop = 0; } );
	dialog.addEventListener( 'pointerdown', event => {

		const bounds = dialog.getBoundingClientRect();
		if ( event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom ) dialog.close();

	} );
	dialog.addEventListener( 'keydown', event => {

		event.stopPropagation();
		const rows = [ ...list.querySelectorAll( 'button' ) ], index = rows.indexOf( document.activeElement );
		if ( event.key === 'Enter' && event.target === search ) {

			event.preventDefault();
			( list.querySelector( '.best' ) || list.querySelector( '.channel-item' ) )?.click();

		} else if ( event.key === 'ArrowDown' || event.key === 'ArrowUp' ) {

			event.preventDefault();
			const next = index + ( event.key === 'ArrowDown' ? 1 : - 1 );
			( next < 0 ? search : rows[ Math.min( next, rows.length - 1 ) ] )?.focus();

		} else if ( ( event.key === 'ArrowRight' || event.key === 'ArrowLeft' ) && event.target.matches( '.channel-group' ) ) {

			event.preventDefault();
			if ( event.target.getAttribute( 'aria-expanded' ) !== String( event.key === 'ArrowRight' ) ) event.target.click();

		}

	} );

	sync();
	return { button, sync, open };

}
