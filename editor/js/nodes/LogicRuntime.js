import { armatureBones, armatureOf, bonePoseOffsets, bonePoseTransform, mirroredBoneName, resetBoneTransform } from '../rigging/Armature.js?v=armature-apply';
import { boneCollectionMembers, findBoneCollection } from '../rigging/BoneCollections.js';
import { armaturePoseTransforms, findArmaturePose } from '../rigging/ArmaturePoseLibrary.js?v=bendy-handles';
import { hasConstraintDependencyCycle, stretchLengthBeforeConstraint, withArmaturePose } from '../rigging/ArmaturePose.js?v=stretch-to';
import { findConstraint, constraintSettings, constraintTypes, resolveConstraint } from '../rigging/ArmatureConstraints.js?v=stretch-to';
import { switchedParentStack } from '../rigging/ConstraintParenting.js?v=stretch-to';
import { armatureVertexWeights, createArmatureBinding, releaseArmatureGeometry, weightsForVertexEdits } from '../rigging/ArmatureDeformation.js?v=editor-baseline';
import { boneDeformSettings, boneRestWithDeform, sampleBoneEnvelope } from '../rigging/BoneEnvelopes.js';
import { bendFields, bendHandleKeys, bendHandleModes, bendHandles, bendSettings, sampleBendyBone, updateBendHandle, updateBendSettings } from '../rigging/BendyBones.js?v=bendy-handles';
import { attachObjectToBone, boneAttachment } from '../rigging/BoneAttachments.js?v=stretch-to';
import { hasRestriction } from '../ObjectRestrictions.js';
import { LogicInput } from './LogicInput.js?v=optical-area';
import { LOGIC_DOMAIN, planLogicGraph } from './LogicNodes.js?v=movie-landmarks';
import { validateSocketValue } from './NodeGraph.js?v=planar-compositor';
import { VALUE_OPERATIONS } from './ValueNodes.js';
import { readMovieLandmark, readMovieTrack } from './MovieTrackNodes.js?v=movie-landmarks';

const then = [ 'then' ];
const empty = [];
const degrees = Math.PI / 180;
const MAX_EVENTS = 1024;
const MAX_ACTIONS = 4096;
const inputEvents = new Set( [ 'keydown', 'keyup', 'pointerdown', 'pointerup', 'bonecontact', 'bodycontact' ] );
const deformChannels = { 'Head Radius': 'headRadius', 'Tail Radius': 'tailRadius', 'Envelope Distance': 'distance', 'Envelope Weight': 'weight' };
const bendChannels = Object.fromEntries( Object.entries( bendFields ).map( ( [ key, field ] ) => [ field.label, key ] ) );

function numeric( value, fallback ) {

	return Number.isFinite( value ) ? value : fallback;

}

const toText = ( value, fallback ) => typeof value === 'string' ? value.slice( 0, 128 ) : fallback;

export class LogicRuntime {

	constructor( THREE, scene, streams, onError = ( error, object ) => console.warn( 'Logic Nodes on ' + ( object.name || object.uuid ), error ) ) {

		this.THREE = THREE;
		this.scene = scene;
		this.streams = streams;
		this.onError = onError;
		this.instances = [];
		this.input = new LogicInput( THREE, scene );
		this.devices = new Set();
		this.pending = [];
		this.timers = [];
		this.held = new Set();
		this.time = this.delta = this.frame = 0;
		this.bounds = [ new THREE.Box3(), new THREE.Box3() ];
		this.motion = new THREE.Vector3();
		this.rotation = new THREE.Quaternion();
		this.euler = new THREE.Euler();
		scene.traverse( object => {

			if ( ! object.userData?.logicGraph ) return;
			try {

				const plan = planLogicGraph( object.userData.logicGraph );
				this.instances.push( { ...plan, owner: object, state: new Map(), variables: new Map() } );
				for ( const node of plan.nodes.values() ) {

					const device = LOGIC_DOMAIN.nodes.get( node.type ).device;
					if ( device ) this.devices.add( device );

				}

			} catch ( error ) {

				onError( error, object );

			}

		} );

	}

	get usesPointer() { return this.devices.has( 'pointer' ) || this.devices.has( 'pointer-ray' ); }
	get usesGamepads() { return this.devices.has( 'gamepad' ); }

	pointerDetail( button, position, camera ) {

		const detail = { button };
		if ( position ) detail.position = { x: position.x, y: position.y };
		if ( this.devices.has( 'pointer-ray' ) ) detail.hit = this.input.pointerHit( position, camera );
		return detail;

	}

	target( instance, uuid ) {

		const object = uuid ? this.scene.getObjectByProperty( 'uuid', uuid ) : instance.owner;
		return object && ! hasRestriction( object, 'disabled' ) ? object : undefined;

	}

	rigFor( object ) {

		for ( let parent = object; parent; parent = parent.parent ) {

			const rig = armatureOf( parent );
			if ( rig ) return rig;

		}

	}

