import { Euler, PropertyBinding, Quaternion } from 'three';
import { hasRestriction } from '../scene/ObjectRestrictions.js';
import { boneFromLocal, boneMirror, boneProperties, boneToLocal, findRigBone, mirrorBone, mirrorFrames, resolveBone } from './BoneChannels.js';
import { blendStrip, solveStrip, stripOffset } from './StripBlend.js';
import { moveValue, nodeMove, topBones } from './StripMove.js';
import { timelineBinding } from './TimelineBindings.js';
import { trackValue } from './TimelineCurves.js';
import { clipTracks, targetId } from './TimelineData.js';
import { activeStrips } from './TimelineStrips.js';
import { compileExpression } from '../nodes/MathExpression.js';
import { expressionMath } from '../nodes/ValueNodes.js';
import { compileDriver, driverScope, objectLookup } from './DriverExpression.js';

const equal = ( a, b ) => Array.isArray( a ) && Array.isArray( b ) ?
	a.length === b.length && a.every( ( value, index ) => value === b[ index ] ) : a === b;

const euler = new Euler(), quaternion = new Quaternion();
const toQuaternion = ( value, order ) => quaternion.setFromEuler( euler.set( ...value, order ) ).toArray();
const toEuler = ( value, order ) => euler.setFromQuaternion( quaternion.fromArray( value ), order ).toArray().slice( 0, 3 );
const transform = ( object, property ) => ( { kind: 'object', object: object.uuid, property } );

const ids = new WeakMap(); // target -> targetId

function idOf( target ) {

	let id = ids.get( target );
	if ( id === undefined ) ids.set( target, id = targetId( target ) );
	return id;

}

export class TimelineRuntime {

	constructor( context ) {

		this.context = context;
		this.bound = new Map();
		this.imported = new Map(); // strip id -> the channels of its AnimationClip
		this.drivers = new WeakMap();
		this.driverErrors = new Map();

	}

	// Every channel the strips animate at this time, lowest layer first, as
	// channel id -> { target or bind, property, samples, fixed }. Captured clips and keyed
	// tracks share channels, so any strip can lie over or under any other.
	// until stops below that strip, to read what it is laid over.
	collect( data, time, except, until ) {

		const values = new Map();
		const strips = activeStrips( data, time );
		const objects = new Map(); // scene lookups are slow; do each once a frame
		const context = { ...this.context, object: uuid => {

			if ( ! objects.has( uuid ) ) objects.set( uuid, this.context.object( uuid ) );
			return objects.get( uuid );

		} };
		const plays = [], turned = new Set(); // objects whose rotation blends as a quaternion
		for ( const strip of strips ) {

			const { clip } = strip;
			const imported = clip.animation && this.importedChannels( clip );
			const tracks = clipTracks( data, clip );
			plays.push( { strip, imported, tracks } );
			for ( const channel of imported || [] ) if ( channel.property === 'quaternion' ) turned.add( channel.object );
			for ( const { target } of tracks ) {

				if ( target.kind === 'object' && ( target.property === 'quaternion' ||
					target.property === 'rotation' && ( ( clip.blend ?? 'replace' ) !== 'replace' || clip.move?.turn ) ) && ! Number.isInteger( target.component ) ) turned.add( target.object );
				else if ( target.kind === 'bone' && target.property === 'quaternion' ) {

					const found = this.boneChannel( context, clip, target );
					if ( found ) turned.add( found.bone.uuid );

				}

			}

		}
		const put = ( id, channel, sample ) => {

			if ( except?.has( id ) ) return;
			let entry = values.get( id );
			if ( ! entry ) values.set( id, entry = { ...channel, samples: [], fixed: false } );
			if ( sample.weight === 1 && sample.blend === 'replace' ) entry.samples.length = 0;
			entry.samples.push( sample );
			if ( channel.fixed ) entry.fixed = true;

		};
		for ( const { strip: { clip, sourceTime, weight }, imported, tracks } of plays ) {

			if ( clip.id === until ) break;
			const blend = clip.blend ?? 'replace', move = clip.move && blend === 'replace' && this.mover( context, clip, imported, tracks );
			for ( const channel of imported || [] ) {

				if ( except?.has( channel.id ) ) continue;
				let value = channel.sample( sourceTime );
				if ( blend !== 'replace' ) value = stripOffset( channel.reference ??= channel.first(), value, blend, channel.property );
				if ( move ) value = move( channel.object, channel.property, value );
				put( channel.id, channel, { value, weight, blend } );

			}
			for ( const track of tracks ) {

				const { target } = track, id = idOf( target );
				if ( except?.has( id ) || ! track.keys.length ) continue;
				let value = trackValue( track, sourceTime );
				if ( target.kind === 'bone' ) {

					const found = this.boneChannel( context, clip, target );
					if ( ! found ) continue;
					if ( found.mirror ) value = found.mirror( target.property, value );
					value = boneToLocal( found.bone, target.property, value, blend !== 'replace' );
					if ( move ) value = move( found.bone.uuid, found.property, value );
					put( found.id, found, { value, weight, blend } );

				} else if ( target.kind === 'object' && target.property === 'rotation' && ! Number.isInteger( target.component ) && turned.has( target.object ) ) {

					const object = context.object( target.object );
					if ( ! object ) continue;
					const rotated = transform( object, 'quaternion' );
					value = toQuaternion( value, object.rotation.order );
					if ( move ) value = move( target.object, 'quaternion', value );
					put( targetId( rotated ), { target: rotated, property: 'quaternion' }, { value, weight, blend } );

				} else {

					if ( move && target.kind === 'object' && ! Number.isInteger( target.component ) ) value = move( target.object, target.property, value );
					put( id, { target, property: target.property }, { value, weight, blend } );

				}

			}
			// A bone that the strip leaves alone still has to move with the phrase.
			for ( const { node, property, value } of move ? move.rest() : [] ) {

				const target = transform( node, property );
				put( targetId( target ), { target, property }, { value, weight, blend } );

			}

		}
		return values;

	}

