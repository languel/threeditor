// The dancer inside the costume: a whole human body that follows the figure's joints, with tights, slippers and stage paint
// laid on it as cloth and colour. Its shape comes from models/dancers.glb, which tools/triadic-dancers.py makes from GNM
// Body (Google LLC, Apache-2.0). Three ideas are taken from iz: twist shared out along a limb by helper joints, parts woven from
// the body beneath them so that they move with it, and skin that lets red light furthest round into the shade.
//
// A garment is only a line on the body: cover( point ) says how far a place is from its edge in metres, less than 0 inside.

import { Color, Bone, BufferAttribute, BufferGeometry, Group, Matrix4, Quaternion, Skeleton, SkinnedMesh, Vector3 } from 'three';
import { dancerMaterials } from './paint.js';
import { POINTE } from './figure.js';

const RAD = Math.PI / 180, FORWARD = new Vector3( 0, 0, 1 ), DOWN = new Vector3( 0, - 1, 0 );
const clamp = ( x, a = 0, b = 1 ) => Math.min( b, Math.max( a, x ) );
export const ramp = ( a, b, x ) => { const t = clamp( ( x - a ) / ( b - a ) ); return t * t * ( 3 - 2 * t ); };

// --- The file --------------------------------------------------------------

async function bytes( url ) {

	if ( url.protocol === 'file:' ) { const { readFile } = await import( 'node:fs/promises' ); return new Uint8Array( await readFile( url ) ); }
	const answer = await fetch( url );
	if ( ! answer.ok ) throw new Error( `The dancers' bodies could not be loaded: ${ answer.status }` );
	return new Uint8Array( await answer.arrayBuffer() );

}
const file = await bytes( new URL( '../models/dancers.glb', import.meta.url ) ), view = new DataView( file.buffer, file.byteOffset ), textLength = view.getUint32( 12, true );
const gltf = JSON.parse( new TextDecoder().decode( file.subarray( 20, 20 + textLength ) ) );
const KINDS = { 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5126: Float32Array }, SIZES = { SCALAR: 1, VEC3: 3, VEC4: 4 };
const read = index => { const { bufferView, componentType, count, type } = gltf.accessors[ index ], part = gltf.bufferViews[ bufferView ], from = 28 + textLength + part.byteOffset, Kind = KINDS[ componentType ], length = count * SIZES[ type ]; return new Kind( file.slice( from, from + length * Kind.BYTES_PER_ELEMENT ).buffer ); };
const primitives = gltf.meshes[ 0 ].primitives, shared = primitives[ 0 ].attributes;
const JOINTS = read( shared.JOINTS_0 ), WEIGHTS = read( shared.WEIGHTS_0 ), FACES = primitives.map( one => read( one.indices ) );
const NAMES = gltf.skins[ 0 ].joints.map( i => gltf.nodes[ i ].name ), index = Object.fromEntries( NAMES.map( ( name, i ) => [ name, i ] ) ), TWIST = gltf.extras.twist;
const woman = read( shared.POSITION ), change = read( primitives[ 0 ].targets[ 0 ].POSITION );
const COUNT = woman.length / 3;

// How much of a point belongs to a limb. Fingers and twist helpers count with it.
const LIMBS = { arm: /_(arm|elbow|hand)/, leg: /_(leg|knee|foot|toe)/, foot: /_(foot|toe)/, hand: /_hand/, head: /^head$|_eye$/, neck: /^neck$/ };
const share = Object.fromEntries( Object.entries( LIMBS ).map( ( [ name, test ] ) => {

	const in_ = NAMES.map( one => test.test( one ) ? 1 / 255 : 0 ), out = new Float32Array( COUNT );
	for ( let i = 0; i < COUNT; i ++ ) for ( let k = 0; k < 4; k ++ ) out[ i ] += in_[ JOINTS[ i * 4 + k ] ] * WEIGHTS[ i * 4 + k ];
	return [ name, out ];

} ) );

const people = {};
export function person( who ) {

	if ( people[ who ] ) return people[ who ];
	// 'man-2' is the same man with another face.
	const { people: others, points, step } = gltf.extras.faces, other = others[ who ];
	const position = ( other?.like ?? who ) === 'man' ? woman.map( ( x, i ) => x + change[ i ] ) : woman.slice(), { height, joints, ...marks } = other ?? gltf.extras.people[ who ];
	if ( other ) { const move = read( other.move ); read( points ).forEach( ( at, i ) => { for ( let k = 0; k < 3; k ++ ) position[ at * 3 + k ] += move[ i * 3 + k ] * step; } ); }
	const at = Object.fromEntries( Object.entries( joints ).map( ( [ name, p ] ) => [ name, new Vector3( ...p ) ] ) );
	const far = ( a, b ) => at[ a ].distanceTo( at[ b ] );
	let tip = - 1;
	for ( let i = 0; i < COUNT; i ++ ) if ( share.foot[ i ] > .5 ) tip = Math.max( tip, position[ i * 3 + 2 ] );
	// The figure's proportions, as this body has them.
	const proportions = Object.fromEntries( Object.entries( {
		ankle: at.left_foot.y, shin: far( 'left_knee', 'left_foot' ), thigh: far( 'left_leg', 'left_knee' ), hips: at.left_leg.x, pelvis: at.left_leg.y + .02,
		shoulders: at.left_arm.x - .008, shoulder: at.left_arm.y - .016, neck: at.neck.y, head: at.head.y, upperArm: far( 'left_arm', 'left_elbow' ), foreArm: far( 'left_elbow', 'left_hand' ), foot: ( tip - at.left_foot.z ) / 1.05, ball: at.left_toe_base.z - at.left_foot.z, under: at.left_toe_base.y
	} ).map( ( [ key, value ] ) => [ key, value / height ] ) );
	people[ who ] = { who, position, height, joints: at, marks, proportions, normal: normals( position, FACES[ 0 ] ), girth: girth( position, at ) };
	people[ who ].lifted = lifted( people[ who ] );
	people[ who ].stretched = {};
	return people[ who ];

}

function normals( position, faces ) {

	const geometry = new BufferGeometry();
	geometry.setAttribute( 'position', new BufferAttribute( position, 3 ) );
	geometry.setIndex( new BufferAttribute( faces, 1 ) );
	geometry.computeVertexNormals();
	return geometry.attributes.normal.array;

}