	inputs( instance, node, context, cache = new Map() ) {

		const definition = LOGIC_DOMAIN.nodes.get( node.type );
		const links = instance.inputs.get( node.id );
		return Object.fromEntries( Object.entries( definition.inputs || {} ).filter( ( [ , spec ] ) => spec.type !== 'event' ).map( ( [ name, spec ] ) => {

			const from = links.get( name );
			let value = node.values[ name ] ?? spec.default;
			if ( from ) {

				const source = instance.nodes.get( from.node );
				if ( ! cache.has( source.id ) ) {

					const inputs = this.inputs( instance, source, context, cache );
					cache.set( source.id, this.value( instance, source.type, inputs, context ) );

				}
				value = cache.get( source.id )[ from.socket ];
				validateSocketValue( value, spec );

			}
			return [ name, value ];

		} ) );

	}

	value( instance, type, inputs, context ) {

		if ( VALUE_OPERATIONS.has( type ) ) return VALUE_OPERATIONS.get( type )( inputs );
		switch ( type ) {

			case 'logic.clock': return { elapsed: this.time, delta: this.delta };
			case 'logic.movieLandmark': return readMovieLandmark( this.scene, inputs );
			case 'logic.movieTrack': return readMovieTrack( this.scene, inputs, this.time );
			case 'logic.object': return { object: inputs.object };
			case 'logic.host': return { object: instance.owner.uuid };
			case 'logic.boneWeight': {

				const weights = armatureVertexWeights( this.THREE, this.scene, this.target( instance, inputs.target ) );
				return { value: weights?.at( Math.round( inputs.vertex ) )?.[ inputs.bone ] ?? 0 };

			}
			case 'logic.bodyVelocity':
			case 'logic.boneVelocity': {

				const velocity = this.physics?.velocity( this.target( instance, inputs.target ) ) ?? [ 0, 0, 0 ];
				return { velocity, speed: Math.hypot( ...velocity ) };

			}
			case 'logic.bone':
			case 'logic.boneCollection': {

				const rig = this.rigFor( this.target( instance, inputs.armature ) );
				const name = inputs.name.trim();
				if ( type === 'logic.boneCollection' ) {

					const collection = findBoneCollection( rig, name );
					const members = boneCollectionMembers( rig, collection, inputs.includeChildren );
					const bone = members[ Math.floor( inputs.index ) ];
					const found = !! bone && ! hasRestriction( bone, 'disabled' );
					return { object: found ? bone.uuid : '#missing-bone', count: members.length, found, collectionFound: !! collection };

				}
				const bones = armatureBones( rig );
				const bone = inputs.index >= 0 ? bones[ Math.floor( inputs.index ) ] :
					bones.find( candidate => candidate.uuid === name ) ?? bones.find( candidate => candidate.name === name );
				if ( ! bone || hasRestriction( bone, 'disabled' ) ) return {
					object: '#missing-bone', parent: '#missing-bone', found: false, head: [ 0, 0, 0 ], tail: [ 0, 0, 0 ],
					restLength: 0, connected: false, count: bones.length, mirrored: '#missing-bone'
				};
				const opposite = mirroredBoneName( bone.name )?.name;
				const mirrored = opposite && bones.find( candidate => candidate.name === opposite && ! hasRestriction( candidate, 'disabled' ) );
				return withArmaturePose( this.THREE, this.scene, () => {

					const rest = bone.userData.armatureBone;
					const restLength = rest?.length ?? 1;
					const head = bone.getWorldPosition( this.motion ).toArray();
					const tail = bone.localToWorld( this.motion.set( 0, restLength, 0 ) ).toArray();
					return { object: bone.uuid, parent: bone.parent.uuid, found: true, head, tail,
						restLength, connected: Boolean( rest?.connected ), count: bones.length, mirrored: mirrored?.uuid || '#missing-bone' };

				} );

			}
			case 'logic.armaturePoseAsset': {

				const rig = this.rigFor( this.target( instance, inputs.armature ) );
				const pose = findArmaturePose( rig, inputs.name.trim() );
				return { found: !! pose, count: pose?.bones.length ?? 0 };

			}
			case 'logic.boneEnvelope': {

				const bone = this.target( instance, inputs.target );
				const rest = bone?.userData.armatureBone;
				if ( ! rest ) return { found: false, enabled: false, headRadius: 0, tailRadius: 0, distance: 0, weight: 0, influence: 0 };
				const influence = withArmaturePose( this.THREE, this.scene, () => {

					bone.updateWorldMatrix( true, false );
					return bone.matrixWorld.determinant() ? sampleBoneEnvelope( rest,
						bone.worldToLocal( new this.THREE.Vector3().fromArray( inputs.point ) ) ) : 0;

				} );
				return { ...boneDeformSettings( rest ), found: true, influence };

			}
			case 'logic.bendyBone': {

				const bone = this.target( instance, inputs.target );
				const rest = bone?.userData.armatureBone;
				const offsets = Object.fromEntries( Object.keys( bendFields ).map( key => [ key,
					( bone?.userData.armatureBendPose?.[ key ] ?? 0 ) / ( key.startsWith( 'roll' ) ? degrees : 1 ) ] ) );
				const sample = rest ? withArmaturePose( this.THREE, this.scene, () => sampleBendyBone( this.THREE, bone, inputs.factor ) ) :
					{ point: [ 0, 0, 0 ], tangent: [ 0, 0, 0 ] };
				return { ...offsets, ...sample, found: !! rest, segments: rest ? bendSettings( rest ).segments : 0 };

			}
			case 'logic.bendyBoneHandle': {

				const bone = this.target( instance, inputs.target );
				const handle = bone?.userData.armatureBone && bendHandles( bone )[ inputs.end === 'End' ? 1 : 0 ];
				return { bone: handle?.bone?.uuid ?? '#missing-bone', mode: bendHandleModes[ handle?.mode ] ?? '', found: !! handle?.bone };

			}
			case 'logic.armatureBinding': {

				const binding = this.target( instance, inputs.target )?.userData.armatureBinding;
				const rig = binding && this.target( instance, binding.rig );
				const bound = !! rig?.userData.armature;
				return { armature: bound ? rig.uuid : '#missing-armature', bound,
					influences: bound ? binding.influences : 0, envelopes: bound && binding.mode === 'envelope' };

			}
			case 'logic.boneAttachment': {

				const attachment = boneAttachment( this.target( instance, inputs.target ) );
				return { bone: attachment?.bone.uuid ?? '#missing-bone', armature: attachment?.rig?.uuid ?? '#missing-armature',
					found: !! attachment, direct: attachment?.direct ?? false };

			}
			case 'logic.bonePose': {

				const bone = this.target( instance, inputs.target );
				const read = () => bone && bonePoseOffsets( this.THREE, bone );
				const pose = inputs.evaluated ? withArmaturePose( this.THREE, this.scene, read ) : read();
				return pose ? { ...pose, rotation: pose.rotation.map( value => value / degrees ) } :
					{ location: [ 0, 0, 0 ], rotation: [ 0, 0, 0 ], scale: [ 1, 1, 1 ] };

			}
			case 'logic.boneConstraint': {

				const settings = constraintSettings( findConstraint( this.target( instance, inputs.target ), inputs.name.trim() ) );
				return { found: !! settings, muted: settings?.muted ?? false, influence: settings?.influence ?? 0 };

			}
			case 'logic.stretchState': {

				const owner = this.target( instance, inputs.target );
				const settings = constraintSettings( findConstraint( owner, inputs.name.trim() ) );
				if ( settings?.type !== 'stretchTo' ) return { found: false, ready: false, length: 0, originalLength: 0, ratio: 0 };
				const measured = resolveConstraint( this.scene, owner, settings ).error ? undefined :
					stretchLengthBeforeConstraint( this.THREE, this.scene, owner, settings.id );
				const originalLength = settings.originalLength || owner.userData.armatureBone?.length || 1;
				return { found: true, ready: measured !== undefined, originalLength, length: measured ?? 0, ratio: ( measured ?? 0 ) / originalLength };

			}
			case 'logic.evaluatedTransform': {

				const object = this.target( instance, inputs.target );
				const position = new this.THREE.Vector3(), rotation = new this.THREE.Quaternion(), scale = new this.THREE.Vector3( 1, 1, 1 );
				if ( object ) withArmaturePose( this.THREE, this.scene, () => {

					object.updateWorldMatrix( true, false );
					position.setFromMatrixPosition( object.matrixWorld );
					if ( object.matrixWorld.determinant() ) object.matrixWorld.decompose( position, rotation, scale );

				} );
				const euler = new this.THREE.Euler().setFromQuaternion( rotation.normalize() );
				return { position: position.toArray(), rotation: [ euler.x / degrees, euler.y / degrees, euler.z / degrees ], scale: scale.toArray() };

			}
			case 'logic.boolean': return { value: inputs.value };
			case 'logic.string': return { value: inputs.value };
			case 'logic.eventValue': return { value: numeric( context.detail?.value ?? context.detail, inputs.fallback ) };
			case 'logic.eventText': return { value: toText( context.detail?.value ?? context.detail, inputs.fallback ) };
			case 'logic.keyboardState': return { pressed: this.held.has( inputs.key ) };
			case 'logic.pointerPosition': {

				const position = context.pointerEvent ? context.detail?.position : this.input.pointer;
				return { x: position?.x ?? 0, y: position?.y ?? 0, inside: !! position };

			}
			case 'logic.pointerRay': return context.pointerHit ?? this.input.hoverHit();
			case 'logic.raycast': return this.input.raycast( inputs,
				inputs.scope ? this.target( instance, inputs.scope ) : this.scene,
				inputs.ignore ? this.target( instance, inputs.ignore ) : undefined );
			case 'logic.gamepadButtonValue': return this.input.button( inputs.gamepad, inputs.button );
			case 'logic.gamepadActive': return { active: !! this.input.pad( inputs.gamepad ) };
			case 'logic.gamepadAxis': return { value: this.input.axis( inputs.gamepad, inputs.axis ) };
			case 'logic.gamepadStick': return this.input.stick( inputs );
			case 'logic.topic': return { value: numeric( this.streamValue( inputs.topic, context ), inputs.fallback ) };
			case 'logic.streamText': return { value: toText( this.streamValue( inputs.topic, context ), inputs.fallback ) };
			case 'logic.serialValue': return { value: numeric( this.streamValue( 'serial.' + inputs.key.trim(), context ), inputs.fallback ) };
			case 'logic.midiCC': {

				const value = numeric( this.streamValue( 'midi.cc.' + Math.round( inputs.channel ) + '.' + Math.round( inputs.controller ), context ), 0 );
				return { value, normalized: value / 127 };

			}
			case 'logic.midiNote': {

				const value = numeric( this.streamValue( 'midi.note.' + Math.round( inputs.channel ) + '.' + Math.round( inputs.note ), context ), 0 );
				return { value, pressed: value > 0 };

			}
			case 'logic.midiBend': return { value: numeric( this.streamValue( 'midi.bend.' + Math.round( inputs.channel ), context ), 0 ) };
			case 'logic.landmark': {

				const source = inputs.source.trim();
				const prefix = ( source ? 'input.' + source + '.' : '' ) + 'vision.' + inputs.group + '.' + Math.round( inputs.index ) + '.';
				const coords = [ 'x', 'y', 'z' ].map( axis => this.streamValue( prefix + axis, context ) );
				const vector = coords.map( value => numeric( value, 0 ) );
				return { x: vector[ 0 ], y: vector[ 1 ], z: vector[ 2 ], vector, available: coords.every( Number.isFinite ) };

			}
			case 'logic.variable': {

				const stored = instance.variables.get( inputs.name );
				if ( stored?.preview ) context.preview = true;
				return { value: stored?.value ?? inputs.fallback };

			}
			case 'logic.position': return this.target( instance, inputs.target )?.position ?? { x: 0, y: 0, z: 0 };
			case 'logic.compare': return { value: inputs.a > inputs.b };
			case 'logic.equal': return { value: inputs.a === inputs.b };
			case 'logic.not': return { value: ! inputs.value };
			case 'logic.and': return { value: inputs.a && inputs.b };
			case 'logic.or': return { value: inputs.a || inputs.b };
			default: throw new Error( 'This node does not produce a value.' );

		}

	}

