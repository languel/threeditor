import { MidiDevice, midiTopics } from '../../engine/streams/DeviceStreams.js';
import { MidiClockReader, MidiClockWriter } from '../../engine/streams/MidiClock.js';
import { barSeconds } from '../../engine/animation/MusicTime.js';

const SETTINGS = 'settings/midi';
const COMMANDS = 'settings/midiCommands';

// What a pad, key, knob or transport button is called in the map of commands:
// a press, or nothing for a release and for messages that aren't controls.
export function controlOf( data, held = new Map() ) {

	const [ status, number, value ] = data, channel = ( status & 15 ) + 1;
	switch ( status & 240 ) {

		case 144: return value > 0 ? 'note.' + channel + '.' + number : undefined;
		case 176: {

			// A knob or button counts as pressed when it passes the middle.
			const id = 'cc.' + channel + '.' + number, was = held.get( id );
			held.set( id, value >= 64 );
			return value >= 64 && ! was ? id : undefined;

		}
		case 192: return 'program.' + channel + '.' + number;

	}
	return { 250: 'start', 251: 'continue', 252: 'stop' }[ status ];

}

export function formatControl( id ) {

	const [ kind, channel, number ] = id.split( '.' );
	if ( kind === 'bend' ) return 'MIDI pitch bend, channel ' + channel;
	return 'MIDI ' + ( channel ? { note: 'note', cc: 'CC', program: 'program' }[ kind ] + ' ' + number + ', channel ' + channel : kind );

}

// The editor's MIDI device: streams, a clock that the timeline follows or
// sends, and commands on the buttons of a controller.
export class MidiSync {

	constructor( editor ) {

		this.editor = editor;
		this.reader = new MidiClockReader();
		this.portListeners = new Set();
		this.listeners = new Set(); // called with every message
		this.held = new Map();
		this.learn = null; // for a command: gets the control that is pressed
		this.learnTopic = null; // for a parameter: gets the topic of the control that moves
		this.settings = { input: '', output: '', follow: false, send: false, offset: 0, ...editor.config.getKey( SETTINGS ) };
		this.device = new MidiDevice( editor.streams, access => this.#ports( access ), ( data, time ) => this.#receive( data, time ) );
		this.writer = new MidiClockWriter( ( message, time ) => { try { this.device.output?.send( message, time ); } catch { /* The port may have been unplugged. */ } } );
		// The timeline asks this once a frame.
		this.clock = {
			alive: () => this.settings.follow && this.reader.alive( performance.now() ),
			running: () => this.settings.follow && this.reader.running( performance.now() ),
			tempo: () => this.reader.tempo,
			quarters: () => Math.max( 0, this.reader.position( performance.now() + this.settings.offset ) )
		};
		setInterval( () => this.#send(), 20 );
		// Connect again by itself where MIDI was allowed before.
		if ( this.settings.input || this.settings.output ) navigator.permissions?.query( { name: 'midi' } )
			.then( ( { state } ) => { if ( state === 'granted' ) return this.connect(); } ).catch( () => {} );

	}

	get connected() { return Boolean( this.device.access ); }
	get available() { return Boolean( navigator.requestMIDIAccess ); }

	connect() { return this.device.connect(); }

	set( changes ) {

		if ( changes.send === false ) this.writer.stop( performance.now() );
		Object.assign( this.settings, changes );
		this.editor.config.setKey( SETTINGS, { ...this.settings } );

	}

	ports( kind ) {

		return [ ...this.device.access?.[ kind + 's' ].values() ?? [] ].filter( port => port.state === 'connected' );

	}

	// kind is input or output.
	choose( kind, id ) {

		this.#select( kind, id );
		const name = this.ports( kind ).find( port => port.id === id )?.name ?? '';
		this.set( { [ kind ]: name } );
		for ( const listener of this.portListeners ) listener();

	}

	#select( kind, id ) {

		if ( kind === 'input' ) this.device.selectInput( id );
		else this.device.selectOutput( id );

	}

	#ports( access ) {

		// Ports keep their name from visit to visit, and their id only mostly.
		for ( const kind of [ 'input', 'output' ] ) {

			const ports = access ? this.ports( kind ) : [];
			const port = ports.find( port => port === this.device[ kind ] ) ?? ports.find( port => port.name && port.name === this.settings[ kind ] );
			this.#select( kind, port?.id ?? '' );

		}
		for ( const listener of this.portListeners ) listener();

	}

	#receive( data, time ) {

		this.reader.message( data, time );
		for ( const listener of this.listeners ) listener( data );
		const control = controlOf( data, this.held );
		if ( this.learnTopic ) {

			// Letting go of a key says nothing new.
			for ( const [ topic, value ] of Object.entries( midiTopics( data ) ) ) if ( value || ! topic.startsWith( 'midi.note.' ) ) this.learnTopic( topic );
			return;

		}
		if ( ! control || this.settings.follow && ! control.includes( '.' ) ) return;
		if ( this.learn ) return this.learn( control );
		const { keymap } = this.editor, id = this.commands[ control ], action = id && keymap.actions.find( action => action.id === id );
		if ( action && keymap.actionAvailable( id ) ) action.run();

	}

	// Commands by control, as { 'note.1.36': 'transportToggle' }.
	get commands() { return this.editor.config.getKey( COMMANDS ) || {}; }

	controlFor( id ) { return Object.keys( this.commands ).find( control => this.commands[ control ] === id ); }

	// control undefined takes the command off its button.
	assign( id, control ) {

		const commands = Object.fromEntries( Object.entries( this.commands ).filter( ( [ key, value ] ) => value !== id && key !== control ) );
		if ( control ) commands[ control ] = id;
		this.editor.config.setKey( COMMANDS, commands );

	}

	#send() {

		const { timeline } = this.editor;
		if ( ! this.settings.send || ! this.device.output || ! timeline ) return;
		const { meter } = timeline, quarter = 60 / meter.tempo;
		this.writer.update( performance.now(), { tempo: meter.tempo * timeline.speed, quarters: timeline.timeNow / quarter, playing: timeline.playing && timeline.forward, bar: barSeconds( meter ) / quarter } );

	}

}
