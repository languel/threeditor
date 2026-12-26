# Phone view

The phone view plays threeditor projects full screen on a phone and lets you adjust them by touch. Open [languel.github.io/threeditor/phone/](https://languel.github.io/threeditor/phone/). Phones that open the main page go there too; **Full editor** leads back to the desktop editor.

## Open a project

- **A file:** a project's `.json`, or a `.zip` of its folder (`app.json`, `addons/`, `assets/`) or of a playable scene.
- **A link:** the address of an `app.json`. The site must allow other sites to read it (CORS). `phone/?project=<address>` opens one directly. The page asks before it runs a project from another site.
- **An example,** or a project saved in this browser. The phone view and the editor share one library per browser, so a project saved on a computer has to travel as a file.

## Play

Touch goes to the piece. The bars hide after a few seconds and return at the next touch.

- **Look around** gives you your own camera. The piece keeps its camera and stops receiving touch until you turn it off.
- **Controls** opens the controls the author starred, when there are any. **Tune** shows all of the piece's script parameters while it plays.
- **⋯** has restart, full screen, detail, frame rate, saving, sending a copy, and any errors the piece reported.

Pieces that listen for a camera or microphone show **Live inputs**, where you choose the front or back camera. The camera needs HTTPS.

## Capture

The examples under **Capture** use whatever your device has: a webcam or phone camera, and a phone's motion sensors. They work in the phone view and in the full editor, where you open one from **Examples → Capture** and press **Play**. With several webcams, a list appears once you are live.

**Face in one line** draws your face as one loose line. Expression changes the line itself: a tense face makes it sharp and broken, an open one makes it swell and wander.

1. Press **Start with my face** and allow the camera. The first time, the tracker takes a moment to load.
2. Look at the camera with a resting face. That becomes straight ahead and neutral; **Face forward** sets it again.
3. Press **Record**. After a countdown the take runs until you stop it or its length is reached, then plays in a loop.
4. Choose or delete takes from the list. The drawing's script parameters also work while a take plays.

**Body in one line** poses a figure with your body and draws one line around it in space. Fast limbs throw the line off and leave earlier lines behind.

1. Press **Start with my body**. At a desk your chest, arms and head move the figure, which stands still. Step back until your knees show to move all of it.
2. Hold still for a moment. That sets upright, ahead and the middle of the floor; **Set my pose** sets it again.
3. **Record** counts down from five. The take stops at its length, 10 seconds unless you choose another.

The figure keeps its own proportions and always has a foot on the floor, so jumps stay on the ground. A take is keys on the bones of its armature.

**Hold the camera** gives you a virtual camera in a drawn landscape where a figure dances. Press **Hold the camera**, then steer in one of these ways:

| | Look | Move | Lens |
| --- | --- | --- | --- |
| **With your head** (webcam) | Turn or nod; drag to turn further | Lean, or W A S D and Q E | Scroll |
| **Mouse and keys** | Drag | W A S D or arrows, Q E down and up | Scroll |
| **By tilting** (phone) | Tilt | Push a finger like a stick, two fingers up or down | Pinch |

**Handheld**, **Steady** and **Floating** set how much the camera trails you. **Record** restarts the dance and films it. The take then plays back; film again to add another. **Back to start** returns to the first shot.

Motion sensors give direction, not position, so walking with a phone does not move the camera. A tap on the picture brings the phone view's bars back. A take is keys on the camera's position, rotation and lens.

**A film performs** needs no camera. A film from the [Mediathèque](https://languel.github.io/mediatheque/) plays, the tracker reads the face and body in it, and one drawn figure performs them beside it. A recorded sample plays while the tracker loads.

1. Choose who performs from the **Performer** list: one of six films from 1891 to 1901, another film under **More from the Mediathèque**, **A video of mine…** or **My camera**. Your own video stays on your device.
2. Press **Record** to keep the performance. It runs the film once from its start. The take then plays back with its film.
3. In the controls of the script on Screen, **What the tracker sees** hides the marks on the film, and **Size of the film** and **Moving camera** change the picture.

The view comes close while only the head and arms are in the film, and steps back once the knees show. The tracker follows one person. In a film of a whole body the face is often too small to read, and the drawn face then stays at rest.

A character made with the [GNM Character](addons.md#gnm-character) add-on performs with body, hands and face at once. Its controls are the same as those for the body.

The face and body tracker is MediaPipe, which runs in the browser. It is downloaded from its public hosts; the camera image is not sent anywhere or recorded. A take holds only movement. Takes are timeline clips. In the full editor they appear on the timeline as you record, and undo removes them. Save the project to keep them.

## Edit

Tap an object, then drag its handles to move, turn or size it. You can also change its visibility, colour, light and script settings. **Undo** and **Redo** cover each change. For anything more, use the editor on a computer.

## For developers

A scene asks for capture controls with `scene.userData.capture = { mode: 'face', head: uuid }`, `{ mode: 'body', rig: uuid }`, `{ mode: 'figure', rig: uuid, face: uuid }` or `{ mode: 'camera', camera: uuid }`, so they also appear on its published page. Add `films: { list: [ { title, url, credit, page, in, out } ], catalog: url }` to the first three to follow recorded film. See **Live capture** in [engine/ENGINE.md](../engine/ENGINE.md). The capture examples are built by `tools/build-capture-examples.mjs` from `tools/capture-sources/`.

`phone/` uses the engine's `playApp`, `player.look()` and `player.close()`, so a piece behaves as it does on its published page. Of the editor, it uses only the example list and the browser's project library. `phone/project.js` serves a project's files from memory to `fetch`, three.js loaders and scripts.
