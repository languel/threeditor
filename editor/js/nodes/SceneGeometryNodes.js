import { hasRestriction } from '../ObjectRestrictions.js';
import { evaluateModifierStack } from '../modeling/ModifierEvaluation.js?v=armature-curves';
import { GEOMETRY_MODIFIER, hasSceneGeometry, planGeometryGraph } from './GeometryNodes.js?v=armature-curves';
import { sampleArmatureCurves } from './ArmatureCurves.js?v=armature-curves';

const stacks = new WeakMap();
const scenes = new WeakMap();
const activeScenes = new WeakSet();
export const simulatedGeometry = new WeakSet();

function scenePlans( stack ) {

	if ( ! Array.isArray( stack ) ) return;
	if ( stacks.has( stack ) ) return stacks.get( stack );
	let plans;
	try {

		const candidates = new Map();
		for ( const modifier of stack ) if ( modifier.enabled && modifier.type === GEOMETRY_MODIFIER ) {

			candidates.set( modifier.params.graph, planGeometryGraph( modifier.params.graph ) );

		}
		if ( [ ...candidates.values() ].some( hasSceneGeometry ) ) plans = candidates;

	} catch { /* Authoring and simulation already report invalid graphs. */ }
	stacks.set( stack, plans );
	return plans;

}

export function hasSceneGeometryStack( stack ) {

	return !! scenePlans( stack );

}

function dispose( record ) {

	record.source?.dispose();
	record.geometry?.dispose();

}

export function releaseSceneGeometry( scene ) {

	for ( const record of scenes.get( scene )?.values() ?? [] ) dispose( record );
	scenes.delete( scene );

}

function evaluate( THREE, scene, host, record, plans ) {

	const generated = new Map();
	function sample( key, inputs ) {

		if ( ! generated.has( key ) ) {

			const paths = sampleArmatureCurves( THREE, scene, host, inputs );
			generated.set( key, { inputs, paths, signature: JSON.stringify( paths ) } );

		}
		return generated.get( key );

	}
	if ( record.reads && [ ...record.reads ].every( ( [ key, read ] ) => sample( key, read.inputs ).signature === read.signature ) ) return;
	const reads = new Map();
	const context = {
		scene, host, plans, sampleCurves: inputs => {

			const key = JSON.stringify( inputs );
			const { paths, signature } = sample( key, inputs );
			reads.set( key, { inputs, signature } );
			return paths;

		}
	};
	try {

		const geometry = evaluateModifierStack( THREE, record.source, record.stack, true, undefined, context );
		record.geometry?.dispose();
		record.geometry = geometry;

	} catch ( error ) {

		record.geometry?.dispose();
		record.geometry = undefined;
		console.warn( 'Geometry Nodes on ' + ( host.name || host.uuid ), error );

	}
	record.reads = reads;

}

// Scene-driven modifier buffers only replace the authored snapshot in the draw
// or ray-query scope. Undo, export, and modeling keep using the saved buffers.
export function withSceneGeometry( THREE, scene, draw, skip ) {

	if ( activeScenes.has( scene ) ) return draw();
	activeScenes.add( scene );
	let records = scenes.get( scene );
	const changes = [], seen = new Set();
	function visit( object ) {

		if ( ! object.isMesh || object === skip || simulatedGeometry.has( object ) ) return;
		const { modifiers: stack, modifierBase: base } = object.userData;
		const plans = base && scenePlans( stack );
		if ( ! plans || hasRestriction( object, 'disabled' ) ) return;
		seen.add( object );
		if ( ! records ) scenes.set( scene, records = new Map() );
		let record = records.get( object );
		if ( record?.base !== base || record.stack !== stack ) {

			if ( record ) dispose( record );
			record = { stack, base };
			records.set( object, record );
			try {

				const source = new THREE.ObjectLoader().parseGeometries( [ base ] )[ base.uuid ];
				if ( ! source ) throw new Error( 'The saved source mesh could not be loaded.' );
				record.source = source;

			} catch ( error ) {

				console.warn( 'Geometry Nodes on ' + ( object.name || object.uuid ), error );

			}

		}
		if ( ! record.source ) return;
		evaluate( THREE, scene, object, record, plans );
		if ( record.geometry ) {

			changes.push( [ object, object.geometry ] );
			object.geometry = record.geometry;

		}

	}
	try {

		return draw( visit );

	} finally {

		for ( const [ object, geometry ] of changes ) object.geometry = geometry;
		for ( const [ object, record ] of records ?? [] ) if ( ! seen.has( object ) ) {

			dispose( record );
			records.delete( object );

		}
		activeScenes.delete( scene );

	}

}
