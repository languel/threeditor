import * as THREE from 'three';
import { SetGeometryCommand } from '../commands/SetGeometryCommand.js';
import { MultiCmdsCommand } from '../commands/MultiCmdsCommand.js?v=user-data-section-2';
import { hasRestriction } from '../../../engine/scene/ObjectRestrictions.js';
import { modelGeometry, pencilSamples } from './ModelGeometry.js?v=smooth-simplify';
import { pencilGrainTexture } from './PencilGrain.js?v=texture-projection';
import { modelButton, modelField } from './ModelControls.js?v=asset-picker-glyphs';
import { pencilBrush } from './PencilBrush.js?v=live-simplify';

// The settings an element was created with stay editable afterwards, as in
// Blender's data properties: in Object mode for every selected element of the
// same kind, and in Edit Mode for the selected points. Each kind lists its
// fields here; the Modeling tab draws them.

const average = values => values.reduce( ( sum, value ) => sum + value, 0 ) / Math.max( 1, values.length );
const samplesOf = data => pencilSamples( data ).map( sample => ( { ...sample } ) );
const radius = data => average( samplesOf( data ).map( sample => sample.radius ) );
const style = ( key, label, glyph, min, max, step ) => ( { key, label, glyph, type: 'number', min, max, step,
	read: data => data.pencilBrush[ key ] ?? 0, write: ( data, value ) => { data.pencilBrush[ key ] = value; } } );
const smooth = { key: 'smooth', label: 'Smooth curve', glyph: 'toolPath', type: 'checkbox', read: data => !! data.smooth, write: ( data, value ) => { data.smooth = value; } };
const closed = { key: 'closed', label: 'Closed path', glyph: 'toolMask', type: 'checkbox', read: data => !! data.closed, write: ( data, value ) => { data.closed = value; } };

export const elementKinds = {

	pencil: {
		label: 'Pencil stroke', plural: 'Pencil strokes',
		fields: [
			{ key: 'color', label: 'Color', glyph: 'color', type: 'color', read: data => data.pencilBrush.color, write: ( data, value ) => { data.pencilBrush.color = value; } },
			{ key: 'width', label: 'Width', glyph: 'brushWidth', type: 'number', min: .0001, step: .001, read: data => radius( data ) * 2, write: ( data, value ) => {

				const scale = value / 2 / ( radius( data ) || 1 );
				data.pencilBrush.samples = samplesOf( data ).map( sample => ( { ...sample, radius: sample.radius * scale } ) );

			} },
			style( 'strength', 'Strength', 'opacity', .01, 1, .05 ),
			style( 'hardness', 'Hardness', 'brush', 0, 1, .05 ),
			style( 'grain', 'Grain', 'toolGrid', 0, 1, .05 ),
			style( 'grainScale', 'Grain scale', 'scale', 1, 30, .5 ),
			{ key: 'grainPattern', label: 'Grain pattern', glyph: 'toolGrid', type: 'select', options: [ [ 'paper', 'Paper' ], [ 'fiber', 'Fibers' ], [ 'speckle', 'Speckles' ], [ 'canvas', 'Canvas weave' ] ],
				read: data => data.pencilBrush.grainPattern || 'paper', write: ( data, value ) => { data.pencilBrush.grainPattern = value; } },
			style( 'aspect', 'Tip aspect', 'scale', .1, 1, .05 ),
			{ key: 'angle', label: 'Tip angle (°)', glyph: 'rotate', type: 'number', min: - 180, max: 180, step: 1,
				read: data => Math.round( ( data.pencilBrush.angle || 0 ) * 180 / Math.PI ), write: ( data, value ) => { data.pencilBrush.angle = value * Math.PI / 180; } },
			style( 'taperStart', 'Start taper', 'toolPath', 0, .5, .05 ),
			style( 'taperEnd', 'End taper', 'toolPath', 0, .5, .05 ),
			smooth, closed
		],
		points: [
			{ key: 'width', label: 'Width', glyph: 'brushWidth', min: .0001, step: .001,
				read: ( data, indices ) => average( indices.map( i => samplesOf( data )[ i ].radius ) ) * 2,
				write: ( data, indices, value ) => {

					const samples = samplesOf( data );
					for ( const i of indices ) samples[ i ].radius = value / 2;
					data.pencilBrush.samples = samples;

				} },
			{ key: 'opacity', label: 'Opacity', glyph: 'opacity', min: 0, max: 1, step: .05,
				read: ( data, indices ) => average( indices.map( i => samplesOf( data )[ i ].opacity ?? 1 ) ),
				write: ( data, indices, value ) => {

					const samples = samplesOf( data );
					for ( const i of indices ) samples[ i ].opacity = value;
					data.pencilBrush.samples = samples;

				} }
		]
	},

	path: {
		label: 'Path', plural: 'Paths',
		fields: [ smooth, closed, { key: 'planar', label: 'Constrain to local XY', glyph: 'toolGrid', type: 'checkbox', read: data => !! data.planar, write: ( data, value ) => {

			data.planar = value;
			if ( value ) data.points.forEach( point => { point[ 2 ] = 0; } );

		} } ]
	},

	shape: {
		label: 'Shape', plural: 'Shapes',
		fields: [ smooth, { key: 'depth', label: 'Extrusion depth', glyph: 'extrude', type: 'number', min: 0, step: .01, read: data => data.depth || 0, write: ( data, value ) => { data.depth = value; } } ]
	}

};

export function elementKind( object ) {

	const data = object?.geometry?.userData.modeling;
	if ( ! data ) return;
	return data.kind === 'path' && data.pencilBrush ? 'pencil' : elementKinds[ data.kind ] ? data.kind : undefined;

}

