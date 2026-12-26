# Add-ons and projects

[Back to threeditor](../README.md) · [Engine](../engine/ENGINE.md) · [Interactive scenes](interactive-scenes.md) · [Developer setup](development.md) · [Design principles](design.md)

You can extend threeditor without changing it. An **add-on** adds tools to the editor and behavior to the running scene. A **project folder** keeps a project as ordinary files that your own tools can edit. The same folder runs as a standalone app, installation, or experience.

**Contents:** [Quick start](#quick-start) · [The add-on module](#the-add-on-module) · [Editor API](#editor-api) · [Runtime API](#runtime-api) · [Scopes and permission](#scopes-and-permission) · [Developing an add-on](#developing-an-add-on) · [Older projects](#older-projects) · [Project folders](#project-folders) · [Bring an existing project](#bring-an-existing-project) · [Presentation modes](#presentation-modes) · [Agents and WebMCP](#agents-and-webmcp) · [Motion Director](#motion-director) · [GNM Character](#gnm-character) · [Example: Shrinkwrap](#example-shrinkwrap)

## Quick start

1. Open threeditor and choose **File → Add-on Manager…**.
2. Tick **Shrinkwrap**. To load an add-on from elsewhere, choose **+ → From URL…** and enter its address, for example `https://languel.github.io/threeditor/addons/shrinkwrap.js`.
3. Add a sphere and a box. Select the sphere, open the **Shrinkwrap** tab in the viewport sidebar (**N**), pick the box as the target, and click **Wrap**.

To start a new add-on, choose **+ → New…** in the Add-on Manager, or run `node tools/create-addon.mjs studio.my-addon` in a threeditor checkout.

## The add-on module

An add-on is one JavaScript ES module. Its default export describes it:

```js
export default {
	id: 'studio.orbit-lights',        // unique; letters, digits, . _ -
	name: 'Orbit lights',
	version: '1.0.0',
	description: 'Lights that circle the selected object.',   // shown in the Add-on Manager

	options: {                        // defaults; preference: true also shows one in the manager
		speed: { type: 'number', default: 1, min: 0, max: 10, step: 0.1, label: 'Speed' },
		mode: { type: 'string', choices: [ 'slow', 'fast' ], default: 'slow' },
		shadows: { type: 'boolean', default: true },
		source: { type: 'string', default: '', label: 'Model URL', preference: true }
	},

	editor( ctx ) { /* runs in threeditor while the addon is on */ },
	runtime( ctx ) { /* runs in Play mode, published pages and engine hosts */ }
};
```

Both `editor` and `runtime` are optional. An add-on can be only an editor tool, only scene behavior, or both. Code that both halves share, such as Shrinkwrap's geometry function, lives in the same module.

The module can import `three` and `three/addons/…` through the page's import map. Published pages package those imports. Prefer the `THREE` that each context passes in. With it, the add-on also works in single-file HTML and in hosts that map `three` differently. An add-on that arrives as source text has no base URL, so it cannot use relative imports. Load an add-on with several files by URL.

## Editor API

`editor( ctx )` runs when the add-on turns on. It may return a cleanup function. Everything added through `ctx` is removed automatically when the add-on turns off, reloads, or is removed.

| `ctx.` | |
| --- | --- |
| `editor`, `THREE`, `signals` | The editor, three.js, and the editor's signals. |
| `commands` | The editor's undoable commands, such as `SetGeometryCommand`, `SetValueCommand`, `AddObjectCommand`, and `MultiCmdsCommand`. |
| `execute( command, label )` | Run a command with undo. |
| `selection()` | The selected objects. |
| `options`, `setOptions( values )` | Current option values, with defaults filled in. |
| `addCommand( { id, label, run, binding? } )` | A command in the command palette (**F3**) and the keymap. |
| `addMenuItem( { label, run } )` | A command palette entry. Older name for `addCommand` without a binding. |
| `addPanel( { id?, title, tab?, render( element, ui ), width?, open? } )` | A collapsible panel in the viewport sidebar (**N**), as Blender add-ons have. It goes in a tab named after the add-on unless `tab` names another; panels from several add-ons can share a tab. `open: false` starts it collapsed. `render` runs the first time the panel shows and may return a cleanup function. `ui.field( field, object?, parent? )` adds a property row (the same `field` shape as `addObjectSection`) for the selected object, or the object or function you give; keyable fields get a key diamond. Without a viewport it opens as a floating window. |
| `addObjectSection( { id?, title, match( object ), fields?, render?( element, object, ui ) } )` | A section in Properties → Add-ons (the puzzle-piece tab), shown while the selected object, or the Scene, matches. `fields` become standard property rows (see [Add-on UI](#add-on-ui)). `render` may add anything else, with `ui.field( field )` for more rows, and may return a cleanup function or `{ update( object ), dispose? }`. |
| `addBadge( { id?, glyph, title, match( object ) } )` | A glyph after the name of each matching object in the Outliner, so people can see which objects your add-on uses. `glyph` is SVG or text; `title` may be a function of the object. |
| `addContextMenuItem( { label, section?, match( objects ), run( objects ) } )` | An item in the right-click menu of the viewport and the Outliner, shown when `match` returns true for the selection. Items are grouped under the add-on's name unless you give `section`. |
| `addToolbarButton( { id?, title, glyph, run, visible?(), pressed?() } )` | A button at the end of the viewport's tool strip. `visible` and `pressed` are checked again whenever the add-on calls `refresh()`. |
| `refresh()` | Redraw the add-on's sections, badges and buttons after its own state changed. Edits to `userData` through `execute` already redraw them. |
| `addTool( { name, description, inputSchema, run, readOnly? } )` | A tool for `window.threeditor` and WebMCP, named `threeditor_addon_<id>_<name>`. |
| `addScriptLanguage( language )` | A language for scripts of one type, such as songs. See [Script languages](#script-languages). |
| `on( signalName, handler )` | Listen to an editor signal until the add-on turns off. |
| `notify( message )` | A short message at the bottom of the window. |
| `onCleanup( fn )` | Run `fn` when the add-on turns off. |
| `addon`, `apiVersion` | `{ id, name, version, scope, url }`, and the add-on API version (1). `url` is the absolute address the add-on was installed from, if any. Use it to load files that sit next to the add-on, because a project stores the add-on's source and runs it from a blob URL, where `import.meta.url` can't resolve relative paths. |

Change the scene through commands so that Undo works. To keep data with objects, write `userData` with `SetValueCommand`. The data saves with the project and reaches the runtime.

## Add-on UI

Follow this pattern so an add-on looks and behaves like the rest of the editor. `npm run create-addon` and Add-on Manager → New start from it, and [`addons/cloth.js`](../addons/cloth.js) is the full example.

1. **Keep settings in `userData`.** Per-object settings go in the object's `userData` (`userData.spin`, `userData.cloth`); settings for the whole scene go in the Scene's (`userData.clothWorld`). Change them with `execute( new commands.SetValueCommand( editor, object, 'userData', next ) )` so they undo, save with the project, and reach `runtime()`. Add-on `options` are only for defaults and preferences. Only options with `preference: true` appear in the Add-on Manager, for settings of the add-on itself such as a source URL or an engine; scene settings go in the add-on's panels.
2. **Show them as fields.** Give `addObjectSection` a `fields` list. Each field becomes a row like the editor's own Object, Material and script parameter rows: a label, a key diamond, and a control chosen from the field:

   | Field | Control |
   | --- | --- |
   | `default` is a number | A drag number, with `min`, `max`, `step`, `precision` and `unit`. Add `slider: true` (with `min` and `max`) for a slider beside it. |
   | `default` is `true` or `false` | A switch. |
   | `options: [ values ]` or `{ value: label }` | A dropdown. |
   | `default` is a string | A text field. |

   `path` (such as `'spin.speed'`) is where the value lives in `userData`. `get( object )` and `set( object, value )` replace it for values kept another way, such as a role that adds or removes a whole block. `visible( object )` hides a row that doesn't apply, and `title` is its tooltip.
3. **Make live values keyable.** A field with a `path` gets a key diamond, so it can be keyed, recorded and driven on the Timeline like any property (target kind `userData`). Do this only for values your add-on reads every frame. Mark settings it reads once, such as when a simulation starts, with `keyable: false`.
4. **Show what is what.** `addBadge` marks the objects your add-on uses in the Outliner. `addContextMenuItem` adds and removes the behaviour from the right-click menus. `addToolbarButton` is for one action people repeat, like play/stop.
5. **Lay out the sidebar tab like a Blender add-on.** One panel per concern: the selected object first, then the actions that aren't about one object (Simulate, Bake, Stop), then scene-wide settings, with rarely changed ones collapsed (`open: false`). Reuse your section's fields with `ui.field` so the sidebar and Properties stay in step.
6. **Read the settings in `runtime()`.** Read them every frame, so keyed and driven values play in Play mode and published pages.

### Help for an add-on

Give the definition a `help` string of Markdown. While the add-on is active, the built-in help lists it under **Installed add-ons**, search finds it, and **F1** on one of its buttons shows the sentences that name the button in bold.

```js
export default {
  id: 'my.addon',
  name: 'My add-on',
  help: '**Scatter** places copies of the selected object.\n\n## Settings\n\n**Density** sets how many.'
};
```

## Script languages

`ctx.addScriptLanguage( language )` teaches the Script panel a language. A script with `type: language.type` is edited in it, and threeditor doesn't run that script: your runtime half does, from `engine.scriptSources`. Give the script `transport: true` if it plays music, so that published pages get a play button.

| In `language` | What it is |
| --- | --- |
| `type`, `label` | The script type it is for, and its name. |
| `className` | A class on the panel while such a script shows, for your own colors. |
| `mode( CodeMirror, config )` | A CodeMirror 5 mode that colors the text. |
| `marks( source, { parse, object, script } )` | Ranges to style that follow from the text: `[ { from, to, className, css } ]`. `parse` reads JavaScript. |
| `live( object, script )` | What to light up now, asked on every frame: `{ source, spans: [ { from, to, className, css } ] }`. `source` is the text the ranges belong to, so they keep their place while someone types. |
| `run( object, script )`, `playing( object, script )` | Make the panel's play button and **Cmd/Ctrl+Enter** work. |
| `status( object, script )` | `{ message }` or `{ errors: [ { line, message } ] }` for the panel. |
| `words( source, from )` | The words to offer at that place in the text. |
| `templates` | `[ { label, section, script } ]` for **Add Component**. `script()` returns the new script. |

In both halves, `ctx.scriptText( script, values )` gives the text of a script with the values that its fields have now: `{ source, values, place }`. `place( position )` finds a position of that text in the script as written.

The result has `refresh()`, for when the status or marks changed, and `remove()`.

`editor.timeline.addMusic( song )` puts music on the timeline, which then plays, loops and scrubs it. `song` has `name`, `duration`, `loop`, `tempo`, `follow( time, playing )`, called on every frame, and `error()`, the seconds its sound is ahead, or `undefined`. The timeline steers by it so that picture and sound stay together. `editor.timeline.meter` is the tempo and time signature in use.

## Runtime API

`runtime( ctx )` runs each time the engine loads the project. That includes Play mode in the editor, published ZIP and HTML pages, standalone project folders, and host apps that call `engine.load( { addons } )`.

| `ctx.` | |
| --- | --- |
| `engine` | The [Engine](../engine/ENGINE.md). Use `engine.streams`, `engine.addScript()`, `engine.on()` and `engine.time`. |
| `THREE` | three.js. |
| `scene`, `camera`, `renderer`, `player` | Shortcuts for the engine's own. |
| `options` | Option values saved with the project, with defaults filled in. |
| `streams` | The engine's event and value bus. |

`runtime` returns one of three things:

- Nothing, when its work is done at load.
- A cleanup function.
- A **system**: `{ start, update( engine, time, delta ), seek, stop, dispose }`. The engine calls it every frame, after scripts. `delta` is in seconds. `seek( engine, time )` draws the state at any time, for video export and for scrubbing the timeline during Play, so compute from `time` where you can. A system without `seek` holds still while the playhead is dragged. Restore what you changed in `stop`, so that Play → Stop returns the scene to its authored state.

If one add-on throws an error, the engine reports it and keeps the others running.

## Scopes and permission

| Scope | Saved | Runtime part runs | Use it for |
| --- | --- | --- | --- |
| **Project** | Inside the project, with its source | Yes, in Play and published pages | Behavior the work depends on |
| **Browser** | In this browser's settings | No | Personal editor tools for every project |

Use **Move to Browser** or **Move to Project** in the Add-on Manager to change the scope.

Add-ons that you add are trusted. Add-ons that arrive inside a project you open run their editor part only after you agree. A prompt asks once, and **Allow** in the Add-on Manager does the same. The runtime part runs in Play mode without asking, as object scripts do.

## Developing an add-on

```sh
node tools/create-addon.mjs studio.orbit-lights   # writes addons/orbit-lights.js
node tools/serve.mjs . --port 8000                  # CORS and no caching
```

In the Add-on Manager, add `http://localhost:8000/addons/orbit-lights.js` with **+ → From URL…**, then expand its line and press **Reload on save** (the save glyph). Each save in your code editor reloads the add-on in about a second. The new version replaces the old one's commands, panels, and tools. This also works in the hosted editor, because `tools/serve.mjs` sends CORS headers and `python3 -m http.server` doesn't.

The add-on's source is copied into the project each time it loads, so saved and published projects never depend on your dev server. Press **Download** to save the copy that the project holds.

## Older projects

Add-ons used to be called plugins. What was saved under the old names still loads:

- A project's `plugins` list is read as `addons`.
- Browser add-ons and trusted ids in `settings/plugins` and `settings/trustedPlugins` move to `settings/addons` and `settings/trustedAddons`.
- `ctx.plugin`, `editor.plugins`, `engine.plugins`, `engine.load( { plugins, resolvePlugin } )`, `playApp( …, { resolvePlugin } )`, and the engine exports `loadRuntimePlugins`, `importPlugin`, `pluginEntry`, `pluginDefinition` and `PLUGIN_API_VERSION` still work.
- Addresses of the bundled add-ons under `plugins/` (`plugins/cloth.js`, `plugins/shrinkwrap.js`) load from `addons/`. A project folder's own `plugins/*.js` files keep their paths, and new saves write to `addons/`.

The agent tools are now named `threeditor_addon_*`.

## Project folders

A project folder is a project as ordinary files:

```
my-show/
  app.json        the scene, settings and addon list
  index.html      plays app.json on its own
  addons/*.js    the project's addons
  assets/…        models, images, video and sound
```

- **Create one:** run `node tools/create-project.mjs my-show --mode installation`. Or open an empty folder with **File → Open Project…**, which saves the current scene there.
- **Edit it in threeditor:** choose **File → Open Project…**. This needs Chrome, Edge, or another Chromium browser, because it uses the File System Access API. **File → Save to “my-show”** writes `app.json` and new assets back. Each project add-on becomes `addons/<id>.js`, and **Watch** follows that file.
- **Open it by URL:** serve the folder and open `…/threeditor/#file=http://localhost:8000/app.json`. Add-on paths resolve against the folder.
- **Share it for viewing:** `…/threeditor/#play=<url of app.json>` opens the project straight into presentation, and `#edit=<url>` straight into the editor. Use these for proposals and reviews. Neither link asks to replace anything, because neither touches the viewer's own work: the browser's saved project and settings stay as they were, and nothing is autosaved (**File → Save** keeps a copy). `#play=` follows the project's presentation settings, so an *experience* waits for one click, which also allows sound and fullscreen. Play runs the add-ons' runtime halves, as published pages do. The corner button, or Escape, goes to the editor, where the editor halves ask for permission. Add-ons whose code comes from the editor's own site (same origin) run without asking, since whoever can publish there can already change the editor.
- **Run it:** serve the folder and open `index.html`. It loads the engine from the hosted threeditor by default. Pass `--engine ../threeditor/` to `create-project` to use a local checkout and work offline.

The folder can live in git. `index.html` is written only once, so you can change it.

## Bring an existing project

An existing three.js app can come into threeditor in two ways.

- **Move its setup into a runtime add-on.** Put the code that builds objects, listens to input, and animates into `runtime( { scene, camera, renderer, THREE, engine } )`. Return a system for the per-frame part. threeditor then adds the timeline, scripts, recording, projection mapping, presentation modes, and publishing. Model the scene in the editor and keep procedural parts in the add-on.
- **Keep your app and embed the engine.** Load an editor project into your own renderer and loop with `Engine` and `parseProject`, passing `addons: project.addons` to `engine.load`. See [Engine](../engine/ENGINE.md) and the [embed demo](../demos/engine-embed/).

## Presentation modes

**Project → App → Presentation** sets how published pages and project folders present the scene:

| Mode | Behavior |
| --- | --- |
| **Page** | A normal web page. |
| **App** | The ZIP includes a web app manifest and icon, so browsers can install it and open it in its own window. F toggles fullscreen. |
| **Installation** | For unattended screens and projectors. It goes fullscreen on the first touch, hides the cursor after 3 seconds, and keeps the screen awake. It reloads 5 seconds after an error, blocks the right-click menu, and can restart after an idle period. |
| **Experience** | Shows a title and Start button. Playback and sound begin on the first click, in fullscreen. |

Each setting can be overridden individually: `startOverlay`, `startLabel`, `fullscreen`, `fullscreenKey`, `hideCursor` (seconds), `wakeLock`, `idleRestart` (seconds), `reloadEvery` (minutes), `reloadOnError`, and `contextMenu`. Set them with the `threeditor_presentation_set` tool, or edit `project.presentation` in `app.json`. Hosts can pass `{ presentation }` to `playApp`.

## Agents and WebMCP

The editor's [agent API](development.md#agent-api-and-webmcp) covers add-ons:

| Tool | Purpose |
| --- | --- |
| `threeditor_addon_list` | Installed add-ons, with scope, status, and options. |
| `threeditor_addon_install` | Add an add-on from `source` or `url`, in project or browser scope. |
| `threeditor_addon_update` | Turn an add-on on or off, set options, change its scope, reload it, watch it, or allow it. |
| `threeditor_addon_remove`, `threeditor_addon_source` | Remove an add-on, or read its source. |
| `threeditor_presentation_get` / `_set` | The presentation mode and its overrides. |
| `threeditor_project_folder` | Folder status, or save to the open folder. |

Tools that add-ons add with `ctx.addTool` register with WebMCP while the add-on is on and unregister when it turns off. An agent can write an add-on, install it with `threeditor_addon_install`, call its tools, and render the result with `threeditor_render`.

## Painterly Splat

Enable **Painterly Splat** under **File → Add-on Manager…** in Project scope in a WebGL project. Press **N → Painterly**. With nothing selected, set **Mode** for the whole scene. The default is Brush. Meshes, Pencil ribbons, paths, points, sprites and Gaussian splats inherit it automatically. Settings save with the project and run in Play.

Select an object or group and choose **Modifier → Custom** to copy its inherited settings and edit them independently. **Original** bypasses painting for that branch. **Inherit** removes the local override and follows the nearest styled parent or the scene. Check **Editing** to see whose settings the sliders change. The same modifier is available under **Properties → Add-ons → Painterly Modifier**. It is a render effect and leaves the geometry stack and shared source materials intact.

For example, set the scene to Ink Wash, give a group of buildings a Custom Line Drawing style and set a Pencil stroke to Custom Charcoal. A child with its own modifier keeps its style when you change the group.

Surface brushes use the rendered material color, maps, vertex colors and opacity. Their world-space projections blend according to surface orientation. Pencil strokes keep their editable ribbon and alpha texture. Pencil splats use the Gaussian path. Custom shaders, diagnostic materials such as Normals and WebGPU retain their native appearance. Each independently inked group needs its own capture, so grouping objects with the same look saves GPU memory and render passes. Overlapping transparent surfaces in one drawing pass share the captured color.

- **Brush** stamps one of 144 generated marks on each selected Gaussian. Auto, Paint and Drawing choose tools by projected shape, width, opacity and brightness. Choose a specific brush to use it throughout. Density thins the marks without changing their size.
- **Hybrid** blends the marks with the original Gaussian layer. **Original** restores the native renderer for comparison.
- **Line art** adds ink to Brush or Hybrid. **Lines** isolates the edges on a paper-colored surface. Ink uses a live screen-space gradient of the source image, capped at 768 pixels for splats and 1440 for surfaces on the long side. The marks follow the view and do not create editable 3D paths.
- **Charcoal** builds dark tones with directional rubbing and paper grain. **Line Drawing** adds crosshatching in the shadows. Lower Hatching to leave more paper visible.
- **Ink Wash** simulates pigment settling on damp paper. Water sets how much pigment can move. Bleed sets how far it spreads. Grain breaks up the wash and Strength adjusts its optical density.
- **Brush Color** and **Brush Focus** adjust painted marks. Place the editor's 3D cursor and click **Focus at 3D Cursor** to store that world position. Depth bloom enlarges strokes away from the focus plane. Bokeh rounds bright highlights. Set Depth bloom to zero to turn the effect off.

Paper grain, hatching and wash patterns are anchored in world space on surfaces and each Gaussian before blending. **Paper scale** controls their size in scene units. Larger values make the pattern coarser. The three drawing modes sample the projected subject at up to 1440 pixels on the long side. Ink Wash adapts the wetness, pigment exchange and light absorption model in SketchCam's `InkWashShaders.metal` (Liubomir Borissov, MIT). Five transport steps run from a fresh deposit for each view, with a paper-driven flow field. This keeps still frames repeatable and prevents trails when the camera moves. SketchCam's persistent canvas, pressure solver and optical flow are outside this renderer.

This [single-file add-on](../addons/painterly-splat.js) implements the rendering ideas described by [Painterly Splat](https://github.com/glaseagle/painterly-splat) independently. It uses threeditor's existing loaders and `gaussian-splat-lite` shaders with no extra downloads. WebGPU keeps the native render. The engine's `SplatHost` dispatches `beforeSplatRender` on the scene with `renderer` and `splatRenderer` before each draw. The add-on uses that event to style the active WebGL material and restores it when disabled.

Run `npm start` and open [the WebGL comparison](http://localhost:5300/test/painterly-splat.browser.html) to check mesh and Pencil isolation, mode switching and native pixel restoration on the [bundled room scan](../editor/examples/gallery/README.md). Drag to orbit and use the buttons to compare modes.

## Motion Director

[`addons/motion-director.js`](../addons/motion-director.js) directs generated movement for a humanoid armature. Choose the model under **Takes**:

| Model | Runs | Follows |
| --- | --- | --- |
| ARDY Mini | In the browser, on WebGPU. It needs no server. Click **Download** once to fetch about 690 MB, or 725 MB on some graphics hardware. | The description. A take starts at the beginning of the floor path. |
| Kimodo | On your computer, through the [Kimodo server](../tools/kimodo/README.md). | The description, the floor path and the poses. |

Nothing downloads until you click **Download**. The model stays in that browser until you click **Remove download**, or the browser clears it. ARDY Mini has its own [terms](../addons/vendor/ardy-mini/README.md), which include Meta's Llama 3 license.

1. Enable **Motion Director** in **File → Add-on Manager…**, select the armature and open **N → Motion**.
2. Describe the movement and set its length, up to 10 seconds.
3. With Kimodo, choose a **Floor path** to send the figure along a drawn path or pencil stroke, at an even speed. **Face along it** also turns the body.
4. To make a Kimodo take pass through a pose, move the playhead, pose the figure and click **Add pose at playhead**. With a floor path, the pose moves onto the path.
5. Click **Generate take**. The take becomes a captured strip and the seed goes up by one, so the next click gives a variation. Earlier takes stay on the timeline, muted. Pick one under **Takes**.

A take is ordinary captured motion. Trim, offset, mirror, layer or retarget it like an imported BVH. The direction saves with the armature, so it can be written on one device and generated on another.

Agents use `threeditor_addon_threeditor_motion_director_brief`, `_add_pose`, `_generate` and `_choose_take`. Agents can't start the ARDY Mini download. Another model can take Kimodo's place by answering `/skeleton` and `/generate` as [`server.py`](../tools/kimodo/server.py) does.

## GNM Character

[`addons/gnm-character.js`](../addons/gnm-character.js) makes a character from [GNM](https://github.com/google/GNM), Google's parametric human (Apache-2.0). It reads the published model files in the browser. No server or Python is involved. In Play, your webcam can drive the character's body, hands, fingers and face together.

> **Tried on Google's real model files** for the average person: head, whole body and expressions, each on the correct side. Not yet tried on them: other people (**Variation** above zero) and a live webcam performance.

1. Enable **GNM Character** in **File → Add-on Manager…** and open **N → GNM**.
2. Pick a **Person** number and a **Variation**, and click **Make character**. The same number makes the same person. Zero variation is the average person.
3. The first time, the button tells you the size of the model and downloads it from [google/gnm-v4](https://huggingface.co/google/gnm-v4) when you click again. The browser keeps it. If the download fails, the panel links to the files. You can also choose files you already have: `gnm_openxr_head.npz` alone makes a head, and with `gnm_head.npz` and `gnm_body.npz` it makes a whole body.
4. Select the character, click **Perform with body and face**, and press **Play**. The controls are those of the [capture examples](phone.md#capture): start the camera, hold still for a moment with a resting face, and record takes.

**Perform with body and face** moves the armature and the face shapes from one tracker, which looks closer at the face and hands once it has found the body. The face therefore still works when you stand far enough back to show your legs. A take is keys on the bones and face shapes. **Follow face tracker** only connects the face shapes to the camera streams, for a head without a body or for your own capture setup.

The result is an ordinary skinned mesh. It saves with the project and plays on published pages and in the [phone view](phone.md) without the model files or the add-on. Its 51 face shapes have the names MediaPipe's face tracker reports, so they can also be keyed, driven or routed one by one. A whole body is an armature, ready for Pose Mode and retargeting.

Make the character on a computer and open the saved project on a phone. The model files are far larger than the character: GNM Body holds 735 shape and expression components for 37,105 vertices, about 330 MB once unpacked, and a character keeps 51 shapes for its head only, about 15 MB on the graphics card.

- **Face shapes:** GNM names 68 shapes after OpenXR. `FACE_SHAPES` in the add-on lists which of them make each tracked shape. GNM's cheek suck, lip tightener and tongue shapes have no tracker counterpart and are left out. For a body, the named shapes are rebuilt from GNM's 383 expression components with the least squares GNM uses for the same conversion.
- **Gaze:** GNM turns the eyes with joints. The gaze shapes include that turn, so one set of values moves both lids and eyes.
- **Limits:** the identity is fixed when the character is made. Each vertex follows its four strongest joints. GNM Body's extra twist joints are folded into the main ones, so forearms and thighs pinch in strong twists. Lighting on the skin does not follow the face shapes' folds. There is no hair, clothing or skin texture, because GNM has none.

Agents use `threeditor_addon_threeditor_gnm_character_make` with file addresses, and `perform: true` to set up the capture controls. `test/gnm-character.test.mjs` compares the add-on with GNM's own evaluator on made-up models in the same file format.

## Walzer

[`addons/walzer.js`](../addons/walzer.js) plays songs written as code with [Walzer](https://github.com/DominikScholz/walzer), Dominik Scholz's music language and sound engine.

1. Turn on **Walzer** in **File → Add-on Manager…**.
2. Select an object, open **Add Component** and pick **New Walzer song** or one of six examples.
3. Press play in the Script panel, or **Cmd/Ctrl+Enter**. **Cmd/Ctrl+.** pauses, and again goes back to the beginning.

- **Editing:** the code has Walzer's colors, with a hue for each track, and notes light up as they sound. An edit takes over at the next bar. While the code has an error, the last good version keeps playing.
- **Controls:** a constant with a range in a comment, such as `const gain = .6; /* 0..1 */`, gets a field in Properties. Changing it takes over at the next bar. Right-click it for **Assign MIDI Control…**.
- **Timeline:** a song lies on the timeline as a bar. It plays, pauses, loops and scrubs with everything else, and the timeline shows bars and beats. The timeline takes its tempo from the song until you type one, and then the song follows.
- **Properties → Add-ons → Walzer:** **Intensity** brings in the layers that a song sets for it, and **Volume** sets the level. Both can be keyed.
- **Play and published pages:** songs play there too, with a play button in the control stack. Browsers allow sound only after a click or a key press.
- **Moving a scene with a song:** while it plays, a song publishes streams, which **Properties → Streams**, Logic Nodes and scripts can read.

  | Stream | Value |
  | --- | --- |
  | `music.<track>` | 1 when a note of the track starts, falling to 0 after it, as in `music.kick` |
  | `music.<track>.note` | The MIDI number of its latest note, if it has pitches |
  | `music.time` | Seconds into the song |
  | `music.score` | For scripts: `{ title, seconds, bpm, tracks: [ { name, color, intensity } ], notes: [ { time, duration, track, note } ] }` |

  In a script, read one with `player.streams.get( 'music.kick' )`. **File → Examples → Music** has three scenes that do this: **First song** connects each track to an object without any script, **Score wheel** draws every note as a point, and **Strings** gives each track a line. Rebuild them with `tools/build-music-examples.mjs`.
- **Safety:** a song is JavaScript, so it is compiled in a sandbox without access to the page. Only the score comes back.
- **Sounds:** they are fetched from Walzer's repository when a song first uses them, so that needs a connection.
- **Limits:** Walzer's own visualizations are not part of the add-on. A song always starts at the beginning of the timeline.

`test/walzer.test.mjs` compiles every example and checks which code lights up.

## Example: Shrinkwrap

[`addons/shrinkwrap.js`](../addons/shrinkwrap.js) wraps one mesh onto the surface of another. It is built only on this API and serves as the add-on system's end-to-end test.

- **Editor:** the **Shrinkwrap…** panel offers **Wrap**, an undoable bake with `SetGeometryCommand`, and **Link**, which stores `userData.shrinkwrap` on the mesh. The command **Shrinkwrap Selected onto Active** wraps the selected meshes onto the one selected last. The tool `threeditor_addon_example_shrinkwrap_wrap` does the same for agents.
- **Runtime:** linked meshes stay wrapped in Play mode and published pages while either object moves, and return to their rest shape on Stop.
- **Modes:** `nearest` moves each vertex to the closest surface point. `project` casts along the vertex normal in both directions and falls back to nearest. `offset` lifts vertices off the surface and `strength` blends from the rest shape.

`test/addons.test.mjs` runs it through the engine with no browser.

## Example: Cloth

[`addons/cloth.js`](../addons/cloth.js) simulates any mesh or pencil stroke as cloth. It uses [three-drape](https://github.com/serdarozturk/three-drape), a WebGPU port of NeDO, the Neural Deformable Optimizer, in which a small trained network solves each implicit cloth step. It shows how an add-on can bring a large library with it.

- **Editor:** each mesh's role (cloth, collider or neither) and its settings live in `userData.cloth` or `userData.clothCollider`. The add-on shows them in every place the API offers:
  - **Properties → Add-ons:** a Cloth section for the selected mesh. It sets the role, and for cloth a material preset (silk, cotton, denim, rubber) with its density, stretch, area and bend stiffness and friction, its own collision radius, the pin and pin amount; for a collider, its margin. Changing a value makes the material Custom; picking a preset again clears the mesh's own values. With the Scene selected, three sections set the rest of three-drape: Cloth World (wind, wind angle, air drag, gravity, damping, floor), Cloth Contact (collision radius and stiffness, face contact, sticky friction, friction slip, self-collision and its radius and stiffness) and Cloth Solver (time step, max substeps, iterations, smoothing, fall start). NeDO reads all of these every step, so they change while the cloth moves and can be keyed and driven. Pin, pin amount, margin and floor apply when the simulation starts. The ranges stay near the presets, since the network was trained on fabric.
  - **Outliner:** a cloth or collider glyph after each marked object's name, with its settings as a tooltip.
  - **Right-click menus:** Mark as Cloth, Mark as Cloth Collider, Unmark Cloth, and Simulate or Stop Cloth.
  - **Tool strip:** a play/stop button while the scene has cloth.
  - **Cloth tab in the viewport sidebar (N):** Selected Object (role buttons and the material fields), Simulation (Simulate, Reset, Bake and Stop), and World, Contact and Solver, the last two collapsed.

  **Bake** keeps the current shape as an undoable `SetGeometryCommand`. Agents get `threeditor_addon_example_cloth_mark` and `threeditor_addon_example_cloth_simulate`.
- **Runtime:** marked cloth simulates in Play mode and published pages, and returns to its authored shape on Stop. The simulation writes into a private copy of each geometry.
- **Pins:** `top`, `bottom`, `left` and `right` hold a band of vertices along that side of the bounding box. `ends` holds the first and last vertices of the position list, which are where a pencil stroke starts and ends.
- **Library:** `addons/vendor/three-drape/` holds the solver as one ES module and its weights (118 KB), loaded the first time something is simulated. They are found next to the add-on's own address, or on the hosted site when the add-on was pasted in as source.
- **Limits:** it needs WebGPU, so it works in recent Chrome and Edge. Without WebGPU the cloth stays still. Units are metres and gravity is 9.81, so scale large scenes down or expect slow motion. Each cloth's start shape is its rest shape, so a crumpled mesh keeps its folds.

`test/cloth.test.mjs` drops a sheet onto a box with three-drape's CPU solver.