// The trunk seen from above, height by height: how far it reaches from its middle line towards an angle (0 the dancer's
// left, a quarter turn the front). Bodices are cut to this.
function girth( position, at ) {

	const rows = 72, turns = 72, low = .8, high = 1.5, table = new Float32Array( rows * turns ), back = y => - .012 + .03 * ramp( 1.25, .95, y );
	for ( let i = 0; i < COUNT; i ++ ) {

		if ( share.arm[ i ] > .35 || share.head[ i ] > .5 ) continue;
		const x = position[ i * 3 ], y = position[ i * 3 + 1 ], z = position[ i * 3 + 2 ] - back( y ), row = Math.round( ( y - low ) / ( high - low ) * ( rows - 1 ) );
		if ( row < 0 || row >= rows ) continue;
		const turn = ( Math.round( Math.atan2( z, x ) / Math.PI / 2 * turns ) + turns ) % turns;
		table[ row * turns + turn ] = Math.max( table[ row * turns + turn ], Math.hypot( x, z ) );

	}
	// Empty cells and little steps are filled and smoothed from around them.
	const get = ( r, t ) => table[ clamp( r, 0, rows - 1 ) * turns + ( t + turns ) % turns ];
	for ( let pass = 0; pass < 6; pass ++ ) {

		const next = table.slice();
		for ( let r = 0; r < rows; r ++ ) for ( let t = 0; t < turns; t ++ ) { let sum = 0, n = 0; for ( let a = - 1; a < 2; a ++ ) for ( let b = - 1; b < 2; b ++ ) { const v = get( r + a, t + b ); if ( v ) { sum += v; n ++; } } if ( n && ( pass > 2 || ! get( r, t ) ) ) next[ r * turns + t ] = sum / n; }
		table.set( next );

	}
	const reach = ( y, angle ) => {

		const r = clamp( ( y - low ) / ( high - low ) ) * ( rows - 1 ), t = ( ( angle / Math.PI / 2 ) % 1 + 1 ) % 1 * turns, r0 = Math.min( rows - 2, Math.floor( r ) ), t0 = Math.floor( t ), a = r - r0, b = t - t0;
		return ( get( r0, t0 ) * ( 1 - b ) + get( r0, t0 + 1 ) * b ) * ( 1 - a ) + ( get( r0 + 1, t0 ) * ( 1 - b ) + get( r0 + 1, t0 + 1 ) * b ) * a;

	};
	return { reach, middle: back };

}

// The shoulders when the arms go up. Blended joints alone fold the skin into a notch there. So the arm is raised once, the
// skin round the shoulder is let settle as a cloth would, and the difference is kept as a shape that comes in with the arm.
export const RAISED = new Vector3( .34, .94, .02 ).normalize();
function lifted( body ) {

	const { position, joints: J, height, normal } = body, faces = FACES[ 0 ], shapes = [];
	const beside = new Map(), link = ( a, b ) => { if ( ! beside.has( a ) ) beside.set( a, new Set() ); beside.get( a ).add( b ); };
	for ( const [ side, s ] of [ [ 'left', 1 ], [ 'right', - 1 ] ] ) {

		const S = J[ side + '_arm' ], C = J[ side + '_shoulder' ], near = new Set(), p = new Vector3(), q = new Vector3();
		for ( let i = 0; i < COUNT; i ++ ) if ( p.fromArray( position, i * 3 ).distanceTo( S ) < .24 ) near.add( i );
		beside.clear();
		for ( let t = 0; t < faces.length; t += 3 ) { const [ a, b, c ] = faces.subarray( t, t + 3 ); if ( near.has( a ) && near.has( b ) && near.has( c ) ) { link( a, b ); link( a, c ); link( b, a ); link( b, c ); link( c, a ); link( c, b ); } }
		const goal = S.clone().add( q.set( - s * .025, .045, 0 ).multiplyScalar( height ) ), arm = J[ side + '_elbow' ].clone().sub( S ).normalize();
		const about = ( from, to, turn ) => new Matrix4().makeTranslation( to ).multiply( new Matrix4().makeRotationFromQuaternion( turn ) ).multiply( new Matrix4().makeTranslation( - from.x, - from.y, - from.z ) );
		const collar = about( C, C, new Quaternion().setFromUnitVectors( S.clone().sub( C ).normalize(), goal.clone().sub( C ).normalize() ) ), up = about( S, goal, new Quaternion().setFromUnitVectors( arm, q.set( RAISED.x * s, RAISED.y, RAISED.z ).clone() ) ), still = new Matrix4();
		const moves = NAMES.map( name => name.startsWith( side ) ? /_shoulder/.test( name ) ? collar : /_(arm|elbow|hand)/.test( name ) ? up : still : still );
		// Skinned, and the blended matrix of every point kept.
		const list = [ ...near ].filter( i => beside.has( i ) ), blend = new Map(), at = new Map(), was = new Map();
		for ( const i of list ) {

			const m = new Matrix4(), e = m.elements.fill( 0 );
			for ( let k = 0; k < 4; k ++ ) { const w = WEIGHTS[ i * 4 + k ] / 255, from = moves[ JOINTS[ i * 4 + k ] ].elements; for ( let n = 0; n < 16; n ++ ) e[ n ] += from[ n ] * w; }
			blend.set( i, m );
			was.set( i, new Vector3().fromArray( position, i * 3 ) );
			at.set( i, was.get( i ).clone().applyMatrix4( m ) );

		}
		const mask = i => ramp( .185, .10, was.get( i ).distanceTo( S ) );
		const settle = points => { let now = points; for ( let pass = 0; pass < 70; pass ++ ) { const next = new Map(); for ( const i of list ) { const own = now.get( i ), m = mask( i ); if ( ! m ) { next.set( i, own ); continue; } const mean = new Vector3(); for ( const n of beside.get( i ) ) mean.add( now.get( n ) ); next.set( i, own.clone().lerp( mean.divideScalar( beside.get( i ).size ), .6 * m ) ); } now = next; } return now; };
		const soft = settle( at ), plain = settle( was ), shape = new Float32Array( COUNT * 3 ), light = new Float32Array( COUNT * 3 ), posed = position.slice(), turn = new Quaternion(), scale = new Vector3();
		for ( const i of list ) {

			// The body's own small forms go back on, turned as the skin is turned there.
			blend.get( i ).decompose( p, turn, scale );
			const goal_ = was.get( i ).clone().sub( plain.get( i ) ).applyQuaternion( turn ).add( soft.get( i ) );
			goal_.toArray( posed, i * 3 );
			goal_.applyMatrix4( blend.get( i ).clone().invert() ).sub( was.get( i ) ).toArray( shape, i * 3 );

		}
		const lit = normals( posed, faces );
		for ( const i of list ) { const m = mask( i ); if ( ! m ) continue; p.fromArray( lit, i * 3 ).transformDirection( blend.get( i ).clone().invert() ); q.fromArray( normal, i * 3 ); p.sub( q ).multiplyScalar( Math.min( 1, m * 3 ) ).toArray( light, i * 3 ); }
		shapes.push( { shape, light } );

	}
	return shapes;

}

