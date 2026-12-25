# Triadic Ballet

A study for a reconstruction of Oskar Schlemmer's Triadic Ballet: 3 minutes of highlights from all twelve dances, with all nineteen costumes, stages and movement made in code. All twelve dances are also there whole, 28 minutes together.

It follows the television film of about 1968–70, which is itself a reconstruction. [The dossier](DOSSIER.md) says what is documented, what we read off the film, and what we inferred or invented. **The film's choreography is in copyright. Read [Rights](DOSSIER.md#7-rights) before showing this in public.**

## Run it

From the repository root, run `python3 -m http.server 5300` and open `http://localhost:5300/demos/triadic-ballet/`.

- **The list beside the buttons** chooses the highlights or a whole dance. A link can open one, for example `?dance=yellow-1`. The names are `yellow-1` to `yellow-5`, `rose-1` to `rose-3` and `black-1` to `black-4`.
- **Play** or the space bar starts and pauses. Drag the line to go anywhere. The clock also shows the film's own time, so you can lay the two side by side.
- **Placeholder beat** turns the sound on and off. It is not the film's music.
- **Look around** gives you the camera.
- **Record video** writes the piece you chose to an MP4 with sound, 1440 × 1080 at 50 pictures a second. It is made picture by picture, so none is dropped. It needs a browser with WebCodecs.
- **Edit scene** opens the project in threeditor.

`workshop.html` shows one costume at a time, from any side and in any pose.

## Change it

| To change | Edit |
| --- | --- |
| Which passages the highlights show, and their moves, paths and cameras | `lib/reel.js`, in seconds of the film. `lib/score.js` explains the notation |
| A whole dance | Its file in `lib/dances/`. The highlights show an excerpt of the same notation, so a change appears in both |
| Arm positions the dances share | `lib/arms.js` |
| Which pieces there are | `lib/pieces.js` |
| A costume | `lib/costumes.js`; the Dancer in White has a file of her own, `lib/figurines/white.js`. `measure` holds the sizes in metres |
| How bodices, quilted pads and sewn-on balls are cut to the body | `lib/tailor.js` |
| The usual garments: leotard, tights, gloves, slippers, hood or hair | `dressed` in `lib/dancer.js` |
| What a body can do | `lib/figure.js` |
| The dancer's body inside a costume, hands, tights and slippers | `lib/dancer.js`; stage paint in `lib/paint.js`; the shape itself comes from `tools/triadic-dancers.py` |
| A stage or its light | `lib/sets.js` |
| The placeholder sound | `lib/music.js` |

After changing the notation or `ballet.editor.js`, build the project files (`scene.json` and one for each dance, such as `yellow-1.json`) again:

```bash
node --import ./tools/node/import-map.mjs tools/build-triadic.mjs
```

In the editor, every move is an ordinary clip with keys on the timeline. The dancers appear when you play the scene there; while it stands still you see only its cameras and lights. Building again replaces what you changed there.

## Check it

```bash
node --import ./tools/node/import-map.mjs tools/check-triadic.mjs 12.5 yellow
```

This dances a row without a picture (`yellow`, `rose` or `black`) and lists sliding feet, feet in the floor, legs longer than they are, arms inside a costume and dancers inside each other. All of those should be 0. For a whole dance, add its file and, if you like, two times of the film: `12.5 yellow yellow-1.json 35 62`. `near` lists hands within about 2 cm of the dancer's own costume, which is often meant. `test/triadic-ballet.test.mjs` runs the same check with fewer looks a second.

## The dancers' bodies

`models/dancers.glb` holds a woman and a man on one skeleton, and other faces for both, so that no two costumes share one. The faces are thrown by dice and are nobody's likeness. `python3 tools/triadic-dancers.py` makes it from [GNM Body](https://github.com/google/GNM) (Google LLC, Apache License 2.0; see `models/NOTICE.md`). You need Python with numpy and the GNM Body file, and only if you want other bodies: the page itself loads the finished `.glb`. The way twist is shared along a limb, clothes that take their movement from the skin under them, and the soft light on skin are ideas from the iz character.
