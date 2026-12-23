import * as THREE from 'three';
import { isVisible } from '../../engine/scene/ObjectRestrictions.js';
import { createSceneHelper, writeSceneDepth } from './SceneHelpers.js';

// The grid and the guides of lights, cameras and empties over a scene that
// plays, objects made by its scripts included. They show and don't edit: Play
// runs a copy of the scene.
export class PlayGuides {

	constructor( editor ) {

		this.editor = editor;
		this.appearance = { gridHelper: editor.config.getKey( 'settings/gridVisible' ), cameraHelpers: true, lightHelpers: true };
		editor.signals.showHelpersChanged.add( states => { this.appearance = states; } );
		this.group = new THREE.Scene();
		this.helpers = new Map();
		this.grid = new THREE.Group();
		for ( const [ divisions, color ] of [ [ 30, 0x555555 ], [ 6, 0x888888 ] ] ) {

			const lines = new THREE.GridHelper( 30, divisions );
			lines.material.color.setHex( color );
			lines.material.vertexColors = false;
			this.grid.add( lines );

		}
		this.group.add( this.grid );

	}

	draw( renderer, scene, camera ) {

		const { config } = this.editor;
		const { gridHelper, cameraHelpers, lightHelpers } = this.appearance;
		const extras = config.getKey( 'settings/overlayExtras' ) !== false;
		const present = new Set();
		scene.traverse( object => {

			if ( ! ( object.isLight || object.isCamera || object.userData.emptyDisplay ) ) return;
			present.add( object );
			if ( this.helpers.has( object ) ) return;
			const helper = createSceneHelper( object, () => this.camera );
			this.helpers.set( object, helper );
			if ( helper ) this.group.add( helper );

		} );
		this.camera = camera;
		for ( const [ object, helper ] of this.helpers ) {

			if ( ! present.has( object ) ) {

				this.remove( object );
				continue;

			}
			if ( ! helper ) continue;
			helper.visible = extras && object !== camera && isVisible( object ) && ( object.isCamera ? cameraHelpers : object.isLight ? lightHelpers : true );
			if ( helper.visible ) helper.update?.();

		}
		this.grid.visible = Boolean( gridHelper );
		this.grid.scale.setScalar( config.getKey( 'settings/gridStep' ) );

		writeSceneDepth( renderer, scene, camera );
		const { autoClear } = renderer;
		renderer.autoClear = false;
		renderer.render( this.group, camera );
		renderer.autoClear = autoClear;

	}

	remove( object ) {

		const helper = this.helpers.get( object );
		this.helpers.delete( object );
		if ( ! helper ) return;
		this.group.remove( helper );
		helper.dispose();

	}

	clear() {

		for ( const object of [ ...this.helpers.keys() ] ) this.remove( object );

	}

}
