# three-drape (vendored)

[three-drape](https://github.com/serdarozturk/three-drape) is Serdar Öztürk's port of NeDO, the Neural Deformable Optimizer, to WebGPU for three.js. It is licensed under Apache 2.0; see [LICENSE](LICENSE) and [NOTICE](NOTICE). The [Cloth plugin](../../cloth.js) uses it.

| File | What it is |
| --- | --- |
| `drape.module.js` | The library as one ES module. It imports only `three`. |
| `nedo-48.bin` | The 48-wide network that three-drape's demos load, unchanged. |

To rebuild it from upstream source (commit `4628a8e` was used):

```bash
git clone https://github.com/serdarozturk/three-drape.git
```

```bash
cd three-drape && bun build src/index.ts --format=esm --target=browser --external three --outfile drape.module.js
```

Then copy `drape.module.js`, `public/nedo-48.bin`, `LICENSE` and `NOTICE` here, and keep the header comment at the top of `drape.module.js`.
