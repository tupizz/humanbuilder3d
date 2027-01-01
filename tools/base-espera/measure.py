"""MOTION_DATA=<folder> python -I -B measure.py: what people do while they wait, person by person and all together."""
import json
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from read import RATE, everyone, smooth  # noqa: E402

# shares of the body's mass and where they sit between two joints, from the near one (de Leva 1996, men and women averaged)
MASS = [('hip', 'knee', 0.145, 0.38), ('knee', 'ankle', 0.0457, 0.442), ('shoulder', 'elbow', 0.0263, 0.576), ('elbow', 'wrist', 0.015, 0.457), ('wrist', 'wrist', 0.006, 0)]
FOOT, HEAD, TRUNK = 0.0133, 0.068, 0.430


def side_by_side(rec):
    """The recording seen from the middle of the feet: every joint as (left, up, ahead) of where the pelvis faces."""
    d = smooth(rec['hip_l'] - rec['hip_r'], 1)
    yaw = np.arctan2(-d[:, 2], d[:, 0])
    c, s = np.cos(yaw), np.sin(yaw)
    middle = (rec['ankle_l'] + rec['ankle_r']) / 2 * [1, 0, 1]
    out = {}
    for k, p in rec.items():
        if k in ('rate', 'who', 'ok', 'R_head'):
            continue
        x, y, z = (p - middle).T
        out[k] = np.stack([x * c - z * s, y, x * s + z * c], -1)
    return out, yaw


def centre(b):
    total = sum(m * ((1 - f) * b[f'{p}_{s}'] + f * b[f'{d}_{s}']) for p, d, m, f in MASS for s in 'lr')
    total = total + sum(FOOT * (b[f'heel_{s}'] + b[f'toe_{s}']) / 2 for s in 'lr') + HEAD * b['head']
    hips, neck = (b['hip_l'] + b['hip_r']) / 2, b['neck']
    whole = 2 * sum(m for _, _, m, _ in MASS) + 2 * FOOT + HEAD + TRUNK
    return (total + TRUNK * (0.45 * neck + 0.55 * hips)) / whole


def share(b):
    """How much of the weight is on the left foot, from where the centre of mass is over the line between the ankles."""
    c, l, r = centre(b)[:, [0, 2]], b['ankle_l'][:, [0, 2]], b['ankle_r'][:, [0, 2]]
    d = l - r
    return ((c - r) * d).sum(1) / (d * d).sum(1)


def moves(x, least, still):
    """Every passage of a curve from one level to another: (start, end, change). A level holds when it moves less than `still` a second."""
    v = np.gradient(x) * RATE
    going, out, i = np.abs(v) > still, [], 0
    while i < len(x):
        if not going[i]:
            i += 1
            continue
        j = i
        while j + 1 < len(x) and going[j + 1] and v[j + 1] * v[i] > 0:
            j += 1
        if out and i - out[-1][1] < 0.35 * RATE and (x[j] - x[i]) * out[-1][2] > 0:
            out[-1] = (out[-1][0], j, x[j] - x[out[-1][0]])
        else:
            out.append((i, j, x[j] - x[i]))
        i = j + 1
    return [m for m in out if abs(m[2]) >= least]


def steps(b, rec):
    """Times a foot was put somewhere else: (start, end, side, metres)."""
    out = []
    for s in 'lr':
        p = smooth(rec[f'ankle_{s}'], 4)
        v = np.linalg.norm(np.gradient(p, axis=0), axis=1) * RATE > 0.12
        i = 0
        while i < len(v):
            if not v[i]:
                i += 1
                continue
            j = i
            while j + 1 < len(v) and v[j + 1:j + 5].any():
                j += 1
            far = float(np.hypot(*(p[j] - p[i])[[0, 2]]))
            if far > 0.03 and j - i > 4:
                out.append((i, j, s, far))
            i = j + 1
    return sorted(out)


