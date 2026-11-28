import { armatureBones, boneRestScale, isArmature } from './Armature.js?v=armature-apply';
import { withArmaturePose } from './ArmaturePose.js?v=stretch-to';
import { createWeightMirror, normalizeBoneWeights, paintBoneWeight, paintMirrorCenter, weightPointKey } from './ArmatureWeights.js?v=bone-envelopes';
import { hasRestriction } from '../ObjectRestrictions.js';
import { boneDeformSettings, envelopeFactor } from './BoneEnvelopes.js';
import { bendFrames, bendHandleFrames, bendHandles } from './BendyBones.js?v=bendy-handles';
import { withSceneGeometry } from '../nodes/SceneGeometryNodes.js?v=armature-curves';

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

function restEntries( THREE, rig ) {

	const position = new THREE.Vector3(), rotation = new THREE.Quaternion();
	const scale = new THREE.Vector3();
	const matrixByBone = new Map();
	const entries = [];
	for ( const bone of armatureBones( rig ) ) {

		const rest = bone.userData.armatureBone;
		if ( ! rest ) continue;
		const matrix = new THREE.Matrix4().compose( position.fromArray( rest.position ), rotation.fromArray( rest.quaternion ), scale.setScalar( boneRestScale( rest ) ) );
		const parent = matrixByBone.get( bone.parent );
		if ( parent ) matrix.premultiply( parent );
		else if ( bone.parent !== rig ) continue;
		matrixByBone.set( bone, matrix );
		if ( rest.deform !== false ) entries.push( {
			bone, rest, inverseRest: matrix.clone().invert(), envelope: boneDeformSettings( rest ), scale: matrix.getMaxScaleOnAxis(),
			segment: new THREE.Line3(
				new THREE.Vector3().setFromMatrixPosition( matrix ),
				new THREE.Vector3( 0, rest.length, 0 ).applyMatrix4( matrix )
			)
		} );

	}
	let byId;
	for ( const entry of entries ) {

		const { bone, rest } = entry;
		if ( !( rest.bend?.segments > 1 ) ) continue;
		byId ??= new Map( [ ...matrixByBone.keys() ].map( bone => [ bone.uuid, bone ] ) );
		const handles = bendHandles( bone, byId );
		const frames = bendFrames( THREE, rest, null, matrixByBone.get( bone ), ...bendHandleFrames( handles, handle => matrixByBone.get( handle ) ) );
		if ( ! frames ) continue;
		const centers = frames.map( matrix => new THREE.Vector3().setFromMatrixPosition( matrix ) );
		entry.bend = {
			handles, restFrames: frames.map( matrix => matrix.invert() ),
			restHandleMatrices: handles.map( ( { bone } ) => matrixByBone.get( bone ) ),
			pieces: centers.slice( 1 ).map( ( center, index ) => new THREE.Line3( centers[ index ], center ) )
		};

	}
	return entries;

}

function bendParameters( THREE, position, segments, reference, count, skin ) {

	if ( ! segments.some( segment => segment.bend ) ) return;
	const point = new THREE.Vector3(), closest = new THREE.Vector3();
	const output = new Float32Array( skin.weights.length );
	const references = segments.map( segment => segment.bend && segment.inverseRest.clone().multiply( reference ) );
	for ( let vertex = 0; vertex < position.count; vertex ++ ) {

		for ( let slot = vertex * count; slot < ( vertex + 1 ) * count; slot ++ ) {

			if ( skin.weights[ slot ] === 0 ) continue;
			const id = skin.indices[ slot ];
			const bend = segments[ id ].bend;
			if ( ! bend ) continue;
			point.fromBufferAttribute( position, vertex ).applyMatrix4( references[ id ] );
			let nearest = Infinity;
			for ( const [ index, piece ] of bend.pieces.entries() ) {

				const t = piece.distanceSq() > 1e-16 ? piece.closestPointToPointParameter( point, true ) : 0;
				const distance = piece.at( t, closest ).distanceToSquared( point );
				if ( distance < nearest ) {

					nearest = distance;
					output[ slot ] = index + t;

				}

			}

		}

	}
	return output;

}

