import { Command } from '../Command.js';
import { parameterBinding } from '../../../engine/streams/ParameterRoutes.js';
import { targetId } from '../../../engine/animation/TimelineData.js';

/**
 * Sets any property that the timeline can key, named by its timeline target.
 */
class SetParameterCommand extends Command {

	/**
	 * @param {Editor} editor
	 * @param {Object|null} target
	 * @param {number|string|boolean|Array|null} newValue
	 * @param {number|string|boolean|Array} [oldValue]
	 * @constructor
	 */
	constructor( editor, target = null, newValue = null, oldValue ) {

		super( editor );

		this.type = 'SetParameterCommand';
		this.updatable = false;
		if ( ! target ) return;

		this.target = target;
		this.object = editor.timeline.context.object( target.object );
		this.attributeName = targetId( target );
		this.name = 'Set ' + ( target.label || target.property );
		this.newValue = newValue;
		this.oldValue = oldValue ?? parameterBinding( editor.timeline.context, target )?.read();

	}

	execute() { writeParameter( this.editor, this.target, this.newValue ); }

	undo() { writeParameter( this.editor, this.target, this.oldValue ); }

	toJSON() {

		const output = super.toJSON( this );
		output.target = this.target;
		output.oldValue = this.oldValue;
		output.newValue = this.newValue;
		return output;

	}

	fromJSON( json ) {

		super.fromJSON( json );
		this.target = json.target;
		this.object = this.editor.timeline.context.object( json.target.object );
		this.attributeName = targetId( json.target );
		this.oldValue = json.oldValue;
		this.newValue = json.newValue;

	}

}

// Write a parameter and let the editor know, as its own field would.
export function writeParameter( editor, target, value ) {

	const { context } = editor.timeline, { signals } = editor, object = context.object( target.object );
	const binding = object && parameterBinding( context, target );
	if ( ! binding ) return false;
	binding.write( value );
	if ( [ 'material', 'uniform', 'texture' ].includes( target.kind ) ) signals.materialChanged.dispatch( object, target.slot );
	else if ( target.kind === 'geometry' ) signals.geometryChanged.dispatch( object );
	else signals.objectChanged.dispatch( object, [ 'userData', 'effect', 'constraint', 'boneBend' ].includes( target.kind ) ? 'userData' : target.property );
	return true;

}

export { SetParameterCommand };
