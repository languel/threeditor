import { MathUtils, Quaternion, Vector3 } from 'three';
import { FACE_WIDTH, RIGID, headFrame, newFrame } from './FaceCapture.js';
import { MotionSensors } from '../streams/MotionSensors.js';

const UP = new Vector3( 0, 1, 0 ), RIGHT = new Vector3( 1, 0, 0 ), AHEAD = new Vector3( 0, 0, 1 );
const level = { yaw: 0, pitch: 0, roll: 0, lean: new Vector3() };
const forward = new Vector3(), move = new Vector3(), turn = new Quaternion(), goal = new Quaternion();
const heading = rotation => {

	forward.set( 0, 0, - 1 ).applyQuaternion( rotation );
	return Math.atan2( - forward.x, - forward.z );

};
const approach = ( delta, seconds ) => 1 - Math.exp( - delta / seconds );

const FACE = .15; // metres between the cheeks of a person
const TURN = 2.2, NOD = 1.8, ROLL = .5, LEAN = 3; // how much more the camera moves than the head
const keys = { w: 'ahead', arrowup: 'ahead', s: 'back', arrowdown: 'back', a: 'left', arrowleft: 'left', d: 'right', arrowright: 'right', e: 'up', q: 'down' };

/** How a device can hold the camera, best first. */
export const steering = () => {

	const touch = globalThis.matchMedia?.( '(pointer: coarse)' ).matches;
	return [ ...( touch && globalThis.DeviceOrientationEvent ? [ 'tilt' ] : [] ), 'head', 'hand' ];

};

/**
 * A virtual camera in the scene, held with whatever the device has.
 *
 * `steer` is 'tilt', where the motion sensors of a phone or tablet turn the camera;
 * 'head', where turning and leaning in front of a webcam does; or 'hand', where only
 * dragging does. In every mode dragging with a mouse looks around, W A S D or the
 * arrow keys walk, Q and E lower and raise, and scrolling changes the lens. A finger
 * pushes the camera over the ground like a stick, two fingers raise and lower it, and
 * a pinch changes the lens.
 *
 * `settings.camera` is the camera; `settings.speed` its walking speed in units a second.
 */
export class CameraCapture {

	facing = 'user';
	steadiness = .14; // seconds the camera trails the hand

