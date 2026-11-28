import { SetValueCommand } from '../commands/SetValueCommand.js';
import { COMPOSITOR_DOMAIN, compositorImagePaths, createCompositorGraph, planCompositor } from './CompositorNodes.js?v=compositor-depth';
import { bindGraphHistory } from './GraphWorkspace.js';
import { NodeGraphEditor } from './NodeGraphEditor.js?v=compositor-depth';
import { isImageAsset, storeSourceFiles } from '../ProjectAssets.js';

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
	editor.execute( command, label );

}

export function openCompositor( editor ) {

	const panel = document.createElement( 'div' );
	panel.className = 'node-domain-editor';
	const toolbar = document.createElement( 'div' );
	toolbar.className = 'node-graph-toolbar node-domain-target';
	const newGraph = document.createElement( 'button' );
	const toggle = document.createElement( 'button' );
	const remove = document.createElement( 'button' );
	const importImage = document.createElement( 'button' );
	const file = document.createElement( 'input' );
	file.type = 'file';
	file.accept = 'image/*';
	file.hidden = true;
	for ( const button of [ newGraph, toggle, remove, importImage ] ) {

		button.type = 'button';
		button.className = 'Button';

	}
	newGraph.textContent = 'New Compositor';
	remove.textContent = 'Remove Graph';
	importImage.textContent = 'Import Image…';
	toolbar.append( newGraph, importImage, toggle, remove, file );
	const status = document.createElement( 'div' );
	status.className = 'node-graph-status';
	status.setAttribute( 'role', 'status' );
	const view = NodeGraphEditor( COMPOSITOR_DOMAIN, {
		onChange: ( graph, moved ) => setCompositorGraph( editor, graph, editor.scene.userData.compositorEnabled !== false, moved ? 'Move node' : 'Edit compositor' ),
		onError: message => { status.textContent = message; status.classList.add( 'is-error' ); },
		inputOptions( spec, path ) {

			if ( ! spec.projectImage ) return;
			const options = [ [ '', 'Choose image…' ] ];
			for ( const [ key, { file } ] of editor.sourceFiles ) if ( isImageAsset( file ) ) options.push( [ key, key ] );
			if ( path && ! options.some( ( [ key ] ) => key === path ) ) options.push( [ path, 'Missing · ' + path ] );
			return options;

		}
	} );
	panel.append( toolbar, view.dom, status );
	bindGraphHistory( editor, panel );
	let current;

	function sync() {

		const { compositorGraph: graph, compositorEnabled: enabled } = editor.scene.userData;
		const reset = ! current || ! graph;
		current = graph;
		newGraph.hidden = !! graph;
		view.dom.hidden = toggle.hidden = remove.hidden = ! graph;
		toggle.textContent = enabled === false ? 'Enable' : 'Disable';
		status.classList.remove( 'is-error' );
		try {

			const plan = graph && planCompositor( graph );
			view.setGraph( graph ?? null, true, reset );
			const missing = [ ...compositorImagePaths( plan ) ].filter( path => ! editor.sourceFiles.has( path ) );
			status.classList.toggle( 'is-error', missing.length > 0 );
			status.textContent = plan?.missing ?? ( missing.length ? 'Missing image files: ' + missing.join( ', ' ) :
				graph ? 'Use Material Preview to see the composite.' : 'Create a graph to process the scene render.' );

		} catch ( error ) {

			view.setGraph( null, false, true );
			status.textContent = error.message;
			status.classList.add( 'is-error' );

		}

	}
	importImage.onclick = () => file.click();
	file.onchange = () => {

		const image = file.files[ 0 ];
		file.value = '';
		if ( image && isImageAsset( image ) ) storeSourceFiles( editor, { [ image.name.replaceAll( /[\\/]/g, '_' ) ]: image } );

	};
	newGraph.onclick = () => setCompositorGraph( editor, createCompositorGraph(), true, 'Create compositor' );
	toggle.onclick = () => setCompositorGraph( editor, current, editor.scene.userData.compositorEnabled === false, 'Toggle compositor' );
	remove.onclick = () => setCompositorGraph( editor, null, false, 'Remove compositor' );
	const changed = object => { if ( object === editor.scene ) sync(); };
	editor.signals.objectChanged.add( changed );
	editor.signals.assetsChanged.add( sync );
	sync();
	editor.editWorkspace.mount( 'compositor', null, panel, () => {

		view.dispose();
		editor.signals.objectChanged.remove( changed );
		editor.signals.assetsChanged.remove( sync );

	} );

}
