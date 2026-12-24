// threeditor engine: run, record and play back interactive three.js scenes.
// See ENGINE.md for the API, the project format and the script contract.

// Core
export { Engine } from './core/Engine.js';
export { ScriptHost, SCRIPT_EVENTS } from './core/ScriptHost.js';
export { Recorder, TakePlayback, takeToClip, addClip, reduceKeys } from './core/Recorder.js';
export { parseProject, loadProject } from './core/Project.js';
export { loadRuntimeAddons, importAddon, addonEntry, addonDefinition, defaultOptions, currentAddonURL, ADDON_API_VERSION } from './core/Addons.js';
// The names before add-ons, for pages written against them.
export { loadRuntimeAddons as loadRuntimePlugins, importAddon as importPlugin, addonEntry as pluginEntry, addonDefinition as pluginDefinition, ADDON_API_VERSION as PLUGIN_API_VERSION } from './core/Addons.js';

// Owned playback of editor exports
export { Player } from './player/Player.js';
export { playApp } from './player/bootstrap.js';
export { applyPresentation, presentationSettings, PRESENTATION_MODES } from './player/Presentation.js';

// Timeline
export { TimelineRuntime } from './animation/TimelineRuntime.js';
export { timelineData, timelineEnd, valueAt, putKey, targetId, clipTracks, clipSourceTime, clipSceneTime, clipSceneTimes } from './animation/TimelineData.js';
export { activeStrips } from './animation/TimelineStrips.js';
export { copyKeys, deleteKeys, findKeys, moveKeys, pasteKeys, setKeyStyle } from './animation/TimelineKeys.js';
export { smoothKeys, relaxKeys, simplifyKeys } from './animation/KeyRefine.js';
export { loopStrips } from './animation/KeyLoop.js';
export { chainStrips } from './animation/StripChain.js';
export { plantFeet, plantStrips } from './animation/PlantFeet.js';
export { MotionTrace } from './animation/MotionTrace.js';
export { setModifiers, trackValue } from './animation/TimelineCurves.js';
export { bakeAnimation, bakeStrip } from './animation/KeyBake.js';
export { addStrip, editStrip, editTrack, makeAction, unlinkAction, duplicateLinked } from './animation/TimelineEdit.js';
export { timelineBinding, availableTargets, registerUserDataTargets, readUserData, writeUserData } from './animation/TimelineBindings.js';

// Rigs and captured motion
export { armatureBones, armatureOf, findBone, isArmature } from './rigging/Armature.js';
export { MotionSampler } from './rigging/MotionSampler.js';
export { armatureFromBVH, armatureFromSkeleton } from './rigging/SkeletonImport.js';
export { humanoidParts, pairHumanoids } from './rigging/Humanoid.js';
export { correctMotion, motionStripAt, recordMotion } from './rigging/MotionLayers.js';
export { retargetMotion } from './rigging/Retarget.js';
export { BodyPoser, pinnableBones } from './rigging/BodyPoser.js';

// Camera, streams and input
export { createCameraController } from './camera/CameraController.js';
export { StreamRouter } from './streams/StreamRouter.js';
export { MediaStreams } from './streams/MediaStreams.js';

// Capture from a phone or webcam
export { CaptureSession } from './capture/CaptureSession.js';
export { BodyCapture } from './capture/BodyCapture.js';
export { MotionSensors } from './streams/MotionSensors.js';
export { CameraCapture } from './capture/CameraCapture.js';
export { FaceCapture } from './capture/FaceCapture.js';
export { FigureCapture } from './capture/FigureCapture.js';

// Scripts
export { scriptControls, scriptParams } from './scripting/ScriptParams.js';
export { bringsTransport, hasMusic, mountControls } from './player/Controls.js';