// Pick the nearest bone segments and normalize their distance-based weights.
// Measuring in armature rest space keeps weights fixed while the rig is posed.
function restWeights( THREE, position, bones, objectToRig, count, distanceScale, envelopes ) {

	const indices = new Uint32Array( count * position.count );
	const weights = new Float32Array( indices.length );
	const point = new THREE.Vector3(), nearest = new THREE.Vector3();
	const scores = new Float64Array( count );
	const distanceScaleSquared = distanceScale * distanceScale;
	const groups = new Map();
	for ( const [ id, { bone, rest } ] of bones.entries() ) {

		const key = rest.weightGroup || bone.uuid;
		if ( ! groups.has( key ) ) groups.set( key, [] );
		groups.get( key ).push( id );

	}
	for ( let vertex = 0; vertex < position.count; vertex ++ ) {

		point.fromBufferAttribute( position, vertex ).applyMatrix4( objectToRig );
		scores.fill( 0 );
		const start = vertex * count;
		for ( const group of groups.values() ) {

			// A subdivided bone still ranks as one influence against the rest
			// of the rig. Its nearest segment receives that influence.
			let id = group[ 0 ], best = - Infinity;
			for ( const candidate of group ) {

				const { segment, envelope, scale } = bones[ candidate ];
				const along = segment.closestPointToPointParameter( point, true );
				segment.at( along, nearest );
				const squared = point.distanceToSquared( nearest );
				const metric = envelopes ? envelope.weight * envelopeFactor( squared,
					( envelope.headRadius + ( envelope.tailRadius - envelope.headRadius ) * along ) * scale, envelope.distance * scale ) : - squared;
				if ( metric > best ) {

					id = candidate;
					best = metric;

				}

			}
			const score = envelopes ? best : 1 / ( ( - best / distanceScaleSquared + .0025 ) ** 2 );
			for ( let rank = 0; rank < count; rank ++ ) {

				if ( score <= scores[ rank ] ) continue;
				for ( let offset = count - 1; offset > rank; offset -- ) {

					scores[ offset ] = scores[ offset - 1 ];
					indices[ start + offset ] = indices[ start + offset - 1 ];

				}
				scores[ rank ] = score;
				indices[ start + rank ] = id;
				break;

			}

		}
		const total = scores.reduce( ( sum, value ) => sum + value, 0 );
		for ( let rank = 0; rank < count; rank ++ ) weights[ start + rank ] = total ? scores[ rank ] / total : 0;

	}
	return { indices, weights };

}

export function releaseArmatureGeometry( object ) {

	const entry = records.get( object );
	entry?.output.dispose();
	records.delete( object );

}

