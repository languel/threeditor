import { UIPanel, UINumber, UIRow, UIText } from './libs/ui.js';
import { addTimelineKey } from './animation/TimelineKeyControl.js?v=asset-picker-glyphs';
import { armatureBones, armatureOf } from '../../engine/rigging/Armature.js';
import { bendFields, bendHandleKeys, bendHandleModes, bendSettings } from '../../engine/rigging/BendyBones.js';
import { setBendyBone, setBendyBoneHandle } from './rigging/ArmatureTools.js?v=user-data-section-2';

export function SidebarBendyBone( editor, run ) {

	const panel = new UIPanel().setPaddingTop( '8px' );
	const heading = new UIText( 'Bendy Bones' );
	panel.add( new UIRow().add( heading ) );
	let bone, posing;
	const segments = new UINumber( 1 ).setRange( 1, 32 ).setStep( 1 ).setPrecision( 0 ).setWidth( '56px' );
	segments.dom.setAttribute( 'aria-label', 'Bendy Bone segments' );
	segments.onChange( () => run( () => setBendyBone( editor, bone, { segments: Math.round( segments.getValue() ) } ) ) );
	panel.add( new UIRow().add( new UIText( 'Segments' ).setClass( 'Label' ), segments ) );
	const controls = new UIPanel();
	panel.add( controls );
	const handles = bendHandleKeys.map( ( key, index ) => {

		const label = index ? 'End Handle' : 'Start Handle';
		const row = new UIRow().add( new UIText( label ).setClass( 'Label' ) );
		const mode = document.createElement( 'select' );
		mode.className = 'Select';
		mode.setAttribute( 'aria-label', 'Bendy Bone ' + label + ' Type' );
		for ( const [ value, name ] of Object.entries( bendHandleModes ) ) mode.add( new Option( name, value ) );
		const target = document.createElement( 'select' );
		target.className = 'Select';
		target.setAttribute( 'aria-label', 'Bendy Bone ' + label + ' Bone' );
		const change = () => run( () => setBendyBoneHandle( editor, bone, key, mode.value, editor.objectByUuid( target.value ) ) );
		mode.onchange = target.onchange = change;
		row.dom.append( mode, target );
		controls.add( row );
		return { key, mode, target };

	} );
	const fields = Object.entries( bendFields ).map( ( [ key, spec ] ) => {

		const units = key.startsWith( 'roll' ) ? 180 / Math.PI : 1;
		const label = 'Bendy Bone ' + spec.label;
		const input = new UINumber( spec.value * units ).setPrecision( units === 1 ? 3 : 1 ).setStep( units === 1 ? .05 : 1 ).setWidth( '64px' );
		if ( units !== 1 ) input.setUnit( '°' );
		input.dom.setAttribute( 'aria-label', label );
		input.onChange( () => run( () => setBendyBone( editor, bone, { [ key ]: input.getValue() / units }, posing ) ) );
		controls.add( new UIRow().add( new UIText( spec.label ).setClass( 'Label' ), input ) );
		addTimelineKey( editor, input, label, () => posing && bone?.userData.armatureBone?.bend?.segments > 1 ?
			{ object: bone.uuid, kind: 'boneBend', property: key, label } : undefined,
		{ display: value => input.setValue( value * units ) } );
		return { key, spec, units, input };

	} );

	function update( object, pose, locked ) {

		bone = object;
		posing = pose;
		const rest = bone?.userData.armatureBone;
		panel.setDisplay( rest ? '' : 'none' );
		if ( ! rest ) return;
		const settings = bendSettings( rest );
		heading.setValue( posing ? 'Bendy Bone Pose Offsets' : 'Bendy Bones' );
		segments.setValue( settings.segments ).setDisabled( locked || posing );
		controls.setDisplay( settings.segments > 1 ? '' : 'none' );
		const candidates = armatureBones( armatureOf( bone ) ).filter( item => item !== bone && item.userData.armatureBone );
		for ( const { key, mode, target } of handles ) {

			const handle = settings[ key ];
			mode.value = handle.mode;
			mode.disabled = locked;
			target.replaceChildren( new Option( 'None', '' ), ...candidates.map( item => new Option( item.name, item.uuid ) ) );
			target.value = candidates.some( item => item.uuid === handle.bone ) ? handle.bone : '';
			target.hidden = handle.mode === 'auto';
			target.disabled = locked;

		}
		for ( const { key, spec, units, input } of fields ) {

			const value = posing ? bone.userData.armatureBendPose?.[ key ] ?? 0 : settings[ key ];
			input.setRange( ( posing ? - spec.max : spec.min ) * units, spec.max * units ).setValue( value * units ).setDisabled( locked );
			input.dom.nextElementSibling.hidden = ! posing;

		}

	}
	return { panel, update };

}
