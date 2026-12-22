import { Matrix4, Quaternion, Vector3 } from 'three';

// A strip's place on the floor: clip.move = { x, z, turn }, in the units of the
// rig's parent and in degrees about the vertical through the rig's origin. It
// moves the whole phrase without touching its keys: the top bones of a rig, or
// an object that the strip moves itself.

const UP = new Vector3( 0, 1, 0 ), one = new Vector3( 1, 1, 1 );

// Bones with no bone above them.
export function topBones( root ) {

	if ( root.isBone ) return [ root ];
	return root.children.flatMap( topBones );

}

// The matrix from a node's parent up to, but not including, root.
function between( node, root ) {

	const matrix = new Matrix4();
	for ( let parent = node.parent; parent && parent !== root; parent = parent.parent ) matrix.premultiply( parent.matrix );
	return matrix;

}

// Floor axes to root's own space. A rig that stands along another axis, such
// as a Z-up import turned upright, still moves on the floor. An object that
// moves itself is already in its parent's space.
export function floorFrame( root, itself = false ) {

	if ( itself ) return new Matrix4();
	const up = UP.clone().applyQuaternion( root.quaternion.clone().invert() );
	const axis = [ 'x', 'y', 'z' ].reduce( ( best, name ) => Math.abs( up[ name ] ) > Math.abs( up[ best ] ) + 1e-6 ? name : best, 'y' );
	const vertical = new Vector3();
	vertical[ axis ] = Math.sign( up[ axis ] ) || 1;
	return new Matrix4().compose( new Vector3(), new Quaternion().setFromUnitVectors( UP, vertical ), one.clone().multiplyScalar( 1 / ( Math.abs( root.scale.y ) || 1 ) ) );

}

export function moveMatrix( { x = 0, z = 0, turn = 0 } ) {

	return new Matrix4().compose( new Vector3( x, 0, z ), new Quaternion().setFromAxisAngle( UP, turn * Math.PI / 180 ), one );

}

// The same move, as a matrix in the space of node's parent. undo gives its inverse.
export function nodeMove( root, node, move, undo = false ) {

	const itself = node === root, space = floorFrame( root, itself ).invert();
	if ( ! itself ) space.multiply( between( node, root ) );
	const matrix = moveMatrix( move );
	if ( undo ) matrix.invert();
	return space.clone().invert().multiply( matrix ).multiply( space );

}

export function moveValue( matrix, property, value ) {

	if ( property === 'position' ) return new Vector3( ...value ).applyMatrix4( matrix ).toArray();
	if ( property !== 'quaternion' ) return value;
	const turn = new Quaternion();
	matrix.decompose( new Vector3(), turn, new Vector3() );
	return turn.multiply( new Quaternion( ...value ) ).normalize().toArray();

}

// The move that brings one floor pose, { position, quaternion }, onto another,
// keeping its height and leaning as it was.
export function solveMove( from, to ) {

	const turned = to.quaternion.clone().multiply( from.quaternion.clone().invert() );
	const angle = 2 * Math.atan2( turned.y, turned.w ), turn = Math.atan2( Math.sin( angle ), Math.cos( angle ) );
	const place = from.position.clone().applyAxisAngle( UP, turn );
	return { x: to.position.x - place.x, z: to.position.z - place.z, turn: turn * 180 / Math.PI };

}
