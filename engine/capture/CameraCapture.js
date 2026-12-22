import { MathUtils, Quaternion, Vector3 } from 'three';
import { MotionSensors } from '../streams/MotionSensors.js';

const UP = new Vector3( 0, 1, 0 ), RIGHT = new Vector3( 1, 0, 0 );
const forward = new Vector3(), move = new Vector3(), turn = new Quaternion(), goal = new Quaternion();
const heading = rotation => {

	forward.set( 0, 0, - 1 ).applyQuaternion( rotation );
	return Math.atan2( - forward.x, - forward.z );

};
const approach = ( delta, seconds ) => 1 - Math.exp( - delta / seconds );

/**
 * Makes the phone a virtual camera in the scene.
 *
 * Tilting the phone turns the camera. A finger pushes it over the ground like a
 * stick, two fingers raise and lower it, and a pinch changes the lens. Without
 * motion sensors, dragging looks around and the wheel moves.
 *
 * `settings.camera` is the camera; `settings.speed` its walking speed in units a second.
 */
export class CameraCapture {

	permission = 'Motion sensors are blocked. Reload the page and allow motion when asked.';
	steadiness = .14; // seconds the camera trails the hand

	constructor( { streams, scene, engine, settings } ) {

		this.camera = scene.getObjectByProperty( 'uuid', settings.camera ) ?? engine.camera;
		if ( ! this.camera.isPerspectiveCamera ) throw new Error( 'This project has no camera to hold.' );
		this.speed = settings.speed ?? 1.8;
		this.sensors = new MotionSensors( streams );
		this.home = { position: this.camera.position.clone(), rotation: this.camera.quaternion.clone(), fov: this.camera.fov };
		this.look = { yaw: 0, pitch: 0 }; // without sensors
		this.offset = 0; // from the compass to the scene
		this.velocity = new Vector3();
		this.stick = { x: 0, y: 0 }; // -1..1, y forward
		this.lift = 0; // metres still to rise
		this.position = this.home.position.clone();
		this.rotation = this.home.rotation.clone();
		this.fov = this.lens = this.home.fov;
		this.waited = 0;

	}

	/** What a take records. */
	targets() {

		return [ 'position', 'quaternion', 'fov' ].map( property => ( { kind: 'object', object: this.camera.uuid, property } ) );

	}

	// Sensors answer within a moment, or there are none.
	get ready() { return this.sensors.active || this.waited > 1; }

	get status() {

		const how = this.sensors.active ? 'Tilt to look, push a finger to move, pinch for the lens.' : 'No motion sensors here. Drag to look, scroll to move.';
		const lens = Math.round( this.millimetres ) + ' mm';
		return this.waited < 12 ? `${ lens }. ${ how }` : lens; // then leave the picture free

	}

	/** The lens as on a 35 mm film camera held the same way as the phone. */
	get millimetres() { return ( this.camera.aspect < 1 ? 18 : 12 ) / Math.tan( this.lens * MathUtils.DEG2RAD / 2 ); }

	set millimetres( value ) {

		this.lens = 2 * Math.atan( ( this.camera.aspect < 1 ? 18 : 12 ) / MathUtils.clamp( value, 14, 135 ) ) * MathUtils.RAD2DEG;

	}

	/** Start the sensors and the touch controls, from a tap. */
	async open( container ) {

		this.waited = 0;
		await this.sensors.start();
		if ( ! this.surface ) this.surface = this.touch( container );

	}

	close() {

		this.sensors.stop();
		this.surface?.remove();
		this.surface = null;

	}

	/** Go back to where the scene places the camera, and make this way ahead. */
	calibrate() {

		if ( ! this.ready ) return false;
		this.offset = heading( this.home.rotation ) - heading( this.sensors.rotation );
		this.look = { yaw: heading( this.home.rotation ), pitch: Math.asin( forward.set( 0, 0, - 1 ).applyQuaternion( this.home.rotation ).y ) };
		this.position.copy( this.home.position );
		this.velocity.set( 0, 0, 0 );
		this.lift = 0;
		this.lens = this.home.fov;
		return true;

	}

