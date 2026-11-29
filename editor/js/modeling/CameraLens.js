import { LENS_PROJECTIONS, sensorLensFields } from '../nodes/LensProjection.js?v=blender-fisheye';

export const cameraLensFields = [
	[ 'hFov', 'Horizontal Coverage (°)', 360, 1, 360 ],
	[ 'vFov', 'Vertical Coverage (°)', 180, 1, 180 ],
	[ 'lensFov', 'Fisheye Coverage (°)', 180, 1, 360 ],
	[ 'yaw', 'Yaw (°)', 0, -360, 360 ], [ 'pitch', 'Pitch (°)', 0, -360, 360 ], [ 'roll', 'Roll (°)', 0, -360, 360 ],
	[ 'shiftX', 'Center X Shift', 0, -.5, .5 ], [ 'shiftY', 'Center Y Shift', 0, -.5, .5 ],
	...[ 0, 90, 0, 0, 0 ].map( ( value, index ) => [ 'lensK' + index, 'Polynomial K' + index, value, -720, 720 ] ),
	...sensorLensFields
];

export function cameraLensSettings( value ) {

	const projection = value?.projection ?? 'Perspective';
	if ( ! LENS_PROJECTIONS.includes( projection ) ) throw new Error( 'Choose a camera projection.' );
	const settings = { projection };
	for ( const [ key, label, fallback, min, max ] of cameraLensFields ) {

		const input = value?.[ key ] ?? fallback;
		if ( ! Number.isFinite( input ) || input < min || input > max ) throw new Error( label + ' is outside its supported range.' );
		settings[ key ] = input;

	}
	return settings;

}

export function activeCameraLens( camera ) {

	const lens = camera?.isPerspectiveCamera && camera.userData.cameraLens;
	return lens && lens.projection !== 'Perspective' && LENS_PROJECTIONS.includes( lens.projection ) ? lens : null;

}
