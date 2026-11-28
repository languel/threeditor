import { SetValueCommand } from '../commands/SetValueCommand.js';
import { COMPOSITOR_DOMAIN, createCompositorGraph, planCompositor } from './CompositorNodes.js?v=editor-baseline';
import { bindGraphHistory } from './GraphWorkspace.js';
import { NodeGraphEditor } from './NodeGraphEditor.js?v=editor-baseline';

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
	for ( const button of [ newGraph, toggle, remove ] ) {

		button.type = 'button';
		button.className = 'Button';

	}
	newGraph.textContent = 'New Compositor';
	remove.textContent = 'Remove Graph';
	toolbar.append( newGraph, toggle, remove );
	const status = document.createElement( 'div' );
	status.className = 'node-graph-status';
	status.setAttribute( 'role', 'status' );
	const view = NodeGraphEditor( COMPOSITOR_DOMAIN, {
		onChange: ( graph, moved ) => setCompositorGraph( editor, graph, editor.scene.userData.compositorEnabled !== false, moved ? 'Move node' : 'Edit compositor' ),
		onError: message => { status.textContent = message; status.classList.add( 'is-error' ); }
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
			status.textContent = plan?.missing ?? ( graph ? 'Use Material Preview to see the composite.' : 'Create a graph to process the scene render.' );

		} catch ( error ) {

			view.setGraph( null, false, true );
			status.textContent = error.message;
			status.classList.add( 'is-error' );

		}

	}
	newGraph.onclick = () => setCompositorGraph( editor, createCompositorGraph(), true, 'Create compositor' );
	toggle.onclick = () => setCompositorGraph( editor, current, editor.scene.userData.compositorEnabled === false, 'Toggle compositor' );
	remove.onclick = () => setCompositorGraph( editor, null, false, 'Remove compositor' );
	const changed = object => { if ( object === editor.scene ) sync(); };
	editor.signals.objectChanged.add( changed );
	sync();
	editor.editWorkspace.mount( 'compositor', null, panel, () => {

		view.dispose();
		editor.signals.objectChanged.remove( changed );

	} );

}
