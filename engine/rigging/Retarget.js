import { armatureBones, armatureOf, boneRestFrames } from './Armature.js';
import { ikSettings } from './ArmatureIK.js';
import { humanoidParts, pairHumanoids } from './Humanoid.js';
import { MotionSampler } from './MotionSampler.js';

// Which way the figure stands in its rig: X to its left, Y up, Z forward.
export function bodyFrame( THREE, parts, frames ) {

	const at = bone => frames.get( bone ).head;
	const left = at( parts.l.thigh ).clone().sub( at( parts.r.thigh ) ).normalize();
	const top = parts.head ?? parts.spine.at( - 1 );
	const feet = at( parts.l.foot ).clone().add( at( parts.r.foot ) ).multiplyScalar( .5 );
	const up = at( top ).clone().sub( feet );
	up.addScaledVector( left, - up.dot( left ) ).normalize();
	const frame = new THREE.Quaternion().setFromRotationMatrix( new THREE.Matrix4().makeBasis( left, up, left.clone().cross( up ) ) );
	// Figures are almost always built square to their axes. A small lean is posture, not direction.
	const axes = [ left, up ].map( axis => {

		const snapped = axis.clone().round();
		return snapped.lengthSq() === 1 && axis.angleTo( snapped ) < .3 ? snapped : null;

	} );
	if ( ! axes.includes( null ) && ! axes[ 0 ].dot( axes[ 1 ] ) ) {

		frame.setFromRotationMatrix( new THREE.Matrix4().makeBasis( axes[ 0 ], axes[ 1 ], axes[ 0 ].clone().cross( axes[ 1 ] ) ) );

	}
	return frame;

}

function legLength( side, frames ) {

	const at = part => frames.get( side[ part ] ).head;
	return at( 'thigh' ).distanceTo( at( 'shin' ) ) + at( 'shin' ).distanceTo( at( 'foot' ) );

}

function lowest( up, heads ) {

	let height = Infinity;
	for ( const head of heads ) height = Math.min( height, head.dot( up ) );
	return height;

}

function frameTimes( clip, fps ) {

	const times = [ 0 ];
	for ( let i = 1; i / fps < clip.duration - 1e-4; i ++ ) times.push( i / fps );
	if ( clip.duration > 0 ) times.push( clip.duration );
	return times;

}

/**
 * Carry a motion from one humanoid armature to another with different proportions, names or rest pose.
 *
 * Returns `{ clip, pairs, scale, unmatched }`. The clip moves `targetRig` and is not added to it.
 * Limbs copy the performer's directions, so a T-pose and an A-pose rig end up in the same pose. The hips
 * travel in proportion to leg length, and the lowest joint of the take meets the lowest joint of the figure's
 * rest pose. IK controls inside the target rig follow the hands and feet, which leaves IK usable for edits.
 *
 * `travel: false` keeps the figure over its starting spot. `floor: false` skips the height adjustment.
 */