	streamValue( topic, context ) {

		const sample = this.streams.getSample( topic.trim() );
		if ( sample?.preview ) context.preview = true;
		return sample?.value;

	}

	action( instance, node, context ) {

		const inputs = this.inputs( instance, node, context );
		switch ( node.type ) {

			case 'logic.branch': return [ inputs.condition ? 'yes' : 'no' ];
			case 'logic.sequence': return [ 'first', 'second' ];
			case 'logic.once':
				if ( instance.state.has( node.id ) ) return empty;
				instance.state.set( node.id, true );
				break;
			case 'logic.delay':
				if ( this.timers.length >= MAX_EVENTS ) throw new Error( 'Too many pending Delay events.' );
				this.timers.push( { instance, node, context, time: this.time + inputs.seconds, frame: this.frame + 1 } );
				return empty;
			case 'logic.send':
				if ( inputs.name.trim() ) this.streams.emit( inputs.name.trim(), { value: inputs.value, object: instance.owner.uuid }, context.preview );
				break;
			case 'logic.setVariable':
				instance.variables.set( inputs.name, { value: inputs.value, preview: context.preview } );
				break;
			case 'logic.publishStream': {

				const topic = inputs.topic.trim();
				if ( /^map\.[\w.-]+$/.test( topic ) ) this.streams.publish( topic, inputs.value, context.preview, context.sample?.origin || topic );
				break;

			}
			case 'logic.sendSerial':
				if ( /^[\w]*$/.test( inputs.key ) ) this.streams.sendOutput( 'serial', { key: inputs.key }, inputs.value, context.preview );
				break;
			case 'logic.sendCC':
				this.streams.sendOutput( 'midi.cc', { channel: Math.round( inputs.channel ), controller: Math.round( inputs.controller ) }, inputs.value, context.preview );
				break;
			case 'logic.sendNote':
				this.streams.sendOutput( 'midi.note', { channel: Math.round( inputs.channel ), note: Math.round( inputs.note ) }, inputs.value, context.preview );
				break;
			case 'logic.gamepadVibrate': if ( ! context.preview ) this.input.vibrate( inputs ); break;
			case 'logic.merge': break;
			default: this.objectAction( instance, node, inputs );

		}
		return then;

	}

