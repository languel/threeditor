import { MathUtils } from 'three';
import { timelineBinding } from '../animation/TimelineBindings.js';
import { mixTimelineValues, targetId, timelineData } from '../animation/TimelineData.js';

const TRANSFORM = [ 'position', 'rotation', 'scale' ];

function same( a, b, tolerance ) {

	if ( typeof a === 'number' && typeof b === 'number' ) return Math.abs( a - b ) <= tolerance;
	if ( Array.isArray( a ) && Array.isArray( b ) ) return a.length === b.length && a.every( ( value, i ) => same( value, b[ i ], tolerance ) );
	return a === b;

}

// Euler angles jump by 2π at ±π. Shift each sample next to the previous one so
// linear interpolation between keys takes the short way round.
// Near a quarter turn on the middle axis the same rotation can also be written
// another way, half a turn off on the outer axes; use whichever is closer.
function unwrap( previous, next, order = 'XYZ' ) {

	const middle = 'XYZ'.indexOf( order[ 1 ] );
	const near = angles => shift( previous, angles ), distance = angles => angles.reduce( ( sum, angle, i ) => sum + Math.abs( angle - previous[ i ] ), 0 );
	const plain = near( next ), other = near( next.map( ( angle, i ) => i === middle ? Math.PI - angle : angle + Math.PI ) );
	return distance( other ) < distance( plain ) - 1e-6 ? other : plain;

}

function shift( previous, next ) {

	return next.map( ( angle, i ) => {

		let value = angle;
		while ( value - previous[ i ] > Math.PI ) value -= Math.PI * 2;
		while ( value - previous[ i ] < - Math.PI ) value += Math.PI * 2;
		return value;

	} );

}

// Drop keys that linear interpolation between their neighbors reproduces.
export function reduceKeys( keys, tolerance = 1e-4 ) {

	if ( keys.length < 3 ) return keys;
	const kept = [ keys[ 0 ] ];
	for ( let i = 1; i < keys.length - 1; i ++ ) {

		const before = kept.at( - 1 ), key = keys[ i ], after = keys[ i + 1 ];
		const discrete = typeof key.value !== 'number' && ! Array.isArray( key.value );
		if ( discrete ) {

			if ( ! same( before.value, key.value, 0 ) ) kept.push( { ...key, interpolation: 'hold' } );
			continue;

		}
		const u = ( key.time - before.time ) / ( after.time - before.time );
		if ( ! same( mixTimelineValues( before.value, after.value, u ), key.value, tolerance ) ) kept.push( key );

	}
	kept.push( keys.at( - 1 ) );
	return kept;

}

// Captures a performance from a running Engine: property tracks sampled at a
// fixed rate, plus the stream events and topic samples that happened.
//
//   const recorder = new Recorder( engine );
//   recorder.track( camera, [ 'position', 'rotation', 'fov' ] );
//   recorder.start();  ...  const take = recorder.stop();
//   addClip( scene, takeToClip( take, { name: 'Camera move' } ) );
export class Recorder {

	constructor( engine, { fps = 30, events = true, topics = [] } = {} ) {

		this.engine = engine;
		this.fps = fps;
		this.captureEvents = events; // true, false, or a list of event names
		this.topics = topics; // topic names or prefixes ending in '.'
		this.targets = new Map();
		this.recording = false;
		this.take = null;
		this.remove = null;

	}

	// Record properties of an object. Any property the timeline can animate works:
	// position, rotation, scale, fov, intensity, visible, material color, ...
	track( object, properties = TRANSFORM ) {

		for ( const property of properties ) this.trackTarget( { kind: 'object', object: object.uuid, property } );
		return this;

	}

	// Record a raw timeline target, for example
	// { kind: 'material', object: uuid, slot: 0, property: 'color' } or
	// { kind: 'script', object: uuid, index: 0, property: 'speed' }.
	trackTarget( target ) {

		this.targets.set( targetId( target ), target );
		return this;

	}

	untrack( object ) {

		for ( const [ id, target ] of this.targets ) if ( target.object === object.uuid ) this.targets.delete( id );
		return this;

	}

	start() {

		if ( this.recording ) return;
		const engine = this.engine;
		this.recording = true;
		this.origin = engine.time;
		this.nextFrame = 0;
		this.channels = [ ...this.targets.values() ].map( target => ( {
			target, binding: timelineBinding( engine.timeline.context, target ), keys: []
		} ) ).filter( channel => channel.binding );
		this.take = { fps: this.fps, duration: 0, tracks: [], events: [], samples: [] };
		this.sample( 0 );

		const streams = engine.streams;
		const unsubscribe = [];
		if ( this.captureEvents ) unsubscribe.push( streams.on( '*', ( detail, payload ) => {

			if ( streams.replaying || payload.preview ) return;
			if ( Array.isArray( this.captureEvents ) && ! this.captureEvents.includes( payload.name ) ) return;
			this.take.events.push( { time: this.now(), name: payload.name, detail: structuredCloneSafe( detail ) } );

		} ) );
		if ( this.topics.length ) {

			const listener = event => {

				const { topic, value, preview, origin } = event.detail;
				if ( streams.replaying || preview || topic.startsWith( 'event.' ) || origin !== topic ) return;
				if ( ! this.topics.some( name => name.endsWith( '.' ) ? topic.startsWith( name ) : topic === name ) ) return;
				this.take.samples.push( { time: this.now(), topic, value: structuredCloneSafe( value ) } );

			};
			streams.addEventListener( 'sample', listener );
			unsubscribe.push( () => streams.removeEventListener( 'sample', listener ) );

		}
		const system = { update: () => this.tick(), stop: () => this.stop() };
		const detach = engine.use( system );
		this.remove = () => {

			unsubscribe.forEach( off => off() );
			detach();

		};

	}