// A foot that points. Turned at one joint it would break there: a knuckle in front, the heel out behind, the sole a plank. A
// dancer's foot shares the bend out over ankle, instep and toes. So the foot is pointed once with the bend spread along it, and
// the difference is kept as a shape that comes in as the foot points. arch: how much further the toes go, radians.
export function stretched( body, ankle, arch ) {

	const key = ankle.toFixed( 3 ) + arch.toFixed( 3 );
	if ( body.stretched[ key ] ) return body.stretched[ key ];
	const { position, joints: J, normal } = body, faces = FACES[ 0 ];
	return body.stretched[ key ] = [ 'left', 'right' ].map( side => {

		const A = J[ side + '_foot' ], B = J[ side + '_toe_base' ], along = B.clone().sub( A ).setY( 0 ).normalize(), axis = new Vector3( 0, 1, 0 ).cross( along ), p = new Vector3();
		const list = [], at = new Map(), beside = new Map(), foot = new Map(), toes = new Map(), blend = new Map();
		for ( let i = 0; i < COUNT; i ++ ) if ( share.leg[ i ] > .5 && position[ i * 3 ] * A.x > 0 && position[ i * 3 + 1 ] < A.y + .2 ) { list.push( i ); beside.set( i, new Set() ); }
		for ( let t = 0; t < faces.length; t += 3 ) for ( const [ m, n ] of [ [ 0, 1 ], [ 1, 2 ], [ 2, 0 ] ] ) { const a = faces[ t + m ], b = faces[ t + n ]; if ( beside.has( a ) && beside.has( b ) ) { beside.get( a ).add( b ); beside.get( b ).add( a ); } }
		const part = ( i, test ) => { let sum = 0; for ( let k = 0; k < 4; k ++ ) if ( test.test( NAMES[ JOINTS[ i * 4 + k ] ] ) ) sum += WEIGHTS[ i * 4 + k ] / 255; return sum; };
		const spread = ( from, passes ) => { let now = from; for ( let n = 0; n < passes; n ++ ) { const next = new Map(); for ( const i of list ) { let sum = 0; const near = beside.get( i ); for ( const j of near ) sum += now.get( j ); next.set( i, near.size ? now.get( i ) * .4 + sum / near.size * .6 : now.get( i ) ); } now = next; } return now; };
		for ( const i of list ) { foot.set( i, part( i, /_(foot|toe)/ ) ); toes.set( i, part( i, /_toe/ ) ); }
		const bent = spread( foot, 46 ), curled = spread( toes, 30 );
		// Beyond the ball the shoe is stiff, so its tip lies where the figure says it does.
		const reach = i => p.fromArray( position, i * 3 ).sub( A ).dot( along ), ball = B.clone().sub( A ).dot( along );
		const turn = ( to, centre, angle ) => to.sub( centre ).applyAxisAngle( axis, angle ).add( centre );
		for ( const i of list ) {

			const stiff = ramp( ball * .9, ball * 1.25, reach( i ) ), high = ramp( A.y + .19, A.y + .12, position[ i * 3 + 1 ] );
			const w = MIX( bent.get( i ), 1, stiff ) * high, c = MIX( curled.get( i ), 1, stiff );
			// The heel is drawn up towards the calf and stands out less.
			const from = new Vector3().fromArray( position, i * 3 ), back = Math.max( 0, - .004 - reach( i ) ) * ramp( A.y + .05, A.y - .02, from.y );
			from.y += .014 * ramp( - .012, - .045, reach( i ) ) * ramp( .035, 0, from.y );
			// A shoe with a block is nearly as wide at its end as at the ball.
			if ( arch > 0 ) from.addScaledVector( axis, ( p.fromArray( position, i * 3 ).sub( A ).dot( axis ) - .004 * Math.sign( A.x ) ) * .55 * ramp( ball * 1.1, ball * 1.5, reach( i ) ) );
			from.addScaledVector( along, back * .42 );
			at.set( i, turn( turn( from, B, arch * c ), A, ankle * w ) );
			// What the joints alone make of it, to be undone.
			const f = foot.get( i ), t = toes.get( i ), pitch = new Matrix4().makeTranslation( A ).multiply( new Matrix4().makeRotationAxis( axis, ankle ) ).multiply( new Matrix4().makeTranslation( - A.x, - A.y, - A.z ) ), curl = pitch.clone().multiply( new Matrix4().makeTranslation( B ) ).multiply( new Matrix4().makeRotationAxis( axis, arch ) ).multiply( new Matrix4().makeTranslation( - B.x, - B.y, - B.z ) ), m = new Matrix4(), e = m.elements;
			for ( let n = 0; n < 16; n ++ ) e[ n ] = e[ n ] * ( 1 - f ) + pitch.elements[ n ] * ( f - t ) + curl.elements[ n ] * t;
			blend.set( i, m );

		}
		// The skin settles over ankle and instep.
		const easy = i => ramp( ball * 1.15, ball * .8, reach( i ) ) * ramp( A.y + .17, A.y + .08, position[ i * 3 + 1 ] );
		for ( let pass = 0; pass < 36; pass ++ ) { const was = new Map( at ); for ( const i of list ) { const near = beside.get( i ), k = easy( i ) * ( pass % 2 ? - .53 : .5 ); if ( ! k || ! near.size ) continue; const mean = new Vector3(); for ( const j of near ) mean.add( was.get( j ) ); at.set( i, was.get( i ).clone().lerp( mean.divideScalar( near.size ), k ) ); } }
		// Where the heel meets the calf the skin would fold.
		const heel = i => ramp( .0, - .022, reach( i ) ) * ramp( A.y + .11, A.y + .04, position[ i * 3 + 1 ] );
		for ( let pass = 0; pass < 30; pass ++ ) { const was = new Map( at ); for ( const i of list ) { const near = beside.get( i ), k = .55 * heel( i ); if ( ! k || ! near.size ) continue; const mean = new Vector3(); for ( const j of near ) mean.add( was.get( j ) ); at.set( i, was.get( i ).clone().lerp( mean.divideScalar( near.size ), k ) ); } }
		// The block: the end of the shoe is a small flat face to stand on.
		let low = Infinity;
		for ( const i of list ) low = Math.min( low, at.get( i ).y );
		if ( arch > 0 ) for ( const i of list ) { const q = at.get( i ), h = q.y - low; if ( h < BLOCK ) q.y = low + h * h / BLOCK; }
		const shape = new Float32Array( COUNT * 3 ), light = new Float32Array( COUNT * 3 ), posed = position.slice(), q = new Vector3();
		for ( const i of list ) { at.get( i ).toArray( posed, i * 3 ); at.get( i ).clone().applyMatrix4( blend.get( i ).clone().invert() ).sub( p.fromArray( position, i * 3 ) ).toArray( shape, i * 3 ); }
		const lit = normals( posed, faces );
		for ( const i of list ) if ( position[ i * 3 + 1 ] < A.y + .17 ) p.fromArray( lit, i * 3 ).transformDirection( blend.get( i ).clone().invert() ).sub( q.fromArray( normal, i * 3 ) ).toArray( light, i * 3 );
		return { shape, light };

	} );

}
const BLOCK = .014, MIX = ( a, b, t ) => a + ( b - a ) * t;