export function retargetMotion( THREE, sourceRig, clip, targetRig, { fps = 30, travel = true, floor = true, pairs = pairHumanoids( sourceRig, targetRig ), name = clip.name } = {} ) {

	if ( sourceRig === targetRig ) throw new Error( 'Choose two different armatures.' );
	if ( !( fps > 0 && fps <= 240 ) ) throw new Error( 'Choose a frame rate up to 240.' );
	const sampler = new MotionSampler( sourceRig, clip );
	const sourceFrames = boneRestFrames( THREE, sourceRig ), targetFrames = boneRestFrames( THREE, targetRig );
	const sourceParts = humanoidParts( sourceRig ), targetParts = humanoidParts( targetRig );
	const sourceBody = bodyFrame( THREE, sourceParts, sourceFrames ), targetBody = bodyFrame( THREE, targetParts, targetFrames );
	const turn = targetBody.clone().multiply( sourceBody.clone().invert() );
	const turnInverse = turn.clone().invert();
	const scale = ( legLength( targetParts.l, targetFrames ) + legLength( targetParts.r, targetFrames ) ) /
		( legLength( sourceParts.l, sourceFrames ) + legLength( sourceParts.r, sourceFrames ) );
	const sourceIndex = new Map( sampler.bones.map( ( bone, i ) => [ bone, i ] ) );

	// target pose = turned source motion since rest, on top of this rest orientation.
	const byTarget = new Map();
	for ( const { source, target, kind } of pairs ) {

		const from = sourceFrames.get( source ), to = targetFrames.get( target );
		if ( ! from || ! to ) throw new Error( 'Every matched bone needs a rest pose.' );
		const rest = to.quaternion.clone();
		if ( kind === 'limb' ) {

			const have = to.tail.clone().sub( to.head ).normalize();
			const want = from.tail.clone().sub( from.head ).normalize().applyQuaternion( turn );
			rest.premultiply( new THREE.Quaternion().setFromUnitVectors( have, want ) );

		}
		byTarget.set( target, {
			source: sourceIndex.get( source ), rest, undo: from.quaternion.clone().invert().multiply( turnInverse )
		} );

	}

	const bones = armatureBones( targetRig ).filter( bone => targetFrames.has( bone ) );
	const up = new THREE.Vector3( 0, 1, 0 ).applyQuaternion( targetBody );
	const hips = targetParts.hips, hipsSource = sourceIndex.get( sourceParts.hips );
	const times = frameTimes( clip, fps );

	// Where the performer's floor is: a low percentile ignores a few bad frames.
	let lift = 0;
	if ( floor ) {

		// Compare like with like: a rig without toe joints is measured at the ankles.
		const measured = [ 'l', 'r' ].flatMap( side => [ 'foot', 'toe' ].filter( part => sourceParts[ side ][ part ] && targetParts[ side ][ part ] ).map( part => [ side, part ] ) );
		const sourceUp = new THREE.Vector3( 0, 1, 0 ).applyQuaternion( sourceBody ), point = new THREE.Vector3();
		const feet = measured.map( ( [ side, part ] ) => sourceIndex.get( sourceParts[ side ][ part ] ) );
		const lows = times.map( time => {

			const positions = sampler.sample( time );
			return lowest( sourceUp, feet.map( i => point.fromArray( positions, i * 3 ).clone() ) );

		} ).sort( ( a, b ) => a - b );
		const targetFeet = measured.map( ( [ side, part ] ) => targetParts[ side ][ part ] );
		lift = lowest( up, targetFeet.map( bone => targetFrames.get( bone ).head ) ) - lows[ Math.floor( lows.length * .02 ) ] * scale;

	}

	const controls = [];
	for ( const owner of bones ) {

		const settings = ikSettings( owner.userData.armatureIK );
		const control = settings && bones.find( bone => bone.uuid === settings.target );
		if ( control && ! byTarget.has( control ) && armatureOf( control ) === targetRig ) controls.push( { control, owner, useTail: settings.useTail } );

	}

	const world = new Map( bones.map( bone => [ bone, { head: new THREE.Vector3(), quaternion: new THREE.Quaternion(), scale: targetFrames.get( bone ).scale } ] ) );
	const rotations = new Map( [ ...byTarget.keys() ].map( bone => [ bone, [] ] ) );
	const places = new Map( [ hips, ...controls.map( entry => entry.control ) ].map( bone => [ bone, [] ] ) );
	const start = new THREE.Vector3(), point = new THREE.Vector3(), q = new THREE.Quaternion(), last = new Map();
	const intoParent = ( bone, vector ) => {

		const parent = world.get( bone.parent );
		return parent ? vector.sub( parent.head ).applyQuaternion( q.copy( parent.quaternion ).invert() ).divideScalar( parent.scale ) : vector;

	};
	times.forEach( ( time, frame ) => {

		sampler.sample( time );
		for ( const bone of bones ) {

			const rest = bone.userData.armatureBone, pose = world.get( bone ), parent = world.get( bone.parent );
			const match = byTarget.get( bone );
			if ( match ) pose.quaternion.copy( turn ).multiply( sampler.worldRotations[ match.source ] ).multiply( match.undo ).multiply( match.rest ).normalize();
			else {

				pose.quaternion.fromArray( rest.quaternion );
				if ( parent ) pose.quaternion.premultiply( parent.quaternion );

			}
			if ( bone === hips ) {

				pose.head.copy( sampler.worldPositions[ hipsSource ] ).applyQuaternion( turn ).multiplyScalar( scale );
				if ( frame === 0 ) start.copy( pose.head );
				if ( ! travel ) {

					// Height still follows the performance. Only movement across the floor stops.
					point.copy( pose.head ).sub( start );
					pose.head.sub( point.addScaledVector( up, - point.dot( up ) ) );
					point.copy( start ).addScaledVector( up, - start.dot( up ) );
					const rested = targetFrames.get( hips ).head;
					pose.head.sub( point ).add( point.copy( rested ).addScaledVector( up, - rested.dot( up ) ) );

				}
				pose.head.addScaledVector( up, lift );
				places.get( hips ).push( ...intoParent( hips, point.copy( pose.head ) ).toArray() );

			} else {

				pose.head.fromArray( rest.position );
				if ( parent ) pose.head.multiplyScalar( parent.scale ).applyQuaternion( parent.quaternion ).add( parent.head );

			}
			if ( ! match ) continue;
			q.copy( pose.quaternion );
			if ( parent ) q.premultiply( parent.quaternion.clone().invert() );
			// Neighbouring keys on the same side of the sphere interpolate the short way.
			const before = last.get( bone );
			if ( before && before.dot( q ) < 0 ) q.set( - q.x, - q.y, - q.z, - q.w );
			last.set( bone, q.clone() );
			rotations.get( bone ).push( q.x, q.y, q.z, q.w );

		}
		for ( const { control, owner, useTail } of controls ) {

			const pose = world.get( owner );
			point.set( 0, useTail ? owner.userData.armatureBone.length * pose.scale : 0, 0 ).applyQuaternion( pose.quaternion ).add( pose.head );
			places.get( control ).push( ...intoParent( control, point ).toArray() );

		}

	} );
	const tracks = [
		...[ ...places ].map( ( [ bone, values ] ) => new THREE.VectorKeyframeTrack( bone.uuid + '.position', times, values ) ),
		...[ ...rotations ].map( ( [ bone, values ] ) => new THREE.QuaternionKeyframeTrack( bone.uuid + '.quaternion', times, values ) )
	];
	const matched = new Set( pairs.map( pair => pair.target ) );
	return {
		clip: new THREE.AnimationClip( name, times.at( - 1 ), tracks ), pairs, scale,
		unmatched: bones.filter( bone => ! matched.has( bone ) && ! controls.some( entry => entry.control === bone ) )
	};

}
