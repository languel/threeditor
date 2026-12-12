import * as THREE from 'three';
import { hasRestriction, isVisible } from '../../../engine/scene/ObjectRestrictions.js';

// Proportional editing, as in Blender: unselected elements within the
// proportional size follow the transform, weighted by a falloff curve of
// their distance to the nearest selected element.

export const proportionalFalloffs = [
	[ 'smooth', 'Smooth', 'falloffSmooth' ], [ 'sphere', 'Sphere', 'falloffSphere' ],
	[ 'root', 'Root', 'falloffRoot' ], [ 'inverseSquare', 'Inverse Square', 'falloffInverseSquare' ],
	[ 'sharp', 'Sharp', 'falloffSharp' ], [ 'linear', 'Linear', 'falloffLinear' ],
	[ 'constant', 'Constant', 'falloffConstant' ], [ 'random', 'Random', 'falloffRandom' ]
];

// t is 1 at a selected element and 0 at the edge of the proportional size.
export function falloff( kind, t, seed = 0 ) {

	t = THREE.MathUtils.clamp( t, 0, 1 );
	switch ( kind ) {

		case 'sphere': return Math.sqrt( 2 * t - t * t );
		case 'root': return Math.sqrt( t );
		case 'inverseSquare': return t * ( 2 - t );
		case 'sharp': return t * t;
		case 'linear': return t;
		case 'constant': return 1;
		case 'random': return t * random( seed );
		default: return t * t * ( 3 - 2 * t );

	}

}

function random( seed ) {

	const value = Math.sin( seed * 12.9898 + 78.233 ) * 43758.5453;
	return value - Math.floor( value );

}

export function proportionalSettings( config ) {

	if ( ! config.getKey( 'settings/proportional' ) ) return null;
	return {
		size: Math.max( 1e-4, Number( config.getKey( 'settings/proportionalSize' ) ) || 1 ),
		falloff: config.getKey( 'settings/proportionalFalloff' ) || 'smooth',
		connected: config.getKey( 'settings/proportionalConnected' ) === true,
		projected: config.getKey( 'settings/proportionalProjected' ) === true
	};

}

// Blender changes the size by this factor per wheel step or Page Up/Down.
export function resizeProportional( editor, grow ) {

	const config = editor.config;
	const size = Number( config.getKey( 'settings/proportionalSize' ) ) || 1;
	config.setKey( 'settings/proportionalSize', THREE.MathUtils.clamp( grow ? size * 1.1 : size / 1.1, 1e-3, 1e4 ) );
	editor.signals.transformSettingsChanged.dispatch( 'proportionalSize' );

}

// Distances from each unselected point to the nearest selected one. Connected
// distances follow edges; projected ones ignore depth along the view.
export function proportionalWeights( points, selected, settings, { adjacency, camera } = {} ) {

	const weights = new Map();
	if ( ! settings || ! selected.size ) return weights;
	const { size } = settings;
	const flatten = settings.projected && camera ? camera.getWorldDirection( new THREE.Vector3() ) : null;
	const measure = flatten ? ( a, b ) => {

		const delta = a.clone().sub( b );
		return delta.addScaledVector( flatten, - delta.dot( flatten ) ).length();

	} : ( a, b ) => a.distanceTo( b );
	const weigh = ( index, distance ) => {

		if ( distance < size ) weights.set( index, falloff( settings.falloff, 1 - distance / size, index + 1 ) );

	};
	if ( settings.connected && adjacency ) {

		// Dijkstra along edges, starting from every selected point.
		const distance = new Map( [ ...selected ].map( index => [ index, 0 ] ) );
		const queue = [ ...selected ];
		while ( queue.length ) {

			let best = 0;
			for ( let i = 1; i < queue.length; i ++ ) if ( distance.get( queue[ i ] ) < distance.get( queue[ best ] ) ) best = i;
			const index = queue.splice( best, 1 )[ 0 ];
			const base = distance.get( index );
			for ( const next of adjacency.get( index ) || [] ) {

				const value = base + measure( points[ index ], points[ next ] );
				if ( value >= size || value >= ( distance.get( next ) ?? Infinity ) ) continue;
				if ( ! distance.has( next ) ) queue.push( next );
				distance.set( next, value );

			}

		}
		for ( const [ index, value ] of distance ) if ( ! selected.has( index ) ) weigh( index, value );
		return weights;

	}
	const sources = [ ...selected ].map( index => points[ index ] );
	points.forEach( ( point, index ) => {

		if ( selected.has( index ) || ! point ) return;
		let nearest = Infinity;
		for ( const source of sources ) nearest = Math.min( nearest, measure( point, source ) );
		weigh( index, nearest );

	} );
	return weights;

}

