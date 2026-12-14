import { AnimationMixer, LoopOnce } from 'three';
import { hasRestriction } from '../scene/ObjectRestrictions.js';
import { timelineBinding } from './TimelineBindings.js';
import { clipInfluence, clipSourceTime, mixTimelineValues, targetId, valueAt } from './TimelineData.js';
import { compileExpression } from '../nodes/MathExpression.js';
import { expressionMath } from '../nodes/ValueNodes.js';
import { compileDriver, driverScope, objectLookup } from './DriverExpression.js';

const equal = ( a, b ) => Array.isArray( a ) && Array.isArray( b ) ?
	a.length === b.length && a.every( ( value, index ) => value === b[ index ] ) : a === b;

export class TimelineRuntime {

	constructor( context ) {

		this.context = context;
		this.bound = new Map();
		this.actions = new Map();
		this.lastClips = new Map();
		this.mixer = new AnimationMixer( context.scene );
		this.drivers = new WeakMap();
		this.driverErrors = new Map();

	}

	apply( data, time, except ) {

		const values = new Map();
		const objects = new Map();
		const layers = data.clips.some( clip => clip.layer ) ?
			[ ...data.clips ].sort( ( a, b ) => ( a.layer ?? 0 ) - ( b.layer ?? 0 ) ) : data.clips;
		for ( const clip of layers ) {

			if ( time < clip.start || time > clip.start + clip.duration ) continue;
			const sourceTime = clipSourceTime( clip, time );
			const weight = clipInfluence( clip, time - clip.start );
			if ( ! weight ) continue;
			if ( clip.animation ) {

				const stack = objects.get( clip.animation.object ) ?? [];
				for ( const lower of stack ) lower.weight *= 1 - weight;
				stack.push( { clip, time: sourceTime, weight } );
				objects.set( clip.animation.object, stack );

			}
			for ( const track of clip.tracks || [] ) {

				const id = targetId( track.target );
				if ( except?.has( id ) || ! track.keys.length ) continue;
				const entry = values.get( id ) ?? { target: track.target, samples: [] };
				if ( weight === 1 ) entry.samples.length = 0;
				entry.samples.push( { value: valueAt( track.keys, sourceTime ), weight } );
				values.set( id, entry );

			}

		}
		for ( const driver of data.drivers || [] ) {

			const id = targetId( driver.target );
			if ( driver.enabled === false || except?.has( id ) ) continue;
			if ( this.drivers.get( driver )?.source !== driver.expression ) {

				let run = null;
				try {

					// language 'js' drivers come from #expressions; older ones use the math node language.
					if ( driver.language === 'js' ) run = compileDriver( driver.expression );
					else {

						const math = compileExpression( driver.expression, expressionMath() );
						run = scope => math( scope );

					}
					this.driverErrors.delete( id );

				} catch ( error ) {

					this.driverErrors.set( id, error.message );

				}
				this.drivers.set( driver, { source: driver.expression, run } );

			}
			const run = this.drivers.get( driver ).run;
			if ( ! run ) continue;
			const entry = values.get( id ) ?? { target: driver.target, samples: [] };
			entry.driver = run;
			entry.driverId = id;
			values.set( id, entry );

		}
		const clips = new Map();
		for ( const stack of objects.values() ) {

			for ( const entry of stack ) if ( entry.weight > 0 ) clips.set( entry.clip.id, entry );

		}
		this.lastClips = clips;
		let changed = this.applyClips( clips );
		for ( const [ id, state ] of this.bound ) {

			if ( values.has( id ) ) continue;
			if ( except?.has( id ) ) continue;
			this.restore( state );
			this.bound.delete( id );
			changed = true;

		}
		let lookup;
		for ( const [ id, { target, samples, driver, driverId } ] of values ) {

			let state = this.bound.get( id );
			if ( ! state ) {

				const binding = timelineBinding( this.context, target );
				const base = binding?.read();
				if ( base === undefined ) continue;
				state = { binding, base, last: base };
				this.bound.set( id, state );

			}
			const current = state.binding.read();
			if ( ! equal( current, state.last ) ) state.base = current;
			let value = state.base;
			for ( const sample of samples ) value = mixTimelineValues( value, sample.value, sample.weight );
			if ( driver && Number.isFinite( value ) ) {

				lookup ??= objectLookup( this.context.scene );
				try {

					const driven = driver( driverScope( { time, fps: data.fps || 30, value, me: this.context.object( target.object ), scene: this.context.scene, op: lookup,
						read: next => timelineBinding( this.context, next )?.read() } ) );
					if ( typeof driven === 'boolean' || Number.isFinite( driven ) ) value = Number( driven );
					this.driverErrors.delete( driverId );

				} catch ( error ) {

					this.driverErrors.set( driverId, error.message );

				}

			}
			if ( ! equal( current, value ) ) {

				state.binding.write( value );
				changed = true;

			}
			state.last = value;

		}
		return changed;

	}

	applyClips( clips ) {

		let changed = false;
		for ( const [ id, state ] of this.actions ) {

			const binding = clips.get( id )?.clip.animation;
			if ( binding?.object === state.object && binding.clip === state.source ) continue;
			state.action.stop();
			this.mixer.uncacheAction( state.action.getClip(), state.action.getRoot() );
			this.actions.delete( id );
			changed = true;

		}
		for ( const [ id, { clip, time, weight } ] of clips ) {

			const uuid = clip.animation.object;
			let state = this.actions.get( id );
			if ( ! state ) {

				const object = this.context.object( uuid );
				if ( ! object || hasRestriction( object, 'disabled' ) ) continue;
				const imported = object.animations.find( animation => animation.uuid === clip.animation.clip );
				if ( ! imported ) continue;
				const action = this.mixer.clipAction( imported.clone(), object );
				action.setLoop( LoopOnce, 1 ).play();
				action.paused = true;
				state = { object: uuid, source: imported.uuid, action };
				this.actions.set( id, state );

			}
			const next = Math.min( time, state.action.getClip().duration );
			if ( next === state.time && weight === state.weight ) continue;
			state.action.time = next;
			state.action.setEffectiveWeight( weight );
			state.time = next;
			state.weight = weight;
			changed = true;

		}
		if ( this.actions.size ) this.mixer.update( 0 );
		return changed;

	}

	restore( state ) {

		// A fresh inspector or stream edit supersedes the last preview sample.
		if ( equal( state.binding.read(), state.last ) && ! equal( state.base, state.last ) ) state.binding.write( state.base );

	}

	clear() {

		for ( const state of this.bound.values() ) this.restore( state );
		this.bound.clear();
		this.lastClips = new Map();
		this.applyClips( this.lastClips );

	}

	withBase( callback ) {

		if ( ! this.bound.size && ! this.actions.size ) return callback();
		const touched = [ ...this.bound.values() ].filter( state => ! state.binding.transient )
			.map( state => [ state, state.binding.read() ] );
		for ( const [ state ] of touched ) this.restore( state );
		const hadClips = this.actions.size > 0;
		if ( hadClips ) this.applyClips( new Map() );
		try {

			return callback();

		} finally {

			if ( hadClips ) this.applyClips( this.lastClips );
			for ( const [ state, value ] of touched ) state.binding.write( value );

		}

	}

}