	constructor( { streams, scene, engine, settings } ) {

		this.camera = scene.getObjectByProperty( 'uuid', settings.camera ) ?? engine.camera;
		if ( ! this.camera.isPerspectiveCamera ) throw new Error( 'This project has no camera to hold.' );
		this.speed = settings.speed ?? 1.8;
		this.streams = streams;
		this.sensors = new MotionSensors( streams );
		this.steer = steering()[ 0 ];
		this.frame = newFrame();
		this.points = new Map( RIGID.map( index => [ index, new Vector3() ] ) );
		this.head = { yaw: 0, pitch: 0, roll: 0, lean: new Vector3() };
		this.straight = null; // the head as it was when calibrated
		this.lean = new Vector3();
		this.pressed = new Set();
		this.home = { position: this.camera.position.clone(), rotation: this.camera.quaternion.clone(), fov: this.camera.fov };
		this.look = this.homeward(); // by dragging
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

	/** The tracker this way of steering needs from the webcam. */
	get tracker() { return this.steer === 'head' ? 'face' : null; }

	get tilting() { return this.steer === 'tilt' && this.sensors.active; }

	// Sensors answer within a moment, or there are none.
	get ready() {

		if ( this.steer === 'tilt' ) return this.sensors.active || this.waited > 1;
		return this.steer === 'hand' || Boolean( this.straight ) || this.seesFace;

	}

	get neutral() { return this.steer === 'head' ? this.seesFace : this.ready; }

	get waiting() { return this.steer === 'tilt' ? 'Waiting for the motion sensors…' : 'Show your whole face to the camera.'; }

	get seesFace() { return ( this.streams.get( 'vision.face.landmarks' )?.length ?? 0 ) > Math.max( ...RIGID ); }

	get status() {

		const touch = globalThis.matchMedia?.( '(pointer: coarse)' ).matches;
		const walk = touch ? 'push a finger to move, pinch for the lens.' : 'walk with W A S D, scroll for the lens.';
		const how = this.tilting ? 'Tilt to look, ' : this.steer === 'head' ? 'Turn your head to look, lean to shift, ' : touch ? 'Drag to look, pinch for the lens.' : 'Drag to look, ';
		const lens = Math.round( this.millimetres ) + ' mm';
		if ( this.steer === 'head' && ! this.seesFace ) return 'Show your face to the camera to look around.';
		return this.waited < 12 ? `${ lens }. ${ how }${ how.endsWith( '.' ) ? '' : walk }` : lens; // then leave the picture free

	}

	/** The lens as on a 35 mm film camera held upright or on its side, as the picture is. */
	get millimetres() { return ( this.camera.aspect < 1 ? 18 : 12 ) / Math.tan( this.lens * MathUtils.DEG2RAD / 2 ); }

	set millimetres( value ) {

		this.lens = 2 * Math.atan( ( this.camera.aspect < 1 ? 18 : 12 ) / MathUtils.clamp( value, 14, 135 ) ) * MathUtils.RAD2DEG;

	}

	/** Start the controls, and the sensors when they are used, from a tap. */
	async open( container ) {

		this.waited = 0;
		if ( ! this.surface ) this.surface = this.touch( container );
		this.sensors.stop();
		if ( this.steer === 'tilt' ) await this.sensors.start();

	}

	close() {

		this.sensors.stop();
		this.surface?.remove();
		this.surface = null;
		this.unbind?.();
		this.pressed.clear();

	}

	homeward() {

		forward.set( 0, 0, - 1 ).applyQuaternion( this.home.rotation );
		return { yaw: heading( this.home.rotation ), pitch: Math.asin( MathUtils.clamp( forward.y, - 1, 1 ) ) };

	}

	/** Go back to where the scene places the camera, and make this way ahead.
	 * The `first` time only the way ahead is set, so a camera on its way stays there. */
	calibrate( first = false ) {

		if ( ! this.ready ) return false;
		if ( this.steer === 'head' ) {

			if ( ! this.seesFace ) return false;
			this.straight = this.readHead();
			this.head = { yaw: 0, pitch: 0, roll: 0, lean: new Vector3() };

		}
		this.offset = heading( this.home.rotation ) - heading( this.sensors.rotation );
		if ( first ) return true;
		this.look = this.homeward();
		this.position.copy( this.home.position );
		this.velocity.set( 0, 0, 0 );
		this.lift = 0;
		this.lens = this.home.fov;
		return true;

	}

	// Which way the head faces, in radians, and where it is, in metres from the webcam.
	readHead() {

		const landmarks = this.streams.get( 'vision.face.landmarks' ), { width, height } = this.streams.get( 'vision.video' ) || { width: 1, height: 1 };
		const aspect = width / height;
		for ( const [ index, point ] of this.points ) point.set( landmarks[ index ].x * aspect, - landmarks[ index ].y, - landmarks[ index ].z * aspect );
		const { rotation, origin, scale } = headFrame( index => this.points.get( index ), this.frame ), metres = FACE / ( scale * FACE_WIDTH );
		forward.set( 0, 0, 1 ).applyQuaternion( rotation );
		const yaw = Math.atan2( forward.x, forward.z ), pitch = Math.asin( MathUtils.clamp( forward.y, - 1, 1 ) );
		forward.set( 1, 0, 0 ).applyQuaternion( rotation );
		return { yaw, pitch, roll: Math.asin( MathUtils.clamp( forward.y, - 1, 1 ) ), at: new Vector3( ( origin.x - aspect / 2 ) * metres, ( origin.y + .5 ) * metres, metres * ( aspect > 1 ? 1.2 : .8 ) ) };

	}

	// The camera sees what the head turns toward: the person's left is the scene's left.
	followHead() {

		const now = this.readHead(), { straight, head } = this;
		head.yaw = ( now.yaw - straight.yaw ) * TURN;
		head.pitch = ( now.pitch - straight.pitch ) * NOD;
		head.roll = - ( now.roll - straight.roll ) * ROLL;
		head.lean.set( straight.at.x - now.at.x, now.at.y - straight.at.y, now.at.z - straight.at.z ).multiplyScalar( LEAN );

	}

	update( delta ) {

		this.waited += delta;
		if ( ! this.ready ) return;
		const { look, stick, position, velocity, camera, head, pressed } = this;
		if ( this.tilting ) goal.setFromAxisAngle( UP, this.offset ).multiply( this.sensors.rotation );
		else {

			// Out of view, the head keeps its last direction.
			if ( this.steer === 'head' && this.straight && this.seesFace ) this.followHead();
			const free = this.steer === 'head' ? head : level;
			goal.setFromAxisAngle( UP, look.yaw + free.yaw ).multiply( turn.setFromAxisAngle( RIGHT, MathUtils.clamp( look.pitch + free.pitch, - 1.5, 1.5 ) ) )
				.multiply( turn.setFromAxisAngle( AHEAD, free.roll ) );

		}
		this.rotation.slerp( goal, approach( delta, this.steadiness + ( this.steer === 'head' ? .06 : 0 ) ) );

		// The stick is eased as well, so a move starts and stops like a dolly.
		const x = MathUtils.clamp( stick.x + pressed.has( 'right' ) - pressed.has( 'left' ), - 1, 1 ), y = MathUtils.clamp( stick.y + pressed.has( 'ahead' ) - pressed.has( 'back' ), - 1, 1 );
		const push = Math.hypot( x, y ), pace = push > .08 ? this.speed * Math.min( 1, push ) : 0, way = heading( this.rotation );
		move.set( x, 0, - y ).applyAxisAngle( UP, way );
		if ( push ) move.multiplyScalar( pace / push );
		velocity.lerp( move, approach( delta, .12 + this.steadiness ) );
		position.addScaledVector( velocity, delta );
		this.lift += ( pressed.has( 'up' ) - pressed.has( 'down' ) ) * this.speed * .5 * delta;
		const rise = this.lift * approach( delta, .1 + this.steadiness );
		this.lift -= rise;
		position.y = Math.max( .1, position.y + rise );
		this.fov += ( this.lens - this.fov ) * approach( delta, .1 + this.steadiness );
		this.lean.lerp( this.steer === 'head' ? head.lean : level.lean, approach( delta, .1 + this.steadiness ) );

		camera.position.copy( position ).add( move.copy( this.lean ).applyAxisAngle( UP, way ) );
		camera.position.y = Math.max( .1, camera.position.y );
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
			// A finger walks when something else turns the camera. A mouse always looks.
			if ( first ) first.pushes = first.finger && ( this.tilting || this.steer === 'head' );
			pinch = touches.size === 2 ? { ...measure(), millimetres: this.millimetres } : null;
			knob.hidden = ! first?.pushes;
			if ( first ) knob.style.transform = `translate(${ first.x }px,${ first.y }px)`;

		};
		surface.onpointerdown = event => {

			surface.setPointerCapture( event.pointerId );
			touches.set( event.pointerId, { x: event.offsetX, y: event.offsetY, finger: event.pointerType === 'touch' } );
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

			} else if ( first?.pushes ) {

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
			this.millimetres *= Math.exp( MathUtils.clamp( - event.deltaY, - 60, 60 ) * .004 );

		};
		this.unbind?.();
		const key = event => {

			const name = keys[ event.key.toLowerCase() ];
			if ( ! name || surface.hidden ) return;
			if ( event.type === 'keyup' ) return void this.pressed.delete( name );
			if ( event.metaKey || event.ctrlKey || event.altKey || event.target.closest?.( 'input, select, textarea, [contenteditable="true"], dialog' ) ) return;
			this.pressed.add( name );
			event.preventDefault();
			event.stopPropagation(); // the host may have shortcuts on the same keys

		};
		const release = () => this.pressed.clear();
		window.addEventListener( 'keydown', key, true );
		window.addEventListener( 'keyup', key, true );
		window.addEventListener( 'blur', release );
		this.unbind = () => {

			window.removeEventListener( 'keydown', key, true );
			window.removeEventListener( 'keyup', key, true );
			window.removeEventListener( 'blur', release );

		};
		return surface;

	}

}
