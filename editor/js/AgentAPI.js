import { bakeProjectorCalibration } from './modeling/ProjectorCalibration.js?v=ray-calibration';
import { resolveUVWarp } from '../../engine/modeling/UVWarp.js';
import { assignUVWarp, putUVWarp } from './modeling/UVWarpControls.js?v=midiparams';
import * as THREE from 'three';
import { AddObjectCommand } from './commands/AddObjectCommand.js';
import { RemoveObjectCommand } from './commands/RemoveObjectCommand.js';
import { SetPositionCommand } from './commands/SetPositionCommand.js';
import { SetRotationCommand } from './commands/SetRotationCommand.js';
import { SetScaleCommand } from './commands/SetScaleCommand.js';
import { SetValueCommand } from './commands/SetValueCommand.js';
import { SetMaterialColorCommand } from './commands/SetMaterialColorCommand.js';
import { SetMaterialValueCommand } from './commands/SetMaterialValueCommand.js';
import { MultiCmdsCommand } from './commands/MultiCmdsCommand.js?v=midiparams';
import { AddScriptCommand } from './commands/AddScriptCommand.js';
import { SetScriptValueCommand } from './commands/SetScriptValueCommand.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { exportThreeArchive, exportPlayableScene, exportPlayableHtml } from './Publish.js?v=walzer';
import { exportEditorHtml } from './EditorHtml.js?v=physics';
import { armatureBones, armatureOf, bonePoseOffsets, boneRestFrames, boneRestScale, boneRestTail, isArmature } from '../../engine/rigging/Armature.js';
import { addRigBone, attachToBone, bindArmature, captureStretchLength, commitArmatureWeights, createBoneIKTarget, createRig, editBoneRest, editRigSpaceBoneRest, reparentBone, resetArmaturePose, setArmatureEnvelopeOverlay, setBendyBone, setBendyBoneHandle, setBoneConstraints, setBoneDeform, setChildInverse, setConstraintStack, switchConstraintParent, setBoneIK, setBonePhysics, setBonePose, setRigCollider } from './rigging/ArmatureTools.js?v=midiparams';
import { canOwnConstraints, constraintSettings, constraintSpaces, constraintTypes, distanceModes, eulerOrders, resolveConstraint, stretchRotationModes, stretchVolumeModes, trackAxes } from '../../engine/rigging/ArmatureConstraints.js';
import { withArmaturePose } from '../../engine/rigging/ArmaturePose.js';
import { armatureVertexWeights, weightsForVertexEdits } from '../../engine/rigging/ArmatureDeformation.js';
import { deleteRigBones, subdivideRigBones, symmetrizeRigBones } from './rigging/ArmatureTopology.js?v=midiparams';
import { applyObjectTransforms, applyTransformOptions, canApplyObjectTransforms } from './modeling/ApplyTransforms.js?v=midiparams';
import { boneCollectionTree, boneCollectionVisible } from '../../engine/rigging/BoneCollections.js';
import { assignBonesToCollection, removeBoneCollection, setBoneCollection } from './rigging/BoneCollectionTools.js';
import { armaturePoses } from '../../engine/rigging/ArmaturePoseLibrary.js';
import { applyArmaturePose, removeArmaturePoseAsset, setArmaturePoseAsset } from './rigging/ArmaturePoseTools.js?v=midiparams';
import { applyMotion, applyMotionFile, armatureMotions, convertSkeleton, importMotion } from './rigging/MotionTools.js';
import { dragBodyJoint, saveCorrectedMotion, setPosePins } from './rigging/BodyPoseTools.js?v=midiparams';
import { MotionSampler } from '../../engine/rigging/MotionSampler.js';
import { boneDeformSettings } from '../../engine/rigging/BoneEnvelopes.js';
import { bendFields, bendHandleKeys, bendHandleModes, bendHandles, bendSettings, sampleBendyBone } from '../../engine/rigging/BendyBones.js';
import { boneAttachment } from '../../engine/rigging/BoneAttachments.js';
import { sampleArmatureCurves } from '../../engine/nodes/ArmatureCurves.js';
import { ARMATURE_DEFORM_NODE, GEOMETRY_DOMAIN, GEOMETRY_MODIFIER } from '../../engine/nodes/GeometryNodes.js';
import { addNode, connectNodes } from '../../engine/nodes/NodeGraph.js';
import { canModify, createModifier, setModifierStack } from './modeling/Modifiers.js?v=midiparams';
import { consoleEntries } from './EditorConsole.js';
import { createCompositorGraph } from '../../engine/nodes/CompositorNodes.js';
import { setCompositorGraph, setCompositorPreview } from './nodes/CompositorEditor.js?v=physics';
import { addJoint, bakePhysics } from './physics/PhysicsTools.js?v=physics';
import { jointMotors, physicsJointTypes, rigidBodyModes, rigidBodySettings, rigidBodyShapes } from '../../engine/rigging/ArmaturePhysicsConfig.js';
import { setRigidBody } from './rigging/RigidBodyTools.js';
import { addTimelineTools } from './animation/TimelineTools.js';
import { movieSequence, setMovieSequence } from './animation/MovieSequence.js?v=structure-solve';
import { defaultStabilization, sampleMovieTrack, STABILIZATION_MODES } from '../../engine/animation/MovieTrackingData.js';
import { trackMovieFeature } from './animation/MovieTrackingJob.js?v=structure-solve';
import { movieTrackReference } from '../../engine/nodes/MovieTrackNodes.js';
import { createMoviePlane, moviePlaneReference, resolveMoviePlane, sampleSequencePlane } from '../../engine/animation/MoviePlanes.js';
import { alignMovieReconstruction, reconstructionLandmarks } from './animation/MovieReconstruction.js?v=midiparams';
import { createMovieCamera, createStructureMovieCamera } from './animation/MovieCameraTools.js?v=midiparams';
import { cameraLensFields, cameraLensSettings } from '../../engine/modeling/CameraLens.js';
import { setCameraLens } from './modeling/CameraLensControls.js?v=blender-fisheye';
import { LENS_PROJECTIONS } from '../../engine/nodes/LensProjection.js';
import { geometrySpreadsheetPage } from './GeometrySpreadsheet.js?v=physics';
import { createLogicGraph, planLogicGraph } from '../../engine/nodes/LogicNodes.js';
import { nodeComponentData, supportsNodeComponents } from '../../engine/nodes/NodeComponents.js';
import { hasRestriction } from '../../engine/scene/ObjectRestrictions.js';

