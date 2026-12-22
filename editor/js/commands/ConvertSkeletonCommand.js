import { AnimationClip, Matrix4 } from 'three';
import { Command } from '../Command.js';

/** The parts of a model that change when its skeleton becomes an armature. */
export function skeletonState( owner ) {

	const transforms = [], inverses = [], userData = [ [ owner.uuid, owner.userData ] ];
	owner.traverse( object => {

		if ( object.isBone || object.parent?.isBone ) transforms.push( [ object.uuid, [ ...object.position, ...object.quaternion, ...object.scale ] ] );
		if ( object !== owner && ( object.isBone || object.children.some( child => child.isBone ) ) ) userData.push( [ object.uuid, object.userData ] );
		if ( object.isSkinnedMesh ) inverses.push( [ object.uuid, object.skeleton.boneInverses.map( matrix => matrix.toArray() ) ] );

	} );
	return { transforms, inverses, userData, animations: owner.animations };

}

export class ConvertSkeletonCommand extends Command {

	constructor( editor, owner = null, before = null, after = null ) {

		super( editor );
		this.type = 'ConvertSkeletonCommand';
		this.name = 'Convert to Armature';
		Object.assign( this, { owner, before, after } );

	}

	execute() { this.apply( this.after ); }
	undo() { this.apply( this.before ); }

	apply( state ) {

		const { editor, owner } = this;
		// A playing clip restores the values it found, so let go of it before the bones change.
		const run = editor.timeline ? callback => editor.timeline.withBase( callback ) : callback => callback();
		run( () => {

			const byId = new Map();
			owner.traverse( object => byId.set( object.uuid, object ) );
			for ( const [ uuid, values ] of state.transforms ) {

				const object = byId.get( uuid );
				object.position.fromArray( values );
				object.quaternion.fromArray( values, 3 );
				object.scale.fromArray( values, 7 );
				object.updateMatrix();

			}
			for ( const [ uuid, data ] of state.userData ) byId.get( uuid ).userData = data;
			for ( const [ uuid, values ] of state.inverses ) byId.get( uuid ).skeleton.boneInverses = values.map( value => new Matrix4().fromArray( value ) );
			owner.animations = state.animations;
			owner.updateMatrixWorld( true );

		} );
		// Bone helpers read the armature data, so drop every old one before anything draws.
		const drawn = [];
		owner.traverse( object => { if ( object.isBone || object.isSkinnedMesh ) drawn.push( object ); } );
		editor.batchHelpers( () => {

			for ( const object of drawn ) editor.removeHelper( object );
			for ( const object of drawn ) editor.addHelper( object );

		} );
		editor.signals.objectChanged.dispatch( owner, 'userData' );
		editor.signals.sceneGraphChanged.dispatch();
		// Strips look their clips up again.
		editor.signals.objectChanged.dispatch( editor.scene, 'userData' );

	}

	toJSON() {

		const encode = state => ( { ...state, animations: state.animations.map( clip => AnimationClip.toJSON( clip ) ) } );
		return { ...super.toJSON(), ownerUuid: this.owner.uuid, before: encode( this.before ), after: encode( this.after ) };

	}

	fromJSON( json ) {

		super.fromJSON( json );
		const decode = state => ( { ...state, animations: state.animations.map( clip => AnimationClip.parse( clip ) ) } );
		this.owner = this.editor.objectByUuid( json.ownerUuid );
		this.before = decode( json.before );
		this.after = decode( json.after );

	}

}
