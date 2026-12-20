import { UIRow, UISelect, UIText, UIButton, UINumber } from './libs/ui.js';
import { SetValueCommand } from './commands/SetValueCommand.js';
import { frameCamera } from '../../engine/camera/Framing.js';

export function cameraFraming( editor, container ) {

	const rows = [];
	function row( label, control ) {

		const line = new UIRow().add( new UIText( label ).setClass( 'Label' ), control );
		control.dom.setAttribute( 'aria-label', label );
		container.add( line );
		rows.push( line );
		return control;

	}
	const target = row( 'Frame target', new UISelect() );
	const part = row( 'Frame point', new UISelect() );
	const mode = row( 'Tracking', new UISelect().setOptions( { free: 'Free', steady: 'Keep in frame', follow: 'Follow' } ) );
	const height = row( 'Frame height', new UINumber().setRange( 0, 10000 ).setPrecision( 2 ) );
	height.dom.title = 'Visible height in scene units. Zero fits the target automatically.';
	const action = new UIButton( 'Frame now' );
	rows[ 3 ].add( action );
	function change( field, value ) {

		const camera = editor.selected;
		if ( ! camera?.isCamera ) return;
		const framing = { ...camera.userData.framing, [ field ]: value };
		if ( field === 'target' ) {

			const subject = editor.scene.getObjectByProperty( 'uuid', value );
			framing.part = subject?.getFramingTargets?.().body ? 'body' : 'bounds';
			framing.height = 0;

		}
		editor.execute( new SetValueCommand( editor, camera, 'userData', { ...camera.userData, framing } ), 'Change camera framing' );

	}
	target.onChange( () => change( 'target', target.getValue() ) );
	part.onChange( () => change( 'part', part.getValue() ) );
	mode.onChange( () => change( 'mode', mode.getValue() ) );
	height.onChange( () => change( 'height', height.getValue() ) );
	target.dom.ondragover = event => { if ( event.dataTransfer.types.includes( 'application/x-threeditor-object' ) ) event.preventDefault(); };
	target.dom.ondrop = event => {

		const id = event.dataTransfer.getData( 'application/x-threeditor-object' );
		if ( ! id || ! Array.from( target.dom.options ).some( o => o.value === id ) ) return;
		event.preventDefault(); event.stopPropagation();
		change( 'target', id );

	};
	action.onClick( () => {

		const camera = editor.selected;
		if ( frameCamera( editor.scene, camera, true, editor.controls.getCenter( camera ) ) ) editor.signals.objectChanged.dispatch( camera );

	} );
	function refresh( camera ) {

		const spec = camera?.userData.framing || {};
		rows.forEach( ( r, i ) => r.setDisplay( camera?.isCamera && ( ! i || spec.target ) ? '' : 'none' ) );
		if ( ! camera?.isCamera ) return;
		const objects = { '': 'None' };
		editor.scene.traverse( o => {

			if ( o !== editor.scene && ! o.isCamera && ! o.isHelper && ! o.userData.runtimeOnly ) objects[ o.uuid ] = o.name || o.type;

		} );
		target.setOptions( objects ).setValue( spec.target || '' );
		const points = { bounds: 'Whole object', origin: 'Origin' };
		const subject = editor.scene.getObjectByProperty( 'uuid', spec.target );
		for ( const [ id, info ] of Object.entries( subject?.getFramingTargets?.() || {} ) ) points[ id ] = info.label || id;
		part.setOptions( points ).setValue( spec.part || 'bounds' );
		mode.setValue( spec.mode || 'free' );
		height.setValue( spec.height || 0 );

	}
	editor.signals.sceneGraphChanged.add( () => { if ( editor.selected?.isCamera ) refresh( editor.selected ); } );
	return refresh;

}
