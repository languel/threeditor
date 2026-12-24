import * as THREE from 'three';
import { boneTail } from '../../../engine/animation/MotionTrace.js';
import { topBones } from '../../../engine/animation/StripMove.js';
import { dot, points, setPoints } from '../Viewport.Origins.js?v=motion-paths';

// Two viewport overlays for the selection: the path that each selected bone or
// object travels around the playhead, with a dot per frame so that spacing shows
// speed, and ghosts, the poses of the selected figures before and after it.

const BEFORE = new THREE.Color( 0xa9b1ba ), AFTER = new THREE.Color( 0x65b5ff ), NOW = new THREE.Color( 0xffffff );

function lines() {

	const object = new THREE.LineSegments( new THREE.BufferGeometry(), new THREE.LineBasicMaterial( { vertexColors: true, transparent: true, depthTest: false, depthWrite: false, toneMapped: false } ) );
	object.name = 'Motion path';
	object.renderOrder = 2;
	object.frustumCulled = false;
	object.visible = false;
	object.userData.runtimeOnly = true;
	return object;

}

function setLines( object, positions, colors ) {

	if ( positions.length || object.visible ) {

		object.geometry.dispose();
		object.geometry = new THREE.BufferGeometry();
		object.geometry.setAttribute( 'position', new THREE.Float32BufferAttribute( positions, 3 ) );
		object.geometry.setAttribute( 'color', new THREE.Float32BufferAttribute( colors, 4 ) );

	}
	object.visible = positions.length > 0;

}

export class MotionPaths {

	constructor( editor, helpers ) {

		this.editor = editor;
		this.lines = lines();
		this.dots = points( dot, 3 );
		this.dots.name = 'Motion path frames';
		this.dots.renderOrder = 3;
		this.dots.visible = false;
		helpers.add( this.lines, this.dots );
		const { signals } = editor;
		for ( const signal of [ signals.objectChanged, signals.sceneGraphChanged, signals.editorCleared, signals.projectLoaded ] ) signal.add( () => {

			this.shown = undefined;
			editor.timeline?.trace.clear();

		} );

	}

	// Selected bones and objects, with a figure's whole selection standing for its traveling part.
	update( renderer ) {

		const { editor } = this, { config, timeline } = editor;
		this.dots.material.size = 3 * ( renderer?.getPixelRatio() || 1 );
		const setting = ( name, fallback ) => config.getKey( 'settings/' + name ) ?? fallback;
		const paths = setting( 'overlayMotionPaths', false ), ghosts = setting( 'overlayGhosts', false );
		const doc = editor.scene.userData.timeline;
		if ( ! ( paths || ghosts ) || ! timeline || ! doc?.clips.length || ! editor.viewportOverlays ) return this.hide();
		const selection = editor.selector.selection.filter( object => object.parent && object !== editor.camera );
		const now = Math.round( timeline.time * doc.fps ), reach = Math.round( setting( 'motionPathSeconds', 1.5 ) * doc.fps );
		const count = setting( 'ghostCount', 3 ), step = Math.max( 1, setting( 'ghostStep', 6 ) );
		const last = Math.ceil( Math.max( ...doc.clips.map( clip => clip.start + clip.duration ) ) * doc.fps );
		const key = [ paths, ghosts, now, reach, count, step, ...selection.map( object => object.uuid ) ].join();
		if ( this.shown === key && this.doc === doc ) return;
		this.shown = key;
		this.doc = doc;
		const positions = [], colors = [], spots = [], spotColors = [], color = new THREE.Color();
		const trace = timeline.trace;
		if ( paths ) for ( const node of new Set( selection.map( object => object.isBone ? object : trace.traveler( object ) ) ) ) {

			let previous;
			const from = Math.max( 0, now - reach ), to = Math.min( last, now + reach );
			for ( let frame = from; frame <= to; frame ++ ) {

				const place = trace.at( [ node ], frame )[ 0 ].elements.slice( 12, 15 );
				const fade = 1 - .8 * Math.abs( frame - now ) / ( reach + 1 ), side = frame < now ? BEFORE : AFTER;
				if ( previous ) {

					positions.push( ...previous.place, ...place );
					const tint = frame <= now ? BEFORE : AFTER;
					colors.push( ...tint.toArray(), previous.fade, ...tint.toArray(), fade );

				}
				spots.push( ...place );
				spotColors.push( ...( frame === now ? NOW : color.copy( side ).multiplyScalar( fade ) ).toArray() );
				previous = { place, fade };

			}

		}
		if ( ghosts ) {

			const head = new THREE.Vector3(), tail = new THREE.Vector3();
			for ( const root of new Set( selection.map( object => figureOf( object ) ) ) ) {

				const bones = [];
				for ( const top of topBones( root ) ) top.traverse( node => { if ( node.isBone ) bones.push( node ); } );
				if ( ! bones.length ) continue;
				for ( let i = count; i > 0; i -- ) for ( const side of [ - 1, 1 ] ) {

					const frame = now + side * i * step;
					if ( frame < 0 || frame > last ) continue;
					const tint = side < 0 ? BEFORE : AFTER, alpha = .75 * ( 1 - ( i - 1 ) / count );
					trace.at( bones, frame ).forEach( ( matrix, index ) => {

						head.setFromMatrixPosition( matrix );
						tail.copy( boneTail( bones[ index ] ) ).applyMatrix4( matrix );
						positions.push( ...head.toArray(), ...tail.toArray() );
						colors.push( ...tint.toArray(), alpha, ...tint.toArray(), alpha );

					} );

				}

			}

		}
		setLines( this.lines, positions, colors );
		setPoints( this.dots, spots, spotColors );

	}

	hide() {

		this.shown = undefined;
		this.lines.visible = this.dots.visible = false;

	}

}

// The object that holds a bone's skeleton, or the object itself.
function figureOf( object ) {

	while ( object.isBone && object.parent ) object = object.parent;
	return object;

}
