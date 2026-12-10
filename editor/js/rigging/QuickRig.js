import { boneRestFromPoints, createArmature, createBone } from '../../../engine/rigging/Armature.js';
import { ikSettings } from '../../../engine/rigging/ArmatureIK.js';

// Fit in mesh-local space so rotated and nested objects use their own axes.
export function fitQuickRig( THREE, mesh, preset ) {

	const bounds = new THREE.Box3().setFromBufferAttribute( mesh.geometry.attributes.position );
	const size = bounds.getSize( new THREE.Vector3() );
	const offset = bounds.getCenter( new THREE.Vector3() );
	bounds.translate( offset.clone().negate() );
	if ( bounds.isEmpty() || ! size.toArray().every( Number.isFinite ) ) throw new Error( 'The mesh needs finite bounds.' );
	const rig = createArmature( THREE, ( mesh.name || 'Mesh' ) + ' Rig' );
	rig.clear();
	const point = ( x, y, z = 0 ) => new THREE.Vector3( x * size.x, bounds.min.y + y * size.y, z * size.z );
	function bone( name, parent, start, end, connected = false ) {

		const head = parent.worldToLocal( start.clone() ).toArray();
		const tail = parent.worldToLocal( end.clone() ).toArray();
		const child = createBone( THREE, name, boneRestFromPoints( THREE, head, tail, 0, connected ) );
		parent.add( child );
		return child;

	}
	if ( preset === 'chain' ) {

		const axis = [ 'y', 'x', 'z' ].reduce( ( longest, axis ) => size[ axis ] > size[ longest ] ? axis : longest );
		let parent = rig;
		for ( let i = 0; i < 4; i ++ ) {

			const start = new THREE.Vector3(), end = new THREE.Vector3();
			start[ axis ] = bounds.min[ axis ] + size[ axis ] * i / 4;
			end[ axis ] = start[ axis ] + size[ axis ] / 4;
			parent = bone( 'Chain.' + String( i + 1 ).padStart( 3, '0' ), parent, start, end, i > 0 );

		}

	} else if ( preset === 'humanoid' ) {

		if ( size.x < .001 || size.y < .001 ) throw new Error( 'The humanoid needs width along X and height along Y.' );
		const hips = bone( 'Hips', rig, point( 0, .49 ), point( 0, .6 ) );
		const spine = bone( 'Spine', hips, point( 0, .6 ), point( 0, .75 ), true );
		const chest = bone( 'Chest', spine, point( 0, .75 ), point( 0, .82 ), true );
		const neck = bone( 'Neck', chest, point( 0, .82 ), point( 0, .87 ), true );
		bone( 'Head', neck, point( 0, .87 ), point( 0, .99 ), true );
		for ( const side of [ 1, - 1 ] ) {

			const suffix = side === 1 ? '.L' : '.R';
			const p = ( x, y, z ) => point( side * x, y, z );
			const shoulder = bone( 'Clavicle' + suffix, chest, p( 0, .82 ), p( .13, .81 ), true );
			const arm = bone( 'UpperArm' + suffix, shoulder, p( .13, .81 ), p( .29, .79, -.04 ), true );
			const forearm = bone( 'Forearm' + suffix, arm, p( .29, .79, -.04 ), p( .43, .78 ), true );
			bone( 'Hand' + suffix, forearm, p( .43, .78 ), p( .5, .78 ), true );
			const thigh = bone( 'Thigh' + suffix, hips, p( .067, .50 ), p( .07, .26, .08 ) );
			const shin = bone( 'Shin' + suffix, thigh, p( .07, .26, .08 ), p( .075, .055 ), true );
			bone( 'Foot' + suffix, shin, p( .075, .055 ), p( .075, .018, .36 ), true );
			for ( const [ name, owner, target ] of [ [ 'Hand IK', forearm, p( .43, .78 ) ], [ 'Foot IK', shin, p( .075, .055 ) ] ] ) {

				const end = target.clone();
				end.y += size.y * .045;
				const control = bone( name + suffix, rig, target, end );
				control.userData.armatureBone.deform = false;
				owner.userData.armatureIK = ikSettings( { target: control.uuid } );

			}

		}

		const bones = rig.getObjectsByProperty( 'isBone', true );
		rig.userData.armature.collections = [ [ 'IK Controls', false ], [ 'Deform', true ] ].map( ( [ name, deform ] ) => ( {
			id: THREE.MathUtils.generateUUID(), name, visible: true, solo: false, parent: null,
			bones: bones.filter( bone => ( bone.userData.armatureBone.deform !== false ) === deform ).map( bone => bone.uuid )
		} ) );

	} else throw new Error( 'Choose a humanoid or chain rig.' );
	rig.position.copy( offset ).multiply( mesh.scale ).applyQuaternion( mesh.quaternion ).add( mesh.position );
	rig.quaternion.copy( mesh.quaternion );
	rig.scale.copy( mesh.scale );
	if ( ! mesh.matrixAutoUpdate ) {

		rig.matrixAutoUpdate = false;
		rig.matrix.copy( mesh.matrix ).multiply( new THREE.Matrix4().makeTranslation( offset.x, offset.y, offset.z ) );
		rig.matrix.decompose( rig.position, rig.quaternion, rig.scale );

	}
	return rig;

}
