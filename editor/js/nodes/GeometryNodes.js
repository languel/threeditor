import { addNode, connectNodes, createGraph, dataflowOrder, evaluateDataflow, planDataflow, validateSocketValue } from './NodeGraph.js?v=planar-compositor';
import { numberInput, VALUE_NODES, VALUE_OPERATIONS } from './ValueNodes.js';
import { joinGeometry } from './GeometryOperations.js';
import { attributeInput, FIELD_NODES, FIELD_OPERATIONS, fieldInput, forEachVertex, sampleField, validAttributeName } from './GeometryFields.js';
import { createProximity } from './GeometryProximity.js';
import { distributeOnFaces, realizeInstances, verticesToPoints } from './GeometryScatter.js';
import { CURVE_NODES, curveOperations, spline } from './GeometryCurves.js?v=armature-curves';
import { expandNodeGroups, nodeGroupsDomain } from './NodeGroups.js?v=planar-compositor';
import { sampleArmatureCurves } from './ArmatureCurves.js?v=armature-deform';
import { deformGeometryWithRig, sampleDeformRig } from './ArmatureDeformNode.js?v=editor-baseline';
import { movieLandmarkInputs, movieLandmarkOutputs, movieTrackInputs, movieTrackOutputs, readMovieLandmark, readMovieTrack } from './MovieTrackNodes.js?v=movie-landmarks';

export const GEOMETRY_MODIFIER = 'GEOMETRY_NODES';
const sourceType = 'geometry.input';
const outputType = 'geometry.output';
const repeatType = 'geometry.repeat';
const repeatInput = 'geometry.repeat.input';
const repeatOutput = 'geometry.repeat.output';
const simulationType = 'geometry.simulation';
const simulationInput = 'geometry.simulation.input';
const simulationOutput = 'geometry.simulation.output';
const armatureCurves = 'geometry.armatureCurves';
const movieTrack = 'geometry.movieTrack';
const movieLandmark = 'geometry.movieLandmark';
export const ARMATURE_DEFORM_NODE = 'geometry.armatureDeform';
const geometry = { geometry: { label: 'Geometry', type: 'geometry' } };
const size = label => numberInput( label, 1, .0001, 1e6 );
const numberOutput = label => ( { label, type: 'number' } );
const stateOutputs = { ...geometry, value: numberOutput( 'Value' ) };
const stateInputs = { ...geometry, value: numberInput( 'Value' ) };
const axes = [ 'x', 'y', 'z' ];
const fieldVector = Object.fromEntries( axes.map( axis => [ axis, { label: axis.toUpperCase(), type: 'field' } ] ) );
const points = { points: { label: 'Points', type: 'points' } };
const instances = { instances: { label: 'Instances', type: 'instances' } };
const flag = ( label, value ) => ( { label, type: 'boolean', default: value } );

