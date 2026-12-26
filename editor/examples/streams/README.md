# Streams examples

Open **File → Examples → streams**. Every scene has a preview input and runs before you connect a device. The **Streams** sidebar contains Routes, Web Serial, MIDI, Audio and video, and MediaPipe.

| Example | Live input |
| --- | --- |
| Arduino A0 | Upload the [p5comp Arduino sketch](arduino-a0/arduino-a0.ino), connect at 9600 baud, send `HELLO` and then `START`. Move the A0 input to change the size and position of the shape. |
| MIDI and audio | Select a MIDI input and move channel 1 CC 1. Open a media file or enable the microphone to drive the audio meter. Select a MIDI output and arm it to send audio level as channel 1 CC 11. |
| Video pinboard | Open a video or start the webcam. Video luminance changes pin depth. |
| Pose reach plane | Start the webcam and select MediaPipe Pose. Move your right wrist across the plane. |
| Laser harp | Enable instrument sound and start MediaPipe Hand. Move your index finger across the beams. |
| Body drum | Enable instrument sound and start MediaPipe Pose. Move either wrist into a pad. |
| Strings in the air | Enable instrument sound and start MediaPipe Hand. Swipe an index finger across a string or into a pad, with either hand. See [below](#strings-in-the-air). |
| Humanoid pose driver | Use MediaPipe Pose to move the avatar. Select its root, choose **Record motion**, then **Save motion clip**. Disable the live pose script to preview the baked clip in the timeline. |
| One-line portrait | Use MediaPipe Face with a webcam or video to draw a continuous line from the face landmarks. |
| Serpentine particles | Plays Lumiere *Danse serpentine* (1897) or live webcam inside a spinning 24-jewel bezel disk with pattern-fading lights (`wave`/`alternate`/`chase`/`breathe`/`oppose`), framing 3D curl-noise particles that lift off the floor around the screen, 4 orrery rings, floor sweep lights, bloom, focus, and burst events. |

The pinboard and reach lessons adapt the interaction from threejslessons using luminance and pose, respectively. The source lessons also use depth estimation. The earlier recorded body, Triadic, and paint adaptations are under **lessons**, where Fox is last.

## First test

1. In the [hosted editor](https://languel.github.io/threeditor/editor/), open **File → Examples → streams → Arduino A0**. The shape should move and change size without a board.
2. Open **Streams → Routes**. The first route maps `serial.A0` to `map.a0`. The next two routes map that value to the shape’s horizontal position and scale.
3. Press **Alt/Option+P** to check the same preview in Play. Connect a board only when you’re ready to replace the preview with live input.

## Strings in the air

An adaptation of [Strings in the Air](https://github.com/languel/threejslessons/blob/main/airstrings.html) from threejslessons, with its Karplus–Strong strings and modal drums running on the editor’s instrument sound.

1. Open **Streams → Audio and video** and choose **Enable instrument sound**.
2. Open **MediaPipe**, choose your webcam and the **Hand** tracker, then turn on **Enable MediaPipe**. To see yourself behind the strings, also choose the webcam as the **Assigned input**.
3. Swipe a fingertip across a string. Faster swipes are louder, and where you cross the string changes its tone.

You can play without a camera, too. Enter Play, click the scene once to turn on sound, and sweep the mouse across the strings.

**Changing the instrument.** Every object in the group whose name starts with “String” or “Pad” is playable. Move a string up to raise its note, or tilt it upright for a softer tone. Scale a pad up to lower it. Duplicate either to add more. Select **Strings in the air** for the key, scale, string and pad sounds, sustain, reverb, and the fingers that play.

**In Play, with your hands:**

- Pinch and hold a string end, a string, or a pad to move it.
- Pinch the air with both hands to stretch a new string between them.
- Touch each thumb to the other hand’s little finger to fade every voice.

Stopping Play returns to the saved layout.

**Routes and events.** One route maps the height of your hand to `map.brightness`, which opens the tone filter. Change its source to `vision.face.blendshape.jawOpen` with the Holistic tracker to use your mouth, as in the original. Each note emits a `string.pluck` or `pad.strike` event with its velocity, for use in **Events**. The preview stays silent unless **Play preview aloud** is on.

Balls, the vocal synth, body attachments, MIDI maps, the mixer, and themes from the original are not included.

## Media inputs and tracking

Create a reusable webcam or microphone with **Assets → Add webcam…** or **Add microphone…**, or upload a still image, movie, or audio file. Use **Streams → Assign asset…** to choose an existing asset. You can also choose **Use as input stream** from the asset. Inputs run concurrently. In **Streams → MediaPipe**, choose an input, select **Holistic**, **Pose**, **Hand**, or **Face**, then turn on **Enable MediaPipe**. The MediaPipe preview overlays pose, hand, face, and iris landmarks on the selected source. Turning MediaPipe off stops tracking while the source keeps running. Pause or resume individual inputs in **Audio and video**. Pausing a live source releases the device and keeps the asset assigned. Webcam planes hold the last frame.

Each source publishes under `input.<id>.*`. The selected preview also supplies the shared `video.*` and `audio.*` topics. The tracked input supplies `vision.*` and its own namespaced vision topics. Hand and Holistic publish both hands as `vision.leftHand.*` and `vision.rightHand.*`, and `vision.hand.*` follows one of them. Iris centers are at index 0 in `vision.iris.left.landmarks` and `vision.iris.right.landmarks` when present.

## Drivers, routes, and events

A route maps an input interval to an output interval using `linear`, `easeIn`, `easeOut`, `smoothstep`, or `step` curves with optional smoothing (`0..0.99`). Reverse either pair of bounds to invert the map. Drivers can target an object property (`position`, `rotation`, `scale`, `visible`, `intensity`, `color.*`, `material.*`, custom properties), a mesh **Morph target**, a script **Parameter**, **Scene / post-processing** settings (`fog.density`, `postprocessing.bloomStrength`, `postprocessing.focus`, etc.), another `map.*` topic, or hardware MIDI/serial outputs. Device destinations require **Arm routed hardware output**. Project changes disarm them and preview samples never send to hardware.

The **Events** section in **Streams** evaluates edge or threshold rules (`change`, `rising`, `falling`, `above`, `below`, `equal`) over stream topics or play-mode keyboard/pointer inputs (`input.key.*`, `input.pointer.*`) and triggers object/parameter assignments or named events (`player.streams.emit(name, value)` / `player.streams.on(name, fn)`).

Common inputs include `serial.A0`, `serial.value`, `serial.line`, `midi.cc.1.1`, `midi.note.1.60`, `midi.bend.1`, `midi.message`, `audio.rms`, `video.time`, `video.frame`, and `vision.pose.16.x`. Pose, Hand, and Face also publish `vision.<mode>.landmarks`.

Object scripts can read the latest value with `player.streams.get(topic)`, publish with `player.streams.publish(topic, value)`, read or update script parameters with `player.streams.getParam(object, scriptIndex, param)` / `setParam(...)`, emit/listen to named events (`emit` / `on`), or subscribe with `player.streams.subscribe(topic, handler)`. The subscription returns an unsubscribe function for the script’s `stop` hook. Mark synthetic samples with a `demo.*` topic or use them as a route’s preview fallback.

Import a `.vrm` through **Assets** to attach the pose driver. The driver reads VRM 0.x or 1.0 humanoid bone references and drives arm and leg directions. The demo uses an editable rig built into the scene. Full VRM expressions, spring bones, and advanced retargeting are outside this driver.

Device connections and permissions are session-local. Use HTTPS or localhost and a browser with the required device API. MediaPipe loads its pinned runtime and models on demand over the network. Playable exports include the router and built-in previews. Live device panels are available in the editor and Editable HTML. The plain JavaScript source export is a scene snapshot for stream-driven projects.
