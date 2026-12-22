# Phone view

The phone view plays threeditor projects full screen on a phone and lets you adjust them by touch. Open [languel.github.io/threeditor/phone/](https://languel.github.io/threeditor/phone/). Phones that open the main page go there too; **Full editor** leads back to the desktop editor.

## Open a project

- **A file:** a project's `.json`, or a `.zip` of its folder (`app.json`, `addons/`, `assets/`) or of a playable scene.
- **A link:** the address of an `app.json`. The site must allow other sites to read it (CORS). `phone/?project=<address>` opens one directly. The page asks before it runs a project from another site.
- **An example,** or a project saved in this browser. The phone view and the editor share one library per browser, so a project saved on a computer has to travel as a file.

## Play

Touch goes to the piece. The bars hide after a few seconds and return at the next touch.

- **Look around** gives you your own camera. The piece keeps its camera and stops receiving touch until you turn it off.
- **Tune** shows the piece's script parameters while it plays.
- **⋯** has restart, full screen, detail, frame rate, saving, sending a copy, and any errors the piece reported.

Pieces that listen for a camera or microphone show **Live inputs**, where you choose the front or back camera. The camera needs HTTPS.

## Capture

The examples under **Phone capture** perform a scene with the phone's camera. They also work on a computer with a webcam.

**Face in one line** draws your face as one loose line. Expression changes the line itself: a tense face makes it sharp and broken, an open one makes it swell and wander.

1. Press **Start with my face** and allow the camera. The first time, the tracker takes a moment to load.
2. Look at the phone with a resting face. That becomes straight ahead and neutral; **Face forward** sets it again.
3. Press **Record**. After a countdown the take runs until you stop it or its length is reached, then plays in a loop.
4. Choose or delete takes from the list. **Tune** changes the drawing, also while a take plays.

**Body in one line** poses a figure with your whole body and draws one line around it in space. Fast limbs throw the line off and leave earlier lines behind.

1. Stand the phone up, press **Start with my body** and step back until your whole body shows.
2. Stand straight for a moment. That sets upright, ahead and the middle of the floor; **Stand here** sets it again.
3. **Record** counts down from five. The take stops at its length, 10 seconds unless you choose another.

The figure keeps its own proportions and always has a foot on the floor, so jumps stay on the ground. A take is keys on the bones of its armature.

The tracker is MediaPipe, which runs in the browser. It is downloaded from its public hosts; the camera image is not sent anywhere or recorded. A take holds only movement. Save the project to keep takes: they are timeline clips that you can edit in the full editor.

## Edit

Tap an object, then drag its handles to move, turn or size it. You can also change its visibility, colour, light and script settings. **Undo** and **Redo** cover each change. For anything more, use the editor on a computer.

## For developers

A scene asks for capture controls with `scene.userData.capture = { mode: 'face', head: uuid }` or `{ mode: 'body', rig: uuid }`, so they also appear on its published page. See **Live capture** in [engine/ENGINE.md](../engine/ENGINE.md). The capture examples are built by `tools/build-capture-examples.mjs` from `tools/capture-sources/`.

`phone/` uses the engine's `playApp`, `player.look()` and `player.close()`, so a piece behaves as it does on its published page. Of the editor, it uses only the example list and the browser's project library. `phone/project.js` serves a project's files from memory to `fetch`, three.js loaders and scripts.