	objectAction( instance, node, inputs ) {

		const object = this.target( instance, inputs.target );
		if ( ! object ) return;
		const { x, y, z, local } = inputs;
		switch ( node.type ) {

			case 'logic.attachToBone': {

				const bone = inputs.bone && this.target( instance, inputs.bone );
				if ( bone ) attachObjectToBone( this.THREE, this.scene, object, bone, inputs.keepWorld );
				break;

			}
			case 'logic.detachFromBone':
				if ( object.parent?.isBone ) attachObjectToBone( this.THREE, this.scene, object, null, inputs.keepWorld );
				break;
			case 'logic.setBendyBoneHandle': {

				if ( ! object.userData.armatureBone ) return;
				const mode = Object.keys( bendHandleModes ).find( key => bendHandleModes[ key ] === inputs.mode );
				if ( ! mode ) return;
				const handle = inputs.handle && this.target( instance, inputs.handle );
				if ( mode !== 'auto' && inputs.handle && ! handle ) return;
				object.userData.armatureBone = updateBendHandle( object, bendHandleKeys[ inputs.end === 'End' ? 1 : 0 ], mode, handle );
				break;

			}
			case 'logic.setBendyBonePose': {

				if ( ! object.userData.armatureBone ) return;
				const key = bendChannels[ inputs.channel ];
				if ( ! Object.hasOwn( bendFields, key ) ) return;
				const max = bendFields[ key ].max;
				const value = inputs.value * ( key.startsWith( 'roll' ) ? degrees : 1 );
				const previous = object.userData.armatureBendPose;
				const next = updateBendSettings( previous, { [ key ]: Math.max( - max, Math.min( max, value ) ) }, true );
				if ( next !== previous ) object.userData.armatureBendPose = next;
				break;

			}
			case 'logic.setBoneDeform': {

				const rest = object.userData.armatureBone;
				if ( ! rest || ! armatureOf( object ) ) return;
				const channel = deformChannels[ inputs.channel ];
				const patch = channel ? { [ channel ]: channel === 'weight' ? Math.min( 1, inputs.value ) : inputs.value } : { enabled: inputs.enabled };
				object.userData.armatureBone = boneRestWithDeform( rest, patch );
				break;

			}
			case 'logic.bindArmature': {

				const previous = object.userData.armatureBinding;
				if ( inputs.clear ) {

					if ( previous ) {

						delete object.userData.armatureBinding;
						releaseArmatureGeometry( object );

					}
					break;

				}
				const rig = inputs.armature ? this.rigFor( this.target( instance, inputs.armature ) ) : this.rigFor( object );
				if ( ! rig ) return;
				const influences = Math.round( inputs.influences );
				const mode = inputs.mode === 'Bone Envelopes' ? 'envelope' : 'automatic';
				if ( previous?.rig === rig.uuid ) {

					if ( influences !== previous.influences || mode !== ( previous.mode || 'automatic' ) ) {

						object.userData.armatureBinding = { ...previous, influences, mode };

					}

				} else object.userData.armatureBinding = createArmatureBinding( this.THREE, object, rig, influences, mode );
				break;

			}
			case 'logic.applyArmaturePose': {

				const rig = this.rigFor( object );
				const source = inputs.source ? this.rigFor( this.target( instance, inputs.source ) ) : rig;
				const pose = findArmaturePose( source, inputs.name.trim() );
				const collectionName = inputs.collection.trim();
				const bones = collectionName ? boneCollectionMembers( rig, findBoneCollection( rig, collectionName ), true ) : undefined;
				for ( const [ bone, transform ] of armaturePoseTransforms( this.THREE, rig, pose, { factor: inputs.factor, flipped: inputs.flipped, bones } ) ) {

					if ( hasRestriction( bone, 'disabled' ) ) continue;
					if ( transform.bendPose && transform.bendPose !== bone.userData.armatureBendPose ) bone.userData.armatureBendPose = transform.bendPose;
					if ( bone.userData.armaturePhysics?.mode === 'dynamic' ) continue;
					bone.position.copy( transform.position );
					bone.quaternion.copy( transform.quaternion );
					bone.scale.copy( transform.scale );
					bone.updateMatrix();

				}
				break;

			}
			case 'logic.resetBone':
				if ( object.isBone ) {

					delete object.userData.armatureBendPose;
					if ( this.physics ) this.physics.resetBone( object );
					else resetBoneTransform( object );

				}
				break;
			case 'logic.setBonePose': {

				if ( ! object.isBone || object.userData.armaturePhysics?.mode === 'dynamic' ) return;
				const offsets = { location: inputs.location, rotation: inputs.rotation.map( value => value * degrees ), scale: inputs.scale };
				const channel = inputs.channels.toLowerCase();
				const pose = bonePoseTransform( this.THREE, object, channel === 'all' ? offsets : { [ channel ]: offsets[ channel ] } );
				if ( pose ) {

					object.position.copy( pose.position );
					object.quaternion.copy( pose.quaternion );
					object.scale.copy( pose.scale );

				}
				break;

			}
			case 'logic.bodyImpulse':
			case 'logic.boneImpulse':
				this.physics?.impulse( object, inputs.impulse );
				break;
			case 'logic.bodySetVelocity':
				this.physics?.setVelocity( object, inputs.velocity );
				break;
			case 'logic.setIKInfluence':
				if ( object.isBone && object.userData.armatureIK ) object.userData.armatureIK.influence = inputs.influence;
				break;
			case 'logic.setConstraintInfluence':
				this.changeConstraint( object, inputs.name, { influence: inputs.influence, muted: inputs.muted } );
				break;
			case 'logic.setStretchTo': {

				const settings = constraintSettings( findConstraint( object, inputs.name.trim() ) );
				if ( settings?.type !== 'stretchTo' ) return;
				let patch;
				if ( inputs.channel === 'Capture Length' ) {

					const originalLength = stretchLengthBeforeConstraint( this.THREE, this.scene, object, settings.id );
					if ( ! ( originalLength > 1e-7 ) ) throw new Error( 'Stretch To needs a nonzero distance and Y scale to capture length.' );
					patch = { originalLength };

				} else if ( inputs.channel === 'Volume' ) patch = {
					volume: inputs.volume.toLowerCase(), bulge: inputs.bulge, smooth: inputs.smooth,
					bulgeMin: inputs.bulgeMin < 0 ? null : inputs.bulgeMin, bulgeMax: inputs.bulgeMax < 0 ? null : Math.max( 1, inputs.bulgeMax )
				};
				else if ( inputs.channel === 'Rotation' ) patch = { rotation: { Swing: 'swing', 'Keep X': 'keepX', 'Keep Z': 'keepZ' }[ inputs.rotation ] };
				else patch = { originalLength: inputs.length };
				this.changeConstraint( object, settings.id, patch );
				break;

			}
			case 'logic.setConstraintTarget': {

				const constraint = constraintSettings( findConstraint( object, inputs.name.trim() ) );
				if ( constraint && constraintTypes[ constraint.type ].target && ( inputs.clear || inputs.source ) ) {

					const target = inputs.clear ? '' : inputs.source;
					if ( target !== constraint.target ) this.changeConstraint( object, inputs.name,
						constraint.type === 'childOf' ? { target, inverse: null } : { target } );

				}
				break;

			}
			case 'logic.switchConstraintParent':
				object.userData.armatureConstraints = switchedParentStack( this.THREE, this.scene, object, inputs.name.trim(), inputs.source || undefined );
				break;
			case 'logic.setBoneWeight': {

				const binding = object.userData.armatureBinding;
				if ( ! binding || ! inputs.bone ) return;
				const samples = weightsForVertexEdits( this.THREE, this.scene, object, inputs.bone, [ Math.round( inputs.vertex ) ], inputs.weight, inputs.mirror );
				object.userData.armatureBinding = { ...binding, weightSamples: { ...binding.weightSamples, ...samples } };
				break;

			}
			case 'logic.move':
				this.motion.set( x, y, z );
				if ( local ) this.motion.applyQuaternion( object.quaternion );
				object.position.add( this.motion );
				break;
			case 'logic.moveVector':
				if ( ! inputs.vector ) return;
				this.motion.fromArray( inputs.vector ).multiplyScalar( inputs.scale );
				if ( local ) this.motion.applyQuaternion( object.quaternion );
				object.position.add( this.motion );
				break;
			case 'logic.rotate':
				this.rotation.setFromEuler( this.euler.set( x * degrees, y * degrees, z * degrees ) );
				if ( local ) object.quaternion.multiply( this.rotation );
				else object.quaternion.premultiply( this.rotation );
				break;
			case 'logic.setPosition': object.position.set( x, y, z ); break;
			case 'logic.setPositionVector':
				object.position.fromArray( inputs.vector );
				if ( inputs.world ) object.parent?.worldToLocal( object.position );
				break;
			case 'logic.setScale': object.scale.set( x, y, z ); break;
			case 'logic.setVisibility': object.visible = inputs.visible; break;
			case 'logic.toggleVisibility': object.visible = ! object.visible; break;
			case 'logic.setColor': {

				const material = Array.isArray( object.material ) ? object.material[ Math.round( inputs.slot ) ] : object.material;
				material?.color?.set( inputs.color );
				break;

			}
			case 'logic.lightIntensity': if ( object.isLight ) object.intensity = inputs.value; break;
			case 'logic.setParameter': this.streams.setParam?.( object.uuid, Math.round( inputs.index ), inputs.name, inputs.value ); break;
			default: throw new Error( 'Unsupported Logic Nodes action.' );

		}

	}

