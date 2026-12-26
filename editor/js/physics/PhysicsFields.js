import { UIRow, UISelect, UIText } from '../libs/ui.js';
import { registerUserDataTargets } from '../../../engine/animation/TimelineBindings.js';
import { hasRestriction } from '../../../engine/scene/ObjectRestrictions.js';
import { physicsJointSettings } from '../../../engine/rigging/ArmaturePhysicsConfig.js';
import { addonFieldRow } from '../AddonFields.js?v=physics';
import { SetValueCommand } from '../commands/SetValueCommand.js';
import { jointNames, supportsJoint } from './PhysicsTools.js?v=physics';

const settings = object => physicsJointSettings( object?.userData.physicsJoint );
const when = test => object => { const joint = settings( object ); return Boolean( joint && test( joint ) ); };
const turns = joint => joint.type === 'hinge' || joint.type === 'slider';
const jointValue = key => object => settings( object )?.[ key ];
const field = ( key, label, type, options = {} ) => ( { path: 'physicsJoint.' + key, label, type, default: jointValue( key ), ...options } );

// Rows of a joint. What a motor does can be keyed; the rest is how it is built.
const jointFields = [
	field( 'type', 'Joint Type', 'choice', { options: jointNames, keyable: false } ),
	field( 'length', 'Rope Length', 'number', { min: 0, max: 1e6, step: .1, unit: 'm', keyable: false, visible: when( joint => joint.type === 'rope' ) } ),
	field( 'stiffness', 'Stiffness', 'number', { min: 0, max: 1e6, step: 1, keyable: false, visible: when( joint => joint.type === 'spring' ) } ),
	field( 'damping', 'Spring Damping', 'number', { min: 0, max: 1e6, step: .1, keyable: false, visible: when( joint => joint.type === 'spring' ) } ),
	field( 'motor', 'Motor', 'choice', { options: { off: 'Off', speed: 'Speed', position: 'Position' }, visible: when( turns ) } ),
	field( 'speed', 'Motor Speed', 'number', { step: 1, visible: when( joint => turns( joint ) && joint.motor === 'speed' ), title: 'Degrees per second for a hinge, meters per second for a slider' } ),
	field( 'position', 'Motor Position', 'number', { step: 1, visible: when( joint => turns( joint ) && joint.motor === 'position' ), title: 'Degrees for a hinge, meters for a slider' } ),
	field( 'strength', 'Motor Strength', 'number', { min: 0, max: 1e6, step: 1, visible: when( joint => turns( joint ) && joint.motor !== 'off' ) } ),
	field( 'limits', 'Joint Limits', 'switch', { keyable: false, visible: when( turns ) } ),
	field( 'min', 'Lowest', 'number', { step: 1, keyable: false, visible: when( joint => turns( joint ) && joint.limits ) } ),
	field( 'max', 'Highest', 'number', { step: 1, keyable: false, visible: when( joint => turns( joint ) && joint.limits ) } ),
	field( 'collide', 'Collide Together', 'switch', { keyable: false, title: 'Let the two joined objects hit each other' } )
];

export function registerJointTargets() {

	return registerUserDataTargets( object => settings( object ) ? jointFields.filter( item => item.keyable !== false && item.visible( object ) ).map( item =>
		( { property: item.path, label: item.label, default: item.default( object ) } ) ) : [] );

}

export function addJointFields( editor, container ) {

	const object = () => settings( editor.selected ) ? editor.selected : null;
	const ends = [ [ 'a', 'Joined Object' ], [ 'b', 'Joined To' ] ].map( ( [ key, label ] ) => {

		const choice = new UISelect().onChange( () => {

			const joint = object(), other = settings( joint )?.[ key === 'a' ? 'b' : 'a' ];
			if ( ! joint || hasRestriction( joint, 'locked' ) || choice.getValue() && choice.getValue() === other ) return update();
			const command = new SetValueCommand( editor, joint, 'userData', { ...joint.userData, physicsJoint: { ...settings( joint ), [ key ]: choice.getValue() } } );
			command.updatable = false;
			editor.execute( command, 'Set ' + label );

		} );
		choice.dom.setAttribute( 'aria-label', label );
		const row = new UIRow().add( new UIText( label ).setClass( 'Label' ), choice );
		container.add( row );
		return { key, choice, row };

	} );
	const rows = jointFields.map( item => {

		const made = addonFieldRow( editor, item, object );
		container.add( made.row );
		return made;

	} );
	function update() {

		const joint = settings( object() );
		for ( const { key, choice, row } of ends ) {

			row.setDisplay( joint ? '' : 'none' );
			if ( ! joint ) continue;
			const options = key === 'b' ? { '': 'The world' } : { '': 'Nothing' };
			editor.scene.traverse( target => { if ( supportsJoint( target ) || target.uuid === joint[ key ] ) options[ target.uuid ] = target.name || target.type; } );
			choice.setOptions( options ).setValue( joint[ key ] );

		}
		for ( const row of rows ) row.update();

	}
	return update;

}

// Gravity and the ground, for the Scene tab.
export function addWorldFields( editor, container ) {

	const rows = [
		{ path: 'physicsWorld.gravity', label: 'Physics Gravity', default: - 9.81, min: - 1000, max: 1000, step: .1, keyable: false, title: 'Meters per second, per second. Negative pulls down' },
		{ path: 'physicsWorld.ground', label: 'Physics Ground', default: false, keyable: false, title: 'An endless floor at height 0 that things land on' }
	].map( item => addonFieldRow( editor, item, () => editor.scene ) );
	for ( const { row } of rows ) {

		row.dom.firstChild.classList.add( 'scene-setting-label' );
		container.add( row );

	}
	return () => rows.forEach( row => row.update() );

}
