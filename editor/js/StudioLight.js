import { DirectionalLight, HemisphereLight } from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// The neutral light of Material Preview. It replaces the scene's lights,
// environment and fog during the draw only, so materials can be judged in any
// scene. The environment gives reflections; the lights reach toon materials,
// which take no environment.
export class StudioLight {

	constructor() {

		this.target = null;
		const key = new DirectionalLight( 0xffffff, .9 );
		key.position.set( 3, 5, 4 );
		this.lights = [ new HemisphereLight( 0xffffff, 0x8a8a8a, .4 ), key ];
		for ( const light of this.lights ) light.updateMatrixWorld();

	}

	// Call before the draw: building the environment renders to a target.
	prepare( pmremGenerator ) {

		if ( this.target ) return;
		const room = new RoomEnvironment();
		try {

			this.target = pmremGenerator.fromScene( room, .04 );

		} finally {

			room.dispose();

		}

	}

	draw( scene, draw ) {

		const { environment, environmentIntensity, fog } = scene;
		const rotation = scene.environmentRotation.clone();
		const layers = [];
		try {

			// An empty layer mask skips the light itself and keeps its children.
			scene.traverse( object => {

				if ( ! object.isLight ) return;
				layers.push( [ object, object.layers.mask ] );
				object.layers.mask = 0;

			} );
			scene.children.push( ...this.lights );
			scene.environment = this.target?.texture ?? null;
			scene.environmentIntensity = .35;
			scene.environmentRotation.set( 0, 0, 0 );
			scene.fog = null;
			return draw();

		} finally {

			for ( const [ light, mask ] of layers ) light.layers.mask = mask;
			for ( const light of this.lights ) {

				const index = scene.children.lastIndexOf( light );
				if ( index !== - 1 ) scene.children.splice( index, 1 );

			}
			Object.assign( scene, { environment, environmentIntensity, fog } );
			scene.environmentRotation.copy( rotation );

		}

	}

	// Render targets belong to the renderer that made them.
	dispose() {

		this.target?.dispose();
		this.target = null;

	}

}
