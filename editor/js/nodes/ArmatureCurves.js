import { hasRestriction } from '../ObjectRestrictions.js';
import { armatureBones, armatureOf, boneRestFrames } from '../rigging/Armature.js?v=armature-apply';
import { boneCollectionMembers, findBoneCollection } from '../rigging/BoneCollections.js';
import { bendFrames, bendHandleFrames, bendHandles, posedBendFrames } from '../rigging/BendyBones.js?v=bendy-handles';

export function resolveGeometryRig( scene, host, source ) {

	if ( ! scene ) return {};
	let selected = source ? scene.getObjectByProperty( 'uuid', source ) : null;
	let rig = armatureOf( selected );
	if ( ! source ) {

		const binding = host?.userData.armatureBinding;
		if ( binding ) rig = armatureOf( scene.getObjectByProperty( 'uuid', binding.rig ) );
		for ( let parent = host; parent && ! rig; parent = parent.parent ) {

			rig = armatureOf( parent );
			if ( parent.isBone && rig ) selected = parent;

		}

	}
	return rig && ! hasRestriction( rig, 'disabled' ) ? { rig, selected } : {};

}

export function sampleArmatureCurves( THREE, scene, host, { source, name = '', collection = '', rest = false } ) {

	const { rig, selected } = resolveGeometryRig( scene, host, source );
	if ( ! rig ) return [];
	const group = collection.trim();
	const sourceBones = group ? boneCollectionMembers( rig, findBoneCollection( rig, group ), true ) :
		selected?.isBone ? [ selected ] : armatureBones( rig );
	const query = name.trim();
	const bones = sourceBones.filter( bone => ( ! selected?.isBone || selected === bone ) &&
		( ! query || bone.name === query || bone.uuid === query ) && bone.userData.armatureBone && ! hasRestriction( bone, 'disabled' ) );
	if ( ! bones.length ) return [];
	const inverse = new THREE.Matrix4();
	if ( host ) {

		host.updateWorldMatrix( true, false );
		if ( ! host.matrixWorld.determinant() ) return [];
		inverse.copy( host.matrixWorld ).invert();

	}
	rig.updateWorldMatrix( true, true );
	let frames, byId;
	if ( rest ) {

		frames = new Map( Array.from( boneRestFrames( THREE, rig ), ( [ bone, frame ] ) => [ bone,
			new THREE.Matrix4().compose( frame.head, frame.quaternion, new THREE.Vector3().setScalar( frame.scale ) ) ] ) );
		byId = new Map( Array.from( frames.keys(), bone => [ bone.uuid, bone ] ) );

	}
	return bones.map( bone => {

		const settings = bone.userData.armatureBone;
		const basis = frames ? frames.get( bone ) : bone.matrixWorld;
		const toHost = inverse.clone();
		if ( frames ) toHost.multiply( rig.matrixWorld );
		toHost.multiply( basis );
		const curve = frames ? bendFrames( THREE, settings, null, basis,
			...bendHandleFrames( bendHandles( bone, byId ), handle => frames.get( handle ) ) ) : posedBendFrames( THREE, bone, settings );
		const local = curve ? curve.map( frame => new THREE.Vector3().setFromMatrixPosition( frame ) ) :
			[ new THREE.Vector3(), new THREE.Vector3( 0, settings.length, 0 ) ];
		return { bone: bone.uuid, name: bone.name, points: local.map( point => point.applyMatrix4( toHost ).toArray() ) };

	} );

}
