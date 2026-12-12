// threeditor engine: run, record and play back interactive three.js scenes.
// See ENGINE.md for the API, the project format and the script contract.

// Core
export { Engine } from './core/Engine.js';
export { ScriptHost, SCRIPT_EVENTS } from './core/ScriptHost.js';
export { Recorder, TakePlayback, takeToClip, addClip, reduceKeys } from './core/Recorder.js';
export { parseProject, loadProject } from './core/Project.js';
export { loadRuntimePlugins, importPlugin, pluginEntry, pluginDefinition, defaultOptions, PLUGIN_API_VERSION } from './core/Plugins.js';

// Owned playback of editor exports
export { Player } from './player/Player.js';
export { playApp } from './player/bootstrap.js';
export { applyPresentation, presentationSettings, PRESENTATION_MODES } from './player/Presentation.js';

// Timeline
export { TimelineRuntime } from './animation/TimelineRuntime.js';
export { timelineData, timelineEnd, valueAt, putKey, targetId } from './animation/TimelineData.js';
export { timelineBinding, availableTargets, registerUserDataTargets, readUserData, writeUserData } from './animation/TimelineBindings.js';

// Camera, streams and input
export { createCameraController } from './camera/CameraController.js';
export { StreamRouter } from './streams/StreamRouter.js';
export { MediaStreams } from './streams/MediaStreams.js';

// Scripts
export { scriptParams } from './scripting/ScriptParams.js';
