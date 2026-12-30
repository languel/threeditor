# airensemble

An instrument played in the air: strings and drum pads that sound when a fingertip, or the mouse, crosses them. It comes in two versions.

- **[The standalone page](https://languel.github.io/threeditor/demos/airensemble/)** (`index.html`) is the whole instrument in one file, with camera, mouse or film input. It began as *Strings in the Air* in [threejslessons](https://github.com/languel/threejslessons/blob/main/airstrings.html). Hand tracking loads MediaPipe from its CDN, and the films come from the Mediathèque, so those two need a connection. Presets exported from the earlier page still import.
- **The threeditor scene** (`scene.json`) is a smaller version to take apart and rebuild. It is the first entry in **File → Examples** and opens on a first visit to the editor.

## Playing the scene

1. Open **Streams → Audio and video** and choose **Enable instrument sound**.
2. Open **MediaPipe**, choose your webcam and the **Hand** tracker, then turn on **Enable MediaPipe**. To see yourself behind the strings, also choose the webcam as the **Assigned input**.
3. Swipe a fingertip across a string. Faster swipes are louder, and where you cross the string changes its tone.

You can play without a camera, too. Enter Play, click the scene once to turn on sound, and sweep the mouse across the strings.

**Changing the instrument.** Every object in the group whose name starts with “String” or “Pad” is playable. Move a string up to raise its note, or tilt it upright for a softer tone. Scale a pad up to lower it. Duplicate either to add more. Select **airensemble** for the key, scale, string and pad sounds, sustain, reverb, and the fingers that play.

**In Play, with your hands:**

- Pinch and hold a string end, a string, or a pad to move it.
- Pinch the air with both hands to stretch a new string between them.
- Touch each thumb to the other hand’s little finger to fade every voice.

Stopping Play returns to the saved layout.

**Routes and events.** One route maps the height of your hand to `map.brightness`, which opens the tone filter. Change its source to `vision.face.blendshape.jawOpen` with the Holistic tracker to use your mouth, as on the standalone page. Each note emits a `string.pluck` or `pad.strike` event with its velocity, for use in **Events**. The preview stays silent unless **Play preview aloud** is on.

Balls, the vocal synth, body attachments, MIDI maps, the mixer, and themes are only on the standalone page.

`node tools/build-stream-examples.mjs` rebuilds `scene.json` with the script in `tools/lesson-sources/airensemble.js`.