// --- Hands -----------------------------------------------------------------

const FINGERS = [ 'index', 'middle', 'ring', 'pinky' ];
// Degrees each finger bends at its three joints, how far the fingers close up, and how far the thumb comes in.
export const HANDS = {
	soft: { index: [ - 4, 6, 3 ], middle: [ 6, 10, 6 ], ring: [ 8, 11, 6 ], pinky: [ 1, 8, 4 ], close: .92, thumb: [ 20, 6, 8 ] },
	flat: { index: [ 2, 2, 1 ], middle: [ 3, 2, 1 ], ring: [ 3, 2, 1 ], pinky: [ 2, 2, 1 ], close: .95, thumb: [ 14, 2, 2 ] },
	mitten: { index: [ 1, 3, 2 ], middle: [ 3, 3, 2 ], ring: [ 3, 3, 2 ], pinky: [ 1, 3, 2 ], close: 1.1, thumb: [ 10, 4, 4 ] },
	fist: { index: [ 62, 88, 48 ], middle: [ 66, 90, 50 ], ring: [ 70, 90, 50 ], pinky: [ 74, 88, 46 ], close: .8, thumb: [ 26, 30, 38 ] }
};

// --- The dancer ------------------------------------------------------------

const _q = new Quaternion(), _r = new Quaternion(), _s = new Quaternion(), _a = new Vector3(), _b = new Vector3(), _c = new Vector3(), _m = new Matrix4();
const basis = ( along, front ) => { // the turn of something that hangs along -Y with its front to +Z

	const y = _a.copy( along ).negate().normalize(), z = _b.copy( front ).addScaledVector( y, - front.dot( y ) ).normalize();
	return new Quaternion().setFromRotationMatrix( _m.makeBasis( _c.crossVectors( y, z ), y, z ) );

};
const twistOf = ( q, axis ) => { let a = 2 * Math.atan2( q.x * axis.x + q.y * axis.y + q.z * axis.z, q.w ); if ( a > Math.PI ) a -= Math.PI * 2; if ( a < - Math.PI ) a += Math.PI * 2; return a; };

export class Dancer extends Group {