	// Moves a strip's values to its place on the floor: the top bones of its rig,
	// or the objects it animates themselves. undo takes them back.
	mover( context, clip, imported, tracks, undo = false ) {

		const matrices = new Map(), done = new Set(), tops = [];
		const add = ( root, node ) => matrices.set( node.uuid, nodeMove( root, node, clip.move, undo ) );
		const own = new Set( [ ...( imported || [] ).filter( channel => channel.property === 'position' ).map( channel => channel.object ),
			...tracks.filter( ( { target } ) => target.kind === 'object' && target.property === 'position' ).map( ( { target } ) => target.object ) ] );
		const rigs = new Set( [ clip.animation && ( clip.target || clip.animation.object ), ...tracks.map( ( { target } ) => target.kind === 'bone' ? clip.target || target.object : null ) ].filter( Boolean ) );
		for ( const id of rigs ) {

			const root = context.object( id );
			if ( ! root || own.has( id ) ) continue;
			for ( const bone of topBones( root ) ) {

				add( root, bone );
				tops.push( bone );

			}

		}
		for ( const id of own ) {

			const object = context.object( id );
			if ( object && ! object.isBone ) add( object, object );

		}
		const move = ( id, property, value ) => {

			const matrix = matrices.get( id );
			if ( ! matrix ) return value;
			done.add( id + property );
			return moveValue( matrix, property, value );

		};
		move.rest = () => {

			// A strip that only waves an arm has no place on the floor to change.
			if ( ! done.size && ! own.size ) return [];
			return tops.flatMap( node => [ 'position', 'quaternion' ].filter( property => ! done.has( node.uuid + property ) ).map( property => {

				const value = this.bound.get( targetId( transform( node, property ) ) )?.base ?? node[ property ].toArray();
				return { node, property, value: moveValue( matrices.get( node.uuid ), property, value ) };

			} ) );

		};
		return move;

	}

	// The transform channel a bone track writes. A strip's target plays the
	// action on another rig, and mirror on the opposite side.
	boneChannel( context, clip, target ) {

		const found = resolveBone( context, target, clip.target );
		if ( ! found ) return;
		const bone = clip.mirror ? mirrorBone( found.rig, found.bone ) : found.bone;
		const property = boneProperties[ target.property ];
		const channel = transform( bone, property );
		return { id: targetId( channel ), target: channel, property, bone, mirror: clip.mirror && ( ( name, value ) => {

			const frames = context.frames ??= new Map(); // rest frames, once per rig and evaluation
			if ( ! frames.has( found.rig ) ) frames.set( found.rig, mirrorFrames( found.rig ) );
			return boneMirror( found.bone, bone, frames.get( found.rig ) )( name, value );

		} ) };

	}