function skinRecord( THREE, object, rig, binding ) {

	const source = object.geometry;
	const position = source.attributes.position;
	const normal = source.attributes.normal;
	const attributes = [ source.index, ...Object.values( source.attributes ) ];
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
	const segments = restEntries( THREE, rig );
	if ( ! segments.length ) return;
	const count = Math.min( segments.length, binding.influences );
	const reference = new THREE.Matrix4().fromArray( binding.objectToRig );
	const scale = binding.weightDistanceScale;
	const skin = restWeights( THREE, position, segments, reference, count, Number.isFinite( scale ) && scale > 0 ? scale : 1, binding.mode === 'envelope' );
	const boneIds = segments.map( entry => entry.bone.uuid );
	const samples = binding.weightSamples;
	if ( samples ) for ( let vertex = 0; vertex < position.count; vertex ++ ) {

		const override = samples[ weightPointKey( position, vertex ) ];
		const normalized = override && normalizeBoneWeights( override, boneIds, count );
		const erased = binding.mode === 'envelope' && override && ! Object.keys( override ).length;
		if ( ! normalized && ! erased ) continue;
		let slot = vertex * count;
		skin.weights.fill( 0, slot, slot + count );
		for ( const [ bone, weight ] of Object.entries( normalized ?? {} ) ) {

			skin.indices[ slot ] = boneIds.indexOf( bone );
			skin.weights[ slot ++ ] = weight;

		}

	}
	entry = {
		binding, source, position, normal, attributes, versions, bones, rest, parents,
		segments, count, boneIds, ...skin, output: source.clone(), meshWorld: null, boneWorld: [],
		matrices: segments.map( () => new THREE.Matrix4() ), normals: segments.map( () => new THREE.Matrix3() ),
		bendParameters: bendParameters( THREE, position, segments, reference, count, skin )
	};
	entry.poseBones = entry.bendParameters ? bones : segments.map( segment => segment.bone );
	records.set( object, entry );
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

function deform( THREE, object, rig, entry ) {

	const { segments, output, position, normal, matrices, normals, count, indices, weights, poseBones, bendParameters } = entry;
	object.updateWorldMatrix( true, false );
	rig.updateWorldMatrix( true, true );
	if ( ! object.matrixWorld.determinant() || ! rig.matrixWorld.determinant() ) return;
	const meshToRig = new THREE.Matrix4().copy( rig.matrixWorld ).invert().multiply( object.matrixWorld );
	const bendPoses = bendParameters && poseBones.map( bone => bone.userData.armatureBendPose );
	if ( entry.meshWorld?.equals( object.matrixWorld ) && entry.rigWorld.equals( rig.matrixWorld ) &&
		poseBones.every( ( bone, index ) => entry.boneWorld[ index ].equals( bone.matrixWorld ) &&
			( ! bendPoses || entry.bendPoses[ index ] === bendPoses[ index ] ) ) ) return output;
	entry.meshWorld = object.matrixWorld.clone();
	entry.rigWorld = rig.matrixWorld.clone();
	entry.boneWorld = poseBones.map( bone => bone.matrixWorld.clone() );
	entry.bendPoses = bendPoses;
	const worldToMesh = new THREE.Matrix4().copy( object.matrixWorld ).invert();

	for ( const [ index, { bone, inverseRest, rest, bend } ] of segments.entries() ) {

		matrices[ index ].multiplyMatrices( worldToMesh, bone.matrixWorld ).multiply( inverseRest ).multiply( meshToRig );
		normals[ index ].getNormalMatrix( matrices[ index ] );
		if ( ! bend ) continue;
		const handles = bendHandleFrames( bend.handles, handle => handle.matrixWorld,
			( _handle, index ) => bend.restHandleMatrices[ index ]?.clone().premultiply( rig.matrixWorld ) );
		const frames = bendFrames( THREE, rest, bone.userData.armatureBendPose, bone.matrixWorld, ...handles );
		const from = inverseRest.clone().multiply( meshToRig );
		const into = worldToMesh.clone().multiply( bone.matrixWorld );
		bend.matrices = frames?.map( ( frame, index ) => into.clone().multiply( frame ).multiply( bend.restFrames[ index ] ).multiply( from ) );
		bend.normals = bend.matrices?.map( matrix => new THREE.Matrix3().getNormalMatrix( matrix ) );

	}
	const deformed = output.attributes.position;
	const deformedNormal = output.attributes.normal;
	const initial = new THREE.Vector3(), vertex = new THREE.Vector3(), component = new THREE.Vector3();
	const initialNormal = new THREE.Vector3(), sumNormal = new THREE.Vector3();
	function accumulate( matrix, normalMatrix, weight ) {

		vertex.addScaledVector( component.copy( initial ).applyMatrix4( matrix ), weight );
		if ( normal ) sumNormal.addScaledVector( component.copy( initialNormal ).applyMatrix3( normalMatrix ), weight );

	}
	for ( let index = 0; index < position.count; index ++ ) {

		initial.fromBufferAttribute( position, index );
		vertex.set( 0, 0, 0 );
		if ( normal ) initialNormal.fromBufferAttribute( normal, index );
		sumNormal.set( 0, 0, 0 );
		let influenced = false;
		for ( let influence = index * count; influence < ( index + 1 ) * count; influence ++ ) {

			const weight = weights[ influence ];
			if ( weight === 0 ) continue;
			influenced = true;
			const joint = indices[ influence ];
			const bend = segments[ joint ].bend;
			if ( bend?.matrices ) {

				const t = bendParameters[ influence ];
				const a = Math.min( Math.floor( t ), bend.matrices.length - 2 );
				const mix = t - a;
				accumulate( bend.matrices[ a ], bend.normals[ a ], weight * ( 1 - mix ) );
				if ( mix > 0 ) accumulate( bend.matrices[ a + 1 ], bend.normals[ a + 1 ], weight * mix );

			} else accumulate( matrices[ joint ], normals[ joint ], weight );

		}
		if ( ! influenced ) vertex.copy( initial );
		deformed.setXYZ( index, vertex.x, vertex.y, vertex.z );
		if ( normal ) {

			if ( influenced ) sumNormal.normalize();
			else sumNormal.copy( initialNormal );
			deformedNormal.setXYZ( index, sumNormal.x, sumNormal.y, sumNormal.z );

		}

	}
	deformed.needsUpdate = true;
	if ( normal ) deformedNormal.needsUpdate = true;
	output.boundingBox = output.boundingSphere = null;
	return output;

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
			const geometry = entry && deform( THREE, object, rig, entry );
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