def arms(b):
    """Where each hand is, frame by frame, by name."""
    names = {}
    hips, high = (b['hip_l'] + b['hip_r']) / 2, (b['shoulder_l'][:, 1] + b['shoulder_r'][:, 1]) / 2
    trunk = high - hips[:, 1]
    apart = np.linalg.norm(b['wrist_l'] - b['wrist_r'], axis=1)
    for s, o, sign in (('l', 'r', 1), ('r', 'l', -1)):
        w, e, u = b[f'wrist_{s}'], b[f'elbow_{s}'], b[f'shoulder_{s}']
        up = (w[:, 1] - hips[:, 1]) / trunk  # 0 at the hips, 1 at the shoulders
        out, ahead = (w[:, 0] - hips[:, 0]) * sign, w[:, 2] - hips[:, 2]
        a, f = u - e, w - e
        bend = 180 - np.degrees(np.arccos(np.clip((a * f).sum(1) / np.linalg.norm(a, axis=1) / np.linalg.norm(f, axis=1), -1, 1)))
        name = np.full(len(w), 'hang', object)
        name[bend > 50] = 'raised'
        name[(up < 0.35) & (ahead < -0.06) & (out < 0.13)] = 'behind'
        name[(apart < 0.22) & (ahead > 0.05) & (up < 0.42)] = 'held in front'
        name[(bend > 50) & (up > -0.05) & (up < 0.42) & (out > 0.12) & ((e[:, 0] - u[:, 0]) * sign > 0.08) & (apart > 0.22)] = 'on the hip'
        name[(up >= 0.35) & (up < 0.95) & (out < 0.08) & (b[f'wrist_{o}'][:, 1] > hips[:, 1] + 0.3 * trunk) & (bend > 60)] = 'crossed'
        name[np.linalg.norm(w - b['nose'], axis=1) < 0.24] = 'at the face'
        names[s] = name
    return names


def runs(name, least=0.7):
    """Stretches of the same word, those shorter than `least` seconds given to the one before."""
    out = []
    for i, n in enumerate(name):
        if out and out[-1][0] == n:
            out[-1][2] = i + 1
        else:
            out.append([n, i, i + 1])
    kept = []
    for r in out:
        if kept and (r[2] - r[1] < least * RATE or kept[-1][0] == r[0]):
            kept[-1][2] = r[2]
        else:
            kept.append(r)
    return kept


def angles(rec, b):
    """Degrees: hips and shoulders in roll (left side up), heading, and the head."""
    out = {}
    for k in ('hip', 'shoulder'):
        d = b[f'{k}_l'] - b[f'{k}_r']
        out[f'{k} roll'] = np.degrees(np.arctan2(d[:, 1], np.hypot(d[:, 0], d[:, 2])))
        w = rec[f'{k}_l'] - rec[f'{k}_r']
        out[f'{k} yaw'] = np.degrees(np.unwrap(np.arctan2(-w[:, 2], w[:, 0])))
    n = rec['nose'] - rec['head']
    out['head yaw'] = np.degrees(np.unwrap(np.arctan2(n[:, 0], n[:, 2])))
    out['head pitch'] = np.degrees(np.arctan2(n[:, 1], np.hypot(n[:, 0], n[:, 2])))
    up = b['neck'] - b['pelvis']
    out['trunk lean'] = np.degrees(np.arctan2(up[:, 0], up[:, 1]))
    out['trunk bend'] = np.degrees(np.arctan2(up[:, 2], up[:, 1]))
    return out