// The transform `delta` (a world matrix applied about `pivot`) scaled down to
// `weight`: translation and scale interpolate linearly, rotation by slerp.
export function weightedMatrix( delta, pivot, weight, mode ) {

	if ( weight >= 1 ) return delta.clone();
	const moved = pivot.clone().applyMatrix4( delta );
	const linear = new THREE.Matrix4();
	const elements = delta.elements;
	if ( mode === 'rotate' ) {

		const quaternion = new THREE.Quaternion().setFromRotationMatrix( delta );
		linear.makeRotationFromQuaternion( new THREE.Quaternion().slerp( quaternion, weight ) );

	} else {

		linear.set(
			1 + ( elements[ 0 ] - 1 ) * weight, elements[ 4 ] * weight, elements[ 8 ] * weight, 0,
			elements[ 1 ] * weight, 1 + ( elements[ 5 ] - 1 ) * weight, elements[ 9 ] * weight, 0,
			elements[ 2 ] * weight, elements[ 6 ] * weight, 1 + ( elements[ 10 ] - 1 ) * weight, 0,
			0, 0, 0, 1 );

	}
	const offset = moved.sub( pivot ).multiplyScalar( weight ).add( pivot );
	return new THREE.Matrix4().makeTranslation( offset.x, offset.y, offset.z ).multiply( linear )
		.multiply( new THREE.Matrix4().makeTranslation( - pivot.x, - pivot.y, - pivot.z ) );

}

// Point adjacency for a modeling object: face loops, or the point sequence of
// a path or shape.
export function pointAdjacency( data ) {

	const adjacency = new Map();
	const link = ( a, b ) => {

		if ( a === b ) return;
		if ( ! adjacency.has( a ) ) adjacency.set( a, new Set() );
		if ( ! adjacency.has( b ) ) adjacency.set( b, new Set() );
		adjacency.get( a ).add( b );
		adjacency.get( b ).add( a );

	};
	if ( data.faces?.length ) {

		for ( const face of data.faces ) face.forEach( ( index, i ) => link( index, face[ ( i + 1 ) % face.length ] ) );

	} else {

		const count = data.points.length;
		for ( let i = 1; i < count; i ++ ) link( i - 1, i );
		if ( data.closed && count > 2 ) link( count - 1, 0 );

	}
	return adjacency;

}

// Groups of selected points joined by edges, for Individual Origins.
export function selectedIslands( selected, adjacency ) {

	const islands = [], seen = new Set();
	for ( const start of selected ) {

		if ( seen.has( start ) ) continue;
		const island = [], stack = [ start ];
		seen.add( start );
		while ( stack.length ) {

			const index = stack.pop();
			island.push( index );
			for ( const next of adjacency.get( index ) || [] ) {

				if ( selected.has( next ) && ! seen.has( next ) ) { seen.add( next ); stack.push( next ); }

			}

		}
		islands.push( island );

	}
	return islands;

}

// Object Mode: nearby unselected objects follow the transform of `reference`.
export class ProportionalObjects {

	constructor( editor ) {

		this.editor = editor;
		this.states = [];
		// First positions of every object moved this gesture, for undo.
		this.originals = new Map();

	}

	begin( selection, reference ) {

		const editor = this.editor, scene = editor.scene;
		this.states = [];
		this.reference = null;
		if ( ! editor.config.getKey( 'settings/proportional' ) ) return;
		scene.updateMatrixWorld( true );
		const selected = new Set( selection );
		const related = object => {

			for ( let current = object; current; current = current.parent ) if ( selected.has( current ) ) return true;
			return selection.some( item => { for ( let parent = item.parent; parent; parent = parent.parent ) if ( parent === object ) return true; return false; } );

		};
		this.reference = reference;
		this.start = reference.matrixWorld.clone();
		this.pivot = new THREE.Vector3().setFromMatrixPosition( reference.matrixWorld );
		this.sources = selection.map( object => object.getWorldPosition( new THREE.Vector3() ) );
		scene.traverse( object => {

			if ( object === scene || ! object.parent || related( object ) || object.userData.runtimeOnly || object.isCamera && object === editor.camera ||
				! isVisible( object ) || hasRestriction( object, 'locked' ) ) return;
			const state = { object, position: object.position.clone(), quaternion: object.quaternion.clone(), rotation: object.rotation.clone(),
				scale: object.scale.clone(), world: object.matrixWorld.clone(), point: object.getWorldPosition( new THREE.Vector3() ) };
			this.states.push( state );
			if ( ! this.originals.has( object ) ) this.originals.set( object, state );

		} );

	}

