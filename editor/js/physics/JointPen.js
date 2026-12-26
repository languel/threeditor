import * as THREE from 'three';
import { isVisible } from '../../../engine/scene/ObjectRestrictions.js';
import { modelButton } from '../modeling/ModelControls.js?v=physics';
import { rayToView } from '../modeling/SurfacePicking.js?v=pivots-1';
import { readJointStroke } from './JointGesture.js?v=physics';
import { addJoint, jointNames, usableBody } from './PhysicsTools.js?v=physics';

const AXES = [ 0, 1, 2 ].flatMap( i => [ 1, - 1 ].map( side => new THREE.Vector3().setComponent( i, side ) ) );

function snapped( direction, degrees ) {

	const axis = AXES.reduce( ( a, b ) => b.dot( direction ) > a.dot( direction ) ? b : a );
	return axis.angleTo( direction ) < degrees * Math.PI / 180 ? axis.clone() : direction;

}

// Draws joints straight onto objects; the shape of the stroke says which one
// (see JointGesture.js). type fixes the kind instead.
export class JointPen {

	constructor( tools ) {

		this.tools = tools;
		this.editor = tools.editor;
		this.type = 'auto';
		this.stroke = null;

	}

	// Every mesh under a pixel, nearest first.
	hits( frame, x, y ) {

		const { tools, editor } = this, found = new Map();
		editor.scene.updateMatrixWorld( true );
		rayToView( tools.ray, tools.layout, frame, x, y );
		for ( const hit of tools.ray.intersectObjects( editor.scene.children ) ) {

			if ( ! hit.object.isMesh || ! hit.face || hit.object.userData.runtimeOnly || ! isVisible( hit.object ) || ! usableBody( hit.object ) ) continue;
			if ( ! found.has( hit.object ) ) found.set( hit.object, { object: hit.object, point: hit.point, distance: hit.distance,
				normal: hit.face.normal.clone().transformDirection( hit.object.matrixWorld ) } );

		}
		return [ ...found.values() ];

	}

	// How deep the last ray goes into an object: what it meets coming back.
	depth( { object, point, distance } ) {

		const { ray } = this.tools.ray, reach = distance + new THREE.Box3().setFromObject( object ).getSize( new THREE.Vector3() ).length();
		const back = new THREE.Raycaster( ray.at( reach, new THREE.Vector3() ), ray.direction.clone().negate(), 0, reach );
		return back.intersectObject( object, false )[ 0 ]?.point.distanceTo( point ) ?? 0;

	}

	// A point in front of the view, as far away as another one.
	beside( frame, x, y, point ) {

		rayToView( this.tools.ray, this.tools.layout, frame, x, y );
		const plane = new THREE.Plane().setFromNormalAndCoplanarPoint( frame.camera.getWorldDirection( new THREE.Vector3() ), point );
		return this.tools.ray.ray.intersectPlane( plane, new THREE.Vector3() ) ?? point.clone();

	}

	pointerDown( event ) {

		if ( this.stroke || event.button !== 0 || event.altKey || event.target !== this.editor.renderer?.domElement ) return;
		const frame = this.tools.layout.at( event.clientX, event.clientY );
		if ( ! frame?.director ) return;
		event.preventDefault();
		event.stopImmediatePropagation();
		event.target.setPointerCapture( event.pointerId );
		this.tools.status.textContent = '';
		this.stroke = { id: event.pointerId, frame, points: [ [ event.clientX, event.clientY ] ] };
		this.tools.draw();

	}

	pointerMove( event ) {

		if ( this.stroke?.id !== event.pointerId ) return;
		event.stopImmediatePropagation();
		for ( const { clientX, clientY } of event.getCoalescedEvents?.() ?? [ event ] ) this.stroke.points.push( [ clientX, clientY ] );
		this.tools.draw();

	}

	pointerEnd( event, accept = true ) {

		if ( this.stroke?.id !== event.pointerId ) return;
		event.stopImmediatePropagation();
		const { frame, points } = this.stroke;
		this.stroke = null;
		if ( accept ) this.tools.run( () => this.finish( frame, points ) );
		this.tools.draw();

	}

	buildControls( parent ) {

		const buttons = [ [ 'auto', 'What I draw' ], ...Object.entries( jointNames ) ].map( ( [ type, label ] ) => {

			const glyph = type === 'auto' ? 'jointPen' : 'joint' + type[ 0 ].toUpperCase() + type.slice( 1 );
			const button = modelButton( parent, label, glyph, () => { this.type = type; sync(); } );
			button.title = type === 'auto' ? label + ' · Tap or circle: hinge. Scribble: weld. Zigzag: spring. Loose line: rope. Straight line: weld, or a slider into free space' : label + ' · Every stroke makes one';
			return [ type, button ];

		} );
		const sync = () => { for ( const [ type, button ] of buttons ) button.setAttribute( 'aria-pressed', String( type === this.type ) ); };
		sync();

	}