// Every selected element of the active one's kind that can be edited.
export function elementTargets( editor, object = editor.selected ) {

	const kind = elementKind( object );
	if ( ! kind ) return [];
	const editable = target => elementKind( target ) === kind && ! hasRestriction( target, 'locked' ) && ! hasRestriction( target, 'disabled' );
	const tools = editor.modeling;
	if ( tools.object === object ) return [ object ];
	return [ object, ...editor.selector.selection.filter( target => target !== object && editable( target ) ) ].filter( editable );

}

// Grain is a material texture, so a stroke's material follows its data
// after any geometry change, including undo.
function syncMaterial( object ) {

	const data = object.geometry?.userData.modeling;
	if ( ! data?.pencilBrush || ! object.material ) return;
	const map = pencilGrainTexture( THREE, data.pencilBrush );
	if ( object.material.map !== map ) {

		object.material.map = map;
		object.material.needsUpdate = true;

	}

}

export function applyElementChange( editor, objects, name, mutate ) {

	const tools = editor.modeling;
	const commands = [];
	for ( const object of objects ) {

		if ( tools.object === object ) {

			tools.edit( name, data => { mutate( data ); } );
			continue;

		}
		const next = structuredClone( object.geometry.userData.modeling );
		mutate( next );
		commands.push( new SetGeometryCommand( editor, object, modelGeometry( THREE, next ) ) );

	}
	if ( commands.length ) editor.execute( commands.length === 1 ? commands[ 0 ] : new MultiCmdsCommand( editor, commands ), name );

}

let watching = false;
const closedKinds = new Set();

function input( parent, field, value ) {

	if ( field.type === 'select' ) {

		const select = document.createElement( 'select' );
		select.setAttribute( 'aria-label', field.label );
		for ( const [ id, label ] of field.options ) select.append( new Option( label, id ) );
		select.value = value;
		modelField( parent, field.label, field.glyph, 'text', '' ).replaceWith( select );
		return select;

	}
	const control = modelField( parent, field.label, field.glyph, field.type, field.type === 'number' ? Number( value.toFixed( 4 ) ) : value );
	if ( field.type === 'number' ) {

		Object.assign( control, { step: field.step ?? 'any' } );
		if ( field.min !== undefined ) control.min = field.min;
		if ( field.max !== undefined ) control.max = field.max;
		control.dataset.scrubSensitivity = String( Math.max( .001, ( field.step || .01 ) / 10 ) );

	}
	return control;

}

function readInput( field, control ) {

	if ( field.type === 'checkbox' ) return control.checked;
	if ( field.type !== 'number' ) return control.value;
	const value = control.valueAsNumber;
	if ( ! Number.isFinite( value ) ) return;
	return Math.min( field.max ?? Infinity, Math.max( field.min ?? - Infinity, value ) );

}

// The object-level section: the settings of the selected elements.
export function addElementProperties( editor, parent, run ) {

	if ( ! watching ) {

		watching = true;
		editor.signals.geometryChanged.add( object => object && syncMaterial( object ) );

	}
	const objects = elementTargets( editor );
	if ( ! objects.length ) return;
	const kind = elementKinds[ elementKind( objects[ 0 ] ) ];
	const data = objects[ 0 ].geometry.userData.modeling;
	// Collapsible like User data; the open state is kept per kind.
	const section = document.createElement( 'details' );
	section.className = 'element-properties object-user-data';
	const kindKey = elementKind( objects[ 0 ] );
	section.open = ! closedKinds.has( kindKey );
	section.addEventListener( 'toggle', () => { if ( section.open ) closedKinds.delete( kindKey ); else closedKinds.add( kindKey ); } );
	const heading = document.createElement( 'summary' );
	heading.textContent = objects.length > 1 ? `${ objects.length } ${ kind.plural }` : kind.label;
	section.append( heading );
	const fields = document.createElement( 'div' );
	fields.className = 'element-property-fields';
	section.append( fields );
	for ( const field of kind.fields ) {

		const control = input( fields, field, field.read( data ) );
		control.onchange = () => run( () => {

			const value = readInput( field, control );
			if ( value === undefined ) return;
			applyElementChange( editor, objects, 'Set ' + field.label.toLowerCase(), next => field.write( next, value ) );

		} );

	}
	if ( elementKind( objects[ 0 ] ) === 'pencil' ) {

		modelButton( section, 'Apply current Pencil brush style', 'brush', () => run( () => {

			const brush = pencilBrush( editor );
			const keys = [ 'color', 'strength', 'hardness', 'aspect', 'angle', 'grain', 'grainScale', 'grainPattern', 'taperStart', 'taperEnd' ];
			applyElementChange( editor, objects, 'Apply brush style', next => { for ( const key of keys ) next.pencilBrush[ key ] = brush[ key ]; } );

		} ) );

	}
	parent.append( section );

}

// The Edit Mode section: values of the selected points. With several points
// selected each field shows their average; a change sets them all.
export function addPointProperties( editor, parent, run ) {

	const tools = editor.modeling;
	const { data, indices } = tools;
	const kind = elementKinds[ elementKind( tools.object ) ];
	if ( ! kind?.points || ! indices.length ) return;
	const fields = document.createElement( 'div' );
	fields.className = 'element-property-fields';
	for ( const field of kind.points ) {

		const control = input( fields, { ...field, type: 'number' }, field.read( data, indices ) );
		control.onchange = () => run( () => {

			const value = readInput( { ...field, type: 'number' }, control );
			if ( value !== undefined ) tools.edit( 'Set point ' + field.label.toLowerCase(), next => { field.write( next, indices, value ); } );

		} );

	}
	parent.append( fields );

}