	update( mode, camera ) {

		if ( ! this.reference ) return;
		const settings = proportionalSettings( this.editor.config );
		this.reference.updateWorldMatrix( true, false );
		const delta = new THREE.Matrix4().multiplyMatrices( this.reference.matrixWorld, this.start.clone().invert() );
		const points = [ ...this.sources, ...this.states.map( state => state.point ) ];
		const selected = new Set( this.sources.map( ( _, index ) => index ) );
		const weights = proportionalWeights( points, selected, settings, { camera } );
		const moved = new Set();
		for ( const [ index, state ] of this.states.entries() ) {

			const object = state.object;
			let weight = weights.get( index + this.sources.length ) || 0;
			// A child of a moved object already follows its parent.
			for ( let parent = object.parent; parent; parent = parent.parent ) if ( moved.has( parent ) ) weight = 0;
			if ( weight > 0 ) moved.add( object );
			const world = weight > 0 ? weightedMatrix( delta, this.pivot, weight, mode ).multiply( state.world ) : state.world;
			const local = object.parent ? new THREE.Matrix4().copy( object.parent.matrixWorld ).invert().multiply( world ) : world.clone();
			if ( weight > 0 ) local.decompose( object.position, object.quaternion, object.scale );
			else { object.position.copy( state.position ); object.quaternion.copy( state.quaternion ); object.scale.copy( state.scale ); }
			object.updateMatrixWorld( true );

		}

	}

	// Commands that keep the moved objects, or restores them when cancelled.
	finish( accept, commandFor ) {

		const commands = [];
		for ( const [ object, state ] of this.originals ) {

			for ( const key of [ 'position', 'rotation', 'scale' ] ) {

				if ( object[ key ].equals( state[ key ] ) ) continue;
				if ( accept ) commands.push( commandFor( key, object, object[ key ].clone(), state[ key ] ) );
				else object[ key ].copy( state[ key ] );

			}
			if ( ! accept ) { object.quaternion.setFromEuler( object.rotation ); object.updateMatrixWorld( true ); this.editor.signals.objectChanged.dispatch( object ); }

		}
		this.end();
		return commands;

	}

	end() {

		this.states = [];
		this.reference = null;
		this.originals = new Map();

	}

}

// The dashed circle that shows the proportional size around the pivot.
export function createProportionalCircle( viewport ) {

	const circle = document.createElement( 'span' );
	circle.className = 'proportional-circle';
	circle.setAttribute( 'aria-hidden', 'true' );
	circle.hidden = true;
	viewport.append( circle );
	return circle;

}

export function showProportionalCircle( circle, editor, frame, center ) {

	const settings = proportionalSettings( editor.config );
	circle.hidden = ! ( settings && frame && center );
	if ( circle.hidden ) return;
	const camera = frame.camera;
	const rect = editor.viewLayout.clientRect( frame );
	const host = circle.parentElement.getBoundingClientRect();
	const right = new THREE.Vector3().setFromMatrixColumn( camera.matrixWorld, 0 ).normalize();
	const a = center.clone().project( camera );
	const b = center.clone().addScaledVector( right, settings.size ).project( camera );
	if ( a.z > 1 || a.z < - 1 ) { circle.hidden = true; return; }
	const radius = Math.hypot( ( b.x - a.x ) * rect.width / 2, ( b.y - a.y ) * rect.height / 2 );
	circle.style.left = ( rect.left - host.left + ( a.x + 1 ) * rect.width / 2 ) + 'px';
	circle.style.top = ( rect.top - host.top + ( 1 - a.y ) * rect.height / 2 ) + 'px';
	circle.style.width = circle.style.height = ( 2 * radius ) + 'px';

}
