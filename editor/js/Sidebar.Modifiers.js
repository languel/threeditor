import { UIPanel } from './libs/ui.js';
import { modelButton } from './modeling/ModelControls.js?v=asset-picker-glyphs';
import { MODIFIERS, canModify, createModifier, setModifierStack, applyModifier, evaluateModifiers, modifierSource } from './modeling/Modifiers.js?v=user-data-section-2';
import { GEOMETRY_MODIFIER } from '../../engine/nodes/GeometryNodes.js';
import { hasRestriction } from '../../engine/scene/ObjectRestrictions.js';

// Labels and input ranges for modifier settings that need more than the key.
const PARAMS = {
	SUBDIVIDE: { level: { label: 'Levels', min: 0, max: 6, step: 1 }, smooth: { label: 'Smooth (Catmull-Clark)' } },
	REMESH: { voxelSize: { label: 'Voxel size', min: .0001, step: .01 }, quads: { label: 'Quads (off: triangles)' }, smooth: { label: 'Smoothing passes', min: 0, max: 10, step: 1 } },
	DECIMATE: { ratio: { label: 'Ratio', min: .01, max: 1, step: .05 } }
};

export function SidebarModifiers( editor ) {

	const panel = new UIPanel();
	panel.dom.className = 'modifier-panel';
	const status = document.createElement( 'p' ); status.setAttribute( 'role', 'status' );
	const body = document.createElement( 'div' ); panel.dom.append( status, body );
	function run( action ) { try { status.textContent = ''; action(); } catch ( error ) { status.textContent = error.message; } }

	// Live preview: while a value is being typed or scrubbed, the viewport shows
	// the evaluated stack without touching history. `change` commits it.
	let preview = null, pending = null;
	function showPreview( object, stack ) {

		const frame = pending?.frame;
		pending = { object, stack, frame };
		if ( frame ) return;
		pending.frame = requestAnimationFrame( () => {

			const { object, stack } = pending; pending = null;
			if ( object !== editor.selected || ! object.parent ) return;
			let geometry;
			try { geometry = evaluateModifiers( modifierSource( object ), stack, object.isMesh, { scene: editor.scene, host: object } ); }
			catch ( error ) { status.textContent = error.message; return; }
			status.textContent = '';
			if ( preview && ( preview.object !== object || object.geometry !== preview.geometry ) ) endPreview();
			if ( ! preview ) preview = { object, original: object.geometry };
			else preview.geometry?.dispose();
			preview.geometry = geometry;
			preview.stack = stack;
			object.geometry = geometry;
			preview.drawing = true;
			try { editor.signals.geometryChanged.dispatch( object ); }
			finally { preview.drawing = false; }

		} );

	}
	// Put the committed geometry back, unless something else (an undo) has
	// already replaced the preview.
	function endPreview() {

		if ( pending?.frame ) cancelAnimationFrame( pending.frame );
		pending = null;
		if ( ! preview ) return;
		const { object, original, geometry } = preview;
		preview = null;
		if ( object.geometry !== geometry ) return;
		object.geometry = original;
		geometry.dispose();
		editor.signals.geometryChanged.dispatch( object );

	}
	function draw() {

		if ( preview?.drawing ) return;
		body.replaceChildren();
		const object = editor.selected;
		if ( ! canModify( object ) ) return;
		const locked = hasRestriction( object, 'locked' );
		const disabled = hasRestriction( object, 'disabled' );
		const add = document.createElement( 'select' ); add.className = 'Select'; add.setAttribute( 'aria-label', 'Add modifier' );
		add.append( new Option( 'Add modifier…', '' ) );
		for ( const [ type, def ] of Object.entries( MODIFIERS ) ) {

			if ( def.curveOnly && ! object.isLine || def.meshOnly && ! object.isMesh ) continue;
			const option = new Option( def.name, type );
			option.disabled = disabled && type === GEOMETRY_MODIFIER;
			add.append( option );

		}
		add.disabled = locked;
		body.append( add );
		const stack = object.userData.modifiers || [];
		function openGraph( id ) {

			if ( editor.editWorkspace.open( 'nodes' ) ) editor.geometryNodesEditor?.selectModifier( id );

		}
		add.onchange = () => run( () => {

			const modifier = createModifier( add.value );
			setModifierStack( editor, object, [ ...stack, modifier ], undefined, 'Add modifier' );
			if ( modifier.type === GEOMETRY_MODIFIER ) openGraph( modifier.id );

		} );
		const edited = ( index, mutate ) => { const next = structuredClone( stack ); mutate( next[ index ], next ); return next; };
		const change = ( index, mutate ) => run( () => {

			const next = edited( index, mutate );
			const previewed = preview?.object === object ? preview : null;
			const reuse = previewed && JSON.stringify( previewed.stack ) === JSON.stringify( next ) ? previewed.geometry : null;
			if ( previewed ) { if ( ! reuse ) previewed.geometry?.dispose(); object.geometry = previewed.original; preview = null; }
			if ( pending?.frame ) { cancelAnimationFrame( pending.frame ); pending = null; }
			try { setModifierStack( editor, object, next, undefined, 'Edit modifiers', reuse ); }
			catch ( error ) { reuse?.dispose(); editor.signals.geometryChanged.dispatch( object ); throw error; }

		} );
		stack.forEach( ( modifier, index ) => {

			const isGraph = modifier.type === GEOMETRY_MODIFIER;
			const readOnly = locked || ( isGraph && disabled );
			const section = document.createElement( 'details' ); section.open = true; section.className = 'modifier-entry';
			const summary = document.createElement( 'summary' ); summary.textContent = modifier.name; section.append( summary );
			const actions = document.createElement( 'div' ); actions.className = 'modifier-actions'; section.append( actions );
			const enabled = document.createElement( 'input' ); enabled.type = 'checkbox'; enabled.checked = modifier.enabled; enabled.disabled = readOnly;
			enabled.setAttribute( 'aria-label', 'Enable ' + modifier.name ); enabled.title = 'Enable ' + modifier.name;
			enabled.onchange = () => change( index, mod => { mod.enabled = enabled.checked; } ); actions.append( enabled );
			modelButton( actions, 'Move modifier up', 'modifierUp', () => change( index, ( mod, next ) => { [ next[ index - 1 ], next[ index ] ] = [ mod, next[ index - 1 ] ]; } ), readOnly || ! index );
			modelButton( actions, 'Move modifier down', 'modifierDown', () => change( index, ( mod, next ) => { [ next[ index + 1 ], next[ index ] ] = [ mod, next[ index + 1 ] ]; } ), readOnly || index === stack.length - 1 );
			modelButton( actions, 'Apply through this modifier', 'apply', () => run( () => applyModifier( editor, object, index ) ), readOnly );
			modelButton( actions, 'Remove modifier', 'remove', () => change( index, ( mod, next ) => next.splice( index, 1 ) ), readOnly );
			if ( isGraph ) modelButton( section, 'Edit graph', 'editorNodes', () => openGraph( modifier.id ) );
			const params = isGraph ? {} : { ...MODIFIERS[ modifier.type ]?.defaults, ...modifier.params };
			for ( const [ key, value ] of Object.entries( params ) ) {

				const hint = PARAMS[ modifier.type ]?.[ key ] || {};
				const label = document.createElement( 'label' ); label.className = 'modifier-param';
				const text = document.createElement( 'span' ); text.textContent = hint.label || key.replace( /([a-z])([A-Z])/g, '$1 $2' ).replace( /^./, c => c.toUpperCase() ) + ( key.startsWith( 'rotation' ) ? ' (°)' : '' );
				const input = document.createElement( 'input' ); input.disabled = locked; input.setAttribute( 'aria-label', modifier.name + ' ' + ( hint.label || key ) );
				input.type = typeof value === 'boolean' ? 'checkbox' : 'number'; input.className = 'Input'; input.step = hint.step ?? 'any';
				if ( hint.min !== undefined ) input.min = hint.min;
				if ( hint.max !== undefined ) input.max = hint.max;
				if ( input.type === 'checkbox' ) input.checked = value; else input.value = value;
				const read = mod => { mod.params[ key ] = input.type === 'checkbox' ? input.checked : input.valueAsNumber; };
				input.onchange = () => {

					if ( input.type === 'number' && ! Number.isFinite( input.valueAsNumber ) ) { endPreview(); return; }
					change( index, read );

				};
				if ( input.type === 'number' ) {

					const live = () => { if ( Number.isFinite( input.valueAsNumber ) ) showPreview( object, edited( index, read ) ); };
					input.addEventListener( 'input', live );
					input.addEventListener( 'numericscrub', live );

				}
				label.append( text, input ); section.append( label );

			}
			body.append( section );

		} );

	}
	editor.signals.objectSelected.add( object => { if ( preview && preview.object !== object ) endPreview(); draw(); } );
	editor.signals.historyChanged.add( () => { if ( preview ) endPreview(); } );
	editor.signals.objectChanged.add( object => { if ( object === editor.selected ) draw(); } );
	editor.signals.geometryChanged.add( object => { if ( object === editor.selected ) draw(); } );
	return panel;

}
