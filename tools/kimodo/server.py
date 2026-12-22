"""Serve NVIDIA Kimodo to threeditor's Motion Director add-on, on this computer only.

    python tools/kimodo/server.py --adapter ../kimodo-qwen-adapter

GET  /health    {"ok": true, "model": ..., "encoder": ...}
GET  /skeleton  {"bvh": T-pose BVH, "joints": [names], "hips": standing hip height in metres}
POST /generate  {"prompt", "frames", "seed", "heading", "constraints"} -> BVH in centimetres

`constraints` is Kimodo's own JSON format, in metres from the take's starting point:
https://github.com/nv-tlabs/kimodo/blob/main/docs/source/user_guide/constraints.md
See README.md in this folder for setup.
"""

from __future__ import annotations

import argparse
import copy
import json
import re
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

FPS = 30
MAX_FRAMES = 300  # Kimodo was trained on motions of up to 10 seconds.
MAX_BODY = 8_000_000
LOCAL_PAGE = re.compile(r"https?://(localhost|127\.0\.0\.1)(:\d+)?")


def to_bvh(local_rots, roots, skeleton) -> str:
    from kimodo.exports.bvh import motion_to_bvh

    return motion_to_bvh(local_rots, roots, skeleton=skeleton, fps=FPS, standard_tpose=True)


def skeleton_info(skeleton) -> dict:
    """Kimodo's 77-joint skeleton in its T-pose, and how high its hips stand."""
    import numpy as np
    import torch

    skin = np.load(Path(skeleton.folder) / "skin_standard.npz")
    hips = float(skin["bind_rig_transform"][0, 1, 3] - skin["bind_vertices"][:, 1].min())
    rest = torch.eye(3).repeat(2, skeleton.nbjoints, 1, 1)
    bvh = to_bvh(rest, torch.tensor([[0.0, hips, 0.0]] * 2), skeleton)
    return {"bvh": bvh, "joints": list(skeleton.bone_order_names), "hips": hips}


class Kimodo:
    def __init__(self, args):
        import torch
        from kimodo import load_model

        device = args.device or ("cuda" if torch.cuda.is_available() else "cpu")
        encoder = None
        if args.encoder == "qwen":
            sys.path.insert(0, str(args.adapter.resolve()))
            from kimodo_qwen_encoder import QwenKimodoEncoder

            encoder = QwenKimodoEncoder.from_pretrained("ubaada/kimodo-qwen3-0.6b-adapter", device=args.encoder_device or device)
        self.model = load_model(args.model, device=device, text_encoder=encoder)
        if encoder is not None and device.startswith("cuda"):
            from kimodo_qwen_encoder import quantize_kimodo

            self.model = quantize_kimodo(self.model, "bf16", device)
        self.name, self.encoder = args.model, args.encoder
        self.steps, self.clean_feet = args.steps, args.clean_feet
        # A copy, because the model keeps using its own skeleton on the GPU.
        self.skeleton = copy.deepcopy(self.model.output_skeleton).to("cpu")
        self.info = skeleton_info(self.skeleton)

    def generate(self, prompt, frames, seed, heading, constraints) -> str:
        from kimodo.constraints import load_constraints_lst
        from kimodo.tools import seed_everything

        seed_everything(seed)
        out = self.model(
            prompt,
            frames,
            constraint_lst=load_constraints_lst(constraints, self.model.skeleton),
            num_denoising_steps=self.steps,
            first_heading_angle=heading,
            post_processing=self.clean_feet,
        )
        rots, roots = out["local_rot_mats"].float().cpu(), out["root_positions"].float().cpu()
        return to_bvh(rots, roots, self.skeleton)


def check(body: dict) -> dict:
    """Reject a request Kimodo can't answer, in words the artist will see."""
    frames, constraints = body.get("frames"), body.get("constraints", [])
    if not isinstance(body.get("prompt", ""), str) or len(body.get("prompt", "")) > 1000:
        raise ValueError("Use a prompt of up to 1000 characters.")
    if not isinstance(frames, int) or not FPS <= frames <= MAX_FRAMES:
        raise ValueError(f"Choose a length from 1 to {MAX_FRAMES // FPS} seconds.")
    if not isinstance(constraints, list) or any(
        not isinstance(c, dict) or not c.get("frame_indices") or not all(0 <= i < frames for i in c["frame_indices"]) for c in constraints
    ):
        raise ValueError("A pose or path point falls outside the take.")
    return {
        "prompt": body.get("prompt", ""),
        "frames": frames,
        "seed": int(body.get("seed", 0)),
        "heading": float(body.get("heading", 0)),
        "constraints": constraints,
    }


