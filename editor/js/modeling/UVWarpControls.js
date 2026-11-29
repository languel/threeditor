import { MathUtils } from 'three';
import { isProjector } from '../assets/Projector.js?v=warp-aspect';
import { MultiCmdsCommand } from '../commands/MultiCmdsCommand.js';
import { SetValueCommand } from '../commands/SetValueCommand.js';
import { hasRestriction } from '../ObjectRestrictions.js';
import { parseBourkeUVWarp, resolveUVWarp, validateUVWarp } from './UVWarp.js?v=warp-aspect';

export function uvWarpOptions( scene, value ) {

	const options = Object.entries( scene.userData.uvWarps ?? {} ).map( ( [ id, warp ] ) => [ id, warp.name ] );
	if ( value && ! resolveUVWarp( scene, value ) ) options.push( [ value, 'Missing calibration' ] );
	return [ [ '', 'None' ], ...options ];

}

function supported( object ) {

	return object?.isCamera || isProjector( object );

}

function assignment( editor, object, id ) {

	if ( ! supported( object ) || hasRestriction( object, 'locked' ) || hasRestriction( object, 'disabled' ) ) {

		throw new Error( 'Choose an editable camera or projector.' );

	}
	const data = { ...object.userData };
	if ( id ) data.uvWarp = id;
	else delete data.uvWarp;
	const command = new SetValueCommand( editor, object, 'userData', data );
	command.updatable = false;
	return command;

}

export function assignUVWarp( editor, object, id ) {

	if ( id && ! resolveUVWarp( editor.scene, id ) ) throw new Error( 'Calibration not found in the scene.' );
	editor.execute( assignment( editor, object, id ), 'Set UV calibration' );

}

export function putUVWarp( editor, { name, bourke, aspect, sourceAspect, warp }, object ) {

	const calibration = bourke !== undefined ? parseBourkeUVWarp( bourke, aspect, name, sourceAspect ) :
		validateUVWarp( { ...warp, name: name ?? warp?.name } );
	const id = MathUtils.generateUUID();
	const scene = editor.scene;
	const command = new SetValueCommand( editor, scene, 'userData', {
		...scene.userData, uvWarps: { ...scene.userData.uvWarps, [ id ]: calibration }
	} );
	command.updatable = false;
	editor.execute( object ? new MultiCmdsCommand( editor, [ command, assignment( editor, object, id ) ] ) : command, 'Import UV calibration' );
	return { id, ...calibration };

}

export function createUVWarpControls( editor, attach = true ) {

	const dom = document.createElement( 'details' );
	dom.className = 'Panel';
	const summary = document.createElement( 'summary' );
	summary.textContent = 'UV Calibration';
	const select = document.createElement( 'select' );
	select.setAttribute( 'aria-label', 'UV calibration' );
	const aspectRow = document.createElement( 'label' );
	aspectRow.className = 'Row';
	const aspect = document.createElement( 'input' );
	aspect.type = 'number';
	aspect.min = .01;
	aspect.step = 'any';
	aspect.style.width = '5em';
	aspect.value = 16 / 9;
	aspectRow.append( 'Bourke mesh aspect ', aspect );
	const sourceRow = aspectRow.cloneNode( false );
	const sourceAspect = aspect.cloneNode( false );
	sourceAspect.min = 0;
	sourceAspect.max = 16;
	sourceAspect.value = 0;
	sourceRow.append( 'Camera source aspect (0 = auto) ', sourceAspect );
	const browse = document.createElement( 'button' );
	browse.type = 'button';
	browse.className = 'Button';
	browse.textContent = 'Import Warp…';
	const file = document.createElement( 'input' );
	file.type = 'file';
	file.accept = '.data,.txt,.bin,.json';
	file.hidden = true;
	const status = document.createElement( 'output' );
	status.setAttribute( 'role', 'status' );
	dom.append( summary );
	if ( attach ) dom.append( select );
	dom.append( aspectRow, sourceRow, browse, file, status );
	let target;

	function update( object ) {

		target = object;
		dom.hidden = attach && ! supported( target );
		if ( dom.hidden || ! attach ) return;
		const value = target.userData.uvWarp ?? '';
		select.replaceChildren( ...uvWarpOptions( editor.scene, value ).map( ( [ id, name ] ) => new Option( name, id ) ) );
		select.value = value;
		select.disabled = browse.disabled = aspect.disabled = sourceAspect.disabled = hasRestriction( target, 'locked' ) || hasRestriction( target, 'disabled' );

	}

	select.onchange = () => {

		try {

			assignUVWarp( editor, target, select.value );
			status.textContent = '';

		} catch ( error ) {

			status.textContent = error.message;
			update( target );

		}

	};
	browse.onclick = () => file.click();
	file.onchange = async () => {

		const source = file.files[ 0 ];
		file.value = '';
		if ( ! source ) return;
		const selected = target, scene = editor.scene, ratio = aspect.valueAsNumber, sourceRatio = sourceAspect.valueAsNumber;
		try {

			if ( source.size > 8 * 1024 * 1024 ) throw new Error( 'The calibration file must be under 8 MB.' );
			const spec = source.name.toLowerCase().endsWith( '.json' ) ?
				{ warp: JSON.parse( await source.text() ) } : { bourke: await source.arrayBuffer(), aspect: ratio, sourceAspect: sourceRatio };
			if ( editor.scene !== scene || ( selected && ! scene.getObjectByProperty( 'uuid', selected.uuid ) ) ) return;
			const name = source.name.replace( /\.[^.]+$/, '' );
			const imported = putUVWarp( editor, { ...spec, name: spec.warp?.name || name }, attach ? selected : undefined );
			status.textContent = 'Imported ' + imported.name;

		} catch ( error ) {

			status.textContent = error.message;

		}

	};
	return { dom, update };

}
