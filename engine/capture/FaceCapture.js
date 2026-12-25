import { Matrix4, Quaternion, Vector3 } from 'three';

const axisX = new Vector3(), axisY = new Vector3(), axisZ = new Vector3(), basis = new Matrix4();

// MediaPipe landmarks the skull carries: the cheeks by the ears (the person's
// right, then left), the top of the forehead and the base of the nose.
export const RIGID = [ 234, 454, 10, 2 ];
export const FACE_WIDTH = 1.5; // between the two cheek landmarks, in scene units

// Where a head is and how it is turned, from its rigid landmarks.
export function headFrame( get, frame ) {

	const [ right, left, top, base ] = RIGID.map( get );
	axisX.subVectors( left, right );
	frame.scale = axisX.length() / FACE_WIDTH;
	axisX.normalize();
	axisZ.crossVectors( axisX, axisY.subVectors( top, base ) ).normalize();
	axisY.crossVectors( axisZ, axisX );
	frame.rotation.setFromRotationMatrix( basis.makeBasis( axisX, axisY, axisZ ) );
	frame.origin.copy( right ).add( left ).add( top ).add( base ).divideScalar( 4 );
	return frame;

}
export const newFrame = () => ( { rotation: new Quaternion(), origin: new Vector3(), scale: 1 } );

const partner = name => name.replace( /\.([LR])$/, ( text, side ) => side === 'L' ? '.R' : '.L' );

/**
 * Moves a head and the landmarks on it with the performer's face.
 *
 * `settings.head` is the object that turns. Its children with `userData.landmark`,
 * a MediaPipe face landmark number, take the place of that landmark on the face,
 * without the head's own movement. The names of paired landmarks end in .L and .R.
 * Anything can be drawn or driven from them, live or from a take.
 */
export class FaceCapture {

	tracker = 'face';
	facing = 'user';
	mirror = true;

	constructor( { streams, scene, settings } ) {

		this.streams = streams;
		this.head = scene.getObjectByProperty( 'uuid', settings.head );
		const points = this.head?.children.filter( child => Number.isInteger( child.userData.landmark ) ) ?? [];
		const byName = new Map( points.map( object => [ object.name, object ] ) ), byIndex = new Map( points.map( object => [ object.userData.landmark, object ] ) );
		if ( RIGID.some( index => ! byIndex.has( index ) ) ) throw new Error( 'This project has no face to capture onto.' );
		this.points = points.map( object => ( {
			object, index: object.userData.landmark, other: ( byName.get( partner( object.name ) ) ?? object ).userData.landmark
		} ) );
		this.rest = headFrame( index => byIndex.get( index ).position, newFrame() );
		this.restTurn = this.head.quaternion.clone();
		this.frame = newFrame();
		this.center = new Quaternion(); // undoes the angle the camera looks from
		this.live = new Map( [ ...new Set( [ ...RIGID, ...this.points.map( point => point.index ) ] ) ].map( index => [ index, new Vector3() ] ) );
		this.turn = new Quaternion();
		this.place = new Vector3();

	}

	/** What a take records. */
	targets() {

		return [
			{ kind: 'object', object: this.head.uuid, property: 'rotation' },
			...this.points.map( ( { object } ) => ( { kind: 'object', object: object.uuid, property: 'position' } ) )
		];

	}

	get ready() { return ( this.streams.get( 'vision.face.landmarks' )?.length ?? 0 ) > Math.max( ...RIGID ); }

	read() {

		const landmarks = this.streams.get( 'vision.face.landmarks' );
		const { width, height } = this.streams.get( 'vision.video' ) || { width: 1, height: 1 };
		// Image fractions, y down and z toward the camera negative, scaled like x.
		for ( const [ index, target ] of this.live ) {

			const point = landmarks[ index ];
			if ( point ) target.set( point.x * width / height, - point.y, - point.z * width / height );

		}
		headFrame( index => this.live.get( index ), this.frame );

	}

	/** Take the way the face is turned now as straight ahead. */
	calibrate() {

		if ( ! this.ready ) return false;
		this.read();
		this.center.copy( this.rest.rotation ).multiply( this.frame.rotation.invert() );
		return true;

	}

	/** Move the landmarks on the head, without the head's own movement. */
	follow( delta ) {

		this.read();
		const { rest, frame, turn, place } = this;
		const near = 1 - Math.exp( - delta / .035 ); // evens out tracking slower than the screen
		const inverse = turn.copy( frame.rotation ).invert();
		for ( const { object, index, other } of this.points ) {

			place.copy( this.live.get( this.mirror ? other : index ) ).sub( frame.origin ).applyQuaternion( inverse ).divideScalar( frame.scale );
			if ( this.mirror ) place.x *= - 1;
			object.position.lerp( place.multiplyScalar( rest.scale ).applyQuaternion( rest.rotation ).add( rest.origin ), near );

		}
		return near;

	}

	update( delta ) {

		if ( ! this.ready ) return; // hold the last expression while the face is out of view
		const near = this.follow( delta ), { rest, frame, turn } = this;
		turn.copy( this.center ).multiply( frame.rotation ).multiply( axisQuaternion.copy( rest.rotation ).invert() );
		if ( this.mirror ) turn.set( turn.x, - turn.y, - turn.z, turn.w );
		this.head.quaternion.slerp( turn.multiply( this.restTurn ), near );

	}

}
const axisQuaternion = new Quaternion();
