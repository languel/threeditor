// Films a performer can be tracked in, from a public catalog such as the Mediathèque
// (https://languel.github.io/mediatheque/llms.txt).

const TRACKABLE = [ 'pose', 'hands', 'face-mesh', 'face-expression' ];
const LONGEST = 240; // seconds
const pending = new Map();

/** The films in a catalog's records that show a person well enough to track. */
export function trackableFilms( records, base ) {

	return records.filter( record => record.status !== 'draft' && [ 'video', 'animation' ].includes( record.kind ) &&
		record.demos?.some( demo => TRACKABLE.includes( demo ) ) && record.duration >= 1 && record.duration <= LONGEST )
		.map( record => {

			const file = record.proxy || record.video_media || record.media;
			if ( ! file || /\.gif$/i.test( file ) ) return null;
			return {
				title: record.parent_title ? `${ record.parent_title }: ${ record.title }` : record.title, url: new URL( file.split( '#' )[ 0 ], base ).href,
				credit: record.credit || [ record.creators?.join( ', ' ), record.date ].filter( Boolean ).join( ', ' ),
				page: new URL( 'site/index.html#/' + record.id, base ).href
			};

		} ).filter( Boolean ).sort( ( a, b ) => a.title.localeCompare( b.title ) );

}

/** Reads a catalog once per page. */
export function loadFilms( url ) {

	if ( ! pending.has( url ) ) pending.set( url, fetch( url ).then( async response => {

		if ( ! response.ok ) throw new Error( `it answered ${ response.status }` );
		return trackableFilms( await response.json(), url );

	} ).catch( error => { pending.delete( url ); throw error; } ) );
	return pending.get( url );

}

/** Where the film is when the scene is at `time` in a take that follows it. */
export const filmTime = ( take, time, from, out ) => Math.min( Math.max( from, out - .05 ), from + Math.max( 0, time - take.start ) );
