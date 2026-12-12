import { UIButton, UINumber, UIPanel, UIRow, UIText } from './libs/ui.js';
import { hasRestriction } from '../../engine/scene/ObjectRestrictions.js';
import { armatureOf } from '../../engine/rigging/Armature.js';
import { armaturePoses, findArmaturePose } from '../../engine/rigging/ArmaturePoseLibrary.js';
import { applyArmaturePose, removeArmaturePoseAsset, setArmaturePoseAsset } from './rigging/ArmaturePoseTools.js?v=user-data-section-2';

export function SidebarArmaturePoses( editor, run ) {

	const panel = new UIPanel().setPaddingTop( '8px' );
	let rig, active, rendered;
	const picker = document.createElement( 'select' );
	picker.className = 'Select';
	picker.setAttribute( 'aria-label', 'Saved armature pose' );
	const shelf = new UIRow().add( new UIText( 'Pose Library' ).setClass( 'Label' ) );
	shelf.dom.append( picker );
	const selectedOnly = document.createElement( 'input' );
	selectedOnly.type = 'checkbox';
	const label = document.createElement( 'label' );
	label.append( selectedOnly, ' Selected bones only' );
	const maskRow = new UIRow();
	maskRow.dom.append( label );
	function mask() {

		return selectedOnly.checked ? editor.selector.selection.filter( object => object.userData.armatureBone && armatureOf( object ) === rig ) : undefined;

	}
	const name = document.createElement( 'input' );
	name.className = 'Input';
	name.setAttribute( 'aria-label', 'Saved pose name' );
	const detail = new UIPanel();
	const nameRow = new UIRow().add( new UIText( 'Name' ).setClass( 'Label' ) );
	nameRow.dom.append( name );
	const factor = new UINumber( 1 ).setRange( 0, 1 ).setStep( .05 ).setPrecision( 2 ).setWidth( '56px' );
	factor.dom.setAttribute( 'aria-label', 'Pose blend factor' );
	const store = new UIButton( 'Save Pose' ).onClick( () => run( () => {

		active = setArmaturePoseAsset( editor, rig, { bones: mask() } ).id;
		update( rig );
		name.focus();
		name.select();

	} ) );
	const overwrite = new UIButton( 'Update Pose' ).onClick( () => run( () => setArmaturePoseAsset( editor, rig, { pose: active, bones: mask() } ) ) );
	const remove = new UIButton( 'Remove Pose' ).onClick( () => run( () => removeArmaturePoseAsset( editor, rig, active ) ) );
	function apply( flipped ) {

		run( () => {

			const weight = factor.getValue();
			const matched = applyArmaturePose( editor, rig, { pose: active, bones: mask(), factor: weight, flipped } );
			if ( weight && ! matched.length ) throw new Error( 'The pose has no matching editable bones.' );

		} );

	}
	const use = new UIButton( 'Apply Pose' ).onClick( () => apply( false ) );
	const flip = new UIButton( 'Apply Flipped' ).onClick( () => apply( true ) );
	detail.add( nameRow, new UIRow().add( overwrite, remove ), new UIRow().add( new UIText( 'Factor' ).setClass( 'Label' ), factor ), new UIRow().add( use, flip ) );
	panel.add( shelf, maskRow, new UIRow().add( store ), detail );

	function update( object ) {

		if ( rig !== object ) {

			active = undefined;
			selectedOnly.checked = false;
			factor.setValue( 1 );

		}
		rig = object;
		const poses = armaturePoses( rig );
		const pose = findArmaturePose( rig, active ) ?? poses[ 0 ];
		active = pose?.id;
		const editMode = editor.viewTools?.armature.editing;
		const locked = ! rig || hasRestriction( rig, 'locked' ) || hasRestriction( rig, 'disabled' );
		panel.setDisplay( rig && ! editMode ? '' : 'none' );
		detail.setDisplay( pose ? '' : 'none' );
		if ( rendered !== poses ) {

			picker.replaceChildren( ...( poses.length ? poses.map( item => new Option( item.name, item.id ) ) : [ new Option( 'No saved poses', '' ) ] ) );
			rendered = poses;

		}
		picker.value = active ?? '';
		picker.disabled = ! pose;
		if ( document.activeElement !== name ) name.value = pose?.name ?? '';
		name.disabled = locked;
		const missingSelection = mask()?.length === 0;
		for ( const button of [ store, overwrite, use, flip ] ) button.setDisabled( locked || missingSelection );
		remove.setDisabled( locked );

	}
	picker.onchange = () => { active = picker.value; update( rig ); };
	selectedOnly.onchange = () => update( rig );
	name.onchange = () => run( () => {

		if ( name.value.trim() !== findArmaturePose( rig, active )?.name ) setArmaturePoseAsset( editor, rig, { pose: active, name: name.value, capture: false } );

	} );
	name.onkeydown = event => { if ( event.key === 'Enter' ) name.blur(); };
	return { panel, update };

}
