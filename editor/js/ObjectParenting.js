import * as THREE from 'three';
import { relativeTransform } from '../../engine/scene/ObjectParentTransform.js';
import { MoveObjectCommand } from './commands/MoveObjectCommand.js';
import { MultiCmdsCommand } from './commands/MultiCmdsCommand.js?v=user-data-section-2';
import { AddObjectCommand } from './commands/AddObjectCommand.js';
import { hasRestriction } from '../../engine/scene/ObjectRestrictions.js';

function editable( object ) {

	return object?.parent && ! object.userData.runtimeOnly && ! hasRestriction( object, 'locked' ) && ! hasRestriction( object, 'disabled' );

}

export function selectionRoots( selection ) {

	const selected = new Set( selection );
	return selection.filter( object => {

		for ( let ancestor = object.parent; ancestor; ancestor = ancestor.parent ) if ( selected.has( ancestor ) ) return false;
		return true;

	} );

}

function parentingTargets( editor, clearing ) {

	if ( editor.modeling.editMode || editor.viewTools.mode || editor.editWorkspace.exclusive ||
		editor.streams.playing || editor.modalTransform.active ) return [];
	const selection = editor.selector.selection;
	const active = selection.at( -1 );
	if ( ! clearing && ( ! editable( active ) || selection.some( object => object !== active && object.getObjectById( active.id ) ) ) ) return [];
	const roots = selectionRoots( selection.filter( object => clearing || object !== active ) );
	return roots.filter( object => editable( object ) && ! object.userData.armatureBone && object.parent !== ( clearing ? editor.scene : active ) );

}

export function canParentSelection( editor, clearing ) {

	return parentingTargets( editor, clearing ).length > 0;

}

export function keepWorldTransform( object, parent ) {

	return relativeTransform( THREE, object, parent );

}

export function changeParent( editor, clearing, mode ) {

	const objects = parentingTargets( editor, clearing );
	if ( ! objects.length ) return;
	const parent = clearing ? editor.scene : editor.selector.selection.at( -1 );
	const commands = objects.map( ( object, index ) => {

		const transform = mode === 'keepWorld' ? keepWorldTransform( object, parent ) :
			mode === 'withoutInverse' ? { position: [ 0, 0, 0 ], rotation: object.rotation.toArray(), scale: object.scale.toArray() } : null;
		if ( transform && ! object.matrixAutoUpdate ) throw new Error( 'This object uses a fixed local matrix.' );
		const move = new MoveObjectCommand( editor, object, parent, null, transform );
		move.newIndex += index;
		return move;

	} );
	editor.execute( commands.length === 1 ? commands[ 0 ] : new MultiCmdsCommand( editor, commands ), clearing ? 'Clear Parent' : 'Set Parent' );
	editor.selector.syncPivot();

}

// Wrap the selected objects in a new group placed at their centre, under the
// parent they share (or the scene), keeping every object where it is.
function groupTargets( editor ) {

	if ( editor.modeling.editMode || editor.viewTools.mode || editor.editWorkspace.exclusive ||
		editor.streams.playing || editor.modalTransform.active ) return [];
	return selectionRoots( editor.selector.selection )
		.filter( object => object !== editor.scene && object !== editor.camera && editable( object ) && ! object.userData.armatureBone && object.matrixAutoUpdate );

}

export function canGroupSelection( editor ) {

	return groupTargets( editor ).length > 0;

}

export function groupSelection( editor, name = 'Group' ) {

	const objects = groupTargets( editor );
	if ( ! objects.length ) return null;
	const shared = objects[ 0 ].parent;
	const parent = objects.every( object => object.parent === shared ) ? shared : editor.scene;
	const centre = new THREE.Vector3();
	for ( const object of objects ) centre.add( object.getWorldPosition( new THREE.Vector3() ) );
	centre.divideScalar( objects.length );
	const group = new THREE.Group();
	group.name = name;
	parent.updateWorldMatrix( true, false );
	group.position.copy( parent.worldToLocal( centre ) );
	// Attach for a moment so each child's kept transform is measured
	// against the group's real place in the scene.
	parent.add( group );
	const moves = objects.map( ( object, index ) => {

		const move = new MoveObjectCommand( editor, object, group, null, keepWorldTransform( object, group ) );
		move.newIndex = index;
		return move;

	} );
	parent.remove( group );
	const add = new AddObjectCommand( editor, group, parent, false );
	editor.execute( new MultiCmdsCommand( editor, [ add, ...moves ] ), 'Group Selected' );
	editor.selector.setSelection( [ group ] );
	return group;

}