def make_server(kimodo, port: int, origins=()) -> ThreadingHTTPServer:
    lock = threading.Lock()

    class Handler(BaseHTTPRequestHandler):
        def allowed(self):
            origin = self.headers.get("Origin")
            return origin is None or origin in origins or LOCAL_PAGE.fullmatch(origin) is not None

        def reply(self, code, body="", kind="text/plain"):
            data = body.encode()
            self.send_response(code)
            origin = self.headers.get("Origin")
            if origin and self.allowed():
                self.send_header("Access-Control-Allow-Origin", origin)
                self.send_header("Access-Control-Allow-Headers", "Content-Type")
                self.send_header("Access-Control-Allow-Private-Network", "true")
                self.send_header("Vary", "Origin")
            self.send_header("Content-Type", f"{kind}; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_OPTIONS(self):
            self.reply(204 if self.allowed() else 403)

        def do_GET(self):
            if not self.allowed():
                return self.reply(403, "This page may not use Kimodo.")
            if self.path == "/health":
                return self.reply(200, json.dumps({"ok": True, "model": kimodo.name, "encoder": kimodo.encoder}), "application/json")
            if self.path == "/skeleton":
                return self.reply(200, json.dumps(kimodo.info), "application/json")
            self.reply(404, "Not found.")

        def do_POST(self):
            if not self.allowed():
                return self.reply(403, "This page may not use Kimodo.")
            if self.path != "/generate":
                return self.reply(404, "Not found.")
            size = int(self.headers.get("Content-Length") or 0)
            if not 0 < size <= MAX_BODY:
                return self.reply(413, "The direction is too large.")
            try:
                request = check(json.loads(self.rfile.read(size)))
            except (ValueError, TypeError, AttributeError) as error:
                return self.reply(400, str(error))
            if not lock.acquire(blocking=False):
                return self.reply(409, "Kimodo is already working on a take.")
            try:
                bvh = kimodo.generate(**request)
            except Exception as error:  # Shown in the editor; the terminal keeps the details.
                self.log_error("generation failed: %r", error)
                return self.reply(500, f"Kimodo couldn’t make this take: {error}")
            finally:
                lock.release()
            self.reply(200, bvh)

    return ThreadingHTTPServer(("127.0.0.1", port), Handler)


def main():
    parser = argparse.ArgumentParser(description="Serve Kimodo to threeditor on this computer.")
    parser.add_argument("--encoder", choices=["qwen", "llama"], default="qwen", help="text encoder (default: the compact qwen adapter)")
    parser.add_argument("--adapter", type=Path, help="folder of the kimodo-qwen-adapter checkout")
    parser.add_argument("--model", default="Kimodo-SOMA-RP-v1.2")
    parser.add_argument("--device", help="cuda or cpu for the motion model (default: cuda when present)")
    parser.add_argument("--encoder-device", help="device for the qwen encoder (default: same as --device)")
    parser.add_argument("--steps", type=int, default=50, help="denoising steps")
    parser.add_argument("--clean-feet", action="store_true", help="run Kimodo's foot and constraint cleanup")
    parser.add_argument("--port", type=int, default=5330)
    parser.add_argument("--origin", action="append", default=["https://languel.github.io"], help="another site that may use this server")
    args = parser.parse_args()
    if args.encoder == "qwen" and not (args.adapter and (args.adapter / "kimodo_qwen_encoder.py").exists()):
        parser.error("--adapter must point to a kimodo-qwen-adapter checkout. See tools/kimodo/README.md.")
    server = make_server(Kimodo(args), args.port, args.origin)
    print(f"Kimodo is ready at http://127.0.0.1:{args.port}")
    server.serve_forever()


if __name__ == "__main__":
    main()
