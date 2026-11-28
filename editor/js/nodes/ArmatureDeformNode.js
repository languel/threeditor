import { armatureBones } from '../rigging/Armature.js?v=armature-apply';
import { createArmatureSkin, poseArmatureSkin } from '../rigging/ArmatureSkin.js?v=editor-baseline';
import { forEachVertex, sampleField } from './GeometryFields.js';
import { resolveGeometryRig } from './ArmatureCurves.js?v=armature-deform';

export function sampleDeformRig( THREE, scene, host, { source } ) {

	const { rig, selected } = resolveGeometryRig( scene, host, source );
	if ( ! rig ) return { signature: '', value: null };
	host?.updateWorldMatrix( true, false );
	rig.updateWorldMatrix( true, true );
	const hostWorld = host?.matrixWorld.clone() ?? new THREE.Matrix4();
	if ( ! hostWorld.determinant() || ! rig.matrixWorld.determinant() ) return { signature: '', value: null };
	const bones = armatureBones( rig ).filter( bone => bone.userData.armatureBone );
	const joint = source && selected?.isBone ? selected : undefined;
	return {
		value: { rig, hostWorld, bones, joint }, signature: JSON.stringify( [ rig.uuid, joint?.uuid, rig.matrixWorld.elements, hostWorld.elements,
			bones.map( bone => [ bone.uuid, bone.parent?.uuid, bone.matrixWorld.elements, bone.userData.armatureBone, bone.userData.armatureBendPose ] ) ] )
	};

}

export function deformGeometryWithRig( THREE, geometry, data, weights, influences, strength ) {

	if ( ! data || ! geometry.attributes.position?.count ) return geometry;
	const { rig, bones, hostWorld, joint } = data;
	const binding = {
		mode: weights === 'Bone Envelopes' ? 'envelope' : 'automatic', influences: Math.round( influences ),
		objectToRig: rig.matrixWorld.clone().invert().multiply( hostWorld ).toArray()
	};
	const skin = createArmatureSkin( THREE, geometry, rig, binding, bones, joint );
	if ( ! skin ) return geometry;
	try {

		const output = poseArmatureSkin( THREE, hostWorld, rig, skin );
		const { position, normal } = output.attributes;
		const point = new THREE.Vector3(), direction = new THREE.Vector3();
		forEachVertex( THREE, geometry, element => {

			const factor = sampleField( strength, element );
			if ( ! Number.isFinite( factor ) ) throw new Error( 'Armature Deform influence must be finite.' );
			if ( factor >= 1 ) return;
			const blend = Math.max( 0, factor );
			const { index } = element;
			point.fromBufferAttribute( position, index ).lerp( element.position, 1 - blend );
			position.setXYZ( index, point.x, point.y, point.z );
			if ( normal ) {

				direction.fromBufferAttribute( normal, index ).lerp( element.normal, 1 - blend ).normalize();
				normal.setXYZ( index, direction.x, direction.y, direction.z );

			}

		} );
		output.userData = structuredClone( geometry.userData );
		// Tangents upstream describe the rest surface. Renderers can derive the
		// tangent basis from the deformed normals and UVs instead.
		output.deleteAttribute( 'tangent' );
		output.computeBoundingBox();
		output.computeBoundingSphere();
		return output;

	} catch ( error ) {

		skin.output.dispose();
		throw error;

	}

}
