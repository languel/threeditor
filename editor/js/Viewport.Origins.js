import * as THREE from 'three';
import { ACTIVE_OUTLINE, SELECTED_OUTLINE } from './Viewport.SelectionOutline.js?v=unified-sync';

// Blender's overlays for the selection: a dot at each selected object's
// origin, brighter for the active one, and a ring at the transform pivot.

function sprite( draw ) {

	const canvas = document.createElement( 'canvas' );
	canvas.width = canvas.height = 64;
	const context = canvas.getContext( '2d' );
	draw( context );
	const texture = new THREE.CanvasTexture( canvas );
	texture.colorSpace = THREE.SRGBColorSpace;
	return texture;

}

const dot = sprite( context => {

	context.fillStyle = '#000';
	context.beginPath();
	context.arc( 32, 32, 30, 0, Math.PI * 2 );
	context.fill();
	context.fillStyle = '#fff';
	context.beginPath();
	context.arc( 32, 32, 20, 0, Math.PI * 2 );
	context.fill();

} );

const ring = sprite( context => {

	context.strokeStyle = '#000';
	context.lineWidth = 9;
	context.beginPath();
	context.arc( 32, 32, 26, 0, Math.PI * 2 );
	context.stroke();
	context.strokeStyle = '#fff';
	context.lineWidth = 5;
	context.stroke();

} );

function points( map, size ) {

	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute( 'position', new THREE.Float32BufferAttribute( [], 3 ) );
	geometry.setAttribute( 'color', new THREE.Float32BufferAttribute( [], 3 ) );
	const material = new THREE.PointsMaterial( { size, map, vertexColors: true, sizeAttenuation: false, transparent: true,
		alphaTest: .1, depthTest: false, depthWrite: false, toneMapped: false } );
	const object = new THREE.Points( geometry, material );
	object.name = 'Origins';
	object.renderOrder = 10;
	object.frustumCulled = false;
	object.userData.runtimeOnly = true;
	return object;

}

export class ViewportOrigins {

	constructor( editor, helpers ) {

		this.editor = editor;
		this.origins = points( dot, 9 );
		this.pivot = points( ring, 18 );
		this.pivot.name = 'Transform pivot';
		helpers.add( this.origins, this.pivot );

	}

	update( renderer ) {

		const editor = this.editor, model = editor.modeling;
		const ratio = renderer?.getPixelRatio() || 1;
		this.origins.material.size = 9 * ratio;
		this.pivot.material.size = 18 * ratio;
		const show = editor.config.getKey( 'settings/overlayExtras' ) !== false && ! editor.viewTools?.armature?.mode;
		const positions = [], colors = [];
		const selected = new THREE.Color( SELECTED_OUTLINE ), active = new THREE.Color( ACTIVE_OUTLINE );
		const selection = show ? editor.selector.selection.filter( object => object.parent && object !== editor.camera ) : [];
		for ( const object of selection ) {

			object.updateWorldMatrix( true, false );
			positions.push( ...new THREE.Vector3().setFromMatrixPosition( object.matrixWorld ).toArray() );
			colors.push( ...( object === editor.selected ? active : selected ).toArray() );

		}
		set( this.origins, positions, colors );
		// The pivot shows where rotation and scale are centered when that isn't
		// the one origin already marked.
		let pivot = null;
		if ( show && model?.editMode && model.object && model.indices.length ) pivot = model.proxy.position;
		else if ( show && selection.length && editor.selector.usesGroupPivot() ) pivot = editor.selector.group.position;
		set( this.pivot, pivot ? pivot.toArray() : [], pivot ? [ 1, 1, 1 ] : [] );

	}

}

function set( object, positions, colors ) {

	const geometry = object.geometry;
	geometry.setAttribute( 'position', new THREE.Float32BufferAttribute( positions, 3 ) );
	geometry.setAttribute( 'color', new THREE.Float32BufferAttribute( colors, 3 ) );
	object.visible = positions.length > 0;

}
