import { Euler, Matrix4, Vector3 } from 'three';
import { MultiCmdsCommand } from '../commands/MultiCmdsCommand.js?v=user-data-section-2';
import { SetPositionCommand } from '../commands/SetPositionCommand.js';
import { SetRotationCommand } from '../commands/SetRotationCommand.js';
import { SetScaleCommand } from '../commands/SetScaleCommand.js';
import { hasRestriction } from '../../../engine/scene/ObjectRestrictions.js';

export function findMovieReconstruction( scene, strip ) {

	let latest;
	scene.traverse( object => {

		const meta = object.userData.movieReconstruction;
		if ( meta?.strip === strip && object.getObjectByProperty( 'uuid', meta.camera )?.isPerspectiveCamera ) latest = object;

	} );
	return latest;

}

export function reconstructionLandmarks( group ) {

	const list = [];
	const meta = group?.userData.movieReconstruction;
	const guides = meta?.guide && group.getObjectByProperty( 'uuid', meta.guide );
	guides?.traverse( object => { if ( object.userData.movieFeature?.strip === meta.strip ) list.push( object ); } );
	return list;

}

export function alignMovieReconstruction( editor, group, { origin, axis, floor, distance } ) {

	if ( ! group?.userData.movieReconstruction || hasRestriction( group, 'locked' ) || hasRestriction( group, 'disabled' ) ) {

		throw new Error( 'Choose an editable reconstruction group.' );

	}
	if ( editor.timeline?.recording ) throw new Error( 'Stop timeline recording before aligning a reconstruction.' );
	const landmarks = new Map( reconstructionLandmarks( group ).map( object => [ object.uuid, object ] ) );
	const ids = [ origin, axis, floor ];
	if ( new Set( ids ).size !== 3 || ids.some( id => ! landmarks.has( id ) ) ) throw new Error( 'Choose three different landmarks from this reconstruction.' );
	if ( distance !== undefined && ( ! Number.isFinite( distance ) || distance <= 0 || distance > 1e6 ) ) {

		throw new Error( 'Enter a positive distance in scene units.' );

	}
	const scale = group.scale.clone();
	const [ zero, along, across ] = ids.map( id =>
		group.worldToLocal( landmarks.get( id ).getWorldPosition( new Vector3() ) ).multiply( scale ) );
	const x = along.sub( zero ), z = across.sub( zero );
	const length = x.length();
	const span = z.length();
	if ( ! Number.isFinite( length + span ) || length <= 1e-12 || span <= 1e-12 ) throw new Error( 'Choose landmarks that are separated in the scene.' );
	x.divideScalar( length );
	z.addScaledVector( x, -z.dot( x ) );
	if ( z.length() < span * .001 ) throw new Error( 'Choose a floor landmark away from the origin and X axis line.' );
	z.normalize();
	const y = new Vector3().crossVectors( z, x );
	const rotation = new Matrix4().makeBasis( x, y, z ).transpose();
	const multiplier = distance === undefined ? 1 : distance / length;
	const position = zero.multiplyScalar( -multiplier ).applyMatrix4( rotation );
	const euler = new Euler().setFromRotationMatrix( rotation, group.rotation.order );
	scale.multiplyScalar( multiplier );
	const commands = [
		new SetPositionCommand( editor, group, position ),
		new SetRotationCommand( editor, group, euler ),
		new SetScaleCommand( editor, group, scale )
	];
	editor.execute( new MultiCmdsCommand( editor, commands ), 'Align movie reconstruction' );
	return { group: group.uuid, origin, axis, floor, distance: distance ?? length };

}

export function openMovieAlignment( editor, group, report ) {

	const landmarks = reconstructionLandmarks( group );
	if ( landmarks.length < 3 ) throw new Error( 'Reconstruct at least three landmarks before aligning.' );
	const dialog = document.createElement( 'dialog' );
	dialog.className = 'project-save-dialog';
	dialog.setAttribute( 'aria-label', 'Align Reconstruction' );
	const form = document.createElement( 'form' );
	const title = document.createElement( 'h2' );
	title.textContent = 'Align Reconstruction';
	form.append( title );
	function field( text, input ) {

		const label = document.createElement( 'label' );
		label.className = 'Row';
		label.append( text, input );
		form.append( label );
		return input;

	}
	function pick( label, index ) {

		const select = document.createElement( 'select' );
		select.replaceChildren( ...landmarks.map( object => new Option( object.name, object.uuid ) ) );
		select.selectedIndex = index;
		return field( label, select );

	}
	const origin = pick( 'Origin', 0 );
	const axis = pick( 'Positive X', 1 );
	const floor = pick( 'Floor toward +Z', 2 );
	const distance = field( 'Origin-to-X Distance', document.createElement( 'input' ) );
	Object.assign( distance, { type: 'number', min: .0001, max: 1e6, step: 'any', placeholder: 'Keep scale' } );
	const status = document.createElement( 'output' );
	status.setAttribute( 'role', 'status' );
	const actions = document.createElement( 'div' );
	actions.className = 'project-save-actions';
	const cancel = document.createElement( 'button' );
	cancel.type = 'button';
	cancel.textContent = 'Cancel';
	cancel.onclick = () => dialog.close();
	const apply = document.createElement( 'button' );
	apply.type = 'submit';
	apply.textContent = 'Align';
	actions.append( cancel, apply );
	form.append( status, actions );
	form.onsubmit = event => {

		event.preventDefault();
		try {

			if ( editor.objectByUuid( group.uuid ) !== group ) throw new Error( 'The reconstruction is no longer in the scene.' );
			alignMovieReconstruction( editor, group, {
				origin: origin.value, axis: axis.value, floor: floor.value,
				distance: distance.value ? distance.valueAsNumber : undefined
			} );
			dialog.close();
			report( 'Reconstruction aligned' );

		} catch ( error ) {

			status.textContent = error.message;

		}

	};
	dialog.onclose = () => dialog.remove();
	dialog.append( form );
	document.body.append( dialog );
	dialog.showModal();

}
