import { glyphButton } from '../modeling/ModelControls.js?v=launch';
import { createUVWarpControls, uvWarpOptions } from '../modeling/UVWarpControls.js?v=midiparams';
import { SetValueCommand } from '../commands/SetValueCommand.js';
import { activeCompositorGraph, COMPOSITOR_DOMAIN, COMPOSITOR_VIEWER, compositorClipPaths, compositorImagePaths, createCompositorGraph, isCompositorUVMap, planCompositor } from '../../../engine/nodes/CompositorNodes.js';
import { bindGraphHistory } from './GraphWorkspace.js?v=midiparams';
import { NodeGraphEditor } from './NodeGraphEditor.js?v=launch';
import { isImageAsset, storeSourceFiles } from '../ProjectAssets.js';
import { movieLandmarkOptions, movieTrackOptions } from '../../../engine/nodes/MovieTrackNodes.js';
import { moviePlaneOptions } from '../../../engine/animation/MoviePlanes.js';

export function setCompositorGraph( editor, graph, enabled = true, label = 'Edit compositor' ) {

	const data = { ...editor.scene.userData };
	if ( graph ) {

		planCompositor( graph );
		data.compositorGraph = graph;
		data.compositorEnabled = enabled;

	} else {

		delete data.compositorGraph;
		delete data.compositorEnabled;

	}
	const command = new SetValueCommand( editor, editor.scene, 'userData', data );
	command.updatable = false;
	if ( ! enabled || ! graph?.nodes.some( node => node.id === editor.compositorViewer && node.type === COMPOSITOR_VIEWER ) ) {

		setCompositorPreview( editor );

	}
	editor.execute( command, label );

}

export function setCompositorPreview( editor, viewer ) {

	if ( viewer && ! activeCompositorGraph( editor.scene )?.nodes?.some( node => node.type === COMPOSITOR_VIEWER && node.id === viewer ) ) {

		throw new Error( 'Choose a Viewer in the enabled compositor graph.' );

	}
	if ( editor.compositorViewer === viewer ) return;
	editor.compositorViewer = viewer;
	editor.signals.compositorPreviewChanged.dispatch();

}

