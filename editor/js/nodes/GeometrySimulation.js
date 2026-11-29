import { evaluateModifierStack } from '../modeling/ModifierEvaluation.js?v=planar-compositor';
import { hasRestriction } from '../ObjectRestrictions.js';
import { GEOMETRY_MODIFIER, hasSceneGeometry, hasSimulation, planGeometryGraph } from './GeometryNodes.js?v=planar-compositor';
import { simulatedGeometry } from './SceneGeometryNodes.js?v=planar-compositor';
import { withArmaturePose } from '../rigging/ArmaturePose.js?v=stretch-to';

export const SIMULATION_RATE = 60;

function disposeState( state ) {

	for ( const { geometry } of state.values() ) geometry.dispose();
	state.clear();

}

export class GeometrySimulation {

	constructor( THREE, scene, onError = ( error, object ) => console.warn( 'Geometry Nodes on ' + ( object.name || object.uuid ), error ) ) {

		this.THREE = THREE;
		this.scene = scene;
		this.onError = onError;
		this.entries = [];
		this.frame = 0;
		const loader = new THREE.ObjectLoader();
		scene.traverse( object => {

			const { modifiers, modifierBase } = object.userData;
			if ( ! object.isMesh || ! Array.isArray( modifiers ) || ! modifierBase ) return;
			try {

				const plans = new Map();
				for ( const modifier of modifiers ) {

					if ( modifier.type !== GEOMETRY_MODIFIER || ! modifier.enabled ) continue;
					const graph = modifier.params.graph;
					plans.set( graph, planGeometryGraph( graph ) );

				}
				if ( ! [ ...plans.values() ].some( hasSimulation ) ) return;
				const source = loader.parseGeometries( [ modifierBase ] )[ modifierBase.uuid ];
				if ( ! source ) throw new Error( 'The saved source mesh could not be loaded.' );
				const usesScene = [ ...plans.values() ].some( hasSceneGeometry );
				this.entries.push( { object, source, original: object.geometry, modifiers, plans, usesScene, state: new Map() } );

			} catch ( error ) {

				this.onError( error, object );

			}

		} );

	}

	// Frame zero is the authored state. Seeking backwards restores it and
	// replays fixed steps. Real-time playback can bound the work per render.
	advanceTo( seconds, maxSteps = Infinity ) {

		if ( ! this.entries.length || ! Number.isFinite( seconds ) ) return;
		const target = Math.max( 0, Math.floor( seconds * SIMULATION_RATE + 1e-7 ) );
		if ( target < this.frame ) this.reset();
		const last = Math.min( target, this.frame + maxSteps );
		while ( this.frame < last ) {

			this.frame ++;
			for ( const entry of this.entries ) {

				if ( entry.failed || hasRestriction( entry.object, 'disabled' ) ) continue;
				const next = new Map();
				try {

					const evaluate = () => evaluateModifierStack( this.THREE, entry.source, entry.modifiers, true, {
						plans: entry.plans, previous: entry.state, next,
						delta: 1 / SIMULATION_RATE, time: this.frame / SIMULATION_RATE, frame: this.frame
					}, { scene: this.scene, host: entry.object } );
					const geometry = entry.usesScene ? withArmaturePose( this.THREE, this.scene, evaluate ) : evaluate();
					entry.output?.dispose();
					disposeState( entry.state );
					entry.state = next;
					entry.object.geometry = entry.output = geometry;
					if ( entry.usesScene ) simulatedGeometry.add( entry.object );

				} catch ( error ) {

					disposeState( next );
					entry.failed = true;
					this.onError( error, entry.object );

				}

			}

		}

	}

	reset() {

		this.frame = 0;
		for ( const entry of this.entries ) {

			if ( entry.object.geometry === entry.output ) entry.object.geometry = entry.original;
			entry.output?.dispose();
			entry.output = undefined;
			simulatedGeometry.delete( entry.object );
			entry.failed = false;
			disposeState( entry.state );

		}

	}

	dispose() {

		this.reset();
		for ( const entry of this.entries ) entry.source.dispose();
		this.entries.length = 0;

	}

}