	// garments: up to eight of { cover, colour or [ left, right ], rough, thick }, each over the last one; dressed( ) makes the usual ones.
	// headless: a mask stands in place of the head. paint: see paint.js.
	constructor( figure, { who = 'woman', garments = [], hands = 'soft', skin, paint, hide, headless = false } = {} ) {

		super();
		this.name = 'Dancer';
		const body = this.body = person( who );
		Object.assign( this, { figure, hands: HANDS[ hands ] ?? hands } );
		this.scaling = figure.size.height / body.height;
		this.bones = NAMES.map( name => { const bone = new Bone(); bone.name = name; bone.matrixAutoUpdate = false; this.add( bone ); return bone; } );
		const spots = NAMES.map( ( name, i ) => body.joints[ NAMES[ TWIST[ i ][ 0 ] ] ] );
		this.skeleton = new Skeleton( this.bones, spots.map( p => new Matrix4().makeTranslation( - p.x, - p.y, - p.z ) ) );
		this.turns = NAMES.map( () => new Quaternion() );
		this.places = NAMES.map( () => new Vector3() );
		this.measure();

		const { position, normal } = body, placed = position.slice(), edges = [ 0, 1 ].map( () => new Float32Array( COUNT * 4 ).fill( 1 ) ), point = {};
		const { left_arm: S, left_elbow: E, left_hand: H, left_foot: A, left_toe_base: T } = body.joints, upper = S.distanceTo( E ), fore = E.distanceTo( H );
		for ( let i = 0; i < COUNT; i ++ ) {

			const x = position[ i * 3 ], y = position[ i * 3 + 1 ], z = position[ i * 3 + 2 ];
			_a.set( Math.abs( x ), y, z );
			for ( const name in share ) point[ name ] = share[ name ][ i ];
			// Along the arm in metres from the shoulder; along the foot from the ankle.
			const first = _b.copy( _a ).sub( S ).dot( _c.copy( E ).sub( S ).normalize() ), second = upper + _b.copy( _a ).sub( E ).dot( _c.copy( H ).sub( E ).normalize() ), third = upper + fore + _b.copy( _a ).sub( H ).dot( _c.copy( H ).sub( E ).normalize() );
			Object.assign( point, { x, y, z, side: x > 0 ? 'L' : 'R', along: second > upper + fore ? third : second > upper ? second : first, sole: ( Math.abs( x ) - A.x ) * ( T.x - A.x ) / Math.hypot( T.x - A.x, T.z - A.z ) + ( z - A.z ) * ( T.z - A.z ) / Math.hypot( T.x - A.x, T.z - A.z ), normal: _c.fromArray( normal, i * 3 ), body } );
			let out = 0;
			garments.forEach( ( { cover, thick = 0 }, k ) => { const d = edges[ k >> 2 ][ i * 4 + k % 4 ] = clamp( cover( point ), - .2, .2 ); out = Math.max( out, thick * ramp( .0005, - .0035, d ) ); } );
			for ( let k = 0; k < 3; k ++ ) placed[ i * 3 + k ] += normal[ i * 3 + k ] * out;

		}
		const attributes = { position: [ placed, 3 ], normal: [ garments.some( one => one.thick ) ? normals( placed, FACES[ 0 ] ) : normal, 3 ], grain: [ position, 3 ], edge: [ edges[ 0 ], 4 ], edge2: [ edges[ 1 ], 4 ], skinIndex: [ JOINTS, 4 ], skinWeight: [ WEIGHTS, 4, true ] };
		const materials = dancerMaterials( body, garments, { skin, paint } );
		this.meshes = [ 'skin', 'eye', 'cornea' ].map( ( name, k ) => {

			const geometry = new BufferGeometry();
			for ( const key in attributes ) geometry.setAttribute( key, new BufferAttribute( ...attributes[ key ] ) );
			let faces = FACES[ k ];
			// What a costume hides altogether needs not be drawn.
			if ( ( hide || headless ) && ! k ) faces = faces.filter( ( _, n ) => { const t = n - n % 3; return ! [ 0, 1, 2 ].every( m => { const i = faces[ t + m ]; return headless && ( position[ i * 3 + 1 ] > body.joints.head.y - .055 && share.arm[ i ] < .1 || position[ i * 3 + 1 ] > body.joints.neck.y + .03 && position[ i * 3 + 2 ] > .062 ) || hide?.( { x: position[ i * 3 ], y: position[ i * 3 + 1 ], z: position[ i * 3 + 2 ], arm: share.arm[ i ], leg: share.leg[ i ], head: share.head[ i ], neck: share.neck[ i ] } ); } ); } );
			geometry.setIndex( new BufferAttribute( faces, 1 ) );
			if ( k ) geometry.setAttribute( 'normal', new BufferAttribute( normals( position, faces ), 3 ) );
			if ( ! k ) { const shapes = [ ...body.lifted, ...stretched( body, ( figure.pointe ? POINTE.ankle : 42 ) * RAD, ( figure.pointe ? POINTE.arch : - 42 ) * RAD ) ]; geometry.morphAttributes = { position: shapes.map( one => new BufferAttribute( one.shape, 3 ) ), normal: shapes.map( one => new BufferAttribute( one.light, 3 ) ) }; geometry.morphTargetsRelative = true; }
			const mesh = this.dress( geometry, materials[ name ] );
			mesh.name = 'Body · ' + name;
			mesh.castShadow = k === 0;
			mesh.receiveShadow = k < 2;
			if ( headless && k ) mesh.visible = false;
			return mesh;

		} );
		// For the check of the movement: which points belong to a hand or forearm (1 left, 2 right) or an upper arm (3).
		const limb = Uint8Array.from( { length: COUNT }, ( _, i ) => { const j = NAMES[ JOINTS[ i * 4 ] ]; return /_(elbow|hand)/.test( j ) ? ( j.startsWith( 'left' ) ? 1 : 2 ) : /_arm|_shoulder/.test( j ) ? 3 : 0; } );
		for ( const mesh of this.meshes ) mesh.userData.limb = limb; // the three share their points

	}

	dress( geometry, material ) {

		const mesh = new SkinnedMesh( geometry, material );
		mesh.frustumCulled = false;
		mesh.castShadow = mesh.receiveShadow = true;
		mesh.bind( this.skeleton, new Matrix4() );
		this.add( mesh );
		return mesh;

	}

	// A costume part made round the body as it stands in the file, in the body's own metres: every point takes its joints from the
	// nearest point of the body, so the part bends as the body bends. only( name ) limits the joints it may follow.
	wear( geometry, material, only = name => ! /_(arm|elbow|hand|leg|knee|foot|toe)/.test( name ) ) {

		const { position } = this.body, CELL = .03, grid = this.grid ??= {}, key = ( x, y, z ) => Math.floor( x / CELL ) + '|' + Math.floor( y / CELL ) + '|' + Math.floor( z / CELL );
		if ( ! grid.ready ) { for ( let i = 0; i < COUNT; i ++ ) ( grid[ key( position[ i * 3 ], position[ i * 3 + 1 ], position[ i * 3 + 2 ] ) ] ??= [] ).push( i ); grid.ready = true; }
		const points = geometry.attributes.position, joints = new Uint8Array( points.count * 4 ), weights = new Float32Array( points.count * 4 ), may = NAMES.map( only );
		for ( let i = 0; i < points.count; i ++ ) {

			const x = points.getX( i ), y = points.getY( i ), z = points.getZ( i ), sum = new Map();
			// The few nearest points, the nearer the more.
			let near = [];
			for ( let ring = 1; ring < 9 && near.length < 6; ring ++ ) {

				near = [];
				for ( let a = - ring; a <= ring; a ++ ) for ( let b = - ring; b <= ring; b ++ ) for ( let c = - ring; c <= ring; c ++ ) for ( const j of grid[ key( x + a * CELL, y + b * CELL, z + c * CELL ) ] ?? [] ) if ( may[ JOINTS[ j * 4 ] ] ) near.push( [ ( position[ j * 3 ] - x ) ** 2 + ( position[ j * 3 + 1 ] - y ) ** 2 + ( position[ j * 3 + 2 ] - z ) ** 2, j ] );

			}
			near.sort( ( a, b ) => a[ 0 ] - b[ 0 ] );
			for ( const [ d, j ] of near.slice( 0, 12 ) ) for ( let k = 0; k < 4; k ++ ) { const joint = JOINTS[ j * 4 + k ]; if ( may[ joint ] ) sum.set( joint, ( sum.get( joint ) ?? 0 ) + WEIGHTS[ j * 4 + k ] / ( d + 1e-4 ) ); }
			const best = [ ...sum ].sort( ( a, b ) => b[ 1 ] - a[ 1 ] ).slice( 0, 4 ), total = best.reduce( ( t, [ , w ] ) => t + w, 0 );
			best.forEach( ( [ joint, w ], k ) => { joints[ i * 4 + k ] = joint; weights[ i * 4 + k ] = w / total; } );

		}
		geometry.setAttribute( 'skinIndex', new BufferAttribute( joints, 4 ) );
		geometry.setAttribute( 'skinWeight', new BufferAttribute( weights, 4 ) );
		return this.dress( geometry, material );

	}

