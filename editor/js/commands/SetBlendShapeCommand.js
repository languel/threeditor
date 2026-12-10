import { SetGeometryCommand } from './SetGeometryCommand.js';

// Geometry and its per-object channel map must switch together, including on undo.
export class SetBlendShapeCommand extends SetGeometryCommand {

	constructor( editor, object = null, geometry = null, name, index ) {

		super( editor, object, geometry );
		this.type = 'SetBlendShapeCommand';
		this.updatable = false;
		if ( ! object ) return;
		this.previous = { names: object.morphTargetDictionary, values: object.morphTargetInfluences?.slice() };
		const values = this.previous.values?.slice() || [];
		if ( index === values.length ) values.push( 0 );
		this.next = { names: { ...this.previous.names, [ name ]: index }, values };

	}

	setChannels( state ) {

		this.object.morphTargetDictionary = state.names && { ...state.names };
		this.object.morphTargetInfluences = state.values?.slice();

	}

	execute() { this.setChannels( this.next ); super.execute(); }
	undo() { this.setChannels( this.previous ); super.undo(); }
	toJSON() { return { ...super.toJSON(), previous: this.previous, next: this.next }; }
	fromJSON( json ) { super.fromJSON( json ); this.previous = json.previous; this.next = json.next; }

}