	changeConstraint( object, name, patch ) {

		const previous = findConstraint( object, name.trim() );
		if ( ! previous || Object.entries( patch ).every( ( [ key, value ] ) => previous[ key ] === value ) ) return;
		const next = constraintSettings( { ...previous, ...patch,
			targetPoseBasis: patch.target !== undefined && patch.target !== previous.target ? undefined : previous.targetPoseBasis } );
		if ( ! next ) return;
		if ( patch.target ) {

			const result = resolveConstraint( this.scene, object, next );
			if ( result.error ) throw new Error( result.error );

		}
		const stack = object.userData.armatureConstraints.map( entry => entry === previous ? next : entry );
		const connects = ! next.muted && next.influence && ( previous.muted || ! previous.influence || previous.target !== next.target );
		if ( connects && hasConstraintDependencyCycle( this.scene, object, stack ) ) throw new Error( 'Constraint targets create a dependency cycle.' );
		object.userData.armatureConstraints = stack;

	}

	fire( instance, node, port, context ) {

		context = { ...context };
		const stack = [];
		const push = ( source, output ) => {

			const next = instance.outgoing.get( source.id ).get( output ) || empty;
			for ( let i = next.length - 1; i >= 0; i -- ) stack.push( next[ i ] );

		};
		push( node, port );
		while ( stack.length && this.remaining > 0 ) {

			const next = stack.pop();
			this.remaining --;
			try {

				const outputs = this.action( instance, next, context );
				for ( let i = outputs.length - 1; i >= 0; i -- ) push( next, outputs[ i ] );

			} catch ( error ) {

				this.report( instance, next, error );

			}

		}

	}