	// What does not change: how each bone lies in the body as it stands in the file.
	measure() {

		const J = this.body.joints, rest = this.rest = {};
		for ( const side of [ 'left', 'right' ] ) {

			const s = side === 'left' ? 1 : - 1, bone = ( from, to, front ) => { const d = J[ to ].clone().sub( J[ from ] ), long = d.length(); d.divideScalar( long ); return { d, long, back: basis( d, front ).invert() }; };
			rest[ side + '_arm' ] = bone( side + '_arm', side + '_elbow', FORWARD );
			rest[ side + '_elbow' ] = bone( side + '_elbow', side + '_hand', FORWARD );
			rest[ side + '_leg' ] = bone( side + '_leg', side + '_knee', FORWARD );
			rest[ side + '_knee' ] = bone( side + '_knee', side + '_foot', FORWARD );
			rest[ side + '_shoulder' ] = bone( side + '_shoulder', side + '_arm', FORWARD );
			// The back of the hand, from its knuckles.
			const at = name => J[ `${ side }_hand_${ name }` ], wrist = J[ side + '_hand' ], back = at( 'index_1' ).clone().sub( wrist ).cross( at( 'pinky_1' ).clone().sub( wrist ) ).normalize();
			if ( back.x * s + back.y * .5 < 0 ) back.negate();
			const palm = at( 'middle_1' ).clone().sub( wrist ).normalize();
			rest[ side + '_hand' ] = { back: basis( palm, back ).invert(), up: back };
			const toe = J[ side + '_toe_base' ].clone().sub( J[ side + '_foot' ] );
			rest[ side + '_foot' ] = { back: new Quaternion().setFromAxisAngle( new Vector3( 0, 1, 0 ), - Math.atan2( toe.x, toe.z ) ) };
			// How the fingers turn, for this way of holding the hand.
			const { close, thumb } = this.hands, turns = {};
			for ( const finger of FINGERS ) {

				const d = at( finger + '_2' ).clone().sub( at( finger + '_1' ) ).normalize(), axis = back.clone().cross( d ).normalize().multiplyScalar( 1 ), flat = d.clone().addScaledVector( back, - d.dot( back ) ).normalize(), way = palm.clone().addScaledVector( back, - palm.dot( back ) ).normalize();
				const gather = new Quaternion().slerp( new Quaternion().setFromUnitVectors( flat, way ), close );
				this.hands[ finger ].forEach( ( bend, k ) => { turns[ finger + '_' + ( k + 1 ) ] = new Quaternion().setFromAxisAngle( axis, bend * RAD ); } );
				turns[ finger + '_1' ].premultiply( gather );

			}
			const along = at( 'thumb_2' ).clone().sub( at( 'thumb_1' ) ).normalize(), in_ = new Quaternion().setFromUnitVectors( along, along.clone().lerp( palm, .85 ).normalize() ), axis = back.clone().cross( along ).normalize();
			thumb.forEach( ( bend, k ) => { turns[ 'thumb_' + ( k + 1 ) ] = new Quaternion().setFromAxisAngle( axis, bend * RAD ); } );
			turns.thumb_1.multiply( new Quaternion().slerp( in_, 1 ) );
			rest[ side + '_hand' ].turns = turns;

		}

	}

	// --- Following the figure --------------------------------------------------

