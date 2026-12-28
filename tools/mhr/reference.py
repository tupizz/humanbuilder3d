"""Runs the makers' own Python on random people and poses, so that check.ts can compare our port with it.

python -I reference.py <bases folder>
"""
import pathlib
import sys

import numpy as np
import torch

root = pathlib.Path(sys.argv[1])
sys.path.append(str(root / "mhr/src"))
from mhr import MHR  # noqa: E402

out = root / "flat/reference"
out.mkdir(parents=True, exist_ok=True)
rng = np.random.default_rng(3)
folder = root / "flat/mhr-assets"
folder.mkdir(exist_ok=True)
for source in (root / "mhr/common/rig.npz", root / "mhr/lod3/lod3.npz"):
    if not (folder / source.name).exists():
        (folder / source.name).symlink_to(source)
model = MHR.from_files(folder=folder, device="cpu", lod=3)
identity = rng.normal(size=45).astype(np.float32)
parameters = np.zeros(204, np.float32)
parameters[:136] = rng.normal(size=136) * 0.4
parameters[139:154] = rng.normal(size=15) * 0.1
vertices, _ = model(torch.tensor(identity)[None], torch.tensor(parameters)[None], None)
for name, value in (("mhr-identity", identity), ("mhr-parameters", parameters), ("mhr-vertices", vertices[0].numpy() / 100)):
    value.astype(np.float32).tofile(out / f"{name}.bin")
