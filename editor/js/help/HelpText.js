import { fuzzyScore } from '../FuzzyMatch.js';

// The guides in docs/ as help topics: one for each heading. No DOM here, so
// that tests and tools can read them too.

const escape = text => text.replace( /[&<>"]/g, sign => ( { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } )[ sign ] );
export const plain = text => text.replace( /!?\[([^\]]*)\]\([^)]*\)/g, '$1' ).replace( /\*\*|`/g, '' );
// The anchors that GitHub gives to headings.
export const slug = text => plain( text ).toLowerCase().replace( /[^\p{L}\p{N} _-]/gu, '' ).replaceAll( ' ', '-' );

const KEYS = new Set( ( 'shift ctrl control cmd command alt option opt meta tab space enter return esc escape delete backspace home end left right up down pageup pagedown ' +
	'backtick wheel drag click right-click middle-drag numpad fn period comma slash ctrl/⌘ cmd/ctrl ctrl/cmd option/alt ⌘ ⌥' ).split( ' ' ) );
const isKey = part => KEYS.has( part.toLowerCase() ) || /^(numpad ?)?([A-Z0-9]|F\d\d?|[./,\\[\]`~-])$/.test( part );

// **Shift+D** names keys, **Dope Sheet** does not.
export function keysOf( text ) {

	const parts = text.split( '+' );
	return parts.length < 6 && parts.every( part => isKey( part.trim() ) ) ? parts.map( part => part.trim() ) : null;

}

