"""One recording as curves of our own joints: what the engine is asked for, and what is laid on top of its pose.

Degrees, except `left` (share of the weight on the left foot) and `ahead` (centre of mass ahead of the ankles, metres).
The tilt of the hips is left out: the capture reads the loaded hip too low and pulls its foot through the floor
with it (correlation -0.9 between the weight and the height of a planted foot). The engine knows where the hips are.
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from measure import centre, share, side_by_side  # noqa: E402
from read import RATE, smooth  # noqa: E402

deg = np.degrees


def unit(v):
    return v / np.linalg.norm(v, axis=-1, keepdims=True)


def axes(left, up):
    """Columns left, up, ahead, `up` kept exactly."""
    y = unit(up)
    z = unit(np.cross(left, y))
    return np.stack([np.cross(y, z), y, z], -1)


def trunk_angles(R):
    """twist, flex, side of ry(twist) rx(flex) rz(-side), as src/body/joints.ts turns a trunk."""
    return deg(np.unwrap(np.arctan2(R[:, 0, 2], R[:, 2, 2]))), deg(np.arcsin(np.clip(-R[:, 1, 2], -1, 1))), deg(-np.arctan2(R[:, 1, 0], R[:, 1, 1]))


def arm_angles(chest, shoulder, elbow, wrist, sign):
    """flex, abd, rot and elbow of src/body/joints.ts."""
    u = np.einsum('fji,fj->fi', chest, unit(elbow - shoulder))
    f = np.einsum('fji,fj->fi', chest, unit(wrist - elbow))
    abd, flex = np.arcsin(np.clip(sign * u[:, 0], -1, 1)), np.arctan2(u[:, 2], -u[:, 1])
    # the forearm in the frame of the raised arm: undo the raise ahead, then the one aside
    y, z = f[:, 1] * np.cos(flex) - f[:, 2] * np.sin(flex), f[:, 1] * np.sin(flex) + f[:, 2] * np.cos(flex)
    a = sign * abd
    x, y = f[:, 0] * np.cos(a) + y * np.sin(a), -f[:, 0] * np.sin(a) + y * np.cos(a)
    bend = np.arccos(np.clip(-y, -1, 1))
    return deg(flex), deg(abd), deg(np.arctan2(-sign * x, z)), deg(bend)


def curves(rec):
    b, yaw = side_by_side(rec)
    slow = {k: smooth(v, 4) for k, v in rec.items() if isinstance(v, np.ndarray) and v.ndim == 2}
    chest = axes(slow['shoulder_l'] - slow['shoulder_r'], slow['neck'] - slow['pelvis'])
    hips = slow['hip_l'] - slow['hip_r']
    out = {'left': smooth(share(b), 1.5), 'hips': deg(np.unwrap(np.arctan2(-hips[:, 2], hips[:, 0])))}
    out['ahead'] = smooth(centre(b)[:, 2], 1.5)
    out['twist'], out['flex'], out['side'] = trunk_angles(chest)
    n = np.einsum('fji,fj->fi', chest, unit(slow['nose'] - slow['head']))
    out['head yaw'], out['head pitch'] = deg(np.arctan2(n[:, 0], n[:, 2])), deg(np.arcsin(np.clip(n[:, 1], -1, 1)))
    up = np.einsum('fji,fj->fi', chest, unit(slow['head'] - slow['neck']))
    out['head side'] = deg(np.arctan2(up[:, 0], up[:, 1]))
    for s, sign in (('l', 1), ('r', -1)):
        for name, v in zip(('flex', 'abd', 'rot', 'elbow'), arm_angles(chest, slow[f'shoulder_{s}'], slow[f'elbow_{s}'], slow[f'wrist_{s}'], sign)):
            out[f'{s} {name}'] = v
    return out, b
