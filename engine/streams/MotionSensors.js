import { Euler, MathUtils, Quaternion, Vector3 } from 'three';

const euler = new Euler(), ahead = new Vector3( 0, 0, 1 );
const toCamera = new Quaternion( - Math.SQRT1_2, 0, 0, Math.SQRT1_2 ), screenTurn = new Quaternion(); // the camera looks out of the back of the phone

/** The rotation of a camera that looks out of the back of a device, from DeviceOrientationEvent angles in degrees. */
export function deviceRotation( { alpha, beta, gamma }, screenAngle = 0, target = new Quaternion() ) {

	const { DEG2RAD } = MathUtils;
	return target.setFromEuler( euler.set( beta * DEG2RAD, alpha * DEG2RAD, - gamma * DEG2RAD, 'YXZ' ) )
		.multiply( toCamera ).multiply( screenTurn.setFromAxisAngle( ahead, - screenAngle * DEG2RAD ) );

}

/**
 * The phone's orientation as stream topics: device.alpha, device.beta and
 * device.gamma in degrees, and device.rotation as a quaternion [ x, y, z, w ].
 *
 * Call start() straight from a tap. iPhones ask for permission then, and refuse
 * without a tap or outside https. The compass direction has no fixed zero.
 */
export class MotionSensors {

	constructor( streams ) {

		this.streams = streams;
		this.rotation = new Quaternion();
		this.active = false; // a reading has arrived
		this.listen = event => {

			if ( event.alpha === null || event.beta === null || event.gamma === null ) return; // computers without sensors report nulls
			const angle = screen.orientation?.angle ?? window.orientation ?? 0;
			deviceRotation( event, angle, this.rotation );
			this.active = true;
			for ( const name of [ 'alpha', 'beta', 'gamma' ] ) this.streams.publish( 'device.' + name, event[ name ] );
			this.streams.publish( 'device.rotation', this.rotation.toArray() );

		};

	}

	async start() {

		const Sensor = globalThis.DeviceOrientationEvent;
		if ( ! Sensor ) return false;
		if ( Sensor.requestPermission && await Sensor.requestPermission() !== 'granted' ) {

			throw Object.assign( new Error( 'The motion sensors are blocked.' ), { name: 'NotAllowedError' } );

		}
		window.addEventListener( 'deviceorientation', this.listen );
		return true;

	}

	stop() {

		globalThis.window?.removeEventListener( 'deviceorientation', this.listen );
		this.active = false;

	}

}