const geometryNodes = [
	[ 'geometry.host', { label: 'Host Geometry', category: 'Inputs', outputs: geometry } ],
	[ 'geometry.box', {
		label: 'Box', category: 'Primitives', outputs: geometry,
		inputs: { width: size( 'Width' ), height: size( 'Height' ), depth: size( 'Depth' ) }
	} ],
	[ 'geometry.sphere', {
		label: 'Sphere', category: 'Primitives', outputs: geometry,
		inputs: { radius: size( 'Radius' ), segments: numberInput( 'Segments', 24, 3, 128 ), rings: numberInput( 'Rings', 16, 2, 128 ) }
	} ],
	[ 'geometry.grid', {
		label: 'Grid', category: 'Primitives', outputs: geometry,
		inputs: { width: size( 'Width' ), depth: size( 'Depth' ), xSegments: numberInput( 'X Segments', 10, 1, 256 ), zSegments: numberInput( 'Z Segments', 10, 1, 256 ) }
	} ],
	[ 'geometry.cylinder', {
		label: 'Cylinder', category: 'Primitives', outputs: geometry,
		inputs: { bottom: size( 'Bottom Radius' ), top: numberInput( 'Top Radius', 1, 0, 1e6 ), height: size( 'Height' ), segments: numberInput( 'Segments', 24, 3, 256 ) }
	} ],
	[ 'geometry.cone', {
		label: 'Cone', category: 'Primitives', outputs: geometry,
		inputs: { radius: size( 'Radius' ), height: size( 'Height' ), segments: numberInput( 'Segments', 24, 3, 256 ) }
	} ],
	[ 'geometry.torus', {
		label: 'Torus', category: 'Primitives', outputs: geometry,
		inputs: { radius: size( 'Radius' ), tube: numberInput( 'Tube', .25, .0001, 1e6 ), segments: numberInput( 'Segments', 48, 3, 256 ), sides: numberInput( 'Sides', 16, 3, 128 ) }
	} ],
	[ 'geometry.icoSphere', {
		label: 'Icosphere', category: 'Primitives', outputs: geometry,
		inputs: { radius: size( 'Radius' ), detail: numberInput( 'Detail', 1, 0, 16 ) }
	} ],
	[ 'geometry.disk', {
		label: 'Disk', category: 'Primitives', outputs: geometry,
		inputs: { radius: size( 'Radius' ), segments: numberInput( 'Segments', 32, 3, 256 ) }
	} ],
	[ 'geometry.proximity', {
		label: 'Geometry Proximity', category: 'Sampling', keywords: 'closest nearest distance',
		inputs: { target: { label: 'Target', type: 'geometry' }, mode: { label: 'Target Element', type: 'string', default: 'Faces', options: [ 'Faces', 'Edges', 'Points' ] } },
		outputs: { distance: { label: 'Distance', type: 'field' }, ...fieldVector }
	} ],
	[ 'geometry.meshPoints', {
		label: 'Mesh to Points', category: 'Instances', inputs: { ...geometry, merge: flag( 'Merge Coincident', true ), selection: fieldInput( 'Selection', 1 ) }, outputs: points
	} ],
	[ 'geometry.distribute', {
		label: 'Distribute Points on Faces', category: 'Instances', keywords: 'scatter',
		inputs: { ...geometry, count: numberInput( 'Count', 60, 0, 20000 ), seed: numberInput( 'Seed', 0, 0, 0xffffffff ) }, outputs: points
	} ],
	[ 'geometry.onPoints', {
		label: 'Instance on Points', category: 'Instances', inputs: {
			...points, mesh: { label: 'Instance', type: 'geometry' }, align: flag( 'Align to Normal', true ),
			scale: fieldInput( 'Scale', 1 ), rotation: fieldInput( 'Rotation (°)' ), selection: fieldInput( 'Selection', 1 )
		}, outputs: instances
	} ],
	[ 'geometry.realize', { label: 'Realize Instances', category: 'Instances', inputs: instances, outputs: geometry } ],
	[ 'geometry.bounds', {
		label: 'Mesh Bounds', category: 'Sampling', keywords: 'bounding box',
		inputs: geometry, outputs: Object.fromEntries( [ 'Min', 'Max', 'Size' ].map( label => [ label.toLowerCase(), { label, type: 'vec3' } ] ) )
	} ],
	[ 'geometry.join', {
		label: 'Join Geometry', category: 'Geometry', outputs: geometry,
		inputs: { a: { label: 'A', type: 'geometry' }, b: { label: 'B', type: 'geometry' } }
	} ],
	[ 'geometry.materialIndex', {
		label: 'Set Material Index', category: 'Geometry', outputs: geometry,
		inputs: { ...geometry, index: numberInput( 'Material Index', 0, 0, 65535 ) }
	} ],
	[ 'geometry.setPosition', {
		label: 'Set Position', category: 'Geometry', outputs: geometry,
		inputs: { ...geometry, selection: fieldInput( 'Selection', 1 ), x: fieldInput( 'Offset X' ), y: fieldInput( 'Offset Y' ), z: fieldInput( 'Offset Z' ) }
	} ],
	[ 'geometry.storeAttribute', {
		label: 'Store Named Attribute', category: 'Geometry', outputs: geometry,
		inputs: { ...geometry, ...attributeInput, value: fieldInput( 'Value' ) }
	} ],
	[ 'geometry.transform', {
		label: 'Transform Geometry', category: 'Geometry', outputs: geometry,
		inputs: {
			...geometry, x: numberInput( 'Translate X' ), y: numberInput( 'Translate Y' ), z: numberInput( 'Translate Z' ),
			rotationX: numberInput( 'Rotate X (°)' ), rotationY: numberInput( 'Rotate Y (°)' ), rotationZ: numberInput( 'Rotate Z (°)' ),
			scale: size( 'Scale' )
		}
	} ],
	[ repeatType, {
		label: 'Repeat', category: 'Zones', inputs: { ...stateInputs, count: numberInput( 'Iterations', 5, 0, 128 ) }, outputs: stateOutputs,
		bodyDomain: () => REPEAT_BODY_DOMAIN
	} ],
	[ armatureCurves, {
		label: 'Armature Curves', category: 'Rigging',
		inputs: {
			source: { type: 'object', label: 'Armature or Bone', default: '', emptyLabel: 'Host Armature' },
			name: { type: 'string', label: 'Bone Name or UUID', default: '' },
			collection: { type: 'string', label: 'Bone Collection', default: '' },
			rest: flag( 'Rest Pose', false )
		},
		outputs: { curve: { label: 'Curve', type: 'curve' } }
	} ],
	[ ARMATURE_DEFORM_NODE, {
		label: 'Armature Deform', category: 'Rigging', outputs: geometry,
		inputs: {
			...geometry, source: { type: 'object', label: 'Armature', default: '', emptyLabel: 'Host Armature' },
			weights: { type: 'string', label: 'Weights', default: 'Automatic', options: [ 'Automatic', 'Bone Envelopes' ] },
			influences: numberInput( 'Max Influences', 4, 1, 4 ),
			strength: fieldInput( 'Influence', 1 )
		}
	} ],
	[ movieLandmark, { label: 'Movie Landmark', category: 'Input', inputs: movieLandmarkInputs, outputs: movieLandmarkOutputs } ],
	[ movieTrack, { label: 'Movie Track', category: 'Input', outputs: movieTrackOutputs,
		inputs: { ...movieTrackInputs, time: numberInput( 'Sequence Time (s)', 0, 0, 86400 ) }
	} ],
	...VALUE_NODES,
	...FIELD_NODES,
	...CURVE_NODES
];

