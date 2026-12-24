// MIDI beat clock: 24 ticks to a quarter note, with Start, Stop, Continue and
// Song Position. Times are in milliseconds, as in MIDIMessageEvent.timeStamp.
// Positions are in quarter notes from the start of the song.

const TICKS = 24;
const WINDOW = 4 * TICKS; // ticks that the tempo is read from
const LOST = 500; // without a tick for this long, the other side is gone
export const CLOCK = { tick: 0xf8, start: 0xfa, continue: 0xfb, stop: 0xfc, position: 0xf2 };

// Reads the clock of another device. Ticks arrive a little early or late, so
// tempo and position come from a line through the last bar of them.
export class MidiClockReader {

	#times = [];
	#ticks = 0; // since start, or since the last Song Position
	#base = 0; // where Continue goes on from, in quarter notes
	#rolling = false;
	#fit = null;

	message( data, time ) {

		switch ( data[ 0 ] ) {

			case CLOCK.tick: return this.#tick( time );
			case CLOCK.start: this.#locate( 0 ); this.#rolling = true; return;
			case CLOCK.continue: this.#locate( this.#base ); this.#rolling = true; return;
			case CLOCK.stop:
				this.#base = this.position( time );
				this.#rolling = false;
				return;
			case CLOCK.position: this.#locate( ( data[ 1 ] | data[ 2 ] << 7 ) / 4 );

		}

	}

	#locate( quarters ) {

		this.#base = quarters;
		this.#ticks = 0;

	}

	#tick( time ) {

		const times = this.#times, last = times.at( - 1 );
		// A gap, or a tick far off the line, is a new tempo: read it afresh.
		if ( last !== undefined && ( time - last > LOST || this.#fit && times.length > 6 && Math.abs( time - this.#fit.next ) > Math.max( 8, this.#fit.step * .6 ) ) ) times.length = 0;
		times.push( time );
		if ( times.length > WINDOW ) times.shift();
		if ( this.#rolling ) this.#ticks ++;
		const n = times.length;
		if ( n < 2 ) return void ( this.#fit = null );
		const middle = ( n - 1 ) / 2, mean = times.reduce( ( sum, t ) => sum + t - times[ 0 ], 0 ) / n + times[ 0 ];
		let up = 0, down = 0;
		times.forEach( ( t, i ) => { up += ( i - middle ) * ( t - mean ); down += ( i - middle ) ** 2; } );
		const step = up / down;
		this.#fit = { step, last: mean + step * ( n - 1 - middle ), next: mean + step * ( n - middle ) };

	}

	// Whether ticks arrive.
	alive( now ) { return this.#times.length > 0 && now - this.#times.at( - 1 ) < LOST; }

	// Whether the other side plays. Its first tick after Start is where the song begins.
	running( now ) { return this.#rolling && this.#ticks > 0 && this.alive( now ); }

	// Beats a minute, once there are ticks enough to tell.
	get tempo() { return this.#fit && this.#times.length >= TICKS / 2 ? 60000 / TICKS / this.#fit.step : undefined; }

	position( now ) {

		if ( ! this.#rolling || ! this.#ticks ) return this.#base;
		// Ticks reach a busy page late, so it goes on for a while without them.
		const since = this.#fit ? Math.min( 12, Math.max( - 1, ( now - this.#fit.last ) / this.#fit.step ) ) : 0;
		return Math.max( 0, this.#base + ( this.#ticks - 1 + since ) / TICKS );

	}

}

// Sends the clock. While playing, messages are handed over a little ahead with
// the time they are due, so that they leave evenly however busy the page is.
export class MidiClockWriter {

	#next; // when the next tick is due
	#last = - Infinity; // when the last one was
	#playing = false;
	#from = 0;
	#at = 0;
	#played = 0; // quarter notes, not turned back by loops
	#told = 0; // where the next tick is, in the same count

	constructor( send ) { this.send = send; }

	// state: { tempo, quarters, playing, bar } where bar is its length in quarter notes.
	update( now, { tempo, quarters, playing, bar = 4 }, ahead = 100 ) {

		const quarter = 60000 / tempo, step = quarter / TICKS;
		if ( this.#next === undefined || this.#next < now - 250 && ! playing ) this.#next = now;
		if ( ! playing && this.#playing ) this.send( [ CLOCK.stop ], now );
		if ( playing ) {

			const passed = ( now - this.#at ) / quarter, moved = quarters - this.#from - passed;
			const turned = moved - Math.round( moved / bar ) * bar;
			if ( ! this.#playing ) this.#start( now, quarters, quarter );
			// A loop of whole bars goes on. Any other jump is told.
			else if ( Math.abs( turned ) > .2 ) {

				this.send( [ CLOCK.stop ], now );
				this.#start( now, quarters, quarter );

			} else {

				this.#played += passed + turned;
				this.#next += ( now + ( this.#told - this.#played ) * quarter - this.#next ) * .1;

			}

		}
		this.#playing = playing;
		this.#from = quarters;
		this.#at = now;
		for ( const end = now + ( playing ? ahead : 20 ); this.#next < end; this.#next += step ) {

			this.#last = Math.max( now, this.#next );
			this.send( [ CLOCK.tick ], this.#last );
			this.#told += 1 / TICKS;

		}

	}

	// Song Position counts sixteenths, so playing starts on the next one, after
	// the ticks that are already on their way.
	#start( now, quarters, quarter ) {

		const at = Math.max( now, this.#last );
		const sixteenth = Math.min( 16383, Math.ceil( ( quarters + ( at - now ) / quarter ) * 4 - .25 ) );
		this.#next = Math.max( at, now + ( sixteenth / 4 - quarters ) * quarter );
		this.#played = quarters;
		this.#told = sixteenth / 4;
		if ( ! sixteenth ) return this.send( [ CLOCK.start ], this.#next );
		this.send( [ CLOCK.position, sixteenth & 127, sixteenth >> 7 ], this.#next );
		this.send( [ CLOCK.continue ], this.#next );

	}

	stop( now ) {

		if ( this.#playing ) this.send( [ CLOCK.stop ], now );
		this.#playing = false;
		this.#next = undefined;

	}

}