	report( instance, node, error ) {

		const errors = instance.errors ||= new Set();
		const key = node.id + '/' + error.message;
		if ( errors.has( key ) ) return;
		errors.add( key );
		this.onError( error, instance.owner );

	}

	trigger( kind, context = {} ) {

		for ( const instance of this.instances ) {

			if ( hasRestriction( instance.owner, 'disabled' ) ) continue;
			for ( const node of instance.triggers.get( kind ) || empty ) {

				if ( this.remaining <= 0 ) return;
				try {

					const visit = { ...context };
					const inputs = this.inputs( instance, node, visit );
					const port = this.triggerPort( instance, node, kind, inputs, visit );
					if ( Array.isArray( port ) ) for ( const output of port ) this.fire( instance, node, output, visit );
					else if ( port ) this.fire( instance, node, port, visit );

				} catch ( error ) {

					this.report( instance, node, error );

				}

			}

		}

	}

	triggerPort( instance, node, kind, inputs, context ) {

		const { detail } = context;
		switch ( kind ) {

			case 'keydown': return ( inputs.repeat || ! detail?.repeat ) && detail?.code === inputs.key ? 'then' : undefined;
			case 'keyup': return detail?.code === inputs.key ? 'then' : undefined;
			case 'held': return this.held.has( inputs.key ) ? 'then' : undefined;
			case 'bodycontact':
			case 'bonecontact': {

				const bone = this.target( instance, inputs.target );
				if ( ! bone || kind === 'bonecontact' && ! bone.isBone ) return;
				const other = detail?.first === bone.uuid ? detail.second : detail?.second === bone.uuid ? detail.first : undefined;
				if ( other && ( ! inputs.other || other === inputs.other ) ) return detail.entered ? 'enter' : 'exit';
				return;

			}
			case 'pointerup':
			case 'pointerdown': {

				if ( detail?.button !== Math.round( inputs.button ) ) return;
				if ( node.type !== 'logic.objectPress' ) return 'then';
				if ( context.pointerHit?.parents?.includes( this.target( instance, inputs.target )?.uuid ) ) return 'then';
				return;

			}
			case 'hover': {

				const hit = this.input.hoverHit();
				const over = hit.parents?.includes( this.target( instance, inputs.target )?.uuid ) === true;
				const previous = instance.state.get( node.id ) === true;
				instance.state.set( node.id, over );
				context.pointerHit = hit;
				if ( over ) return previous ? 'over' : [ 'enter', 'over' ];
				if ( previous ) return 'exit';
				return;

			}
			case 'gamepadconnection': return this.input.connection( inputs.gamepad );
			case 'gamepadbutton': {

				if ( ! this.input.button( inputs.gamepad, inputs.button, inputs.mode ) ) return;
				context.detail = { value: this.input.button( inputs.gamepad, inputs.button ).strength };
				return 'then';

			}
			case 'custom': return context.name === inputs.name.trim().replace( /^event\./, '' ) ? 'then' : undefined;
			case 'sample': {

				if ( context.sample.topic !== inputs.topic.trim() ) return;
				const value = context.sample.value;
				if ( node.type === 'logic.streamSample' ) return 'then';
				const before = instance.state.get( node.id );
				if ( node.type === 'logic.streamChange' ) {

					instance.state.set( node.id, value );
					return ! Object.is( before, value ) ? 'then' : undefined;

				}
				if ( ! Number.isFinite( value ) ) return;
				const above = value >= inputs.threshold;
				instance.state.set( node.id, above );
				if ( above && ! before ) return 'above';
				if ( ! above && before === true ) return 'below';
				return;

			}
			case 'interval': {

				const last = instance.state.get( node.id ) || 0;
				if ( this.time + 1e-7 < last + inputs.seconds ) return;
				instance.state.set( node.id, last + Math.floor( ( this.time - last + 1e-7 ) / inputs.seconds ) * inputs.seconds );
				return 'then';

			}
			case 'overlap': {

				const target = inputs.target ? this.target( instance, inputs.target ) : undefined;
				const [ first, second ] = this.bounds;
				const overlaps = !! target && target !== instance.owner &&
					first.setFromObject( instance.owner ).intersectsBox( second.setFromObject( target ) );
				const wasInside = instance.state.get( node.id ) || false;
				instance.state.set( node.id, overlaps );
				return overlaps === wasInside ? undefined : overlaps ? 'enter' : 'exit';

			}
			default: return 'then';

		}

	}

