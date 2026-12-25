import * as THREE from 'three';
import { isProjector } from '../../engine/assets/Projector.js';
import { createCameraHelper, createProjectorHelper } from './modeling/OpticsHelpers.js';
import { createEmptyHelper } from './modeling/ReferenceObjects.js';
import { createJointHelper } from './physics/JointHelper.js?v=physics';

// The guide that shows an object with nothing of its own to draw, such as a
// light, a camera or an empty. viewCamera() is the camera it is seen through.
// joints: { ends( object ), selected( object ) } about joints that are simulated.
export function createSceneHelper( object, viewCamera, { ends, selected } = {} ) {

	if ( object.userData.physicsJoint ) {

		const eye = new THREE.Vector3();
		return createJointHelper( object, { ends, selected: () => selected?.( object ) ?? false,
			scale: point => {

				const view = viewCamera();
				return view.isOrthographicCamera ? ( view.top - view.bottom ) / view.zoom / 60 : eye.setFromMatrixPosition( view.matrixWorld ).distanceTo( point ) / 50;

			} } );

	}

	if ( object.userData.emptyDisplay ) return createEmptyHelper( object );
	if ( object.isCamera ) return createCameraHelper( THREE, object );
	if ( isProjector( object ) ) return createProjectorHelper( THREE, object );
	if ( object.isPointLight ) {

		const helper = new THREE.PointLightHelper( object, 1 );
		const position = new THREE.Vector3();
		helper.matrix = new THREE.Matrix4();
		helper.matrixAutoUpdate = true;
		helper.updateMatrixWorld = function () {

			// Keep the same size on screen.
			object.getWorldPosition( this.position );
			this.scale.setScalar( position.setFromMatrixPosition( viewCamera().matrixWorld ).distanceTo( this.position ) / 30 );
			this.updateMatrix();
			this.matrixWorld.copy( this.matrix );
			for ( const child of this.children ) child.updateMatrixWorld();

		};
		return helper;

	}
	if ( object.isDirectionalLight ) return new THREE.DirectionalLightHelper( object, 1 );
	if ( object.isSpotLight ) return new THREE.SpotLightHelper( object );
	if ( object.isHemisphereLight ) return new THREE.HemisphereLightHelper( object, 1 );

}

const depthOnly = new THREE.MeshBasicMaterial( { colorWrite: false } );

// Effects leave no depth on the canvas. Put the scene's back, so that guides
// drawn next pass behind what stands in front of them.
export function writeSceneDepth( renderer, scene, view ) {

	const { background, overrideMaterial } = scene;
	const { autoClear, shadowMap } = renderer;
	const autoUpdate = shadowMap?.autoUpdate;
	scene.background = null;
	scene.overrideMaterial = depthOnly;
	try {

		if ( autoUpdate ) shadowMap.autoUpdate = false; // the picture just drew them
		renderer.autoClear = false;
		renderer.clearDepth();
		renderer.render( scene, view );

	} finally {

		scene.background = background;
		scene.overrideMaterial = overrideMaterial;
		renderer.autoClear = autoClear;
		if ( autoUpdate ) shadowMap.autoUpdate = true;

	}

}