	now() {

		return Math.max( 0, this.engine.time - this.origin );

	}

	tick() {

		// Sample at the real engine time once each frame interval has passed.
		// Timestamping with the frame boundary would skew late samples.
		const time = this.now();
		if ( time + 1e-9 >= this.nextFrame / this.fps ) this.sample( time );

	}

	sample( time ) {

		for ( const channel of this.channels ) {

			let value = channel.binding.read();
			if ( value === undefined ) continue;
			const last = channel.keys.at( - 1 );
			if ( last && Math.abs( last.time - time ) < 1e-9 ) channel.keys.pop();
			const previous = channel.keys.at( - 1 )?.value;
			if ( channel.target.property === 'rotation' && Array.isArray( previous ) ) value = unwrap( previous, value, this.engine.scene.getObjectByProperty( 'uuid', channel.target.object )?.rotation.order );
			// q and -q are the same rotation. Keep to one side so keys can be reduced.
			if ( channel.target.property === 'quaternion' && Array.isArray( previous ) && value.reduce( ( sum, item, i ) => sum + item * previous[ i ], 0 ) < 0 ) value = value.map( item => - item );
			channel.keys.push( { time, value, interpolation: 'linear' } );

		}
		this.nextFrame = Math.floor( time * this.fps + 1e-9 ) + 1;
		this.take.duration = Math.max( this.take.duration, time );

	}

	stop( { reduce = true, tolerance = 1e-4 } = {} ) {

		if ( ! this.recording ) return this.take;
		this.recording = false;
		const time = this.now();
		if ( time > this.take.duration ) this.sample( time );
		const remove = this.remove;
		this.remove = null;
		remove?.();
		this.take.tracks = this.channels.filter( channel => channel.keys.length )
			.map( ( { target, keys } ) => ( { target, keys: reduce ? reduceKeys( keys, tolerance ) : keys } ) );
		this.channels = [];
		return this.take;

	}

}

function structuredCloneSafe( value ) {

	try {

		return structuredClone( value );

	} catch {

		return JSON.parse( JSON.stringify( value ?? null ) );

	}

}

// Convert a take's property tracks to a timeline clip.
export function takeToClip( take, { name = 'Recording', start = 0, id = MathUtils.generateUUID() } = {} ) {

	return { id, name, start, duration: Math.max( take.duration, 1 / take.fps ), tracks: structuredClone( take.tracks ) };

}

// Append a clip to the scene timeline. The editor shows it like any other clip.
export function addClip( scene, clip ) {

	const data = scene.userData.timeline ? structuredClone( scene.userData.timeline ) : structuredClone( timelineData( scene ) );
	data.clips.push( clip );
	scene.userData.timeline = data;
	return clip;

}

// Replays a take's stream events and topic samples into an engine, so scripts
// and logic graphs react as they did during recording. Property tracks play
// through the timeline (takeToClip + addClip).
export class TakePlayback {

	constructor( take, { loop = false, offset = 0 } = {} ) {

		this.take = take;
		this.loop = loop;
		this.offset = offset;
		this.cursor = { events: 0, samples: 0 };
		this.lastTime = - Infinity;

	}

	start( engine ) {

		this.cursor = { events: 0, samples: 0 };
		this.lastTime = engine.time - this.offset - 1e-9;

	}

	update( engine, time ) {

		let local = time - this.offset;
		const duration = this.take.duration;
		if ( this.loop && duration > 0 && local >= duration ) {

			const cycle = Math.floor( local / duration );
			local -= cycle * duration;
			if ( local < this.lastTime ) {

				this.flush( engine, duration );
				this.cursor = { events: 0, samples: 0 };

			}

		}
		this.flush( engine, local );
		this.lastTime = local;

	}

	seek( engine, time ) {

		this.cursor = { events: 0, samples: 0 };
		this.update( engine, time );

	}

	flush( engine, local ) {

		const { events, samples } = this.take;
		const streams = engine.streams;
		streams.replaying = true;
		try {

			while ( this.cursor.samples < samples.length && samples[ this.cursor.samples ].time <= local ) {

				const { topic, value } = samples[ this.cursor.samples ++ ];
				streams.publish( topic, value );

			}
			while ( this.cursor.events < events.length && events[ this.cursor.events ].time <= local ) {

				const { name, detail } = events[ this.cursor.events ++ ];
				streams.emit( name, detail );

			}

		} finally {

			streams.replaying = false;

		}

	}

}