export function openCompositor( editor ) {

	const panel = document.createElement( 'div' );
	panel.className = 'node-domain-editor';
	const toolbar = document.createElement( 'div' );
	toolbar.className = 'node-graph-toolbar node-domain-target editor-2d-header';
	const newGraph = document.createElement( 'button' );
	const toggle = document.createElement( 'button' );
	const remove = document.createElement( 'button' );
	const importImage = document.createElement( 'button' );
	const output = document.createElement( 'select' );
	output.setAttribute( 'aria-label', 'Compositor viewport output' );
	const file = document.createElement( 'input' );
	file.type = 'file';
	file.accept = 'image/*,.exr';
	file.hidden = true;
	for ( const button of [ newGraph, toggle, remove, importImage ] ) {

		button.type = 'button';
		button.className = 'Button';

	}
	newGraph.textContent = 'New Compositor';
	glyphButton( remove, 'Remove Graph', 'delete' );
	importImage.textContent = 'Import Image…';
	importImage.title = 'Import a color image or UV map';
	toolbar.append( newGraph, importImage, toggle, output, remove, file );
	const status = document.createElement( 'div' );
	status.className = 'node-graph-status';
	status.setAttribute( 'role', 'status' );
	const view = NodeGraphEditor( COMPOSITOR_DOMAIN, {
		onChange: ( graph, moved ) => setCompositorGraph( editor, graph, editor.scene.userData.compositorEnabled !== false, moved ? 'Move node' : 'Edit compositor' ),
		onError: message => { status.textContent = message; status.classList.add( 'is-error' ); },
		inputOptions( spec, path ) {

			if ( spec.movieClip ) {

				const options = [ [ '', 'Choose strip…' ] ];
				for ( const strip of editor.scene.userData.movieSequence?.strips ?? [] ) {

					if ( strip.kind !== 'audio' ) options.push( [ strip.id, strip.name ] );

				}
				if ( path && ! options.some( ( [ id ] ) => id === path ) ) options.push( [ path, 'Missing strip' ] );
				return options;

			}
			if ( spec.compositorObject ) {

				const objects = [ [ '', 'Choose object…' ] ];
				editor.scene.traverse( object => {

					if ( object !== editor.scene && ! object.userData.runtimeOnly ) objects.push( [ object.uuid, object.name || object.type ] );

				} );
				if ( path && ! objects.some( ( [ id ] ) => id === path ) ) objects.push( [ path, 'Missing object' ] );
				return objects;

			}
			if ( spec.uvWarp ) return uvWarpOptions( editor.scene, path );
			if ( spec.movieLandmark ) return movieLandmarkOptions( editor.scene, path );
			if ( spec.movieTrack ) return movieTrackOptions( editor.scene, path );
			if ( spec.moviePlane ) return moviePlaneOptions( editor.scene.userData.movieSequence, path );
			if ( ! spec.projectImage && ! spec.projectUVMap ) return;
			const options = [ [ '', spec.projectUVMap ? 'Choose UV map…' : 'Choose image…' ] ];
			for ( const [ key, { file } ] of editor.sourceFiles ) {

				const supported = spec.projectUVMap ? isCompositorUVMap( key ) : ! /\.exr$/i.test( key ) && isImageAsset( file );
				if ( supported ) options.push( [ key, key ] );

			}
			if ( path && ! options.some( ( [ key ] ) => key === path ) ) options.push( [ path, 'Missing · ' + path ] );
			return options;

		}
	} );
	const calibration = createUVWarpControls( editor, false );
	toolbar.append( view.toolbar, remove );
	panel.append( toolbar, calibration.dom, view.dom, status );
	bindGraphHistory( editor, panel );
	let current;

	function sync() {

		calibration.update();
		const { compositorGraph: graph, compositorEnabled: enabled } = editor.scene.userData;
		const reset = ! current || ! graph;
		current = graph;
		newGraph.hidden = !! graph;
		view.hidden = toggle.hidden = remove.hidden = ! graph;
		const viewers = graph?.nodes?.filter?.( node => node.type === COMPOSITOR_VIEWER ) ?? [];
		output.replaceChildren( new Option( 'Composite', '' ), ...viewers.map( node => new Option( node.values?.name || 'Viewer', node.id ) ) );
		output.hidden = ! viewers.length;
		output.disabled = enabled === false;
		if ( editor.compositorViewer && ( enabled === false || ! viewers.some( node => node.id === editor.compositorViewer ) ) ) setCompositorPreview( editor );
		output.value = editor.compositorViewer ?? '';
		toggle.textContent = enabled === false ? 'Enable' : 'Disable';
		status.classList.remove( 'is-error' );
		try {

			const plan = graph && planCompositor( graph, editor.compositorViewer );
			view.setGraph( graph ?? null, true, reset );
			const paths = new Set( [ ...compositorImagePaths( plan ), ...compositorClipPaths( plan, editor.scene.userData.movieSequence ) ] );
			const missing = [ ...paths ].filter( path => ! editor.sourceFiles.has( path ) );
			status.classList.toggle( 'is-error', missing.length > 0 );
			status.textContent = plan?.missing ?? ( missing.length ? 'Missing compositor files: ' + missing.join( ', ' ) :
				graph ? 'Use Material Preview to see the composite.' : 'Create a graph to process the scene render.' );

		} catch ( error ) {

			view.setGraph( null, false, true );
			status.textContent = error.message;
			status.classList.add( 'is-error' );

		}

	}
	output.onchange = () => setCompositorPreview( editor, output.value || undefined );
	importImage.onclick = () => file.click();
	file.onchange = () => {

		const image = file.files[ 0 ];
		file.value = '';
		if ( image && ( isImageAsset( image ) || isCompositorUVMap( image.name ) ) ) storeSourceFiles( editor, { [ image.name.replaceAll( /[\\/]/g, '_' ) ]: image } );

	};
	newGraph.onclick = () => setCompositorGraph( editor, createCompositorGraph(), true, 'Create compositor' );
	toggle.onclick = () => setCompositorGraph( editor, current, editor.scene.userData.compositorEnabled === false, 'Toggle compositor' );
	remove.onclick = () => setCompositorGraph( editor, null, false, 'Remove compositor' );
	const changed = ( object, key ) => { if ( object === editor.scene || key === 'name' ) sync(); };
	editor.signals.objectChanged.add( changed );
	editor.signals.assetsChanged.add( sync );
	editor.signals.sceneGraphChanged.add( sync );
	editor.signals.compositorPreviewChanged.add( sync );
	sync();
	editor.editWorkspace.mount( 'compositor', null, panel, () => {

		view.dispose();
		editor.signals.objectChanged.remove( changed );
		editor.signals.assetsChanged.remove( sync );
		editor.signals.sceneGraphChanged.remove( sync );
		editor.signals.compositorPreviewChanged.remove( sync );
		setCompositorPreview( editor );

	} );

}
