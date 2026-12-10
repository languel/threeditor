import { armatureBones, boneRestScale } from './Armature.js?v=armature-apply';
import { normalizeBoneWeights, weightPointKey } from './ArmatureWeights.js?v=bone-envelopes';
import { boneDeformSettings, envelopeFactor } from './BoneEnvelopes.js';
import { bendFrames, bendHandleFrames, bendHandles } from './BendyBones.js?v=bendy-handles';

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

export function createArmatureSkin( THREE, source, rig, binding, bones, joint, blendShapes = false ) {

	const { position, normal } = source.attributes;
	const rest = restEntries( THREE, rig );
	const segments = joint ? rest.filter( entry => entry.bone === joint ) : rest;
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
	const entry = {
		position, normal,
		segments, count, boneIds, ...skin, output: source.clone(), meshWorld: null, boneWorld: [],
		matrices: segments.map( () => new THREE.Matrix4() ), normals: segments.map( () => new THREE.Matrix3() ),
		bendParameters: bendParameters( THREE, position, segments, reference, count, skin )
	};
	if ( blendShapes && ( source.morphAttributes.position?.length || source.morphAttributes.normal?.length ) ) {

		entry.shapes = source.morphAttributes;
		entry.relative = source.morphTargetsRelative;
		delete entry.output.morphAttributes.position;
		delete entry.output.morphAttributes.normal;

	}
	entry.poseBones = entry.bendParameters ? bones : segments.map( segment => segment.bone );
	return entry;

}

export function poseArmatureSkin( THREE, objectWorld, rig, entry, influences = [] ) {

	const { segments, output, position, normal, matrices, normals, count, indices, weights, poseBones, bendParameters } = entry;
	if ( ! objectWorld.determinant() || ! rig.matrixWorld.determinant() ) return;
	const meshToRig = new THREE.Matrix4().copy( rig.matrixWorld ).invert().multiply( objectWorld );
	const bendPoses = bendParameters && poseBones.map( bone => bone.userData.armatureBendPose );
	const sameShape = ! entry.shapes || entry.influences?.length === influences.length && influences.every( ( value, i ) => value === entry.influences[ i ] );
	if ( sameShape && entry.meshWorld?.equals( objectWorld ) && entry.rigWorld.equals( rig.matrixWorld ) &&
		poseBones.every( ( bone, index ) => entry.boneWorld[ index ].equals( bone.matrixWorld ) &&
			( ! bendPoses || entry.bendPoses[ index ] === bendPoses[ index ] ) ) ) return output;
	if ( entry.shapes ) entry.influences = influences.slice();
	entry.meshWorld = objectWorld.clone();
	entry.rigWorld = rig.matrixWorld.clone();
	entry.boneWorld = poseBones.map( bone => bone.matrixWorld.clone() );
	entry.bendPoses = bendPoses;
	const worldToMesh = new THREE.Matrix4().copy( objectWorld ).invert();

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
	const basis = new THREE.Vector3();
	function blend( initial, attributes, index ) {

		if ( ! attributes ) return;
		basis.copy( initial );
		for ( let i = 0; i < attributes.length; i ++ ) {

			if ( ! influences[ i ] ) continue;
			component.fromBufferAttribute( attributes[ i ], index );
			if ( ! entry.relative ) component.sub( basis );
			initial.addScaledVector( component, influences[ i ] );

		}

	}
	for ( let index = 0; index < position.count; index ++ ) {

		initial.fromBufferAttribute( position, index );
		vertex.set( 0, 0, 0 );
		if ( normal ) initialNormal.fromBufferAttribute( normal, index );
		if ( entry.shapes ) {

			blend( initial, entry.shapes.position, index );
			if ( normal ) blend( initialNormal, entry.shapes.normal, index );

		}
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

