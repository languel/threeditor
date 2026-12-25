import * as THREE from 'three';
import { BodyCapture, LEFT, RIGHT, facing } from './BodyCapture.js';
import { FaceCapture, headFrame, newFrame } from './FaceCapture.js';

const { Quaternion, Vector3 } = THREE;

// A hand's 21 landmarks follow the 33 of the body: first the figure's left hand, then its right.
const HANDS = { l: 33, r: 54 };
const WRIST = 0, INDEX = 5, MIDDLE = 9, LITTLE = 17;
const FINGERS = { Thumb: 1, Index: 5, Middle: 9, Ring: 13, Little: 17 }; // the landmark each one starts at
const RESTING = .4; // the most of a face shape that can count as the performer's resting face
const OTHER_CHEEK = { 234: 454, 454: 234 };

const opposite = name => name.replace( /(Left|Right)$/, side => side === 'Left' ? 'Right' : 'Left' );
const near = ( delta, seconds ) => 1 - Math.exp( - delta / seconds );

// The part of `rotation` that turns around `axis`.
function twist( rotation, axis ) {

	const along = rotation.x * axis.x + rotation.y * axis.y + rotation.z * axis.z;
	const around = new Quaternion( axis.x * along, axis.y * along, axis.z * along, rotation.w );
	return around.lengthSq() > 1e-9 ? around.normalize() : around.identity();

}

/**
 * Performs a whole character: body, head, hands, fingers and face from one camera.
 *
 * `settings.rig` is an armature as `BodyCapture` takes. `settings.face` is a mesh whose
 * morph targets carry the names the face tracker reports, such as `jawOpen` and
 * `mouthSmileLeft`. `settings.head` is an object with landmarks as `FaceCapture` takes,
 * on the armature's head, for a face that is drawn rather than modelled. One tracker finds the body first and then looks closer at the face
 * and hands, so expressions still come through when the whole body is in view.
 */
export class FigureCapture extends BodyCapture {

	tracker = 'holistic';

	constructor( options ) {

		super( options );
		const { scene, settings } = options, { parts, rest } = this;
		this.points.push( ...Array.from( { length: 42 }, () => new Vector3() ) );
		this.face = scene.getObjectByProperty( 'uuid', settings.face );
		this.shapes = Object.entries( this.face?.morphTargetDictionary ?? {} ).map( ( [ name, index ] ) => ( { name, index, resting: 0 } ) );
		this.frame = newFrame();
		this.mask = settings.head ? new FaceCapture( { ...options, settings: { head: settings.head } } ) : null;
		this.features = ( this.mask?.points ?? [] ).map( ( { object } ) => [ object, object.position.clone() ] );
		this.ahead = null; // undoes the way the tracker sees a face that looks ahead

		for ( const [ key, mark ] of [ [ 'l', LEFT ], [ 'r', RIGHT ] ] ) {

			const { hand, forearm, fingers } = parts[ key ], base = HANDS[ key ];
			if ( ! hand ) continue;
			for ( const [ digit, first ] of Object.entries( FINGERS ) ) ( fingers[ digit ] ?? [] ).slice( 0, 3 ).forEach( ( bone, i ) => {

				this.goals.set( bone, { from: [ base + first + i ], to: [ base + first + i + 1 ] } );

			} );

			// The knuckles tell how the palm is turned, which the way the hand points does not.
			const knuckle = digit => fingers[ digit ]?.[ 0 ] && rest.get( fingers[ digit ][ 0 ] ).head;
			const index = knuckle( 'Index' ), little = knuckle( 'Little' ), middle = knuckle( 'Middle' ) ?? index;
			if ( ! index || ! little ) continue;
			const wrist = rest.get( hand ).head;
			const palm = facing( index.clone().sub( little ), middle.clone().sub( wrist ), new Quaternion() ).invert();
			const turn = () => {

				if ( ! this.seen( base + WRIST ) ) return null;
				const at = i => this.points[ base + i ];
				return facing( at( INDEX ).clone().sub( at( LITTLE ) ), at( MIDDLE ).clone().sub( at( WRIST ) ), new Quaternion() ).multiply( palm );

			};
			Object.assign( this.goals.get( hand ), { turn } );
			// The forearm takes half of the palm's roll, as the two bones in it do.
			this.goals.set( forearm, { ...this.goals.get( forearm ), roll: ( target, axis ) => {

				const goal = turn();
				if ( ! goal ) return;
				const half = new Quaternion().slerp( twist( goal.multiply( target.clone().invert() ), axis ), .5 );
				target.premultiply( half );

			} } );

		}

	}

