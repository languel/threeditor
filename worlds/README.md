# microworld · worlds

Each folder here is one world built on the threeditor engine (the rest of this repo,
tracked as the `upstream` remote: languel/threeditor).

A world folder holds:

- `scene.json` — the editor project (objects, cameras, scripts)
- `assets/` — media the scene's asset scripts fetch as `assets/<file>`
- `index.html` + `main.js` — a standalone viewer that plays the scene

Run from the repo root:

```sh
python3 -m http.server 5300
```

- View: http://localhost:5300/worlds/snowgrass/
- Edit: http://localhost:5300/editor/#file=../worlds/snowgrass/scene.json
  (accept the "open file" prompt; the editor pulls `assets/` from next to the JSON)

To save edits back, export the project JSON (File → Save) and replace `scene.json`.

## snowgrass

Snow and dried grass at insect height, with a ghostly snow-spirit fox you can roam.

**Controls (viewer or editor Play):** W/S or ↑/↓ move, A/D or ←/→ turn, Shift run,
Space leap, drag to look around (eases back behind the fox), scroll to zoom.

What's in `scene.json`:

- **Snowgrass scan**: Gaussian splat ([mediatheque/snowgrass](https://languel.github.io/mediatheque/items/snowgrass/media.spz)),
  rotated 180° on X so stems stand up.
- **Terrain**: a 97×97 heightfield mesh baked from the scan's splat centers
  (20th-percentile height per cell, holes filled, smoothed). `userData.heightfield`
  holds the grid bounds and a `walkable` mask of cells the scan actually covers.
  Hidden while playing unless the roam script's `showTerrain` is on.
- **Fox spirit**: the mediatheque `gltf-fox` (Survey/Walk/Run clips) under a rig group,
  with a custom skinned `ShaderMaterial` ("Snow spirit": fresnel rim, drifting mist,
  glints). Smooth normals were added because the source GLB has none.
  - Script **Spirit fox roam**: movement, terrain following, slope tilt, anim blending,
    and the chase camera that drives **Insect eye**.
  - Script **Snow spirit look**: shader animation plus a particle cloud shed from the
    fox's skinned surface; emission and turbulence scale with speed.
- **Color grade**: `scene.userData.postprocessing` (`grade`, `lift`, `gain`, `contrast`,
  `saturation`, `vignette`, `grain`) — a grade pass added to the engine's
  `editor/js/PostProcessing.js`.

Notes: fog washes out the splat in the player, so it is off. Splats don't write depth,
so the fox and particles draw over the grass rather than behind it.