const REPEAT_BODY_DOMAIN = {
	id: 'geometry.repeat-body',
	label: 'Repeat body',
	sink: repeatOutput,
	validateLinks: dataflowOrder,
	createStarter: () => createStarter( REPEAT_BODY_DOMAIN, repeatInput, repeatOutput, Object.keys( stateInputs ) ),
	nodes: new Map( [
		[ repeatInput, { label: 'Repeat Input', fixed: true, outputs: { ...stateOutputs, iteration: numberOutput( 'Iteration' ) } } ],
		[ repeatOutput, { label: 'Repeat Output', fixed: true, inputs: stateInputs } ],
		...geometryNodes
	] )
};

const SIMULATION_BODY_DOMAIN = {
	id: 'geometry.simulation-body',
	label: 'Simulation body',
	sink: simulationOutput,
	validateLinks: dataflowOrder,
	createStarter: () => createStarter( SIMULATION_BODY_DOMAIN, simulationInput, simulationOutput, Object.keys( stateInputs ) ),
	nodes: new Map( [
		[ simulationInput, {
			label: 'Simulation Input', fixed: true,
			outputs: { ...stateOutputs, delta: numberOutput( 'Delta Seconds' ), time: numberOutput( 'Elapsed Seconds' ), frame: numberOutput( 'Step' ) }
		} ],
		[ simulationOutput, { label: 'Simulation Output', fixed: true, inputs: stateInputs } ],
		...geometryNodes
	] )
};