	importedChannels( clip ) {

		const known = this.imported.get( clip.id );
		const { object: owner, clip: uuid } = clip.animation;
		const key = JSON.stringify( [ owner, uuid, clip.target, !! clip.mirror ] );
		if ( known?.key === key && ( known.root.parent || known.root === this.context.scene ) ) return hasRestriction( known.root, 'disabled' ) ? undefined : known.channels;
		this.imported.delete( clip.id );
		const source = this.context.object( owner );
		const root = clip.target ? this.context.object( clip.target ) : source;
		const animation = source?.animations.find( animation => animation.uuid === uuid );
		if ( ! root || ! animation || hasRestriction( root, 'disabled' ) ) return;
		const frames = clip.mirror && mirrorFrames( root );
		const channels = animation.tracks.flatMap( track => compileTrack( track, source, root, frames ) );
		this.imported.set( clip.id, { key, root, channels } );
		return channels;

	}

	// What a key must hold on this strip for the channel to show value, given
	// the strips below. Strips that replace store the value itself.
	keyValue( data, clip, target, value, time ) {

		const blend = clip.blend ?? 'replace';
		const strip = activeStrips( data, time ).find( strip => strip.clip.id === clip.id );
		if ( blend === 'replace' && clip.move ) {

			// The strip's place on the floor is added on playback, so leave it out of the key.
			const object = this.context.object( target.object ), back = this.mover( this.context, clip, clip.animation && this.importedChannels( clip ), [ ...clipTracks( data, clip ), { target } ], true );
			const found = target.kind === 'bone' && this.boneChannel( this.context, { ...clip, mirror: false }, target );
			if ( found ) return boneFromLocal( found.bone, target.property, back( found.bone.uuid, found.property, boneToLocal( found.bone, target.property, value ) ) );
			if ( target.kind !== 'object' || ! object || Number.isInteger( target.component ) ) return value;
			if ( target.property === 'rotation' ) return toEuler( back( target.object, 'quaternion', toQuaternion( value, object.rotation.order ) ), object.rotation.order );
			return back( target.object, target.property, value );

		}
		if ( blend === 'replace' || ! strip ) return value;
		const bone = target.kind === 'bone' && this.boneChannel( this.context, { ...clip, mirror: false }, target );
		const object = target.kind === 'object' && this.context.object( target.object );
		const turned = object && target.property === 'rotation' && ! Number.isInteger( target.component );
		const channel = bone ? bone.target : turned ? transform( object, 'quaternion' ) : target;
		const id = targetId( channel ), state = this.bound.get( id );
		const binding = state?.binding ?? timelineBinding( this.context, channel );
		if ( ! binding ) return value;
		const desired = bone ? boneToLocal( bone.bone, target.property, value ) : turned ? toQuaternion( value, object.rotation.order ) : value;
		const entry = this.collect( data, time, undefined, clip.id ).get( id );
		const lower = ( entry?.samples ?? [] ).reduce( ( result, sample ) => blendStrip( result, sample, channel.property ), state ? state.base : binding.read() );
		// The edit being keyed becomes this strip's, not a new value underneath it.
		if ( state ) state.last = binding.read();
		const solved = solveStrip( lower, desired, { weight: strip.weight, blend }, channel.property );
		return bone ? boneFromLocal( bone.bone, target.property, solved, true ) : turned ? toEuler( solved, object.rotation.order ) : solved;

	}