def person(rec):
    b, _ = side_by_side(rec)
    left, a = smooth(share(b), 0.8), angles(rec, b)
    minutes = len(left) / RATE / 60
    weight = moves(left, 0.15, 0.08)
    feet = steps(b, rec)
    hands = {s: runs(n) for s, n in arms(b).items()}
    time = {}
    for s in 'lr':
        for n, i, j in hands[s]:
            time[n] = time.get(n, 0) + (j - i) / len(left) / 2
    head = smooth(a['head yaw'], 3)
    turns = moves(head, 12, 6)
    quiet = [np.std(head[i:i + 5 * RATE]) for i in range(0, len(head) - 5 * RATE, 5 * RATE)]
    out = {
        'who': rec['who'], 'minutes': minutes, 'width': float(np.median(b['ankle_l'][:, 0] - b['ankle_r'][:, 0])),
        'shifts a minute': len(weight) / minutes, 'shift takes': [(m[1] - m[0]) / RATE for m in weight], 'shift size': [abs(m[2]) for m in weight],
        'rests': [(n[0] - m[1]) / RATE for m, n in zip(weight, weight[1:])],
        'loaded': [float((left > 0.65).mean()), float((left < 0.35).mean())],
        'steps a minute': len(feet) / minutes, 'step length': [f[3] for f in feet],
        'arms': time, 'arm changes a minute': sum(len(h) - 1 for h in hands.values()) / minutes, 'arm holds': [[n, (j - i) / RATE] for s in 'lr' for n, i, j in hands[s]],
        'head turns a minute': len(turns) / minutes, 'head turn size': [abs(m[2]) for m in turns], 'head quiet': quiet,
        'pelvis cm/s': float(np.median(np.linalg.norm(np.gradient(smooth(rec['pelvis'], 2), axis=0), axis=1)) * RATE * 100),
        'spread': {k: float(np.std(smooth(v, 2))) for k, v in a.items()},
    }
    # what goes with the weight, and how long after it
    for k in ('hip roll', 'shoulder roll', 'trunk lean', 'hip yaw', 'shoulder yaw'):
        y = smooth(a[k], 0.8)
        gain = [((y[m[1]] - y[m[0]]) * np.sign(m[2])) for m in weight]
        out[f'{k} with weight'] = gain
    return out


def middle(x, digits=2):
    x = np.asarray(x, float)
    return '-' if not len(x) else ' / '.join(f'{v:.{digits}f}' for v in np.percentile(x, [10, 25, 50, 75, 90]))


if __name__ == '__main__':
    all_ = [person(r) for r in everyone(sys.argv[1] if len(sys.argv) > 1 else 'idle')]
    os.makedirs('out', exist_ok=True)
    json.dump(all_, open('out/base-espera.json', 'w'))
    flat = lambda k: [v for p in all_ for v in p[k]]  # noqa: E731
    print(f"{len(all_)} people, {sum(p['minutes'] for p in all_):.0f} minutes; 10 / 25 / 50 / 75 / 90 of a hundred")
    for k in ('width', 'shifts a minute', 'steps a minute', 'arm changes a minute', 'head turns a minute', 'pelvis cm/s'):
        print(f'{k:28s}', middle([p[k] for p in all_]))
    for k in ('shift takes', 'shift size', 'rests', 'step length', 'head turn size', 'head quiet'):
        print(f'{k:28s}', middle(flat(k)), len(flat(k)))
    for k in ('hip roll', 'shoulder roll', 'trunk lean', 'hip yaw', 'shoulder yaw'):
        print(f'{k + " with weight":28s}', middle(flat(f'{k} with weight')))
    print('on left, on right, neither  ', np.round([np.mean([p['loaded'][0] for p in all_]), np.mean([p['loaded'][1] for p in all_]), np.mean([1 - sum(p['loaded']) for p in all_])], 2))
    names = sorted({n for p in all_ for n in p['arms']}, key=lambda n: -sum(p['arms'].get(n, 0) for p in all_))
    for n in names:
        held = [t for p in all_ for m, t in p['arm holds'] if m == n]
        print(f"arm {n:16s} {100 * np.mean([p['arms'].get(n, 0) for p in all_]):5.1f} % of the time, {sum(p['arms'].get(n, 0) > 0.02 for p in all_):2d} people, held {middle(held, 1)} s")
    for k in all_[0]['spread']:
        print(f'spread {k:21s}', middle([p['spread'][k] for p in all_], 1))
