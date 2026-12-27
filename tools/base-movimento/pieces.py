"""Road C: short real pieces in our own angles, 30 times a second.  python -I -B pieces.py  ->  data/pieces.json

Lengths are shares of the leg (thigh + shin) and times are divided by sqrt(leg / g), so that a piece fits another body.
"""
import json
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # python -I leaves it out
import people
import strides as S

HERE = os.path.dirname(os.path.abspath(__file__))
# name: trial of the CMU database, from, to (seconds)
PIECES = {'stop': ('16_08', 0.27, 2.0)}
# looked at and good for later: crouch 22_14 0.75-2.9, box with two hands 115_07 0.3-2.25, one arm 64_27 0.9-4.2
STANDING = '16_15 16_16 16_21 16_31 35_01 35_02 69_01 69_02 26_01 104_02'.split()
BODY = ['x', 'height', 'z', 'tilt', 'list', 'turn', 'flex', 'side', 'twist', 'look', 'roll', 'face'] + [f'{n}{s}' for s in 'LR' for n in ('armFlex', 'armAbd', 'armRot', 'elbow')]
FOOT = [f'{n}{s}' for s in 'LR' for n in ('footX', 'footY', 'footZ', 'pitch', 'yaw', 'down')]


def piece(name, t0, t1, zero):
    r = people.bvh(name)
    L, rate = S.leg_length(r), r['rate']
    # faces +Z at the start: the way of travel for somebody who moves, the feet for somebody who stands
    down = S.on_floor(r, 0.06, 2.0)
    a, b = int(t0 * rate), int(t1 * rate)
    p = r['pelvis']
    go = p[min(b, a + int(0.5 * rate))] - p[a]
    sole = (r['toe'] - r['heel'])[:, a:a + 10].mean((0, 1))
    way = go if np.hypot(go[0], go[2]) > 0.5 else sole
    r = people.turn(r, np.arctan2(way[0], way[2]))
    q = S.angles(r, zero)
    sole = r['toe'] - r['heel']
    # against the way the hips face: a foot swung up behind points past straight down
    face = np.stack([np.sin(q['turn']), np.cos(q['turn'])], -1)
    ahead = (sole[..., [0, 2]] * face).sum(-1)
    pitch = np.unwrap(np.arctan2(sole[..., 1], ahead), axis=1)
    yaw = np.arctan2(sole[..., 0], sole[..., 2])
    for s in range(2):
        # a foot pointing down has no bearing: it keeps the one between before and after
        sure = np.flatnonzero(np.cos(pitch[s]) > 0.6)
        yaw[s] = np.interp(np.arange(len(yaw[s])), sure, np.unwrap(yaw[s][sure]))
    flat = []
    for s in range(2):
        still = down[s] & (np.abs(np.gradient(pitch[s])) * rate < 0.4)
        # the angle and the height a flat foot has: the commonest value while it stands still
        for v in (pitch[s], r['ankle'][s, :, 1]):
            h, e = np.histogram(v[still], 60)
            i = int(np.argmax(np.convolve(h, np.ones(3), 'same')))
            flat.append((e[i] + e[i + 1]) / 2)
    floor = (flat[1] + flat[3]) / 2
    of = r['pelvis']
    rows = [(of[:, 0] - of[a, 0]) / L, (of[:, 1] - floor) / L, (of[:, 2] - of[a, 2]) / L]
    rows += [q[k] for k in ('tilt', 'list', 'turn', 'flex', 'side', 'twist', 'look', 'roll', 'face')]
    for s in range(2):
        arm = q['arms'][s]
        rows += [arm[0] + np.radians(4), arm[1], arm[2], np.maximum(0.05, arm[3] - np.radians(10))]
    for s in range(2):
        k = r['ankle'][s]
        rows += [(k[:, 0] - of[a, 0]) / L, (k[:, 1] - flat[2 * s + 1]) / L, (k[:, 2] - of[a, 2]) / L, pitch[s] - flat[2 * s], yaw[s], down[s].astype(float)]
    rows = np.stack(rows)
    # the pelvis of this skeleton reads too upright: a leg behind the body would need more than a hip gives
    rows[BODY.index('tilt')] += np.radians(4)
    rows[BODY.index('flex')] -= np.radians(4)
    for i, n in enumerate(BODY + FOOT):
        if n in ('turn', 'face', 'list', 'twist', 'side', 'roll'):
            rows[i] = np.unwrap(rows[i])
    at = np.arange(a, b, rate / 30)
    out = np.stack([np.interp(at, np.arange(rows.shape[1]), v) for v in rows])
    print(name, 'leg', round(L, 3), 'seconds', round(len(at) / 30, 2), 'hands apart', round(float(np.linalg.norm(r['wrist'][0] - r['wrist'][1], axis=1)[a:b].min()), 2),
          'height', out[1].min().round(2), out[1].max().round(2))
    return {'step': round(1 / 30 / np.sqrt(L / S.G), 5), 'rows': [[float(f'{x:.4g}') for x in v] for v in out]}


if __name__ == '__main__':
    zero = S.zero_of([people.bvh(n) for n in STANDING])
    out = {'names': BODY + FOOT, 'pieces': {k: piece(*v, zero) for k, v in PIECES.items()}}
    text = json.dumps(out, separators=(',', ':'))
    open(f'{HERE}/data/pieces.json', 'w').write(text)
    print(len(text) / 1000, 'kB')
