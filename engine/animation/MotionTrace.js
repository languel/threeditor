import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { timelineData } from './TimelineData.js';
import { blendStrip } from './StripBlend.js';
import { topBones } from './StripMove.js';

const euler = new Euler(), identity = new Matrix4(), scratch = new Matrix4();
const transforms = [ 'position', 'quaternion', 'rotation', 'scale' ];

// Where a bone ends, in its own space. Bones without a known length end at
// their first child, and the last bone of a chain is a point.
export function boneTail( bone ) {

	const length = bone.userData.armatureBone?.length;
	if ( length ) return new Vector3( 0, length, 0 );
	return bone.children.find( child => child.isBone )?.position ?? new Vector3();

}

// The highest bone whose place the timeline changes, often the hips, or else
// the top bone. Of a rig without bones, or one that moves itself, the rig.
export function travelingBone( root, moves ) {

	const tops = topBones( root );
	if ( moves( root ) || ! tops.length ) return root;
	for ( let level = tops; level.length; level = level.flatMap( bone => bone.children.filter( child => child.isBone ) ) ) {

		const found = level.find( moves );
		if ( found ) return found;

	}
	return tops[ 0 ];

}

// Reads where objects and bones are at any time on the timeline, without
// posing the scene. It follows strips, blending and floor placement. Drivers,
// constraints, IK and physics are not part of the result.
export class MotionTrace {

	// runtime is the TimelineRuntime that plays the scene, and read returns the timeline to follow.
	constructor( runtime, read = () => timelineData( runtime.context.scene ) ) {

		this.runtime = runtime;
		this.read = read;
		this.owners = new Map(); // channel id -> the object it moves
		this.frames = new Map(); // frame -> node uuid -> world matrix

	}

	// Forget what was read, after the scene changes. An edit to the timeline does this by itself.
	clear() {

		this.frames.clear();
		this.travelers = undefined;

	}

	sync() {

		const doc = this.read();
		if ( doc !== this.doc ) this.clear();
		return this.doc = doc;

	}

	// World matrices of nodes at a frame, in order. The matrices are kept: do not change them.
	at( nodes, frame ) {

		const doc = this.sync();
		let known = this.frames.get( frame );
		if ( ! known ) this.frames.set( frame, known = new Map() );
		if ( nodes.some( node => ! known.has( node.uuid ) ) ) {

			const needed = new Map(); // the nodes and everything above them
			for ( const node of nodes ) for ( let object = node; object && ! needed.has( object.uuid ); object = object.parent ) needed.set( object.uuid, object );
			const local = this.locals( doc, frame / doc.fps, needed );
			const world = object => {

				if ( ! object ) return identity;
				let matrix = known.get( object.uuid );
				if ( ! matrix ) known.set( object.uuid, matrix = new Matrix4().multiplyMatrices( world( object.parent ), local( object ) ) );
				return matrix;

			};
			for ( const node of nodes ) world( node );

		}
		return nodes.map( node => known.get( node.uuid ) );

	}

	locals( doc, time, needed ) {

		const animated = new Map(); // node uuid -> property -> value
		const read = ( id, target, property, samples ) => {

			const object = needed.get( target.object ), whole = Number.isInteger( target.component ) ? undefined : object[ property ].toArray().slice( 0, property === 'quaternion' ? 4 : 3 );
			const base = this.runtime.bound.get( id )?.base ?? whole ?? object[ property ].getComponent?.( target.component ) ?? object[ property ].toArray()[ target.component ];
			const value = samples.reduce( ( lower, sample ) => blendStrip( lower, sample, property ), base );
			const own = animated.get( target.object ) ?? {};
			if ( whole ) own[ property ] = value;
			else ( own[ property ] ??= object[ property ].toArray().slice( 0, 3 ) )[ target.component ] = value;
			animated.set( target.object, own );

		};
		const seen = new Set(), owners = this.owners;
		const other = { has: id => {

			if ( ! owners.has( id ) ) {

				const [ kind, object ] = JSON.parse( id );
				owners.set( id, kind === 'object' && object );

			}
			return owners.get( id ) && ! needed.has( owners.get( id ) );

		} };
		for ( const [ id, { target, samples } ] of this.runtime.collect( doc, time, other ) ) {

			if ( target?.kind !== 'object' || ! transforms.includes( target.property ) || ! needed.has( target.object ) ) continue;
			seen.add( id );
			read( id, target, target.property, samples );

		}
		// What another strip holds at the playhead goes back to its base value here.
		for ( const [ id, { target } ] of this.runtime.bound ) {

			if ( ! seen.has( id ) && target?.kind === 'object' && transforms.includes( target.property ) && needed.has( target.object ) ) read( id, target, target.property, [] );

		}
		return object => {

			const own = animated.get( object.uuid );
			if ( ! own ) return object.matrixAutoUpdate ? scratch.compose( object.position, object.quaternion, object.scale ) : object.matrix;
			const position = own.position ? new Vector3( ...own.position ) : object.position, scale = own.scale ? new Vector3( ...own.scale ) : object.scale;
			const turn = own.quaternion ? new Quaternion( ...own.quaternion ) : own.rotation ? new Quaternion().setFromEuler( euler.set( ...own.rotation, object.rotation.order ) ) : object.quaternion;
			return scratch.compose( position, turn, scale );

		};

	}

	// The part of a figure that carries it across the floor.
	traveler( root ) {

		const doc = this.sync();
		if ( ! this.travelers ) {

			this.travelers = new Map();
			this.moving = new Set();
			for ( const clip of doc.clips ) {

				if ( clip.mute ) continue;
				for ( const { target } of this.runtime.collect( { ...doc, tracks: undefined, clips: [ { ...clip, influence: 1, fadeIn: 0, fadeOut: 0, move: undefined } ] }, clip.start ).values() ) {

					if ( target?.kind === 'object' && target.property === 'position' ) this.moving.add( target.object );

				}

			}

		}
		if ( ! this.travelers.has( root.uuid ) ) this.travelers.set( root.uuid, travelingBone( root, node => this.moving.has( node.uuid ) ) );
		return this.travelers.get( root.uuid );

	}

	// World positions of one node from one frame to another, as [ x, y, z, x, y, z, … ].
	path( node, from, to, step = 1 ) {

		const points = [];
		for ( let frame = from; frame <= to; frame += step ) points.push( ...this.at( [ node ], frame )[ 0 ].elements.slice( 12, 15 ) );
		return points;

	}

}
