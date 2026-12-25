# threeditor engine

The engine runs, records, and plays back interactive three.js scenes. It is the runtime behind threeditor's Play mode and published pages, and it works in any three.js app without the editor.

This file is the whole contract for host projects. You don't need to read the editor's source to use the engine.

**Contents:** [Set up](#set-up) · [Choose a mode](#choose-a-mode) · [Engine](#engine) · [Scripts](#scripts) · [Add-ons](#add-ons) · [Recording and playback](#recording-and-playback) · [Player](#player) · [Presentation](#presentation) · [Projects and the timeline](#projects-and-the-timeline) · [Captured motion](#captured-motion) · [Rules for engine code](#rules-for-engine-code)

## Set up

The engine is a folder of ES modules with no build step. Use it in one of two ways:

- Add threeditor as a git submodule and import `threeditor/engine/index.js`.
- Import it from the hosted copy at `https://languel.github.io/threeditor/engine/index.js`.

Your page supplies three.js through an import map. The engine targets r187.

```html
<script type="importmap">
{ "imports": {
	"three": "./threeditor/build/three.module.js",
	"three/webgpu": "./threeditor/build/three.webgpu.js",
	"three/tsl": "./threeditor/build/three.tsl.js",
	"three/addons/": "./threeditor/examples/jsm/",
	"gaussian-splat-lite": "./threeditor/engine/vendor/gaussian-splat-lite/gaussian-splat-lite.module.js"
} }
</script>
```

You can point the map at your own three.js r187 instead, as long as the page loads only one copy. `three/webgpu`, `three/tsl`, and `gaussian-splat-lite` load only when a scene uses the WebGPU renderer or Gaussian splats.

In Node, run `node --import ./tools/node/import-map.mjs` to resolve the same names. Everything except rendering and DOM input runs headless.

## Choose a mode

| Mode | Use it when | You own |
| --- | --- | --- |
| `playApp( json )` | You publish an editor project as a page. | Nothing. |
| `Player` | You place an editor project in part of a page and control playback. | The container and its size. |
| `Engine` | You already have a three.js app and want scripts, a timeline, recording, or streams. | The renderer, camera, scene, and loop. |

The [embed demo](../demos/engine-embed/) shows `Engine` inside a host app. It loads an editor project into the host's scene, attaches a host script, and records camera moves into timeline clips. [Draw in the air](../demos/air-draw/README.md) is a tutorial that uses `MediaStreams` for webcam or video input with MediaPipe hand and pose tracking, and attaches a drawing script with `engine.addScript`. The [Fox demo](../demos/fox-follow/) uses `Player`.

## Engine

```js
import * as THREE from 'three';
import { Engine, loadProject } from './threeditor/engine/index.js';

const project = await loadProject( './scene.json' ); // an editor export, optional
world.add( project.scene );

const engine = new Engine( { scene: project.scene, camera, renderer } );
await engine.load( { scripts: project.scripts, addons: project.addons } );
engine.start();

const clock = new THREE.Clock();
renderer.setAnimationLoop( () => {

	engine.update( clock.getDelta() );
	engine.render( () => renderer.render( world, camera ) );

} );
```

`engine.scene` can be your whole scene or a subtree. Timeline clips, logic graphs, and rigs are read from that subtree only.

### Constructor options

| Option | Default | Meaning |
| --- | --- | --- |
| `scene` | a new `THREE.Scene` | The root the engine runs. Its `userData.timeline` holds the timeline. |
| `camera` | `null` | Passed to scripts. Used by camera controllers and pointer rays. |
| `renderer` | `null` | Used by shader graphs and passed to scripts. Never created by the engine. |
| `domElement` | `renderer.domElement` | Pointer events are measured against this element. |
| `streams` | a new `StreamRouter` | The event and value bus. Share one across engines to connect them. |
| `input` | `true` | Listens to keyboard and pointer events on the document while playing. |
| `inputScope` | `null` | When set, pointer events outside this element are ignored. |
| `player` | the engine | The object scripts receive as `player`. |
| `importModule`, `prepareScript` | — | Hooks for published pages that bundle script imports. |

### Lifecycle

| Call | Effect |
| --- | --- |
| `await load( { scene?, camera?, scripts?, physics?, addons?, resolveAddon? } )` | Prepares rig physics, compiles scripts, runs each script's `init`, then starts the runtime part of each add-on. A new `load` or `dispose` stops the previous add-ons. |
| `start()` | Binds input, runs `start`, starts logic graphs and systems. Resets `time` to 0. |
| `update( delta )` | Advances `time` by `delta` seconds. Runs the timeline, physics, simulation, `update` scripts, logic, streams, the camera controller, and systems, in that order. |
| `seek( time )` | Evaluates the scene at an absolute time. Use it for scrubbing or offline renders. |
| `render( draw? )` | Calls `draw` with rig deformation, shader graphs, and disabled objects applied. Wrap every draw call, including effect composers, in it. |
| `stop()` | Runs `stop` on scripts and systems, restores values the timeline changed, and resets the simulation. |
| `dispose()` | Stops and releases everything the engine created. |

Read `engine.time` (seconds since `start`), `engine.playing`, and `engine.duration`, which is the end of the last timeline clip.

### Extend it

- `engine.addScript( object, script )` attaches a script to any object, including objects outside `engine.scene`. Pass `{ source }` in the script format below, or plain handlers such as `{ update( event ) {} }`. It returns a function that detaches the script.
- `engine.on( name, handler )` listens to a script event, such as `'update'` or `'keydown'`, without an object. Listeners stay registered across `load()` calls.
- `engine.use( system )` adds a system. A system is an object with any of `start( engine )`, `update( engine, time, delta )`, `seek( engine, time )`, `stop( engine )`, and `dispose( engine )`. Systems run after scripts. `use()` returns a function that removes the system.
- `engine.setCameraController( engine.camera, { mode, target, follow } )` attaches a camera controller. The modes are `orbit`, `fly`, `firstPerson`, and `thirdPerson`. To drive a camera from your own loop, call `createCameraController( camera, element, options )` and its `update( delta )` yourself.
- `engine.streams` is a `StreamRouter`. `publish( topic, value )` sets a value, `subscribe( topic, fn )` listens for one, `emit( name, detail )` sends an event, and `on( name, fn )` listens for events (`'*'` for all). Input arrives as the topics `input.key.<code>` and `input.pointer` and as the `keydown`, `pointerdown`, and other events. Logic graphs read and write the same bus.
- `new MediaStreams( engine.streams )` feeds a webcam or video file onto the bus. Call `await media.start( video, { camera: true } )` or `{ file }` (`facingMode: 'user' | 'environment'` picks a phone's front or back camera), then `await media.track( 'hand' | 'pose' | 'face' | 'holistic' )`, and `media.tick( performance.now() )` every frame. It publishes `video.frame` and MediaPipe results such as `vision.hand.landmarks`, `vision.pose.landmarks`, and per-point `vision.pose.16.x`. Use a new `<video>` element for each file.

## Scripts

A script is JavaScript attached to an object. The engine runs its body once, with `this` bound to the object, and keeps the handlers it defines.

```js
// @param speed = 1 (0..5)
function start() { this.userData.turns = 0; }
function update( event ) { this.rotation.y += params.speed * event.delta / 1000; }
function stop() { this.rotation.y = 0; }
```

Scripts receive these names:

| Name | Value |
| --- | --- |
| `this` | The object the script belongs to. |
| `THREE` | The three.js module. No global is required. |
| `scene`, `camera`, `renderer` | The engine's scene, camera, and renderer. |
| `player` | The host: `streams`, `getScene()`, `getCamera()`, `getRenderer()`, and `setCameraController( object, options )`. Editor-only hooks such as `requestRender` may be missing. Call them with `?.()`. |
| `params` | Values of the script's `@param` comments, when it declares any. |

Handlers are `init`, `start`, `update`, `stop`, `keydown`, `keyup`, `pointerdown`, `pointerup`, and `pointermove`. `update` receives `{ time, delta }` in milliseconds. A script can also define `setParameters( next )` to respond when parameters change.

Comments declare controls: `// @param speed = 1 (0..5)`, or `let speed = 1; /* 0..5 */`, `/* toggle */`, `/* color */` and `/* a|b */` beside a top-level value, and `// @button name` for a function. `// @section`, `// @separator`, `// @note`, `// @watch` and `// @graph` arrange the stack and show variables. `scriptControls( source )` lists the controls, and its `layout` has everything in source order. `engine.setScriptParameters( uuid, index, values )` changes them while a script runs, `engine.getScriptParameter( uuid, index, name )` reads one, and `engine.runScriptAction( uuid, index, name )` presses a button. `engine.readScriptWatch( uuid, index, name )` reads a watched variable.

`playApp` shows the starred ones (`favoriteParams`), and all those of a script with a `// @panel` line, in a stack over the canvas. Pass `onControl( { uuid, index, name, value } )` to hear what a viewer changes, or `controls: false` for a page without any controls. Set `player.drawOver = ( renderer, scene, camera ) => {}` to draw marks of your own over each frame. Hosts with their own `Player` call `mountControls( container, player, scripts, { onChange, hidden } )`. Set `--controls-top` on the container to move the stack down.

Project JSON stores scripts as `scripts: { [objectUuid]: [ { name, source, enabled?, parameters? } ] }`. `engine.load( { scripts } )` attaches each one to the object with that UUID, or to `engine.camera` if the UUID matches it. Scripts whose objects are missing are skipped with a warning.

## Add-ons

A project's `addons` list holds ES modules that extend the engine. Each entry is `{ id, name?, version?, source?, url?, options?, enabled? }`. `source` holds the module text, so a saved project needs nothing else. `url` is where the module came from, or where to load it when there is no `source`. Relative URLs resolve against the page, or against the project when it comes from `loadProject`. Pass `resolveAddon( url )` to resolve them yourself.

An add-on's `runtime( ctx )` receives `{ engine, THREE, options, addon, scene, camera, renderer, streams, player }`. It returns nothing, a cleanup function, or a system for `engine.use()`. If one add-on fails, the engine logs the failure in `engine.addons.errors` and keeps going. `engine.addons.loaded` lists the add-ons that started.

```js
import { loadRuntimeAddons } from './threeditor/engine/index.js';

// Addons outside a project, such as your own app's modules.
const addons = await loadRuntimeAddons( engine, [ { id: 'my.wrap', url: './shrinkwrap.js' } ] );
// ...
addons.dispose();
```

[docs/addons.md](../docs/addons.md) covers the whole format, including the editor half of an add-on.

## Recording and playback

`Recorder` samples properties while the engine plays. A take converts to an ordinary timeline clip, so it plays back through the timeline and opens in the editor like any clip you key by hand.

```js
import { Recorder, TakePlayback, addClip, takeToClip } from './threeditor/engine/index.js';

const recorder = new Recorder( engine, { fps: 30, topics: [ 'osc.' ] } )
	.track( camera, [ 'position', 'rotation', 'fov' ] )
	.track( dancer );                // position, rotation and scale

recorder.start();
// ... the user navigates, scripts move things, devices send values ...
const take = recorder.stop();

addClip( engine.scene, takeToClip( take, { name: 'Take 1', start: engine.time } ) ); // play it now
engine.use( new TakePlayback( take, { offset: engine.time } ) );                     // replay its events too
```

- `track( object, properties )` records any property the timeline can animate. Examples include `position`, `rotation`, `scale`, `visible`, `fov`, `intensity`, and `color`. `trackTarget( target )` records a raw timeline target, such as a material slot or a script parameter.
- Values are sampled at `fps` and keyed at the real engine time. `stop()` removes keys that linear interpolation reproduces, and `stop( { reduce: false } )` keeps them all. Rotations are unwrapped across ±π so playback turns the short way.
- A take is plain JSON: `{ fps, duration, tracks, events, samples }`. Stream events are recorded by default. Pass `events: false` or a list of names to limit them. Topic values are recorded only for the names or prefixes in `topics`.
- `TakePlayback` is a system. It re-emits a take's events and topic values at their recorded times, and `loop: true` repeats them. Replayed values aren't captured by a recorder running at the same time.

While a clip drives a property, pause anything else that writes to it, such as a camera controller. When the clip ends, the timeline restores the value from before the clip.

### Live capture

`FaceCapture` moves a head and the landmarks on it from the `vision.face.landmarks` stream. The landmarks are children of the head with `userData.landmark`, a MediaPipe face landmark number; paired names end in `.L` and `.R`. `CaptureSession` records what a driver like this moves, keeps each take as a timeline clip, and plays the chosen one in a loop.

```js
const face = new FaceCapture( { streams: engine.streams, scene, settings: { head: head.uuid } } );
const session = new CaptureSession( engine, face, { name: 'Face', onChange: timeline => save( timeline ) } );
engine.use( session );
session.goLive();
session.record( 10 ); // seconds
```

`BodyCapture` does the same for a humanoid armature, with `settings: { rig: rig.uuid }`. It follows `vision.pose.world`, copies the directions of the limbs onto the bones, and keeps the lower foot on the floor. When only the upper body is in view, the figure stands still and its chest, arms and head follow. The armature has to face +Z at rest, with bones that `humanoidParts` recognises. Its takes are bone keys.

`FigureCapture` adds the head, hands, fingers and face to `BodyCapture`, with `settings: { rig: rig.uuid, face: mesh.uuid }`. It uses the `holistic` tracker. The palm's turn comes from the knuckles in `vision.leftHand.world` and `vision.rightHand.world`, and the forearm takes half of its roll. The mesh needs morph targets named like the tracker's face shapes, such as `jawOpen`. `calibrate()` takes the performer's resting face as neutral. Fingers need three or more joints each, with the first at the knuckle. Its takes are bone and morph keys. For a face that is drawn, give it `settings.head` instead of or beside `face`: an object on the armature's head with landmarks like those of `FaceCapture`.

A face, body or figure can also follow recorded film. Add `films` to the scene's capture settings:

```js
scene.userData.capture = { mode: 'figure', rig: rig.uuid, head: head.uuid, films: {
	list: [ { title: 'Sandow (1894)', url: 'https://…/01.webm', credit: '…', page: 'https://…', in: 0, out: 5.5 } ], // in and out are optional, in seconds
	catalog: 'https://languel.github.io/mediatheque/catalog.json', // optional: more films to choose from
	catalogTitle: 'More from the Mediathèque',
	autoplay: true // false waits for the button
} };
```

The host of a film has to allow other sites to read it (CORS). The controls publish the playing `<video>` as `capture.video`, so a script can show it, and a take keeps its film as `clip.film`. When you drive `BodyCapture` or `FigureCapture` yourself, set `driver.film = true` and `driver.mirror = false`, and call `driver.reset()` for each new film instead of `calibrate()`.

`CameraCapture` moves a perspective camera, `settings: { camera: camera.uuid, speed }`, with the tilt of a phone, the performer's head in a webcam, or a pointer and keys: set `steer` to `'tilt'`, `'head'` or `'hand'`. For `'head'` it reads `vision.face.landmarks`. Call its `open( container )` from a tap, because iPhones ask for permission then. `MotionSensors` (`engine/streams/MotionSensors.js`) also publishes `device.alpha`, `device.beta`, `device.gamma` and `device.rotation` as stream topics.

A driver is any `{ targets(), update( delta ), ready }`. With `scene.userData.capture = { mode: 'face', head: uuid }`, `{ mode: 'body', rig: uuid }`, `{ mode: 'figure', rig: uuid, face: uuid }` or `{ mode: 'camera', camera: uuid }`, `playApp` and the editor's Play add the camera and recording controls. They emit `capture.calibrate` when the performer sets a neutral pose and `capture.change` when the takes change.

## Player

`Player` plays an editor export and owns the renderer, canvas, and loop. It adds projector output, post-processing, compositor graphs, lens rendering, and splat rendering.

```js
import { Player } from './threeditor/engine/index.js';

const player = new Player();
await player.load( await ( await fetch( 'app.json' ) ).json() );
container.append( player.dom );
player.setSize( container.clientWidth, container.clientHeight );
player.play();
```

`player.follow( () => ( { time, playing, changed? } ) )` hands playback to another clock, such as a scrubbed timeline: small steps forward update as usual, and anything else calls `engine.seek( time )`. `player.follow( null )` returns to its own clock.

A script that plays music hands its transport over with `player.setTransport?.( { name, time, duration, playing, busy, play, pause, seek, still? } )`, with getters for the values. Without a followed clock, playback keeps the transport's time. `player.transport` is the current one or `null`, `player.onTransport` hears it change, and `mountControls` and `playApp` show a play button and slider for it unless you pass `transport: false`. A script marked `transport: true` in the project says so ahead of time, and `hasMusic( scripts )` finds those. `bringsTransport( scripts )` tells whether a project has one before it runs.

`player.look( element )` gives the viewer an orbiting camera of their own while the piece keeps its camera, its cuts and its pointer input. `element` receives the gestures, so lay it over the canvas. `player.look( null )` returns to the piece's camera. `player.viewCamera` is the camera in use, or `null`.

`player.engine` is the `Engine` underneath, so recorders, systems, and `addScript` work the same way. `player.render( time )` and `await player.renderPrepared( time )` draw a single frame for video export. `playApp( json, importModule?, { container?, controls?, autoplay? } )` does all of this for a full page and returns the player. `autoplay: false` loads the piece without starting it, and `player.close()` ends it and releases its inputs, listeners and canvas.

## Presentation

`playApp` presents a page in one of four modes from `json.project.presentation`. The modes are `page`, `app`, `installation` (fullscreen, hidden cursor, wake lock, reload on error, optional idle restart), and `experience` (a start screen that unlocks sound). Pass `{ presentation }` to override the mode, or call `applyPresentation( settings, { container, title, restart } )` in your own page. It returns `{ options, started, dispose }`, and `started` resolves after the start screen. `presentationSettings( settings )` merges a mode's defaults with overrides. [docs/addons.md](../docs/addons.md#presentation-modes) lists every setting.

## Projects and the timeline

`parseProject( json, { resourcePath? } )` and `await loadProject( url )` turn an editor export into three.js objects without a renderer. They return:

- `scene`, the parsed scene
- `camera`, the project's main camera, or the director if none is set
- `director`, the editor's view camera
- `scripts`, `addons`, `settings`, `timeline`, and `cameraTarget`
- `source`, a private copy of the JSON for saving changes

The timeline lives in `scene.userData.timeline` as `{ fps, clips, actions?, tracks?, markers?, drivers? }`. A clip is a strip: `{ id, name, start, duration, tracks, layer? }`. A track is `{ target, keys }`, and a key is `{ time, value, interpolation }`. Interpolation is `linear`, `ease`, `bezier`, or `hold`. Key times are in the strip's source time, which starts at 0.

A strip plays one of three things: its own `tracks`, a shared action (`action: id`, with `tracks: []`), or a captured `AnimationClip` (`animation: { object, clip }`, two UUIDs). `timeline.actions` holds `{ id, name, tracks }`, and many strips can play one action.

| Strip setting | Meaning |
| --- | --- |
| `scale` | Stretch. 2 plays at half speed. |
| `sourceDuration`, `phase` | Length of one cycle in source seconds, and how far into it the strip starts. A longer strip repeats. |
| `reverse`, `mirror` | Play each cycle backwards; swap left and right bones across the rig's X axis. |
| `target` | UUID of another rig to play on, matched by bone name. |
| `layer` | Higher layers lie over lower ones. Keyed and captured strips share one stack. |
| `blend` | `replace` (default), `combine`, `add`, `subtract`, or `multiply`, with Blender's formulas. `combine` multiplies rotations in the bone's own space, for corrections over captured motion. A captured strip blends relative to its first frame. |
| `influence`, `fadeIn`, `fadeOut` | Weight, and seconds of fade. |
| `extrapolate` | `nothing` (default), `hold`, or `holdForward` outside the strip's time. |
| `move` | `{ x, z, turn }` places a strip that uses `replace` on the floor: it turns the rig's top bones, or an object the strip moves itself, by `turn` degrees about the vertical, then moves them. The keys stay as they are. Set it with `editStrip( doc, id, { moveX, moveZ, turn } )`. |
| `mute` | Leaves the strip out. `timeline.tracks`, a list of `{ layer, name?, mute?, solo? }`, does the same for whole layers. |

Change these with `editStrip( doc, id, { scale, repeat, … } )` on a copy of the document. `addStrip`, `duplicateLinked`, `makeAction`, `unlinkAction` and `editTrack` cover the other edits, and the editor and its agent tools use the same functions.

A key is `{ time, value, interpolation }`. `interpolation` is `linear`, `ease`, `hold`, `bezier`, or an easing curve (`sine`, `quad`, `cubic`, `quart`, `quint`, `expo`, `circ`, `back`, `bounce`, `elastic`) with `easing: 'in'` or `'out'`; without `easing` it acts on both ends. Bézier keys on numbers and vectors take `handles: 'auto'`, or slopes per second in `inTangent` and `outTangent`, as a list for a vector.

A track can carry `modifiers`, set with `setModifiers( doc, stripId, targetId( target ), list )`: `{ type: 'cycles', mode: 'repeat' | 'offset' | 'mirror', before, after }`, `{ type: 'noise', strength, size, seed }` and `{ type: 'stepped', step }`. They apply in the order stepped, cycles, noise, and give the same result on every playback.

`chainStrips( doc, ids, runtime, { overlap, align } )` plays strips one after another. Strips of one figure cross-fade over `overlap` seconds, and each gets a `move` that carries on from the place and facing of the one before. `runtime` is a `TimelineRuntime` on the same scene.

`new MotionTrace( runtime )` reads where things are at other times without posing the scene: `trace.path( node, from, to, step )` gives world positions between two frames, and `trace.at( nodes, frame )` gives world matrices. Call `trace.clear()` after changing the scene. Edits to the timeline are noticed. Drivers, constraints, IK and physics are left out.

`plantFeet( doc, rig, runtime, { start, end, id, limit } )` keeps the feet of a two-legged figure from sliding while they are on the floor, and `plantStrips( doc, ids, runtime, makeId )` does it for the time that some strips cover. The corrections go on a combining strip marked `plants: rig uuid`, which another run replaces. `chainStrips` removes it, because moved phrases no longer fit it.

`smoothKeys( doc, keys, { amount, size } )` pulls keys toward the average within `size` seconds on each side, or pushes them away when `amount` is negative. `relaxKeys( doc, keys, { amount } )` evens the speed: keys slide along the path they are on, and their times and the ends stay. `simplifyKeys( doc, keys, { angle, distance, round } )` removes keys that straight interpolation recreates, or with `round`, keys that a smooth curve through the others recreates.

`loopStrips( doc, ids, { mode, blend } )` makes strips repeat without a jump, on every keyed channel. `mode` is `end` (the end moves to meet the start), `start`, `middle` or `mirror`, which adds the motion again backwards and doubles the strip. Recorded motion bends over `blend` seconds to match in value and speed. A channel with only a few keys changes just its first or last one. It returns how many channels it changed.

`findKeys( doc, { strips, channels?, from?, to? } )` chooses keys by scene time. Pass what it returns to `moveKeys( doc, keys, { offset, scale, pivot } )`, `setKeyStyle`, `copyKeys` or `deleteKeys`, and paste a copy with `pasteKeys( doc, copied, time )`. To edit captured motion, `bakeAnimation( object, clip, { angle, distance } )` returns keyed tracks without the samples that interpolation recreates, and `bakeStrip( doc, id, tracks )` puts them on the strip.

```js
// One captured dance on three figures, as a canon.
const doc = structuredClone( scene.userData.timeline );
figures.forEach( ( figure, i ) => addStrip( doc, {
	id: 'canon-' + i, animation: { object: dancer.uuid, clip: dance.uuid }, duration: dance.duration,
	target: figure.uuid, start: i * 2, scale: 1 + i * .1, mirror: i % 2 === 1, fadeIn: .5
} ) );
scene.userData.timeline = doc;
```

A target names what a track animates: `{ kind, object, property }`, where `object` is a UUID. The kinds are:

| `kind` | Extra fields | Animates |
| --- | --- | --- |
| `object` | — | Object properties, such as `position` or `fov` |
| `material` | `slot` | Material properties |
| `uniform` | `slot` | Shader uniforms |
| `texture` | `slot`, `map` | Texture transforms |
| `morph` | — | Morph target influences |
| `script` | `scriptId` or `index` | Script parameters |
| `effect` | — | Scene post-processing |
| `constraint` | `constraintId` | Constraint influence |
| `boneBend` | — | Bendy bone settings |
| `bone` | `bone`, `boneId?` | A bone's `location`, `quaternion` or `scale` relative to its rest pose. `object` is the rig, `bone` the bone's name, and `boneId` its UUID, which finds it after a rename. |

`availableTargets( object, scripts )` lists the targets for an object. `timelineBinding( engine.timeline.context, target )` returns `{ read, write }` for one. A `userData` target, `{ object, kind: 'userData', property: 'cloth.pinAmount' }`, keys one number, boolean or string inside `object.userData` and replaces `userData` immutably when it writes. `registerUserDataTargets( object => [ { property, label, default } ] )` offers such targets for an object (add-on fields do this) and returns a function that removes them.

## Captured motion

`MotionSampler` reads joint positions from a clip at any time, without a mixer and without moving the scene. Use it to draw from a performance, look ahead, or compare several moments in one frame.

```js
import { MotionSampler } from './engine/index.js';

const sampler = new MotionSampler( rig, clip ); // rig is an armature, clip an AnimationClip
const hand = sampler.indexOf( 'LeftHand' );
const positions = sampler.sample( time ); // Float32Array, three numbers per joint, in rig space
const x = positions[ hand * 3 ];
```

`sampler.names` and `sampler.parents` describe the joints. `sample( time, positions, rotations )` fills arrays you pass, so sampling allocates nothing. It reads the clip alone. Constraints, IK, and other timeline strips are not included.

| Function | Result |
| --- | --- |
| `armatureFromBVH( THREE, BVHLoader, text, { name, scale, fps } )` | `{ rig, clip, scale, height }`. `scale` is detected from the performer's height unless you pass it. |
| `armatureFromSkeleton( THREE, root, { clips } )` | Converts the native bones under `root` in place and returns the clips rewritten for them. Store the returned clips in place of the originals. |
| `retargetMotion( THREE, sourceRig, clip, targetRig, { fps, travel, floor, pairs, name } )` | `{ clip, pairs, scale, unmatched }`, with a new clip for the target. Pass `pairs` to match bones yourself. |
| `motionStripAt( doc, rig, time )` | The strip whose motion the rig is performing, or `undefined`. |
| `correctMotion( doc, rig, strip, time, changes, { reach, id } )` | Adds a pose change to a `combine` strip above `strip`, and returns that strip. `changes` maps each bone to `{ before, after }` local poses. Set `reach` to `Infinity` to shift the whole take. |
| `recordMotion( THREE, runtime, doc, rig, { start, duration, fps, name } )` | One `AnimationClip` of what the strips do to the rig, corrections included. Pass a `TimelineRuntime` that nothing else uses. |

`BodyPoser` moves one joint of a humanoid and works out the rest of the body. It reads the rig's pose when you make it and never writes to the rig, so apply the result yourself.

```js
const poser = new BodyPoser( rig, { pins: [ leftHand ], limits: true } );
const changes = poser.drag( { bone: rightHand, part: 'head' }, target ); // target in rig space
for ( const [ bone, { position, quaternion } ] of changes ) {

	bone.position.copy( position );
	bone.quaternion.copy( quaternion );

}
```

## Rules for engine code

These rules apply when you change files in `engine/`. `test/engine-boundary.test.mjs` enforces the first three.

- Import only files inside `engine/` and the host packages `three`, `three/webgpu`, `three/tsl`, `three/addons/*`, and `gaussian-splat-lite`.
- Don't use `?v=` cache keys in imports. A key gives the same file a second module instance.
- Never import editor UI.
- Pass `THREE` in or import it. Don't rely on a global.
- Publishing follows the engine's import graph. A new module is packaged automatically, as long as it doesn't load heavy optional code unconditionally.

Run `npm test` before committing. `test/engine.test.mjs` covers the engine without a browser.
