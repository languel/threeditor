import * as THREE from 'three';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { timelineData } from '../engine/index.js';
import { colorToHex, hexToColor } from '../engine/player/Controls.js';
import { scriptControls, scriptParamValue } from '../engine/scripting/ScriptParams.js';
import { field, h } from './dom.js';

const hex = color => '#' + color.getHexString();

// Sliders and switches for the parameters of an object's scripts. live( index,
// name, value ) passes a value to a piece that is playing.
export function scriptFields( scripts = [], live = () => {}, changed = () => {} ) {

	return scripts.flatMap( ( script, index ) => {

		if ( script.enabled === false || script.generated || typeof script.source !== 'string' ) return [];
		let section = '';
		return scriptControls( script.source ).layout.flatMap( ( { kind, text, control: param } ) => {

			if ( kind === 'section' ) section = text;
			if ( kind !== 'field' ) return [];
			const heading = section && h( 'h4', {}, section );
			section = '';

			const set = value => {

				script.paramValues = { ...script.paramValues, [ param.name ]: value };
				if ( ! param.initializer ) script.parameters = { ...script.parameters, [ param.name ]: value };

			};
			// Published pages keep only the values, in parameters.
			const value = script.paramValues || param.initializer ? scriptParamValue( script, param ) : script.parameters?.[ param.name ] ?? param.value;
			const color = param.type === 'color';
			const read = next => color ? hexToColor( next, param.value ) : next;
			const row = field( { ...param, label: param.label || param.name, value: color ? colorToHex( value ) : value },
				next => { set( read( next ) ); live( index, param.name, read( next ) ); },
				( next, before ) => changed( set, read( next ), read( before ) ) );
			return heading ? [ heading, row ] : [ row ];

		} );

	} );

}

// Light edits by touch on a loaded piece that is not playing: pick, move, turn,
// size, hide and recolour. Every change is written into json, the project's own
// copy, so nothing the piece builds at runtime is saved with it.
export class Editing {

	constructor( { player, json, layer, onChange } ) {

		this.player = player;
		this.json = json;
		this.onChange = onChange;
		this.undone = [];
		this.done = [];
		this.selected = null;
		this.nodes = new Map();
		const collect = node => { this.nodes.set( node.uuid, node ); for ( const child of node.children || [] ) collect( child ); };
		collect( json.scene.object );
		this.materials = new Map( ( json.scene.materials || [] ).map( material => [ material.uuid, material ] ) );
		this.moving = new Set( timelineData( player.scene ).clips.flatMap( clip => clip.tracks || [] )
			.filter( track => [ 'position', 'rotation', 'quaternion', 'scale' ].includes( track.target?.property?.split( '.' )[ 0 ] ) ).map( track => track.target.object ) );

		const { canvas } = player;
		this.camera = player.look( canvas );
		if ( this.camera ) {

			const gizmo = this.gizmo = new TransformControls( this.camera, canvas );
			gizmo.setSize( 1.35 );
			gizmo.addEventListener( 'dragging-changed', ( { value } ) => {

				player.viewController.enabled = ! value;
				if ( value ) this.before = this.selected.matrix.toArray();
				else this.settle();

			} );
			player.scene.add( gizmo.getHelper() );
			this.outline = new THREE.BoxHelper( new THREE.Object3D(), 0xf2a33a );
			this.outline.material.depthTest = false;
			this.outline.visible = false;
			player.scene.add( this.outline );

		}

		// A tap picks. A drag orbits, or moves the gizmo.
		let down = null;
		const listeners = this.listeners = new AbortController();
		canvas.addEventListener( 'pointerdown', event => {

			down = event.isPrimary && ! this.gizmo?.dragging ? { x: event.clientX, y: event.clientY, time: event.timeStamp } : null;

		}, { signal: listeners.signal } );
		canvas.addEventListener( 'pointerup', event => {

			if ( down && event.isPrimary && event.timeStamp - down.time < 500 && Math.hypot( event.clientX - down.x, event.clientY - down.y ) < 10 ) this.pick( event );
			down = null;

		}, { signal: listeners.signal } );

		this.sheet = h( 'section', { class: 'sheet', 'aria-label': 'Edit' } );
		layer.append( this.sheet );
		player.renderer.setAnimationLoop( () => {

			player.viewController?.update( 1 / 60 );
			if ( this.outline?.visible ) this.outline.update();
			player.renderFrame( 0 );

		} );
		this.show();

	}

