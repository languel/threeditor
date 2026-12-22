# Kimodo for the Motion Director

[Back to threeditor](../../README.md) · [Motion Director](../../docs/addons.md#motion-director)

`server.py` runs [NVIDIA Kimodo](https://github.com/nv-tlabs/kimodo) on your computer and answers the Motion Director add-on. It accepts connections from this computer only, and only from local pages and the hosted editor. Pass `--origin https://example.org` to let another site use it.

The default text encoder is [kimodo-qwen-adapter](https://github.com/ubaada/kimodo-qwen-adapter), a community replacement for Kimodo's Llama 3 encoder. It downloads about 1.3 GB instead of 16 GB, and its author reports 2.4 GB of GPU memory in total instead of 17 GB.

The add-on and this server have been tested with Kimodo's skeleton, constraint loader and BVH writer, but not yet with the model itself. Running on a Mac is untested.

## Set up

Put both projects next to your threeditor folder:

```sh
git clone https://github.com/nv-tlabs/kimodo ../kimodo
git clone https://github.com/ubaada/kimodo-qwen-adapter ../kimodo-qwen-adapter
python3 -m venv ../kimodo-env
../kimodo-env/bin/pip install 'torch==2.14.1' 'transformers==5.1.0' 'peft>=0.18' hydra-core omegaconf numpy scipy einops tqdm pydantic filelock 'urllib3>=2.6.3' sentencepiece bvhio
```

Kimodo doesn't load in PyTorch 2.16, which removed `torch.jit.script`. This setup reads Kimodo from its folder, so there is nothing to compile. `--clean-feet` is the exception. It needs Kimodo's own installer, which builds a C++ module.

## Run

```sh
PYTHONPATH=../kimodo ../kimodo-env/bin/python tools/kimodo/server.py --adapter ../kimodo-qwen-adapter
```

The first run downloads the weights from Hugging Face. When it prints `Kimodo is ready`, open the editor, go to **N → Motion → Takes**, set **Model** to **Kimodo, on this computer** and click **Generate take**.

| Option | |
| --- | --- |
| `--device`, `--encoder-device` | `cuda` or `cpu`. The default is `cuda` when there is one. On a Mac, try `--encoder-device mps`. |
| `--encoder llama` | Kimodo's original encoder, if you already have it. `--adapter` isn't needed then. |
| `--steps 50` | More steps are slower and can be cleaner. |
| `--port 5330` | Change the add-on's **Kimodo address** in the Add-on Manager to match. |

## Licenses

The Kimodo code and the adapter are Apache-2.0. Kimodo's SOMA weights use the [NVIDIA Open Model License](https://huggingface.co/nvidia/Kimodo-SOMA-RP-v1.2). The adapter was trained to imitate an encoder built on Meta's Llama 3, and its page doesn't say whether Llama terms carry over. None of these files are part of threeditor.