export const GEOMETRY_DOMAIN = {
	id: 'geometry',
	label: 'Geometry Nodes',
	sink: outputType,
	validateLinks: dataflowOrder,
	nodes: new Map( [
		[ sourceType, { label: 'Mesh Input', fixed: true, outputs: geometry } ],
		[ outputType, { label: 'Mesh Output', fixed: true, inputs: geometry } ],
		...geometryNodes,
		[ simulationType, {
			label: 'Simulation', category: 'Zones', inputs: stateInputs, outputs: stateOutputs,
			bodyDomain: () => SIMULATION_BODY_DOMAIN
		} ]
	] )
};

function createStarter( domain, inputType, outputType, sockets ) {

	const graph = createGraph( domain );
	const input = addNode( graph, inputType, 24, 32 );
	const output = addNode( graph, outputType, 268, 32 );
	for ( const socket of sockets ) connectNodes( graph, domain, { node: input.id, socket }, { node: output.id, socket } );
	return graph;

}

export function createGeometryGraph( blank = false ) {

	if ( blank ) {

		const graph = createGraph( GEOMETRY_DOMAIN );
		addNode( graph, outputType, 300, 60 );
		return graph;

	}
	return createStarter( GEOMETRY_DOMAIN, sourceType, outputType, [ 'geometry' ] );

}

export function planGeometryGraph( graph, domain = GEOMETRY_DOMAIN, depth = 0 ) {

	if ( depth === 0 ) graph = expandNodeGroups( graph, domain );
	if ( depth > 24 ) throw new Error( 'Geometry Nodes supports up to 24 nested zones.' );
	const sinks = Array.isArray( graph?.nodes ) ? graph.nodes.filter( node => node?.type === domain.sink ) : [];
	if ( sinks.length !== 1 ) throw new Error( domain.label + ' needs one ' + domain.nodes.get( domain.sink ).label + '.' );
	const plan = planDataflow( graph, domain, sinks[ 0 ].id );
	for ( const step of plan.steps || [] ) {

		const body = domain.nodes.get( step.node.type ).bodyDomain?.();
		if ( ! body ) continue;
		step.body = planGeometryGraph( step.node.body, body, depth + 1 );
		if ( step.body.missing ) return step.body;

	}
	return plan;

}

export function hasSimulation( plan ) {

	return !! plan.steps?.some( ( { node } ) => node.type === simulationType );

}

export function hasSceneGeometry( plan ) {

	return !! plan.steps?.some( ( { node, body } ) =>
		node.type === armatureCurves || node.type === ARMATURE_DEFORM_NODE || node.type === movieTrack || node.type === movieLandmark || body && hasSceneGeometry( body ) );

}

export function remapGeometryObjects( graph, remap ) {

	if ( ! Array.isArray( graph?.nodes ) ) return;
	function remapScope( scope, domain ) {

		for ( const node of scope.nodes ) {

			const definition = domain.nodes.get( node.type );
			for ( const [ key, socket ] of Object.entries( definition?.inputs ?? {} ) ) {

				if ( socket.type === 'object' && node.values?.[ key ] ) node.values[ key ] = remap( node.values[ key ] );

			}
			if ( node.type === armatureCurves && node.values?.name ) node.values.name = remap( node.values.name );
			if ( node.body && definition?.bodyDomain ) remapScope( node.body, definition.bodyDomain() );

		}

	}
	const domain = nodeGroupsDomain( GEOMETRY_DOMAIN, graph.groups );
	remapScope( graph, domain );
	for ( const group of graph.groups ?? [] ) {

		for ( const socket of Object.values( group.inputs ?? {} ) ) if ( socket.type === 'object' && socket.default ) socket.default = remap( socket.default );
		remapScope( group.body, domain );

	}

}

