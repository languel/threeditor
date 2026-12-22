import { boneSide } from './Humanoid.js';

const uuidTrack = /^(.*)\.(position|quaternion|scale)$/;

function sourceBones( root ) {

	const bones = [];
	( function visit( object ) {

		for ( const child of object.children ) if ( child.isBone ) {

			bones.push( child );
			visit( child );

		}

	} )( root );
	return bones;

}

// The joint a bone points at: the child that carries on the limb, not a finger, twist or face joint.
function mainChild( bone, heights ) {

	let children = bone.children.filter( child => child.isBone && child.position.lengthSq() > 1e-12 );
	if ( ! children.length ) return null;
	// A chest leads to the neck even though an arm is longer.
	const middle = boneSide( bone.name ) ? [] : children.filter( child => ! boneSide( child.name ) );
	if ( middle.length ) children = middle;
	return children.reduce( ( best, child ) => heights.get( child ) > heights.get( best ) ? child : best );

}

function uniformScale( vector ) {

	const { x, y, z } = vector;
	const scale = Math.cbrt( Math.abs( x * y * z ) );
	if ( !( scale > 0 ) || Math.max( Math.abs( x - scale ), Math.abs( y - scale ), Math.abs( z - scale ) ) > scale * .01 ) {

		throw new Error( 'This skeleton has mirrored or stretched bones. Apply their scale in the source file first.' );

	}
	return scale;

}

// Put every joint in its bind pose. A model can be saved mid-motion.
function applyBindPose( THREE, root, meshes ) {

	const bind = new Map();
	for ( const mesh of meshes ) mesh.skeleton.bones.forEach( ( bone, i ) => {

		if ( bone && ! bind.has( bone ) ) bind.set( bone, mesh.skeleton.boneInverses[ i ].clone().invert() );

	} );
	if ( ! bind.size ) return;
	const local = new THREE.Matrix4();
	for ( const bone of sourceBones( root ) ) {

		if ( ! bind.has( bone ) || ! bind.has( bone.parent ) ) continue;
		local.copy( bind.get( bone.parent ) ).invert().multiply( bind.get( bone ) ).decompose( bone.position, bone.quaternion, bone.scale );

	}

}

/**
 * Turn the bones under `root` into an authored armature, in place.
 *
 * Imported joints can have any local axes. Authored bones run along their own +Y, so each
 * joint is given a new local frame, and the bind matrices and clips are rewritten to match.
 * Skinned meshes look exactly as before and keep deforming on the GPU.
 *
 * Clips are not changed. The result holds rewritten copies of `clips` with the same UUIDs, for the caller to
 * store on the object that owned the originals. Returns `{ rig, bones, clips }`. `rig` is `root`.
 */