	update() {

		const { figure, turns: R, places: P, rest, scaling: k, body: { joints: J } } = this, j = figure.joints, at = name => index[ name ], set = ( name, turn ) => R[ at( name ) ].copy( turn );
		const hang = ( name, parent, offset = k ) => P[ at( name ) ].subVectors( J[ name ], J[ parent ] ).multiplyScalar( offset ).applyQuaternion( R[ at( parent ) ] ).add( P[ at( parent ) ] );
		// The trunk hangs between the hips and the shoulders.
		set( 'hips', j.hips.quaternion );
		P[ at( 'hips' ) ].addVectors( j.Lhip.position, j.Rhip.position ).multiplyScalar( .5 ).sub( _a.set( 0, J.left_leg.y - J.hips.y, J.left_leg.z - J.hips.z ).multiplyScalar( k ).applyQuaternion( j.hips.quaternion ) );
		R[ at( 'spine_1' ) ].copy( j.hips.quaternion ).slerp( j.waist.quaternion, .6 );
		R[ at( 'spine_2' ) ].copy( j.waist.quaternion ).slerp( j.chest.quaternion, .5 );
		set( 'spine_3', j.chest.quaternion );
		hang( 'spine_1', 'hips' ); hang( 'spine_2', 'spine_1' ); hang( 'spine_3', 'spine_2' );
		// Where the shoulders ask the chest to be, shared out over the spine.
		_b.addVectors( j.Lshoulder.position, j.Rshoulder.position ).multiplyScalar( .5 );
		const lifted = ( figure.state?.Lur > 60 || figure.state?.Rur > 60 );
		_c.set( 0, figure.size.shoulder - figure.size.chest, 0 ).applyQuaternion( j.chest.quaternion ).add( j.chest.position );
		if ( lifted ) _b.copy( _c );
		_a.set( 0, J.left_arm.y - J.spine_3.y - .016, J.left_arm.z - J.spine_3.z ).multiplyScalar( k ).applyQuaternion( j.chest.quaternion ).add( P[ at( 'spine_3' ) ] );
		_b.copy( _c ).sub( _a );
		P[ at( 'spine_1' ) ].addScaledVector( _b, .3 ); P[ at( 'spine_2' ) ].addScaledVector( _b, .65 ); P[ at( 'spine_3' ) ].add( _b );
		set( 'neck', j.neck.quaternion ); set( 'head', j.head.quaternion );
		hang( 'neck', 'spine_3' ); hang( 'head', 'neck' );
		// The head goes where the neck carries it, and what is worn on it follows.
		j.neck.position.copy( P[ at( 'neck' ) ] ); j.head.position.copy( P[ at( 'head' ) ] );
		this.gaze();

		for ( const side of [ 'left', 'right' ] ) {

			const S = side === 'left' ? 'L' : 'R', shoulder = j[ S + 'shoulder' ], elbow = j[ S + 'elbow' ], wrist = j[ S + 'wrist' ], hip = j[ S + 'hip' ], knee = j[ S + 'knee' ], ankle = j[ S + 'ankle' ];
			const bone = ( name, node ) => { R[ at( side + name ) ].copy( node.quaternion ).multiply( rest[ side + name ].back ); P[ at( side + name ) ].copy( node.position ); };
			bone( '_arm', shoulder ); bone( '_elbow', elbow ); bone( '_hand', wrist ); bone( '_leg', hip ); bone( '_knee', knee ); bone( '_foot', ankle );
			hang( side + '_shoulder', 'spine_3' );
			// The collarbone points at the shoulder, wherever the arm has taken it.
			const collar = rest[ side + '_shoulder' ];
			_a.copy( collar.d ).applyQuaternion( j.chest.quaternion );
			_b.copy( shoulder.position ).sub( P[ at( side + '_shoulder' ) ] );
			collar.now = _b.length();
			R[ at( side + '_shoulder' ) ].setFromUnitVectors( _a, _b.normalize() ).multiply( j.chest.quaternion );
			// Toes stay on the floor when the heel leaves it; a pointed foot goes on in its line.
			hang( side + '_toe_base', side + '_foot' );
			const f = figure.feet?.[ S ], bend = ! f ? 0 : figure.pointe ? f.bend : - f.pitch * ( 1 - f.free );
			_a.set( 1, 0, 0 ).applyQuaternion( ankle.quaternion );
			R[ at( side + '_toe_base' ) ].copy( R[ at( side + '_foot' ) ] ).premultiply( _q.setFromAxisAngle( _a, bend ) );
			for ( const [ finger, turn ] of Object.entries( rest[ side + '_hand' ].turns ) ) {

				const name = `${ side }_hand_${ finger }`, n = Number( finger.at( - 1 ) ), parent = n === 1 ? side + '_hand' : `${ side }_hand_${ finger.slice( 0, - 1 ) }${ n - 1 }`;
				hang( name, parent );
				R[ at( name ) ].copy( R[ at( parent ) ] ).multiply( turn );
				if ( n === 3 ) { const end = name.slice( 0, - 1 ) + 4; hang( end, name ); set( end, R[ at( name ) ] ); }

			}

		}
		this.settle();

	}

	// The eyes go a little ahead of the head, as a dancer's do.
	gaze() {

		const { figure, turns: R, places: P } = this, { score, state } = figure;
		let ahead = 0, down = 0;
		if ( score && state && this.time !== undefined ) { const next = score.sample( Math.min( score.end - 1e-3, this.time + .16 ) ), near = Math.abs( next.turn - state.turn ) < 60; ahead = near ? clamp( ( next.look - state.look ) + ( next.turn - state.turn ) * .7, - 22, 22 ) : 0; down = clamp( next.nod - state.nod, - 10, 10 ); }
		_q.setFromAxisAngle( _a.set( 0, 1, 0 ), ahead * RAD ).multiply( _r.setFromAxisAngle( _a.set( 1, 0, 0 ), ( down + 1.5 ) * RAD ) );
		for ( const eye of [ 'left_eye', 'right_eye' ] ) {

			const i = index[ eye ], h = index.head;
			P[ i ].subVectors( this.body.joints[ eye ], this.body.joints.head ).multiplyScalar( this.scaling ).applyQuaternion( R[ h ] ).add( P[ h ] );
			R[ i ].copy( R[ h ] ).multiply( _q );

		}

	}

	// Writes the matrices: place, turn, size, and the stretch that fits a bone to the figure's.
	settle() {

		const { turns: R, places: P, rest, bones, scaling: k, figure: { joints: j } } = this, long = {};
		for ( const side of [ 'left', 'right' ] ) {

			const S = side === 'left' ? 'L' : 'R', far = ( a, b ) => j[ S + a ].position.distanceTo( j[ S + b ].position );
			Object.assign( long, { [ side + '_arm' ]: far( 'shoulder', 'elbow' ), [ side + '_elbow' ]: far( 'elbow', 'wrist' ), [ side + '_leg' ]: far( 'hip', 'knee' ), [ side + '_knee' ]: far( 'knee', 'ankle' ), [ side + '_shoulder' ]: rest[ side + '_shoulder' ].now } );
			// How far each limb has turned about its own length: a limb of the trunk against the trunk, a forearm or shin with its end.
			for ( const [ name, trunk ] of [ [ '_arm', 'spine_3' ], [ '_leg', 'hips' ] ] ) {

				const own = rest[ side + name ], frame = R[ index[ trunk ] ], turn = R[ index[ side + name ] ];
				_a.copy( own.d ).applyQuaternion( turn ).applyQuaternion( _r.copy( frame ).invert() );
				own.swing = ( own.swing ??= new Quaternion() ).setFromUnitVectors( own.d, _a ).premultiply( frame );
				if ( name === '_arm' ) this.meshes[ 0 ].morphTargetInfluences[ side === 'left' ? 0 : 1 ] = ramp( .55, 1, _a.angleTo( own.d ) / RAISED.angleTo( _b.copy( own.d ).setX( Math.abs( own.d.x ) ) ) );
				own.turned = twistOf( _s.copy( own.swing ).invert().multiply( turn ), own.d );

			}
			for ( const [ name, end ] of [ [ '_elbow', '_hand' ], [ '_knee', '_foot' ] ] ) { const own = rest[ side + name ]; own.turned = twistOf( _s.copy( R[ index[ side + name ] ] ).invert().multiply( R[ index[ side + end ] ] ), own.d ); }
			// How far the foot points, seen from the shin.
			_a.copy( this.body.joints[ side + '_toe_base' ] ).sub( this.body.joints[ side + '_foot' ] ).setY( 0 ).normalize().applyQuaternion( R[ index[ side + '_foot' ] ] ).applyQuaternion( _s.copy( R[ index[ side + '_knee' ] ] ).invert() );
			this.meshes[ 0 ].morphTargetInfluences[ side === 'left' ? 2 : 3 ] = clamp( Math.asin( clamp( - _a.y, - 1, 1 ) ) / ( ( this.figure.pointe ? POINTE.ankle : 42 ) * RAD ), 0, 1.1 );

		}
		for ( let i = 0; i < bones.length; i ++ ) {

			const [ control, driver, part ] = TWIST[ i ], name = NAMES[ control ], own = rest[ name ], to = bones[ i ].matrix;
			_q.copy( R[ control ] );
			if ( own?.swing ) _q.copy( own.swing ).multiply( _r.setFromAxisAngle( own.d, own.turned * part ) );
			else if ( own?.turned !== undefined && driver >= 0 && part ) _q.multiply( _r.setFromAxisAngle( own.d, own.turned * part ) );
			to.compose( P[ control ], _q, _a.setScalar( k ) );
			if ( long[ name ] ) {

				// Longer or shorter along the bone only.
				const more = long[ name ] / ( own.long * k ) - 1, { x, y, z } = own.d;
				if ( Math.abs( more ) > 1e-4 ) to.multiply( _m.set( 1 + more * x * x, more * x * y, more * x * z, 0, more * x * y, 1 + more * y * y, more * y * z, 0, more * x * z, more * y * z, 1 + more * z * z, 0, 0, 0, 0, 1 ) );

			}
			bones[ i ].matrixWorldNeedsUpdate = true;

		}

	}

}

