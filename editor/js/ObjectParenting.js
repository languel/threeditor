import * as THREE from 'three';
import { relativeTransform } from '../../engine/scene/ObjectParentTransform.js';
import { MoveObjectCommand } from './commands/MoveObjectCommand.js';
import { MultiCmdsCommand } from './commands/MultiCmdsCommand.js';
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
