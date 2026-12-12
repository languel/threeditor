# Example add-ons

Add-ons for threeditor. Cloth and Shrinkwrap are listed in **File → Add-on Manager…**; tick one to turn it on. Load any other with **+ → From URL…**, using its address on the site, for example `https://languel.github.io/threeditor/addons/shrinkwrap.js`.

| Add-on | What it shows |
| --- | --- |
| [cloth.js](cloth.js) | Any mesh or pencil stroke becomes cloth, simulated by NeDO on WebGPU. It shows how an add-on brings a library and data with it: [vendor/three-drape/](vendor/three-drape/) holds the solver and its weights, loaded on first use. |
| [shrinkwrap.js](shrinkwrap.js) | It wraps one mesh onto another. The editor half has a panel, a command, an agent tool, and undoable bakes. The runtime half keeps linked meshes wrapped while objects move. |

[docs/addons.md](../docs/addons.md) explains the format. Start a new add-on with `node tools/create-addon.mjs your.id`.