	update( delta ) {

		this.waited += delta;
		if ( ! this.ready ) return;
		const { look, stick, position, velocity, camera } = this;
		if ( this.sensors.active ) goal.setFromAxisAngle( UP, this.offset ).multiply( this.sensors.rotation );
		else goal.setFromAxisAngle( UP, look.yaw ).multiply( turn.setFromAxisAngle( RIGHT, look.pitch ) );
		this.rotation.slerp( goal, approach( delta, this.steadiness ) );

		// The stick is eased as well, so a move starts and stops like a dolly.
		const push = Math.hypot( stick.x, stick.y ), pace = push > .08 ? this.speed * Math.min( 1, push ) : 0;
		move.set( stick.x, 0, - stick.y ).applyAxisAngle( UP, heading( this.rotation ) );
		if ( push ) move.multiplyScalar( pace / push );
		velocity.lerp( move, approach( delta, .12 + this.steadiness ) );
		position.addScaledVector( velocity, delta );
		const rise = this.lift * approach( delta, .1 + this.steadiness );
		this.lift -= rise;
		position.y = Math.max( .1, position.y + rise );
		this.fov += ( this.lens - this.fov ) * approach( delta, .1 + this.steadiness );

		camera.position.copy( position );
		camera.quaternion.copy( this.rotation );
		camera.fov = this.fov;
		camera.updateProjectionMatrix();

	}

	touch( container ) {

		const surface = document.createElement( 'div' ), knob = document.createElement( 'i' );
		surface.className = 'capture-touch';
		surface.setAttribute( 'data-player-controls', '' );
		knob.hidden = true;
		surface.append( knob );
		container.append( surface );
		const touches = new Map();
		let first, pinch;
		const measure = () => {

			const [ a, b ] = [ ...touches.values() ];
			return { gap: Math.max( 20, Math.hypot( a.x - b.x, a.y - b.y ) ), y: ( a.y + b.y ) / 2 };

		};
		const settle = () => {

			this.stick.x = this.stick.y = 0;
			first = touches.size === 1 ? { ...[ ...touches.values() ][ 0 ] } : null;
			pinch = touches.size === 2 ? { ...measure(), millimetres: this.millimetres } : null;
			knob.hidden = ! first || ! this.sensors.active;
			if ( first ) knob.style.transform = `translate(${ first.x }px,${ first.y }px)`;

		};
		surface.onpointerdown = event => {

			surface.setPointerCapture( event.pointerId );
			touches.set( event.pointerId, { x: event.offsetX, y: event.offsetY } );
			settle();

		};
		surface.onpointermove = event => {

			const touch = touches.get( event.pointerId );
			if ( ! touch ) return;
			const dx = event.offsetX - touch.x, dy = event.offsetY - touch.y;
			touch.x = event.offsetX;
			touch.y = event.offsetY;
			if ( pinch ) {

				const now = measure();
				this.millimetres = pinch.millimetres * now.gap / pinch.gap;
				this.lift -= ( now.y - pinch.y ) * .006;
				pinch.y = now.y;

			} else if ( first && this.sensors.active ) {

				this.stick.x = MathUtils.clamp( ( touch.x - first.x ) / 80, - 1, 1 );
				this.stick.y = MathUtils.clamp( ( first.y - touch.y ) / 80, - 1, 1 );
				knob.style.transform = `translate(${ first.x + this.stick.x * 40 }px,${ first.y - this.stick.y * 40 }px)`;

			} else if ( first ) {

				this.look.yaw += dx * .004;
				this.look.pitch = MathUtils.clamp( this.look.pitch + dy * .004, - 1.5, 1.5 );

			}

		};
		surface.onpointerup = surface.onpointercancel = event => { touches.delete( event.pointerId ); settle(); };
		surface.onwheel = event => {

			event.preventDefault();
			this.position.addScaledVector( move.set( 0, 0, 1 ).applyAxisAngle( UP, heading( this.rotation ) ), MathUtils.clamp( event.deltaY, - 60, 60 ) * .005 );

		};
		return surface;

	}

}
