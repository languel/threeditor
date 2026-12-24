// Bars and beats. Musical position and tempo model adapted from
// ArtistModelStudio's transport. Seconds in, seconds out.
//
// A meter is { tempo, signature: { numerator, denominator } }. tempo counts
// quarter notes a minute, so one beat of 6/8 is an eighth note.

const DENOMINATORS = [ 1, 2, 4, 8, 16 ];
export const SIGNATURES = [ '2/4', '3/4', '4/4', '5/4', '6/8', '7/8', '9/8', '12/8' ];

export function clampTempo( value ) {

	return Math.min( 400, Math.max( 20, Number( value ) || 120 ) );

}

// '6/8' or { numerator, denominator }; anything unreadable is 4/4.
export function readSignature( value ) {

	const [ numerator, denominator ] = typeof value === 'string' ? value.split( '/' ).map( Number ) : [ Number( value?.numerator ), Number( value?.denominator ) ];
	return {
		numerator: Math.min( 32, Math.max( 1, Math.round( numerator ) || 4 ) ),
		denominator: DENOMINATORS.includes( denominator ) ? denominator : 4
	};

}

export function formatSignature( value ) {

	const { numerator, denominator } = readSignature( value );
	return numerator + '/' + denominator;

}

export function beatSeconds( { tempo, signature } = {} ) {

	return 60 / clampTempo( tempo ) * 4 / readSignature( signature ).denominator;

}

export function barSeconds( meter = {} ) {

	return beatSeconds( meter ) * readSignature( meter.signature ).numerator;

}

// The meter a timeline document plays in. What it doesn't set comes from the
// music that plays with it, or is 120 in 4/4.
export function timelineMeter( data = {}, song ) {

	return {
		tempo: clampTempo( data.tempo ?? song?.tempo ),
		signature: readSignature( data.signature ?? song?.signature )
	};

}

// Bar, beat and quarter of a beat, each counted from 1, as in '3.2.1'.
export function formatBars( seconds, meter ) {

	const { numerator } = readSignature( meter?.signature );
	const quarters = Math.floor( Math.max( 0, seconds ) / beatSeconds( meter ) * 4 + 1e-6 );
	const beats = Math.floor( quarters / 4 );
	return [ Math.floor( beats / numerator ) + 1, beats % numerator + 1, quarters % 4 + 1 ].join( '.' );

}

// '3', '3.2' or '3.2.1' in seconds; undefined when it can't be read.
export function parseBars( text, meter ) {

	const parts = String( text ).trim().split( /[.:\s]+/ ).map( Number );
	if ( ! parts.length || parts.length > 3 || parts.some( part => ! Number.isInteger( part ) || part < 1 ) ) return undefined;
	const [ bar, beat = 1, quarter = 1 ] = parts;
	const { numerator } = readSignature( meter?.signature );
	return ( ( bar - 1 ) * numerator + beat - 1 + ( quarter - 1 ) / 4 ) * beatSeconds( meter );

}

// Ruler marks between two times: { step, ticks: [ { time, label, bar } ] }, at
// most count of them, on quarter beats, beats, or 1, 2, 4, 8... bars.
export function barTicks( start, end, meter, count = 12 ) {

	const beat = beatSeconds( meter ), bar = barSeconds( meter ), span = Math.max( 0, end - start );
	let step = [ beat / 4, beat, bar ].find( size => span / size <= count );
	if ( ! step ) for ( step = bar * 2; span / step > count; ) step *= 2;
	const ticks = [];
	for ( let i = Math.ceil( start / step - 1e-6 ); i * step <= end + 1e-9; i ++ ) {

		const time = i * step, [ barLabel, beatLabel, quarter ] = formatBars( time, meter ).split( '.' );
		const whole = beatLabel === '1' && quarter === '1';
		ticks.push( { time, bar: whole, label: whole ? barLabel : quarter === '1' ? barLabel + '.' + beatLabel : [ barLabel, beatLabel, quarter ].join( '.' ) } );

	}
	return { step, ticks };

}

// The steps that starting and stopping can wait for, as in Ableton Live's
// launch quantization. After ArtistModelStudio's transport.
export const LAUNCH_STEPS = [ [ 'off', 'Off' ], [ 'half', '½ Beat' ], [ 'beat', 'Beat' ], [ 'bar', 'Bar' ], [ '2bars', '2 Bars' ], [ '4bars', '4 Bars' ], [ '8bars', '8 Bars' ] ];

// The length of a step in seconds; 0 is no waiting.
export function launchSeconds( step, meter ) {

	if ( step === 'half' ) return beatSeconds( meter ) / 2;
	if ( step === 'beat' ) return beatSeconds( meter );
	const bars = { bar: 1, '2bars': 2, '4bars': 4, '8bars': 8 }[ step ];
	return bars ? bars * barSeconds( meter ) : 0;

}

export const nextLaunch = ( time, seconds ) => ( Math.floor( time / seconds + 1e-6 ) + 1 ) * seconds;
export const lastLaunch = ( time, seconds ) => Math.floor( time / seconds + 1e-6 ) * seconds;

// Audio runs on a clock of its own. Each frame, a clock that plays along with
// music moves a little faster or slower until both agree. error is how far the
// music is ahead, in seconds; undefined when nothing sounds.
export function steerClock( delta, error ) {

	if ( ! Number.isFinite( error ) || ! ( delta > 0 ) ) return delta;
	return delta + Math.min( delta / 2, Math.max( - delta / 2, error / 10 ) );

}
