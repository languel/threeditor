# Example add-ons

Cloth, GNM Character, Motion Director, Painterly Splat, Shrinkwrap and Walzer are listed in **File → Add-on Manager…**. Tick one to turn it on. Load any other with **+ → From URL…** using its address on the site.

| Add-on | What it shows |
| --- | --- |
| [cloth.js](cloth.js) | Any mesh or pencil stroke becomes cloth, simulated by NeDO on WebGPU. It shows how an add-on brings a library and data with it: [vendor/three-drape/](vendor/three-drape/) holds the solver and its weights, loaded on first use. |
| [gnm-character.js](gnm-character.js) | Makes a character with tracked face shapes and a skeleton from Google's GNM model files. It shows an add-on that reads a large research model once and leaves ordinary scene objects. [How to use it](../docs/addons.md#gnm-character) |
| [motion-director.js](motion-director.js) | Direct generated movement with words, a drawn floor path and poses. It shows an add-on that runs a large model in the browser, after a download you start, or works with a program on your computer. [How to use it](../docs/addons.md#motion-director) |
| [painterly-splat.js](painterly-splat.js) | Paint meshes, Pencil strokes, points and Gaussian scans in WebGL. Press **N → Painterly** for scene settings and object modifiers. [Renderer notes](../docs/addons.md#painterly-splat) |
| [shrinkwrap.js](shrinkwrap.js) | It wraps one mesh onto another. The editor half has a panel, a command, an agent tool, and undoable bakes. The runtime half keeps linked meshes wrapped while objects move. |
| [walzer.js](walzer.js) | Write music as code with [Walzer](https://github.com/DominikScholz/walzer). It shows an add-on that brings a script language of its own, with its colors and code that lights up as it plays. [How to use it](../docs/addons.md#walzer) |

[docs/addons.md](../docs/addons.md) explains the format. Start a new add-on with `node tools/create-addon.mjs your.id`.
