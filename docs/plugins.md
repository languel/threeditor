# Plugins and projects

[Back to threeditor](../README.md) · [Engine](../engine/ENGINE.md) · [Interactive scenes](interactive-scenes.md) · [Developer setup](development.md)

You can extend threeditor without changing it. A **plugin** adds tools to the editor and behavior to the running scene. A **project folder** keeps a project as ordinary files that your own tools can edit. The same folder runs as a standalone app, installation, or experience.

**Contents:** [Quick start](#quick-start) · [The plugin module](#the-plugin-module) · [Editor API](#editor-api) · [Runtime API](#runtime-api) · [Scopes and permission](#scopes-and-permission) · [Developing a plugin](#developing-a-plugin) · [Project folders](#project-folders) · [Bring an existing project](#bring-an-existing-project) · [Presentation modes](#presentation-modes) · [Agents and WebMCP](#agents-and-webmcp) · [Example: Shrinkwrap](#example-shrinkwrap)

## Quick start

1. Open threeditor and choose **Plugins → Plugin Manager…**.
2. Click **From URL…** and enter `https://languel.github.io/threeditor/plugins/shrinkwrap.js`.
3. Add a sphere and a box. Select the sphere, open **Plugins → Shrinkwrap…**, pick the box as the target, and click **Wrap**.

To start a new plugin, click **New…** in the Plugin Manager, or run `node tools/create-plugin.mjs studio.my-plugin` in a threeditor checkout.

## The plugin module

A plugin is one JavaScript ES module. Its default export describes it:

```js
export default {
	id: 'studio.orbit-lights',        // unique; letters, digits, . _ -
	name: 'Orbit lights',
	version: '1.0.0',
	description: 'Lights that circle the selected object.',

	options: {                        // shown in the Plugin Manager
		speed: { type: 'number', default: 1, min: 0, max: 10, step: 0.1, label: 'Speed' },
		mode: { type: 'string', choices: [ 'slow', 'fast' ], default: 'slow' },
		shadows: { type: 'boolean', default: true }
	},

	editor( ctx ) { /* runs in threeditor while the plugin is on */ },
	runtime( ctx ) { /* runs in Play mode, published pages and engine hosts */ }
};
```

Both `editor` and `runtime` are optional. A plugin can be only an editor tool, only scene behavior, or both. Code that both halves share, such as Shrinkwrap's geometry function, lives in the same module.

The module can import `three` and `three/addons/…` through the page's import map. Published pages package those imports. Prefer the `THREE` that each context passes in. With it, the plugin also works in single-file HTML and in hosts that map `three` differently. A plugin that arrives as source text has no base URL, so it cannot use relative imports. Load a plugin with several files by URL.

## Editor API

`editor( ctx )` runs when the plugin turns on. It may return a cleanup function. Everything added through `ctx` is removed automatically when the plugin turns off, reloads, or is removed.

| `ctx.` | |
| --- | --- |
| `editor`, `THREE`, `signals` | The editor, three.js, and the editor's signals. |
| `commands` | The editor's undoable commands, such as `SetGeometryCommand`, `SetValueCommand`, `AddObjectCommand`, and `MultiCmdsCommand`. |
| `execute( command, label )` | Run a command with undo. |
| `selection()` | The selected objects. |
| `options`, `setOptions( values )` | Current option values, with defaults filled in. |
| `addCommand( { id, label, run, binding? } )` | A command in the palette, the keymap, and the Plugins menu. |
| `addMenuItem( { label, run } )` | An entry in the Plugins menu. |
| `addPanel( { title, render( element ), width? } )` | A floating panel, opened from the Plugins menu. `render` may return a cleanup function. Editor shortcuts keep working while it is open. |
| `addObjectSection( { id?, title, match( object ), fields?, render?( element, object, ui ) } )` | A section in Properties → Plugins (the puzzle-piece tab), shown while the selected object, or the Scene, matches. `fields` become standard property rows (see [Plugin UI](#plugin-ui)). `render` may add anything else, with `ui.field( field )` for more rows, and may return a cleanup function or `{ update( object ), dispose? }`. |
| `addBadge( { id?, glyph, title, match( object ) } )` | A glyph after the name of each matching object in the Outliner, so people can see which objects your plugin uses. `glyph` is SVG or text; `title` may be a function of the object. |
| `addContextMenuItem( { label, section?, match( objects ), run( objects ) } )` | An item in the right-click menu of the viewport and the Outliner, shown when `match` returns true for the selection. Items are grouped under the plugin's name unless you give `section`. |
| `addToolbarButton( { id?, title, glyph, run, visible?(), pressed?() } )` | A button at the end of the viewport's tool strip. `visible` and `pressed` are checked again whenever the plugin calls `refresh()`. |
| `refresh()` | Redraw the plugin's sections, badges and buttons after its own state changed. Edits to `userData` through `execute` already redraw them. |
| `addTool( { name, description, inputSchema, run, readOnly? } )` | A tool for `window.threeditor` and WebMCP, named `threeditor_plugin_<id>_<name>`. |
| `on( signalName, handler )` | Listen to an editor signal until the plugin turns off. |
| `notify( message )` | A short message at the bottom of the window. |
| `onCleanup( fn )` | Run `fn` when the plugin turns off. |
| `plugin`, `apiVersion` | `{ id, name, version, scope, url }`, and the plugin API version (1). `url` is the absolute address the plugin was installed from, if any. Use it to load files that sit next to the plugin, because a project stores the plugin's source and runs it from a blob URL, where `import.meta.url` can't resolve relative paths. |

Change the scene through commands so that Undo works. To keep data with objects, write `userData` with `SetValueCommand`. The data saves with the project and reaches the runtime.

## Plugin UI

Follow this pattern so a plugin looks and behaves like the rest of the editor. `npm run create-plugin` and Plugin Manager → New Plugin start from it, and [`plugins/cloth.js`](../plugins/cloth.js) is the full example.

1. **Keep settings in `userData`.** Per-object settings go in the object's `userData` (`userData.spin`, `userData.cloth`); settings for the whole scene go in the Scene's (`userData.clothWorld`). Change them with `execute( new commands.SetValueCommand( editor, object, 'userData', next ) )` so they undo, save with the project, and reach `runtime()`. Plugin `options` are only for defaults and preferences.
2. **Show them as fields.** Give `addObjectSection` a `fields` list. Each field becomes a row like the editor's own Object, Material and script parameter rows: a label, a key diamond, and a control chosen from the field:

   | Field | Control |
   | --- | --- |
   | `default` is a number | A drag number, with `min`, `max`, `step`, `precision` and `unit`. Add `slider: true` (with `min` and `max`) for a slider beside it. |
   | `default` is `true` or `false` | A switch. |
   | `options: [ values ]` or `{ value: label }` | A dropdown. |
   | `default` is a string | A text field. |

   `path` (such as `'spin.speed'`) is where the value lives in `userData`. `get( object )` and `set( object, value )` replace it for values kept another way, such as a role that adds or removes a whole block. `visible( object )` hides a row that doesn't apply, and `title` is its tooltip.
3. **Make live values keyable.** A field with a `path` gets a key diamond, so it can be keyed, recorded and driven on the Timeline like any property (target kind `userData`). Do this only for values your plugin reads every frame. Mark settings it reads once, such as when a simulation starts, with `keyable: false`.
4. **Show what is what.** `addBadge` marks the objects your plugin uses in the Outliner. `addContextMenuItem` adds and removes the behaviour from the right-click menus. `addToolbarButton` is for one action people repeat, like play/stop.
5. **Keep panels for the whole plugin.** An `addPanel` panel is for actions that aren't about one object (Simulate, Bake, Stop). Per-object settings belong in the section, not the panel.
6. **Read the settings in `runtime()`.** Read them every frame, so keyed and driven values play in Play mode and published pages.

## Runtime API

`runtime( ctx )` runs each time the engine loads the project. That includes Play mode in the editor, published ZIP and HTML pages, standalone project folders, and host apps that call `engine.load( { plugins } )`.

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
- A **system**: `{ start, update( engine, time, delta ), seek, stop, dispose }`. The engine calls it every frame, after scripts. `delta` is in seconds. Restore what you changed in `stop`, so that Play → Stop returns the scene to its authored state.

If one plugin throws an error, the engine reports it and keeps the others running.

## Scopes and permission

| Scope | Saved | Runtime part runs | Use it for |
| --- | --- | --- | --- |
| **Project** | Inside the project, with its source | Yes, in Play and published pages | Behavior the work depends on |
| **Browser** | In this browser's settings | No | Personal editor tools for every project |

Use **Move to Browser** or **Move to Project** in the Plugin Manager to change the scope.

Plugins that you add are trusted. Plugins that arrive inside a project you open run their editor part only after you agree. A prompt asks once, and **Allow** in the Plugin Manager does the same. The runtime part runs in Play mode without asking, as object scripts do.

## Developing a plugin

```sh
node tools/create-plugin.mjs studio.orbit-lights   # writes plugins/orbit-lights.js
node tools/serve.mjs . --port 8000                  # CORS and no caching
```

In the Plugin Manager, add `http://localhost:8000/plugins/orbit-lights.js` with **From URL…**, then press **Watch**. Each save in your code editor reloads the plugin in about a second. The new version replaces the old one's commands, panels, and tools. This also works in the hosted editor, because `tools/serve.mjs` sends CORS headers and `python3 -m http.server` doesn't.

The plugin's source is copied into the project each time it loads, so saved and published projects never depend on your dev server. Press **Download** to save the copy that the project holds.

## Project folders

A project folder is a project as ordinary files:

```
my-show/
  app.json        the scene, settings and plugin list
  index.html      plays app.json on its own
  plugins/*.js    the project's plugins
  assets/…        models, images, video and sound
```

- **Create one:** run `node tools/create-project.mjs my-show --mode installation`. Or open an empty folder with **Plugins → Open Project Folder…**, which saves the current scene there.
- **Edit it in threeditor:** choose **Plugins → Open Project Folder…**. This needs Chrome, Edge, or another Chromium browser, because it uses the File System Access API. **Plugins → Save to “my-show”** writes `app.json` and new assets back. Each project plugin becomes `plugins/<id>.js`, and **Watch** follows that file.
- **Open it by URL:** serve the folder and open `…/threeditor/#file=http://localhost:8000/app.json`. Plugin paths resolve against the folder.
- **Run it:** serve the folder and open `index.html`. It loads the engine from the hosted threeditor by default. Pass `--engine ../threeditor/` to `create-project` to use a local checkout and work offline.

The folder can live in git. `index.html` is written only once, so you can change it.

## Bring an existing project

An existing three.js app can come into threeditor in two ways.

- **Move its setup into a runtime plugin.** Put the code that builds objects, listens to input, and animates into `runtime( { scene, camera, renderer, THREE, engine } )`. Return a system for the per-frame part. threeditor then adds the timeline, scripts, recording, projection mapping, presentation modes, and publishing. Model the scene in the editor and keep procedural parts in the plugin.
- **Keep your app and embed the engine.** Load an editor project into your own renderer and loop with `Engine` and `parseProject`, passing `plugins: project.plugins` to `engine.load`. See [Engine](../engine/ENGINE.md) and the [embed demo](../demos/engine-embed/).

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

The editor's [agent API](development.md#agent-api-and-webmcp) covers plugins:

| Tool | Purpose |
| --- | --- |
| `threeditor_plugin_list` | Installed plugins, with scope, status, and options. |
| `threeditor_plugin_install` | Add a plugin from `source` or `url`, in project or browser scope. |
| `threeditor_plugin_update` | Turn a plugin on or off, set options, change its scope, reload it, watch it, or allow it. |
| `threeditor_plugin_remove`, `threeditor_plugin_source` | Remove a plugin, or read its source. |
| `threeditor_presentation_get` / `_set` | The presentation mode and its overrides. |
| `threeditor_project_folder` | Folder status, or save to the open folder. |

Tools that plugins add with `ctx.addTool` register with WebMCP while the plugin is on and unregister when it turns off. An agent can write a plugin, install it with `threeditor_plugin_install`, call its tools, and render the result with `threeditor_render`.

## Example: Shrinkwrap

[`plugins/shrinkwrap.js`](../plugins/shrinkwrap.js) wraps one mesh onto the surface of another. It is built only on this API and serves as the plugin system's end-to-end test.

- **Editor:** the **Shrinkwrap…** panel offers **Wrap**, an undoable bake with `SetGeometryCommand`, and **Link**, which stores `userData.shrinkwrap` on the mesh. The command **Shrinkwrap Selected onto Active** wraps the selected meshes onto the one selected last. The tool `threeditor_plugin_example_shrinkwrap_wrap` does the same for agents.
- **Runtime:** linked meshes stay wrapped in Play mode and published pages while either object moves, and return to their rest shape on Stop.
- **Modes:** `nearest` moves each vertex to the closest surface point. `project` casts along the vertex normal in both directions and falls back to nearest. `offset` lifts vertices off the surface and `strength` blends from the rest shape.

`test/plugins.test.mjs` runs it through the engine with no browser.

## Example: Cloth

[`plugins/cloth.js`](../plugins/cloth.js) simulates any mesh or pencil stroke as cloth. It uses [three-drape](https://github.com/serdarozturk/three-drape), a WebGPU port of NeDO, the Neural Deformable Optimizer, in which a small trained network solves each implicit cloth step. It shows how a plugin can bring a large library with it.

- **Editor:** each mesh's role (cloth, collider or neither) and its settings live in `userData.cloth` or `userData.clothCollider`. The plugin shows them in every place the API offers:
  - **Properties → Plugins:** a Cloth section for the selected mesh. It sets the role, and for cloth a material preset (silk, cotton, denim, rubber) with its density, stretch, area and bend stiffness and friction, its own collision radius, the pin and pin amount; for a collider, its margin. Changing a value makes the material Custom; picking a preset again clears the mesh's own values. With the Scene selected, three sections set the rest of three-drape: Cloth World (wind, wind angle, air drag, gravity, damping, floor), Cloth Contact (collision radius and stiffness, face contact, sticky friction, friction slip, self-collision and its radius and stiffness) and Cloth Solver (time step, max substeps, iterations, smoothing, fall start). NeDO reads all of these every step, so they change while the cloth moves and can be keyed and driven. Pin, pin amount, margin and floor apply when the simulation starts. The ranges stay near the presets, since the network was trained on fabric.
  - **Outliner:** a cloth or collider glyph after each marked object's name, with its settings as a tooltip.
  - **Right-click menus:** Mark as Cloth, Mark as Cloth Collider, Unmark Cloth, and Simulate or Stop Cloth.
  - **Tool strip:** a play/stop button while the scene has cloth.
  - **Cloth… panel (Plugins menu):** the whole-simulation actions: Simulate, Reset, Bake and Stop, plus buttons to mark the selection, with the material and pin those get.

  **Bake** keeps the current shape as an undoable `SetGeometryCommand`. Agents get `threeditor_plugin_example_cloth_mark` and `threeditor_plugin_example_cloth_simulate`.
- **Runtime:** marked cloth simulates in Play mode and published pages, and returns to its authored shape on Stop. The simulation writes into a private copy of each geometry.
- **Pins:** `top`, `bottom`, `left` and `right` hold a band of vertices along that side of the bounding box. `ends` holds the first and last vertices of the position list, which are where a pencil stroke starts and ends.
- **Library:** `plugins/vendor/three-drape/` holds the solver as one ES module and its weights (118 KB), loaded the first time something is simulated. They are found next to the plugin's own address, or on the hosted site when the plugin was pasted in as source.
- **Limits:** it needs WebGPU, so it works in recent Chrome and Edge. Without WebGPU the cloth stays still. Units are metres and gravity is 9.81, so scale large scenes down or expect slow motion. Each cloth's start shape is its rest shape, so a crumpled mesh keeps its folds.

`test/cloth.test.mjs` drops a sheet onto a box with three-drape's CPU solver.
