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

## Frame a subject

Select the Director or a scene camera and open its Object properties. Choose a **Frame target** or drop an object from the scene tree onto that field. **Frame point** offers the object bounds, its origin and any points exposed by the subject. Leave **Frame height** at zero for automatic sizing.

Use **Frame now** for a single adjustment. **Free** leaves the camera under manual control. **Keep in frame** allows motion within a margin and **Follow** centers the target continuously. Tracking preserves the camera angle. Each camera has independent settings.

## Explore projection mapping

![The threeditor viewport and object properties showing projected film fragments in the DDA Gallery](docs/images/gallery-projection.webp)

*DDA Gallery · Lofts and cinema fragments. Open it under **File → Examples → Captured spaces** to see how the projectors and surfaces are arranged.*

## Guides

- [Editor and modeling reference](docs/editor-reference.md) covers the interface, examples, assets, materials, and modeling tools.
- [Projection mapping](docs/projection-mapping.md) covers projectors, masks, alignment, and output. See also the [captured spaces examples](editor/examples/gallery/README.md).
- [Scripting, animation, devices, and publishing](docs/interactive-scenes.md) covers scripts, the timeline, inputs, and export formats.
- [Add-ons and projects](docs/addons.md) covers extending threeditor with add-ons, keeping a project in a folder, and presenting it as an app, installation, or experience. Try the [Shrinkwrap add-on](addons/shrinkwrap.js).
- [Design principles](docs/design.md) covers how the interface is laid out and why: Blender conventions, the N sidebar, menus, sizes and wording.
- [Engine](engine/ENGINE.md) covers running, recording, and playing back scenes inside your own three.js app. Try the [embed demo](https://languel.github.io/threeditor/demos/engine-embed/).
- [Draw in the air](demos/air-draw/README.md) is a step-by-step tutorial for students. It builds a page on the engine that draws in 3D from MediaPipe hand or body tracking, by pinching or with Ghostcatching-style joint trails, and tests with films from the Mediathèque. [Try it](https://languel.github.io/threeditor/demos/air-draw/).
- [Developer setup](docs/development.md) covers running locally and maintaining the editor.
