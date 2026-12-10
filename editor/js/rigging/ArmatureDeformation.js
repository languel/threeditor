import { armatureBones, isArmature } from './Armature.js?v=armature-apply';
import { withArmaturePose } from './ArmaturePose.js?v=stretch-to';
import { createWeightMirror, paintBoneWeight, paintMirrorCenter, weightPointKey } from './ArmatureWeights.js?v=bone-envelopes';
import { hasRestriction } from '../ObjectRestrictions.js';
import { withSceneGeometry } from '../nodes/SceneGeometryNodes.js?v=planar-compositor';
import { createArmatureSkin, poseArmatureSkin } from './ArmatureSkin.js?v=editor-baseline';

const records = new WeakMap();
const activeScenes = new WeakSet();

export function canDeformWithArmature( object ) {

	const positions = object?.geometry?.attributes.position;
	return !! positions?.count && positions.itemSize === 3 && ( object.isMesh || object.isLine || object.isPoints ) &&
		! object.isSkinnedMesh && ! object.isInstancedMesh && ! object.isBatchedMesh && ! object.splats && ! object.userData.runtimeOnly;

}

export function createArmatureBinding( THREE, object, rig, influences = 4, mode = 'automatic' ) {

	if ( ! canDeformWithArmature( object ) ) throw new Error( 'Select an editable mesh, stroke, curve, or point cloud.' );
	if ( ! isArmature( rig ) || ! armatureBones( rig ).some( bone => bone.userData.armatureBone ) ) {

		throw new Error( 'Choose an armature with at least one authored bone.' );

	}
	if ( ! Number.isInteger( influences ) || influences < 1 || influences > 4 ) throw new Error( 'Choose one to four bone influences.' );
	if ( mode !== 'automatic' && mode !== 'envelope' ) throw new Error( 'Choose automatic or envelope weights.' );
	rig.updateWorldMatrix( true, false );
	object.updateWorldMatrix( true, false );
	if ( ! rig.matrixWorld.determinant() || ! object.matrixWorld.determinant() ) throw new Error( 'Rig and object must have nonzero scale.' );
	const objectToRig = new THREE.Matrix4().copy( rig.matrixWorld ).invert().multiply( object.matrixWorld ).toArray();
	const previous = object.userData.armatureBinding;
	const binding = { rig: rig.uuid, objectToRig, influences, mode };
	if ( previous?.rig === rig.uuid && previous.weightSamples ) binding.weightSamples = previous.weightSamples;
	return binding;

}

export function releaseArmatureGeometry( object ) {

	const entry = records.get( object );
	entry?.output.dispose();
	records.delete( object );

}

function skinRecord( THREE, object, rig, binding ) {

	const source = object.geometry;
	const attributes = [ source.index, ...Object.values( source.attributes ), ...Object.values( source.morphAttributes ).flat() ];
	const versions = attributes.map( attribute => attribute?.data?.version ?? attribute?.version );
	let entry = records.get( object );
	const bones = armatureBones( rig ).filter( bone => bone.userData.armatureBone );
	const rest = bones.map( bone => bone.userData.armatureBone );
	const parents = bones.map( bone => bone.parent );
	if ( entry?.binding === binding && entry.source === source && entry.attributes.length === attributes.length &&
		attributes.every( ( attribute, index ) => attribute === entry.attributes[ index ] && versions[ index ] === entry.versions[ index ] ) &&
		entry.bones.length === bones.length &&
		bones.every( ( bone, index ) => bone === entry.bones[ index ] && rest[ index ] === entry.rest[ index ] && parents[ index ] === entry.parents[ index ] ) ) {

		return entry;

	}
	releaseArmatureGeometry( object );
	entry = createArmatureSkin( THREE, source, rig, binding, bones, null, true );
	if ( entry ) {

		Object.assign( entry, { binding, source, attributes, versions, bones, rest, parents } );
		records.set( object, entry );

	}
	return entry;

}