	pick( event ) {

		if ( ! this.camera ) return;
		const box = this.player.canvas.getBoundingClientRect();
		const ray = new THREE.Raycaster();
		ray.setFromCamera( new THREE.Vector2( ( event.clientX - box.left ) / box.width * 2 - 1, 1 - ( event.clientY - box.top ) / box.height * 2 ), this.camera );
		ray.params.Line.threshold = ray.params.Points.threshold = .05;
		const visible = object => { for ( let o = object; o; o = o.parent ) if ( ! o.visible ) return false; return true; };
		const targets = [];
		this.player.scene.traverseVisible( object => { if ( object.raycast !== THREE.Object3D.prototype.raycast && object !== this.outline ) targets.push( object ); } );
		const helper = this.gizmo.getHelper();
		for ( const { object } of ray.intersectObjects( targets.filter( object => ! isInside( object, helper ) ), false ) ) {

			if ( ! visible( object ) ) continue;
			// What a script or an add-on built belongs to the saved object above it.
			let saved = object;
			while ( saved && ! this.nodes.has( saved.uuid ) ) saved = saved.parent;
			if ( saved && ! saved.isScene ) return this.select( saved );

		}
		this.select( null );

	}

	select( object ) {

		this.selected = object;
		const movable = object && ! object.isScene;
		if ( this.gizmo ) {

			if ( movable && object.visible ) this.gizmo.attach( object );
			else this.gizmo.detach();
			this.outline.visible = Boolean( movable && object.isMesh );
			if ( this.outline.visible ) this.outline.setFromObject( object );

		}
		this.show();

	}

	// --- Changes ---------------------------------------------------------------

	push( apply, next, before ) {

		this.done.push( { redo: () => apply( next ), undo: () => apply( before ) } );
		this.undone.length = 0;
		this.onChange();
		this.buttons?.();

	}

	step( from, to, name ) {

		const change = from.pop();
		if ( ! change ) return;
		change[ name ]();
		to.push( change );
		this.onChange();
		this.select( this.selected );

	}

	settle() {

		const object = this.selected, node = this.nodes.get( object.uuid );
		object.updateMatrix();
		const place = matrix => {

			node.matrix = [ ...matrix ];
			object.matrix.fromArray( matrix );
			object.matrix.decompose( object.position, object.quaternion, object.scale );

		};
		const next = object.matrix.toArray();
		if ( next.every( ( value, i ) => Math.abs( value - this.before[ i ] ) < 1e-9 ) ) return;
		place( next );
		this.push( place, next, this.before );

	}

	edit( spec, apply ) {

		return field( spec, apply, ( next, before ) => this.push( apply, next, before ) );

	}

	// --- Sheet -----------------------------------------------------------------

	show() {

		const { selected: object } = this;
		const undo = h( 'button', { onclick: () => this.step( this.done, this.undone, 'undo' ) }, 'Undo' );
		const redo = h( 'button', { onclick: () => this.step( this.undone, this.done, 'redo' ) }, 'Redo' );
		this.buttons = () => { undo.disabled = ! this.done.length; redo.disabled = ! this.undone.length; };
		this.buttons();
		const parent = object?.parent && this.nodes.has( object.parent.uuid ) ? object.parent : null;
		const name = object ? object.name || object.type : 'Tap something to edit it';
		this.sheet.replaceChildren(
			h( 'header', {}, h( 'h2', {}, name ), undo, redo ),
			...( object && ! object.isScene && this.gizmo ? [ this.tools() ] : [] ),
			...( object ? this.fields( object ) : [] ),
			h( 'div', { class: 'buttons' },
				parent && h( 'button', { onclick: () => this.select( parent ) }, 'Select parent' ),
				object && ! object.isScene && this.camera && h( 'button', { onclick: () => this.focus( object ) }, 'Look at it' ),
				h( 'button', { onclick: () => this.list() }, 'All objects' ) )
		);

	}

