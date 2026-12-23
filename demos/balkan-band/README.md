# Balkan band

A tune's players on a stage, drawn as glowing lines. Each one is moved by the physical model of the instrument it is heard on: the bow, the strings, the crank and the breath are where the sound engine has them at that moment.

From the repository root, run `python3 -m http.server 5300` and open `http://localhost:5300/demos/balkan-band/`, or open **File → Examples → Music → Balkan band** in the editor and press Play.

- **Play** starts the sound. Browsers allow it only after a click.
- **Click a player** to go to them. Click them again, click the floor, press Escape or choose **Whole band** to go back.
- **Drag** to orbit and scroll to zoom. The players turn to face the camera.
- `#tune=the-wheel` in the address opens one tune. `#abc=…` opens a tune of your own (ABC text, UTF-8, base64url). The text after `#` is not sent to the server.

## How the stage is set

Every line of the tune is a player. Left to right is the stereo picture you hear. With five or more, drums, singers and accordions stand behind on risers. Amber rings on the floor carry each player's loudness outwards.

## Change it

The project is `scene.json`: a floor, two spots, a camera and a **Band** object.

In the editor, press the timeline's play button or **Play**. **Controls** at the top right has the **Tune** menu, a play button and a slider. **Stage** and **Lines** below it set the spacing, the risers, the line width, the glow, the depth of the figures and how far they turn to the camera. The same settings are on the **Band** object's script.

The tune is on the timeline. Play, pause, scrub and loop it there, or key a camera or a light against the music. Drag to orbit in Play. While editing, middle-drag orbits, as everywhere in the editor.

- `band.editor.js` is the source of that script, and `tools/build-balkan-band.mjs` writes `scene.json` from it and refreshes the Tune menu from `lib/`: `node --import ./tools/node/import-map.mjs tools/build-balkan-band.mjs`.
- `lib/` is built, not written here. It comes from [instruments-balkans](https://github.com/languel/instruments-balkans) (`apps/balkan/src/band`). In a checkout of that repository run `THREEDITOR=/path/to/threeditor pnpm --filter @piano-model/balkan build:band`.
- `main.js` is the page round the scene. The script puts its API on the stream bus as `band.ready`.

The wind and brass players and the bowed players (gadulka, lyra, kemenche, gusle, nyckelharpa, violin, viola, cello, bass) are posed in space from the instrument outward, and can be seen from the sides and close up. The others are still drawn flat with a little depth, and are meant to be seen from the front.

## Credits

Sound engine: Stephen Wu's [instruments](https://github.com/wustep/instruments) and instruments-balkans (MIT). Score reading: [abcjs](https://github.com/paulrosen/abcjs) (MIT). The singers' anatomy and the look of the lines follow the Chimera vocal synth by Jameson Hodge (MIT). The licences are in `lib/`.
