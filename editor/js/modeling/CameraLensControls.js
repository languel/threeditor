import { SetValueCommand } from '../commands/SetValueCommand.js';
import { hasRestriction } from '../../../engine/scene/ObjectRestrictions.js';
import { LENS_PROJECTIONS } from '../../../engine/nodes/LensProjection.js';
import { cameraLensFields, cameraLensSettings } from '../../../engine/modeling/CameraLens.js';

export function setCameraLens( editor, camera, changes ) {

	if ( ! camera?.isPerspectiveCamera || hasRestriction( camera, 'locked' ) || hasRestriction( camera, 'disabled' ) ) {

		throw new Error( 'Choose an editable perspective camera.' );

	}
	const lens = cameraLensSettings( { ...camera.userData.cameraLens, ...changes } );
	const command = new SetValueCommand( editor, camera, 'userData', { ...camera.userData, cameraLens: lens } );
	command.updatable = false;
	editor.execute( command, 'Set camera lens' );
	return lens;

}

export function createCameraLensControls( editor ) {

	const dom = document.createElement( 'details' );
	dom.className = 'Panel';
	const summary = document.createElement( 'summary' );
	summary.textContent = 'Lens Projection';
	dom.append( summary );
	const projection = document.createElement( 'select' );
	projection.setAttribute( 'aria-label', 'Lens Projection' );
	projection.replaceChildren( ...LENS_PROJECTIONS.map( name => new Option( name, name ) ) );
	dom.append( projection );
	const status = document.createElement( 'output' );
	status.setAttribute( 'role', 'status' );
	let camera;
	function apply( changes ) {

		try {

			setCameraLens( editor, camera, changes );
			status.textContent = '';

		} catch ( error ) {

			status.textContent = error.message;
			update( camera );

		}

	}
	projection.onchange = () => apply( { projection: projection.value } );
	const fields = cameraLensFields.map( ( [ key, title, , min, max ] ) => {

		const row = document.createElement( 'label' );
		row.className = 'Row';
		const input = document.createElement( 'input' );
		input.type = 'number';
		input.step = 'any';
		input.min = min;
		input.max = max;
		input.setAttribute( 'aria-label', title );
		row.append( title, input );
		dom.append( row );
		input.onchange = () => apply( { [ key ]: input.valueAsNumber } );
		return { key, row, input };

	} );
	dom.append( status );
	function update( object ) {

		camera = object;
		dom.hidden = ! camera?.isPerspectiveCamera;
		if ( dom.hidden ) return;
		let lens;
		try { lens = cameraLensSettings( camera.userData.cameraLens ); }
		catch { lens = cameraLensSettings(); }
		projection.value = lens.projection;
		const locked = hasRestriction( camera, 'locked' ) || hasRestriction( camera, 'disabled' );
		const model = lens.projection;
		const spherical = model === 'Equirectangular' || model === 'Central Cylindrical';
		const equisolid = model === 'Fisheye Equisolid (Blender)';
		const polynomial = model === 'Fisheye Polynomial (Blender)';
		const visibility = {
			hFov: spherical, vFov: spherical, lensFov: model.startsWith( 'Fisheye' ),
			sensorWidth: equisolid || polynomial, sensorHeight: equisolid || polynomial, focalLength: equisolid
		};
		projection.disabled = locked;
		for ( const { key, row, input } of fields ) {

			const visible = visibility[ key ] ?? ( key.startsWith( 'blenderK' ) ? polynomial :
				! key.startsWith( 'lensK' ) || model === 'Fisheye Polynomial' );
			row.hidden = model === 'Perspective' || ! visible;
			input.disabled = locked;
			input.value = lens[ key ];

		}

	}
	return { dom, update };

}
