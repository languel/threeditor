# threeditor

threeditor is a browser-based workspace for making interactive 3D scenes. Arrange objects, lights, and cameras visually, animate them with a timeline or JavaScript, then share your scene as a web page. It builds on the [three.js editor](https://github.com/mrdoob/three.js/tree/dev/editor).

**[Open threeditor](https://languel.github.io/threeditor/)** · **[Try the Fox woodland demo](https://languel.github.io/threeditor/demos/fox-follow/)**

![A dancer inside a glowing ring of particles in a threeditor scene](docs/images/particle-scene.webp)

*Serpentine particles, a scene you can open under **File → Examples → lessons**.*

## Make your first edit

1. Open the [Fox woodland demo](https://languel.github.io/threeditor/demos/fox-follow/). Drag to look around the fox and scroll to zoom.
2. Click **Edit scene** to open the same project in threeditor. Select an object in the viewport or the scene list on the right. Try moving it with the arrows on the object or changing its position in **Properties**.
3. Click **Play Scene** to see the scene run. Use **File → Save** to keep your own copy. When you’re ready to share it, **File → Publish → Playable HTML** exports a single file for playback.

For a smaller example, start with **A spinning cube** under **File → Examples → lessons**. The [lesson guide](editor/examples/lessons/README.md) explains what to look for and how to change each scene.

## Explore projection mapping

![The threeditor viewport and object properties showing projected film fragments in the DDA Gallery](docs/images/gallery-projection.webp)

*DDA Gallery · Lofts and cinema fragments. Open it under **File → Examples → Captured spaces** to see how the projectors and surfaces are arranged.*

## Guides

- [Getting started](docs/start.md) has first steps. All of these guides are also in the editor: press **F1** over anything.
- [Editor and modeling reference](docs/editor-reference.md) covers the interface, examples, assets, materials, and modeling tools.
- [Projection mapping](docs/projection-mapping.md) covers projectors, masks, alignment, and output. See also the [captured spaces examples](editor/examples/gallery/README.md).
- [Scripting, animation, devices, and publishing](docs/interactive-scenes.md) covers scripts, the timeline, editing motion as curves in the scene, seamless loops, inputs, and export formats.
- [Add-ons and projects](docs/addons.md) covers extending threeditor with add-ons, keeping a project in a folder, and presenting it as an app, installation, or experience. Try the [Shrinkwrap add-on](addons/shrinkwrap.js).
- [Design principles](docs/design.md) covers how the interface is laid out and why: Blender conventions, the N sidebar, menus, sizes and wording.
- [Engine](engine/ENGINE.md) covers running, recording, and playing back scenes inside your own three.js app. Try the [embed demo](https://languel.github.io/threeditor/demos/engine-embed/).
- [Draw in the air](demos/air-draw/README.md) is a step-by-step tutorial for students. It builds a page on the engine that draws in 3D from MediaPipe hand or body tracking, by pinching or with Ghostcatching-style joint trails, and tests with films from the Mediathèque. [Try it](https://languel.github.io/threeditor/demos/air-draw/).
- [airensemble](demos/airensemble/README.md) is an instrument played in the air with your hands or the mouse. It opens on a first visit to the editor. [Play the full version](https://languel.github.io/threeditor/demos/airensemble/).
- [Balkan band](demos/balkan-band/README.md) puts a folk band on a stage as glowing lines, each player moved by the physical model of the instrument it is heard on. [Watch it play](https://languel.github.io/threeditor/demos/balkan-band/). Three experiments with the same band: [thread and paint](https://languel.github.io/threeditor/demos/balkan-skein/), [one line each](https://languel.github.io/threeditor/demos/balkan-oneline/) and [the instruments alone](https://languel.github.io/threeditor/demos/balkan-forms/), which you can place yourself.
- [Phone view](docs/phone.md) covers playing, tuning and lightly editing projects [on a phone](https://languel.github.io/threeditor/phone/).
- [Developer setup](docs/development.md) covers running locally and maintaining the editor.