// The page API and WebMCP call the same descriptors and handlers.
function AgentAPI( editor ) {
 const tools=[]; const refs=new WeakMap(),elements=new Map(); let nextRef=0;
 const object=id=>{const o=id===editor.camera.uuid?editor.camera:id===editor.scene.uuid?editor.scene:editor.scene.getObjectByProperty('uuid',id);if(!o)throw new Error('Object not found: '+id);return o;};
 const describe=o=>({uuid:o.uuid,name:o.name,type:o.type,parent:o.parent?.uuid||null,children:o.children.map(c=>c.uuid),position:o.position.toArray(),rotation:o.rotation.toArray().slice(0,3),scale:o.scale.toArray(),visible:o.visible,userData:o.userData,material:o.material?{uuid:o.material.uuid,type:o.material.type,color:o.material.color?.getHexString(),opacity:o.material.opacity,transparent:o.material.transparent}:null});
 const add=(name,description,properties,required,run,readOnly=false)=>tools.push({name:'threeditor_'+name,description,inputSchema:{type:'object',properties,required,additionalProperties:false},run,readOnly});
 const str={type:'string'},vec={type:'array',items:{type:'number'},minItems:3,maxItems:3};
 function vector(v){if(!Array.isArray(v)||v.length!==3||v.some(n=>typeof n!=='number'||!Number.isFinite(n)))throw new Error('Expected three finite numbers');return v;}
 const restVector = description => ( { ...vec, description } );
 const float = description => ( { type: 'number', description } );
 const describeCollections = rig => boneCollectionTree( rig ).map( ( { collection, depth } ) =>
  ( { ...collection, depth, effectiveVisibility: boneCollectionVisible( rig, collection ) } ) );
 const describePose = ( { id, name, bones } ) => ( { id, name, boneCount: bones.length } );
 function describeBone( bone ) {

  const rest = bone.userData.armatureBone;
  return {
   uuid: bone.uuid, name: bone.name, parent: bone.parent?.uuid, attached: bone.children.filter( child => ! child.isBone && ! child.userData.runtimeOnly ).map( child => child.uuid ),
   position: bone.position.toArray(), rotation: bone.rotation.toArray().slice( 0, 3 ), scale: bone.scale.toArray(), physics: bone.userData.armaturePhysics || null,
   ik: bone.userData.armatureIK || null,
   constraints: bone.userData.armatureConstraints || [],
   pose: bonePoseOffsets( THREE, bone ),
   deform: rest ? boneDeformSettings( rest ) : null,
   bend: rest ? { rest: bendSettings( rest ), pose: bone.userData.armatureBendPose ?? {},
    handles: bendHandles( bone ).map( handle => handle.bone?.uuid ?? null ) } : null,
   rest: rest ? { head: rest.position, tail: boneRestTail( THREE, rest ), roll: rest.roll, length: rest.length, scale: boneRestScale( rest ), connected: rest.connected } : null
  };

 }
 add( 'help_search', 'Search the built-in help: guides, node pages, commands with their shortcuts, and examples. Read a topic by its id with help_read.', { query: str }, [ 'query' ], async ( { query } ) => {

  await editor.help.preload();
  const { commands, examples, topics } = editor.help.search( query, 12 );
  return { topics: topics.map( ( { id, title, section } ) => ( { id, title, section } ) ), commands: commands.map( ( { id, label, category } ) => ( { id, label, category, shortcut: editor.keymap.combo( id ) } ) ), examples: examples.map( ( { title, path } ) => [ ...path, title ].join( '/' ) ) };

 }, true );
 add( 'help_read', 'Read a topic of the built-in help as Markdown. show also opens it for the person.', { id: str, show: { type: 'boolean' } }, [ 'id' ], async ( { id, show } ) => {

  await editor.help.preload();
  const topic = editor.help.topic( id );
  if ( ! topic ) throw new Error( 'No help topic ' + id );
  if ( show ) await editor.help.open( id );
  return { id, title: topic.title, section: topic.section, body: topic.body };

 } );
 add( 'console_get', 'Read recent editor and Play Scene console messages.', {
  level: { type: 'string', enum: [ 'all', 'errors', 'error', 'warn', 'info', 'log', 'debug' ] },
  limit: { type: 'integer', minimum: 1, maximum: 500 }
 }, [], ( { level, limit = 50 } ) => consoleEntries( level ).slice( -limit ), true );
 add( 'rigid_body_get', 'Read physics settings for a mesh.', { uuid: str }, [ 'uuid' ], ( { uuid } ) => {
  const { rigidBody, armatureCollider } = object( uuid ).userData;
  return rigidBodySettings( rigidBody ?? armatureCollider );
 }, true );
 add( 'rigid_body_set', 'Configure a mesh collider, dynamic rigid body, or sensor for the timeline and Play Scene, with undo.', {
  uuid: str, mode: { type: 'string', enum: [ 'off', ...rigidBodyModes ] },
  shape: { type: 'string', enum: rigidBodyShapes }, mass: float( 'Mass' ), damping: float( 'Velocity damping' ),
  gravity: float( 'Gravity multiplier' ), friction: float( 'Surface friction' ), restitution: float( 'Bounciness from 0 to 1' ),
  sensor: { type: 'boolean' }
 }, [ 'uuid' ], ( { uuid, ...settings } ) => {
  const mesh = object( uuid );
  const current = rigidBodySettings( mesh.userData.rigidBody ?? mesh.userData.armatureCollider );
  return setRigidBody( editor, mesh, { mode: 'dynamic', ...current, ...settings } );
 } );
 add( 'physics_joint_add', 'Join a mesh to another one, or to the world, with a physics joint. pivot, end and axis are in world space, where the scene starts. Supports undo.', {
  type: { type: 'string', enum: physicsJointTypes }, a: str, b: str, ...Object.fromEntries( [ 'pivot', 'end', 'axis' ].map( key => [ key, { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 } ] ) ),
  motor: { type: 'string', enum: jointMotors }, speed: float( 'Degrees or meters per second' ), position: float( 'Degrees or meters' ), strength: float( 'Motor strength' ),
  limits: { type: 'boolean' }, min: float( 'Lowest angle or distance' ), max: float( 'Highest angle or distance' ),
  stiffness: float( 'Spring stiffness' ), damping: float( 'Spring damping' ), length: float( 'Rope length' ), collide: { type: 'boolean' }
 }, [ 'type', 'a', 'pivot' ], ( { a, b, pivot, end, axis, ...settings } ) => {
  const point = value => value && new THREE.Vector3().fromArray( value );
  const joint = addJoint( editor, { ...settings, a: object( a ), b: b ? object( b ) : undefined, pivot: point( pivot ), end: point( end ), axis: point( axis ) } );
  return { uuid: joint.uuid, ...joint.userData.physicsJoint };
 } );
 add( 'physics_bake', 'Turn simulated motion into keyframes, for some objects or for everything that physics moves. Supports undo.', {
  uuids: { type: 'array', items: str }
 }, [], ( { uuids = [] } ) => bakePhysics( editor, uuids.map( uuid => object( uuid ) ) ) );
 add( 'spreadsheet_get', 'Read up to 100 rows of mesh vertices, triangles, or instances for a scene object or Geometry Nodes host.', {
  uuid: str, domain: { type: 'string', enum: [ 'vertices', 'triangles', 'instances' ] },
  page: { type: 'integer', minimum: 0 }, evaluated: { type: 'boolean' }
 }, [ 'uuid' ], ( { uuid, domain = 'vertices', page = 0, evaluated = true } ) =>
  geometrySpreadsheetPage( editor.scene, object( uuid ), domain, page, evaluated ), true );
 add( 'logic_graph_get', 'Read the Logic Nodes component attached to a scene object.', { uuid: str }, [ 'uuid' ],
  ( { uuid } ) => object( uuid ).userData.logicGraph ?? null, true );
 add( 'logic_graph_set', 'Add, replace, or remove a Logic Nodes component on a scene object, including an empty or bone. Supports undo.', {
  uuid: str, graph: { type: 'object' }, remove: { type: 'boolean' }
 }, [ 'uuid' ], ( { uuid, graph, remove } ) => {
  const host = object( uuid );
  if ( ! supportsNodeComponents( editor.scene, host ) || hasRestriction( host, 'locked' ) || hasRestriction( host, 'disabled' ) ) {
   throw new Error( 'Choose an editable scene object.' );
  }
  const next = remove ? null : graph ?? host.userData.logicGraph ?? createLogicGraph();
  if ( next ) planLogicGraph( next );
  const command = new SetValueCommand( editor, host, 'userData', nodeComponentData( host, 'logic', next ) );
  command.updatable = false;
  editor.execute( command, 'Edit logic graph' );
  return next;
 } );
 add( 'camera_lens_get', 'Read the panoramic lens configuration of a perspective camera.', { uuid: str }, [ 'uuid' ],
  ( { uuid } ) => {
   const camera = object( uuid );
   if ( ! camera.isPerspectiveCamera ) throw new Error( 'Choose a perspective camera.' );
   return cameraLensSettings( camera.userData.cameraLens );
  }, true );
 add( 'camera_lens_set', 'Edit a scene camera lens projection and calibration. Supports undo.', {
  uuid: str, projection: { type: 'string', enum: LENS_PROJECTIONS },
  ...Object.fromEntries( cameraLensFields.map( ( [ key, label, , minimum, maximum ] ) =>
   [ key, { type: 'number', description: label, minimum, maximum } ] ) )
 }, [ 'uuid' ], ( { uuid, ...lens } ) => setCameraLens( editor, object( uuid ), lens ) );
 add( 'uv_warp_list', 'List the UV calibration meshes saved in the scene.', {}, [],
  () => Object.entries( editor.scene.userData.uvWarps ?? {} ).map( ( [ id, { name, width, height, wrap, sourceAspect, outputAspect } ] ) =>
   ( { id, name, width, height, wrap, sourceAspect: sourceAspect ?? 0, outputAspect: outputAspect ?? 0 } ) ), true );
 add( 'uv_warp_get', 'Read a saved calibration mesh, including its vertex grid.', { id: str }, [ 'id' ], ( { id } ) => {
  const warp = resolveUVWarp( editor.scene, id );
  if ( ! warp ) throw new Error( 'Calibration not found in the scene.' );
  return { id, ...warp };
 }, true );
 add( 'uv_warp_put', 'Create a shared UV calibration mesh or replace the mesh at an existing ID. Supply Bourke ASCII text and its intended output aspect, or a custom grid of bottom-up [output U, output V, source U, source V, gain] tuples. Supports undo.', {
  id: str, name: str, bourke: str, aspect: { type: 'number', exclusiveMinimum: 0 }, sourceAspect: { type: 'number', minimum: 0, maximum: 16 },
  warp: { type: 'object', properties: {
   name: str, width: { type: 'integer', minimum: 2 }, height: { type: 'integer', minimum: 2 }, wrap: { type: 'boolean' },
   sourceAspect: { type: 'number', minimum: 0, maximum: 16 }, outputAspect: { type: 'number', minimum: 0 },
   vertices: { type: 'array', items: { type: 'array', minItems: 5, maxItems: 5, items: { type: 'number' } } }
  }, required: [ 'width', 'height', 'vertices' ] }
 }, [], request => {
  const { id, name, width, height, wrap, sourceAspect, outputAspect } = putUVWarp( editor, request );
  return { id, name, width, height, wrap, sourceAspect, outputAspect };
 } );
 add( 'uv_warp_assign', 'Assign a saved UV calibration to a camera or projector. Omit the warp ID to clear it. Supports undo.', {
  uuid: str, warp: str
 }, [ 'uuid' ], ( { uuid, warp } ) => {
  assignUVWarp( editor, object( uuid ), warp );
  return { uuid, warp: warp || null };
 } );
 add( 'uv_warp_bake', 'Trace projector pixels to a receiver mesh, optionally reflecting from a mirror mesh, and map the hits into a source camera. Saves and assigns a reusable calibration with undo.', {
  projector: str, camera: str, receiver: str, mirror: str,
  width: { type: 'integer', minimum: 2, maximum: 256 }, height: { type: 'integer', minimum: 2, maximum: 256 },
  sourceAspect: { type: 'number', minimum: 0, maximum: 16 }, outputAspect: { type: 'number', minimum: 0, maximum: 16 }
 }, [ 'projector', 'camera', 'receiver' ], async ( { projector, camera, receiver, mirror, ...settings } ) => {
  const target = object( projector );
  const { samples, warp } = await bakeProjectorCalibration( editor, {
   ...settings, projector: target, camera: object( camera ), receiver: object( receiver ), mirror: mirror ? object( mirror ) : undefined
  } );
  const { id, name, width, height, sourceAspect, outputAspect } = putUVWarp( editor, { warp }, target, 'Bake projector calibration' );
  return { id, name, width, height, sourceAspect, outputAspect, samples };
 } );
 add( 'movie_get', 'Read the movie sequence with its output format, project media paths, and strips.', {}, [],
  () => movieSequence( editor.scene ), true );
 add( 'movie_set', 'Replace the editable movie sequence using project media paths. Supports undo.', {
  sequence: { type: 'object' }
 }, [ 'sequence' ], ( { sequence } ) => {
  setMovieSequence( editor, sequence );
  return sequence;
 } );
 add( 'movie_track_feature', 'Track a video feature forward or backward from a source time. Supply normalized top-left X and Y to set a seed or use an existing track at that time. Saves one undo step.', {
  strip: str, track: str, time: { type: 'number', minimum: 0 },
  x: { type: 'number', minimum: 0, maximum: 1 }, y: { type: 'number', minimum: 0, maximum: 1 },
  direction: { type: 'string', enum: [ 'forward', 'backward' ] }, fps: { type: 'number', minimum: 1, maximum: 60 },
  settings: { type: 'object', additionalProperties: false, properties: {
   pattern: { type: 'integer', minimum: 10, maximum: 48 }, search: { type: 'integer', minimum: 8, maximum: 64 },
   threshold: { type: 'number', minimum: 0, maximum: 1 }, match: { type: 'string', enum: [ 'previous', 'anchor' ] },
   frames: { type: 'integer', minimum: 1, maximum: 1200 }
  } }
 }, [ 'strip', 'time' ], async request => {
  const result = await trackMovieFeature( editor, request );
  return { ...result, feature: result.track ? movieTrackReference( result.strip, result.track ) : null };
 } );
 add( 'movie_sample_track', 'Sample a saved movie track at a source time in seconds.', {
  strip: str, track: str, time: { type: 'number', minimum: 0 }
 }, [ 'strip', 'track', 'time' ], ( { strip, track, time } ) => {
  const target = movieSequence( editor.scene ).strips.find( entry => entry.id === strip );
  return sampleMovieTrack( target?.tracking?.tracks.find( item => item.id === track ), time ) ?? null;
 }, true );
 add( 'movie_set_stabilization', 'Edit settings for 2D stabilization of a video strip. Supports undo.', {
  strip: str, enabled: { type: 'boolean' }, mode: { type: 'string', enum: STABILIZATION_MODES },
  reference: { type: 'number', minimum: 0 }, influence: { type: 'number', minimum: 0, maximum: 1 },
  autoZoom: { type: 'boolean' }, zoomLimit: { type: 'number', minimum: 1, maximum: 4 }
 }, [ 'strip' ], ( { strip, ...settings } ) => {
  const next = structuredClone( movieSequence( editor.scene ) );
  const target = next.strips.find( item => item.id === strip );
  if ( target?.kind !== 'video' ) throw new Error( 'Choose a video strip.' );
  target.tracking ??= { tracks: [] };
  target.tracking.stabilization = { ...defaultStabilization( target.offset ), ...target.tracking.stabilization, ...settings };
  setMovieSequence( editor, next, 'Edit movie stabilization' );
  return target.tracking.stabilization;
 } );
 add( 'movie_add_plane', 'Create an undoable movie plane from four feature tracks in top-left, top-right, bottom-right, bottom-left order.', {
  strip: str, tracks: { type: 'array', items: str, minItems: 4, maxItems: 4 },
  time: { type: 'number', minimum: 0, description: 'Reference time in source seconds.' }, name: str,
  corners: { type: 'array', minItems: 4, maxItems: 4, items: {
   type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2
  }, description: 'Optional normalized surface corners at the reference time, in the same order.' }
 }, [ 'strip', 'tracks', 'time' ], ( { strip, tracks, time, name, corners } ) => {
  const sequence = structuredClone( movieSequence( editor.scene ) );
  const target = sequence.strips.find( item => item.id === strip );
  if ( target?.kind !== 'video' || ! target.tracking ) throw new Error( 'Choose a video strip with feature tracks.' );
  const planes = target.tracking.planes ||= [];
  const plane = createMoviePlane( target.tracking, { id: THREE.MathUtils.generateUUID(),
   name: name?.trim() || 'Plane ' + ( planes.length + 1 ), tracks, reference: time, corners } );
  planes.push( plane );
  setMovieSequence( editor, sequence, 'Create movie plane' );
  return { ...plane, feature: moviePlaneReference( strip, plane.id ) };
 } );
 add( 'movie_sample_plane', 'Sample the four normalized corners of a movie plane at a sequence time in seconds.', {
  strip: str, plane: str, time: { type: 'number', minimum: 0 }
 }, [ 'strip', 'plane', 'time' ], ( { strip, plane, time } ) =>
  sampleSequencePlane( movieSequence( editor.scene ), moviePlaneReference( strip, plane ), time ) ?? null, true );
 add( 'movie_attach_plane', 'Attach an image or video overlay to a saved plane on another video strip. Omit the plane reference to clear it. Supports undo.', {
  strip: str, plane: str
 }, [ 'strip' ], ( { strip, plane } ) => {
  const sequence = structuredClone( movieSequence( editor.scene ) );
  const overlay = sequence.strips.find( item => item.id === strip );
  if ( ! overlay || overlay.kind === 'audio' ) throw new Error( 'Choose an image or video overlay.' );
  if ( plane ) {
   const target = resolveMoviePlane( sequence, plane )?.strip;
   if ( ! target || target === overlay || target.plane ) throw new Error( 'Choose a plane on another video strip.' );
   overlay.plane = plane;
  } else delete overlay.plane;
  setMovieSequence( editor, sequence, 'Edit movie plane attachment' );
  return { strip, plane: overlay.plane ?? null };
 } );
 add( 'movie_solve_camera', 'Create an animated perspective camera from a movie plane on a rectangle of known size. Saves the camera, timeline clips, and optional guide as one undo step.', {
  plane: str, width: float( 'Physical rectangle width in scene units.' ), height: float( 'Physical rectangle height in scene units.' ),
  aspect: float( 'Source image width divided by height.' ), fov: float( 'Vertical field of view in degrees. Omit to estimate from the plane.' ),
  fps: float( 'Samples per sequence second. Defaults to the movie frame rate.' ),
  tolerance: float( 'Maximum RMS reprojection error as a fraction of source image height. Defaults to 0.015.' ),
  start: { type: 'number', minimum: 0 }, end: { type: 'number', minimum: 0 },
  guide: { type: 'boolean' }, useForOutput: { type: 'boolean' }, name: str
 }, [ 'plane', 'width', 'height', 'aspect' ], request => createMovieCamera( editor, request ) );
 add( 'movie_reconstruct_camera', 'Reconstruct an animated perspective camera and 3D landmarks from feature tracks at different depths on a video strip. Seed times and solve times are sequence seconds. Saves one undo step.', {
  strip: str, tracks: { type: 'array', minItems: 8, maxItems: 24, uniqueItems: true, items: str },
  aspect: float( 'Source image width divided by height.' ), fov: float( 'Calibrated vertical field of view in degrees.' ),
  baseline: float( 'Distance between the two seed cameras in scene units. Defaults to 1.' ),
  keyframeA: float( 'First explicit seed time. Omit both seed times for automatic selection.' ),
  keyframeB: float( 'Second explicit seed time, later than keyframe A.' ),
  start: float( 'Optional solve start.' ), end: float( 'Optional solve end.' ), fps: float( 'Solve frame rate.' ),
  tolerance: float( 'Inlier threshold as a fraction of image height. Defaults to 0.01.' ),
  minimumConfidence: float( 'Minimum confidence for automatic track samples.' ),
  shiftX: float( 'Optical center X shift as a fraction of image width.' ), shiftY: float( 'Optical center upward shift as a fraction of image height.' ),
  k1: float( 'Brown–Conrady radial K1.' ), k2: float( 'Brown–Conrady radial K2.' ), k3: float( 'Brown–Conrady radial K3.' ),
  p1: float( 'Brown–Conrady tangential P1.' ), p2: float( 'Brown–Conrady tangential P2.' ),
  guide: { type: 'boolean' }, useForOutput: { type: 'boolean' }, name: str
 }, [ 'strip', 'aspect', 'fov' ], request => createStructureMovieCamera( editor, request ) );
 add( 'movie_get_reconstruction', 'Read a reconstruction and its current 3D landmarks.', { group: str }, [ 'group' ], ( { group } ) => {
  const host = object( group ), meta = host.userData.movieReconstruction;
  if ( ! meta ) throw new Error( 'Choose a movie reconstruction group.' );
  const camera = host.getObjectByProperty( 'uuid', meta.camera );
  return { group, ...meta, solve: camera?.userData.movieCameraSolve, landmarks: reconstructionLandmarks( host ).map( point => ( {
   uuid: point.uuid, name: point.name, ...point.userData.movieFeature, position: point.getWorldPosition( new THREE.Vector3() ).toArray()
  } ) ) };
 }, true );
 add( 'movie_align_reconstruction', 'Align the camera and landmarks together using an origin, a positive X landmark, and a floor landmark toward positive Z. Optionally set the distance between origin and X. Supports undo.', {
  group: str, origin: str, axis: str, floor: str, distance: float( 'Distance in scene units. Omit to keep the existing scale.' )
 }, [ 'group', 'origin', 'axis', 'floor' ], ( { group, ...settings } ) => alignMovieReconstruction( editor, object( group ), settings ) );
 addTimelineTools( editor, add );
 add( 'timeline_set_driver', 'Drive a numeric timeline target with a JavaScript expression evaluated every frame, as typing #expression in a field does. In scope: time, frame, fps, value (the undriven value), me, op(name or uuid), param(name, { kind, property }) for any timeline target, world(name), dist(a, b), and Math functions without the Math. prefix plus clamp, mix, remap, smoothstep, noise. component picks one axis (0-2) of a vector property such as position. Omit the expression to remove the driver.', {
  target: { type: 'object', required: [ 'object', 'kind', 'property' ], properties: { object: str, kind: str, property: str, component: { type: 'integer', minimum: 0, maximum: 3 } } },
  expression: str
 }, [ 'target' ], ( { target, expression } ) => {
  editor.timeline.setDriver( target, expression );
  return { target, expression: expression?.trim() || null };
 } );
 add( 'compositor_get', 'Read the scene compositor graph and whether its output is enabled.', {}, [], () => ( {
  graph: editor.scene.userData.compositorGraph ?? null,
  enabled: !! editor.scene.userData.compositorGraph && editor.scene.userData.compositorEnabled !== false,
  viewer: editor.compositorViewer ?? null
 } ), true );
 add( 'compositor_preview', 'Preview a Viewer node by ID in the editor viewport. Omit the viewer to return to the Composite output.', {
  viewer: str
 }, [], ( { viewer } ) => {
  setCompositorPreview( editor, viewer || undefined );
  return { viewer: editor.compositorViewer ?? null };
 } );
 add( 'compositor_set', 'Set or enable the scene compositor, create its default graph if absent, or remove it with undo.', {
  graph: { type: 'object' }, enabled: { type: 'boolean' }, remove: { type: 'boolean' }
 }, [], ( { graph, enabled, remove } ) => {
  const next = remove ? null : graph ?? editor.scene.userData.compositorGraph ?? createCompositorGraph();
  const active = enabled ?? editor.scene.userData.compositorEnabled !== false;
  setCompositorGraph( editor, next, active );
  return { graph: next, enabled: !! next && active };
 } );
 add( 'geometry_add_armature_deform', 'Add an undoable Geometry Nodes modifier that deforms a mesh with a live armature pose.', {
  host: { ...str, description: 'Editable mesh UUID.' },
  source: { ...str, description: 'Armature or bone UUID. Omit to use the host armature.' },
  weights: { type: 'string', enum: [ 'Automatic', 'Bone Envelopes' ] },
  influence: float( 'Influence from 0 to 1.' )
 }, [ 'host' ], ( { host, source, weights = 'Automatic', influence = 1 } ) => {
  const mesh = object( host );
  if ( ! mesh.isMesh || ! canModify( mesh ) || mesh.userData.modelReference ||
   hasRestriction( mesh, 'locked' ) || hasRestriction( mesh, 'disabled' ) ) throw new Error( 'Expected an editable mesh' );
  if ( source && ! armatureOf( object( source ) ) ) throw new Error( 'Expected an armature or bone' );
  if ( ! Number.isFinite( influence ) || influence < 0 || influence > 1 ) throw new Error( 'Influence must be between 0 and 1' );
  const modifier = createModifier( GEOMETRY_MODIFIER );
  modifier.name = 'Armature Deform';
  const graph = modifier.params.graph;
  const [ input, output ] = graph.nodes;
  output.x = 505;
  const deform = addNode( graph, ARMATURE_DEFORM_NODE, 265, 32, GEOMETRY_DOMAIN );
  deform.values = { source: source ?? '', weights, strength: influence };
  connectNodes( graph, GEOMETRY_DOMAIN, { node: input.id, socket: 'geometry' }, { node: deform.id, socket: 'geometry' } );
  connectNodes( graph, GEOMETRY_DOMAIN, { node: deform.id, socket: 'geometry' }, { node: output.id, socket: 'geometry' } );
  setModifierStack( editor, mesh, [ ...mesh.userData.modifiers ?? [], modifier ], undefined, 'Add Armature Deform' );
  return { host, modifier: modifier.id, node: deform.id };
 } );
 add( 'armature_create', 'Create a rest-pose armature with one root bone. Selects the new armature and supports undo.', {
  name: { ...str, description: 'Name for the armature object.' },
  position: restVector( 'World location for the armature origin. Defaults to the 3D cursor.' )
 }, [], a => {

  const rig = createRig( editor, a.name, a.position );
  return { uuid: rig.uuid, name: rig.name, bones: armatureBones( rig ).map( describeBone ) };

 } );
 add( 'armature_get', 'Inspect an armature’s bone hierarchy, rest and current pose transforms, and attached scene objects.', {
  uuid: { ...str, description: 'Armature object UUID.' }
 }, [ 'uuid' ], a => {

  const rig = object( a.uuid );
  if ( ! isArmature( rig ) ) throw new Error( 'Expected an authored armature object.' );
  const bones = armatureBones( rig );
  const result = bones.map( describeBone );
  const rest = boneRestFrames( THREE, rig );
  withArmaturePose( THREE, editor.scene, () => bones.forEach( ( bone, index ) => {

   result[ index ].worldHead = bone.getWorldPosition( new THREE.Vector3() ).toArray();
   const length = bone.userData.armatureBone?.length ?? 1;
   result[ index ].worldTail = bone.localToWorld( new THREE.Vector3( 0, length, 0 ) ).toArray();
   result[ index ].evaluatedPose = bonePoseOffsets( THREE, bone );
   const frame = rest.get( bone );
   if ( frame ) result[ index ].rigRest = { head: frame.head.toArray(), tail: frame.tail.toArray() };

  } ) );
  return { uuid: rig.uuid, name: rig.name, bones: result, collections: describeCollections( rig ), poses: armaturePoses( rig ).map( describePose ) };

 }, true );
 const collectionArmature = { ...str, description: 'Authored armature object UUID.' };
 add( 'armature_sample_curves', 'Read the centerlines used by Armature Curves in Geometry Nodes, including Bendy Bone segments.', {
  source: { ...str, description: 'Authored armature or bone UUID.' },
  host: { ...str, description: 'Optional scene object whose local coordinates to use. Omit for world coordinates.' },
  name: { ...str, description: 'Optional bone name or UUID filter.' },
  collection: { ...str, description: 'Optional bone collection name or ID, including its subcollections.' },
  rest: { type: 'boolean', description: 'Sample the rest shape instead of the evaluated pose.' }
 }, [ 'source' ], a => {

  object( a.source );
  const host = a.host ? object( a.host ) : null;
  const sample = () => sampleArmatureCurves( THREE, editor.scene, host, a );
  return { curves: a.rest ? sample() : withArmaturePose( THREE, editor.scene, sample ) };

 }, true );
 const collectionId = { ...str, description: 'Bone collection ID or name.' };
 const poseId = { ...str, description: 'Saved pose ID or name.' };
 const poseBones = { type: 'array', minItems: 1, items: str, description: 'Optional bone UUIDs in the target armature. Omit for all bones.' };
 const motionOptions = {
  name: { ...str, description: 'Name for the new clip.' }, fps: float( 'Keys per second. Defaults to 30.' ),
  start: float( 'Timeline time in seconds where the clip begins.' ),
  travel: { type: 'boolean', description: 'Keep movement across the floor. Defaults to true.' }
 };
 const describeMotion = ( { clip, pairs, scale, unmatched } ) => ( { clip: clip.uuid, name: clip.name, duration: clip.duration, scale,
  matched: pairs.map( ( { source, target } ) => [ source.name, target.name ] ), unmatched: unmatched.map( bone => bone.name ) } );
 const findMotion = ( rig, id ) => {
  const motion = armatureMotions( editor.scene ).find( entry => entry.rig.uuid === rig && ( entry.clip.uuid === id || entry.clip.name === id ) );
  if ( ! motion ) throw new Error( 'No such motion on this armature. Use threeditor_armature_motion_list.' );
  return motion;
 };
 add( 'armature_motion_list', 'List the captured or imported clips that move each armature, with their armature and clip UUIDs.', {}, [], () =>
  armatureMotions( editor.scene ).map( ( { rig, clip } ) => ( { armature: rig.uuid, armatureName: rig.name, clip: clip.uuid, name: clip.name, duration: clip.duration } ) ), true );
 add( 'armature_import_motion', 'Import a BVH motion take, from text or a stored asset, and place it on the timeline. Without an armature it adds the performer’s own skeleton as a new armature. With one it fits the motion to that humanoid armature. Supports undo.', {
  path: { ...str, description: 'Stored .bvh asset path, as listed by asset_list.' }, bvh: { ...str, description: 'BVH file text, instead of a path.' },
  armature: { ...str, description: 'Armature UUID to fit the motion to.' },
  scale: float( 'Scene units per file unit. Detected from the performer’s height when omitted.' ), ...motionOptions
 }, [], async ( { path, bvh, armature, start, travel, ...options } ) => {
  if ( ( path === undefined ) === ( bvh === undefined ) ) throw new Error( 'Give either a stored asset path or BVH text.' );
  const entry = path !== undefined && editor.sourceFiles?.get( path.replace( /^assets\//, '' ) );
  if ( path !== undefined && ! entry ) throw new Error( 'Asset not found: ' + path );
  const text = bvh ?? await entry.file.text();
  options.name ??= path?.split( '/' ).pop().replace( /\.bvh$/i, '' );
  if ( armature ) return describeMotion( applyMotionFile( editor, text, object( armature ), { start, travel, ...options } ) );
  if ( start !== undefined || travel !== undefined ) throw new Error( 'start and travel need an armature. A new armature plays the take as recorded, from the playhead.' );
  const { rig, clip, scale, height } = importMotion( editor, text, options );
  return { armature: rig.uuid, clip: clip.uuid, duration: clip.duration, scale, height, bones: armatureBones( rig ).map( bone => bone.name ) };
 } );
 add( 'armature_apply_motion', 'Fit a clip from one humanoid armature to another with different proportions, bone names or rest pose, and place it on the timeline. IK controls follow the hands and feet. Supports undo.', {
  source: { ...str, description: 'Armature UUID that has the motion.' }, clip: { ...str, description: 'Clip UUID or name.' },
  armature: { ...str, description: 'Armature UUID to receive it.' }, ...motionOptions
 }, [ 'source', 'clip', 'armature' ], ( { source, clip, armature, ...options } ) =>
  describeMotion( applyMotion( editor, object( source ), findMotion( source, clip ).clip, object( armature ), options ) ) );
 add( 'armature_convert_skeleton', 'Turn the native skeleton of an imported GLB, VRM or FBX model into an armature that can be posed, keyed, constrained and given motion. Keeps the mesh, its skin weights and its clips. Supports undo.', {
  uuid: { ...str, description: 'Imported model, or the object that holds its bones.' }
 }, [ 'uuid' ], ( { uuid } ) => convertSkeleton( editor, object( uuid ) ).map( rig => ( { armature: rig.uuid, name: rig.name, bones: armatureBones( rig ).map( bone => bone.name ) } ) ) );
 add( 'armature_sample_motion', 'Read joint positions from a clip at one or more times, in armature space, without changing the scene. Constraints, IK and other timeline layers are not included.', {
  armature: str, clip: { ...str, description: 'Clip UUID or name.' }, times: { type: 'array', items: { type: 'number' }, minItems: 1, maxItems: 120 }
 }, [ 'armature', 'clip', 'times' ], ( { armature, clip, times } ) => {
  if ( times.some( time => ! Number.isFinite( time ) ) ) throw new Error( 'Times must be finite numbers.' );
  const sampler = new MotionSampler( object( armature ), findMotion( armature, clip ).clip );
  return { bones: sampler.names, parents: Array.from( sampler.parents ), frames: times.map( time => ( { time, positions: Array.from( sampler.sample( time ), value => Number( value.toFixed( 5 ) ) ) } ) ) };
 }, true );
 add( 'armature_pose_list', 'List poses saved on an authored armature. Optionally include all captured rest-relative channels.', {
  armature: collectionArmature, includeChannels: { type: 'boolean' }
 }, [ 'armature' ], a => {

  const rig = object( a.armature );
  if ( ! isArmature( rig ) ) throw new Error( 'Expected an authored armature object.' );
  return { poses: armaturePoses( rig ).map( pose => a.includeChannels ? pose : describePose( pose ) ) };

 }, true );
 add( 'armature_pose_save', 'Save or update a pose from the authored bone transforms. Use capture=false to rename an existing pose without changing its channels.', {
  armature: collectionArmature, pose: poseId, name: str, bones: poseBones, capture: { type: 'boolean' }
 }, [ 'armature' ], a => setArmaturePoseAsset( editor, object( a.armature ), { ...a, bones: a.bones?.map( object ) } ) );
 add( 'armature_pose_apply', 'Apply or blend a saved pose with undo and Auto Key. Matches bones by identity or by name and can flip the pose across the armature X axis.', {
  armature: collectionArmature, pose: poseId, sourceArmature: { ...str, description: 'Source armature UUID. Defaults to the target armature.' },
  bones: poseBones, factor: { type: 'number', minimum: 0, maximum: 1 }, flipped: { type: 'boolean' }
 }, [ 'armature', 'pose' ], a => {

  const matched = applyArmaturePose( editor, object( a.armature ), {
   pose: a.pose, source: a.sourceArmature ? object( a.sourceArmature ) : undefined, bones: a.bones?.map( object ), factor: a.factor, flipped: a.flipped
  } );
  return { bones: matched.map( bone => bone.uuid ) };

 } );
 add( 'armature_pose_remove', 'Remove a saved pose with undo.', {
  armature: collectionArmature, pose: poseId
 }, [ 'armature', 'pose' ], a => {

  const rig = object( a.armature );
  removeArmaturePoseAsset( editor, rig, a.pose );
  return { poses: armaturePoses( rig ).map( describePose ) };

 } );
 add( 'bone_collection_list', 'List the armature’s bone collections in hierarchy order, including member UUIDs and effective guide visibility.', {
  armature: collectionArmature
 }, [ 'armature' ], a => {

  const rig = object( a.armature );
  if ( ! isArmature( rig ) ) throw new Error( 'Expected an authored armature object.' );
  return { collections: describeCollections( rig ) };

 }, true );
 add( 'bone_collection_set', 'Create or edit an undoable bone collection, including its parent, eye and solo flags, and sibling order.', {
  armature: collectionArmature,
  collection: { ...collectionId, description: 'Existing ID or name. Omit to create a collection.' },
  name: str,
  parent: { anyOf: [ str, { type: 'null' } ], description: 'Parent collection ID or name. Pass null for the top level.' },
  visible: { type: 'boolean', description: 'Show its bone guides when its ancestors are visible and solo is inactive.' },
  solo: { type: 'boolean', description: 'Show this collection when soloing. Any soloed collections take precedence over all eye flags.' },
  direction: { type: 'string', enum: [ 'up', 'down' ], description: 'Move this collection up or down among its siblings.' }
 }, [ 'armature' ], a => setBoneCollection( editor, object( a.armature ), a.collection, a ) );
 add( 'bone_collection_remove', 'Remove a collection with undo. Its children are promoted to its parent. Bones remain in the rig.', {
  armature: collectionArmature, collection: collectionId
 }, [ 'armature', 'collection' ], a => {

  const rig = object( a.armature );
  removeBoneCollection( editor, rig, a.collection );
  return { collections: describeCollections( rig ) };

 } );
 add( 'bone_collection_assign', 'Assign, unassign, or exclusively move bones to a collection with undo.', {
  armature: collectionArmature, collection: collectionId,
  bones: { type: 'array', minItems: 1, items: str, description: 'Bone UUIDs in the same armature.' },
  operation: { type: 'string', enum: [ 'assign', 'remove', 'move' ], description: 'Assign adds a membership. Remove deletes it. Move removes the other memberships.' }
 }, [ 'armature', 'collection', 'bones' ], a =>
  assignBonesToCollection( editor, object( a.armature ), a.collection, a.bones.map( object ), a.operation ) );
 add( 'bone_add', 'Insert a root bone or extrude a child from an existing bone’s tail. Selects the new bone and supports undo.', {
  armature: { ...str, description: 'Armature object UUID.' },
  parent: { ...str, description: 'Parent bone UUID. Omit for a root bone.' },
  name: { ...str, description: 'Bone name. Identical names receive a numeric suffix.' },
  head: restVector( 'Rest head in parent-local space. Omit to start at the parent bone tail or armature origin.' ),
  tail: restVector( 'Rest tail in parent-local space. Defaults to one unit along local Y from the head.' ),
  roll: float( 'Rest roll in radians about the bone’s local Y axis.' )
 }, [ 'armature' ], a => describeBone( addRigBone( editor, object( a.armature ), {
  parent: a.parent === undefined ? undefined : object( a.parent ), name: a.name, head: a.head, tail: a.tail, roll: a.roll
 } ) ) );
 const topologyBones = {
  armature: { ...str, description: 'Armature object UUID.' },
  bones: { type: 'array', minItems: 1, uniqueItems: true, items: str, description: 'Authored bone UUIDs from that armature.' }
 };
 add( 'bone_delete', 'Delete bones and keep surviving children and rigid attachments in place. Supports undo.', topologyBones, [ 'armature', 'bones' ], a => {

  const promoted = deleteRigBones( editor, object( a.armature ), a.bones.map( object ) );
  return { deleted: a.bones, promoted: promoted.map( item => ( { uuid: item.object.uuid, parent: item.parent.uuid } ) ) };

 } );
 add( 'bone_subdivide', 'Split bones into equal connected segments, preserving the original head bone UUID. Supports undo.', {
  ...topologyBones, cuts: { type: 'integer', minimum: 1, maximum: 16, description: 'Number of cuts per bone. Defaults to one.' }
 }, [ 'armature', 'bones' ], a => {

  const splits = subdivideRigBones( editor, object( a.armature ), a.bones.map( object ), a.cuts );
  return { splits: splits.map( ( { bone, segments } ) => ( { uuid: bone.uuid, segments: segments.map( describeBone ) } ) ) };

 } );
 add( 'bone_symmetrize', 'Mirror named bones across the armature X axis. Creates or updates opposite bones and supports undo.', topologyBones, [ 'armature', 'bones' ], a => {

  const mirrored = symmetrizeRigBones( editor, object( a.armature ), a.bones.map( object ) );
  return { mirrored: mirrored.map( ( { source, bone } ) => ( { source: source.uuid, bone: describeBone( bone ) } ) ) };

 } );
 add( 'bone_edit_rest', 'Edit a bone’s rest endpoints and roll while preserving its pose offset. Supports undo.', {
  uuid: { ...str, description: 'Authored bone UUID.' },
  head: restVector( 'Rest head in parent-local space.' ),
  tail: restVector( 'Rest tail in parent-local space.' ),
  roll: float( 'Rest roll in radians about the bone’s local Y axis.' )
 }, [ 'uuid' ], a => {

  const bone = object( a.uuid );
  editBoneRest( editor, bone, a );
  return describeBone( bone );

 } );
 const unitNumber = description => ( { type: 'number', minimum: 0, maximum: 1, description } );
 const limits = description => ( { type: 'array', items: { type: [ 'number', 'null' ] }, minItems: 3, maxItems: 3, description } );
 const readConstraints = owner => {

  if ( ! canOwnConstraints( owner ) ) throw new Error( 'Expected a scene object or authored bone.' );
  const stack = Array.isArray( owner.userData.armatureConstraints ) ? owner.userData.armatureConstraints : [];
  const evaluatedWorld = withArmaturePose( THREE, editor.scene, () => {

   owner.updateWorldMatrix( true, false );
   return owner.matrixWorld.toArray();

  } );
  return { uuid: owner.uuid, evaluatedWorld, constraints: stack, status: stack.map( entry => ( {
   id: entry?.id, error: resolveConstraint( editor.scene, owner, constraintSettings( entry ) ).error ?? null
  } ) ) };

 };
 const constraintArray = {
   type: 'array', items: {
    type: 'object', required: [ 'type' ], additionalProperties: false, properties: {
     type: { ...str, enum: Object.keys( constraintTypes ) },
     id: { ...str, description: 'Stable constraint ID. Omit to assign a new ID.' },
     name: { ...str, description: 'Unique name on this object or bone. Defaults to the constraint label.' },
     target: { ...str, description: 'Target scene object or bone UUID. An empty value leaves a target unassigned.' },
     headTail: unitNumber( 'Target point on a bone from head (0) to tail (1).' ),
     ownerSpace: { ...str, enum: constraintSpaces }, targetSpace: { ...str, enum: constraintSpaces },
     axes: { ...str, description: 'Enabled copy axes as an XYZ subset in order, such as XZ.' },
     invert: { ...str, description: 'Inverted copy axes as an XYZ subset in order.' },
     mix: { ...str, enum: [ 'replace', 'add', 'before', 'after', 'multiply' ] },
     order: { ...str, enum: eulerOrders },
     min: limits( 'Lower bounds for X, Y, Z. Null disables that axis bound. Rotations use radians.' ),
     max: limits( 'Upper bounds for X, Y, Z. Null disables that axis bound. Rotations use radians.' ),
     trackAxis: { ...str, enum: trackAxes },
     distance: { type: 'number', minimum: 0 }, mode: { ...str, enum: distanceModes },
     originalLength: { type: 'number', minimum: 0, description: 'Stretch To unscaled length. Zero derives it from the rest bone or one object unit.' },
     volume: { ...str, enum: stretchVolumeModes, description: 'Stretch To transverse axes for volume preservation.' },
     rotation: { ...str, enum: stretchRotationModes, description: 'Stretch To swing or preserved transverse rotation axis.' },
     bulge: { type: 'number', exclusiveMinimum: 0, maximum: 16, description: 'Stretch To volume exponent.' },
     bulgeMin: { anyOf: [ { type: 'null' }, { type: 'number', minimum: 0, maximum: 1 } ] },
     bulgeMax: { anyOf: [ { type: 'null' }, { type: 'number', minimum: 1 } ] },
     smooth: unitNumber( 'Blend from hard to smooth Stretch To bulge limits.' ),
     inverse: { anyOf: [ { type: 'null' }, { type: 'array', items: { type: 'number' }, minItems: 16, maxItems: 16 } ],
      description: 'Child Of inverse matrix in column-major order. Null clears the inverse.' },
     ownerPoseBasis: { type: 'array', items: { type: 'number' }, minItems: 16, maxItems: 16, description: 'Saved owner pose-space calibration matrix.' },
     targetPoseBasis: { type: 'array', items: { type: 'number' }, minItems: 16, maxItems: 16, description: 'Saved target pose-space calibration matrix.' },
     influence: unitNumber( 'Blend strength from zero to one.' ), muted: { type: 'boolean' }
    }
   }
  };

 add( 'bone_get_constraints', 'Inspect a bone’s ordered constraint stack and its target availability.', {
  uuid: { ...str, description: 'Authored bone UUID.' }
 }, [ 'uuid' ], a => {

  const bone = object( a.uuid );
  if ( ! bone.userData.armatureBone ) throw new Error( 'Expected an authored bone.' );
  return readConstraints( bone );

 }, true );
 add( 'bone_set_constraints', 'Replace a bone’s ordered constraint stack in one undo step. An empty array clears the stack.', {
  uuid: { ...str, description: 'Authored bone UUID.' }, constraints: constraintArray
 }, [ 'uuid', 'constraints' ], a => {

  const bone = object( a.uuid );
  return { uuid: bone.uuid, constraints: setBoneConstraints( editor, bone, a.constraints ) };

 } );
 const constraintOwner = { ...str, description: 'Owner UUID for a scene object or authored bone.' };
 const constraintName = { ...str, description: 'Constraint name or stable ID on that owner.' };
 add( 'constraint_get_stack', 'Inspect a scene object or bone’s ordered constraint stack, target availability, and evaluated world matrix.', {
  uuid: constraintOwner
 }, [ 'uuid' ], a => readConstraints( object( a.uuid ) ), true );
 add( 'constraint_set_stack', 'Replace the ordered constraints of a scene object or bone in one undo step. An empty array clears the stack.', {
  uuid: constraintOwner, constraints: constraintArray
 }, [ 'uuid', 'constraints' ], a => {

  const owner = object( a.uuid );
  return { uuid: owner.uuid, constraints: setConstraintStack( editor, owner, a.constraints ) };

 } );
 add( 'constraint_set_inverse', 'Capture the current target pose as a Child Of inverse, or clear a saved inverse. Supports undo.', {
  uuid: constraintOwner, constraint: constraintName, clear: { type: 'boolean', description: 'Clear the inverse instead of capturing it.' }
 }, [ 'uuid', 'constraint' ], a => ( {
  uuid: a.uuid, constraints: setChildInverse( editor, object( a.uuid ), a.constraint, a.clear )
 } ) );
 add( 'constraint_switch_parent', 'Activate a Child Of constraint and disable its siblings while preserving the owner’s evaluated world pose. Supports undo.', {
  uuid: constraintOwner, constraint: constraintName, target: { ...str, description: 'New target UUID. Omit to use the constraint’s assigned target.' }
 }, [ 'uuid', 'constraint' ], a => ( {
  uuid: a.uuid, constraints: switchConstraintParent( editor, object( a.uuid ), a.constraint, a.target )
 } ) );
 add( 'constraint_capture_stretch_length', 'Capture a Stretch To constraint’s current unscaled length before its effect and later stack entries. Supports undo.', {
  uuid: constraintOwner, constraint: constraintName
 }, [ 'uuid', 'constraint' ], a => ( {
  uuid: a.uuid, originalLength: captureStretchLength( editor, object( a.uuid ), a.constraint )
 } ) );
 add( 'bone_edit_joints', 'Move rest joints in armature-local space. Shared joints stay connected and untouched endpoints stay in place. Supports undo.', {
  uuid: { ...str, description: 'Authored bone UUID.' },
  head: restVector( 'Rest head in armature-local space.' ),
  tail: restVector( 'Rest tail in armature-local space.' ),
  roll: float( 'Roll in radians about the bone’s rest axis.' ),
  mirror: { type: 'boolean', description: 'Reflect the edit to the named counterpart across armature-local X.' }
 }, [ 'uuid' ], a => {

  const bone = object( a.uuid );
  editRigSpaceBoneRest( editor, bone, { ...a, mirror: a.mirror === true } );
  return describeBone( bone );

 } );
 add( 'bone_set_parent', 'Reparent a bone within its armature. Supports Keep Offset, Connected, and Clear Parent with undo.', {
  uuid: { ...str, description: 'Authored bone UUID.' },
  parent: { ...str, description: 'Parent bone UUID. Omit to make this a root bone.' },
  connected: { type: 'boolean', description: 'Snap the bone head to the parent bone tail. Defaults to false.' }
 }, [ 'uuid' ], a => {

  const bone = object( a.uuid );
  reparentBone( editor, bone, a.parent === undefined ? null : object( a.parent ), a.connected );
  return describeBone( bone );

 } );
 add( 'bone_set_pose', 'Set pose offsets relative to the bone’s own rest frame. Omitted channels keep their values. Supports undo.', {
  uuid: { ...str, description: 'Authored bone UUID.' },
  location: restVector( 'Translation along the bone’s rest axes.' ),
  rotation: restVector( 'XYZ Euler rotation in radians relative to the bone’s rest orientation.' ),
  scale: restVector( 'Scale relative to the rest pose.' )
 }, [ 'uuid' ], a => {

  const bone = object( a.uuid );
  setBonePose( editor, bone, { location: a.location, rotation: a.rotation, scale: a.scale } );
  return describeBone( bone );

 } );
 add( 'armature_grab_joint', 'Pose a figure by moving one joint to a point, as dragging it in Pose Mode does. A hand or foot bends its limb, and the hips carry the body over planted feet. Pinned hands and feet hold. Returns where the joint ended up, which can fall short of the target. Over captured motion at the playhead, the change is kept as a correction on a strip above it. Supports undo and Auto Key.', {
  uuid: { ...str, description: 'Bone UUID. Its head is the joint that moves, so use the hand bone for a wrist and the forearm for an elbow.' },
  target: restVector( 'World-space point.' ), part: { type: 'string', enum: [ 'head', 'tail' ], description: 'Use tail to aim the bone itself. Defaults to head.' },
  limits: { type: 'boolean', description: 'Keep joints within a body’s range. On by default.' },
  reach: { type: 'number', minimum: 0, description: 'Seconds a correction over motion eases in and out. 0 covers the whole take.' }
 }, [ 'uuid', 'target' ], ( { uuid, target, part, limits, reach } ) => {

  if ( ! target.every( Number.isFinite ) ) throw new Error( 'The target must contain three finite numbers.' );
  const { bones, reached } = dragBodyJoint( editor, object( uuid ), { part, limits, reach: reach === 0 ? Infinity : reach, target: new THREE.Vector3( ...target ) } );
  return { bones: bones.map( bone => bone.uuid ), reached: reached.toArray() };

 } );
 add( 'armature_save_motion', 'Save what a figure performs at the playhead, corrections included, as a new clip. The new clip takes the place of the old strips, which are muted. Supports undo.', {
  armature: { ...str, description: 'Armature UUID.' }, name: str
 }, [ 'armature' ], ( { armature, name } ) => { const clip = saveCorrectedMotion( editor, object( armature ), { name } ); return { clip: clip.uuid, name: clip.name, duration: clip.duration }; } );
 add( 'armature_set_pins', 'Choose the hands and feet that stay in place while other joints are grabbed. Replaces the current pins. An empty list clears them. Supports undo.', {
  armature: { ...str, description: 'Armature UUID.' }, bones: { type: 'array', items: str, maxItems: 4, description: 'Hand or foot bone UUIDs.' }
 }, [ 'armature', 'bones' ], ( { armature, bones } ) => setPosePins( editor, object( armature ), bones.map( object ) ) );
 const envelopeLength = description => ( { type: 'number', minimum: 0, description } );
 add( 'bone_set_deform', 'Edit the bone’s Deform flag and rest-space envelope parameters with undo. Omitted settings are unchanged.', {
  uuid: { ...str, description: 'Authored bone UUID.' },
  enabled: { type: 'boolean', description: 'Allow this bone to influence weighted geometry.' },
  headRadius: envelopeLength( 'Inner radius at the head in bone-local rest units.' ),
  tailRadius: envelopeLength( 'Inner radius at the tail in bone-local rest units.' ),
  distance: envelopeLength( 'Quadratic falloff distance beyond the inner envelope.' ),
  weight: { type: 'number', minimum: 0, maximum: 1, description: 'Relative weight where envelopes overlap.' }
 }, [ 'uuid' ], a => {

  const bone = object( a.uuid );
  setBoneDeform( editor, bone, a );
  return describeBone( bone );

 } );
 add( 'armature_set_envelope_overlay', 'Show or hide envelope guides on selected bones of an authored armature.', {
  armature: collectionArmature, show: { type: 'boolean' }
 }, [ 'armature', 'show' ], a => {

  setArmatureEnvelopeOverlay( editor, object( a.armature ), a.show );
  return { show: a.show };

 } );
 add( 'bone_set_bend', 'Set Bendy Bone segment count and rest or pose curve controls. Curve offsets use bone-local dimensions and roll uses radians.', {
  uuid: { ...str, description: 'Authored bone UUID.' },
  pose: { type: 'boolean', description: 'Edit additive pose offsets instead of rest settings. Segments belong to the rest bone.' },
  segments: { type: 'integer', minimum: 1, maximum: 32 },
  ...Object.fromEntries( Object.entries( bendFields ).map( ( [ key, field ] ) => [ key, float( field.label ) ] ) )
 }, [ 'uuid' ], ( { uuid, pose, ...patch } ) => {

  const bone = object( uuid );
  setBendyBone( editor, bone, patch, pose );
  return describeBone( bone );

 } );
 add( 'bone_sample_bend', 'Sample world points and tangents along the evaluated Bendy Bone or regular bone.', {
  uuid: { ...str, description: 'Authored bone UUID.' },
  factors: { type: 'array', minItems: 1, maxItems: 100, items: { type: 'number', minimum: 0, maximum: 1 },
   description: 'Normalized positions from head to tail.' }
 }, [ 'uuid', 'factors' ], ( { uuid, factors } ) => {

  const bone = object( uuid );
  if ( ! bone.userData.armatureBone ) throw new Error( 'Choose an authored bone.' );
  return { samples: withArmaturePose( THREE, editor.scene, () =>
   factors.map( factor => ( { factor, ...sampleBendyBone( THREE, bone, factor ) } ) ) ) };

 }, true );
 add( 'bone_set_bend_handle', 'Choose an automatic or custom handle for a Bendy Bone with undo. A custom handle without a bone uses a straight tangent.', {
  uuid: { ...str, description: 'Authored Bendy Bone UUID.' },
  end: { type: 'string', enum: [ 'start', 'end' ] },
  mode: { type: 'string', enum: Object.keys( bendHandleModes ) },
  handle: { ...str, description: 'Another bone in the same armature. Omit to clear the custom bone.' }
 }, [ 'uuid', 'end', 'mode' ], a => {

  const bone = object( a.uuid );
  setBendyBoneHandle( editor, bone, bendHandleKeys[ a.end === 'end' ? 1 : 0 ], a.mode, a.handle && object( a.handle ) );
  return describeBone( bone );

 } );
 add( 'armature_reset_pose', 'Restore the rest transforms on one bone or all bones in an armature. Supports undo.', {
  uuid: { ...str, description: 'Armature or bone UUID.' },
  channels: { type: 'string', enum: [ 'all', 'location', 'rotation', 'scale' ], description: 'Channels to clear. Defaults to all.' }
 }, [ 'uuid' ], a => {

  resetArmaturePose( editor, object( a.uuid ), a.channels );
  return { uuid: a.uuid };

 } );
 add( 'bone_attach', 'Parent a scene object to a bone, or clear its bone parent. Supports meshes, strokes, curves, lights, cameras, and other scene objects.', {
  uuid: { ...str, description: 'Object to attach or detach.' },
  bone: { ...str, description: 'Target bone UUID. Omit to clear the bone parent.' },
  keepWorld: { type: 'boolean', description: 'Preserve the object’s world transform at the time of parenting. Defaults to true.' }
 }, [ 'uuid' ], a => {

  const child = object( a.uuid );
  attachToBone( editor, child, a.bone === undefined ? null : object( a.bone ), a.keepWorld );
  return { uuid: child.uuid, parent: child.parent?.uuid };

 } );
 add( 'bone_attachment_get', 'Find the closest parent bone for an object. Also reports attachments inherited through scene groups.', {
  uuid: { ...str, description: 'Scene object to inspect.' }
 }, [ 'uuid' ], ( { uuid } ) => {

  const attachment = boneAttachment( object( uuid ) );
  return { uuid, bone: attachment?.bone.uuid ?? null, armature: attachment?.rig?.uuid ?? null, direct: attachment?.direct ?? false };

 }, true );
 add( 'armature_bind', 'Bind editable geometry to an armature with automatic or bone envelope weights. Supports meshes, strokes, curves, and points. Omit the armature UUID to clear the binding.', {
  uuid: { ...str, description: 'Geometry object UUID.' },
  armature: { ...str, description: 'Armature object UUID. Omit to clear the binding.' },
  influences: { type: 'integer', minimum: 1, maximum: 4, description: 'Maximum number of bones per vertex. Defaults to four.' },
  mode: { type: 'string', enum: [ 'automatic', 'envelope' ], description: 'Defaults to automatic distance-based weights.' }
 }, [ 'uuid' ], a => {

  const target = object( a.uuid );
  bindArmature( editor, target, a.armature === undefined ? null : object( a.armature ), a.influences, a.mode );
  return { uuid: target.uuid, binding: target.userData.armatureBinding || null };

 } );
 const weightVertices = {
  type: 'array', items: { type: 'integer', minimum: 0 }, minItems: 1, maxItems: 10000,
  description: 'Vertex indices in the object’s current rest geometry.'
 };
 add( 'armature_get_weights', 'Inspect normalized bone influences for rest geometry vertices on a bound mesh, pencil stroke, curve, or point cloud.', {
  uuid: { ...str, description: 'Bound object UUID.' }, vertices: weightVertices
 }, [ 'uuid' ], ( { uuid, vertices } ) => {

  const weights = armatureVertexWeights( THREE, editor.scene, object( uuid ) );
  if ( ! weights ) throw new Error( 'Select geometry bound to an available armature.' );
  const indices = vertices || Array.from( { length: Math.min( 64, weights.position.count ) }, ( _, index ) => index );
  const result = indices.map( index => {

   const sample = weights.at( index );
   if ( ! sample ) throw new Error( 'Vertex index is outside the rest geometry.' );
   const position = new THREE.Vector3().fromBufferAttribute( weights.position, index ).toArray();
   return { index, position, weights: sample };

  } );
  return { uuid, vertexCount: weights.position.count, vertices: result };

 }, true );
 add( 'armature_set_weights', 'Assign a bone’s weight to the selected rest vertices and normalize remaining influences. Supports undo.', {
  uuid: { ...str, description: 'Bound object UUID.' }, bone: { ...str, description: 'Deforming bone UUID.' }, vertices: weightVertices,
  weight: { ...float( 'Desired share for this bone.' ), minimum: 0, maximum: 1 },
  mirror: { type: 'boolean', description: 'Paint the opposite bone on matched vertices across armature-local X.' }
 }, [ 'uuid', 'bone', 'vertices', 'weight' ], ( { uuid, bone, vertices, weight, mirror } ) => {

  const target = object( uuid );
  const samples = weightsForVertexEdits( THREE, editor.scene, target, bone, vertices, weight, mirror === true );
  commitArmatureWeights( editor, target, samples );
  return { uuid, points: Object.keys( samples ).length };

 } );
 add( 'armature_clear_weights', 'Clear painted weights on a bound object and restore its automatic weighting. Supports undo.', {
  uuid: { ...str, description: 'Bound object UUID.' }
 }, [ 'uuid' ], ( { uuid } ) => { commitArmatureWeights( editor, object( uuid ), null ); return { uuid }; } );
 add( 'bone_set_ik', 'Configure inverse kinematics on a bone. The chain follows a scene object or bone and can bend toward a pole. Supports undo.', {
  uuid: { ...str, description: 'Authored end bone UUID.' },
  target: { ...str, description: 'Target object or bone UUID. An empty string removes the constraint.' },
  pole: { ...str, description: 'Optional pole object or bone UUID. An empty string clears the pole.' },
  chainLength: { type: 'integer', minimum: 0, maximum: 64, description: 'Number of bones to solve. Zero includes all available ancestors.' },
  iterations: { type: 'integer', minimum: 1, maximum: 128, description: 'Maximum iterations for longer chains.' },
  influence: { ...float( 'Blend between the authored pose and the solved pose.' ), minimum: 0, maximum: 1 },
  useTail: { type: 'boolean', description: 'Follow the target with the selected bone’s tail. False follows with the head.' }
 }, [ 'uuid' ], ( { uuid, ...settings } ) => ( { uuid, ik: setBoneIK( editor, object( uuid ), settings ) } ) );
 add( 'bone_create_ik_target', 'Create an Empty at a bone’s evaluated tail and bind it as the IK target in one undoable action.', {
  uuid: { ...str, description: 'Authored end bone UUID.' }
 }, [ 'uuid' ], ( { uuid } ) => {

  const target = createBoneIKTarget( editor, object( uuid ) );
  return { bone: uuid, target: target.uuid, position: target.position.toArray() };

 } );
 add( 'bone_set_physics', 'Configure a Rapier capsule on an authored bone. Dynamic bones can drive weighted geometry and attachments in Play Scene. Supports undo.', {
  uuid: { ...str, description: 'Bone UUID.' },
  mode: { type: 'string', enum: [ 'off', 'kinematic', 'dynamic' ], description: 'Kinematic follows pose controls. Dynamic is driven by the physics world.' },
  radius: { ...float( 'Capsule radius in bone space.' ), minimum: .005, maximum: 100 },
  mass: { ...float( 'Body mass in kg.' ), minimum: .01, maximum: 1e4 },
  damping: { ...float( 'Linear and angular damping.' ), minimum: 0, maximum: 100 },
  gravity: { ...float( 'Gravity multiplier.' ), minimum: - 10, maximum: 10 },
  anchored: { type: 'boolean', description: 'Joint a dynamic root to its armature instead of letting it move freely.' },
  joint: { type: 'string', enum: [ 'ball', 'hinge', 'fixed' ], description: 'Joint connecting a dynamic bone to its parent.' },
  axis: { type: 'string', enum: [ 'X', 'Y', 'Z' ], description: 'Hinge axis in the child bone’s local frame.' },
  limits: { type: 'boolean', description: 'Enable hinge limits.' },
  min: { ...float( 'Lower hinge limit in degrees.' ), minimum: - 180, maximum: 180 },
  max: { ...float( 'Upper hinge limit in degrees.' ), minimum: - 180, maximum: 180 }
 }, [ 'uuid', 'mode' ], ( { uuid, ...settings } ) => ( { uuid, physics: setBonePhysics( editor, object( uuid ), settings ) } ) );
 add( 'armature_set_collider', 'Use a mesh’s local bounding box to collide with Rapier-driven bones during Play Scene. Supports undo.', {
  uuid: { ...str, description: 'Collider mesh UUID.' },
  mode: { type: 'string', enum: [ 'off', 'fixed', 'kinematic' ], description: 'Fixed stays at its start transform. Kinematic follows timeline, node, or script movement.' }
 }, [ 'uuid', 'mode' ], ( { uuid, mode } ) => ( { uuid, collider: setRigCollider( editor, object( uuid ), mode ) } ) );
 add('state','Inspect the scene hierarchy, selection, camera, renderer, keymap and editor state.',{},[],()=>{const objects=[];editor.scene.traverse(o=>objects.push(describe(o)));return {objects,selection:editor.selector.selection.map(o=>o.uuid),editorCamera:describe(editor.camera),viewportCamera:editor.viewportCamera.uuid,shading:editor.viewportShading,renderer:editor.config.getKey('project/renderer/type'),projectTitle:editor.config.getKey('project/title'),keymap:editor.keymap.preset,errors:consoleEntries('errors').slice(-20)};},true);
 add('object_get','Inspect a scene object by UUID.',{uuid:str},['uuid'],a=>describe(object(a.uuid)),true);
 add('object_create','Create an ordinary three.js primitive, group, camera or light as an undoable editor action.',{type:{type:'string',enum:['box','sphere','plane','cylinder','cone','group','perspectiveCamera','orthographicCamera','ambientLight','directionalLight','pointLight']},name:str,position:vec},['type'],a=>{const constructors={box:()=>new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial()),sphere:()=>new THREE.Mesh(new THREE.SphereGeometry(.5,32,16),new THREE.MeshStandardMaterial()),plane:()=>new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshStandardMaterial()),cylinder:()=>new THREE.Mesh(new THREE.CylinderGeometry(.5,.5,1,32),new THREE.MeshStandardMaterial()),cone:()=>new THREE.Mesh(new THREE.ConeGeometry(.5,1,32),new THREE.MeshStandardMaterial()),group:()=>new THREE.Group(),perspectiveCamera:()=>new THREE.PerspectiveCamera(50,1,.1,2000),orthographicCamera:()=>new THREE.OrthographicCamera(-5,5,5,-5,.1,2000),ambientLight:()=>new THREE.AmbientLight(0xffffff,1),directionalLight:()=>new THREE.DirectionalLight(0xffffff,1),pointLight:()=>new THREE.PointLight(0xffffff,1)};if(!constructors[a.type])throw new Error('Unknown object type');const o=constructors[a.type]();o.name=a.name||a.type;if(a.position)o.position.fromArray(vector(a.position));editor.execute(new AddObjectCommand(editor,o));return describe(o);});
 add('object_update','Set an object name, visibility, position, rotation in radians, or scale with undo.',{uuid:str,name:str,visible:{type:'boolean'},position:vec,rotation:vec,scale:vec},['uuid'],a=>{const o=object(a.uuid),commands=[];if(a.position)commands.push(new SetPositionCommand(editor,o,new THREE.Vector3().fromArray(vector(a.position))));if(a.rotation)commands.push(new SetRotationCommand(editor,o,new THREE.Euler(...vector(a.rotation))));if(a.scale)commands.push(new SetScaleCommand(editor,o,new THREE.Vector3().fromArray(vector(a.scale))));for(const k of ['name','visible'])if(a[k]!==undefined){if(typeof a[k]!== (k==='visible'?'boolean':'string'))throw new Error('Invalid '+k);commands.push(new SetValueCommand(editor,o,k,a[k]));}if(commands.length)editor.execute(commands.length===1?commands[0]:new MultiCmdsCommand(editor,commands));return describe(o);});
 add( 'object_apply_transforms', 'Apply local transforms to objects or armatures in Object Mode. Keeps supported rigged geometry and attachments in place. Supports undo.', {
  objects: { type: 'array', minItems: 1, uniqueItems: true, items: str, description: 'Scene object UUIDs.' },
  mode: { type: 'string', enum: applyTransformOptions.map( ( [ mode ] ) => mode ) }
 }, [ 'objects', 'mode' ], a => {

  const selection = a.objects.map( object );
  if ( ! canApplyObjectTransforms( editor, selection ) ) throw new Error( 'Choose editable objects or armatures in Object Mode.' );
  return { applied: applyObjectTransforms( editor, a.mode, selection ), objects: a.objects };

 } );
 add('object_remove','Remove a scene object with undo.',{uuid:str},['uuid'],a=>{const o=object(a.uuid);if(!o.parent||o===editor.scene||o===editor.camera)throw new Error('Cannot remove the scene or editor camera');editor.execute(new RemoveObjectCommand(editor,o));return {removed:a.uuid};});
 add('select','Select an object by UUID, or clear selection.',{uuid:str},[],a=>{if(a.uuid)editor.select(object(a.uuid));else editor.deselect();return {selected:editor.selected?.uuid||null};});
 add('material_update','Update a mesh material color (hex), opacity, and transparency with undo.',{uuid:str,color:str,opacity:{type:'number',minimum:0,maximum:1},transparent:{type:'boolean'}},['uuid'],a=>{const o=object(a.uuid),m=o.material;if(!m||Array.isArray(m))throw new Error('Expected an object with one material');const cmds=[];if(a.color!==undefined){if(!/^#[0-9a-f]{6}$/i.test(a.color)||!m.color)throw new Error('Expected a material color in #rrggbb format');cmds.push(new SetMaterialColorCommand(editor,o,'color',parseInt(a.color.slice(1),16),0));}if(a.opacity!==undefined){if(!Number.isFinite(a.opacity)||a.opacity<0||a.opacity>1)throw new Error('Opacity must be 0–1');cmds.push(new SetMaterialValueCommand(editor,o,'opacity',a.opacity,0));}if(a.transparent!==undefined){if(typeof a.transparent!=='boolean')throw new Error('transparent must be boolean');cmds.push(new SetMaterialValueCommand(editor,o,'transparent',a.transparent,0));}if(cmds.length)editor.execute(cmds.length===1?cmds[0]:new MultiCmdsCommand(editor,cmds));return describe(o);});
 add('camera','Choose the active viewport camera and/or shading.',{uuid:str,shading:{type:'string',enum:['solid','materials','preview','wireframe','normals','realistic']}},[],a=>{if(a.uuid){const c=object(a.uuid);if(!c.isCamera)throw new Error('Object is not a camera');editor.setViewportCamera(c.uuid);}if(a.shading){if(!['solid','materials','preview','wireframe','normals','realistic'].includes(a.shading))throw new Error('Invalid shading');editor.setViewportShading(a.shading);}return {viewportCamera:editor.viewportCamera.uuid,shading:editor.viewportShading};});
 add('scene_settings','Set a solid or default background, default/none environment, and linear/exponential/none fog.',{background:{type:'string',enum:['default','color']},backgroundColor:str,environment:{type:'string',enum:['default','none']},fog:{type:'string',enum:['none','linear','exponential']},fogColor:str,near:{type:'number'},far:{type:'number'},density:{type:'number'}},[],a=>{const hex=(value,fallback)=>{if(value===undefined)return fallback;if(!/^#[0-9a-f]{6}$/i.test(value))throw new Error('Colors must be #rrggbb');return parseInt(value.slice(1),16);};const bg=hex(a.backgroundColor,0x000000),fogColor=hex(a.fogColor,0xaaaaaa);if(a.background)editor.signals.sceneBackgroundChanged.dispatch(a.background==='color'?'Color':'Default',bg,null,null,THREE.NoColorSpace,0,1,0);if(a.environment)editor.signals.sceneEnvironmentChanged.dispatch(a.environment==='default'?'Default':'None');if(a.fog)editor.signals.sceneFogChanged.dispatch({none:'None',linear:'Fog',exponential:'FogExp2'}[a.fog],fogColor,a.near??1,a.far??100,a.density??0.01);editor.signals.sceneGraphChanged.dispatch();return {background:editor.backgroundType,environment:editor.environmentType,fog:editor.scene.fog?.type||null};});
 add('commands','List all editor and menu commands and their current bindings.',{},[],()=>editor.keymap.actions.map(a=>({id:a.id,label:a.label,category:a.category,binding:editor.keymap.combo(a.id)})),true);
 add('command','Run a listed editor/menu command by its ID.',{id:str},['id'],a=>{const action=editor.keymap.actions.find(x=>x.id===a.id);if(!action)throw new Error('Unknown command');action.run();return {executed:a.id};});
 add('code_get','Get the current generated or edited scene JavaScript.',{},[],async()=>({code:(await editor.codePanel.getPublishInputs()).code}),true);
 add('code_apply','Apply scene JavaScript in the editor code format, executing its marked Scene contents section. This replaces scene objects.',{code:str},['code'],async a=>{if(typeof a.code!=='string')throw new Error('code must be a string');const result=await editor.codePanel.applySceneSource(a.code);if(!result.ok)throw new Error(result.error);return result;});
 add('history','Undo or redo the most recent editor action.',{direction:{type:'string',enum:['undo','redo']}},['direction'],a=>{if(!['undo','redo'].includes(a.direction))throw new Error('Invalid direction');editor[a.direction]();return {direction:a.direction};});
 add('script_list','List scripts attached to an object.',{uuid:str},['uuid'],a=>{object(a.uuid);return (editor.scripts[a.uuid]||[]).map((s,index)=>({index,name:s.name,source:s.source,enabled:s.enabled!==false,generated:!!s.generated}));},true);
 add('script_set','Add or update an object script. Scripts run in the playable scene.',{uuid:str,index:{type:'integer',minimum:0},name:str,source:str,enabled:{type:'boolean'}},['uuid'],a=>{const o=object(a.uuid),list=editor.scripts[o.uuid]||[];if(a.index===undefined){if(typeof a.source!=='string')throw new Error('source is required for a new script');const script={name:a.name||'Script',source:a.source,enabled:a.enabled!==false};editor.execute(new AddScriptCommand(editor,o,script));return {index:(editor.scripts[o.uuid]||[]).indexOf(script),...script};}const script=list[a.index];if(!script||script.generated)throw new Error('Script not found or is generated scene code');const cmds=[];for(const key of ['name','source','enabled'])if(a[key]!==undefined)cmds.push(new SetScriptValueCommand(editor,o,script,key,a[key]));if(cmds.length)editor.execute(cmds.length===1?cmds[0]:new MultiCmdsCommand(editor,cmds));return {index:a.index,...script};});
 add('asset_store','Store a named base64 asset for scene code and exports. Paths are relative to assets/.',{path:str,base64:str,mime:str},['path','base64'],a=>{if(typeof a.path!=='string'||!a.path||a.path.startsWith('/')||a.path.split('/').includes('..'))throw new Error('Invalid relative asset path');const bytes=Uint8Array.from(atob(a.base64),c=>c.charCodeAt(0));const file=new File([bytes],a.path,{type:a.mime||'application/octet-stream'});editor.sourceFiles ||= new Map();editor.sourceFiles.set(a.path,{file,batch:[a.path]});return {path:'assets/'+a.path,bytes:file.size};});
 add('asset_list','List source assets retained for scene code and exports.',{},[],()=>[...(editor.sourceFiles||[])].map(([path,entry])=>({path:'assets/'+path,bytes:entry.file.size,type:entry.file.type})),true);
 add('asset_import_gltf','Import a stored GLB or glTF model and its already stored companion files.',{path:str},['path'],async a=>{const path=a.path.replace(/^assets\//,'');const entry=editor.sourceFiles?.get(path);if(!entry||! /\.(glb|gltf)$/i.test(path))throw new Error('Store a .glb or .gltf asset first');const urls=new Map();const manager=new THREE.LoadingManager();manager.setURLModifier(url=>{const key=decodeURIComponent(url.replace(/^assets\//,''));const item=editor.sourceFiles.get(key);if(!item)return url;if(!urls.has(key))urls.set(key,URL.createObjectURL(item.file));return urls.get(key);});try{const loader=new GLTFLoader(manager);const bytes=await entry.file.arrayBuffer();const base='assets/'+(path.includes('/')?path.slice(0,path.lastIndexOf('/')+1):'');const gltf=await loader.parseAsync(bytes,base);const o=gltf.scene;o.name=path.split('/').pop();o.userData.sourceFile=o.name;o.userData.sourceAssetPath='assets/'+path;o.animations=gltf.animations;const batch=[...editor.sourceFiles.keys()].filter(key=>key===path||key.startsWith(path.includes('/')?path.slice(0,path.lastIndexOf('/')+1):'') );for(const key of batch){const item=editor.sourceFiles.get(key);item.batch=batch;}editor.execute(new AddObjectCommand(editor,o));return describe(o);}finally{for(const url of urls.values())URL.revokeObjectURL(url);}});
 add('project_get','Return the complete serializable editor project (scene, cameras, scripts, settings and history).',{},[],()=>editor.toJSON(),true);
 add('project_load','Load a complete editor project JSON, replacing the current project.',{project:{type:'object'}},['project'],async a=>{if(!a.project?.scene||!a.project?.camera)throw new Error('Expected an editor project with scene and camera');editor.clear();await editor.fromJSON(a.project);return {loaded:true};});
 add('ui_list','List interactive editor controls with stable references for ui_action. Set includeHidden to inspect controls in closed panels.',{includeHidden:{type:'boolean'}},[],a=>[...document.querySelectorAll('button,input,select,textarea,[role="button"],details > summary')].filter(el=>a.includeHidden||el.getClientRects().length).map(el=>{let id=refs.get(el);if(!id){id='ui'+(++nextRef);refs.set(el,id);elements.set(id,el);}return {ref:id,tag:el.tagName.toLowerCase(),type:el.type||null,label:el.getAttribute('aria-label')||el.title||el.placeholder||el.closest('.Row')?.querySelector('.Label')?.textContent.trim()||el.textContent.trim().slice(0,100),value:el.type==='checkbox'?el.checked:el.value,options:el.tagName==='SELECT'?[...el.options].map(o=>({value:o.value,label:o.textContent,disabled:o.disabled})):undefined,disabled:!!el.disabled,visible:!!el.getClientRects().length};}),true);
 add('ui_action','Click a listed UI control or set its value. Use the ref returned by ui_list.',{ref:str,action:{type:'string',enum:['click','set']},value:{}},['ref','action'],a=>{const el=elements.get(a.ref);if(!el?.isConnected)throw new Error('Control is stale; call ui_list again');if(el.disabled)throw new Error('Control is disabled');if(a.action==='click')el.click();else if(a.action==='set'){if(el.type==='checkbox')el.checked=!!a.value;else if('value' in el)el.value=String(a.value);else throw new Error('Control has no value');el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));}else throw new Error('Invalid action');return {ref:a.ref,value:el.type==='checkbox'?el.checked:el.value};});
 add('render','Render the current viewport and return a PNG data URL with dimensions.',{},[],()=>{const canvas=editor.renderer?.domElement;if(!canvas)throw new Error('Viewport renderer not ready');editor.signals.cameraChanged.dispatch(editor.viewportCamera);return {dataUrl:canvas.toDataURL('image/png'),width:canvas.width,height:canvas.height};},true);
 add('export','Package a source ZIP, playable ZIP, playable HTML, or editable HTML. Returns base64 data, MIME type, and byte size.',{format:{type:'string',enum:['sourceZip','playableZip','playableHtml','editableHtml']}},['format'],async a=>{let value,mime;if(editor.portable&&a.format!=='editableHtml')throw new Error('This editable HTML can only re-save editable HTML; use the hosted editor to build other export formats');if(a.format==='sourceZip'){const {code,blobs}=await editor.codePanel.getPublishInputs();value=await exportThreeArchive(code,blobs);mime='application/zip';}else if(a.format==='playableZip'){value=(await exportPlayableScene(editor)).zip;mime='application/zip';}else if(a.format==='playableHtml'){value=await exportPlayableHtml(editor);mime='text/html';}else if(a.format==='editableHtml'){value=editor.portable?await editor.portable.save(editor):await exportEditorHtml(editor);mime='text/html';}else throw new Error('Unknown export format');const blob=value instanceof Blob?value:new Blob([value],{type:mime});const dataUrl=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(blob);});return {mime,bytes:blob.size,base64:dataUrl.split(',')[1]};});
 function validate(value,schema,path){
  if(schema.type==='object'){if(!value||typeof value!=='object'||Array.isArray(value))throw new Error(path+' must be an object');for(const key of schema.required||[])if(!(key in value))throw new Error('Missing required argument: '+key);if(schema.additionalProperties===false)for(const key of Object.keys(value))if(!Object.hasOwn(schema.properties,key))throw new Error('Unknown argument: '+key);for(const [key,child] of Object.entries(schema.properties||{}))if(key in value)validate(value[key],child,path+'.'+key);}
  else if(schema.type==='array'){if(!Array.isArray(value))throw new Error(path+' must be an array');if(schema.minItems!==undefined&&value.length<schema.minItems||schema.maxItems!==undefined&&value.length>schema.maxItems)throw new Error(path+' has invalid length');if(schema.items)value.forEach((item,i)=>validate(item,schema.items,path+'['+i+']'));}
  else if(schema.type==='string'&&typeof value!=='string'||schema.type==='boolean'&&typeof value!=='boolean'||schema.type==='number'&&(typeof value!=='number'||!Number.isFinite(value))||schema.type==='integer'&&!Number.isInteger(value))throw new Error(path+' has an invalid type');
  if(schema.enum&&!schema.enum.includes(value))throw new Error(path+' has an invalid value');if(schema.minimum!==undefined&&value<schema.minimum||schema.maximum!==undefined&&value>schema.maximum)throw new Error(path+' is out of range');
 }
 add( 'addon_list', 'List installed add-ons with their scope (project or browser), status, options and whether they have editor and runtime parts.', {}, [], () => editor.addons.list(), true );
 add( 'addon_install', 'Install an add-on module from JavaScript source or a URL. Project add-ons are saved with the project and run in Play mode and published pages; browser add-ons are editor tools for every project. Replaces an add-on with the same id.', {
  source: { type: 'string', description: 'ES module source. Its default export has id, name, version, and editor() and/or runtime().' },
  url: { type: 'string', description: 'Module URL, fetched once and watched on request.' },
  scope: { type: 'string', enum: [ 'project', 'browser' ] },
  enabled: { type: 'boolean' },
  options: { type: 'object' }
 }, [], a => {
  if ( ( a.source === undefined ) === ( a.url === undefined ) ) throw new Error( 'Give exactly one of source or url' );
  return editor.addons.install( a );
 } );
 add( 'addon_update', 'Turn an add-on on or off, change its options, move it between project and browser scope, reload it from its URL or file, or watch that file for changes.', {
  id: str, enabled: { type: 'boolean' }, options: { type: 'object' }, scope: { type: 'string', enum: [ 'project', 'browser' ] },
  reload: { type: 'boolean' }, watch: { type: 'boolean' }, allow: { type: 'boolean', description: 'Run a project add-on that is waiting for permission.' }
 }, [ 'id' ], async ( { id, reload, watch, allow, ...changes } ) => {
  let result = Object.keys( changes ).length ? await editor.addons.update( id, changes ) : editor.addons.describe( editor.addons.get( id ) );
  if ( allow ) result = await editor.addons.allow( id );
  if ( reload ) result = await editor.addons.reload( id );
  if ( watch !== undefined ) result = editor.addons.watch( id, watch );
  return result;
 } );
 add( 'addon_remove', 'Remove an add-on and everything it added to the editor.', { id: str }, [ 'id' ], ( { id } ) => editor.addons.remove( id ) );
 add( 'addon_source', 'Read the source of an installed add-on.', { id: str }, [ 'id' ], ( { id } ) => ( { id, source: editor.addons.get( id ).entry.source ?? '' } ), true );
 add( 'presentation_get', 'Read how published pages present the project: page, app, installation or experience, and its overrides.', {}, [],
  () => editor.config.getKey( 'project/presentation' ) || { mode: 'page' }, true );
 add( 'presentation_set', 'Set how published pages present the project. mode is page, app (installable), installation (fullscreen, hidden cursor, wake lock, reload on error) or experience (click to start). Other fields override the mode defaults.', {
  mode: { type: 'string', enum: [ 'page', 'app', 'installation', 'experience' ] },
  startOverlay: { type: 'boolean' }, startLabel: str, fullscreen: { type: 'boolean' }, fullscreenKey: { type: 'boolean' },
  hideCursor: { type: 'number', minimum: 0, description: 'Seconds before the cursor hides; 0 never.' },
  wakeLock: { type: 'boolean' }, idleRestart: { type: 'number', minimum: 0, description: 'Seconds without input before restarting; 0 never.' },
  reloadEvery: { type: 'number', minimum: 0, description: 'Minutes between page reloads; 0 never.' },
  reloadOnError: { type: 'boolean' }, contextMenu: { type: 'boolean' }
 }, [ 'mode' ], a => { editor.config.setKey( 'project/presentation', a ); return a; } );
 add( 'project_folder', 'Report the open project folder, or save the project to it (app.json, addons/, assets/, index.html). Opening a folder needs a user gesture in the editor.', {
  save: { type: 'boolean' }
 }, [], async ( { save } ) => {
  const folder = editor.projectFolder;
  if ( save ) return folder.save();
  return { supported: folder.supported, open: !! folder.handle, name: folder.name };
 } );
 async function call(name,args={}){await editor.startupReady;const tool=tools.find(t=>t.name===name);if(!tool)throw new Error('Unknown tool: '+name);validate(args,tool.inputSchema,'arguments');return await tool.run(args);}
 const describeTool=({name,description,inputSchema,readOnly})=>({name,description,inputSchema,readOnly});
 const api={list:()=>tools.map(describeTool),call,webmcp:{status:'initializing',error:'',count:0}};
 const modelContext=()=>document.modelContext||navigator.modelContext;
 const registrations=new Map(); // tool name -> AbortController
 async function registerTool(t){
  const mc=modelContext();if(!mc?.registerTool||api.webmcp.status==='unsupported')return;
  const controller=new AbortController();registrations.set(t.name,controller);
  await mc.registerTool({name:t.name,description:t.description,inputSchema:t.inputSchema,annotations:{readOnlyHint:t.readOnly},execute:async args=>{try{const result=await call(t.name,args||{});if(t.name==='threeditor_render'){const data=result.dataUrl.split(',')[1];return {content:[{type:'image',data,mimeType:'image/png'},{type:'text',text:JSON.stringify({width:result.width,height:result.height})}]};}return {content:[{type:'text',text:JSON.stringify(result??null)}]};}catch(e){return {isError:true,content:[{type:'text',text:e.message}]};}}},{signal:controller.signal});
  api.webmcp.count=registrations.size;
 }
 function unregisterTool(name){
  const controller=registrations.get(name);if(!controller)return;
  registrations.delete(name);controller.abort();
  try{modelContext()?.unregisterTool?.(name);}catch{}
  api.webmcp.count=registrations.size;
 }
 async function register(){if(!modelContext()?.registerTool){api.webmcp.status='unsupported';return;}try{for(const t of tools)await registerTool(t);api.webmcp.status='registered';}catch(e){for(const name of [...registrations.keys()])unregisterTool(name);api.webmcp.status='error';api.webmcp.error=e.message;}}
 // Add-ons add tools at any time. Returns a function that removes the tool.
 api.addTool=({name,description='',inputSchema={type:'object',properties:{}},run,readOnly=false})=>{
  if(!/^[a-zA-Z0-9_-]{1,64}$/.test(name))throw new Error('Tool names use letters, digits, _ and -, up to 64 characters');
  if(typeof run!=='function')throw new Error('A tool needs run( args )');
  if(tools.some(t=>t.name===name))throw new Error('A tool named '+name+' already exists');
  const tool={name,description,inputSchema:{type:'object',properties:{},...inputSchema},run,readOnly};tools.push(tool);
  if(api.webmcp.status==='registered')registerTool(tool).catch(e=>console.warn('WebMCP:',e));
  return ()=>{const at=tools.indexOf(tool);if(at!==-1)tools.splice(at,1);unregisterTool(name);};
 };
 api.addons=editor.addons;
 api.ready=Promise.all([register(),editor.startupReady]);return api;
}
export { AgentAPI };
