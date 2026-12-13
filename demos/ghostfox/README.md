# Ghost fox · Snow grass

From the repository root, run `python3 -m http.server 5300` and open `http://localhost:5300/demos/ghostfox/`, or open **File → Examples → lessons → 06 · Ghost fox · Snow grass** in the editor and press Play.

Steer the fox with **WASD** or the arrow keys; it moves relative to the camera. Hold **Shift** to run and press **Space** to jump. Drag to orbit the camera and scroll to zoom.

- **Scan.** The Snow Grass Gaussian splat streams from the [Mediathèque](https://languel.github.io/mediatheque/site/index.html#/snowgrass), so the repository has no copy. Its group flips the Y-down capture, levels its 7° slope and centres it on the clearing.
- **Terrain.** `Snow terrain` is a 160 m heightfield: flat just under the scan, drifts and mounds around it, and hills that rise into exponential fog of the same colour as the sky.
- **Fox controller.** A script on **Fox runner** reads the keys, turns the fox towards the camera-relative direction, follows the terrain heights, steps around the pines and blends the Survey, Walk and Run clips by speed. Its walk, run, turn and jump speeds and roaming radius are script parameters. The splat grass has no collision: the fox runs through it.
- **Camera.** The follow camera uses the editor's Third Person controller with **Fox runner** as its target.
- **Snowfall** is a points object whose script drifts flakes in a box that travels with the fox.

Rebuild with `node tools/build-ghostfox.mjs`. It starts from `demos/fox-follow/scene.json`, so the fox, pines and stones come from the woodland demo.

Credits: Snow Grass 3D Gaussian Splat, @languel, 2026 (CC0 1.0). Fox model by PixelMannen (CC0), rigging and animation by tomkranis ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), converted to glTF by Asobo Studio and scurest.