	apply( data, time, except ) {

		const values = this.collect( data, time, except );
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
			const entry = values.get( id ) ?? { target: driver.target, property: driver.target.property, samples: [], fixed: false };
			entry.driver = run;
			entry.driverId = id;
			values.set( id, entry );

		}
		let changed = false;
		for ( const [ id, state ] of this.bound ) {

			if ( values.has( id ) ) continue;
			if ( except?.has( id ) ) continue;
			this.restore( state );
			this.bound.delete( id );
			changed = true;

		}
		let lookup;
		for ( const [ id, { target, bind, property, samples, fixed, driver, driverId } ] of values ) {

			let state = this.bound.get( id );
			if ( ! state ) {

				const binding = bind ? bind() : timelineBinding( this.context, target );
				const base = binding?.read();
				if ( base === undefined ) continue;
				state = { binding, base, last: base, target };
				this.bound.set( id, state );

			}
			const current = state.binding.read();
			// An inspector or stream edit becomes the new value underneath. Captured
			// motion keeps the pose from before it, whatever physics writes meanwhile.
			state.fixed = fixed;
			if ( ! fixed && ! equal( current, state.last ) ) state.base = current;
			let value = state.base;
			for ( const sample of samples ) value = blendStrip( value, sample, property );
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

	// Shows again what the timeline last wrote to these channels, so that a
	// passing change does not become the value underneath.
	revert( ids ) {

		for ( const id of ids ) {

			const state = this.bound.get( id );
			if ( state && ! equal( state.binding.read(), state.last ) ) state.binding.write( state.last );

		}

	}

	restore( state ) {

		// A fresh inspector or stream edit supersedes the last preview sample.
		if ( ( state.fixed || equal( state.binding.read(), state.last ) ) && ! equal( state.base, state.last ) ) state.binding.write( state.base );

	}

	clear() {

		for ( const state of this.bound.values() ) this.restore( state );
		this.bound.clear();
		this.imported.clear();

	}

	withBase( callback ) {

		if ( ! this.bound.size ) return callback();
		const touched = [ ...this.bound.values() ].filter( state => ! state.binding.transient )
			.map( state => [ state, state.binding.read() ] );
		for ( const [ state ] of touched ) this.restore( state );
		try {

			return callback();

		} finally {

			for ( const [ state, value ] of touched ) state.binding.write( value );

		}

	}

}


// The channels one AnimationClip track drives on root, which may be another
// rig than the one that owns the clip. mirrored holds root's rest frames when
// the strip plays mirrored.
function compileTrack( track, source, root, mirrored ) {

	const parsed = PropertyBinding.parseTrackName( track.name );
	const from = PropertyBinding.findNode( source, parsed.nodeName );
	let node = from;
	if ( from && root !== source ) node = from === source ? root : from.isBone ? findRigBone( root, from.name ) : root.getObjectByName( from.name );
	if ( ! node ) return [];
	const interpolant = track.createInterpolant();
	const first = track.times[ 0 ] ?? 0;
	const { objectName, propertyName, propertyIndex } = parsed;
	if ( objectName === undefined && propertyIndex === undefined && [ 'position', 'quaternion', 'scale' ].includes( propertyName ) ) {

		let sample = time => Array.from( interpolant.evaluate( time ) );
		if ( from.isBone && ( mirrored || root !== source ) ) {

			const bone = mirrored ? mirrorBone( root, node ) : node, flip = mirrored && boneMirror( node, bone, mirrored );
			const channel = propertyName === 'position' ? 'location' : propertyName;
			const read = sample;
			sample = time => {

				const offset = boneFromLocal( from, channel, read( time ) );
				return boneToLocal( bone, channel, flip ? flip( channel, offset ) : offset );

			};
			node = bone;

		}
		const target = transform( node, propertyName );
		return [ { id: targetId( target ), target, object: node.uuid, property: propertyName, fixed: true, sample, first: () => sample( first ) } ];

	}
	if ( objectName === undefined && propertyName === 'morphTargetInfluences' && node.morphTargetInfluences ) {

		const named = propertyIndex === undefined ? undefined : node.morphTargetDictionary?.[ propertyIndex ] ?? Number( propertyIndex );
		const indices = named === undefined ? Array.from( { length: Math.min( track.getValueSize(), node.morphTargetInfluences.length ) }, ( _, i ) => i ) : [ named ];
		return indices.map( ( index, at ) => {

			const target = { kind: 'morph', object: node.uuid, property: String( index ) };
			const sample = time => interpolant.evaluate( time )[ at ];
			return { id: targetId( target ), target, object: node.uuid, property: target.property, fixed: true, sample, first: () => sample( first ) };

		} );

	}
	// Anything else three.js can animate, such as material colors or single components.
	const size = track.getValueSize();
	const bind = () => {

		const binding = new PropertyBinding( root, track.name, parsed );
		const buffer = new Array( size );
		return {
			read: () => {

				binding.getValue( buffer, 0 );
				return buffer[ 0 ] === undefined ? undefined : buffer.slice();

			},
			write: value => binding.setValue( value, 0 )
		};

	};
	const sample = time => Array.from( interpolant.evaluate( time ) );
	return [ { id: JSON.stringify( [ 'track', root.uuid, track.name ] ), bind, object: node.uuid, property: propertyName, fixed: true, sample, first: () => sample( first ) } ];

}