export function armatureFromSkeleton( THREE, root, { clips = root.animations ?? [], bindPose = true } = {} ) {

	const bones = sourceBones( root );
	if ( ! bones.length ) throw new Error( 'Choose the object that directly holds the skeleton’s root bone.' );
	if ( root.userData.armature || bones.some( bone => bone.userData.armatureBone ) ) throw new Error( 'This skeleton is already an armature.' );
	const own = new Set( bones );
	const meshes = [];
	let top = root;
	while ( top.parent ) top = top.parent;
	top.traverse( object => {

		if ( object.isSkinnedMesh && object.skeleton?.bones.some( bone => own.has( bone ) ) ) meshes.push( object );

	} );
	if ( meshes.some( mesh => mesh.skeleton.bones.some( bone => bone && ! own.has( bone ) ) ) ) {

		throw new Error( 'A mesh uses bones from outside this skeleton.' );

	}
	if ( bindPose ) applyBindPose( THREE, root, meshes );

	const heights = new Map();
	for ( const bone of [ ...bones ].reverse() ) {

		heights.set( bone, bone.position.length() + Math.max( 0, ...bone.children.filter( child => own.has( child ) ).map( child => heights.get( child ) ) ) );

	}

	// align: rotation from a joint's new frame to its old one, so old = new * align⁻¹.
	const align = new Map( [ [ root, new THREE.Quaternion() ] ] );
	const lengths = new Map(), connected = new Set();
	const up = new THREE.Vector3( 0, 1, 0 ), direction = new THREE.Vector3();
	for ( const bone of bones ) {

		const next = mainChild( bone, heights );
		const q = new THREE.Quaternion();
		if ( next ) {

			lengths.set( bone, next.position.length() );
			connected.add( next );
			q.setFromUnitVectors( up, direction.copy( next.position ).normalize() );

		} else {

			// A tip carries on in its parent's direction at a fraction of its length.
			const along = own.has( bone.parent ) && bone.position.lengthSq() > 1e-12 ? direction.copy( bone.position ).normalize() :
				own.has( bone.parent ) ? direction.copy( up ).applyQuaternion( align.get( bone.parent ) ) : direction.copy( up );
			q.setFromUnitVectors( up, along.applyQuaternion( bone.quaternion.clone().invert() ).normalize() );
			lengths.set( bone, ( lengths.get( bone.parent ) || heights.get( bones[ 0 ] ) || 1 ) * .3 );

		}
		align.set( bone, q );

	}

	const names = new Map();
	for ( const bone of bones ) if ( ! names.has( bone.name ) ) names.set( bone.name, bone );
	const byId = new Map( bones.map( bone => [ bone.uuid, bone ] ) );
	const converted = clips.map( clip => rebaseClip( THREE, clip, names, byId, align ) );

	for ( const bone of bones ) {

		const parentInverse = align.get( bone.parent ).clone().invert();
		bone.position.applyQuaternion( parentInverse );
		bone.quaternion.premultiply( parentInverse ).multiply( align.get( bone ) ).normalize();
		const scale = uniformScale( bone.scale );
		bone.scale.setScalar( scale );
		bone.userData = { ...bone.userData, armatureBone: {
			position: bone.position.toArray(), quaternion: bone.quaternion.toArray(), length: lengths.get( bone ), roll: 0,
			connected: connected.has( bone )
		} };
		if ( Math.abs( scale - 1 ) > 1e-6 ) bone.userData.armatureBone.scale = scale;
		bone.updateMatrix();

	}
	const turned = new Set(), matrix = new THREE.Matrix4();
	for ( const { skeleton } of meshes ) {

		if ( turned.has( skeleton ) ) continue;
		turned.add( skeleton );
		// Meshes can share one array of inverses between skeletons, so replace it.
		skeleton.boneInverses = skeleton.boneInverses.map( ( inverse, i ) => skeleton.bones[ i ] ?
			matrix.makeRotationFromQuaternion( align.get( skeleton.bones[ i ] ).clone().invert() ).clone().multiply( inverse ) : inverse );

	}
	for ( const bone of bones ) for ( const child of bone.children ) if ( ! own.has( child ) ) {

		// Objects carried by a joint keep their place.
		child.updateMatrix();
		child.applyMatrix4( matrix.makeRotationFromQuaternion( align.get( bone ).clone().invert() ) );

	}
	root.userData = { ...root.userData, armature: { version: 1 } };
	root.updateMatrixWorld( true );
	return { rig: root, bones, clips: converted };

}

function rebaseClip( THREE, clip, names, byId, align ) {

	const q = new THREE.Quaternion(), v = new THREE.Vector3();
	const tracks = clip.tracks.map( track => {

		const [ , node, property ] = uuidTrack.exec( track.name ) ?? [];
		const bone = byId.get( node ) ?? names.get( node ) ?? names.get( node?.split( '/' ).at( - 1 ) );
		if ( ! bone ) return track.clone();
		const next = track.clone();
		next.name = bone.uuid + '.' + property;
		if ( property === 'scale' ) return next;
		const parentInverse = align.get( bone.parent ).clone().invert();
		// Cubic glTF tracks hold tangents between values. The same turn applies to all of them.
		const values = next.values, size = property === 'position' ? 3 : 4;
		for ( let i = 0; i < values.length; i += size ) {

			if ( size === 3 ) v.fromArray( values, i ).applyQuaternion( parentInverse ).toArray( values, i );
			else q.fromArray( values, i ).premultiply( parentInverse ).multiply( align.get( bone ) ).toArray( values, i );

		}
		return next;

	} );
	const next = new THREE.AnimationClip( clip.name, clip.duration, tracks, clip.blendMode );
	next.uuid = clip.uuid; // Timeline strips refer to clips by UUID.
	next.userData = { ...clip.userData };
	return next;

}

// Metres per file unit. Motion files rarely state theirs, so read it from the performer's height.
export function motionUnitScale( height ) {

	if ( !( height > 0 ) ) return 1;
	if ( height >= .5 && height <= 3 ) return 1;
	if ( height >= 50 && height <= 300 ) return .01;
	return 1.7 / height;

}

