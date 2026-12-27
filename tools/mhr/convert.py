"""Based on MHR, Copyright (c) Meta Platforms, Inc. and affiliates, Apache 2.0 (docs/licences/mhr.txt).

Turns the released .npz files into flat arrays that Node can read. No pickle, no code from the models.

python -I convert.py <bases folder>   ->  <bases folder>/flat/{mhr-rig,mhr-lod2,mhr-lod3}/
"""
import json
import pathlib
import sys

import numpy as np

root = pathlib.Path(sys.argv[1])
KINDS = {"f": np.float32, "i": np.int32, "u": np.uint32}


def save(name, arrays, extra=None):
    folder = root / "flat" / name
    folder.mkdir(parents=True, exist_ok=True)
    index = {"arrays": {}, **(extra or {})}
    for key, value in arrays.items():
        value = np.ascontiguousarray(value, KINDS[np.asarray(value).dtype.kind])
        value.tofile(folder / f"{key}.bin")
        index["arrays"][key] = {"type": value.dtype.kind, "shape": value.shape}
    (folder / "index.json").write_text(json.dumps(index))


def top(weights, count):
    order = np.argsort(-weights, axis=1, kind="stable")[:, :count]
    picked = np.take_along_axis(weights, order, 1)
    print(f"  weight lost by keeping {count} bones: worst {1 - picked.sum(1).min():.4f}")
    return order.astype(np.int32), picked / picked.sum(1, keepdims=True)


def mhr():
    with np.load(root / "mhr/common/rig.npz", allow_pickle=False) as d:
        order = np.lexsort((d["0.sparse_indices"][1], d["0.sparse_indices"][0]))
        save("mhr-rig", {
            "transform": d["parameter_transform"][:, :204], "offsets": d["joint_offsets"], "prerotations": d["joint_prerotations"],
            "parents": d["joint_parents"], "inverseBind": d["inverse_bind_pose"],
            "mlpOut": d["0.sparse_indices"][0][order], "mlpIn": d["0.sparse_indices"][1][order], "mlpWeight": d["0.sparse_weight"][order],
            "limitMin": d["limit_min"], "limitMax": d["limit_max"], "limitIndex": d["limit_parameter_index"],
        }, {"joints": d["joint_names"].tolist(), "parameters": d["parameter_names"][:204].tolist()})
    for lod in (2, 3):
        with np.load(root / f"mhr/lod{lod}/lod{lod}.npz", allow_pickle=False) as d:
            blend = d["corrective_blendshapes"]
            touched = np.abs(blend).max(2) > 1e-3  # a hundredth of a millimetre
            start = np.concatenate([[0], np.cumsum(touched.sum(1))])
            component, vertex = np.nonzero(touched)
            index, weight = top(d["skin_weights"], 4)
            save(f"mhr-lod{lod}", {
                "base": d["base_shape"], "identity": d["shape_vectors"][:45], "triangles": d["faces"],
                "skinIndex": np.take_along_axis(d["skin_indices"], index, 1), "skinWeight": weight,
                "correctiveStart": start, "correctiveVertex": vertex, "correctiveDelta": blend[component, vertex],
            })


mhr()