	cancel() {

		this.stroke = null;

	}

	finish( frame, points ) {

		const { editor } = this, read = readJointStroke( points );
		const reaches = [ 'spring', 'line', 'rope' ].includes( read.kind ), wanted = this.type;
		let made;
		if ( ! reaches || [ 'hinge', 'ball' ].includes( wanted ) ) made = this.pin( frame, read, points, wanted );
		else made = this.span( frame, read, points, wanted );
		editor.select( made.joint );
		const { a, b } = made, name = object => object?.name || 'object';
		this.tools.status.textContent = `${ jointNames[ made.type ] }${ made.motor ? ' with a motor' : '' }: ${ name( a ) } ${ b ? 'and ' + name( b ) : 'and the world' }`;

	}

	// Something small in one place holds what lies there to what is right behind it.
	pin( frame, read, points, wanted ) {

		const { physics } = this.editor.timeline, glue = wanted === 'weld' || wanted === 'auto' && read.kind === 'glue';
		let hits = this.hits( frame, ...read.center );
		if ( ! hits.length ) hits = this.hits( frame, ...points[ 0 ] );
		if ( ! hits.length ) throw new Error( 'Draw on an object.' );
		const [ top ] = hits, depth = this.depth( top );
		let behind = hits.slice( 1 ).find( hit => hit.distance - top.distance < depth * 1.5 + .02 )?.object, beside = false;
		// Glue also holds two objects side by side.
		if ( glue && ! behind ) beside = Boolean( behind = points.flatMap( point => this.hits( frame, ...point ).slice( 0, 1 ) ).find( hit => hit.object !== top.object )?.object );
		const axis = snapped( top.normal, 25 );
		const [ pivot, tip ] = physics.atStart( top.object, [ top.point, top.point.clone().add( axis ) ] );
		const type = wanted === 'auto' ? glue ? 'weld' : 'hinge' : wanted, motor = type === 'hinge' && Math.abs( read.turns ) >= 1.6;
		if ( type === 'slider' || type === 'spring' || type === 'rope' ) throw new Error( 'Draw a line from the object to where it should reach.' );
		// The screen's y points down, so a positive turn there is clockwise.
		const joint = addJoint( this.editor, { type, a: top.object, b: behind, pivot, axis: tip.sub( pivot ), loose: beside, ...( motor ? { motor: 'speed', speed: read.turns > 0 ? - 180 : 180 } : {} ) } );
		return { joint, type, motor, a: top.object, b: behind };

	}

	// A line holds what it starts on to where it ends.
	span( frame, read, points, wanted ) {

		const { physics } = this.editor.timeline;
		let from = this.hits( frame, ...points[ 0 ] )[ 0 ], to = this.hits( frame, ...points.at( - 1 ) )[ 0 ];
		if ( ! from ) [ from, to, points ] = [ to, undefined, [ ...points ].reverse() ];
		if ( ! from ) throw new Error( 'Start or end the line on an object.' );
		const b = to && to.object !== from.object ? to.object : undefined;
		const end = b ? to.point : this.beside( frame, ...points.at( - 1 ), from.point );
		const type = wanted !== 'auto' ? wanted : read.kind === 'spring' ? 'spring' : read.kind === 'rope' ? 'rope' : b ? 'weld' : 'slider';
		const [ pivot ] = physics.atStart( from.object, [ from.point ] ), far = b ? physics.atStart( b, [ end ] )[ 0 ] : end;
		const line = far.clone().sub( pivot ), length = line.length();
		const joint = addJoint( this.editor, {
			type, a: from.object, b, pivot, loose: true,
			...( type === 'slider' ? { axis: snapped( line.normalize(), 10 ), limits: true, min: 0, max: length } : {} ),
			...( type === 'spring' || type === 'rope' ? { end: far } : {} ),
			...( type === 'rope' ? { length: length * Math.max( 1, read.slack ) } : {} )
		} );
		return { joint, type, a: from.object, b };

	}

	draw( ctx, frame ) {

		if ( ! this.stroke || this.stroke.frame.key !== frame.key ) return;
		const bounds = this.tools.layout.clientRect( frame ), { rect } = frame;
		ctx.lineJoin = ctx.lineCap = 'round';
		for ( const [ width, color ] of [ [ 5, '#111a' ], [ 2.5, '#ffae66' ] ] ) {

			ctx.lineWidth = width;
			ctx.strokeStyle = color;
			ctx.beginPath();
			for ( const [ x, y ] of this.stroke.points ) ctx.lineTo( rect.x + x - bounds.left, rect.y + y - bounds.top );
			ctx.stroke();

		}

	}

}