function constantTrack( track, size ) {

	const { values } = track;
	for ( let i = size; i < values.length; i ++ ) if ( Math.abs( values[ i ] - values[ i % size ] ) > 1e-6 ) return false;
	return true;

}

/**
 * Read a BVH motion file into an armature with one clip in `rig.animations`.
 *
 * `scale` converts file units to scene units. Leave it out to detect it from the performer's
 * height. `fps` lowers the sampling rate; a rate above the file's own keeps every frame.
 */
export function armatureFromBVH( THREE, BVHLoader, text, { name = 'Motion', scale, fps } = {} ) {

	if ( ! /^\s*HIERARCHY\b/.test( text ) || ! /\bMOTION\b/.test( text ) ) throw new Error( 'This is not a BVH motion file.' );
	if ( scale !== undefined && !( Number.isFinite( scale ) && scale > 0 ) ) throw new Error( 'Choose a motion scale above zero.' );
	if ( fps !== undefined && !( Number.isFinite( fps ) && fps > 0 ) ) throw new Error( 'Choose a frame rate above zero.' );
	let result;
	try { result = new BVHLoader().parse( text ); }
	catch { throw new Error( 'The BVH file ends early or has a broken joint list.' ); }
	const { skeleton, clip } = result;
	if ( ! clip.tracks.length || ! clip.tracks[ 0 ].times.length ) throw new Error( 'The BVH file has no motion frames.' );
	if ( clip.tracks.some( track => track.values.some( value => ! Number.isFinite( value ) ) ) ) throw new Error( 'The BVH file has frames with missing values.' );

	const rig = new THREE.Group();
	rig.name = name;
	rig.add( skeleton.bones[ 0 ] );
	rig.updateMatrixWorld( true );
	const bounds = new THREE.Box3(), point = new THREE.Vector3();
	for ( const bone of skeleton.bones ) bounds.expandByPoint( bone.getWorldPosition( point ) );
	const extent = bounds.getSize( point );
	const height = Math.max( extent.y, extent.z );
	const units = scale ?? motionUnitScale( height );

	// Two joints can share a name in BVH, but the loader names tracks by joint. Address them by UUID.
	const joints = skeleton.bones.filter( bone => bone.name !== 'ENDSITE' );
	const step = fps ? 1 / fps : 0;
	const tracks = [];
	clip.tracks.forEach( ( track, index ) => {

		const bone = joints[ index >> 1 ];
		const position = index % 2 === 0;
		track.name = bone.uuid + ( position ? '.position' : '.quaternion' );
		if ( position ) {

			for ( let i = 0; i < track.values.length; i ++ ) track.values[ i ] *= units;

		}
		thinTrack( track, step );
		if ( position && constantTrack( track, 3 ) && point.fromArray( track.values ).distanceTo( bone.position.clone().multiplyScalar( units ) ) < 1e-5 ) return;
		tracks.push( track );

	} );
	for ( const bone of skeleton.bones ) bone.position.multiplyScalar( units );
	const motion = new THREE.AnimationClip( name, - 1, tracks );
	const { bones, clips } = armatureFromSkeleton( THREE, rig, { clips: [ motion ] } );
	// End sites only mark where the last bone stops, and that bone's length now holds it.
	for ( const bone of bones ) if ( bone.name === 'ENDSITE' ) bone.removeFromParent();
	rig.animations = clips;
	return { rig, clip: clips[ 0 ], scale: units, height: height * units };

}

// Keep the frames nearest to an even step, always with the first and last.
function thinTrack( track, step ) {

	const { times } = track;
	const last = times.length - 1;
	if ( ! step || last < 2 || times[ last ] / last >= step * .99 ) return;
	const size = track.getValueSize();
	const keep = [];
	for ( let i = 0, next = 0; i <= last; i ++ ) if ( i === last || times[ i ] >= next - step * 1e-3 ) {

		keep.push( i );
		next = ( Math.floor( times[ i ] / step + 1e-3 ) + 1 ) * step;

	}
	const values = new track.values.constructor( keep.length * size );
	keep.forEach( ( frame, i ) => values.set( track.values.subarray( frame * size, ( frame + 1 ) * size ), i * size ) );
	track.times = times.constructor.from( keep, frame => times[ frame ] );
	track.values = values;

}