export function armatureVertexWeights( THREE, scene, object ) {

	const binding = object?.userData.armatureBinding;
	if ( ! binding || ! canDeformWithArmature( object ) || ! Array.isArray( binding.objectToRig ) ||
		binding.objectToRig.length !== 16 || ! binding.objectToRig.every( Number.isFinite ) ||
		! Number.isInteger( binding.influences ) || binding.influences < 1 || binding.influences > 4 ) return;
	const rig = scene.getObjectByProperty( 'uuid', binding.rig );
	if ( ! isArmature( rig ) || hasRestriction( rig, 'disabled' ) ) return;
	const entry = skinRecord( THREE, object, rig, binding );
	if ( ! entry ) return;
	const { boneIds, position, count, indices, weights } = entry;
	return {
		bones: entry.segments.map( segment => segment.bone ), boneIds, position, count,
		at( vertex ) {

			if ( ! Number.isInteger( vertex ) || vertex < 0 || vertex >= position.count ) return;
			const result = {};
			for ( let slot = vertex * count; slot < ( vertex + 1 ) * count; slot ++ ) {

				if ( weights[ slot ] > 0 ) result[ boneIds[ indices[ slot ] ] ] = weights[ slot ];

			}
			return result;

		}
	};

}

export function weightsForVertexEdits( THREE, scene, object, bone, vertices, value, mirrorX = false ) {

	const weights = armatureVertexWeights( THREE, scene, object );
	if ( ! weights?.boneIds.includes( bone ) ) throw new Error( 'Choose a deforming bone from the object’s armature.' );
	if ( ! Number.isFinite( value ) || value < 0 || value > 1 ) throw new Error( 'Weight must be between zero and one.' );
	const samples = {};
	const binding = object.userData.armatureBinding;
	const allowUnweighted = binding.mode === 'envelope';
	const mirror = mirrorX ? createWeightMirror( THREE, weights, binding.objectToRig, bone ) : null;
	for ( const vertex of vertices ) {

		const current = weights.at( vertex );
		if ( ! current ) throw new Error( 'Vertex index is outside the rest geometry.' );
		const key = weightPointKey( weights.position, vertex );
		samples[ key ] = paintBoneWeight( current, bone, value, weights.boneIds, weights.count, allowUnweighted );

	}
	if ( ! mirror ) return samples;
	for ( const vertex of vertices ) {

		const key = weightPointKey( weights.position, vertex );
		const other = mirror.pairedVertex( vertex );
		const otherKey = other === undefined ? undefined : weightPointKey( weights.position, other );
		if ( otherKey === key ) samples[ key ] = paintMirrorCenter( weights.at( vertex ), bone, mirror.bone, value, weights.boneIds, weights.count, allowUnweighted );
		if ( otherKey !== undefined && ! Object.hasOwn( samples, otherKey ) ) {

			samples[ otherKey ] = paintBoneWeight( weights.at( other ), mirror.bone, value, weights.boneIds, weights.count, allowUnweighted );

		}

	}
	return samples;

}

// Scope the posed geometry to presentation and ray queries. Modeling tools and
// scene serialization can continue to use the original editable rest geometry.
export function withArmatureDeformation( THREE, scene, draw, skip = null, skipRig = null ) {

	return withArmaturePose( THREE, scene, () =>
		withSceneGeometry( THREE, scene, visit => withWeightedPose( THREE, scene, draw, skip, skipRig, visit ), skip ), skipRig );

}

function withWeightedPose( THREE, scene, draw, skip, skipRig, visitSceneGeometry ) {

	if ( activeScenes.has( scene ) ) return draw();
	activeScenes.add( scene );
	const changes = [];
	try {

		scene.traverseVisible( object => {

			visitSceneGeometry?.( object );
			const binding = object.userData.armatureBinding;
			if ( ! binding ) {

				if ( records.has( object ) ) releaseArmatureGeometry( object );
				return;

			}
			if ( object === skip || binding.rig === skipRig?.uuid || ! canDeformWithArmature( object ) || hasRestriction( object, 'disabled' ) ) return;
			if ( ! Array.isArray( binding.objectToRig ) || binding.objectToRig.length !== 16 || ! binding.objectToRig.every( Number.isFinite ) ||
				! Number.isInteger( binding.influences ) || binding.influences < 1 || binding.influences > 4 ) return;
			const rig = scene.getObjectByProperty( 'uuid', binding.rig );
			if ( ! isArmature( rig ) ) { releaseArmatureGeometry( object ); return; }
			if ( hasRestriction( rig, 'disabled' ) ) return;
			const entry = skinRecord( THREE, object, rig, binding );
			object.updateWorldMatrix( true, false );
			rig.updateWorldMatrix( true, true );
			const geometry = entry && poseArmatureSkin( THREE, object.matrixWorld, rig, entry, object.morphTargetInfluences );
			if ( ! geometry ) return;
			changes.push( [ object, object.geometry ] );
			object.geometry = geometry;

		} );
		return draw();

	} finally {

		for ( const [ object, source ] of changes ) object.geometry = source;
		activeScenes.delete( scene );

	}

}
