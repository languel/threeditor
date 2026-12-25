# Triadic Ballet

A study for a reconstruction of Oskar Schlemmer's Triadic Ballet: 3 minutes of highlights from all twelve dances, with all nineteen costumes, stages and movement made in code.

It follows the television film of about 1968–70, which is itself a reconstruction. [The dossier](DOSSIER.md) says what is documented, what we read off the film, and what we inferred or invented. **The film's choreography is in copyright. Read [Rights](DOSSIER.md#7-rights) before showing this in public.**

## Run it

From the repository root, run `python3 -m http.server 5300` and open `http://localhost:5300/demos/triadic-ballet/`.

- **Play** or the space bar starts and pauses. Drag the line to go anywhere. The clock also shows the film's own time, so you can lay the two side by side.
- **Placeholder beat** turns the sound on and off. It is not the film's music.
- **Look around** gives you the camera.
- **Record video** writes the reel to an MP4 with sound, 1440 × 1080 at 50 pictures a second. It is made picture by picture, so none is dropped. It needs a browser with WebCodecs.
- **Edit scene** opens the project in threeditor.

`workshop.html` shows one costume at a time, from any side and in any pose.

## Change it

| To change | Edit |
| --- | --- |
| Which passages, their moves, paths and cameras | `lib/reel.js`, in seconds of the film. `lib/score.js` explains the notation |
| A costume | `lib/costumes.js`. `measure` holds its sizes in metres |
| What a body can do | `lib/figure.js` |
| A stage or its light | `lib/sets.js` |
| The placeholder sound | `lib/music.js` |

After changing `reel.js` or `ballet.editor.js`, build the project file again:

```bash
node --import ./tools/node/import-map.mjs tools/build-triadic.mjs
```

In the editor, every move is an ordinary clip with keys on the timeline. The dancers appear when you play the scene there; while it stands still you see only its cameras and lights. Building again replaces what you changed there.

## Check it

```bash
node --import ./tools/node/import-map.mjs tools/check-triadic.mjs 12.5 yellow
```

This dances a row without a picture (`yellow`, `rose` or `black`) and lists sliding feet, legs longer than they are, arms inside a costume and dancers inside each other. All of those should be 0. `near` lists hands within about 2 cm of the dancer's own costume, which is often meant. `test/triadic-ballet.test.mjs` runs the same check with fewer looks a second.
