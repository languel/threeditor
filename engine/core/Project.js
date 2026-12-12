import * as THREE from 'three';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { timelineData } from '../animation/TimelineData.js';

THREE.ObjectLoader.registerGeometry( 'TextGeometry', TextGeometry );

// Parse an editor App export ({ project, scene, camera, scripts, ... }) into
// three.js objects without creating a renderer. The scene can be rendered on
// its own or added under a host scene. camera is the project's main camera,
// falling back to director, the editor's own view camera.
export function parseProject( json, { resourcePath = '', manager } = {} ) {

	// ObjectLoader keeps references into the JSON (userData), so runtime edits
	// such as new timeline clips would otherwise leak into source.
	const source = structuredClone( json );
	const loader = new THREE.ObjectLoader( manager );
	loader.setResourcePath( resourcePath );
	const scene = loader.parse( json.scene );
	const mainUuid = json.mainCamera || scene.userData.mainCamera;
	const main = mainUuid ? scene.getObjectByProperty( 'uuid', mainUuid ) : null;
	const director = json.camera ? loader.parse( json.camera ) : null;
	return {
		scene,
		camera: main?.isCamera ? main : director,
		director,
		scripts: json.scripts || {},
		addons: ( json.addons || json.plugins || [] ).map( addon => addon.url && ! addon.source && resourcePath ?
			{ ...addon, url: new URL( addon.url, resourcePath ).href } : addon ),
		settings: json.project || {},
		timeline: timelineData( scene ),
		cameraTarget: json.mainCameraTarget || json.viewportTarget || json.controls?.center,
		source
	};

}

// Fetch and parse an exported app.json. Relative asset paths resolve against it.
export async function loadProject( url, options = {} ) {

	const response = await fetch( url );
	if ( ! response.ok ) throw new Error( `Could not load ${ url } (HTTP ${ response.status })` );
	const resourcePath = new URL( './', new URL( url, location.href ) ).href;
	return parseProject( await response.json(), { resourcePath, ...options } );

}
