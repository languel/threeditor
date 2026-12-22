# ARDY Mini runtime (vendored)

[ardy-mini](https://github.com/intsuc/ardy-mini) by intsuc runs a small build of NVIDIA's ARDY motion model in the browser on WebGPU. [Motion Director](../../motion-director.js) uses it. The runtime is licensed under Apache 2.0; see [LICENSE](LICENSE) and [NOTICE](NOTICE).

`ardy.module.js` holds the upstream `web/src/runtime` folder and `@huggingface/tokenizers` as one ES module. One line is changed: [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) (MIT) loads its files from jsDelivr.

The model isn't in this repository. A person downloads it from [Hugging Face](https://huggingface.co/intsuc/Llama-3-ARDY-Mini-Core40-Browser) by clicking a button in the add-on. It has its own [terms](https://huggingface.co/intsuc/Llama-3-ARDY-Mini-Core40-Browser/blob/main/MODEL_TERMS.md), which combine the NVIDIA Open Model License and the Meta Llama 3 Community License. Read them before you publish or sell work made with it. The add-on shows the notices they ask for beside the download.

## Rebuild

Commit `5e9ce2d` was used. In `web/src/runtime/sessions.ts`, make `runtimeAssetBaseUrl` return `https://cdn.jsdelivr.net/npm/onnxruntime-web@1.27.0/dist/`. Then save this as `web/entry.ts`:

```ts
export { BrowserArdyRuntime } from "./src/runtime/engine";
export { clearModelCache, fetchModelManifest, inspectModelCache, loadModelAssets, markModelCacheComplete, modelTransportSize } from "./src/runtime/model-assets";
export { preferredModelVariant } from "./src/runtime/model-variant";
export { postprocessMotion } from "./src/runtime/postprocess";
export { getWebGpuCapabilities } from "./src/runtime/sessions";
```

```bash
cd web && npm install --no-save esbuild @huggingface/tokenizers@0.1.3
npx esbuild entry.ts --bundle --format=esm --target=es2022 "--external:https://*" \
  --alias:onnxruntime-web/webgpu=https://cdn.jsdelivr.net/npm/onnxruntime-web@1.27.0/dist/ort.webgpu.bundle.min.mjs \
  --outfile=ardy.module.js
```

Keep the header comment at the top of `ardy.module.js`.
