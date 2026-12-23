import * as THREE from 'three';
import { SetGeometryCommand } from '../commands/SetGeometryCommand.js';
import { MultiCmdsCommand } from '../commands/MultiCmdsCommand.js?v=user-data-section-2';
import { hasRestriction } from '../../../engine/scene/ObjectRestrictions.js';
import { copyModifierGeometry } from '../../../engine/modeling/ModifierEvaluation.js';
import { decimateGeometry, polygonStats, remeshGeometry, subdivideGeometry, unsubdivideGeometry } from '../../../engine/modeling/MeshOperations.js';
import { canModify, modifierSource, modifierStackCommands } from './Modifiers.js?v=user-data-section-2';

// Undoable whole-mesh operations. Each one rewrites the mesh's base geometry;
// a mesh with modifiers keeps its stack and re-evaluates it on the new base.
function defaultVoxelSize( geometry ) {

	geometry.computeBoundingBox();
	const size = geometry.boundingBox.getSize( new THREE.Vector3() ).length() || 1;
	return Number( ( size / 50 ).toPrecision( 2 ) );

}

export const MESH_OPERATIONS = {
	subdivide: {
		label: 'Subdivide',
		fields: () => [
			{ id: 'level', label: 'Levels', min: 1, max: 6, step: 1, value: 1 },
			{ id: 'smooth', label: 'Smooth (Catmull-Clark)', type: 'boolean', value: true }
		],
		build: ( geometry, values ) => subdivideGeometry( THREE, geometry, values )
	},
	unsubdivide: {
		label: 'Unsubdivide',
		fields: () => [
			{ id: 'level', label: 'Levels', min: 1, max: 6, step: 1, value: 1 },
			{ id: 'smooth', label: 'Reverse smoothing', type: 'boolean', value: true }
		],
		build: ( geometry, values ) => unsubdivideGeometry( THREE, geometry, values )
	},
	remesh: {
		label: 'Remesh',
		fields: geometry => [
			{ id: 'voxelSize', label: 'Voxel size', min: .0001, max: 1000, step: 'any', value: defaultVoxelSize( geometry ) },
			{ id: 'quads', label: 'Quads (off: triangles)', type: 'boolean', value: true },
			{ id: 'smooth', label: 'Smoothing passes', min: 0, max: 10, step: 1, value: 1 }
		],
		build: ( geometry, values ) => remeshGeometry( THREE, geometry, values )
	},
	decimate: {
		label: 'Decimate',
		fields: () => [ { id: 'ratio', label: 'Ratio', min: .01, max: 1, step: .01, value: .5 } ],
		build: ( geometry, values ) => decimateGeometry( THREE, geometry, values )
	}
};

export function canRunMeshOperation( editor, object = editor.selected ) {

	return !! object?.isMesh && canModify( object ) && ! hasRestriction( object, 'locked' ) && ! editor.streams?.playing &&
		! editor.modalTransform?.active && ! object.userData.runtimeOnly && ! object.userData.pencilStroke;

}

function describe( id, before, after, geometry ) {

	// Decimate works on triangles, so it reports them; the others report polygons.
	const count = stats => {

		const n = id === 'decimate' ? stats.triangles + stats.quads * 2 + ( stats.other || 0 ) : stats.faces;
		return n.toLocaleString( 'en-US' ) + ( id === 'decimate' ? ' triangles' : n === 1 ? ' face' : ' faces' );

	};
	const levels = geometry.userData.unsubdividedLevels;
	const note = id === 'unsubdivide' && levels ? ' (' + levels + ( levels === 1 ? ' level' : ' levels' ) + ' reversed)' : '';
	return MESH_OPERATIONS[ id ].label + ': ' + count( before ) + ' → ' + count( after ) + note + '.';

}

// Build the commands that replace the base geometry. Throws when the
// operation can't run (for example, Unsubdivide on irregular topology).
export function meshOperationCommands( editor, object, id, values, source = modifierSource( object ) ) {

	const geometry = MESH_OPERATIONS[ id ].build( source, values );
	const message = describe( id, polygonStats( source ), polygonStats( geometry ), geometry );
	delete geometry.userData.unsubdividedLevels;
	const stack = object.userData.modifiers;
	if ( stack?.length ) {

		try { return { commands: modifierStackCommands( editor, object, stack, geometry ), message }; }
		finally { geometry.dispose(); }

	}
	const command = new SetGeometryCommand( editor, object, geometry );
	command.updatable = false;
	return { commands: [ command ], message };

}

function report( editor, message ) {

	const status = editor.viewTools?.status;
	if ( status ) status.textContent = message;

}

export function runMeshOperation( editor, id, overrides = {}, object = editor.selected ) {

	const operation = MESH_OPERATIONS[ id ];
	if ( ! operation ) throw new Error( 'Unknown mesh operation: ' + id );
	if ( ! canRunMeshOperation( editor, object ) ) throw new Error( operation.label + ' needs an unlocked, editable mesh.' );
	// Keep the original base so Adjust Last Operation always starts from it.
	const source = copyModifierGeometry( THREE, modifierSource( object ) );
	const fields = operation.fields( source );
	const values = { ...Object.fromEntries( fields.map( field => [ field.id, field.value ] ) ), ...overrides };
	for ( const field of fields ) field.value = values[ field.id ];
	const { commands, message } = meshOperationCommands( editor, object, id, values, source );
	const command = new MultiCmdsCommand( editor, commands );
	editor.execute( command, operation.label );
	editor.primitiveAdjustment?.record( operation.label, fields, next => next, {
		command,
		live: false,
		available: () => editor.selected === object && !! object.parent,
		replace: next => {

			command.undo();
			let result;
			try { result = meshOperationCommands( editor, object, id, next, source ); }
			catch ( error ) { command.execute(); throw error; }
			command.cmdArray = result.commands;
			command.execute();
			report( editor, result.message );

		}
	} );
	report( editor, message );
	return message;

}

// Menu and palette entries, shared by the context menu and the operations dropdown.
export function meshOperationActions( editor, section ) {

	const object = editor.selected;
	const disabled = ! canRunMeshOperation( editor, object );
	return [
		[ 'subdivide', 'Subdivide', 'splitTool' ], [ 'unsubdivide', 'Unsubdivide', 'weldTool' ],
		[ 'remesh', 'Remesh', 'meshBuild' ], [ 'decimate', 'Decimate', 'sculptSmooth' ]
	].map( ( [ id, label, glyph ] ) => ( { label, glyph, section, disabled, run: () => editor.viewTools.run( () => runMeshOperation( editor, id ) ) } ) );

}
