"""Road C: short real pieces in our own angles, 30 times a second.  python -I -B pieces.py  ->  src/motion/real/data/steps.json and acts.json

Lengths are shares of the leg (thigh + shin) and times are divided by sqrt(leg / g), so that a piece fits another body.
Lengths and angles (radians) are written as whole thousandths.
"""
import json
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # python -I leaves it out
import people
import strides as S

HERE = os.path.dirname(os.path.abspath(__file__))
# kind, trial of the CMU database, from, to (seconds). A stop begins as a foot lands and goes on until the body is quiet;
# a first step begins before the body leaves and ends as a foot lands, with a little more behind it to join from.
PIECES = [
    ('stop', '104_02', 4.23, 7.2), ('stop', '104_19', 4.78, 7.6), ('stop', '136_21', 3.2, 4.95), ('stop', '16_33', 0.62, 2.4), ('stop', '16_34', 0.98, 2.95),
    ('halt', '16_08', 0.27, 2.0), ('halt', '16_57', 0.65, 2.2), ('halt', '104_56', 0.78, 3.1), ('halt', '104_57', 0.78, 3.15),
    # begun and ended standing: down, a moment low, up again. The last goes for a golf ball with the right hand
    ('crouch', '22_14', 0.8, 2.8), ('crouch', '23_14', 0.0, 1.7),
    ('lift', '115_07', 0.45, 1.75), ('lift', '26_10', 0.7, 3.8), ('lift', '115_02', 0.2, 1.5), ('lift', '115_09', 0.45, 1.8),
    ('pick', '64_27', 0.9, 4.6),
    ('start', '104_19', 0.8, 2.97), ('start', '16_31', 0.05, 2.17), ('start', '16_32', 0.45, 2.53), ('start', '69_01', 0.7, 2.8), ('start', '82_08', 8.4, 10.85),
]
# left out: 10_04, whose shoe lands 40 degrees toes up; 104_22 and 113_20, who turn round as they stop; 133, who walks crouched as an act;
# 127_17 and 143_02, who stop out of a run within one step and sit down into it.
STILL = ('crouch', 'lift', 'pick')
STANDING = '16_15 16_16 16_21 16_31 35_01 35_02 69_01 69_02 26_01 104_02'.split()
BODY = ['x', 'height', 'z', 'tilt', 'list', 'turn', 'flex', 'side', 'twist', 'look', 'roll', 'face'] + [f'{n}{s}' for s in 'LR' for n in ('armFlex', 'armAbd', 'armRot', 'elbow')]
FOOT = [f'{n}{s}' for s in 'LR' for n in ('footX', 'footY', 'footZ', 'pitch', 'yaw', 'down')]
BODY_FOOT = BODY + FOOT
HAND = [f'wrist{c}{s}' for s in 'LR' for c in 'XYZ']  # only where the hands have something to do