// links( address ) gives { topic } for a page of the help, or { href }.
export function inline( text, links = href => ( { href } ) ) {

	const held = [];
	const hold = html => '\u0001' + ( held.push( html ) - 1 ) + '\u0001';
	const html = escape( text.replace( /`([^`]+)`/g, ( all, code ) => hold( '<code>' + escape( code ) + '</code>' ) ) )
		.replace( /!\[([^\]]*)\]\(([^)\s]+)\)/g, ( all, alt, src ) => hold( `<img loading="lazy" alt="${ alt }" src="${ links( src, true ).href ?? '' }">` ) )
		.replace( /\[([^\]]+)\]\(([^)\s]+)\)/g, ( all, label, address ) => {

			const { topic, href } = links( address );
			if ( topic ) return hold( `<a href="#" data-topic="${ topic }">` ) + label + hold( '</a>' );
			return /^https?:/.test( href ) ? hold( `<a href="${ href }" target="_blank" rel="noopener">` ) + label + hold( '</a>' ) : label;

		} )
		.replace( /\*\*(.+?)\*\*/g, ( all, strong ) => {

			const keys = keysOf( strong );
			return keys ? keys.map( key => `<kbd>${ key }</kbd>` ).join( '+' ) : `<strong>${ strong }</strong>`;

		} )
		.replace( /(^|[\s(])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>' );
	let result = html;
	while ( result.includes( '\u0001' ) ) result = result.replace( /\u0001(\d+)\u0001/g, ( all, i ) => held[ i ] );
	return result;

}

// The Markdown that our guides use: headings, lists, tables, code and paragraphs.
export function renderMarkdown( source, links ) {

	const lines = source.split( '\n' ), out = [], say = text => inline( text, links );
	const isBlock = line => /^(#{1,6} |```|\||\s*([-*]|\d+\.) )/.test( line );

	function list( at ) {

		const [ , margin, sign ] = lines[ at ].match( /^(\s*)([-*]|\d+\.) / ), tag = /\d/.test( sign ) ? 'ol' : 'ul';
		const items = [];
		while ( at < lines.length ) {

			const item = lines[ at ].match( /^(\s*)(?:[-*]|\d+\.) (.*)/ );
			if ( ! item || item[ 1 ].length < margin.length ) break;
			if ( item[ 1 ].length > margin.length ) {

				const inner = list( at );
				items[ items.length - 1 ] += inner.html;
				at = inner.at;
				continue;

			}
			items.push( say( item[ 2 ] ) );
			at ++;

		}
		return { html: `<${ tag }>` + items.map( item => '<li>' + item + '</li>' ).join( '' ) + `</${ tag }>`, at };

	}

	for ( let at = 0; at < lines.length; ) {

		const line = lines[ at ];
		if ( ! line.trim() ) { at ++; continue; }
		const heading = line.match( /^(#{1,6}) (.*)/ );
		if ( heading ) {

			const level = Math.min( 6, heading[ 1 ].length + 1 );
			out.push( `<h${ level }>` + say( heading[ 2 ] ) + `</h${ level }>` );
			at ++;

		} else if ( line.startsWith( '```' ) ) {

			const end = lines.findIndex( ( other, i ) => i > at && other.startsWith( '```' ) ), stop = end < 0 ? lines.length : end;
			out.push( `<pre data-language="${ escape( line.slice( 3 ).trim() ) }"><code>` + escape( lines.slice( at + 1, stop ).join( '\n' ) ) + '</code></pre>' );
			at = stop + 1;

		} else if ( line.startsWith( '|' ) ) {

			const rows = [];
			for ( ; lines[ at ]?.startsWith( '|' ); at ++ ) rows.push( lines[ at ].replace( /^\||\|\s*$/g, '' ).split( /(?<!\\)\|/ ).map( cell => cell.trim().replaceAll( '\\|', '|' ) ) );
			const [ head, ...body ] = rows.filter( row => ! row.every( cell => /^:?-+:?$/.test( cell ) ) );
			const row = ( cells, tag ) => '<tr>' + cells.map( cell => `<${ tag }>` + say( cell ) + `</${ tag }>` ).join( '' ) + '</tr>';
			out.push( '<table>' + ( head.some( Boolean ) ? '<thead>' + row( head, 'th' ) + '</thead>' : '' ) + '<tbody>' + body.map( cells => row( cells, 'td' ) ).join( '' ) + '</tbody></table>' );

		} else if ( isBlock( line ) ) {

			const { html, at: next } = list( at );
			out.push( html );
			at = next;

		} else {

			const words = [];
			for ( ; at < lines.length && lines[ at ].trim() && ! isBlock( lines[ at ] ); at ++ ) words.push( lines[ at ] );
			out.push( '<p>' + say( words.join( ' ' ) ) + '</p>' );

		}

	}
	return out.join( '\n' );

}

// Topics of one guide: { id, file, section, depth, title, body, parent }.
export function parseGuide( file, section, source ) {

	const topics = [];
	let topic, fenced = false;
	const parents = [];
	for ( const line of source.split( '\n' ) ) {

		if ( line.startsWith( '```' ) ) fenced = ! fenced;
		const heading = ! fenced && line.match( /^(#{1,6}) (.*)/ );
		if ( heading ) {

			const depth = heading[ 1 ].length, title = plain( heading[ 2 ] );
			parents.length = Math.max( 0, depth - 2 );
			topic = { id: depth === 1 ? file : file + '#' + slug( heading[ 2 ] ), file, section, depth, title, body: '', parent: parents.findLast( Boolean )?.id };
			parents[ depth - 2 ] = depth > 1 ? topic : undefined;
			topics.push( topic );

		} else if ( topic ) topic.body += line + '\n';

	}
	for ( const entry of topics ) {

		entry.body = entry.body.trim();
		entry.text = plain( entry.body ).toLowerCase();

	}
	// The way back to the other guides at the top says nothing here.
	return topics.filter( ( entry, i ) => entry.body && ! ( entry.depth === 1 && /^\[Back to/.test( entry.body ) && ! entry.body.includes( '\n' ) ) || topics[ i + 1 ]?.depth > entry.depth && entry.depth > 1 );

}

const words = text => text.toLowerCase().match( /[\p{L}\p{N}]+/gu ) || [];

// The best topics for a query. Every word has to be in one, or its title be close.
export function searchTopics( topics, query, limit = 40 ) {

	const terms = words( query );
	if ( ! terms.length ) return [];
	const phrase = query.trim().toLowerCase(), found = [];
	for ( const topic of topics ) {

		const title = topic.title.toLowerCase(), text = topic.text;
		let score = 0;
		if ( terms.every( term => title.includes( term ) || text.includes( term ) ) ) {

			for ( const term of terms ) {

				score += title.includes( term ) ? 30 : 0;
				score += Math.min( 8, text.split( term ).length - 1 );
				if ( new RegExp( '\\*\\*[^*]*' + term, 'i' ).test( topic.body ) ) score += 6;

			}
			if ( title === phrase ) score += 100;
			else if ( title.startsWith( phrase ) ) score += 40;
			if ( text.includes( phrase ) ) score += 10;
			if ( topic.body.toLowerCase().includes( '**' + phrase + '**' ) ) score += 25;

		} else {

			const close = fuzzyScore( query, title );
			if ( close === null || close < phrase.length * 2.5 ) continue;
			score = close / phrase.length;

		}
		found.push( { topic, score } );

	}
	return found.sort( ( a, b ) => b.score - a.score ).slice( 0, limit ).map( ( { topic } ) => topic );

}

// A few words around the first place where a query is found.
export function excerpt( topic, query, length = 110 ) {

	const flat = plain( topic.body ).replace( /```\w*|^\s*[-#|]+\s*/gm, ' ' ).replace( /\s+/g, ' ' ).trim(), lower = flat.toLowerCase();
	const places = [ query.trim().toLowerCase(), ...words( query ) ].map( term => term ? lower.indexOf( term ) : - 1 );
	const at = places.find( place => place >= 0 ) ?? 0, from = Math.max( 0, at - 30 );
	const start = from ? flat.indexOf( ' ', from ) + 1 : 0;
	return ( start ? '…' : '' ) + flat.slice( start, start + length ).trim() + ( flat.length > start + length ? '…' : '' );

}

const sentences = text => text.split( /(?<=[.!?:]\**)\s+(?=[*[(]*[A-Z])/ );

// The sentences about a command that is only known there by its keys, such as
// "**Space** plays": the keys have to be named beside a word of its label.
export function findByKeys( topics, combo, label, { limit = 3, prefer } = {} ) {

	const wanted = combo.toLowerCase().replace( 'mod', 'ctrl' ), found = [];
	const stems = words( label ).filter( word => word.length > 2 && ! [ 'the', 'and', 'open', 'toggle' ].includes( word ) ).map( word => word.slice( 0, 5 ) );
	if ( ! combo || ! stems.length ) return found;
	for ( const topic of topics ) for ( const line of topic.body.split( '\n' ) ) for ( const sentence of sentences( line.replace( /^\s*([-*]|\d+\.) /, '' ) ) ) {

		const keys = [ ...sentence.matchAll( /\*\*(.+?)\*\*/g ) ].some( ( [ , bold ] ) => bold.toLowerCase().replace( 'ctrl/cmd', 'ctrl' ).replace( 'cmd/ctrl', 'ctrl' ).replace( 'ctrl/⌘', 'ctrl' ) === wanted );
		const matched = keys && words( sentence ).filter( word => stems.some( stem => word.startsWith( stem ) ) ).length;
		if ( matched ) found.push( { topic, text: sentence.startsWith( '|' ) ? sentence.replace( /^\||\|\s*$/g, '' ).split( '|' ).map( cell => cell.trim() ).join( ' · ' ) : sentence, score: matched + ( prefer === topic.id || prefer === topic.parent ? 3 : 0 ) - ( topic.file === 'start.md' ? 1 : 0 ) } );

	}
	return found.sort( ( a, b ) => b.score - a.score ).slice( 0, limit );

}

// What the guides say about a button, setting or other named thing: the
// sentences that name it, best first. file is a guide to prefer.
export function findPassages( topics, name, { limit = 5, prefer } = {} ) {

	const wanted = name.toLowerCase().replace( /[…:]+$/, '' ).trim(), found = [];
	if ( wanted.length < 2 ) return found;
	for ( const topic of topics ) {

		for ( const line of topic.body.split( '\n' ) ) {

			if ( ! line.toLowerCase().includes( wanted ) || line.startsWith( '```' ) ) continue;
			const names = [ ...line.matchAll( /\*\*(.+?)\*\*/g ) ].filter( ( [ , bold ] ) =>
				bold.toLowerCase().replace( /[:.…]+$/, '' ).split( /\s*[→›]\s*/ ).at( - 1 ).trim() === wanted );
			const spoken = ! names.length && wanted.includes( ' ' ) && ! /[*`]/.test( line );
			if ( ! names.length && ! spoken ) continue;
			const text = line.replace( /^\s*([-*]|\d+\.) /, '' );
			let score = names.length ? 10 : 2;
			if ( names[ 0 ] && line.replace( /^\s*(?:[-*]|\d+\.)? */, '' ).indexOf( names[ 0 ][ 0 ] ) === 0 ) score += 12;
			if ( topic.title.toLowerCase() === wanted ) score += 20;
			else if ( topic.title.toLowerCase().includes( wanted ) ) score += 8;
			if ( prefer && ( topic.id === prefer || topic.parent === prefer ) ) score += 9;
			if ( topic.file === 'start.md' ) score -= 6; // first steps, when there is more to say
			let said = text;
			if ( ! text.startsWith( '|' ) ) {

				const all = sentences( text ), first = all.findIndex( sentence => sentence.toLowerCase().includes( wanted ) );
				if ( first >= 0 ) said = all.slice( first, first + 3 ).join( ' ' );

			} else said = text.replace( /^\||\|\s*$/g, '' ).split( '|' ).map( cell => cell.trim() ).join( ' · ' );
			found.push( { topic, text: said, score } );

		}

	}
	found.sort( ( a, b ) => b.score - a.score );
	return found.filter( ( passage, i ) => found.findIndex( other => other.text === passage.text ) === i ).slice( 0, limit );

}
