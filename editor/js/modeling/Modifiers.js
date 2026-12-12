import * as THREE from 'three';
import { SetGeometryCommand } from '../commands/SetGeometryCommand.js';
import { SetValueCommand } from '../commands/SetValueCommand.js';
import { MultiCmdsCommand } from '../commands/MultiCmdsCommand.js?v=user-data-section-2';
import { createGeometryGraph, GEOMETRY_MODIFIER } from '../../../engine/nodes/GeometryNodes.js';
import { copyModifierGeometry, evaluateModifierStack, MODIFIERS } from '../../../engine/modeling/ModifierEvaluation.js';
import { withArmaturePose } from '../../../engine/rigging/ArmaturePose.js';

export { MODIFIERS };

export function canModify( object ) {

	return !! object?.geometry?.attributes.position && ( object.isMesh || object.isLine ) && ! object.isSkinnedMesh &&
		! object.isInstancedMesh && ! object.userData.assetObject && ! Object.keys( object.geometry.morphAttributes ).length;

}

export function createModifier( type ) {

	const def = MODIFIERS[ type ];
	if ( ! def ) throw new Error( 'Unknown modifier' );
	const params = type === GEOMETRY_MODIFIER ? { graph: createGeometryGraph() } : { ...def.defaults };
	return { id: THREE.MathUtils.generateUUID(), type, name: def.name, enabled: true, params };

}

const sourceCache = new WeakMap();
export function modifierSource( object ) {

	const json = object.userData.modifierBase;
	if ( ! json ) return object.geometry;
	const cached = sourceCache.get( object );
	if ( cached?.json === json ) return cached.geometry;
	cached?.geometry.dispose();
	const geometry = new THREE.ObjectLoader().parseGeometries( [ json ] )[ json.uuid ];
	sourceCache.set( object, { json, geometry } );
	return geometry;

}

export function evaluateModifiers( source, stack, mesh = true, context ) {

	const evaluate = () => evaluateModifierStack( THREE, source, stack, mesh, undefined, context );
	return context ? withArmaturePose( THREE, context.scene, evaluate ) : evaluate();

}

// `evaluated`, when given, is the stack's result for this source (a live
// preview), so committing doesn't evaluate the stack a second time.
export function modifierStackCommands( editor, object, stack, source = modifierSource( object ), evaluated = null ) {

	const base = copyModifierGeometry( THREE, source );
	const userData = { ...object.userData, modifiers: structuredClone( stack ), modifierBase: base.toJSON() };
	let geometry;
	try {

		geometry = evaluated && stack.length ? evaluated : stack.length ? evaluateModifiers( base, stack, object.isMesh, { scene: editor.scene, host: object } ) : copyModifierGeometry( THREE, base );

	} finally {

		base.dispose();

	}
	if ( ! stack.length ) { delete userData.modifierBase; delete userData.modifiers; }
	const metadata = new SetValueCommand( editor, object, 'userData', userData ); metadata.updatable = false;
	const buffer = new SetGeometryCommand( editor, object, geometry ); buffer.updatable = false;
	return [ metadata, buffer ];

}

export function setModifierStack( editor, object, stack, source = modifierSource( object ), name = 'Edit modifiers', evaluated = null ) {

	editor.execute( new MultiCmdsCommand( editor, modifierStackCommands( editor, object, stack, source, evaluated ) ), name );

}

export function applyModifier( editor, object, index ) {

	const stack = object.userData.modifiers || [];
	// Bake the prefix so applying a later modifier preserves stack order.
	const baked = evaluateModifiers( modifierSource( object ), stack.slice( 0, index + 1 ), object.isMesh, { scene: editor.scene, host: object } );
	try { setModifierStack( editor, object, stack.slice( index + 1 ), baked, 'Apply ' + stack[ index ].name + ( index ? ' and the modifiers above it' : '' ) ); }
	finally { baked.dispose(); }

}