	start() {

		if ( this.running ) return;
		this.running = true;
		if ( ! this.instances.length ) return;
		this.unsubscribe = this.streams.on( '*', ( detail, event ) => {

			if ( event.name === 'keydown' && detail?.code ) this.held.add( detail.code );
			else if ( event.name === 'keyup' && detail?.code ) this.held.delete( detail.code );
			if ( this.pending.length < MAX_EVENTS ) this.pending.push( event );

		} );
		const topics = new Set();
		for ( const instance of this.instances ) for ( const node of instance.triggers.get( 'sample' ) || empty ) {

			try {

				const topic = this.inputs( instance, node, {} ).topic.trim();
				if ( topic ) topics.add( topic );

			} catch ( error ) { this.report( instance, node, error ); }

		}
		this.sampleSubscriptions = [ ...topics ].map( topic => this.streams.subscribe( topic, ( value, sample ) => {

			if ( this.pending.length < MAX_EVENTS ) this.pending.push( { sample, detail: { value }, preview: sample.preview } );

		} ) );
		this.remaining = MAX_ACTIONS;
		this.trigger( 'start' );

	}

	tick( time, delta, input ) {

		this.start();
		if ( ! this.instances.length ) return;
		this.frame ++;
		this.time = Math.max( this.time, numeric( time, this.time ) );
		this.delta = Math.max( 0, numeric( delta, 0 ) );
		this.remaining = MAX_ACTIONS;
		this.input.update( input );
		const ready = this.timers.filter( timer => timer.time <= this.time && timer.frame <= this.frame );
		this.timers = this.timers.filter( timer => timer.time > this.time || timer.frame > this.frame );
		for ( const { instance, node, context } of ready ) {

			if ( ! hasRestriction( instance.owner, 'disabled' ) ) this.fire( instance, node, 'then', context );

		}
		if ( this.usesGamepads ) {

			this.trigger( 'gamepadconnection' );
			this.trigger( 'gamepadbutton' );

		}
		this.trigger( 'update' );
		this.trigger( 'held' );
		this.trigger( 'interval' );
		this.trigger( 'overlap' );
		if ( this.devices.has( 'pointer-ray' ) ) this.trigger( 'hover' );
		for ( let i = 0; i < this.pending.length && i < MAX_EVENTS && this.remaining > 0; i ++ ) {

			let context = this.pending[ i ];
			if ( context.sample ) { this.trigger( 'sample', context ); continue; }
			if ( context.name === 'pointerdown' || context.name === 'pointerup' ) {

				context = { ...context, pointerEvent: true };
				if ( this.devices.has( 'pointer-ray' ) ) context.pointerHit = context.detail?.hit ?? this.input.pointerHit( context.detail?.position );

			}
			if ( inputEvents.has( context.name ) ) this.trigger( context.name, context );
			this.trigger( 'custom', context );

		}
		this.pending.length = 0;
		if ( this.remaining === 0 && ! this.budgetWarning ) {

			this.budgetWarning = true;
			this.onError( new Error( 'Logic Nodes exceeded its action limit in one frame.' ), this.scene );

		}

	}

	stop() {

		this.running = false;
		this.unsubscribe?.();
		this.unsubscribe = undefined;
		for ( const unsubscribe of this.sampleSubscriptions || empty ) unsubscribe();
		this.sampleSubscriptions = [];
		this.pending.length = this.timers.length = 0;
		this.releaseInput();
		this.time = this.delta = this.frame = 0;
		this.budgetWarning = false;
		for ( const instance of this.instances ) {

			instance.state.clear();
			instance.variables.clear();

		}

	}

	releaseInput() {

		this.held.clear();
		this.input.reset();

	}

}