// --- The wardrobe ----------------------------------------------------------

// The usual garments, cut on the body: what they cover is said in metres on the body as it stands in the file.
//   leotard: { colour, neck, to }  trunk and arms: neck is how wide the opening is, to where the sleeve ends, along the arm
//   sleeves: { colour, from, to }  arms alone      tights: { colour, top }     gloves: { colour, from }
//   slippers: a colour or [ left, right ]          ribbons: a colour, for shoes tied at the ankle
//   hood: { colour, cheeks, neck, brow }: with cheeks it frames the face, with hair it covers the ears
export function dressed( who, { leotard, sleeves, tights, gloves, slippers, ribbons, hood } = {} ) {

	const { marks: { eye: { centre: [ , ey, ez ] } }, joints: J } = person( who ), out = [], reach = J.left_arm.distanceTo( J.left_elbow ) + J.left_elbow.distanceTo( J.left_hand ), neckAt = J.neck.y + .035;
	const line = points => x => { let i = 1; while ( i < points.length - 1 && x > points[ i ][ 0 ] ) i ++; const [ x0, y0 ] = points[ i - 1 ], [ x1, y1 ] = points[ i ], t = clamp( ( x - x0 ) / ( x1 - x0 ) ); return y0 + ( y1 - y0 ) * t; };
	const throat = line( [ [ - .06, .066 ], [ - .02, .046 ], [ .035, .029 ], [ .075, .034 ], [ .105, .046 ], [ .125, .07 ] ] ), cap = line( [ [ - .06, - .112 ], [ - .03, - .1 ], [ - .012, - .06 ], [ .004, .016 ], [ .03, .028 ], [ .06, .046 ], [ .12, .07 ] ] );
	// Hair combed over the ears, for those whose hat is small.
	const locks = line( [ [ - .06, - .112 ], [ - .03, - .1 ], [ .0, - .082 ], [ .03, - .05 ], [ .046, - .012 ], [ .062, .03 ], [ .12, .05 ] ] );
	const arm = ( from, to ) => p => p.arm > .25 ? Math.max( from - p.along, p.along - to ) : from < 0 ? .06 - p.arm * .24 : .2;
	if ( tights ) out.push( { cover: p => p.arm < .5 ? p.y - ( tights.top ?? 1.0 ) : .2, colour: tights.colour, rough: tights.rough ?? .84 } );
	if ( leotard ) { const { neck = .085, to = reach } = leotard, sleeve = arm( - 1, to ); out.push( { cover: p => p.head > .3 ? .2 : p.leg > .85 && ! leotard.legs ? .2 : Math.max( neck - Math.hypot( p.x, ( p.y - neckAt ) * 1.05, p.z + .012 ), p.y - neckAt, p.arm > .25 ? sleeve( p ) : - 1 ), colour: leotard.colour, rough: leotard.rough ?? .86, thick: leotard.thick, pure: leotard.pure } ); }
	if ( sleeves ) out.push( { cover: arm( sleeves.from ?? 0, sleeves.to ?? reach ), colour: sleeves.colour, rough: .84, thick: sleeves.thick, pure: sleeves.pure } );
	if ( gloves ) { const from = gloves.from ?? reach - .02; out.push( { cover: p => p.arm > .5 ? from - p.along : .2, colour: gloves.colour, rough: .72, thick: gloves.thick ?? .0008, pure: gloves.pure } ); }
	if ( slippers ) out.push( { cover: p => p.foot > .02 ? p.y - throat( p.sole ) : .2, colour: slippers, rough: .55, thick: .0016 } );
	if ( hood ) {

		const { cheeks = false, neck = false, brow = 0, hair = false } = hood;
		out.push( { cover: p => {

			if ( p.head + p.neck < .4 ) return .2;
			const up = p.y - ey, low = neck ? - 1 : ( - .118 - up ) * .9;
			const face = cheeks ? Math.min( ( 1 - Math.hypot( p.x / .058, ( up + .022 - brow / 2 ) / ( .078 + brow / 2 ) ) ) * .058, p.z - ez + .052 ) : ( ( hair ? locks : cap )( p.z ) + brow - up ) * .8;
			return Math.max( face, low );

		}, colour: hood.colour, rough: hood.rough ?? .8, thick: .0016 } );

	}
	// The same water in the colour as in the rest of the costume; see surface.
	const washed = colour => { const c = new Color( colour ), grey = c.r * .3 + c.g * .55 + c.b * .15; return c.lerp( new Color( grey * 1.06, grey, grey * .9 ), .24 ); };
	if ( ribbons ) out.ribbons = { colour: ribbons, at: J.left_foot };
	for ( const one of out ) if ( ! one.pure ) one.colour = Array.isArray( one.colour ) ? one.colour.map( washed ) : washed( one.colour );
	return out;

}