	tools() {

		const row = h( 'div', { class: 'buttons', role: 'group', 'aria-label': 'Tool' } );
		for ( const [ mode, label ] of [ [ 'translate', 'Move' ], [ 'rotate', 'Turn' ], [ 'scale', 'Size' ] ] ) {

			row.append( h( 'button', { 'aria-pressed': String( this.gizmo.mode === mode ), onclick: event => {

				this.gizmo.setMode( mode );
				for ( const button of row.children ) button.setAttribute( 'aria-pressed', String( button === event.currentTarget ) );

			} }, label ) );

		}
		return row;

	}

	fields( object ) {

		const node = this.nodes.get( object.uuid );
		const list = [];
		if ( this.moving.has( object.uuid ) ) list.push( h( 'p', {}, 'The timeline moves this object, so its keys replace where you put it here.' ) );
		if ( ! object.isScene ) list.push( this.edit( { label: 'Visible', value: object.visible }, value => {

			object.visible = node.visible = value;
			if ( this.gizmo && this.selected === object ) { if ( value ) this.gizmo.attach( object ); else this.gizmo.detach(); }

		} ) );
		if ( object.isScene && object.background?.isColor && typeof node.background === 'number' ) list.push( this.edit( { label: 'Background', type: 'color', value: hex( object.background ) }, value => {

			node.background = object.background.set( value ).getHex();

		} ) );
		if ( object.isLight ) {

			list.push( this.edit( { label: 'Colour', type: 'color', value: hex( object.color ) }, value => { node.color = object.color.set( value ).getHex(); } ) );
			list.push( this.edit( { label: 'Brightness', value: object.intensity, min: 0, max: Math.max( 5, object.intensity * 3 ) }, value => { node.intensity = object.intensity = value; } ) );

		}
		const materials = ( Array.isArray( object.material ) ? object.material : [ object.material ] ).filter( material => material?.color && this.materials.has( material.uuid ) );
		materials.forEach( ( material, i ) => list.push( this.edit( { label: materials.length > 1 ? `Colour ${ i + 1 }` : 'Colour', type: 'color', value: hex( material.color ) }, value => {

			this.materials.get( material.uuid ).color = material.color.set( value ).getHex();

		} ) ) );
		const params = scriptFields( this.json.scripts?.[ object.uuid ], () => {}, ( apply, next, before ) => this.push( apply, next, before ) );
		if ( params.length ) list.push( h( 'h3', {}, 'Script settings' ), ...params, h( 'p', {}, 'These take effect when you play.' ) );
		return list;

	}

	list() {

		const rows = [];
		const add = ( object, depth ) => {

			if ( ! this.nodes.has( object.uuid ) ) return;
			rows.push( h( 'button', { class: object.visible ? undefined : 'hiddenObject', style: `padding-left:${ 8 + Math.min( depth, 8 ) * 16 }px`, onclick: () => this.select( object ) }, object.name || object.type ) );
			for ( const child of object.children ) add( child, depth + 1 );

		};
		add( this.player.scene, 0 );
		this.sheet.replaceChildren( h( 'header', {}, h( 'h2', {}, 'All objects' ), h( 'button', { onclick: () => this.show() }, 'Back' ) ), h( 'div', { class: 'tree' }, ...rows ) );
		this.sheet.scrollTop = 0;

	}

	focus( object ) {

		const box = new THREE.Box3().setFromObject( object ), center = new THREE.Vector3(), { target } = this.player.viewController;
		if ( box.isEmpty() ) object.getWorldPosition( center );
		else box.getCenter( center );
		this.camera.position.add( center ).sub( target );
		target.copy( center );

	}

	dispose() {

		this.listeners.abort();
		this.player.renderer.setAnimationLoop( null );
		this.gizmo?.detach();
		this.gizmo?.dispose();
		this.gizmo?.getHelper().removeFromParent();
		this.outline?.removeFromParent();
		this.outline?.dispose();
		this.sheet.remove();

	}

}

function isInside( object, root ) {

	for ( let o = object; o; o = o.parent ) if ( o === root ) return true;
	return false;

}
