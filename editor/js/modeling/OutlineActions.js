import * as THREE from 'three';
import { AddObjectCommand } from '../commands/AddObjectCommand.js';
import { SetGeometryCommand } from '../commands/SetGeometryCommand.js';
import { MultiCmdsCommand } from '../commands/MultiCmdsCommand.js?v=user-data-section-2';
import { simplifyPencilStroke } from './PencilStroke.js?v=pencil-placement';
import { hasRestriction } from '../../../engine/scene/ObjectRestrictions.js';
import { canEditLightMask, addLightMaskShape } from './LightMask.js?v=user-data-section-2';
import { lightViewCamera } from '../../../engine/modeling/LightView.js';
import { curveOrigin, simplifyCurve } from './CurveSimplify.js?v=round-simplify';
import { isClosedOutline, meshFromOutline, faceNormal, modelGeometry, modelObject, outlinePoints, pencilSamples } from './ModelGeometry.js?v=smooth-simplify';
import { maskFromOutline } from '../../../engine/modeling/ProjectionMask.js';

// Simplify, as in ArtistModelStudio's menu: fewer points, same shape, for
// every selected Pencil stroke, path and shape. The tolerance is in screen
// pixels of the view under the menu; Pencil strokes are then drawn as a
// smooth curve through the points that are left, so they stay round.
const simplifyStrengths = [ [ 'Lightly', 1.5 ], [ 'Moderately', 4 ], [ 'Strongly', 10 ] ];

function simplifiable( object ) {

	const data = object?.geometry?.userData.modeling;
	return data && [ 'path', 'shape' ].includes( data.kind ) && data.points.length > ( isClosedOutline( data ) ? 3 : 2 ) &&
		! hasRestriction( object, 'locked' ) && ! hasRestriction( object, 'disabled' );

}

export function simplifyOutlines( editor, objects, tolerance, frame ) {

	const commands = [];
	let before = 0, after = 0;
	for ( const object of objects ) {

		if ( ! simplifiable( object ) ) continue;
		const data = object.geometry.userData.modeling;
		object.updateWorldMatrix( true, false );
		const project = point => editor.viewTools.project( object.localToWorld( new THREE.Vector3( ...point ) ), frame );
		const closed = isClosedOutline( data ), pixels = data.points.map( project ), smooth = data.smooth || !! data.pencilBrush;
		const points = smooth && pixels.every( Boolean ) ? simplifyCurve( pixels, { tolerance, closed, origin: curveOrigin( pixels, closed, true ) } ).map( i => data.points[ i ] ) :
			simplifyPencilStroke( data.points, project, tolerance, closed );
		before += data.points.length;
		after += points.length;
		if ( points.length === data.points.length ) continue;
		const kept = new Set( points );
		const next = { ...data, points };
		if ( data.pencilBrush ) {

			const samples = pencilSamples( data ).filter( ( _, i ) => kept.has( data.points[ i ] ) );
			next.pencilBrush = { ...data.pencilBrush, samples };
			next.smooth = true;

		}
		commands.push( new SetGeometryCommand( editor, object, modelGeometry( THREE, next ) ) );

	}
	if ( commands.length ) editor.execute( commands.length === 1 ? commands[ 0 ] : new MultiCmdsCommand( editor, commands ), 'Simplify' );
	return { before, after };

}

export function simplifyActions( editor, position ) {

	const objects = editor.selector.selection.filter( simplifiable );
	const tools = editor.viewTools;
	const frame = ( position && tools.layout.at( position.x, position.y ) ) || tools.layout.frames.find( frame => frame.director ) || tools.layout.frames[ 0 ];
	if ( ! objects.length || ! frame ) return [];
	return [ { label: 'Simplify', section: 'Outline', children: simplifyStrengths.map( ( [ label, tolerance ] ) => ( {
		label, run: () => tools.run( () => {

			const { before, after } = simplifyOutlines( editor, objects, tolerance, frame );
			tools.status.textContent = before === after ? 'Already as simple as this.' : `Simplified ${ before } → ${ after } points`;

		} )
	} ) ) } ];

}