def piece(kind, name, t0, t1, zero):
    r = people.bvh(name)
    L, rate = S.leg_length(r), r['rate']
    # faces +Z at the start: the way of travel for somebody who moves, the feet for somebody who stands
    down = S.on_floor(r, 0.06, 2.0 if kind == 'halt' else 1.2)
    # a foot shuffled by somebody who has nearly stopped is slow and low, and still moves
    body = np.hypot(*np.gradient(people.smooth(r['pelvis'], rate, 3), axis=0)[:, [0, 2]].T) * rate
    toe = np.linalg.norm(np.gradient(r['toe'], axis=1), axis=-1) * rate
    for s in range(2):
        moving = people.smooth(toe[s][:, None], rate, 8)[:, 0] > np.clip(1.2 * body, 0.35, 9)
        down[s] = np.asarray(down[s]) & ~moving
        # neither a contact nor a lift shorter than a twentieth of a second
        for want in (True, False):
            edge = np.flatnonzero(np.diff(np.r_[0, down[s] == want, 0].astype(int)))
            for i, j in zip(edge[::2], edge[1::2]):
                if j - i < 0.06 * rate and i > 0 and j < len(down[s]):
                    down[s][i:j] = not want
    if kind in ('crouch', 'lift'):
        # the heels may rise and the feet do not leave the floor
        down = [np.ones(len(d), bool) for d in down]
    a, b = int(t0 * rate), min(int(t1 * rate), r['pelvis'].shape[0] - 1)
    hit = lambda k, w: next((s for s in range(2) for i in range(max(1, k - w), min(k + w, len(down[s]))) if down[s][i] and not down[s][i - 1]), None)
    p = r['pelvis']
    go = p[b] - p[a]
    sole = (r['toe'] - r['heel'])[:, a:a + 10].mean((0, 1))
    way = go if np.hypot(go[0], go[2]) > 0.5 and kind not in STILL else sole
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
    # some skeletons of this conversion stand still with the knees bent by thirty degrees and still straighten them in a
    # step. A little of that is taken as legs drawn too long; the rest is added while the body stands on both feet
    quiet = slice(a, a + int(0.15 * rate)) if kind == 'start' else slice(b - int(0.15 * rate), b)
    high = float((of[quiet, 1] - floor).mean())
    L *= np.clip(high / L / 0.985, 0.98, 1)
    missing = max(0, 0.985 - high / L)
    rows = [(of[:, 0] - of[a, 0]) / L, (of[:, 1] - floor) / L, (of[:, 2] - of[a, 2]) / L]
    rows += [q[k] for k in ('tilt', 'list', 'turn', 'flex', 'side', 'twist', 'look', 'roll', 'face')]
    for s in range(2):
        arm = q['arms'][s]
        rows += [arm[0] + np.radians(4), arm[1], arm[2], np.maximum(0.05, arm[3] - np.radians(10))]
    for s in range(2):
        k = r['ankle'][s]
        rows += [(k[:, 0] - of[a, 0]) / L, (k[:, 1] - flat[2 * s + 1]) / L, (k[:, 2] - of[a, 2]) / L, pitch[s] - flat[2 * s], yaw[s], down[s].astype(float)]
    if kind in ('crouch', 'lift'):
        # deep down the foot of these skeletons flips over: between the last sure angles it keeps its heel as high as it was
        for s in range(2):
            v = rows[BODY_FOOT.index(f'pitch{"LR"[s]}')]
            sure = np.flatnonzero(v < 0.06)
            v[:] = np.minimum(0, np.interp(np.arange(len(v)), sure, v[sure]))
    if kind in STILL:
        for s in range(2):
            k = r['wrist'][s]
            rows += [(k[:, 0] - of[a, 0]) / L, (k[:, 1] - floor) / L, (k[:, 2] - of[a, 2]) / L]
    names = BODY_FOOT + HAND[:6 if kind in STILL else 0]
    rows = np.stack(rows)
    # the pelvis of this skeleton reads too upright: a leg behind the body would need more than a hip gives
    rows[BODY.index('tilt')] += np.radians(4)
    rows[BODY.index('flex')] -= np.radians(4)
    t = np.arange(rows.shape[1])
    up = lambda x: x * x * (3 - 2 * x)
    if kind == 'start':
        land = min([i for s in range(2) for i in range(a + 5, b) if down[s][i] and not down[s][i - 1]])
        rows[BODY.index('height')] += missing * (1 - up(np.clip((t - a) / (land - a), 0, 1)))
    if kind in STILL:
        # knees that are never straight in this skeleton are, on both sides of the crouch
        h = rows[BODY.index('height')]
        rows[BODY.index('height')] += missing * np.clip((h - h[a:b].min()) / (h[a] - h[a:b].min()), 0, 1)
    for i, n in enumerate(names):
        if n in ('turn', 'face', 'list', 'twist', 'side', 'roll'):
            rows[i] = np.unwrap(rows[i])
            rows[i] -= 2 * np.pi * np.round(rows[i, a] / 2 / np.pi)
    # a stop is entered by the foot that lands first, a first step is left by the foot that lands last
    foot, tail = hit(a, 10) if kind != 'start' else hit(b, 10), 0.4 * rate if kind == 'start' else 0
    at = np.arange(a, min(b + tail, rows.shape[1] - 1), rate / 30)
    rows = np.stack([v if n.startswith('down') else people.smooth(v[:, None], rate, 7)[:, 0] for n, v in zip(names, rows)])
    out = np.stack([np.interp(at, np.arange(rows.shape[1]), v) for v in rows])
    # a run is braked within its first step, so its speed is the one it comes in with
    w = 0.2 if kind == 'halt' else 0.55
    k = int(w * rate)
    pace = np.hypot(*(p[a + k] - p[a])[[0, 2]]) / w if kind != 'start' else np.hypot(*(p[min(b + 20, len(p) - 1)] - p[b - k + 20])[[0, 2]]) / w
    speed = np.hypot(*np.gradient(people.smooth(p, rate, 3), axis=0)[a:b, [0, 2]].T) * rate
    face = np.degrees(rows[BODY.index('face'), a:b])
    print(kind.ljust(6), name.ljust(7), 'leg', round(L, 2), 's', round((b - a) / rate, 2), 'foot', 'LR'[foot] if foot is not None else '?', 'speed', round(pace, 2), 'last', round(speed[-10:].mean(), 2),
          'aside', round(float(np.ptp(out[0])), 2), 'turn', *(f'{np.degrees(v):.0f}' for v in (rows[BODY.index('turn'), a:b].min(), rows[BODY.index('turn'), a:b].max())),
          'face', *(f'{v:.0f}' for v in (face.min(), face.max())), 'height', out[1].min().round(2), out[1].max().round(2), 'feet', ' '.join(f"{'LR'[s]}{'v' if down[s][i + 1] else '^'}{(i + 1 - a) / rate:.2f}" for i in range(a, b) for s in range(2) if down[s][i + 1] != down[s][i]))
    if kind in STILL:
        # the moment the lower hand is lowest
        low = {'low': round(int(np.argmin(r['wrist'][:, a:b, 1].min(0))) / rate / np.sqrt(L / S.G), 3)}
    else:
        low = {}
    return {'kind': kind, **low, 'foot': 'lr'[foot or 0], 'froude': round(pace / np.sqrt(S.G * L), 3), 'seconds': round((b - a) / rate / np.sqrt(L / S.G), 3),
            'step': round(1 / 30 / np.sqrt(L / S.G), 5), 'rows': np.round(out * 1000).astype(int).tolist()}


if __name__ == '__main__':
    zero = S.zero_of([people.bvh(n) for n in STANDING])
    done = [piece(*v, zero) for v in PIECES]
    for path, names, still in ((f'{HERE}/../../src/motion/real/data/steps.json', BODY + FOOT, False), (f'{HERE}/../../src/motion/real/data/acts.json', BODY + FOOT + HAND, True)):
        text = json.dumps({'names': names, 'pieces': [p for p in done if (p['kind'] in STILL) == still]}, separators=(',', ':'))
        open(path, 'w').write(text)
        print(os.path.basename(path), len(text) / 1000, 'kB')
