# threeditor developer setup

[Back to threeditor](../README.md) · [Interactive scenes](interactive-scenes.md)

Run these commands from the repository root.

## Run locally

```sh
python3 -m http.server 5300
```

Open `http://127.0.0.1:5300/` with the trailing slash. The hosted editor runs as static ES modules and loads a few libraries from a CDN. Serve it without COEP or COOP headers.

Try the [Fox woodland demo](../demos/fox-follow/) for an animated character with a Third Person follow camera. Its **Edit scene** link opens the saved project in the editor.

## Agent API and WebMCP

The editor exposes `window.threeditor.list()` for tool descriptions and `await window.threeditor.call(name, args)` for the same operations available through WebMCP. On browsers that implement WebMCP, tools register automatically through `document.modelContext`; inspect `window.threeditor.webmcp` and await `window.threeditor.ready` for registration status. Unsupported browsers still have the page API. WebMCP is a browser interface, not a standalone MCP server or network relay.

For example, `await threeditor.call('threeditor_object_create', { type: 'box', name: 'Test' })` creates an undoable object; `threeditor_state`, `threeditor_code_get`, `threeditor_code_apply`, and `threeditor_render` support code/render tests. Render returns a PNG data URL; WebMCP returns an image content block. Use `threeditor_asset_store` and `threeditor_asset_import_gltf` for base64 GLB/glTF files, `threeditor_script_set` for object scripts, and `threeditor_export` for base64 packaged ZIP/HTML output. `threeditor_commands`/`threeditor_command` expose editor menu actions, while `threeditor_ui_list`/`threeditor_ui_action` expose ordinary interactive controls. UI references can become stale when a panel redraws; list them again. Applying code executes the Scene contents section and replaces the scene objects, as the Script Window does. Project JSON does not itself contain the original source asset files; use the asset tools or editable HTML for those.

Plugins add their own tools while they are on: `threeditor.addTool( { name, description, inputSchema, run, readOnly } )` returns a function that removes the tool, and registration with WebMCP follows. `threeditor_plugin_*`, `threeditor_presentation_*` and `threeditor_project_folder` manage plugins, presentation modes and project folders. See [Plugins and projects](plugins.md).

## Plugins and project tools

```sh
node tools/create-plugin.mjs studio.my-plugin            # plugins/my-plugin.js from the template
node tools/create-project.mjs ../my-show --mode installation  # a standalone project folder
node tools/serve.mjs . --port 8000                        # static server with CORS and no caching
```

`tools/serve.mjs` lets the hosted editor load plugins from `http://localhost` and makes **Watch** see every save. The plugin template lives in `editor/js/PluginTemplate.js` and the standalone page in `editor/js/StandalonePage.js`. Both stay free of DOM and editor imports, so the CLI tools share them. `plugins/` holds example plugins that ship with the site. `test/plugins.test.mjs` runs them, the template, and a scaffolded project through the engine.

## Maintenance

The playback runtime lives in `engine/` and is documented in [ENGINE.md](../engine/ENGINE.md). Run `npm test` to run every test in Node. A resolver hook mirrors the editor's import map.


The node subsystem lives in `editor/js/nodes`. `NodeGraph.js` defines the versioned graph format, typed links, and reusable dataflow planning. `NodeGraphEditor.js` renders nodes and sockets from a domain’s definitions. `GeometryNodes.js` supplies the geometry definitions and CPU evaluator, and the modifier stack owns the source mesh and serialized output. Shader and game-logic domains can supply their own node definitions and execution models using the shared format and editor.

Nodes that define a body domain store a nested graph in `node.body`. The canvas edits that graph in place within the parent graph's undo history. Geometry evaluation compiles each reachable body with the parent. Repeat executes a body within a single evaluation. `GeometrySimulation.js` instead carries state across 60 fixed steps per second in the player and video renderer. The player owns transient buffers and restores frame zero on reset. Use `node tools/build-node-lessons.mjs` to regenerate the node lessons.

`ShaderNodes.js` compiles the same graph format into TSL expressions. The graph lives in ordinary material user data. `ShaderGraphRuntime.js` builds the node material for WebGPU draws and restores the authored material afterward, keeping JSON, material slots, and animation bindings in the existing formats.

`GeometryFields.js` composes scalar functions evaluated against each vertex. **Store Named Attribute** writes their results to a standard Three.js buffer attribute. The shader compiler reads the attribute as a TSL varying so an authored geometry value can drive a material.

`LogicNodes.js` validates data and event links. Immediate feedback is rejected, and Delay breaks a feedback cycle across frames. `LogicRuntime.js` subscribes to the player’s StreamRouter and fires object-local graph instances against the playback scene. Variables, key state, overlap state, and timers belong to that instance. Object references are stored as UUIDs and remapped when their targets are duplicated together.

GitHub Pages deploys the static site when `main` is pushed. The [handoff](../HANDOFF.md) covers the runtime, export paths, verification, and known gaps.

The bundled formatter in `editor/js/libs/code-tools.js` is built from `tools/code-tools-entry.mjs` with Prettier 3.9.10, Terser 5.51.2, and esbuild: `esbuild tools/code-tools-entry.mjs --bundle --minify --format=esm --target=es2020 --legal-comments=inline --outfile=editor/js/libs/code-tools.js`.