function sampleGeometryMovieTrack( _THREE, scene, _host, inputs ) {

	const value = readMovieTrack( scene, inputs, 0 );
	return { value, signature: JSON.stringify( value ) };

}

function sampleGeometryMovieLandmark( _THREE, scene, host, inputs ) {

	const value = readMovieLandmark( scene, inputs, host );
	return { value, signature: JSON.stringify( value ) };

}

function readArmatureCurves( THREE, scene, host, inputs ) {

	const value = sampleArmatureCurves( THREE, scene, host, inputs );
	return { value, signature: JSON.stringify( value ) };

}

// A node owns new buffers and borrows its inputs. Transfer the final buffer to
// the caller and release the other buffers even when an operation fails.
export function evaluateGeometryGraph( THREE, graph, source, simulation, stage = 0, context ) {

	const plan = simulation?.plans.get( graph ) ?? context?.plans?.get( graph ) ?? planGeometryGraph( graph );
	const buffers = new Set();
	let result = source;
	let vertices = 0;
	let evaluations = 0;
	const readScene = ( kind, inputs, read ) => context?.readScene ? context.readScene( kind, inputs, read ) :
		read( THREE, context?.scene, context?.host, inputs ).value;
	function checkVertices( count ) {

		if ( vertices + count > 4e6 ) throw new Error( 'Geometry Nodes exceeds its evaluation budget of four million vertices.' );

	}
	function reserve( count ) {

		checkVertices( count );
		vertices += count;

	}
	function own( buffer ) {

		buffers.add( buffer );
		reserve( buffer.attributes.position.count );
		return buffer;

	}
	function copy( source ) {

		checkVertices( source.attributes.position.count );
		const output = own( new THREE.BufferGeometry().copy( source ) );
		output.userData = structuredClone( source.userData );
		return output;

	}
	function primitive( buffer ) {

		try {

			// Store evaluated attributes so project JSON also retains the groups.
			const output = copy( buffer );
			output.clearGroups();
			output.addGroup( 0, output.index?.count ?? output.attributes.position.count, 0 );
			return { geometry: output };

		} finally {

			buffer.dispose();

		}

	}
	const operations = new Map( [
		...VALUE_OPERATIONS,
		...FIELD_OPERATIONS,
		...curveOperations( THREE, own, checkVertices, reserve ),
		[ sourceType, () => ( { geometry: source } ) ],
		[ 'geometry.host', () => ( { geometry: source } ) ],
		[ 'geometry.box', ( { width, height, depth } ) => primitive( new THREE.BoxGeometry( width, height, depth ) ) ],
		[ 'geometry.sphere', ( { radius, segments, rings } ) => primitive( new THREE.SphereGeometry( radius, Math.round( segments ), Math.round( rings ) ) ) ],
		[ 'geometry.grid', ( { width, depth, xSegments, zSegments } ) =>
			primitive( new THREE.PlaneGeometry( width, depth, Math.round( xSegments ), Math.round( zSegments ) ).rotateX( - Math.PI / 2 ) ) ],
		[ 'geometry.cylinder', ( { bottom, top, height, segments } ) =>
			primitive( new THREE.CylinderGeometry( top, bottom, height, Math.round( segments ) ) ) ],
		[ 'geometry.cone', ( { radius, height, segments } ) => primitive( new THREE.ConeGeometry( radius, height, Math.round( segments ) ) ) ],
		[ 'geometry.torus', ( { radius, tube, segments, sides } ) =>
			primitive( new THREE.TorusGeometry( radius, tube, Math.round( sides ), Math.round( segments ) ).rotateX( - Math.PI / 2 ) ) ],
		[ 'geometry.icoSphere', ( { radius, detail } ) => primitive( new THREE.IcosahedronGeometry( radius, Math.round( detail ) ) ) ],
		[ 'geometry.disk', ( { radius, segments } ) => primitive( new THREE.CircleGeometry( radius, Math.round( segments ) ).rotateX( - Math.PI / 2 ) ) ],
		[ 'geometry.proximity', ( { target, mode } ) => createProximity( THREE, target, mode ) ],
		[ 'geometry.meshPoints', ( { geometry, merge, selection } ) => {

			checkVertices( geometry.attributes.position.count );
			return { points: own( verticesToPoints( THREE, geometry, merge, selection ) ) };

		} ],
		[ 'geometry.distribute', ( { geometry, count, seed } ) => {

			checkVertices( Math.round( count ) );
			return { points: own( distributeOnFaces( THREE, geometry, Math.round( count ), Math.round( seed ) ) ) };

		} ],
		[ 'geometry.onPoints', inputs => ( { instances: inputs } ) ],
		[ 'geometry.realize', ( { instances } ) => {

			const output = own( realizeInstances( THREE, instances, checkVertices ) );
			output.computeBoundingBox();
			if ( output.attributes.position.count && [ ...output.boundingBox.min, ...output.boundingBox.max ].some( value => ! Number.isFinite( value ) ) ) {

				throw new Error( 'Realize Instances produced positions outside the supported range.' );

			}
			return { geometry: output };

		} ],
		[ 'geometry.bounds', ( { geometry } ) => {

			const box = new THREE.Box3().setFromBufferAttribute( geometry.attributes.position );
			if ( box.isEmpty() ) return { min: [ 0, 0, 0 ], max: [ 0, 0, 0 ], size: [ 0, 0, 0 ] };
			return { min: box.min.toArray(), max: box.max.toArray(), size: box.getSize( new THREE.Vector3() ).toArray() };

		} ],
		[ 'geometry.join', ( { a, b } ) => {

			checkVertices( a.attributes.position.count + b.attributes.position.count );
			return { geometry: own( joinGeometry( THREE, [ a, b ] ) ) };

		} ],
		[ 'geometry.materialIndex', ( { geometry, index } ) => {

			const output = copy( geometry );
			output.clearGroups();
			output.addGroup( 0, output.index?.count ?? output.attributes.position.count, Math.round( index ) );
			return { geometry: output };

		} ],
		[ 'geometry.setPosition', inputs => {

			const output = copy( inputs.geometry );
			const positions = new Float32Array( output.attributes.position.count * 3 );
			forEachVertex( THREE, inputs.geometry, element => {

				const values = element.position;
				const selected = sampleField( inputs.selection, element ) > 0;
				for ( let i = 0; i < axes.length; i ++ ) {

					const axis = axes[ i ];
					const value = values[ axis ] + ( selected ? sampleField( inputs[ axis ], element ) : 0 );
					const distance = Math.fround( value );
					if ( ! Number.isFinite( distance ) ) throw new Error( 'Set Position produced a position outside the supported range.' );
					positions[ element.index * 3 + i ] = distance;

				}

			} );
			output.setAttribute( 'position', new THREE.BufferAttribute( positions, 3 ) );
			output.computeVertexNormals();
			output.computeBoundingBox();
			output.computeBoundingSphere();
			return { geometry: output };

		} ],
		[ 'geometry.storeAttribute', ( { geometry, name, value } ) => {

			const existing = Object.hasOwn( geometry.attributes, name ) && geometry.getAttribute( name );
			if ( ! validAttributeName( name ) || [ 'position', 'normal', 'tangent', 'color', 'skinIndex', 'skinWeight' ].includes( name ) ||
				/^uv\d*$/.test( name ) || ( existing && existing.itemSize !== 1 ) ) {

				throw new Error( 'Choose a custom scalar attribute name.' );

			}
			const output = copy( geometry );
			const values = new Float32Array( output.attributes.position.count );
			forEachVertex( THREE, geometry, element => {

				const sample = Math.fround( sampleField( value, element ) );
				if ( ! Number.isFinite( sample ) ) throw new Error( 'An attribute value is outside the supported range.' );
				values[ element.index ] = sample;

			} );
			output.setAttribute( name, new THREE.BufferAttribute( values, 1 ) );
			return { geometry: output };

		} ],
		[ 'geometry.transform', ( inputs ) => {

			const { x, y, z, rotationX, rotationY, rotationZ, scale } = inputs;
			const rotation = new THREE.Euler( rotationX * Math.PI / 180, rotationY * Math.PI / 180, rotationZ * Math.PI / 180 );
			const matrix = new THREE.Matrix4().compose( new THREE.Vector3( x, y, z ),
				new THREE.Quaternion().setFromEuler( rotation ), new THREE.Vector3( scale, scale, scale ) );
			const transformed = copy( inputs.geometry );
			transformed.applyMatrix4( matrix );
			transformed.computeBoundingBox();
			if ( [ ...transformed.boundingBox.min, ...transformed.boundingBox.max ].some( v => ! Number.isFinite( v ) ) &&
				transformed.attributes.position.count ) throw new Error( 'Transform Geometry produced positions outside the supported range.' );
			return { geometry: transformed };

		} ]
	] );
	function run( plan, zoneInputs ) {

		return evaluateDataflow( plan, ( node, inputs, step ) => {

			if ( ++ evaluations > 50000 ) throw new Error( 'Geometry Nodes exceeds 50,000 node evaluations. Reduce the nested iteration counts.' );
			if ( node.type === repeatInput || node.type === simulationInput ) return zoneInputs;
			if ( node.type === repeatType ) {

				let state = { geometry: inputs.geometry, value: inputs.value };
				const count = Math.round( inputs.count );
				for ( let iteration = 0; iteration < count; iteration ++ ) {

					state = run( step.body, { ...state, iteration } );

				}
				return state;

			}
			if ( node.type === simulationType ) {

				if ( ! simulation ) return inputs;
				const key = stage + '/' + node.id;
				const previous = simulation.previous.get( key );
				const state = run( step.body, {
					geometry: previous ? copy( previous.geometry ) : inputs.geometry,
					value: previous?.value ?? inputs.value,
					delta: simulation.delta, time: simulation.time, frame: simulation.frame
				} );
				// Keep the carried state separate from the render buffer and any
				// editing or downstream modifier passes.
				const snapshot = copy( state.geometry );
				buffers.delete( snapshot );
				simulation.next.set( key, { geometry: snapshot, value: state.value } );
				return state;

			}
			if ( node.type === armatureCurves ) {

				const paths = readScene( armatureCurves, inputs, readArmatureCurves );
				reserve( paths.reduce( ( count, path ) => count + path.points.length, 0 ) );
				return { curve: paths.map( path => spline( path.points.map( point => new THREE.Vector3().fromArray( point ) ) ) ) };

			}
			if ( node.type === ARMATURE_DEFORM_NODE ) {

				const { geometry, source, weights, influences, strength } = inputs;
				const rig = readScene( ARMATURE_DEFORM_NODE, { source }, sampleDeformRig );
				if ( ! rig ) return { geometry };
				checkVertices( geometry.attributes.position.count );
				const output = deformGeometryWithRig( THREE, geometry, rig, weights, influences, strength );
				return { geometry: output === geometry ? geometry : own( output ) };

			}
			if ( node.type === movieTrack ) return readScene( movieTrack, inputs, sampleGeometryMovieTrack );
			if ( node.type === movieLandmark ) return readScene( movieLandmark, inputs, sampleGeometryMovieLandmark );
			return operations.get( node.type )( inputs );

		}, ( value, socket ) => {

			if ( socket.type !== 'field' ) validateSocketValue( value, socket );
			else if ( typeof value !== 'function' ) throw new Error( socket.label + ' needs a geometry field.' );

		} );

	}
	try {

		const output = run( plan );
		result = output?.geometry ?? source;
		return result;

	} finally {

		for ( const buffer of buffers ) if ( buffer !== result ) buffer.dispose();

	}

}
