"""Reads the StayStill recordings of people waiting. Metres and seconds; Y up, Z the way the person faces, X their left.

A recording is a dict: rate, and per joint name its world position [frames, 3]; `ok` marks the frames that are not
torn: markerless capture loses a limb now and then, and a joint that flies is no movement of a person.
"""
import glob
import os
import re

import numpy as np

DATA = os.environ.get('MOTION_DATA', 'motion')  # the folder of the recordings, docs/SOURCES.md
RATE = 30
NAMES = {'pelvis': 'pelvis', 'thigh': 'hip', 'shin': 'knee', 'foot': 'ankle', 'upper_arm': 'shoulder', 'forearm': 'elbow', 'hand': 'wrist'}


def rotations(d):
    a = np.radians(d)
    s, c = np.sin(a), np.cos(a)
    o, z = np.ones(len(a)), np.zeros(len(a))
    x = np.stack([o, z, z, z, c[:, 0], -s[:, 0], z, s[:, 0], c[:, 0]], -1).reshape(-1, 3, 3)
    y = np.stack([c[:, 1], z, s[:, 1], z, o, z, -s[:, 1], z, c[:, 1]], -1).reshape(-1, 3, 3)
    w = np.stack([c[:, 2], -s[:, 2], z, s[:, 2], c[:, 2], z, z, z, o], -1).reshape(-1, 3, 3)
    return x @ y @ w


def bvh(path):
    head, body = open(path).read().split('MOTION')
    data = np.array([line.split() for line in body.strip().split('\n')[2:]], float)
    at, turn, stack, k, name = {}, {}, [], 0, None
    for line in head.split('\n'):
        w = line.split()
        if not w:
            continue
        if w[0] in ('ROOT', 'JOINT', 'End'):
            name = w[1] if w[0] != 'End' else f'{stack[-1]}/end'
        elif w[0] == '{':
            stack.append(name)
        elif w[0] == '}':
            stack.pop()
        elif w[0] == 'OFFSET':
            up = stack[-2] if len(stack) > 1 else None
            off = np.array(w[1:], float)
            at[name] = at[up] + turn[up] @ off if up else None
            if name.endswith('/end'):
                continue
        elif w[0] == 'CHANNELS':
            if w[1] == '6':
                assert w[2:] == ['Xposition', 'Yposition', 'Zposition', 'Xrotation', 'Yrotation', 'Zrotation']
                at[name], k = data[:, :3], 3
            assert w[-3:] == ['Xrotation', 'Yrotation', 'Zrotation']
            here = rotations(data[:, k:k + 3])
            turn[name] = turn[stack[-2]] @ here if len(stack) > 1 else here
            k += 3
    return at, turn


def smooth(a, cut, rate=RATE):
    """Zero-lag low-pass by a Gaussian with half its power at `cut` hertz."""
    s = rate * 0.1325 / cut
    n = int(np.ceil(4 * s))
    w = np.exp(-0.5 * (np.arange(-n, n + 1) / s) ** 2)
    w /= w.sum()
    b = np.asarray(a, float).reshape(len(a), -1)
    b = np.concatenate([np.repeat(b[:1], n, 0), b, np.repeat(b[-1:], n, 0)])
    return np.stack([np.convolve(b[:, i], w, 'valid') for i in range(b.shape[1])], -1).reshape(np.shape(a))


def recording(path):
    at, turn = bvh(path)
    rec = {'rate': RATE, 'who': int(re.findall(r'\d+', os.path.basename(path))[0])}
    for name, p in at.items():
        base, _, side = name.removesuffix('/end').partition('.')
        side = {'L': '_l', 'R': '_r'}.get(side[-1:], '')
        if name.endswith('/end'):
            tip = {'foot': 'toe', 'heel': 'heel', 'face': 'nose'}.get(base)
            if tip:
                rec[tip + side] = p
        elif base in NAMES:
            rec[NAMES[base] + side] = p
        elif name in ('spine.001', 'neck', 'face'):
            rec[{'spine.001': 'waist', 'neck': 'neck', 'face': 'head'}[name]] = p
    rec['R_head'] = turn['face']
    joints = [k for k in rec if k not in ('rate', 'who', 'R_head')]
    fast = np.zeros(len(rec['pelvis']), bool)
    for k in joints:
        v = np.linalg.norm(np.gradient(smooth(rec[k], 10), axis=0), axis=1) * RATE
        fast |= v > (4.0 if k.startswith(('wrist', 'elbow')) else 2.0)
    rec['ok'] = np.convolve(fast, np.ones(9), 'same') < 0.5
    return rec


def everyone(kind='idle', only=None):
    for path in sorted(glob.glob(f'{DATA}/wait-staystill/files/freemocap/{kind}/*.bvh')):
        if only is None or int(re.findall(r'\d+', os.path.basename(path))[0]) in only:
            yield recording(path)