	targets() {

		return [ ...super.targets(), ...this.shapes.map( ( { index } ) => ( { kind: 'morph', object: this.face.uuid, property: String( index ) } ) ),
			...( this.mask?.points ?? [] ).map( ( { object } ) => ( { kind: 'object', object: object.uuid, property: 'position' } ) ) ];

	}

	landmark( index ) {

		if ( index < HANDS.l ) return super.landmark( index );
		const left = index < HANDS.r, own = left !== this.mirror;
		return this.streams.get( own ? 'vision.leftHand.world' : 'vision.rightHand.world' )?.[ index - ( left ? HANDS.l : HANDS.r ) ];

	}

	/** The head's rotation as the camera sees it, or null without a face. */
	seenHead() {

		const landmarks = this.streams.get( 'vision.face.landmarks' ), video = this.streams.get( 'vision.video' );
		if ( ! landmarks || ! video ) return null;
		const aspect = video.width / video.height;
		return headFrame( index => {

			const { x, y, z } = landmarks[ this.mirror ? OTHER_CHEEK[ index ] ?? index : index ];
			return new Vector3( ( this.mirror ? - x : x ) * aspect, - y, - z * aspect );

		}, this.frame ).rotation;

	}

	// The face's own landmarks show small turns and nods that the ears and nose miss.
	headTurn() {

		const rough = super.headTurn(), seen = this.seenHead();
		if ( ! seen ) return rough;
		const turned = this.level.clone().multiply( seen );
		if ( ! this.ahead ) this.ahead = turned.clone().invert().multiply( rough ?? new Quaternion() );
		return turned.multiply( this.ahead );

	}

	reset() {

		super.reset();
		// The landmarks at rest look ahead. Without them the first face seen has to tell.
		this.ahead = this.mask ? this.mask.rest.rotation.clone().invert() : null;
		for ( const [ object, place ] of this.features ) object.position.copy( place ); // not the last performer's expression
		for ( const { index } of this.shapes ) this.face.morphTargetInfluences[ index ] = 0;
		for ( const shape of this.shapes ) shape.resting = 0;

	}

	shape( name ) { return this.streams.get( 'vision.face.blendshape.' + ( this.mirror ? opposite( name ) : name ) ); }

	calibrate( first ) {

		if ( ! super.calibrate( first ) ) return false;
		const seen = this.seenHead();
		this.ahead = seen && this.level.clone().multiply( seen ).invert();
		if ( seen ) for ( const shape of this.shapes ) shape.resting = Math.min( RESTING, this.shape( shape.name ) ?? 0 );
		return true;

	}

	update( delta ) {

		super.update( delta );
		// Values of the last seen face stay on the bus, so look for the face itself.
		const seen = Boolean( this.streams.get( 'vision.face.landmarks' ) );
		if ( ! seen ) return; // hold the expression
		if ( this.mask?.ready ) {

			this.mask.mirror = this.mirror;
			this.mask.follow( delta );

		}
		const { morphTargetInfluences } = this.face ?? {};
		for ( const { name, index, resting } of this.shapes ) {

			const value = this.shape( name );
			if ( ! Number.isFinite( value ) ) continue;
			const goal = Math.max( 0, ( value - resting ) / ( 1 - resting ) );
			morphTargetInfluences[ index ] += ( goal - morphTargetInfluences[ index ] ) * near( delta, .035 );

		}

	}

}
