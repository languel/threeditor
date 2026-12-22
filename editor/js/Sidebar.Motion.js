import { UIButton, UIPanel, UIRow, UIText } from './libs/ui.js';
import { hasRestriction } from '../../engine/scene/ObjectRestrictions.js';
import { applyMotion, applyMotionFile, armatureMotions, convertSkeleton, plainSkeletons } from './rigging/MotionTools.js';

// Motion for an armature, or the way in for a model whose skeleton is not one yet.
export function SidebarMotion( editor, run, report ) {

	const panel = new UIPanel().setPaddingTop( '8px' );
	const convert = new UIButton( 'Convert to Armature' ).onClick( () => run( () => convertSkeleton( editor, editor.selected ) ) );
	convert.dom.title = 'Pose, key and constrain this model’s own bones. Its mesh and clips are kept.';
	const convertRow = new UIRow().add( convert );

	const motion = new UIPanel();
	const picker = document.createElement( 'select' );
	picker.className = 'Select';
	picker.setAttribute( 'aria-label', 'Motion to apply' );
	const pickerRow = new UIRow().add( new UIText( 'Motion' ).setClass( 'Label' ) );
	pickerRow.dom.append( picker );
	const travel = document.createElement( 'input' );
	travel.type = 'checkbox';
	travel.checked = true;
	const label = document.createElement( 'label' );
	label.append( travel, ' Travel across the floor' );
	const travelRow = new UIRow();
	travelRow.dom.append( label );
	const file = document.createElement( 'input' );
	file.type = 'file';
	file.accept = '.bvh';
	file.hidden = true;
	let rig, sources = [];

	const describe = result => {

		const count = result.unmatched.length;
		report( 'Applied ' + ( result.clip.name || 'motion' ) + ' to ' + result.pairs.length + ' bones.' + ( count ? ' ' + count + ' had no match and hold their rest pose.' : '' ) );

	};
	const apply = new UIButton( 'Apply Motion' ).onClick( () => run( () => {

		const source = sources[ Number( picker.value ) ];
		if ( ! source ) throw new Error( 'Choose a motion from another armature.' );
		describe( applyMotion( editor, source.rig, source.clip, rig, { travel: travel.checked } ) );

	} ) );
	const open = new UIButton( 'Apply BVH File…' ).onClick( () => file.click() );
	file.onchange = async () => {

		const [ chosen ] = file.files, target = rig;
		file.value = '';
		if ( ! chosen ) return;
		const text = await chosen.text();
		run( () => describe( applyMotionFile( editor, text, target, { name: chosen.name.replace( /\.bvh$/i, '' ), travel: travel.checked } ) ) );

	};
	motion.add( pickerRow, travelRow, new UIRow().add( apply, open ) );
	motion.dom.append( file );
	panel.add( convertRow, motion );

	function update( selected ) {

		const object = editor.selected;
		const plain = ! selected && plainSkeletons( object ).length > 0;
		rig = selected;
		const locked = hasRestriction( rig ?? object, 'locked' ) || hasRestriction( rig ?? object, 'disabled' );
		convertRow.setDisplay( plain ? '' : 'none' );
		convert.setDisabled( locked );
		motion.setDisplay( rig && ! editor.viewTools?.armature.editing ? '' : 'none' );
		if ( ! rig ) return;
		const previous = sources[ Number( picker.value ) ]?.clip;
		sources = armatureMotions( editor.scene ).filter( entry => entry.rig !== rig );
		picker.replaceChildren( ...( sources.length ? sources.map( ( { rig, owner, clip }, index ) =>
			new Option( ( rig.name || owner.name || 'Armature' ) + ' · ' + ( clip.name || 'Motion' ), index ) ) : [ new Option( 'No motion on other armatures', '' ) ] ) );
		const kept = sources.findIndex( entry => entry.clip === previous );
		if ( kept >= 0 ) picker.value = kept;
		picker.disabled = ! sources.length;
		apply.setDisabled( locked || ! sources.length );
		open.setDisabled( locked );

	}
	return { panel, update };

}
