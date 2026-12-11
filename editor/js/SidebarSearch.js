// A search field over the properties sidebar, after Blender's: typing filters
// the open tab down to the rows that match, marks the other tabs that have
// matches, and moves to one of them when the open tab has none.
function SidebarSearch( container ) {

	const header = document.createElement( 'div' );
	header.className = 'sidebar-search';
	const input = document.createElement( 'input' );
	input.type = 'search';
	input.placeholder = 'Search properties';
	input.setAttribute( 'aria-label', 'Search properties' );
	const empty = document.createElement( 'p' );
	empty.className = 'sidebar-search-empty';
	empty.textContent = 'No matching properties';
	empty.hidden = true;
	header.append( input );
	container.panelsDiv.dom.prepend( header, empty );

	// What a row is called: its labels, the names its controls carry and its
	// button text, but not the choices inside its dropdowns.
	function words( element ) {

		const parts = [];
		const walk = node => {

			if ( node.nodeType === Node.TEXT_NODE ) { parts.push( node.textContent ); return; }
			if ( node.nodeType !== Node.ELEMENT_NODE || node.tagName === 'OPTION' || node.tagName === 'SELECT' && ! node.getAttribute( 'aria-label' ) ) return;
			for ( const name of [ 'aria-label', 'title', 'placeholder' ] ) if ( node.hasAttribute?.( name ) ) parts.push( node.getAttribute( name ) );
			if ( node.tagName !== 'SELECT' ) for ( const child of node.childNodes ) walk( child );

		};
		walk( element );
		return parts.join( ' ' ).toLowerCase();

	}

	// Rows hidden by their own panel stay out of the search.
	const shown = element => element.style.display !== 'none' && ! element.hidden;
	const rowsOf = panel => [ ...panel.querySelectorAll( '.Row, .settings-row, details > summary' ) ]
		.filter( row => shown( row ) && ! row.closest( '.sidebar-search' ) );

	function matches( panel, terms ) {

		return rowsOf( panel ).filter( row => {

			const text = words( row );
			return terms.every( term => text.includes( term ) );

		} );

	}

	function clear() {

		for ( const element of container.dom.querySelectorAll( '.search-miss, .search-hit, .search-tab-hit, .search-tab-miss' ) )
			element.classList.remove( 'search-miss', 'search-hit', 'search-tab-hit', 'search-tab-miss' );
		container.dom.classList.remove( 'searching' );
		empty.hidden = true;

	}

	let startTab = null;
	function apply( follow = true ) {

		clear();
		const terms = input.value.trim().toLowerCase().split( /\s+/ ).filter( Boolean );
		if ( ! terms.length ) {

			// Clearing the search returns to the tab it started from.
			if ( startTab && follow && container.tabs.some( tab => tab.dom.id === startTab && shown( tab.dom ) ) ) container.select( startTab );
			startTab = null;
			return;

		}
		startTab ??= container.selected;
		container.dom.classList.add( 'searching' );
		const tabs = container.tabs.filter( tab => shown( tab.dom ) );
		const found = new Map();
		for ( const tab of tabs ) {

			const panel = container.panels.find( item => item.dom.id === tab.dom.id );
			const hits = panel ? matches( panel.dom, terms ) : [];
			found.set( tab.dom.id, hits );
			tab.dom.classList.add( hits.length ? 'search-tab-hit' : 'search-tab-miss' );

		}
		if ( follow && ! found.get( container.selected )?.length ) {

			const next = tabs.find( tab => found.get( tab.dom.id ).length );
			if ( next ) container.select( next.dom.id );

		}
		const panel = container.panels.find( item => item.dom.id === container.selected );
		const hits = found.get( container.selected ) || [];
		if ( panel ) {

			for ( const row of rowsOf( panel.dom ) ) row.classList.add( 'search-miss' );
			for ( const row of hits ) {

				// A matching section heading keeps its whole section.
				const section = row.tagName === 'SUMMARY' ? row.parentElement : null;
				for ( const element of section ? [ row, ...section.querySelectorAll( '.search-miss' ) ] : [ row ] ) element.classList.remove( 'search-miss' );
				row.classList.add( 'search-hit' );
				for ( let parent = row.parentElement; parent && parent !== panel.dom; parent = parent.parentElement ) {

					if ( parent.tagName === 'DETAILS' ) {

						parent.open = true;
						parent.querySelector( ':scope > summary' )?.classList.remove( 'search-miss' );

					}

				}

			}

		}
		empty.hidden = hits.length > 0;

	}

	input.addEventListener( 'input', () => apply() );
	input.addEventListener( 'keydown', event => {

		event.stopPropagation();
		if ( event.key === 'Escape' && input.value ) { input.value = ''; apply(); }

	} );
	// Panels rebuild their rows when the selection changes; filter again.
	const observer = new MutationObserver( () => {

		if ( ! input.value.trim() || pending ) return;
		pending = true;
		requestAnimationFrame( () => { pending = false; observer.disconnect(); apply( false ); watch(); } );

	} );
	let pending = false;
	const watch = () => observer.observe( container.panelsDiv.dom, { childList: true, subtree: true } );
	watch();
	for ( const tab of container.tabs ) tab.dom.addEventListener( 'click', () => requestAnimationFrame( () => apply( false ) ) );

	return { dom: header, input, focus: () => { input.focus(); input.select(); } };

}

export { SidebarSearch };
