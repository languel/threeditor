// How well a query matches a name: each word's letters in order, with gaps.
// Higher is better; null is no match. Runs of letters and word starts count.
export function fuzzyScore( query, text ) {

	const target = text.toLowerCase();
	let score = 0;
	for ( const word of query.toLowerCase().match( /\S+/g ) || [] ) {

		if ( target.includes( word ) ) {

			const at = target.indexOf( word );
			score += word.length * 4 + ( at === 0 || /\W/.test( target[ at - 1 ] ) ? 4 : 0 );
			continue;

		}
		let from = 0, last = - 2;
		for ( const letter of word ) {

			const at = target.indexOf( letter, from );
			if ( at < 0 ) return null;
			score += at === last + 1 ? 3 : at === 0 || /\W/.test( target[ at - 1 ] ) ? 2 : 1;
			last = at;
			from = at + 1;

		}

	}
	return score;

}
