# Example plugins

Plugins for threeditor. Load one with **Plugins → Plugin Manager → From URL…**, using its address on the site, for example `https://languel.github.io/threeditor/plugins/shrinkwrap.js`.

| Plugin | What it shows |
| --- | --- |
| [cloth.js](cloth.js) | Any mesh or pencil stroke becomes cloth, simulated by NeDO on WebGPU. It shows how a plugin brings a library and data with it: [vendor/three-drape/](vendor/three-drape/) holds the solver and its weights, loaded on first use. |
| [shrinkwrap.js](shrinkwrap.js) | It wraps one mesh onto another. The editor half has a panel, a command, an agent tool, and undoable bakes. The runtime half keeps linked meshes wrapped while objects move. |

[docs/plugins.md](../docs/plugins.md) explains the format. Start a new plugin with `node tools/create-plugin.mjs your.id`.
