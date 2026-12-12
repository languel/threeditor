import { MathUtils } from 'three';
import { isProjector, upgradeProjectorScript } from '../../../engine/assets/Projector.js';
import { MultiCmdsCommand } from '../commands/MultiCmdsCommand.js?v=user-data-section-2';
import { SetScriptValueCommand } from '../commands/SetScriptValueCommand.js';
import { SetValueCommand } from '../commands/SetValueCommand.js';
import { hasRestriction } from '../../../engine/scene/ObjectRestrictions.js';
import { openProjectorCalibration } from './ProjectorCalibration.js?v=ray-calibration';
import { openUVWarpEditor } from './UVWarpEditor.js?v=warp-editor';
import { parseBourkeUVWarp, resolveUVWarp, validateUVWarp } from '../../../engine/modeling/UVWarp.js';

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
	const commands = [ command ];
	if ( id && isProjector( object ) ) {

		const script = editor.scripts[ object.uuid ]?.find( item => item.assetBehavior === 'projector' );
		if ( ! script ) throw new Error( 'Attach a projector behavior first.' );
		const upgraded = { ...script };
		upgradeProjectorScript( upgraded );
		if ( ! upgraded.source?.includes( 'function drawUVCalibration(' ) ) throw new Error( 'This projector behavior does not support UV calibration.' );
		if ( upgraded.source !== script.source ) commands.unshift( new SetScriptValueCommand( editor, object, script, 'source', upgraded.source ) );

	}
	return commands;

}

export function assignUVWarp( editor, object, id ) {

	if ( id && ! resolveUVWarp( editor.scene, id ) ) throw new Error( 'Calibration not found in the scene.' );
	const commands = assignment( editor, object, id );
	editor.execute( commands.length === 1 ? commands[ 0 ] : new MultiCmdsCommand( editor, commands ), 'Set UV calibration' );

}

export function putUVWarp( editor, { id, name, bourke, aspect, sourceAspect, warp }, object, label ) {

	const calibration = bourke !== undefined ? parseBourkeUVWarp( bourke, aspect, name, sourceAspect ) :
		validateUVWarp( { ...warp, name: name ?? warp?.name } );
	const scene = editor.scene;
	if ( id !== undefined && ! resolveUVWarp( scene, id ) ) throw new Error( 'Calibration not found in the scene.' );
	const key = id ?? MathUtils.generateUUID();
	const command = new SetValueCommand( editor, scene, 'userData', {
		...scene.userData, uvWarps: { ...scene.userData.uvWarps, [ key ]: calibration }
	} );
	command.updatable = false;
	editor.execute( object ? new MultiCmdsCommand( editor, [ command, ...assignment( editor, object, key ) ] ) : command, label ?? ( id ? 'Edit UV calibration' : 'Import UV calibration' ) );
	return { id: key, ...calibration };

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
	const create = browse.cloneNode();
	create.textContent = 'New Warp…';
	const edit = browse.cloneNode();
	edit.textContent = 'Edit Warp…';
	const download = browse.cloneNode();
	download.textContent = 'Export Warp';
	const bake = browse.cloneNode();
	bake.textContent = 'Bake Projector Warp…';
	const file = document.createElement( 'input' );
	file.type = 'file';
	file.accept = '.data,.txt,.bin,.json';
	file.hidden = true;
	const status = document.createElement( 'output' );
	status.setAttribute( 'role', 'status' );
	dom.append( summary, select, create, edit, download, bake, aspectRow, sourceRow, browse, file, status );
	let target;

	function update( object ) {

		target = object;
		dom.hidden = attach && ! supported( target );
		if ( dom.hidden ) return;
		const value = attach ? target.userData.uvWarp ?? '' : select.value;
		select.replaceChildren( ...uvWarpOptions( editor.scene, value ).map( ( [ id, name ] ) => new Option( name, id ) ) );
		select.value = value;
		const locked = attach && ( hasRestriction( target, 'locked' ) || hasRestriction( target, 'disabled' ) );
		select.disabled = create.disabled = browse.disabled = aspect.disabled = sourceAspect.disabled = locked;
		download.disabled = ! resolveUVWarp( editor.scene, select.value );
		edit.disabled = locked || download.disabled;
		bake.hidden = ! isProjector( target );
		bake.disabled = locked;

	}

	select.onchange = () => {

		if ( ! attach ) {

			edit.disabled = download.disabled = ! resolveUVWarp( editor.scene, select.value );
			return;

		}
		try {

			assignUVWarp( editor, target, select.value );
			status.textContent = '';

		} catch ( error ) {

			status.textContent = error.message;
			update( target );

		}

	};
	function open( id ) {

		const selected = target, sceneId = editor.scene.uuid;
		const before = resolveUVWarp( editor.scene, id );
		openUVWarpEditor( before, warp => {

			if ( editor.scene.uuid !== sceneId || ( selected && editor.objectByUuid( selected.uuid ) !== selected ) ||
				resolveUVWarp( editor.scene, id ) !== before ) throw new Error( 'The scene or calibration changed. Reopen the editor.' );
			const result = putUVWarp( editor, { id, warp }, attach && ! id ? selected : undefined, id ? 'Edit UV calibration' : 'Create UV calibration' );
			update( target );
			if ( ! attach ) {

				select.value = result.id;
				edit.disabled = download.disabled = false;

			}

		} );

	}
	create.onclick = () => open();
	edit.onclick = () => open( select.value );
	download.onclick = () => {

		const warp = resolveUVWarp( editor.scene, select.value );
		if ( warp ) editor.utils.saveString( JSON.stringify( warp, null, 2 ), warp.name + '.json' );

	};
	bake.onclick = () => {

		const projector = target;
		openProjectorCalibration( editor, projector, ( { samples, warp } ) => {

			putUVWarp( editor, { warp }, projector, 'Bake projector calibration' );
			status.textContent = 'Baked ' + samples + ' calibration vertices';

		} );

	};
	browse.onclick = () => file.click();
	file.onchange = async () => {

		const source = file.files[ 0 ];
		file.value = '';
		if ( ! source ) return;
		const selected = target, sceneId = editor.scene.uuid;
		const ratio = aspect.valueAsNumber, sourceRatio = sourceAspect.valueAsNumber;
		try {

			if ( source.size > 8 * 1024 * 1024 ) throw new Error( 'The calibration file must be under 8 MB.' );
			const spec = source.name.toLowerCase().endsWith( '.json' ) ?
				{ warp: JSON.parse( await source.text() ) } : { bourke: await source.arrayBuffer(), aspect: ratio, sourceAspect: sourceRatio };
			if ( editor.scene.uuid !== sceneId || ( selected && editor.objectByUuid( selected.uuid ) !== selected ) ) return;
			const name = source.name.replace( /\.[^.]+$/, '' );
			const imported = putUVWarp( editor, { ...spec, name: spec.warp?.name || name }, attach ? selected : undefined );
			update( target );
			if ( ! attach ) {

				select.value = imported.id;
				edit.disabled = download.disabled = false;

			}
			status.textContent = 'Imported ' + imported.name;

		} catch ( error ) {

			status.textContent = error.message;

		}

	};
	update();
	return { dom, update };

}