export function outlineActions( editor, object ) {

	const data = object?.geometry?.userData.modeling;
	if ( ! data || ! [ 'path', 'shape' ].includes( data.kind ) || hasRestriction( object, 'disabled' ) ) return [];
	const closed = isClosedOutline( data );
	const actions = [];
	const add = ( label, run ) => actions.push( { label, section: 'Outline', run: () => editor.viewTools.run( run ) } );
	if ( ! closed && data.points.length >= 3 && ! hasRestriction( object, 'locked' ) ) {

		add( 'Close outline', () => editor.execute( new SetGeometryCommand( editor, object,
			modelGeometry( THREE, { ...data, closed: true } ) ), 'Close outline' ) );

	}
	if ( closed && data.points.length >= 3 ) {

		if ( data.kind === 'path' ) {

			const origin = new THREE.Vector3( ...data.points[ 0 ] ).multiply( object.scale );
			const vertices = data.points.map( point => new THREE.Vector3( ...point ).multiply( object.scale ).sub( origin ) );
			const normal = faceNormal( THREE, { points: vertices.map( point => point.toArray() ) }, data.points.map( ( _, i ) => i ) );
			const extent = vertices.reduce( ( max, point ) => Math.max( max, point.length() ), 0 );
			if ( normal && vertices.every( point => Math.abs( normal.dot( point ) ) <= extent * 1e-4 ) ) add( 'Convert path to shape', () => {

				const rotation = new THREE.Quaternion().setFromUnitVectors( new THREE.Vector3( 0, 0, 1 ), normal );
				const inverse = rotation.clone().invert();
				const points = vertices.map( point => point.applyQuaternion( inverse ).setZ( 0 ).toArray() );
				const output = modelObject( THREE, { ...data, kind: 'shape', points, closed: true, planar: true, depth: 0 }, object.name + ' shape' );
				output.position.copy( origin ).applyQuaternion( object.quaternion ).add( object.position );
				output.quaternion.copy( object.quaternion ).multiply( rotation );
				editor.execute( new AddObjectCommand( editor, output, object.parent ), 'Convert outline to shape' );

			} );

		} else add( 'Convert shape to path', () => {

			const output = modelObject( THREE, { ...data, kind: 'path', closed: true, planar: true, depth: 0 }, object.name + ' path' );
			output.position.copy( object.position );
			output.quaternion.copy( object.quaternion );
			output.scale.copy( object.scale );
			editor.execute( new AddObjectCommand( editor, output, object.parent ), 'Convert outline to path' );

		} );
		add( 'Convert outline to mesh', () => {

			const output = modelObject( THREE, meshFromOutline( THREE, data ), object.name + ' mesh' );
			output.position.copy( object.position );
			output.quaternion.copy( object.quaternion );
			output.scale.copy( object.scale );
			editor.execute( new AddObjectCommand( editor, output, object.parent ), 'Convert outline to mesh' );

		} );
		const lights = [];
		editor.scene.traverse( light => { if ( canEditLightMask( light ) ) lights.push( light ); } );
		const active = editor.viewportSource;
		if ( lights.includes( active ) ) {

			add( 'Project outline as mask', () => {

				const camera = lightViewCamera( THREE, active );
				const points = outlinePoints( THREE, data ).map( point => {

					object.localToWorld( point );
					if ( point.clone().applyMatrix4( camera.matrixWorldInverse ).z >= 0 ) throw new Error( 'Place the outline in front of the light.' );
					point.project( camera );
					return [ ( point.x + 1 ) / 2, ( 1 - point.y ) / 2 ];

				} );
				addLightMaskShape( editor, active, { name: object.name, mode: 'inside', points } );

			} );

		}
		for ( const light of lights ) add( 'Fit outline to mask · ' + ( light.name || light.type ), () => {

			const mask = maskFromOutline( outlinePoints( THREE, data ).map( point => point.toArray() ) );
			addLightMaskShape( editor, light, { ...mask, name: object.name } );

		} );

	}
	return actions;

}
