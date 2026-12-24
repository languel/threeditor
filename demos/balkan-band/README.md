# Balkan band

A tune's players on a stage, drawn as glowing lines. Each one is moved by the physical model of the instrument it is heard on: the bow, the strings, the crank and the breath are where the sound engine has them at that moment.

From the repository root, run `python3 -m http.server 5300` and open `http://localhost:5300/demos/balkan-band/`, or open **File → Examples → Music → Balkan band** in the editor and press Play.

- **Play** starts the sound. Browsers allow it only after a click.
- **Click a player** to go to them. Click them again, click the floor, press Escape or choose **Whole band** to go back.
- **Drag** to orbit and scroll to zoom. The players turn to face the camera.
- **By touch:** one finger orbits, two fingers pan, and a pinch zooms. Double-tap a player to go to them, and again to go back.
- `#tune=the-wheel` in the address opens one tune. `#abc=…` opens a tune of your own (ABC text, UTF-8, base64url). The text after `#` is not sent to the server.

## How the stage is set

Every line of the tune is a player. Left to right is the stereo picture you hear. With five or more, drums, singers and accordions stand behind on risers. Each instrument has its own player, drawn in a few lines, who looks the same from tune to tune.

## The sound you can see

Everything is made from the partials heard of each player at that moment.

- **Note patterns in sand:** grains on a plate behind each player are thrown about where the plate swings and settle where it is still. Each note has its own Chladni figure.
- **Light beams** and **dust in the air:** each player's sound goes out through the light over them. The wavelengths are real at the stage's scale, and time is about 380 times slower. Pressed air is amber, thinned air is blue.
- **Waves on the floor:** sand is lifted where the players' waves meet.
- **Singers in section** shows the lungs, windpipe, folds, tongue, jaw and lips as the voice's model has them. **Close-ups over the players** puts the meeting place of hand, bow, stick or breath over each head, slowed, with its trace and what it sets vibrating.

[How the sound view works](https://github.com/languel/instruments-balkans/blob/main/apps/balkan/docs/SOUND-VIEW.md) has pictures of each layer, what is physics and what is chosen. The version it describes is tagged `balkan-band-sound-view-v1` here and `sound-view-v1` there.

On the page these are under **View**, and the address keeps them (`&view=insides,halo,light`). In the editor they are in **Look inside** and **Sound you can see**, where each kind of sound has a strength from 0 to 2.

## The dust look

**View → Dust** (`&look=dust` in the address, **Look** in the editor's Controls) shows the same band as a sky of dust. Each player is one line that never lifts, drawn as a bundle of threads that takes the colour of the note and swings open as they sound. Standing waves gather the dust, passing waves push it out, and a flow that the dust itself stirs carries it round. In silence it all settles. Liquid waves of sound roll through all of it. **Dust look** in the Controls has a strength for each. It needs a WebGL renderer with floating-point pictures; without one the stage is shown. [How it works](https://github.com/languel/instruments-balkans/blob/main/apps/balkan/docs/DUST-LOOK.md).

**View → Instruments alone** (`&look=forms`, **Look: Instruments** in the editor) leaves the players out of it: each instrument is a construction of straight threads. [Balkan forms](../balkan-forms/README.md) opens this way, and says how to place each instrument in the scene.

Two versions of it are demos of their own: [Balkan skein](../balkan-skein/README.md) (players of thread and paint) and [Balkan one line](../balkan-oneline/README.md).

## Change it

The project is `scene.json`: a floor, two spots, a camera and a **Band** object.

In the editor, press the timeline's play button or **Play**. **Controls** at the top right has the **Tune** menu, a play button and a slider. **Look inside** and **Sound you can see** choose what is drawn. **Stage** and **Lines** below them set the spacing, the risers, the line width, the glow, the depth of the figures and how far they turn to the camera. The same settings are on the **Band** object's script.

The tune is on the timeline. Play, pause, scrub and loop it there, or key a camera or a light against the music. Drag to orbit in Play. While editing, middle-drag orbits, as everywhere in the editor.

- `band.editor.js` is the source of that script, and `tools/build-balkan-band.mjs` writes `scene.json` from it and refreshes the Tune menu from `lib/`: `node --import ./tools/node/import-map.mjs tools/build-balkan-band.mjs`.
- `lib/` is built, not written here. It comes from [instruments-balkans](https://github.com/languel/instruments-balkans) (`apps/balkan/src/band`). In a checkout of that repository run `THREEDITOR=/path/to/threeditor pnpm --filter @piano-model/balkan build:band`.
- `main.js` is the page round the scene. The script puts its API on the stream bus as `band.ready`.

Every player with an instrument is posed in space from the instrument outward (bowed, wind and brass, tambura, hurdy-gurdy, accordion and drums), and can be seen from the sides and close up. The singers have no instrument to hold: they are still drawn flat with a little depth, and are meant to be seen from the front.

## Credits

Sound engine: Stephen Wu's [instruments](https://github.com/wustep/instruments) and instruments-balkans (MIT). Score reading: [abcjs](https://github.com/paulrosen/abcjs) (MIT). The singers' anatomy and the look of the lines follow the Chimera vocal synth by Jameson Hodge (MIT). The licences are in `lib/`.
