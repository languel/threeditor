// Scripts in a language that an add-on brings (ctx.addScriptLanguage), such as
// songs: their colors, their marks, and code that lights up as it plays.

// Where a range of one version of a text lies in another one. Text before and
// after the edited part keeps its ranges; a range the edit touched is undefined.
export function rangeMapper( before, after ) {

	if ( before === after ) return range => range;
	const shorter = Math.min( before.length, after.length );
	let head = 0, tail = 0;
	while ( head < shorter && before[ head ] === after[ head ] ) head ++;
	while ( tail < shorter - head && before[ before.length - 1 - tail ] === after[ after.length - 1 - tail ] ) tail ++;
	const shift = after.length - before.length;
	return ( { from, to, ...rest } ) => to <= head ? { from, to, ...rest } :
		from >= before.length - tail ? { from: from + shift, to: to + shift, ...rest } : undefined;

}

// Draws a language's marks on a CodeMirror editor. current() returns
// { language, object, script } for the document shown, or null.
export function createLanguageView( cm, parse, current ) {

	let staticMarks = [], live = new Map(), mapped, frame = 0, text, stale = true;
	cm.on( 'changes', () => { stale = true; } );

	function source() {

		if ( stale ) {

			text = cm.getValue();
			stale = false;

		}
		return text;

	}

	const mark = ( { from, to, className, css } ) => cm.markText( cm.posFromIndex( from ), cm.posFromIndex( to ), { className, css, startStyle: className && className.split( ' ' )[ 0 ] + '-start', endStyle: className && className.split( ' ' )[ 0 ] + '-end' } );

	function clearLive() {

		for ( const { marker } of live.values() ) marker?.clear();
		live.clear();

	}

	// The marks that follow from the text alone, such as a color for each track.
	function redraw() {

		const shown = current();
		cm.operation( () => {

			for ( const marker of staticMarks ) marker.clear();
			staticMarks = [];
			if ( ! shown?.language.marks ) return;
			try {

				staticMarks = shown.language.marks( source(), { parse, object: shown.object, script: shown.script } ).map( mark );

			} catch {

				// Half-written code has no marks until it can be read again.

			}

		} );

	}

	// What sounds now: language.live() returns { source, spans: [ { from, to, className, css } ] },
	// with the text that the ranges belong to. Only spans that changed are drawn again.
	function light() {

		const shown = current(), next = new Map();
		const playing = shown?.language.live?.( shown.object, shown.script );
		if ( playing?.spans.length ) {

			const now = source();
			if ( mapped?.before !== playing.source || mapped.after !== now ) mapped = { before: playing.source, after: now, map: rangeMapper( playing.source, now ) };
			for ( const span of playing.spans ) {

				const range = mapped.map( span );
				if ( range && range.to > range.from ) next.set( range.from + ':' + range.to, range );

			}

		}
		if ( ! next.size && ! live.size ) return;
		cm.operation( () => {

			for ( const [ key, entry ] of live ) {

				const range = next.get( key );
				if ( range && range.css === entry.css && range.className === entry.className && entry.marker.find() ) {

					next.set( key, entry );
					continue;

				}
				entry.marker.clear();

			}
			for ( const [ key, range ] of next ) if ( ! range.marker ) next.set( key, { css: range.css, className: range.className, marker: mark( range ) } );

		} );
		live = next;

	}

	function step() {

		frame = requestAnimationFrame( step );
		light();

	}

	return {
		redraw,
		start() { if ( ! frame ) step(); },
		stop() {

			cancelAnimationFrame( frame );
			frame = 0;
			clearLive();

		},
		clear() {

			clearLive();
			redraw();

		}
	};

}
